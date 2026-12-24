import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { invoke } from '@tauri-apps/api/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../../App';

const windowApi = vi.hoisted(() => ({ onCloseRequested: vi.fn(), destroy: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => windowApi }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
const note = { id: 1, title: '제목', body: '', createdAt: 1, updatedAt: 1,
  deletedAt: null, isFavorite: false, categories: [] };
let close!: (event: { preventDefault(): void }) => void;
let fail = false;

beforeEach(() => {
  fail = false;
  windowApi.onCloseRequested.mockImplementation(async (handler) => { close = handler; return vi.fn(); });
  windowApi.destroy.mockResolvedValue(undefined);
  vi.mocked(invoke).mockImplementation((command) => {
    if (command === 'get_app_state') return Promise.resolve({ lastList: null, lastNoteId: null });
    if (command === 'get_sidebar') return Promise.resolve({ categories: [], uncategorizedCount: 0, trashCount: 0 });
    if (command === 'get_home') return Promise.resolve({ favorites: [], frequent: [], totalNotes: 0 });
    if (command === 'create_note') return fail
      ? Promise.reject({ code: 'INTERNAL', message: '저장 실패', field: null }) : Promise.resolve(note);
    if (command === 'get_note') return Promise.resolve(note);
    return Promise.resolve();
  });
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

// TC-APP-12: 닫기 확인의 세 선택과 저장 실패는 각각 알맞은 창 동작을 한다.
it.each(['취소', '저장 안 함', '저장', '저장 실패'] as const)('닫기에서 %s를 처리한다', async (choice) => {
  fail = choice === '저장 실패';
  render(<App />);
  await screen.findByRole('button', { name: '홈' });
  await waitFor(() => expect(close).toBeDefined());
  fireEvent.click(screen.getAllByRole('button', { name: '새 메모' })[0]);
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '제목' } });
  const event = { preventDefault: vi.fn() };
  act(() => { close(event); close(event); });
  expect(event.preventDefault).toHaveBeenCalledTimes(2);
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: choice === '저장 실패' ? '저장' : choice }));
  if (choice === '저장' || choice === '저장 안 함') {
    await waitFor(() => expect(windowApi.destroy).toHaveBeenCalledOnce());
  } else {
    if (fail) await screen.findAllByText('저장 실패');
    expect(windowApi.destroy).not.toHaveBeenCalled();
    expect((screen.getByLabelText('제목') as HTMLInputElement).value).toBe('제목');
  }
});

// TC-APP-12: 변경 없는 새 메모는 확인창 없이 기본 닫기 처리를 따른다.
it('변경이 없으면 창 닫기를 막지 않는다', async () => {
  render(<App />);
  await screen.findByRole('button', { name: '홈' });
  await waitFor(() => expect(close).toBeDefined());
  fireEvent.click(screen.getAllByRole('button', { name: '새 메모' })[0]);
  const event = { preventDefault: vi.fn() };
  act(() => close(event));
  expect(event.preventDefault).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
});

// TC-APP-12: 새 메모 번호가 화면 상태에 기록되고 난 뒤에 창을 닫는다.
it('저장한 메모의 화면 상태 저장을 기다리고 한 번 닫는다', async () => {
  let finish!: () => void;
  vi.mocked(invoke).mockImplementation((command) => {
    if (command === 'get_app_state') return Promise.resolve({ lastList: null, lastNoteId: null });
    if (command === 'get_sidebar') return Promise.resolve({ categories: [], uncategorizedCount: 0, trashCount: 0 });
    if (command === 'get_home') return Promise.resolve({ favorites: [], frequent: [], totalNotes: 0 });
    if (command === 'create_note' || command === 'get_note') return Promise.resolve(note);
    if (command === 'save_app_state') return new Promise<void>((resolve) => { finish = resolve; });
    return Promise.resolve();
  });
  render(<App />);
  await screen.findByRole('button', { name: '홈' });
  await waitFor(() => expect(close).toBeDefined());
  fireEvent.click(screen.getAllByRole('button', { name: '새 메모' })[0]);
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '제목' } });
  const event = { preventDefault: vi.fn() };
  act(() => close(event));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '저장' }));
  await waitFor(() => expect(invoke).toHaveBeenCalledWith('save_app_state', {
    input: { lastList: { kind: 'home' }, lastNoteId: 1 },
  }));
  expect(windowApi.destroy).not.toHaveBeenCalled();
  act(() => close(event));
  expect(event.preventDefault).toHaveBeenCalledTimes(2);
  await act(async () => { finish(); await Promise.resolve(); });
  await waitFor(() => expect(windowApi.destroy).toHaveBeenCalledOnce());
});

// TC-APP-12: 화면 상태 저장 자체가 실패해도 창은 닫는다.
it('화면 상태 저장 실패 후에도 닫는다', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.mocked(invoke).mockImplementation((command) => {
    if (command === 'get_app_state') return Promise.resolve({ lastList: null, lastNoteId: null });
    if (command === 'get_sidebar') return Promise.resolve({ categories: [], uncategorizedCount: 0, trashCount: 0 });
    if (command === 'get_home') return Promise.resolve({ favorites: [], frequent: [], totalNotes: 0 });
    if (command === 'create_note' || command === 'get_note') return Promise.resolve(note);
    if (command === 'save_app_state') return Promise.reject({ code: 'INTERNAL' });
    return Promise.resolve();
  });
  render(<App />);
  await screen.findByRole('button', { name: '홈' });
  fireEvent.click(screen.getAllByRole('button', { name: '새 메모' })[0]);
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '제목' } });
  act(() => close({ preventDefault: vi.fn() }));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '저장' }));
  await waitFor(() => expect(windowApi.destroy).toHaveBeenCalledOnce());
  expect(warn).toHaveBeenCalledWith('INTERNAL');
  warn.mockRestore();
});

// TC-APP-12: 확인창에서 저장이 즉시 실패해도 편집기의 본문에 초점을 돌린다.
it('확인창 저장 실패 뒤 본문에 초점을 돌린다', async () => {
  fail = true;
  render(<App />);
  await screen.findByRole('button', { name: '홈' });
  fireEvent.click(screen.getAllByRole('button', { name: '새 메모' })[0]);
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '제목' } });
  act(() => close({ preventDefault: vi.fn() }));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '저장' }));
  await screen.findAllByText('저장 실패');
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('본문')));
});
