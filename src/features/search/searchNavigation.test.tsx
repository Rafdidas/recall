// 검색이 사이드바, 분류 칩, 새 메모, 저장 확인(DLG-1)과 만나는 규칙을 확인한다(TC-SRCH-12).
import { fireEvent, render, screen, within } from '@testing-library/react';
import { invoke } from '@tauri-apps/api/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../../App';
import {
  alpha, box, click, detail, full, inputs, list, row, search, setup, sidebar, state, teardown, wait,
} from './searchTestKit';

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ onCloseRequested: async () => () => {}, destroy: async () => {} }),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

beforeEach(() => {
  vi.useFakeTimers();
  setup();
});
afterEach(teardown);

async function start() {
  render(<App />);
  await wait(10);
}
const heading = () => within(list()).getByRole('heading', { level: 1 }).textContent;
const nav = (name: RegExp) => within(sidebar()).getByRole('button', { name });
const folder = (name: RegExp) => screen.getByRole('treeitem', { name });
const dimmed = () => sidebar().closest('[data-searching]') !== null;
const editDirty = async () => {
  await click(screen.getByRole('button', { name: '편집' }));
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '바꾼 제목' } });
};

// M-1: 검색 중 사이드바 항목을 고르면 검색어를 비우고 그 목록으로 간다.
it('사이드바 항목을 고른다', async () => {
  await start();
  await search('api');
  await click(nav(/홈/));
  await wait();
  expect(box().value).toBe('');
  expect(heading()).toBe('홈 · 1');
});

it('분류 트리를 고른다', async () => {
  await start();
  await search('api');
  await click(folder(/일상/));
  await wait();
  expect(box().value).toBe('');
  expect(heading()).toBe('일상 · 1');
});

// M-1: 분류 칩도 같다. 지금 목록과 다른 분류면 검색을 닫고 옮긴다.
it('분류 칩을 고른다', async () => {
  state.list = { kind: 'home' };
  await start();
  await search('api');
  await click(within(detail()).getByRole('button', { name: '개발' }));
  await wait();
  expect(box().value).toBe('');
  expect(heading()).toBe('개발 · 1');
});

// 검색 전 목록과 같은 항목이면 검색만 닫고 상세는 그대로 둔다. 편집 중이어도 묻지 않는다.
it('같은 목록을 다시 고른다', async () => {
  await start();
  await search('api');
  await editDirty();
  await click(folder(/개발/));
  await wait();
  expect(box().value).toBe('');
  expect(heading()).toBe('개발 · 1');
  expect((screen.getByLabelText('제목') as HTMLInputElement).value).toBe('바꾼 제목');
  expect(screen.queryByRole('dialog')).toBeNull();
});

// DLG-1에서 [취소]하면 검색어와 결과가 남고, [저장 안 함]이면 옮기면서 비운다.
it('저장 확인의 취소는 검색을 남긴다', async () => {
  await start();
  await search('api');
  await editDirty();
  await click(folder(/일상/));
  await wait(500);
  await click(within(screen.getByRole('dialog')).getByRole('button', { name: '취소' }));
  await wait(500);
  expect(box().value).toBe('api');
  expect(heading()).toBe('"api" 검색 결과 · 2');
  await click(folder(/일상/));
  await wait(500);
  await click(within(screen.getByRole('dialog')).getByRole('button', { name: '저장 안 함' }));
  await wait(500);
  expect(box().value).toBe('');
  expect(heading()).toBe('일상 · 1');
});

// P-2: 검색 중에 만든 새 메모는 분류 없이 저장하고, 검색 결과는 남는다.
it('검색 중 새 메모', async () => {
  state.override.create_note = () => Promise.resolve(full(alpha));
  await start();
  await search('api');
  const searches = inputs('search_notes').length;
  await click(screen.getByRole('button', { name: '새 메모' }));
  expect(heading()).toBe('"api" 검색 결과 · 2');
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '새 글' } });
  await click(screen.getByRole('button', { name: /저장/ }));
  await wait();
  expect(inputs('create_note')).toEqual([{ title: '새 글', body: '', categoryId: null, newSecrets: [] }]);
  expect(box().value).toBe('api');
  expect(inputs('search_notes').length).toBeGreaterThan(searches);
});

it('검색 중이 아니면 새 메모는 지금 분류에 넣는다', async () => {
  state.override.create_note = () => Promise.resolve(full(alpha));
  await start();
  await click(screen.getByRole('button', { name: '새 메모' }));
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '새 글' } });
  await click(screen.getByRole('button', { name: /저장/ }));
  expect(inputs('create_note')).toEqual([{ title: '새 글', body: '', categoryId: 1, newSecrets: [] }]);
});

// 휴지통을 보다가 검색해서 연 메모도 보통 메모다.
it('휴지통에서 검색해 연 메모는 편집할 수 있다', async () => {
  state.list = { kind: 'trash' };
  state.noteId = null;
  state.override.list_notes = () => Promise.resolve([]);
  await start();
  await search('api');
  await click(row('알파 결과'));
  await click(screen.getByRole('button', { name: '편집' }));
  expect(screen.getByLabelText('제목')).toBeTruthy();
});

// M-2: 검색 중에는 사이드바의 선택 표시만 흐리게 한다.
it('선택 표시를 흐리게 한다', async () => {
  await start();
  expect(dimmed()).toBe(false);
  await search('api');
  expect(dimmed()).toBe(true);
  expect(sidebar().querySelectorAll('[data-selection]')).toHaveLength(1);
  await search('');
  expect(dimmed()).toBe(false);
});

// 저장되는 마지막 화면에는 검색을 넣지 않는다. 연 메모 ID와 검색 전 목록만 남는다.
it('화면 상태에 검색을 넣지 않는다', async () => {
  await start();
  await search('secret-word');
  await click(row('알파 결과'));
  await wait(10);
  expect(inputs('save_app_state').at(-1)).toEqual({ lastList: state.list, lastNoteId: alpha.id });
  expect(JSON.stringify(inputs('save_app_state'))).not.toContain('secret-word');
  expect(JSON.stringify(Object.entries(window.localStorage))).not.toContain('secret-word');
});

// 검색 결과의 메모가 그 사이 영구 삭제됐으면 검색도 다시 한다.
it('지워진 결과를 열면 다시 검색한다', async () => {
  await start();
  await search('api');
  const searches = inputs('search_notes').length;
  state.override.get_note = () =>
    Promise.reject({ code: 'NOT_FOUND', message: '이미 삭제된 메모입니다', field: null });
  await click(row('알파 결과'));
  await wait();
  expect(inputs('search_notes').length).toBeGreaterThan(searches);
});

// 검색어를 입력해도 사이드바와 편집기를 다시 그리지 않는다(편집기가 그대로다).
it('입력은 편집 중인 글을 건드리지 않는다', async () => {
  await start();
  await editDirty();
  const title = screen.getByLabelText('제목');
  await search('api');
  await search('apix');
  expect(screen.getByLabelText('제목')).toBe(title);
  expect(vi.mocked(invoke).mock.calls.filter((call) => call[0] === 'update_note')).toHaveLength(0);
});
