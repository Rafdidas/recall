import type { Note } from '../../api/types';
import { Button } from '../../components/motion/button/base';
import { FOCUS_RING } from '../../components/focusRing';
import { formatDetailDate } from '../../lib/formatDate';
import { NoteBody } from '../notes/NoteBody';

export function TrashNoteView({ note, onOpenLink, onCopyError, onOpenNoteLink, onRestore, onDelete }: {
  note: Note; onOpenLink(url: string): void; onCopyError(): void; onOpenNoteLink?(target: string): void; onRestore?(): void; onDelete?(): void;
}) {
  return (
    <article className="max-w-[760px] p-6">
      <div className="flex h-12 items-center justify-between gap-3">
        <span className="min-w-0 truncate text-xs text-muted-foreground">
          {note.deletedAt !== null && `${formatDetailDate(note.deletedAt, Date.now())} 삭제됨`}
        </span>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" variant="outline" className={`whitespace-nowrap ${FOCUS_RING}`} onClick={onRestore}>
            복원
          </Button>
          <Button size="sm"
            className={`whitespace-nowrap bg-destructive text-background hover:bg-destructive/90 ${FOCUS_RING}`}
            onClick={onDelete}>
            영구 삭제
          </Button>
        </div>
      </div>
      <NoteBody note={note} onOpenLink={onOpenLink} onCopyError={onCopyError} onOpenNoteLink={onOpenNoteLink} />
    </article>
  );
}
