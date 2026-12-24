// 목록 종류, 빈 상태, 열기와 다시 시도를 통합해서 확인한다.
import { fireEvent, render, screen, cleanup, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import App from '../../App';
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
const summary = { id: 7, title: '테스트 메모', updatedAt: 1, deletedAt: null, isFavorite: true };
const note = { ...summary, body: '첫 줄\n둘째 줄', createdAt: 1, categories: [] };
const sidebar = {
  categories: [
    {
      id: 1,
      name: '상위',
      parentId: null,
      noteCount: 0,
      children: [{ id: 2, name: '하위', parentId: 1, noteCount: 1, children: [] }],
    },
  ],
  uncategorizedCount: 0,
  trashCount: 0,
};
let saved: unknown;
let home: unknown;
let lists: unknown;
beforeEach(() => {
  saved = { lastList: null, lastNoteId: null };
  home = { favorites: [summary], frequent: [], totalNotes: 1 };
  lists = [];
  vi.mocked(invoke).mockImplementation((command) => {
    if (command === 'get_app_state') return Promise.resolve(saved);
    if (command === 'get_sidebar') return Promise.resolve(sidebar);
    if (command === 'get_home') return Promise.resolve(home);
    if (command === 'list_notes') return Promise.resolve(lists);
    if (command === 'get_note') return Promise.resolve(note);
    return Promise.resolve();
  });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it('홈에서 메모를 열고 사이드바 이동 시 상세를 비운다', async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: /테스트 메모/ }));
  expect((await screen.findByText('첫 줄 둘째 줄')).textContent).toBe('첫 줄\n둘째 줄');
  fireEvent.click(within(screen.getByRole('navigation', { name: '목록 선택' })).getByRole('button', { name: /미분류/ }));
  expect(await screen.findByText('모든 메모가 분류되어 있습니다')).toBeTruthy();
  expect(screen.getByText('왼쪽 목록에서 메모를 고르세요')).toBeTruthy();
  expect(document.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
});

it('비어 있는 홈과 휴지통 안내를 보여 준다', async () => {
  home = { favorites: [], frequent: [], totalNotes: 0 };
  render(<App />);
  expect(await screen.findByText('첫 메모를 만들어 보세요')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /휴지통/ }));
  expect(await screen.findByText('휴지통이 비어 있습니다')).toBeTruthy();
});

it('복원된 하위 분류의 상위를 펼치고 사용자가 접을 수 있다', async () => {
  saved = { lastList: { kind: 'category', categoryId: 2 }, lastNoteId: null };
  render(<App />);
  expect(await screen.findByRole('treeitem', { name: /하위/ })).toBeTruthy();
  expect(await screen.findByText('이 분류에 연결된 메모가 없습니다')).toBeTruthy();
  const arrow = screen.getByRole('treeitem', { name: '상위' }).querySelector('svg.lucide-chevron-right');
  expect(arrow).not.toBeNull();
  fireEvent.click(arrow!);
  await waitFor(() => expect(screen.queryByRole('treeitem', { name: /하위/ })).toBeNull());
});

it('펼쳐진 다른 상위를 처음 누르면 선택만 하고 다시 누르면 접는다', async () => {
  saved = { lastList: { kind: 'category', categoryId: 2 }, lastNoteId: null };
  render(<App />);
  expect(await screen.findByRole('treeitem', { name: /하위/ })).toBeTruthy();
  const parent = screen.getByRole('treeitem', { name: '상위' });
  fireEvent.click(parent);
  expect(parent.getAttribute('aria-current')).toBe('page');
  expect(screen.getByRole('treeitem', { name: /하위/ })).toBeTruthy();
  fireEvent.click(parent);
  await waitFor(() => expect(screen.queryByRole('treeitem', { name: /하위/ })).toBeNull());
});

it('사이드바 조회 실패 시에도 분류 목록 머리글에 기본 이름을 표시한다', async () => {
  saved = { lastList: { kind: 'category', categoryId: 2 }, lastNoteId: null };
  lists = [summary];
  vi.mocked(invoke).mockImplementation((command) => {
    if (command === 'get_app_state') return Promise.resolve(saved);
    if (command === 'get_sidebar') return Promise.reject({ code: 'INTERNAL' });
    if (command === 'list_notes') return Promise.resolve(lists);
    return Promise.resolve();
  });
  render(<App />);
  expect(await screen.findByText('분류를 불러오지 못했습니다')).toBeTruthy();
  expect(await screen.findByRole('heading', { name: '분류 · 1' })).toBeTruthy();
});

it('상위 분류를 키보드로 접어도 선택한 하위 분류를 다시 펼치지 않는다', async () => {
  saved = { lastList: { kind: 'category', categoryId: 2 }, lastNoteId: null };
  render(<App />);
  expect(await screen.findByRole('treeitem', { name: /하위/ })).toBeTruthy();
  fireEvent.keyDown(screen.getByRole('treeitem', { name: '상위' }), { key: 'ArrowLeft' });
  await waitFor(() => expect(screen.queryByRole('treeitem', { name: /하위/ })).toBeNull());
  expect(screen.getByRole('heading', { name: '하위 · 0' })).toBeTruthy();
});

