import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { makeSecretMark } from '../../lib/secretMark';
import { NoteBody } from './NoteBody';

vi.mock('../../components/MarkdownView', () => ({ MarkdownView: () => { throw new Error('test'); } }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

// TC-SEC-30: 서식 오류로 원문을 표시해도 잠긴 표시를 가린다.
it('서식 오류에서 원문 표시를 가린다', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const mark = makeSecretMark(12);
  const view = render(<NoteBody note={{ id: 1, title: '제목', body: `앞 ${mark} 뒤`, categories: [], links: [], deletedAt: null, createdAt: 1, updatedAt: 1, isFavorite: false }} onOpenLink={() => {}} onCopyError={() => {}} />);
  expect(screen.getByRole('alert').textContent).toContain('앞 •••••••• 뒤');
  expect(view.container.innerHTML).not.toContain(mark);
});
