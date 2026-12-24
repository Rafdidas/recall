// 검색 중이면 목록 칸에 검색 결과(LST-4)를, 아니면 전달받은 검색 전 목록을 보여 준다.
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import type { SearchResult, SearchResultItem } from '../../api/types';
import { EmptyState } from '../../components/EmptyState';
import { NoteListItem } from '../../components/NoteListItem';
import { QueryError } from '../../components/QueryError';
import { SharedLayoutBg } from '../../components/motion/shared-layout-bg';
import { formatDate } from '../../lib/formatDate';
import { NoteContextMenu } from '../notes/NoteContextMenu';
import { SearchAnnouncer } from './SearchAnnouncer';
import { useSearchContext } from './SearchProvider';
import { isDismissKey } from './searchKeys';
import { SnippetLine } from './SnippetLine';

export function SearchResults({ currentId, onOpen, onTrash, children }: {
  /** 상세에 보이는 메모. */
  currentId: number | null;
  onOpen(id: number): void;
  onTrash(noteId: number): void;
  children: ReactNode;
}) {
  const search = useSearchContext();
  const { shown, selectedId } = search;
  const area = useRef<HTMLDivElement>(null);
  const shownQuery = shown?.kind === 'results' ? shown.data.query : null;

  // 새 검색어의 결과는 맨 위부터 보여 준다. 같은 검색어를 다시 불러온 경우는 그대로 둔다.
  useEffect(() => {
    const scroller = area.current?.closest('section');
    if (shownQuery !== null && scroller) scroller.scrollTop = 0;
  }, [shownQuery]);

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    // 우클릭 메뉴는 화면 밖(body)에 그려지지만 키 사건은 여기로 올라온다.
    if (!event.currentTarget.contains(event.target as Node) || !isDismissKey(event)) return;
    // 결과가 사라지기 전에 초점을 검색창으로 옮긴다.
    search.input.current?.focus();
    search.clear();
  }

  return (
    <>
      <SearchAnnouncer />
      {!shown ? children : (
        <div ref={area} onKeyDown={keyDown} className="flex flex-1 flex-col">
          {shown.kind === 'error' ? (
            <QueryError message="검색하지 못했습니다" retryLabel="다시 시도" onRetry={search.retry} />
          ) : (
            <ResultList data={shown.data} currentId={selectedId ?? currentId} selectedId={selectedId}
              onOpen={onOpen} onTrash={onTrash} />
          )}
        </div>
      )}
    </>
  );
}

function ResultList({ data, currentId, selectedId, onOpen, onTrash }: {
  data: SearchResult & { query: string };
  currentId: number | null;
  selectedId: number | null;
  onOpen(id: number): void;
  onTrash(noteId: number): void;
}) {
  const rows = useRef(new Map<number, HTMLDivElement>());
  useEffect(() => {
    if (selectedId !== null) rows.current.get(selectedId)?.scrollIntoView?.({ block: 'nearest' });
  }, [selectedId]);

  return (
    <NoteContextMenu categoryId={null} onOpen={onOpen} onTrash={onTrash}>
      <h1 className={'sticky top-0 z-20 flex h-10 shrink-0 items-center border-b border-border '
        + 'bg-background px-4 font-medium'}>
        <span className="min-w-0 truncate">"{data.query}"</span>
        <span className="shrink-0 whitespace-pre">
          {` 검색 결과 · ${data.items.length}${data.truncated ? ' · 100건까지 표시' : ''}`}
        </span>
      </h1>
      {data.items.length === 0 ? (
        <EmptyState>
          <span className="min-w-0 break-all">"{data.query}"와 일치하는 메모가 없습니다</span>
        </EmptyState>
      ) : (
        <SharedLayoutBg inset={0}>
          {data.items.map((item) => (
            <div
              key={item.note.id}
              ref={(node) => {
                if (node) rows.current.set(item.note.id, node);
                else rows.current.delete(item.note.id);
              }}
              // 스크롤해서 보일 때 위에 붙은 머리글(40px)에 가리지 않게 한다.
              className="scroll-mt-10"
            >
              <ResultRow item={item} current={currentId === item.note.id} onOpen={onOpen} />
            </div>
          ))}
        </SharedLayoutBg>
      )}
    </NoteContextMenu>
  );
}

function ResultRow({ item, current, onOpen }: {
  item: SearchResultItem;
  current: boolean;
  onOpen(id: number): void;
}) {
  const { note, matchIn, snippet } = item;
  return (
    <NoteListItem
      noteId={note.id}
      title={note.title}
      favoriteLabel="즐겨찾기"
      favorite={note.isFavorite}
      meta={matchIn === 'body' && snippet
        ? <SnippetLine snippet={snippet} />
        : formatDate(note.updatedAt, Date.now(), '수정')}
      current={current}
      onClick={() => onOpen(note.id)}
    />
  );
}
