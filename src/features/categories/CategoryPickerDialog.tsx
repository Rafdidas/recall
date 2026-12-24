// 메모에 연결할 분류를 체크 목록에서 고른다(DLG-2).
import { useRef, useState, type ReactNode } from 'react';
import type { CategoryNode } from '../../api/types';
import { filterCategories, matchesName } from '../../lib/categoryTree';
import { Dialog } from '../../components/Dialog';
import { Button } from '../../components/motion/button/base';
import { Checkbox } from '../../components/motion/checkbox';
import { Input } from '../../components/motion/input';

export function CategoryPickerDialog({
  categories,
  selectedIds,
  onCancel,
  onSubmit,
}: {
  categories: CategoryNode[];
  /** 지금 메모에 연결된 분류 ID. */
  selectedIds: number[];
  onCancel(): void;
  /** 오류는 부른 쪽이 처리한다. 창을 닫지 않으면 그대로 남는다. */
  onSubmit(categoryIds: number[]): Promise<void>;
}) {
  const [checked, setChecked] = useState(() => new Set(selectedIds));
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const empty = categories.length === 0;
  const visible = filterCategories(categories, query);

  function toggle(id: number) {
    setChecked((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function submit() {
    if (busy.current || empty) return;
    const same = checked.size === selectedIds.length && selectedIds.every((id) => checked.has(id));
    if (same) {
      onCancel();
      return;
    }
    busy.current = true;
    setPending(true);
    try {
      await onSubmit([...checked].sort((a, b) => a - b));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  function items(nodes: CategoryNode[], depth: number): ReactNode {
    return nodes.map((node) => (
      <div key={node.id} className="flex flex-col gap-3">
        <div className="flex" style={{ paddingLeft: depth * 16 }}>
          <Checkbox
            checked={checked.has(node.id)}
            onCheckedChange={() => toggle(node.id)}
            label={node.name}
            disabled={pending}
            labels={{ checked: '선택됨', indeterminate: '일부 선택됨' }}
            // 거르는 말과 맞지 않는 상위 분류는 흐리게 보여 준다.
            className={matchesName(node, query) ? undefined : 'opacity-50'}
          />
        </div>
        {items(node.children, depth + 1)}
      </div>
    ));
  }

  return (
    <Dialog
      open
      title="분류 편집"
      width={440}
      onCancel={onCancel}
      pending={pending}
      initialFocus={empty ? cancel : input}
    >
      {empty ? (
        <p className="mt-4 text-sm text-muted-foreground">[+]로 첫 분류를 만드세요</p>
      ) : (
        <>
          <div className="mt-4">
            <Input
              ref={input}
              aria-label="분류 검색"
              placeholder="분류 이름으로 거르기"
              value={query}
              onChange={setQuery}
            />
          </div>
          <div className="mt-3 flex max-h-[360px] flex-col gap-3 overflow-y-auto p-1">
            {visible.length ? (
              items(visible, 0)
            ) : (
              <p className="text-sm text-muted-foreground">일치하는 분류가 없습니다</p>
            )}
          </div>
        </>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Button ref={cancel} size="sm" variant="outline" disabled={pending} onClick={onCancel}>
          취소
        </Button>
        <Button size="sm" disabled={pending || empty} onClick={() => void submit()}>
          적용
        </Button>
      </div>
    </Dialog>
  );
}
