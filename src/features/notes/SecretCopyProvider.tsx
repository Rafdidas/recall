import { useCallback, type ReactNode } from 'react';
import { copyWithSecrets } from '../../api/secrets';
import type { AppError } from '../../api/types';
import { SecretCopyContext } from '../../components/SecretChip';
import { useToasts } from '../../state/useToasts';

// 칩과 코드 블록에 Rust 복사 동작과 결과 알림을 제공한다.
export function SecretCopyProvider({ children }: { children: ReactNode }) {
  const { showInfo, showError } = useToasts();
  const copy = useCallback(async (text: string, kind: 'chip' | 'code') => {
    try {
      await copyWithSecrets({ text, newSecrets: [] });
      showInfo(kind === 'chip'
        ? '비밀번호를 복사했습니다. 30초 뒤 지워집니다'
        : '비밀번호가 포함되었습니다. 30초 뒤 지워집니다');
    } catch (error) {
      showError((error as AppError).message);
      throw error;
    }
  }, [showInfo, showError]);

  return <SecretCopyContext.Provider value={copy}>{children}</SecretCopyContext.Provider>;
}
