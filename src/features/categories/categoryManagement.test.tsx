// 앱 전체에서 분류 메뉴, 대화상자, 삭제 뒤 화면을 확인한다.
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { invoke } from '@tauri-apps/api/core';
import { EditorView } from '@codemirror/view';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../../App';
import { dismissToast, useToastList } from '../../state/useToasts';
import type { AppError, CategoryNode, ListRef } from '../../api/types';

const windowApi = vi.hoisted(() => ({ onCloseRequested: vi.fn(), destroy: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => windowApi }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const commands: CategoryNode = { id: 2, name: '명령어', parentId: 1, noteCount: 1, children: [] };
const development: CategoryNode = { id: 1, name: '개발', parentId: null, noteCount: 0, children: [commands] };
const daily: CategoryNode = { id: 3, name: '일상', parentId: null, noteCount: 0, children: [] };
const note = { id: 10, title: '예시 메모', body: '본문', createdAt: 1, updatedAt: 1, deletedAt: null,
  isFavorite: false, categories: [{ id: 2, names: ['개발', '명령어'] }] };

let categories: CategoryNode[];
let lastList: ListRef;
let lastNoteId: number | null;
let childCount: number;
let close: (event: { preventDefault(): void }) => void;
// 명령별로 응답을 바꿀 때 쓴다.
let override: Record<string, (input: unknown) => Promise<unknown>>;

beforeEach(() => {
  categories = [development, daily];
  lastList = { kind: 'category', categoryId: 2 };
  lastNoteId = 10;
  childCount = 0;
  override = {};
  windowApi.onCloseRequested.mockImplementation(async (handler) => {
    close = handler;
    return vi.fn();
  });
  windowApi.destroy.mockResolvedValue(undefined);
  vi.mocked(invoke).mockImplementation((command, args) => {
    const input = (args as { input?: unknown } | undefined)?.input;
    if (override[command]) return override[command](input);
    if (command === 'get_app_state') return Promise.resolve({ lastList, lastNoteId });
    if (command === 'get_sidebar') {
      return Promise.resolve({ categories, uncategorizedCount: 0, trashCount: 0 });
    }
    if (command === 'get_home') return Promise.resolve({ favorites: [], frequent: [], totalNotes: 1 });
    if (command === 'list_notes') return Promise.resolve([note]);
    if (command === 'get_note') return Promise.resolve(note);
    if (command === 'update_note') return Promise.resolve({ note, linkChange: { kind: 'none' } });
    if (command === 'preview_category_deletion') {
      return Promise.resolve({ name: '대상', childCount, descendantCount: childCount, linkedNoteCount: 1,
        linkedNoteCountWithDescendants: 1, renamesIfKeepChildren: [] });
    }
    if (command === 'delete_category') {
      const { id } = input as { id: number };
      // 일상을 지우면 개발만, 개발 계열을 지우면 일상만 남긴다.
      categories = id === daily.id ? [development] : [daily];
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

const row = (name: string) => screen.getByRole('treeitem', { name: new RegExp(name) });
const calls = (command: string) => vi.mocked(invoke).mock.calls.filter((call) => call[0] === command);
const listHeading = () => screen.getByRole('region', { name: '메모 목록' }).querySelector('h1')?.textContent;

async function start() {
  render(<App />);
  await screen.findByRole('treeitem', { name: /개발/ });
  if (lastList.kind === 'category') await screen.findByRole('button', { name: '편집' });
}

async function choose(target: HTMLElement, item: RegExp | string) {
  fireEvent.contextMenu(target);
  fireEvent.click(await screen.findByRole('menuitem', { name: item }));
}

async function deleteCategory(name: string, option?: string) {
  await choose(row(name), '삭제');
  const dialog = await screen.findByRole('dialog');
  if (option) fireEvent.click(within(dialog).getByRole('radio', { name: option }));
  fireEvent.click(within(dialog).getByRole('button', { name: '삭제' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

// TC-CAT-12: 보던 분류를 지우면 홈과 빈 상세가 되고 지워진 목록은 다시 부르지 않는다.
it('보던 분류를 삭제하면 홈과 빈 상세가 된다', async () => {
  await start();
  const before = calls('list_notes').length;
  await deleteCategory('명령어');
  expect(calls('delete_category')[0][1]).toEqual({ input: { id: 2, mode: 'keepChildren' } });
  expect(screen.getByText('왼쪽 목록에서 메모를 고르세요')).toBeTruthy();
  expect(screen.getByRole('button', { name: '홈' }).getAttribute('aria-current')).toBe('page');
  expect(calls('list_notes')).toHaveLength(before);
  expect(screen.queryByText('이미 삭제된 분류입니다')).toBeNull();
  // 지워진 행에 있던 초점은 사이드바에서 고른 항목으로 간다.
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: '홈' })));
});

// TC-CAT-12: 상위를 하위까지 지우면 보던 하위 분류의 목록도 홈이 된다.
it('보던 분류의 상위를 하위까지 삭제하면 홈이 된다', async () => {
  childCount = 1;
  await start();
  await deleteCategory('개발', '하위 분류까지 삭제');
  expect(calls('delete_category')[0][1]).toEqual({ input: { id: 1, mode: 'withDescendants' } });
  expect(screen.getByText('왼쪽 목록에서 메모를 고르세요')).toBeTruthy();
});

// TC-CAT-12: 하위를 유지하면 보던 하위 분류의 목록과 상세는 그대로다.
it('하위 분류를 유지하면 보던 목록과 상세가 남는다', async () => {
  childCount = 1;
  await start();
  override.delete_category = () => {
    categories = [{ ...commands, parentId: null }, daily];
    return Promise.resolve();
  };
  await choose(row('개발'), '삭제');
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('radio', { name: '하위 분류 유지' }));
  fireEvent.click(within(dialog).getByRole('button', { name: '삭제' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(listHeading()).toContain('명령어');
  expect(screen.getByRole('button', { name: '편집' })).toBeTruthy();
});

// TC-CAT-12: 지금 목록이 아닌 분류를 지우면 목록과 상세는 그대로다.
it('다른 분류를 삭제하면 화면이 그대로다', async () => {
  await start();
  await deleteCategory('일상');
  expect(listHeading()).toContain('명령어');
  expect(screen.getByRole('button', { name: '편집' })).toBeTruthy();
});

// TC-CAT-12: 변경이 있으면 목록만 홈이 되고 쓰던 글과 저장은 그대로다.
it('변경 있는 편집 중 삭제하면 글을 지키고 이어서 저장한다', async () => {
  await start();
  fireEvent.click(screen.getByRole('button', { name: '편집' }));
  const editor = EditorView.findFromDOM(screen.getByLabelText('본문'))!;
  act(() => editor.dispatch({ changes: { from: 0, insert: '쓰던 글 ' } }));
  await deleteCategory('명령어');
  expect(screen.getByRole('button', { name: '홈' }).getAttribute('aria-current')).toBe('page');
  expect(EditorView.findFromDOM(screen.getByLabelText('본문'))).toBe(editor);
  expect(editor.state.doc.toString()).toBe('쓰던 글 본문');
  expect(screen.queryByText('저장하지 않은 변경이 있습니다')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /저장/ }));
  await waitFor(() => expect(calls('update_note')).toHaveLength(1));
});

// TC-CAT-12: 변경이 없는 편집 상태는 함께 닫는다.
it('변경 없는 편집 중 삭제하면 빈 상세가 된다', async () => {
  await start();
  fireEvent.click(screen.getByRole('button', { name: '편집' }));
  await deleteCategory('명령어');
  expect(screen.queryByLabelText('본문')).toBeNull();
  expect(screen.getByText('왼쪽 목록에서 메모를 고르세요')).toBeTruthy();
});

// TC-CAT-12: 저장이 끝나지 않은 동안 삭제해도 편집기를 닫지 않는다.
it('저장 중 삭제하면 편집기를 유지한다', async () => {
  let finish!: (value: unknown) => void;
  override.update_note = () => new Promise((resolve) => { finish = resolve; });
  await start();
  fireEvent.click(screen.getByRole('button', { name: '편집' }));
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '바꾼 제목' } });
  fireEvent.click(screen.getByRole('button', { name: /저장/ }));
  await deleteCategory('명령어');
  expect((screen.getByLabelText('제목') as HTMLInputElement).value).toBe('바꾼 제목');
  await act(async () => finish({ note: { ...note, title: '바꾼 제목' }, linkChange: { kind: 'none' } }));
  expect(screen.getByRole('button', { name: '홈' }).getAttribute('aria-current')).toBe('page');
});

// DLG-4: 그 사이 지워진 분류면 대화상자를 닫고 알린 뒤 사이드바를 다시 부른다.
it('삭제 대상이 없으면 대화상자를 닫고 알린다', async () => {
  const missing: AppError = { code: 'NOT_FOUND', message: '없음', field: null };
  override.delete_category = () => Promise.reject(missing);
  await start();
  const before = calls('get_sidebar').length;
  await deleteCategory('일상');
  expect(await screen.findAllByText('이미 삭제된 분류입니다')).not.toHaveLength(0);
  await waitFor(() => expect(calls('get_sidebar').length).toBeGreaterThan(before));
});

// DLG-4: 내부 오류는 대화상자를 유지한다.
it('내부 오류에는 대화상자를 유지하고 알린다', async () => {
  override.delete_category = () => Promise.reject({ code: 'INTERNAL', message: '처리하지 못했습니다', field: null });
  await start();
  await choose(row('일상'), '삭제');
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: '삭제' }));
  expect(await screen.findAllByText('처리하지 못했습니다')).not.toHaveLength(0);
  expect(screen.getByRole('dialog')).toBeTruthy();
});

// DLG-4: 늦게 온 미리보기는 버리고 마지막에 고른 분류만 연다.
it('마지막으로 고른 분류의 삭제 확인만 연다', async () => {
  const pending: ((value: unknown) => void)[] = [];
  override.preview_category_deletion = () => new Promise((resolve) => pending.push(resolve));
  await start();
  await choose(row('일상'), '삭제');
  await choose(row('명령어'), '삭제');
  const preview = { childCount: 0, descendantCount: 0, linkedNoteCount: 0,
    linkedNoteCountWithDescendants: 0, renamesIfKeepChildren: [] };
  await act(async () => pending[1]({ ...preview, name: '명령어' }));
  await act(async () => pending[0]({ ...preview, name: '일상' }));
  expect((await screen.findByRole('dialog')).textContent).toContain("'명령어' 분류를 삭제합니다");
});

// 07 · 7.4.1: 우클릭은 목록을 바꾸지 않고 네 항목을 보여 준다. Shift+F10으로도 연다.
it('분류 메뉴는 선택을 바꾸지 않는다', async () => {
  await start();
  fireEvent.contextMenu(row('일상'));
  const menu = await screen.findByRole('menu', { name: '분류 메뉴' });
  expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(
    ['하위 분류 만들기', '이름 바꾸기F2', '이동…', '삭제'],
  );
  expect(row('일상').hasAttribute('data-menu-open')).toBe(true);
  expect(row('명령어').getAttribute('aria-current')).toBe('page');
  fireEvent.keyDown(menu, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(row('일상')));
  fireEvent.keyDown(row('일상'), { key: 'F10', shiftKey: true });
  expect(await screen.findByRole('menuitem', { name: '이동…' })).toBeTruthy();
});

// 07 · 7.4: 고정 항목은 메뉴가 없고 빈 곳은 최상위 만들기 하나만 보여 준다.
it('고정 항목과 빈 곳의 메뉴를 구분한다', async () => {
  await start();
  fireEvent.contextMenu(screen.getByRole('button', { name: '홈' }));
  expect(screen.queryByRole('menu')).toBeNull();
  fireEvent.contextMenu(screen.getByRole('navigation', { name: '목록 선택' }));
  const menu = await screen.findByRole('menu');
  expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['최상위 분류 만들기']);
  fireEvent.click(within(menu).getByRole('menuitem'));
  expect(await screen.findByRole('dialog', { name: '새 분류' })).toBeTruthy();
});

