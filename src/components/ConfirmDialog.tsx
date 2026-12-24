// [취소]와 위험 동작 하나를 묻는 확인창이다.
import { useRef, type ReactNode } from 'react';
import { Button } from './motion/button/base';
import { Dialog } from './Dialog';

export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  onCancel,
  onConfirm,
  pending = false,
  disabled = false,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onCancel(): void;
  onConfirm(): void;
  pending?: boolean;
  disabled?: boolean;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <Dialog open={open} title={title} width={400} onCancel={onCancel} pending={pending} initialFocus={cancel}>
      <div className="mt-4">{children}</div>
      <div className="mt-6 flex justify-end gap-2">
        <Button ref={cancel} size="sm" variant="outline" disabled={pending} onClick={onCancel}>
          취소
        </Button>
        <Button
          size="sm"
          className="bg-destructive text-background hover:bg-destructive/90"
          disabled={pending || disabled}
          onClick={onConfirm}
        >
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}
