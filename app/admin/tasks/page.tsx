"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import styles from "./task-list.module.css";
import KnowledgeReview from "@/app/_components/knowledge-review";
import { useSearchParams } from "next/navigation";
import { EmptyHint, PageLoading, Toast } from "@/app/_components/ui";
import {
  IconChevron,
  IconEdit,
  IconCheck,
  IconX,
  IconRobot,
} from "@/app/_components/icons";
import type { SessionInfo, Task } from "@/lib/types";
import {
  UNEVALUABLE_REASON_LABELS,
  LABEL_REVIEW_DECISION_LABELS,
  REJECT_TYPE_LABELS,
} from "@/lib/types";

interface TaskWithStats extends Task {
  total: number;
  done: number;
  rejected: number;
  /** 已标注任务项数（有实际标注数据，含待验收/已通过） */
  annotated: number;
  /** 已审查的任务项数（audit_status = audited） */
  audited: number;
  /** 已提交但尚未审查的任务项数 */
  unaudited: number;
}

interface TaskItemRow {
  id: number;
  taskId: number;
  sessionId: number;
  assignee: string;
  status: string;
  taskTitle: string;
  /** 审查状态：unaudited / audited */
  auditStatus?: string;
  auditedBy?: string | null;
  labelCount: number;
  /** 无问题提交：已提交但没有任何问题标注 */
  noProblem?: boolean;
  sessionInfo?: {
    userId: string;
    callTime: string | null;
    durationSec: number | null;
    convertStatus: string | null;
  };
}

/** 分页页码序列（超 7 页时用 … 折叠） */
function pageNumbers(current: number, totalPages: number): number[] {
  if (totalPages <= 7)
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  const set = new Set<number>([
    1,
    totalPages,
    current - 1,
    current,
    current + 1,
  ]);
  const pages = [...set]
    .filter((p) => p >= 1 && p <= totalPages)
    .sort((a, b) => a - b);
  const out: number[] = [];
  for (let i = 0; i < pages.length; i++) {
    if (i > 0 && pages[i] - pages[i - 1] > 1) out.push(-1);
    out.push(pages[i]);
  }
  return out;
}

