// 메모 링크를 눌렀을 때의 흐름(F-27)을 앱 전체에서 확인한다.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { NoteLink, ResolvedLink } from '../../api/types';
import {
  backend, beginEdit, count, deferred, detail, editor, flush, inputs, row, setup, start, startTrash, state, teardown,
} from '../trash/trashTestKit';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ onCloseRequested: async () => () => {}, destroy: async () => {} }),
}));

const BODY = '[[둘째 메모]]';
const linked = (linkState: NoteLink['state'] = 'found'): NoteLink[] => [{ start: 0, end: BODY.length,
  target: '둘째 메모', title: '둘째 메모', label: '둘째 메모', state: linkState, count: 1 }];
const item = (id: number, updatedAt: number, names: string[] = []) => ({ id, title: '둘째 메모', updatedAt,
  categories: names.length ? [{ id: 1, names }] : [] });
const resolved = (over: Partial<ResolvedLink> = {}): ResolvedLink =>
  ({ title: '둘째 메모', notes: [item(11, 1)], isSelf: false, inTrash: false, ...over });
const answer = (over: Partial<ResolvedLink> = {}) => {
  state.override.resolve_note_link = async () => resolved(over);
};

let links = linked();
beforeEach(() => {
  setup();
  links = linked();
  for (const note of state.notes) if (note.id === 10 || note.id === 20) note.body = BODY;
  state.override.get_note = async (input) => {
    const note = await backend('get_note', input) as { body: string };
    return { ...note, links: note.body === BODY ? links : [] };
  };
  answer();
});
afterEach(teardown);

const link = () => within(detail()).getByRole('link', { name: /둘째 메모/ });
const title = (name: string) => within(detail()).findByRole('heading', { name });
const titleBox = () => screen.getByRole('textbox', { name: '제목' }) as HTMLInputElement;
async function press(target = link()) {
  fireEvent.click(target);
  await flush();
}

// TC-LINK-22: 클릭과 Enter로 메모가 열리고 가운데 목록은 그대로다. 더블 클릭은 편집을 시작하지 않는다.
it('링크를 눌러 메모를 연다', async () => {
  await start();
  fireEvent.doubleClick(link());
  expect(screen.queryByRole('textbox', { name: '제목' })).toBeNull();
  await press();
  expect(await title('둘째 메모')).toBeTruthy();
  expect(inputs('resolve_note_link')).toEqual([{ target: '둘째 메모', fromId: 10 }]);
  expect(inputs('get_note')).toContainEqual({ id: 11, recordView: true });
  expect(row('첫 메모')).toBeTruthy();
  expect(row('둘째 메모').getAttribute('aria-current')).toBe('true');

  fireEvent.click(row('첫 메모'));
  await title('첫 메모');
  fireEvent.keyDown(link(), { key: 'Enter' });
  expect(await title('둘째 메모')).toBeTruthy();
});

// TC-LINK-22: 기다리는 중에 다시 눌러도 한 번만 보낸다. 끝난 뒤에는 다시 보낸다.
it('진행 중에는 한 번만 보낸다', async () => {
  const wait = deferred();
  state.override.resolve_note_link = () => wait.promise;
  await start();
  await press();
  await press();
  expect(count('resolve_note_link')).toBe(1);
  await act(async () => wait.resolve(resolved({ notes: [], inTrash: true })));
  await press();
  expect(count('resolve_note_link')).toBe(2);
});

// TC-LINK-25: 기다리는 동안 다른 메모를 고르거나 편집을 시작하면 늦게 온 결과를 버린다.
it('늦게 온 결과를 버린다', async () => {
  const first = deferred();
  state.override.resolve_note_link = () => first.promise;
  await start();
  await press();
  fireEvent.click(row('셋째 메모'));
  await title('셋째 메모');
  await act(async () => first.resolve(resolved()));
  await flush();
  expect(await title('셋째 메모')).toBeTruthy();

  fireEvent.click(row('첫 메모'));
  await title('첫 메모');
  const second = deferred();
  state.override.resolve_note_link = () => second.promise;
  await press();
  beginEdit();
  await act(async () => second.resolve(resolved()));
  await flush();
  expect(titleBox().value).toBe('첫 메모');
  expect(inputs('get_note').some((input) => input.id === 11)).toBe(false);
});

