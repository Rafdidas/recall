import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CodeBlock } from './CodeBlock';

afterEach(() => { cleanup(); vi.useRealTimers(); });

// TC-APP-17: 코드 원문을 복사하고 재클릭하면 표시 시간을 다시 센다.
it('코드만 복사하고 성공 표시를 갱신한다', async () => {
  vi.useFakeTimers();
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  render(<CodeBlock code={'  a  \n\nb '} language="unknown" onCopyError={() => {}} />);
  await act(async () => fireEvent.click(screen.getByRole('button')));
  expect(writeText).toHaveBeenCalledWith('  a  \n\nb ');
  expect(screen.getByRole('button', { name: '복사됨' })).toBeTruthy();
  act(() => vi.advanceTimersByTime(1000));
  await act(async () => fireEvent.click(screen.getByRole('button')));
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.getByRole('button', { name: '복사됨' })).toBeTruthy();
  act(() => vi.advanceTimersByTime(500));
  expect(screen.getByRole('button', { name: '복사' })).toBeTruthy();
});

// TC-APP-17: 클립보드 실패는 호출자에게 알린다.
it('복사 실패를 알린다', async () => {
  const onCopyError = vi.fn();
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('failed')) },
  });
  render(<CodeBlock code="abc" language="" onCopyError={onCopyError} />);
  await act(async () => fireEvent.click(screen.getByRole('button')));
  expect(onCopyError).toHaveBeenCalledOnce();
});
