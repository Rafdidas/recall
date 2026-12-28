import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { EditorView } from '@codemirror/view';
import { undo, redo } from '@codemirror/commands';
import { invoke } from '@tauri-apps/api/core';
import { afterEach, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../api/queryClient';
import { makeTempMark } from '../../lib/secretMark';
import { toastActions } from '../../state/useToasts';
import { VaultProvider } from '../vault/VaultProvider';
import { NoteEditor } from './NoteEditor';
import { useDraft } from '../../state/useDraft';
import { DetailPane } from '../workspace/DetailPane';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.resetAllMocks(); });

function setup(body: string, isSaving = false) {
  const addSecret = vi.fn(() => 1);
  const change = vi.fn();
  const error = vi.spyOn(toastActions, 'showError');
  vi.mocked(invoke).mockResolvedValue({ state: 'ready' });
  const props = { draft: { session: 1, noteId: 1, categoryId: null, title: '제목', body },
    isSaving, error: null, onChange: change, onSave: vi.fn(), onCancel: vi.fn(), addSecret, getSecret: vi.fn() };
  const client = createQueryClient();
  const result = render(<QueryClientProvider client={client}><VaultProvider><NoteEditor {...props} /></VaultProvider></QueryClientProvider>);
  const view = EditorView.findFromDOM(screen.getByLabelText('본문'))!;
  return { view, addSecret, change, error, result, props, client };
}

function select(view: EditorView, from: number, to: number) {
  act(() => view.dispatch({ selection: { anchor: from, head: to } }));
}
function shortcut(view: EditorView) {
  fireEvent.keyDown(view.contentDOM, { key: 'l', code: 'KeyL', ctrlKey: true, shiftKey: true });
}

// TC-SEC-31: 버튼과 단축키는 공백을 보존하며 여러 줄 값을 잠근다.
it.each(['button', 'shortcut'])('%s로 선택한 값만 잠근다', async (method) => {
  const { view, addSecret } = setup('앞 값\n다음 \n뒤');
  select(view, 1, 8);
  if (method === 'button') fireEvent.click(screen.getByRole('button', { name: '비밀번호 잠그기' }));
  else shortcut(view);
  await waitFor(() => expect(addSecret).toHaveBeenCalledWith('값\n다음'));
  expect(view.state.doc.toString()).toBe(`앞 ${makeTempMark(1)} \n뒤`);
  expect(view.state.selection.main.head).toBe(2 + makeTempMark(1).length);
  expect(document.body.innerHTML).not.toContain('값\n다음');
});

// TC-SEC-32: 빈 선택, 공백, 표시 및 바이트 제한을 준비 전에 검사한다.
it.each([
  ['', '잠글 글자를 선택하세요'],
  [' \n', '잠글 글자를 선택하세요'],
  [`앞${makeTempMark(2)}뒤`, '이미 잠긴 값이 들어 있습니다'],
  ['한'.repeat(5462), '잠글 수 있는 길이를 넘었습니다. 16KB까지 잠글 수 있습니다'],
])('유효하지 않은 선택을 거절한다', (value, message) => {
  const { view, error, addSecret } = setup(value);
  select(view, 0, value.length);
  shortcut(view);
  expect(error).toHaveBeenCalledWith(message);
  expect(view.state.doc.toString()).toBe(value);
  expect(invoke).not.toHaveBeenCalled();
  expect(addSecret).not.toHaveBeenCalled();
});

// TC-SEC-32: 한글 5,461자는 UTF-8 바이트 제한 안이다.
it('16KB 이내의 한글을 잠근다', async () => {
  const value = '한'.repeat(5461);
  const { view, addSecret } = setup(value);
  select(view, 0, value.length);
  shortcut(view);
  await waitFor(() => expect(addSecret).toHaveBeenCalledWith(value));
});

// TC-SEC-33: 첫 설정을 취소하면 선택이 남고 설정하면 잠금이 이어진다.
it.each(['취소', '정하기'])('첫 설정에서 %s를 처리한다', async (choice) => {
  const { view, addSecret } = setup('잠글값');
  vi.mocked(invoke).mockResolvedValueOnce({ state: 'notSet' });
  select(view, 0, 3);
  shortcut(view);
  await screen.findByRole('dialog');
  if (choice === '취소') fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '취소' }));
  else {
    fireEvent.change(screen.getByLabelText('복구 비밀번호 (12자 이상)'), { target: { value: 'abcdefghijkl' } });
    fireEvent.change(screen.getByLabelText('한 번 더 입력'), { target: { value: 'abcdefghijkl' } });
    fireEvent.click(screen.getByRole('button', { name: '정하기' }));
  }
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  if (choice === '취소') {
    expect(view.state.doc.toString()).toBe('잠글값');
    expect(view.state.selection.main.from).toBe(0);
    expect(view.state.selection.main.to).toBe(3);
    expect(addSecret).not.toHaveBeenCalled();
  } else await waitFor(() => expect(addSecret).toHaveBeenCalledWith('잠글값'));
});

