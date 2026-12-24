import { act, cleanup, renderHook } from '@testing-library/react';
import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { afterEach, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { createQueryClient } from '../api/queryClient';
import { useToastList } from './useToasts';
import { useDraft } from './useDraft';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
const note = { id: 1, title: '제목', body: '가\r\n나', createdAt: 1, updatedAt: 1,
  deletedAt: null, isFavorite: false, categories: [] };
afterEach(() => { cleanup(); vi.resetAllMocks(); onlineManager.setOnline(true); });

function setup() {
  const client = createQueryClient();
  const saved = vi.fn();
  const discarded = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => ({ draft: useDraft(saved, discarded), toasts: useToastList() }), { wrapper });
  return { ...hook, client, saved, discarded };
}

// TC-NOTE-12, TC-APP-14: 오프라인 저장 중 중복 저장과 변경 및 이동을 막는다.
it('저장 중 중복 동작을 무시하고 필요한 키를 무효화한다', async () => {
  onlineManager.setOnline(false);
  let finish!: (value: unknown) => void;
  vi.mocked(invoke).mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  const { result, client, saved } = setup();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  const action = vi.fn();
  act(() => { result.current.draft.startNew(3); result.current.draft.change({ title: '제목' }); });
  let first!: Promise<boolean>;
  let second!: Promise<boolean>;
  act(() => {
    first = result.current.draft.save();
    second = result.current.draft.save();
    result.current.draft.change({ body: '무시' });
    result.current.draft.guard(action);
  });
  expect(await second).toBe(false);
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(result.current.draft.draft?.body).toBe('');
  await act(async () => { finish(note); expect(await first).toBe(true); });
  expect(action).not.toHaveBeenCalled();
  expect(saved).toHaveBeenCalledWith(note);
  expect(invalidate.mock.calls.map(([arg]) => arg?.queryKey)).toEqual([
    ['sidebar'], ['home'], ['notes'], ['note', 1], ['search'],
  ]);
});

// TC-NOTE-13: 저장 실패는 글과 편집 상태를 보존한다.
it.each(['NOT_FOUND', 'NOTE_IN_TRASH', 'INTERNAL'] as const)('%s 실패 시 글을 보존한다', async (code) => {
  vi.mocked(invoke).mockRejectedValue({ code, message: code, field: null });
  const { result, client } = setup();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  act(() => { result.current.draft.startEdit(note); result.current.draft.change({ body: '바뀜' }); });
  await act(async () => { expect(await result.current.draft.save()).toBe(false); });
  expect(result.current.draft.draft?.body).toBe('바뀜');
  const messages = {
    NOT_FOUND: '이미 삭제된 메모입니다. 필요한 내용은 복사해 두세요',
    NOTE_IN_TRASH: '휴지통에 있는 메모라 저장할 수 없습니다. 필요한 내용은 복사해 두세요',
    INTERNAL: 'INTERNAL',
  };
  expect(result.current.toasts.some((toast) => toast.message === messages[code])).toBe(true);
  expect(invalidate).not.toHaveBeenCalled();
});

// TC-NOTE-12: 정규화한 원본과 같으면 저장하지 않으며 원래 값으로 되돌리면 변경이 없다.
it('정규화와 되돌리기를 비교한다', async () => {
  const { result, saved } = setup();
  act(() => { result.current.draft.startEdit(note); result.current.draft.change({ title: '제목 ', body: '가\n나' }); });
  expect(result.current.draft.isDirty).toBe(false);
  act(() => result.current.draft.change({ body: '다름' }));
  expect(result.current.draft.isDirty).toBe(true);
  act(() => result.current.draft.change({ body: '가\n나' }));
  await act(async () => { expect(await result.current.draft.save()).toBe(true); });
  expect(invoke).not.toHaveBeenCalled();
  expect(saved).toHaveBeenCalledWith(note);
});

