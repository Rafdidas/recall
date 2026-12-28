import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { SecretChip } from '../../components/SecretChip';
import { VaultProvider } from '../vault/VaultProvider';
import { SecretRevealProvider } from './SecretRevealProvider';
import { SecretCopyProvider } from './SecretCopyProvider';
import { DetailPane } from '../workspace/DetailPane';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../api/queryClient';
import { makeSecretMark } from '../../lib/secretMark';

const state = vi.hoisted(() => ({ body: '', deletedAt: null as number | null, error: vi.fn(), info: vi.fn(), parse: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('../../state/useToasts', () => ({ useToasts: () => ({ showError: state.error, showInfo: state.info }) }));
vi.mock('../../api/queries', () => ({ useBacklinks: () => ({ data: [] }), useNote: (id: number) => ({ data: {
  id, title: '제목', body: state.body, categories: [], deletedAt: state.deletedAt,
  createdAt: 1, updatedAt: 1, isFavorite: false,
} }) }));
vi.mock('../../lib/remarkSecretMarks', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../lib/remarkSecretMarks')>();
  return { remarkSecretMarks: (...args: Parameters<typeof original.remarkSecretMarks>) => {
    state.parse();
    return original.remarkSecretMarks(...args);
  } };
});
vi.mock('./NoteEditor', () => ({ NoteEditor: () => <div>편집 화면</div> }));

function setup() {
  return render(<VaultProvider><SecretRevealProvider><p>본문 <SecretChip id={1} /> <SecretChip id={2} /></p></SecretRevealProvider></VaultProvider>);
}

async function reveal(index = 0) {
  fireEvent.contextMenu(screen.getAllByRole('button', { name: '잠긴 값, 복사' })[index]);
  fireEvent.click(await screen.findByRole('menuitem', { name: '보기' }));
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  state.deletedAt = null;
});

// TC-SEC-28: 보기 전에는 값이 없고 해당 칩만 한 번 읽는다.
it('우클릭으로 값을 본다', async () => {
  vi.mocked(invoke).mockResolvedValue({ value: '예시 값' });
  const view = setup();
  expect(view.container.textContent).not.toContain('예시 값');
  await reveal();
  await screen.findByText('예시 값');
  expect(invoke).toHaveBeenCalledExactlyOnceWith('reveal_secret', { input: { id: 1 } });
});

// TC-SEC-28: 30초가 지나면 화면에서 값을 버린다.
it('시간이 지나면 가린다', async () => {
  vi.mocked(invoke).mockResolvedValue({ value: '예시 값' });
  const original = window.setTimeout;
  let expire: (() => void) | undefined;
  vi.spyOn(window, 'setTimeout').mockImplementation(((handler: TimerHandler, delay?: number, ...args: unknown[]) => {
    if (delay === 30000) expire = handler as () => void;
    return original(handler, delay, ...args);
  }) as typeof window.setTimeout);
  const view = setup();
  await reveal();
  await screen.findByText('예시 값');
  expect(expire).toBeDefined();
  act(() => expire?.());
  expect(view.container.textContent).not.toContain('예시 값');
});

// TC-SEC-28: 가리기 메뉴로 값을 버린다.
it('가리기를 누른다', async () => {
  vi.mocked(invoke).mockResolvedValue({ value: '예시 값' });
  setup();
  await reveal();
  await screen.findByText('예시 값');
  fireEvent.contextMenu(screen.getByRole('button', { name: '보이는 값, 복사' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: '가리기' }));
  expect(screen.queryByText('예시 값')).toBeNull();
});

// TC-SEC-28: 다른 칩을 보면 이전 값이 사라진다.
it('한 칩만 보인다', async () => {
  vi.mocked(invoke).mockResolvedValueOnce({ value: '첫 값' }).mockResolvedValueOnce({ value: '둘째 값' });
  setup();
  await reveal();
  await screen.findByText('첫 값');
  await reveal();
  await screen.findByText('둘째 값');
  expect(screen.queryByText('첫 값')).toBeNull();
});

// TC-SEC-28: 이전 요청이 늦게 끝나도 새 값을 덮지 않는다.
it('늦은 응답을 버린다', async () => {
  let finish!: (value: unknown) => void;
  vi.mocked(invoke).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; })).mockResolvedValueOnce({ value: '새 값' });
  setup();
  await reveal();
  await reveal(1);
  await screen.findByText('새 값');
  await act(async () => finish({ value: '오래된 값' }));
  expect(screen.queryByText('오래된 값')).toBeNull();
  expect(screen.getByText('새 값')).toBeTruthy();
});

// TC-SEC-28: 칩 밖의 기본 우클릭은 막지 않는다.
it('본문 우클릭은 메뉴를 열지 않는다', () => {
  setup();
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
  screen.getByText(/본문/).dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);
  expect(screen.queryByRole('menu')).toBeNull();
});

