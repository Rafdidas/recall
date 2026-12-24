import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

// TC-APP-16: 대체 원문을 표시하고 본문이 바뀌면 다시 그린다.
it('오류 뒤 본문이 바뀌면 복구한다', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  function Content({ fail }: { fail: boolean }) {
    if (fail) throw new Error('test');
    return <p>새 본문</p>;
  }
  const view = render(<ErrorBoundary resetKey="a" message="오류" retryLabel="재시도" fallback={<p>원문</p>}>
    <Content fail />
  </ErrorBoundary>);
  expect(screen.getByText('원문')).toBeTruthy();
  view.rerender(<ErrorBoundary resetKey="b" message="오류" retryLabel="재시도" fallback={<p>원문</p>}>
    <Content fail={false} />
  </ErrorBoundary>);
  expect(screen.getByText('새 본문')).toBeTruthy();
});
