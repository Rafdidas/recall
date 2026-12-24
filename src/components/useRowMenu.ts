// 한 영역의 여러 행이 우클릭 메뉴 하나를 함께 쓸 때 필요한 표시, 키보드 열기, 초점 복귀를 담당한다.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

// 메뉴의 대상 행(data-menu-open)에 테두리를 그린다.
export const MENU_AREA_CLASS =
  'outline-none [&_[data-menu-open]]:ring-1 [&_[data-menu-open]]:ring-accent [&_[data-menu-open]]:ring-inset';

export function useRowMenu(rowSelector: string) {
  const [open, setOpen] = useState(false);
  /** 메뉴를 감싸는 영역. tabIndex={-1}이어야 Esc 뒤에 행으로 초점을 돌릴 수 있다. */
  const area = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLElement | null>(null);
  // 목록에서 사라질 수 있는 행의 위치. 사라지면 그 자리의 항목으로 초점을 옮긴다.
  // 같은 메모가 다른 묶음에 남을 수 있어(홈) ID가 아니라 행 요소를 본다.
  const leaving = useRef<{ row: HTMLElement; index: number } | null>(null);

  useEffect(() => {
    const gone = leaving.current;
    const container = area.current;
    if (!gone || !container || gone.row.isConnected) return;
    leaving.current = null;
    // 사용자가 그 사이 다른 곳으로 갔으면 초점을 빼앗지 않는다.
    if (document.activeElement !== document.body && document.activeElement !== container) return;
    const rows = container.querySelectorAll<HTMLElement>(rowSelector);
    (rows[Math.min(gone.index, rows.length - 1)] ?? container).focus();
  });

  /** 그 행에 초점을 두고, 사라질 때를 위해 위치를 기억한다. */
  function leave(target: HTMLElement) {
    target.focus();
    const rows = Array.from(area.current?.querySelectorAll(rowSelector) ?? []);
    leaving.current = { row: target, index: rows.indexOf(target) };
  }

  const findRow = (target: EventTarget) => (target as HTMLElement).closest<HTMLElement>(rowSelector);

  function mark(next: HTMLElement | null) {
    row.current?.removeAttribute('data-menu-open');
    next?.setAttribute('data-menu-open', '');
    row.current = next;
  }

  function change(next: boolean) {
    setOpen(next);
    if (next) return;
    const last = row.current;
    last?.removeAttribute('data-menu-open');
    // Esc로 닫으면 메뉴가 영역 전체에 초점을 주므로 원래 행으로 돌려보낸다.
    setTimeout(() => {
      if (document.activeElement === area.current) last?.focus();
    }, 0);
  }

  // Shift+F10과 메뉴 키를 처리했으면 true다.
  function openFromKeyboard(event: KeyboardEvent) {
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return false;
    event.preventDefault();
    const target = findRow(event.target);
    if (!target) return true;
    // 메뉴가 영역 전체가 아니라 그 행 위치에 열리도록 행에서 우클릭 사건을 만든다.
    const rect = target.getBoundingClientRect();
    target.dispatchEvent(
      new window.MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: rect.left + 24,
        clientY: rect.top + rect.height / 2,
      }),
    );
    return true;
  }

  return { open, change, area, row, mark, findRow, openFromKeyboard, leave };
}
