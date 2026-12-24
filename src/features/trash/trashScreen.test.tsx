// 휴지통 목록·상세에서 복원, 영구 삭제, 비우기를 확인한다(F-14, F-15, DLG-6·7).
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
});
afterEach(kit.teardown);

const inDetail = (name: string) => within(kit.detail()).getByRole('button', { name });
const emptyButton = () => within(kit.list()).getByRole('button', { name: '휴지통 비우기' }) as HTMLButtonElement;
const dialog = () => screen.findByRole('dialog');
const press = (box: HTMLElement, name: string) => fireEvent.click(within(box).getByRole('button', { name }));
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
const message = async (text: string) => expect((await screen.findAllByText(text)).length).toBeGreaterThan(0);
const openMenuDelete = async (title: string) => {
  await kit.choose(title, '영구 삭제');
  return dialog();
};

it('휴지통 행의 메뉴는 열기, 복원, 구분선, 영구 삭제다', async () => {
  await kit.startTrash();
  const opened = await kit.menu(row('낡은'));
  const items = within(opened).getAllByRole('menuitem');
  expect(items.map((item) => item.textContent)).toEqual(['열기', '복원', '영구 삭제']);
  expect(items[2].previousElementSibling?.tagName).toBe('HR');
  expect(row('낡은').hasAttribute('data-menu-open')).toBe(true);
  fireEvent.keyDown(opened, { key: 'Escape' });
  await waitFor(() => expect(document.activeElement).toBe(row('낡은')));
  fireEvent.keyDown(row('낡은'), { key: 'F10', shiftKey: true });
  fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: '열기' }));
  await waitFor(() => expect(within(kit.detail()).getByText('낡은 메모 본문')).toBeTruthy());
});

// 복원 세 길 가운데 상세 버튼: 상세를 비우고 목록에 머문다.
it('상세의 [복원]은 복원하고 상세를 비운다', async () => {
  await kit.startTrash();
  fireEvent.click(inDetail('복원'));
  await message('복원했습니다');
  expect(kit.inputs('restore_note')).toEqual([{ id: 20 }]);
  expect(screen.getByText(EMPTY)).toBeTruthy();
  await noRow('버린');
  expect(row('낡은')).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(kit.area()));
});

it('우클릭 「복원」은 다른 메모의 상세를 유지하고 초점을 다음 행에 둔다', async () => {
  await kit.startTrash();
  await kit.choose('낡은', '복원');
  await noRow('낡은');
  expect(kit.inputs('restore_note')).toEqual([{ id: 21 }]);
  expect(within(kit.detail()).getByText('버린 메모 본문')).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(row('버린')));
});

it('복원할 메모가 없으면 알리고 상세를 비운다', async () => {
  await kit.startTrash();
  state.notes = state.notes.filter((each) => each.id !== 20);
  fireEvent.click(inDetail('복원'));
  await message('이미 삭제된 메모입니다');
  await noRow('버린');
  expect(screen.getByText(EMPTY)).toBeTruthy();
});

it.each(['상세', '메뉴'])('영구 삭제(%s)는 확인 뒤에만 보내고 조용히 닫는다', async (from) => {
  await kit.startTrash();
  if (from === '상세') fireEvent.click(inDetail('영구 삭제'));
  else await openMenuDelete('버린');
  const box = await screen.findByRole('dialog', { name: '영구 삭제' });
  expect(within(box).getByText("'버린 메모'을(를) 완전히 삭제합니다. 되돌릴 수 없습니다.")).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(within(box).getByRole('button', { name: '취소' })));
  expect(kit.count('delete_note_permanently')).toBe(0);
  const reads = kit.count('get_note');
  press(box, '영구 삭제');
  await closed();
  expect(kit.inputs('delete_note_permanently')).toEqual([{ id: 20 }]);
  expect(screen.getByText(EMPTY)).toBeTruthy();
  await noRow('버린');
  await kit.flush();
  // 지운 메모를 다시 읽지 않아 NOT_FOUND 알림이 뜨지 않는다.
  expect(kit.count('get_note')).toBe(reads);
  expect(screen.queryByText('이미 삭제된 메모입니다')).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(row('낡은')));
});

it('마지막 휴지통 메모를 지우면 초점은 목록 영역이다', async () => {
  state.notes = state.notes.filter((each) => each.id !== 21);
  await kit.startTrash();
  fireEvent.click(inDetail('영구 삭제'));
  press(await dialog(), '영구 삭제');
  await closed();
  await waitFor(() => expect(document.activeElement).toBe(kit.area()));
  expect(emptyButton().disabled).toBe(true);
});

it('취소하면 아무것도 보내지 않고 원래 행으로 돌아간다', async () => {
  await kit.startTrash();
  press(await openMenuDelete('낡은'), '취소');
  await closed();
  await waitFor(() => expect(document.activeElement).toBe(row('낡은')));
  fireEvent.click(emptyButton());
  press(await dialog(), '취소');
  await closed();
  expect(kit.count('delete_note_permanently') + kit.count('empty_trash')).toBe(0);
});

