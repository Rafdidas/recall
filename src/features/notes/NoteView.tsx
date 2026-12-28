import { useRef } from 'react';
import type { ListRef, Note } from '../../api/types';
import { NoteViewHeader } from './NoteViewHeader';
import { NoteBody } from './NoteBody';
import { Backlinks } from './Backlinks';

export function NoteView({ note, onSelectList, onOpenLink, onCopyError, onOpenNoteLink, onOpenBacklink, onBack, onEdit, onEditCategories, onTrash }: {
  note: Note; onSelectList(list: ListRef): void; onOpenLink(url: string): void; onCopyError(): void;
  onOpenNoteLink?(target: string): void; onOpenBacklink?(id: number): void; onBack?(): void; onEdit?(): void; onEditCategories?(): void; onTrash?(): void;
}) {
  // 더블 클릭의 첫 클릭이 난 메모. 링크를 눌러 메모가 바뀌면 두 번째 클릭은 새 본문에 떨어진다.
  // 메모가 바뀌며 이 컴포넌트가 다시 만들어지면 비어 있고, 그대로 쓰이면 번호가 다르다.
  const firstClick = useRef<number | null>(null);
  return (
    <article className="max-w-[760px] p-6">
      <NoteViewHeader note={note} onSelectList={onSelectList} onBack={onBack} onEdit={onEdit}
        onEditCategories={onEditCategories} onTrash={onTrash} />
      <div onClick={(event) => {
        // detail은 잇따른 클릭의 순서다. 첫 번째만 기억한다.
        if (event.detail === 1) firstClick.current = note.id;
      }} onDoubleClick={(event) => {
        if (firstClick.current !== note.id) return;
        if (!(event.target instanceof Element)) return;
        if (event.target.closest('a, button')) return;
        if (event.target.closest('.markdown-body, [role="alert"]')) onEdit?.();
      }}>
        <NoteBody note={note} onOpenLink={onOpenLink} onCopyError={onCopyError} onOpenNoteLink={onOpenNoteLink} />
      </div>
      {/* 여기서의 더블 클릭은 편집이 아니다. 다른 메모를 열면 다시 20개부터 보인다. */}
      <Backlinks key={note.id} noteId={note.id} onOpen={(id) => onOpenBacklink?.(id)} />
    </article>
  );
}
