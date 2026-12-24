// 선택한 메모의 원문과 열기 오류를 표시한다.
import { useNote } from '../../api/queries';
import type { AppError } from '../../api/types';
import { EmptyState } from '../../components/EmptyState';
import { QueryError } from '../../components/QueryError';
export function DetailPane({
  noteId,
  failure,
  onRetry,
}: {
  noteId: number | null;
  failure: { id: number; error: AppError } | null;
  onRetry(id: number): void;
}) {
  const query = useNote(noteId);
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
  return (
    <article className="max-w-[760px] p-6">
      <h1 className="text-[22px] font-semibold">{query.data.title}</h1>
      <div className="mt-4 whitespace-pre-wrap text-[15px]">{query.data.body}</div>
    </article>
  );
}
