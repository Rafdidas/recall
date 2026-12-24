// 휴지통 이동·복원과 그 뒤의 화면 정리를 맡는다(05 · F-13, F-14). 영구 삭제와 비우기는 useTrashConfirm이 맡는다.
import { useCallback, useMemo, useRef } from 'react';
import { useInvalidateMoved } from '../../api/mutations';
import { restoreNote, trashNote } from '../../api/notes';
import type { AppError } from '../../api/types';
import type { AppView } from '../../state/useAppView';
import type { DraftControl } from '../../state/useDraft';
import { useToasts } from '../../state/useToasts';
import { GONE, LIST_AREA } from './trashShared';
import { useTrashConfirm } from './useTrashConfirm';

const DETAIL = 'section[aria-label="메모 상세"]';

/** 휴지통 목록과 DTL-3이 부르는 동작이다. */
export type TrashControls = {
  restore(id: number, fromDetail?: boolean): void;
  askDelete(id: number, title: string): void;
  askEmpty(): void;
};

export function useTrashActions({ view, draft, trashCount, onNoteGone }: {
  view: AppView;
  draft: DraftControl;
  /** 사이드바의 휴지통 메모 수. */
  trashCount: number;
  /** 상세에 그 메모가 보이면 비운다. 쓰던 글이 있으면 그대로 둔다(06 · M-5). */
  onNoteGone(noteId: number): void;
}) {
  const invalidate = useInvalidateMoved();
  const confirmation = useTrashConfirm({ view, draft, invalidate });
  const { showError, showInfo, showUndo } = useToasts();
  // 알림의 [실행 취소]처럼 나중에 불리는 함수가 최신 화면 상태를 읽게 한다.
  const latest = useRef({ view, draft, trashCount, onNoteGone, invalidate, open: confirmation.open });
  latest.current = { view, draft, trashCount, onNoteGone, invalidate, open: confirmation.open };
  /** 명령이 진행 중인 메모. 같은 메모를 다시 보내지 않는다. */
  const busy = useRef(new Set<number>());

  // 아직 끝나지 않은 열기 요청을 버리고 상세를 비운다. 지운 메모가 늦게 나타나지 않게 한다.
  function detach(id: number) {
    latest.current.view.cancelOpen(id);
    latest.current.onNoteGone(id);
  }

  function fail(id: number, error: AppError) {
    if (error.code !== 'NOT_FOUND') {
      showError(error.message);
      return;
    }
    showError(GONE);
    detach(id);
    latest.current.invalidate(id);
  }

  // 상세에서 지웠으면 행이 아니라 목록 영역에 초점을 둔다. 다른 곳으로 옮겨 갔으면 빼앗지 않는다.
  function focusListArea() {
    const active = document.activeElement;
    if (active !== document.body && !document.querySelector(DETAIL)?.contains(active)) return;
    document.querySelector<HTMLElement>(LIST_AREA)?.focus();
  }

  // 명령 하나를 보낸다. 성공하면 true다.
  async function send(id: number, command: (input: { id: number }) => Promise<void>) {
    if (busy.current.has(id)) return false;
    busy.current.add(id);
    try {
      await command({ id });
      return true;
    } catch (error) {
      fail(id, error as AppError);
      return false;
    } finally {
      busy.current.delete(id);
    }
  }

  async function moveToTrash(id: number, fromDetail: boolean) {
    if (!(await send(id, trashNote))) return;
    if (fromDetail) focusListArea();
    detach(id);
    latest.current.invalidate(id);
    showUndo('휴지통으로 옮겼습니다', () => { void restore(id); });
  }

  // 지금 고치는 메모만 저장 확인(DLG-1)을 거친다. 다른 메모를 고치는 중이면 편집기를 건드리지 않는다.
  function trash(id: number, fromDetail = false) {
    if (busy.current.has(id)) return;
    const { draft } = latest.current;
    const run = () => { void moveToTrash(id, fromDetail); };
    if (draft.draft?.noteId === id) draft.guard(run);
    else run();
  }

  async function restore(id: number, fromDetail = false) {
    if (!(await send(id, restoreNote))) return;
    if (fromDetail) focusListArea();
    const { view } = latest.current;
    // 휴지통 보기로 열려 있던 메모만 비운다. 복원한 메모를 열지는 않는다.
    if (view.list.kind === 'trash') view.cancelOpen(id);
    view.closeTrashed(id);
    latest.current.invalidate(id);
    showInfo('복원했습니다');
  }

  // 자식에게 넘기는 함수는 같은 참조를 유지해 목록이 다시 그려지지 않게 한다.
  const actions = useRef({ trash, restore });
  actions.current = { trash, restore };
  const controls = useMemo<TrashControls>(() => ({
    restore: (id, fromDetail) => { void actions.current.restore(id, fromDetail); },
    askDelete: (id, title) => latest.current.open({ kind: 'delete', id, title }),
    askEmpty: () => latest.current.open({ kind: 'empty', count: latest.current.trashCount }),
  }), []);
  return {
    trash: useCallback((id: number, fromDetail?: boolean) => actions.current.trash(id, fromDetail), []),
    controls,
    dialog: confirmation.dialog,
    pending: confirmation.pending,
    confirm: confirmation.confirm,
    close: confirmation.close,
    isRunning: confirmation.isRunning,
  };
}
