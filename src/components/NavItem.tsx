// 사이드바의 한 항목을 전달받은 내용으로 표시한다.
import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { FOCUS_RING } from './focusRing';

export function NavItem({
  label,
  count,
  current,
  icon,
  onClick,
}: {
  label: string;
  count?: number;
  current: boolean;
  icon?: ReactNode;
  onClick(): void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={current ? 'page' : undefined}
      className={'relative flex h-8 w-full items-center gap-2 rounded px-3 text-left text-sm text-foreground '
        + FOCUS_RING}
    >
      {current ? (
        <motion.span
          data-selection
          aria-hidden="true"
          layoutId="recall-sidebar-selection"
          className="absolute inset-0 rounded border-l-2 border-accent bg-foreground/10"
        />
      ) : null}
      <span className="relative">{icon}</span>
      <span className="relative min-w-0 flex-1 truncate">{label}</span>
      {count ? <span className="relative text-xs text-foreground">{count}</span> : null}
    </button>
  );
}
