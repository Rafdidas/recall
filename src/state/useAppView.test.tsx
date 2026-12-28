// 화면 이동과 비동기 메모 열기의 우선순위를 확인한다.
import { StrictMode, type ReactNode } from 'react';
import { act, renderHook, waitFor, cleanup } from '@testing-library/react';
import { focusManager, onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { createQueryClient } from '../api/queryClient';
import { useNote } from '../api/queries';
import { useAppView } from './useAppView';

// TC-NOTE-12: 늦은 조회가 작성 화면을 덮지 않고 저장 결과는 재조회하지 않는다.
it.each(['edit', 'new'] as const)('조회 중 %s로 전환한다', async (mode) => {
  let finish!: (value: unknown) => void;
  vi.mocked(invoke).mockImplementation((command) => {
    if (command === 'get_app_state') return Promise.resolve({ lastList: null, lastNoteId: null });
    if (command === 'get_note') return new Promise((resolve) => { finish = resolve; });
    return Promise.resolve();
  });
  const { result, client } = setup();
  await waitFor(() => expect(result.current.ready).toBe(true));
  act(() => result.current.showNote(note(1)));
  expect(client.getQueryData(['note', 1])).toEqual(note(1));
  expect(invoke).not.toHaveBeenCalledWith('get_note', expect.anything());
  let opening!: Promise<boolean>;
  act(() => { opening = result.current.openNote(2); });
  act(() => mode === 'edit' ? result.current.startEdit() : result.current.startNew());
  await act(async () => { finish(note(2)); await opening; });
  expect(result.current.mode).toBe(mode);
  expect(result.current.noteId).toBe(mode === 'edit' ? 1 : null);
  act(() => result.current.stopEdit());
  expect(result.current.mode).toBe(mode === 'edit' ? 'view' : 'empty');
});
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
const note = (id: number, deletedAt: number | null = null) => ({
  id,
  title: '메모',
  body: '',
  createdAt: 1,
  updatedAt: 1,
  deletedAt,
  isFavorite: false,
  categories: [], links: [],
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
function setup() {
  const client = createQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <StrictMode>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </StrictMode>
  );
  return { ...renderHook(() => useAppView(), { wrapper }), client };
}
it('늦게 도착한 이전 열기와 목록 이동은 상세를 바꾸지 않는다', async () => {
  let resolveA!: (value: unknown) => void;
  vi.mocked(invoke).mockImplementation((command, args) => {
    if (command === 'get_app_state') return Promise.resolve({ lastList: null, lastNoteId: null });
    if (command === 'get_note') {
      const id = (args as { input: { id: number } }).input.id;
      return id === 1
        ? new Promise((resolve) => {
            resolveA = resolve;
          })
        : Promise.resolve(note(id));
    }
    return Promise.resolve();
  });
  const { result } = setup();
  await waitFor(() => expect(result.current.ready).toBe(true));
  let first!: Promise<boolean>;
  act(() => {
    first = result.current.openNote(1);
  });
  await act(async () => {
    await result.current.openNote(2);
  });
  await act(async () => {
    resolveA(note(1));
    await first;
  });
  expect(result.current.noteId).toBe(2);
  await waitFor(() =>
    expect(
      vi
        .mocked(invoke)
        .mock.calls.filter(([cmd]) => cmd === 'save_app_state')
        .at(-1),
    ).toEqual(['save_app_state', { input: { lastList: { kind: 'home' }, lastNoteId: 2 } }]),
  );
  act(() => {
    result.current.selectList({ kind: 'trash' });
  });
  expect(result.current.noteId).toBeNull();
  expect(result.current.mode).toBe('empty');
});
it('열기 실패를 저장하고 NOT_FOUND에서 관련 조회를 무효화한다', async () => {
  vi.mocked(invoke).mockImplementation((command) =>
    command === 'get_app_state'
      ? Promise.resolve({ lastList: null, lastNoteId: null })
      : command === 'get_note'
        ? Promise.reject({ code: 'NOT_FOUND', message: '없음', field: null })
        : Promise.resolve(),
  );
  const { result, client } = setup();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  await waitFor(() => expect(result.current.ready).toBe(true));
  await act(async () => {
    await result.current.openNote(4);
  });
  expect(result.current.openFailure?.error.code).toBe('NOT_FOUND');
  expect(invalidate).toHaveBeenCalledTimes(4);
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['search'] });
});

