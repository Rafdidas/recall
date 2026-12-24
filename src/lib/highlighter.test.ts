import { expect, it } from 'vitest';
import { highlight } from './highlighter';

// 번호 없음: 지원 언어와 별칭은 두 테마의 토큰을 만들고 제한 밖은 원문으로 둔다.
it('언어별 토큰과 길이 제한을 확인한다', () => {
  for (const language of ['bash', 'shell', 'powershell', 'bat', 'sql', 'java', 'xml', 'yaml',
    'json', 'ini', 'properties', 'javascript', 'typescript', 'rust', 'python', 'docker',
    'dockerfile', 'diff', 'markdown']) {
    const tokens = highlight('hello', language);
    expect(tokens, language).not.toBeNull();
    expect(tokens?.[0]?.[0]?.htmlStyle).toHaveProperty('--shiki-light');
    expect(tokens?.[0]?.[0]?.htmlStyle).toHaveProperty('--shiki-dark');
  }
  expect(highlight('x', 'unsupported')).toBeNull();
  expect(highlight('x'.repeat(100001), 'javascript')).toBeNull();
});
