// 메모 제목과 보조 정보를 선택 가능한 한 행으로 표시한다.
import { motion } from 'motion/react';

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
  meta: string;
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
      className="relative flex h-14 w-full flex-col justify-center px-4 text-left"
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
      <span className="relative text-xs text-muted-foreground">{meta}</span>
    </button>
  );
}
