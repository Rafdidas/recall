import { useRef } from 'react';
import { ArrowLeft, Pencil, Star, Trash2 } from 'lucide-react';
import { useSetFavorite } from '../../api/mutations';
import type { ListRef, Note } from '../../api/types';
import { ChipRow } from '../../components/ChipRow';
import { Button } from '../../components/motion/button/base';
import { Tooltip } from '../../components/motion/tooltip';
import { FOCUS_RING } from '../../components/focusRing';

export function NoteViewHeader({ note, onSelectList, onBack, onEdit, onEditCategories, onTrash }: {
  note: Note; onSelectList(list: ListRef): void; onBack?(): void; onEdit?(): void; onEditCategories?(): void; onTrash?(): void;
}) {
  const mutation = useSetFavorite();
  const pending = useRef(false);
  const chips = note.categories.length
    ? note.categories.map((category) => ({ id: category.id, label: category.names.join(' › ') }))
    : [{ id: null, label: '미분류' }];
  function toggle() {
    if (pending.current) return;
    pending.current = true;
    mutation.mutate({ id: note.id, favorite: !note.isFavorite }, { onSettled: () => { pending.current = false; } });
  }
  return (
    <div className="flex h-12 items-center gap-3">
      {onBack ? <Tooltip content="이전 메모 (Alt+←)">
        <button type="button" aria-label="이전 메모" onClick={onBack}
          className={`shrink-0 cursor-pointer rounded p-2 ${FOCUS_RING}`}>
          <ArrowLeft size={18} />
        </button>
      </Tooltip> : null}
      <ChipRow chips={chips} onSelect={(id) => onSelectList(
        id === null ? { kind: 'uncategorized' } : { kind: 'category', categoryId: id },
      )} />
      {onEditCategories ? (
        <Button size="sm" variant="outline" className={`shrink-0 whitespace-nowrap ${FOCUS_RING}`}
          onClick={onEditCategories}>
          분류 편집
        </Button>
      ) : null}
      <div className="ml-auto flex shrink-0 items-center gap-3">
        <Tooltip content="즐겨찾기">
          <button type="button" aria-label="즐겨찾기" aria-pressed={note.isFavorite}
            aria-disabled={mutation.isPending} onClick={toggle} className={`cursor-pointer rounded p-2 ${FOCUS_RING}`}>
            <Star size={18} fill={note.isFavorite ? 'var(--accent)' : 'none'}
              color={note.isFavorite ? 'var(--accent)' : 'currentColor'} />
          </button>
        </Tooltip>
        {onEdit ? <Tooltip content="편집">
          <button type="button" aria-label="편집" onClick={onEdit} className={`cursor-pointer rounded p-2 ${FOCUS_RING}`}>
            <Pencil size={18} />
          </button>
        </Tooltip> : null}
        {onTrash ? <Tooltip content="휴지통으로 (Delete)">
          <button type="button" aria-label="휴지통으로" onClick={onTrash}
            className={`cursor-pointer rounded p-2 ${FOCUS_RING}`}>
            <Trash2 size={18} />
          </button>
        </Tooltip> : null}
      </div>
    </div>
  );
}
