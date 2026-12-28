// 자동 백업의 수를 보여 주고, 확인(DLG-14)한 뒤 지운다.
import { useRef, useState } from 'react';
import type { AppError } from '../../api/types';
import { deleteAutoBackups } from '../../api/vault';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Button } from '../../components/motion/button/base';
import { useToasts } from '../../state/useToasts';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2';

export function AutoBackups({ count, disabled, onDone }: {
  count: number;
  disabled: boolean;
  onDone(button: HTMLElement): void;
}) {
  const { showInfo, showError } = useToasts();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const trigger = useRef<HTMLButtonElement | null>(null);

  async function remove() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      const { deletedCount, failedCount } = await deleteAutoBackups();
      if (failedCount > 0) showError(`자동 백업 ${failedCount}개를 지우지 못했습니다`);
      else showInfo(`자동 백업 ${deletedCount}개를 지웠습니다`);
    } catch (error) {
      showError((error as AppError).message);
    } finally {
      busy.current = false;
      setPending(false);
      setConfirming(false);
      if (trigger.current) onDone(trigger.current);
    }
  }

  return (
    <>
      {count > 0 ? (
        <div className="mt-4">
          <p>자동 백업 {count}개</p>
          <p className="text-xs text-muted-foreground">잠그기 전의 비밀번호가 들어 있을 수 있습니다.</p>
          <Button size="sm" variant="outline" className={`mt-2 ${FOCUS}`} disabled={disabled}
            onClick={(event) => { trigger.current = event.currentTarget; setConfirming(true); }}>
            자동 백업 지우기
          </Button>
        </div>
      ) : null}
      {/* 열 때 만든다. 늘 두면 초점을 돌려줄 버튼을 창이 초점을 가져간 뒤에 기억한다. */}
      {confirming ? (
        <ConfirmDialog open title="자동 백업 지우기" confirmLabel="지우기" pending={pending}
          onCancel={() => setConfirming(false)} onConfirm={() => void remove()}>
          앱이 만든 자동 백업 {count}개를 지웁니다. 잠그기 전의 비밀번호가 들어 있을 수 있는 파일입니다. 되돌릴 수 없습니다. 직접 내보낸 파일은 지워지지 않습니다.
        </ConfirmDialog>
      ) : null}
    </>
  );
}
