// 휴지통 목록을 삭제 날짜와 함께 표시한다.
import { useNotes } from '../../api/queries';
import { NoteListItem } from '../../components/NoteListItem';
import { EmptyState } from '../../components/EmptyState';
import { QueryError } from '../../components/QueryError';
import { SharedLayoutBg } from '../../components/motion/shared-layout-bg';
import { formatDate } from '../../lib/formatDate';
import { memo } from 'react';
export const TrashList = memo(function TrashList({
  selectedId,
  onOpen,
}: {
  selectedId: number | null;
  onOpen(id: number): void;
}) {
  const query = useNotes({ kind: 'trash' });
  if (!query.data)
    return query.isError ? (
      <QueryError
        message="목록을 불러오지 못했습니다"
        retryLabel="다시 시도"
        onRetry={() => void query.refetch()}
      />
    ) : null;
  return (
    <>
      <h1 className="sticky top-0 z-20 flex h-10 shrink-0 items-center border-b border-border bg-background px-4 font-medium">
        휴지통 · {query.data.length}
      </h1>
      {query.data.length === 0 ? (
        <EmptyState>휴지통이 비어 있습니다</EmptyState>
      ) : (
        <SharedLayoutBg inset={0}>
          {query.data.map((note) => (
            <div key={note.id}>
              <NoteListItem
                title={note.title}
                favoriteLabel="즐겨찾기"
                meta={formatDate(note.deletedAt ?? note.updatedAt, Date.now(), '삭제')}
                favorite={note.isFavorite}
                current={selectedId === note.id}
                onClick={() => onOpen(note.id)}
              />
            </div>
          ))}
        </SharedLayoutBg>
      )}
    </>
  );
});
