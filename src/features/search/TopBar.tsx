import type { ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '../../components/motion/button/base';
import { Tooltip } from '../../components/motion/tooltip';
import { FOCUS_RING } from '../../components/focusRing';

export function TopBar({ onNew, children }: { onNew(): void; children?: ReactNode }) {
  return <div className="flex h-full w-full items-center">
    {/* 상단바의 왼쪽 여백 16px를 더해 검색창이 목록 칸(240px)에서 시작한다. */}
    <span className="w-56 shrink-0">Recall</span>
    {children}
    <div className="ml-auto">
      <Tooltip content="새 메모 (Ctrl+N)">
        <Button size="sm" className={FOCUS_RING} onClick={onNew}><Plus size={16} />새 메모</Button>
      </Tooltip>
    </div>
  </div>;
}
