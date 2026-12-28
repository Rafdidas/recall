import { act, cleanup, fireEvent, renderHook, screen, waitFor } from '@testing-library/react';
import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { invoke } from '@tauri-apps/api/core';
import { afterEach, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { createQueryClient } from '../api/queryClient';
import { useToastList } from './useToasts';
import { useDraft } from './useDraft';
import { VaultProvider } from '../features/vault/VaultProvider';
import { makeTempMark } from '../lib/secretMark';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
const note = { id: 1, title: '제목', body: '가\r\n나', createdAt: 1, updatedAt: 1,
  deletedAt: null, isFavorite: false, links: [], categories: [] };
afterEach(() => { cleanup(); vi.resetAllMocks(); onlineManager.setOnline(true); });

function setup() {
  const client = createQueryClient();
  const saved = vi.fn();
  const discarded = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}><VaultProvider>{children}</VaultProvider></QueryClientProvider>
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
    ['sidebar'], ['home'], ['notes'], ['note'], ['backlinks'], ['search'],
  ]);
});

// TC-SEC-36: 본문에 남은 알려진 임시 표시만 한 번씩 저장한다.
it('본문의 잠긴 값만 중복 없이 보낸다', async () => {
  vi.mocked(invoke).mockResolvedValue(note);
  const { result } = setup();
  let kept!: number; let removed!: number;
  act(() => {
    result.current.draft.startNew(null);
    kept = result.current.draft.addSecret('가상 값')!;
    removed = result.current.draft.addSecret('지운 값')!;
    result.current.draft.change({ title: '제목', body: makeTempMark(kept) + makeTempMark(kept) + makeTempMark(999999999999) });
  });
  await act(async () => { expect(await result.current.draft.save()).toBe(true); });
  expect(invoke).toHaveBeenCalledWith('create_note', { input: expect.objectContaining({ newSecrets: [{ tempId: kept, value: '가상 값' }] }) });
  expect(result.current.draft.getSecret(removed)).toBeUndefined();
});

// TC-SEC-36: 저장 실패에는 값을 보존하고 재시도에 같은 값을 전달한다.
it('실패 후 같은 잠긴 값을 다시 저장한다', async () => {
  vi.mocked(invoke).mockRejectedValueOnce({ code: 'INTERNAL', message: '실패' }).mockResolvedValue(note);
  const { result } = setup();
  let id!: number;
  act(() => { result.current.draft.startNew(null); id = result.current.draft.addSecret('가상 값')!; result.current.draft.change({ title: '제목', body: makeTempMark(id) }); });
  await act(async () => { expect(await result.current.draft.save()).toBe(false); });
  expect(result.current.draft.getSecret(id)).toBe('가상 값');
  await act(async () => { expect(await result.current.draft.save()).toBe(true); });
  const calls = vi.mocked(invoke).mock.calls.filter(([command]) => command === 'create_note');
  expect(calls).toHaveLength(2);
  expect(calls[0][1]).toEqual(calls[1][1]);
  expect(result.current.draft.getSecret(id)).toBeUndefined();
});

// TC-SEC-36: 편집을 버리거나 새로 시작하면 값을 지우고 번호를 재사용하지 않는다.
it('초안을 버리거나 새 편집을 시작하면 값을 지운다', () => {
  const { result } = setup();
  expect(result.current.draft.addSecret('없음')).toBeNull();
  let first!: number; let second!: number; let third!: number;
  const add = result.current.draft.addSecret;
  const get = result.current.draft.getSecret;
  act(() => { result.current.draft.startNew(null); first = add('첫 값')!; result.current.draft.change({ title: '제목' }); result.current.draft.cancel(); result.current.draft.answer('discard'); });
  expect(get(first)).toBeUndefined();
  act(() => { result.current.draft.startNew(null); second = add('둘째 값')!; result.current.draft.startEdit(note); });
  expect(get(second)).toBeUndefined();
  act(() => { third = add('셋째 값')!; result.current.draft.startNew(null); });
  expect(get(third)).toBeUndefined();
  expect(second).toBeGreaterThan(first);
  expect(third).toBeGreaterThan(second);
  expect(result.current.draft.addSecret).toBe(add);
  expect(result.current.draft.getSecret).toBe(get);
});

// TC-SEC-36: 잠금 해제 취소와 성공은 저장 잠금과 초안 수명을 지킨다.
it.each(['취소', '열기'])('복구 창에서 %s를 처리한다', async (choice) => {
  vi.mocked(invoke).mockImplementation((command) => {
    if (command === 'create_note' && vi.mocked(invoke).mock.calls.filter(([name]) => name === 'create_note').length === 1)
      return Promise.reject({ code: 'VAULT_LOCKED', message: '잠김' });
    return Promise.resolve(command === 'create_note' ? note : undefined);
  });
  const { result, saved } = setup();
  const initialToasts = result.current.toasts.length;
  let id!: number; let saving!: Promise<boolean>;
  act(() => { result.current.draft.startNew(null); id = result.current.draft.addSecret('가상 값')!; result.current.draft.change({ title: '제목', body: makeTempMark(id) }); saving = result.current.draft.save(); });
  await screen.findByText('복구 비밀번호 입력');
  expect(result.current.draft.isSaving).toBe(true);
  expect(result.current.draft.addSecret('차단')).toBeNull();
  if (choice === '열기') fireEvent.change(screen.getByLabelText('복구 비밀번호'), { target: { value: '가상 비밀번호' } });
  fireEvent.click(screen.getByRole('button', { name: choice }));
  await act(async () => { expect(await saving).toBe(choice === '열기'); });
  expect(result.current.draft.isSaving).toBe(false);
  expect(vi.mocked(invoke).mock.calls.filter(([name]) => name === 'create_note')).toHaveLength(choice === '열기' ? 2 : 1);
  if (choice === '취소') {
    expect(result.current.draft.getSecret(id)).toBe('가상 값');
    expect(result.current.draft.draft?.body).toBe(makeTempMark(id));
    expect(result.current.toasts).toHaveLength(initialToasts);
    expect(saved).not.toHaveBeenCalled();
  } else expect(saved).toHaveBeenCalledWith(note);
});

