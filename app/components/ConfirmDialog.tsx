'use client';

// 页内确认弹窗：替代 window.confirm。
// 平台预览运行在 sandbox iframe（无 allow-modals）中，window.confirm/alert 会被浏览器
// 静默拦截并直接返回 false，导致「完成审查」等确认类操作看起来"点了没反应"。
// 此组件渲染普通 DOM，不受 iframe sandbox 限制。

import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  /** danger 时确认按钮为红色 */
  danger?: boolean;
}

export interface ConfirmState extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

export function ConfirmDialog({
  state,
  onClose,
}: {
  state: ConfirmState | null;
  onClose: (ok: boolean) => void;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Escape 取消
  useEffect(() => {
    if (!state) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state, onClose]);

  if (!state || !mounted) return null;

  const btnBase =
    'flex-1 rounded-lg px-4 py-2 text-sm font-medium transition disabled:opacity-50';
  const confirmCls = state.danger
    ? `${btnBase} bg-red-600 text-white hover:bg-red-500`
    : `${btnBase} bg-indigo-600 text-white hover:bg-indigo-500`;

  return createPortal(
    <div
      className="fixed inset-0 z-[999] flex items-center justify-center bg-black/50 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose(false);
      }}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"
        role="dialog"
        aria-modal="true"
      >
        <div className="text-base font-bold text-zinc-900">{state.title}</div>
        {state.description ? (
          <div className="mt-2 whitespace-pre-line text-sm leading-relaxed text-zinc-600">
            {state.description}
          </div>
        ) : null}
        <div className="mt-5 flex gap-3">
          <button
            type="button"
            onClick={() => onClose(false)}
            className={`${btnBase} border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50`}
          >
            {state.cancelText ?? '取消'}
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => onClose(true)}
            className={confirmCls}
          >
            {state.confirmText ?? '确定'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
