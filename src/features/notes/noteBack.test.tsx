// 뒤로 가기, 가리키는 메모, 다시 읽기(F-28, F-30)를 앱 전체에서 확인한다.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Backlink, NoteLink } from '../../api/types';
import {
  backend, beginEdit, choose, count, deferred, detail, editor, flush, inputs, list, row, setup, start, startTrash,
  state, teardown, write,
} from '../trash/trashTestKit';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ onCloseRequested: async () => () => {}, destroy: async () => {} }),
}));

const find = (title: string) => state.notes.find((each) => each.title === title);
// 시험용: 본문 전체가 [[제목]] 하나인 메모에 지금 상태의 링크를 붙인다.
function linksOf(body: string): NoteLink[] {
  const title = /^\[\[(.*)\]\]$/.exec(body)?.[1];
  if (title === undefined) return [];
  const note = find(title);
  const linkState = !note ? 'missing' : note.deletedAt !== null ? 'trashed' : 'found';
  return [{ start: 0, end: body.length, target: title, title, label: title, state: linkState, count: 1 }];
}
let backlinks: Record<number, Backlink[]> = {};

beforeEach(() => {
  setup();
  backlinks = {};
  find('첫 메모')!.body = '[[둘째 메모]]';
  find('둘째 메모')!.body = '[[셋째 메모]]';
  find('셋째 메모')!.body = '[[새로 쓸 메모]]';
  state.override.get_note = async (input) => {
    const note = await backend('get_note', input) as { body: string };
    return { ...note, links: linksOf(note.body) };
  };
  state.override.resolve_note_link = async ({ target }) => {
    const note = find(target);
    return { title: target, isSelf: false, inTrash: false,
      notes: note && note.deletedAt === null ? [{ id: note.id, title: target, categories: [], updatedAt: 1 }] : [] };
  };
  state.override.list_backlinks = async ({ id }) => backlinks[id] ?? [];
});
afterEach(() => { teardown(); vi.restoreAllMocks(); });

const title = (name: string) => within(detail()).findByRole('heading', { name, level: 1 });
const backButton = () => screen.queryByRole('button', { name: '이전 메모' });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
async function click(target: Element) {
  fireEvent.click(target);
  await flush();
}
const follow = () => click(within(detail()).getByRole('link'));
async function altLeft(target: Element = detail()) {
  const notPrevented = fireEvent.keyDown(target, { key: 'ArrowLeft', altKey: true });
  await flush();
  return notPrevented;
}
/** 첫 메모 → 둘째 메모 → 셋째 메모로 링크를 따라간다. */
async function followTwice() {
  await start();
  await follow();
  await title('둘째 메모');
  await follow();
  await title('셋째 메모');
}

// TC-LINK-26: 두 번 따라간 뒤 [←]와 Alt+←로 두 번 돌아오면 버튼이 사라진다. 연 뒤에는 상세 칸에 초점이 있다.
it('따라온 길을 뒤로 돌아간다', async () => {
  await start();
  expect(backButton()).toBeNull();
  await follow();
  await title('둘째 메모');
  await waitFor(() => expect(document.activeElement).toBe(detail()));
  expect(detail().getAttribute('tabindex')).toBe('-1');
  await follow();
  await title('셋째 메모');
  await click(button('이전 메모'));
  await title('둘째 메모');
  expect(inputs('get_note')).toContainEqual({ id: 11, recordView: true });
  await waitFor(() => expect(document.activeElement).toBe(detail()));
  expect(await altLeft()).toBe(false);
  await title('첫 메모');
  expect(backButton()).toBeNull();
  // 돌아갈 곳이 없어도 WebView의 뒤로 가기는 막는다.
  expect(await altLeft()).toBe(false);
  await title('첫 메모');
});

// TC-LINK-26: 그 사이 지워지거나 휴지통에 간 메모는 건너뛴다. 돌아갈 곳이 없으면 버튼만 사라진다.
it('지워진 메모는 건너뛴다', async () => {
  await followTwice();
  state.notes = state.notes.filter((each) => each.id !== 11);
  await click(button('이전 메모'));
  await title('첫 메모');
  expect(backButton()).toBeNull();
});

it('휴지통의 메모만 남으면 지금 메모에 머문다', async () => {
  await followTwice();
  find('첫 메모')!.deletedAt = 1;
  find('둘째 메모')!.deletedAt = 1;
  await click(button('이전 메모'));
  await title('셋째 메모');
  expect(backButton()).toBeNull();
});

