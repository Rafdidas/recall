import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { createQueryClient } from '../../api/queryClient';
import { makeSecretMark } from '../../lib/secretMark';
import { VaultProvider } from '../vault/VaultProvider';
import { DetailPane } from './DetailPane';

const state = vi.hoisted(() => ({ body: '', deletedAt: null as number | null, info: vi.fn(), error: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('../../state/useToasts', () => ({ useToasts: () => ({ showInfo: state.info, showError: state.error }) }));
vi.mock('../../api/queries', () => ({ useBacklinks: () => ({ data: [] }), useNote: () => ({ data: {
  id: 1, title: '제목', body: state.body, categories: [], deletedAt: state.deletedAt,
  createdAt: 1, updatedAt: 1, isFavorite: false,
} }) }));
const mark = makeSecretMark(12);

function showPane(onEdit = vi.fn()) {
  return render(<QueryClientProvider client={createQueryClient()}><VaultProvider><DetailPane noteId={1} failure={null}
    onRetry={() => {}} onSelectList={() => {}} onEdit={onEdit} /></VaultProvider></QueryClientProvider>);
}

afterEach(() => { cleanup(); vi.clearAllMocks(); state.deletedAt = null; });

// TC-SEC-26: 칩은 Rust 명령으로 표시 하나를 보내고 성공을 알린다.
it('칩 복사와 알림', async () => {
  state.body = mark;
  vi.mocked(invoke).mockResolvedValue(undefined);
  showPane();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '잠긴 값, 복사' })));
  expect(invoke).toHaveBeenCalledExactlyOnceWith('copy_with_secrets', { input: { text: mark, newSecrets: [] } });
  expect(state.info).toHaveBeenCalledExactlyOnceWith('비밀번호를 복사했습니다. 30초 뒤 지워집니다');
});

// TC-SEC-26: 실패한 칩 복사는 오류 알림을 하나 보낸다.
it('칩 복사 실패를 알린다', async () => {
  state.body = mark;
  vi.mocked(invoke).mockRejectedValue({ code: 'SECRET_UNREADABLE', message: '오류' });
  showPane();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '잠긴 값, 복사' })));
  expect(state.error).toHaveBeenCalledExactlyOnceWith('오류');
});

// TC-SEC-27: 코드 복사는 다른 성공 알림을 보낸다.
it('코드 복사 성공을 알린다', async () => {
  state.body = `\`\`\`text\n${mark}\n\`\`\``;
  vi.mocked(invoke).mockResolvedValue(undefined);
  showPane();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '복사' })));
  expect(state.info).toHaveBeenCalledExactlyOnceWith('비밀번호가 포함되었습니다. 30초 뒤 지워집니다');
});

// TC-SEC-27: 코드 복사 오류 알림은 하나다.
it('코드 복사 실패를 한 번 알린다', async () => {
  state.body = `\`\`\`text\n${mark}\n\`\`\``;
  vi.mocked(invoke).mockRejectedValue({ code: 'CLIPBOARD_FAILED', message: '오류' });
  showPane();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '복사' })));
  expect(state.error).toHaveBeenCalledExactlyOnceWith('오류');
});

// TC-SEC-26: 휴지통에서도 같은 명령을 사용한다.
it('휴지통에서 칩을 복사한다', async () => {
  state.body = mark;
  state.deletedAt = 1;
  vi.mocked(invoke).mockResolvedValue(undefined);
  showPane();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: '잠긴 값, 복사' })));
  expect(invoke).toHaveBeenCalledExactlyOnceWith('copy_with_secrets', { input: { text: mark, newSecrets: [] } });
  expect(state.info).toHaveBeenCalledExactlyOnceWith('비밀번호를 복사했습니다. 30초 뒤 지워집니다');
});

// TC-SEC-26: 칩은 편집을 열지 않고 일반 본문은 편집을 연다.
it('칩 더블 클릭은 편집을 열지 않는다', () => {
  state.body = `${mark} 일반 글자`;
  const edit = vi.fn();
  showPane(edit);
  fireEvent.doubleClick(screen.getByRole('button', { name: '잠긴 값, 복사' }));
  expect(edit).not.toHaveBeenCalled();
  // 실제 순서대로 클릭 두 번 뒤에 더블 클릭이 온다.
  const text = screen.getByText(/일반 글자/);
  fireEvent.click(text, { detail: 1 });
  fireEvent.click(text, { detail: 2 });
  fireEvent.doubleClick(text);
  expect(edit).toHaveBeenCalledOnce();
});
