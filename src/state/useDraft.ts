import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createNote, updateNote } from '../api/notes';
import type { AppError, Note } from '../api/types';
import { validateNote } from '../lib/validateNote';
import { useToasts } from './useToasts';

export type Draft = { session: number; noteId: number | null; categoryId: number | null; title: string; body: string };
type FieldError = { field: 'title' | 'body'; message: string };
export type DraftControl = {
  draft: Draft | null;
  isDirty: boolean;
  isSaving: boolean;
  error: FieldError | null;
  confirming: boolean;
  getStatus(): { isDirty: boolean; isSaving: boolean; confirming: boolean };
  startNew(categoryId: number | null): void;
  startEdit(note: Note): void;
  change(patch: { title?: string; body?: string }): void;
  save(): Promise<boolean>;
  cancel(): void;
  guard(action: () => void): void;
  answer(choice: 'save' | 'discard' | 'cancel'): void;
};

function equalDraft(a: Draft, b: Draft) {
  return a.title.trim() === b.title.trim() &&
    a.body.replace(/\r\n/g, '\n') === b.body.replace(/\r\n/g, '\n');
}

export function useDraft(onSaved: (note: Note) => void, onDiscard: () => void): DraftControl {
  const client = useQueryClient();
  const { showError } = useToasts();
  const current = useRef<Draft | null>(null);
  const original = useRef<Draft | null>(null);
  const originalNote = useRef<Note | null>(null);
  const saving = useRef(false);
  const pending = useRef<(() => void) | null>(null);
  const session = useRef(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [isSaving, setSaving] = useState(false);
  const [error, setError] = useState<FieldError | null>(null);
  const [confirming, setConfirming] = useState(false);

  function replace(value: Draft | null) {
    current.current = value;
    setDraft(value);
  }

  function dirty() {
    return current.current !== null && original.current !== null && !equalDraft(current.current, original.current);
  }

  function startNew(categoryId: number | null) {
    if (saving.current) return;
    const value = { session: ++session.current, noteId: null, categoryId, title: '', body: '' };
    original.current = value;
    originalNote.current = null;
    setError(null);
    replace(value);
  }

  function startEdit(note: Note) {
    if (saving.current) return;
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
      let note: Note;
      try {
        note = value.noteId === null
          ? await createNote({ title: value.title, body: value.body, categoryId: value.categoryId, newSecrets: [] })
          : await updateNote({ id: value.noteId, title: value.title, body: value.body, newSecrets: [] });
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
      for (const key of [['sidebar'], ['home'], ['notes'], ['note', note.id], ['search']]) {
        void client.invalidateQueries({ queryKey: key });
      }
      replace(null);
      onSaved(note);
      return true;
    } finally {
      saving.current = false;
      setSaving(false);
    }
  }

  function guard(action: () => void) {
    if (saving.current || pending.current) return;
    if (!current.current) { action(); return; }
    if (!dirty()) { replace(null); onDiscard(); action(); return; }
    pending.current = action;
    setConfirming(true);
  }

  function answer(choice: 'save' | 'discard' | 'cancel') {
    const action = pending.current;
    if (!action) return;
    pending.current = null;
    setConfirming(false);
    if (choice === 'discard') { replace(null); onDiscard(); action(); }
    if (choice === 'save') void save().then((success) => { if (success) action(); });
  }

  function cancel() { guard(() => {}); }
  function getStatus() {
    return { isDirty: dirty(), isSaving: saving.current, confirming: pending.current !== null };
  }
  return { draft, isDirty: draft !== null && original.current !== null && !equalDraft(draft, original.current),
    isSaving, error, confirming, getStatus, startNew, startEdit, change, save, cancel, guard, answer };
}
