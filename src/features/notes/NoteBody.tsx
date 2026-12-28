import { maskSecretMarks } from '../../lib/secretMark';
import type { Note } from '../../api/types';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { MarkdownView } from '../../components/MarkdownView';
import { formatDetailDate } from '../../lib/formatDate';

// 일반 메모와 휴지통에서 같은 제목, 날짜와 본문을 표시한다.
export function NoteBody({ note, onOpenLink, onCopyError, onOpenNoteLink }: {
  note: Note;
  onOpenLink(url: string): void;
  onCopyError(): void;
  onOpenNoteLink?(target: string): void;
}) {
  const now = Date.now();
  return (
    <>
      <h1 className="text-[22px] font-semibold">{note.title}</h1>
      <p className="text-xs text-muted-foreground">
        {formatDetailDate(note.updatedAt, now)} 수정 · {formatDetailDate(note.createdAt, now)} 만듦
      </p>
      <hr className="my-4 border-border-strong" />
      <ErrorBoundary resetKey={note.body} message="" retryLabel="" fallback={
        <div role="alert" className="text-[15px]">
          <p>서식을 표시하지 못해 원문을 보여 줍니다</p>
          <div className="whitespace-pre-wrap">{maskSecretMarks(note.body)}</div>
        </div>
      }>
        <MarkdownView body={note.body} onOpenLink={onOpenLink} onCopyError={onCopyError}
          links={note.links} onOpenNoteLink={onOpenNoteLink} />
      </ErrorBoundary>
    </>
  );
}
