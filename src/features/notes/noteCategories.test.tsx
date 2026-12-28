// 앱 전체에서 분류 편집과 메모 우클릭 메뉴를 확인한다.
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { invoke } from '@tauri-apps/api/core';
import { EditorView } from '@codemirror/view';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../../App';
import { dismissToast, useToastList } from '../../state/useToasts';
import type { CategoryNode, ListRef } from '../../api/types';

const windowApi = vi.hoisted(() => ({ onCloseRequested: vi.fn(), destroy: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => windowApi }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const commands: CategoryNode = { id: 2, name: '명령어', parentId: 1, noteCount: 2, children: [] };
const categories: CategoryNode[] = [
  { id: 1, name: '개발', parentId: null, noteCount: 0, children: [commands] },
  { id: 3, name: '일상', parentId: null, noteCount: 0, children: [] },
];
const first = { id: 10, title: '첫 메모', body: '본문', createdAt: 1, updatedAt: 1, deletedAt: null,
  isFavorite: false, categories: [{ id: 2, names: ['개발', '명령어'] }] };
const second = { ...first, id: 11, title: '둘째 메모', isFavorite: true };

let lastList: ListRef;
let listed: (typeof first)[];
let override: Record<string, (input: unknown) => Promise<unknown>>;

beforeEach(() => {
  lastList = { kind: 'category', categoryId: 2 };
  listed = [first, second];
  override = {};
  windowApi.onCloseRequested.mockResolvedValue(vi.fn());
  vi.mocked(invoke).mockImplementation((command, args) => {
    const input = (args as { input?: Record<string, unknown> } | undefined)?.input;
    if (override[command]) return override[command](input);
    if (command === 'get_app_state') return Promise.resolve({ lastList, lastNoteId: 10 });
    if (command === 'get_sidebar') {
      return Promise.resolve({ categories, uncategorizedCount: 0, trashCount: 0 });
    }
    if (command === 'get_home') {
      return Promise.resolve({ favorites: [second], frequent: [first], totalNotes: 2 });
    }
    if (command === 'list_notes') return Promise.resolve(listed);
    if (command === 'get_note') return Promise.resolve(input!.id === 11 ? second : first);
    if (command === 'set_note_categories') return Promise.resolve({ ...first, categories: [] });
    if (command === 'update_note') return Promise.resolve({ note: first, linkChange: { kind: 'none' } });
    if (command === 'remove_note_from_category') {
      listed = listed.filter((note) => note.id !== input!.noteId);
      return Promise.resolve();
    }
    return Promise.resolve();
  });
});

afterEach(() => {
  const toasts = renderHook(() => useToastList());
  act(() => toasts.result.current.forEach((item) => dismissToast(item.id)));
  cleanup();
  vi.resetAllMocks();
});

const calls = (command: string) => vi.mocked(invoke).mock.calls.filter((call) => call[0] === command);
const list = () => screen.getByRole('region', { name: '메모 목록' });
const detail = () => screen.getByRole('region', { name: '메모 상세' });
const item = (title: string) => within(list()).getByRole('button', { name: new RegExp(title) });

async function start() {
  render(<App />);
  await screen.findByRole('button', { name: '편집' });
}

async function menu(target: HTMLElement) {
  fireEvent.contextMenu(target);
  return screen.findByRole('menu', { name: '메모 메뉴' });
}

const items = (opened: HTMLElement) => within(opened).getAllByRole('menuitem').map((node) => node.textContent);

async function choose(title: string, action: string) {
  const opened = await menu(item(title));
  fireEvent.click(within(opened).getByRole('menuitem', { name: action }));
}

async function openPicker() {
  fireEvent.click(screen.getByRole('button', { name: '분류 편집' }));
  return screen.findByRole('dialog', { name: '분류 편집' });
}

async function applyWithout(dialog: HTMLElement) {
  fireEvent.click(within(dialog).getByRole('checkbox', { name: '명령어' }));
  fireEvent.click(within(dialog).getByRole('button', { name: '적용' }));
}

// V-7: 분류 편집으로 지금 분류에서 빼도 상세는 남고, 결과와 관련 조회를 갱신한다.
it('분류 편집 뒤 상세를 유지한다', async () => {
  await start();
  const sidebar = calls('get_sidebar').length;
  const notes = calls('list_notes').length;
  await applyWithout(await openPicker());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(calls('set_note_categories')[0][1]).toEqual({ input: { noteId: 10, categoryIds: [] } });
  expect(within(detail()).getByRole('button', { name: '편집' })).toBeTruthy();
  await waitFor(() => expect(calls('get_sidebar').length).toBeGreaterThan(sidebar));
  expect(calls('list_notes').length).toBeGreaterThan(notes);
});

// 13 · 13.3: 휴지통·삭제 오류는 창을 닫고 알리며, 내부 오류는 창을 유지한다.
it.each([
  ['NOTE_IN_TRASH', '휴지통에 있는 메모입니다. 복원한 뒤 다시 시도해 주세요', false],
  ['NOT_FOUND', '이미 삭제된 분류입니다', false],
  ['INTERNAL', '처리하지 못했습니다', true],
])('분류 편집의 %s 오류를 처리한다', async (code, message, stays) => {
  override.set_note_categories = () => Promise.reject({ code, message, field: null });
  await start();
  const sidebar = calls('get_sidebar').length;
  await applyWithout(await openPicker());
  expect((await screen.findAllByText(message)).length).toBeGreaterThan(0);
  if (stays) expect(screen.getByRole('dialog')).toBeTruthy();
  else {
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(calls('get_sidebar').length).toBeGreaterThan(sidebar));
  }
});

// 편집 모드에는 [분류 편집]이 없고, 창이 열린 동안 단축키를 무시한다.
it('분류 편집 창과 편집 모드의 규칙', async () => {
  await start();
  await openPicker();
  expect(fireEvent.keyDown(window, { key: 'n', ctrlKey: true })).toBe(false);
  expect(screen.queryByLabelText('제목')).toBeNull();
  fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  fireEvent.click(screen.getByRole('button', { name: '편집' }));
  expect(screen.queryByRole('button', { name: '분류 편집' })).toBeNull();
});

// 07 · 7.5: 목록 종류에 맞는 항목을 보여 주고 우클릭만으로 열지 않는다.
it('분류 목록의 메뉴는 세 항목이고 Shift+F10과 Esc가 행을 기준으로 동작한다', async () => {
  await start();
  const opened = await menu(item('둘째'));
  expect(items(opened)).toEqual(['열기', '즐겨찾기 해제', '이 분류에서 빼기', '삭제Delete']);
  expect(item('둘째').hasAttribute('data-menu-open')).toBe(true);
  expect(calls('get_note').filter((call) => JSON.stringify(call[1]).includes('11'))).toHaveLength(0);
  fireEvent.keyDown(opened, { key: 'Escape' });
  await waitFor(() => expect(document.activeElement).toBe(item('둘째')));
  fireEvent.keyDown(item('첫'), { key: 'F10', shiftKey: true });
  await waitFor(() => expect(item('첫').hasAttribute('data-menu-open')).toBe(true));
  expect(items(await screen.findByRole('menu'))).toContain('즐겨찾기 추가');
});

// 07 · 7.5: 홈에는 「이 분류에서 빼기」가 없다.
it('홈의 메뉴는 세 항목이다', async () => {
  lastList = { kind: 'home' };
  await start();
  await within(list()).findByRole('button', { name: /둘째/ });
  expect(items(await menu(item('둘째')))).toEqual(['열기', '즐겨찾기 해제', '삭제Delete']);
});

// 07 · 7.5: 「열기」는 저장 확인을 거치고, 즐겨찾기는 반대 값을 보낸다.
it('열기는 저장 확인을 거치고 즐겨찾기를 바꾼다', async () => {
  await start();
  await choose('둘째', '즐겨찾기 해제');
  await waitFor(() => expect(calls('set_favorite')[0][1]).toEqual({ input: { id: 11, favorite: false } }));
  fireEvent.click(screen.getByRole('button', { name: '편집' }));
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '바꾼 제목' } });
  await choose('둘째', '열기');
  expect(await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있습니다' })).toBeTruthy();
});

