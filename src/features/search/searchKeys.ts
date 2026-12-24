// 검색창과 결과 목록이 함께 쓰는 키 판단이다.
import type { KeyboardEvent } from 'react';

// 우클릭 메뉴를 닫는 Esc는 검색을 닫지 않는다. 메뉴가 열려 있으면 대상 행에 data-menu-open이 있다.
export function isDismissKey(event: KeyboardEvent) {
  return (
    event.key === 'Escape' &&
    !event.nativeEvent.isComposing &&
    event.keyCode !== 229 &&
    !event.defaultPrevented &&
    !document.querySelector('[data-menu-open]')
  );
}
