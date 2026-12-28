import { expect, it } from 'vitest';
import { markNoteLinks, type NoteLinkSpan } from './noteLinkMark';

const span = (body: string, text: string): NoteLinkSpan => {
  const start = body.indexOf(text);
  return { start, end: start + text.length, target: text.slice(2, -2), title: text.slice(2, -2),
    label: text.slice(2, -2), state: 'found', count: 1 };
};
const mark = (digit: number) => `\u{10ff02}${String.fromCodePoint(0x10ff10 + digit)}\u{10ff0f}`;

// TC-LINK-19: 링크 자리만 순서 번호 표시로 바꾸고 사이의 글자는 그대로 둔다.
it('링크 자리를 표시로 바꾼다', () => {
  const body = '가😀 [[하나]] 사이 [[둘]] 끝';
  expect(markNoteLinks(body, [span(body, '[[하나]]'), span(body, '[[둘]]')]))
    .toBe(`가😀 ${mark(1)} 사이 ${mark(2)} 끝`);
});

// TC-LINK-21: 위치가 어긋났거나 표시 글자가 이미 있으면 바꾸지 않는다.
it('믿을 수 없는 위치와 이미 있는 표시는 바꾸지 않는다', () => {
  const body = '앞 [[하나]] 뒤';
  const good = span(body, '[[하나]]');
  expect(markNoteLinks(body, [])).toBeNull();
  expect(markNoteLinks(body, [{ ...good, start: -1 }])).toBeNull();
  expect(markNoteLinks(body, [{ ...good, end: body.length + 1 }])).toBeNull();
  expect(markNoteLinks(body, [{ ...good, start: good.start + 1 }])).toBeNull();
  expect(markNoteLinks(body, [{ ...good, end: good.end - 1 }])).toBeNull();
  expect(markNoteLinks(body, [good, good])).toBeNull();
  expect(markNoteLinks(`${body}\u{10ff02}`, [good])).toBeNull();
});
