// 검색 중에는 사이드바의 선택 표시만 투명도 50%로 흐리게 한다(06 · M-2). 글자는 그대로다.
import type { ReactNode } from 'react';

export function SidebarSelection({ dimmed, children }: { dimmed: boolean; children: ReactNode }) {
  return (
    <div
      data-searching={dimmed ? '' : undefined}
      // motion이 선택 표시에 opacity를 직접 넣을 수 있어 important로 덮는다.
      className="contents data-searching:[&_[data-selection]]:opacity-50!"
    >
      {children}
    </div>
  );
}
