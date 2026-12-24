// 앱 전체에서 검색 결과 목록(LST-4): 머리글, 강조, 빈 상태, 실패, 스크롤을 확인한다.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../../App';
import type { SearchResultItem } from '../../api/types';
import {
  alpha, beta, box, click, found, inputs, key, list, row, search, setup, state, teardown, titleItem, type, wait,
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
const heading = () => within(list()).getByRole('heading');
const body = (before: string, match: string, after: string): SearchResultItem =>
  ({ note: alpha, matchIn: 'body', snippet: { before, match, after } });

// M-2: 검색은 목록 칸만 바꾸고, 지우면 검색 전 목록으로 돌아온다. 상세는 그대로다.
it('목록 칸만 바꾸고 돌아온다', async () => {
  await start();
  type('api');
  // 첫 결과를 기다리는 동안은 검색 전 목록이다.
  expect(row('보던 메모')).toBeTruthy();
  await wait(150);
  await wait();
  expect(heading().textContent).toBe('"api" 검색 결과 · 2');
  expect(within(row('베타 결과')).getByRole('img', { name: '즐겨찾기' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '편집' })).toBeTruthy();
  await key('Escape');
  expect(heading().textContent).toBe('개발 · 1');
});

// 다음 결과를 기다리는 동안 앞 결과와 그 검색어의 머리글을 남긴다.
it('다음 결과가 올 때까지 앞 결과를 둔다', async () => {
  await start();
  await search('api');
  let finish!: (value: unknown) => void;
  state.override.search_notes = () => new Promise((resolve) => { finish = resolve; });
  await search('apix');
  expect(heading().textContent).toBe('"api" 검색 결과 · 2');
  finish(found(titleItem(alpha)));
  await wait();
  expect(heading().textContent).toBe('"apix" 검색 결과 · 1');
});

// LST-4: 100건에서 잘리면 알리고, 긴 검색어만 말줄임한다.
it('100건까지 표시', async () => {
  state.override.search_notes = () => Promise.resolve({ items: [titleItem(alpha)], truncated: true });
  await start();
  await search('api');
  expect(heading().textContent).toBe('"api" 검색 결과 · 1 · 100건까지 표시');
  expect(within(heading()).getByText('"api"').className).toContain('truncate');
});

it('결과가 없으면 알린다', async () => {
  state.override.search_notes = () => Promise.resolve(found());
  await start();
  await search('xyz');
  expect(within(list()).getByText('"xyz"와 일치하는 메모가 없습니다').className).toContain('break-all');
});

// 13 · 13.5: 첫 조회 실패는 목록 칸에서 알리고 다시 시도한다.
it('실패와 다시 시도', async () => {
  state.override.search_notes = () => Promise.reject({ code: 'INTERNAL', message: '실패', field: null });
  await start();
  await search('api');
  expect(within(list()).getByText('검색하지 못했습니다')).toBeTruthy();
  delete state.override.search_notes;
  await click(within(list()).getByRole('button', { name: '다시 시도' }));
  await wait();
  expect(row('알파 결과')).toBeTruthy();
});

// LST-4: 일치 부분만 강조한다. 대소문자는 그대로이고 HTML로 해석하지 않으며, 긴 앞부분은 줄인다.
it('본문 한 줄을 강조한다', async () => {
  const before = `${'가'.repeat(30)}<b>굵게</b> `;
  state.override.search_notes = () => Promise.resolve(found(body(before, 'ApI', ' <i>뒤</i>')));
  await start();
  await search('api');
  const mark = list().querySelector('mark')!;
  expect(mark.textContent).toBe('ApI');
  expect(mark.className).toContain('text-accent-foreground');
  expect(mark.parentElement!.textContent).toBe(`…${before.slice(-10)}ApI <i>뒤</i>`);
  expect(list().querySelector('b, i')).toBeNull();
});

// 13 · X-5: 일치 위치를 찾지 못하면 mark 없이 앞부분을 그대로 보여 준다.
it('일치 부분이 비면 mark가 없다', async () => {
  const before = '본문 앞부분을 길게 적은 예시 문장';
  state.override.search_notes = () => Promise.resolve(found(body(before, '', '')));
  await start();
  await search('api');
  expect(list().querySelector('mark')).toBeNull();
  expect(within(list()).getByText(before)).toBeTruthy();
});

// 07 · 7.5: 검색 결과의 우클릭 메뉴는 열기와 즐겨찾기뿐이고, 바꾸면 다시 검색한다. 메뉴의 Esc는 검색을 닫지 않는다.
it('우클릭 메뉴', async () => {
  await start();
  await search('api');
  const calls = inputs('search_notes').length;
  fireEvent.contextMenu(row('알파 결과'));
  await wait();
  const menu = screen.getByRole('menu', { name: '메모 메뉴' });
  expect(within(menu).getAllByRole('menuitem').map((node) => node.textContent)).toEqual(['열기', '즐겨찾기 추가', '삭제Delete']);
  await key('Escape', {}, menu);
  await wait(500);
  expect(box().value).toBe('api');
  fireEvent.contextMenu(row('베타 결과'));
  await wait();
  await click(screen.getByRole('menuitem', { name: '즐겨찾기 해제' }));
  await wait();
  expect(inputs('set_favorite')).toEqual([{ id: beta.id, favorite: false }]);
  expect(inputs('search_notes').length).toBeGreaterThan(calls);
  expect(box().value).toBe('api');
});

// 06 · 6.6: 결과 목록에 초점이 있을 때의 Esc는 검색을 닫고 검색창으로 간다.
it('결과 목록의 Esc', async () => {
  await start();
  await search('api');
  row('알파 결과').focus();
  await key('Escape', {}, row('알파 결과'));
  expect(box().value).toBe('');
  expect(document.activeElement).toBe(box());
});

// 새 검색 결과는 맨 위부터 보여 주고, 같은 검색어를 다시 불러오면 스크롤을 둔다.
it('새 결과는 맨 위로 올린다', async () => {
  await start();
  await search('api');
  list().scrollTop = 80;
  fireEvent.contextMenu(row('베타 결과'));
  await wait();
  await click(screen.getByRole('menuitem', { name: '즐겨찾기 해제' }));
  await wait();
  expect(list().scrollTop).toBe(80);
  await search('apix');
  expect(list().scrollTop).toBe(0);
});

// 마우스로 연 메뉴는 초점이 행이나 검색창에 남는다. 그때의 Esc도 메뉴만 닫는다.
it.each(['행', '검색창'])('우클릭 메뉴가 열린 동안 %s의 Esc는 검색을 닫지 않는다', async (where) => {
  await start();
  await search('api');
  const target = where === '행' ? row('알파 결과') : box();
  target.focus();
  fireEvent.contextMenu(row('알파 결과'));
  await wait();
  await key('Escape', {}, target);
  expect(box().value).toBe('api');
});
