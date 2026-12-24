import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TopBar } from './TopBar';

afterEach(cleanup);

// TC-NOTE-14: 상단바의 새 메모가 동작을 알린다.
it('새 메모 버튼을 표시한다', () => {
  const onNew = vi.fn();
  render(<TopBar onNew={onNew} />);
  fireEvent.click(screen.getByRole('button', { name: '새 메모' }));
  expect(onNew).toHaveBeenCalledTimes(1);
});