// M-5: 보던 메모를 빼면 빈 상세가 되고 초점은 남은 항목으로 간다.
it('보던 메모를 빼면 빈 상세가 된다', async () => {
  await start();
  await choose('첫', '이 분류에서 빼기');
  await waitFor(() => expect(within(list()).queryByRole('button', { name: /첫 메모/ })).toBeNull());
  expect(calls('remove_note_from_category')[0][1]).toEqual({ input: { noteId: 10, categoryId: 2 } });
  expect(screen.getByText('왼쪽 목록에서 메모를 고르세요')).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(item('둘째')));
});

// M-5: 다른 메모를 빼면 상세는 그대로다.
it('다른 메모를 빼면 상세를 유지한다', async () => {
  await start();
  await choose('둘째', '이 분류에서 빼기');
  await waitFor(() => expect(within(list()).queryByRole('button', { name: /둘째/ })).toBeNull());
  expect(within(detail()).getByRole('button', { name: '편집' })).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(item('첫')));
});

// 변경이 있는 편집 중이거나 저장 중이면 빼도 쓰던 글을 지킨다.
it.each([false, true])('편집 중인 메모를 빼도 글이 남는다 (저장 중: %s)', async (saving) => {
  override.update_note = () => new Promise(() => {});
  await start();
  fireEvent.click(screen.getByRole('button', { name: '편집' }));
  const editor = EditorView.findFromDOM(screen.getByLabelText('본문'))!;
  act(() => editor.dispatch({ changes: { from: 0, insert: '쓰던 글 ' } }));
  if (saving) fireEvent.click(screen.getByRole('button', { name: /저장/ }));
  await choose('첫', '이 분류에서 빼기');
  await waitFor(() => expect(within(list()).queryByRole('button', { name: /첫 메모/ })).toBeNull());
  expect(EditorView.findFromDOM(screen.getByLabelText('본문'))).toBe(editor);
  expect(editor.state.doc.toString()).toBe('쓰던 글 본문');
});

