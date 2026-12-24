'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { RuleCategoryGroup } from '@/lib/rule-groups';
import { HoverTip } from '@/app/_components/ui';

interface TagRow {
  id: number;
  name: string;
  description: string;
  category: string;
  subCategory: string;
}

const UNGROUPED_LABEL = '未归类 / 兜底';

/**
 * 问题类型多选选择器（标注台 / 审查编辑 / 补标表单三处共用）——紧凑交互版：
 * - 收起态：仅一行触发表（已选徽章内联展示、单个可移除 + 计数），不常驻占用面板空间
 * - 点击展开浮层：
 *   · 搜索（标签较多时出现）实时过滤，搜索时自动展开全部命中分组
 *   · 归类分组可折叠，支持「全部收起 / 展开全部」；有已选项的分组可一键「清除」
 *   · 打开浮层时自动滚动到第一个含已选项的分组
 *   · 悬停标签时在其旁边即时浮出该类型的判断要点（悬浮提示）
 * - 点击浮层外部或按 Esc 关闭（关闭时自动清空搜索词）
 */
export function ProblemTypeSelector({
  ruleGroups,
  ruleDescMap,
  customTags,
  selected,
  onChange,
  accent = 'indigo',
}: {
  ruleGroups: RuleCategoryGroup<TagRow>[];
  ruleDescMap: Map<string, string>;
  customTags: TagRow[];
  selected: string[];
  onChange: (next: string[]) => void;
  /** 主题色：标注/审查用 indigo，补标（漏标）用 orange */
  accent?: 'indigo' | 'orange';
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const keyword = query.trim().toLowerCase();
  const searching = keyword.length > 0;
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // 点击浮层外部 / 按 Esc 时关闭；关闭时重置搜索词
  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // 打开浮层 / 清空搜索时，自动滚动到第一个包含已选项的分组（搜索态跳过）
  useEffect(() => {
    if (!open || searching) return;
    const timer = setTimeout(() => {
      listRef.current?.querySelector('[data-selected-group="true"]')?.scrollIntoView({ block: 'nearest' });
    }, 50);
    return () => clearTimeout(timer);
  }, [open, searching]);

  // 搜索过滤后的分组（保留有命中的子分类；无关键词时全量返回）
  const filteredGroups = useMemo(() => {
    if (!searching) return ruleGroups;
    return ruleGroups
      .map((g) => {
        const hitCategory = g.category.toLowerCase().includes(keyword);
        const subs = g.subs
          .map((s) => {
            const hitSub = s.name.toLowerCase().includes(keyword);
            const tags = s.tags.filter(
              (t) =>
                hitSub ||
                hitCategory ||
                t.name.toLowerCase().includes(keyword) ||
                (ruleDescMap.get(t.name) || '').toLowerCase().includes(keyword)
            );
            return tags.length > 0 ? { ...s, tags } : null;
          })
          .filter((s): s is NonNullable<typeof s> => s !== null);
        return hitCategory || subs.length > 0 ? { ...g, subs } : null;
      })
      .filter((g): g is NonNullable<typeof g> => g !== null);
  }, [ruleGroups, ruleDescMap, keyword, searching]);

  // 当前过滤结果下的标签总数（搜索时展示「匹配 N 类」）
  const filteredTagCount = useMemo(
    () => filteredGroups.reduce((n, g) => n + g.subs.reduce((m, s) => m + s.tags.length, 0), 0),
    [filteredGroups]
  );

  // 一键展开 / 收起全部分组（搜索态无意义，隐藏）
  const allKeys = useMemo(() => ruleGroups.map((g) => g.category || UNGROUPED_LABEL), [ruleGroups]);
  const allCollapsed = !searching && allKeys.length > 0 && allKeys.every((k) => collapsed.has(k));
  const toggleAllGroups = () => setCollapsed(allCollapsed ? new Set() : new Set(allKeys));

  const toggle = (name: string) => {
    onChange(selected.includes(name) ? selected.filter((x) => x !== name) : [...selected, name]);
  };

  const accentBtn = accent === 'orange' ? 'bg-orange-500 hover:bg-orange-600' : 'bg-indigo-500 hover:bg-indigo-600';
  const accentChip = accent === 'orange' ? 'bg-orange-50 text-orange-700 border-orange-200' : 'bg-indigo-50 text-indigo-700 border-indigo-200';
  const accentHeading = accent === 'orange' ? 'bg-orange-100 text-orange-700' : 'bg-indigo-100 text-indigo-700';
  const accentText = accent === 'orange' ? 'text-orange-600' : 'text-indigo-600';
  const accentBorder = accent === 'orange' ? 'border-orange-400' : 'border-indigo-400';
  const accentSolid = accent === 'orange' ? 'bg-orange-500 hover:bg-orange-600' : 'bg-indigo-500 hover:bg-indigo-600';

  if (customTags.length === 0) {
    return (
      <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-700">
        暂无标注规则，请联系管理员在「标注规则」页配置，或直接在上方输入框添加自定义标签。
      </div>
    );
  }

  return (
    <div ref={rootRef} className="relative">
      {/* 触发行：已选徽章内联展示（可单个移除），点击整行开合浮层 */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((v) => !v);
          }
        }}
        title={open ? '收起问题类型列表' : '展开问题类型列表'}
        className={`flex w-full cursor-pointer items-start gap-1.5 rounded-lg border bg-white px-2 py-1.5 text-left text-sm transition ${
          open ? accentBorder : 'border-zinc-300 hover:border-zinc-400'
        }`}
      >
        {selected.length === 0 ? (
          <span className="flex-1 py-0.5 text-zinc-400">点击选择问题类型（可多选）</span>
        ) : (
          /* 自然换行，不做内部滚动，避免滚轮被小区域劫持 */
          <span className="flex flex-1 flex-wrap gap-1">
            {selected.map((p) => (
              <HoverTip key={p} text={ruleDescMap.get(p) || p}>
                <span
                  className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${accentChip}`}
                >
                  <span className="truncate">{p}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggle(p);
                    }}
                    className="ml-0.5 flex h-3.5 w-3.5 flex-none items-center justify-center rounded-full text-current opacity-50 hover:bg-zinc-200 hover:opacity-100"
                    title={`移除「${p}」`}
                  >
                    ×
                  </button>
                </span>
              </HoverTip>
            ))}
          </span>
        )}
        <span className={`ml-auto mt-0.5 flex flex-none items-center gap-1 text-xs font-medium ${selected.length > 0 ? accentText : 'text-zinc-300'}`}>
          {selected.length > 0 ? `${selected.length} 项` : null}
          <span className="text-[10px] text-zinc-400">{open ? '▲' : '▼'}</span>
        </span>
      </div>

      {/* 浮层：搜索 + 统计行 + 分组列表 + 提示条 + 底部操作 */}
      {open ? (
        <div className="absolute left-0 right-0 top-full z-20 mt-1 rounded-xl border border-zinc-200 bg-white shadow-xl">
          {customTags.length >= 8 ? (
            <div className="border-b border-zinc-100 px-2.5 py-2">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoFocus
                placeholder="搜索问题类型 / 判断要点…"
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-sm outline-none placeholder:text-zinc-300 focus:border-indigo-400 focus:bg-white"
              />
            </div>
          ) : null}

          {/* 统计 + 一键展开/收起 */}
          <div className="flex items-center justify-between px-2.5 pb-0.5 pt-1.5">
            <span className="text-[11px] text-zinc-400">
              {searching ? `匹配 ${filteredGroups.length} 组 · ${filteredTagCount} 类` : `共 ${customTags.length} 类`}
            </span>
            {!searching && ruleGroups.length > 1 ? (
              <button
                type="button"
                onClick={toggleAllGroups}
                className="text-[11px] text-zinc-400 hover:text-zinc-600"
                title={allCollapsed ? '展开全部分组' : '收起全部分组（已选分组仍保留）'}
              >
                {allCollapsed ? '展开全部' : '全部收起'}
              </button>
            ) : null}
          </div>

          <div ref={listRef} className="max-h-72 overflow-y-auto p-1.5">
            {filteredGroups.length === 0 ? (
              <p className="px-2 py-4 text-center text-xs text-zinc-400">未搜索到匹配的问题类型</p>
            ) : (
              <div className="space-y-1">
                {filteredGroups.map((g, gi) => {
                  const key = g.category || UNGROUPED_LABEL;
                  const ungrouped = g.category === '';
                  const groupTags = g.subs.flatMap((s) => s.tags);
                  const groupSelectedNames = new Set(groupTags.filter((t) => selected.includes(t.name)).map((t) => t.name));
                  const groupSelectedCount = groupSelectedNames.size;
                  // 搜索时忽略折叠状态，直接展开全部命中分组
                  const isCollapsed = !searching && collapsed.has(key);
                  return (
                    <div key={key || `__ungrouped_${gi}`} data-selected-group={groupSelectedCount > 0 ? 'true' : undefined} className="overflow-hidden rounded-lg">
                      {/* 归类标题行（可折叠 + 一键清除该组已选） */}
                      <div className="flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-zinc-50">
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsed((prev) => {
                              const next = new Set(prev);
                              if (next.has(key)) next.delete(key);
                              else next.add(key);
                              return next;
                            })
                          }
                          className="flex flex-1 items-center gap-1.5 text-left"
                          title={isCollapsed ? '展开该归类' : '收起该归类'}
                        >
                          <span className="flex h-4 w-4 flex-none items-center justify-center text-[10px] text-zinc-400">
                            {isCollapsed ? '▸' : '▾'}
                          </span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-xs font-semibold ${
                              ungrouped ? 'bg-zinc-200 text-zinc-600' : accentHeading
                            }`}
                          >
                            {ungrouped ? UNGROUPED_LABEL : g.category}
                          </span>
                          <span className="ml-auto flex items-center gap-1 text-[11px] text-zinc-400">
                            {groupSelectedCount > 0 ? (
                              <span className={`font-medium ${accentText}`}>已选 {groupSelectedCount}</span>
                            ) : null}
                            <span>{groupTags.length}</span>
                          </span>
                        </button>
                        {groupSelectedCount > 0 ? (
                          <button
                            type="button"
                            onClick={() => onChange(selected.filter((n) => !groupSelectedNames.has(n)))}
                            className="flex-none rounded px-1 py-0.5 text-[11px] text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600"
                            title={`清除该归类下已选的 ${groupSelectedCount} 项`}
                          >
                            清除
                          </button>
                        ) : null}
                      </div>

                      {/* 子分类 + 标签 */}
                      {!isCollapsed ? (
                        <div className="space-y-1 px-2 pb-1 pt-0.5">
                          {g.subs.map((s) => (
                            <div key={s.name || '__nosub'}>
                              {s.name ? <div className="mb-0.5 pl-1 text-[11px] text-zinc-400">{s.name}</div> : null}
                              <div className="flex flex-wrap gap-1">
                                {s.tags.map((t) => {
                                  const checked = selected.includes(t.name);
                                  return (
                                    <HoverTip
                                      key={t.name}
                                      text={
                                        ruleDescMap.get(t.name)
                                          ? `${t.name} · ${ruleDescMap.get(t.name)}`
                                          : t.name
                                      }
                                    >
                                      <button
                                        type="button"
                                        onClick={() => toggle(t.name)}
                                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs transition ${
                                          checked
                                            ? `${accentBtn} font-medium text-white`
                                            : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
                                        }`}
                                      >
                                        {checked ? <span className="text-[10px] leading-none">✓</span> : null}
                                        {t.name}
                                      </button>
                                    </HoverTip>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 底部操作 */}
          <div className="flex items-center justify-between border-t border-zinc-100 px-2.5 py-1.5">
            {selected.length > 0 ? (
              <button
                type="button"
                onClick={() => onChange([])}
                className="text-xs text-zinc-400 hover:text-zinc-600"
                title="清空已选问题类型"
              >
                清空（{selected.length}）
              </button>
            ) : (
              <span className="text-xs text-zinc-300">尚未选择</span>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className={`rounded-md px-3 py-1 text-xs font-medium text-white ${accentSolid}`}
            >
              完成
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
