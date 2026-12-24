// 선택된 목록 내용을 칸 안에 배치한다.
import type { ReactNode } from 'react';
export function ListPane({ children }: { children: ReactNode }) {
  return <div className="flex min-h-full flex-col">{children}</div>;
}
