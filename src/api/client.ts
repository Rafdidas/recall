// 명령 입력을 Tauri 계약에 맞게 전달한다.
import { invoke } from '@tauri-apps/api/core';
export function call<T>(command: string, input?: object): Promise<T> {
  return input === undefined ? invoke<T>(command) : invoke<T>(command, { input });
}
