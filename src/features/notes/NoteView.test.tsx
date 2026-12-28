import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../api/queryClient';
import { setFavorite } from '../../api/notes';
import { NoteView } from './NoteView';
import { TrashNoteView } from '../trash/TrashNoteView';
import { ToastHost } from '../workspace/ToastHost';

vi.mock('../../api/notes', () => ({ setFavorite: vi.fn() }));
const note = {
  id: 1, title: '제목', body: '본문', createdAt: 1733011200000, updatedAt: 1733184000000,
  deletedAt: null, isFavorite: false, links: [], categories: [{ id: 2, names: ['상위', '하위'] }],
};
const callbacks = { onSelectList: vi.fn(), onOpenLink: vi.fn(), onCopyError: vi.fn() };
afterEach(() => { cleanup(); vi.resetAllMocks(); });

// F-09: 진행 중 중복 토글을 막고 성공하면 관련 캐시를 무효화한다.
it('즐겨찾기와 분류 이동을 처리한다', async () => {
  let finish!: () => void;
  vi.mocked(setFavorite).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const client = createQueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  render(<QueryClientProvider client={client}><NoteView note={note} {...callbacks} /></QueryClientProvider>);
  const favorite = screen.getByRole('button', { name: '즐겨찾기' });
  favorite.focus();
  fireEvent.click(favorite);
  fireEvent.click(favorite);
  await waitFor(() => expect(setFavorite).toHaveBeenCalledOnce());
  await waitFor(() => expect(favorite.getAttribute('aria-disabled')).toBe('true'));
  expect(document.activeElement).toBe(favorite);
  expect(setFavorite).toHaveBeenCalledWith({ id: 1, favorite: true });
  finish();
  await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(4));
  expect(invalidate.mock.calls.map(([filter]) => filter?.queryKey)).toEqual([
    ['home'], ['notes'], ['note', 1], ['search'],
  ]);
  fireEvent.click(screen.getByRole('button', { name: '상위 › 하위' }));
  expect(callbacks.onSelectList).toHaveBeenCalledWith({ kind: 'category', categoryId: 2 });
});

// DTL-3: 휴지통 메모에는 칩과 즐겨찾기를 보여 주지 않는다.
it('휴지통에는 삭제일만 표시한다', () => {
  render(<TrashNoteView note={{ ...note, deletedAt: note.updatedAt }} {...callbacks} />);
  expect(screen.getByText(/삭제됨/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: '즐겨찾기' })).toBeNull();
  expect(screen.queryByRole('button', { name: /하위/ })).toBeNull();
});

// TC-NOTE-14: 본문 더블 클릭만 편집으로 연결하며 링크와 제목은 제외한다.
it('본문에서만 더블 클릭 편집을 시작한다', () => {
  const client = createQueryClient();
  const edit = vi.fn();
  render(<QueryClientProvider client={client}>
    <NoteView note={{ ...note, body: '본문\n\n[연결](https://example.test)' }} {...callbacks} onEdit={edit} />
  </QueryClientProvider>);
  fireEvent.doubleClick(screen.getByRole('heading', { name: '제목' }));
  fireEvent.doubleClick(screen.getByRole('link', { name: '연결' }));
  expect(edit).not.toHaveBeenCalled();
  // 실제 순서대로 클릭 두 번 뒤에 더블 클릭이 온다.
  const text = screen.getByText('본문');
  fireEvent.click(text, { detail: 1 });
  fireEvent.click(text, { detail: 2 });
  fireEvent.doubleClick(text);
  expect(edit).toHaveBeenCalledOnce();
});

// F-09: 끄기 실패에는 기존 별을 유지하고 오류를 알린다.
it('즐겨찾기 끄기가 실패하면 상태를 유지한다', async () => {
  vi.mocked(setFavorite).mockRejectedValue({ code: 'NOTE_IN_TRASH', message: '휴지통 오류', field: null });
  const client = createQueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  render(<QueryClientProvider client={client}>
    <NoteView note={{ ...note, isFavorite: true }} {...callbacks} /><ToastHost />
  </QueryClientProvider>);
  fireEvent.click(screen.getByRole('button', { name: '즐겨찾기' }));
  await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(4));
  expect(invalidate.mock.calls.map(([filter]) => filter?.queryKey)).toEqual([
    ['home'], ['notes'], ['note', 1], ['search'],
  ]);
  expect(setFavorite).toHaveBeenCalledWith({ id: 1, favorite: false });
  expect(screen.getByRole('button', { name: '즐겨찾기' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(await screen.findByRole('button', { name: '닫기' }));
});

// F-09: 일반 오류는 무효화하지 않고 알림만 표시한다.
it('일반 오류에는 캐시를 무효화하지 않는다', async () => {
  vi.mocked(setFavorite).mockRejectedValue({ code: 'INTERNAL', message: '일반 오류', field: null });
  const client = createQueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  render(<QueryClientProvider client={client}>
    <NoteView note={note} {...callbacks} /><ToastHost />
  </QueryClientProvider>);
  fireEvent.click(screen.getByRole('button', { name: '즐겨찾기' }));
  fireEvent.click(await screen.findByRole('button', { name: '닫기' }));
  expect(invalidate).not.toHaveBeenCalled();
});

// U-8: 올해 날짜는 월일만, 이전 해의 수정·생성·삭제는 연도를 표시한다.
it('상세 날짜에 연도를 구분한다', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 24));
  const current = new Date(2026, 10, 28).getTime();
  const previous = new Date(2025, 10, 28).getTime();
  const client = createQueryClient();
  const view = render(<QueryClientProvider client={client}>
    <NoteView note={{ ...note, updatedAt: current, createdAt: previous }} {...callbacks} />
  </QueryClientProvider>);
  expect(screen.getByText('11월 28일 수정 · 2025. 11. 28. 만듦')).toBeTruthy();
  view.rerender(<QueryClientProvider client={client}>
    <NoteView note={{ ...note, updatedAt: previous, createdAt: current }} {...callbacks} />
  </QueryClientProvider>);
  expect(screen.getByText('2025. 11. 28. 수정 · 11월 28일 만듦')).toBeTruthy();
  view.rerender(<TrashNoteView note={{ ...note, deletedAt: previous }} {...callbacks} />);
  expect(screen.getByText('2025. 11. 28. 삭제됨')).toBeTruthy();
  view.rerender(<TrashNoteView note={{ ...note, deletedAt: current }} {...callbacks} />);
  expect(screen.getByText('11월 28일 삭제됨')).toBeTruthy();
  vi.useRealTimers();
});
