// 메모 열기, 목록 이동, 새 메모, 편집 시작을 저장 확인(DLG-1)과 검색 규칙에 맞춰 연결한다.
import { useCallback, useRef, type RefObject } from 'react';
import type { ListRef, Note } from '../../api/types';
import { sameList, type AppView } from '../../state/useAppView';
import type { DraftControl } from '../../state/useDraft';
import type { SearchControl } from '../search/SearchProvider';

export function useNavigation(view: AppView, draft: DraftControl, search: RefObject<SearchControl | null>) {
  const latest = useRef({ view, draft });
  latest.current = { view, draft };
  const open = useCallback((id: number) => {
    search.current?.cancelEnter();
    latest.current.draft.guard(() => { void latest.current.view.openNote(id); });
  }, [search]);
  const select = useCallback((list: ListRef) => {
    search.current?.cancelEnter();
    if (sameList(latest.current.view.list, list)) {
      // 검색 전 목록과 같은 항목이면 검색만 닫고 상세는 그대로 둔다.
      search.current?.clear();
      return;
    }
    // 검색어는 실제로 옮길 때 비운다. 저장 확인에서 취소하면 결과가 남는다.
    latest.current.draft.guard(() => {
      search.current?.clear();
      latest.current.view.selectList(list);
    });
  }, [search]);
  const startNote = useCallback((title: string) => {
    search.current?.cancelEnter();
    latest.current.draft.guard(() => {
      const list = latest.current.view.list;
      // 검색 중에 만든 메모는 보던 분류에 넣지 않는다(11 · 11.4).
      const inCategory = list.kind === 'category' && !search.current?.isSearching();
      latest.current.draft.startNew(inCategory ? list.categoryId : null, title);
      latest.current.view.startNew();
    });
  }, [search]);
  // 버튼의 onClick에 그대로 넘기므로 인자를 받지 않는다.
  const create = useCallback(() => startNote(''), [startNote]);
  const edit = useCallback((note: Note) => {
    search.current?.cancelEnter();
    latest.current.draft.startEdit(note);
    latest.current.view.startEdit();
  }, [search]);
  return { open, select, create, createTitled: startNote, edit };
}
