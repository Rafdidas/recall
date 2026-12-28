import { act, cleanup, fireEvent, render as testingRender, screen } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../api/queryClient';
import { VaultProvider } from '../vault/VaultProvider';
import type { ReactElement } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { NoteEditor } from './NoteEditor';
import { EditorView } from '@codemirror/view';
import { invoke } from '@tauri-apps/api/core';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const render = (element: ReactElement) => testingRender(element, { wrapper: ({ children }) =>
  <QueryClientProvider client={createQueryClient()}><VaultProvider>{children}</VaultProvider></QueryClientProvider> });

afterEach(cleanup);

// TC-NOTE-12: 입력과 검증 오류, 저장 중 읽기 전용을 표시한다.
it('초안과 저장 상태를 표시한다', () => {
  const change = vi.fn();
  const props = { draft: { session: 1, noteId: null, categoryId: null, title: '제목', body: '본문' },
    isSaving: false, error: null, onChange: change, onSave: vi.fn(), onCancel: vi.fn(), addSecret: vi.fn(), getSecret: vi.fn() };
  const { rerender } = render(<NoteEditor {...props} />);
  expect((screen.getByLabelText('제목') as HTMLInputElement).value).toBe('제목');
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '수정' } });
  expect(change).toHaveBeenCalledWith({ title: '수정' });
  rerender(<NoteEditor {...props} isSaving error={{ field: 'title', message: '제목 오류' }} />);
  expect(screen.getByText('제목 오류')).toBeTruthy();
  expect((screen.getByLabelText('제목') as HTMLInputElement).readOnly).toBe(true);
  expect((screen.getByRole('button', { name: /저장/ }) as HTMLButtonElement).disabled).toBe(true);
});

// TC-NOTE-12: 본문 오류는 아래에 그대로 두고 화면 가운데로 스크롤한다.
it('본문 오류를 스크롤하여 보여 준다', () => {
  const scroll = vi.fn();
  const previous = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = scroll;
  try {
    const props = { draft: { session: 1, noteId: null, categoryId: null, title: '제목', body: '본문' },
      isSaving: false, error: null, onChange: vi.fn(), onSave: vi.fn(), onCancel: vi.fn(), addSecret: vi.fn(), getSecret: vi.fn() };
    const { rerender } = render(<NoteEditor {...props} />);
    rerender(<NoteEditor {...props} error={{ field: 'body', message: '본문 오류' }} />);
    expect(scroll).toHaveBeenCalledWith({ block: 'center' });
    expect(screen.getByRole('alert').textContent).toBe('본문 오류');
  } finally {
    HTMLElement.prototype.scrollIntoView = previous;
  }
});

// TC-NOTE-12: 저장 실패 후 이전 입력 위치에 초점과 선택을 복원한다.
it.each(['제목', '본문'] as const)('%s에서 시작한 저장 실패 뒤 초점을 복원한다', (field) => {
  const props = { draft: { session: 1, noteId: null, categoryId: null, title: '제목', body: '본문' },
    isSaving: false, error: null, onChange: vi.fn(), onSave: vi.fn(), onCancel: vi.fn(), addSecret: vi.fn(), getSecret: vi.fn() };
  const { rerender } = render(<NoteEditor {...props} />);
  const input = screen.getByLabelText(field);
  act(() => input.focus());
  if (input instanceof HTMLInputElement) input.setSelectionRange(1, 1);
  rerender(<NoteEditor {...props} isSaving />);
  act(() => (document.activeElement as HTMLElement)?.blur());
  rerender(<NoteEditor {...props} />);
  expect(document.activeElement).toBe(input);
  if (input instanceof HTMLInputElement) expect(input.selectionStart).toBe(1);
});

// TC-NOTE-12: 확인창에서 시작한 저장이 실패하면 원래 제목에 있었어도 본문으로 돌아간다.
it('확인창에서 저장이 실패하면 본문으로 돌아간다', () => {
  const props = { draft: { session: 1, noteId: null, categoryId: null, title: '제목', body: '본문' },
    isSaving: false, error: null, onChange: vi.fn(), onSave: vi.fn(), onCancel: vi.fn(), addSecret: vi.fn(), getSecret: vi.fn() };
  const { rerender } = render(<NoteEditor {...props} />);
  act(() => screen.getByLabelText('제목').focus());
  rerender(<NoteEditor {...props} confirming />);
  rerender(<NoteEditor {...props} isSaving />);
  act(() => { screen.getByLabelText('제목').blur(); screen.getByLabelText('제목').focus(); });
  rerender(<NoteEditor {...props} />);
  expect(document.activeElement).toBe(screen.getByLabelText('본문'));
});

// TC-NOTE-12: 제목 검증 오류는 이전 본문 초점보다 우선한다.
it('제목 오류가 나면 제목으로 초점을 옮긴다', () => {
  const props = { draft: { session: 1, noteId: null, categoryId: null, title: '제목', body: '본문' },
    isSaving: false, error: null, onChange: vi.fn(), onSave: vi.fn(), onCancel: vi.fn(), addSecret: vi.fn(), getSecret: vi.fn() };
  const { rerender } = render(<NoteEditor {...props} />);
  act(() => screen.getByLabelText('본문').focus());
  rerender(<NoteEditor {...props} error={{ field: 'title', message: '제목 오류' }} />);
  expect(document.activeElement).toBe(screen.getByLabelText('제목'));
});

// TC-NOTE-12: 도구 줄 너비가 기준이며, 좁으면 Ctrl+S 글자만 눈에서 숨기고 이름은 남긴다.
it('좁은 도구 줄 규칙을 지정한다', () => {
  const props = { draft: { session: 1, noteId: null, categoryId: null, title: '제목', body: '본문' },
    isSaving: false, error: null, onChange: vi.fn(), onSave: vi.fn(), onCancel: vi.fn(), addSecret: vi.fn(), getSecret: vi.fn() };
  render(<NoteEditor {...props} />);
  const toolbar = screen.getByRole('toolbar', { name: '본문 서식' });
  expect(toolbar.parentElement!.classList.contains('@container')).toBe(true);
  for (const button of toolbar.parentElement!.querySelectorAll('button')) {
    expect(button.classList.contains('whitespace-nowrap')).toBe(true);
    expect(button.classList.contains('shrink-0')).toBe(true);
  }
  expect(screen.getByRole('button', { name: /저장 Ctrl\+S/ })).toBeTruthy();
  const shortcut = screen.getByText('Ctrl+S');
  expect(shortcut.classList.contains('sr-only')).toBe(true);
  expect(shortcut.classList.contains('@min-[440px]:not-sr-only')).toBe(true);
});

// TC-LINK-29: 편집 중인 메모 번호를 excludeId로 넘긴다. 새 메모는 null이다.
it.each([null, 7])('제목 찾기에 excludeId %j 를 보낸다', async (noteId) => {
  vi.useFakeTimers();
  vi.mocked(invoke).mockResolvedValue([]);
  try {
    render(<NoteEditor draft={{ session: 1, noteId, categoryId: null, title: '제목', body: '' }} isSaving={false}
      error={null} onChange={vi.fn()} onSave={vi.fn()} onCancel={vi.fn()} addSecret={vi.fn()} getSecret={vi.fn()} />);
    const view = EditorView.findFromDOM(screen.getByLabelText('본문'))!;
    act(() => { view.dispatch(view.state.update(view.state.replaceSelection('[[예'), { userEvent: 'input.type' })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(invoke).toHaveBeenCalledWith('search_titles', { input: { query: '예', excludeId: noteId } });
  } finally {
    vi.useRealTimers();
  }
});
