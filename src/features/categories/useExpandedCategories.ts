// 선택한 분류의 상위를 한 번 펼치고 사용자의 접기 상태를 보존한다.
import { useEffect, useRef, useState } from 'react';
import type { CategoryNode } from '../../api/types';
import { categoryPath } from '../../lib/categoryTree';

export function useExpandedCategories(categories: CategoryNode[] | undefined, selectedId: number | null) {
  const [expanded, setExpanded] = useState<string[]>([]);
  const openedFor = useRef<number | null>(null);

  function add(nodes: CategoryNode[]) {
    setExpanded((previous) => Array.from(new Set([...previous, ...nodes.map((node) => String(node.id))])));
  }

  useEffect(() => {
    if (selectedId === null) {
      openedFor.current = null;
      return;
    }
    if (openedFor.current === selectedId || !categories) return;
    const path = categoryPath(categories, selectedId);
    if (!path) return;
    openedFor.current = selectedId;
    add(path.slice(0, -1));
  }, [selectedId, categories]);

  // 만들거나 옮긴 분류가 보이도록 상위 분류와 그 위를 모두 펼친다.
  function expand(categoryId: number) {
    add(categoryPath(categories ?? [], categoryId) ?? []);
  }

  const categoryName = selectedId === null || !categories
    ? null
    : (categoryPath(categories, selectedId)?.at(-1)?.name ?? null);
  return { expanded, setExpanded, expand, categoryName };
}
