// 본문 아래에서 이 메모를 가리키는 메모를 보여 주고 연다(F-30).
import { useState } from 'react';
import { useBacklinks } from '../../api/queries';
import { FOCUS_RING } from '../../components/focusRing';
import { Button } from '../../components/motion/button/base';
import { QueryError } from '../../components/QueryError';

const FIRST = 20;

export function Backlinks({ noteId, onOpen }: { noteId: number; onOpen(id: number): void }) {
  const query = useBacklinks(noteId);
  const [showAll, setShowAll] = useState(false);
  // 불러오는 동안에는 아무것도 보이지 않는다. 다시 불러오다 실패하면 보이던 목록을 둔다.
  if (!query.data) {
    return query.isError ? (
      <QueryError message="불러오지 못했습니다" retryLabel="다시 시도" onRetry={() => void query.refetch()} />
    ) : null;
  }
  if (query.data.length === 0) return null;
  const shown = showAll ? query.data : query.data.slice(0, FIRST);
  return (
    <section aria-label="이 메모를 가리키는 메모">
      <hr className="my-4 border-border-strong" />
      <h2 className="text-sm font-semibold text-muted-foreground">이 메모를 가리키는 메모 {query.data.length}</h2>
      <ul className="mt-2 flex flex-col gap-1">
        {shown.map((item) => (
          <li key={item.id}>
            <button type="button" onClick={() => onOpen(item.id)}
              className={`block w-full cursor-pointer rounded p-2 text-left hover:bg-card ${FOCUS_RING}`}>
              <span className="block truncate">{item.title}</span>
              <span className="block truncate text-xs text-muted-foreground">{item.line}</span>
            </button>
          </li>
        ))}
      </ul>
      {shown.length < query.data.length ? (
        <Button size="sm" variant="outline" className={`mt-2 ${FOCUS_RING}`} onClick={() => setShowAll(true)}>
          모두 보기
        </Button>
      ) : null}
    </section>
  );
}
