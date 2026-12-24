// 분류 트리를 읽는 순수 함수다.
import type { CategoryNode } from '../api/types';

// 최상위부터 대상까지의 분류 목록. 없으면 null이다.
export function categoryPath(nodes: CategoryNode[], id: number): CategoryNode[] | null {
  for (const node of nodes) {
    if (node.id === id) return [node];
    const path = categoryPath(node.children, id);
    if (path) return [node, ...path];
  }
  return null;
}

// 대상 자신과 모든 하위 분류의 ID. 대상이 없으면 빈 배열이다.
export function descendantIds(nodes: CategoryNode[], id: number): number[] {
  const node = categoryPath(nodes, id)?.at(-1);
  if (!node) return [];
  const collect = (item: CategoryNode): number[] => [item.id, ...item.children.flatMap(collect)];
  return collect(node);
}

// 거르는 말은 대소문자와 앞뒤 공백을 무시한다. 빈 말은 모두에 맞는다.
export function matchesName(node: CategoryNode, query: string): boolean {
  return node.name.toLowerCase().includes(query.trim().toLowerCase());
}

// 이름이 맞는 분류와 그 상위만 남긴 트리를 만든다.
export function filterCategories(nodes: CategoryNode[], query: string): CategoryNode[] {
  return nodes.flatMap((node) => {
    const children = filterCategories(node.children, query);
    return children.length || matchesName(node, query) ? [{ ...node, children }] : [];
  });
}