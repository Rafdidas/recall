import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import App from '../../App';

const fault = vi.hoisted(() => ({ enabled: false }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ onCloseRequested: async () => () => {}, destroy: async () => {} }),
}));
vi.mock('../../components/MarkdownEditor', () => ({
  MarkdownEditor: ({ initialValue, onChange }: { initialValue: string; onChange(body: string): void }) => {
    if (fault.enabled) throw new Error('편집기 오류');
    return <textarea aria-label="본문" defaultValue={initialValue} onChange={(event) => onChange(event.target.value)} />;
  },
}));
afterEach(() => { cleanup(); vi.resetAllMocks(); fault.enabled = false; });

// TC-APP-16: 편집기 오류 후 다시 표시해도 App이 가진 초안이 남는다.
it('오류 뒤 본문을 초안에서 복구한다', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(invoke).mockImplementation((command) => {
    if (command === 'get_app_state') return Promise.resolve({ lastList: null, lastNoteId: null });
    if (command === 'get_sidebar') return Promise.resolve({ categories: [], uncategorizedCount: 0, trashCount: 0 });
    if (command === 'get_home') return Promise.resolve({ favorites: [], frequent: [], totalNotes: 0 });
    return Promise.resolve();
  });
  render(<App />);
  await screen.findByRole('button', { name: '홈' });
  fireEvent.click(screen.getAllByRole('button', { name: '새 메모' })[0]);
  fireEvent.change(screen.getByLabelText('본문'), { target: { value: '복구할 본문' } });
  fault.enabled = true;
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '작성 중' } });
  expect(screen.getByText('화면을 표시하지 못했습니다')).toBeTruthy();
  fault.enabled = false;
  fireEvent.click(screen.getByRole('button', { name: '다시 표시' }));
  expect((screen.getByLabelText('본문') as HTMLTextAreaElement).value).toBe('복구할 본문');
  expect((screen.getByLabelText('제목') as HTMLInputElement).value).toBe('작성 중');
});
