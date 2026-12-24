// 설정 창(DLG-8)의 열기·닫기, 정보 표시, 경로 복사를 실제 App과 가짜 명령으로 확인한다.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as kit from '../trash/trashTestKit';
import { PATH, captureTimer, closeButton, dialog, openSettings, settingsButton, settingsSetup } from './settingsTestKit';

const windowApi = vi.hoisted(() => ({ onCloseRequested: vi.fn(), destroy: vi.fn() }));
vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: () => windowApi }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
const writeText = vi.fn();
beforeEach(() => {
  windowApi.onCloseRequested.mockResolvedValue(vi.fn());
  settingsSetup();
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
});
afterEach(() => { kit.teardown(); writeText.mockReset(); });

const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

// 07 · 7.7 DLG-8: 제목, 두 묶음, 경로, 버전, 처음 초점.
it('설정은 경로와 버전을 보여 주고 [닫기]에 초점을 둔다', async () => {
  await kit.start();
  const box = await openSettings();
  expect(within(box).getByRole('heading', { name: '설정' })).toBeTruthy();
  expect(box.className).toContain('max-w-[480px]');
  expect(within(box).getByRole('heading', { name: '데이터' })).toBeTruthy();
  expect(within(box).getByRole('heading', { name: '정보' })).toBeTruthy();
  const path = await within(box).findByText(PATH);
  expect(path.className).toContain('break-all');
  expect(path.className).toContain('select-text');
  expect(within(box).getByText('버전 0.1.0')).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(closeButton(box)));
});

it('설정 행은 선택 표시가 없고 우클릭해도 분류 메뉴가 열리지 않는다', async () => {
  await kit.start();
  fireEvent.contextMenu(settingsButton());
  expect(screen.queryByRole('menu')).toBeNull();
  await openSettings();
  expect(settingsButton().getAttribute('aria-current')).toBeNull();
});

it.each(['닫기', '×', 'Esc', '바깥'])('%s 로 닫으면 「설정」으로 초점이 돌아간다', async (how) => {
  await kit.start();
  const box = await openSettings();
  if (how === '닫기') fireEvent.click(closeButton(box));
  if (how === '×') fireEvent.click(within(box).getByText('×'));
  if (how === 'Esc') fireEvent.keyDown(box, { key: 'Escape' });
  if (how === '바깥') fireEvent.click(screen.getByRole('button', { name: '대화상자 바깥' }));
  await closed();
  await waitFor(() => expect(document.activeElement).toBe(settingsButton()));
});

it('분류를 불러오지 못해도 설정이 열린다', async () => {
  kit.state.override.get_sidebar = () => Promise.reject({ code: 'INTERNAL', message: '실패', field: null });
  await kit.start(() => screen.findByText('분류를 불러오지 못했습니다'));
  expect(within(await openSettings()).getByRole('button', { name: /DB 파일 내보내기/ })).toBeTruthy();
});

it('설정을 열고 닫아도 쓰던 글과 검색어가 그대로이고 저장 확인이 없다', async () => {
  await kit.start();
  kit.beginEdit();
  fireEvent.change(screen.getByLabelText('제목'), { target: { value: '쓰던 제목' } });
  const search = screen.getByRole('textbox', { name: '메모 검색' }) as HTMLInputElement;
  fireEvent.change(search, { target: { value: '둘째' } });
  const box = await openSettings();
  expect(screen.queryByText('저장하지 않은 변경이 있습니다')).toBeNull();
  fireEvent.click(closeButton(box));
  await closed();
  expect((screen.getByLabelText('제목') as HTMLInputElement).value).toBe('쓰던 제목');
  expect(search.value).toBe('둘째');
  expect(kit.count('update_note')).toBe(0);
});

it('정보를 불러오지 못하면 다시 시도할 수 있고 내보내기는 쓸 수 있다', async () => {
  kit.state.override.get_app_info = () => Promise.reject({ code: 'INTERNAL', message: '실패', field: null });
  await kit.start();
  const box = await openSettings();
  expect(await within(box).findByText('앱 정보를 불러오지 못했습니다')).toBeTruthy();
  const button = within(box).getByRole('button', { name: /DB 파일 내보내기/ }) as HTMLButtonElement;
  expect(button.disabled).toBe(false);
  delete kit.state.override.get_app_info;
  fireEvent.click(within(box).getByRole('button', { name: '다시 시도' }));
  expect(await within(box).findByText(PATH)).toBeTruthy();
  expect(within(box).getByText('버전 0.1.0')).toBeTruthy();
});

it('[복사]는 경로만 복사하고 1.5초 동안 「복사됨」이다', async () => {
  writeText.mockResolvedValue(undefined);
  await kit.start();
  const box = await openSettings();
  await within(box).findByText(PATH);
  const elapse = captureTimer(1500);
  await act(async () => { fireEvent.click(within(box).getByRole('button', { name: '복사' })); });
  expect(writeText).toHaveBeenCalledWith(PATH);
  expect(within(box).getByRole('button', { name: '복사됨' })).toBeTruthy();
  elapse();
  expect(within(box).getByRole('button', { name: '복사' })).toBeTruthy();
});

it('경로를 복사하지 못하면 알린다', async () => {
  writeText.mockRejectedValue(new Error('거부'));
  await kit.start();
  const box = await openSettings();
  await within(box).findByText(PATH);
  fireEvent.click(within(box).getByRole('button', { name: '복사' }));
  expect((await screen.findAllByText('복사하지 못했습니다')).length).toBeGreaterThan(0);
  expect(dialog()).toBeTruthy();
});

// 07 · 7.1: 아이콘만 있는 버튼에는 이름과 단축키를 보여 준다. 설명이 떠 있어도 Esc 한 번에 닫혀야 한다.
it('×에는 「닫기 (Esc)」 설명이 있고, 설명이 떠 있어도 Esc로 닫힌다', async () => {
  await kit.start();
  const box = await openSettings();
  const cross = within(box).getByText('×');
  fireEvent.pointerEnter(cross, { pointerType: 'mouse' });
  expect((await screen.findByRole('tooltip')).textContent).toContain('닫기 (Esc)');
  fireEvent.keyDown(cross, { key: 'Escape' });
  await closed();
});

// 분류가 많아도 「설정」이 트리와 미분류·휴지통 위에 겹치지 않게, 그 위 영역만 스크롤한다.
it('「설정」은 사이드바의 스크롤 영역 밖에 있다', async () => {
  await kit.start();
  const nav = screen.getByRole('navigation', { name: '목록 선택' });
  const scroller = nav.closest('.overflow-y-auto')!;
  expect(scroller).toBeTruthy();
  expect(scroller.contains(settingsButton())).toBe(false);
});
