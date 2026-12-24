import { Suspense } from 'react';
import Workbench from './workbench';

export function generateStaticParams() {
  return [{ id: '1' }, { id: '2' }, { id: '3' }, { id: '4' }, { id: '5' }];
}

export default function AnnotationWorkbenchPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-zinc-100 text-zinc-500">正在加载标注工作台…</div>}>
      <Workbench />
    </Suspense>
  );
}
