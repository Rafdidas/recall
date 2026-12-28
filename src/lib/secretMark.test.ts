import { expect, it } from 'vitest';
import { hasSavedSecret, makeSecretMark, maskSecretMarks, splitSecretMarks } from './secretMark';

// TC-SEC-25: Rust 표시 파서와 같은 경계와 연속 시작 문자를 검사한다.
it('표시의 숫자와 경계를 구별한다', () => {
  const start = String.fromCodePoint(0x10ff00);
  const temp = String.fromCodePoint(0x10ff01);
  const end = String.fromCodePoint(0x10ff0f);
  const digit = (n: number) => String.fromCodePoint(0x10ff10 + n);
  for (const id of [1, 12, 999999999999999]) expect(splitSecretMarks(makeSecretMark(id))[0].id).toBe(id);
  for (const value of [start + digit(1).repeat(16) + end, start + digit(0) + digit(1) + end, start + digit(1), start + 'x' + end]) expect(hasSavedSecret(value)).toBe(false);
  expect(maskSecretMarks(start + makeSecretMark(12) + temp + digit(1) + end)).toBe(start + '••••••••••••••••');
  expect(hasSavedSecret(makeSecretMark(1))).toBe(true);
  expect(hasSavedSecret(makeSecretMark(1))).toBe(true);
});

// TC-SEC-34: 임시 표시는 저장 표시와 같은 번호 범위를 사용한다.
it('임시 표시 번호를 검사한다', async () => {
  const { makeTempMark, splitSecretMarks } = await import('./secretMark');
  expect(splitSecretMarks(makeTempMark(123))[0]).toMatchObject({ kind: 'temp', id: 123 });
  expect(() => makeTempMark(0)).toThrow(RangeError);
  expect(() => makeTempMark(Number.MAX_SAFE_INTEGER)).toThrow(RangeError);
});
