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

// TC-APP-12: 마지막 화면 저장이 모두 끝난 뒤 대기가 풀리고 실패해도 끝난다.
it('대기 중인 저장과 실패가 끝날 때까지 기다린다', async () => {
  let finish!: () => void;
  vi.mocked(invoke).mockReset().mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }))
    .mockRejectedValueOnce({ code: 'INTERNAL' });
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const queue = createSaveQueue();
  queue({ lastList: { kind: 'home' }, lastNoteId: 1 });
  queue({ lastList: { kind: 'home' }, lastNoteId: 2 });
  const done = vi.fn();
  const waiting = queue.whenSaved().then(done);
  await Promise.resolve();
  expect(done).not.toHaveBeenCalled();
  finish();
  await waiting;
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(done).toHaveBeenCalledOnce();
  warn.mockRestore();
});
