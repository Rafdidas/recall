// 키보드 초점 표시, 알림 버튼 뒤의 초점, 검색 결과의 화면 읽기 안내를 확인한다.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as kit from '../trash/trashTestKit';
import { useToasts } from '../../state/useToasts';
const { row, press, state } = kit;

const windowApi = vi.hoisted(() => ({ onCloseRequested: vi.fn(), destroy: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => windowApi }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
beforeEach(() => {
  windowApi.onCloseRequested.mockResolvedValue(vi.fn());
  kit.setup();
});
afterEach(kit.teardown);

const RING = ['focus-visible:outline-2', 'focus-visible:-outline-offset-2', 'focus-visible:outline-accent'];
const ringed = (element: Element) => RING.forEach((name) => expect(element.className).toContain(name));
const button = (name: string | RegExp) => screen.getByRole('button', { name });
/** 마우스나 키보드로 알림의 버튼에 초점을 준 뒤 누른다. */
async function pressToast(name: string) {
  const target = await screen.findByRole('button', { name });
  act(() => target.focus());
  fireEvent.click(target);
  await kit.flush();
}

it('상단바, 사이드바, 목록, 상세 머리 줄의 버튼과 칩에 키보드 초점 테두리가 있다', async () => {
  await kit.start();
  for (const name of [/새 메모/, /^홈/, '설정', '분류 편집', '즐겨찾기', '편집', '휴지통으로', '개발']) {
    ringed(within(document.body).getAllByRole('button', { name }).at(-1)!);
  }
  ringed(row('첫'));
  kit.beginEdit();
  for (const name of ['H2', '취소', /^저장/]) ringed(button(name));
});

it('휴지통 상세의 버튼에도 초점 테두리가 있다', async () => {
  await kit.startTrash();
  ringed(within(kit.detail()).getByRole('button', { name: '복원' }));
  ringed(within(kit.detail()).getByRole('button', { name: '영구 삭제' }));
});

it('알림의 [닫기]를 누르면 누르기 전의 초점으로 돌아간다', async () => {
  await kit.start();
  act(() => row('둘째').focus());
  act(() => useToasts().showError('오류 안내'));
  await pressToast('닫기');
  expect(document.activeElement).toBe(row('둘째'));
});

it('누르기 전의 요소가 사라졌으면 목록 영역으로 간다', async () => {
  await kit.start();
  press(row('첫'), 'Delete');
  await kit.noRow('첫');
  await waitFor(() => expect(document.activeElement).toBe(row('둘째')));
  act(() => row('둘째').focus());
  const undo = await screen.findByRole('button', { name: '실행 취소' });
  act(() => undo.focus());
  state.notes = state.notes.filter((each) => each.id !== 11);
  fireEvent.click(button(/^홈/));
  await kit.noRow('둘째');
  act(() => undo.focus());
  fireEvent.click(undo);
  await kit.flush();
  expect(document.activeElement).toBe(kit.area());
});

it('초점이 없던 상태에서 [실행 취소]를 누르면 목록 영역으로 간다', async () => {
  await kit.start();
  act(() => useToasts().showUndo('이동', () => {}));
  act(() => (document.activeElement as HTMLElement | null)?.blur());
  await pressToast('실행 취소');
  expect(document.activeElement).toBe(kit.area());
});

it('사용자가 다른 곳으로 옮겼으면 초점을 빼앗지 않는다', async () => {
  await kit.start();
  act(() => row('둘째').focus());
  const search = screen.getByRole('textbox', { name: '메모 검색' });
  act(() => useToasts().showUndo('이동', () => search.focus()));
  await pressToast('실행 취소');
  expect(document.activeElement).toBe(search);
});

it('검색 결과의 수와 ↑↓로 고른 제목을 보이지 않는 한 곳에서 알린다', async () => {
  state.override.search_notes = (input) => Promise.resolve({ truncated: false,
    items: state.notes.filter((each) => each.title.includes(input.query) && each.deletedAt === null)
      .map((note) => ({ note, matchIn: 'title', snippet: null })) });
  await kit.start();
  const live = () => document.querySelector<HTMLElement>('[data-search-status]')!;
  expect(live().getAttribute('aria-live')).toBe('polite');
  expect(live().className).toContain('sr-only');
  expect(live().textContent).toBe('');
  const search = screen.getByRole('textbox', { name: '메모 검색' });
  act(() => search.focus());
  fireEvent.change(search, { target: { value: '메모' } });
  await waitFor(() => expect(live().textContent).toBe('검색 결과 3건'));
  fireEvent.keyDown(search, { key: 'ArrowDown' });
  await waitFor(() => expect(live().textContent).toBe('첫 메모'));
  fireEvent.keyDown(search, { key: 'ArrowDown' });
  await waitFor(() => expect(live().textContent).toBe('둘째 메모'));
  fireEvent.change(search, { target: { value: '없는말' } });
  await waitFor(() => expect(live().textContent).toBe('검색 결과 없음'));
  fireEvent.change(search, { target: { value: '' } });
  await waitFor(() => expect(live().textContent).toBe(''));
  expect(document.querySelectorAll('[data-search-status]')).toHaveLength(1);
});
