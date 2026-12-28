// 설정 테스트가 휴지통 테스트의 가짜 명령 위에 앱 정보를 더해 쓴다. 앱 코드에서는 가져다 쓰지 않는다.
import { fireEvent, screen, within, act } from '@testing-library/react';
import { expect, vi } from 'vitest';
import * as kit from '../trash/trashTestKit';

export const PATH = 'C:\\Users\\user\\AppData\\Roaming\\com.recall.desktop.dev\\recall.db';

export function settingsSetup() {
  kit.setup();
  const vaultStatus = () => Promise.resolve({ state: 'notSet', secretCount: 0, autoBackupCount: 0 });
  // override를 지우면 원래 값으로 돌아갈 수 있게 지우기 동작을 가로챈다.
  const info = () => Promise.resolve({ version: '0.1.0', dataFilePath: PATH });
  kit.state.override = new Proxy({} as typeof kit.state.override, {
    get: (target, key: string) => target[key] ?? (key === 'get_app_info' ? info : key === 'get_vault_status' ? vaultStatus : undefined),
  });
}

/**
 * 지연이 ms인 타이머를 기다리지 않고 바로 실행하는 함수를 돌려준다. 타이머를 걸기 전에 부른다.
 * vi.useFakeTimers()는 쓰지 않는다. motion이 잡아 둔 실제 requestAnimationFrame이 가짜 타이머에 걸리면
 * jsdom의 프레임이 영영 멈춰, 뒤의 테스트에서 Tooltip 위치 계산 등이 끝나지 않는다.
 */
export function captureTimer(ms: number) {
  const spy = vi.spyOn(globalThis, 'setTimeout');
  return () => {
    const call = spy.mock.calls.find((each) => each[1] === ms);
    expect(call).toBeTruthy();
    act(() => (call![0] as () => void)());
    spy.mockRestore();
  };
}

export const settingsButton = () => screen.getByRole('button', { name: '설정' });
export const dialog = () => screen.getByRole('dialog', { name: '설정' });
export const closeButton = (box: HTMLElement) =>
  within(box).getAllByRole('button', { name: '닫기' }).find((button) => button.textContent === '닫기')!;

export async function openSettings() {
  act(() => settingsButton().focus());
  fireEvent.click(settingsButton());
  return screen.findByRole('dialog', { name: '설정' });
}
