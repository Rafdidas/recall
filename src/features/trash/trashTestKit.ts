// 휴지통 흐름 테스트가 함께 쓰는 가짜 명령(상태를 가진다)과 조작 도우미다. 앱 코드에서는 가져다 쓰지 않는다.
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { invoke } from '@tauri-apps/api/core';
import { EditorView } from '@codemirror/view';
import { createElement } from 'react';
import { vi } from 'vitest';
import App from '../../App';
import { dismissToast, useToastList } from '../../state/useToasts';
import type { ListRef } from '../../api/types';

const note = (id: number, title: string, deletedAt: number | null = null) => ({ id, title, body: `${title} 본문`,
  createdAt: 1, updatedAt: 1, deletedAt, isFavorite: false, categories: [{ id: 1, names: ['개발'] }] });
export type FakeNote = ReturnType<typeof note>;

export const state = {
  list: { kind: 'category', categoryId: 1 } as ListRef,
  noteId: 10 as number | null,
  notes: [] as FakeNote[],
  override: {} as Record<string, (input: any) => Promise<unknown>>,
};

const gone = { code: 'NOT_FOUND', message: '이미 삭제된 메모입니다', field: null };
const find = (id: number) => state.notes.find((each) => each.id === id);
const alive = () => state.notes.filter((each) => each.deletedAt === null);
const trashed = () => state.notes.filter((each) => each.deletedAt !== null);

/** 가짜 Rust 명령. override로 바꾼 명령 안에서도 원래 동작을 부를 수 있다. */
export async function backend(command: string, input?: any): Promise<unknown> {
  if (command === 'get_app_state') return { lastList: state.list, lastNoteId: state.noteId };
  if (command === 'get_sidebar') {
    return { categories: [{ id: 1, name: '개발', parentId: null, noteCount: 0, children: [] }],
      uncategorizedCount: 0, trashCount: trashed().length };
  }
  if (command === 'get_home') return { favorites: [], frequent: alive(), totalNotes: alive().length };
  if (command === 'list_notes') return input.list.kind === 'trash' ? trashed() : alive();
  if (command === 'search_notes') {
    return { truncated: false, items: alive().map((each) => ({ note: each, matchIn: 'title', snippet: null })) };
  }
  if (command === 'list_backlinks') return [];
  const target = input && find(input.id);
  if (['get_note', 'trash_note', 'restore_note', 'delete_note_permanently'].includes(command) && !target) throw gone;
  if (command === 'get_note') return { ...target };
  if (command === 'trash_note') target!.deletedAt = 1;
  if (command === 'restore_note') target!.deletedAt = null;
  if (command === 'delete_note_permanently') state.notes = state.notes.filter((each) => each !== target);
  if (command === 'empty_trash') {
    const deletedCount = trashed().length;
    state.notes = alive();
    return { deletedCount };
  }
  if (command === 'update_note') {
    Object.assign(target!, { title: input.title, body: input.body });
    return { note: { ...target }, linkChange: { kind: 'none' } };
  }
  if (command === 'create_note') {
    const created = note(99, input.title);
    state.notes.push(created);
    return { ...created };
  }
  return undefined;
}

export function setup() {
  state.list = { kind: 'category', categoryId: 1 };
  state.noteId = 10;
  state.notes = [note(10, '첫 메모'), note(11, '둘째 메모'), note(12, '셋째 메모'),
    note(20, '버린 메모', 1), note(21, '낡은 메모', 1)];
  state.override = {};
  vi.mocked(invoke).mockImplementation((command, args) => {
    const input = (args as { input?: any } | undefined)?.input;
    return (state.override[command]?.(input) ?? backend(command, input)) as Promise<never>;
  });
}

export function teardown() {
  const toasts = renderHook(() => useToastList());
  act(() => toasts.result.current.forEach((item) => dismissToast(item.id)));
  cleanup();
  vi.resetAllMocks();
}

export function deferred() {
  let resolve!: (value?: unknown) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<unknown>((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

export const inputs = (command: string) => vi.mocked(invoke).mock.calls
  .filter((call) => call[0] === command).map((call) => (call[1] as { input?: any } | undefined)?.input);
export const count = (command: string) => inputs(command).length;

export const list = () => screen.getByRole('region', { name: '메모 목록' });
export const detail = () => screen.getByRole('region', { name: '메모 상세' });
export const row = (title: string) => within(list()).getByRole('button', { name: new RegExp(title) });
export const noRow = (title: string) => waitFor(() => {
  if (within(list()).queryByRole('button', { name: new RegExp(title) })) throw new Error(`${title} 행이 남아 있음`);
});
export const area = () => list().querySelector<HTMLElement>('[data-list-area]')!;
export const EMPTY = '왼쪽 목록에서 메모를 고르세요';
export const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

export async function start(ready: () => Promise<unknown> = () => screen.findByRole('button', { name: '편집' })) {
  render(createElement(App));
  await ready();
}
export const startTrash = async (noteId: number | null = 20) => {
  state.list = { kind: 'trash' };
  state.noteId = noteId;
  await start(async () => {
    await within(await screen.findByRole('region', { name: '메모 목록' })).findByRole('button', { name: /버린/ });
    if (noteId !== null) await screen.findByText(/삭제됨/);
  });
};

/** 요소에 초점을 두고 키를 누른다. */
export function press(target: Element | Window, key: string, init: object = {}) {
  if (target instanceof HTMLElement) act(() => target.focus());
  fireEvent.keyDown(target, { key, ...init });
}
export async function menu(target: HTMLElement) {
  fireEvent.contextMenu(target);
  return screen.findByRole('menu', { name: '메모 메뉴' });
}
export async function choose(title: string, action: string | RegExp) {
  fireEvent.click(within(await menu(row(title))).getByRole('menuitem', { name: action }));
}

export function editor() {
  return EditorView.findFromDOM(screen.getByLabelText('본문'))!;
}
export function beginEdit() {
  fireEvent.click(screen.getByRole('button', { name: '편집' }));
}
export function write(text: string) {
  const view = editor();
  act(() => view.dispatch({ changes: { from: 0, insert: text } }));
  return view;
}
