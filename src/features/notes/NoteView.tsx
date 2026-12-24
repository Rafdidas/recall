import type { ListRef, Note } from '../../api/types';
import { NoteViewHeader } from './NoteViewHeader';
import { NoteBody } from './NoteBody';

export function NoteView({ note, onSelectList, onOpenLink, onCopyError }: {
  note: Note; onSelectList(list: ListRef): void; onOpenLink(url: string): void; onCopyError(): void;
}) {
  return (
    <article className="max-w-[760px] p-6">
      <NoteViewHeader note={note} onSelectList={onSelectList} />
      <NoteBody note={note} onOpenLink={onOpenLink} onCopyError={onCopyError} />
    </article>
  );
}
