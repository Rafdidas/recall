// 앱 창 닫기 요청이 올 때 열려 있던 잠금 대화상자(DLG-10~13)를 실제 App에서 확인한다.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { makeSecretMark } from '../../lib/secretMark';
import * as kit from '../trash/trashTestKit';

const windowApi = vi.hoisted(() => ({ onCloseRequested: vi.fn(), destroy: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => windowApi }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

const UNSAVED = '저장하지 않은 변경이 있습니다';
let closeHandler: (event: { preventDefault(): void }) => void;
beforeEach(() => {
  windowApi.onCloseRequested.mockImplementation(async (fn) => { closeHandler = fn; return vi.fn(); });
  windowApi.destroy.mockResolvedValue(undefined);
  kit.setup();
  kit.state.notes[0].body = `앞 ${makeSecretMark(7)} 뒤`;
});
afterEach(kit.teardown);

async function startDirty() {
  await kit.start();
  kit.beginEdit();
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '쓰던 제목' } });
}
async function requestClose() {
  await act(async () => { closeHandler({ preventDefault: vi.fn() }); });
}
async function onlyUnsaved() {
  const box = await screen.findByRole('dialog', { name: UNSAVED });
  await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1));
  return box;
}

it.each([
  ['notSet', '복구 비밀번호 정하기'],
  ['needsPassword', '복구 비밀번호 입력'],
])('%s의 창이 열려 있어도 닫기 요청에는 DLG-1만 보인다', async (state, title) => {
  kit.state.override.get_vault_status = () => Promise.resolve({ state, secretCount: 0, autoBackupCount: 0 });
  await startDirty();
  const view = kit.editor();
  act(() => view.dispatch({ selection: { anchor: 0, head: 1 } }));
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: '비밀번호 잠그기' })); });
  await screen.findByRole('dialog', { name: title });
  await requestClose();
  await onlyUnsaved();
});

it.each(['값 바꾸기', '잠금 해제'])('%s 창은 DLG-1을 취소한 뒤 다시 나타나지 않는다', async (name) => {
  await startDirty();
  const chip = kit.editor().contentDOM.querySelector('.secret-chip-editor')!;
  act(() => { chip.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })); });
  const menu = await screen.findByRole('menu', { name: '잠긴 값 메뉴' });
  await act(async () => { fireEvent.click(within(menu).getByRole('menuitem', { name: `${name}…` })); });
  await screen.findByRole('dialog', { name });
  await requestClose();
  const box = await onlyUnsaved();
  await act(async () => { fireEvent.click(await within(box).findByRole('button', { name: '취소' })); });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await kit.flush();
  expect(screen.queryByRole('dialog')).toBeNull();
});
