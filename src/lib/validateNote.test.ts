import { expect, it } from 'vitest';
import { validateNote } from './validateNote';

// TC-NOTE-12: 제목의 유니코드 글자 수와 본문의 UTF-8 바이트 경계를 확인한다.
it('제목과 본문을 검증한다', () => {
  expect(validateNote('  ', '')?.field).toBe('title');
  expect(validateNote('😀'.repeat(200), '')).toBeNull();
  expect(validateNote('😀'.repeat(201), '')?.field).toBe('title');
  expect(validateNote('제목', '한'.repeat(349525) + 'a')).toBeNull();
  expect(validateNote('제목', '한'.repeat(349526))?.field).toBe('body');
});
