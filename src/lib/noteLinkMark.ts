// 메모 링크 자리를 Markdown이 건드리지 않는 특수 글자로 바꾼다(p5_08 · 4절). 화면 안에서만 쓴다.

/** Rust가 알려 준 본문 안의 링크 하나. 위치는 UTF-16 단위이고 end는 포함하지 않는다. */
export type NoteLinkSpan = {
  start: number;
  end: number;
  target: string;
  title: string;
  label: string;
  state: 'found' | 'many' | 'trashed' | 'missing';
  count: number;
};

const START = '\u{10ff02}';
const END = '\u{10ff0f}';
const DIGIT_ZERO = 0x10ff10;

/** 표시 하나를 찾는 정규식. 잠긴 값의 표시와 시작 글자가 달라 섞이지 않는다. */
export const noteLinkPattern = /\u{10ff02}([\u{10ff11}-\u{10ff19}][\u{10ff10}-\u{10ff19}]{0,14})\u{10ff0f}/gu;

/** 표시 안의 숫자 글자를 1부터 시작하는 순서 번호로 읽는다. */
export const noteLinkNumber = (digits: string) =>
  Number(Array.from(digits, (digit) => digit.codePointAt(0)! - DIGIT_ZERO).join(''));

const makeMark = (number: number) =>
  START + Array.from(String(number), (digit) => String.fromCodePoint(DIGIT_ZERO + Number(digit))).join('') + END;

/**
 * 링크 자리를 표시로 바꾼 본문을 만든다. 바꿀 링크가 없거나 위치를 믿을 수 없거나
 * 본문에 시작 글자가 이미 있으면 null이다. 그때는 원문을 그대로 보여 준다.
 */
export function markNoteLinks(body: string, links: NoteLinkSpan[]): string | null {
  if (links.length === 0 || body.includes(START)) return null;
  let result = '';
  let position = 0;
  for (let index = 0; index < links.length; index++) {
    const { start, end } = links[index];
    if (start < position || end > body.length) return null;
    const text = body.slice(start, end);
    if (!text.startsWith('[[') || !text.endsWith(']]')) return null;
    result += body.slice(position, start) + makeMark(index + 1);
    position = end;
  }
  return result + body.slice(position);
}
