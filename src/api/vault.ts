import { call } from './client';
import type { DeletedBackups, VaultStatus } from './types';

// 복구 비밀번호와 잠긴 값의 상태를 읽는다.
export const getVaultStatus = () => call<VaultStatus>('get_vault_status');

// 복구 비밀번호를 정하거나 바꾼다.
export const setRecoveryPassword = (input: { password: string }) =>
  call<void>('set_recovery_password', input);

// 복구 비밀번호로 이 PC에서 열쇠를 연다.
export const unlockVault = (input: { password: string }) => call<void>('unlock_vault', input);

// 앱이 만든 자동 백업을 지운다.
export const deleteAutoBackups = () => call<DeletedBackups>('delete_auto_backups');
