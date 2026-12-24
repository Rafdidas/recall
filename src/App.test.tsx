// 확인용 화면이 복원한 목록과 메모 제목을 보여 준다.
import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from './App';
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ onCloseRequested: async () => () => {}, destroy: async () => {} }),
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn((command: string) => {
    if (command === 'get_app_state')
      return Promise.resolve({ lastList: { kind: 'home' }, lastNoteId: 1 });
    if (command === 'get_sidebar')
      return Promise.resolve({ categories: [], uncategorizedCount: 0, trashCount: 0 });
    if (command === 'get_home')
      return Promise.resolve({ favorites: [], frequent: [], totalNotes: 1 });
    if (command === 'get_note')
      return Promise.resolve({
        id: 1,
        title: '확인 메모',
        body: '',
        createdAt: 1,
        updatedAt: 1,
        deletedAt: null,
        isFavorite: false,
        categories: [],
      });
    return Promise.resolve();
  }),
}));
afterEach(cleanup);
it('목록 종류와 메모 제목을 표시한다', async () => {
  render(<App />);
  expect(await screen.findByText('확인 메모')).toBeTruthy();
  expect(screen.getByRole('button', { name: '홈' }).getAttribute('aria-current')).toBe('page');
});
