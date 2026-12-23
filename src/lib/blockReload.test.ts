import { describe, it, expect } from 'vitest';
import { isReloadKey, allowsContextMenu } from './blockReload';
// 새로 고침 단축키만 차단한다.
describe('새로 고침 차단', () => {
  it('단축키를 구분한다', () => {
    const cases = [
      ['F5', false, false, true],
      ['r', true, false, true],
      ['R', true, true, true],
      ['r', false, false, false],
      ['s', true, false, false],
    ] as const;
    for (const [key, ctrlKey, shiftKey, expected] of cases) {
      expect(isReloadKey({ key, ctrlKey, shiftKey })).toBe(expected);
    }
  });
  // 편집 가능한 영역의 기본 메뉴는 허용한다.
  it('편집 영역을 구분한다', () => {
    const input = document.createElement('input');
    const div = document.createElement('div');
    const child = document.createElement('span');
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    editable.append(child);

    expect(allowsContextMenu(input)).toBe(true);
    expect(allowsContextMenu(child)).toBe(true);
    expect(allowsContextMenu(div)).toBe(false);
  });
});
