// DLG-6 영구 삭제 확인이다. 열 때만 만들어야 닫은 뒤 초점이 원래 자리로 간다.
import { ConfirmDialog } from '../../components/ConfirmDialog';

export function PermanentDeleteDialog({ title, pending, onCancel, onConfirm }: {
  title: string;
  pending: boolean;
  onCancel(): void;
  onConfirm(): void;
}) {
  return (
    <ConfirmDialog open title="영구 삭제" confirmLabel="영구 삭제" pending={pending}
      onCancel={onCancel} onConfirm={onConfirm}>
      <p className="break-all">{`'${title}'을(를) 완전히 삭제합니다. 되돌릴 수 없습니다.`}</p>
    </ConfirmDialog>
  );
}
