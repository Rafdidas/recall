// 검색어, 150ms 대기, 화면에 보일 결과, 고른 항목, 기다리는 Enter를 관리한다(05 · F-07).
import { useEffect, useRef, useState } from 'react';
import { useSearchNotes } from '../../api/queries';
import type { SearchResult } from '../../api/types';

const DEBOUNCE_MS = 150;

/** 목록 칸에 보일 검색 내용. null이면 검색 전 목록을 그대로 둔다. */
export type Shown =
  | { kind: 'results'; data: SearchResult & { query: string } }
  | { kind: 'error' };

export function useSearch({ blocked, onOpen }: {
  /** 대화상자가 열려 있다. 기다리던 Enter를 취소한다. */
  blocked: boolean;
  onOpen(id: number): void;
}) {
  const [text, setTextValue] = useState('');
  const [debounced, setDebounced] = useState('');
  const [picked, setPicked] = useState<number | null>(null);
  const query = text.trim();

  useEffect(() => {
    if (query === '') {
      setDebounced('');
      return;
    }
    const timer = setTimeout(() => setDebounced(query), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const target = query === '' ? '' : debounced;
  const result = useSearchNotes(target);
  // 지금 입력한 검색어의 결과. 앞 검색어의 결과는 여기에 들어오지 않는다.
  const current = target === query ? result.data : undefined;

  // 다음 결과를 기다리는 동안에는 직전에 보이던 것을 남긴다.
  const last = useRef<Shown | null>(null);
  if (query === '') last.current = null;
  else if (result.data) last.current = { kind: 'results', data: result.data };
  else if (result.isError) last.current = { kind: 'error' };
  const shown = last.current;

  const selectedId = current?.items.some((item) => item.note.id === picked) ? picked : null;
  // 결과에서 사라진 항목은 다시 나타나도 고른 상태로 돌아오지 않는다.
  useEffect(() => {
    if (picked !== null && current && selectedId === null) setPicked(null);
  }, [picked, current, selectedId]);

  /** Enter를 눌렀지만 결과가 아직 없는 검색어와 그때의 검색창. 한 번만 쓰고 비운다. */
  const waiting = useRef<{ query: string; box: Element | null } | null>(null);
  function cancelEnter() {
    waiting.current = null;
  }

  useEffect(() => {
    if (waiting.current === null) return;
    if (blocked || waiting.current.query !== query) {
      cancelEnter();
      return;
    }
    if (target !== query) return;
    if (result.data) {
      // 기다리는 사이 검색창을 떠났으면 열기만 하고 고른 것으로 두지 않는다.
      const stayed = document.activeElement === waiting.current.box;
      cancelEnter();
      const first = result.data.items[0];
      if (first && stayed) open(first.note.id);
      else if (first) onOpen(first.note.id);
    } else if (result.isError) cancelEnter();
  });

  function setText(next: string) {
    // 고쳤다가 되돌려도 다시 열지 않도록, 검색어가 달라지는 순간에 취소한다.
    if (next.trim() !== waiting.current?.query) cancelEnter();
    setPicked(null);
    setTextValue(next);
  }

  function clear() {
    setText('');
  }

  // Enter로 연 항목은 고른 것으로도 기억해, 이어지는 ↓ 한 번이 다음 결과가 되게 한다.
  // 저장 확인이 뜨면 초점이 검색창을 떠나 해제되므로, 취소해도 표시는 열린 메모에 남는다.
  function open(id: number) {
    setPicked(id);
    onOpen(id);
  }

  function enter() {
    if (query === '' || blocked) return;
    if (current) {
      const item = current.items.find((each) => each.note.id === selectedId) ?? current.items[0];
      if (item) open(item.note.id);
      return;
    }
    // Enter는 검색창에서만 부르므로 지금 초점이 있는 곳이 검색창이다.
    waiting.current = { query, box: document.activeElement };
    // 150ms를 기다리지 않고 바로 조회한다. 이미 실패한 검색어는 다시 부른다.
    if (target !== query) setDebounced(query);
    else if (result.isError) void result.refetch();
  }

  /** ↓(1) ↑(-1). 끝에서 멈추고, 고른 것이 없을 때의 ↑는 아무 일도 하지 않는다. */
  function move(step: 1 | -1) {
    if (!current || current.items.length === 0) return;
    const index = current.items.findIndex((item) => item.note.id === selectedId);
    if (index < 0 && step < 0) return;
    const next = Math.max(0, Math.min(current.items.length - 1, index + step));
    setPicked(current.items[next].note.id);
  }

  return {
    text,
    query,
    shown,
    selectedId,
    setText,
    clear,
    enter,
    move,
    unpick: () => setPicked(null),
    cancelEnter,
    retry: () => void result.refetch(),
  };
}
