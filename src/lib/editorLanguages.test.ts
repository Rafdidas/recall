import { expect, it } from 'vitest';
import { editorLanguage } from './editorLanguages';

// TC-NOTE-12: 지원 별칭과 객체 기본 속성이 언어로 잘못 해석되지 않는지 확인한다.
it('언어 별칭을 지원하고 모르는 이름은 무시한다', () => {
  for (const [alias, name] of Object.entries({
    sh: 'bash', zsh: 'bash', js: 'javascript', ts: 'typescript', yml: 'yaml', py: 'python',
    ps1: 'powershell', docker: 'dockerfile', ini: 'properties',
  })) expect(editorLanguage(alias)).toBe(editorLanguage(name));
  expect(editorLanguage('constructor')).toBeNull();
  expect(editorLanguage('__proto__')).toBeNull();
});
