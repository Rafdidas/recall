import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { EditorView } from '@codemirror/view';
import { invoke } from '@tauri-apps/api/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../api/queryClient';
import { makeTempMark } from '../../lib/secretMark';
import { toastActions } from '../../state/useToasts';
import { VaultProvider } from '../vault/VaultProvider';
import { NoteEditor } from './NoteEditor';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

// jsdom에 없는 붙여넣기 객체와 PC 클립보드는 모두 가짜로 둔다.
class FakeData {
  values: Record<string, string> = {};
  files: File[] = [];
  get types() { return Object.keys(this.values); }
  getData(type: string) { return this.values[type] ?? ''; }
  setData(type: string, value: string) { this.values[type] = value; }
  clearData() { this.values = {}; }
}
class FakeClipboardEvent extends Event {
  clipboardData: FakeData;
  constructor(type: string, init: EventInit & { clipboardData: FakeData }) {
    super(type, init);
    this.clipboardData = init.clipboardData;
  }
}

const execCommand = vi.fn<(command: string) => boolean>();
const readText = vi.fn<() => Promise<string>>();

beforeEach(() => {
  vi.stubGlobal('DataTransfer', FakeData);
  vi.stubGlobal('ClipboardEvent', FakeClipboardEvent);
  Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true });
  Object.defineProperty(navigator, 'clipboard', { value: { readText }, configurable: true });
  execCommand.mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'execCommand');
  Reflect.deleteProperty(navigator, 'clipboard');
});

function setup(body: string) {
  const addSecret = vi.fn(() => 1);
  const showError = vi.spyOn(toastActions, 'showError');
  vi.mocked(invoke).mockResolvedValue({ state: 'ready' });
  const props = { draft: { session: 1, noteId: 1, categoryId: null, title: '제목', body },
    isSaving: false, error: null, onChange: vi.fn(), onSave: vi.fn(), onCancel: vi.fn(), addSecret, getSecret: vi.fn() };
  const client = createQueryClient();
  const tree = (isSaving: boolean) => (
    <QueryClientProvider client={client}><VaultProvider><NoteEditor {...props} isSaving={isSaving} /></VaultProvider></QueryClientProvider>
  );
  const result = render(tree(false));
  const view = EditorView.findFromDOM(screen.getByLabelText('본문'))!;
  const setSaving = (isSaving: boolean) => result.rerender(tree(isSaving));
  return { view, addSecret, showError, setSaving };
}

function select(view: EditorView, from: number, to: number) {
  act(() => {
    view.focus();
    view.dispatch({ selection: { anchor: from, head: to } });
  });
}

// 마우스 우클릭. 눌린 위치의 본문 위치는 jsdom이 계산하지 못하므로 정해 준다.
function rightClick(view: EditorView, position: number, target: Element = view.contentDOM) {
  vi.spyOn(view, 'posAtCoords').mockReturnValue(position);
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 });
  act(() => { target.dispatchEvent(event); });
  return event;
}

function menu() {
  return screen.queryByRole('menu', { name: '본문 메뉴' });
}

async function choose(view: EditorView, name: string) {
  rightClick(view, view.state.selection.main.from);
  fireEvent.click(within(await screen.findByRole('menu', { name: '본문 메뉴' })).getByRole('menuitem', { name }));
}

// TC-SEC-31: 메뉴의 잠그기는 단축키와 같은 결과를 낸다.
it('메뉴로 선택한 값만 잠근다', async () => {
  const { view, addSecret } = setup('앞 값\n다음 \n뒤');
  select(view, 1, 8);
  await choose(view, '비밀번호 잠그기');
  await waitFor(() => expect(addSecret).toHaveBeenCalledWith('값\n다음'));
  expect(view.state.doc.toString()).toBe(`앞 ${makeTempMark(1)} \n뒤`);
  expect(view.state.selection.main.head).toBe(2 + makeTempMark(1).length);
});

// TC-SEC-38: 선택이 없거나 선택 밖을 누르면 Windows 기본 메뉴를 둔다.
it.each([
  ['선택 없음', 0, 0, 0],
  ['선택 앞', 2, 4, 1],
  ['선택 뒤', 1, 3, 4],
])('%s 우클릭은 기본 메뉴를 둔다', (_name, from, to, position) => {
  const { view } = setup('가나다라');
  select(view, from, to);
  const event = rightClick(view, position);
  expect(event.defaultPrevented).toBe(false);
  expect(menu()).toBeNull();
});

// TC-SEC-38: 선택의 양 끝을 포함해 선택 위를 누르면 앱 메뉴가 열린다.
it.each([1, 2, 3])('선택 위(%i) 우클릭은 앱 메뉴를 연다', async (position) => {
  const { view } = setup('가나다라');
  select(view, 1, 3);
  const event = rightClick(view, position);
  expect(event.defaultPrevented).toBe(true);
  expect(await screen.findByRole('menu', { name: '본문 메뉴' })).toBeTruthy();
});

// TC-SEC-38: 저장 중에는 어떤 메뉴도 열지 않는다.
it('저장 중 우클릭은 메뉴를 열지 않는다', () => {
  const { view, setSaving } = setup('가나다라');
  select(view, 1, 3);
  setSaving(true);
  const event = rightClick(view, 2);
  expect(event.defaultPrevented).toBe(true);
  expect(menu()).toBeNull();
});

