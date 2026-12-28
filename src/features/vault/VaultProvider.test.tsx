import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { VaultProvider, useVault } from './VaultProvider';
import { SecretCopyProvider } from '../notes/SecretCopyProvider';
import { SecretChip } from '../../components/SecretChip';
import { CodeBlock } from '../../components/CodeBlock';
import { PasswordInput } from '../../components/PasswordInput';
import { useShortcuts } from '../workspace/useShortcuts';
import { makeSecretMark } from '../../lib/secretMark';

const toast = vi.hoisted(() => ({ info: vi.fn(), error: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('../../state/useToasts', () => ({ useToasts: () => ({ showInfo: toast.info, showError: toast.error }) }));
const locked = { code: 'VAULT_LOCKED', message: '잠김' };
const unreadable = { code: 'SECRET_UNREADABLE', message: '읽을 수 없습니다' };
const mark = makeSecretMark(1);
const chip = () => screen.getByRole('button', { name: '잠긴 값, 복사' });
const password = () => screen.getByLabelText('복구 비밀번호') as HTMLInputElement;
const openDialog = async () => { fireEvent.click(chip()); await screen.findByRole('dialog'); };
const enter = async (value = '암호') => {
  fireEvent.change(password(), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: '열기' }));
};
function setup(code = false) {
  return render(<VaultProvider><SecretCopyProvider>{code
    ? <CodeBlock code={mark} language="text" onCopyError={() => {}} />
    : <SecretChip id={1} />}</SecretCopyProvider></VaultProvider>);
}
afterEach(() => { cleanup(); vi.resetAllMocks(); });

// TC-SEC-29: 열기 성공 뒤 원래 복사를 한 번만 다시 실행한다.
it('잠긴 복사를 열고 이어서 한 번 실행한다', async () => {
  vi.mocked(invoke).mockRejectedValueOnce(locked).mockResolvedValue(undefined);
  setup();
  await openDialog();
  await enter();
  await waitFor(() => expect(toast.info).toHaveBeenCalledTimes(1));
  expect(vi.mocked(invoke).mock.calls.filter(([name]) => name === 'copy_with_secrets')).toHaveLength(2);
  expect(chip().textContent).toContain('복사됨');
});

// TC-SEC-29: 취소는 복사와 알림을 중단하며 다음 클릭은 다시 묻는다.
it('취소 후 다시 요청할 수 있다', async () => {
  vi.mocked(invoke).mockRejectedValue(locked);
  setup();
  await openDialog();
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(toast.info).not.toHaveBeenCalled();
  expect(toast.error).not.toHaveBeenCalled();
  expect(chip().textContent).not.toContain('복사됨');
  await openDialog();
});

// TC-SEC-29: 틀린 입력을 고치면 오류가 사라지고 다시 열 수 있다.
it('틀린 암호를 유지하고 수정하면 오류를 지운다', async () => {
  vi.mocked(invoke).mockRejectedValueOnce(locked).mockRejectedValueOnce({ code: 'WRONG_PASSWORD', message: '틀렸습니다' }).mockResolvedValue(undefined);
  setup();
  await openDialog();
  await enter('틀림');
  await screen.findByText('틀렸습니다');
  expect(password().value).toBe('틀림');
  fireEvent.change(password(), { target: { value: '맞음' } });
  await waitFor(() => expect(screen.queryByText('틀렸습니다')).toBeNull());
  fireEvent.click(screen.getByRole('button', { name: '열기' }));
  await waitFor(() => expect(toast.info).toHaveBeenCalledTimes(1));
});

// TC-SEC-29: 이어서 한 동작이 다시 잠겨도 다시 묻지 않는다.
it('다시 실행한 동작의 잠금 오류를 알린다', async () => {
  vi.mocked(invoke).mockRejectedValueOnce(locked).mockResolvedValueOnce(undefined).mockRejectedValueOnce(locked);
  setup();
  await openDialog();
  await enter();
  await waitFor(() => expect(toast.error).toHaveBeenCalledExactlyOnceWith('잠김'));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(invoke).toHaveBeenCalledTimes(3);
});

// TC-SEC-29: 읽을 수 없는 칩은 성공 상태가 되지 않는다.
it('칩의 다른 오류를 알린다', async () => {
  vi.mocked(invoke).mockRejectedValue(unreadable);
  setup();
  fireEvent.click(chip());
  await waitFor(() => expect(toast.error).toHaveBeenCalledExactlyOnceWith('읽을 수 없습니다'));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(chip().textContent).not.toContain('복사됨');
});

// TC-SEC-29: 읽을 수 없는 코드 블록은 성공 상태가 되지 않는다.
it('코드 블록의 다른 오류를 알린다', async () => {
  vi.mocked(invoke).mockRejectedValue(unreadable);
  setup(true);
  fireEvent.click(screen.getByRole('button', { name: '복사' }));
  await waitFor(() => expect(toast.error).toHaveBeenCalledExactlyOnceWith('읽을 수 없습니다'));
  expect(screen.queryByRole('button', { name: '복사됨' })).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
});

// TC-SEC-29: 다른 요청이 창을 여는 동안 들어오면 취소한다.
it('열린 창에서 다른 요청을 취소한다', async () => {
  const action = vi.fn().mockRejectedValue(locked);
  const result = vi.fn();
  function Client() {
    const { run } = useVault();
    return <button onClick={() => void run(action).then(result)}>요청</button>;
  }
  render(<VaultProvider><Client /></VaultProvider>);
  fireEvent.click(screen.getByText('요청'));
  await screen.findByRole('dialog');
  fireEvent.click(screen.getByText('요청'));
  await waitFor(() => expect(result).toHaveBeenCalledWith({ status: 'cancelled' }));
  expect(action).toHaveBeenCalledTimes(1);
});

// TC-SEC-29: 확인 중 중복 제출과 닫기 요청을 막는다.
it('확인 중 중복 제출과 닫기를 막는다', async () => {
  let finish!: () => void;
  vi.mocked(invoke).mockRejectedValueOnce(locked).mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve(undefined); })).mockResolvedValue(undefined);
  setup();
  await openDialog();
  fireEvent.change(password(), { target: { value: '암호' } });
  const form = password().closest('form')!;
  fireEvent.submit(form);
  fireEvent.submit(form);
  fireEvent.keyDown(window, { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(invoke).toHaveBeenCalledTimes(2);
  await act(async () => finish());
});

