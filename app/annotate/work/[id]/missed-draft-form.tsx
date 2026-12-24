'use client';

import { useMemo, useState } from 'react';
import { SeverityBadge } from '@/app/_components/ui';
import type { RuleCategoryGroup } from '@/lib/rule-groups';
import { ProblemTypeSelector } from './problem-type-selector';
import { SEVERITIES } from '@/lib/types';
import type { ContextRange } from '@/lib/types';

interface TagRow {
  id: number;
  name: string;
  description: string;
  category: string;
  subCategory: string;
}

/**
 * 审查模式补标表单（点击未标注轮次时展示）：
 * 表单与标注台一致（问题类型/严重度/原因/期望行为/上下文范围），
 * 保存后调用方走 label-review API 的 missed 通道 → 自动记为漏标。
 */
export function MissedDraftForm({
  turnIndex,
  speaker,
  customTags,
  ruleGroups,
  ruleDescMap,
  saving,
  onSave,
}: {
  turnIndex: number;
  speaker: 'assistant' | 'user';
  customTags: TagRow[];
  ruleGroups: RuleCategoryGroup<TagRow>[];
  ruleDescMap: Map<string, string>;
  saving: boolean;
  onSave: (draft: {
    turnIndex: number;
    speaker: 'assistant' | 'user';
    problemTypes: string[];
    severity: '低' | '中' | '高';
    comment: string;
    expectedBehavior: string;
    contextRange: ContextRange;
  }) => void;
}) {
  const [types, setTypes] = useState<string[]>([]);
  const [severity, setSeverity] = useState<'低' | '中' | '高'>('中');
  const [comment, setComment] = useState('');
  const [expectedBehavior, setExpectedBehavior] = useState('');
  const [contextRange, setContextRange] = useState<ContextRange>({ mode: 'full' });
  const ruleDesc = useMemo(() => ruleDescMap, [ruleDescMap]);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-dashed border-orange-300 bg-orange-50/60 p-3 text-xs leading-relaxed text-orange-700">
        <span className="font-semibold">该轮未被标注</span>
        —— 你正在补标。补标保存后将自动记为「漏标」，作为原标注漏标依据展示给标注人。
      </div>

      <div>
        <label className="mb-1.5 block text-sm font-medium text-zinc-700">问题类型（多选）</label>
        <ProblemTypeSelector
          ruleGroups={ruleGroups}
          ruleDescMap={ruleDesc}
          customTags={customTags}
          selected={types}
          onChange={setTypes}
          accent="orange"
        />
      </div>

      <div>
        <label className="mb-1.5 block text-sm font-medium text-zinc-700">严重程度</label>
        <div className="flex gap-2">
          {SEVERITIES.map((s) => (
            <button
              key={s}
              onClick={() => setSeverity(s)}
              className={`flex-1 rounded-lg border py-1.5 text-sm transition ${
                severity === s
                  ? 'border-orange-500 bg-orange-50 font-medium text-orange-700'
                  : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50'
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
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={3}
          placeholder="描述该轮遗漏的问题"
          className="w-full resize-none rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-orange-500"
        />
      </div>

      <div>
        <label className="mb-1.5 block text-sm font-medium text-zinc-700">期望行为</label>
        <textarea
          value={expectedBehavior}
          onChange={(e) => setExpectedBehavior(e.target.value)}
          rows={2}
          placeholder="（可空）"
          className="w-full resize-none rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-orange-500"
        />
      </div>

      <div>
        <label className="mb-1.5 block text-sm font-medium text-zinc-700">评测上下文范围</label>
        <div className="flex gap-2 text-sm">
          <button
            onClick={() => setContextRange({ mode: 'full' })}
            className={`flex-1 rounded-lg border py-1.5 ${
              contextRange.mode !== 'last_n'
                ? 'border-orange-500 bg-orange-50 font-medium text-orange-700'
                : 'border-zinc-200 text-zinc-600'
            }`}
          >
            全量上下文
          </button>
          <div
            className={`flex flex-1 items-center gap-1.5 rounded-lg border px-2.5 py-1 ${
              contextRange.mode === 'last_n'
                ? 'border-orange-500 bg-orange-50 text-orange-700'
                : 'border-zinc-200 text-zinc-600'
            }`}
          >
            <input
              type="radio"
              checked={contextRange.mode === 'last_n'}
              onChange={() => setContextRange({ mode: 'last_n', n: contextRange.n ?? 5 })}
            />
            最近
            <input
              type="number"
              min={1}
              max={50}
              value={contextRange.n ?? 5}
              onChange={(e) =>
                setContextRange({ mode: 'last_n', n: Math.max(1, Number(e.target.value) || 5) })
              }
              className="w-12 rounded border border-zinc-300 px-1 text-center"
              disabled={contextRange.mode !== 'last_n'}
            />
            轮
          </div>
        </div>
      </div>

      <button
        onClick={() =>
          onSave({ turnIndex, speaker, problemTypes: types, severity, comment, expectedBehavior, contextRange })
        }
        disabled={saving || types.length === 0 || !comment.trim()}
        title={types.length === 0 ? '请勾选问题类型' : !comment.trim() ? '请填写标注原因' : '保存补标并记为漏标'}
        className="w-full rounded-lg bg-orange-600 py-2 text-sm font-medium text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {saving ? '保存中…' : '保存补标（自动记为漏标）'}
      </button>
    </div>
  );
}

/** 严重度徽章（供 SSR 一致性复用） */
export function MissedSeverityBadge({ severity }: { severity: string }) {
  return <SeverityBadge severity={severity} />;
}
