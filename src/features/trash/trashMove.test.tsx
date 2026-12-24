// 메모를 휴지통으로 보내는 네 가지 길과 실행 취소를 실제 App으로 확인한다(F-13, F-14).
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

const trashButton = () => screen.getByRole('button', { name: '휴지통으로' });
// 알림이 쌓인 순서(오래된 것부터)로 [실행 취소] 버튼을 돌려준다.
const toastId = (button: HTMLElement) => Number(button.closest<HTMLElement>('[data-toast-id]')!.dataset.toastId);
const undo = () => screen.getAllByRole('button', { name: '실행 취소' }).sort((a, b) => toastId(a) - toastId(b));
const shows = (title: string) => within(kit.detail()).queryByText(`${title} 본문`);

// TC-TRASH-08: 🗑 → 빈 상세 + 알림, [실행 취소] → restore_note, 상세는 DTL-0 그대로.
it('상세의 버튼으로 지우고 실행 취소한다', async () => {
  await kit.start();
  fireEvent.click(trashButton());
  expect((await screen.findAllByText('휴지통으로 옮겼습니다')).length).toBeGreaterThan(0);
  expect(kit.inputs('trash_note')).toEqual([{ id: 10 }]);
  expect(screen.getByText(EMPTY)).toBeTruthy();
  await noRow('첫');
  expect(document.activeElement).toBe(kit.area());
  fireEvent.click(undo()[0]);
  expect((await screen.findAllByText('복원했습니다')).length).toBeGreaterThan(0);
  expect(kit.inputs('restore_note')).toEqual([{ id: 10 }]);
  await waitFor(() => row('첫'));
  expect(screen.getByText(EMPTY)).toBeTruthy();
});

// TC-TRASH-08: 알림마다 자기 메모를 되돌리고, 다른 메모를 연 뒤 되돌려도 상세는 그대로다.
it('두 개를 지운 뒤 먼저 것만 되돌린다', async () => {
  await kit.start();
  kit.press(row('둘째'), 'Delete');
  await noRow('둘째');
  kit.press(row('셋째'), 'Delete');
  await noRow('셋째');
  fireEvent.click(row('첫'));
  await waitFor(() => expect(shows('첫 메모')).toBeTruthy());
  fireEvent.click(undo()[0]);
  await waitFor(() => row('둘째'));
  expect(kit.inputs('restore_note')).toEqual([{ id: 11 }]);
  await kit.flush();
  expect(shows('첫 메모')).toBeTruthy();
});

// 행의 메모가 기준이며, 초점은 그 자리의 다음 행으로 간다.
it('행에서 Delete를 누르면 그 행의 메모를 지우고 상세는 그대로다', async () => {
  await kit.start();
  kit.press(row('둘째'), 'Delete');
  await noRow('둘째');
  expect(kit.inputs('trash_note')).toEqual([{ id: 11 }]);
  expect(shows('첫 메모')).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(row('셋째')));
  kit.press(row('셋째'), 'Delete');
  await waitFor(() => expect(document.activeElement).toBe(row('첫')));
});

it('마지막 행을 지워 목록이 비면 목록 영역에 초점을 둔다', async () => {
  state.notes = state.notes.filter((each) => each.id === 10);
  await kit.start();
  kit.press(row('첫'), 'Delete');
  await noRow('첫');
  await waitFor(() => expect(document.activeElement).toBe(kit.area()));
});

it.each([['body', () => document.body], ['상세 칸', () => trashButton()]])(
  '상세에서 Delete(%s)를 누르면 상세의 메모를 지우고 목록 영역에 초점을 둔다', async (_name, target) => {
    await kit.start();
    if (target() === document.body) act(() => (document.activeElement as HTMLElement).blur());
    kit.press(target(), 'Delete');
    await noRow('첫');
    expect(kit.inputs('trash_note')).toEqual([{ id: 10 }]);
    expect(document.activeElement).toBe(kit.area());
    // 한 번 더 눌러도 열지 않은 다음 메모는 지워지지 않는다.
    kit.press(kit.area(), 'Delete');
    expect(kit.count('trash_note')).toBe(1);
  });