// F-10: F2는 사이드바에서 초점이 있는 분류, 없으면 고른 분류의 이름을 바꾼다.
it('F2는 사이드바 안에서만 동작한다', async () => {
  await start();
  fireEvent.keyDown(screen.getByRole('button', { name: '편집' }), { key: 'F2' });
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.keyDown(row('일상'), { key: 'F2' });
  let dialog = await screen.findByRole('dialog', { name: '이름 바꾸기' });
  expect((within(dialog).getByLabelText('분류 이름') as HTMLInputElement).value).toBe('일상');
  fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  fireEvent.keyDown(screen.getByRole('button', { name: '홈' }), { key: 'F2' });
  dialog = await screen.findByRole('dialog', { name: '이름 바꾸기' });
  const input = within(dialog).getByLabelText('분류 이름') as HTMLInputElement;
  expect(input.value).toBe('명령어');
  await waitFor(() => expect(document.activeElement).toBe(input));
  expect([input.selectionStart, input.selectionEnd]).toEqual([0, 3]);
});

// DLG-9: 하위 분류를 만들면 인자를 보내고 사이드바와 메모를 다시 부르며 상위를 펼친다.
it('만들기 뒤 상위를 펼치고 다시 부른다', async () => {
  await start();
  const sidebarCalls = calls('get_sidebar').length;
  const noteCalls = calls('get_note').length;
  await choose(row('일상'), '하위 분류 만들기');
  const dialog = await screen.findByRole('dialog', { name: '하위 분류 만들기' });
  expect(dialog.textContent).toContain('상위: 일상');
  override.create_category = () => {
    categories = [development, { ...daily, children: [
      { id: 4, name: '운동', parentId: 3, noteCount: 0, children: [] },
    ] }];
    return Promise.resolve(categories[1].children[0]);
  };
  fireEvent.change(within(dialog).getByLabelText('분류 이름'), { target: { value: ' 운동 ' } });
  fireEvent.click(within(dialog).getByRole('button', { name: '만들기' }));
  expect(await screen.findByRole('treeitem', { name: /운동/ })).toBeTruthy();
  expect(calls('create_category')[0][1]).toEqual({ input: { name: '운동', parentId: 3 } });
  expect(calls('get_sidebar').length).toBeGreaterThan(sidebarCalls);
  expect(calls('get_note').length).toBeGreaterThan(noteCalls);
  expect(listHeading()).toContain('명령어');
});

