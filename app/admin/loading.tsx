/** 目录切换期间的内容区骨架屏（配合侧边栏导航项转圈） */
export default function AdminLoading() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="h-7 w-48 rounded bg-zinc-200" />
      <div className="h-4 w-72 rounded bg-zinc-200/80" />
      <div className="rounded-xl border border-zinc-200 bg-white p-4">
        <div className="mb-4 flex items-center justify-between">
          <div className="h-5 w-36 rounded bg-zinc-200" />
          <div className="h-8 w-28 rounded-lg bg-zinc-200" />
        </div>
        <div className="space-y-3">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="h-4 flex-1 rounded bg-zinc-100" style={{ maxWidth: `${88 - i * 9}%` }} />
              <div className="h-4 w-20 rounded bg-zinc-100" />
              <div className="h-4 w-16 rounded bg-zinc-100" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
