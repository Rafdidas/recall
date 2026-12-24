// DB 내보내기(F-16)와 진행 중의 닫기 막기, 설정 창이 열린 동안의 다른 동작을 확인한다.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { invoke } from '@tauri-apps/api/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as kit from '../trash/trashTestKit';
import { captureTimer, closeButton, dialog, openSettings, settingsSetup } from './settingsTestKit';

const windowApi = vi.hoisted(() => ({ onCloseRequested: vi.fn(), destroy: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => windowApi }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const EXPORTED = 'D:\\backup\\recall-backup-20261224-1620.db';
const UNSAVED = '저장하지 않은 변경이 있습니다';
let closeHandler: (event: { preventDefault(): void }) => void;
beforeEach(() => {
  windowApi.onCloseRequested.mockImplementation(async (fn) => { closeHandler = fn; return vi.fn(); });
  windowApi.destroy.mockResolvedValue(undefined);
  settingsSetup();
});
afterEach(kit.teardown);

/** 창의 ×를 누른 것처럼 요청하고, 앱이 막았는지 돌려준다. */
function requestClose() {
  const preventDefault = vi.fn();
  act(() => closeHandler({ preventDefault }));
  return preventDefault.mock.calls.length > 0;
}
function hold() {
  const pending = kit.deferred();
  kit.state.override.export_database = () => pending.promise;
  return pending;
}
const exportButton = (name: RegExp = /DB 파일 내보내기/) =>
  within(dialog()).getByRole('button', { name }) as HTMLButtonElement;
const busy = () => exportButton(/내보내는 중/);
const toast = async (text: string) => expect((await screen.findAllByText(text)).length).toBeGreaterThan(0);
const exportCalls = () => vi.mocked(invoke).mock.calls.filter((call) => call[0] === 'export_database');
const dirty = () => {
  kit.beginEdit();
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '쓰던 제목' } });
};

it('성공하면 인자 없이 한 번 보내고 「완료」와 경로를 알린 뒤 처음으로 돌아간다', async () => {
  kit.state.override.export_database = () => Promise.resolve({ path: EXPORTED });
  await kit.start();
  await openSettings();
  const elapse = captureTimer(1500);
  await act(async () => { fireEvent.click(exportButton()); });
  expect(exportCalls()).toEqual([['export_database']]);
  expect(exportButton(/완료/)).toBeTruthy();
  expect(screen.getAllByText('내보냈습니다').length).toBeGreaterThan(0);
  expect(screen.getAllByText(EXPORTED).length).toBeGreaterThan(0);
  elapse();
  expect(exportButton().disabled).toBe(false);
});

it('알림의 긴 경로는 줄을 바꾼다', async () => {
  kit.state.override.export_database = () => Promise.resolve({ path: EXPORTED });
  await kit.start();
  await openSettings();
  fireEvent.click(exportButton());
  await toast('내보냈습니다');
  const detail = screen.getAllByText(EXPORTED).find((node) => node.closest('[data-toast-id]'))!;
  expect(detail.className).toContain('break-all');
});

it('저장 위치를 고르지 않으면 알림 없이 처음 상태다', async () => {
  kit.state.override.export_database = () => Promise.resolve(null);
  await kit.start();
  await openSettings();
  await act(async () => { fireEvent.click(exportButton()); });
  expect(exportButton().disabled).toBe(false);
  expect(screen.queryByText('내보냈습니다')).toBeNull();
  expect(document.querySelector('[data-toast-id]')).toBeNull();
});

it('실패하면 받은 문구를 알리고 창을 유지하며 다시 보낼 수 있다', async () => {
  const message = '내보내지 못했습니다. 저장 공간이 부족합니다';
  kit.state.override.export_database = () => Promise.reject({ code: 'EXPORT_FAILED', message, field: null });
  await kit.start();
  await openSettings();
  fireEvent.click(exportButton());
  await toast(message);
  expect(exportButton().disabled).toBe(false);
  fireEvent.click(exportButton());
  await waitFor(() => expect(exportCalls()).toHaveLength(2));
});