/** 秒数 → mm:ss（超 1 小时用 h:mm:ss） */
function fmtDuration(sec: number | null | undefined): string {
  if (sec === null || sec === undefined) return "-";
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(r).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * 估算 Prompt 文本在 textarea 中的视觉行数（含软换行）。
 * 弹窗 max-w-3xl 的半栏宽度下，等宽 11px 每行约容纳 30 个全角字符；
 * 全角字符按 1 个宽度计，ASCII 按 0.5 个宽度计。
 */
function estimatePromptRows(text: string): number {
  const CAPACITY = 30; // 每行可容纳的全角字符数（估算）
  let visual = 0;
  for (const seg of text.split("\n")) {
    let units = 0;
    for (const ch of seg) {
      units += ch.charCodeAt(0) > 0x2e80 ? 1 : 0.5;
    }
    visual += Math.max(1, Math.ceil(units / CAPACITY));
  }
  return Math.min(28, Math.max(10, visual + 1));
}

/** 会话选择器的筛选条件（服务端筛选） */
interface PickerFilters {
  keyword: string;
  durationMin: string;
  durationMax: string;
  uploadedFrom: string;
  uploadedTo: string;
  convert: "" | "converted" | "not_converted" | string;
  inTask: "" | "true" | "false" | string;
}
const EMPTY_PICKER_FILTERS: PickerFilters = {
  keyword: "",
  durationMin: "",
  durationMax: "",
  uploadedFrom: "",
  uploadedTo: "",
  convert: "",
  inTask: "",
};

/** 转化状态徽章 */
function ConvertBadge({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-zinc-300">-</span>;
  const v = value.trim();
  const positive = /转化|成交|成功|已加微|已添加/.test(v) && !/未|不/.test(v);
  const negative = /未转化|未成交|失败|未加微/.test(v);
  const cls = positive
    ? "bg-emerald-100 text-emerald-700"
    : negative
      ? "bg-zinc-100 text-zinc-500"
      : "bg-sky-100 text-sky-700";
  return <span className={`rounded-full px-2 py-0.5 text-xs ${cls}`}>{v}</span>;
}

export default function AdminTasksPage() {
  const [knowledgeReviewTaskId, setKnowledgeReviewTaskId] = useState<number | null>(null);
  const [tasks, setTasks] = useState<TaskWithStats[]>([]);
  const [items, setItems] = useState<TaskItemRow[]>([]);
  const [creating, setCreating] = useState(false);
  // 编辑模式：editingId 非空 = 复用创建表单编辑已有任务（回填基本信息 + 已派会话）
  const [editingId, setEditingId] = useState<number | null>(null);
  // 编辑回填数据：任务已有任务项（含会话信息，用于展示/移除）
  const [editItems, setEditItems] = useState<
    {
      id: number;
      sessionId: number;
      sessionUserId: string;
      assignee: string;
      status: string;
      labelCount: number;
    }[]
  >([]);
  const [editItemsLoading, setEditItemsLoading] = useState(false);
  // 编辑中勾选要移除的任务项 ID
  const [editRemoveIds, setEditRemoveIds] = useState<Set<number>>(new Set());
  const [toast, setToast] = useState<{
    msg: string;
    type: "ok" | "err";
  } | null>(null);
  // 支持同时展开多个任务（用户ID搜索后自动展开所有命中任务，便于查看高亮数据）
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  // 任务名称筛选（服务端模糊查询）
  const [taskKeyword, setTaskKeyword] = useState("");
  const [taskKeywordApplied, setTaskKeywordApplied] = useState("");
  // 任务会话用户ID筛选（服务端模糊查询）
  const [taskUserId, setTaskUserId] = useState("");
  const [taskUserIdApplied, setTaskUserIdApplied] = useState("");
  // 明细表筛选：是否审查（all / audited / unaudited，纯前端过滤已展开任务的明细行）+ 标注数下限
  const [itemAuditFilter, setItemAuditFilter] = useState<
    "all" | "audited" | "unaudited"
  >("all");
  const [itemMinLabels, setItemMinLabels] = useState("");
  // 任务列表分页（服务端分页，每页 20 条，按创建时间降序）
  const TASK_PAGE_SIZE = 20;
  const [taskPage, setTaskPage] = useState(1);
  const [taskTotal, setTaskTotal] = useState(0);
  const taskTotalPages = Math.max(1, Math.ceil(taskTotal / TASK_PAGE_SIZE));

  // 创建表单
  const [title, setTitle] = useState("");
  const [deadline, setDeadline] = useState("");
  const [perDay, setPerDay] = useState(20);
  const [needsReview, setNeedsReview] = useState(true);
  const [selSessions, setSelSessions] = useState<Set<number>>(new Set());
  const [selMembers, setSelMembers] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  // 会话选择器：服务端分页 + 筛选（时长/上传时间/转化/是否在任务中）
  const PICKER_PAGE_SIZE = 20;
  const [pickerSessions, setPickerSessions] = useState<
    (SessionInfo & { inTask?: boolean })[]
  >([]);
  const [pickerPage, setPickerPage] = useState(1);
  const [pickerTotal, setPickerTotal] = useState(0);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerFilters, setPickerFilters] =
    useState<PickerFilters>(EMPTY_PICKER_FILTERS);
  const [pickerFiltersApplied, setPickerFiltersApplied] =
    useState<PickerFilters>(EMPTY_PICKER_FILTERS);
  // 指派成员：手动输入 LDAP 账号
  const [ldapInput, setLdapInput] = useState("");
  // 标注详情弹层：itemId → 标注内容
  const [detailItemId, setDetailItemId] = useState<number | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [selectAllLoading, setSelectAllLoading] = useState(false);
  // 首次数据加载 loading（任务列表 + 会话池统计）
  const [initialLoading, setInitialLoading] = useState(true);
  // 指派成员留空 = 开放任务（所有人可标注）
  const openTask = selMembers.size === 0;
  const [detailData, setDetailData] = useState<{
    item: {
      id: number;
      assignee: string;
      status: string;
      taskTitle: string;
      rejectNote: string | null;
    };
    labels: {
      id: number;
      turnIndex: number;
      speaker: string;
      problemTypes: string[];
      severity: string;
      comment: string | null;
      expectedBehavior: string | null;
      annotator?: string;
      createdAt?: string | null;
      missed?: boolean;
      reviewDecision?: "approved" | "rejected" | null;
      reviewReason?: string | null;
      rejectType?: "wrong_problem_type" | "unreasonable_reason" | null;
      reviewedBy?: string | null;
      reviewedAt?: string | null;
      inEvalset?: boolean;
      // 该条标注已加入的评测集（一条标注可同时属于多个评测集）
      evalsets?: { id: number; name: string }[];
      // 不好评测标记（样本本身的评测难度，与审查结论正交）
      unevaluable?: boolean;
      unevaluableReasons?: string[];
      unevaluableNote?: string | null;
      // 审查留痕：每一次审查记录 + 去重后的审查人（多人审查时全部标识）
      reviewHistory?: {
        reviewer: string;
        decision: "approved" | "rejected" | "missed";
        reason: string | null;
        rejectType?: "wrong_problem_type" | "unreasonable_reason" | null;
        createdAt: string;
      }[];
      reviewers?: string[];
      // 未转化根本原因标注：环节（加微信/搜小程序/支付）+ 备注
      unconvertedStage?: string | null;
      unconvertedNote?: string | null;
    }[];
  } | null>(null);
  // 加入评测集：可选评测集列表 + 单条标注的下拉菜单
  const [evalsetOptions, setEvalsetOptions] = useState<
    { id: number; name: string; itemCount?: number }[]
  >([]);
  const [evalsetMenuFor, setEvalsetMenuFor] = useState<number | null>(null);
  const [evalsetAddingFor, setEvalsetAddingFor] = useState<number | null>(null);

  // ===== 批量 AI 预标注：针对单个任务的多条任务项顺序/并发执行单条 AI 预标注 =====
  type BatchItemState = {
    itemId: number;
    userId: string;
    /** pending / running / done / error / skipped */
    state: "pending" | "running" | "done" | "error" | "skipped";
    /** done：建议条数；error：错误信息；skipped：跳过原因（409 保护等） */
    detail: string;
  };
  const [batchTask, setBatchTask] = useState<{
    taskId: number;
    taskTitle: string;
  } | null>(null);
  const [batchRegenerate, setBatchRegenerate] = useState(false);
  const [batchItems, setBatchItems] = useState<BatchItemState[]>([]);
  const [batchRunning, setBatchRunning] = useState(false);
  // 取消旗标：置位后并发池不再派发新任务，在途请求自然完成（无法中断 LLM 调用本身）
  const batchCancelRef = useRef(false);
  const batchCreateLock = useRef(false);
  const batchIdRef = useRef<string | null>(null);
  const [persistentBatchId, setPersistentBatchId] = useState<string | null>(null);
  const batchAbortRef = useRef<AbortController | null>(null);

  const batchDoneCount = batchItems.filter(
    (b) => b.state === "done" || b.state === "error" || b.state === "skipped",
  ).length;
  const batchOkCount = batchItems.filter((b) => b.state === "done").length;
  const batchErrCount = batchItems.filter((b) => b.state === "error").length;
  const batchSkipCount = batchItems.filter((b) => b.state === "skipped").length;

  // 从标注工作台返回时的定位恢复：URL ?task={taskId}&item={itemId}
  // 恢复动作：翻到任务所在页 → 展开该任务 → 打开该条数据的标注详情 → 滚动定位 + 高亮
  const searchParams = useSearchParams();
  const focusTaskId = Number(searchParams.get("task")) || 0;
  const focusItemId = Number(searchParams.get("item")) || 0;
  // 定位高亮（短暂背景闪烁）；用 ref 防止 StrictMode/重复渲染时重复执行恢复流程
  const [focusItemIdState, setFocusItemIdState] = useState<number | null>(null);
  const restoredRef = useRef(false);
  const taskCardElsRef = useRef<Map<number, HTMLDivElement | null>>(new Map());
  const itemRowElsRef = useRef<Map<number, HTMLTableRowElement | null>>(
    new Map(),
  );

  // ===== 列表快照：跳去标注/审查工作台前保存列表状态，返回时原样恢复 =====
  // 覆盖：展开的任务卡、任务名/用户ID筛选、明细筛选、页码、打开的详情面板、滚动位置。
  // sessionStorage 即存即用（关闭标签页自动清理）；存的是状态而非指令。
  const TASK_SNAPSHOT_KEY = "rush-tasks-snapshot";
  const saveListSnapshot = useCallback(() => {
    try {
      sessionStorage.setItem(
        TASK_SNAPSHOT_KEY,
        JSON.stringify({
          expanded: Array.from(expanded),
          keyword: taskKeywordApplied,
          userId: taskUserIdApplied,
          auditFilter: itemAuditFilter,
          minLabels: itemMinLabels,
          page: taskPage,
          detailItemId,
          scrollY: window.scrollY,
          at: Date.now(),
        }),
      );
    } catch {
      // 存储不可用时静默降级：返回时走默认定位流程
    }
  }, [
    expanded,
    taskKeywordApplied,
    taskUserIdApplied,
    itemAuditFilter,
    itemMinLabels,
    taskPage,
    detailItemId,
  ]);

  const loadAll = useCallback(
    async (kw = "", pg = 1, findTaskId = 0, uid = "") => {
      const qs = new URLSearchParams({
        page: String(pg),
        pageSize: String(TASK_PAGE_SIZE),
      });
      if (kw) qs.set("keyword", kw);
      if (uid) qs.set("userId", uid);
      if (findTaskId) qs.set("findTaskId", String(findTaskId));
      const [t, ti] = await Promise.all([
        fetch(`/api/tasks?${qs.toString()}`).then((r) => r.json()),
        fetch("/api/task-items").then((r) => r.json()),
      ]);
      let resultTasks: TaskWithStats[] | null = null;
      if (t.success) {
        setTasks(t.tasks);
        resultTasks = t.tasks;
        setTaskTotal(Number(t.total ?? t.tasks.length));
        setTaskPage(Number(t.page ?? pg));
      }
      if (ti.success) setItems(ti.items);
      setInitialLoading(false);
      return resultTasks;
    },
    [],
  );

  // 按任务精确拉取任务项（全量）。/api/task-items 默认 LIMIT 200，任务总数超限时，
  // 排序靠后（多为“已审查”）的项会被截断，导致展开任务时部分数据不可见。
  // 展开任务时按 taskId 拉全量并合并进 items，避免误以为审查数据丢失。
  const loadTaskItems = useCallback(async (taskId: number) => {
    try {
      const res = await fetch(`/api/task-items?taskId=${taskId}`).then((r) =>
        r.json(),
      );
      if (res.success && Array.isArray(res.items)) {
        setItems((prev) => {
          const map = new Map<number, TaskItemRow>();
          for (const it of res.items) map.set(it.id, it);
          for (const it of prev) if (!map.has(it.id)) map.set(it.id, it);
          return Array.from(map.values());
        });
      }
    } catch {
      // 拉取失败不阻断展开
    }
  }, []);

  // 展开/收起单个任务
  const toggleExpanded = useCallback((id: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  // ===== 批量 AI 预标注执行器 =====
  //（openBatchAi / runBatchAi / cancelBatchAi 声明于下方 showToast 之后）
  // 用户ID搜索命中时，自动展开所有命中任务并拉取其全量明细，便于查看高亮的命中数据。
  const applySearch = useCallback(async () => {
    setTaskKeywordApplied(taskKeyword);
    setTaskUserIdApplied(taskUserId);
    const matchedTasks = await loadAll(taskKeyword, 1, 0, taskUserId);
    if (taskUserId.trim()) {
      if (matchedTasks && matchedTasks.length > 0) {
        const ids = matchedTasks.map((t) => t.id);
        setExpanded(new Set(ids));
        await Promise.all(ids.map((id) => loadTaskItems(id)));
      } else {
        setExpanded(new Set());
      }
    }
  }, [taskKeyword, taskUserId, loadAll, loadTaskItems]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // 从标注工作台返回：恢复「离开前的列表状态 + 定位」
  // 优先走快照恢复（跳转前 saveListSnapshot 保存的展开/筛选/页码/详情/滚动位置）；
  // 无快照（如直接粘贴带参链接、sessionStorage 被清理）时降级为最小定位：仅展开目标任务卡。
  // 两者都会恢复 ?item= 指向的数据详情并滚动定位。
  useEffect(() => {
    if (restoredRef.current || initialLoading) return;
    if (!focusTaskId || !focusItemId) return;
    restoredRef.current = true;
    setFocusItemIdState(focusItemId);
    (async () => {
      // 读快照（一次性消费：读完即删，避免刷新时把旧状态误当成「刚返回」）
      let snap: {
        expanded: number[];
        keyword: string;
        userId: string;
        auditFilter: "all" | "audited" | "unaudited";
        minLabels: string;
        page: number;
        detailItemId: number | null;
        scrollY: number;
      } | null = null;
      try {
        const raw = sessionStorage.getItem(TASK_SNAPSHOT_KEY);
        if (raw) {
          sessionStorage.removeItem(TASK_SNAPSHOT_KEY);
          snap = JSON.parse(raw);
        }
      } catch {
        // 快照损坏时忽略，走降级定位
      }

      if (snap) {
        // 快照恢复：按离开时的筛选/页码拉列表，展开集「合并」目标任务（其余保留原状）
        await loadAll(snap.keyword, snap.page || 1, focusTaskId);
        await loadTaskItems(focusTaskId);
        setExpanded((prev) => new Set([...prev, focusTaskId]));
        setTaskKeyword(snap.keyword);
        setTaskKeywordApplied(snap.keyword);
        setTaskUserId(snap.userId);
        setTaskUserIdApplied(snap.userId);
        setItemAuditFilter(snap.auditFilter ?? "all");
        setItemMinLabels(snap.minLabels ?? "");
        // 恢复离开时打开的详情面板数据（detailItemId 用快照值；focus 条目数据已一并拉取）
        try {
          const res = await fetch(`/api/task-items/${focusItemId}/labels`);
          const data = await res.json();
          if (data.success)
            setDetailData({ item: data.item, labels: data.labels });
        } catch {
          // 拉取失败不阻断定位
        }
        setDetailItemId(snap.detailItemId ?? focusItemId);
        // 等列表 + 明细渲染完成后瞬时回到离开时的滚动位置（instant：无感知跳变）
        setTimeout(() => {
          window.scrollTo({ top: snap?.scrollY ?? 0, behavior: "instant" });
          // 若目标数据行不在视口内，平滑滚动到该行并高亮
          const row = itemRowElsRef.current.get(focusItemId);
          if (row) {
            const rect = row.getBoundingClientRect();
            if (rect.top < 0 || rect.bottom > window.innerHeight) {
              row.scrollIntoView({ behavior: "smooth", block: "center" });
            }
          } else {
            taskCardElsRef.current
              .get(focusTaskId)
              ?.scrollIntoView({ behavior: "smooth", block: "start" });
          }
          // 高亮 3 秒后取消
          setTimeout(() => setFocusItemIdState(null), 3000);
        }, 350);
      } else {
        // 降级定位：仅翻页找到目标任务并展开（无快照可恢复的其余状态）
        await loadAll("", 1, focusTaskId);
        await loadTaskItems(focusTaskId);
        setExpanded(new Set([focusTaskId]));
        // 详情数据加载（不翻转已展开状态，直接拉取）
        try {
          const res = await fetch(`/api/task-items/${focusItemId}/labels`);
          const data = await res.json();
          if (data.success)
            setDetailData({ item: data.item, labels: data.labels });
        } catch {
          // 拉取失败不阻断定位
        }
        setDetailItemId(focusItemId);
        // 等列表 + 明细渲染完成后滚动定位到该条数据行
        setTimeout(() => {
          const row = itemRowElsRef.current.get(focusItemId);
          if (row) {
            row.scrollIntoView({ behavior: "smooth", block: "center" });
          } else {
            // 行尚未渲染（如数据还在加载）时至少定位到任务卡片
            taskCardElsRef.current
              .get(focusTaskId)
              ?.scrollIntoView({ behavior: "smooth", block: "start" });
          }
          // 高亮 3 秒后取消
          setTimeout(() => setFocusItemIdState(null), 3000);
        }, 350);
      }
    })();
    // 清理 URL 参数，刷新/分享时不重复触发定位
    window.history.replaceState(null, "", "/admin/tasks");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- TASK_SNAPSHOT_KEY 为组件内常量，无需纳入依赖
  }, [focusTaskId, focusItemId, initialLoading, loadAll, loadTaskItems]);

  const showToast = (msg: string, type: "ok" | "err") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // ===== 批量 AI 预标注执行器 =====
  // 打开确认弹窗：拉取该任务全量明细，统计可跑（未验收）与将跳过项
  const openBatchAi = useCallback(
    async (t: { id: number; title: string }) => {
      setBatchTask({ taskId: t.id, taskTitle: t.title });
      setBatchRegenerate(false);
      setBatchItems([]); // 置空表示「确认态」，同时触发明细加载
      try {
        const res = await fetch(`/api/task-items?taskId=${t.id}`).then((r) =>
          r.json(),
        );
        if (!res.success || !Array.isArray(res.items)) {
          showToast("拉取任务明细失败", "err");
          setBatchTask(null);
          return;
        }
        const rows: TaskItemRow[] = res.items;
        if (rows.length === 0) {
          showToast("该任务暂无明细数据", "err");
          setBatchTask(null);
          return;
        }
        const eligible = rows.filter((it) => it.status !== "approved");
        if (eligible.length === 0) {
          showToast("该任务全部明细已验收通过，无需 AI 预标注", "err");
          setBatchTask(null);
          return;
        }
        setBatchItems(
          eligible.map((it) => ({
            itemId: it.id,
            userId: it.sessionInfo?.userId ?? `#${it.id}`,
            state: "pending" as const,
            detail: "",
          })),
        );
      } catch {
        showToast("网络错误", "err");
        setBatchTask(null);
      }
    },
    [showToast],
  );

  // Each click creates one persistent statistics batch; four bounded workers share its identity.
  const runBatchAi = useCallback(async () => {
    if (!batchTask || batchItems.length === 0 || batchCreateLock.current) return;
    batchCreateLock.current = true;
    setBatchRunning(true);
    batchCancelRef.current = false;
    let batchId: string;
    try {
      const created = await fetch('/api/ai-batches',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestKey:crypto.randomUUID(),source:'task',taskId:batchTask.taskId,itemIds:batchItems.map(i=>i.itemId),regenerate:batchRegenerate})}).then(r=>r.json());
      if (!created.success) throw new Error(created.error ?? '创建统计批次失败');
      batchId = created.batch.id;
      batchIdRef.current=batchId;
      setPersistentBatchId(batchId);
    } catch(e) {
      batchCreateLock.current=false; setBatchRunning(false);
      showToast(e instanceof Error?e.message:'创建批次失败','err'); return;
    }
    let succeeded=0, failed=0;
    const abort = new AbortController();
    batchAbortRef.current = abort;

    const list = batchItems; // 快照
    const setItem = (idx: number, patch: Partial<BatchItemState>) => {
      setBatchItems((prev) =>
        prev.map((b, i) => (i === idx ? { ...b, ...patch } : b)),
      );
    };

    let next = 0;
    const worker = async () => {
      while (!batchCancelRef.current) {
        const i = next++;
        if (i >= list.length) break;
        const row = list[i];
        setItem(i, { state: "running", detail: "" });
        try {
          const res = await fetch(
            `/api/task-items/${row.itemId}/ai-labels`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ regenerate: batchRegenerate, batchId }),
              signal: abort.signal,
            },
          ).then((r) => r.json());
          if (res.success) {
            succeeded++;
            setItem(i, {
              state: "done",
              detail: `${res.validCount ?? 0} 条建议`,
            });
          } else if ((failed++, abort.signal.aborted)) {
            setItem(i, { state: "error", detail: "已取消" });
          } else if (res.error?.includes("已有人工标注")) {
            // 409 保护：勾选 regenerate 可重跑
            setItem(i, { state: "skipped", detail: "已有人工标注" });
          } else if (res.error?.includes("已验收")) {
            setItem(i, { state: "skipped", detail: "已验收通过" });
          } else if (res.error?.includes("没有启用 AI")) {
            setItem(i, {
              state: "error",
              detail: "未配置 AI 规则，已停止",
            });
            batchCancelRef.current = true; // 全局性错误：停止后续派发
          } else {
            setItem(i, {
              state: "error",
              detail: String(res.error ?? "失败").slice(0, 60),
            });
          }
        } catch (e) {
          failed++;
          if (abort.signal.aborted) {
            setItem(i, { state: "error", detail: "已取消" });
          } else {
            setItem(i, {
              state: "error",
              detail: e instanceof Error ? e.message.slice(0, 60) : "网络错误",
            });
          }
        }
      }
    };

    await Promise.all(Array.from({length:Math.min(4,list.length)},worker));
    if (batchCancelRef.current) await fetch('/api/ai-batches',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({batchId,action:'cancel'})}).catch(()=>{});
    setBatchRunning(false);
    batchCreateLock.current=false;
    batchAbortRef.current = null;
    showToast(`${batchCancelRef.current?'批次已中断':'批次请求结束'}：成功 ${succeeded} 条、失败/跳过 ${failed} 条；持久进度见AI预标注统计`,failed>0||batchCancelRef.current?'err':'ok');
    // 刷新该任务明细（AI 建议数变了）与任务统计
    await loadTaskItems(batchTask.taskId);
    await loadAll("", taskPage, 0, taskUserIdApplied);
  }, [
    batchTask,
    batchItems,
    batchRegenerate,
    batchOkCount,
    batchErrCount,
    batchSkipCount,
    loadTaskItems,
    loadAll,
    taskPage,
    taskUserIdApplied,
    showToast,
  ]);

  // 取消批量：置旗标停止派发 + 中止在途请求（请求无法真正打断 LLM，但不再等待）
  const cancelBatchAi = useCallback(() => {
    batchCancelRef.current = true;
    batchAbortRef.current?.abort();
    if(batchIdRef.current) void fetch('/api/ai-batches',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({batchId:batchIdRef.current,action:'cancel'})});
  }, []);

  // ===== AI 优化 Prompt 弹窗（按单条标注任务项的人工反馈生成规则 Prompt 优化提案） =====
  interface OptReviewVerdict {
    turnIndex: number;
    decision: "approved" | "rejected" | "missed";
    reason: string | null;
    rejectType: "wrong_problem_type" | "unreasonable_reason" | null;
    reviewer: string;
    history: { reviewer: string; decision: string; reason: string | null }[];
  }
  interface OptFeedbackCase {
    kind: "accepted" | "dismissed" | "modified" | "missed" | "review_rejected";
    turnIndex: number;
    aiLabelId?: number;
    ai: { problemTypes: string[]; severity: string; comment: string | null; status: string } | null;
    human: { problemTypes: string[]; severity: string; comment: string | null } | null;
    humanDiff?: string;
    review?: OptReviewVerdict;
    note?: string;
    /** true = AI 未参与该任务（ai_labels 为空），仅为人工正常标注，不构成漏标反馈 */
    aiNotInvolved?: boolean;
  }
  interface OptFeedback {
    cases: OptFeedbackCase[];
    summary: {
      total: number;
      accepted: number;
      dismissed: number;
      modified: number;
      missed: number;
      reviewRejected: number;
      byRule: Record<string, { accepted: number; dismissed: number; modified: number; missed: number; reviewRejected: number }>;
    };
    turns: { turnIndex: number; role: string; text: string }[];
  }
  interface OptProposal {
    id: number;
    ruleName: string;
    oldPrompt: string;
    newPrompt: string;
    rationale: string;
    modelId: string | null;
    status: string;
  }
  const [optOpenFor, setOptOpenFor] = useState<number | null>(null); // task_item_id
  const [optStep, setOptStep] = useState<"feedback" | "proposals">("feedback");
  const [optLoading, setOptLoading] = useState(false);
  const [optFeedback, setOptFeedback] = useState<OptFeedback | null>(null);
  const [optRules, setOptRules] = useState<{ name: string; description: string; prompt: string }[]>([]);
  const [optNotes, setOptNotes] = useState<Record<string, string>>({});
  const [optProposals, setOptProposals] = useState<OptProposal[]>([]);
  const [optApplied, setOptApplied] = useState<Record<number, boolean>>({});
  const [optGenerating, setOptGenerating] = useState(false);
  const [optExpanded, setOptExpanded] = useState<Record<number, boolean>>({});
  // 新 Prompt 页面内编辑草稿（proposalId → 编辑内容，未编辑时回落到 p.newPrompt）
  const [optPromptDrafts, setOptPromptDrafts] = useState<Record<number, string>>({});

  const kindMeta = (c: OptFeedbackCase): { label: string; cls: string } =>
    c.kind === "missed" && c.aiNotInvolved
      ? { label: "中性参考（AI 未参与）", cls: "bg-zinc-100 text-zinc-500" }
      : KIND_META_BASE[c.kind];
  const KIND_META_BASE: Record<
    OptFeedbackCase["kind"],
    { label: string; cls: string }
  > = {
    accepted: { label: "已采纳", cls: "bg-emerald-100 text-emerald-700" },
    dismissed: { label: "未采纳", cls: "bg-zinc-200 text-zinc-600" },
    modified: { label: "采纳后人工修改", cls: "bg-amber-100 text-amber-700" },
    missed: { label: "漏标（人工补标）", cls: "bg-orange-100 text-orange-700" },
    review_rejected: { label: "审查驳回", cls: "bg-rose-100 text-rose-700" },
  };
  const REVIEW_DECISION_TEXT: Record<OptReviewVerdict["decision"], string> = {
    approved: "通过",
    rejected: "拒绝",
    missed: "审查人补标漏标",
  };
  const REVIEW_REJECT_TYPE_TEXT: Record<
    NonNullable<OptReviewVerdict["rejectType"]>,
    string
  > = {
    wrong_problem_type: "问题分类不通过",
    unreasonable_reason: "标注原因不合理",
  };

  const openOptDialog = useCallback(async (itemId: number) => {
    setOptOpenFor(itemId);
    setOptStep("feedback");
    setOptFeedback(null);
    setOptRules([]);
    setOptNotes({});
    setOptProposals([]);
    setOptApplied({});
    setOptExpanded({});
    setOptPromptDrafts({});
    setOptLoading(true);
    try {
      const res = await fetch(`/api/task-items/${itemId}/prompt-optimize`);
      const data = await res.json();
      if (data.success) {
        setOptFeedback(data.feedback);
        setOptRules(data.rules);
      } else {
        showToast(data.error ?? "加载反馈失败", "err");
      }
    } catch {
      showToast("网络错误", "err");
    } finally {
      setOptLoading(false);
    }
  }, []);

  // 生成提案：把人工备注随请求发送，调模型优化
  const generateProposals = useCallback(async () => {
    if (optOpenFor == null) return;
    setOptGenerating(true);
    try {
      const res = await fetch(`/api/task-items/${optOpenFor}/prompt-optimize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes: optNotes }),
      });
      const data = await res.json();
      if (data.success) {
        setOptProposals(data.proposals);
        setOptApplied({});
        setOptStep("proposals");
        showToast(`已生成 ${data.proposals.length} 条 Prompt 优化提案`, "ok");
      } else {
        showToast(data.error ?? "生成提案失败", "err");
      }
    } catch {
      showToast("网络错误", "err");
    } finally {
      setOptGenerating(false);
    }
  }, [optOpenFor, optNotes]);

  // 应用单条提案（写回规则 Prompt；若页面上编辑过新 Prompt，则以编辑内容为准）
  const applyProposal = useCallback(
    async (pid: number) => {
      const draft = optPromptDrafts[pid]?.trim();
      if (draft != null && draft.length === 0) {
        showToast("新 Prompt 不能为空", "err");
        return;
      }
      try {
        const res = await fetch(`/api/prompt-optimize/${pid}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "apply", newPrompt: draft }),
        });
        const data = await res.json();
        if (data.success) {
          setOptApplied((prev) => ({ ...prev, [pid]: true }));
          showToast(`已应用到规则「${data.ruleName}」`, "ok");
        } else {
          showToast(data.error ?? "应用失败", "err");
        }
      } catch {
        showToast("网络错误", "err");
      }
    },
    [optPromptDrafts],
  );

  // 弃用单条提案
  const discardProposal = useCallback(
    async (pid: number) => {
      try {
        const res = await fetch(`/api/prompt-optimize/${pid}`, { method: "DELETE" });
        const data = await res.json();
        if (data.success) {
          setOptProposals((prev) => prev.filter((p) => p.id !== pid));
          showToast("已弃用该提案", "ok");
        } else {
          showToast(data.error ?? "弃用失败", "err");
        }
      } catch {
        showToast("网络错误", "err");
      }
    },
    [],
  );

  // 会话选择器加载（服务端分页 + 筛选；按上传时间降序）
  const loadPickerSessions = useCallback(
    async (f: PickerFilters, pg: number) => {
      setPickerLoading(true);
      try {
        const qs = new URLSearchParams();
        qs.set("page", String(pg));
        qs.set("pageSize", String(PICKER_PAGE_SIZE));
        if (f.keyword) qs.set("keyword", f.keyword);
        if (f.durationMin) qs.set("durationMin", f.durationMin);
        if (f.durationMax) qs.set("durationMax", f.durationMax);
        if (f.uploadedFrom) qs.set("uploadedFrom", f.uploadedFrom);
        if (f.uploadedTo) qs.set("uploadedTo", f.uploadedTo);
        if (f.convert) qs.set("convert", f.convert);
        if (f.inTask) qs.set("inTask", f.inTask);
        const res = await fetch(`/api/sessions?${qs.toString()}`);
        const data = await res.json();
        if (data.success) {
          setPickerSessions(data.sessions);
          setPickerTotal(Number(data.total ?? data.sessions.length));
          setPickerPage(Number(data.page ?? pg));
        }
      } finally {
        setPickerLoading(false);
      }
    },
    [],
  );

  // 打开创建面板时加载第一页
  useEffect(() => {
    if (creating) {
      void loadPickerSessions(pickerFiltersApplied, 1);
    }
  }, [creating, loadPickerSessions, pickerFiltersApplied]);

  // 查看/收起某任务项的标注详情
  const openDetail = async (itemId: number) => {
    if (detailItemId === itemId) {
      setDetailItemId(null);
      setDetailData(null);
      return;
    }
    setDetailItemId(itemId);
    setDetailLoading(true);
    setDetailData(null);
    try {
      const res = await fetch(`/api/task-items/${itemId}/labels`);
      const data = await res.json();
      if (data.success) setDetailData({ item: data.item, labels: data.labels });
    } finally {
      setDetailLoading(false);
    }
  };

  // 重新拉取某任务项的标注详情（加入评测集后刷新 inEvalset 标记）
  const refreshDetail = async (itemId: number) => {
    const res = await fetch(`/api/task-items/${itemId}/labels`);
    const data = await res.json();
    if (data.success) setDetailData({ item: data.item, labels: data.labels });
  };

  // 打开/收起某条标注的「加入评测集」下拉
  const toggleLabelEvalsetMenu = async (labelId: number) => {
    if (evalsetMenuFor === labelId) {
      setEvalsetMenuFor(null);
      return;
    }
    setEvalsetMenuFor(labelId);
    try {
      const res = await fetch("/api/evalsets");
      const data = await res.json();
      if (data.success) setEvalsetOptions(data.evalsets ?? []);
    } catch {
      // 拉取失败仍展示空态
    }
  };

  // 单条标注加入/移出指定评测集（以 task_item_id + turn_index 为粒度）；已加入时再次点击为取消加入
  const addLabelToEvalset = async (
    labelId: number,
    turnIndex: number,
    evalsetId: number,
    evalsetName: string,
    joined: boolean,
  ) => {
    if (!detailData) return;
    setEvalsetMenuFor(null);
    setEvalsetAddingFor(labelId);
    try {
      if (joined) {
        // 已加入 → 取消加入
        const res = await fetch(
          `/api/evalsets/${evalsetId}/items?taskItemId=${detailData.item.id}&turnIndex=${turnIndex}`,
          { method: "DELETE" },
        );
        const data = await res.json();
        if (data.success) {
          showToast(`已从「${evalsetName}」移除该标注`, "ok");
          await refreshDetail(detailData.item.id);
        } else {
          showToast(data.error ?? "移除失败", "err");
        }
      } else {
        // 未加入 → 加入
        const res = await fetch(`/api/evalsets/${evalsetId}/items`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: [{ taskItemId: detailData.item.id, turnIndex }],
          }),
        });
        const data = await res.json();
        if (data.success) {
          showToast(
            data.skipped > 0
              ? `该标注已在「${evalsetName}」中，无需重复加入`
              : `已加入「${evalsetName}」`,
            "ok",
          );
          await refreshDetail(detailData.item.id);
        } else {
          showToast(data.error ?? "加入评测集失败", "err");
        }
      }
    } catch {
      showToast("网络错误", "err");
    } finally {
      setEvalsetAddingFor(null);
    }
  };

  const filteredSessions = pickerSessions; // 会话选择器当前页数据（已由服务端筛选）

  const createTask = async () => {
    if (!title.trim()) return showToast("请填写任务标题", "err");
    if (selSessions.size === 0) return showToast("请勾选要派发的会话", "err");
    setSubmitting(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          deadline: deadline || null,
          perDay,
          needsReview,
          sessionIds: [...selSessions],
          assignees: [...selMembers], // 留空 = 开放任务，所有人可标注
        }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(
          data.openTask
            ? `开放任务创建成功：${data.assigned} 通会话对所有人开放${data.skippedConflict > 0 ? `，${data.skippedConflict} 条因已在其他未完成任务中被跳过` : ""}`
            : `任务创建成功：派发 ${data.assigned} 条${data.skippedConflict > 0 ? `，${data.skippedConflict} 条因已在其他未完成任务中被跳过` : ""}`,
          "ok",
        );
        setCreating(false);
        setTitle("");
        setDeadline("");
        setNeedsReview(true);
        setSelSessions(new Set());
        setSelMembers(new Set());
        setPickerFilters(EMPTY_PICKER_FILTERS);
        setPickerFiltersApplied(EMPTY_PICKER_FILTERS);
        setLdapInput("");
        loadAll();
      } else {
        showToast(data.error ?? "创建失败", "err");
      }
    } finally {
      setSubmitting(false);
    }
  };

  // 打开编辑：复用创建表单，回填任务基本信息 + 已派任务项
  const openEdit = async (t: TaskWithStats) => {
    setCreating(true);
    setEditingId(t.id);
    setTitle(t.title);
    // datetime-local 输入框需要本地时区格式 YYYY-MM-DDTHH:mm
    setDeadline(
      t.deadline
        ? new Date(
            new Date(t.deadline).getTime() -
              new Date(t.deadline).getTimezoneOffset() * 60000,
          )
            .toISOString()
            .slice(0, 16)
        : "",
    );
    setPerDay(t.perDay);
    setNeedsReview(t.needsReview !== false);
    setSelSessions(new Set()); // 编辑模式下会话选择器只用于「追加派发」
    setEditRemoveIds(new Set());
    // 回填已派任务项列表（含会话信息）
    setEditItems([]);
    setEditItemsLoading(true);
    try {
      const res = await fetch(`/api/tasks/${t.id}`);
      const data = await res.json();
      if (data.success) {
        setEditItems(data.items);
        // 已指派成员：取现有任务项的指派人（开放任务项 assignee 为空字符串则留空）
        const names = [
          ...new Set<string>(
            data.items
              .map((it: { assignee: string }) => it.assignee)
              .filter(Boolean),
          ),
        ];
        setSelMembers(new Set<string>(names));
      } else {
        showToast(data.error ?? "加载任务详情失败", "err");
      }
    } finally {
      setEditItemsLoading(false);
    }
  };

  // 关闭/取消表单（创建或编辑），重置全部表单状态
  const closeForm = () => {
    setCreating(false);
    setEditingId(null);
    setTitle("");
    setDeadline("");
    setPerDay(20);
    setNeedsReview(true);
    setSelSessions(new Set());
    setSelMembers(new Set());
    setEditItems([]);
    setEditRemoveIds(new Set());
    setPickerFilters(EMPTY_PICKER_FILTERS);
    setPickerFiltersApplied(EMPTY_PICKER_FILTERS);
    setLdapInput("");
  };

  // 保存任务编辑（PATCH）：基本信息 + 移除勾选的任务项 + 追加派发新选会话
  const saveTaskEdit = async () => {
    if (editingId === null) return;
    if (!title.trim()) return showToast("请填写任务标题", "err");
    // 校验：不能把所有任务项都移除掉（除非同时追加了新会话）
    if (selSessions.size === 0 && editRemoveIds.size >= editItems.length) {
      return showToast("不能移除全部任务项，请先追加新会话或减少移除", "err");
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/tasks/${editingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          deadline: deadline || null,
          perDay,
          needsReview,
          addSessionIds: [...selSessions],
          removeItemIds: [...editRemoveIds],
          assignees: [...selMembers], // 留空 = 开放任务
        }),
      });
      const data = await res.json();
      if (data.success) {
        const parts: string[] = ["任务已更新"];
        if (data.removed > 0) parts.push(`移除 ${data.removed} 条`);
        if (data.assigned > 0) parts.push(`追加派发 ${data.assigned} 条`);
        if (data.skippedConflict > 0)
          parts.push(`${data.skippedConflict} 条因冲突跳过`);
        showToast(parts.join("，"), "ok");
        closeForm();
        loadAll();
      } else {
        showToast(data.error ?? "保存失败", "err");
      }
    } finally {
      setSubmitting(false);
    }
  };

  // 添加 LDAP 账号到指派成员（回车或点击添加；去重）
  const addLdapMember = () => {
    const name = ldapInput.trim();
    if (!name) return;
    if (selMembers.has(name)) {
      showToast(`成员 ${name} 已添加`, "err");
      setLdapInput("");
      return;
    }
    const next = new Set(selMembers);
    next.add(name);
    setSelMembers(next);
    setLdapInput("");
  };

  // 全选本页（跳过「已在任务中」的会话）
  const selectPage = () => {
    const next = new Set(selSessions);
    for (const s of filteredSessions) {
      if (s.inTask !== true) next.add(s.id);
    }
    setSelSessions(next);
  };

  // 全选当前筛选条件下的全部会话（跨页全量，服务端拉取所有匹配 ID）
  const selectAllFiltered = async () => {
    setSelectAllLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set("pageSize", "0"); // 全量模式
      const f = pickerFiltersApplied;
      if (f.keyword) qs.set("keyword", f.keyword);
      if (f.durationMin) qs.set("durationMin", f.durationMin);
      if (f.durationMax) qs.set("durationMax", f.durationMax);
      if (f.uploadedFrom) qs.set("uploadedFrom", f.uploadedFrom);
      if (f.uploadedTo) qs.set("uploadedTo", f.uploadedTo);
      if (f.convert) qs.set("convert", f.convert);
      if (f.inTask) qs.set("inTask", f.inTask);
      const res = await fetch(`/api/sessions?${qs.toString()}`);
      const data = await res.json();
      if (data.success) {
        const next = new Set(selSessions);
        let added = 0;
        for (const s of data.sessions as (SessionInfo & {
          inTask?: boolean;
        })[]) {
          if (s.inTask === true) continue; // 已在任务中的不可选
          if (!next.has(s.id)) added += 1;
          next.add(s.id);
        }
        setSelSessions(next);
        showToast(
          added > 0
            ? `已全选当前筛选结果（新选 ${added} 通，共选 ${next.size} 通）`
            : `筛选结果均已选中（共选 ${next.size} 通）`,
          "ok",
        );
      } else {
        showToast(data.error ?? "全选失败", "err");
      }
    } catch {
      showToast("全选失败，请重试", "err");
    } finally {
      setSelectAllLoading(false);
    }
  };

  // 编辑模式：可移除任务项 = 未开始标注（pending 且无标注数据）
  const removableEditItems = useMemo(
    () =>
      editItems.filter((it) => it.status === "pending" && it.labelCount === 0),
    [editItems],
  );
  const allRemovableChecked =
    removableEditItems.length > 0 &&
    removableEditItems.every((it) => editRemoveIds.has(it.id));

  // 明细表头筛选：是否审查（已审查/待审查）+ 标注数下限。
  // 「待审查」= 已提交但尚未审查（audit_status=unaudited，与明细列的「待审查」徽章口径一致）；
  // 「已审查」= audit_status=audited。筛选生效时自动展开所有任务，保证跨任务也能看到命中明细。
  const minLabelsNum = Number.parseInt(itemMinLabels, 10);
  const itemFilterActive =
    itemAuditFilter !== "all" ||
    (Number.isInteger(minLabelsNum) && minLabelsNum > 0);
  const filterTaskItems = useCallback(
    (rows: TaskItemRow[]) => {
      if (!itemFilterActive) return rows;
      return rows.filter((it) => {
        if (itemAuditFilter === "audited" && it.auditStatus !== "audited")
          return false;
        if (
          itemAuditFilter === "unaudited" &&
          !(
            it.auditStatus !== "audited" &&
            ["pending_review", "approved", "rejected"].includes(it.status)
          )
        )
          return false;
        if (
          Number.isInteger(minLabelsNum) &&
          minLabelsNum > 0 &&
          it.labelCount < minLabelsNum
        )
          return false;
        return true;
      });
    },
    [itemFilterActive, itemAuditFilter, minLabelsNum],
  );

  // 筛选生效时自动展开所有任务（明细行是按任务展开后展示的，不展开看不到命中行）
  useEffect(() => {
    if (!itemFilterActive || tasks.length === 0) return;
    setExpanded((prev) => {
      const next = new Set(prev);
      for (const t of tasks) next.add(t.id);
      return next;
    });
  }, [itemFilterActive, tasks]);

  // 编辑模式：批量勾选/取消全部可移除的已派会话
  const toggleAllRemovable = () => {
    if (allRemovableChecked) setEditRemoveIds(new Set());
    else setEditRemoveIds(new Set(removableEditItems.map((it) => it.id)));
  };

  return (
    <>
      <div className="space-y-6">
        {/* 任务列表 */}
        <section className="rounded-2xl bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="shrink-0 text-lg font-bold text-zinc-900">
              任务列表
            </h2>
            <div className="flex flex-1 items-center justify-end gap-2">
              <input
                value={taskKeyword}
                onChange={(e) => setTaskKeyword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void applySearch();
                }}
                placeholder="按任务名称筛选"
                className="w-48 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
              />
              <input
                value={taskUserId}
                onChange={(e) => setTaskUserId(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void applySearch();
                }}
                placeholder="按用户ID筛选"
                className="w-44 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
              />
              <button
                onClick={() => void applySearch()}
                className="rounded-lg bg-zinc-800 px-4 py-1.5 text-sm text-white hover:bg-zinc-700"
              >
                筛选
              </button>
              {taskKeywordApplied || taskUserIdApplied ? (
                <button
                  onClick={() => {
                    setTaskKeyword("");
                    setTaskKeywordApplied("");
                    setTaskUserId("");
                    setTaskUserIdApplied("");
                    setExpanded(new Set());
                    void loadAll("", 1);
                  }}
                  className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-600 hover:border-indigo-400 hover:text-indigo-600"
                  title="清空筛选条件"
                >
                  清除
                </button>
              ) : null}
              <button
                onClick={() => (creating ? closeForm() : setCreating(true))}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
              >
                {creating
                  ? editingId !== null
                    ? "取消编辑"
                    : "取消创建"
                  : "+ 创建任务"}
              </button>
            </div>
          </div>

          {creating ? (
            <div className="mb-6 space-y-5 rounded-xl border border-indigo-200 bg-indigo-50/50 p-5">
              {editingId !== null ? (
                <div className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-white px-3 py-2">
                  <span className="rounded bg-indigo-600 px-1.5 py-0.5 text-xs font-medium text-white">
                    编辑任务
                  </span>
                  <span className="text-sm text-zinc-600">
                    修改基本信息 / 追加派发会话 /
                    移除未开始的任务项；已有标注数据不受影响
                  </span>
                </div>
              ) : null}
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-sm font-medium text-zinc-700">
                    任务标题
                  </label>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="如：11月5日回访外呼标注"
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-zinc-700">
                    截止时间
                  </label>
                  <input
                    type="datetime-local"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-zinc-700">
                  审查方式
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setNeedsReview(true)}
                    className={`flex-1 rounded-lg border px-3 py-2 text-sm transition ${
                      needsReview
                        ? "border-indigo-500 bg-indigo-50 font-medium text-indigo-700"
                        : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                    }`}
                  >
                    需要审查
                    <span className="ml-1.5 text-xs font-normal opacity-70">
                      提交后在任务列表逐条审查，通过才入评测集
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNeedsReview(false)}
                    className={`flex-1 rounded-lg border px-3 py-2 text-sm transition ${
                      !needsReview
                        ? "border-sky-500 bg-sky-50 font-medium text-sky-700"
                        : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                    }`}
                  >
                    免审查
                    <span className="ml-1.5 text-xs font-normal opacity-70">
                      标注提交后直接进入评测集
                    </span>
                  </button>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-zinc-700">
                    指派成员
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      value={ldapInput}
                      onChange={(e) => setLdapInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addLdapMember();
                        }
                      }}
                      placeholder="输入 LDAP 账号后回车添加"
                      className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={addLdapMember}
                      className="shrink-0 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-700"
                    >
                      添加
                    </button>
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-400">
                    会话轮流分配给成员；账号在创建任务时自动加入成员列表
                  </p>
                  {selMembers.size > 0 ? (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {[...selMembers].map((name) => (
                        <span
                          key={name}
                          className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 py-1 pl-3 pr-1.5 text-sm font-medium text-indigo-700"
                        >
                          {name}
                          <button
                            type="button"
                            onClick={() => {
                              const next = new Set(selMembers);
                              next.delete(name);
                              setSelMembers(next);
                            }}
                            title="移除"
                            className="rounded-full p-0.5 text-indigo-400 transition hover:bg-indigo-100 hover:text-indigo-600"
                          >
                            <IconX className="h-3 w-3" stroke strokeWidth={2} />
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2">
                      <span className="rounded bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-700">
                        开放任务
                      </span>
                      <span className="text-xs text-sky-600">
                        不指派成员，所有登录用户均可标注
                      </span>
                    </div>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-zinc-700">
                    每人每日建议配额
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={perDay}
                      onChange={(e) => setPerDay(Number(e.target.value))}
                      className="w-24 rounded-lg border border-zinc-300 px-3 py-2 text-center text-sm outline-none focus:border-indigo-500"
                    />
                    <span className="text-sm text-zinc-500">条 / 人 / 天</span>
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-400">
                    仅作为派发节奏参考，不影响实际分配
                  </p>
                </div>
              </div>

              {/* 编辑模式：已派会话管理（可勾选移除未开始的任务项） */}
              {editingId !== null ? (
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-sm font-medium text-zinc-700">
                      已派会话（
                      {editItemsLoading
                        ? "加载中…"
                        : `共 ${editItems.length} 条`}
                      ， 已勾选移除 {editRemoveIds.size} 条）
                    </label>
                    <div className="flex items-center gap-2">
                      {!editItemsLoading && removableEditItems.length > 0 ? (
                        <button
                          type="button"
                          onClick={toggleAllRemovable}
                          className="rounded border border-zinc-300 px-2.5 py-1 text-xs text-zinc-600 transition hover:border-indigo-400 hover:text-indigo-600"
                          title="批量勾选/取消全部「未开始标注」的会话"
                        >
                          {allRemovableChecked
                            ? `取消全选（${removableEditItems.length}）`
                            : `全选可移除（${removableEditItems.length}）`}
                        </button>
                      ) : null}
                      {editRemoveIds.size > 0 && !editItemsLoading ? (
                        <button
                          type="button"
                          onClick={() => setEditRemoveIds(new Set())}
                          className="rounded border border-zinc-300 px-2.5 py-1 text-xs text-zinc-600 transition hover:border-red-300 hover:text-red-500"
                        >
                          取消全部移除勾选
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <div className="max-h-40 overflow-y-auto rounded-lg bg-white p-2">
                    {editItemsLoading ? (
                      <div className="py-4 text-center text-sm text-zinc-400">
                        加载任务项中…
                      </div>
                    ) : editItems.length === 0 ? (
                      <div className="py-4 text-center text-sm text-zinc-400">
                        该任务暂无任务项
                      </div>
                    ) : (
                      <>
                        <label className="flex items-center gap-2 rounded-lg bg-zinc-50 px-3 py-1.5 text-sm font-medium text-zinc-600">
                          <span className="w-4 shrink-0">
                            <input
                              type="checkbox"
                              checked={allRemovableChecked}
                              disabled={removableEditItems.length === 0}
                              onChange={toggleAllRemovable}
                              title="全选/取消全部可移除的已派会话"
                            />
                          </span>
                          <span>
                            全选可移除（{removableEditItems.length} 条）
                          </span>
                        </label>
                        {editItems.map((it) => {
                          const removable =
                            it.status === "pending" && it.labelCount === 0;
                          const checked = editRemoveIds.has(it.id);
                          return (
                            <label
                              key={it.id}
                              className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm ${
                                removable
                                  ? "cursor-pointer hover:bg-zinc-50"
                                  : "cursor-not-allowed opacity-50"
                              }`}
                              title={
                                removable
                                  ? "未开始标注，可移除"
                                  : it.labelCount > 0
                                    ? "已有标注数据，不可移除"
                                    : "已提交/进行中，不可移除"
                              }
                            >
                              <span className="w-4 shrink-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={!removable}
                                  onChange={() => {
                                    const next = new Set(editRemoveIds);
                                    if (next.has(it.id)) next.delete(it.id);
                                    else next.add(it.id);
                                    setEditRemoveIds(next);
                                  }}
                                />
                              </span>
                              <span
                                className="w-32 shrink-0 truncate font-mono text-zinc-800"
                                title={it.sessionUserId}
                              >
                                {it.sessionUserId}
                              </span>
                              <span className="w-28 shrink-0 truncate text-zinc-500">
                                {it.assignee || "开放任务"}
                              </span>
                              <span className="shrink-0 text-xs">
                                {it.status === "pending" ? (
                                  it.labelCount > 0 ? (
                                    <span className="text-indigo-500">
                                      已开始标注（{it.labelCount}）
                                    </span>
                                  ) : (
                                    <span className="text-emerald-600">
                                      可移除
                                    </span>
                                  )
                                ) : (
                                  <TaskItemStatusText status={it.status} />
                                )}
                              </span>
                            </label>
                          );
                        })}
                      </>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-400">
                    仅「未开始标注」的任务项可移除（移除后立即生效且不可恢复）；已有标注数据的任务项会保留
                  </p>
                </div>
              ) : null}

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-sm font-medium text-zinc-700">
                    {editingId !== null
                      ? `追加派发会话（新选 ${selSessions.size} 通，保存后生效）`
                      : `选择会话（共 ${pickerTotal} 通，已选 ${selSessions.size} 通）`}
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={selectPage}
                      disabled={pickerLoading || filteredSessions.length === 0}
                      className="rounded border border-zinc-300 px-2.5 py-1 text-xs text-zinc-600 transition hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      全选本页
                    </button>
                    <button
                      type="button"
                      onClick={() => void selectAllFiltered()}
                      disabled={selectAllLoading || pickerTotal === 0}
                      title="选中当前筛选条件下所有页的会话"
                      className="rounded border border-zinc-300 px-2.5 py-1 text-xs text-zinc-600 transition hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {selectAllLoading
                        ? "全选中…"
                        : `全选筛选结果（${pickerTotal} 通）`}
                    </button>
                    {selSessions.size > 0 ? (
                      <button
                        type="button"
                        onClick={() => setSelSessions(new Set())}
                        className="rounded border border-zinc-300 px-2.5 py-1 text-xs text-zinc-600 transition hover:border-red-300 hover:text-red-500"
                      >
                        清空已选
                      </button>
                    ) : null}
                    <span className="text-zinc-300">·</span>
                    <span className="text-xs text-zinc-400">跨页勾选保留</span>
                  </div>
                </div>

                {/* 筛选条件：关键词 / 时长 / 上传时间 / 转化 / 是否在任务中 */}
                <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50/60 p-2">
                  <input
                    value={pickerFilters.keyword}
                    onChange={(e) =>
                      setPickerFilters({
                        ...pickerFilters,
                        keyword: e.target.value,
                      })
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter")
                        setPickerFiltersApplied(pickerFilters);
                    }}
                    placeholder="用户 ID / 来源 / 机器人"
                    className="w-44 rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm outline-none focus:border-indigo-500"
                  />
                  <div className="flex items-center gap-1 text-xs text-zinc-500">
                    时长(秒)
                    <input
                      type="number"
                      min={0}
                      value={pickerFilters.durationMin}
                      onChange={(e) =>
                        setPickerFilters({
                          ...pickerFilters,
                          durationMin: e.target.value,
                        })
                      }
                      placeholder="≥"
                      className="w-16 rounded border border-zinc-300 px-1.5 py-1 text-center text-sm"
                    />
                    <span>~</span>
                    <input
                      type="number"
                      min={0}
                      value={pickerFilters.durationMax}
                      onChange={(e) =>
                        setPickerFilters({
                          ...pickerFilters,
                          durationMax: e.target.value,
                        })
                      }
                      placeholder="≤"
                      className="w-16 rounded border border-zinc-300 px-1.5 py-1 text-center text-sm"
                    />
                  </div>
                  <div className="flex items-center gap-1 text-xs text-zinc-500">
                    上传时间
                    <input
                      type="date"
                      value={pickerFilters.uploadedFrom}
                      onChange={(e) =>
                        setPickerFilters({
                          ...pickerFilters,
                          uploadedFrom: e.target.value,
                        })
                      }
                      className="rounded border border-zinc-300 px-1.5 py-1 text-sm"
                    />
                    <span>~</span>
                    <input
                      type="date"
                      value={pickerFilters.uploadedTo}
                      onChange={(e) =>
                        setPickerFilters({
                          ...pickerFilters,
                          uploadedTo: e.target.value,
                        })
                      }
                      className="rounded border border-zinc-300 px-1.5 py-1 text-sm"
                    />
                  </div>
                  <select
                    value={pickerFilters.convert}
                    onChange={(e) =>
                      setPickerFilters({
                        ...pickerFilters,
                        convert: e.target.value,
                      })
                    }
                    className="rounded border border-zinc-300 px-2 py-1.5 text-sm text-zinc-600"
                  >
                    <option value="">转化：全部</option>
                    <option value="converted">已转化</option>
                    <option value="not_converted">未转化</option>
                  </select>
                  <select
                    value={pickerFilters.inTask}
                    onChange={(e) =>
                      setPickerFilters({
                        ...pickerFilters,
                        inTask: e.target.value,
                      })
                    }
                    className="rounded border border-zinc-300 px-2 py-1.5 text-sm text-zinc-600"
                  >
                    <option value="">任务状态：全部</option>
                    <option value="true">在任务中</option>
                    <option value="false">不在任务中</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setPickerFiltersApplied(pickerFilters)}
                    className="rounded-lg bg-zinc-800 px-3 py-1.5 text-sm text-white hover:bg-zinc-700"
                  >
                    筛选
                  </button>
                  {pickerFiltersApplied !== EMPTY_PICKER_FILTERS ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPickerFilters(EMPTY_PICKER_FILTERS);
                        setPickerFiltersApplied(EMPTY_PICKER_FILTERS);
                      }}
                      className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-600 hover:border-indigo-400 hover:text-indigo-600"
                    >
                      清除
                    </button>
                  ) : null}
                </div>

                <div className="max-h-80 overflow-y-auto rounded-lg bg-white p-2">
                  <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-zinc-100 bg-white px-3 py-1.5 text-xs font-medium text-zinc-400">
                    <span className="w-4 shrink-0" />
                    <span className="w-32 shrink-0">用户 ID</span>
                    <span className="w-36 shrink-0">接通时间</span>
                    <span className="w-16 shrink-0">时长</span>
                    <span className="w-16 shrink-0">转化</span>
                    <span className="w-36 shrink-0">上传时间</span>
                    <span className="w-14 shrink-0">轮数</span>
                    <span className="shrink-0">任务状态</span>
                    <span className="flex-1" />
                    <span className="shrink-0">来源</span>
                  </div>
                  {pickerLoading ? (
                    <div className="py-6 text-center text-sm text-zinc-400">
                      加载会话中…
                    </div>
                  ) : (
                    filteredSessions.map((s) => {
                      const inTask = s.inTask === true;
                      return (
                        <label
                          key={s.id}
                          className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${
                            inTask
                              ? "cursor-not-allowed opacity-45"
                              : "cursor-pointer hover:bg-zinc-50"
                          }`}
                        >
                          <span className="w-4 shrink-0">
                            <input
                              type="checkbox"
                              checked={selSessions.has(s.id)}
                              disabled={inTask}
                              onChange={() => {
                                const next = new Set(selSessions);
                                if (next.has(s.id)) next.delete(s.id);
                                else next.add(s.id);
                                setSelSessions(next);
                              }}
                            />
                          </span>
                          <span
                            className="w-32 shrink-0 truncate font-mono text-zinc-800"
                            title={s.userId}
                          >
                            {s.userId}
                          </span>
                          <span className="w-36 shrink-0 truncate text-zinc-500">
                            {s.callTime ?? "-"}
                          </span>
                          <span className="w-16 shrink-0 font-mono text-zinc-500">
                            {fmtDuration(s.durationSec)}
                          </span>
                          <span className="w-16 shrink-0">
                            <ConvertBadge value={s.convertStatus} />
                          </span>
                          <span className="w-36 shrink-0 truncate text-zinc-500">
                            {s.uploadedAt ?? "-"}
                          </span>
                          <span className="w-14 shrink-0 text-xs text-zinc-400">
                            {s.turnCount} 轮
                          </span>
                          <span className="shrink-0 text-xs">
                            {inTask ? (
                              <span className="text-amber-600">已在任务中</span>
                            ) : (
                              <span className="text-zinc-300">未派发</span>
                            )}
                          </span>
                          <span
                            className="flex-1 truncate text-xs text-zinc-400"
                            title={s.leadsSource ?? ""}
                          >
                            {s.leadsSource ?? ""}
                          </span>
                        </label>
                      );
                    })
                  )}
                  {!pickerLoading && filteredSessions.length === 0 ? (
                    <div className="py-4 text-center text-sm text-zinc-400">
                      无匹配会话
                    </div>
                  ) : null}
                </div>

                {/* 分页 */}
                <div className="mt-2 flex items-center justify-between text-xs text-zinc-500">
                  <span>
                    第 {pickerPage} /{" "}
                    {Math.max(1, Math.ceil(pickerTotal / PICKER_PAGE_SIZE))} 页
                    · 共 {pickerTotal} 条
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={pickerPage <= 1 || pickerLoading}
                      onClick={() =>
                        void loadPickerSessions(
                          pickerFiltersApplied,
                          pickerPage - 1,
                        )
                      }
                      className="rounded border border-zinc-300 px-2.5 py-1 hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-40 disabled:hover:border-zinc-300 disabled:hover:text-zinc-500"
                    >
                      上一页
                    </button>
                    <button
                      type="button"
                      disabled={
                        pickerPage >=
                          Math.max(
                            1,
                            Math.ceil(pickerTotal / PICKER_PAGE_SIZE),
                          ) || pickerLoading
                      }
                      onClick={() =>
                        void loadPickerSessions(
                          pickerFiltersApplied,
                          pickerPage + 1,
                        )
                      }
                      className="rounded border border-zinc-300 px-2.5 py-1 hover:border-indigo-400 hover:text-indigo-600 disabled:opacity-40 disabled:hover:border-zinc-300 disabled:hover:text-zinc-500"
                    >
                      下一页
                    </button>
                  </div>
                </div>
              </div>

              <button
                onClick={editingId !== null ? saveTaskEdit : createTask}
                disabled={submitting}
                className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {submitting
                  ? editingId !== null
                    ? "保存中…"
                    : "创建中…"
                  : editingId !== null
                    ? `保存修改${selSessions.size > 0 ? `（追加派发 ${selSessions.size} 通` : ""}${
                        selSessions.size > 0 && editRemoveIds.size > 0
                          ? "，"
                          : ""
                      }${editRemoveIds.size > 0 ? `移除 ${editRemoveIds.size} 条` : ""}${selSessions.size > 0 ? "）" : ""}`
                    : `创建并派发（${selSessions.size} 通会话${openTask ? " → 所有人可标注" : ` → ${selMembers.size} 人`}）`}
              </button>
            </div>
          ) : null}

          {initialLoading ? (
            <PageLoading rows={6} />
          ) : tasks.length === 0 ? (
            <EmptyHint
              text={
                taskKeywordApplied || taskUserIdApplied
                  ? `没有${taskKeywordApplied ? `名称包含「${taskKeywordApplied}」` : ""}${
                      taskKeywordApplied && taskUserIdApplied ? "且" : ""
                    }${taskUserIdApplied ? `用户ID包含「${taskUserIdApplied}」` : ""}的任务`
                  : "还没有任务，点击「创建任务」开始派发"
              }
            />
          ) : (
            <div className="space-y-3">
              {tasks.map((t) => {
                const overdue =
                  t.deadline &&
                  new Date(t.deadline) < new Date() &&
                  t.done < t.total;
                const taskItems = items.filter((it) => it.taskId === t.id);
                return (
                  <div
                    key={t.id}
                    ref={(el) => {
                      taskCardElsRef.current.set(t.id, el);
                    }}
                    className="rounded-xl border border-zinc-200"
                  >
                    <div
                      onClick={() => {
                        const willExpand = !expanded.has(t.id);
                        toggleExpanded(t.id);
                        if (willExpand) loadTaskItems(t.id);
                      }}
                      className={`${styles.header} w-full cursor-pointer p-4 text-left hover:bg-zinc-50`}
                    >
                      <div className={styles.content}>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-zinc-900">
                            {t.title}
                          </span>
                          {t.needsReview === false ? (
                            <span
                              className="rounded bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-700"
                              title="免审查任务：标注提交后直接进入评测集"
                            >
                              免审查
                            </span>
                          ) : null}
                          {overdue ? (
                            <span className="rounded bg-red-100 px-1.5 py-0.5 text-xs font-medium text-red-600">
                              已逾期
                            </span>
                          ) : null}
                          {t.total > 0 ? (
                            t.audited >= t.total ? (
                              <span
                                className="rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-medium text-emerald-700"
                                title="全部任务项已完成审查"
                              >
                                已审查
                              </span>
                            ) : t.unaudited > 0 ? (
                              <span
                                className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-700"
                                title={`${t.unaudited} 条已提交待审查`}
                              >
                                待审查 {t.unaudited}
                              </span>
                            ) : (
                              <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-500">
                                未审查
                              </span>
                            )
                          ) : null}
                        </div>
                        <div className="mt-0.5 text-xs text-zinc-500">
                          创建：
                          {t.createdAt
                            ? new Date(t.createdAt).toLocaleString("zh-CN")
                            : "-"}
                          {" · "}截止：
                          {t.deadline
                            ? new Date(t.deadline).toLocaleString("zh-CN")
                            : "不限"}
                          {" · "}建议每人每日 {t.perDay} 条{" · "}
                          {t.needsReview === false
                            ? "提交即入评测集"
                            : "提交后需审查"}
                          {t.total > 0
                            ? ` · 已审查 ${t.audited}/${t.total}`
                            : ""}
                        </div>
                      </div>
                      <div className={`${styles.metrics} text-right text-sm`}>
                          <div className="font-semibold text-zinc-800">
                            共 {t.total} 条 · 已标注 {t.annotated}
                          </div>
                          <div className="mt-1 flex items-center justify-end gap-2">
                            <div className="h-2 w-24 overflow-hidden rounded-full bg-zinc-100">
                              <div
                                className="h-full bg-indigo-500"
                                style={{
                                  width: `${t.total === 0 ? 0 : (t.annotated / t.total) * 100}%`,
                                }}
                              />
                            </div>
                            <span className="w-9 text-right text-xs text-zinc-400">
                              {t.total === 0
                                ? "0%"
                                : `${Math.round((t.annotated / t.total) * 100)}%`}
                            </span>
                          </div>
                      </div>
                      <div className={styles.actions}>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            void openBatchAi(t);
                          }}
                          disabled={batchRunning && batchTask?.taskId === t.id}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-600 transition hover:border-indigo-400 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
                          title="对该任务全部未验收明细批量运行 AI 预标注"
                        >
                          <IconRobot className="h-3 w-3" />
                          {batchRunning && batchTask?.taskId === t.id
                            ? "预标注中…"
                            : "批量 AI 预标注"}
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); setKnowledgeReviewTaskId(t.id); }}
                          className="inline-flex shrink-0 items-center rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-600 transition hover:bg-indigo-100"
                        >AI复盘</button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (editingId === t.id) {
                              closeForm();
                            } else {
                              void openEdit(t);
                            }
                          }}
                          className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                            editingId === t.id
                              ? "border-zinc-700 bg-zinc-700 text-white"
                              : "border-zinc-300 text-zinc-600 hover:border-indigo-400 hover:text-indigo-600"
                          }`}
                          title="编辑任务：修改基本信息、追加派发会话、移除未开始的任务项"
                        >
                          <IconEdit
                            className="h-3 w-3"
                            stroke
                            strokeWidth={2}
                          />
                          {editingId === t.id ? "取消编辑" : "编辑"}
                        </button>
                        <IconChevron
                          className={`${styles.arrow} h-4 w-4 text-zinc-400 transition-transform ${expanded.has(t.id) ? "rotate-180" : ""}`}
                          stroke
                          strokeWidth={2}
                        />
                      </div>
                    </div>
                    {expanded.has(t.id) ? (
                      <div className="border-t border-zinc-100 px-4 py-3">
                        {taskItems.length === 0 ? (
                          <div className="py-2 text-sm text-zinc-400">
                            无明细
                          </div>
                        ) : (
                          <>
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="text-left text-xs text-zinc-400">
                                  <th className="pb-2">用户 ID</th>
                                  <th className="pb-2">接通时间</th>
                                  <th className="pb-2">时长</th>
                                  <th className="pb-2">转化</th>
                                  <th className="pb-2">负责人</th>
                                  <th className="pb-2">状态</th>
                                  <th className="pb-2">
                                    <select
                                      value={itemAuditFilter}
                                      onChange={(e) =>
                                        setItemAuditFilter(
                                          e.target.value as
                                            "all" | "audited" | "unaudited",
                                        )
                                      }
                                      onClick={(e) => e.stopPropagation()}
                                      className="cursor-pointer rounded border border-zinc-200 bg-white px-1 py-0.5 text-xs text-zinc-600 outline-none hover:border-indigo-400 focus:border-indigo-500"
                                      title="按是否审查筛选明细行"
                                    >
                                      <option value="all">是否审查:全部</option>
                                      <option value="audited">
                                        是否审查:已审查
                                      </option>
                                      <option value="unaudited">
                                        是否审查:待审查
                                      </option>
                                    </select>
                                  </th>
                                  <th className="pb-2">
                                    <input
                                      value={itemMinLabels}
                                      onChange={(e) =>
                                        setItemMinLabels(
                                          e.target.value.replace(/[^0-9]/g, ""),
                                        )
                                      }
                                      onClick={(e) => e.stopPropagation()}
                                      placeholder="标注数≥"
                                      className="w-16 rounded border border-zinc-200 px-1 py-0.5 text-xs text-zinc-600 outline-none hover:border-indigo-400 focus:border-indigo-500"
                                      title="按标注数量筛选：填写最小标注数（如 2 表示只看标注数 ≥ 2 的数据）"
                                    />
                                  </th>
                                  <th className="pb-2 text-right">操作</th>
                                </tr>
                              </thead>
                              <tbody>
                                {filterTaskItems(taskItems).length === 0 &&
                                taskItems.length > 0 ? (
                                  <tr>
                                    <td
                                      colSpan={9}
                                      className="py-2 text-sm text-zinc-400"
                                    >
                                      当前筛选条件下没有命中的数据（共{" "}
                                      {taskItems.length} 条明细）
                                    </td>
                                  </tr>
                                ) : null}
                                {filterTaskItems(taskItems).map((it) => {
                                  // 用户ID搜索命中：该条数据的 session 用户ID 包含搜索词时高亮
                                  const uidMatched =
                                    taskUserIdApplied.trim() !== "" &&
                                    (it.sessionInfo?.userId ?? "")
                                      .toLowerCase()
                                      .includes(
                                        taskUserIdApplied.trim().toLowerCase(),
                                      );
                                  return (
                                    <Fragment key={it.id}>
                                      <tr
                                        ref={(el) => {
                                          itemRowElsRef.current.set(it.id, el);
                                        }}
                                        className={`border-t transition-colors duration-700 ${
                                          focusItemIdState === it.id
                                            ? "bg-indigo-50"
                                            : uidMatched
                                              ? "bg-amber-50"
                                              : "border-zinc-50"
                                        }`}
                                      >
                                        <td className="py-2 font-mono text-zinc-700">
                                          <span className="inline-flex items-center gap-1.5">
                                            {uidMatched ? (
                                              <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-700">
                                                {it.sessionInfo?.userId}
                                              </span>
                                            ) : (
                                              it.sessionInfo?.userId
                                            )}
                                            {it.sessionInfo?.convertStatus
                                              ? null
                                              : null}
                                          </span>
                                        </td>
                                        <td className="py-2 text-xs text-zinc-500">
                                          {it.sessionInfo?.callTime ?? "-"}
                                        </td>
                                        <td className="py-2 font-mono text-xs text-zinc-500">
                                          {fmtDuration(
                                            it.sessionInfo?.durationSec,
                                          )}
                                        </td>
                                        <td className="py-2">
                                          <ConvertBadge
                                            value={
                                              it.sessionInfo?.convertStatus
                                            }
                                          />
                                        </td>
                                        <td className="py-2 text-zinc-600">
                                          {it.assignee || (
                                            <span className="rounded bg-sky-50 px-1.5 py-0.5 text-xs font-medium text-sky-600">
                                              所有人
                                            </span>
                                          )}
                                        </td>
                                        <td className="py-2">
                                          <TaskItemStatusText
                                            status={it.status}
                                          />
                                        </td>
                                        <td className="py-2">
                                          {it.auditStatus === "audited" ? (
                                            <span
                                              className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-700"
                                              title={
                                                it.auditedBy
                                                  ? `审查人：${it.auditedBy}`
                                                  : "已完成审查"
                                              }
                                            >
                                              已审查
                                            </span>
                                          ) : [
                                              "pending_review",
                                              "approved",
                                              "rejected",
                                            ].includes(it.status) ? (
                                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-700">
                                              待审查
                                            </span>
                                          ) : (
                                            <span className="text-xs text-zinc-300">
                                              未提交
                                            </span>
                                          )}
                                        </td>
                                        <td className="py-2">
                                          {it.labelCount > 0 ? (
                                            <span
                                              className="rounded bg-indigo-50 px-1.5 py-0.5 text-xs font-medium text-indigo-600"
                                              title="该会话已有标注内容"
                                            >
                                              {it.labelCount}
                                            </span>
                                          ) : it.noProblem ? (
                                            <span
                                              className="rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-medium text-emerald-600"
                                              title="标注员已提交且未发现任何问题（无问题提交）"
                                            >
                                              无问题
                                            </span>
                                          ) : (
                                            <span className="text-zinc-300">
                                              {it.labelCount}
                                            </span>
                                          )}
                                        </td>
                                        <td className="py-2">
                                          <div className="flex items-center justify-end gap-2">
                                            {[
                                              "pending_review",
                                              "approved",
                                              "rejected",
                                            ].includes(it.status) ? (
                                              <Link
                                                href={`/annotate/work/${it.id}?mode=review`}
                                                onClick={saveListSnapshot}
                                                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-white ${
                                                  it.auditStatus === "audited"
                                                    ? "bg-emerald-600 hover:bg-emerald-700"
                                                    : "bg-amber-600 hover:bg-amber-700"
                                                }`}
                                                title={
                                                  it.auditStatus === "audited"
                                                    ? "进入标注工作台审查：查看/修正审查结论、补标漏标"
                                                    : "进入标注工作台审查：通过/拒绝/补标漏标"
                                                }
                                              >
                                                审查
                                              </Link>
                                            ) : null}
                                            <button
                                              onClick={() => openDetail(it.id)}
                                              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                                                detailItemId === it.id
                                                  ? "border-zinc-700 bg-zinc-700 text-white"
                                                  : "border-zinc-300 text-zinc-600 hover:bg-zinc-50"
                                              }`}
                                            >
                                              {detailItemId === it.id
                                                ? "收起详情"
                                                : "标注详情"}
                                            </button>
                                            <Link
                                              href={`/annotate/work/${it.id}`}
                                              onClick={saveListSnapshot}
                                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-white ${
                                                it.status === "approved"
                                                  ? "bg-slate-700 hover:bg-slate-600"
                                                  : "bg-indigo-600 hover:bg-indigo-700"
                                              }`}
                                              title={
                                                it.status === "approved"
                                                  ? "以管理员身份修改已通过标注（不改变审查状态）"
                                                  : "管理员可代标注任何人的任务"
                                              }
                                            >
                                              {it.status === "approved"
                                                ? "管理员修改"
                                                : "去标注"}
                                            </Link>
                                          </div>
                                        </td>
                                      </tr>
                                      {detailItemId === it.id ? (
                                        <tr>
                                          <td colSpan={9} className="pb-3 pt-1">
                                            <div className="rounded-xl bg-zinc-50 p-3">
                                              {detailLoading ? (
                                                <div className="py-3 text-center text-xs text-zinc-400">
                                                  加载标注详情中…
                                                </div>
                                              ) : detailData &&
                                                detailData.item.id === it.id ? (
                                                <div className="space-y-2">
                                                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                                                    <span className="font-medium text-zinc-700">
                                                      {
                                                        detailData.item
                                                          .taskTitle
                                                      }
                                                    </span>
                                                    <span>
                                                      ·{" "}
                                                      {detailData.item.assignee
                                                        ? `负责人 ${detailData.item.assignee}`
                                                        : "开放任务（所有人可标注）"}
                                                    </span>
                                                    <TaskItemStatusText
                                                      status={
                                                        detailData.item.status
                                                      }
                                                    />
                                                    {detailData.item
                                                      .rejectNote ? (
                                                      <span className="rounded bg-red-100 px-2 py-0.5 text-red-600">
                                                        驳回原因：
                                                        {
                                                          detailData.item
                                                            .rejectNote
                                                        }
                                                      </span>
                                                    ) : null}
                                                    <span className="ml-auto">
                                                      共{" "}
                                                      {detailData.labels.length}{" "}
                                                      条标注
                                                    </span>
                                                  </div>
                                                  {detailData.labels.length ===
                                                  0 ? (
                                                    <div className="py-2 text-center text-xs text-zinc-400">
                                                      该任务项还没有任何标注
                                                    </div>
                                                  ) : (
                                                    <div className="space-y-1.5">
                                                      {detailData.labels.map(
                                                        (lb) => (
                                                          <div
                                                            key={lb.id}
                                                            className={`rounded-lg border px-3 py-2 text-xs ${
                                                              lb.missed
                                                                ? "border-orange-200 bg-orange-50"
                                                                : lb.reviewDecision ===
                                                                    "rejected"
                                                                  ? "border-red-200 bg-red-50"
                                                                  : lb.reviewDecision ===
                                                                      "approved"
                                                                    ? "border-emerald-200 bg-emerald-50"
                                                                    : "border-zinc-200 bg-white"
                                                            }`}
                                                          >
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                              <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-medium text-zinc-600">
                                                                {lb.speaker ===
                                                                "assistant"
                                                                  ? "AI"
                                                                  : "用户"}{" "}
                                                                · 第{" "}
                                                                {lb.turnIndex}{" "}
                                                                轮
                                                              </span>
                                                              {lb.missed ? (
                                                                <span className="rounded bg-orange-100 px-1.5 py-0.5 font-medium text-orange-600">
                                                                  漏标（审查人标记）
                                                                </span>
                                                              ) : null}
                                                              {lb.reviewDecision ===
                                                              "approved" ? (
                                                                <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-medium text-emerald-700">
                                                                  审查通过
                                                                </span>
                                                              ) : null}
                                                              {lb.reviewDecision ===
                                                                "rejected" &&
                                                              !lb.missed ? (
                                                                <>
                                                                  <span className="rounded bg-red-100 px-1.5 py-0.5 font-medium text-red-600">
                                                                    审查拒绝
                                                                  </span>
                                                                  {lb.rejectType ? (
                                                                    <span className="rounded bg-red-50 px-1.5 py-0.5 text-red-500">
                                                                      {
                                                                        REJECT_TYPE_LABELS[
                                                                          lb
                                                                            .rejectType
                                                                        ]
                                                                      }
                                                                    </span>
                                                                  ) : null}
                                                                </>
                                                              ) : null}
                                                              {lb.inEvalset ? (
                                                                <>
                                                                  {(
                                                                    lb.evalsets ??
                                                                    []
                                                                  ).map(
                                                                    (es) => (
                                                                      <span
                                                                        key={
                                                                          es.id
                                                                        }
                                                                        className="max-w-[10rem] truncate rounded bg-sky-100 px-1.5 py-0.5 text-sky-600"
                                                                        title={`已加入评测集：${es.name}`}
                                                                      >
                                                                        {
                                                                          es.name
                                                                        }
                                                                      </span>
                                                                    ),
                                                                  )}
                                                                  {(
                                                                    lb.evalsets ??
                                                                    []
                                                                  ).length ===
                                                                  0 ? (
                                                                    <span className="rounded bg-sky-100 px-1.5 py-0.5 text-sky-600">
                                                                      已入评测集
                                                                    </span>
                                                                  ) : null}
                                                                </>
                                                              ) : null}
                                                              {lb.unevaluable ? (
                                                                <>
                                                                  <span
                                                                    className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-700"
                                                                    title={
                                                                      lb.unevaluableNote ??
                                                                      "该样本不好评测：下游新模型难以判定"
                                                                    }
                                                                  >
                                                                    不好评测
                                                                  </span>
                                                                  {(
                                                                    lb.unevaluableReasons ??
                                                                    []
                                                                  ).map((k) => (
                                                                    <span
                                                                      key={k}
                                                                      className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-600"
                                                                    >
                                                                      {UNEVALUABLE_REASON_LABELS[
                                                                        k
                                                                      ] ?? k}
                                                                    </span>
                                                                  ))}
                                                                </>
                                                              ) : null}
                                                              {lb.problemTypes.map(
                                                                (p) => (
                                                                  <span
                                                                    key={p}
                                                                    className="rounded bg-indigo-50 px-1.5 py-0.5 font-medium text-indigo-600"
                                                                  >
                                                                    {p}
                                                                  </span>
                                                                ),
                                                              )}
                                                              <span
                                                                className={`rounded px-1.5 py-0.5 font-medium ${
                                                                  lb.severity ===
                                                                  "高"
                                                                    ? "bg-red-100 text-red-600"
                                                                    : lb.severity ===
                                                                        "低"
                                                                      ? "bg-zinc-100 text-zinc-500"
                                                                      : "bg-amber-100 text-amber-700"
                                                                }`}
                                                              >
                                                                {lb.severity}
                                                              </span>
                                                              <div className="relative ml-auto">
                                                                <button
                                                                  onClick={() =>
                                                                    void toggleLabelEvalsetMenu(
                                                                      lb.id,
                                                                    )
                                                                  }
                                                                  disabled={
                                                                    evalsetAddingFor ===
                                                                    lb.id
                                                                  }
                                                                  className={`rounded-lg border px-2 py-0.5 text-xs font-medium transition disabled:opacity-50 ${
                                                                    evalsetMenuFor ===
                                                                    lb.id
                                                                      ? "border-sky-500 bg-sky-100 text-sky-700"
                                                                      : "border-sky-200 bg-sky-50 text-sky-600 hover:bg-sky-100"
                                                                  }`}
                                                                  title="将这条标注数据加入已有的评测集"
                                                                >
                                                                  {evalsetAddingFor ===
                                                                  lb.id
                                                                    ? "加入中…"
                                                                    : "加入评测集 ▾"}
                                                                </button>
                                                                {evalsetMenuFor ===
                                                                lb.id ? (
                                                                  <div className="absolute right-0 top-full z-30 mt-1 w-60 rounded-xl border border-zinc-200 bg-white p-1.5 text-zinc-700 shadow-lg">
                                                                    {evalsetOptions.length ===
                                                                    0 ? (
                                                                      <p className="px-2 py-2 text-center text-xs text-zinc-400">
                                                                        暂无评测集，请先到「评测集」目录新建
                                                                      </p>
                                                                    ) : (
                                                                      evalsetOptions.map(
                                                                        (
                                                                          es,
                                                                        ) => {
                                                                          const joined =
                                                                            (
                                                                              lb.evalsets ??
                                                                              []
                                                                            ).some(
                                                                              (
                                                                                x,
                                                                              ) =>
                                                                                x.id ===
                                                                                es.id,
                                                                            );
                                                                          return (
                                                                            <button
                                                                              key={
                                                                                es.id
                                                                              }
                                                                              onClick={() =>
                                                                                void addLabelToEvalset(
                                                                                  lb.id,
                                                                                  lb.turnIndex,
                                                                                  es.id,
                                                                                  es.name,
                                                                                  joined,
                                                                                )
                                                                              }
                                                                              title={
                                                                                joined
                                                                                  ? "已加入该评测集，点击取消加入"
                                                                                  : "将这条标注数据加入该评测集"
                                                                              }
                                                                              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-zinc-50 ${
                                                                                joined
                                                                                  ? "bg-sky-50/70"
                                                                                  : ""
                                                                              }`}
                                                                            >
                                                                              <span className="flex min-w-0 items-center gap-1.5">
                                                                                {/* 已加入打勾；未加入用透明占位保持对齐 */}
                                                                                <span
                                                                                  className={`shrink-0 font-bold ${
                                                                                    joined
                                                                                      ? "text-sky-600"
                                                                                      : "text-transparent"
                                                                                  }`}
                                                                                >
                                                                                  ✓
                                                                                </span>
                                                                                <span className="truncate">
                                                                                  {
                                                                                    es.name
                                                                                  }
                                                                                </span>
                                                                              </span>
                                                                              <span className="ml-2 shrink-0 text-zinc-400">
                                                                                {es.itemCount ??
                                                                                  0}
                                                                              </span>
                                                                            </button>
                                                                          );
                                                                        },
                                                                      )
                                                                    )}
                                                                  </div>
                                                                ) : null}
                                                              </div>
                                                            </div>
                                                            {lb.comment ? (
                                                              <p className="mt-1 leading-relaxed text-zinc-600">
                                                                {lb.comment}
                                                              </p>
                                                            ) : null}
                                                            {lb.expectedBehavior ? (
                                                              <p className="mt-0.5 leading-relaxed text-zinc-400">
                                                                期望表现：
                                                                {
                                                                  lb.expectedBehavior
                                                                }
                                                              </p>
                                                            ) : null}
                                                            {lb.unevaluable &&
                                                            lb.unevaluableNote ? (
                                                              <p className="mt-1.5 rounded bg-amber-50 px-2 py-1 text-amber-700">
                                                                不好评测说明：
                                                                {
                                                                  lb.unevaluableNote
                                                                }
                                                              </p>
                                                            ) : null}
                                                            {lb.unconvertedStage ||
                                                            lb.unconvertedNote ? (
                                                              <div className="mt-1.5 rounded bg-indigo-50 px-2 py-1.5 text-xs text-indigo-700">
                                                                <span className="font-medium">
                                                                  未转化根本原因：
                                                                </span>
                                                                {lb.unconvertedStage ? (
                                                                  <span className="mr-1.5 inline-block rounded bg-indigo-100 px-1.5 py-0.5 font-medium">
                                                                    {
                                                                      lb.unconvertedStage
                                                                    }
                                                                  </span>
                                                                ) : null}
                                                                {lb.unconvertedNote ? (
                                                                  <span className="text-indigo-600">
                                                                    {
                                                                      lb.unconvertedNote
                                                                    }
                                                                  </span>
                                                                ) : null}
                                                              </div>
                                                            ) : null}
                                                            {/* 拒绝理由（展示给标注人；漏标条目只显示漏标标记，不显示拒绝理由） */}
                                                            {!lb.missed &&
                                                            lb.reviewDecision ===
                                                              "rejected" &&
                                                            lb.reviewReason ? (
                                                              <p className="mt-1.5 rounded bg-red-100/70 px-2 py-1 font-medium text-red-700">
                                                                {lb.rejectType ===
                                                                "unreasonable_reason"
                                                                  ? `标注原因已重新填写：${lb.reviewReason}`
                                                                  : lb.rejectType
                                                                    ? `${REJECT_TYPE_LABELS[lb.rejectType]}：${lb.reviewReason}`
                                                                    : `拒绝理由：${lb.reviewReason}`}
                                                                {lb.reviewedBy
                                                                  ? `（审查人：${lb.reviewedBy}）`
                                                                  : ""}
                                                              </p>
                                                            ) : null}
                                                            {/* 标注人/标注时间 + 审查人（多人审查时全部标识） */}
                                                            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-zinc-400">
                                                              <span>
                                                                标注人：
                                                                {lb.annotator ||
                                                                  "-"}
                                                                {lb.createdAt
                                                                  ? ` · ${lb.createdAt}`
                                                                  : ""}
                                                              </span>
                                                              {lb.reviewedBy ||
                                                              lb.reviewedAt ? (
                                                                <span>
                                                                  审查人：
                                                                  {(lb.reviewers &&
                                                                  lb.reviewers
                                                                    .length > 0
                                                                    ? lb.reviewers
                                                                    : lb.reviewedBy
                                                                      ? [
                                                                          lb.reviewedBy,
                                                                        ]
                                                                      : []
                                                                  ).join(
                                                                    "、",
                                                                  ) || "-"}
                                                                  {lb.reviewedAt
                                                                    ? ` · 最近 ${lb.reviewedAt}`
                                                                    : ""}
                                                                </span>
                                                              ) : null}
                                                            </div>
                                                            {/* 审查留痕：每一次审查（通过/拒绝/补标漏标）都记录 */}
                                                            {(
                                                              lb.reviewHistory ??
                                                              []
                                                            ).length > 0 ? (
                                                              <div className="mt-1.5 rounded bg-zinc-50 px-2 py-1.5 text-[11px] text-zinc-500">
                                                                <p className="font-medium text-zinc-500">
                                                                  审查记录（
                                                                  {
                                                                    (
                                                                      lb.reviewHistory ??
                                                                      []
                                                                    ).length
                                                                  }{" "}
                                                                  次）
                                                                </p>
                                                                <ul className="mt-1 space-y-0.5">
                                                                  {(
                                                                    lb.reviewHistory ??
                                                                    []
                                                                  ).map(
                                                                    (r, i) => (
                                                                      <li
                                                                        key={i}
                                                                        className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5"
                                                                      >
                                                                        <span className="font-medium text-zinc-600">
                                                                          {
                                                                            r.reviewer
                                                                          }
                                                                        </span>
                                                                        <span
                                                                          className={`rounded px-1 py-px font-medium ${
                                                                            r.decision ===
                                                                            "approved"
                                                                              ? "bg-emerald-100 text-emerald-700"
                                                                              : r.decision ===
                                                                                  "rejected"
                                                                                ? "bg-red-100 text-red-600"
                                                                                : "bg-orange-100 text-orange-600"
                                                                          }`}
                                                                        >
                                                                          {LABEL_REVIEW_DECISION_LABELS[
                                                                            r
                                                                              .decision
                                                                          ] ??
                                                                            r.decision}
                                                                        </span>
                                                                        {r.decision ===
                                                                          "rejected" &&
                                                                        r.rejectType ? (
                                                                          <span className="rounded bg-red-50 px-1 py-px text-red-500">
                                                                            {
                                                                              REJECT_TYPE_LABELS[
                                                                                r
                                                                                  .rejectType
                                                                              ]
                                                                            }
                                                                          </span>
                                                                        ) : null}
                                                                        <span>
                                                                          {
                                                                            r.createdAt
                                                                          }
                                                                        </span>
                                                                        {r.reason ? (
                                                                          <span className="text-zinc-400">
                                                                            ·{" "}
                                                                            {
                                                                              r.reason
                                                                            }
                                                                          </span>
                                                                        ) : null}
                                                                      </li>
                                                                    ),
                                                                  )}
                                                                </ul>
                                                              </div>
                                                            ) : null}
                                                          </div>
                                                        ),
                                                      )}
                                                    </div>
                                                  )}
                                                  <div className="pt-1 text-right">
                                                    <Link
                                                      href={`/annotate/work/${it.id}`}
                                                      onClick={saveListSnapshot}
                                                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                                                    >
                                                      <IconCheck
                                                        className="h-3 w-3"
                                                        strokeWidth={2.5}
                                                      />
                                                      在标注工作台中查看/编辑全部
                                                      →
                                                    </Link>
                                                  </div>
                                                </div>
                                              ) : (
                                                <div className="py-3 text-center text-xs text-zinc-400">
                                                  未能加载标注详情
                                                </div>
                                              )}
                                            </div>
                                          </td>
                                        </tr>
                                      ) : null}
                                    </Fragment>
                                  );
                                })}
                              </tbody>
                            </table>
                          </>
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}

          {/* 任务列表分页：每页 20 条，按创建时间降序 */}
          {taskTotal > 0 ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-4">
              <div className="text-xs text-zinc-500">
                共 {taskTotal} 个任务 · 第 {taskPage}/{taskTotalPages} 页 · 每页{" "}
                {TASK_PAGE_SIZE} 条
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() =>
                    void loadAll(taskKeywordApplied, 1, 0, taskUserIdApplied)
                  }
                  disabled={taskPage <= 1}
                  className="rounded-lg border border-zinc-300 px-2.5 py-1 text-xs text-zinc-600 hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  首页
                </button>
                <button
                  onClick={() =>
                    void loadAll(
                      taskKeywordApplied,
                      taskPage - 1,
                      0,
                      taskUserIdApplied,
                    )
                  }
                  disabled={taskPage <= 1}
                  className="rounded-lg border border-zinc-300 px-2.5 py-1 text-xs text-zinc-600 hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  上一页
                </button>
                {pageNumbers(taskPage, taskTotalPages).map((p) =>
                  p === -1 ? (
                    <span key={`e${p}`} className="px-1 text-xs text-zinc-400">
                      …
                    </span>
                  ) : (
                    <button
                      key={p}
                      onClick={() =>
                        void loadAll(
                          taskKeywordApplied,
                          p,
                          0,
                          taskUserIdApplied,
                        )
                      }
                      className={`min-w-7 rounded-lg px-2 py-1 text-xs font-medium transition ${
                        p === taskPage
                          ? "bg-indigo-600 text-white"
                          : "border border-zinc-300 text-zinc-600 hover:border-indigo-400 hover:text-indigo-600"
                      }`}
                    >
                      {p}
                    </button>
                  ),
                )}
                <button
                  onClick={() =>
                    void loadAll(
                      taskKeywordApplied,
                      taskPage + 1,
                      0,
                      taskUserIdApplied,
                    )
                  }
                  disabled={taskPage >= taskTotalPages}
                  className="rounded-lg border border-zinc-300 px-2.5 py-1 text-xs text-zinc-600 hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  下一页
                </button>
                <button
                  onClick={() =>
                    void loadAll(
                      taskKeywordApplied,
                      taskTotalPages,
                      0,
                      taskUserIdApplied,
                    )
                  }
                  disabled={taskPage >= taskTotalPages}
                  className="rounded-lg border border-zinc-300 px-2.5 py-1 text-xs text-zinc-600 hover:border-indigo-400 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  末页
                </button>
              </div>
            </div>
          ) : null}
        </section>
      </div>
      {knowledgeReviewTaskId !== null && <KnowledgeReview key={knowledgeReviewTaskId} taskId={knowledgeReviewTaskId} onClose={() => setKnowledgeReviewTaskId(null)} />}
      {/* 批量 AI 预标注弹窗：确认（含可跑/跳过统计）→ 运行进度 → 结果明细 */}
      {batchTask ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8"
          onClick={() => {
            if (!batchRunning) setBatchTask(null);
          }}
        >
          <div
            className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-zinc-900">
                批量 AI 预标注
                <span className="ml-2 text-sm font-normal text-zinc-400">
                  {batchTask.taskTitle}
                  {persistentBatchId && <a className="ml-2 text-indigo-600 underline" href="/admin/ai-review">查看统计</a>}
                </span>
              </h3>
              <button
                onClick={() => {
                  if (!batchRunning) setBatchTask(null);
                }}
                disabled={batchRunning}
                className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-50 disabled:opacity-50"
              >
                {batchRunning ? "运行中…" : "关闭"}
              </button>
            </div>

            {batchItems.length === 0 ? (
              <div className="py-10 text-center text-sm text-zinc-400">
                加载任务明细中…
              </div>
            ) : (
              <div className="space-y-4">
                {/* 统计条：pending 态显示「可跑/将跳过」，运行后显示完成分布 */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {batchRunning || batchDoneCount > 0 ? (
                    <>
                      <span className="rounded bg-zinc-100 px-2 py-1 text-zinc-600">
                        共 {batchItems.length} 条
                      </span>
                      <span className="rounded bg-emerald-50 px-2 py-1 font-medium text-emerald-700">
                        成功 {batchOkCount}
                      </span>
                      {batchErrCount > 0 ? (
                        <span className="rounded bg-rose-50 px-2 py-1 font-medium text-rose-700">
                          失败 {batchErrCount}
                        </span>
                      ) : null}
                      {batchSkipCount > 0 ? (
                        <span className="rounded bg-amber-50 px-2 py-1 text-amber-700">
                          跳过 {batchSkipCount}
                        </span>
                      ) : null}
                      {batchRunning ? (
                        <span className="text-zinc-400">
                          进行中 {batchItems.length - batchDoneCount}（每条为一次模型调用，约 10~60 秒）
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <span className="rounded bg-indigo-50 px-2 py-1 font-medium text-indigo-700">
                        将运行 {batchItems.length} 条
                      </span>
                      <span className="text-zinc-400">
                        已验收通过的不参与；已有人工标注的默认跳过（可勾选重新生成）
                      </span>
                    </>
                  )}
                </div>

                {/* 进度条 */}
                {batchRunning || batchDoneCount > 0 ? (
                  <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100">
                    <div
                      className="h-full bg-indigo-500 transition-all duration-300"
                      style={{
                        width: `${(batchDoneCount / batchItems.length) * 100}%`,
                      }}
                    />
                  </div>
                ) : null}

                {/* 确认态：regenerate 选项 */}
                {!batchRunning && batchDoneCount === 0 ? (
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-600">
                    <input
                      type="checkbox"
                      checked={batchRegenerate}
                      onChange={(e) => setBatchRegenerate(e.target.checked)}
                      className="h-4 w-4 accent-indigo-600"
                    />
                    重新生成已有人工标注的条目
                    <span className="text-xs text-zinc-400">
                      （会覆盖这些条目的旧 AI 建议，人工标注本身不受影响；accepted/dismissed 审核痕迹保留）
                    </span>
                  </label>
                ) : null}

                {/* 明细清单：逐条状态 */}
                <div className="max-h-[45vh] space-y-1.5 overflow-y-auto pr-1">
                  {batchItems.map((b) => (
                    <div
                      key={b.itemId}
                      className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm ${
                        b.state === "running"
                          ? "bg-indigo-50"
                          : b.state === "done"
                            ? "bg-zinc-50"
                            : b.state === "error"
                              ? "bg-rose-50"
                              : b.state === "skipped"
                                ? "bg-amber-50"
                                : "bg-white"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="shrink-0 font-mono text-xs text-zinc-500">
                          #{b.itemId}
                        </span>
                        <span className="truncate text-zinc-700">
                          {b.userId}
                        </span>
                      </span>
                      <span
                        className={`shrink-0 text-xs ${
                          b.state === "done"
                            ? "text-emerald-600"
                            : b.state === "error"
                              ? "font-medium text-rose-600"
                              : b.state === "skipped"
                                ? "text-amber-600"
                                : b.state === "running"
                                  ? "text-indigo-600"
                                  : "text-zinc-400"
                        }`}
                      >
                        {b.state === "pending"
                          ? "待运行"
                          : b.state === "running"
                            ? "模型判定中…"
                            : b.state === "done"
                              ? `✓ ${b.detail}`
                              : b.state === "skipped"
                                ? `跳过：${b.detail}`
                                : b.detail || "失败"}
                      </span>
                    </div>
                  ))}
                </div>

                {/* 操作区 */}
                <div className="flex items-center justify-end gap-2">
                  {batchRunning ? (
                    <button
                      onClick={cancelBatchAi}
                      className="rounded-lg border border-zinc-300 px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-50"
                    >
                      取消
                    </button>
                  ) : batchDoneCount === 0 ? (
                    <button
                      onClick={() => void runBatchAi()}
                      className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                    >
                      开始运行（{batchItems.length} 条）
                    </button>
                  ) : (
                    <button
                      onClick={() => setBatchTask(null)}
                      className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                    >
                      完成
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* AI 优化 Prompt 弹窗：反馈确认 → 生成提案 → 应用 */}
      {optOpenFor != null ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8"
          onClick={() => setOptOpenFor(null)}
        >
          <div
            className="w-full max-w-3xl rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-zinc-900">
                AI 优化 Prompt
                <span className="ml-2 text-sm font-normal text-zinc-400">
                  标注任务 #{optOpenFor}
                </span>
              </h3>
              <button
                onClick={() => setOptOpenFor(null)}
                className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-50"
              >
                关闭
              </button>
            </div>

            {optLoading ? (
              <div className="py-10 text-center text-sm text-zinc-400">
                加载人工反馈中…
              </div>
            ) : !optFeedback ? (
              <div className="py-10 text-center text-sm text-zinc-400">
                无法加载反馈数据
              </div>
            ) : optStep === "feedback" ? (
              /* ============ 第一步：反馈确认 ============ */
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded bg-emerald-50 px-2 py-1 text-emerald-700">
                    已采纳 {optFeedback.summary.accepted}
                  </span>
                  <span className="rounded bg-zinc-100 px-2 py-1 text-zinc-600">
                    未采纳 {optFeedback.summary.dismissed}
                  </span>
                  <span className="rounded bg-amber-50 px-2 py-1 text-amber-700">
                    采纳后修改 {optFeedback.summary.modified}
                  </span>
                  <span className="rounded bg-orange-50 px-2 py-1 text-orange-700">
                    漏标 {optFeedback.summary.missed}
                  </span>
                  {optFeedback.summary.reviewRejected > 0 ? (
                    <span className="rounded bg-rose-50 px-2 py-1 font-medium text-rose-700">
                      审查驳回 {optFeedback.summary.reviewRejected}（以审查结论为准）
                    </span>
                  ) : null}
                  <span className="text-zinc-400">
                    可选：给个别 AI 标注填写备注，帮助模型更精准地优化
                  </span>
                </div>

                {optFeedback.cases.length === 0 ? (
                  <div className="rounded-xl bg-zinc-50 py-8 text-center text-sm text-zinc-400">
                    该任务项没有 AI 标注与人工标注的配对记录，无法优化
                  </div>
                ) : (
                  <div className="max-h-[45vh] space-y-2 overflow-y-auto pr-1">
                    {optFeedback.cases.map((c) => {
                      // 备注与后端匹配约定：AI 案例 key = aiLabelId，漏标案例 key = "missed:turnIndex"，
                      // 无 AI 建议的审查驳回案例 key = "rejected:turnIndex"
                      const noteKey =
                        c.aiLabelId != null
                          ? String(c.aiLabelId)
                          : c.kind === "missed"
                            ? `missed:${c.turnIndex}`
                            : c.kind === "review_rejected"
                              ? `rejected:${c.turnIndex}`
                              : String(c.turnIndex);
                      return (
                        <div
                          key={`${c.kind}-${c.turnIndex}`}
                          className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-medium text-zinc-600">
                              第 {c.turnIndex} 轮
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 font-medium ${kindMeta(c).cls}`}
                            >
                              {kindMeta(c).label}
                            </span>
                            {c.ai ? (
                              <span className="text-zinc-500">
                                AI：[{c.ai.problemTypes.join("、")}]{" "}
                                {c.ai.severity}
                              </span>
                            ) : c.aiNotInvolved ? (
                              <span className="text-zinc-400">
                                AI：（未参与本任务）
                              </span>
                            ) : (
                              <span className="text-zinc-400">
                                AI：（未输出该轮）
                              </span>
                            )}
                            {c.human ? (
                              <span
                                className={
                                  c.kind === "dismissed"
                                    ? "text-emerald-700"
                                    : "text-zinc-500"
                                }
                              >
                                人工：[{c.human.problemTypes.join("、")}]{" "}
                                {c.human.severity}
                              </span>
                            ) : null}
                          </div>
                          {c.kind === "dismissed" && c.human ? (
                            <p className="mt-1.5 text-zinc-500">
                              标注员拒绝 AI 建议后自行补标该轮（上方「人工」即其反标内容，审查通过的是这套人工标注，而非 AI 建议）
                            </p>
                          ) : null}
                          {c.humanDiff ? (
                            <p className="mt-1.5 text-amber-700">
                              修改点：{c.humanDiff}
                            </p>
                          ) : null}
                          {c.review ? (
                            <div
                              className={`mt-1.5 rounded-lg px-2 py-1.5 ${
                                c.review.decision === "rejected"
                                  ? "bg-rose-50 text-rose-700"
                                  : "bg-sky-50 text-sky-700"
                              }`}
                            >
                              <p className="font-medium">
                                审查结论：
                                {REVIEW_DECISION_TEXT[c.review.decision]}
                                {c.review.rejectType
                                  ? `（${REVIEW_REJECT_TYPE_TEXT[c.review.rejectType]}）`
                                  : null}{" "}
                                · {c.review.reviewer || "未知审查人"}
                              </p>
                              {c.review.reason ? (
                                <p className="mt-0.5">审查理由：{c.review.reason}</p>
                              ) : null}
                              {c.review.history.length > 1 ? (
                                <p className="mt-0.5 text-zinc-500">
                                  审查轨迹：
                                  {c.review.history
                                    .map(
                                      (h) =>
                                        `${h.reviewer}:${
                                          REVIEW_DECISION_TEXT[
                                            h.decision as OptReviewVerdict["decision"]
                                          ] ?? h.decision
                                        }`
                                    )
                                    .join(" → ")}
                                </p>
                              ) : null}
                              {c.review.decision === "rejected" ? (
                                <p className="mt-0.5 text-zinc-500">
                                  该轮标注已被否决，优化时以审查理由为准，不作为正确答案
                                </p>
                              ) : null}
                            </div>
                          ) : null}
                          {c.ai?.comment ||
                          c.human?.comment ? (
                            <div className="mt-1.5 grid gap-1 sm:grid-cols-2">
                              {c.ai?.comment ? (
                                <p className="text-zinc-400">
                                  AI 说明：{c.ai.comment}
                                </p>
                              ) : null}
                              {c.human?.comment ? (
                                <p className="text-zinc-600">
                                  人工说明：{c.human.comment}
                                </p>
                              ) : null}
                            </div>
                          ) : null}
                          <input
                            value={optNotes[noteKey] ?? ""}
                            onChange={(e) =>
                              setOptNotes((prev) => ({
                                ...prev,
                                [noteKey]: e.target.value,
                              }))
                            }
                            placeholder="人工反馈备注（可选，如：这类情况应判「打断处理」而非「答非所问」）"
                            className="mt-2 w-full rounded-lg border border-zinc-200 px-2 py-1 text-xs focus:border-sky-500 focus:outline-none"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 规则 Prompt 现状（折叠） */}
                {optRules.length > 0 ? (
                  <details className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs">
                    <summary className="cursor-pointer font-medium text-zinc-600">
                      参与优化的规则及当前 Prompt（{optRules.length} 条）
                    </summary>
                    <div className="mt-2 space-y-2">
                      {optRules.map((r) => (
                        <div key={r.name} className="rounded-lg bg-white px-2.5 py-2">
                          <p className="font-medium text-zinc-700">
                            {r.name}
                            <span className="ml-2 font-normal text-zinc-400">
                              {r.description}
                            </span>
                          </p>
                          <p className="mt-1 whitespace-pre-wrap text-zinc-500">
                            {r.prompt || "（暂无 Prompt）"}
                          </p>
                        </div>
                      ))}
                    </div>
                  </details>
                ) : null}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    onClick={generateProposals}
                    disabled={optGenerating || optFeedback.cases.length === 0}
                    className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
                  >
                    {optGenerating
                      ? "生成中…（模型分析反馈，约 1-2 分钟）"
                      : "⚡ 生成优化提案"}
                  </button>
                </div>
              </div>
            ) : (
              /* ============ 第二步：提案审阅与应用 ============ */
              <div className="space-y-3">
                {optProposals.length === 0 ? (
                  <div className="rounded-xl bg-zinc-50 py-8 text-center text-sm text-zinc-400">
                    暂无待应用提案
                  </div>
                ) : (
                  <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
                    {optProposals.map((p) => (
                      <div
                        key={p.id}
                        className={`rounded-xl border px-3 py-2.5 text-xs ${
                          optApplied[p.id]
                            ? "border-emerald-300 bg-emerald-50"
                            : "border-sky-200 bg-sky-50/60"
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-zinc-800">
                            {p.ruleName}
                          </span>
                          {optApplied[p.id] ? (
                            <span className="rounded bg-emerald-100 px-2 py-0.5 font-medium text-emerald-700">
                              ✓ 已应用
                            </span>
                          ) : null}
                          <span className="ml-auto text-zinc-400">
                            模型：{p.modelId ?? "-"}
                          </span>
                        </div>
                        <p className="mt-1.5 leading-relaxed text-sky-700">
                          {p.rationale}
                        </p>
                        <details
                          open={!!optExpanded[p.id]}
                          onToggle={(e) =>
                            setOptExpanded((prev) => ({
                              ...prev,
                              [p.id]: (e.target as HTMLDetailsElement).open,
                            }))
                          }
                          className="mt-2"
                        >
                          <summary className="cursor-pointer font-medium text-zinc-500">
                            查看 Prompt 变更（旧 → 新）
                          </summary>
                          <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            <div className="rounded-lg border border-zinc-200 bg-white px-2.5 py-2">
                              <p className="mb-1 font-medium text-zinc-400">
                                旧 Prompt
                              </p>
                              <p className="whitespace-pre-wrap text-zinc-500">
                                {p.oldPrompt || "（空）"}
                              </p>
                            </div>
                            <div className="rounded-lg border border-sky-300 bg-white px-2.5 py-2">
                              <p className="mb-1 font-medium text-sky-600">
                                新 Prompt（可直接编辑）
                              </p>
                              <textarea
                                value={optPromptDrafts[p.id] ?? p.newPrompt}
                                onChange={(e) =>
                                  setOptPromptDrafts((prev) => ({
                                    ...prev,
                                    [p.id]: e.target.value,
                                  }))
                                }
                                rows={estimatePromptRows(
                                  optPromptDrafts[p.id] ?? p.newPrompt,
                                )}
                                className="w-full resize-y rounded-md border border-zinc-200 bg-zinc-50/60 px-2 py-1.5 font-mono text-[11px] leading-relaxed text-zinc-700 outline-none focus:border-sky-400 focus:bg-white"
                              />
                            </div>
                          </div>
                        </details>
                        {!optApplied[p.id] ? (
                          <div className="mt-2 flex gap-2">
                            <button
                              onClick={() => applyProposal(p.id)}
                              className="rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-700"
                            >
                              应用到规则
                            </button>
                            <button
                              onClick={() => discardProposal(p.id)}
                              className="rounded-lg border border-zinc-300 px-3 py-1.5 font-medium text-zinc-500 hover:bg-zinc-50"
                            >
                              弃用
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex justify-between pt-1">
                  <button
                    onClick={() => setOptStep("feedback")}
                    className="rounded-lg border border-zinc-300 px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-50"
                  >
                    ← 返回反馈确认
                  </button>
                  <button
                    onClick={() => setOptOpenFor(null)}
                    className="rounded-lg bg-zinc-700 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800"
                  >
                    完成
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}
      {toast ? <Toast msg={toast.msg} type={toast.type} /> : null}
    </>
  );
}

function TaskItemStatusText({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    pending: { label: "待标注", cls: "bg-zinc-100 text-zinc-600" },
    in_progress: { label: "进行中", cls: "bg-blue-100 text-blue-700" },
    pending_review: { label: "待审查", cls: "bg-amber-100 text-amber-700" },
    approved: { label: "已通过", cls: "bg-emerald-100 text-emerald-700" },
    rejected: { label: "已驳回", cls: "bg-red-100 text-red-700" },
  };
  const s = map[status] ?? map.pending;
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs ${s.cls}`}>
      {s.label}
    </span>
  );
}
