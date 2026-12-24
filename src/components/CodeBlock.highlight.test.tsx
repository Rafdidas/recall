import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CodeBlock } from './CodeBlock';
import { highlight } from '../lib/highlighter';

vi.mock('../lib/highlighter', () => ({ highlight: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

// TC-APP-17: 강조 토큰도 원문과 같고 두 테마 색을 담는다.
it('강조 토큰에 두 색을 넣고 원문을 유지한다', async () => {
  vi.mocked(highlight).mockReturnValue([[{
    content: 'let x', offset: 0, htmlStyle: { '--shiki-light': '#111', '--shiki-dark': '#eee' },
  }]]);
  const view = render(<CodeBlock code="let x" language="javascript" onCopyError={() => {}} />);
  await waitFor(() => expect(view.container.querySelector('[style*="--shiki-light"]')).toBeTruthy());
  const token = view.container.querySelector('[style*="--shiki-light"]') as HTMLElement;
  expect(token.style.getPropertyValue('--shiki-dark')).toBe('#eee');
  expect(view.container.querySelector('pre')?.textContent).toBe('let x');
});

// TC-APP-17: 강조 오류에도 원문 복사는 계속된다.
it('강조 오류에는 원문을 보여 주고 복사한다', async () => {
  vi.mocked(highlight).mockImplementation(() => { throw new Error('test'); });
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const view = render(<CodeBlock code="abc" language="javascript" onCopyError={() => {}} />);
  await waitFor(() => expect(highlight).toHaveBeenCalled());
  expect(view.container.querySelector('pre')?.textContent).toBe('abc');
  fireEvent.click(screen.getByRole('button'));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith('abc'));
});
