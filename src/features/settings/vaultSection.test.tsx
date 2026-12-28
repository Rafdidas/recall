// 설정의 「비밀번호 잠금」 묶음과 DLG-10, 11, 14가 설정 위에 겹칠 때를 실제 App과 가짜 명령으로 확인한다.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as kit from '../trash/trashTestKit';
import { closeButton, dialog, openSettings, settingsSetup } from './settingsTestKit';

const windowApi = vi.hoisted(() => ({ onCloseRequested: vi.fn(), destroy: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => windowApi }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

let vault: { state: string; secretCount: number; autoBackupCount: number };
beforeEach(() => {
  windowApi.onCloseRequested.mockResolvedValue(vi.fn());
  settingsSetup();
  vault = { state: 'ready', secretCount: 12, autoBackupCount: 2 };
  kit.state.override.get_vault_status = () => Promise.resolve({ ...vault });
});
afterEach(kit.teardown);

const PASSWORD = '지어낸 긴 복구 비밀번호';
const button = (box: HTMLElement, name: string) => within(box).getByRole('button', { name }) as HTMLButtonElement;
const found = (box: HTMLElement, name: string) => within(box).findByRole('button', { name });
const named = (name: string) => screen.queryByRole('dialog', { name });
const toast = async (text: string) => expect((await screen.findAllByText(text)).length).toBeGreaterThan(0);
const escape = () => fireEvent.keyDown(document.activeElement ?? window, { key: 'Escape' });
async function open() {
  await kit.start();
  return openSettings();
}
async function press(target: HTMLElement) {
  act(() => target.focus());
  await act(async () => { fireEvent.click(target); });
}
async function fillNewPassword() {
  fireEvent.change(await screen.findByLabelText('복구 비밀번호 (12자 이상)'), { target: { value: PASSWORD } });
  fireEvent.change(screen.getByLabelText('한 번 더 입력'), { target: { value: PASSWORD } });
}
async function submit(name: string) {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
}

// TC-SEC-39: 정하기 전에는 안내만 있고 바꾸기·입력 버튼이 없다. 백업이 없으면 지우기도 없다.
it('notSet의 문구를 보여 준다', async () => {
  vault = { state: 'notSet', secretCount: 0, autoBackupCount: 0 };
  const box = await open();
  expect(await within(box).findByText('메모에서 글자를 선택하고 우클릭하면 비밀번호를 잠글 수 있습니다')).toBeTruthy();
  expect(within(box).queryByRole('button', { name: /복구 비밀번호/ })).toBeNull();
  expect(within(box).queryByRole('button', { name: '자동 백업 지우기' })).toBeNull();
  expect(within(box).queryByText(/자동 백업/)).toBeNull();
});

// TC-SEC-39: 상태에 맞는 문구와 버튼, 내보내기 아래의 보조 글자.
it.each([
  ['ready', '잠긴 값 12개 · 이 PC에서 자동으로 열림', '복구 비밀번호 바꾸기'],
  ['needsPassword', '잠긴 값 12개 · 복구 비밀번호가 필요합니다', '복구 비밀번호 입력'],
])('%s의 문구와 버튼', async (state, text, name) => {
  vault.state = state;
  const box = await open();
  expect(await within(box).findByText(text)).toBeTruthy();
  expect(button(box, name)).toBeTruthy();
  expect(within(box).getByText('자동 백업 2개')).toBeTruthy();
  expect(within(box).getByText('잠그기 전의 비밀번호가 들어 있을 수 있습니다.')).toBeTruthy();
  expect(within(box).getByText('잠긴 값만 암호화되어 있습니다. 나머지 메모는 파일을 가진 사람이 읽을 수 있습니다.')).toBeTruthy();
  const headings = within(box).getAllByRole('heading', { level: 3 }).map((each) => each.textContent);
  expect(headings).toEqual(['데이터', '비밀번호 잠금', '정보']);
});

// TC-SEC-39: 읽는 중에는 자리만 있고, 실패하면 다시 시도한다.
it('읽는 중과 실패', async () => {
  const pending = kit.deferred();
  kit.state.override.get_vault_status = () => pending.promise;
  const box = await open();
  expect(within(box).getByRole('heading', { name: '비밀번호 잠금' })).toBeTruthy();
  expect(within(box).queryByText(/잠긴 값 \d/)).toBeNull();
  await act(async () => pending.reject({ code: 'INTERNAL', message: '실패', field: null }));
  expect(await within(box).findByText('잠금 상태를 불러오지 못했습니다')).toBeTruthy();
  kit.state.override.get_vault_status = () => Promise.resolve({ ...vault });
  fireEvent.click(button(box, '다시 시도'));
  expect(await within(box).findByText('잠긴 값 12개 · 이 PC에서 자동으로 열림')).toBeTruthy();
});

// TC-SEC-39: 설정을 열 때마다 새로 읽는다.
it('다시 열면 새 상태를 읽는다', async () => {
  const box = await open();
  await within(box).findByText('자동 백업 2개');
  fireEvent.click(closeButton(box));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  vault.autoBackupCount = 5;
  expect(await within(await openSettings()).findByText('자동 백업 5개')).toBeTruthy();
  expect(kit.count('get_vault_status')).toBe(2);
});

// TC-SEC-41: 바꾸면 새로 내보내라고 알리고 설정과 누른 버튼으로 돌아온다.
it('복구 비밀번호를 바꾼다', async () => {
  const box = await open();
  const change = await found(box, '복구 비밀번호 바꾸기');
  await press(change);
  await screen.findByRole('dialog', { name: '복구 비밀번호 바꾸기' });
  await fillNewPassword();
  await submit('바꾸기');
  await toast('복구 비밀번호를 바꿨습니다. 백업을 새로 내보내세요');
  expect(kit.inputs('set_recovery_password')).toEqual([{ password: PASSWORD }]);
  await waitFor(() => expect(named('복구 비밀번호 바꾸기')).toBeNull());
  expect(dialog()).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(change));
});

// TC-SEC-41: 그 사이 열 수 없게 됐으면 복구 비밀번호를 먼저 묻고 이어서 바꾼다.
it('needsPassword면 입력을 거쳐 바꾼다', async () => {
  const box = await open();
  const change = await found(box, '복구 비밀번호 바꾸기');
  vault.state = 'needsPassword';
  kit.state.override.unlock_vault = async () => { vault.state = 'ready'; };
  await press(change);
  fireEvent.change(await screen.findByLabelText('복구 비밀번호'), { target: { value: PASSWORD } });
  await submit('열기');
  await screen.findByRole('dialog', { name: '복구 비밀번호 바꾸기' });
  await kit.flush();
  expect(named('복구 비밀번호 바꾸기')!.contains(document.activeElement)).toBe(true);
  await fillNewPassword();
  await submit('바꾸기');
  await toast('복구 비밀번호를 바꿨습니다. 백업을 새로 내보내세요');
  expect(dialog()).toBeTruthy();
  await waitFor(() => expect(dialog().contains(document.activeElement)).toBe(true));
});

// 입력에 성공하면 [입력] 버튼이 사라지므로 설정의 [닫기]로 돌아간다. 취소하면 누른 버튼이다.
it.each(['취소', '열기'])('복구 비밀번호 입력에서 %s', async (choice) => {
  vault.state = 'needsPassword';
  kit.state.override.unlock_vault = async () => { vault.state = 'ready'; };
  const box = await open();
  const enter = await found(box, '복구 비밀번호 입력');
  await press(enter);
  await screen.findByRole('dialog', { name: '복구 비밀번호 입력' });
  if (choice === '열기') fireEvent.change(screen.getByLabelText('복구 비밀번호'), { target: { value: PASSWORD } });
  await submit(choice);
  await waitFor(() => expect(named('복구 비밀번호 입력')).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(choice === '취소' ? enter : closeButton(box)));
  expect(dialog()).toBeTruthy();
});

// Esc와 ×는 맨 위 창만 닫는다.
it.each([
  ['ready', '복구 비밀번호 바꾸기', '복구 비밀번호 바꾸기'],
  ['needsPassword', '복구 비밀번호 입력', '복구 비밀번호 입력'],
  ['ready', '자동 백업 지우기', '자동 백업 지우기'],
])('%s의 %s 창에서 Esc는 그 창만 닫는다', async (state, name, title) => {
  vault.state = state;
  const box = await open();
  const trigger = await found(box, name);
  await press(trigger);
  const top = await screen.findByRole('dialog', { name: title });
  await kit.flush();
  expect(top.contains(document.activeElement)).toBe(true);
  escape();
  await waitFor(() => expect(named(title)).toBeNull());
  await kit.flush();
  expect(dialog()).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(trigger));
});

