import type { ListRef, Note } from '../../api/types';
import { NoteViewHeader } from './NoteViewHeader';
import { NoteBody } from './NoteBody';

export function NoteView({ note, onSelectList, onOpenLink, onCopyError, onOpenNoteLink, onEdit, onEditCategories, onTrash }: {
  note: Note; onSelectList(list: ListRef): void; onOpenLink(url: string): void; onCopyError(): void;
  onOpenNoteLink?(target: string): void; onEdit?(): void; onEditCategories?(): void; onTrash?(): void;
}) {
  return (
    <article className="max-w-[760px] p-6">
      <NoteViewHeader note={note} onSelectList={onSelectList} onEdit={onEdit}
        onEditCategories={onEditCategories} onTrash={onTrash} />
      <div onDoubleClick={(event) => {
        if (!(event.target instanceof Element)) return;
        if (event.target.closest('a, button')) return;
        if (event.target.closest('.markdown-body, [role="alert"]')) onEdit?.();
      }}>
        <NoteBody note={note} onOpenLink={onOpenLink} onCopyError={onCopyError} onOpenNoteLink={onOpenNoteLink} />
      </div>
    </article>
  );
}