// TC-SEC-36: 정리는 저장을 기다리게 하지 않으며 오류만 알린다.
it('잠긴 값을 저장한 뒤 정리를 기다리지 않고 오류를 알린다', async () => {
  let rejectCleanup!: (error: unknown) => void;
  vi.mocked(invoke).mockImplementation((command) => command === 'clean_old_text'
    ? new Promise((_resolve, reject) => { rejectCleanup = reject; }) : Promise.resolve(note));
  const { result, saved } = setup();
  act(() => { result.current.draft.startNew(null); const id = result.current.draft.addSecret('가상 값')!; result.current.draft.change({ title: '제목', body: makeTempMark(id) }); });
  await act(async () => { expect(await result.current.draft.save()).toBe(true); });
  expect(saved).toHaveBeenCalledWith(note);
  expect(vi.mocked(invoke).mock.calls.filter(([name]) => name === 'clean_old_text')).toHaveLength(1);
  await act(async () => { rejectCleanup({ message: '정리 실패' }); });
  await waitFor(() => expect(result.current.toasts.some((toast) => toast.message === '정리 실패')).toBe(true));
});

// TC-SEC-36: 잠긴 값이 없으면 빈 배열을 보내고 정리하지 않는다.
it('잠긴 값이 없으면 빈 배열로 저장한다', async () => {
  vi.mocked(invoke).mockResolvedValue(note);
  const { result } = setup();
  act(() => { result.current.draft.startNew(null); result.current.draft.change({ title: '제목' }); });
  await act(async () => { expect(await result.current.draft.save()).toBe(true); });
  expect(invoke).toHaveBeenCalledWith('create_note', { input: expect.objectContaining({ newSecrets: [] }) });
  expect(invoke).not.toHaveBeenCalledWith('clean_old_text');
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

// TC-LINK-33: 저장 결과의 linkChange에 따라 알림을 띄우거나 띄우지 않는다.
it.each([
  [{ kind: 'changed', count: 3 }, '메모 3개의 링크도 바꿨습니다'],
  [{ kind: 'duplicateTitle' }, '같은 제목의 메모가 더 있어 링크는 바꾸지 않았습니다'],
  [{ kind: 'unlinkableTitle' }, '이 제목은 링크로 적을 수 없어 다른 메모의 링크는 바꾸지 않았습니다'],
  [{ kind: 'none' }, null],
])('링크 변경 결과 %j 를 알린다', async (linkChange, message) => {
  vi.mocked(invoke).mockResolvedValue({ note, linkChange });
  const { result, saved } = setup();
  const before = result.current.toasts.map((toast) => toast.id);
  act(() => { result.current.draft.startEdit(note); result.current.draft.change({ title: '새 제목' }); });
  await act(async () => { expect(await result.current.draft.save()).toBe(true); });
  expect(saved).toHaveBeenCalledWith(note);
  const added = result.current.toasts.filter((toast) => !before.includes(toast.id));
  expect(added.map((toast) => [toast.kind, toast.message])).toEqual(message ? [['info', message]] : []);
});

// TC-LINK-33: 저장 확인에서 [저장]을 골라 옮겨도 알림이 나오고, 고친 것이 없으면 알리지 않는다.
it('확인창의 저장은 알리고 고치지 않은 저장은 알리지 않는다', async () => {
  vi.mocked(invoke).mockResolvedValue({ note, linkChange: { kind: 'changed', count: 9 } });
  const { result } = setup();
  const added = () => result.current.toasts.filter((toast) => toast.message === '메모 9개의 링크도 바꿨습니다');
  act(() => { result.current.draft.startEdit(note); });
  await act(async () => { await result.current.draft.save(); });
  expect(invoke).not.toHaveBeenCalled();
  expect(added()).toHaveLength(0);
  const moved = vi.fn();
  act(() => { result.current.draft.startEdit(note); result.current.draft.change({ title: '새 제목' }); });
  act(() => { result.current.draft.guard(moved); });
  await act(async () => { result.current.draft.answer('save'); });
  await waitFor(() => expect(moved).toHaveBeenCalled());
  expect(added()).toHaveLength(1);
});

// TC-LINK-33: 저장에 실패하면 편집기를 그대로 두고 링크 알림은 없다.
it('저장 실패에는 초안을 유지한다', async () => {
  vi.mocked(invoke).mockRejectedValue({ code: 'VALIDATION', field: 'title', message: '링크 저장 실패' });
  const { result, saved } = setup();
  const infos = () => result.current.toasts.filter((toast) => toast.kind === 'info').length;
  const before = infos();
  act(() => { result.current.draft.startEdit(note); result.current.draft.change({ title: '새 제목' }); });
  await act(async () => { expect(await result.current.draft.save()).toBe(false); });
  expect(result.current.draft.draft?.title).toBe('새 제목');
  expect(result.current.draft.error?.message).toBe('링크 저장 실패');
  expect(saved).not.toHaveBeenCalled();
  expect(infos()).toBe(before);
});