// TC-LINK-26: 다른 오류면 알리고 기억은 그대로 둔다. 확인 중에 다시 눌러도 한 번만 한다.
it('확인에 실패하면 기억을 두고, 진행 중에는 한 번만 한다', async () => {
  await followTwice();
  const read = state.override.get_note;
  const wait = deferred();
  state.override.get_note = () => wait.promise;
  const before = count('get_note');
  await click(button('이전 메모'));
  await click(button('이전 메모'));
  expect(count('get_note')).toBe(before + 1);
  await act(async () => wait.reject({ code: 'INTERNAL', message: '읽지 못했습니다', field: null }));
  expect((await screen.findAllByText('읽지 못했습니다')).length).toBeGreaterThan(0);
  state.override.get_note = read;
  await click(button('이전 메모'));
  await title('둘째 메모');
});

// TC-LINK-26: 목록에서 고르거나, 다른 목록이나 새 메모를 시작하면 기억을 지운다.
it('목록에서 열거나 새 메모를 시작하면 비운다', async () => {
  await followTwice();
  await click(row('첫 메모'));
  await title('첫 메모');
  expect(backButton()).toBeNull();

  await follow();
  await title('둘째 메모');
  fireEvent.keyDown(window, { key: 'n', code: 'KeyN', ctrlKey: true });
  await flush();
  fireEvent.change(screen.getByRole('textbox', { name: '제목' }), { target: { value: '따로 만든 메모' } });
  await click(button(/저장/));
  await title('따로 만든 메모');
  expect(backButton()).toBeNull();
});

// TC-LINK-26: 저장 확인에서 취소해 옮기지 않았으면 비우지 않는다.
it('저장 확인을 취소하면 기억을 둔다', async () => {
  await followTwice();
  beginEdit();
  write('고침 ');
  await click(row('첫 메모'));
  await click(within(screen.getByRole('dialog')).getByRole('button', { name: '취소' }));
  await click(within(detail()).getByRole('button', { name: '취소' }));
  await click(screen.getByRole('button', { name: '저장 안 함' }));
  await title('셋째 메모');
  expect(backButton()).not.toBeNull();
});

// TC-LINK-26: 편집 모드, 입력 칸, 대화상자에서는 Alt+←로 옮기지 않는다.
it('편집, 입력 칸, 대화상자에서는 Alt+←를 무시한다', async () => {
  await followTwice();
  expect(await altLeft(screen.getByRole('textbox', { name: '메모 검색' }))).toBe(false);
  await title('셋째 메모');

  await click(button(/설정/));
  expect(await altLeft(screen.getByRole('dialog'))).toBe(false);
  fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await title('셋째 메모');

  beginEdit();
  // 편집기의 커서 이동에 쓰도록 막지 않는다.
  expect(await altLeft(screen.getByRole('textbox', { name: '제목' }))).toBe(true);
  expect(screen.getByRole('textbox', { name: '제목' })).toBeTruthy();
});

// TC-LINK-24: 빈 링크의 새 메모를 [취소]하면 떠난 메모로 돌아간다. 고친 것은 [저장 안 함]이면 돌아간다.
it.each([false, true])('새 메모를 취소하면 돌아온다 (고침: %s)', async (dirty) => {
  await followTwice();
  await follow();
  expect(editor().state.doc.toString()).toBe('');
  if (dirty) write('쓰다 만 글');
  await click(within(detail()).getByRole('button', { name: '취소' }));
  if (dirty) await click(button('저장 안 함'));
  await title('셋째 메모');
  // 셋째 메모 앞의 길은 그대로다.
  await click(button('이전 메모'));
  await title('둘째 메모');
});

// TC-LINK-24: DLG-1에서 [저장]하면 저장한 메모를 보이고, [←]로 돌아가면 링크가 이어져 있다.
it.each(['저장 확인', '저장 버튼'])('새 메모를 저장한다 (%s)', async (way) => {
  await followTwice();
  await follow();
  write('새 글');
  if (way === '저장 확인') {
    await click(within(detail()).getByRole('button', { name: '취소' }));
    await click(within(screen.getByRole('dialog')).getByRole('button', { name: /^저장$/ }));
  } else await click(button(/저장/));
  await title('새로 쓸 메모');
  await click(button('이전 메모'));
  await title('셋째 메모');
  expect(within(detail()).getByRole('link').getAttribute('data-state')).toBe('found');
});

