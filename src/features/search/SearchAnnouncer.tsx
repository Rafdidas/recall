// 검색 결과 수와 ↑↓로 고른 메모의 제목을 화면 읽기 프로그램에만 알린다.
import { useEffect, useState } from 'react';
import { useSearchContext } from './SearchProvider';

export function SearchAnnouncer() {
  const { shown, selectedId } = useSearchContext();
  const data = shown?.kind === 'results' ? shown.data : null;
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!data) setMessage('');
    else setMessage(data.items.length ? `검색 결과 ${data.items.length}건` : '검색 결과 없음');
  }, [data]);
  useEffect(() => {
    const item = data?.items.find((each) => each.note.id === selectedId);
    if (item) setMessage(item.note.title);
  }, [selectedId]);

  return (
    <div data-search-status aria-live="polite" className="sr-only">
      {/* 검색어가 바뀌면 건수가 같아도 다시 읽도록 새 요소로 넣는다. */}
      <span key={data?.query}>{message}</span>
    </div>
  );
}