// TC-SEC-38: 키보드(Shift+F10, 메뉴 키)로 열면 위치를 보지 않는다.
it('키보드로도 선택이 있으면 연다', async () => {
  const { view } = setup('가나다라');
  const position = vi.spyOn(view, 'posAtCoords').mockReturnValue(0);
  expect(fireEvent.contextMenu(view.contentDOM, { button: 0 })).toBe(true);
  expect(menu()).toBeNull();
  select(view, 1, 3);
  expect(fireEvent.contextMenu(view.contentDOM, { button: 0 })).toBe(false);
  expect(await screen.findByRole('menu', { name: '본문 메뉴' })).toBeTruthy();
  expect(position).not.toHaveBeenCalled();
});

// TC-SEC-38: 잠긴 값 표시 위에서는 선택 메뉴 대신 잠긴 값 메뉴를 연다.
it('표시 위에서는 표시를 선택하고 잠긴 값 메뉴를 연다', async () => {
  const mark = makeTempMark(1);
  const { view } = setup(`가${mark}나`);
  select(view, 0, view.state.doc.length);
  const event = rightClick(view, 1, view.contentDOM.querySelector('.secret-chip-editor')!);
  expect(event.defaultPrevented).toBe(true);
  expect(await screen.findByRole('menu', { name: '잠긴 값 메뉴' })).toBeTruthy();
  expect(menu()).toBeNull();
  expect([view.state.selection.main.from, view.state.selection.main.to]).toEqual([1, 1 + mark.length]);
});

// TC-SEC-38: 메뉴를 닫으면 본문에 초점이 돌아가고 선택이 남는다.
it.each(['Esc', '바깥 클릭'])('%s로 닫으면 초점과 선택을 지킨다', async (how) => {
  const { view } = setup('가나다라');
  select(view, 1, 3);
  rightClick(view, 2);
  const opened = await screen.findByRole('menu', { name: '본문 메뉴' });
  await waitFor(() => expect(opened.contains(document.activeElement)).toBe(true));
  if (how === 'Esc') fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  else {
    act(() => { (document.activeElement as HTMLElement).blur(); });
    fireEvent.pointerDown(document.body);
  }
  await waitFor(() => expect(document.activeElement).toBe(view.contentDOM));
  expect(view.state.selection.main.from).toBe(1);
  expect(view.state.selection.main.to).toBe(3);
});

// TC-SEC-38: 잘라내기와 복사는 편집기에 초점을 둔 채 브라우저 명령을 부른다.
it.each([['잘라내기', 'cut'], ['복사', 'copy']])('%s는 편집기에서 실행한다', async (name, command) => {
  const { view, showError } = setup('가나다라');
  let focused: Element | null = null;
  execCommand.mockImplementation(() => { focused = document.activeElement; return true; });
  select(view, 1, 3);
  await choose(view, name);
  expect(execCommand).toHaveBeenCalledWith(command);
  expect(focused).toBe(view.contentDOM);
  expect(showError).not.toHaveBeenCalled();
});

// TC-SEC-38: 복사 명령이 실패하면 알린다.
it('복사에 실패하면 알린다', async () => {
  const { view, showError } = setup('가나다라');
  execCommand.mockReturnValue(false);
  select(view, 1, 3);
  await choose(view, '복사');
  expect(showError).toHaveBeenCalledWith('복사하지 못했습니다. 다시 시도해 주세요');
});

// TC-SEC-38: 붙여넣기는 선택한 글자를 바꾼다.
it('보통 글자를 선택 자리에 붙인다', async () => {
  const { view } = setup('가나다라');
  readText.mockResolvedValue('새 값');
  select(view, 1, 3);
  await choose(view, '붙여넣기');
  await waitFor(() => expect(view.state.doc.toString()).toBe('가새 값라'));
});

// TC-SEC-38: 읽는 동안 문서가 바뀌었거나 저장이 시작됐거나 빈 글자면 붙이지 않는다.
it.each(['문서 변경', '저장 중', '빈 글자'])('%s이면 붙이지 않는다', async (change) => {
  const { view, showError, setSaving } = setup('가나다라');
  let finish!: (text: string) => void;
  readText.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  select(view, 1, 3);
  await choose(view, '붙여넣기');
  if (change === '문서 변경') act(() => view.dispatch({ changes: { from: 0, insert: '앞' } }));
  if (change === '저장 중') setSaving(true);
  const before = view.state.doc.toString();
  await act(async () => finish(change === '빈 글자' ? '' : '새 값'));
  expect(view.state.doc.toString()).toBe(before);
  expect(showError).not.toHaveBeenCalled();
});

// TC-SEC-38: 클립보드를 읽지 못하면 단축키를 안내한다.
it('읽기에 실패하면 알린다', async () => {
  const { view, showError } = setup('가나다라');
  readText.mockRejectedValue(new Error('거부'));
  select(view, 1, 3);
  await choose(view, '붙여넣기');
  await waitFor(() => expect(showError).toHaveBeenCalledWith('붙여 넣지 못했습니다. Ctrl+V를 눌러 주세요'));
  expect(view.state.doc.toString()).toBe('가나다라');
});

// TC-SEC-38: 믿을 수 없는 가림 글자는 붙이지 않고 Ctrl+V를 안내한다.
it('잠긴 값을 믿을 수 없으면 알린다', async () => {
  const { view, showError } = setup(`${makeTempMark(1)}뒤`);
  select(view, 0, makeTempMark(1).length);
  act(() => { view.contentDOM.dispatchEvent(new FakeClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData: new FakeData() })); });
  fireEvent.blur(window);
  readText.mockResolvedValue('••••••••');
  await choose(view, '붙여넣기');
  await waitFor(() => expect(showError).toHaveBeenCalledWith('잠긴 값은 Ctrl+V로 붙여 넣으세요'));
  expect(view.state.doc.toString()).toBe(`${makeTempMark(1)}뒤`);
});