// 위 창이 진행 중이어서 Esc를 받지 않을 때 아래의 설정 창이 대신 닫히면 안 된다.
it.each([
  ['delete_auto_backups', '자동 백업 지우기'],
  ['set_recovery_password', '복구 비밀번호 바꾸기'],
])('%s 진행 중의 Esc는 어느 창도 닫지 않는다', async (command, name) => {
  const pending = kit.deferred();
  kit.state.override[command] = () => pending.promise;
  const box = await open();
  await press(await found(box, name));
  const top = await screen.findByRole('dialog', { name });
  if (command === 'delete_auto_backups') await submit('지우기');
  else {
    await fillNewPassword();
    await submit('바꾸기');
  }
  await kit.flush();
  escape();
  fireEvent.keyDown(top, { key: 'Escape' });
  fireEvent.keyDown(window, { key: 'Escape' });
  await kit.flush();
  expect(named(name)).toBeTruthy();
  expect(dialog()).toBeTruthy();
  expect(top.contains(document.activeElement) || document.activeElement === document.body).toBe(true);
  await act(async () => pending.resolve({ deletedCount: 2, failedCount: 0 }));
  await waitFor(() => expect(named(name)).toBeNull());
  expect(dialog()).toBeTruthy();
});

// TC-SEC-40: DLG-14의 문구, 취소, 두 번 보내지 않기, 모두 지운 뒤의 알림과 초점.
it('자동 백업을 모두 지운다', async () => {
  const pending = kit.deferred();
  kit.state.override.delete_auto_backups = () => pending.promise;
  const box = await open();
  const trigger = await found(box, '자동 백업 지우기');
  await press(trigger);
  const confirm = await screen.findByRole('dialog', { name: '자동 백업 지우기' });
  expect((await within(confirm).findByText(/앱이 만든 자동 백업/)).textContent).toBe(
    '앱이 만든 자동 백업 2개를 지웁니다. 잠그기 전의 비밀번호가 들어 있을 수 있는 파일입니다. 되돌릴 수 없습니다. 직접 내보낸 파일은 지워지지 않습니다.');
  fireEvent.click(button(confirm, '지우기'));
  fireEvent.click(button(confirm, '지우기'));
  expect(button(confirm, '취소').disabled).toBe(true);
  fireEvent.click(within(confirm).getByText('×'));
  expect(named('자동 백업 지우기')).toBeTruthy();
  expect(kit.count('delete_auto_backups')).toBe(1);
  vault.autoBackupCount = 0;
  await act(async () => pending.resolve({ deletedCount: 2, failedCount: 0 }));
  await toast('자동 백업 2개를 지웠습니다');
  await waitFor(() => expect(within(box).queryByRole('button', { name: '자동 백업 지우기' })).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(closeButton(box)));
});