// TC-LINK-24: 새 메모를 쓰다가 목록에서 다른 메모를 열면 돌아가지 않는다. 보통 새 메모의 [취소]도 지금과 같다.
it('옮겨 간 새 메모와 보통 새 메모는 돌아가지 않는다', async () => {
  await followTwice();
  await follow();
  write('새 글');
  await click(row('둘째 메모'));
  await click(button('저장 안 함'));
  await title('둘째 메모');
  expect(backButton()).toBeNull();

  await click(button(/^새 메모/));
  await click(within(detail()).getByRole('button', { name: '취소' }));
  expect(within(detail()).queryByRole('heading', { level: 1 })).toBeNull();
});

// F-27: 기다리는 동안 검색창으로 옮겼으면 초점을 빼앗지 않는다.
it('옮겨 간 초점은 빼앗지 않는다', async () => {
  await start();
  const wait = deferred();
  const read = state.override.get_note;
  state.override.get_note = async (input) => { await wait.promise; return read(input); };
  await follow();
  const box = screen.getByRole('textbox', { name: '메모 검색' });
  act(() => box.focus());
  await act(async () => wait.resolve());
  await title('둘째 메모');
  await flush();
  expect(document.activeElement).toBe(box);
});

// TC-LINK-27: 20개와 [모두 보기], 다른 메모를 열면 다시 20개다. 누르면 열고 [←]로 돌아온다.
it('가리키는 메모를 보여 주고 연다', async () => {
  const items = Array.from({ length: 25 }, (_, index) =>
    ({ id: index === 0 ? 12 : 100 + index, title: `가리킴 ${index}`, line: `줄 ${index}` }));
  backlinks = { 10: items, 11: items };
  await start();
  const area = await screen.findByRole('region', { name: '이 메모를 가리키는 메모' });
  expect(within(area).getByRole('heading').textContent).toBe('이 메모를 가리키는 메모 25');
  const rows = () => within(screen.getByRole('region', { name: '이 메모를 가리키는 메모' }))
    .getAllByRole('button', { name: /가리킴/ });
  expect(rows()).toHaveLength(20);
  fireEvent.doubleClick(within(area).getByText('줄 1'));
  expect(screen.queryByRole('textbox', { name: '제목' })).toBeNull();
  await click(within(area).getByRole('button', { name: '모두 보기' }));
  expect(rows()).toHaveLength(25);

  await follow();
  await title('둘째 메모');
  await waitFor(() => expect(rows()).toHaveLength(20));
  await click(rows()[0]);
  await title('셋째 메모');
  await waitFor(() => expect(document.activeElement).toBe(detail()));
  // 없으면 구분선까지 숨긴다.
  expect(screen.queryByRole('region', { name: '이 메모를 가리키는 메모' })).toBeNull();
  await click(button('이전 메모'));
  await title('둘째 메모');
});

// TC-LINK-27: 실패하면 [다시 시도]를 보이고 본문은 그대로다.
it('가리키는 메모를 불러오지 못해도 본문은 보인다', async () => {
  state.override.list_backlinks = () => Promise.reject({ code: 'INTERNAL', message: '실패', field: null });
  await start();
  expect(await screen.findByText('불러오지 못했습니다')).toBeTruthy();
  expect(within(detail()).getByRole('link')).toBeTruthy();
  state.override.list_backlinks = async () => [{ id: 11, title: '가리킴', line: '줄' }];
  await click(button('다시 시도'));
  expect(await screen.findByRole('button', { name: /가리킴/ })).toBeTruthy();
});

// TC-LINK-28: 휴지통 보기에는 [←]와 가리키는 메모가 없고 링크는 동작한다.
it('휴지통 보기에는 [←]와 가리키는 메모가 없다', async () => {
  find('버린 메모')!.body = '[[둘째 메모]]';
  await startTrash();
  expect(backButton()).toBeNull();
  expect(count('list_backlinks')).toBe(0);
  await follow();
  await title('둘째 메모');
  // 휴지통 보기에서 떠난 것은 쌓지 않는다.
  expect(backButton()).toBeNull();
});

const spyKeys = () => {
  const spy = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
  return () => {
    const keys = spy.mock.calls.map(([filter]) => JSON.stringify(filter?.queryKey));
    spy.mockClear();
    return keys;
  };
};
const reread = expect.arrayContaining(['["note"]', '["backlinks"]']);