// TC-APP-13: 복원 목록과 메모 상태의 조합을 확인한다.
it.each([
  [{ lastList: null, lastNoteId: null }, null, null, 'home', null, 'empty'],
  [{ lastList: { kind: 'home' }, lastNoteId: 1 }, null, note(1), 'home', 1, 'view'],
  [
    { lastList: { kind: 'category', categoryId: 3 }, lastNoteId: 1 },
    null,
    note(1),
    'category',
    1,
    'view',
  ],
  [
    { lastList: { kind: 'uncategorized' }, lastNoteId: 1 },
    null,
    note(1),
    'uncategorized',
    1,
    'view',
  ],
  [{ lastList: { kind: 'trash' }, lastNoteId: 1 }, null, note(1, 2), 'trash', 1, 'trash'],
  [
    { lastList: { kind: 'category', categoryId: 3 }, lastNoteId: 1 },
    'NOT_FOUND',
    null,
    'home',
    null,
    'empty',
  ],
  [
    { lastList: { kind: 'category', categoryId: 3 }, lastNoteId: 1 },
    'INTERNAL',
    null,
    'category',
    null,
    'empty',
  ],
  [{ lastList: { kind: 'home' }, lastNoteId: 1 }, null, null, 'home', null, 'empty'],
  [{ lastList: { kind: 'home' }, lastNoteId: 1 }, null, note(1, 2), 'home', null, 'empty'],
  [{ lastList: { kind: 'trash' }, lastNoteId: 1 }, null, note(1), 'trash', null, 'empty'],
] as const)('저장된 화면을 복원한다 %#', async (saved, listError, loaded, kind, id, mode) => {
  vi.mocked(invoke).mockImplementation((command) => {
    if (command === 'get_app_state') return Promise.resolve(saved);
    if (command === 'list_notes')
      return listError ? Promise.reject({ code: listError }) : Promise.resolve([]);
    if (command === 'get_note')
      return loaded ? Promise.resolve(loaded) : Promise.reject({ code: 'NOT_FOUND' });
    return Promise.resolve();
  });
  const { result } = setup();
  await waitFor(() => expect(result.current.ready).toBe(true));
  expect([result.current.list.kind, result.current.noteId, result.current.mode]).toEqual([
    kind,
    id,
    mode,
  ]);
  expect(result.current.openFailure).toBeNull();
});

// TC-APP-14: 오프라인이어도 조회와 상태 저장이 진행된다.
it('오프라인에서 복원 조회와 사용자 선택을 저장한다', async () => {
  onlineManager.setOnline(false);
  try {
    vi.mocked(invoke).mockImplementation((command) =>
      command === 'get_app_state'
        ? Promise.resolve({ lastList: { kind: 'trash' }, lastNoteId: null })
        : Promise.resolve([]),
    );
    const { result } = setup();
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(invoke).toHaveBeenCalledWith('list_notes', { input: { list: { kind: 'trash' } } });
    act(() => result.current.selectList({ kind: 'uncategorized' }));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('save_app_state', {
        input: { lastList: { kind: 'uncategorized' }, lastNoteId: null },
      }),
    );
  } finally {
    onlineManager.setOnline(true);
  }
});

