// 마지막 화면 저장을 직렬화하고 대기 중인 중간 값을 생략한다.
import { saveAppState } from '../api/app';
import type { AppState } from '../api/types';

export function createSaveQueue() {
  let running = false;
  let pending: AppState | null = null;
  let waiters: Array<() => void> = [];
  async function drain() {
    running = true;
    // 이전 저장이 끝난 뒤에만 다음 값을 보내 최종 순서를 보장한다.
    while (pending !== null) {
      const value = pending;
      pending = null;
      try {
        await saveAppState(value);
      } catch (error) {
        const code = (error as { code?: unknown })?.code;
        console.warn(typeof code === 'string' ? code : 'INTERNAL');
      }
    }
    running = false;
    const completed = waiters;
    waiters = [];
    completed.forEach((resolve) => resolve());
  }

  function enqueue(value: AppState) {
    pending = value;
    if (!running) void drain();
  }

  function whenSaved() {
    return running ? new Promise<void>((resolve) => waiters.push(resolve)) : Promise.resolve();
  }

  return Object.assign(enqueue, { whenSaved });
}
