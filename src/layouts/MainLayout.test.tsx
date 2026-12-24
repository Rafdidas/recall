import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { MainLayout } from './MainLayout';

afterEach(cleanup);

// DTL-1: 메모가 바뀔 때만 상세 스크롤을 맨 위로 옮긴다.
it('같은 메모의 갱신은 스크롤을 유지한다', () => {
  const props = { sidebar: null, list: null, detail: '내용' };
  const view = render(<MainLayout {...props} detailId={1} />);
  const detail = screen.getByRole('region', { name: '메모 상세' });
  detail.scrollTop = 100;
  view.rerender(<MainLayout {...props} detailId={1} detail="갱신" />);
  expect(detail.scrollTop).toBe(100);
  view.rerender(<MainLayout {...props} detailId={2} />);
  expect(detail.scrollTop).toBe(0);
});
