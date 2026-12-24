import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MarkdownView } from './MarkdownView';

afterEach(cleanup);

// TC-APP-15: HTML과 이미지는 글자로만 표시하고 안전하지 않은 링크를 제거한다.
it('안전하지 않은 내용을 실행하거나 불러오지 않는다', () => {
  const body = '<script>x</script>\n\n![그림](https://a.com/x)\n\n[x](javascript:alert)';
  const { container } = render(<MarkdownView body={body} onOpenLink={() => {}} onCopyError={() => {}} />);
  expect(container.querySelector('script, img, a[href]')).toBeNull();
  expect(container.textContent).toContain('<script>x</script>');
  expect(container.textContent).toContain('그림 (https://a.com/x)');
});

// TC-APP-21: 맨 주소의 한글 접미사를 분리하고 링크를 콜백으로 연다.
it('주소와 한글 접미사를 구분한다', () => {
  const open = vi.fn();
  render(<MarkdownView body={'https://a.com/was에서 www.example.com'} onOpenLink={open} onCopyError={() => {}} />);
  const link = screen.getByRole('link');
  expect(link.textContent).toBe('https://a.com/was');
  fireEvent.keyDown(link, { key: 'Enter' });
  expect(open).toHaveBeenCalledWith('https://a.com/was');
  expect(screen.getByText(/에서 www.example.com/)).toBeTruthy();
});

// TC-APP-15: 참조 링크와 대소문자, 앞 공백도 안전하게 처리한다.
it('위험한 참조 링크와 HTML을 글자로 남긴다', () => {
  const body = '<img onerror="x">\n\n[굵은 **글자**]( JAVASCRIPT:alert)\n\n[참조][id]\n\n'
    + '![그림][image]\n\n[id]: javascript:alert\n[image]: https://a.com/image';
  const { container } = render(<MarkdownView body={body} onOpenLink={() => {}} onCopyError={() => {}} />);
  expect(container.querySelector('img, script, a')).toBeNull();
  expect(container.textContent).toContain('<img onerror="x">');
  expect(container.textContent).toContain('그림 (https://a.com/image)');
  expect(container.querySelector('strong')?.textContent).toBe('글자');
});

// TC-APP-21: 명시적 링크와 슬래시 뒤 한글은 보존하고 자동 링크만 분리한다.
it('여러 주소의 범위를 구별한다', () => {
  const body = 'https://a.com입니다\n\nhttps://a.com/?q=was한글\n\nhttps://a.com/wiki/한글\n\n'
    + '[글자](https://a.com/was한글)\n\n**https://b.com/was에서**\n\n(https://c.com)\n\n'
    + 'a@example.com www.example.com';
  render(<MarkdownView body={body} onOpenLink={() => {}} onCopyError={() => {}} />);
  expect(screen.getAllByRole('link').map((link) => link.getAttribute('title'))).toEqual([
    'https://a.com', 'https://a.com/?q=was', 'https://a.com/wiki/한글',
    'https://a.com/was한글', 'https://b.com/was', 'https://c.com',
  ]);
});

// 번호 없음: 표와 체크 목록, 코드 안의 주소와 HTML을 표시한다.
it('GFM 문법과 코드 내용을 표시한다', () => {
  const body = '## 소제목\n\n- [x] 완료\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n'
    + '`<x>`\n\n```text\nhttps://a.com <img>\n```';
  const { container } = render(<MarkdownView body={body} onOpenLink={() => {}} onCopyError={() => {}} />);
  expect(screen.getByRole('heading', { name: '소제목' })).toBeTruthy();
  expect((screen.getByRole('checkbox') as HTMLInputElement).disabled).toBe(true);
  expect(container.querySelector('table')).toBeTruthy();
  expect(container.querySelector('img, a')).toBeNull();
  expect(container.querySelector('pre')?.textContent).toBe('https://a.com <img>');
});

// TC-APP-15: 여러 줄 HTML은 들여쓰기를 포함한 원문만 표시한다.
it('HTML 원문과 연결된 이미지, 줄 끝 형식을 유지한다', () => {
  const body = '# 하나\n\n## 둘\n\n### 셋\n\n<div>\n  내용\n</div>\n\n'
    + '[![그림](https://a.com/i.png)](https://b.com)';
  const props = { onOpenLink: vi.fn(), onCopyError: vi.fn() };
  const view = render(<MarkdownView body={body} {...props} />);
  expect(view.container.querySelector('.markdown-html')?.textContent).toBe('<div>\n  내용\n</div>');
  expect(view.container.querySelector('img')).toBeNull();
  expect(screen.getAllByRole('link')).toHaveLength(1);
  expect(screen.getAllByRole('heading')).toHaveLength(3);
  const html = view.container.innerHTML;
  view.rerender(<MarkdownView body={body.replace(/\n/g, '\r\n')} {...props} />);
  expect(view.container.innerHTML).toBe(html);
});

// TC-APP-17: 부모가 다시 그려도 복사 성공 표시가 유지된다.
it('같은 본문을 다시 그려도 복사 상태를 유지한다', async () => {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: { writeText: vi.fn().mockResolvedValue(undefined) },
  });
  const props = { body: '```text\nabc\n```', onOpenLink: vi.fn(), onCopyError: vi.fn() };
  const view = render(<MarkdownView {...props} />);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '복사' })));
  view.rerender(<MarkdownView {...props} />);
  expect(screen.getByRole('button', { name: '복사됨' })).toBeTruthy();
});
