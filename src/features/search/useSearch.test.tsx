// 검색 상태: 검색어 정리, 150ms 대기, 조회 호출을 확인한다.
import { createElement, type ReactNode } from 'react';
import { act, cleanup, renderHook } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../api/queryClient';
import { useSearch } from './useSearch';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(invoke).mockResolvedValue({ items: [], truncated: false });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

function start() {
  const client = createQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children);
  return renderHook(() => useSearch({ blocked: false, onOpen: () => {} }), { wrapper });
}

const searched = () => vi.mocked(invoke).mock.calls.filter((call) => call[0] === 'search_notes')
  .map((call) => (call[1] as { input: { query: string } }).input.query);
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

// TC-SRCH-11: 150ms 안에 이어 입력하면 마지막 검색어로 한 번만 부른다.
it('이어서 입력하면 마지막 검색어로 한 번 부른다', async () => {
  const search = start();
  act(() => search.result.current.setText('a'));
  await wait(100);
  act(() => search.result.current.setText('ap'));
  await wait(149);
  expect(searched()).toEqual([]);
  await wait(1);
  expect(searched()).toEqual(['ap']);
});

// TC-SRCH-11: 빈 검색어와 공백은 부르지 않고, 앞뒤 공백만 달라지면 다시 부르지 않는다.
it('빈 검색어와 공백만 다른 입력은 다시 부르지 않는다', async () => {
  const search = start();
  act(() => search.result.current.setText('   '));
  await wait(200);
  expect(searched()).toEqual([]);
  expect(search.result.current.query).toBe('');
  act(() => search.result.current.setText(' api '));
  expect(search.result.current.text).toBe(' api ');
  await wait(200);
  act(() => search.result.current.setText('api'));
  await wait(200);
  expect(searched()).toEqual(['api']);
  act(() => search.result.current.setText(''));
  await wait(200);
  expect(searched()).toEqual(['api']);
  expect(search.result.current.shown).toBeNull();
});
