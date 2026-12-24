// 목록의 ↑ ↓ Home End 이동과 「Tab으로 들어올 행은 하나」를 확인한다(06 · 6.6).
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as kit from '../trash/trashTestKit';
const { row, press, state } = kit;

const windowApi = vi.hoisted(() => ({ onCloseRequested: vi.fn(), destroy: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => windowApi }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
const scrolled: Element[] = [];
beforeEach(() => {
  windowApi.onCloseRequested.mockResolvedValue(vi.fn());
  kit.setup();
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function scrollIntoView() { scrolled.push(this); };
});
afterEach(() => {
  kit.teardown();
  delete (Element.prototype as Partial<Element>).scrollIntoView;
});

const rows = () => Array.from(kit.list().querySelectorAll<HTMLElement>('[data-note-id]'));
const stops = () => rows().filter((each) => each.tabIndex === 0);
const stop = () => {
  expect(stops()).toHaveLength(1);
  return stops()[0];
};
const focused = () => document.activeElement;

it('처음에는 열린 메모의 행이 Tab으로 들어올 하나의 행이다', async () => {
  state.noteId = 11;
  await kit.start();
  expect(stop()).toBe(row('둘째'));
});

it('열린 메모가 없으면 첫 행이 들어올 행이다', async () => {
  state.noteId = null;
  await kit.start(() => screen.findByRole('button', { name: /첫 메모/ }));
  expect(stop()).toBe(row('첫'));
});

it('↑ ↓ Home End는 초점만 옮기고 메모를 열지 않는다', async () => {
  await kit.start();
  const reads = kit.count('get_note');
  press(row('첫'), 'ArrowDown');
  expect(focused()).toBe(row('둘째'));
  expect(stop()).toBe(row('둘째'));
  press(row('둘째'), 'End');
  expect(focused()).toBe(row('셋째'));
  press(row('셋째'), 'ArrowDown');
  expect(focused()).toBe(row('셋째'));
  press(row('셋째'), 'Home');
  press(row('첫'), 'ArrowUp');
  expect(focused()).toBe(row('첫'));
  await kit.flush();
  expect(kit.count('get_note')).toBe(reads);
  expect(row('첫').getAttribute('aria-current')).toBe('true');
});

it('처리한 키는 스크롤을 막고 옮긴 행을 머리글에 가리지 않게 보이게 한다', async () => {
  await kit.start();
  act(() => row('첫').focus());
  expect(fireEvent.keyDown(row('첫'), { key: 'ArrowDown' })).toBe(false);
  expect(scrolled.at(-1)).toBe(row('둘째'));
  expect(row('둘째').className).toContain('scroll-mt-10');
});

it.each([
  ['ArrowDown', '첫'], ['Home', '첫'], ['ArrowUp', '셋째'], ['End', '셋째'],
])('목록 영역에서 %s는 %s 행으로 간다', async (key, title) => {
  await kit.start();
  press(kit.area(), key);
  expect(focused()).toBe(row(title));
});

it('목록이 다시 그려져도 마지막으로 초점이 있던 행이 들어올 행이다', async () => {
  state.override.set_favorite = () => {
    state.notes = state.notes.map((each) => (each.id === 10 ? { ...each, isFavorite: true } : each));
    return Promise.resolve();
  };
  await kit.start();
  press(row('첫'), 'ArrowDown');
  // 열린 메모(첫)가 아닌 행(둘째)에 초점을 둔 뒤, 상세의 ☆로 목록을 갱신한다.
  const star = within(kit.detail()).getByRole('button', { name: '즐겨찾기' });
  act(() => star.focus());
  fireEvent.click(star);
  await within(row('첫')).findByRole('img', { name: '즐겨찾기' });
  expect(row('첫').getAttribute('aria-current')).toBe('true');
  expect(stop()).toBe(row('둘째'));
});

it('Enter는 초점이 있는 행을 연다', async () => {
  await kit.start();
  press(row('첫'), 'ArrowDown');
  // jsdom은 Enter로 버튼을 누르지 않으므로, 버튼인지와 누르면 열리는지를 확인한다.
  expect((focused() as HTMLElement).tagName).toBe('BUTTON');
  expect(fireEvent.keyDown(focused()!, { key: 'Enter' })).toBe(true);
  fireEvent.click(focused()!);
  await waitFor(() => expect(within(kit.detail()).getByText('둘째 메모 본문')).toBeTruthy());
  expect(stop()).toBe(row('둘째'));
});

it('조합키와 우클릭 메뉴가 열린 동안의 키는 무시한다', async () => {
  await kit.start();
  for (const modifier of ['ctrlKey', 'shiftKey', 'altKey', 'metaKey']) {
    press(row('첫'), 'ArrowDown', { [modifier]: true });
    expect(focused()).toBe(row('첫'));
  }
  act(() => row('첫').focus());
  await kit.menu(row('첫'));
  fireEvent.keyDown(row('첫'), { key: 'ArrowDown' });
  expect(focused()).not.toBe(row('둘째'));
});

it('지운 뒤와 목록을 바꾼 뒤에도 들어올 행은 하나다', async () => {
  await kit.start();
  press(row('둘째'), 'Delete');
  await kit.noRow('둘째');
  await waitFor(() => expect(focused()).toBe(row('셋째')));
  expect(stop()).toBe(row('셋째'));
  fireEvent.click(within(screen.getByRole('navigation', { name: '목록 선택' })).getByRole('button', { name: /휴지통/ }));
  await within(kit.list()).findByRole('button', { name: /버린/ });
  expect(stop()).toBeTruthy();
});

it('휴지통 목록도 같은 키로 움직이고 [휴지통 비우기]는 따로 간다', async () => {
  await kit.startTrash();
  press(row('버린'), 'ArrowDown');
  expect(focused()).toBe(row('낡은'));
  expect(stop()).toBe(row('낡은'));
  const empty = within(kit.list()).getByRole('button', { name: '휴지통 비우기' });
  expect(empty.tabIndex).toBe(0);
  press(empty, 'ArrowDown');
  expect(focused()).toBe(empty);
});

it('홈에서는 두 묶음을 이어서 움직이고, 같은 메모가 있어도 행 기준이다', async () => {
  const [first, second, third] = state.notes;
  state.override.get_home = () =>
    Promise.resolve({ favorites: [first, second], frequent: [second, third], totalNotes: 3 });
  state.list = { kind: 'home' };
  await kit.start();
  await waitFor(() => expect(rows()).toHaveLength(4));
  const all = rows();
  expect(all).toHaveLength(4);
  press(all[1], 'ArrowDown');
  expect(focused()).toBe(all[2]);
  expect(stop()).toBe(all[2]);
  press(all[2], 'ArrowDown');
  expect(focused()).toBe(all[3]);
  press(all[3], 'ArrowUp');
  press(all[2], 'ArrowUp');
  expect(focused()).toBe(all[1]);
});

it('검색 결과가 바뀌어도 들어올 행은 하나이고 키로 움직인다', async () => {
  state.override.search_notes = (input) => Promise.resolve({ truncated: false,
    items: state.notes.filter((each) => each.title.includes(input.query) && each.deletedAt === null)
      .map((note) => ({ note, matchIn: 'title', snippet: null })) });
  await kit.start();
  const search = screen.getByRole('textbox', { name: '메모 검색' });
  fireEvent.change(search, { target: { value: '메모' } });
  await within(kit.list()).findByText(/검색 결과/);
  expect(stop()).toBeTruthy();
  press(row('첫'), 'End');
  expect(stop()).toBe(row('셋째'));
  fireEvent.change(search, { target: { value: '둘째' } });
  await kit.noRow('셋째');
  expect(stop()).toBe(row('둘째'));
});
