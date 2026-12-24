import { StrictMode, type ReactNode } from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useCloseGuard } from './useCloseGuard';

const windowApi = vi.hoisted(() => ({ onCloseRequested: vi.fn(), destroy: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => windowApi }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

// TC-APP-12: 저장 중 닫기를 막고 변경 중에는 확인을 통해서만 닫는다.
it('창 닫기 요청을 확인한다', async () => {
  let handler!: (event: { preventDefault(): void }) => void;
  windowApi.onCloseRequested.mockImplementation(async (fn) => { handler = fn; return vi.fn(); });
  windowApi.destroy.mockResolvedValue(undefined);
  const guard = vi.fn();
  const showError = vi.fn();
  let state = { isSaving: false, confirming: false, isDirty: true };
  const wrapper = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>;
  renderHook(() => useCloseGuard(() => state, guard, showError, () => Promise.resolve()), { wrapper });
  await waitFor(() => expect(handler).toBeDefined());
  const event = { preventDefault: vi.fn() };
  act(() => handler(event));
  expect(event.preventDefault).toHaveBeenCalledTimes(1);
  expect(guard).toHaveBeenCalledTimes(1);
  state = { isSaving: false, confirming: false, isDirty: false };
  await act(async () => { guard.mock.calls[0][0](); await Promise.resolve(); });
  expect(windowApi.destroy).toHaveBeenCalledTimes(1);
  state = { isSaving: true, confirming: false, isDirty: true };
  act(() => handler(event));
  expect(guard).toHaveBeenCalledTimes(1);
});

// TC-APP-12: 확인창이 열려 있으면 다시 닫기를 무시하고 변경이 없으면 막지 않는다.
it('확인창과 변경 없음의 닫기 요청을 처리한다', async () => {
  let handler!: (event: { preventDefault(): void }) => void;
  windowApi.onCloseRequested.mockImplementation(async (fn) => { handler = fn; return vi.fn(); });
  let state = { isSaving: false, confirming: true, isDirty: true };
  const guard = vi.fn();
  renderHook(() => useCloseGuard(() => state, guard, vi.fn(), () => Promise.resolve()));
  await waitFor(() => expect(handler).toBeDefined());
  const event = { preventDefault: vi.fn() };
  act(() => { handler(event); handler(event); });
  expect(event.preventDefault).toHaveBeenCalledTimes(2);
  expect(guard).not.toHaveBeenCalled();
  state = { isSaving: false, confirming: false, isDirty: false };
  act(() => handler(event));
  expect(event.preventDefault).toHaveBeenCalledTimes(2);
});

// TC-APP-12: 등록이 늦게 끝나도 언마운트한 구독은 바로 해제한다.
it('늦게 완료된 창 이벤트 등록을 해제한다', async () => {
  let finish!: (remove: () => void) => void;
  const remove = vi.fn();
  windowApi.onCloseRequested.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  const hook = renderHook(() => useCloseGuard(
    () => ({ isSaving: false, confirming: false, isDirty: false }), vi.fn(), vi.fn(), () => Promise.resolve(),
  ));
  await waitFor(() => expect(finish).toBeDefined());
  hook.unmount();
  await act(async () => { finish(remove); await Promise.resolve(); });
  expect(remove).toHaveBeenCalledOnce();
});

// TC-APP-12: 저장이 늦거나 실패해도 닫고, 대기 중 새 변경이 생기면 닫지 않는다.
it.each(['timeout', 'failure', 'new draft'] as const)('%s 대기 종료를 처리한다', async (caseName) => {
  vi.useFakeTimers();
  let handler!: (event: { preventDefault(): void }) => void;
  windowApi.onCloseRequested.mockImplementation(async (fn) => { handler = fn; return vi.fn(); });
  windowApi.destroy.mockResolvedValue(undefined);
  let dirty = true;
  const guard = vi.fn((action: () => void) => { dirty = false; action(); });
  const wait = caseName === 'failure'
    ? vi.fn().mockRejectedValue(new Error('화면 상태 저장 실패'))
    : vi.fn(() => new Promise<void>(() => {}));
  renderHook(() => useCloseGuard(
    () => ({ isSaving: false, confirming: false, isDirty: dirty }), guard, vi.fn(), wait,
  ));
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  const event = { preventDefault: vi.fn() };
  act(() => handler(event));
  if (caseName === 'new draft') dirty = true;
  await act(async () => { await vi.advanceTimersByTimeAsync(1001); });
  expect(windowApi.destroy).toHaveBeenCalledTimes(caseName === 'new draft' ? 0 : 1);
  vi.useRealTimers();
});