it('상위의 펼침 화살표는 선택을 바꾸지 않고 트리만 접는다', async () => {
  saved = { lastList: { kind: 'category', categoryId: 2 }, lastNoteId: null };
  render(<App />);
  expect(await screen.findByRole('treeitem', { name: /하위/ })).toBeTruthy();
  const arrow = screen.getByRole('treeitem', { name: '상위' }).querySelector('svg.lucide-chevron-right');
  expect(arrow).not.toBeNull();
  fireEvent.click(arrow!);
  await waitFor(() => expect(screen.queryByRole('treeitem', { name: /하위/ })).toBeNull());
  expect(screen.getByRole('heading', { name: '하위 · 0' })).toBeTruthy();
});

it('조회 실패는 그 칸에서 다시 시도한다', async () => {
  vi.mocked(invoke).mockImplementation((command) => {
    if (command === 'get_app_state') return Promise.resolve({ lastList: null, lastNoteId: null });
    if (command === 'get_sidebar') return Promise.resolve(sidebar);
    if (command === 'get_home') return Promise.reject({ code: 'INTERNAL' });
    return Promise.resolve();
  });
  render(<App />);
  expect(await screen.findByText('목록을 불러오지 못했습니다')).toBeTruthy();
  expect(screen.getByRole('button', { name: /휴지통/ })).toBeTruthy();
  fireEvent.click(screen.getByText('다시 시도'));
  await waitFor(() =>
    expect(vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === 'get_home').length).toBe(2),
  );
});

it('분류와 휴지통에 메모가 있으면 이름과 삭제 날짜를 보여 준다', async () => {
  saved = { lastList: { kind: 'category', categoryId: 2 }, lastNoteId: null };
  lists = [summary];
  render(<App />);
  expect(await screen.findByText('하위 · 1')).toBeTruthy();
  expect(screen.getByRole('button', { name: /테스트 메모/ })).toBeTruthy();
  lists = [{ ...summary, deletedAt: 1 }];
  fireEvent.click(screen.getByRole('button', { name: /휴지통/ }));
  expect(await screen.findByText('휴지통 · 1')).toBeTruthy();
  expect(screen.getByText(/삭제$/)).toBeTruthy();
});

it('열기 실패의 종류에 따라 상세에 오류와 재시도를 보여 준다', async () => {
  let errorCode = 'NOT_FOUND';
  vi.mocked(invoke).mockImplementation((command) => {
    if (command === 'get_app_state') return Promise.resolve(saved);
    if (command === 'get_sidebar') return Promise.resolve(sidebar);
    if (command === 'get_home') return Promise.resolve(home);
    if (command === 'get_note')
      return Promise.reject({ code: errorCode, message: '이미 삭제된 메모입니다', field: null });
    return Promise.resolve();
  });
  render(<App />);
  const item = await screen.findByRole('button', { name: /테스트 메모/ });
  fireEvent.click(item);
  expect(await screen.findByText('이미 삭제된 메모입니다')).toBeTruthy();
  expect(screen.queryByText('다시 시도')).toBeNull();
  errorCode = 'INTERNAL';
  fireEvent.click(item);
  expect(await screen.findByText('메모를 불러오지 못했습니다')).toBeTruthy();
  fireEvent.click(screen.getByText('다시 시도'));
  await waitFor(() =>
    expect(vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === 'get_note')).toHaveLength(3),
  );
});

// F-06: 상세의 링크는 명령으로 한 번 열고 실패를 알린다.
it('본문 링크 실패를 알림으로 표시한다', async () => {
  vi.mocked(invoke).mockImplementation((command) => {
    if (command === 'get_app_state') return Promise.resolve(saved);
    if (command === 'get_sidebar') return Promise.resolve(sidebar);
    if (command === 'get_home') return Promise.resolve(home);
    if (command === 'get_note') return Promise.resolve({ ...note, body: '[링크](https://a.com)' });
    if (command === 'open_external_url') return Promise.reject({ code: 'OPEN_FAILED', message: '열기 실패' });
    return Promise.resolve();
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: /테스트 메모/ }));
  fireEvent.click(await screen.findByRole('link', { name: '링크' }));
  expect(await screen.findByRole('button', { name: '닫기' })).toBeTruthy();
  expect(vi.mocked(invoke).mock.calls.filter(([command]) => command === 'open_external_url')).toHaveLength(1);
});

// DTL-1: 분류 칩을 누르면 해당 목록으로 이동하고 상세는 비운다.
it('상세에서 미분류 칩을 누르면 목록으로 이동한다', async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: /테스트 메모/ }));
  const detail = await screen.findByRole('region', { name: '메모 상세' });
  fireEvent.click(await within(detail).findByRole('button', { name: '미분류' }));
  expect(await screen.findByText('왼쪽 목록에서 메모를 고르세요')).toBeTruthy();
  expect(await screen.findByText('모든 메모가 분류되어 있습니다')).toBeTruthy();
});
