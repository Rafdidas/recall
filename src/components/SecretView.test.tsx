import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MarkdownView } from './MarkdownView';
import { SecretCopyContext } from './SecretChip';
import { makeSecretMark } from '../lib/secretMark';

const mark = makeSecretMark(12);

afterEach(cleanup);

// TC-SEC-25: 여러 Markdown 위치와 HTML, 이미지, 코드에서 저장 표시를 가린다.
it('본문의 여러 위치에 칩을 표시한다', async () => {
  const body = `# ${mark}\n\n${mark} **${mark}**\n\n- ${mark}\n\n> ${mark}\n\n| ${mark} |\n| - |\n| ${mark} |\n\n\`${mark}\`\n\n<div>${mark}</div>\n\n![${mark}](https://a.test)\n\n\`\`\`text\n${mark}\n\`\`\``;
  const view = render(<MarkdownView body={body} onOpenLink={() => {}} onCopyError={() => {}} />);
  expect(screen.getAllByRole('button', { name: '잠긴 값, 복사' })).toHaveLength(11);
  expect(view.container.textContent).not.toContain(mark);
  await waitFor(() => expect(screen.getAllByRole('button', { name: '잠긴 값, 복사' })).toHaveLength(11));
});

// TC-SEC-26: 요청이 진행 중이면 중복 클릭을 막고 편집 더블 클릭을 전파하지 않는다.
it('칩 복사는 중복되지 않고 더블 클릭이 전파되지 않는다', async () => {
  let finish!: (value: boolean) => void;
  const copy = vi.fn(() => new Promise<boolean>((resolve) => { finish = resolve; }));
  const edit = vi.fn();
  render(<SecretCopyContext.Provider value={copy}><div onDoubleClick={edit}><MarkdownView body={mark} onOpenLink={() => {}} onCopyError={() => {}} /></div></SecretCopyContext.Provider>);
  const button = screen.getByRole('button', { name: '잠긴 값, 복사' });
  fireEvent.click(button);
  fireEvent.click(button);
  fireEvent.doubleClick(button);
  expect(copy).toHaveBeenCalledTimes(1);
  expect(copy).toHaveBeenCalledWith(mark, 'chip');
  expect(edit).not.toHaveBeenCalled();
  await act(async () => finish(true));
});

// TC-SEC-30: 표시가 주소나 글자에 있으면 어떤 링크도 열지 않는다.
it('표시가 섞인 모든 링크를 일반 글자로 표시한다', () => {
  const open = vi.fn();
  const body = `https://a.test/${mark}\n\n<https://a.test/${mark}>\n\n[글자](https://a.test/${mark})\n\n[참조][id]\n\n[${mark}](https://a.test)\n\n[id]: https://a.test/${mark}`;
  const view = render(<MarkdownView body={body} onOpenLink={open} onCopyError={() => {}} />);
  expect(view.container.querySelector('a')).toBeNull();
  expect(view.container.textContent).not.toContain('%F4');
  fireEvent.click(screen.getAllByRole('button', { name: '잠긴 값, 복사' })[0]);
  expect(open).not.toHaveBeenCalled();
});

// TC-SEC-27: 표시가 든 코드만 Rust 복사를 사용한다.
it('코드 전체를 안전한 복사 경로로 보낸다', async () => {
  const copy = vi.fn().mockResolvedValue(undefined);
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const view = render(<SecretCopyContext.Provider value={copy}><MarkdownView body={`\`\`\`text\n앞${mark}뒤\n\`\`\``} onOpenLink={() => {}} onCopyError={() => {}} /></SecretCopyContext.Provider>);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '복사' })));
  expect(copy).toHaveBeenCalledWith(`앞${mark}뒤`, 'code');
  expect(writeText).not.toHaveBeenCalled();
  view.rerender(<SecretCopyContext.Provider value={copy}><MarkdownView body={'```text\n일반\n```'} onOpenLink={() => {}} onCopyError={() => {}} /></SecretCopyContext.Provider>);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '복사' })));
  expect(writeText).toHaveBeenCalledWith('일반');
  expect(copy).toHaveBeenCalledTimes(1);
});


