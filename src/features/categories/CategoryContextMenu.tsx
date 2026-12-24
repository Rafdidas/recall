// 사이드바의 분류 우클릭 메뉴(07 · 7.4.1)와 F2 이름 바꾸기를 담당한다.
import { useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from '../../components/motion/context-menu';
import { MENU_AREA_CLASS, useRowMenu } from '../../components/useRowMenu';

export function CategoryContextMenu({
  children,
  selectedId,
  onCreate,
  onRename,
  onMove,
  onDelete,
}: {
  children: ReactNode;
  selectedId: number | null;
  onCreate(parentId: number | null): void;
  onRename(id: number): void;
  onMove(id: number): void;
  onDelete(id: number): void;
}) {
  // 분류 트리의 행에는 data-value(분류 ID)가 붙어 있다.
  const menu = useRowMenu('[role="treeitem"][data-value]');
  // null은 사이드바 빈 곳의 메뉴다.
  const [targetId, setTargetId] = useState<number | null>(null);

  function contextMenu(event: MouseEvent<HTMLDivElement>) {
    const next = menu.findRow(event.target);
    // 고정 항목 같은 다른 버튼에서는 아무 메뉴도 열지 않는다.
    if (!next && (event.target as HTMLElement).closest('button')) {
      event.preventDefault();
      return;
    }
    menu.mark(next);
    setTargetId(next ? Number(next.dataset.value) : null);
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'F2') {
      menu.openFromKeyboard(event);
      return;
    }
    const focused = menu.findRow(event.target);
    const id = focused ? Number(focused.dataset.value) : selectedId;
    if (id === null) return;
    event.preventDefault();
    onRename(id);
  }

  // 대화상자가 닫힌 뒤 초점이 돌아올 수 있게, 열기 전에 행에 초점을 둔다.
  function choose(action: (id: number) => void) {
    if (targetId === null) return;
    menu.row.current?.focus();
    action(targetId);
  }

  return (
    <ContextMenu open={menu.open} onOpenChange={menu.change} labels={{ label: '분류 메뉴' }}>
      <ContextMenuTrigger>
        <div
          ref={menu.area}
          tabIndex={-1}
          onContextMenu={contextMenu}
          onKeyDown={keyDown}
          className={`min-h-full ${MENU_AREA_CLASS}`}
        >
          {children}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent ariaLabel="분류 메뉴">
        {targetId === null ? (
          <ContextMenuItem onSelect={() => onCreate(null)}>최상위 분류 만들기</ContextMenuItem>
        ) : (
          <>
            <ContextMenuItem onSelect={() => choose(onCreate)}>하위 분류 만들기</ContextMenuItem>
            <ContextMenuItem onSelect={() => choose(onRename)}>
              이름 바꾸기
              <ContextMenuShortcut>F2</ContextMenuShortcut>
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => choose(onMove)}>이동…</ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem tone="destructive" onSelect={() => choose(onDelete)}>
              삭제
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