// TC-LINK-23: 여러 개면 DLG-15에서 고른다. 취소하면 그대로이고, 열려 있는 동안 단축키를 막는다.
it('같은 제목이 여러 개면 골라서 연다', async () => {
  answer({ notes: [item(12, 2, ['개발', 'DB']), item(11, 1)] });
  await start();
  await press();
  const dialog = await screen.findByRole('dialog', { name: '어느 메모를 열까요?' });
  expect(within(dialog).getByText("제목이 '둘째 메모'인 메모가 2개 있습니다.")).toBeTruthy();
  const choices = Array.from(dialog.querySelectorAll<HTMLElement>('[data-choice]'));
  expect(choices.map((each) => each.firstChild?.textContent)).toEqual(['개발 › DB', '미분류']);
  await waitFor(() => expect(document.activeElement).toBe(choices[0]));
  fireEvent.keyDown(choices[0], { key: 'ArrowDown' });
  expect(document.activeElement).toBe(choices[1]);
  fireEvent.keyDown(choices[1], { key: 'Home' });
  expect(document.activeElement).toBe(choices[0]);
  fireEvent.keyDown(window, { key: 'n', code: 'KeyN', ctrlKey: true });
  expect(screen.queryByRole('textbox', { name: '제목' })).toBeNull();
  fireEvent.click(within(dialog).getByRole('button', { name: '취소' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(await title('첫 메모')).toBeTruthy();

  await press();
  const again = await screen.findByRole('dialog', { name: '어느 메모를 열까요?' });
  fireEvent.click(again.querySelectorAll('[data-choice]')[1]);
  expect(await title('둘째 메모')).toBeTruthy();
});

// TC-LINK-23: 휴지통이면 알림, 자기 자신이면 맨 위로, 실패하면 오류 문구를 알린다.
it('휴지통, 자기 자신, 실패를 처리한다', async () => {
  answer({ notes: [], inTrash: true });
  await start();
  await press();
  expect((await screen.findAllByText('휴지통에 있는 메모입니다')).length).toBeGreaterThan(0);
  expect(await title('첫 메모')).toBeTruthy();

  answer({ notes: [], isSelf: true, inTrash: true });
  detail().scrollTop = 200;
  await press();
  expect(detail().scrollTop).toBe(0);

  state.override.resolve_note_link = () => Promise.reject({ code: 'INTERNAL', message: '찾지 못했습니다', field: null });
  await press();
  expect((await screen.findAllByText('찾지 못했습니다')).length).toBeGreaterThan(0);
  expect(await title('첫 메모')).toBeTruthy();
});

// TC-LINK-24: 빈 링크는 보던 분류에 제목이 채워진 새 메모를 연다. 바로 취소하면 묻지 않는다.
it('제목이 채워진 새 메모를 연다', async () => {
  links = linked('missing');
  answer({ notes: [] });
  await start();
  await press();
  expect(titleBox().value).toBe('둘째 메모');
  await waitFor(() => expect(document.activeElement).toBe(editor().contentDOM));
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByRole('textbox', { name: '제목' })).toBeNull();
  expect(count('create_note')).toBe(0);

  fireEvent.click(row('첫 메모'));
  await title('첫 메모');
  await press();
  fireEvent.click(screen.getByRole('button', { name: /저장/ }));
  await flush();
  expect(inputs('create_note')).toEqual([{ title: '둘째 메모', body: '', categoryId: 1, newSecrets: [] }]);
});

// TC-LINK-25: 화면에 그린 상태가 아니라 누른 순간의 결과대로 한다.
it('누른 순간의 결과로 판단한다', async () => {
  answer({ notes: [] });
  await start();
  await press();
  expect(titleBox().value).toBe('둘째 메모');
  fireEvent.click(screen.getByRole('button', { name: '취소' }));

  links = linked('missing');
  answer();
  fireEvent.click(row('셋째 메모'));
  await title('셋째 메모');
  fireEvent.click(row('첫 메모'));
  await title('첫 메모');
  await press();
  expect(await title('둘째 메모')).toBeTruthy();
  expect(screen.queryByRole('textbox', { name: '제목' })).toBeNull();
});

// DTL-3, F-27: 휴지통 보기의 링크도 똑같이 동작한다.
it('휴지통 보기의 링크로 메모를 연다', async () => {
  await startTrash();
  await press(await waitFor(link));
  expect(await title('둘째 메모')).toBeTruthy();
  expect(inputs('resolve_note_link')).toEqual([{ target: '둘째 메모', fromId: 20 }]);
});

// F-27: 기다리는 사이 대화상자가 열리면 결과를 버린다.
it('대화상자가 열리면 결과를 버린다', async () => {
  const wait = deferred();
  state.override.resolve_note_link = () => wait.promise;
  await start();
  await press();
  fireEvent.click(screen.getByRole('button', { name: /설정/ }));
  await screen.findByRole('dialog');
  await act(async () => wait.resolve(resolved()));
  await flush();
  expect(inputs('get_note').some((input) => input.id === 11)).toBe(false);
});
