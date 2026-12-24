// 앱 전체에서 검색창의 배치와 Ctrl+K, Esc, ✕를 확인한다(07 · 7.3).
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../../App';
import { box, click, key, row, setup, teardown, type, wait } from './searchTestKit';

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
const ctrlK = (target: Element | Window = window) =>
  fireEvent.keyDown(target, { key: 'k', code: 'KeyK', ctrlKey: true });

// 켤 때는 초점이 없고 Ctrl+K 표시가 있다. 검색어가 있으면 ✕가 비우고 초점을 둔다.
it('안내와 지우기 버튼', async () => {
  await start();
  expect(document.activeElement).toBe(document.body);
  expect(box().placeholder).toBe('메모 검색');
  expect(screen.getByText('Ctrl+K')).toBeTruthy();
  type('api');
  expect(screen.queryByText('Ctrl+K')).toBeNull();
  await click(screen.getByRole('button', { name: '검색어 지우기' }));
  expect(box().value).toBe('');
  expect(document.activeElement).toBe(box());
});

// 06 · 6.6: Ctrl+K는 편집기 안에서도 검색창으로 옮기고 전체를 선택한다.
it('편집 중 Ctrl+K는 검색창을 전체 선택한다', async () => {
  await start();
  type('api');
  await click(screen.getByRole('button', { name: '편집' }));
  const title = screen.getByLabelText('제목');
  title.focus();
  expect(ctrlK(title)).toBe(false);
  expect(document.activeElement).toBe(box());
  expect([box().selectionStart, box().selectionEnd]).toEqual([0, 3]);
});

// 06 · 6.6.1: 대화상자(DLG-1)가 열려 있으면 Ctrl+K를 무시한다.
it('대화상자 중에는 Ctrl+K를 무시한다', async () => {
  await start();
  await click(screen.getByRole('button', { name: '편집' }));
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '바꾼 제목' } });
  await click(row('보던 메모'));
  await wait(500);
  const dialog = screen.getByRole('dialog', { name: '저장하지 않은 변경이 있습니다' });
  expect(ctrlK(dialog)).toBe(false);
  expect(document.activeElement).not.toBe(box());
});

// Esc는 검색어를 비우고 초점을 남긴다. 조합 중 Esc는 글자 취소다.
it('검색창의 Esc', async () => {
  await start();
  type('api');
  await key('Escape', { isComposing: true });
  expect(box().value).toBe('api');
  await key('Escape');
  expect(box().value).toBe('');
  expect(document.activeElement).toBe(box());
});