// TC-SEC-28: 키보드로 칩 메뉴를 연다.
it('Shift F10으로 메뉴를 연다', async () => {
  setup();
  fireEvent.keyDown(screen.getAllByRole('button', { name: '잠긴 값, 복사' })[0], { key: 'F10', shiftKey: true });
  await waitFor(() => expect(screen.getByRole('menuitem', { name: '보기' })).toBeTruthy());
});

function pane(noteId = 1) {
  return <QueryClientProvider client={createQueryClient()}><VaultProvider><DetailPane noteId={noteId}
    failure={null} onRetry={() => {}} onSelectList={() => {}} /></VaultProvider></QueryClientProvider>;
}

// TC-SEC-28: 교체된 타이머가 새 값을 가리지 않는다.
it('이전 칩의 타이머를 취소한다', async () => {
  const original = window.setTimeout;
  const handles: number[] = [];
  const callbacks = new Map<number, () => void>();
  const originalClear = globalThis.clearTimeout;
  const clear = vi.spyOn(globalThis, 'clearTimeout');
  clear.mockImplementation((handle) => {
    callbacks.delete(handle as unknown as number);
    originalClear(handle);
  });
  vi.spyOn(window, 'setTimeout').mockImplementation(((handler: TimerHandler, delay?: number, ...args: unknown[]) => {
    const handle = original(handler, delay, ...args);
    if (delay === 30000) {
      handles.push(handle);
      callbacks.set(handle, handler as () => void);
    }
    return handle;
  }) as typeof window.setTimeout);
  vi.mocked(invoke).mockResolvedValueOnce({ value: '첫 값' }).mockResolvedValueOnce({ value: '둘째 값' });
  setup();
  await reveal();
  await screen.findByText('첫 값');
  await reveal();
  await screen.findByText('둘째 값');
  expect(clear).toHaveBeenCalledWith(handles[0]);
  act(() => callbacks.get(handles[0])?.());
  expect(screen.getByText('둘째 값')).toBeTruthy();
});

// TC-SEC-28: 같은 번호라도 누른 칩만 보인다.
it('같은 번호의 다른 칩은 가린다', async () => {
  vi.mocked(invoke).mockResolvedValue({ value: '예시 값' });
  render(<VaultProvider><SecretRevealProvider><SecretChip id={1} /><SecretChip id={1} /></SecretRevealProvider></VaultProvider>);
  await reveal();
  await screen.findByText('예시 값');
  expect(screen.getAllByRole('button', { name: '보이는 값, 복사' })).toHaveLength(1);
  expect(screen.getAllByRole('button', { name: '잠긴 값, 복사' })).toHaveLength(1);
});

// TC-SEC-28: 보이는 칩도 평문이 아닌 표시를 복사한다.
it('보이는 칩을 복사한다', async () => {
  vi.mocked(invoke).mockResolvedValueOnce({ value: '예시 값' }).mockResolvedValue(undefined);
  render(<VaultProvider><SecretCopyProvider><SecretRevealProvider><SecretChip id={1} /></SecretRevealProvider></SecretCopyProvider></VaultProvider>);
  await reveal();
  await screen.findByText('예시 값');
  fireEvent.click(screen.getByRole('button', { name: '보이는 값, 복사' }));
  await waitFor(() => expect(invoke).toHaveBeenCalledWith('copy_with_secrets', { input: { text: makeSecretMark(1), newSecrets: [] } }));
});

// TC-SEC-28: 열쇠를 복구하면 보기를 이어서 실행한다.
it('복구 후 값을 본다', async () => {
  vi.mocked(invoke).mockRejectedValueOnce({ code: 'VAULT_LOCKED', message: '잠김' }).mockResolvedValueOnce(undefined).mockResolvedValueOnce({ value: '예시 값' });
  setup();
  await reveal();
  fireEvent.change(await screen.findByLabelText('복구 비밀번호'), { target: { value: '암호' } });
  fireEvent.click(screen.getByRole('button', { name: '열기' }));
  await screen.findByText('예시 값');
});

// TC-SEC-28: 복구 취소는 가린 상태를 유지하고 알리지 않는다.
it('복구를 취소한다', async () => {
  vi.mocked(invoke).mockRejectedValue({ code: 'VAULT_LOCKED', message: '잠김' });
  setup();
  await reveal();
  await screen.findByRole('dialog');
  fireEvent.click(screen.getByRole('button', { name: '취소' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(state.error).not.toHaveBeenCalled();
  expect(state.info).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: '보이는 값, 복사' })).toBeNull();
});

// TC-SEC-28: 보기 실패는 오류를 한 번 알린다.
it('보기 오류를 알린다', async () => {
  vi.mocked(invoke).mockRejectedValue({ code: 'SECRET_UNREADABLE', message: '읽기 실패' });
  setup();
  await reveal();
  await waitFor(() => expect(state.error).toHaveBeenCalledExactlyOnceWith('읽기 실패'));
  expect(screen.queryByRole('button', { name: '보이는 값, 복사' })).toBeNull();
});

