import { useLayoutEffect, useRef, useState } from 'react';
import { Tooltip } from './motion/tooltip';

export type Chip = { id: number | null; label: string };

export function ChipRow({ chips, onSelect }: { chips: Chip[]; onSelect(id: number | null): void }) {
  const container = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(chips.length);

  useLayoutEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    function update() {
      if (!container.current || !measure.current) return;
      const widths = Array.from(measure.current.children, (child) => child.getBoundingClientRect().width);
      // 칩이 필요한 만큼만 차지해야 뒤의 버튼이 칩 바로 옆에 온다. 좁으면 줄어들고 접힌다.
      const total = widths.reduce((sum, width) => sum + width, 8 * Math.max(0, widths.length - 1));
      container.current.style.maxWidth = `${Math.ceil(total) + 1}px`;
      const available = container.current.clientWidth;
      let used = 0;
      let count = 0;
      for (const width of widths) {
        if (count > 0 && used + width + 8 > available) break;
        used += width + (count ? 8 : 0);
        count++;
      }
      if (count < widths.length) {
        while (count > 1 && used + 48 > available) used -= widths[--count] + 8;
      }
      setVisible(count);
    }
    const observer = new ResizeObserver(update);
    if (container.current) observer.observe(container.current);
    update();
    return () => observer.disconnect();
  }, [chips]);

  const hidden = chips.slice(visible);
  return (
    <div ref={container} className="relative flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
      {chips.slice(0, visible).map((chip) => (
        <button key={chip.id ?? 'none'} type="button" onClick={() => onSelect(chip.id)}
          className={'min-w-0 shrink cursor-pointer truncate rounded-full border border-border-strong px-2 py-1 '
            + 'text-xs hover:bg-card focus-visible:outline-2 focus-visible:outline-accent'}>
          {chip.label}
        </button>
      ))}
      {hidden.length > 0 && (
        <Tooltip content={hidden.map((chip) => chip.label).join(', ')}>
          <button type="button" className={'shrink-0 cursor-pointer rounded px-1 text-xs hover:bg-card '
            + 'focus-visible:outline-2 focus-visible:outline-accent'}>
            +{hidden.length}
          </button>
        </Tooltip>
      )}
      <div ref={measure} aria-hidden="true" className="pointer-events-none invisible absolute flex w-max gap-2">
        {chips.map((chip) => (
          <span key={chip.id ?? 'none'} className="rounded-full border px-2 py-1 text-xs">{chip.label}</span>
        ))}
      </div>
    </div>
  );
}
