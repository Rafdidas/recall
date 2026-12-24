// 상단과 세 칸의 배치 및 독립 스크롤을 제공한다.
import type { ReactNode } from 'react';
export function MainLayout({
  sidebar,
  list,
  detail,
}: {
  sidebar: ReactNode;
  list: ReactNode;
  detail: ReactNode;
}) {
  return (
    <div className="flex h-screen min-w-[960px] flex-col overflow-hidden bg-background text-foreground">
      <header className="flex h-12 shrink-0 items-center border-b border-border px-4 font-semibold">
        Recall
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="w-60 shrink-0 overflow-y-auto border-r border-border bg-card">
          {sidebar}
        </aside>
        <section
          aria-label="메모 목록"
          className="w-80 shrink-0 overflow-x-hidden overflow-y-auto border-r border-border"
        >
          {list}
        </section>
        <section aria-label="메모 상세" className="min-w-[400px] flex-1 overflow-y-auto">
          {detail}
        </section>
      </div>
    </div>
  );
}
