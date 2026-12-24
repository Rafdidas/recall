// 홈의 즐겨찾기와 자주 본 메모를 표시한다.
import { useHome } from '../../api/queries';
import { NoteListItem } from '../../components/NoteListItem';
import { EmptyState } from '../../components/EmptyState';
import { QueryError } from '../../components/QueryError';
import { SharedLayoutBg } from '../../components/motion/shared-layout-bg';
import { formatDate } from '../../lib/formatDate';
import type { NoteSummary } from '../../api/types';
import { memo } from 'react';
import { Button } from '../../components/motion/button/base';
import { NoteContextMenu } from '../notes/NoteContextMenu';
export const HomeList = memo(function HomeList({
  selectedId,
  onOpen,
  onNew,
  onTrash,
}: {
  selectedId: number | null;
  onOpen(id: number): void;
  onNew?(): void;
  onTrash(noteId: number): void;
}) {
  const query = useHome();
  if (!query.data)
    return query.isError ? (
      <QueryError
        message="목록을 불러오지 못했습니다"
        retryLabel="다시 시도"
        onRetry={() => void query.refetch()}
      />
    ) : null;
  const { favorites, frequent, totalNotes } = query.data;
  const items = (notes: NoteSummary[]) => (
    <SharedLayoutBg inset={0}>
      {notes.map((note) => (
        <div key={note.id}>
          <NoteListItem
            noteId={note.id}
            title={note.title}
            favoriteLabel="즐겨찾기"
            meta={formatDate(note.updatedAt, Date.now(), '수정')}
            current={selectedId === note.id}
            favorite={note.isFavorite}
            onClick={() => onOpen(note.id)}
          />
        </div>
      ))}
    </SharedLayoutBg>
  );
  return (
    <NoteContextMenu categoryId={null} onOpen={onOpen} onTrash={onTrash}>
      <h1 className="sticky top-0 z-20 flex h-10 shrink-0 items-center border-b border-border bg-background px-4 font-medium">
        홈 · {totalNotes}
      </h1>
      {totalNotes === 0 ? (
        <EmptyState><div className="flex flex-col items-center gap-2">
          <span>첫 메모를 만들어 보세요</span>
          {onNew ? <Button size="sm" variant="outline" onClick={onNew}>새 메모</Button> : null}
        </div></EmptyState>
      ) : (
        <>
          <h2 className="px-4 pt-4 pb-2 text-xs text-muted-foreground">즐겨찾기</h2>
          {favorites.length ? (
            items(favorites)
          ) : (
            <p className="px-4 text-sm text-muted-foreground">메모 상세에서 ☆를 눌러 추가</p>
          )}
          {frequent.length ? (
            <>
              <h2 className="px-4 pt-4 pb-2 text-xs text-muted-foreground">자주 본 메모</h2>
              {items(frequent)}
            </>
          ) : null}
        </>
      )}
    </NoteContextMenu>
  );
});
