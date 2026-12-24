'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { IconHeadphone, IconTarget } from '@/app/_components/icons';
import { estimateTurnSecond } from '@/lib/audio-estimate';
import type { Turn } from '@/lib/types';

interface AnchorMap {
  [turnIndex: number]: number | null; // startSec，null=未标
}

function fmt(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const d = Math.floor((sec % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
}

/**
 * 音频标注栏：
 * - 无音频：上传入口（所有成员均可传，团队共享）
 * - 有音频：播放器（进度条/倍速）+ 校准模式（播放时点轮次记录起点，团队共享）+ 点击已标锚点的轮次自动 seek
 * - 无锚点时点击轮次 → 按轮次序号/文本长度在音频时长内估算位置（兜底）
 */
export default function AudioBar({
  sessionId,
  audioUrl,
  audioName,
  recordUrl,
  turns,
  anchors,
  onAnchorsChange,
  seekRequest,
  onUpload,
  fallbackDuration,
}: {
  sessionId: number;
  audioUrl: string | null;
  audioName: string | null;
  /** CSV 导入的原始录音地址（内网 OSS），通过 /api/sessions/[id]/record-audio 代理播放 */
  recordUrl: string | null;
  turns: (Turn & { startSec: number | null })[];
  /** 外部维护的锚点表 turnIndex -> startSec | null */
  anchors: AnchorMap;
  /** 校准模式下点击轮次会回调（写入锚点） */
  onAnchorsChange: (next: AnchorMap) => void;
  /** 点击轮次的跳转请求：{turnIndex, nonce} 变化时 seek */
  seekRequest: { turnIndex: number; nonce: number } | null;
  /** 上传/删除成功后回调父组件刷新 */
  onUpload: () => void;
  /** 元数据未加载完成时的兜底时长（会话导入的 duration_sec，秒） */
  fallbackDuration?: number | null;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [duration, setDuration] = useState(0);
  const [cur, setCur] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [calib, setCalib] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [savingAnchors, setSavingAnchors] = useState(false);
  // 加载失败态：偶发中断（如 Fast Refresh 掐断、网络抖动）时展示重试入口
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  // 浏览器端自动重试：首次 error 静默重建 <audio>（并恢复播放进度），再次失败才提示手动重试
  const autoRetriedRef = useRef(false);
  const resumeAtRef = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);

  // 实际播放源：优先上传的音频附件；没有附件但有 CSV 原始录音时走代理接口
  const proxySrc = recordUrl ? `/api/sessions/${sessionId}/record-audio` : null;
  const playingSrc = audioUrl ?? proxySrc;
  const isProxy = !audioUrl && !!proxySrc;

  // 播放进度驱动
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
      // preload="metadata" 阶段或播放中断网时触发。
      // 大多数是瞬时中断（Fast Refresh 掐断 / 网络抖动 / 上游 OSS 瞬断）：
      // 首次静默自动重建 <audio> 重试一次并恢复进度，二次失败才亮错误条。
      const wasPlaying = !el.paused;
      const resumeAt = el.currentTime;
      if (!autoRetriedRef.current) {
        autoRetriedRef.current = true;
        resumeAtRef.current = resumeAt;
        setReloadNonce((n) => n + 1);
        return;
      }
      setPlaying(false);
      setLoadFailed(true);
      if (wasPlaying) resumeAtRef.current = resumeAt;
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
  }, [audioUrl, reloadNonce]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate, audioUrl]);

  // 切换播放源（换条目/会话）时重置自动重试额度与恢复点
  useEffect(() => {
    autoRetriedRef.current = false;
    resumeAtRef.current = 0;
  }, [playingSrc]);

  const seekTo = useCallback((sec: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = Math.max(0, Math.min(sec, el.duration || sec));
    setCur(el.currentTime);
    void el.play().catch(() => {});
  }, []);

  // 外部「点击轮次」请求：有锚点走锚点；无锚点按「内容量+停顿」加权估算
  useEffect(() => {
    if (!seekRequest) return;
    const dur = duration > 0 ? duration : fallbackDuration ?? 0;
    const sec = estimateTurnSecond(seekRequest.turnIndex, turns, anchors, dur);
    if (typeof sec === 'number' && Number.isFinite(sec)) seekTo(sec);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seekRequest]);

  const doUpload = async (file: File) => {
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch(`/api/sessions/${sessionId}/audio`, { method: 'POST', body: form });
      const data = await res.json();
      if (data.success) {
        onUpload();
      } else {
        alert(data.error ?? '上传失败');
      }
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const doDelete = async () => {
    if (!confirm('确定删除该会话的音频附件？')) return;
    setUploading(true);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/audio`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) onUpload();
    } finally {
      setUploading(false);
    }
  };

  // 校准模式：把当前播放位置记为指定轮次的起点
  const markAnchor = (turnIndex: number) => {
    const el = audioRef.current;
    if (!el) return;
    const next: AnchorMap = { ...anchors, [turnIndex]: Number(el.currentTime.toFixed(1)) };
    onAnchorsChange(next);
  };

  const persistAnchors = async (map: AnchorMap) => {
    const payload = Object.entries(map)
      .filter(([, v]) => typeof v === 'number')
      .map(([k, v]) => ({ turnIndex: Number(k), startSec: v as number }));
    setSavingAnchors(true);
    try {
      await fetch(`/api/sessions/${sessionId}/turn-anchors`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ anchors: payload }),
      });
    } finally {
      setSavingAnchors(false);
    }
  };

  const anchoredCount = Object.values(anchors).filter((v) => typeof v === 'number').length;

  // 失败重试：换 nonce 强制重建 <audio> 重新加载（代理端已有一次自动重试兜底）
  const retryLoad = () => {
    setLoadFailed(false);
    autoRetriedRef.current = false; // 手动重试后重新获得一次自动重试额度
    setReloadNonce((n) => n + 1);
  };

  // 自动重试后恢复播放进度：重建的 <audio> 元数据就绪后 seek 回原位置
  useEffect(() => {
    if (reloadNonce === 0 || resumeAtRef.current <= 0) return;
    const el = audioRef.current;
    if (!el) return;
    const target = resumeAtRef.current;
    const restore = () => {
      el.currentTime = target;
      resumeAtRef.current = 0;
    };
    if (el.readyState >= 1) restore();
    else el.addEventListener('loadedmetadata', restore, { once: true });
  }, [reloadNonce]);

  return (
    <div className="border-b border-zinc-200 bg-white px-5 py-3 shadow-sm">
      {!playingSrc ? (
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 text-sm text-zinc-500">
            <IconHeadphone className="h-4 w-4 shrink-0" stroke strokeWidth={1.8} />
            本会话还没有音频，上传后可边听边标、点轮次直达对应位置。
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {uploading ? '上传中…' : '上传音频'}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".mp3,.wav,.m4a,.aac,.ogg,.opus,.flac,.webm,audio/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) doUpload(f);
              }}
            />
          </div>
        </div>
      ) : (
        <div className="space-y-2">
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
            <div className="flex shrink-0 items-center gap-2">
              <button
                onClick={() => {
                  const next = !calib;
                  setCalib(next);
                  if (next && !audioRef.current?.paused) {
                    audioRef.current?.pause();
                  }
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  calib
                    ? 'bg-amber-400 text-slate-900 hover:bg-amber-300'
                    : 'border border-zinc-300 text-zinc-600 hover:border-amber-400 hover:text-amber-600'
                }`}
                title="校准模式：播放到某轮开始的位置时，点击轮次即可记录该轮起点（全队共享）"
              >
                <span className="inline-flex items-center gap-1">
                  {calib ? <IconTarget className="h-3.5 w-3.5" /> : null}
                  {calib ? '校准中' : '校准轮次'}
                </span>
              </button>
              <span
                className="max-w-44 truncate text-xs text-zinc-400"
                title={audioName ?? ''}
              >
                {audioName ?? ''}
              </span>
              {isProxy ? (
                <>
                  <button
                    onClick={() => fileRef.current?.click()}
                    disabled={uploading}
                    className="text-xs text-indigo-500 hover:text-indigo-600 disabled:opacity-50"
                    title="上传本地音频附件（可选）"
                  >
                    {uploading ? '上传中…' : '上传附件'}
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".mp3,.wav,.m4a,.aac,.ogg,.opus,.flac,.webm,audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) doUpload(f);
                    }}
                  />
                </>
              ) : (
                <button
                  onClick={doDelete}
                  disabled={uploading}
                  className="text-xs text-zinc-400 hover:text-red-500 disabled:opacity-50"
                  title="删除音频"
                >
                  删除
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className={calib ? 'text-amber-600' : 'text-zinc-400'}>
              {calib
                ? '校准模式：点击左侧任意轮次 = 记录「该轮从当前位置开始」'
                : '点击左侧轮次标注并自动跳到对应音频位置（未校准的轮次按内容量估算，建议先校准）'}
            </span>
            <span className="flex items-center gap-2 text-zinc-400">
              已校准 {anchoredCount}/{turns.length} 轮
              <button
                onClick={() => persistAnchors(anchors)}
                disabled={savingAnchors || anchoredCount === 0}
                className="rounded bg-zinc-100 px-2 py-0.5 text-zinc-600 hover:bg-zinc-200 disabled:opacity-50"
              >
                {savingAnchors ? '保存中…' : '保存校准'}
              </button>
            </span>
          </div>
          <audio key={reloadNonce} ref={audioRef} src={playingSrc} preload="metadata" className="hidden" />
        </div>
      )}
    </div>
  );
}