// TC-SEC-34: 잠금은 앞뒤 입력과 분리된 실행 취소 단위다.
it('잠금과 앞뒤 입력을 따로 되돌리고 다시 실행한다', async () => {
  const { view, addSecret } = setup('값');
  act(() => view.dispatch({ changes: { from: 0, insert: '앞' }, userEvent: 'input.type' }));
  select(view, 1, 2);
  shortcut(view);
  await waitFor(() => expect(addSecret).toHaveBeenCalled());
  act(() => view.dispatch({ changes: { from: view.state.doc.length, insert: '뒤' }, userEvent: 'input.type' }));
  act(() => { undo(view); });
  expect(view.state.doc.toString()).toBe(`앞${makeTempMark(1)}`);
  act(() => { undo(view); });
  expect(view.state.doc.toString()).toBe('앞값');
  act(() => { redo(view); });
  expect(view.state.doc.toString()).toBe(`앞${makeTempMark(1)}`);
});

// TC-SEC-31: 준비 중 문서가 바뀌면 오래된 선택을 사용하지 않는다.
it('준비 중 문서가 바뀌면 잠그지 않는다', async () => {
  const { view, addSecret } = setup('값');
  let finish!: (value: unknown) => void;
  vi.mocked(invoke).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  select(view, 0, 1);
  shortcut(view);
  act(() => view.dispatch({ changes: { from: 0, insert: '새' } }));
  await act(async () => finish({ state: 'ready' }));
  expect(addSecret).not.toHaveBeenCalled();
  expect(view.state.doc.toString()).toBe('새값');
});

// TC-SEC-31: 선택이 없거나 저장 중이면 버튼이 비활성화되고 단축키도 막힌다.
it('선택과 저장 상태에 따라 잠금을 막는다', () => {
  const { view, addSecret, result, props, client } = setup('값');
  expect((screen.getByRole('button', { name: '비밀번호 잠그기' }) as HTMLButtonElement).disabled).toBe(true);
  select(view, 0, 1);
  result.rerender(<QueryClientProvider client={client}><VaultProvider><NoteEditor {...props} isSaving /></VaultProvider></QueryClientProvider>);
  expect((screen.getByRole('button', { name: '비밀번호 잠그기' }) as HTMLButtonElement).disabled).toBe(true);
  shortcut(view);
  expect(addSecret).not.toHaveBeenCalled();
  expect(invoke).not.toHaveBeenCalled();
});

// TC-SEC-36: 실제 초안 저장은 본문에 표시를 넣고 값은 별도로 전달한다.
it('잠근 새 메모를 평문 본문 없이 저장한다', async () => {
  vi.mocked(invoke).mockImplementation((command) => {
    if (command === 'get_vault_status') return Promise.resolve({ state: 'ready' });
    if (command === 'create_note') return Promise.resolve({ id: 1, title: '제목', body: '', createdAt: 1,
      updatedAt: 1, deletedAt: null, isFavorite: false, categories: [] });
    return Promise.resolve();
  });
  function Editor() {
    const draft = useDraft(() => {}, () => {});
    if (!draft.draft) return <button onClick={() => draft.startNew(null)}>시작</button>;
    return <DetailPane noteId={null} mode="new" draft={draft} failure={null} onRetry={() => {}} onSelectList={() => {}} />;
  }
  render(<QueryClientProvider client={createQueryClient()}><VaultProvider><Editor /></VaultProvider></QueryClientProvider>);
  fireEvent.click(screen.getByText('시작'));
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '제목' } });
  const view = EditorView.findFromDOM(screen.getByLabelText('본문'))!;
  act(() => view.dispatch({ changes: { from: 0, insert: '가상비밀' } }));
  select(view, 0, 4);
  shortcut(view);
  await waitFor(() => expect(view.state.doc.toString()).not.toContain('가상비밀'));
  expect(document.body.innerHTML).not.toContain('가상비밀');
  fireEvent.click(screen.getByRole('button', { name: /저장/ }));
  await waitFor(() => expect(vi.mocked(invoke).mock.calls.some(([name]) => name === 'create_note')).toBe(true));
  const call = vi.mocked(invoke).mock.calls.find(([name]) => name === 'create_note')!;
  const input = (call[1] as { input: { body: string; newSecrets: { value: string }[] } }).input;
  expect(input.body).not.toContain('가상비밀');
  expect(input.newSecrets).toEqual([expect.objectContaining({ value: '가상비밀' })]);
});