// M-5: 다른 메모를 빼는 것은 변경 없이 편집 중인 메모를 닫지 않는다.
it('편집 중 다른 메모를 빼도 편집기가 열려 있다', async () => {
  await start();
  fireEvent.click(screen.getByRole('button', { name: '편집' }));
  const editor = EditorView.findFromDOM(screen.getByLabelText('본문'))!;
  await choose('둘째', '이 분류에서 빼기');
  await waitFor(() => expect(within(list()).queryByRole('button', { name: /둘째/ })).toBeNull());
  expect(EditorView.findFromDOM(screen.getByLabelText('본문'))).toBe(editor);
});

// 13 · 13.3: 이미 지워진 메모면 알리고 빈 상세가 된다.
it('지워진 메모를 빼면 알리고 상세를 닫는다', async () => {
  await start();
  const gone = { code: 'NOT_FOUND', message: '이미 삭제된 메모입니다', field: null };
  override.remove_note_from_category = () => Promise.reject(gone);
  override.get_note = () => Promise.reject(gone);
  await choose('첫', '이 분류에서 빼기');
  expect((await screen.findAllByText('이미 삭제된 메모입니다')).length).toBeGreaterThan(0);
  expect(await screen.findByText('왼쪽 목록에서 메모를 고르세요')).toBeTruthy();
});

// 홈에서 즐겨찾기를 해제해 행이 사라져도 초점은 남은 항목으로 간다.
it('홈의 즐겨찾기 행이 사라지면 남은 항목에 초점을 준다', async () => {
  lastList = { kind: 'home' };
  let favorites = [second];
  override.get_home = () => Promise.resolve({ favorites, frequent: [first], totalNotes: 2 });
  override.set_favorite = () => {
    favorites = [];
    return Promise.resolve();
  };
  await start();
  await within(list()).findByRole('button', { name: /둘째/ });
  await choose('둘째', '즐겨찾기 해제');
  await waitFor(() => expect(within(list()).queryByRole('button', { name: /둘째/ })).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(item('첫')));
});