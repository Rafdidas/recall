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

export function TrashContextMenu({ children, onOpen, onRestore, onDelete }: {
  children: ReactNode;
  onOpen(id: number): void;
  onRestore(id: number): void;
  onDelete(id: number): void;
}) {
  const menu = useRowMenu('[data-note-id]');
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
          onKeyDown={menu.openFromKeyboard} className={`flex flex-1 flex-col ${MENU_AREA_CLASS}`}>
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
