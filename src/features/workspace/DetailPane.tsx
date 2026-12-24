// 선택한 메모의 원문과 열기 오류를 표시한다.
import { useCallback } from 'react';
import { useNote } from '../../api/queries';
import { openExternalUrl } from '../../api/app';
import type { AppError, ListRef } from '../../api/types';
import { EmptyState } from '../../components/EmptyState';
import { QueryError } from '../../components/QueryError';
import { useToasts } from '../../state/useToasts';
import { NoteView } from '../notes/NoteView';
import { TrashNoteView } from '../trash/TrashNoteView';

export function DetailPane({
  noteId,
  failure,
  onRetry,
  onSelectList,
}: {
  noteId: number | null;
  failure: { id: number; error: AppError } | null;
  onRetry(id: number): void;
  onSelectList(list: ListRef): void;
}) {
  const query = useNote(noteId);
  const { showError } = useToasts();
  const openLink = useCallback((url: string) => {
    void openExternalUrl({ url }).catch((error: AppError) => showError(error.message));
  }, [showError]);
  const copyError = useCallback(() => showError('복사하지 못했습니다'), [showError]);
  if (failure)
    return failure.error.code === 'NOT_FOUND' ? (
      <EmptyState>{failure.error.message}</EmptyState>
    ) : (
      <QueryError
        message="메모를 불러오지 못했습니다"
        retryLabel="다시 시도"
        onRetry={() => onRetry(failure.id)}
      />
    );
  if (noteId === null) return <EmptyState>왼쪽 목록에서 메모를 고르세요</EmptyState>;
  if (!query.data)
    return query.isError ? (
      <QueryError
        message="메모를 불러오지 못했습니다"
        retryLabel="다시 시도"
        onRetry={() => void query.refetch()}
      />
    ) : null;
  return query.data.deletedAt !== null ? (
    <TrashNoteView note={query.data} onOpenLink={openLink} onCopyError={copyError} />
  ) : (
    <NoteView note={query.data} onSelectList={onSelectList} onOpenLink={openLink} onCopyError={copyError} />
  );
}
