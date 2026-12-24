// 목록의 ↑ ↓ Home End 이동과 「Tab으로 들어올 행은 하나」를 맡는다(06 · 6.6).
// 메모가 5,000개일 수 있어, 상태를 바꿔 다시 그리지 않고 useRowMenu처럼 행을 DOM으로 다룬다.
import { useLayoutEffect, useRef, type FocusEvent, type KeyboardEvent, type RefObject } from 'react';

export function useRowKeys(area: RefObject<HTMLElement | null>, rowSelector: string, menuOpen: boolean) {
  // 마지막으로 초점이 있던 행. 같은 메모가 두 묶음에 있을 수 있어 ID가 아니라 행 요소를 기억한다.
  const last = useRef<HTMLElement | null>(null);
  // 지금 tabIndex가 0인 행.
  const stop = useRef<HTMLElement | null>(null);

  const rows = () => Array.from(area.current?.querySelectorAll<HTMLElement>(rowSelector) ?? []);

  function setStop(next: HTMLElement) {
    if (stop.current && stop.current !== next) stop.current.tabIndex = -1;
    next.tabIndex = 0;
    stop.current = next;
  }

  // 행이 생기거나 사라지거나 열린 메모가 바뀌면 이 훅을 쓰는 목록이 다시 그려지므로, 그때마다 맞춘다.
  useLayoutEffect(() => {
    const all = rows();
    const next = all.find((row) => row === last.current)
      ?? all.find((row) => row.hasAttribute('aria-current'))
      ?? all[0];
    for (const row of all) row.tabIndex = row === next ? 0 : -1;
    stop.current = next ?? null;
  });

  function onFocus(event: FocusEvent<HTMLElement>) {
    const row = (event.target as HTMLElement).closest<HTMLElement>(rowSelector);
    if (!row || !area.current?.contains(row)) return;
    last.current = row;
    setStop(row);
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const { key } = event;
    if (key !== 'ArrowUp' && key !== 'ArrowDown' && key !== 'Home' && key !== 'End') return;
    if (menuOpen || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
    if (event.nativeEvent.isComposing || event.defaultPrevented) return;
    const all = rows();
    const index = all.indexOf(event.target as HTMLElement);
    // 머리글의 버튼 같은 다른 곳의 키는 건드리지 않는다.
    if (index < 0 && event.target !== area.current) return;
    event.preventDefault();
    let next = index;
    if (key === 'Home') next = 0;
    else if (key === 'End') next = all.length - 1;
    else if (key === 'ArrowDown') next = Math.min(all.length - 1, index + 1);
    else next = index < 0 ? all.length - 1 : Math.max(0, index - 1);
    const row = all[next];
    if (!row) return;
    row.focus({ preventScroll: true });
    // 행의 scroll-mt가 위에 붙은 머리글만큼 자리를 남긴다.
    row.scrollIntoView?.({ block: 'nearest' });
  }

  return { onFocus, onKeyDown };
}