// TC-SEC-40: 일부 실패는 남은 개수를, 명령 실패는 오류 문구를 알린다.
it.each([
  ['일부 실패', () => Promise.resolve({ deletedCount: 1, failedCount: 1 }), '자동 백업 1개를 지우지 못했습니다'],
  ['명령 실패', () => Promise.reject({ code: 'INTERNAL', message: '지어낸 오류', field: null }), '지어낸 오류'],
])('%s를 알리고 누른 버튼으로 돌아온다', async (_name, result, message) => {
  kit.state.override.delete_auto_backups = result;
  const box = await open();
  const trigger = await found(box, '자동 백업 지우기');
  await press(trigger);
  await screen.findByRole('dialog', { name: '자동 백업 지우기' });
  await submit('지우기');
  await toast(message);
  await waitFor(() => expect(named('자동 백업 지우기')).toBeNull());
  expect(kit.count('get_vault_status')).toBe(2);
  await waitFor(() => expect(document.activeElement).toBe(trigger));
});

it('내보내는 동안에는 묶음의 버튼도 누를 수 없다', async () => {
  const pending = kit.deferred();
  kit.state.override.export_database = () => pending.promise;
  const box = await open();
  const change = await found(box, '복구 비밀번호 바꾸기');
  fireEvent.click(button(box, 'DB 파일 내보내기'));
  expect((change as HTMLButtonElement).disabled).toBe(true);
  expect(button(box, '자동 백업 지우기').disabled).toBe(true);
  await act(async () => pending.resolve(null));
  expect((change as HTMLButtonElement).disabled).toBe(false);
});