it('진행 중에는 한 번만 보내고 설정 창을 닫을 수 없다', async () => {
  const pending = hold();
  await kit.start();
  const box = await openSettings();
  const button = exportButton();
  fireEvent.click(button);
  fireEvent.click(button);
  expect(busy().disabled).toBe(true);
  expect((closeButton(box) as HTMLButtonElement).disabled).toBe(true);
  expect((within(box).getByText('×') as HTMLButtonElement).disabled).toBe(true);
  fireEvent.keyDown(box, { key: 'Escape' });
  fireEvent.click(screen.getByRole('button', { name: '대화상자 바깥' }));
  await kit.flush();
  expect(dialog()).toBeTruthy();
  expect(exportCalls()).toHaveLength(1);
  await act(async () => pending.resolve(null));
  fireEvent.click(closeButton(box));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

it('버튼이 잠겨 초점을 잃었으면 끝난 뒤 내보내기 버튼으로 돌아온다', async () => {
  const pending = hold();
  await kit.start();
  await openSettings();
  const button = exportButton();
  act(() => button.focus());
  fireEvent.click(button);
  act(() => (document.activeElement as HTMLElement).blur());
  await act(async () => pending.resolve(null));
  expect(document.activeElement).toBe(button);
});

it.each(['성공', '실패'])('변경이 없어도 진행 중에는 앱 창 닫기를 무시하고 %s 뒤에는 닫힌다', async (result) => {
  const pending = hold();
  await kit.start();
  await openSettings();
  fireEvent.click(exportButton());
  expect(requestClose()).toBe(true);
  expect(windowApi.destroy).not.toHaveBeenCalled();
  expect(dialog()).toBeTruthy();
  await act(async () => {
    if (result === '성공') pending.resolve({ path: EXPORTED });
    else pending.reject({ code: 'EXPORT_FAILED', message: '내보내지 못했습니다', field: null });
  });
  expect(requestClose()).toBe(false);
});

it('쓰던 글이 있으면 진행 중의 닫기는 무시하고, 끝난 뒤에는 설정을 닫고 DLG-1만 띄운다', async () => {
  const pending = hold();
  await kit.start();
  dirty();
  await openSettings();
  fireEvent.click(exportButton());
  expect(requestClose()).toBe(true);
  await kit.flush();
  expect(screen.queryByText(UNSAVED)).toBeNull();
  expect(dialog()).toBeTruthy();
  await act(async () => pending.resolve(null));
  expect(requestClose()).toBe(true);
  expect(await screen.findByRole('dialog', { name: UNSAVED })).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole('dialog', { name: '설정' })).toBeNull());
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
});

it('설정이 열린 동안 Ctrl+K·N·S와 Delete를 무시한다', async () => {
  await kit.start();
  dirty();
  const box = await openSettings();
  for (const key of ['k', 'n', 's']) fireEvent.keyDown(box, { key, ctrlKey: true });
  fireEvent.keyDown(document.body, { key: 'Delete' });
  fireEvent.keyDown(box, { key: 'Delete' });
  await kit.flush();
  expect(box.contains(document.activeElement)).toBe(true);
  expect((screen.getByLabelText('제목') as HTMLInputElement).value).toBe('쓰던 제목');
  expect(kit.count('update_note') + kit.count('trash_note') + kit.count('create_note')).toBe(0);
});

it('설정을 열면 기다리던 검색 Enter를 취소한다', async () => {
  const pending = kit.deferred();
  kit.state.override.search_notes = () => pending.promise;
  await kit.start();
  const search = screen.getByRole('textbox', { name: '메모 검색' });
  act(() => search.focus());
  fireEvent.change(search, { target: { value: '둘째' } });
  fireEvent.keyDown(search, { key: 'Enter' });
  await openSettings();
  const reads = kit.count('get_note');
  const item = { note: kit.state.notes[1], matchIn: 'title', snippet: null };
  await act(async () => pending.resolve({ truncated: false, items: [item] }));
  await kit.flush();
  expect(kit.count('get_note')).toBe(reads);
});
