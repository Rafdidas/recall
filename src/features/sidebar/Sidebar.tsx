// 고정 탐색 항목과 전달받은 분류 트리를 배치한다.
import { memo, type ReactNode } from 'react';
import { Home, Inbox, Trash2 } from 'lucide-react';
import { NavItem } from '../../components/NavItem';
import { SharedLayoutBg } from '../../components/motion/shared-layout-bg';
import type { ListRef, Sidebar as SidebarData } from '../../api/types';
export const Sidebar = memo(function Sidebar({
  data,
  list,
  tree,
  onSelect,
}: {
  data: SidebarData;
  list: ListRef;
  tree: ReactNode;
  onSelect(list: ListRef): void;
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
        <h2 className="px-3 pb-2 text-xs text-muted-foreground">분류</h2>
        {data.categories.length ? (
          tree
        ) : (
          <p className="px-3 text-sm text-muted-foreground">아직 분류가 없습니다</p>
        )}
      </div>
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
