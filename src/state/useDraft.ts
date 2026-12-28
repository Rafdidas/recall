import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createNote, updateNote } from '../api/notes';
import { cleanOldText } from '../api/secrets';
import type { AppError, LinkChange, Note, UpdateNoteResult } from '../api/types';
import { useVault } from '../features/vault/VaultProvider';
import { splitSecretMarks } from '../lib/secretMark';
import { validateNote } from '../lib/validateNote';
import { useToasts } from './useToasts';

export type Draft = { session: number; noteId: number | null; categoryId: number | null; title: string; body: string;
  /** 빈 링크로 연 새 메모다. [취소]하면 떠난 메모로 돌아간다. */
  returns?: boolean };
type FieldError = { field: 'title' | 'body'; message: string };
export type DraftControl = {
  draft: Draft | null;
  isDirty: boolean;
  isSaving: boolean;
  error: FieldError | null;
  confirming: boolean;
  getStatus(): { isDirty: boolean; isSaving: boolean; confirming: boolean };
  startNew(categoryId: number | null, title?: string, returns?: boolean): void;
  startEdit(note: Note): void;
  change(patch: { title?: string; body?: string }): void;
  addSecret(value: string): number | null;
  getSecret(tempId: number): string | undefined;
  save(): Promise<boolean>;
  cancel(onDiscarded?: () => void): void;
  guard(action: () => void): void;
  answer(choice: 'save' | 'discard' | 'cancel'): void;
};

let nextSecretId = 0;

// 제목을 바꾼 저장에서 다른 메모의 링크를 어떻게 했는지 알리는 문구. 알릴 것이 없으면 null이다.
function linkChangeMessage(change: LinkChange) {
  if (change.kind === 'changed') return `메모 ${change.count}개의 링크도 바꿨습니다`;
  if (change.kind === 'duplicateTitle') return '같은 제목의 메모가 더 있어 링크는 바꾸지 않았습니다';
  if (change.kind === 'unlinkableTitle') return '이 제목은 링크로 적을 수 없어 다른 메모의 링크는 바꾸지 않았습니다';
  return null;
}

function equalDraft(a: Draft, b: Draft) {
  return a.title.trim() === b.title.trim() &&
    a.body.replace(/\r\n/g, '\n') === b.body.replace(/\r\n/g, '\n');
}