// TC-SEC-28: 메뉴 키로도 메뉴를 연다.
it('메뉴 키로 연다', async () => {
  setup();
  fireEvent.keyDown(screen.getAllByRole('button', { name: '잠긴 값, 복사' })[0], { key: 'ContextMenu' });
  await screen.findByRole('menuitem', { name: '보기' });
});

// TC-SEC-28: 평문을 접근성 및 데이터 속성에 넣지 않는다.
it('속성에 값을 넣지 않는다', async () => {
  vi.mocked(invoke).mockResolvedValue({ value: '예시 값' });
  setup();
  await reveal();
  await screen.findByText('예시 값');
  for (const element of document.querySelectorAll('*')) {
    for (const attribute of element.attributes) {
      if (attribute.name === 'title' || attribute.name === 'aria-label' || attribute.name.startsWith('data-')) {
        expect(attribute.value).not.toContain('예시 값');
      }
    }
  }
});

// TC-SEC-28: 다른 메모로 이동하면 값을 버린다.
it('다른 메모에서 가린다', async () => {
  state.body = makeSecretMark(1);
  vi.mocked(invoke).mockResolvedValue({ value: '예시 값' });
  const view = render(pane());
  await reveal();
  await screen.findByText('예시 값');
  view.rerender(pane(2));
  expect(screen.queryByText('예시 값')).toBeNull();
});

// TC-SEC-28: 본문이 바뀌면 값을 버린다.
it('본문 변경으로 가린다', async () => {
  state.body = makeSecretMark(1);
  vi.mocked(invoke).mockResolvedValue({ value: '예시 값' });
  const view = render(pane());
  await reveal();
  await screen.findByText('예시 값');
  state.body += ' 새 본문';
  view.rerender(pane());
  expect(screen.queryByText('예시 값')).toBeNull();
});

// TC-SEC-28: 휴지통 메모에서도 값을 본다.
it('휴지통에서 본다', async () => {
  state.body = makeSecretMark(1);
  state.deletedAt = 1;
  vi.mocked(invoke).mockResolvedValue({ value: '예시 값' });
  render(pane());
  await reveal();
  await screen.findByText('예시 값');
});

// TC-SEC-28: 메모 이동 후 늦게 온 오류를 알리지 않는다.
it('이동 후 늦은 오류를 버린다', async () => {
  let reject!: (error: unknown) => void;
  vi.mocked(invoke).mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
  state.body = makeSecretMark(1);
  const view = render(pane());
  await reveal();
  view.rerender(pane(2));
  await act(async () => reject({ code: 'SECRET_UNREADABLE', message: '실패' }));
  expect(state.error).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: '보이는 값, 복사' })).toBeNull();
});

// TC-SEC-28: 메모 이동 후 늦게 온 값은 표시하지 않는다.
it('이동 후 늦은 값을 버린다', async () => {
  let finish!: (value: unknown) => void;
  vi.mocked(invoke).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  state.body = makeSecretMark(1);
  const view = render(pane());
  await reveal();
  view.rerender(pane(2));
  await act(async () => finish({ value: '늦은 값' }));
  expect(screen.queryByText('늦은 값')).toBeNull();
  expect(state.error).not.toHaveBeenCalled();
});

// TC-SEC-28: 편집을 시작하면 값을 버린다.
it('편집 시작으로 가린다', async () => {
  state.body = makeSecretMark(1);
  vi.mocked(invoke).mockResolvedValue({ value: '예시 값' });
  const client = createQueryClient();
  const props = { noteId: 1, failure: null, onRetry: () => {}, onSelectList: () => {} };
  const view = render(<QueryClientProvider client={client}><VaultProvider><DetailPane {...props} /></VaultProvider></QueryClientProvider>);
  await reveal();
  await screen.findByText('예시 값');
  const draft = { draft: { session: 1 } } as unknown as NonNullable<React.ComponentProps<typeof DetailPane>['draft']>;
  view.rerender(<QueryClientProvider client={client}><VaultProvider><DetailPane {...props} mode="edit" draft={draft} /></VaultProvider></QueryClientProvider>);
  expect(screen.queryByText('예시 값')).toBeNull();
  expect(screen.getByText('편집 화면')).toBeTruthy();
});

// TC-SEC-28: 보기 전환은 본문 Markdown을 다시 해석하지 않는다.
it('보기 전환에서 본문을 다시 해석하지 않는다', async () => {
  state.body = makeSecretMark(1);
  vi.mocked(invoke).mockResolvedValue({ value: '예시 값' });
  render(pane());
  const before = state.parse.mock.calls.length;
  expect(before).toBeGreaterThan(0);
  await reveal();
  await screen.findByText('예시 값');
  fireEvent.contextMenu(screen.getByRole('button', { name: '보이는 값, 복사' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: '가리기' }));
  expect(state.parse).toHaveBeenCalledTimes(before);
});
