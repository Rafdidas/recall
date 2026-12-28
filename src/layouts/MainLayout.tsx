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
        {/* 스크롤은 사이드바 내용이 정한다. 아래에 고정하는 「설정」이 목록 위에 겹치지 않게 한다. */}
        <aside className="relative flex w-60 shrink-0 flex-col border-r border-border bg-card">
          {sidebar}
        </aside>
        <section
          aria-label="메모 목록"
          className="relative w-80 shrink-0 overflow-x-hidden overflow-y-auto border-r border-border"
        >
          {list}
        </section>
        {/* 링크로 메모를 열면 초점을 여기에 둔다. 테두리는 그리지 않는다. */}
        <section ref={detailRef} aria-label="메모 상세" tabIndex={-1}
          className="relative min-w-[400px] flex-1 overflow-y-auto outline-none">
          {detail}
        </section>
      </div>
      {toast}
      {dialog}
    </div>
  );
}
