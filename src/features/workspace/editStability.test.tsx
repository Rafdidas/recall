import { memo, useState } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { invoke } from '@tauri-apps/api/core';
import { afterEach, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../api/queryClient';
import { useDraft } from '../../state/useDraft';
import { DetailPane } from './DetailPane';
import App from '../../App';
import { EditorView } from '@codemirror/view';
import { VaultProvider } from '../vault/VaultProvider';

const counters = vi.hoisted(() => ({ rows: 0, sidebar: 0 }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ onCloseRequested: async () => () => {}, destroy: async () => {} }),
}));
vi.mock('../../components/NoteListItem', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../components/NoteListItem')>();
  return { NoteListItem: (props: React.ComponentProps<typeof original.NoteListItem>) => {
    counters.rows++;
    return (<original.NoteListItem {...props} />);
  } };
});
vi.mock('../sidebar/Sidebar', async (importOriginal) => {
  const original = await importOriginal<typeof import('../sidebar/Sidebar')>();
  return { Sidebar: memo((props: React.ComponentProps<typeof original.Sidebar>) => {
    counters.sidebar++;
    return (<original.Sidebar {...props} />);
  }) };
});

const note = { id: 1, title: '제목', body: '본문', createdAt: 1, updatedAt: 1,
  deletedAt: null, isFavorite: false, links: [], categories: [] };
afterEach(() => { cleanup(); vi.resetAllMocks(); counters.rows = 0; counters.sidebar = 0; });

// TC-APP-16: 버린 새 메모의 실제 편집기 본문이 다음 새 메모에 남지 않는다.
it('새 메모를 버리고 다시 만들면 편집기 본문이 비어 있다', async () => {
  vi.mocked(invoke).mockImplementation((command) => {
    if (command === 'get_app_state') return Promise.resolve({ lastList: null, lastNoteId: null });
    if (command === 'get_sidebar') return Promise.resolve({ categories: [], uncategorizedCount: 0, trashCount: 0 });
    if (command === 'get_home') return Promise.resolve({ favorites: [], frequent: [], totalNotes: 0 });
    return Promise.resolve();
  });
  render(<App />);
  await screen.findByRole('button', { name: '홈' });
  fireEvent.click(screen.getAllByRole('button', { name: '새 메모' })[0]);
  const editor = EditorView.findFromDOM(screen.getByLabelText('본문'))!;
  act(() => editor.dispatch({ changes: { from: 0, insert: '버릴 본문' } }));
  fireEvent.click(screen.getAllByRole('button', { name: '새 메모' })[0]);
  fireEvent.click(await screen.findByRole('button', { name: '저장 안 함' }));
  expect(EditorView.findFromDOM(screen.getByLabelText('본문'))!.state.doc.toString()).toBe('');
});

// TC-APP-16: 편집 중 같은 메모의 재조회가 실패해도 초안을 유지한다.
it('편집 중 재조회가 실패해도 내용이 남는다', async () => {
  vi.mocked(invoke).mockRejectedValue({ code: 'INTERNAL', message: '조회 실패', field: null });
  const client = createQueryClient();
  client.setQueryData(['note', 1], note);
  function Editor() {
    const draft = useDraft(() => {}, () => {});
    const [started, setStarted] = useState(false);
    if (!started) {
      return <button onClick={() => { draft.startEdit(note); setStarted(true); }}>시작</button>;
    }
    return (
      <DetailPane
        noteId={1}
        mode="edit"
        draft={draft}
        failure={null}
        onRetry={() => {}}
        onSelectList={() => {}}
      />
    );
  }
  render(<QueryClientProvider client={client}><VaultProvider><Editor /></VaultProvider></QueryClientProvider>);
  fireEvent.click(screen.getByRole('button', { name: '시작' }));
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '수정 중' } });
  await act(async () => { await client.invalidateQueries({ queryKey: ['note', 1] }); });
  expect(vi.mocked(invoke).mock.calls.some(([command]) => command === 'get_note')).toBe(true);
  expect((screen.getByLabelText('제목') as HTMLInputElement).value).toBe('수정 중');
  expect(screen.getByLabelText('본문').textContent).toContain('본문');
});

// TC-NOTE-12: 글을 입력해도 사이드바와 목록 항목은 다시 그리지 않는다.
it('입력 중 목록과 사이드바를 다시 그리지 않는다', async () => {
  vi.mocked(invoke).mockImplementation((command) => {
    if (command === 'get_app_state') return Promise.resolve({ lastList: null, lastNoteId: null });
    if (command === 'get_sidebar') return Promise.resolve({ categories: [], uncategorizedCount: 0, trashCount: 0 });
    if (command === 'get_home') return Promise.resolve({ favorites: [note], frequent: [], totalNotes: 1 });
    return Promise.resolve();
  });
  render(<App />);
  await screen.findByRole('button', { name: /제목/ });
  fireEvent.click(screen.getAllByRole('button', { name: '새 메모' })[0]);
  await waitFor(() => expect(screen.getByLabelText('제목')).toBeTruthy());
  const before = { ...counters };
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '글자' } });
  expect(counters).toEqual(before);
});
