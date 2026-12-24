// 휴지통 목록의 우클릭 메뉴(07 · 7.5): 열기, 복원, 영구 삭제.
import { useState, type MouseEvent, type ReactNode } from 'react';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '../../components/motion/context-menu';
import { MENU_AREA_CLASS, useRowMenu } from '../../components/useRowMenu';
import { useRowKeys } from '../../components/useRowKeys';

export function TrashContextMenu({ children, onOpen, onRestore, onDelete }: {
  children: ReactNode;
  onOpen(id: number): void;
  onRestore(id: number): void;
  onDelete(id: number): void;
}) {
  const menu = useRowMenu('[data-note-id]');
  const keys = useRowKeys(menu.area, '[data-note-id]', menu.open);
  const [target, setTarget] = useState(0);

  function contextMenu(event: MouseEvent<HTMLDivElement>) {
    const row = menu.findRow(event.target);
    if (!row) {
      event.preventDefault();
      return;
    }
    menu.mark(row);
    setTarget(Number(row.dataset.noteId));
  }

  return (
    <ContextMenu open={menu.open} onOpenChange={menu.change} labels={{ label: '메모 메뉴' }}>
      <ContextMenuTrigger>
        <div ref={menu.area} tabIndex={-1} data-list-area onContextMenu={contextMenu}
          onFocus={keys.onFocus} className={`flex flex-1 flex-col ${MENU_AREA_CLASS}`}
          onKeyDown={(event) => { if (!menu.openFromKeyboard(event)) keys.onKeyDown(event); }}>
          {children}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent ariaLabel="메모 메뉴">
        <ContextMenuItem onSelect={() => { menu.row.current?.focus(); onOpen(target); }}>
          열기
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => {
          if (menu.row.current) menu.leave(menu.row.current);
          onRestore(target);
        }}>
          복원
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem tone="destructive" onSelect={() => { menu.row.current?.focus(); onDelete(target); }}>
          영구 삭제
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
