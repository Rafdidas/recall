// 지금 목록 종류(홈, 휴지통, 분류·미분류)에 맞는 목록을 고른다.
import type { ListRef } from '../../api/types';
import { HomeList } from '../home/HomeList';
import { NoteList } from '../notes/NoteList';
import { TrashList } from '../trash/TrashList';
import type { TrashControls } from '../trash/useTrashActions';

export function ListContent({ list, categoryName, selectedId, onOpen, onNew, onRemoved, onTrash, trashControls }: {
  list: ListRef;
  categoryName: string | null | undefined;
  selectedId: number | null;
  onOpen(id: number): void;
  onNew(): void;
  onRemoved(noteId: number): void;
  onTrash(noteId: number): void;
  trashControls: TrashControls;
}) {
  if (list.kind === 'home') return <HomeList selectedId={selectedId} onOpen={onOpen} onNew={onNew} onTrash={onTrash} />;
  if (list.kind === 'trash') return <TrashList selectedId={selectedId} onOpen={onOpen} controls={trashControls} />;
  return (
    <NoteList
      list={list}
      name={list.kind === 'category' ? (categoryName ?? '분류') : '미분류'}
      selectedId={selectedId}
      onOpen={onOpen}
      onRemoved={onRemoved}
      onTrash={onTrash}
    />
  );
}
