// 검색어 지우기 ✕의 설명(Tooltip)과, 설명이 있어도 지우기와 초점이 그대로인지 확인한다(07 · 7.1).
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as kit from '../trash/trashTestKit';

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ onCloseRequested: async () => () => {}, destroy: async () => {} }),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
beforeEach(kit.setup);
afterEach(kit.teardown);

it('✕에는 「검색어 지우기 (Esc)」 설명이 있고, 누르면 비우고 검색창에 초점을 둔다', async () => {
  await kit.start();
  const search = screen.getByRole('textbox', { name: '메모 검색' }) as HTMLInputElement;
  act(() => search.focus());
  fireEvent.change(search, { target: { value: '둘째' } });
  const clear = screen.getByRole('button', { name: '검색어 지우기' });
  fireEvent.pointerEnter(clear, { pointerType: 'mouse' });
  expect((await screen.findByRole('tooltip')).textContent).toBe('검색어 지우기 (Esc)');
  fireEvent.click(clear);
  expect(search.value).toBe('');
  expect(document.activeElement).toBe(search);
  await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
});