// 07 · 7.7: 대화상자가 열린 동안 Ctrl+N과 Ctrl+S는 기본 동작까지 막고 무시한다.
it('대화상자 중에는 새 메모와 저장 단축키를 무시한다', async () => {
  await start();
  fireEvent.click(screen.getByRole('button', { name: '편집' }));
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '바꾼 제목' } });
  fireEvent.click(screen.getByRole('button', { name: '새 분류' }));
  await screen.findByRole('dialog', { name: '새 분류' });
  expect(screen.queryByText('저장하지 않은 변경이 있습니다')).toBeNull();
  expect(fireEvent.keyDown(window, { key: 'n', ctrlKey: true })).toBe(false);
  expect(fireEvent.keyDown(window, { key: 's', ctrlKey: true })).toBe(false);
  expect(calls('update_note')).toHaveLength(0);
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect((screen.getByLabelText('제목') as HTMLInputElement).value).toBe('바꾼 제목');
});

// TC-APP-12: 창 닫기가 겹치면 분류 대화상자를 닫고 저장 확인만 연다. 명령 중이면 아무것도 열지 않는다.
it('창 닫기와 분류 대화상자가 겹치지 않는다', async () => {
  let finish!: (value: unknown) => void;
  override.create_category = () => new Promise((resolve) => { finish = resolve; });
  await start();
  await waitFor(() => expect(close).toBeDefined());
  fireEvent.click(screen.getByRole('button', { name: '편집' }));
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '바꾼 제목' } });
  fireEvent.click(screen.getByRole('button', { name: '새 분류' }));
  const dialog = await screen.findByRole('dialog', { name: '새 분류' });
  fireEvent.change(within(dialog).getByLabelText('분류 이름'), { target: { value: '운동' } });
  fireEvent.click(within(dialog).getByRole('button', { name: '만들기' }));
  await waitFor(() => expect(calls('create_category')).toHaveLength(1));
  const event = { preventDefault: vi.fn() };
  act(() => close(event));
  expect(event.preventDefault).toHaveBeenCalled();
  expect(screen.queryByRole('dialog', { name: '저장하지 않은 변경이 있습니다' })).toBeNull();
  await act(async () => finish(daily));
  fireEvent.click(screen.getByRole('button', { name: '새 분류' }));
  await screen.findByRole('dialog', { name: '새 분류' });
  act(() => close({ preventDefault: vi.fn() }));
  expect(await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있습니다' })).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole('dialog', { name: '새 분류' })).toBeNull());
});

