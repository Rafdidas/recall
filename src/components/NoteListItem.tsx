// 메모 제목과 보조 정보를 선택 가능한 한 행으로 표시한다.
import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { FOCUS_RING } from './focusRing';

export function NoteListItem({
  noteId,
  title,
  meta,
  favorite,
  favoriteLabel,
  current,
  onClick,
}: {
  /** 우클릭 메뉴가 어느 메모인지 알 수 있게 행에 남긴다. */
  noteId?: number;
  title: string;
  /** 둘째 줄. 검색 결과는 강조한 본문 한 줄을 넘긴다. */
  meta: ReactNode;
  favorite: boolean;
  favoriteLabel: string;
  current: boolean;
  onClick(): void;
}) {
  return (
    <button
      type="button"
      data-note-id={noteId}
      data-favorite={favorite}
      onClick={onClick}
      aria-current={current ? 'true' : undefined}
      className={`relative flex h-14 w-full scroll-mt-10 flex-col justify-center px-4 text-left ${FOCUS_RING}`}
    >
      {current ? (
        <motion.span
          aria-hidden="true"
          layoutId="recall-note-selection"
          className="absolute inset-0 border-l-2 border-accent bg-card"
        />
      ) : null}
      <span className="relative flex w-full gap-2 text-sm">
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {favorite ? <span role="img" aria-label={favoriteLabel}>★</span> : null}
      </span>
      <span className="relative w-full truncate text-xs text-muted-foreground">{meta}</span>
    </button>
  );
}