// TC-SEC-29: 바깥 클릭은 입력을 잃지 않게 한다.
it('바깥 클릭으로 닫히지 않는다', async () => {
  vi.mocked(invoke).mockRejectedValue(locked);
  setup();
  await openDialog();
  fireEvent.click(screen.getByLabelText('대화상자 바깥'));
  expect(screen.getByRole('dialog')).toBeTruthy();
});

// TC-SEC-29: 빈 값은 막고 앞뒤 공백은 바꾸지 않는다.
it('공백을 보존하고 빈 입력을 막는다', async () => {
  vi.mocked(invoke).mockRejectedValueOnce(locked).mockResolvedValue(undefined);
  setup();
  await openDialog();
  expect((screen.getByRole('button', { name: '열기' }) as HTMLButtonElement).disabled).toBe(true);
  await enter(' 암호 ');
  await waitFor(() => expect(invoke).toHaveBeenCalledWith('unlock_vault', { input: { password: ' 암호 ' } }));
});

// TC-SEC-29: 창을 다시 열면 이전 입력을 버린다.
it('다시 연 창의 입력은 비어 있다', async () => {
  vi.mocked(invoke).mockRejectedValue(locked);
  setup();
  await openDialog();
  fireEvent.change(password(), { target: { value: '암호' } });
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await openDialog();
  expect(password().value).toBe('');
});

// TC-SEC-29: 입력 창을 연 화면이 사라져도 대기 중인 요청을 정리한다.
it('화면이 사라져도 안전하게 정리한다', async () => {
  vi.mocked(invoke).mockRejectedValue(locked);
  const view = setup();
  await openDialog();
  view.unmount();
  await act(async () => {});
  expect(toast.error).not.toHaveBeenCalled();
});

// TC-SEC-29: 보기 전환은 입력과 초점을 보존하고 자동 완성을 끈다.
it('비밀번호 가림과 보기 상태를 전환한다', () => {
  render(<PasswordInput label="암호" defaultValue="예시" />);
  const input = screen.getByLabelText('암호') as HTMLInputElement;
  input.focus();
  expect(input.type).toBe('password');
  expect(input.autocomplete).toBe('new-password');
  expect(input.getAttribute('spellcheck')).toBe('false');
  const button = screen.getByRole('button', { name: '비밀번호 보기' });
  expect(button.getAttribute('aria-pressed')).toBe('false');
  fireEvent.mouseDown(button);
  fireEvent.click(button);
  expect(input.type).toBe('text');
  expect(input.value).toBe('예시');
  expect(document.activeElement).toBe(input);
  expect(screen.getByRole('button', { name: '비밀번호 숨기기' }).getAttribute('aria-pressed')).toBe('true');
});

// TC-SEC-29: 대화상자를 닫으면 요청한 칩으로 초점을 돌려준다.
it('취소하면 칩에 초점이 돌아온다', async () => {
  vi.mocked(invoke).mockRejectedValue(locked);
  setup();
  chip().focus();
  await openDialog();
  expect(document.activeElement).toBe(password());
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  await waitFor(() => expect(document.activeElement).toBe(chip()));
});

// TC-SEC-29: 입력 창이 열린 동안 뒤 화면의 앱 단축키를 막는다.
it('복구 입력 중 앱 단축키를 막는다', async () => {
  const create = vi.fn();
  function Client() {
    const vault = useVault();
    useShortcuts({ confirming: false, dialogOpen: vault.open, editing: false, create, save: () => {} });
    return <SecretCopyProvider><SecretChip id={1} /></SecretCopyProvider>;
  }
  vi.mocked(invoke).mockRejectedValue(locked);
  render(<VaultProvider><Client /></VaultProvider>);
  await openDialog();
  fireEvent.keyDown(window, { ctrlKey: true, code: 'KeyN', key: 'n' });
  expect(create).not.toHaveBeenCalled();
});

// 앱 창을 닫을 때 cancel()이 복구 비밀번호 창(DLG-10, 11)을 닫는다.
it.each([
  ['notSet', '복구 비밀번호 정하기'],
  ['needsPassword', '복구 비밀번호 입력'],
])('cancel()은 %s 상태의 창을 닫는다', async (state, title) => {
  vi.mocked(invoke).mockResolvedValue({ state });
  const result = vi.fn();
  let cancel!: () => void;
  function Client() {
    const vault = useVault();
    cancel = vault.cancel;
    return <button onClick={() => void vault.prepare().then(result)}>준비</button>;
  }
  render(<VaultProvider><Client /></VaultProvider>);
  fireEvent.click(screen.getByText('준비'));
  await screen.findByRole('dialog', { name: title });
  act(() => cancel());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(result).toHaveBeenCalledWith(false));
});
