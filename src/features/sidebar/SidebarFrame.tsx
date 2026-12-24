// 사이드바 내용 아래에 「설정」을 고정한다. 내용을 불러오지 못해도 설정은 눌려야 해서 밖에 둔다.
import type { ReactNode } from 'react';
import { Settings } from 'lucide-react';
import { NavItem } from '../../components/NavItem';

export function SidebarFrame({ children, onOpenSettings }: { children: ReactNode; onOpenSettings(): void }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* 여기만 스크롤한다. grid라서 안의 우클릭 영역이 남는 높이를 모두 차지한다. */}
      <div className="grid min-h-0 flex-1 overflow-y-auto">{children}</div>
      <div className="shrink-0 px-3 pb-3">
        <hr className="mb-2 border-border" />
        <NavItem label="설정" icon={<Settings size={16} />} current={false} onClick={onOpenSettings} />
      </div>
    </div>
  );
}
