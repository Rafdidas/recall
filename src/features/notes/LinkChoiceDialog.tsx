// 같은 제목의 메모가 여러 개일 때 어느 것을 열지 고른다(DLG-15).
import { useRef } from 'react';
import { Dialog } from '../../components/Dialog';
import { Button } from '../../components/motion/button/base';
import { FOCUS_RING } from '../../components/focusRing';
import { useRowKeys } from '../../components/useRowKeys';
import { formatDate } from '../../lib/formatDate';
import type { LinkChoice } from './useNoteLinks';

const ROW = '[data-choice]';

export function LinkChoiceDialog({ choice, onChoose, onCancel }: {
  choice: LinkChoice;
  onChoose(noteId: number): void;
  onCancel(): void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  return (
    <Dialog open title="어느 메모를 열까요?" width={440} onCancel={onCancel} initialFocus={first}>
      <p className="mt-4">제목이 '{choice.title}'인 메모가 {choice.notes.length}개 있습니다.</p>
      <ChoiceList choice={choice} first={first} onChoose={onChoose} />
      <div className="mt-6 flex justify-end">
        <Button size="sm" variant="outline" onClick={onCancel}>취소</Button>
      </div>
    </Dialog>
  );
}

// 모달은 첫 렌더 뒤에 내용을 그리므로, 방향 키 훅은 행과 함께 그려지는 여기에 둔다.
function ChoiceList({ choice, first, onChoose }: {
  choice: LinkChoice;
  first: React.RefObject<HTMLButtonElement | null>;
  onChoose(noteId: number): void;
}) {
  const area = useRef<HTMLUListElement>(null);
  const keys = useRowKeys(area, ROW, false);
  const now = Date.now();
  return (
    <ul ref={area} className="mt-3 max-h-[360px] overflow-y-auto p-1" onFocus={keys.onFocus}
      onKeyDown={keys.onKeyDown}>
      {choice.notes.map((note, index) => (
        <li key={note.id}>
          <button ref={index === 0 ? first : undefined} type="button" data-choice
            onClick={() => onChoose(note.id)}
            className={`flex w-full cursor-pointer justify-between gap-3 rounded p-2 text-left hover:bg-foreground/10 ${FOCUS_RING}`}>
            <span className="min-w-0 truncate">
              {note.categories.length
                ? note.categories.map((category) => category.names.join(' › ')).join(', ')
                : '미분류'}
            </span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {formatDate(note.updatedAt, now, '수정')}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
