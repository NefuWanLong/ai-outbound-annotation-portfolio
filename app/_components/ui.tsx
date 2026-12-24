'use client';

import { useState, type ReactNode } from 'react';
import type { Turn, TaskItemStatus } from '@/lib/types';
import { STATUS_LABELS } from '@/lib/types';
import {
  IconBolt,
  IconMoon,
  IconBotBadge,
  IconHeadphone,
  IconCheck,
  IconEmpty,
} from '@/app/_components/icons';

// 轮次文本特殊标记高亮渲染
export function TurnText({ text }: { text: string }) {
  const parts = text.split(/((?:\.\.\.)?\(被打断\)|\(用户沉默\))/g);
  return (
    <>
      {parts.map((p, i) =>
        p === '(被打断)' || p === '...(被打断)' ? (
          <span key={i} className="inline-flex items-center gap-0.5 rounded bg-red-100 px-1 font-medium text-red-600">
            <IconBolt className="inline-block h-3 w-3" />
            被打断
          </span>
        ) : p === '(用户沉默)' ? (
          <span key={i} className="inline-flex items-center gap-0.5 rounded bg-zinc-200 px-1 font-medium text-zinc-500">
            <IconMoon className="inline-block h-3 w-3" />
            用户沉默
          </span>
        ) : (
          <span key={i}>{p}</span>
        )
      )}
    </>
  );
}

