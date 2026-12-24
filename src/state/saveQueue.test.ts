// 저장 요청의 순서와 실패 후 진행을 확인한다.
import { expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { createSaveQueue } from './saveQueue';
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

it('진행 중에는 마지막 값만 기다리고 실패해도 계속 저장한다', async () => {
  let reject!: (error: unknown) => void;
  vi.mocked(invoke)
    .mockImplementationOnce(
      () =>
        new Promise((_, fail) => {
          reject = fail;
        }),
    )
    .mockResolvedValue(undefined);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const queue = createSaveQueue();
  queue({ lastList: { kind: 'home' }, lastNoteId: 1 });
  queue({ lastList: { kind: 'home' }, lastNoteId: 2 });
  queue({ lastList: { kind: 'home' }, lastNoteId: 3 });
  expect(invoke).toHaveBeenCalledTimes(1);
  reject({ code: 'INTERNAL', message: '비공개' });
  await vi.waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
  expect(invoke).toHaveBeenLastCalledWith('save_app_state', {
    input: { lastList: { kind: 'home' }, lastNoteId: 3 },
  });
  expect(warn).toHaveBeenCalledWith('INTERNAL');
  warn.mockRestore();
});
