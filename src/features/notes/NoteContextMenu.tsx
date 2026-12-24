// 메모 목록의 우클릭 메뉴(07 · 7.5): 열기, 즐겨찾기, 이 분류에서 빼기, 삭제. 행의 Delete와 방향 키도 여기서 받는다.
import { useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { useRemoveFromCategory, useSetFavorite } from '../../api/mutations';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from '../../components/motion/context-menu';
import { MENU_AREA_CLASS, useRowMenu } from '../../components/useRowMenu';
import { useRowKeys } from '../../components/useRowKeys';
import { isDeleteKey } from '../../lib/deleteKey';

const ROW = '[data-note-id]';

export function NoteContextMenu({
  children,
  categoryId,
  onOpen,
  onRemoved,
  onTrash,
}: {
  children: ReactNode;
  /** 분류 목록이면 그 분류. 홈과 미분류는 null이다. */
  categoryId: number | null;
  onOpen(id: number): void;
  /** 메모가 지금 분류에서 빠졌거나 이미 지워졌다. */
  onRemoved?(noteId: number): void;
  onTrash(noteId: number): void;
}) {
  const menu = useRowMenu(ROW);
  const keys = useRowKeys(menu.area, ROW, menu.open);
  const [target, setTarget] = useState({ id: 0, favorite: false });
  const favorite = useSetFavorite();
  const remove = useRemoveFromCategory();
  const busy = useRef(false);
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
    if (menu.openFromKeyboard(event)) return;
    keys.onKeyDown(event);
    if (!isDeleteKey(event.nativeEvent)) return;
    const row = menu.findRow(event.target);
    if (!row) return;
    event.preventDefault();
    menu.leave(row);
    onTrash(Number(row.dataset.noteId));
  }

  // 마우스로 누른 것처럼 행에 초점을 두고, 행이 사라질 때를 위해 위치를 기억한다.
  function prepare() {
    if (menu.row.current) menu.leave(menu.row.current);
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
          data-list-area
          onContextMenu={contextMenu}
          onKeyDown={keyDown}
          onFocus={keys.onFocus}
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
        <ContextMenuSeparator />
        <ContextMenuItem tone="destructive" onSelect={() => { prepare(); onTrash(target.id); }}>
          삭제
          <ContextMenuShortcut>Delete</ContextMenuShortcut>
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
