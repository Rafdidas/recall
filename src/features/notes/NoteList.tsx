// 분류 또는 미분류 목록의 메모를 표시한다.
import { useNotes } from '../../api/queries';
import type { ListRef } from '../../api/types';
import { NoteListItem } from '../../components/NoteListItem';
import { EmptyState } from '../../components/EmptyState';
import { QueryError } from '../../components/QueryError';
import { SharedLayoutBg } from '../../components/motion/shared-layout-bg';
import { formatDate } from '../../lib/formatDate';
import { memo } from 'react';
import { NoteContextMenu } from './NoteContextMenu';
export const NoteList = memo(function NoteList({
  list,
  name,
  selectedId,
  onOpen,
  onRemoved,
  onTrash,
}: {
  list: ListRef;
  name: string;
  selectedId: number | null;
  onOpen(id: number): void;
  onRemoved?(noteId: number): void;
  onTrash(noteId: number): void;
}) {
  const query = useNotes(list);
  if (!query.data)
    return query.isError ? (
      <QueryError
        message="목록을 불러오지 못했습니다"
        retryLabel="다시 시도"
        onRetry={() => void query.refetch()}
      />
    ) : null;
  return (
    <NoteContextMenu
      categoryId={list.kind === 'category' ? list.categoryId : null}
      onOpen={onOpen}
      onRemoved={onRemoved}
      onTrash={onTrash}
    >
      <h1 className="sticky top-0 z-20 flex h-10 shrink-0 items-center border-b border-border bg-background px-4 font-medium">
        {name} · {query.data.length}
      </h1>
      {query.data.length === 0 ? (
        <EmptyState>
          {list.kind === 'category'
            ? '이 분류에 연결된 메모가 없습니다'
            : '모든 메모가 분류되어 있습니다'}
        </EmptyState>
      ) : (
        <SharedLayoutBg inset={0}>
          {query.data.map((note) => (
            <div key={note.id}>
              <NoteListItem
                noteId={note.id}
                title={note.title}
                favoriteLabel="즐겨찾기"
                meta={formatDate(note.updatedAt, Date.now(), '수정')}
                favorite={note.isFavorite}
                current={selectedId === note.id}
                onClick={() => onOpen(note.id)}
              />
            </div>
          ))}
        </SharedLayoutBg>
      )}
    </NoteContextMenu>
  );
});
