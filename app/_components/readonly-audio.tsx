'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { estimateTurnSecond } from '@/lib/audio-estimate';
import type { Turn } from '@/lib/types';

function fmt(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const d = Math.floor((sec % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
}

/**
 * 只读音频播放器（用于评测集「标注详情」等核查场景）：
 * 播放 / 进度 / 倍速，无上传、删除、校准等编辑能力。
 * 点击轮次可通过父组件传入 seekRequest 跳转到对应音频位置（有锚点走锚点，无锚点按内容量估算）。
 */
export default function ReadonlyAudio({
  sessionId,
  audioUrl,
  recordUrl,
  audioName,
  durationSec,
  turns,
  seekRequest,
}: {
  sessionId: number;
  audioUrl: string | null;
  recordUrl: string | null;
  audioName: string | null;
  durationSec: number | null;
  turns: (Turn & { startSec?: number | null })[];
  seekRequest: { turnIndex: number; nonce: number } | null;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [duration, setDuration] = useState(0);
  const [cur, setCur] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  // 实际播放源：优先上传的音频附件；没有附件但有 CSV 原始录音时走代理接口
  const proxySrc = recordUrl ? `/api/sessions/${sessionId}/record-audio` : null;
  const src = audioUrl ?? proxySrc;

  const anchors = useMemo(() => {
    const m: { [turnIndex: number]: number | null } = {};
    for (const t of turns) m[t.turnIndex] = t.startSec ?? null;
    return m;
  }, [turns]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onTime = () => setCur(el.currentTime);
    const onMeta = () => setDuration(Number.isFinite(el.duration) ? el.duration : 0);
    const onPlay = () => {
      setPlaying(true);
      setLoadFailed(false);
    };
    const onPause = () => setPlaying(false);
    const onEnded = () => setPlaying(false);
    const onError = () => {
      setPlaying(false);
      setLoadFailed(true);
    };
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('loadedmetadata', onMeta);
    el.addEventListener('durationchange', onMeta);
    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('ended', onEnded);
    el.addEventListener('error', onError);
    return () => {
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('loadedmetadata', onMeta);
      el.removeEventListener('durationchange', onMeta);
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('ended', onEnded);
      el.removeEventListener('error', onError);
    };
  }, [src, reloadNonce]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate, src]);

  const seekTo = useCallback((sec: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = Math.max(0, Math.min(sec, el.duration || sec));
    setCur(el.currentTime);
    void el.play().catch(() => {});
  }, []);

  // 点击轮次跳转：有锚点走锚点；无锚点按「内容量+停顿」加权估算
  useEffect(() => {
    if (!seekRequest) return;
    const dur = duration > 0 ? duration : durationSec ?? 0;
    const sec = estimateTurnSecond(seekRequest.turnIndex, turns, anchors, dur);
    if (typeof sec === 'number' && Number.isFinite(sec)) seekTo(sec);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seekRequest]);

  const retryLoad = () => {
    setLoadFailed(false);
    setReloadNonce((n) => n + 1);
  };

  if (!src) {
    return (
      <div className="flex items-center gap-2 rounded-xl bg-zinc-50 px-4 py-3 text-sm text-zinc-400">
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <path d="M3 13a9 9 0 0 1 18 0" strokeLinecap="round" />
          <rect x="7" y="13" width="2.4" height="6" rx="1.2" fill="currentColor" stroke="none" />
          <rect x="11" y="9" width="2.4" height="10" rx="1.2" fill="currentColor" stroke="none" />
          <rect x="15" y="12" width="2.4" height="7" rx="1.2" fill="currentColor" stroke="none" />
        </svg>
        本会话没有音频，无法播放核查。
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-xl bg-zinc-50 p-3">
      {loadFailed ? (
        <div className="flex items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-2.5 text-sm text-red-600">
          <span>录音加载失败（可能是网络瞬时中断或上游链接失效）。</span>
          <button
            onClick={retryLoad}
            className="shrink-0 rounded-lg bg-red-600 px-3 py-1 text-xs font-medium text-white hover:bg-red-700"
          >
            重试加载
          </button>
        </div>
      ) : null}
      <div className="flex items-center gap-3">
        <button
          onClick={() => {
            const el = audioRef.current;
            if (!el) return;
            if (el.paused) void el.play().catch(() => {});
            else el.pause();
          }}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white hover:bg-indigo-700"
          title={playing ? '暂停' : '播放'}
        >
          {playing ? (
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" className="h-4 w-4 translate-x-px" fill="currentColor" aria-hidden>
              <path d="M8 5.5c0-.83.92-1.34 1.63-.9l10.2 6.5a1.06 1.06 0 0 1 0 1.8l-10.2 6.5A1.06 1.06 0 0 1 8 18.5v-13Z" />
            </svg>
          )}
        </button>
        <div className="flex flex-1 items-center gap-2">
          <span className="w-16 shrink-0 font-mono text-xs text-zinc-500">{fmt(cur)}</span>
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(cur, duration || 0)}
            onChange={(e) => {
              const el = audioRef.current;
              if (el) {
                el.currentTime = Number(e.target.value);
                setCur(Number(e.target.value));
              }
            }}
            className="h-1.5 flex-1 accent-indigo-600"
          />
          <span className="w-16 shrink-0 font-mono text-xs text-zinc-500">{fmt(duration)}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {[0.5, 1, 1.5, 2].map((r) => (
            <button
              key={r}
              onClick={() => setRate(r)}
              className={`rounded px-1.5 py-0.5 text-xs ${
                rate === r ? 'bg-indigo-100 font-medium text-indigo-700' : 'text-zinc-500 hover:bg-zinc-100'
              }`}
            >
              {r}x
            </button>
          ))}
        </div>
        {audioName ? (
          <span className="max-w-44 shrink-0 truncate text-xs text-zinc-400" title={audioName}>
            {audioName}
          </span>
        ) : null}
      </div>
      <div className="text-xs text-zinc-400">点击下方轮次气泡可跳转到对应音频位置（未校准的轮次按内容量估算）</div>
      <audio key={reloadNonce} ref={audioRef} src={src} preload="metadata" className="hidden" />
    </div>
  );
}
