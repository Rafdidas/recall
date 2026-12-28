// 메모와 휴지통 명령을 호출한다.
import { call } from './client';
import type { Backlink, ListRef, NewSecret, Note, NoteSummary, ResolvedLink, TitleItem, UpdateNoteResult } from './types';

export const createNote = (input: { title: string; body: string; categoryId: number | null; newSecrets: NewSecret[] }) =>
  call<Note>('create_note', input);

export const updateNote = (input: { id: number; title: string; body: string; newSecrets: NewSecret[] }) =>
  call<UpdateNoteResult>('update_note', input);

export const getNote = (input: { id: number; recordView: boolean }) =>
  call<Note>('get_note', input);

export const listNotes = (input: { list: ListRef }) => call<NoteSummary[]>('list_notes', input);

export const setFavorite = (input: { id: number; favorite: boolean }) =>
  call<void>('set_favorite', input);

export const setNoteCategories = (input: { noteId: number; categoryIds: number[] }) =>
  call<Note>('set_note_categories', input);

export const removeNoteFromCategory = (input: { noteId: number; categoryId: number }) =>
  call<void>('remove_note_from_category', input);

export const trashNote = (input: { id: number }) => call<void>('trash_note', input);

export const restoreNote = (input: { id: number }) => call<void>('restore_note', input);

export const deleteNotePermanently = (input: { id: number }) =>
  call<void>('delete_note_permanently', input);

export const emptyTrash = () => call<{ deletedCount: number }>('empty_trash');

export const searchTitles = (input: { query: string; excludeId: number | null }) =>
  call<TitleItem[]>('search_titles', input);

export const resolveNoteLink = (input: { target: string; fromId: number }) =>
  call<ResolvedLink>('resolve_note_link', input);

export const listBacklinks = (input: { id: number }) => call<Backlink[]>('list_backlinks', input);
