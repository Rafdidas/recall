import { call } from './client';
import type { NewSecret } from './types';

// 표시를 Rust에서 풀어 클립보드에 복사한다.
export const copyWithSecrets = (input: { text: string; newSecrets: NewSecret[] }) =>
  call<void>('copy_with_secrets', input);

// 잠긴 값 하나를 화면에 보여 주기 위해 읽는다.
export const revealSecret = (input: { id: number }) =>
  call<{ value: string }>('reveal_secret', input);

// 저장 전 평문 흔적을 정리한다.
export const cleanOldText = () => call<void>('clean_old_text');
