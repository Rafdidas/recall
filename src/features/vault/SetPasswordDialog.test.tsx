import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { VaultProvider, useVault } from './VaultProvider';
import { SetPasswordDialog } from './SetPasswordDialog';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });
const status = (state: string) => ({ state, secretCount: 0, autoBackupCount: 0 });
const first = () => screen.getByLabelText('복구 비밀번호 (12자 이상)') as HTMLInputElement;
const second = () => screen.getByLabelText('한 번 더 입력') as HTMLInputElement;
const fill = (a: string, b = a) => {
  fireEvent.change(first(), { target: { value: a } });
  fireEvent.change(second(), { target: { value: b } });
};
const submit = () => fireEvent.submit(first().closest('form')!);
const result = vi.fn();
const errorResult = vi.fn();
function Client() {
  const { prepare } = useVault();
  return <button onClick={() => void prepare().then(result, errorResult)}>준비</button>;
}
async function setup(state = 'notSet') {
  result.mockReset();
  errorResult.mockReset();
  vi.mocked(invoke).mockResolvedValueOnce(status(state));
  render(<VaultProvider><Client /></VaultProvider>);
  fireEvent.click(screen.getByText('준비'));
  if (state !== 'ready') await screen.findByRole('dialog');
}

// TC-SEC-33: 새 복구 비밀번호를 한 번 설정하고 준비를 마친다.
it('비밀번호 설정을 마친다', async () => {
  await setup();
  expect(document.activeElement).toBe(first());
  expect((screen.getByRole('button', { name: '정하기' }) as HTMLButtonElement).disabled).toBe(true);
  fill('abcdefghijkl');
  submit();
  await waitFor(() => expect(result).toHaveBeenCalledWith(true));
  expect(invoke).toHaveBeenCalledWith('set_recovery_password', { input: { password: 'abcdefghijkl' } });
  expect(vi.mocked(invoke).mock.calls.filter(([name]) => name === 'set_recovery_password')).toHaveLength(1);
});

// TC-SEC-33: 바깥 클릭은 무시하고 취소와 Esc는 false를 돌려준다.
it.each(['취소', 'Escape'])('%s로 취소한다', async (method) => {
  await setup();
  fireEvent.click(screen.getByLabelText('대화상자 바깥'));
  expect(screen.getByRole('dialog')).toBeTruthy();
  if (method === '취소') fireEvent.click(screen.getByText('취소'));
  else fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(result).toHaveBeenCalledWith(false));
  expect(invoke).toHaveBeenCalledTimes(1);
});

// TC-SEC-33: 유니코드 코드 포인트로 12자 이상인지 확인한다.
it.each(['abcdefghijk', '😀😀😀😀😀😀'])('짧은 입력 %s을 거절한다', async (value) => {
  await setup();
  fill(value);
  submit();
  expect(screen.getByText('복구 비밀번호는 12자 이상이어야 합니다')).toBeTruthy();
  expect(document.activeElement).toBe(first());
  expect(invoke).toHaveBeenCalledTimes(1);
});

// TC-SEC-33: 입력이 다르면 두 번째 입력에 오류를 표시한다.
it('두 입력의 일치를 확인하고 수정 시 오류를 지운다', async () => {
  await setup();
  fill('abcdefghijkl', 'abcdefghijkl2');
  submit();
  expect(screen.getByText('두 비밀번호가 다릅니다')).toBeTruthy();
  expect(document.activeElement).toBe(second());
  expect(invoke).toHaveBeenCalledTimes(1);
  fireEvent.change(first(), { target: { value: 'abcdefghijkl2' } });
  await waitFor(() => expect(screen.queryByText('두 비밀번호가 다릅니다')).toBeNull());
});

// TC-SEC-33: 앞뒤 공백을 그대로 전달한다.
it('공백을 보존한다', async () => {
  await setup();
  fill(' abcdefghijkl ');
  submit();
  await waitFor(() => expect(invoke).toHaveBeenCalledWith('set_recovery_password', { input: { password: ' abcdefghijkl ' } }));
});

// TC-SEC-33: 처리 중에는 중복 제출과 닫기를 막는다.
it('처리 중 중복 제출과 취소를 막는다', async () => {
  let finish!: () => void;
  await setup();
  vi.mocked(invoke).mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve(undefined); }));
  fill('abcdefghijkl');
  submit();
  submit();
  fireEvent.keyDown(window, { key: 'Escape' });
  fireEvent.click(screen.getByText('취소'));
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(invoke).toHaveBeenCalledTimes(2);
  await act(async () => finish());
});

// TC-SEC-33: 실패해도 입력과 창을 유지한다.
it('오류를 표시하고 입력을 유지한다', async () => {
  await setup();
  vi.mocked(invoke).mockRejectedValueOnce({ message: '설정 실패' });
  fill('abcdefghijkl');
  submit();
  await screen.findByText('설정 실패');
  expect(first().value).toBe('abcdefghijkl');
  expect(second().value).toBe('abcdefghijkl');
  expect(screen.getByRole('dialog')).toBeTruthy();
});

// TC-SEC-33: 상태에 따라 창을 열거나 즉시 준비를 마친다.
it('준비된 열쇠는 창 없이 통과한다', async () => {
  await setup('ready');
  await waitFor(() => expect(result).toHaveBeenCalledWith(true));
  expect(screen.queryByRole('dialog')).toBeNull();
});
// TC-SEC-33: 다른 PC의 열쇠는 복구 입력을 요구한다.
it('복구 입력 창을 연다', async () => {
  await setup('needsPassword');
  expect(screen.getByRole('dialog', { name: '복구 비밀번호 입력' })).toBeTruthy();
});
// TC-SEC-33: 상태 조회 실패는 호출자에게 전달한다.
it('조회 오류를 전달한다', async () => {
  const failure = { message: '조회 실패' };
  result.mockReset();
  errorResult.mockReset();
  vi.mocked(invoke).mockRejectedValueOnce(failure);
  render(<VaultProvider><Client /></VaultProvider>);
  fireEvent.click(screen.getByText('준비'));
  await waitFor(() => expect(errorResult).toHaveBeenCalledWith(failure));
});
// TC-SEC-33: 조회 중 중복 준비를 취소한다.
it('진행 중 다른 준비를 거절한다', async () => {
  let finish!: () => void;
  result.mockReset();
  vi.mocked(invoke).mockImplementationOnce(() => new Promise((resolve) => { finish = () => resolve(status('ready')); }));
  render(<VaultProvider><Client /></VaultProvider>);
  fireEvent.click(screen.getByText('준비'));
  fireEvent.click(screen.getByText('준비'));
  await waitFor(() => expect(result).toHaveBeenCalledWith(false));
  expect(invoke).toHaveBeenCalledTimes(1);
  await act(async () => finish());
  expect(result).toHaveBeenCalledWith(true);
});
// TC-SEC-33: 변경 모드의 문구를 표시한다.
it('변경 모드 문구를 표시한다', async () => {
  render(<SetPasswordDialog mode="change" onFinish={() => {}} />);
  expect(await screen.findByRole('dialog', { name: '복구 비밀번호 바꾸기' })).toBeTruthy();
  expect(screen.getByRole('button', { name: '바꾸기' })).toBeTruthy();
});
