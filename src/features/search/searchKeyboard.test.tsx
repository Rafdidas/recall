// 앱 전체에서 검색창의 ↑↓와 Enter, 결과를 기다리는 Enter를 확인한다(06 · 6.6, TC-SRCH-13).
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../../App';
import {
  alpha, beta, box, click, current, found, inputs, key, opened, row, search, setup, state, teardown, titleItem,
  type, wait,
} from './searchTestKit';

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ onCloseRequested: async () => () => {}, destroy: async () => {} }),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const scrolled = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  setup();
  Element.prototype.scrollIntoView = scrolled;
});
afterEach(teardown);

async function start() {
  render(<App />);
  await wait(10);
}
const marked = () => Array.from(current()).map((node) => node.textContent);

/** 검색 응답을 테스트가 원하는 때에 끝낸다. */
function hold() {
  const pending: { query: string; finish(value: unknown): void; fail(): void }[] = [];
  state.override.search_notes = (input) => new Promise((resolve, reject) => {
    pending.push({
      query: input.query,
      finish: resolve,
      fail: () => reject({ code: 'INTERNAL', message: '실패', field: null }),
    });
  });
  return pending;
}
const both = found(titleItem(alpha), titleItem(beta));

// 처음 ↓는 첫 항목이고 끝에서 멈춘다. 처음 상태의 ↑는 아무것도 하지 않는다. 표시는 하나뿐이다.
it('↑↓ 경계', async () => {
  state.list = { kind: 'uncategorized' };
  await start();
  await search('api');
  expect(await key('ArrowUp')).toBe(false);
  expect(marked()).toEqual([]);
  expect(await key('ArrowDown')).toBe(false);
  expect(marked()[0]).toContain('알파');
  await key('ArrowDown');
  await key('ArrowDown');
  expect(marked()).toHaveLength(1);
  expect(marked()[0]).toContain('베타');
  expect(scrolled).toHaveBeenCalledWith({ block: 'nearest' });
  await key('ArrowUp');
  await key('ArrowUp');
  expect(marked()[0]).toContain('알파');
  await key('ArrowDown', { isComposing: true });
  expect(marked()[0]).toContain('알파');
});

// 상세의 메모가 결과에 있어도, 고른 것이 있으면 표시는 고른 항목 하나에만 있다.
it('표시는 하나뿐이다', async () => {
  await start();
  await search('api');
  await click(row('알파 결과'));
  expect(marked()).toHaveLength(1);
  await key('ArrowDown');
  await key('ArrowDown');
  expect(marked()).toHaveLength(1);
  expect(marked()[0]).toContain('베타');
});

// 검색어를 고치거나 검색창을 떠나면 고른 것이 없어진다.
it('고른 항목을 잊는다', async () => {
  await start();
  await search('api');
  await key('ArrowDown');
  await search('apix');
  expect(marked()).toEqual([]);
  await key('ArrowDown');
  fireEvent.blur(box());
  await wait();
  expect(marked()).toEqual([]);
});

// Enter는 고른 항목, 없으면 첫 항목을 연다. 초점이 남아 다음 결과를 이어 열 수 있다.
it('Enter로 이어서 연다', async () => {
  await start();
  await search('api');
  await key('Enter');
  expect(opened()).toEqual([21]);
  expect(document.activeElement).toBe(box());
  await key('ArrowDown');
  await key('ArrowDown');
  await key('Enter');
  expect(opened()).toEqual([21, 22]);
  expect(box().value).toBe('api');
  expect(screen.getByRole('heading', { name: '베타 결과' })).toBeTruthy();
});

// 조합 중 Enter(isComposing 또는 keyCode 229)는 무시한다.
it('조합 중 Enter', async () => {
  await start();
  await search('api');
  await key('Enter', { isComposing: true });
  await key('Enter', { keyCode: 229 });
  expect(opened()).toEqual([]);
});

// 150ms를 기다리는 중의 Enter는 바로 조회하고, 결과가 온 뒤 한 번만 연다.
it('대기 중 Enter', async () => {
  const pending = hold();
  await start();
  type('api');
  await key('Enter');
  expect(inputs('search_notes')).toEqual([{ query: 'api' }]);
  await wait(300);
  expect(opened()).toEqual([]);
  pending[0].finish(both);
  await wait();
  expect(opened()).toEqual([21]);
  await click(screen.getByRole('button', { name: '검색어 지우기' }));
  await search('api');
  await wait();
  expect(opened()).toEqual([21]);
});

// 앞 검색어의 결과가 보이는 동안의 Enter는 그것을 열지 않고 새 결과를 기다린다.
it('앞 검색어의 결과는 열지 않는다', async () => {
  await start();
  await search('api');
  const pending = hold();
  type('apix');
  await key('ArrowDown');
  expect(marked()).toEqual([]);
  await key('Enter');
  expect(opened()).toEqual([]);
  // 조회 중에 다시 눌러도 마찬가지다.
  await key('Enter');
  expect(opened()).toEqual([]);
  pending[0].finish(found(titleItem(beta)));
  await wait();
  expect(opened()).toEqual([22]);
});

