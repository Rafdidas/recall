// 분류 이름을 입력받는다(DLG-9: 만들기, 하위 분류 만들기, 이름 바꾸기).
import { useRef, useState } from 'react';
import type { AppError, CategoryNode } from '../../api/types';
import { Dialog } from '../../components/Dialog';
import { Button } from '../../components/motion/button/base';
import { Input } from '../../components/motion/input';

export function CategoryNameDialog({
  category,
  parentPath,
  onCancel,
  onSubmit,
  onError,
}: {
  /** 이름을 바꿀 분류. 만들기면 null이다. */
  category: CategoryNode | null;
  parentPath: string[];
  onCancel(): void;
  onSubmit(name: string): Promise<void>;
  onError?(error: AppError): void;
}) {
  const [name, setName] = useState(category?.name ?? '');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  // 화면 갱신 전에 Enter가 두 번 들어와도 한 번만 보내도록 ref로 막는다.
  const busy = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const title = category ? '이름 바꾸기' : parentPath.length ? '하위 분류 만들기' : '새 분류';

  async function submit() {
    if (busy.current) return;
    const value = name.trim();
    if (!value) {
      setError('분류 이름을 입력하세요');
      return;
    }
    // [...value]는 이모지 같은 글자도 한 글자로 센다.
    if ([...value].length > 50) {
      setError('분류 이름은 50자까지 쓸 수 있습니다');
      return;
    }
    if (category && value === category.name) {
      onCancel();
      return;
    }
    busy.current = true;
    setPending(true);
    try {
      await onSubmit(value);
    } catch (caught) {
      const failure = caught as AppError;
      if (failure.code === 'DUPLICATE_NAME') setError('같은 위치에 같은 이름의 분류가 있습니다');
      else if (failure.code === 'VALIDATION' && failure.field === 'name') setError(failure.message);
      else onError?.(failure);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <Dialog open title={title} width={440} onCancel={onCancel} pending={pending} initialFocus={input}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        onKeyDown={(event) => {
          // 한글 조합을 끝내는 Enter는 확정으로 치지 않는다.
          if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault();
        }}
      >
        {parentPath.length > 0 && !category && <p className="mt-4">상위: {parentPath.join(' › ')}</p>}
        <div className="mt-4">
          <Input
            ref={input}
            label="분류 이름"
            value={name}
            error={error}
            reserveErrorLine
            readOnly={pending}
            onFocus={(event) => {
              if (category) event.currentTarget.select();
            }}
            onChange={(value) => {
              setName(value);
              setError('');
            }}
          />
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={onCancel}>
            취소
          </Button>
          <Button type="submit" size="sm" disabled={pending}>
            {category ? '바꾸기' : '만들기'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