// TC-SEC-25: 강조가 적용된 토큰 안에도 칩이 남는다.
it('bash 강조 후에도 칩을 표시한다', async () => {
  const view = render(<MarkdownView body={`\`\`\`bash\necho ${mark}\n\`\`\``} onOpenLink={() => {}} onCopyError={() => {}} />);
  await waitFor(() => expect(view.container.querySelector('[style*="--shiki-light"]')).toBeTruthy());
  expect(screen.getAllByRole('button', { name: '잠긴 값, 복사' })).toHaveLength(1);
});

// TC-SEC-25: 임시 표시는 문단과 코드에서 가린 글자다.
it('임시 표시는 칩이 아니다', () => {
  const temp = String.fromCodePoint(0x10ff01) + Array.from(mark).slice(1).join('');
  const view = render(<MarkdownView body={`${temp}\n\n\`\`\`text\n${temp}\n\`\`\``} onOpenLink={() => {}} onCopyError={() => {}} />);
  expect(screen.queryByRole('button', { name: '잠긴 값, 복사' })).toBeNull();
  expect(view.container.querySelector('p')?.textContent).toBe('••••••••');
  expect(view.container.querySelector('pre')?.textContent).toBe('••••••••');
});

// TC-SEC-30: 링크에 든 이미지 주소도 표시가 있으면 링크를 없앤다.
it('이미지 주소에 표시가 있으면 링크를 만들지 않는다', () => {
  const body = `[![글](https://a.test/${mark})](https://a.test)\n\n[![글][img]](https://a.test)\n\n[img]: https://a.test/${mark}`;
  const view = render(<MarkdownView body={body} onOpenLink={() => {}} onCopyError={() => {}} />);
  expect(view.container.querySelector('a')).toBeNull();
  expect(screen.getAllByRole('button', { name: '잠긴 값, 복사' })).toHaveLength(2);
});

// TC-SEC-26: 실패한 복사는 표시하지 않고 재시도할 수 있다.
it('실패한 복사를 다시 보낸다', async () => {
  const copy = vi.fn().mockRejectedValueOnce(new Error('실패')).mockResolvedValueOnce(true);
  render(<SecretCopyContext.Provider value={copy}><MarkdownView body={mark} onOpenLink={() => {}} onCopyError={() => {}} /></SecretCopyContext.Provider>);
  const button = screen.getByRole('button', { name: '잠긴 값, 복사' });
  expect(button.getAttribute('type')).toBe('button');
  await act(async () => fireEvent.click(button));
  expect(button.textContent).not.toContain('복사됨');
  await act(async () => fireEvent.click(button));
  expect(copy).toHaveBeenCalledTimes(2);
  expect(button.textContent).toContain('복사됨');
});

// TC-SEC-26: 복사 완료 표시는 1.5초 뒤 없어진다.
it('복사 완료 표시를 1.5초 뒤 지운다', async () => {
  const original = globalThis.setTimeout;
  let callback: (() => void) | undefined;
  const spy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: TimerHandler, ms?: number) => {
    if (ms === 1500 && typeof fn === 'function') callback = fn as () => void;
    return original(fn, ms);
  }) as typeof setTimeout);
  render(<SecretCopyContext.Provider value={async () => true}><MarkdownView body={mark} onOpenLink={() => {}} onCopyError={() => {}} /></SecretCopyContext.Provider>);
  const button = screen.getByRole('button', { name: '잠긴 값, 복사' });
  await act(async () => fireEvent.click(button));
  expect(button.textContent).toContain('복사됨');
  expect(callback).toBeDefined();
  act(() => callback?.());
  expect(button.textContent).not.toContain('복사됨');
  spy.mockRestore();
});
