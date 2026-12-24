import { expect, it } from 'vitest';
import { categoryPath, descendantIds } from './categoryTree';
import type { CategoryNode } from '../api/types';

const tree: CategoryNode[] = [{ id: 1, name: '상위', parentId: null, noteCount: 0, children: [
  { id: 2, name: '하위', parentId: 1, noteCount: 0, children: [
    { id: 3, name: '손자', parentId: 2, noteCount: 0, children: [] },
  ] },
] }];

// TC-CAT-12: 삭제 범위와 경로에는 모든 자손과 상위가 반영된다.
it('분류의 경로와 자손을 찾는다', () => {
  expect(categoryPath(tree, 3)?.map((item) => item.id)).toEqual([1, 2, 3]);
  expect(descendantIds(tree, 1)).toEqual([1, 2, 3]);
  expect(descendantIds(tree, 9)).toEqual([]);
});
