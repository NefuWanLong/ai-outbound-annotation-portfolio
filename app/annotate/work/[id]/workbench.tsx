"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { KnowledgeRequestHistory } from '@/app/_components/knowledge-request-history';
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { IdentityProvider, useIdentity } from "@/app/_components/identity";
import {
  TurnBubble,
  SeverityBadge,
  Toast,
  HoverTip,
} from "@/app/_components/ui";
import {
  IconBotBadge,
  IconPointLeft,
  IconCheck,
  IconX,
  IconChevronLeft,
  IconChevronRight,
} from "@/app/_components/icons";
import AudioBar from "@/app/_components/audio-bar";
import { MissedDraftForm } from "./missed-draft-form";
import { ProblemTypeSelector } from "./problem-type-selector";
import {
  ConfirmDialog,
  type ConfirmOptions,
  type ConfirmState,
} from "@/app/components/ConfirmDialog";
import {
  SEVERITIES,
  UNEVALUABLE_REASONS,
  UNCONVERTED_STAGES,
  REJECT_TYPE_LABELS,
} from "@/lib/types";
import { groupRuleTags } from "@/lib/rule-groups";
import type {
  Turn,
  ContextRange,
  TaskItemStatus,
  RejectType,
} from "@/lib/types";


interface TagRow {
  id: number;
  name: string;
  description: string;
  category: string; // 归类（空串 = 未归类/兜底）
  subCategory: string; // 二级分类（空串 = 无二级分类）
}

interface ItemDetail {
  id: number;
  taskId: number;
  sessionId: number;
  assignee: string;
  status: TaskItemStatus;
  rejectNote: string | null;
  taskTitle: string;
  deadline: string | null;
  needsReview: boolean;
  userId: string;
  userPrompt?: string | null;
  robotId: string | null;
  leadsSource: string | null;
  callTime: string | null;
  durationSec: number | null;
  recordUrl: string | null;
  audioUrl: string | null;
  audioName: string | null;
}

interface SavedLabel {
  id: number;
  turnIndex: number;
  speaker: string;
  problemTypes: string[];
  severity: string;
  comment: string | null;
  expectedBehavior: string | null;
  contextRange: ContextRange;
  /** 漏标标记（审查人补充的问题点） */
  missed?: boolean;
  /** 审查结论：approved / rejected / null（未审查） */
  reviewDecision?: "approved" | "rejected" | null;
  reviewReason?: string | null;
  /** 审查拒绝分类：问题分类不通过 / 标注原因不合理 */
  rejectType?: RejectType | null;
  reviewedBy?: string | null;
  /** 已加入评测集 */
  inEvalset?: boolean;
  /** 已加入的评测集列表（一条标注可同时属于多个评测集） */
  evalsets?: { id: number; name: string }[];
  /** 不好评测标记（样本本身的评测难度，与审查结论正交） */
  unevaluable?: boolean;
  unevaluableReasons?: string[];
  unevaluableNote?: string | null;
  /** 未转化根本原因：环节（单选）+ 备注 */
  unconvertedStage?: string | null;
  unconvertedNote?: string | null;
}

interface DraftLabel {
  /** 服务端标注记录 id（审查决策定位用；未保存的本地草稿为 undefined） */
  id?: number;
  turnIndex: number;
  speaker: "assistant" | "user";
  problemTypes: string[];
  severity: "低" | "中" | "高";
  comment: string;
  expectedBehavior: string;
  contextRange: ContextRange;
  /** 以下为审查相关只读字段（随已保存标注加载，重新保存时会被服务端重置） */
  missed?: boolean;
  reviewDecision?: "approved" | "rejected" | null;
  reviewReason?: string | null;
  rejectType?: RejectType | null;
  reviewedBy?: string | null;
  inEvalset?: boolean;
  /** 已加入的评测集列表（用于下拉菜单勾选展示） */
  evalsets?: { id: number; name: string }[];
  /** 不好评测标记（样本本身的评测难度，标注/审查时可改） */
  unevaluable?: boolean;
  unevaluableReasons?: string[];
  unevaluableNote?: string;
  /** 未转化根本原因：环节（单选）+ 备注 */
  unconvertedStage?: string | null;
  unconvertedNote?: string;
}

interface AiLabel {
  id: number;
  turnIndex: number;
  speaker: string;
  problemTypes: string[];
  severity: string;
  comment: string | null;
  modelId: string | null;
  status: "suggested" | "accepted" | "dismissed";
}

/** 工作台内上一条/下一条切换用的同范围任务项（只需要 id + 摘要） */
interface SiblingItem {
  id: number;
  taskTitle: string;
  userId: string;
  status: TaskItemStatus;
}

/** 「不好评测」标记编辑区：标注/审查时给该轮标注打上样本评测难度标记 */
function UnevaluableField({
  unevaluable,
  reasons,
  note,
  onChange,
}: {
  unevaluable: boolean;
  reasons: string[];
  note: string;
  onChange: (patch: {
    unevaluable?: boolean;
    unevaluableReasons?: string[];
    unevaluableNote?: string;
  }) => void;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-zinc-700">
        不好评测
      </label>
      <label className="flex cursor-pointer items-start gap-2 text-sm text-zinc-600">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={unevaluable}
          onChange={(e) => onChange({ unevaluable: e.target.checked })}
        />
        <span>
          问题真实存在，但下游新模型评测难以判定（如通话数据异常、需文本外信息）
        </span>
      </label>
      {unevaluable ? (
        <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50/50 p-2.5">
          <div className="mb-1.5 text-xs text-zinc-500">
            选择原因（可多选）：
          </div>
          <div className="flex flex-wrap gap-1.5">
            {UNEVALUABLE_REASONS.map((r) => {
              const active = reasons.includes(r.key);
              return (
                <button
                  key={r.key}
                  type="button"
                  onClick={() =>
                    onChange({
                      unevaluableReasons: active
                        ? reasons.filter((x) => x !== r.key)
                        : [...reasons, r.key],
                    })
                  }
                  className={`rounded-full border px-2.5 py-1 text-xs transition ${
                    active
                      ? "border-amber-500 bg-amber-100 font-medium text-amber-700"
                      : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                  }`}
                >
                  {r.label}
                </button>
              );
            })}
          </div>
          <textarea
            value={note}
            onChange={(e) => onChange({ unevaluableNote: e.target.value })}
            rows={2}
            placeholder="补充说明（可选）：如「接电话的是男性，模型一直叫妈妈，文本无法识别性别」"
            className="mt-2 w-full resize-none rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-amber-500"
          />
        </div>
      ) : null}
    </div>
  );
}

/** 「未转化根本原因」标注编辑区：环节单选（加微信/搜小程序/支付）+ 备注 */
function UnconvertedReasonField({
  stage,
  note,
  onChange,
}: {
  stage: string | null;
  note: string;
  onChange: (patch: {
    unconvertedStage?: string | null;
    unconvertedNote?: string;
  }) => void;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-zinc-700">
        未转化根本原因
      </label>
      <div className="flex flex-wrap gap-1.5">
        {UNCONVERTED_STAGES.map((s) => {
          const active = stage === s;
          return (
            <button
              key={s}
              type="button"
              onClick={() => onChange({ unconvertedStage: active ? null : s })}
              className={`rounded-full border px-2.5 py-1 text-xs transition ${
                active
                  ? "border-indigo-500 bg-indigo-100 font-medium text-indigo-700"
                  : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
              }`}
            >
              {s}
            </button>
          );
        })}
      </div>
      <textarea
        value={note}
        onChange={(e) => onChange({ unconvertedNote: e.target.value })}
        rows={2}
        placeholder="备注（可选）：如「引导加微信时被拒绝，家长表示稍后再看」"
        className="mt-2 w-full resize-none rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
      />
    </div>
  );
}

