// 지금 목록 종류(홈, 휴지통, 분류·미분류)에 맞는 목록을 고른다.
import type { ListRef } from '../../api/types';
import { HomeList } from '../home/HomeList';
import { NoteList } from '../notes/NoteList';
import { TrashList } from '../trash/TrashList';

export function ListContent({ list, categoryName, selectedId, onOpen, onNew, onRemoved }: {
  list: ListRef;
  categoryName: string | null | undefined;
  selectedId: number | null;
  onOpen(id: number): void;
  onNew(): void;
  onRemoved(noteId: number): void;
}) {
  if (list.kind === 'home') return <HomeList selectedId={selectedId} onOpen={onOpen} onNew={onNew} />;
  if (list.kind === 'trash') return <TrashList selectedId={selectedId} onOpen={onOpen} />;
  return (
    <NoteList
      list={list}
      name={list.kind === 'category' ? (categoryName ?? '분류') : '미분류'}
      selectedId={selectedId}
      onOpen={onOpen}
      onRemoved={onRemoved}
    />
  );
}
