// 열기 응답이 화면에 그려지기 전에 휴지통 명령이 끝나는 순서를 확인한다(F-13 ~ F-15).
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as kit from './trashTestKit';
const { EMPTY, row, noRow, state } = kit;

const windowApi = vi.hoisted(() => ({ onCloseRequested: vi.fn(), destroy: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => windowApi }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
beforeEach(() => {
  windowApi.onCloseRequested.mockResolvedValue(vi.fn());
  kit.setup();
});
afterEach(kit.teardown);

/** 열기(get_note)와 휴지통 명령을 붙잡아 두고, 렌더 없이 열기 → 명령 순서로 끝낸다. */
function hold(id: number, command: string) {
  const open = kit.deferred();
  const done = kit.deferred();
  state.override.get_note = (input) =>
    input.id === id && input.recordView ? open.promise : (undefined as never);
  state.override[command] = (input) => done.promise.then(() => kit.backend(command, input));
  return (deletedAt: number | null) => act(async () => {
    open.resolve({ ...state.notes.find((note) => note.id === id)!, deletedAt });
    done.resolve();
    // 콜백이 끝나기 전에는 React가 그리지 않는다. 두 응답의 후속 처리가 모두 끝날 때까지 콜백을 붙잡는다.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });
}

it('행을 누르고 바로 Delete를 누르면 그려지기 전의 열기 응답도 상세에서 비운다', async () => {
  await kit.start();
  const finish = hold(11, 'trash_note');
  fireEvent.click(row('둘째'));
  kit.press(row('둘째'), 'Delete');
  await finish(1);
  await noRow('둘째');
  await kit.flush();
  expect(within(kit.detail()).queryByText('둘째 메모 본문')).toBeNull();
  expect(screen.getByText(EMPTY)).toBeTruthy();
});

it('휴지통 메모를 열자마자 복원하면 DTL-3을 남기지 않는다', async () => {
  await kit.startTrash();
  const finish = hold(21, 'restore_note');
  fireEvent.click(row('낡은'));
  await kit.choose('낡은', '복원');
  await finish(1);
  await noRow('낡은');
  await kit.flush();
  expect(within(kit.detail()).queryByText('낡은 메모 본문')).toBeNull();
  expect(screen.getByText(EMPTY)).toBeTruthy();
});

it('휴지통 메모를 열자마자 비우면 DTL-3을 남기지 않는다', async () => {
  await kit.startTrash(null);
  const finish = hold(21, 'empty_trash');
  fireEvent.click(row('낡은'));
  fireEvent.click(within(kit.list()).getByRole('button', { name: '휴지통 비우기' }));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '비우기' }));
  await finish(1);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await kit.flush();
  expect(screen.getByText(EMPTY)).toBeTruthy();
});
