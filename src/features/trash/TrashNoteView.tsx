import type { Note } from '../../api/types';
import { formatDetailDate } from '../../lib/formatDate';
import { NoteBody } from '../notes/NoteBody';

export function TrashNoteView({ note, onOpenLink, onCopyError }: {
  note: Note; onOpenLink(url: string): void; onCopyError(): void;
}) {
  return (
    <article className="max-w-[760px] p-6">
      <div className="flex h-12 items-center text-xs text-muted-foreground">
        {note.deletedAt !== null && `${formatDetailDate(note.deletedAt, Date.now())} 삭제됨`}
      </div>
      <NoteBody note={note} onOpenLink={onOpenLink} onCopyError={onCopyError} />
    </article>
  );
}