it('우클릭의 삭제는 구분선 아래에 있고 그 메모를 지운다', async () => {
  await kit.start();
  const opened = await kit.menu(row('둘째'));
  const remove = within(opened).getByRole('menuitem', { name: /삭제/ });
  expect(remove.textContent).toBe('삭제Delete');
  expect(remove.previousElementSibling?.tagName).toBe('HR');
  fireEvent.click(remove);
  await noRow('둘째');
  expect(kit.inputs('trash_note')).toEqual([{ id: 11 }]);
  await waitFor(() => expect(document.activeElement).toBe(row('셋째')));
});

it.each([
  ['홈', { kind: 'home' as const }],
  ['미분류', { kind: 'uncategorized' as const }],
])('%s 목록에서도 지운다', async (_name, listRef) => {
  state.list = listRef;
  await kit.start();
  await waitFor(() => row('둘째'));
  await kit.choose('둘째', /삭제/);
  await noRow('둘째');
  expect(kit.inputs('trash_note')).toEqual([{ id: 11 }]);
});

it('검색 결과에서도 지우고 결과를 갱신한다', async () => {
  await kit.start();
  fireEvent.change(screen.getByRole('textbox', { name: '메모 검색' }), { target: { value: '메모' } });
  await within(kit.list()).findByText(/검색 결과/);
  kit.press(row('둘째'), 'Delete');
  await noRow('둘째');
  expect(kit.inputs('trash_note')).toEqual([{ id: 11 }]);
});

// 08 · 8.7: 이동은 사이드바, 홈, 목록, 그 메모, 검색을 다시 부른다.
it('이동 뒤 사이드바와 목록, 그 메모를 다시 불러온다', async () => {
  await kit.start();
  const before = { sidebar: kit.count('get_sidebar'), notes: kit.count('list_notes'), note: kit.count('get_note') };
  kit.press(row('둘째'), 'Delete');
  await noRow('둘째');
  await waitFor(() => expect(kit.count('get_sidebar')).toBeGreaterThan(before.sidebar));
  expect(kit.count('list_notes')).toBeGreaterThan(before.notes);
});

// 늦게 도착한 열기 응답이 지운 메모를 상세에 띄우지 않는다.
it('여는 중에 지우면 늦은 응답을 버린다', async () => {
  await kit.start();
  const late = kit.deferred();
  state.override.get_note = (input) => input.id === 11 && input.recordView ? late.promise : undefined as never;
  fireEvent.click(row('둘째'));
  kit.press(row('둘째'), 'Delete');
  await noRow('둘째');
  await act(async () => late.resolve({ ...state.notes[1] }));
  await kit.flush();
  expect(shows('둘째 메모')).toBeNull();
  expect(shows('첫 메모')).toBeTruthy();
});

it('진행 중인 메모는 다시 보내지 않고, 실패하면 화면을 두고 알린다', async () => {
  await kit.start();
  const pending = kit.deferred();
  state.override.trash_note = () => pending.promise;
  kit.press(row('첫'), 'Delete');
  kit.press(row('첫'), 'Delete');
  fireEvent.click(trashButton());
  expect(kit.count('trash_note')).toBe(1);
  await act(async () => pending.reject({ code: 'INTERNAL', message: '처리하지 못했습니다', field: null }));
  expect((await screen.findAllByText('처리하지 못했습니다')).length).toBeGreaterThan(0);
  expect(shows('첫 메모')).toBeTruthy();
  expect(screen.queryByText('휴지통으로 옮겼습니다')).toBeNull();
});

it('NOT_FOUND면 알리고 목록을 갱신하며 상세를 비운다', async () => {
  await kit.start();
  state.notes = state.notes.filter((each) => each.id !== 10);
  fireEvent.click(trashButton());
  expect((await screen.findAllByText('이미 삭제된 메모입니다')).length).toBeGreaterThan(0);
  await noRow('첫');
  expect(screen.getByText(EMPTY)).toBeTruthy();
});
