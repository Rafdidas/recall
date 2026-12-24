// 분류 삭제를 확인한다(DLG-4). 하위 분류가 있으면 처리 방식을 고른다(DLG-5).
import { useRef, useState } from 'react';
import type { AppError, CategoryDeletionPreview } from '../../api/types';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Card, CARD_TARGET_CLASS } from '../../components/motion/card';
import { RadioGroup, RadioGroupItem } from '../../components/motion/radio';

export type DeleteMode = 'withDescendants' | 'keepChildren';

export function CategoryDeleteDialog({
  preview,
  onCancel,
  onSubmit,
  onError,
}: {
  preview: CategoryDeletionPreview;
  onCancel(): void;
  onSubmit(mode: DeleteMode): Promise<void>;
  onError?(error: AppError): void;
}) {
  const [mode, setMode] = useState<DeleteMode | ''>('');
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const hasChildren = preview.childCount > 0;

  async function submit() {
    if (busy.current) return;
    // 하위 분류가 없으면 두 방식의 결과가 같아 keepChildren을 보낸다(08).
    const chosen = hasChildren ? mode : 'keepChildren';
    if (!chosen) return;
    busy.current = true;
    setPending(true);
    try {
      await onSubmit(chosen);
    } catch (error) {
      onError?.(error as AppError);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <ConfirmDialog
      open
      title={hasChildren ? '하위 분류가 있는 분류 삭제' : '분류 삭제'}
      confirmLabel="삭제"
      onCancel={onCancel}
      onConfirm={() => void submit()}
      pending={pending}
      disabled={hasChildren && !mode}
    >
      {hasChildren ? (
        <>
          <p>
            '{preview.name}' 아래에 하위 분류 {preview.descendantCount}개가 있습니다. 메모는 어느 경우에도
            지워지지 않습니다.
          </p>
          <RadioGroup
            aria-label="삭제 방식"
            value={mode}
            onValueChange={(next) => setMode(next as DeleteMode)}
            className="mt-4"
          >
            <Card interactive selected={mode === 'withDescendants'} size="compact" className="px-4">
              <RadioGroupItem
                value="withDescendants"
                label="하위 분류까지 삭제"
                description={
                  `분류 ${preview.descendantCount + 1}개 삭제, ` +
                  `메모 ${preview.linkedNoteCountWithDescendants}개의 연결 해제`
                }
                disabled={pending}
                className={CARD_TARGET_CLASS}
              />
            </Card>
            <Card interactive selected={mode === 'keepChildren'} size="compact" className="px-4">
              <RadioGroupItem
                value="keepChildren"
                label="하위 분류 유지"
                description="바로 아래 분류를 한 단계 위로"
                disabled={pending}
                className={CARD_TARGET_CLASS}
              />
              {preview.renamesIfKeepChildren.length > 0 && (
                // 카드를 덮는 클릭 영역보다 위에 있어야 스크롤할 수 있어, 선택도 여기서 따로 받는다.
                <div
                  className="relative z-10 max-h-32 overflow-y-auto text-sm"
                  onClick={() => {
                    if (!pending) setMode('keepChildren');
                  }}
                >
                  {preview.renamesIfKeepChildren.map((item) => (
                    <p key={item.id}>
                      이름이 바뀌는 분류: {item.from} → {item.to}
                    </p>
                  ))}
                </div>
              )}
            </Card>
          </RadioGroup>
        </>
      ) : (
        <p>
          '{preview.name}' 분류를 삭제합니다.
          {preview.linkedNoteCount > 0 && ` 연결된 메모 ${preview.linkedNoteCount}개는 지워지지 않습니다.`}
        </p>
      )}
    </ConfirmDialog>
  );
}