// TC-HOME-06: 진행 중인 조회와 포커스 변경이 열람 기록 요청을 합치거나 반복하지 않는다.
it('조회 중에도 직접 열고 포커스를 되찾아도 열람 기록은 늘지 않는다', async () => {
  let finishRead!: (value: unknown) => void;
  vi.mocked(invoke).mockImplementation((command, args) => {
    if (command === 'get_app_state') return Promise.resolve({ lastList: null, lastNoteId: null });
    if (command === 'get_note')
      return (args as { input: { recordView: boolean } }).input.recordView
        ? Promise.resolve(note(1))
        : new Promise((resolve) => {
            finishRead = resolve;
          });
    return Promise.resolve();
  });
  const client = createQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <StrictMode>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </StrictMode>
  );
  const { result } = renderHook(() => ({ view: useAppView(), query: useNote(1) }), { wrapper });
  await waitFor(() => expect(result.current.view.ready).toBe(true));
  await act(async () => {
    await result.current.view.openNote(1);
  });
  expect(
    vi
      .mocked(invoke)
      .mock.calls.filter(
        ([cmd, args]) =>
          cmd === 'get_note' && (args as { input: { recordView: boolean } }).input.recordView,
      ),
  ).toHaveLength(1);
  await act(async () => {
    finishRead(note(1));
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
  expect(
    vi
      .mocked(invoke)
      .mock.calls.filter(
        ([cmd, args]) =>
          cmd === 'get_note' && (args as { input: { recordView: boolean } }).input.recordView,
      ),
  ).toHaveLength(1);
});

it('복원 중 사용자가 이동하면 사용자의 선택이 남는다', async () => {
  let finish!: (value: unknown) => void;
  vi.mocked(invoke).mockImplementation((command) =>
    command === 'get_app_state'
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : Promise.resolve(),
  );
  const { result } = setup();
  act(() => result.current.selectList({ kind: 'trash' }));
  await act(async () => {
    finish({ lastList: { kind: 'home' }, lastNoteId: null });
  });
  expect(result.current.list.kind).toBe('trash');
  expect(result.current.ready).toBe(true);
});

it('상태 조회 실패 후 사용자가 이동하기 전에는 저장하지 않는다', async () => {
  vi.mocked(invoke).mockImplementation((command) =>
    command === 'get_app_state' ? Promise.reject({ code: 'INTERNAL' }) : Promise.resolve(),
  );
  const { result } = setup();
  await waitFor(() => expect(result.current.ready).toBe(true));
  expect(vi.mocked(invoke).mock.calls.some(([cmd]) => cmd === 'save_app_state')).toBe(false);
  act(() => result.current.selectList({ kind: 'trash' }));
  await waitFor(() =>
    expect(vi.mocked(invoke).mock.calls.some(([cmd]) => cmd === 'save_app_state')).toBe(true),
  );
});

it('복원된 값이 그대로면 저장하지 않고 목록에서 빠진 메모도 표시한다', async () => {
  vi.mocked(invoke).mockImplementation((command) =>
    command === 'get_app_state'
      ? Promise.resolve({ lastList: { kind: 'category', categoryId: 3 }, lastNoteId: 1 })
      : command === 'list_notes'
        ? Promise.resolve([])
        : command === 'get_note'
          ? Promise.resolve(note(1))
          : Promise.resolve(),
  );
  const { result } = setup();
  await waitFor(() => expect(result.current.ready).toBe(true));
  expect(result.current.noteId).toBe(1);
  expect(vi.mocked(invoke).mock.calls.some(([cmd]) => cmd === 'save_app_state')).toBe(false);
});

it('열기 중 목록을 바꾸면 늦게 온 결과는 무시하고 마지막 상태를 저장한다', async () => {
  let finish!: (value: unknown) => void;
  vi.mocked(invoke).mockImplementation((command) =>
    command === 'get_app_state'
      ? Promise.resolve({ lastList: null, lastNoteId: null })
      : command === 'get_note'
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : Promise.resolve(),
  );
  const { result } = setup();
  await waitFor(() => expect(result.current.ready).toBe(true));
  let opening!: Promise<boolean>;
  act(() => {
    opening = result.current.openNote(1);
  });
  act(() => result.current.selectList({ kind: 'trash' }));
  await act(async () => {
    finish(note(1));
    await opening;
  });
  expect(result.current.noteId).toBeNull();
  await waitFor(() =>
    expect(
      vi
        .mocked(invoke)
        .mock.calls.filter(([cmd]) => cmd === 'save_app_state')
        .at(-1),
    ).toEqual(['save_app_state', { input: { lastList: { kind: 'trash' }, lastNoteId: null } }]),
  );
});

it('일반 열기 오류를 상세에 남기고 다음 이동에서 지운다', async () => {
  vi.mocked(invoke).mockImplementation((command) =>
    command === 'get_app_state'
      ? Promise.resolve({ lastList: null, lastNoteId: null })
      : command === 'get_note'
        ? Promise.reject({ code: 'INTERNAL', message: '오류', field: null })
        : Promise.resolve(),
  );
  const { result } = setup();
  await waitFor(() => expect(result.current.ready).toBe(true));
  await act(async () => {
    await result.current.openNote(1);
  });
  expect(result.current.openFailure?.error.code).toBe('INTERNAL');
  act(() => result.current.selectList({ kind: 'trash' }));
  expect(result.current.openFailure).toBeNull();
});
