// 잠긴 열쇠를 한 번 열고 중단된 동작을 한 번 이어서 실행한다.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AppError } from '../../api/types';
import { RecoveryDialog } from './RecoveryDialog';

type Result<T> = { status: 'done'; value: T } | { status: 'cancelled' };
type VaultControl = { run<T>(action: () => Promise<T>): Promise<Result<T>>; open: boolean };
const Context = createContext<VaultControl | null>(null);

// 앱 전체에서 하나의 복구 입력 창을 공유한다.
export function VaultProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const waiting = useRef<((opened: boolean) => void) | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; waiting.current?.(false); waiting.current = null; };
  }, []);
  const finish = useCallback((opened: boolean) => {
    const resolve = waiting.current;
    waiting.current = null;
    setOpen(false);
    resolve?.(opened);
  }, []);
  const run = useCallback(async <T,>(action: () => Promise<T>): Promise<Result<T>> => {
    if (waiting.current) return { status: 'cancelled' };
    try {
      return { status: 'done', value: await action() };
    } catch (error) {
      if ((error as AppError)?.code !== 'VAULT_LOCKED') throw error;
      if (!mounted.current || waiting.current) return { status: 'cancelled' };
      const opened = await new Promise<boolean>((resolve) => { waiting.current = resolve; setOpen(true); });
      if (!opened || !mounted.current) return { status: 'cancelled' };
      return { status: 'done', value: await action() };
    }
  }, []);
  const value = useMemo(() => ({ run, open }), [run, open]);
  return <Context.Provider value={value}>{children}{open && <RecoveryDialog onFinish={finish} />}</Context.Provider>;
}

// 잠금 오류를 복구 입력으로 처리하는 동작을 돌려준다.
export function useVault() {
  const value = useContext(Context);
  if (!value) throw new Error('VaultProvider가 필요합니다');
  return value;
}
