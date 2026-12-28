import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CodeBlock } from './CodeBlock';
import { highlight } from '../lib/highlighter';
import { makeSecretMark } from '../lib/secretMark';

vi.mock('../lib/highlighter', () => ({ highlight: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });
const mark = makeSecretMark(12);

// TC-SEC-25: 토큰 경계가 표시를 나누면 강조를 버리고 칩을 만든다.
it('쪼개진 토큰은 강조 없이 보여 준다', async () => {
  vi.mocked(highlight).mockReturnValue([[{ content: mark.slice(0, 2), offset: 0, htmlStyle: { '--shiki-light': '#111' } }, { content: mark.slice(2), offset: 2, htmlStyle: { '--shiki-light': '#111' } }]]);
  const view = render(<CodeBlock code={mark} language="bash" onCopyError={() => {}} />);
  await waitFor(() => expect(highlight).toHaveBeenCalled());
  expect(view.container.querySelector('[style*="--shiki-light"]')).toBeNull();
  expect(screen.getAllByRole('button', { name: '잠긴 값, 복사' })).toHaveLength(1);
});

// TC-SEC-25: 강조 오류에도 칩을 표시한다.
it('강조 오류에도 칩을 보여 준다', async () => {
  vi.mocked(highlight).mockImplementation(() => { throw new Error('test'); });
  render(<CodeBlock code={mark} language="bash" onCopyError={() => {}} />);
  await waitFor(() => expect(highlight).toHaveBeenCalled());
  expect(screen.getAllByRole('button', { name: '잠긴 값, 복사' })).toHaveLength(1);
});