// TC-APP-11: 확인창 선택은 한 번만 적용하고 저장 실패 시 이동하지 않는다.
it.each(['cancel', 'discard', 'save'] as const)('확인창에서 %s를 처리한다', async (choice) => {
  vi.mocked(invoke).mockRejectedValue({ code: 'INTERNAL', message: '실패', field: null });
  const { result, discarded } = setup();
  const action = vi.fn();
  const other = vi.fn();
  act(() => {
    result.current.draft.startNew(null);
    result.current.draft.change({ title: '제목' });
    result.current.draft.guard(action);
    result.current.draft.guard(other);
    result.current.draft.answer(choice);
    result.current.draft.answer(choice);
  });
  await act(async () => { await Promise.resolve(); });
  expect(action).toHaveBeenCalledTimes(choice === 'discard' ? 1 : 0);
  expect(discarded).toHaveBeenCalledTimes(choice === 'discard' ? 1 : 0);
  expect(other).not.toHaveBeenCalled();
  if (choice !== 'discard') expect(result.current.draft.draft?.title).toBe('제목');
});

// TC-NOTE-12: 칸 오류를 수정하면 해당 오류를 지운다.
it('검증 오류를 보여 주고 수정하면 지운다', async () => {
  const { result } = setup();
  act(() => result.current.draft.startNew(null));
  await act(async () => { expect(await result.current.draft.save()).toBe(false); });
  expect(result.current.draft.error?.field).toBe('title');
  act(() => result.current.draft.change({ title: '제목' }));
  expect(result.current.draft.error).toBeNull();
});

// TC-APP-11: 저장 후 기억한 이동만 실행하고 변경이 없을 때는 즉시 이동한다.
it('확인창에서 저장한 뒤 한 번 이동한다', async () => {
  vi.mocked(invoke).mockResolvedValue(note);
  const { result, saved, discarded } = setup();
  const action = vi.fn();
  act(() => {
    result.current.draft.startNew(null);
    result.current.draft.change({ title: '제목' });
    result.current.draft.guard(action);
    result.current.draft.answer('save');
    result.current.draft.answer('save');
  });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(action).toHaveBeenCalledTimes(1);
  expect(saved).toHaveBeenCalledWith(note);
  act(() => { result.current.draft.startEdit(note); result.current.draft.guard(action); });
  expect(discarded).toHaveBeenCalledTimes(1);
  expect(action).toHaveBeenCalledTimes(2);
});

// TC-NOTE-12: 서버에서 온 칸 오류는 해당 칸에 표시하고 작성 내용을 남긴다.
it.each(['title', 'body'] as const)('서버의 %s 검증 오류를 표시한다', async (field) => {
  vi.mocked(invoke).mockRejectedValue({ code: 'VALIDATION', message: '검증 오류', field });
  const { result } = setup();
  act(() => { result.current.draft.startNew(null); result.current.draft.change({ title: '제목' }); });
  await act(async () => { expect(await result.current.draft.save()).toBe(false); });
  expect(result.current.draft.error).toEqual({ field, message: '검증 오류' });
  expect(result.current.draft.draft?.title).toBe('제목');
});

// TC-APP-16: 새 작성과 편집은 독립적인 편집기 세션을 사용한다.
it('작성 시작마다 새 세션을 만든다', () => {
  const { result } = setup();
  act(() => result.current.draft.startNew(null));
  const first = result.current.draft.draft!.session;
  act(() => result.current.draft.startNew(null));
  expect(result.current.draft.draft!.session).toBeGreaterThan(first);
  const second = result.current.draft.draft!.session;
  act(() => result.current.draft.startEdit(note));
  expect(result.current.draft.draft!.session).toBeGreaterThan(second);
});

// TC-NOTE-12: 저장 후 화면 전환 오류는 저장 실패로 처리하지 않고 저장 잠금을 푼다.
it('저장 후 콜백 오류를 저장 오류로 취급하지 않는다', async () => {
  vi.mocked(invoke).mockResolvedValue(note);
  const { result, saved } = setup();
  saved.mockImplementation(() => { throw new Error('전환 실패'); });
  act(() => { result.current.draft.startNew(null); result.current.draft.change({ title: '제목' }); });
  await act(async () => { await expect(result.current.draft.save()).rejects.toThrow('전환 실패'); });
  expect(result.current.draft.isSaving).toBe(false);
  expect(result.current.toasts.some((toast) => toast.message === '전환 실패')).toBe(false);
});
