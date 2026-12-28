import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { useBackStack } from './useBackStack';

afterEach(cleanup);

// TC-LINK-26: 51개를 쌓으면 가장 오래된 것이 버려지고 50번만 돌아갈 수 있다(F-28).
it('돌아갈 길은 50개까지 기억한다', () => {
  const { result } = renderHook(() => useBackStack());
  act(() => { for (let id = 1; id <= 51; id++) result.current.stack.push(id); });
  const returned: number[] = [];
  while (result.current.canGoBack) {
    returned.push(result.current.stack.peek());
    act(() => result.current.stack.pop());
  }
  expect(returned).toEqual(Array.from({ length: 50 }, (_, index) => 51 - index));
});
