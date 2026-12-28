// 설정의 「비밀번호 잠금」 묶음: 잠긴 값의 상태, 복구 비밀번호, 자동 백업 지우기를 맡는다.
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useVaultStatus } from '../../api/queries';
import type { AppError, VaultStatus } from '../../api/types';
import { QueryError } from '../../components/QueryError';
import { Button } from '../../components/motion/button/base';
import { useToasts } from '../../state/useToasts';
import { useVault } from '../vault/VaultProvider';
import { AutoBackups } from './AutoBackups';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2';

export function VaultSection({ disabled, fallbackFocus }: {
  disabled: boolean;
  /** 누른 버튼이 사라졌을 때 초점을 받을 곳. */
  fallbackFocus: RefObject<HTMLElement | null>;
}) {
  const status = useVaultStatus();
  // 누른 버튼. 동작이 끝나면 이 버튼으로 초점을 돌려놓는다.
  const [returning, setReturning] = useState<{ button: HTMLElement } | null>(null);

  useEffect(() => {
    if (!returning) return;
    // 닫힌 창이 초점을 돌려놓고 화면이 새 상태로 바뀐 뒤에 정한다.
    const timer = setTimeout(() => {
      const { button } = returning;
      (button.isConnected ? button : fallbackFocus.current)?.focus();
    }, 0);
    return () => clearTimeout(timer);
  }, [returning, fallbackFocus]);

  // 상태를 다시 읽은 뒤 초점을 돌려놓는다.
  async function reload(button: HTMLElement) {
    await status.refetch();
    setReturning({ button });
  }

  return (
    <section className="mt-6">
      <h3 className="text-xs text-muted-foreground">비밀번호 잠금</h3>
      {status.data ? (
        <>
          <RecoveryPassword status={status.data} disabled={disabled} onDone={reload} />
          <AutoBackups count={status.data.autoBackupCount} disabled={disabled} onDone={reload} />
        </>
      ) : status.isError ? (
        <QueryError message="잠금 상태를 불러오지 못했습니다" retryLabel="다시 시도"
          onRetry={() => void status.refetch()} />
      ) : null}
    </section>
  );
}

function RecoveryPassword({ status, disabled, onDone }: {
  status: VaultStatus;
  disabled: boolean;
  onDone(button: HTMLElement): void;
}) {
  const { changePassword, prepare } = useVault();
  const { showInfo, showError } = useToasts();
  const busy = useRef(false);

  if (status.state === 'notSet') {
    return <p className="mt-2">메모에서 글자를 선택하고 우클릭하면 비밀번호를 잠글 수 있습니다</p>;
  }
  const ready = status.state === 'ready';

  async function start(button: HTMLElement) {
    if (busy.current) return;
    busy.current = true;
    try {
      if (!ready) await prepare();
      else if (await changePassword()) showInfo('복구 비밀번호를 바꿨습니다. 백업을 새로 내보내세요');
    } catch (error) {
      showError((error as AppError).message);
    } finally {
      busy.current = false;
      onDone(button);
    }
  }

  return (
    <>
      <p className="mt-2">
        잠긴 값 {status.secretCount}개 · {ready ? '이 PC에서 자동으로 열림' : '복구 비밀번호가 필요합니다'}
      </p>
      {/* key가 달라야 상태가 바뀔 때 누른 버튼이 사라진 것으로 본다. */}
      <Button key={status.state} size="sm" variant="outline" className={`mt-2 ${FOCUS}`} disabled={disabled}
        onClick={(event) => void start(event.currentTarget)}>
        {ready ? '복구 비밀번호 바꾸기' : '복구 비밀번호 입력'}
      </Button>
    </>
  );
}