// F-10: 이름 바꾸기와 이동은 각 명령의 인자를 보내고, 옮긴 뒤 새 상위를 펼친다.
it('이름 바꾸기와 이동의 인자를 보내고 새 상위를 펼친다', async () => {
  lastList = { kind: 'home' };
  lastNoteId = null;
  await start();
  await choose(row('일상'), '이름 바꾸기');
  let dialog = await screen.findByRole('dialog', { name: '이름 바꾸기' });
  fireEvent.change(within(dialog).getByLabelText('분류 이름'), { target: { value: '생활' } });
  fireEvent.click(within(dialog).getByRole('button', { name: '바꾸기' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(calls('rename_category')[0][1]).toEqual({ input: { id: 3, name: '생활' } });

  expect(screen.queryByRole('treeitem', { name: /명령어/ })).toBeNull();
  override.move_category = () => {
    categories = [{ ...development, children: [commands, { ...daily, parentId: 1 }] }];
    return Promise.resolve(daily);
  };
  await choose(row('일상'), '이동…');
  dialog = await screen.findByRole('dialog', { name: "'일상' 이동" });
  fireEvent.click(within(dialog).getByRole('radio', { name: '개발' }));
  fireEvent.click(within(dialog).getByRole('button', { name: '이동' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(calls('move_category')[0][1]).toEqual({ input: { id: 3, newParentId: 1 } });
  expect(await screen.findByRole('treeitem', { name: /일상/ })).toBeTruthy();
  expect(screen.getByRole('treeitem', { name: /명령어/ })).toBeTruthy();
});
