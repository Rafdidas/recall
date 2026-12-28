// 메모 열기, 목록 이동, 새 메모, 편집 시작, 링크 따라가기와 뒤로 가기를 저장 확인(DLG-1)과 검색 규칙에 맞춰 연결한다.
import { useCallback, useRef, type RefObject } from 'react';
import { getNote } from '../../api/notes';
import type { AppError, ListRef, Note } from '../../api/types';
import { sameList, type AppView } from '../../state/useAppView';
import { useBackStack } from '../../state/useBackStack';
import type { DraftControl } from '../../state/useDraft';
import { useToasts } from '../../state/useToasts';
import type { SearchControl } from '../search/SearchProvider';
import { useDetailFocus } from './useDetailFocus';

export function useNavigation(view: AppView, draft: DraftControl, search: RefObject<SearchControl | null>) {
  const latest = useRef({ view, draft });
  latest.current = { view, draft };
  const { stack, canGoBack } = useBackStack();
  const focusDetail = useDetailFocus();
  const { showError } = useToasts();
  /** 돌아갈 메모를 확인하는 중인 때의 화면 번호. */
  const returning = useRef<number | null>(null);
  // 보기 모드에서 떠날 때만 쌓는다. 휴지통 보기에서 떠난 것은 쌓지 않는다.
  const leaving = () => (latest.current.view.mode === 'view' ? latest.current.view.noteId : null);

  // 목록, 검색, 홈에서 연다. 링크로 따라온 길은 실제로 옮길 때 지운다.
  const open = useCallback((id: number) => {
    search.current?.cancelEnter();
    latest.current.draft.guard(() => {
      stack.clear();
      void latest.current.view.openNote(id);
    });
  }, [search, stack]);
  // 열기에 실패한 메모를 다시 읽는다. 따라온 길은 그대로 둔다.
  const retry = useCallback((id: number) => {
    latest.current.draft.guard(() => { void latest.current.view.openNote(id); });
  }, []);
  // 메모 링크, DLG-15, 가리키는 메모로 옮긴다.
  const follow = useCallback((id: number) => {
    search.current?.cancelEnter();
    latest.current.draft.guard(() => {
      const from = leaving();
      void latest.current.view.openNote(id).then((opened) => {
        if (!opened) return;
        if (from !== null && from !== id) stack.push(from);
        focusDetail();
      });
    });
  }, [search, stack, focusDetail]);
  // 휴지통에 갔거나 지워진 메모는 버리고 그 앞의 것을 연다.
  const goBack = useCallback(async () => {
    const version = latest.current.view.version();
    if (returning.current === version) return;
    returning.current = version;
    try {
      for (let id = stack.peek(); id !== undefined; id = stack.peek()) {
        let note: Note | null = null;
        try {
          note = await getNote({ id, recordView: false });
        } catch (error) {
          if (latest.current.view.version() !== version) return;
          if ((error as AppError).code !== 'NOT_FOUND') {
            showError((error as AppError).message);
            return;
          }
        }
        // 확인하는 동안 다른 곳으로 옮겼으면 그만둔다.
        if (latest.current.view.version() !== version) return;
        if (!note || note.deletedAt !== null) {
          stack.pop();
          continue;
        }
        const target = id;
        latest.current.draft.guard(() => {
          stack.pop();
          void latest.current.view.openNote(target).then((opened) => { if (opened) focusDetail(); });
        });
        return;
      }
    } finally {
      if (returning.current === version) returning.current = null;
    }
  }, [stack, showError, focusDetail]);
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
      stack.clear();
      latest.current.view.selectList(list);
    });
  }, [search, stack]);
  const startNote = useCallback((title: string, fromLink: boolean) => {
    search.current?.cancelEnter();
    latest.current.draft.guard(() => {
      const from = fromLink ? leaving() : null;
      if (!fromLink) stack.clear();
      else if (from !== null) stack.push(from);
      const list = latest.current.view.list;
      // 검색 중에 만든 메모는 보던 분류에 넣지 않는다(11 · 11.4).
      const inCategory = list.kind === 'category' && !search.current?.isSearching();
      latest.current.draft.startNew(inCategory ? list.categoryId : null, title, from !== null);
      latest.current.view.startNew();
    });
  }, [search, stack]);
  // 버튼의 onClick에 그대로 넘기므로 인자를 받지 않는다.
  const create = useCallback(() => startNote('', false), [startNote]);
  const createFromLink = useCallback((title: string) => startNote(title, true), [startNote]);
  // 편집기의 [취소]. 빈 링크로 연 새 메모를 버리면 떠난 메모로 돌아간다.
  const cancelEdit = useCallback(() => {
    const { draft } = latest.current;
    draft.cancel(draft.draft?.returns ? () => { void goBack(); } : undefined);
  }, [goBack]);
  const edit = useCallback((note: Note) => {
    search.current?.cancelEnter();
    latest.current.draft.startEdit(note);
    latest.current.view.startEdit();
  }, [search]);
  return { open, retry, follow, goBack, canGoBack, select, create, createFromLink, cancelEdit, edit };
}
