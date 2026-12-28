// 영구 삭제·비우기의 확인창과 명령, 그 뒤의 화면 정리를 맡는다(05 · F-15, DLG-6·7).
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { deleteNotePermanently, emptyTrash, getNote } from '../../api/notes';
import type { AppError, Note } from '../../api/types';
import type { AppView } from '../../state/useAppView';
import type { DraftControl } from '../../state/useDraft';
import { useToasts } from '../../state/useToasts';
import { GONE, LIST_AREA } from './trashShared';

const ROWS = `${LIST_AREA} [data-note-id]`;

export type TrashDialog = { kind: 'delete'; id: number; title: string } | { kind: 'empty'; count: number };

export function useTrashConfirm({ view, draft, invalidate }: {
  view: AppView;
  draft: DraftControl;
  /** 메모가 휴지통에서 나온 것처럼 관련 조회를 모두 다시 부른다. */
  invalidate(): void;
}) {
  const client = useQueryClient();
  const { showError } = useToasts();
  const latest = useRef({ view, draft, invalidate });
  latest.current = { view, draft, invalidate };
  const [dialog, setDialog] = useState<TrashDialog | null>(null);
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  /** 대화상자가 닫힌 뒤 초점을 둘 목록의 행 위치. -1이면 목록 영역이다. */
  const afterClose = useRef<number | null>(null);

  function open(next: TrashDialog) {
    if (running.current || latest.current.draft.getStatus().confirming) return;
    setDialog(next);
  }

  // 지워진 메모는 다시 읽으면 NOT_FOUND가 되므로, 화면에서 뗀 뒤 캐시에서 없앤다.
  function forget(id: number) {
    latest.current.view.cancelOpen(id);
    latest.current.view.closeNote(id);
    client.removeQueries({ queryKey: ['note', id] });
    client.removeQueries({ queryKey: ['backlinks', id] });
  }

  // 행이 갱신된 뒤에 창을 닫을 수 있게 목록을 다시 읽을 때까지 기다린다.
  async function refreshTrash() {
    await Promise.all([['sidebar'], ['notes', { kind: 'trash' }], ['note'], ['backlinks']]
      .map((queryKey) => client.invalidateQueries({ queryKey })));
  }

  // 그 사이 휴지통에서 나온 메모면 보통 보기 화면으로 다시 읽어 보여 준다.
  async function reread(id: number) {
    latest.current.invalidate();
    try {
      const note = await getNote({ id, recordView: false });
      const { view, draft } = latest.current;
      if (view.noteId === id && note.deletedAt === null && !draft.draft) view.showNote(note);
    } catch {
      /* 다시 읽기에 실패해도 목록 갱신은 이미 요청했다. */
    }
  }

  async function destroy(id: number) {
    const index = Array.from(document.querySelectorAll<HTMLElement>(ROWS))
      .findIndex((row) => Number(row.dataset.noteId) === id);
    let failure: AppError | null = null;
    try {
      await deleteNotePermanently({ id });
    } catch (error) {
      failure = error as AppError;
    }
    if (failure?.code === 'NOTE_NOT_IN_TRASH') {
      setDialog(null);
      showError('휴지통에 있는 메모만 영구 삭제할 수 있습니다');
      await reread(id);
      return;
    }
    // 그 밖의 오류는 창을 유지한다.
    if (failure && failure.code !== 'NOT_FOUND') {
      showError(failure.message);
      return;
    }
    if (failure) showError(GONE);
    forget(id);
    await refreshTrash();
    afterClose.current = index;
    setDialog(null);
  }

  async function destroyAll() {
    try {
      await emptyTrash();
    } catch (error) {
      showError((error as AppError).message);
      return;
    }
    // 휴지통 보기(DTL-3)만 비운다. 편집 중인 글이나 보통 메모는 그대로다.
    latest.current.view.closeTrashed();
    client.removeQueries({
      queryKey: ['note'],
      predicate: (query) => (query.state.data as Note | undefined)?.deletedAt != null,
    });
    await refreshTrash();
    afterClose.current = -1;
    setDialog(null);
  }

  // 위험 동작은 확인창의 버튼에서만 부른다. 진행 중에는 한 번만 보낸다.
  async function confirm() {
    if (running.current || !dialog) return;
    running.current = true;
    setPending(true);
    try {
      if (dialog.kind === 'delete') await destroy(dialog.id);
      else await destroyAll();
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  useEffect(() => {
    const index = afterClose.current;
    if (dialog !== null || index === null) return;
    afterClose.current = null;
    // 대화상자가 원래 자리로 초점을 되돌린 다음에 옮긴다.
    setTimeout(() => {
      const rows = document.querySelectorAll<HTMLElement>(ROWS);
      const next = index < 0 ? undefined : rows[Math.min(index, rows.length - 1)];
      (next ?? document.querySelector<HTMLElement>(LIST_AREA))?.focus();
    }, 0);
  }, [dialog]);

  return {
    dialog,
    pending,
    open,
    confirm: () => { void confirm(); },
    close: () => setDialog(null),
    isRunning: () => running.current,
  };
}
