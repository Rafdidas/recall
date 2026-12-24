// 분류 자료를 제어되는 beUI 트리 항목으로 바꾼다.
import { FileTree, FileTreeFolder } from '../../components/motion/file-tree';
import type { CategoryNode } from '../../api/types';
import { memo } from 'react';
function folders(nodes: CategoryNode[]): React.ReactNode {
  return nodes.map((node) => (
    <FileTreeFolder key={node.id} value={String(node.id)} name={node.name} count={node.noteCount}>
      {folders(node.children)}
    </FileTreeFolder>
  ));
}
export const CategoryTree = memo(function CategoryTree({
  categories,
  selectedId,
  expandedIds,
  onExpandedChange,
  onSelect,
}: {
  categories: CategoryNode[];
  selectedId: number | null;
  expandedIds: string[];
  onExpandedChange(ids: string[]): void;
  onSelect(id: number): void;
}) {
  return (
    <FileTree
      labels={{ label: '분류' }}
      value={selectedId === null ? null : String(selectedId)}
      expandedIds={expandedIds}
      onExpandedChange={onExpandedChange}
      onValueChange={(value) => onSelect(Number(value))}
    >
      {folders(categories)}
    </FileTree>
  );
});
