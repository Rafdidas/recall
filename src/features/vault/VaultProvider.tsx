// 잠긴 열쇠를 한 번 열고 중단된 동작을 한 번 이어서 실행한다.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppError } from '../../api/types';
import { getVaultStatus } from '../../api/vault';
import { RecoveryDialog } from './RecoveryDialog';
import { SetPasswordDialog } from './SetPasswordDialog';

type Result<T> = { status: 'done'; value: T } | { status: 'cancelled' };
type VaultControl = { run<T>(action: () => Promise<T>): Promise<Result<T>>; prepare(): Promise<boolean>; changePassword(): Promise<boolean>; cancel(): void; open: boolean };
const Context = createContext<VaultControl | null>(null);

// 앱 전체에서 하나의 복구 입력 창을 공유한다.
export function VaultProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<null | 'unlock' | 'set' | 'change'>(null);
  const waiting = useRef<((opened: boolean) => void) | null>(null);
  const preparing = useRef(false);
  // cancel()을 부를 때마다 늘어난다. 그전에 시작한 요청은 창을 새로 열지 않는다.
  const cancelled = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; waiting.current?.(false); waiting.current = null; };
  }, []);
  const finish = useCallback((opened: boolean) => {
    const resolve = waiting.current;
    waiting.current = null;
    setDialog(null);
    resolve?.(opened);
  }, []);
  const cancel = useCallback(() => {
    cancelled.current += 1;
    finish(false);
  }, [finish]);
  // 창 하나를 열고 닫힐 때까지 기다린다.
  const ask = useCallback((kind: 'unlock' | 'set' | 'change') =>
    new Promise<boolean>((resolve) => { waiting.current = resolve; setDialog(kind); }), []);
  const run = useCallback(async <T,>(action: () => Promise<T>): Promise<Result<T>> => {
    if (waiting.current) return { status: 'cancelled' };
    const started = cancelled.current;
    try {
      return { status: 'done', value: await action() };
    } catch (error) {
      if ((error as AppError)?.code !== 'VAULT_LOCKED') throw error;
      if (!mounted.current || waiting.current || started !== cancelled.current) return { status: 'cancelled' };
      const opened = await ask('unlock');
      if (!opened || !mounted.current) return { status: 'cancelled' };
      return { status: 'done', value: await action() };
    }
  }, [ask]);
  const prepare = useCallback(async (): Promise<boolean> => {
    if (!mounted.current || waiting.current || preparing.current) return false;
    preparing.current = true;
    const started = cancelled.current;
    try {
      const status = await getVaultStatus();
      if (!mounted.current || waiting.current || started !== cancelled.current) return false;
      if (status.state === 'ready') return true;
      return await ask(status.state === 'notSet' ? 'set' : 'unlock');
    } finally {
      preparing.current = false;
    }
  }, [ask]);
  // 복구 비밀번호를 바꾼다. 이 PC에서 열리지 않으면 먼저 복구 비밀번호를 입력받는다.
  const changePassword = useCallback(async (): Promise<boolean> => {
    if (!mounted.current || waiting.current || preparing.current) return false;
    preparing.current = true;
    const started = cancelled.current;
    const stopped = () => !mounted.current || waiting.current !== null || started !== cancelled.current;
    try {
      const status = await getVaultStatus();
      if (stopped() || status.state === 'notSet') return false;
      if (status.state === 'needsPassword') {
        const opened = await ask('unlock');
        if (!opened || stopped()) return false;
      }
      return await ask('change');
    } finally {
      preparing.current = false;
    }
  }, [ask]);
  const open = dialog !== null;
  const value = useMemo(() => ({ run, prepare, changePassword, cancel, open }), [run, prepare, changePassword, cancel, open]);
  return <Context.Provider value={value}>{children}
    {dialog === 'unlock' && <RecoveryDialog onFinish={finish} />}
    {(dialog === 'set' || dialog === 'change') && <SetPasswordDialog mode={dialog} onFinish={finish} />}
  </Context.Provider>;
}

// 잠금 오류를 복구 입력으로 처리하는 동작을 돌려준다.
export function useVault() {
  const value = useContext(Context);
  if (!value) throw new Error('VaultProvider가 필요합니다');
  return value;
}
