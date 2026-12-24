'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PromptWorkbench from './PromptWorkbench';
import RulePromptHistory from './RulePromptHistory';
import { EmptyHint, Toast } from '@/app/_components/ui';
import { ConfirmDialog, type ConfirmOptions, type ConfirmState } from '@/app/components/ConfirmDialog';
import {
  IconBotBadge,
  IconBolt,
  IconOkCircle,
  IconErrCircle,
  IconPencil,
} from '@/app/_components/icons';
import { DEFAULT_PROBLEM_TYPES } from '@/lib/types';
import { groupRuleTags } from '@/lib/rule-groups';
import type { RuleTag, RuleCategoryGroup } from '@/lib/rule-groups';

interface TagRow extends RuleTag {
  version: number;
  id: number;
  name: string;
  description: string;
  prompt: string;
  aiEnabled: boolean;
}


function RulesInner({onDirtyChange}:{onDirtyChange:(dirty:boolean)=>void}) {
  const [tags, setTags] = useState<TagRow[]>([]);
  const [canEdit,setCanEdit]=useState(false);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newSubCategory, setNewSubCategory] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editSubCategory, setEditSubCategory] = useState('');
  // 判断要点（AI Prompt）编辑：editPromptId 为正在编辑的规则 id；editPrompt 为草稿
  const [editPromptId, setEditPromptId] = useState<number | null>(null);
  const [editPrompt, setEditPrompt] = useState('');
  useEffect(()=>{onDirtyChange(adding||editingId!==null||editPromptId!==null);},[adding,editingId,editPromptId,onDirtyChange]);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null);

  // 页内确认弹窗（sandbox iframe 中 window.confirm 被静默拦截，返回 false 且不弹窗）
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

  const showToast = (msg: string, type: 'ok' | 'err') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/custom-tags');
      const data = await res.json();
      if (data.success) {setTags(data.tags);setCanEdit(data.canEdit===true);}
      else showToast(data.error ?? '加载失败', 'err');
    } catch {
      showToast('网络错误，加载失败', 'err');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // 现有归类清单（供层级输入参考）
  const knownCategories = useMemo(
    () => Array.from(new Set(tags.map((t) => t.category).filter(Boolean))),
    [tags]
  );

  const addTag = async () => {
    const name = newName.trim();
    if (!name) {
      showToast('请填写规则名称', 'err');
      return;
    }
    if (tags.some((t) => t.name === name)) {
      showToast(`规则「${name}」已存在`, 'err');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/custom-tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description: newDesc.trim(),
          category: newCategory.trim(),
          subCategory: newSubCategory.trim(),
        }),
      });
      const data = await res.json();
      if (data.success) {
        setTags(data.tags);
        setAdding(false);
        setNewName('');
        setNewDesc('');
        setNewCategory('');
        setNewSubCategory('');
        showToast('规则已添加', 'ok');
      } else {
        showToast(data.error ?? '保存失败', 'err');
      }
    } catch {
      showToast('网络错误', 'err');
    }
    setSaving(false);
  };

  const updateDesc = async (tag: TagRow) => {
    setSaving(true);
    try {
      const res = await fetch('/api/custom-tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: tag.name,
          version:tag.version,
          newName: editName.trim() && editName.trim() !== tag.name ? editName.trim() : undefined,
          description: editDesc.trim(),
          category: editCategory.trim(),
          subCategory: editSubCategory.trim(),
        }),
      });
      const data = await res.json();
      if (data.success) {
        setTags(data.tags);
        setEditingId(null);
        showToast(data.renamed ? data.message ?? '规则已改名并同步历史引用' : '规则已更新', 'ok');
      } else {
        showToast(data.error ?? '保存失败', 'err');
      }
    } catch {
      showToast('网络错误', 'err');
    }
    setSaving(false);
  };

  const deleteTag = async (tag: TagRow) => {
    const ok = await confirmDialog({
      title: `确定删除规则「${tag.name}」？`,
      description: '删除后标注页将不再出现该问题类型（已有标注数据不受影响）。',
      confirmText: '删除',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/custom-tags?name=${encodeURIComponent(tag.name)}&version=${tag.version}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.success) {
        setTags(data.tags);
        showToast('规则已删除', 'ok');
      } else {
        showToast(data.error ?? '删除失败', 'err');
      }
    } catch {
      showToast('网络错误', 'err');
    }
  };

  const restoreDefaults = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/custom-tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ restoreDefaults: true }),
      });
      const data = await res.json();
      if (data.success) {
        setTags(data.tags);
        showToast('已恢复默认评测维度规则', 'ok');
      } else {
        showToast(data.error ?? '恢复失败', 'err');
      }
    } catch {
      showToast('网络错误', 'err');
    }
    setSaving(false);
  };

  // 保存判断要点（AI Prompt，含启用状态）
  const savePrompt = async (tag: TagRow, prompt: string, aiEnabled: boolean) => {
    setSaving(true);
    try {
      const res = await fetch('/api/custom-tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: tag.name, version:tag.version, prompt, aiEnabled }),
      });
      const data = await res.json();
      if (data.success) {
        setTags(data.tags);
        setEditPromptId(null);
        showToast(`「${tag.name}」判断要点已保存`, 'ok');
      } else {
        showToast(data.error ?? '保存失败', 'err');
      }
    } catch {
      showToast('网络错误', 'err');
    }
    setSaving(false);
  };

  // 快速切换 AI 启用（不进编辑态）
  const toggleAi = async (tag: TagRow) => {
    await savePrompt(tag, tag.prompt, !tag.aiEnabled);
  };

  // ===== AI 标注模型选择 =====
  interface ModelOption {
    id: string;
    owner: string;
    contextWindow: number | null;
  }
  const [models, setModels] = useState<ModelOption[]>([]);
  const [currentModel, setCurrentModel] = useState<string | null>(null);
  const [modelLoading, setModelLoading] = useState(true);
  const [modelError, setModelError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const loadModels = useCallback(async () => {
    setModelLoading(true);
    setModelError(null);
    try {
      const res = await fetch('/api/ai-models');
      const data = await res.json();
      if (data.success) {
        setModels(data.models as ModelOption[]);
        setCurrentModel(data.current as string | null);
      } else {
        setModels([]);
        setModelError(data.error ?? '模型列表加载失败');
        showToast(data.error ?? '模型列表加载失败', 'err');
      }
    } catch {
      setModels([]);
      setModelError('网络错误，无法连接模型接口');
      showToast('模型列表加载失败（网络错误）', 'err');
    }
    setModelLoading(false);
  }, []);

  useEffect(() => {
    loadModels();
  }, [loadModels]);

  const selectModel = async (modelId: string) => {
    const prev = currentModel;
    setCurrentModel(modelId); // 乐观更新
    try {
      const res = await fetch('/api/ai-models', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: modelId }),
      });
      const data = await res.json();
      if (data.success) {
        showToast(`AI 标注模型已切换为 ${modelId}，立即生效`, 'ok');
        setTestResult(null);
      } else {
        setCurrentModel(prev);
        showToast(data.error ?? '保存失败', 'err');
      }
    } catch {
      setCurrentModel(prev);
      showToast('网络错误', 'err');
    }
  };

  const testModel = async (modelId: string | null) => {
    if (!modelId) {
      showToast('请先选择模型', 'err');
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/ai-models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: modelId }),
      });
      const data = await res.json();
      if (data.success) {
        setTestResult({ ok: true, msg: `连通正常：模型回复「${data.reply}」，耗时 ${(data.elapsedMs / 1000).toFixed(1)}s` });
      } else {
        setTestResult({ ok: false, msg: data.error ?? '测试失败' });
      }
    } catch {
      setTestResult({ ok: false, msg: '网络错误' });
    }
    setTesting(false);
  };

  const groups = useMemo<RuleCategoryGroup<TagRow>[]>(() => groupRuleTags(tags), [tags]);
  const categoryCount = groups.filter((g) => g.category !== '').length;

  // ===== 网关配置弹窗 =====
  interface GatewayStatus {
    source: 'db' | 'env' | 'none';
    baseUrl?: string;
    apiKeyMasked?: string;
    updatedAt?: string | null;
    updatedBy?: string | null;
  }
  const [gwOpen, setGwOpen] = useState(false);
  const [gwStatus, setGwStatus] = useState<GatewayStatus | null>(null);
  const [gwLoading, setGwLoading] = useState(false);
  const [gwBaseUrl, setGwBaseUrl] = useState('');
  const [gwApiKey, setGwApiKey] = useState('');
  const [gwSaving, setGwSaving] = useState(false);
  const [gwMsg, setGwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadGatewayStatus = useCallback(async () => {
    setGwLoading(true);
    try {
      const res = await fetch('/api/ai-gateway');
      const data = await res.json();
      if (data.success) setGwStatus(data as GatewayStatus);
    } catch {
      /* 状态读取失败不阻塞弹窗 */
    }
    setGwLoading(false);
  }, []);

  const openGatewayDialog = () => {
    setGwMsg(null);
    setGwApiKey('');
    setGwOpen(true);
    loadGatewayStatus();
  };

  const saveGateway = async () => {
    if (!gwBaseUrl.trim() || !gwApiKey.trim()) {
      setGwMsg({ ok: false, text: '网关地址和 API Key 均不能为空' });
      return;
    }
    setGwSaving(true);
    setGwMsg(null);
    try {
      const res = await fetch('/api/ai-gateway', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseUrl: gwBaseUrl, apiKey: gwApiKey }),
      });
      const data = await res.json();
      if (data.success) {
        setGwMsg({ ok: true, text: data.message ?? '已保存并验证连通，模型列表即将刷新' });
        setGwApiKey('');
        await loadGatewayStatus();
        await loadModels(); // 网关就绪后立即拉取模型列表
      } else {
        setGwMsg({ ok: false, text: data.error ?? '保存失败' });
      }
    } catch {
      setGwMsg({ ok: false, text: '网络错误，保存失败' });
    }
    setGwSaving(false);
  };

  const clearGateway = async () => {
    setGwSaving(true);
    setGwMsg(null);
    try {
      const res = await fetch('/api/ai-gateway', { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setGwMsg({ ok: true, text: '已清除页面配置（如有平台环境变量将回退生效）' });
        await loadGatewayStatus();
        loadModels();
      } else {
        setGwMsg({ ok: false, text: data.error ?? '清除失败' });
      }
    } catch {
      setGwMsg({ ok: false, text: '网络错误，清除失败' });
    }
    setGwSaving(false);
  };

  // ===== 优化 Prompt 配置弹窗（自定义元提示词） =====
  interface OptimizerConfigStatus {
    custom: boolean;
    systemPrompt: string;
    defaultPrompt: string;
    updatedAt?: string | null;
    updatedBy?: string | null;
  }
  const [optOpen, setOptOpen] = useState(false);
  const [optStatus, setOptStatus] = useState<OptimizerConfigStatus | null>(null);
  const [optLoading, setOptLoading] = useState(false);
  const [optPrompt, setOptPrompt] = useState('');
  const [optSaving, setOptSaving] = useState(false);
  const [optMsg, setOptMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadOptimizerConfig = useCallback(async () => {
    setOptLoading(true);
    try {
      const res = await fetch('/api/prompt-optimizer-config');
      const data = await res.json();
      if (data.success) {
        setOptStatus(data as OptimizerConfigStatus);
        setOptPrompt(data.systemPrompt as string);
      }
    } catch {
      /* 状态读取失败不阻塞弹窗 */
    }
    setOptLoading(false);
  }, []);

  const openOptimizerDialog = () => {
    setOptMsg(null);
    setOptStatus(null);
    setOptPrompt('');
    setOptOpen(true);
    loadOptimizerConfig();
  };

  const saveOptimizerPrompt = async () => {
    if (!optPrompt.trim()) {
      setOptMsg({ ok: false, text: '元提示词不能为空；如需恢复默认请点左下角「恢复默认」' });
      return;
    }
    setOptSaving(true);
    setOptMsg(null);
    try {
      const res = await fetch('/api/prompt-optimizer-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ systemPrompt: optPrompt }),
      });
      const data = await res.json();
      if (data.success) {
        setOptMsg({
          ok: true,
          text: data.custom
            ? '已保存，下一次「AI 优化 Prompt」生成立即生效'
            : data.message ?? '已按内置默认处理',
        });
        await loadOptimizerConfig();
      } else {
        setOptMsg({ ok: false, text: data.error ?? '保存失败' });
      }
    } catch {
      setOptMsg({ ok: false, text: '网络错误，保存失败' });
    }
    setOptSaving(false);
  };

  const restoreOptimizerDefault = async () => {
    setOptSaving(true);
    setOptMsg(null);
    try {
      const res = await fetch('/api/prompt-optimizer-config', { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setOptMsg({ ok: true, text: '已恢复内置默认元提示词' });
        await loadOptimizerConfig();
      } else {
        setOptMsg({ ok: false, text: data.error ?? '恢复默认失败' });
      }
    } catch {
      setOptMsg({ ok: false, text: '网络错误，恢复默认失败' });
    }
    setOptSaving(false);
  };

  // 单条规则行（含描述编辑 + AI Prompt 区块）
  const renderTagRow = (tag: TagRow) => (
    <div key={tag.id} className="py-3.5">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 rounded-full bg-indigo-50 px-3 py-1 text-sm font-medium text-indigo-700">
          {tag.name}
        </span>
        <div className="min-w-0 flex-1">
          {editingId === tag.id ? (
            <div className="space-y-2">
              <input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="规则名称"
                className="w-full max-w-md rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-medium focus:border-indigo-500 focus:outline-none"
              />
              <p className="text-xs text-zinc-400">
                修改名称保存后，历史人工标注、AI 标注与 Prompt 优化提案中的引用会自动同步为新名称。
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  placeholder="归类（如：理解与承接，留空=未归类）"
                  list="rule-category-options"
                  className="w-56 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                />
                <input
                  value={editSubCategory}
                  onChange={(e) => setEditSubCategory(e.target.value)}
                  placeholder="二级分类（选填）"
                  className="w-56 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="flex gap-2">
                <input
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  placeholder="判定说明（选填）"
                  className="flex-1 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                />
                <button
                  onClick={() => updateDesc(tag)}
                  disabled={saving||!canEdit}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  保存
                </button>
                <button
                  onClick={() => setEditingId(null)}
                  className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50"
                >
                  取消
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm leading-relaxed text-zinc-600">
              {tag.description || <span className="italic text-zinc-400">暂无判定说明</span>}
            </p>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          <button
            disabled={!canEdit}
            onClick={() => {
              setEditingId(tag.id);
              setEditName(tag.name);
              setEditDesc(tag.description);
              setEditCategory(tag.category);
              setEditSubCategory(tag.subCategory);
            }}
            className="rounded-lg border border-zinc-300 px-3 py-1 text-xs text-zinc-600 hover:bg-zinc-50"
          >
            编辑
          </button>
          <button
            disabled={!canEdit}
            onClick={() => deleteTag(tag)}
            className="rounded-lg border border-red-200 px-3 py-1 text-xs text-red-600 hover:bg-red-50"
          >
            删除
          </button>
        </div>
      </div>

      <RulePromptHistory id={tag.id} name={tag.name} version={tag.version} canEdit={canEdit} onSaved={()=>void load()} />
      {/* 判断要点（AI Prompt）区块 */}
      <div className="mt-2.5 ml-1 rounded-xl bg-zinc-50 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-700">
            <IconBotBadge className="h-3.5 w-3.5" />
            AI 预标注
          </span>
          <button
            onClick={() => toggleAi(tag)}
            disabled={saving||!canEdit}
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
              tag.aiEnabled ? 'bg-emerald-500' : 'bg-zinc-300'
            }`}
            title={tag.aiEnabled ? 'AI 已启用该规则，点击关闭' : 'AI 未启用该规则，点击开启'}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                tag.aiEnabled ? 'translate-x-5' : 'translate-x-0.5'
              }`}
            />
          </button>
          <span className="text-xs text-zinc-500">
            {tag.aiEnabled ? '参与 AI 预标注' : '不参与 AI 预标注'}
          </span>
          {tag.prompt ? (
            <span className="rounded bg-sky-50 px-2 py-0.5 text-xs text-sky-600">已配判断要点</span>
          ) : (
            <span className="rounded bg-zinc-200 px-2 py-0.5 text-xs text-zinc-500">未配判断要点（AI 将用「判定说明」兜底）</span>
          )}
          {editPromptId !== tag.id ? (
            <button
              disabled={!canEdit}
              onClick={async() => {
                if(editPromptId!==null&&editPromptId!==tag.id&&editPrompt!==tags.find(t=>t.id===editPromptId)?.prompt){const ok=await confirmDialog({title:'放弃未保存的判断要点？',description:'切换规则不会保存当前草稿。',confirmText:'放弃并切换'});if(!ok)return;}
                setEditPromptId(tag.id);
                setEditPrompt(tag.prompt);
              }}
              className="ml-auto rounded-lg border border-sky-300 px-3 py-1 text-xs font-medium text-sky-600 hover:bg-sky-50"
            >
              <span className="inline-flex items-center gap-1">
                <IconPencil className="h-3 w-3" />
                编辑判断要点
              </span>
            </button>
          ) : null}
        </div>

        {editPromptId === tag.id ? (
          <div className="mt-2.5">
            <textarea
              value={editPrompt}
              onChange={(e) => setEditPrompt(e.target.value)}
              rows={6}
              placeholder={`判断要点（AI 预标注判定提示词），如：\n检查 AI 是否在用户已明确应答后仍重复开场白；同一话术连续出现 2 轮以上即视为命中。`}
              className="w-full resize-y rounded-lg border border-zinc-300 p-3 font-mono text-xs leading-relaxed focus:border-sky-500 focus:outline-none"
            />
            <div className="mt-2 flex gap-2">
              <button
                onClick={() => savePrompt(tag, editPrompt.trim(), tag.aiEnabled)}
                disabled={saving||!canEdit}
                className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50"
              >
                保存判断要点
              </button>
              <button
                onClick={() => setEditPromptId(null)}
                className="rounded-lg border border-zinc-300 px-4 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50"
              >
                取消
              </button>
            </div>
          </div>
        ) : tag.prompt ? (
          <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-white p-2.5 font-mono text-xs leading-relaxed text-zinc-600">
            {tag.prompt}
          </pre>
        ) : null}
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-zinc-900">标注规则配置</h1>
          <p className="mt-1 text-sm text-zinc-500">
            按「归类 → 二级分类」两层管理问题分类（{categoryCount} 个归类 / {tags.length} 条规则）；每条规则可配置专属 <span className="font-medium text-indigo-600">判断要点</span>，点「编辑判断要点」即可修改，供 AI 预标注使用。
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={restoreDefaults}
            disabled={saving||!canEdit}
            className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-50 disabled:opacity-50"
          >
            ↺ 恢复默认规则
          </button>
          <button
            onClick={() => setAdding(true)}
            disabled={adding}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            + 新增规则
          </button>
          <button
            onClick={openGatewayDialog}
            className="rounded-lg border border-sky-400 bg-sky-50 px-4 py-2 text-sm font-medium text-sky-700 hover:bg-sky-100"
          >
            网关配置
          </button>
        </div>
      </div>

      {/* AI 标注模型选择 */}
      <div className="rounded-2xl border border-sky-200 bg-sky-50/60 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-800">
            <IconBotBadge className="h-4 w-4" />
            AI 标注模型
          </span>
          {modelLoading ? (
            <span className="text-sm text-zinc-500">加载平台可用模型中…</span>
          ) : modelError ? (
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-red-500">未能获取平台模型列表</p>
              <p className="mt-1 break-all text-xs leading-relaxed text-red-400">{modelError}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  onClick={loadModels}
                  className="rounded-lg border border-sky-300 bg-white px-3 py-1 text-xs font-medium text-sky-600 hover:bg-sky-50"
                >
                  ↻ 重试
                </button>
                <span className="text-xs text-zinc-400">
                  修复方式：点右上角「网关配置」按钮，填写 AI 网关地址与 API Key，
                  保存时自动验证连通性，立即生效（无需重启）。
                </span>
              </div>
            </div>
          ) : models.length === 0 ? (
            <span className="text-sm text-red-500">平台网关未返回任何模型（检查网关 /models 接口）</span>
          ) : (
            <select
              value={currentModel ?? ''}
              onChange={(e) => selectModel(e.target.value)}
              className="min-w-[260px] rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
            >
              <option value="" disabled>
                未选择（用默认映射）
              </option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}
                  {m.owner ? `（${m.owner}）` : ''}
                </option>
              ))}
            </select>
          )}
          <button
            onClick={() => testModel(currentModel)}
            disabled={testing || !currentModel}
            className="rounded-lg border border-sky-400 bg-white px-4 py-2 text-xs font-medium text-sky-600 hover:bg-sky-50 disabled:opacity-50"
          >
            {testing ? (
              '测试中…'
            ) : (
              <span className="inline-flex items-center gap-1">
                <IconBolt className="h-3.5 w-3.5" />
                连通测试
              </span>
            )}
          </button>
          {currentModel ? (
            <span className="text-xs text-zinc-500">当前生效：{currentModel}</span>
          ) : (
            <span className="text-xs text-zinc-500">未选择时使用 agents/annotation-agent.json 的默认映射</span>
          )}
        </div>
        {testResult ? (
          <p className={`mt-2 inline-flex items-center gap-1 text-xs ${testResult.ok ? 'text-emerald-600' : 'text-red-500'}`}>
            {testResult.ok ? <IconOkCircle className="h-3.5 w-3.5" /> : <IconErrCircle className="h-3.5 w-3.5" />}
            {testResult.msg}
          </p>
        ) : null}
        <p className="mt-1.5 text-xs text-zinc-400">
          模型列表来自平台 AI 网关实时接口；选择后立即生效（无需重启），AI 预标注将使用该模型。
        </p>
      </div>

      {/* 新增表单 */}
      {adding ? (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="规则名称（如：话术超时）"
              className="rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              autoFocus
            />
            <div className="flex gap-2">
              <input
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="归类（如：理解与承接，选填）"
                list="rule-category-options"
                className="w-1/2 rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
              <input
                value={newSubCategory}
                onChange={(e) => setNewSubCategory(e.target.value)}
                placeholder="二级分类（选填）"
                className="w-1/2 rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <input
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="判定说明（什么情况标这一类，选填）"
              className="sm:col-span-2 rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
            <div className="flex gap-2 sm:col-span-2">
              <button
                onClick={addTag}
                disabled={saving||!canEdit}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                保存
              </button>
              <button
                onClick={() => {
                  setAdding(false);
                  setNewName('');
                  setNewDesc('');
                  setNewCategory('');
                  setNewSubCategory('');
                }}
                className="rounded-lg border border-zinc-300 px-4 py-2 text-sm text-zinc-600 hover:bg-white"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* 规则列表：按归类 → 二级分类分组 */}
      <datalist id="rule-category-options">
        {knownCategories.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <div className="rounded-2xl bg-white p-5 shadow-sm">
        {loading ? (
          <div className="py-12 text-center text-sm text-zinc-400">加载中…</div>
        ) : tags.length === 0 ? (
          <EmptyHint text="还没有任何标注规则，点右上角「新增规则」或「恢复默认规则」开始配置" />
        ) : (
          <div className="space-y-6">
            {groups.map((g, gi) => {
              const ruleCount = g.subs.reduce((n, s) => n + s.tags.length, 0);
              const ungrouped = g.category === '';
              return (
                <div key={g.category || `__ungrouped_${gi}`}>
                  {/* 归类标题 */}
                  <div
                    className={`mb-1 flex items-center gap-2 rounded-lg px-3 py-2 ${
                      ungrouped ? 'bg-zinc-100' : 'bg-indigo-50'
                    }`}
                  >
                    <span
                      className={`text-sm font-semibold ${ungrouped ? 'text-zinc-600' : 'text-indigo-700'}`}
                    >
                      {ungrouped ? '未归类 / 兜底' : g.category}
                    </span>
                    <span className={`text-xs ${ungrouped ? 'text-zinc-400' : 'text-indigo-400'}`}>
                      {ruleCount} 条
                    </span>
                  </div>
                  {/* 二级分类 → 规则 */}
                  <div className="divide-y divide-zinc-100">
                    {g.subs.map((s) => (
                      <div key={s.name || '__nosub'}>
                        {s.name ? (
                          <div className="flex items-center gap-1.5 pt-2 text-xs text-zinc-500">
                            <span className="inline-block h-1.5 w-1.5 rounded-full bg-indigo-300" />
                            <span className="font-medium text-zinc-600">{s.name}</span>
                            <span className="text-zinc-400">（{s.tags.length}）</span>
                          </div>
                        ) : null}
                        {s.tags.map(renderTagRow)}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog state={confirmState} onClose={handleConfirmClose} />

      {/* 网关配置弹窗 */}
      {gwOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8"
          onClick={() => setGwOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-zinc-900">AI 网关配置</h3>
              <button
                onClick={() => setGwOpen(false)}
                className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-50"
              >
                关闭
              </button>
            </div>

            {/* 当前状态 */}
            <div className="mb-4 rounded-xl bg-zinc-50 p-3 text-xs leading-relaxed text-zinc-600">
              {gwLoading ? (
                <span>读取当前配置中…</span>
              ) : gwStatus?.source === 'db' ? (
                <>
                  <span className="font-medium text-emerald-600">● 使用页面配置</span>
                  <span className="ml-2 font-mono">{gwStatus.baseUrl}</span>
                  <span className="ml-2 font-mono text-zinc-400">Key: {gwStatus.apiKeyMasked}</span>
                  {gwStatus.updatedAt ? (
                    <span className="ml-2 text-zinc-400">
                      更新于 {new Date(gwStatus.updatedAt).toLocaleString('zh-CN')}
                      {gwStatus.updatedBy ? `（${gwStatus.updatedBy}）` : ''}
                    </span>
                  ) : null}
                </>
              ) : gwStatus?.source === 'env' ? (
                <>
                  <span className="font-medium text-sky-600">● 使用平台环境变量</span>
                  <span className="ml-2 font-mono">{gwStatus.baseUrl}</span>
                  <span className="ml-2 font-mono text-zinc-400">Key: {gwStatus.apiKeyMasked}</span>
                  <span className="ml-2 text-zinc-400">（下方填写将覆盖环境变量）</span>
                </>
              ) : (
                <span className="font-medium text-red-500">● 未配置：模型列表与 AI 预标注不可用，请在下方填写</span>
              )}
            </div>

            <div className="space-y-3">
              <label className="block">
                <span className="text-sm font-medium text-zinc-700">网关地址（Anthropic 兼容）</span>
                <input
                  value={gwBaseUrl}
                  onChange={(e) => setGwBaseUrl(e.target.value)}
                  placeholder="https://model.zhenguanyu.com/v1"
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-sky-500 focus:outline-none"
                  autoFocus
                />
                <span className="mt-1 block text-xs text-zinc-400">
                  公司网关：https://model.zhenguanyu.com/v1（带不带 /v1 均可，保存时自动验证连通）
                </span>
              </label>
              <label className="block">
                <span className="text-sm font-medium text-zinc-700">API Key</span>
                <input
                  value={gwApiKey}
                  onChange={(e) => setGwApiKey(e.target.value)}
                  type="password"
                  placeholder={gwStatus?.source === 'db' ? '留空则不修改 Key' : 'sk-...'}
                  className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm focus:border-sky-500 focus:outline-none"
                />
              </label>
              {gwMsg ? (
                <p className={`text-xs ${gwMsg.ok ? 'text-emerald-600' : 'text-red-500'}`}>{gwMsg.text}</p>
              ) : null}
              <div className="flex items-center justify-between pt-1">
                <button
                  onClick={clearGateway}
                  disabled={gwSaving || gwStatus?.source !== 'db'}
                  className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-500 hover:bg-zinc-50 disabled:opacity-40"
                  title={gwStatus?.source === 'db' ? '清除页面配置，回退平台环境变量' : '没有页面配置可清除'}
                >
                  清除页面配置
                </button>
                <button
                  onClick={saveGateway}
                  disabled={gwSaving}
                  className="rounded-lg bg-sky-600 px-5 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
                >
                  {gwSaving ? '验证并保存中…' : '保存（自动验证连通）'}
                </button>
              </div>
            </div>

            <p className="mt-4 border-t border-zinc-100 pt-3 text-xs leading-relaxed text-zinc-400">
              保存后立即生效（无需重启），模型列表、连通测试、AI 预标注均使用此网关。
              配置存入数据库，页面刷新与容器重建都不会丢失。API Key 仅管理员可见此掩码。
            </p>
          </div>
        </div>
      ) : null}

      {/* 优化 Prompt 配置弹窗 */}
      {optOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8"
          onClick={() => setOptOpen(false)}
        >
          <div
            className="w-full max-w-3xl rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-zinc-900">优化 Prompt 配置</h3>
              <button
                onClick={() => setOptOpen(false)}
                className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-50"
              >
                关闭
              </button>
            </div>

            {/* 当前状态 */}
            <div className="mb-4 rounded-xl bg-zinc-50 p-3 text-xs leading-relaxed text-zinc-600">
              {optLoading ? (
                <span>读取当前配置中…</span>
              ) : optStatus?.custom ? (
                <>
                  <span className="font-medium text-violet-600">● 使用自定义元提示词</span>
                  {optStatus.updatedAt ? (
                    <span className="ml-2 text-zinc-400">
                      更新于 {new Date(optStatus.updatedAt).toLocaleString('zh-CN')}
                      {optStatus.updatedBy ? `（${optStatus.updatedBy}）` : ''}
                    </span>
                  ) : null}
                  <span className="ml-2 text-zinc-400">（下方编辑保存即覆盖；左下角可恢复内置默认）</span>
                </>
              ) : (
                <span className="font-medium text-sky-600">
                  ● 使用内置默认元提示词（下方修改保存后生效）
                </span>
              )}
            </div>

            <label className="block">
              <span className="text-sm font-medium text-zinc-700">
                元提示词（指导「AI 优化 Prompt」如何根据人工反馈改写各规则判定 Prompt 的系统指令）
              </span>
              <textarea
                value={optPrompt}
                onChange={(e) => setOptPrompt(e.target.value)}
                readOnly={optLoading}
                rows={18}
                className="mt-1 w-full resize-y rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs leading-relaxed focus:border-violet-500 focus:outline-none"
                spellCheck={false}
              />
              <span className="mt-1 block text-xs text-zinc-400">
                保存后下一次「AI 优化 Prompt」生成立即生效（无需重启）。建议保留「输出 JSON 数组」的
                输出格式约束与「规则名必须写全」的要求，否则生成的提案可能无法解析回写。
              </span>
            </label>

            {optMsg ? (
              <p className={`mt-2 text-xs ${optMsg.ok ? 'text-emerald-600' : 'text-red-500'}`}>{optMsg.text}</p>
            ) : null}

            <div className="mt-3 flex items-center justify-between">
              <button
                onClick={restoreOptimizerDefault}
                disabled={optSaving || optLoading || !optStatus?.custom}
                className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-500 hover:bg-zinc-50 disabled:opacity-40"
                title={optStatus?.custom ? '清除自定义配置，恢复内置默认元提示词' : '当前已是内置默认'}
              >
                恢复默认
              </button>
              <button
                onClick={saveOptimizerPrompt}
                disabled={optSaving || optLoading}
                className="rounded-lg bg-violet-600 px-5 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50"
              >
                {optSaving ? '保存中…' : '保存'}
              </button>
            </div>

            <p className="mt-4 border-t border-zinc-100 pt-3 text-xs leading-relaxed text-zinc-400">
              元提示词存入数据库，页面刷新与容器重建都不会丢失。无论自定义与否，系统仍会在保存与应用提案时
              自动执行「规则名写全」「裸编号引用展开」「同一规则仅保留一条提案」的兜底校验，防止模型输出无法落库。
            </p>
          </div>
        </div>
      ) : null}

      <div className="rounded-2xl bg-zinc-50 p-4 text-xs leading-relaxed text-zinc-500">
        <p className="font-medium text-zinc-600">说明</p>
        <p className="mt-1">
          · 预置规则集来自《AI外呼模型单项能力评测维度》（5 归类 / 13 项具体问题）+ 兜底「其他」，以及独立的「TTS」语音合成评测归类（发音/音色/语速节奏/语调情绪/音量/播报合成，需音频听审，不参与文本 AI 预标注）；已按「归类 → 二级分类」分层展示。
          标注页的问题类型选项同样按此层级分组查看。可自由增删和修改判定说明、归类层级。
          <br />· 删除规则只影响之后的打标选项，已产生的标注数据不受影响。
          <br />· 「恢复默认规则」会把缺失的评测维度规则补回，不会删除你自定义的规则。
          <br />· <span className="font-medium text-zinc-600">判断要点</span>：每条规则可配置专属判定提示词（即 AI Prompt），AI 预标注时拼入系统提示；
          未配置时用「判定说明」兜底。开关关闭后该规则不参与 AI 预标注（人工标注仍可选）。
        </p>
      </div>
    </div>
  );
}

export default function AdminRulesPage() {
  const [rulesDirty,setRulesDirty]=useState(false);
  return <PromptWorkbench rules={<RulesInner onDirtyChange={setRulesDirty}/>} rulesDirty={rulesDirty}/>;
}