// TC-LINK-34: 저장, 휴지통 이동, 복원 뒤에 메모 전체와 가리키는 메모를 다시 읽는다.
it('저장, 휴지통, 복원 뒤에 링크 상태가 새로 보인다', async () => {
  const keys = spyKeys();
  await start();
  const linkState = () => within(detail()).getByRole('link').getAttribute('data-state');
  expect(linkState()).toBe('found');
  await choose('둘째 메모', /삭제/);
  await flush();
  expect(keys()).toEqual(reread);
  await waitFor(() => expect(linkState()).toBe('trashed'));
  await click(button('실행 취소'));
  expect(keys()).toEqual(reread);
  await waitFor(() => expect(linkState()).toBe('found'));

  beginEdit();
  write('고침 ');
  await click(button(/저장/));
  expect(keys()).toEqual(reread);
});

// TC-LINK-34: 영구 삭제와 비우기 뒤에도 다시 읽고, 지운 메모를 다시 읽어 알림이 뜨지 않는다.
it('영구 삭제와 비우기 뒤에 다시 읽는다', async () => {
  const keys = spyKeys();
  await startTrash();
  await click(within(detail()).getByRole('button', { name: '영구 삭제' }));
  keys();
  await click(within(screen.getByRole('dialog')).getByRole('button', { name: '영구 삭제' }));
  expect(keys()).toEqual(reread);
  expect(screen.queryByText('이미 삭제된 메모입니다')).toBeNull();

  await click(within(list()).getByRole('button', { name: '휴지통 비우기' }));
  keys();
  await click(within(screen.getByRole('dialog')).getByRole('button', { name: '비우기' }));
  expect(keys()).toEqual(reread);
});

/** 브라우저의 순서대로 두 번째 클릭과 더블 클릭을 보낸다. */
function secondClick(target: Element) {
  fireEvent.click(target, { detail: 2 });
  fireEvent.doubleClick(target);
}
const body = (text: string) => within(detail()).getByText(text);

// F-27: 가리키는 메모나 링크를 두 번 눌러 메모가 바뀌면, 두 번째 클릭이 새 본문에 떨어져도 편집하지 않는다.
it.each(['가리키는 메모', '본문 링크'])('옮겨 간 메모는 더블 클릭으로 편집하지 않는다 (%s)', async (from) => {
  find('첫 메모')!.body = '첫 본문';
  find('둘째 메모')!.body = '둘째 본문';
  backlinks = { 10: [{ id: 11, title: '가리킴', line: '줄' }] };
  if (from === '본문 링크') find('첫 메모')!.body = '[[둘째 메모]]';
  await start();
  // 앞서 옮겨 갈 메모의 본문을 한 번 눌렀던 기록이 남아 있어도 편집하지 않는다.
  await click(row('둘째 메모'));
  await title('둘째 메모');
  fireEvent.click(body('둘째 본문'), { detail: 1 });
  await click(row('첫 메모'));
  await title('첫 메모');

  const target = from === '본문 링크' ? within(detail()).getByRole('link')
    : await screen.findByRole('button', { name: /가리킴/ });
  fireEvent.click(target, { detail: 1 });
  await flush();
  await title('둘째 메모');
  secondClick(body('둘째 본문'));
  expect(screen.queryByRole('textbox', { name: '제목' })).toBeNull();

  // 같은 메모의 본문에서 두 번 누르면 편집한다.
  fireEvent.click(body('둘째 본문'), { detail: 1 });
  secondClick(body('둘째 본문'));
  expect(screen.getByRole('textbox', { name: '제목' })).toBeTruthy();
});

// TC-LINK-26: 자기 자신을 가리키면 쌓지 않는다. Rust는 자신을 빼지만, 목록에 섞여 와도 [←]가 생기지 않아야 한다.
it('자기 자신을 가리키는 링크는 [←]를 만들지 않는다', async () => {
  find('첫 메모')!.body = '[[첫 메모]]';
  await start();
  state.override.resolve_note_link = async () => ({ title: '첫 메모', notes: [], isSelf: true, inTrash: false });
  await follow();
  expect(backButton()).toBeNull();
  state.override.resolve_note_link = async () => ({ title: '첫 메모', isSelf: true, inTrash: false,
    notes: [{ id: 10, title: '첫 메모', categories: [], updatedAt: 1 }] });
  await follow();
  await title('첫 메모');
  expect(backButton()).toBeNull();
});
