// 전달받은 빈 상태 내용을 가운데에 표시한다.
import type { ReactNode } from 'react';
export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full min-h-32 flex-1 items-center justify-center p-4 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}
