// 쓰던 글과 지우려던 것이 아닌 메모가 사라지지 않는지 확인한다(F-13, 06 · 6.6.1).
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as kit from './trashTestKit';
const { EMPTY, row, noRow, state } = kit;

const windowApi = vi.hoisted(() => ({ onCloseRequested: vi.fn(), destroy: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => windowApi }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
beforeEach(() => {
  windowApi.onCloseRequested.mockResolvedValue(vi.fn());
  kit.setup();
  // jsdom에는 글자 위치 측정이 없어 CodeMirror의 화면 측정이 실패한다.
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
});
afterEach(kit.teardown);

const UNSAVED = '저장하지 않은 변경이 있습니다';
const unsaved = () => screen.findByRole('dialog', { name: UNSAVED });
const answer = async (name: string) =>
  fireEvent.click(within(await unsaved()).getByRole('button', { name }));
const noDialog = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
const searchBox = () => screen.getByRole('textbox', { name: '메모 검색' });

async function editFirst() {
  await kit.start();
  kit.beginEdit();
  return kit.write('쓰던 글 ');
}

it.each(['취소', '저장 안 함', '저장'])('고치는 메모를 지우면 DLG-1의 [%s]를 따른다', async (choice) => {
  const view = await editFirst();
  await kit.choose('첫', /삭제/);
  await unsaved();
  expect(kit.count('trash_note')).toBe(0);
  await answer(choice);
  await noDialog();
  if (choice === '취소') {
    await kit.flush();
    expect(kit.count('trash_note')).toBe(0);
    expect(kit.editor()).toBe(view);
    expect(view.state.doc.toString()).toBe('쓰던 글 첫 메모 본문');
    return;
  }
  await noRow('첫');
  expect(kit.inputs('trash_note')).toEqual([{ id: 10 }]);
  expect(kit.count('update_note')).toBe(choice === '저장' ? 1 : 0);
  expect(screen.getByText(EMPTY)).toBeTruthy();
});

it('저장에 실패하면 지우지 않는다', async () => {
  state.override.update_note = () => Promise.reject({ code: 'INTERNAL', message: '저장 실패', field: null });
  const view = await editFirst();
  kit.press(row('첫'), 'Delete');
  await answer('저장');
  expect((await screen.findAllByText('저장 실패')).length).toBeGreaterThan(0);
  await kit.flush();
  expect(kit.count('trash_note')).toBe(0);
  expect(view.state.doc.toString()).toBe('쓰던 글 첫 메모 본문');
});

it('저장 중인 메모의 삭제는 무시한다', async () => {
  state.override.update_note = () => new Promise(() => {});
  await editFirst();
  fireEvent.click(screen.getByRole('button', { name: /저장/ }));
  kit.press(row('첫'), 'Delete');
  await kit.flush();
  expect(kit.count('trash_note')).toBe(0);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('변경 없이 고치는 메모는 바로 지운다', async () => {
  await kit.start();
  kit.beginEdit();
  kit.press(row('첫'), 'Delete');
  await noRow('첫');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByLabelText('제목')).toBeNull();
});

// 다른 메모를 고치거나 새 메모를 쓰는 중이면 DLG-1 없이 지우고 편집기와 글은 그대로다.
it('다른 메모를 고치는 중에 지워도 편집기와 글이 남는다', async () => {
  const view = await editFirst();
  kit.press(row('둘째'), 'Delete');
  await noRow('둘째');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(kit.editor()).toBe(view);
  expect(view.state.doc.toString()).toBe('쓰던 글 첫 메모 본문');
});

it('새 메모를 쓰는 중에 지워도 글이 남는다', async () => {
  await kit.start();
  fireEvent.keyDown(window, { key: 'n', ctrlKey: true });
  fireEvent.change(await screen.findByLabelText('제목'), { target: { value: '새 제목' } });
  await kit.choose('첫', /삭제/);
  await noRow('첫');
  expect((screen.getByLabelText('제목') as HTMLInputElement).value).toBe('새 제목');
});

// TC-APP-22: 글을 쓰는 곳과 사이드바, 메뉴, 대화상자의 Delete는 메모를 지우지 않는다.
it('제목, 편집기, 검색창, 사이드바의 Delete를 무시한다', async () => {
  await kit.start();
  kit.press(searchBox(), 'Delete');
  kit.press(within(screen.getByRole('navigation', { name: '목록 선택' })).getAllByRole('button')[0], 'Delete');
  kit.press(screen.getByRole('button', { name: /새 메모/ }), 'Delete');
  kit.beginEdit();
  kit.press(screen.getByLabelText('제목'), 'Delete');
  // jsdom은 CodeMirror에 초점을 주면 글자 위치를 재지 못해 키 사건만 보낸다.
  fireEvent.keyDown(screen.getByLabelText('본문'), { key: 'Delete' });
  kit.press(document.body, 'Delete');
  await kit.flush();
  expect(kit.count('trash_note')).toBe(0);
});

it('메뉴와 대화상자에서의 Delete를 무시한다', async () => {
  await kit.start();
  const opened = await kit.menu(row('둘째'));
  kit.press(within(opened).getAllByRole('menuitem')[0], 'Delete');
  kit.press(document.body, 'Delete');
  fireEvent.keyDown(opened, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  fireEvent.click(screen.getByRole('button', { name: '분류 편집' }));
  await screen.findByRole('dialog');
  kit.press(document.body, 'Delete');
  await kit.flush();
  expect(kit.count('trash_note')).toBe(0);
});

it('휴지통 목록과 DTL-3의 Delete는 아무 일도 하지 않는다', async () => {
  await kit.startTrash();
  kit.press(row('버린'), 'Delete');
  kit.press(within(kit.detail()).getByRole('button', { name: '복원' }), 'Delete');
  act(() => (document.activeElement as HTMLElement).blur());
  kit.press(document.body, 'Delete');
  await kit.flush();
  expect(kit.count('trash_note') + kit.count('delete_note_permanently') + kit.count('empty_trash')).toBe(0);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('휴지통 목록에서 만든 새 메모는 저장 뒤 Delete로 지울 수 있다', async () => {
  await kit.startTrash();
  fireEvent.keyDown(window, { key: 'n', ctrlKey: true });
  fireEvent.change(await screen.findByLabelText('제목'), { target: { value: '새 제목' } });
  fireEvent.keyDown(window, { key: 's', ctrlKey: true });
  await screen.findByRole('button', { name: '편집' });
  kit.press(document.body, 'Delete');
  await waitFor(() => expect(kit.inputs('trash_note')).toEqual([{ id: 99 }]));
});

it.each([
  { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { metaKey: true }, { repeat: true },
  { isComposing: true },
])('조합키·반복·조합 중의 Delete(%o)를 무시한다', async (init) => {
  await kit.start();
  kit.press(row('첫'), 'Delete', init);
  kit.press(document.body, 'Delete', init);
  await kit.flush();
  expect(kit.count('trash_note')).toBe(0);
});

// 창 닫기와 겹치면 휴지통 대화상자를 닫고 DLG-1만 남긴다. 명령 중이면 아무것도 열지 않는다.
async function closeRequest() {
  const handler = windowApi.onCloseRequested.mock.calls[0][0];
  const event = { preventDefault: vi.fn() };
  await act(async () => handler(event));
  return event;
}

async function dirtyTrash() {
  await kit.startTrash();
  fireEvent.keyDown(window, { key: 'n', ctrlKey: true });
  fireEvent.change(await screen.findByLabelText('제목'), { target: { value: '쓰던 제목' } });
  fireEvent.click(within(kit.list()).getByRole('button', { name: '휴지통 비우기' }));
  return screen.findByRole('dialog', { name: '휴지통 비우기' });
}

it('창 닫기는 비우기 창을 닫고 DLG-1만 띄운다', async () => {
  await dirtyTrash();
  await closeRequest();
  await unsaved();
  await waitFor(() => expect(screen.queryByRole('dialog', { name: '휴지통 비우기' })).toBeNull());
  expect(kit.count('empty_trash')).toBe(0);
});

it('비우는 중의 창 닫기는 아무것도 열지 않는다', async () => {
  state.override.empty_trash = () => new Promise(() => {});
  const box = await dirtyTrash();
  fireEvent.click(within(box).getByRole('button', { name: '비우기' }));
  const event = await closeRequest();
  expect(event.preventDefault).toHaveBeenCalled();
  expect(screen.queryByRole('dialog', { name: UNSAVED })).toBeNull();
});

it('휴지통 대화상자가 열린 동안 Ctrl+K·N을 무시한다', async () => {
  await kit.startTrash();
  fireEvent.click(within(kit.list()).getByRole('button', { name: '휴지통 비우기' }));
  await screen.findByRole('dialog');
  fireEvent.keyDown(window, { key: 'n', ctrlKey: true });
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
  expect(screen.queryByLabelText('제목')).toBeNull();
  expect(document.activeElement).not.toBe(searchBox());
});

it('휴지통 대화상자를 열면 기다리던 검색 Enter를 취소한다', async () => {
  await kit.startTrash();
  const late = kit.deferred();
  state.override.search_notes = () => late.promise;
  act(() => searchBox().focus());
  fireEvent.change(searchBox(), { target: { value: '메모' } });
  fireEvent.keyDown(searchBox(), { key: 'Enter' });
  const reads = kit.count('get_note');
  fireEvent.click(within(kit.list()).getByRole('button', { name: '휴지통 비우기' }));
  await screen.findByRole('dialog');
  await act(async () => late.resolve({ truncated: false,
    items: [{ note: state.notes[0], matchIn: 'title', snippet: null }] }));
  await kit.flush();
  expect(kit.count('get_note')).toBe(reads);
});

// 08 · 8.7: 영구 삭제는 사이드바와 휴지통 목록만 다시 부른다.
it('영구 삭제 뒤 홈은 다시 부르지 않고 사이드바와 휴지통 목록을 부른다', async () => {
  await kit.startTrash();
  const before = { sidebar: kit.count('get_sidebar'), notes: kit.count('list_notes'), home: kit.count('get_home') };
  fireEvent.click(within(kit.detail()).getByRole('button', { name: '영구 삭제' }));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '영구 삭제' }));
  await noDialog();
  expect(kit.count('get_sidebar')).toBeGreaterThan(before.sidebar);
  expect(kit.count('list_notes')).toBeGreaterThan(before.notes);
  expect(kit.count('get_home')).toBe(before.home);
});

// 실행 취소는 화면을 옮긴 뒤에도 동작하고, 편집기를 건드리지 않는다.
it('목록을 옮기고 편집하는 중에도 실행 취소가 동작한다', async () => {
  await kit.start();
  kit.press(row('둘째'), 'Delete');
  await noRow('둘째');
  fireEvent.click(within(screen.getByRole('navigation', { name: '목록 선택' })).getByRole('button', { name: /홈/ }));
  await waitFor(() => row('첫'));
  fireEvent.click(row('첫'));
  await screen.findByRole('button', { name: '편집' });
  kit.beginEdit();
  const view = kit.write('새 글 ');
  fireEvent.click(screen.getByRole('button', { name: '실행 취소' }));
  await waitFor(() => row('둘째'));
  expect(kit.editor()).toBe(view);
  expect(view.state.doc.toString()).toBe('새 글 첫 메모 본문');
});

// 지운 메모를 상세에서 뗄 때, 변경이 없어도 다른 메모나 새 메모의 편집기는 닫지 않는다.
it.each(['다른 메모', '새 메모'])('변경 없는 %s 편집기는 삭제에도 남는다', async (target) => {
  await kit.start();
  if (target === '새 메모') {
    fireEvent.keyDown(window, { key: 'n', ctrlKey: true });
    await screen.findByLabelText('제목');
  } else kit.beginEdit();
  kit.press(row('둘째'), 'Delete');
  await noRow('둘째');
  await kit.flush();
  expect(screen.getByLabelText('제목')).toBeTruthy();
});