export function useDraft(onSaved: (note: Note) => void, onDiscard: () => void): DraftControl {
  const client = useQueryClient();
  const { showError, showInfo } = useToasts();
  const { run } = useVault();
  const secrets = useRef(new Map<number, string>());
  const current = useRef<Draft | null>(null);
  const original = useRef<Draft | null>(null);
  const originalNote = useRef<Note | null>(null);
  const saving = useRef(false);
  const pending = useRef<{ action(): void; afterSave: boolean } | null>(null);
  const session = useRef(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [isSaving, setSaving] = useState(false);
  const [error, setError] = useState<FieldError | null>(null);
  const [confirming, setConfirming] = useState(false);

  function replace(value: Draft | null) {
    if (value === null) secrets.current.clear();
    current.current = value;
    setDraft(value);
  }

  function dirty() {
    return current.current !== null && original.current !== null && !equalDraft(current.current, original.current);
  }

  // 채워 준 제목은 고치지 않은 상태로 본다. 바로 취소하면 확인창이 나오지 않는다.
  function startNew(categoryId: number | null, title = '', returns = false) {
    if (saving.current) return;
    secrets.current.clear();
    const value = { session: ++session.current, noteId: null, categoryId, title, body: '', returns };
    original.current = value;
    originalNote.current = null;
    setError(null);
    replace(value);
  }

  function startEdit(note: Note) {
    if (saving.current) return;
    secrets.current.clear();
    const value = { session: ++session.current, noteId: note.id, categoryId: null, title: note.title, body: note.body };
    original.current = value;
    originalNote.current = note;
    setError(null);
    replace(value);
  }

  function change(patch: { title?: string; body?: string }) {
    if (saving.current || !current.current) return;
    replace({ ...current.current, ...patch });
    setError((old) => old && patch[old.field] !== undefined ? null : old);
  }

  const addSecret = useCallback((value: string) => {
    if (!current.current || saving.current) return null;
    const id = ++nextSecretId;
    secrets.current.set(id, value);
    return id;
  }, []);
  const getSecret = useCallback((tempId: number) => secrets.current.get(tempId), []);

  async function save() {
    const value = current.current;
    if (saving.current || !value) return false;
    const validation = validateNote(value.title, value.body);
    if (validation) { setError(validation); return false; }
    if (value.noteId !== null && !dirty() && originalNote.current) {
      const note = originalNote.current;
      replace(null);
      onSaved(note);
      return true;
    }
    saving.current = true;
    setSaving(true);
    setError(null);
    try {
      const ids = new Set<number>();
      for (const part of splitSecretMarks(value.body)) {
        if (part.kind === 'temp' && part.id !== undefined && secrets.current.has(part.id)) ids.add(part.id);
      }
      const newSecrets = Array.from(ids, (tempId) => ({ tempId, value: secrets.current.get(tempId)! }));
      let saved: UpdateNoteResult;
      try {
        const result = await run(async (): Promise<UpdateNoteResult> => value.noteId === null
          ? { note: await createNote({ title: value.title, body: value.body, categoryId: value.categoryId, newSecrets }),
            linkChange: { kind: 'none' } }
          : updateNote({ id: value.noteId, title: value.title, body: value.body, newSecrets }));
        if (result.status === 'cancelled') return false;
        saved = result.value;
      } catch (caught) {
        const failure = caught as AppError;
        if (failure.code === 'VALIDATION' && (failure.field === 'title' || failure.field === 'body')) {
          setError({ field: failure.field, message: failure.message });
        } else {
          const message = failure.code === 'NOT_FOUND'
            ? '이미 삭제된 메모입니다. 필요한 내용은 복사해 두세요'
            : failure.code === 'NOTE_IN_TRASH'
              ? '휴지통에 있는 메모라 저장할 수 없습니다. 필요한 내용은 복사해 두세요'
              : failure.message;
          showError(message);
        }
        return false;
      }
      if (newSecrets.length > 0) void cleanOldText().catch((failure: AppError) => showError(failure.message));
      // 다른 메모의 링크 상태와 가리키는 메모도 달라질 수 있어 메모 전체를 다시 읽게 한다.
      for (const key of [['sidebar'], ['home'], ['notes'], ['note'], ['backlinks'], ['search']]) {
        void client.invalidateQueries({ queryKey: key });
      }
      replace(null);
      onSaved(saved.note);
      const message = linkChangeMessage(saved.linkChange);
      if (message) showInfo(message);
      return true;
    } finally {
      saving.current = false;
      setSaving(false);
    }
  }

  // afterSave가 false면 저장 확인에서 [저장]을 골랐을 때는 action을 하지 않는다.
  function guard(action: () => void, afterSave = true) {
    if (saving.current || pending.current) return;
    if (!current.current) { action(); return; }
    if (!dirty()) { replace(null); onDiscard(); action(); return; }
    pending.current = { action, afterSave };
    setConfirming(true);
  }

  function answer(choice: 'save' | 'discard' | 'cancel') {
    const waiting = pending.current;
    if (!waiting) return;
    pending.current = null;
    setConfirming(false);
    if (choice === 'discard') { replace(null); onDiscard(); waiting.action(); }
    if (choice === 'save') void save().then((success) => { if (success && waiting.afterSave) waiting.action(); });
  }

  function cancel(onDiscarded: () => void = () => {}) { guard(onDiscarded, false); }
  function getStatus() {
    return { isDirty: dirty(), isSaving: saving.current, confirming: pending.current !== null };
  }
  return { draft, isDirty: draft !== null && original.current !== null && !equalDraft(draft, original.current),
    isSaving, error, confirming, getStatus, startNew, startEdit, change, addSecret, getSecret, save, cancel, guard, answer };
}
