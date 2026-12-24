import { Plus } from 'lucide-react';
import { Button } from '../../components/motion/button/base';
import { Tooltip } from '../../components/motion/tooltip';

export function TopBar({ onNew }: { onNew(): void }) {
  return <div className="flex h-full w-full items-center justify-between">
    <span>Recall</span>
    <Tooltip content="새 메모 (Ctrl+N)">
      <Button size="sm" onClick={onNew}><Plus size={16} />새 메모</Button>
    </Tooltip>
  </div>;
}
