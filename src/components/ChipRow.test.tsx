import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ChipRow } from './ChipRow';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

// DTL-1: 폭이 좁아지면 뒤의 칩을 접고 커지면 다시 표시한다.
it('관찰한 너비에 따라 칩을 접는다', () => {
  let resize = () => {};
  let width = 170;
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resize = callback; }
    observe() {}
    disconnect() {}
  });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 70 } as DOMRect);
  render(<ChipRow chips={[{ id: 1, label: '하나' }, { id: 2, label: '둘' }, { id: 3, label: '셋' }]}
    onSelect={() => {}} />);
  expect(screen.getByRole('button', { name: '+2' })).toBeTruthy();
  width = 300;
  act(() => resize());
  expect(screen.queryByRole('button', { name: '+2' })).toBeNull();
  expect(screen.getByRole('button', { name: '셋' })).toBeTruthy();
});