it('다른 메모를 지우면 보던 상세는 그대로다', async () => {
  await kit.startTrash();
  press(await openMenuDelete('낡은'), '영구 삭제');
  await closed();
  expect(within(kit.detail()).getByText('버린 메모 본문')).toBeTruthy();
});

it('진행 중에는 닫히지 않고 한 번만 보낸다', async () => {
  await kit.startTrash();
  const pending = kit.deferred();
  state.override.delete_note_permanently = () => pending.promise;
  const box = await openMenuDelete('버린');
  press(box, '영구 삭제');
  press(box, '영구 삭제');
  fireEvent.keyDown(window, { key: 'Escape' });
  await kit.flush();
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(kit.count('delete_note_permanently')).toBe(1);
  state.override = {};
  state.notes = state.notes.filter((each) => each.id !== 20);
  await act(async () => pending.resolve());
  await closed();
});

it.each([
  ['NOTE_NOT_IN_TRASH', '휴지통에 있는 메모만 영구 삭제할 수 있습니다', false],
  ['NOT_FOUND', '이미 삭제된 메모입니다', false],
  ['INTERNAL', '처리하지 못했습니다', true],
])('영구 삭제의 %s 오류를 처리한다', async (code, text, stays) => {
  state.override.delete_note_permanently = () => Promise.reject({ code, message: text, field: null });
  await kit.startTrash();
  const lists = kit.count('list_notes');
  const reads = kit.count('get_note');
  press(await openMenuDelete('버린'), '영구 삭제');
  await message(text);
  if (stays) {
    expect(screen.getByRole('dialog')).toBeTruthy();
    return;
  }
  await closed();
  await waitFor(() => expect(kit.count('list_notes')).toBeGreaterThan(lists));
  if (code === 'NOT_FOUND') expect(screen.getByText(EMPTY)).toBeTruthy();
  else await waitFor(() => expect(kit.count('get_note')).toBeGreaterThan(reads));
});

// DLG-7: 개수는 사이드바의 휴지통 수이며, 휴지통 보기의 상세만 비운다.
it('휴지통을 비운다', async () => {
  await kit.startTrash();
  fireEvent.click(emptyButton());
  const box = await screen.findByRole('dialog', { name: '휴지통 비우기' });
  expect(within(box).getByText('휴지통의 메모 2개를 완전히 삭제합니다. 되돌릴 수 없습니다.')).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(within(box).getByRole('button', { name: '취소' })));
  const reads = kit.count('get_note');
  const sidebar = kit.count('get_sidebar');
  press(box, '비우기');
  await closed();
  expect(kit.count('empty_trash')).toBe(1);
  expect(screen.getByText(EMPTY)).toBeTruthy();
  expect(within(kit.list()).getByText('휴지통이 비어 있습니다')).toBeTruthy();
  expect(emptyButton().disabled).toBe(true);
  await kit.flush();
  expect(kit.count('get_note')).toBe(reads);
  expect(kit.count('get_sidebar')).toBeGreaterThan(sidebar);
  await waitFor(() => expect(document.activeElement).toBe(kit.area()));
});

it('비우기가 실패하면 창을 유지하고 알린다', async () => {
  state.override.empty_trash = () => Promise.reject({ code: 'INTERNAL', message: '처리하지 못했습니다', field: null });
  await kit.startTrash();
  fireEvent.click(emptyButton());
  press(await dialog(), '비우기');
  await message('처리하지 못했습니다');
  expect(screen.getByRole('dialog')).toBeTruthy();
});

// 휴지통 목록을 보며 새 메모를 쓰는 중에 비워도 글은 남는다.
it('비워도 편집 중인 글은 그대로다', async () => {
  await kit.startTrash();
  fireEvent.keyDown(window, { key: 'n', ctrlKey: true });
  fireEvent.change(await screen.findByLabelText('제목'), { target: { value: '쓰던 제목' } });
  fireEvent.click(emptyButton());
  press(await dialog(), '비우기');
  await closed();
  expect((screen.getByLabelText('제목') as HTMLInputElement).value).toBe('쓰던 제목');
});

// 휴지통 목록을 보며 보통 메모를 보거나 고치는 중에 비워도 그 메모와 쓰던 글은 남는다.
it.each(['보는 중', '고치는 중'])('보통 메모를 %s에 비워도 상세가 그대로다', async (mode) => {
  await kit.startTrash();
  fireEvent.keyDown(window, { key: 'n', ctrlKey: true });
  fireEvent.change(await screen.findByLabelText('제목'), { target: { value: '새 제목' } });
  fireEvent.keyDown(window, { key: 's', ctrlKey: true });
  await screen.findByRole('button', { name: '편집' });
  if (mode === '고치는 중') {
    kit.beginEdit();
    fireEvent.change(screen.getByLabelText('제목'), { target: { value: '고치던 제목' } });
  }
  fireEvent.click(emptyButton());
  press(await dialog(), '비우기');
  await closed();
  await kit.flush();
  if (mode === '고치는 중') {
    expect((screen.getByLabelText('제목') as HTMLInputElement).value).toBe('고치던 제목');
  } else {
    expect(within(kit.detail()).getByRole('button', { name: '편집' })).toBeTruthy();
  }
});
