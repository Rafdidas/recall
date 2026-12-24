// 상단과 세 칸의 배치 및 독립 스크롤을 제공한다.
import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function MainLayout({
  sidebar,
  list,
  detail,
  detailId,
  toast,
  topBar,
  dialog,
  detailMode,
}: {
  sidebar: ReactNode;
  list: ReactNode;
  detail: ReactNode;
  detailId?: number | null;
  toast?: ReactNode;
  topBar?: ReactNode;
  dialog?: ReactNode;
  detailMode?: string;
}) {
  const detailRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (detailRef.current) detailRef.current.scrollTop = 0;
  }, [detailId, detailMode]);
  return (
    <div className="flex h-screen min-w-[960px] flex-col overflow-hidden bg-background text-foreground">
      <header className="flex h-12 shrink-0 items-center border-b border-border px-4 font-semibold">
        {topBar ?? 'Recall'}
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="relative w-60 shrink-0 overflow-y-auto border-r border-border bg-card">
          {sidebar}
        </aside>
        <section
          aria-label="메모 목록"
          className="relative w-80 shrink-0 overflow-x-hidden overflow-y-auto border-r border-border"
        >
          {list}
        </section>
        <section ref={detailRef} aria-label="메모 상세" className="relative min-w-[400px] flex-1 overflow-y-auto">
          {detail}
        </section>
      </div>
      {toast}
      {dialog}
    </div>
  );
}
