// DLG-7 휴지통 비우기 확인이다. 열 때만 만든다.
import { ConfirmDialog } from '../../components/ConfirmDialog';

export function EmptyTrashDialog({ count, pending, onCancel, onConfirm }: {
  count: number;
  pending: boolean;
  onCancel(): void;
  onConfirm(): void;
}) {
  return (
    <ConfirmDialog open title="휴지통 비우기" confirmLabel="비우기" pending={pending}
      onCancel={onCancel} onConfirm={onConfirm}>
      <p>{`휴지통의 메모 ${count}개를 완전히 삭제합니다. 되돌릴 수 없습니다.`}</p>
    </ConfirmDialog>
  );
}
