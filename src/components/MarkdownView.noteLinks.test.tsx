import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { NoteLinkSpan } from '../lib/noteLinkMark';
import { makeSecretMark } from '../lib/secretMark';
import { MarkdownView } from './MarkdownView';

afterEach(cleanup);

// 시험용: 본문의 모든 [[ ]]를 링크로 넘긴다. 앱은 Rust가 준 위치만 쓴다.
function everyLink(body: string, over: Partial<NoteLinkSpan> = {}): NoteLinkSpan[] {
  return Array.from(body.matchAll(/\[\[[^\n]*?\]\]+/g), (match) => {
    const inner = match[0].slice(2, -2);
    return { start: match.index, end: match.index + match[0].length, target: inner, title: inner,
      label: inner, state: 'found', count: 1, ...over };
  });
}
const noop = () => {};
const view = (body: string, links = everyLink(body), onOpenNoteLink: (target: string) => void = noop) =>
  render(<MarkdownView body={body} links={links} onOpenLink={noop} onCopyError={noop}
    onOpenNoteLink={onOpenNoteLink} />);
const LEFTOVER = /[\u{10ff02}\u{10ff0f}-\u{10ff19}]|%F4%8F%BC/iu;

// TC-LINK-19: 문단, 굵게, 제목, 목록, 표, 각주, 인용, 취소선에서 링크로 보인다.
it('여러 서식 안에서 링크로 보인다', () => {
  const body = [
    '문단 [[가]]', '**[[나]]** ~~[[다]]~~', '## [[라]]', '- [[마]]\n- [ ] [[바]]',
    '> [[사]]', '| 표 |\n| - |\n| [[아]] |', '각주[^1]', '[^1]: [[자]]',
  ].join('\n\n');
  const { container } = view(body);
  expect(screen.getAllByRole('link', { name: /메모 링크/ }).map((each) => each.textContent))
    .toEqual(['가', '나', '다', '라', '마', '바', '사', '아', '자']);
  expect(container.querySelector('a[href*="note"], a.note-link[href]')).toBeNull();
  expect(container.textContent).not.toContain('[[');
  expect(container.innerHTML).not.toMatch(LEFTOVER);
});

// TC-LINK-19: 상태마다 모양, Tooltip, 낭독 글자가 다르다.
it('상태마다 모양과 설명이 다르다', () => {
  const body = '[[a]] [[b]] [[c]] [[d]] [[e]]';
  const links = everyLink(body);
  links[1] = { ...links[1], label: '다른 글자' };
  links[2] = { ...links[2], state: 'missing', count: 0 };
  links[3] = { ...links[3], state: 'trashed', count: 0 };
  links[4] = { ...links[4], state: 'many', count: 3 };
  view(body, links);
  const found = screen.getByRole('link', { name: '메모 링크, a' });
  expect(found.getAttribute('title')).toBeNull();
  expect(found.getAttribute('href')).toBeNull();
  expect(found.getAttribute('tabindex')).toBe('0');
  expect(found.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  expect(screen.getByRole('link', { name: '메모 링크, 다른 글자' }).getAttribute('title')).toBe('b');
  const missing = screen.getByRole('link', { name: '없는 메모, c' });
  expect(missing.getAttribute('title')).toBe('없는 메모입니다. 누르면 새로 만듭니다');
  expect(missing.getAttribute('data-state')).toBe('missing');
  const trashed = screen.getByRole('link', { name: '메모 링크, d' });
  expect(trashed.getAttribute('title')).toBe('휴지통에 있는 메모입니다');
  expect(trashed.getAttribute('data-state')).toBe('trashed');
  expect(screen.getByRole('link', { name: '메모 링크, e' }).getAttribute('title')).toBe('같은 제목의 메모 3개');
});

// TC-LINK-19: 아이콘과 첫 글자(이모지 포함)는 한 덩어리이고 보이는 글자만 남는다.
it('아이콘과 첫 글자를 묶는다', () => {
  const body = '[[👨‍👩‍👧 가족 메모]]';
  view(body);
  const link = screen.getByRole('link');
  expect(link.querySelector('.note-link-head')?.textContent).toBe('👨‍👩‍👧');
  expect(link.textContent).toBe('👨‍👩‍👧 가족 메모');
});

// TC-LINK-20: 제목의 *, _는 서식이 아니고 코드의 [[ ]]는 그대로 보이고 복사된다.
it('제목의 기호를 지키고 코드는 바꾸지 않는다', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const body = '[[a*b*_c_]]\n\n```bash\n[[ -f app.log ]]\n```';
  const { container } = view(body, everyLink('[[a*b*_c_]]'));
  expect(screen.getByRole('link').textContent).toBe('a*b*_c_');
  expect(container.querySelector('em')).toBeNull();
  expect(container.querySelector('pre')?.textContent).toBe('[[ -f app.log ]]');
  fireEvent.click(screen.getByRole('button', { name: '복사' }));
  expect(writeText).toHaveBeenCalledWith('[[ -f app.log ]]');
});

