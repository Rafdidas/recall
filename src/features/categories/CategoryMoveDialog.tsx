// 분류를 옮길 새 상위를 고른다(DLG-3).
import { useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppError, CategoryNode } from '../../api/types';
import { descendantIds } from '../../lib/categoryTree';
import { Dialog } from '../../components/Dialog';
import { Button } from '../../components/motion/button/base';
import { RadioGroup, RadioGroupItem } from '../../components/motion/radio';

const ROOT = 'root';
const radioId = (value: string) => `category-target-${value}`;

export function CategoryMoveDialog({
  category,
  categories,
  onCancel,
  onSubmit,
  onError,
}: {
  category: CategoryNode;
  categories: CategoryNode[];
  onCancel(): void;
  onSubmit(parentId: number | null): Promise<void>;
  onError?(error: AppError): void;
}) {
  const initial = category.parentId === null ? ROOT : String(category.parentId);
  const [value, setValue] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  // RadioGroupItem은 ref를 받지 않으므로 id로 지금 위치의 라디오를 찾아 첫 초점을 준다.
  const currentRadio = useMemo(
    () => ({
      get current() {
        return document.getElementById(radioId(initial));
      },
    }),
    [initial],
  );
  // 자기 자신과 하위 분류 밑으로는 옮길 수 없다.
  const blocked = descendantIds(categories, category.id);

  function items(nodes: CategoryNode[], depth: number): ReactNode {
    return nodes.map((node) => (
      <div key={node.id} className="flex flex-col gap-3">
        {/* flex가 아니면 inline 라벨 아래에 글줄 여백이 생겨 「최상위」 줄과 간격이 달라진다. */}
        <div className="flex" style={{ paddingLeft: depth * 16 }}>
          <RadioGroupItem
            id={radioId(String(node.id))}
            value={String(node.id)}
            label={node.name}
            disabled={pending || blocked.includes(node.id)}
          />
        </div>
        {items(node.children, depth + 1)}
      </div>
    ));
  }

  async function submit() {
    if (busy.current || value === initial) return;
    busy.current = true;
    setPending(true);
    try {
      await onSubmit(value === ROOT ? null : Number(value));
    } catch (caught) {
      const failure = caught as AppError;
      if (failure.code === 'DUPLICATE_NAME') setError('같은 위치에 같은 이름의 분류가 있습니다');
      else if (failure.code === 'INVALID_MOVE') setError('자기 자신이나 하위 분류 밑으로는 옮길 수 없습니다');
      else onError?.(failure);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <Dialog
      open
      title={`'${category.name}' 이동`}
      width={440}
      onCancel={onCancel}
      pending={pending}
      initialFocus={currentRadio}
    >
      <p className="mt-4">새 위치를 고르세요</p>
      <RadioGroup
        aria-label="새 위치"
        value={value}
        onValueChange={(next) => {
          setValue(next);
          setError('');
        }}
        className="mt-3 max-h-[360px] overflow-y-auto p-1"
      >
        <RadioGroupItem id={radioId(ROOT)} value={ROOT} label="최상위" disabled={pending} />
        {items(categories, 0)}
      </RadioGroup>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Button size="sm" variant="outline" disabled={pending} onClick={onCancel}>
          취소
        </Button>
        <Button size="sm" disabled={pending || value === initial} onClick={() => void submit()}>
          이동
        </Button>
      </div>
    </Dialog>
  );
}