function WorkInner() {
  const { identity } = useIdentity();
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const itemId = Number.parseInt(params.id, 10);
  // 审查模式：任务管理点「审查」跳转进来（?mode=review），页面为审查工作台形态
  const searchParams = useSearchParams();
  const reviewMode = searchParams.get("mode") === "review";
  // 仅保留管理员角色（LDAP 登录），存在身份即管理员
  const isAdmin = identity != null;

  const [item, setItem] = useState<ItemDetail | null>(null);
  const [turns, setTurns] = useState<(Turn & { startSec: number | null })[]>(
    [],
  );
  const [drafts, setDrafts] = useState<DraftLabel[]>([]);
  // 本地审查决策的实时镜像（load() 静默刷新后用于把「未提交的通过/拒绝」重新覆盖回 drafts，
  // 避免刷新后已点的结论从已标注列表 / 审查结论区消失，导致重复点击）
  const reviewDecisionsRef = useRef<
    Map<
      number,
      {
        decision: "approved" | "rejected";
        reason: string;
        rejectType: RejectType | null;
      }
    >
  >(new Map());
  const [activeTurn, setActiveTurn] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{
    msg: string;
    type: "ok" | "err";
  } | null>(null);
  const [customTags, setCustomTags] = useState<TagRow[]>([]);
  const [newTag, setNewTag] = useState("");
  const [showAddTag, setShowAddTag] = useState(false);
  // 音频：锚点表（turnIndex -> startSec | null）+ 轮次跳转请求
  const [anchors, setAnchors] = useState<{ [k: number]: number | null }>({});
  const [seekRequest, setSeekRequest] = useState<{
    turnIndex: number;
    nonce: number;
  } | null>(null);
  const [dirtyAnchors, setDirtyAnchors] = useState(false);
  const seekNonceRef = useRef(0);
  // AI 预标注结果（suggested 的展示为可采纳建议）
  const [aiLabels, setAiLabels] = useState<AiLabel[]>([]);
  const [aiRunning, setAiRunning] = useState(false);
  // 工作台内上一条/下一条快捷切换：与当前可见范围一致的任务项序列
  const [siblings, setSiblings] = useState<SiblingItem[]>([]);
  // 加入评测集：可选评测集列表 + 当前展开菜单所在轮次（按轮次粒度加入）
  const [evalsetOptions, setEvalsetOptions] = useState<
    { id: number; name: string; itemCount?: number }[]
  >([]);
  const [evalsetMenuTurn, setEvalsetMenuTurn] = useState<number | null>(null);

  // 轮次气泡 DOM 引用：点击右侧「已标注」列表项时，左侧对话区平滑滚动定位到对应轮次
  const turnElsRef = useRef<Map<number, HTMLDivElement | null>>(new Map());
  const scrollToTurn = useCallback((turnIndex: number) => {
    const el = turnElsRef.current.get(turnIndex);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  // 可编辑：非 approved 任何人可编辑；approved 仅管理员（adminEdit 通道）
  const canEdit = item ? item.status !== "approved" || isAdmin : false;

  // 规则集以 DB 配置为准（管理员在「标注规则」页维护），按「归类 → 二级分类」分组展示
  const ruleGroups = useMemo(() => groupRuleTags(customTags), [customTags]);
  const ruleDescMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of customTags) m.set(t.name, t.description);
    return m;
  }, [customTags]);

  const currentItemIdRef = useRef(itemId);
  currentItemIdRef.current = itemId;

  // silent=true 时仅静默刷新数据，不触发全局 loading（避免整页卸载重挂导致音频中断、滚动位置丢失）
  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetch(`/api/task-items/${itemId}/labels`);
        const data = await res.json();
        if (currentItemIdRef.current !== itemId) return;
        if (data.success && String(data.item?.id) === String(itemId)) {
          setItem(data.item);
          setTurns(data.turns);
          // 从轮次数据重建锚点表
          const anchorMap: { [k: number]: number | null } = {};
          for (const t of data.turns as (Turn & {
            startSec: number | null;
          })[]) {
            anchorMap[t.turnIndex] = t.startSec ?? null;
          }
          setAnchors(anchorMap);
          setDirtyAnchors(false);
          const nextDrafts: DraftLabel[] = (data.labels as SavedLabel[]).map(
            (l) => ({
              id: l.id,
              turnIndex: l.turnIndex,
              speaker: l.speaker as "assistant" | "user",
              problemTypes: l.problemTypes ?? [],
              severity: (SEVERITIES as readonly string[]).includes(l.severity)
                ? (l.severity as "低" | "中" | "高")
                : "中",
              comment: l.comment ?? "",
              expectedBehavior: l.expectedBehavior ?? "",
              contextRange: l.contextRange ?? { mode: "full" },
              missed: l.missed ?? false,
              reviewDecision: l.reviewDecision ?? null,
              reviewReason: l.reviewReason ?? null,
              rejectType: l.rejectType ?? null,
              reviewedBy: l.reviewedBy ?? null,
              inEvalset: l.inEvalset ?? false,
              evalsets: l.evalsets ?? [],
              unevaluable: l.unevaluable ?? false,
              unevaluableReasons: l.unevaluableReasons ?? [],
              unevaluableNote: l.unevaluableNote ?? "",
              unconvertedStage: l.unconvertedStage ?? null,
              unconvertedNote: l.unconvertedNote ?? "",
            }),
          );
          // 静默刷新（补标漏标/保存修改/加入评测集等）后，服务端还没有本地未提交的通过/拒绝结论；
          // 这里把本地决策重新覆盖回 drafts，避免「前面已点的结论丢失、需要重复点击」。
          for (const d of nextDrafts) {
            const localDec = reviewDecisionsRef.current.get(d.turnIndex);
            if (localDec) {
              d.reviewDecision = localDec.decision;
              d.reviewReason = localDec.reason.trim() || null;
              d.rejectType =
                localDec.decision === "rejected" ? localDec.rejectType : null;
            }
          }
          setDrafts(nextDrafts);
        }
      } catch {
        // 静默刷新失败时保留现有数据，不打断当前操作
      } finally {
        if (!silent && currentItemIdRef.current === itemId) setLoading(false);
      }
    },
    [itemId],
  );

  const loadAiLabels = useCallback(async () => {
    try {
      const res = await fetch(`/api/task-items/${itemId}/ai-labels`);
      const data = await res.json();
      if (data.success) setAiLabels(data.aiLabels as AiLabel[]);
    } catch {
      // AI 结果加载失败不阻塞主流程
    }
  }, [itemId]);

  // 切换任务项（上一条/下一条）时重置选中轮次与音频跳转请求
  useEffect(() => {
    setActiveTurn(null);
    setSeekRequest(null);
  }, [itemId]);

  // 拉取同范围任务项列表（全员管理员视角：全量任务项），
  // 用于工作台内「上一条/下一条」快捷切换，不必跳出重新选择
  const siblingScope = identity ? "all=1" : null;
  useEffect(() => {
    if (!siblingScope) return;
    let cancelled = false;
    fetch(`/api/task-items?${siblingScope}`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && d.success) {
          setSiblings(
            (
              d.items as {
                id: number;
                taskTitle: string;
                status: TaskItemStatus;
                sessionInfo: { userId: string };
              }[]
            ).map((it) => ({
              id: it.id,
              taskTitle: it.taskTitle,
              userId: it.sessionInfo.userId,
              status: it.status,
            })),
          );
        }
      })
      .catch(() => {
        // 列表拉取失败不影响单条标注
      });
    return () => {
      cancelled = true;
    };
    // itemId 变化（上一条/下一条切换、保存后自动跳转）时重新拉取，保持状态标签新鲜
  }, [siblingScope, itemId]);

  // 当前项在序列中的位置与相邻项
  const sibIndex = useMemo(
    () => siblings.findIndex((s) => s.id === itemId),
    [siblings, itemId],
  );
  const prevItem = sibIndex > 0 ? siblings[sibIndex - 1] : null;
  const nextItem =
    sibIndex >= 0 && sibIndex < siblings.length - 1
      ? siblings[sibIndex + 1]
      : null;

  const goToItem = (id: number) => {
    if (id === itemId || Number.isNaN(id)) return;
    router.push(`/annotate/work/${id}`);
  };

  // 返回任务管理时携带来源上下文：任务管理页据此展开对应任务并滚动定位到该条数据
  const backToTasksHref = useMemo(() => {
    if (item?.taskId && !Number.isNaN(itemId)) {
      return `/admin/tasks?task=${item.taskId}&item=${itemId}`;
    }
    return "/admin/tasks";
  }, [item?.taskId, itemId]);

  useEffect(() => {
    if (!Number.isNaN(itemId)) {
      load();
      loadAiLabels();
    }
    fetch("/api/custom-tags")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setCustomTags(d.tags as TagRow[]);
      });
  }, [itemId, load, loadAiLabels]);

  // 运行 AI 预标注（标注台内也可直接触发）
  const runAi = async () => {
    if (aiRunning) return;
    setAiRunning(true);
    try {
      const res = await fetch(`/api/task-items/${itemId}/ai-labels`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (data.success) {
        showToast(`AI 预标注完成：${data.validCount} 条建议`, "ok");
        await loadAiLabels();
      } else {
        showToast(data.error ?? "AI 预标注失败", "err");
      }
    } catch {
      showToast("网络错误", "err");
    }
    setAiRunning(false);
  };

  // 采纳单条 AI 建议 → 直接写入草稿（人工可继续修改后保存/提交）
  const acceptAi = async (al: AiLabel) => {
    try {
      const res = await fetch(`/api/ai-queue/${itemId}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          labelId: al.id,
          decision: "accept",
          reviewer: identity?.name ?? "",
        }),
      });
      const data = await res.json();
      if (data.success) {
        showToast("已采纳 AI 建议（草稿态，可继续修改）", "ok");
        // silent=true：静默刷新，避免 setLoading 触发整页卸载重挂（表现为"页面刷新"，
        // 音频中断、滚动位置丢失）。与 load 注释中的静默刷新约定一致。
        await Promise.all([load(true), loadAiLabels()]);
      } else {
        showToast(data.error ?? "采纳失败", "err");
      }
    } catch {
      showToast("网络错误", "err");
    }
  };

  // 忽略单条 AI 建议
  const dismissAi = async (al: AiLabel) => {
    try {
      const res = await fetch(`/api/ai-queue/${itemId}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          labelId: al.id,
          decision: "dismiss",
          reviewer: identity?.name ?? "",
        }),
      });
      const data = await res.json();
      if (data.success) {
        showToast("已忽略该 AI 建议", "ok");
        await loadAiLabels();
      } else {
        showToast(data.error ?? "操作失败", "err");
      }
    } catch {
      showToast("网络错误", "err");
    }
  };

  const showToast = (msg: string, type: "ok" | "err") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const labeledTurns = useMemo(
    () => new Set(drafts.map((d) => d.turnIndex)),
    [drafts],
  );

  const upsertDraft = (d: DraftLabel) => {
    setDrafts((prev) => {
      const idx = prev.findIndex((p) => p.turnIndex === d.turnIndex);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = d;
        return next;
      }
      return [...prev, d];
    });
  };

  const removeDraft = (turnIndex: number) => {
    setDrafts((prev) => prev.filter((p) => p.turnIndex !== turnIndex));
  };

  const addTag = async () => {
    const name = newTag.trim();
    if (!name) return;
    const res = await fetch("/api/custom-tags", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = await res.json();
    if (data.success) {
      setCustomTags(data.tags as TagRow[]);
      showToast(`规则「${name}」已添加`, "ok");
    }
    setNewTag("");
    setShowAddTag(false);
  };

  const doSave = async (action: "save" | "submit") => {
    if (!identity || !item) return;
    if (action === "submit") {
      const incomplete = drafts.find(
        (d) => d.problemTypes.length === 0 || !d.comment.trim(),
      );
      if (incomplete) {
        return showToast(
          `第 ${incomplete.turnIndex} 轮标注不完整：需勾选问题类型并填写原因`,
          "err",
        );
      }
      // 支持无问题提交：没有任何标注时，二次确认后按「无问题」结论提交
      if (drafts.length === 0) {
        const confirmed = await confirmDialog({
          title: "按「无问题」结论提交？",
          description: "当前会话未标注任何问题，将按「无问题」结论提交。",
          confirmText: "确定提交",
        });
        if (!confirmed) return;
      }
    }
    // 已通过的任务项：管理员修改走 adminEdit 通道（只保存草稿语义，不改状态）
    const effectiveAction: "save" | "submit" =
      item.status === "approved" ? "save" : action;
    if (item.status === "approved" && !isAdmin) {
      return showToast("该任务已审查通过，仅管理员可修改", "err");
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/task-items/${itemId}/labels`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: effectiveAction,
          adminEdit: item.status === "approved",
          // 署名实际操作人：管理员代标/修改他人任务时记录管理员自己
          annotator: identity.name,
          labels: drafts.map((d) => ({
            turnIndex: d.turnIndex,
            speaker: d.speaker,
            problemTypes: d.problemTypes,
            severity: d.severity,
            comment: d.comment,
            expectedBehavior: d.expectedBehavior,
            contextRange: d.contextRange,
            unevaluable: d.unevaluable === true,
            unevaluableReasons: d.unevaluableReasons ?? [],
            unevaluableNote: d.unevaluableNote ?? null,
            unconvertedStage: d.unconvertedStage ?? null,
            unconvertedNote: d.unconvertedNote ?? null,
          })),
        }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(
          item.status === "approved"
            ? "修改已保存（评测集同步更新）"
            : action === "submit"
              ? data.autoApproved
                ? "已提交：免审查任务，标注已直接进入评测集"
                : "已提交，正在返回任务列表…"
              : "草稿已保存",
          "ok",
        );
        // 提交成功：返回任务列表（列表页按返回参数恢复展开状态与滚动位置）；
        // 草稿保存 / 管理员修改已通过任务：停留在工作台继续编辑
        if (action === "submit" && item.status !== "approved") {
          setTimeout(() => router.push(backToTasksHref), 600);
        } else if (nextItem) {
          // 草稿保存后自动展示下一条数据，便于连续录标
          setTimeout(() => goToItem(nextItem.id), 600);
        } else {
          load();
        }
      } else {
        showToast(data.error ?? "保存失败", "err");
      }
    } finally {
      setSaving(false);
    }
  };

  // 点击轮次：普通模式下选中轮次并请求音频跳转；仅 AI 轮次可标注，用户轮次只跳转音频并提示
  const handleTurnClick = (turnIndex: number) => {
    const turn = turns.find((t) => t.turnIndex === turnIndex);
    if (turn && turn.role !== "assistant") {
      // 用户轮次：仍跳转音频方便对照，但不进入标注面板
      setSeekRequest({ turnIndex, nonce: ++seekNonceRef.current });
      showToast(
        `第 ${turnIndex} 轮是用户发言，标注只能打在 AI 轮次（已跳到该轮音频位置）`,
        "err",
      );
      return;
    }
    setActiveTurn(turnIndex);
    setSeekRequest({ turnIndex, nonce: ++seekNonceRef.current });
  };
  // ====== 审查模式（?mode=review）======
  // 本地审查决策：turnIndex → { decision, reason, rejectType }（仅本地暂存，点击「完成审查」时统一提交到服务端）
  const [reviewDecisions, setReviewDecisions] = useState<
    Map<
      number,
      {
        decision: "approved" | "rejected";
        reason: string;
        rejectType: RejectType | null;
      }
    >
  >(new Map());
  const [reviewSaving, setReviewSaving] = useState(false);
  // 本地决策与已保存服务端结论是否有差异（用于提示「待完成审查提交」）
  const [reviewDirty, setReviewDirty] = useState(false);
  // 保持 ref 与 reviewDecisions 状态同步，供 load() 刷新后覆盖回 drafts
  useEffect(() => {
    reviewDecisionsRef.current = reviewDecisions;
  }, [reviewDecisions]);

  // ====== 页内确认弹窗（替代 window.confirm）======
  // 平台预览在 sandbox iframe 中运行，window.confirm 被浏览器静默拦截（返回 false 且不弹窗），
  // 导致「完成审查」等操作看起来点了没反应。改用页内 ConfirmDialog。
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const confirmRef = useRef<((ok: boolean) => void) | null>(null);
  const confirmDialog = (opts: ConfirmOptions): Promise<boolean> =>
    new Promise((resolve) => {
      confirmRef.current = resolve;
      setConfirmState({ ...opts, resolve } as ConfirmState);
    });
  const handleConfirmClose = (ok: boolean) => {
    setConfirmState(null);
    confirmRef.current?.(ok);
    confirmRef.current = null;
  };

  // 当前选中轮次的标注（审查模式下用于判定「已标注轮次 vs 补标轮次」）
  const activeReviewDraft =
    activeTurn !== null ? drafts.find((d) => d.turnIndex === activeTurn) : null;

  // 从已加载标注初始化本地决策（进入审查模式 / load 后）
  useEffect(() => {
    if (!reviewMode) return;
    const m = new Map<
      number,
      {
        decision: "approved" | "rejected";
        reason: string;
        rejectType: RejectType | null;
      }
    >();
    for (const d of drafts) {
      // 漏标条目（missed）由补标动作写入服务端时即为「拒绝/打回依据」，不需要审查人再决策，
      // 因此不进入本地决策表，避免被误当成「未决策」或污染完成审查的校验。
      if (!d.missed && d.reviewDecision && !m.has(d.turnIndex)) {
        // 注意：drafts 按 turnIndex 组织，同轮只保留一条；用 turnIndex 作 key 简化 UI 绑定
        m.set(d.turnIndex, {
          decision: d.reviewDecision,
          reason: d.reviewReason ?? "",
          rejectType: d.rejectType ?? null,
        });
      }
    }
    setReviewDecisions(m);
    // 仅在进入审查模式或 drafts 全量刷新时初始化
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewMode, item?.id]);

  // 兜底：把某轮「已点但未提交」的本地审查结论直接覆盖回 drafts。
  // 用于加入/移除评测集等操作后——load(true) 内部虽会按 reviewDecisionsRef 整体恢复，
  // 但 ref 依赖 useEffect 与 state 的同步时序；这里在刷新完成后针对目标轮再覆盖一次，
  // 确保「先点通过，再加评测集」等操作序列下结论不丢失。
  const reapplyLocalReviewDecision = (turnIndex: number) => {
    const localDec = reviewDecisionsRef.current.get(turnIndex);
    if (!localDec) return;
    setDrafts((prev) =>
      prev.map((d) =>
        d.turnIndex === turnIndex
          ? {
              ...d,
              reviewDecision: localDec.decision,
              reviewReason: localDec.reason.trim() || null,
              rejectType:
                localDec.decision === "rejected" ? localDec.rejectType : null,
            }
          : d,
      ),
    );
  };

  // 更新单轮本地审查决策（不提交服务端；点击「完成审查」时统一提交）
  const updateReviewDecision = (
    turnIndex: number,
    value: {
      decision: "approved" | "rejected";
      reason: string;
      rejectType: RejectType | null;
    },
  ) => {
    setReviewDecisions((prev) => {
      const next = new Map(prev);
      next.set(turnIndex, {
        decision: value.decision,
        reason: value.reason,
        rejectType: value.decision === "rejected" ? value.rejectType : null,
      });
      return next;
    });
    setReviewDirty(true);
    setDrafts((prev) =>
      prev.map((d) =>
        d.turnIndex === turnIndex
          ? {
              ...d,
              reviewDecision: value.decision,
              reviewReason: value.reason.trim() || null,
              rejectType:
                value.decision === "rejected" ? value.rejectType : null,
              // 「标注原因不合理」：审查人重新填写后，本地同步覆盖标注原因（提交时由服务端落库）
              comment:
                value.decision === "rejected" &&
                value.rejectType === "unreasonable_reason"
                  ? value.reason.trim()
                  : d.comment,
              reviewedBy: identity?.name ?? null,
            }
          : d,
      ),
    );
  };

  // 审查模式保存对已有标注的修改：服务端按轮次保留漏标/审查结论/评测集标记，
  // 保存后全量 load 刷新 label id（审查结论区按钮依赖最新 id）。
  // overrideDrafts：删除场景下传入「删除后」的草稿列表（state 更新异步，闭包里还是旧值）
  const saveReviewEdits = async (overrideDrafts?: DraftLabel[]) => {
    if (!item) return;
    const payload = overrideDrafts ?? drafts;
    setSaving(true);
    try {
      const res = await fetch(`/api/task-items/${itemId}/labels`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          mode: "review", // 保留审查字段，不触发状态流转
          adminEdit: item.status === "approved",
          labels: payload.map((d) => ({
            turnIndex: d.turnIndex,
            speaker: d.speaker,
            problemTypes: d.problemTypes,
            severity: d.severity,
            comment: d.comment,
            expectedBehavior: d.expectedBehavior,
            contextRange: d.contextRange,
            unevaluable: d.unevaluable === true,
            unevaluableReasons: d.unevaluableReasons ?? [],
            unevaluableNote: d.unevaluableNote ?? null,
            unconvertedStage: d.unconvertedStage ?? null,
            unconvertedNote: d.unconvertedNote ?? null,
          })),
        }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(
          overrideDrafts
            ? "该轮标注已删除"
            : "标注修改已保存（漏标与审查结论已保留）",
          "ok",
        );
        // 静默刷新：非静默 load 会触发整页 loading 重挂，reviewDecisions 状态被重置，
        // 导致「已点但未提交（完成审查）」的通过/拒绝结论丢失、需要重新点击
        await load(true);
      } else {
        showToast(data.error ?? "保存失败", "err");
      }
    } catch {
      showToast("网络错误", "err");
    } finally {
      setSaving(false);
    }
  };

  // 审查模式补标：保存新标注并自动标记漏标（missed=true，视为标错依据）
  const saveMissedLabel = async (d: DraftLabel) => {
    if (d.problemTypes.length === 0 || !d.comment.trim()) {
      return showToast("补标需勾选问题类型并填写原因", "err");
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/task-items/${itemId}/label-review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          missed: [
            {
              turnIndex: d.turnIndex,
              speaker: d.speaker,
              problemTypes: d.problemTypes,
              severity: d.severity,
              comment: d.comment || undefined,
              expectedBehavior: d.expectedBehavior || undefined,
              contextRange: d.contextRange,
            },
          ],
        }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(
          `已补标第 ${d.turnIndex} 轮并记为漏标（将展示给标注人）`,
          "ok",
        );
        // 静默刷新：避免整页重挂重置 reviewDecisions，丢失已点未提交的审查结论
        await load(true);
        return true;
      }
      showToast(data.error ?? "补标失败", "err");
      return false;
    } catch {
      showToast("网络错误", "err");
      return false;
    } finally {
      setSaving(false);
    }
  };

  // 完成审查：全部决策后结束（有拒绝/漏标 → 打回，全通过 → 通过）
  const finishReview = async () => {
    // 漏标条目（missed）在补标写入服务端时已记为「拒绝/打回依据」，无需审查人再点通过/拒绝；
    // 因此「未决策」校验与结论提交都只针对非漏标的原始标注。
    const targets = drafts.filter((d) => !d.missed);
    const undecided = targets.filter((d) => !reviewDecisions.has(d.turnIndex));
    if (undecided.length > 0) {
      return showToast(
        `还有 ${undecided.length} 轮标注未决策（通过或拒绝）`,
        "err",
      );
    }
    const noReason = targets.find((d) => {
      const v = reviewDecisions.get(d.turnIndex);
      return v?.decision === "rejected" && !v.reason.trim();
    });
    if (noReason) {
      return showToast("拒绝的轮次必须填写理由", "err");
    }
    const noRejectType = targets.find((d) => {
      const v = reviewDecisions.get(d.turnIndex);
      return (
        v?.decision === "rejected" &&
        v.rejectType !== "wrong_problem_type" &&
        v.rejectType !== "unreasonable_reason"
      );
    });
    if (noRejectType) {
      return showToast(
        "拒绝的轮次必须选择分类（问题分类不通过 / 标注原因不合理）",
        "err",
      );
    }
    if (
      !(await confirmDialog({
        title: "确认完成审查？",
        description: "有拒绝/漏标时该条数据将打回给标注人重标。",
        confirmText: "完成审查",
      }))
    )
      return;
    // 先把本地决策全部同步到服务端（含修改过的理由），再 finish
    setReviewSaving(true);
    try {
      const decisionsPayload = targets.map((d) => {
        const dec = reviewDecisions.get(d.turnIndex)!;
        return {
          labelId: d.id,
          decision: dec.decision,
          reason: dec.reason,
          ...(dec.decision === "rejected"
            ? { rejectType: dec.rejectType }
            : {}),
        };
      });
      const res = await fetch(`/api/task-items/${itemId}/label-review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decisions: decisionsPayload, finish: true }),
      });
      const data = await res.json();
      if (data.success) {
        setReviewDirty(false);
        showToast(
          data.reworkRequired
            ? "审查完成：存在拒绝/漏标，已打回给标注人重标"
            : "审查完成：标注全部通过，已进入评测集",
          "ok",
        );
        setTimeout(() => router.push(backToTasksHref), 800);
      } else {
        showToast(data.error ?? "完成审查失败", "err");
      }
    } catch {
      showToast("网络错误", "err");
    } finally {
      setReviewSaving(false);
    }
  };

  const missedCount = drafts.filter((d) => d.missed).length;
  // 漏标条目无需审查人点通过/拒绝，不计入「未决策」；只有非漏标的原始标注才必须逐轮决策
  const reviewUndecided = reviewMode
    ? drafts.filter((d) => !d.missed && !reviewDecisions.has(d.turnIndex))
        .length
    : 0;

  // 加入/取消加入评测集：已加入的评测集再次点击为取消加入（以 task_item_id + turn_index 为粒度）
  const addToEvalset = async (
    turnIndex: number,
    evalsetId: number,
    evalsetName: string,
    joined: boolean,
  ) => {
    setEvalsetMenuTurn(null);
    setSaving(true);
    try {
      if (joined) {
        // 已加入 → 取消加入
        const res = await fetch(
          `/api/evalsets/${evalsetId}/items?taskItemId=${itemId}&turnIndex=${turnIndex}`,
          { method: "DELETE" },
        );
        const data = await res.json();
        if (data.success) {
          showToast(`第 ${turnIndex} 轮已从「${evalsetName}」移除`, "ok");
          await load(true); // 静默刷新：不整页重挂，保持音频播放与滚动位置
          reapplyLocalReviewDecision(turnIndex);
        } else {
          showToast(data.error ?? "移除失败", "err");
        }
      } else {
        // 未加入 → 加入
        const res = await fetch(`/api/task-items/${itemId}/add-to-evalset`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ evalsetId, turnIndexes: [turnIndex] }),
        });
        const data = await res.json();
        if (data.success) {
          showToast(
            data.added > 0
              ? `第 ${turnIndex} 轮已加入「${evalsetName}」（本次 ${data.added} 条）`
              : `第 ${turnIndex} 轮已在「${evalsetName}」中，无需重复加入`,
            "ok",
          );
          await load(true); // 静默刷新：不整页重挂，保持音频播放与滚动位置
          reapplyLocalReviewDecision(turnIndex);
        } else {
          showToast(data.error ?? "加入评测集失败", "err");
        }
      }
    } catch {
      showToast("网络错误", "err");
    } finally {
      setSaving(false);
    }
  };

  // 打开某轮的评测集选择菜单（每次打开都重新拉取，保证加入/移出后 itemCount 与成员状态实时）
  const toggleEvalsetMenu = async (turnIndex: number) => {
    if (evalsetMenuTurn === turnIndex) {
      setEvalsetMenuTurn(null);
      return;
    }
    try {
      const res = await fetch("/api/evalsets");
      const data = await res.json();
      if (data.success) setEvalsetOptions(data.evalsets ?? []);
    } catch {
      // 拉取失败仍展示上次列表/空态
    }
    setEvalsetMenuTurn(turnIndex);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-zinc-400">
        加载中…
      </div>
    );
  }
  if (!item) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3">
        <p className="text-zinc-500">任务项不存在</p>
        <Link
          href={backToTasksHref}
          className="text-indigo-600 hover:underline"
        >
          返回任务管理
        </Link>
      </div>
    );
  }

  const activeDraft =
    activeTurn !== null ? drafts.find((d) => d.turnIndex === activeTurn) : null;
  const activeTurnData =
    activeTurn !== null ? turns.find((t) => t.turnIndex === activeTurn) : null;

  return (
    <div className="flex h-screen flex-col bg-zinc-100">
      {/* 顶栏 */}
      <header className="flex items-center justify-between bg-slate-900 px-6 py-3 text-white">
        <div className="flex items-center gap-3">
          {/* 返回动线：管理员统一回任务管理 */}
          <Link
            href={backToTasksHref}
            className="text-sm text-zinc-300 hover:text-white"
          >
            ← 任务管理
          </Link>
          <div className="text-sm">
            <span className="font-semibold">{item.taskTitle}</span>
            <span className="ml-2 text-zinc-400">
              用户 {item.userId} · {item.callTime ?? ""}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          {/* 工作台内上一条/下一条快捷切换：无需跳出重新选择 */}
          <div className="mr-1 flex items-center gap-1">
            <button
              onClick={() => prevItem && goToItem(prevItem.id)}
              disabled={!prevItem}
              title={
                prevItem
                  ? `上一条：${prevItem.taskTitle} · 用户 ${prevItem.userId}`
                  : "已经是第一条"
              }
              className="inline-flex items-center gap-0.5 rounded-lg border border-white/25 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <IconChevronLeft className="h-3.5 w-3.5" strokeWidth={2} />
              上一条
            </button>
            {sibIndex >= 0 ? (
              <span className="text-xs text-zinc-400">
                {sibIndex + 1}/{siblings.length}
              </span>
            ) : null}
            <button
              onClick={() => nextItem && goToItem(nextItem.id)}
              disabled={!nextItem}
              title={
                nextItem
                  ? `下一条：${nextItem.taskTitle} · 用户 ${nextItem.userId}`
                  : "已经是最后一条"
              }
              className="inline-flex items-center gap-0.5 rounded-lg border border-white/25 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35"
            >
              下一条
              <IconChevronRight className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
          {item.status === "rejected" && item.rejectNote ? (
            <span className="rounded-lg bg-red-500/20 px-3 py-1 text-xs text-red-300">
              驳回原因：{item.rejectNote}
            </span>
          ) : null}
          {item.status === "approved" ? (
            <span className="rounded-lg bg-emerald-500/20 px-3 py-1 text-xs text-emerald-300">
              已审查通过{item.needsReview === false ? "（免审查任务）" : ""}
              {isAdmin ? "（管理员可修改）" : ""}
            </span>
          ) : null}
          {item.status !== "approved" && item.needsReview === false ? (
            <span
              className="rounded-lg bg-sky-500/20 px-3 py-1 text-xs text-sky-300"
              title="该任务发布时设置为免审查：提交后标注直接进入评测集"
            >
              免审查任务 · 提交即入评测集
            </span>
          ) : null}
          <span className="text-xs text-zinc-400">
            已标注 {drafts.length} 轮
          </span>
          {reviewMode ? (
            <>
              <span
                className="rounded-lg bg-orange-400/20 px-3 py-1 text-xs text-orange-300"
                title="审查模式：点击轮次审查标注；点击未标注轮次补标会记为漏标"
              >
                审查模式{missedCount > 0 ? ` · 漏标 ${missedCount}` : ""}
                {reviewUndecided > 0 ? ` · 未决策 ${reviewUndecided}` : ""}
              </span>
              <button
                onClick={() => void finishReview()}
                disabled={reviewSaving || saving || reviewUndecided > 0}
                title={
                  reviewUndecided > 0
                    ? `还有 ${reviewUndecided} 轮标注未决策`
                    : reviewDirty
                      ? "存在未提交的审查决策，点击完成审查后统一提交"
                      : "完成审查"
                }
                className="rounded-lg bg-orange-500 px-4 py-1.5 text-sm font-medium hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {reviewSaving || saving
                  ? "提交中…"
                  : reviewDirty
                    ? "完成审查（待提交）"
                    : "完成审查"}
              </button>
            </>
          ) : null}
          {!reviewMode && canEdit ? (
            <>
              <button
                onClick={() => doSave("save")}
                disabled={saving}
                className="rounded-lg border border-white/30 px-4 py-1.5 text-sm hover:bg-white/10 disabled:opacity-50"
              >
                保存草稿
              </button>
              {item.status !== "approved" ? (
                <button
                  onClick={() => doSave("submit")}
                  disabled={saving}
                  className="rounded-lg bg-indigo-500 px-4 py-1.5 text-sm font-medium hover:bg-indigo-400 disabled:opacity-50"
                >
                  {item.needsReview === false ? "提交（直接进评测集）" : "提交"}
                </button>
              ) : null}
            </>
          ) : null}
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col">
        {/* 音频栏：上传/播放/校准 + 轮次跳转 */}
        <AudioBar
          sessionId={item.sessionId}
          audioUrl={item.audioUrl}
          audioName={item.audioName}
          recordUrl={item.recordUrl}
          turns={turns}
          anchors={anchors}
          seekRequest={seekRequest}
          fallbackDuration={item.durationSec}
          onAnchorsChange={(next) => {
            setAnchors(next);
            setDirtyAnchors(true);
          }}
          onUpload={load}
        />
        <div className="flex min-h-0 flex-1">
          {/* 左：对话轮次 */}
          <div className="min-w-0 flex-1 overflow-y-auto p-5">
            <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-white p-3 text-xs text-zinc-500 shadow-sm">
              <span>
                来源：{item.leadsSource ?? "-"} · 机器人 {item.robotId ?? "-"} ·
                时长 {item.durationSec ?? "-"}s
              </span>
              {canEdit && item.status !== "approved" ? (
                <button
                  onClick={runAi}
                  disabled={aiRunning}
                  className="ml-auto rounded-lg border border-sky-300 bg-sky-50 px-3 py-1 text-xs font-medium text-sky-600 hover:bg-sky-100 disabled:opacity-50"
                  title="AI 按规则 Prompt 预标注本会话，结果需人工确认"
                >
                  {aiRunning ? (
                    <span className="inline-flex items-center gap-1">
                      <IconBotBadge className="h-3.5 w-3.5" />
                      AI 标注中…
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <IconBotBadge className="h-3.5 w-3.5" />
                      AI 预标注
                    </span>
                  )}
                </button>
              ) : null}
            </div>
            <KnowledgeRequestHistory key={`${itemId}-${aiRunning}`} itemId={Number(itemId)} />
            <div className="space-y-3 pb-6">
              {String(item.id) === String(itemId) && (
                <details key={item.id} className="mb-4 rounded-lg border p-3">
                  <summary className="cursor-pointer text-sm font-medium">user prompt</summary>
                  <div className="mt-2 whitespace-pre-wrap break-words text-sm">{item.userPrompt ?? "未提供 user prompt"}</div>
                </details>
              )}
              {turns.map((t) => {
                const anchored = typeof anchors[t.turnIndex] === "number";
                const aiSuggestion = aiLabels.find(
                  (a) =>
                    a.turnIndex === t.turnIndex && a.status === "suggested",
                );
                const aiSuggested = !!aiSuggestion;
                const draft = drafts.find((d) => d.turnIndex === t.turnIndex);
                // 「加入评测集」入口：放在 AI 轮次上（标注粒度 = 轮次），已标注即可加；点开下拉选择评测集
                const showEvalsetEntry =
                  t.role === "assistant" &&
                  (!!draft || activeTurn === t.turnIndex);
                return (
                  <div
                    key={t.turnIndex}
                    ref={(el) => {
                      turnElsRef.current.set(t.turnIndex, el);
                    }}
                  >
                    <TurnBubble
                      turn={t}
                      labeled={labeledTurns.has(t.turnIndex)}
                      active={activeTurn === t.turnIndex}
                      aiSuggested={aiSuggested}
                      anchored={item.audioUrl ? anchored : undefined}
                      startSec={
                        item.audioUrl ? (anchors[t.turnIndex] ?? null) : null
                      }
                      infoExtra={
                        showEvalsetEntry && canEdit ? (
                          <div className="relative">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                void toggleEvalsetMenu(t.turnIndex);
                              }}
                              disabled={saving}
                              className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-xs font-medium ${
                                draft?.inEvalset
                                  ? "bg-sky-500/15 text-sky-500 hover:bg-sky-500/25"
                                  : "bg-zinc-100 text-zinc-500 hover:bg-sky-100 hover:text-sky-600"
                              } disabled:cursor-not-allowed disabled:opacity-40`}
                              title={
                                draft?.inEvalset
                                  ? "该轮已加入评测集，可继续加入其他评测集"
                                  : "把该轮标注（含全部上文）加入指定评测集"
                              }
                            >
                              {draft?.inEvalset ? "已入评测集" : "加入评测集"}
                              <span className="text-[10px]">▾</span>
                            </button>
                            {evalsetMenuTurn === t.turnIndex ? (
                              <>
                                {/* 点击其他区域关闭菜单 */}
                                <div
                                  className="fixed inset-0 z-40"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEvalsetMenuTurn(null);
                                  }}
                                />
                                <div className="absolute left-0 top-full z-50 mt-1 w-60 rounded-xl border border-zinc-200 bg-white p-1.5 text-zinc-700 shadow-xl">
                                  <div className="px-2 pb-1 pt-0.5 text-[11px] text-zinc-400">
                                    选择评测集（第 {t.turnIndex} 轮）
                                  </div>
                                  {evalsetOptions.length === 0 ? (
                                    <p className="px-2 py-3 text-center text-xs text-zinc-400">
                                      暂无评测集，请先到「评测集」目录新建
                                    </p>
                                  ) : (
                                    evalsetOptions.map((e) => {
                                      const joined = (
                                        draft?.evalsets ?? []
                                      ).some((x) => x.id === e.id);
                                      return (
                                        <button
                                          key={e.id}
                                          onClick={(ev) => {
                                            ev.stopPropagation();
                                            void addToEvalset(
                                              t.turnIndex,
                                              e.id,
                                              e.name,
                                              joined,
                                            );
                                          }}
                                          title={
                                            joined
                                              ? "已加入该评测集，点击取消加入"
                                              : "把该轮标注（含全部上文）加入该评测集"
                                          }
                                          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-sky-50 ${
                                            joined ? "bg-sky-50/70" : ""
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
                                              {e.name}
                                            </span>
                                          </span>
                                          <span className="ml-2 shrink-0 text-xs text-zinc-400">
                                            {e.itemCount ?? 0}
                                          </span>
                                        </button>
                                      );
                                    })
                                  )}
                                </div>
                              </>
                            ) : null}
                          </div>
                        ) : null
                      }
                      onClick={
                        reviewMode
                          ? () => handleTurnClick(t.turnIndex)
                          : canEdit
                            ? () => handleTurnClick(t.turnIndex)
                            : undefined
                      }
                    />
                    {/* AI 建议内容卡：紧贴气泡下方展示建议详情，可采纳/忽略 */}
                    {aiSuggestion && canEdit ? (
                      <div className="mt-1.5 max-w-[85%] rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2.5 text-sm">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700">
                            <IconBotBadge className="h-3.5 w-3.5" />
                            AI 建议
                          </span>
                          <SeverityBadge severity={aiSuggestion.severity} />
                          {aiSuggestion.problemTypes.map((pt) => (
                            <span
                              key={pt}
                              className="rounded bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-700"
                            >
                              {pt}
                            </span>
                          ))}
                        </div>
                        {aiSuggestion.comment ? (
                          <p className="mt-1.5 whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-600">
                            {aiSuggestion.comment}
                          </p>
                        ) : null}
                        <div className="mt-2 flex items-center gap-2">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              void acceptAi(aiSuggestion);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-sky-700"
                            title="采纳后写入草稿，可在右侧面板继续修改后保存"
                          >
                            <IconCheck className="h-3 w-3" strokeWidth={3} />
                            采纳
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              void dismissAi(aiSuggestion);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-50"
                            title="忽略这条建议（不写入标注）"
                          >
                            <IconX className="h-3 w-3" strokeWidth={3} />
                            忽略
                          </button>
                          {aiSuggestion.modelId ? (
                            <span className="ml-auto truncate text-[10px] text-zinc-400">
                              模型 {aiSuggestion.modelId}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
            {reviewMode ? (
              <div className="sticky bottom-2 rounded-xl bg-orange-50 px-4 py-2 text-center text-xs text-orange-700">
                审查模式：点击已标注轮次查看标注并给出审查结论；点击未标注的 AI
                轮次可补标，补标自动记为「漏标」
              </div>
            ) : canEdit ? (
              <div className="sticky bottom-2 rounded-xl bg-amber-50 px-4 py-2 text-center text-xs text-amber-700">
                点击 AI
                轮次即可标注该轮问题并跳转音频位置；点击用户轮次仅跳转音频（标注只能打在
                AI 轮次）
              </div>
            ) : null}
          </div>

          {/* 右：标注面板 */}
          <aside className="w-96 shrink-0 overflow-y-auto border-l border-zinc-200 bg-white p-5">
            {activeTurn === null || !activeTurnData ? (
              <div className="pt-10 text-center text-sm text-zinc-400">
                <IconPointLeft
                  className="mx-auto mb-2 h-10 w-10 text-zinc-300"
                  stroke
                  strokeWidth={1.5}
                />
                {reviewMode
                  ? "从左侧选择一个轮次进行审查"
                  : "从左侧选择一个轮次开始标注"}
                <div className="mt-3 space-y-2 text-left">
                  {drafts.length > 0 ? (
                    <div className="rounded-xl bg-zinc-50 p-3">
                      <div className="mb-1.5 text-xs font-medium text-zinc-500">
                        已标注 {drafts.length} 轮：
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {drafts.map((d) => (
                          <button
                            key={d.turnIndex}
                            onClick={() => {
                              setActiveTurn(d.turnIndex);
                              // 左侧对话区滚动定位到对应轮次；可编辑时同时选中该轮并跳转音频
                              scrollToTurn(d.turnIndex);
                              if (canEdit) handleTurnClick(d.turnIndex);
                            }}
                            className="rounded-full bg-white px-2.5 py-1 text-xs text-zinc-700 shadow-sm hover:bg-indigo-50"
                          >
                            第 {d.turnIndex} 轮 · {d.problemTypes.length} 个问题
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {/* 轮次信息展示在标注框外部：独立醒目条（不吸顶，避免滚动时遮挡下方内容） */}
                <div className="-mx-5 -mt-5 mb-1 flex items-center justify-between border-b border-zinc-100 bg-indigo-50 px-5 py-3">
                  <span className="text-base font-bold text-indigo-700">
                    第 {activeTurn} 轮
                    <span className="ml-2 rounded-full bg-white px-2 py-0.5 text-xs font-medium text-indigo-600">
                      {activeTurnData.role === "assistant"
                        ? "AI 发言"
                        : "用户发言"}
                    </span>
                  </span>
                  <button
                    onClick={() => setActiveTurn(null)}
                    className="text-sm text-zinc-400 hover:text-zinc-600"
                  >
                    收起
                  </button>
                </div>
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-zinc-900">
                    {reviewMode ? "原始标注（可修改）" : "标注内容"}
                  </h3>
                </div>

                {/* ====== 审查模式面板 ====== */}
                {reviewMode ? (
                  activeReviewDraft ? (
                    /* —— 已标注轮次：可编辑原始标注 + 审查决策区 —— */
                    <div className="space-y-4">
                      {activeReviewDraft.missed ? (
                        <div className="rounded-xl border border-orange-200 bg-orange-50 p-3 text-xs text-orange-700">
                          <span className="font-semibold">漏标标记</span>
                          （审查人补标，已打回依据，展示给标注人；修改保存后保留）
                        </div>
                      ) : null}

                      {/* 原始标注编辑区：与普通标注相同的表单控件，直接编辑 activeReviewDraft */}
                      <div className="space-y-3">
                        <div>
                          <div className="mb-1.5 flex items-center justify-between">
                            <label className="text-sm font-medium text-zinc-700">
                              问题类型（多选）
                            </label>
                            <button
                              onClick={() => setShowAddTag((v) => !v)}
                              className="text-xs text-indigo-500 hover:underline"
                            >
                              + 自定义标签
                            </button>
                          </div>
                          {showAddTag ? (
                            <div className="mb-2 flex gap-1.5">
                              <input
                                value={newTag}
                                onChange={(e) => setNewTag(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") addTag();
                                }}
                                placeholder="标签名"
                                className="flex-1 rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm outline-none focus:border-indigo-500"
                              />
                              <button
                                onClick={addTag}
                                className="rounded-lg bg-indigo-600 px-3 text-sm text-white hover:bg-indigo-700"
                              >
                                添加
                              </button>
                            </div>
                          ) : null}
                          <ProblemTypeSelector
                            ruleGroups={ruleGroups}
                            ruleDescMap={ruleDescMap}
                            customTags={customTags}
                            selected={activeReviewDraft.problemTypes}
                            onChange={(nextTypes) =>
                              upsertDraft({
                                ...activeReviewDraft,
                                problemTypes: nextTypes,
                              })
                            }
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-sm font-medium text-zinc-700">
                            严重程度
                          </label>
                          <div className="flex gap-2">
                            {SEVERITIES.map((s) => (
                              <button
                                key={s}
                                onClick={() =>
                                  upsertDraft({
                                    ...activeReviewDraft,
                                    severity: s,
                                  })
                                }
                                className={`flex-1 rounded-lg border py-1.5 text-sm transition ${
                                  activeReviewDraft.severity === s
                                    ? "border-indigo-500 bg-indigo-50 font-medium text-indigo-700"
                                    : "border-zinc-200 text-zinc-600 hover:bg-zinc-50"
                                }`}
                              >
                                {s}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="mb-1.5 block text-sm font-medium text-zinc-700">
                            标注原因 <span className="text-red-500">*</span>
                          </label>
                          <textarea
                            value={activeReviewDraft.comment}
                            onChange={(e) =>
                              upsertDraft({
                                ...activeReviewDraft,
                                comment: e.target.value,
                              })
                            }
                            rows={3}
                            placeholder="描述这个问题：AI 连续 5 轮重复同一开场白，未识别用户已应答"
                            className="w-full resize-none rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-sm font-medium text-zinc-700">
                            期望行为
                          </label>
                          <textarea
                            value={activeReviewDraft.expectedBehavior}
                            onChange={(e) =>
                              upsertDraft({
                                ...activeReviewDraft,
                                expectedBehavior: e.target.value,
                              })
                            }
                            rows={2}
                            placeholder="应识别用户应答并继续推进流程"
                            className="w-full resize-none rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-sm font-medium text-zinc-700">
                            评测上下文范围
                          </label>
                          <div className="flex gap-2 text-sm">
                            <button
                              onClick={() =>
                                upsertDraft({
                                  ...activeReviewDraft,
                                  contextRange: { mode: "full" },
                                })
                              }
                              className={`flex-1 rounded-lg border py-1.5 ${
                                activeReviewDraft.contextRange.mode !== "last_n"
                                  ? "border-indigo-500 bg-indigo-50 font-medium text-indigo-700"
                                  : "border-zinc-200 text-zinc-600"
                              }`}
                            >
                              全量上下文
                            </button>
                            <div
                              className={`flex flex-1 items-center gap-1.5 rounded-lg border px-2.5 py-1 ${
                                activeReviewDraft.contextRange.mode === "last_n"
                                  ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                                  : "border-zinc-200 text-zinc-600"
                              }`}
                            >
                              <input
                                type="radio"
                                checked={
                                  activeReviewDraft.contextRange.mode ===
                                  "last_n"
                                }
                                onChange={() =>
                                  upsertDraft({
                                    ...activeReviewDraft,
                                    contextRange: {
                                      mode: "last_n",
                                      n: activeReviewDraft.contextRange.n ?? 5,
                                    },
                                  })
                                }
                              />
                              最近
                              <input
                                type="number"
                                min={1}
                                max={50}
                                value={activeReviewDraft.contextRange.n ?? 5}
                                onChange={(e) =>
                                  upsertDraft({
                                    ...activeReviewDraft,
                                    contextRange: {
                                      mode: "last_n",
                                      n: Math.max(
                                        1,
                                        Number(e.target.value) || 5,
                                      ),
                                    },
                                  })
                                }
                                className="w-12 rounded border border-zinc-300 px-1 text-center"
                                disabled={
                                  activeReviewDraft.contextRange.mode !==
                                  "last_n"
                                }
                              />
                              轮
                            </div>
                          </div>
                          <p className="mt-1 text-xs text-zinc-400">
                            导出评测样本时按此范围截取该轮之前的对话
                          </p>
                        </div>

                        <UnevaluableField
                          unevaluable={activeReviewDraft.unevaluable === true}
                          reasons={activeReviewDraft.unevaluableReasons ?? []}
                          note={activeReviewDraft.unevaluableNote ?? ""}
                          onChange={(patch) =>
                            upsertDraft({ ...activeReviewDraft, ...patch })
                          }
                        />

                        <UnconvertedReasonField
                          stage={activeReviewDraft.unconvertedStage ?? null}
                          note={activeReviewDraft.unconvertedNote ?? ""}
                          onChange={(patch) =>
                            upsertDraft({ ...activeReviewDraft, ...patch })
                          }
                        />

                        <button
                          onClick={() => void saveReviewEdits()}
                          disabled={saving || reviewSaving}
                          title="保存对该轮标注内容的修改（漏标与审查结论会保留）"
                          className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {saving ? "保存中…" : "保存修改"}
                        </button>
                        {!activeReviewDraft.missed &&
                        activeReviewDraft.id != null ? (
                          <button
                            onClick={() => {
                              void (async () => {
                                const ok = await confirmDialog({
                                  title: `确定删除第 ${activeTurn} 轮的原始标注？`,
                                  description: "删除后不可恢复。",
                                  confirmText: "删除",
                                  danger: true,
                                });
                                if (!ok) return;
                                // 本地移除后用「删除后」的草稿列表立即全量保存（服务端全量替换即删除该条）
                                const remaining = drafts.filter(
                                  (d) => d.turnIndex !== activeTurn,
                                );
                                removeDraft(activeTurn);
                                void saveReviewEdits(remaining);
                                setActiveTurn(null);
                              })();
                            }}
                            disabled={saving || reviewSaving}
                            title="删除该轮原始标注（审查结论一并移除）"
                            className="w-full rounded-lg border border-red-200 py-2 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
                          >
                            删除本轮标注
                          </button>
                        ) : null}
                      </div>

                      {/* 审查结论区 */}
                      <div className="rounded-xl border border-orange-200 bg-orange-50/50 p-3">
                        <div className="mb-2 text-sm font-bold text-orange-700">
                          审查结论
                        </div>
                        {(() => {
                          const dec = reviewDecisions.get(activeTurn);
                          const savedDec = activeReviewDraft.reviewDecision;
                          const curDecision = dec?.decision ?? savedDec ?? null;
                          const curReason =
                            dec?.reason ??
                            (dec ? "" : (activeReviewDraft.reviewReason ?? ""));
                          const curRejectType =
                            dec?.rejectType ??
                            (dec
                              ? null
                              : (activeReviewDraft.rejectType ?? null));
                          const undecided = !dec && !savedDec;
                          return (
                            <>
                              <div className="flex gap-2">
                                <button
                                  onClick={() =>
                                    updateReviewDecision(activeTurn, {
                                      decision: "approved",
                                      reason: "",
                                      rejectType: null,
                                    })
                                  }
                                  disabled={reviewSaving}
                                  className={`flex-1 inline-flex items-center justify-center gap-1 rounded-lg px-3 py-2 text-sm font-medium transition ${
                                    curDecision === "approved"
                                      ? "bg-emerald-600 text-white"
                                      : "border border-emerald-300 bg-white text-emerald-600 hover:bg-emerald-50"
                                  }`}
                                >
                                  <IconCheck
                                    className="h-4 w-4"
                                    strokeWidth={2.5}
                                  />
                                  通过
                                </button>
                                <button
                                  onClick={() =>
                                    updateReviewDecision(activeTurn, {
                                      decision: "rejected",
                                      reason: dec?.reason ?? "",
                                      rejectType: dec?.rejectType ?? null,
                                    })
                                  }
                                  disabled={reviewSaving}
                                  className={`flex-1 inline-flex items-center justify-center gap-1 rounded-lg px-3 py-2 text-sm font-medium transition ${
                                    curDecision === "rejected"
                                      ? "bg-red-600 text-white"
                                      : "border border-red-300 bg-white text-red-600 hover:bg-red-50"
                                  }`}
                                >
                                  <IconX
                                    className="h-4 w-4"
                                    strokeWidth={2.5}
                                  />
                                  不通过
                                </button>
                              </div>
                              {curDecision === "rejected" ? (
                                <div className="mt-2">
                                  <div className="mb-1.5 flex flex-wrap gap-1.5">
                                    <button
                                      onClick={() =>
                                        updateReviewDecision(activeTurn, {
                                          decision: "rejected",
                                          reason: curReason,
                                          rejectType: "wrong_problem_type",
                                        })
                                      }
                                      disabled={reviewSaving}
                                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                                        curRejectType === "wrong_problem_type"
                                          ? "border-red-500 bg-red-500 text-white"
                                          : "border-red-300 bg-white text-red-600 hover:bg-red-50"
                                      }`}
                                    >
                                      问题分类不通过
                                    </button>
                                    <button
                                      onClick={() =>
                                        updateReviewDecision(activeTurn, {
                                          decision: "rejected",
                                          reason:
                                            curReason ||
                                            activeReviewDraft.comment ||
                                            "",
                                          rejectType: "unreasonable_reason",
                                        })
                                      }
                                      disabled={reviewSaving}
                                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                                        curRejectType === "unreasonable_reason"
                                          ? "border-red-500 bg-red-500 text-white"
                                          : "border-red-300 bg-white text-red-600 hover:bg-red-50"
                                      }`}
                                    >
                                      标注原因不合理
                                    </button>
                                  </div>
                                  <textarea
                                    value={curReason}
                                    onChange={(e) =>
                                      updateReviewDecision(activeTurn, {
                                        decision: "rejected",
                                        reason: e.target.value,
                                        rejectType: curRejectType,
                                      })
                                    }
                                    rows={2}
                                    placeholder={
                                      curRejectType === "unreasonable_reason"
                                        ? "重新填写标注原因（必填，将覆盖原标注原因）"
                                        : "不通过理由（必填，将展示给标注人）"
                                    }
                                    className="w-full resize-none rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-red-400"
                                  />
                                  <p className="mt-1 text-xs text-zinc-400">
                                    {curRejectType === "unreasonable_reason"
                                      ? "重新填写标注原因，点击「完成审查」时统一提交"
                                      : "理由输入后点击「完成审查」时统一提交"}
                                  </p>
                                </div>
                              ) : null}
                              {undecided ? (
                                <p className="mt-2 text-xs text-zinc-400">
                                  该轮标注尚未审查
                                </p>
                              ) : dec ? (
                                <p className="mt-2 text-xs text-zinc-400">
                                  {dec.decision === "approved"
                                    ? "已通过（进入评测集）"
                                    : dec.rejectType
                                      ? `已拒绝（${REJECT_TYPE_LABELS[dec.rejectType]}）`
                                      : "已拒绝"}
                                  {reviewSaving
                                    ? " · 提交中…"
                                    : reviewDirty
                                      ? " · 待「完成审查」提交"
                                      : " · 已提交"}
                                </p>
                              ) : (
                                <p className="mt-2 text-xs text-zinc-400">
                                  原有结论：
                                  {savedDec === "approved" ? "通过" : "拒绝"}
                                  （可修改）
                                </p>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  ) : (
                    /* —— 未标注轮次：补标表单，保存后自动记为漏标 —— */
                    <MissedDraftForm
                      turnIndex={activeTurn}
                      speaker={activeTurnData.role}
                      customTags={customTags}
                      ruleGroups={ruleGroups}
                      ruleDescMap={ruleDescMap}
                      saving={saving || reviewSaving}
                      onSave={(d) => void saveMissedLabel(d)}
                    />
                  )
                ) : (
                  <>
                    {/* AI 预标注建议（当前轮） */}
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label className="text-sm font-medium text-zinc-700">
                          问题类型（多选）
                        </label>
                        <button
                          onClick={() => setShowAddTag((v) => !v)}
                          className="text-xs text-indigo-500 hover:underline"
                        >
                          + 自定义标签
                        </button>
                      </div>
                      {showAddTag ? (
                        <div className="mb-2 flex gap-1.5">
                          <input
                            value={newTag}
                            onChange={(e) => setNewTag(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") addTag();
                            }}
                            placeholder="标签名"
                            className="flex-1 rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm outline-none focus:border-indigo-500"
                          />
                          <button
                            onClick={addTag}
                            className="rounded-lg bg-indigo-600 px-3 text-sm text-white hover:bg-indigo-700"
                          >
                            添加
                          </button>
                        </div>
                      ) : null}
                      {customTags.length === 0 ? null : (
                        <ProblemTypeSelector
                          ruleGroups={ruleGroups}
                          ruleDescMap={ruleDescMap}
                          customTags={customTags}
                          selected={activeDraft?.problemTypes ?? []}
                          onChange={(nextTypes) => {
                            const cur = activeDraft ?? {
                              turnIndex: activeTurn,
                              speaker: activeTurnData.role,
                              problemTypes: [],
                              severity: "中" as const,
                              comment: "",
                              expectedBehavior: "",
                              contextRange: { mode: "full" as const },
                            };
                            upsertDraft({ ...cur, problemTypes: nextTypes });
                          }}
                        />
                      )}
                    </div>

                    <div>
                      <label className="mb-1.5 block text-sm font-medium text-zinc-700">
                        严重程度
                      </label>
                      <div className="flex gap-2">
                        {SEVERITIES.map((s) => (
                          <button
                            key={s}
                            onClick={() => {
                              const cur = activeDraft ?? {
                                turnIndex: activeTurn,
                                speaker: activeTurnData.role,
                                problemTypes: [],
                                severity: "中" as const,
                                comment: "",
                                expectedBehavior: "",
                                contextRange: { mode: "full" as const },
                              };
                              upsertDraft({ ...cur, severity: s });
                            }}
                            className={`flex-1 rounded-lg border py-1.5 text-sm transition ${
                              activeDraft?.severity === s
                                ? "border-indigo-500 bg-indigo-50 font-medium text-indigo-700"
                                : "border-zinc-200 text-zinc-600 hover:bg-zinc-50"
                            }`}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-sm font-medium text-zinc-700">
                        标注原因 <span className="text-red-500">*</span>
                      </label>
                      <textarea
                        value={activeDraft?.comment ?? ""}
                        onChange={(e) => {
                          const cur = activeDraft ?? {
                            turnIndex: activeTurn,
                            speaker: activeTurnData.role,
                            problemTypes: [],
                            severity: "中" as const,
                            comment: "",
                            expectedBehavior: "",
                            contextRange: { mode: "full" as const },
                          };
                          upsertDraft({ ...cur, comment: e.target.value });
                        }}
                        rows={3}
                        placeholder="描述这个问题：AI 连续 5 轮重复同一开场白，未识别用户已应答"
                        className="w-full resize-none rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-sm font-medium text-zinc-700">
                        期望行为
                      </label>
                      <textarea
                        value={activeDraft?.expectedBehavior ?? ""}
                        onChange={(e) => {
                          const cur = activeDraft ?? {
                            turnIndex: activeTurn,
                            speaker: activeTurnData.role,
                            problemTypes: [],
                            severity: "中" as const,
                            comment: "",
                            expectedBehavior: "",
                            contextRange: { mode: "full" as const },
                          };
                          upsertDraft({
                            ...cur,
                            expectedBehavior: e.target.value,
                          });
                        }}
                        rows={2}
                        placeholder="应识别用户应答并继续推进流程"
                        className="w-full resize-none rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-sm font-medium text-zinc-700">
                        评测上下文范围
                      </label>
                      <div className="flex gap-2 text-sm">
                        <button
                          onClick={() => {
                            const cur = activeDraft ?? {
                              turnIndex: activeTurn,
                              speaker: activeTurnData.role,
                              problemTypes: [],
                              severity: "中" as const,
                              comment: "",
                              expectedBehavior: "",
                              contextRange: { mode: "full" as const },
                            };
                            upsertDraft({
                              ...cur,
                              contextRange: { mode: "full" },
                            });
                          }}
                          className={`flex-1 rounded-lg border py-1.5 ${
                            activeDraft?.contextRange.mode !== "last_n"
                              ? "border-indigo-500 bg-indigo-50 font-medium text-indigo-700"
                              : "border-zinc-200 text-zinc-600"
                          }`}
                        >
                          全量上下文
                        </button>
                        <div
                          className={`flex flex-1 items-center gap-1.5 rounded-lg border px-2.5 py-1 ${
                            activeDraft?.contextRange.mode === "last_n"
                              ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                              : "border-zinc-200 text-zinc-600"
                          }`}
                        >
                          <input
                            type="radio"
                            checked={
                              activeDraft?.contextRange.mode === "last_n"
                            }
                            onChange={() => {
                              const cur = activeDraft ?? {
                                turnIndex: activeTurn,
                                speaker: activeTurnData.role,
                                problemTypes: [],
                                severity: "中" as const,
                                comment: "",
                                expectedBehavior: "",
                                contextRange: { mode: "full" as const },
                              };
                              upsertDraft({
                                ...cur,
                                contextRange: {
                                  mode: "last_n",
                                  n: cur.contextRange.n ?? 5,
                                },
                              });
                            }}
                          />
                          最近
                          <input
                            type="number"
                            min={1}
                            max={50}
                            value={activeDraft?.contextRange.n ?? 5}
                            onChange={(e) => {
                              if (!activeDraft) return;
                              upsertDraft({
                                ...activeDraft,
                                contextRange: {
                                  mode: "last_n",
                                  n: Math.max(1, Number(e.target.value) || 5),
                                },
                              });
                            }}
                            className="w-12 rounded border border-zinc-300 px-1 text-center"
                            disabled={
                              activeDraft?.contextRange.mode !== "last_n"
                            }
                          />
                          轮
                        </div>
                      </div>
                      <p className="mt-1 text-xs text-zinc-400">
                        导出评测样本时按此范围截取该轮之前的对话
                      </p>
                    </div>

                    <UnevaluableField
                      unevaluable={activeDraft?.unevaluable === true}
                      reasons={activeDraft?.unevaluableReasons ?? []}
                      note={activeDraft?.unevaluableNote ?? ""}
                      onChange={(patch) => {
                        const cur = activeDraft ?? {
                          turnIndex: activeTurn,
                          speaker: activeTurnData.role,
                          problemTypes: [],
                          severity: "中" as const,
                          comment: "",
                          expectedBehavior: "",
                          contextRange: { mode: "full" as const },
                        };
                        upsertDraft({ ...cur, ...patch });
                      }}
                    />

                    <UnconvertedReasonField
                      stage={activeDraft?.unconvertedStage ?? null}
                      note={activeDraft?.unconvertedNote ?? ""}
                      onChange={(patch) => {
                        const cur = activeDraft ?? {
                          turnIndex: activeTurn,
                          speaker: activeTurnData.role,
                          problemTypes: [],
                          severity: "中" as const,
                          comment: "",
                          expectedBehavior: "",
                          contextRange: { mode: "full" as const },
                        };
                        upsertDraft({ ...cur, ...patch });
                      }}
                    />

                    {activeDraft ? (
                      <button
                        onClick={() => {
                          removeDraft(activeTurn);
                          setActiveTurn(null);
                        }}
                        className="w-full rounded-lg border border-red-200 py-2 text-sm text-red-600 hover:bg-red-50"
                      >
                        删除本轮标注
                      </button>
                    ) : null}

                    {/* 审查结论（只读，展示给标注人）：审查人对该轮标注的通过/拒绝结论 */}
                    {activeDraft &&
                    (activeDraft.reviewDecision || activeDraft.missed) ? (
                      <div
                        className={`rounded-xl border p-3 ${
                          activeDraft.missed
                            ? "border-orange-200 bg-orange-50"
                            : activeDraft.reviewDecision === "approved"
                              ? "border-emerald-200 bg-emerald-50"
                              : "border-red-200 bg-red-50"
                        }`}
                      >
                        <div
                          className={`mb-1.5 text-sm font-bold ${
                            activeDraft.missed
                              ? "text-orange-700"
                              : activeDraft.reviewDecision === "approved"
                                ? "text-emerald-700"
                                : "text-red-700"
                          }`}
                        >
                          审查结论
                          {activeDraft.reviewedBy ? (
                            <span className="ml-1.5 text-xs font-normal text-zinc-500">
                              审查人：{activeDraft.reviewedBy}
                            </span>
                          ) : null}
                        </div>
                        {activeDraft.missed ? (
                          <p className="text-xs leading-relaxed text-orange-700">
                            该轮问题原标注时被遗漏，由审查人补标（漏标），请留意补充同类场景。
                          </p>
                        ) : activeDraft.reviewDecision === "approved" ? (
                          <p className="text-xs leading-relaxed text-emerald-700">
                            ✓ 该轮标注审查通过，已进入评测集。
                          </p>
                        ) : (
                          <p className="text-xs leading-relaxed text-red-700">
                            ✗ 该轮标注审查未通过。
                          </p>
                        )}
                        {!activeDraft.missed &&
                        activeDraft.reviewDecision === "rejected" &&
                        activeDraft.reviewReason ? (
                          <p className="mt-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs leading-relaxed text-red-600">
                            {activeDraft.rejectType === "unreasonable_reason"
                              ? `标注原因已重新填写：${activeDraft.reviewReason}`
                              : activeDraft.rejectType
                                ? `拒绝理由（${REJECT_TYPE_LABELS[activeDraft.rejectType]}）：${activeDraft.reviewReason}`
                                : `拒绝理由：${activeDraft.reviewReason}`}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            )}
            {/* 已标注列表 */}
            {drafts.length > 0 ? (
              <div className="mt-6 border-t border-zinc-100 pt-4">
                <div className="mb-2 text-xs font-medium text-zinc-500">
                  已标注（{drafts.length}）
                </div>
                <div className="space-y-2">
                  {drafts
                    .slice()
                    .sort((a, b) => a.turnIndex - b.turnIndex)
                    .map((d) => (
                      <button
                        key={d.turnIndex}
                        onClick={() => {
                          setActiveTurn(d.turnIndex);
                          // 左侧对话区滚动定位到对应轮次；可编辑时同时选中该轮并跳转音频
                          scrollToTurn(d.turnIndex);
                          if (canEdit) handleTurnClick(d.turnIndex);
                        }}
                        className={`w-full rounded-xl border p-3 text-left text-sm transition hover:border-indigo-300 ${
                          activeTurn === d.turnIndex
                            ? "border-indigo-400 bg-indigo-50/50"
                            : "border-zinc-200"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-zinc-800">
                            第 {d.turnIndex} 轮
                          </span>
                          <div className="flex items-center gap-1">
                            {d.missed ? (
                              <span
                                className="rounded bg-orange-100 px-1.5 py-0.5 text-xs font-medium text-orange-600"
                                title="审查人标记的漏标问题"
                              >
                                漏标
                              </span>
                            ) : null}
                            {d.reviewDecision === "approved" ? (
                              <span
                                className="rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-medium text-emerald-700"
                                title="审查通过，已进入评测集"
                              >
                                通过
                              </span>
                            ) : null}
                            {d.reviewDecision === "rejected" && !d.missed ? (
                              <span
                                className="rounded bg-red-100 px-1.5 py-0.5 text-xs font-medium text-red-600"
                                title={
                                  d.rejectType
                                    ? `${REJECT_TYPE_LABELS[d.rejectType]}${d.reviewReason ? `：${d.reviewReason}` : ""}`
                                    : d.reviewReason
                                      ? `拒绝理由：${d.reviewReason}`
                                      : "审查拒绝"
                                }
                              >
                                拒绝
                              </span>
                            ) : null}
                            {d.inEvalset ? (
                              <span
                                className="rounded bg-sky-100 px-1.5 py-0.5 text-xs text-sky-600"
                                title="已加入评测集"
                              >
                                评测集
                              </span>
                            ) : null}
                            <SeverityBadge severity={d.severity} />
                          </div>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {d.problemTypes.map((p) => (
                            <HoverTip
                              key={p}
                              text={
                                ruleDescMap.get(p)
                                  ? `${p}：${ruleDescMap.get(p)}`
                                  : p
                              }
                            >
                              <span className="cursor-help rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-600 hover:bg-zinc-200">
                                {p}
                              </span>
                            </HoverTip>
                          ))}
                        </div>
                        {d.comment ? (
                          <div className="mt-1 line-clamp-2 text-xs text-zinc-500">
                            {d.comment}
                          </div>
                        ) : null}
                        {!d.missed &&
                        d.reviewDecision === "rejected" &&
                        d.reviewReason ? (
                          <div className="mt-1 rounded bg-red-50 px-2 py-1 text-xs text-red-600">
                            {d.rejectType === "unreasonable_reason"
                              ? `标注原因已重新填写：${d.reviewReason}`
                              : d.rejectType
                                ? `${REJECT_TYPE_LABELS[d.rejectType]}：${d.reviewReason}`
                                : `拒绝理由：${d.reviewReason}`}
                          </div>
                        ) : null}
                      </button>
                    ))}
                </div>
              </div>
            ) : null}
          </aside>
        </div>
      </div>
      {toast ? <Toast msg={toast.msg} type={toast.type} /> : null}
      <ConfirmDialog state={confirmState} onClose={handleConfirmClose} />
    </div>
  );
}
export default function WorkPage() {
  return (
    <IdentityProvider>
      <WorkInner />
    </IdentityProvider>
  );
}