// TC-LINK-21: 코드, HTML, 이미지, 웹 링크, 각주, 참조 정의에 링크를 억지로 넘겨도 표시가 남지 않는다.
it('어디에도 특수 표시가 남지 않는다', () => {
  const body = [
    '[[[운영] 서버]] [[서버 [운영]]] [[A [[B]] \\[[글자]] https://a.com/[[x]] www.a.com/[[y]]',
    '> - [[인용 목록]]\n> # [[인용 제목]]',
    '| [[표]] | `[[표 코드]]` |\n| - | - |\n| [[x\\|y]] | 2 |',
    '```[[언어]]\n[[블록]]\n```', '~~~\n[[물결]]\n~~~', '    [[들여쓰기]]', '`[[인라인]]`',
    '<div title="[[속성]]">\n[[HTML]]\n</div>', '글 <span data-x="[[안]]">[[사이]]</span>',
    '![앞 [[그림]] 뒤](https://a.com/[[그림 주소]].png "[[그림 제목]]")',
    '[앞 [[웹 글자]] 뒤](https://a.com/[[웹 주소]] "[[웹 제목]]")', '<https://a.com/[[꺾쇠]]>',
    '[참조 [[글]] 뒤][ref] ![앞 [[참조 그림]] 뒤][ref]', '[ref]: https://a.com/[[정의]] "[[정의 제목]]"',
    '각주[^x[[이름]]y]', '[^x[[이름]]y]: [[각주 안]]', '각주2[^n]', '[^n]: 끝',
    `${makeSecretMark(3)} [[칩 옆]] \`${makeSecretMark(4)} [[코드 칩]]\``,
    `[[링크 옆]](https://a.com/${makeSecretMark(5)})`,
  ].join('\n\n');
  const { container } = view(body);
  expect(container.innerHTML).not.toMatch(LEFTOVER);
  for (const code of ['[[블록]]', '[[물결]]', '[[들여쓰기]]', '[[인라인]]', '[[표 코드]]']) {
    expect(Array.from(container.querySelectorAll('code'), (each) => each.textContent).join('\n')).toContain(code);
  }
  for (const text of ['[[HTML]]', '[[그림]]', '[[그림 주소]]', '[[웹 주소]]']) {
    expect(container.innerHTML.replace(/%5B/g, '[').replace(/%5D/g, ']').replace(/%20/g, ' ')).toContain(text);
  }
  const names = screen.getAllByRole('link', { name: /메모 링크/ }).map((each) => each.textContent);
  expect(names).toContain('칩 옆');
  expect(names).toContain('표');
  for (const forbidden of ['블록', '물결', '인라인', 'HTML', '그림', '웹 글자', '웹 주소', '꺾쇠', '정의']) {
    expect(names).not.toContain(forbidden);
  }
});

// TC-LINK-21: 표시 글자가 본문에 이미 있거나 위치가 어긋나면 [[ ]]를 글자 그대로 보여 준다.
it('믿을 수 없으면 링크로 바꾸지 않는다', () => {
  const body = '[[가]]';
  const { container } = view(body, [{ ...everyLink(body)[0], start: 1 }]);
  expect(container.textContent).toBe('[[가]]');
  expect(screen.queryByRole('link')).toBeNull();
});

// TC-LINK-19: 잠긴 값의 칩과 한 줄에 섞여도 둘 다 보인다.
it('잠긴 값의 칩과 함께 보인다', () => {
  view(`${makeSecretMark(3)} [[가]] ${makeSecretMark(4)}`);
  expect(screen.getAllByRole('button', { name: '잠긴 값, 복사' })).toHaveLength(2);
  expect(screen.getByRole('link').textContent).toBe('가');
});

// TC-LINK-22: 클릭과 Enter가 링크의 글자를 알리고 웹 링크는 그대로다.
it('클릭과 Enter로 연다', () => {
  const open = vi.fn();
  view('[[제목|보일 글자]] https://a.com', [{ start: 0, end: 12, target: '제목|보일 글자', title: '제목',
    label: '보일 글자', state: 'found', count: 1 }], open);
  const link = screen.getByRole('link', { name: '메모 링크, 보일 글자' });
  fireEvent.click(link);
  fireEvent.keyDown(link, { key: 'Enter' });
  fireEvent.keyDown(link, { key: ' ' });
  expect(open.mock.calls).toEqual([['제목|보일 글자'], ['제목|보일 글자']]);
  expect(screen.getByRole('link', { name: 'https://a.com' }).getAttribute('title')).toBe('https://a.com');
});
