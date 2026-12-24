'use client';

/**
 * 统一风格线性图标库（24×24 viewBox，fill="currentColor"，继承文字颜色）
 * 全站导航/目录/按钮图标统一从此处引用，不再使用 emoji。
 */

export type IconProps = {
  className?: string;
  /** 是否描边风格（默认填充风格） */
  stroke?: boolean;
  /** 描边宽度（仅 stroke 风格生效） */
  strokeWidth?: number;
};

function I({
  className = 'h-4 w-4',
  children,
  stroke = false,
  strokeWidth = 2,
  viewBox = '0 0 24 24',
}: IconProps & { children: React.ReactNode; strokeWidth?: number; viewBox?: string }) {
  return (
    <svg
      viewBox={viewBox}
      className={className}
      fill={stroke ? 'none' : 'currentColor'}
      stroke={stroke ? 'currentColor' : undefined}
      strokeWidth={stroke ? strokeWidth : undefined}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

/* ───────── 导航/目录图标 ───────── */

/** 数据管理 · 导入下载 */
export function IconImport(p: IconProps) {
  return (
    <I {...p}>
      <path d="M12 3v10m0 0 3.5-3.5M12 13 8.5 9.5" />
      <path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
    </I>
  );
}

/** 标注规则 · 标签 */
export function IconTag(p: IconProps) {
  return (
    <I {...p}>
      <path d="M3 11.5V4a1 1 0 0 1 1-1h7.5a2 2 0 0 1 1.41.59l7.5 7.5a2 2 0 0 1 0 2.82l-5.5 5.5a2 2 0 0 1-2.82 0l-7.5-7.5A2 2 0 0 1 3 11.5Z" />
      <circle cx="7.5" cy="7.5" r="1.4" />
    </I>
  );
}

/** AI 预标注 · 机器人 */
export function IconRobot(p: IconProps) {
  return (
    <I {...p}>
      <rect x="4" y="8" width="16" height="12" rx="2.5" />
      <path d="M12 8V4.5m0 0h3M9 13v1.5m6-1.5v1.5M2.5 12v3m19-3v3" />
    </I>
  );
}

/** 任务管理 · 清单 */
export function IconClipboard(p: IconProps) {
  return (
    <I {...p}>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 2.5h6a1 1 0 0 1 1 1V5H8V3.5a1 1 0 0 1 1-1Z" />
      <path d="M9 11h6m-6 4h4" />
    </I>
  );
}

/** 验收台 · 勾选徽章 */
export function IconCheckBadge(p: IconProps) {
  return (
    <I {...p}>
      <path d="M12 2.5 14.4 5l3.4-.3.3 3.4L20.5 10.5 19 13.7l1.4 3.2-2.4 2.4-3.2-.4-2.8 2-2.8-2-3.2.4-2.4-2.4L5 13.7 3.5 10.5 5.9 8.1l.3-3.4L9.6 5 12 2.5Z" />
      <path d="m9 12.2 2 2 4-4.2" />
    </I>
  );
}

/** 评测集 · 样本箱 */
export function IconBox(p: IconProps) {
  return (
    <I {...p}>
      <path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5v-9Z" />
      <path d="M3.5 7.5 12 12l8.5-4.5M12 12v9" />
    </I>
  );
}

/** 外链 · 新窗口跳转 */
export function IconExternal(p: IconProps) {
  return (
    <I {...p}>
      <path d="M14 4h6v6" />
      <path d="M20 4 11 13" />
      <path d="M20 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h5" />
    </I>
  );
}

/** 我的任务 · 书写笔 */
export function IconEdit(p: IconProps) {
  return (
    <I {...p}>
      <path d="M4 20h16M13.8 4.2l3 3L8 16l-4 1 1-4 8.8-8.8Z" />
    </I>
  );
}

/* ───────── 功能图标 ───────── */

/** 播放 */
export function IconPlay(p: IconProps) {
  return (
    <I {...p} viewBox="0 0 24 24">
      <path d="M8 5.5c0-.83.92-1.34 1.63-.9l10.2 6.5a1.06 1.06 0 0 1 0 1.8l-10.2 6.5A1.06 1.06 0 0 1 8 18.5v-13Z" />
    </I>
  );
}

/** 暂停 */
export function IconPause(p: IconProps) {
  return (
    <I {...p}>
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </I>
  );
}

/** 耳机 · 音频 */
export function IconHeadphone(p: IconProps) {
  return (
    <I {...p}>
      <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <rect x="3" y="14" width="4" height="6" rx="1.5" />
      <rect x="17" y="14" width="4" height="6" rx="1.5" />
    </I>
  );
}

/** 电话 · 原始录音 */
export function IconPhone(p: IconProps) {
  return (
    <I {...p}>
      <path d="M5 3h3l1.8 4.5-2.2 1.7a13.5 13.5 0 0 0 7.2 7.2l1.7-2.2L21 16v3a2 2 0 0 1-2.2 2A17 17 0 0 1 3 5.2 2 2 0 0 1 5 3Z" />
    </I>
  );
}

/** 闪电 · 运行/被打断 */
export function IconBolt(p: IconProps) {
  return (
    <I {...p}>
      <path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5L13 2Z" />
    </I>
  );
}

/** 睡眠 · 用户沉默 */
export function IconMoon(p: IconProps) {
  return (
    <I {...p}>
      <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" />
    </I>
  );
}

/** AI 徽标 · 小机器人头 */
export function IconBotBadge(p: IconProps) {
  return (
    <I {...p}>
      <rect x="5" y="9" width="14" height="10" rx="2.5" />
      <path d="M12 9V5m0 0h2.5M9 13.5v1m6-1v1" />
      <circle cx="12" cy="3.5" r="1.2" />
    </I>
  );
}

/** 运行（三角形） */
export function IconRun(p: IconProps) {
  return (
    <I {...p}>
      <path d="M7 5.5c0-.83.92-1.34 1.63-.9l10.2 6.5a1.06 1.06 0 0 1 0 1.8l-10.2 6.5A1.06 1.06 0 0 1 7 18.5v-13Z" />
    </I>
  );
}

/** 重跑（循环箭头） */
export function IconRerun(p: IconProps) {
  return (
    <I {...p}>
      <path d="M20 12a8 8 0 1 1-2.34-5.66" />
      <path d="M20 3v4h-4" />
    </I>
  );
}

/** 对勾 */
export function IconCheck(p: IconProps) {
  return (
    <I {...p}>
      <path d="m5 12.5 4.5 4.5L19 7" />
    </I>
  );
}

/** 叉 */
export function IconX(p: IconProps) {
  return (
    <I {...p}>
      <path d="M6 6l12 12M18 6 6 18" />
    </I>
  );
}

/** 铅笔 · 编辑 */
export function IconPencil(p: IconProps) {
  return (
    <I {...p}>
      <path d="M4 20h16M13.8 4.2l3 3L8 16l-4 1 1-4 8.8-8.8Z" />
    </I>
  );
}

/** 文档 · CSV 文件 */
export function IconDoc(p: IconProps) {
  return (
    <I {...p}>
      <path d="M6 2.5h8L19 8v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-18a1 1 0 0 1 1-1Z" />
      <path d="M14 2.5V8h5" />
    </I>
  );
}

/** 空盒子 · 空态 */
export function IconEmpty(p: IconProps) {
  return (
    <I {...p} className={p.className ?? 'h-10 w-10'}>
      <path d="M3 12h3l2 3h8l2-3h3" />
      <path d="M5 5h14l2 7v7a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19v-7l2-7Z" />
    </I>
  );
}

/** 指向 · 选择轮次 */
export function IconPointLeft(p: IconProps) {
  return (
    <I {...p}>
      <path d="M11 8V4.8a1.8 1.8 0 0 0-3.6-.3L6.8 10H4.5A1.5 1.5 0 0 0 3 11.5v1.2c0 .3.05.6.15.9l2.3 5.6A2 2 0 0 0 7.3 20.5H15a2 2 0 0 0 2-2v-6.9a2 2 0 0 0-.59-1.41L13 6.8A2 2 0 0 0 11 8Z" />
    </I>
  );
}

/** 校准 · 靶心 */
export function IconTarget(p: IconProps) {
  return (
    <I {...p}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1" />
    </I>
  );
}

/** 结果 · 成功圆勾 */
export function IconOkCircle(p: IconProps) {
  return (
    <I {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.5 2.5 2.5 5-5.5" />
    </I>
  );
}

/** 结果 · 失败圆叉 */
export function IconErrCircle(p: IconProps) {
  return (
    <I {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="m9 9 6 6m0-6-6 6" />
    </I>
  );
}

/** 向下箭头（折叠展开，可配 rotate） */
export function IconChevron(p: IconProps) {
  return (
    <I {...p}>
      <path d="m6 9 6 6 6-6" />
    </I>
  );
}

export function IconChevronLeft(p: IconProps) {
  return (
    <I {...p}>
      <path d="m15 18-6-6 6-6" />
    </I>
  );
}

export function IconChevronRight(p: IconProps) {
  return (
    <I {...p}>
      <path d="m9 18 6-6-6-6" />
    </I>
  );
}
