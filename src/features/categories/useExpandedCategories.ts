// 선택한 분류의 상위를 한 번 펼치고 사용자의 접기 상태를 보존한다.
import { useEffect, useRef, useState } from 'react';
import type { CategoryNode } from '../../api/types';

function findPath(nodes: CategoryNode[], target: number): CategoryNode[] | null {
  for (const node of nodes) {
    if (node.id === target) return [node];
    const child = findPath(node.children, target);
    if (child) return [node, ...child];
  }
  return null;
}

export function useExpandedCategories(categories: CategoryNode[] | undefined, selectedId: number | null) {
  const [expanded, setExpanded] = useState<string[]>([]);
  const openedFor = useRef<number | null>(null);
  useEffect(() => {
    if (selectedId === null) {
      openedFor.current = null;
      return;
    }
    if (openedFor.current === selectedId || !categories) return;
    const path = findPath(categories, selectedId);
    if (!path) return;
    openedFor.current = selectedId;
    setExpanded((previous) =>
      Array.from(new Set([...previous, ...path.slice(0, -1).map((node) => String(node.id))])),
    );
  }, [selectedId, categories]);
  const categoryName = selectedId === null || !categories
    ? null
    : (findPath(categories, selectedId)?.at(-1)?.name ?? null);
  return { expanded, setExpanded, categoryName };
}
