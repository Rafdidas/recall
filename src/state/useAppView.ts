// 목록 이동과 메모 열기의 최신 요청만 화면에 반영한다.
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getAppState } from '../api/app';
import { getNote, listNotes } from '../api/notes';
import type { AppError, AppState, ListRef, Note } from '../api/types';
import { createSaveQueue } from './saveQueue';

export type DetailMode = 'empty' | 'view' | 'edit' | 'new' | 'trash';
export type AppView = {
  ready: boolean;
  list: ListRef;
  noteId: number | null;
  mode: DetailMode;
  openFailure: { id: number; error: AppError } | null;
  selectList(list: ListRef): void;
  /** 그 메모를 화면에 열었으면 true다. 실패했거나 더 새 요청이 있으면 false다. */
  openNote(id: number): Promise<boolean>;
  closeNote(noteId: number): void;
  cancelOpen(noteId: number): void;
  closeTrashed(noteId?: number): void;
  showNote(note: Note): void;
  startNew(): void;
  startEdit(): void;
  stopEdit(): void;
  leaveDeletedCategory(keepDetail: boolean): void;
  whenStateSaved(): Promise<void>;
  /** 다른 메모나 목록을 고르거나 편집을 시작할 때마다 커진다. 늦게 온 결과를 버릴 때 쓴다. */
  version(): number;
};
const home: ListRef = { kind: 'home' };
export function sameList(a: ListRef, b: ListRef) {
  return (
    a.kind === b.kind &&
    (a.kind !== 'category' || (b.kind === 'category' && a.categoryId === b.categoryId))
  );
}
export function useAppView(): AppView {
  const client = useQueryClient();
  const request = useRef(0);
  /** 마지막으로 열기를 요청한 메모. 지운 메모의 늦은 응답을 버릴 때 쓴다. */
  const opening = useRef<{ id: number; seq: number } | null>(null);
  const baseline = useRef<AppState | null>(null);
  const canSave = useRef(false);
  const queue = useRef(createSaveQueue()).current;
  const [view, setView] = useState<{
    ready: boolean;
    list: ListRef;
    noteId: number | null;
    mode: DetailMode;
    openFailure: AppView['openFailure'];
  }>({ ready: false, list: home, noteId: null, mode: 'empty', openFailure: null });
  useEffect(() => {
    const id = ++request.current;
    async function restore() {
      let saved: AppState;
      try {
        saved = await getAppState();
      } catch {
        if (request.current === id) setView((current) => ({ ...current, ready: true }));
        return;
      }
      if (request.current !== id) return;
      baseline.current =
        saved.lastList === null && saved.lastNoteId === null
          ? { lastList: home, lastNoteId: null }
          : saved;
      canSave.current = true;
      let list = saved.lastList ?? home;
      let noteId: number | null = null;
      let mode: DetailMode = 'empty';
      let listOk = true;
      if (list.kind !== 'home') {
        try {
          await client.fetchQuery({
            queryKey: ['notes', list],
            queryFn: () => listNotes({ list }),
          });
        } catch (error) {
          listOk = false;
          if ((error as AppError)?.code === 'NOT_FOUND') list = home;
        }
      }
      if (request.current !== id) return;
      if (listOk && saved.lastNoteId !== null) {
        try {
          const note = await getNote({ id: saved.lastNoteId, recordView: false });
          if (request.current !== id) return;
          if ((note.deletedAt !== null) === (list.kind === 'trash')) {
            noteId = note.id;
            mode = note.deletedAt === null ? 'view' : 'trash';
            client.setQueryData(['note', note.id], note);
          }
        } catch {
          /* 복원 실패는 조용히 빈 상세로 처리한다. */
        }
      }
      if (request.current === id) setView({ ready: true, list, noteId, mode, openFailure: null });
    }
    void restore();
    return () => {
      if (request.current === id) request.current++;
    };
  }, [client]);
  useEffect(() => {
    if (!view.ready || !canSave.current) return;
    const value: AppState = { lastList: view.list, lastNoteId: view.noteId };
    const previous = baseline.current;
    if (
      previous?.lastList &&
      sameList(previous.lastList, view.list) &&
      previous.lastNoteId === view.noteId
    )
      return;
    baseline.current = value;
    queue(value);
  }, [view.ready, view.list, view.noteId, queue]);
  function selectList(list: ListRef) {
    if (view.ready && sameList(view.list, list)) return;
    request.current++;
    canSave.current = true;
    setView({ ready: true, list, noteId: null, mode: 'empty', openFailure: null });
  }
  // 그 메모가 상세에 있을 때만 비운다. 진행 중인 다른 메모 열기는 취소하지 않는다.
  function closeNote(noteId: number) {
    setView((current) => current.noteId === noteId
      ? { ...current, noteId: null, mode: 'empty', openFailure: null }
      : current);
  }
  // 휴지통 보기(DTL-3)일 때만 비운다. 번호를 주면 그 메모일 때만이다. 보통 메모와 편집기는 그대로 둔다.
  function closeTrashed(noteId?: number) {
    setView((current) => current.mode === 'trash' && (noteId === undefined || current.noteId === noteId)
      ? { ...current, noteId: null, mode: 'empty', openFailure: null }
      : current);
  }
  // 그 메모를 여는 요청이 가장 최근 요청일 때만 버린다. 다른 메모 열기는 그대로 둔다.
  function cancelOpen(noteId: number) {
    if (opening.current?.id === noteId && opening.current.seq === request.current) request.current++;
  }
  async function openNote(id: number) {
    const seq = ++request.current;
    opening.current = { id, seq };
    canSave.current = true;
    setView((current) => ({ ...current, ready: true, openFailure: null }));
    try {
      const note = await getNote({ id, recordView: true });
      // 이전 요청이 나중에 끝나도 최신 선택을 덮어쓰지 않는다.
      if (request.current !== seq) return false;
      client.setQueryData(['note', id], note);
      setView((current) => ({
        ...current,
        noteId: id,
        mode: note.deletedAt === null ? 'view' : 'trash',
      }));
      return true;
    } catch (error) {
      if (request.current !== seq) return false;
      const appError = error as AppError;
      if (appError.code === 'NOT_FOUND') {
        for (const key of ['sidebar', 'home', 'notes', 'search'])
          void client.invalidateQueries({ queryKey: [key] });
      }
      setView((current) => ({
        ...current,
        noteId: null,
        mode: 'empty',
        openFailure: { id, error: appError },
      }));
      return false;
    }
  }
  function showNote(note: Note) {
    request.current++;
    canSave.current = true;
    client.setQueryData(['note', note.id], note);
    setView((current) => ({ ...current, ready: true, noteId: note.id, mode: 'view', openFailure: null }));
  }

  function startNew() {
    // 늦게 끝나는 이전 조회가 작성 중인 글을 덮지 못하게 한다.
    request.current++;
    canSave.current = true;
    setView((current) => ({ ...current, ready: true, noteId: null, mode: 'new', openFailure: null }));
  }

  function startEdit() {
    // 편집 시작 전의 조회 결과는 작성 화면을 바꾸지 못한다.
    request.current++;
    setView((current) => current.mode === 'view' && current.noteId !== null
      ? { ...current, mode: 'edit', openFailure: null } : current);
  }

  function stopEdit() {
    setView((current) => current.mode === 'edit' ? { ...current, mode: 'view' }
      : current.mode === 'new' ? { ...current, mode: 'empty' } : current);
  }

  function leaveDeletedCategory(keepDetail: boolean) {
    request.current++;
    canSave.current = true;
    setView((current) => keepDetail
      ? { ...current, list: home, ready: true }
      : { ...current, list: home, ready: true, noteId: null, mode: 'empty', openFailure: null });
  }

  async function whenStateSaved() {
    // 화면 상태 변경의 effect가 큐에 저장을 넣은 뒤 완료를 기다린다.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    await queue.whenSaved();
  }

  function version() {
    return request.current;
  }

  return { ...view, version, selectList, openNote, closeNote, cancelOpen, closeTrashed, showNote, startNew, startEdit, stopEdit,
    leaveDeletedCategory, whenStateSaved };
}
