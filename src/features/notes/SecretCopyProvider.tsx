import { useCallback, type ReactNode } from 'react';
import { copyWithSecrets } from '../../api/secrets';
import type { AppError } from '../../api/types';
import { SecretCopyContext } from '../../components/SecretChip';
import { useVault } from '../vault/VaultProvider';
import { useToasts } from '../../state/useToasts';

// 칩과 코드 블록에 Rust 복사 동작과 결과 알림을 제공한다.
export function SecretCopyProvider({ children }: { children: ReactNode }) {
  const { showInfo, showError } = useToasts();
  const { run } = useVault();
  const copy = useCallback(async (text: string, kind: 'chip' | 'code') => {
    try {
      const result = await run(() => copyWithSecrets({ text, newSecrets: [] }));
      if (result.status === 'cancelled') return false;
      showInfo(kind === 'chip'
        ? '비밀번호를 복사했습니다. 30초 뒤 지워집니다'
        : '비밀번호가 포함되었습니다. 30초 뒤 지워집니다');
      return true;
    } catch (error) {
      showError((error as AppError).message);
      throw error;
    }
  }, [showInfo, showError, run]);

  return <SecretCopyContext.Provider value={copy}>{children}</SecretCopyContext.Provider>;
}
