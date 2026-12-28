export type SecretPart = { kind: 'text' | 'saved' | 'temp'; value: string; id?: number };

const pattern = /[\u{10ff00}\u{10ff01}][\u{10ff11}-\u{10ff19}][\u{10ff10}-\u{10ff19}]{0,14}\u{10ff0f}/gu;

// Rust의 표시 규칙과 같은 경계로 원문을 나눈다.
export function splitSecretMarks(text: string): SecretPart[] {
  const parts: SecretPart[] = [];
  let pos = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > pos) parts.push({ kind: 'text', value: text.slice(pos, match.index) });
    const chars = Array.from(match[0]);
    const id = Number(chars.slice(1, -1).map((c) => c.codePointAt(0)! - 0x10ff10).join(''));
    parts.push({ kind: chars[0].codePointAt(0) === 0x10ff00 ? 'saved' : 'temp', value: match[0], id });
    pos = match.index + match[0].length;
  }
  if (pos < text.length) parts.push({ kind: 'text', value: text.slice(pos) });
  return parts;
}

// 시작 글자와 번호로 자리 표시를 만든다.
function makeMark(id: number, start: number): string {
  if (!Number.isSafeInteger(id) || id < 1 || id > 999999999999999) {
    throw new RangeError('잘못된 번호');
  }
  const digits = Array.from(String(id), (digit) => String.fromCodePoint(0x10ff10 + Number(digit))).join('');
  return String.fromCodePoint(start) + digits + String.fromCodePoint(0x10ff0f);
}

// 번호로 저장된 자리 표시를 만든다.
export const makeSecretMark = (id: number) => makeMark(id, 0x10ff00);
// 번호로 저장 전의 임시 표시를 만든다.
export const makeTempMark = (id: number) => makeMark(id, 0x10ff01);

// 자리 표시를 복사용 가림 글자로 바꾼다.
export const maskSecretMarks = (text: string) =>
  splitSecretMarks(text).map((part) => part.kind === 'text' ? part.value : '••••••••').join('');

// 저장된 표시가 하나 이상 있는지 확인한다.
export const hasSavedSecret = (text: string) => splitSecretMarks(text).some((part) => part.kind === 'saved');

// 저장된 표시와 임시 표시의 개수를 센다.
export function countSecretMarks(text: string): number {
  return splitSecretMarks(text).filter((part) => part.kind !== 'text').length;
}
