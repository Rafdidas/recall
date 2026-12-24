// 휴지통의 확인창(DLG-6·7) 가운데 지금 열 것을 고른다.
import { EmptyTrashDialog } from './EmptyTrashDialog';
import { PermanentDeleteDialog } from './PermanentDeleteDialog';
import type { TrashDialog } from './useTrashConfirm';

export function TrashDialogs({ dialog, pending, onCancel, onConfirm }: {
  dialog: TrashDialog | null;
  pending: boolean;
  onCancel(): void;
  onConfirm(): void;
}) {
  if (dialog?.kind === 'delete') {
    return <PermanentDeleteDialog title={dialog.title} pending={pending} onCancel={onCancel} onConfirm={onConfirm} />;
  }
  if (dialog?.kind === 'empty') {
    return <EmptyTrashDialog count={dialog.count} pending={pending} onCancel={onCancel} onConfirm={onConfirm} />;
  }
  return null;
}