export function TurnBubble({
  turn,
  labeled,
  active,
  aiSuggested,
  anchored,
  startSec,
  infoExtra,
  onClick,
}: {
  turn: Turn;
  labeled?: boolean;
  active?: boolean;
  /** AI 预标注有该轮的待审建议 */
  aiSuggested?: boolean;
  /** 有音频时显示该轮是否已校准音频起点 */
  anchored?: boolean;
  /** 音频起点秒数（用于气泡上显示时间） */
  startSec?: number | null;
  /** 追加在轮次信息行的自定义内容（如「加入评测集」入口） */
  infoExtra?: ReactNode;
  onClick?: () => void;
}) {
  const isAI = turn.role === 'assistant';
  const fmt = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };
  return (
    <div className={`flex flex-col ${isAI ? 'items-start' : 'items-end'}`}>
      {/* 轮次信息：置于气泡外、与气泡同侧对齐 */}
      <div className={`mb-1 flex items-center gap-1.5 text-xs text-zinc-400`}>
        <span className="font-semibold">{isAI ? 'AI' : '用户'}</span>
        <span>第 {turn.turnIndex} 轮</span>
        {aiSuggested ? (
          <span
            className="inline-flex items-center gap-0.5 rounded bg-sky-100 px-1 font-medium text-sky-600"
            title="AI 预标注建议待人工确认"
          >
            <IconBotBadge className="inline-block h-3 w-3" />
            AI建议
          </span>
        ) : null}
        {typeof startSec === 'number' ? (
          <span className="inline-flex items-center gap-0.5 rounded bg-sky-100 px-1 font-mono text-sky-700" title="该轮音频起点（已校准）">
            <IconHeadphone className="inline-block h-3 w-3" />
            {fmt(startSec)}
          </span>
        ) : anchored !== undefined ? (
          <span className="inline-flex items-center gap-0.5 rounded bg-zinc-100 px-1 text-zinc-400" title="未校准：点击将按位置估算跳转">
            <IconHeadphone className="inline-block h-3 w-3" />--
          </span>
        ) : null}
        {turn.flags.includes('wait') && turn.waitMs ? (
          <span className="rounded bg-zinc-100 px-1 text-zinc-500">停顿 {turn.waitMs}ms</span>
        ) : null}
        {infoExtra ?? null}
      </div>
      <div
        onClick={onClick}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        onKeyDown={(e) => {
          if (onClick && (e.key === 'Enter' || e.key === ' ')) onClick();
        }}
        className={`relative max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-sm transition
          ${isAI ? 'bg-white text-zinc-800' : 'bg-indigo-600 text-white'}
          ${onClick ? 'cursor-pointer hover:ring-2 hover:ring-amber-400' : ''}
          ${aiSuggested && !active ? 'ring-2 ring-sky-400' : ''}
          ${active ? 'ring-2 ring-amber-400' : ''}`}
      >
        <div className="whitespace-pre-wrap break-words">
          <TurnText text={turn.text} />
        </div>
        {labeled ? (
          <span
            className="absolute -bottom-2.5 -left-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-white shadow"
            title="该轮已有标注"
          >
            <IconCheck className="h-3 w-3" strokeWidth={3} />
          </span>
        ) : null}
        {aiSuggested && !labeled ? (
          <span
            className="absolute -bottom-2.5 -right-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-sky-500 text-white shadow"
            title="AI 预标注建议待人工确认"
          >
            <IconBotBadge className="h-3 w-3" />
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function StatusBadge({ status }: { status: TaskItemStatus }) {
  const styles: Record<TaskItemStatus, string> = {
    pending: 'bg-zinc-100 text-zinc-600',
    in_progress: 'bg-blue-100 text-blue-700',
    pending_review: 'bg-amber-100 text-amber-700',
    approved: 'bg-emerald-100 text-emerald-700',
    rejected: 'bg-red-100 text-red-700',
  };
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${styles[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: string }) {
  const styles: Record<string, string> = {
    低: 'bg-zinc-100 text-zinc-600',
    中: 'bg-amber-100 text-amber-700',
    高: 'bg-red-100 text-red-700',
  };
  return (
    <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${styles[severity] ?? styles.中}`}>
      {severity}
    </span>
  );
}

export function EmptyHint({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-16 text-zinc-400">
      <IconEmpty className="h-10 w-10" stroke strokeWidth={1.5} />
      <span className="text-sm">{text}</span>
    </div>
  );
}

/**
 * 页面级加载骨架屏（数据加载阶段展示）：
 * 模拟「标题 + 工具栏 + 列表行」的页面结构，避免首屏闪现空态或内容跳动。
 */
export function PageLoading({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-4 animate-pulse" aria-busy="true" aria-live="polite">
      <div className="h-7 w-48 rounded bg-zinc-200" />
      <div className="h-4 w-72 rounded bg-zinc-200/80" />
      <div className="rounded-xl border border-zinc-200 bg-white p-4">
        <div className="mb-4 flex items-center justify-between">
          <div className="h-5 w-36 rounded bg-zinc-200" />
          <div className="h-8 w-28 rounded-lg bg-zinc-200" />
        </div>
        <div className="space-y-3">
          {[...Array(rows)].map((_, i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="h-4 flex-1 rounded bg-zinc-100" style={{ maxWidth: `${88 - (i % 4) * 9}%` }} />
              <div className="h-4 w-20 rounded bg-zinc-100" />
              <div className="h-4 w-16 rounded bg-zinc-100" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * 即时悬浮提示（替代原生 title）：
 * 原生 title 由浏览器控制，有约 1 秒的固定延迟且无法调节；
 * 这里用 onMouseEnter 状态驱动，悬停瞬间即显示，无任何延迟。
 * 采用 fixed 定位（按元素视口坐标计算），不会被 overflow 滚动容器裁剪；
 * 展示在元素「侧边」（默认右侧，贴近视口右缘时翻到左侧），垂直居中于元素——
 * 避免覆盖网格布局中上/下行的其他可点项（如问题类型标签），不再遮挡选择。
 */
export function HoverTip({ text, children, className = '' }: { text: string; children: ReactNode; className?: string }) {
  const [pos, setPos] = useState<{ x: number; y: number; side: 'right' | 'left' } | null>(null);
  const show = (e: { currentTarget: Element }) => {
    const r = e.currentTarget.getBoundingClientRect();
    const gap = 8;
    const maxW = 320; // 与 max-w-xs 一致的提示最大宽度，用于侧边空间判断
    const side = r.right + gap + maxW <= window.innerWidth - 8 ? 'right' : 'left';
    const y = Math.min(Math.max(r.top + r.height / 2, 48), window.innerHeight - 48);
    setPos({ x: side === 'right' ? r.right + gap : r.left - gap, y, side });
  };
  return (
    <span
      className={`relative inline-flex ${className}`}
      onMouseEnter={show}
      onFocus={show}
      onMouseLeave={() => setPos(null)}
      onBlur={() => setPos(null)}
    >
      {children}
      {pos ? (
        <span
          className={`pointer-events-none fixed z-[999] w-max max-w-xs break-words rounded-md bg-zinc-800 px-2 py-1.5 text-xs leading-relaxed text-white shadow-lg
            ${pos.side === 'right' ? '-translate-y-1/2' : '-translate-x-full -translate-y-1/2'}`}
          style={{ left: pos.x, top: pos.y }}
        >
          {text}
        </span>
      ) : null}
    </span>
  );
}

export function Toast({ msg, type }: { msg: string; type: 'ok' | 'err' }) {
  return (
    <div
      className={`fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg px-4 py-2.5 text-sm text-white shadow-lg ${
        type === 'ok' ? 'bg-emerald-600' : 'bg-red-600'
      }`}
    >
      {msg}
    </div>
  );
}
