// 고정 탐색 항목과 전달받은 분류 트리를 배치한다.
import { memo, type ReactNode } from 'react';
import { Home, Inbox, Plus, Trash2 } from 'lucide-react';
import { Tooltip } from '../../components/motion/tooltip';
import { NavItem } from '../../components/NavItem';
import { SharedLayoutBg } from '../../components/motion/shared-layout-bg';
import type { ListRef, Sidebar as SidebarData } from '../../api/types';
export const Sidebar = memo(function Sidebar({
  data,
  list,
  tree,
  onSelect,
  onNewCategory,
}: {
  data: SidebarData;
  list: ListRef;
  tree: ReactNode;
  onSelect(list: ListRef): void;
  onNewCategory?(): void;
}) {
  return (
    <nav aria-label="목록 선택" className="space-y-4 p-3">
      <SharedLayoutBg>
        <div>
          <NavItem
            label="홈"
            icon={<Home size={16} />}
            current={list.kind === 'home'}
            onClick={() => onSelect({ kind: 'home' })}
          />
        </div>
      </SharedLayoutBg>
      <div>
        <div className="flex items-center justify-between pb-2 pl-3 pr-1">
          <h2 className="text-xs text-muted-foreground">분류</h2>
          <Tooltip content="새 분류">
            <button
              type="button"
              aria-label="새 분류"
              onClick={onNewCategory}
              className="grid size-6 place-items-center rounded hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-accent"
            >
              <Plus size={14} aria-hidden="true" />
            </button>
          </Tooltip>
        </div>
        {data.categories.length ? (
          tree
        ) : (
          <p className="px-3 text-sm text-muted-foreground">[+]로 첫 분류를 만드세요</p>
        )}
      </div>
      <hr className="border-border" />
      <SharedLayoutBg>
        <div>
          <NavItem
            label="미분류"
            icon={<Inbox size={16} />}
            count={data.uncategorizedCount}
            current={list.kind === 'uncategorized'}
            onClick={() => onSelect({ kind: 'uncategorized' })}
          />
        </div>
        <div>
          <NavItem
            label="휴지통"
            icon={<Trash2 size={16} />}
            count={data.trashCount}
            current={list.kind === 'trash'}
            onClick={() => onSelect({ kind: 'trash' })}
          />
        </div>
      </SharedLayoutBg>
    </nav>
  );
});
