import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { VaultProvider } from '../vault/VaultProvider';
import { DetailPane } from './DetailPane';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../api/queryClient';

const state = vi.hoisted(() => ({ body: '원문\n내용' }));
vi.mock('../../api/queries', () => ({ useBacklinks: () => ({ data: [] }), useNote: () => ({ data: {
  id: 1, title: '제목', body: state.body, categories: [], deletedAt: null, createdAt: 1, updatedAt: 1,
} }) }));
vi.mock('../../components/MarkdownView', () => ({
  MarkdownView: ({ body }: { body: string }) => {
    if (body === '원문\n내용') throw new Error('test');
    return <strong>{body}</strong>;
  },
}));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

// TC-APP-16: 상세에서 Markdown 그리기 오류 뒤 다른 본문이면 복구한다.
it('그리기 오류에는 원문을 표시하고 변경하면 복구한다', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const client = createQueryClient();
  const props = { noteId: 1, failure: null, onRetry: () => {}, onSelectList: () => {} };
  const view = render(<QueryClientProvider client={client}><VaultProvider><DetailPane {...props} /></VaultProvider></QueryClientProvider>);
  expect(screen.getByText('서식을 표시하지 못해 원문을 보여 줍니다')).toBeTruthy();
  expect(screen.getByText('원문 내용').textContent).toBe('원문\n내용');
  state.body = '새 본문';
  view.rerender(<QueryClientProvider client={client}><VaultProvider><DetailPane {...props} /></VaultProvider></QueryClientProvider>);
  expect(screen.getByText('새 본문').tagName).toBe('STRONG');
});

// TC-APP-16: 본문 표시 오류가 나도 편집 버튼은 사용할 수 있다.
it('원문 표시 오류 중에도 편집한다', () => {
  state.body = '원문\n내용';
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const edit = vi.fn();
  const client = createQueryClient();
  render(<QueryClientProvider client={client}><VaultProvider><DetailPane noteId={1} failure={null}
    onRetry={() => {}} onSelectList={() => {}} onEdit={edit} /></VaultProvider></QueryClientProvider>);
  expect(screen.getByText('서식을 표시하지 못해 원문을 보여 줍니다')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '편집' }));
  expect(edit).toHaveBeenCalledOnce();
});
