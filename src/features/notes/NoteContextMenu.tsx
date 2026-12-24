// 메모 목록의 우클릭 메뉴(07 · 7.5): 열기, 즐겨찾기, 이 분류에서 빼기.
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { useRemoveFromCategory, useSetFavorite } from '../../api/mutations';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '../../components/motion/context-menu';
import { MENU_AREA_CLASS, useRowMenu } from '../../components/useRowMenu';

const ROW = '[data-note-id]';

export function NoteContextMenu({
  children,
  categoryId,
  onOpen,
  onRemoved,
}: {
  children: ReactNode;
  /** 분류 목록이면 그 분류. 홈과 미분류는 null이다. */
  categoryId: number | null;
  onOpen(id: number): void;
  /** 메모가 지금 분류에서 빠졌거나 이미 지워졌다. */
  onRemoved?(noteId: number): void;
}) {
  const menu = useRowMenu(ROW);
  const [target, setTarget] = useState({ id: 0, favorite: false });
  const favorite = useSetFavorite();
  const remove = useRemoveFromCategory();
  const busy = useRef(false);
  // 목록에서 사라질 수 있는 행의 위치. 사라지면 그 자리의 항목으로 초점을 옮긴다.
  // 같은 메모가 다른 묶음에 남을 수 있어(홈) ID가 아니라 행 요소를 본다.
  const leaving = useRef<{ row: HTMLElement; index: number } | null>(null);

  useEffect(() => {
    const gone = leaving.current;
    const area = menu.area.current;
    if (!gone || !area || gone.row.isConnected) return;
    leaving.current = null;
    // 사용자가 그 사이 다른 곳으로 갔으면 초점을 빼앗지 않는다.
    if (document.activeElement !== document.body && document.activeElement !== area) return;
    const rows = area.querySelectorAll<HTMLElement>(ROW);
    (rows[Math.min(gone.index, rows.length - 1)] ?? area).focus();
  });

  function contextMenu(event: MouseEvent<HTMLDivElement>) {
    const row = menu.findRow(event.target);
    if (!row) {
      event.preventDefault();
      return;
    }
    menu.mark(row);
    setTarget({ id: Number(row.dataset.noteId), favorite: row.dataset.favorite === 'true' });
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    menu.openFromKeyboard(event);
  }

  // 마우스로 누른 것처럼 행에 초점을 두고, 행이 사라질 때를 위해 위치를 기억한다.
  function prepare() {
    const row = menu.row.current;
    if (!row) return;
    row.focus();
    const rows = Array.from(menu.area.current?.querySelectorAll(ROW) ?? []);
    leaving.current = { row, index: rows.indexOf(row) };
  }

  function toggleFavorite() {
    if (favorite.isPending) return;
    prepare();
    favorite.mutate({ id: target.id, favorite: !target.favorite });
  }

  async function removeFromCategory(category: number) {
    if (busy.current) return;
    busy.current = true;
    prepare();
    const noteId = target.id;
    try {
      if (await remove(noteId, category)) onRemoved?.(noteId);
    } finally {
      busy.current = false;
    }
  }

  return (
    <ContextMenu open={menu.open} onOpenChange={menu.change} labels={{ label: '메모 메뉴' }}>
      <ContextMenuTrigger>
        <div
          ref={menu.area}
          tabIndex={-1}
          onContextMenu={contextMenu}
          onKeyDown={keyDown}
          className={`flex flex-1 flex-col ${MENU_AREA_CLASS}`}
        >
          {children}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent ariaLabel="메모 메뉴">
        <ContextMenuItem
          onSelect={() => {
            menu.row.current?.focus();
            onOpen(target.id);
          }}
        >
          열기
        </ContextMenuItem>
        <ContextMenuItem onSelect={toggleFavorite}>
          {target.favorite ? '즐겨찾기 해제' : '즐겨찾기 추가'}
        </ContextMenuItem>
        {categoryId !== null && (
          <ContextMenuItem onSelect={() => void removeFromCategory(categoryId)}>
            이 분류에서 빼기
          </ContextMenuItem>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
