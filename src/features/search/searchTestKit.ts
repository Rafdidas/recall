// 검색 흐름 테스트가 함께 쓰는 가짜 명령과 조작 도우미다. 앱 코드에서는 가져다 쓰지 않는다.
import { act, cleanup, fireEvent, renderHook, screen, within } from '@testing-library/react';
import { invoke } from '@tauri-apps/api/core';
import { vi } from 'vitest';
import { dismissToast, useToastList } from '../../state/useToasts';
import type { ListRef, SearchResult, SearchResultItem } from '../../api/types';

const summary = (id: number, title: string) => ({ id, title, updatedAt: 1, deletedAt: null as number | null,
  isFavorite: false });
export const listed = summary(10, '보던 메모');
export const alpha = summary(21, '알파 결과');
export const beta = { ...summary(22, '베타 결과'), isFavorite: true };
export const full = (note: ReturnType<typeof summary>) => ({ ...note, body: `${note.title} 본문`, createdAt: 1,
  categories: [{ id: 1, names: ['개발'] }] });

export const titleItem = (note: ReturnType<typeof summary>): SearchResultItem =>
  ({ note, matchIn: 'title', snippet: null });
export const found = (...items: SearchResultItem[]): SearchResult => ({ items, truncated: false });

export const state = {
  list: { kind: 'category', categoryId: 1 } as ListRef,
  noteId: 10 as number | null,
  override: {} as Record<string, (input: any) => Promise<unknown>>,
};

export function setup() {
  state.list = { kind: 'category', categoryId: 1 };
  state.noteId = 10;
  state.override = {};
  vi.mocked(invoke).mockImplementation((command, args) => {
    const input = (args as { input?: any } | undefined)?.input;
    if (state.override[command]) return state.override[command](input);
    if (command === 'get_app_state') return Promise.resolve({ lastList: state.list, lastNoteId: state.noteId });
    if (command === 'get_sidebar') {
      return Promise.resolve({
        categories: [
          { id: 1, name: '개발', parentId: null, noteCount: 1, children: [] },
          { id: 2, name: '일상', parentId: null, noteCount: 0, children: [] },
        ],
        uncategorizedCount: 0,
        trashCount: 0,
      });
    }
    if (command === 'list_backlinks') return Promise.resolve([]);
    if (command === 'get_home') return Promise.resolve({ favorites: [], frequent: [], totalNotes: 1 });
    if (command === 'list_notes') return Promise.resolve([listed]);
    if (command === 'get_note') {
      return Promise.resolve(full([listed, alpha, beta].find((note) => note.id === input.id) ?? listed));
    }
    if (command === 'search_notes') return Promise.resolve(found(titleItem(alpha), titleItem(beta)));
    return Promise.resolve();
  });
}

export function teardown() {
  const toasts = renderHook(() => useToastList());
  act(() => toasts.result.current.forEach((item) => dismissToast(item.id)));
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
}

export const inputs = (command: string) => vi.mocked(invoke).mock.calls
  .filter((call) => call[0] === command).map((call) => (call[1] as { input?: any } | undefined)?.input);
/** 사용자가 메모를 연 요청의 ID들(복원과 다시 읽기는 뺀다). */
export const opened = () => inputs('get_note').filter((input) => input.recordView).map((input) => input.id);

export const box = () => screen.getByRole('textbox', { name: '메모 검색' }) as HTMLInputElement;
export const list = () => screen.getByRole('region', { name: '메모 목록' });
export const detail = () => screen.getByRole('region', { name: '메모 상세' });
export const sidebar = () => screen.getByRole('navigation', { name: '목록 선택' });
export const row = (title: string) => within(list()).getByRole('button', { name: new RegExp(title) });
export const current = () => list().querySelectorAll('[aria-current="true"]');

export const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
export function type(value: string) {
  act(() => box().focus());
  fireEvent.change(box(), { target: { value } });
}
export const key = async (name: string, init: object = {}, target: Element = box()) => {
  const notCanceled = fireEvent.keyDown(target, { key: name, ...init });
  await wait();
  return notCanceled;
};
export async function click(target: Element) {
  fireEvent.click(target);
  await wait();
}
/** 결과가 올 때까지 시간을 흘린다. */
export async function search(value: string) {
  type(value);
  await wait(150);
  await wait();
}