// 기다리는 사이 검색어를 고치면(되돌려도) 취소한다.
it.each([['고침', 'apix'], ['비움', ''], ['되돌림', 'ap']])('기다리는 Enter 취소: %s', async (_name, next) => {
  const pending = hold();
  await start();
  type('api');
  await key('Enter');
  type(next);
  if (next === 'ap') type('api');
  await wait(150);
  pending.forEach((request) => request.finish(both));
  await wait(150);
  expect(opened()).toEqual([]);
});

// 다른 메모·목록·새 메모를 열거나 대화상자가 열리면 취소한다.
it.each([
  ['메모', () => click(row('보던 메모'))],
  ['목록', () => click(screen.getByRole('treeitem', { name: /일상/ }))],
  ['새 메모', () => click(screen.getByRole('button', { name: '새 메모' }))],
  ['대화상자', () => click(screen.getByRole('button', { name: '새 분류' }))],
])('기다리는 Enter 취소: %s', async (name, run) => {
  const pending = hold();
  await start();
  type('api');
  // 첫 검색을 기다리는 동안은 검색 전 목록이 보여 그 메모를 누를 수 있다.
  await key('Enter');
  await run();
  // 목록을 옮기면 검색이 닫히므로 검색어가 남지 않는다.
  if (name === '목록') expect(box().value).toBe('');
  pending[0].finish(both);
  await wait(500);
  expect(opened()).toEqual(name === '메모' ? [10] : []);
});

// 조회가 실패하면 취소한다. 다시 시도해 성공해도 열지 않는다. 실패 뒤 Enter는 다시 조회한다.
it('실패하면 취소하고 다시 Enter로 시도한다', async () => {
  const pending = hold();
  await start();
  type('api');
  await key('Enter');
  pending[0].fail();
  await wait();
  await click(screen.getByRole('button', { name: '다시 시도' }));
  pending[1].finish(both);
  await wait();
  expect(opened()).toEqual([]);

  type('bad');
  await wait(150);
  pending[2].fail();
  await wait();
  await key('Enter');
  expect(pending).toHaveLength(4);
  pending[3].finish(both);
  await wait();
  expect(opened()).toEqual([21]);
});

// 결과가 0건이면 아무 일도 하지 않는다.
it('0건의 Enter', async () => {
  const pending = hold();
  await start();
  type('xyz');
  await key('Enter');
  pending[0].finish(found());
  await wait();
  expect(opened()).toEqual([]);
});

// 여는 길은 클릭과 같다. 변경 있는 편집 중이면 DLG-1이 먼저 뜬다.
it('편집 중 Enter는 저장 확인을 거친다', async () => {
  await start();
  await search('api');
  await click(screen.getByRole('button', { name: '편집' }));
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '바꾼 제목' } });
  box().focus();
  await key('Enter');
  expect(screen.getByRole('dialog', { name: '저장하지 않은 변경이 있습니다' })).toBeTruthy();
  expect(opened()).toEqual([]);
});

// Enter로 연 항목은 고른 것으로도 기억해, ↓ 한 번이 다음 결과다.
it('Enter 뒤 ↓ 한 번이면 둘째다', async () => {
  await start();
  await search('api');
  await key('Enter');
  await key('ArrowDown');
  expect(marked()).toHaveLength(1);
  expect(marked()[0]).toContain('베타');
});

it('기다린 Enter 뒤에도 ↓ 한 번이면 둘째다', async () => {
  const pending = hold();
  await start();
  type('api');
  await key('Enter');
  pending[0].finish(both);
  await wait();
  await key('ArrowDown');
  expect(marked()[0]).toContain('베타');
});

// 기다리는 사이 검색창을 떠났으면 열기만 하고 고른 것으로 두지 않는다.
it('떠난 뒤에 열린 항목은 고르지 않는다', async () => {
  const pending = hold();
  await start();
  type('api');
  await key('Enter');
  act(() => box().blur());
  pending[0].finish(both);
  await wait();
  expect(opened()).toEqual([21]);
  act(() => box().focus());
  await key('ArrowDown');
  expect(marked()[0]).toContain('알파');
});

// 저장 확인에서 [취소]하면 표시는 열려 있는 메모로 돌아온다.
it('저장 확인을 취소하면 표시가 열린 메모로 돌아온다', async () => {
  await start();
  await search('api');
  await key('Enter');
  await click(screen.getByRole('button', { name: '편집' }));
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '바꾼 제목' } });
  act(() => box().focus());
  await key('ArrowDown');
  await key('ArrowDown');
  expect(marked()[0]).toContain('베타');
  await key('Enter');
  await wait(500);
  await click(within(screen.getByRole('dialog')).getByRole('button', { name: '취소' }));
  await wait(500);
  expect(opened()).toEqual([21]);
  expect(marked()).toHaveLength(1);
  expect(marked()[0]).toContain('알파');
});
