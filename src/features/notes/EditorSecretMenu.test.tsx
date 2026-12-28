import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { undo } from '@codemirror/commands';
import { EditorView } from '@codemirror/view';
import { invoke } from '@tauri-apps/api/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../api/queryClient';
import { makeSecretMark, makeTempMark } from '../../lib/secretMark';
import { useDraft, type DraftControl } from '../../state/useDraft';
import { toastActions } from '../../state/useToasts';
import { UnsavedChangesDialog } from '../workspace/UnsavedChangesDialog';
import { useShortcuts } from '../workspace/useShortcuts';
import { VaultProvider } from '../vault/VaultProvider';
import { NoteEditor } from './NoteEditor';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

// 값은 모두 지어낸 것이다. 클립보드와 명령은 가짜다.
const SAVED_VALUE = '지어낸-저장값';
const TEMP_VALUE = '지어낸 임시값\n둘째 줄';
const saved = makeSecretMark(7);
const locked = { code: 'VAULT_LOCKED', message: '잠김' };

type Handler = (input: any) => unknown;
let commands: Record<string, Handler>;
const calls = (name: string) => vi.mocked(invoke).mock.calls.filter(([command]) => command === name);

beforeEach(() => {
  commands = {
    reveal_secret: () => ({ value: SAVED_VALUE }),
    copy_with_secrets: () => undefined,
    update_note: (input) => ({ note: { id: 1, ...input }, linkChange: { kind: 'none' } }),
    clean_old_text: () => undefined,
    unlock_vault: () => undefined,
  };
  vi.mocked(invoke).mockImplementation((async (name: string, args?: any) =>
    commands[name]?.(args?.input)) as typeof invoke);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

// 실제 초안(useDraft)과 편집기를 함께 띄운다. {t}는 새로 잠근 임시 표시다.
function setup(template: string) {
  const showInfo = vi.spyOn(toastActions, 'showInfo');
  const showError = vi.spyOn(toastActions, 'showError');
  const save = vi.fn();
  const create = vi.fn();
  const search = vi.fn();
  let control!: DraftControl;
  let temp = '';
  function Harness({ isSaving, confirming }: { isSaving: boolean; confirming: boolean }) {
    control = useDraft(() => {}, () => {});
    useShortcuts({ confirming, editing: true, save, create, search });
    const draft = control.draft;
    return draft ? (
      <>
        <NoteEditor draft={draft} isSaving={isSaving || control.isSaving} confirming={confirming}
          error={control.error} onChange={control.change} onSave={() => void control.save()}
          onCancel={control.cancel} addSecret={control.addSecret} getSecret={control.getSecret} />
        <UnsavedChangesDialog open={confirming} title="제목" onAnswer={() => {}} />
      </>
    ) : null;
  }
  const client = createQueryClient();
  const tree = (isSaving: boolean, confirming: boolean) => (
    <QueryClientProvider client={client}><VaultProvider>
      <Harness isSaving={isSaving} confirming={confirming} />
    </VaultProvider></QueryClientProvider>
  );
  const result = render(tree(false, false));
  act(() => control.startEdit({ id: 1, title: '제목', body: '' } as never));
  const view = EditorView.findFromDOM(screen.getByLabelText('본문'))!;
  if (template.includes('{t}')) act(() => { temp = makeTempMark(control.addSecret(TEMP_VALUE)!); });
  const body = template.replaceAll('{t}', temp);
  // 저장한 메모를 연 것처럼 본문을 다시 시작점으로 잡는다.
  act(() => view.dispatch({ changes: { from: 0, insert: body } }));
  return {
    view, body, temp, showInfo, showError, save, create, search,
    control: () => control,
    setSaving: (value: boolean) => result.rerender(tree(value, false)),
    setConfirming: () => result.rerender(tree(false, true)),
    unmount: result.unmount,
  };
}

const chips = (view: EditorView) => view.contentDOM.querySelectorAll('.secret-chip-editor');

async function openMenu(view: EditorView, index = 0) {
  act(() => {
    chips(view)[index].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
  });
  return screen.findByRole('menu', { name: '잠긴 값 메뉴' });
}

async function choose(view: EditorView, name: string, index = 0) {
  const menu = await openMenu(view, index);
  await act(async () => { fireEvent.click(within(menu).getByRole('menuitem', { name })); });
}

const newValue = () => screen.getByLabelText('새 값') as HTMLTextAreaElement;
const replaceButton = () => screen.getByRole('button', { name: '바꾸기' }) as HTMLButtonElement;
const dialog = (name: string) => screen.queryByRole('dialog', { name });

async function replaceWith(view: EditorView, text: string) {
  await choose(view, '값 바꾸기…');
  await screen.findByRole('dialog', { name: '값 바꾸기' });
  fireEvent.change(await screen.findByLabelText('새 값'), { target: { value: text } });
  await act(async () => { fireEvent.click(replaceButton()); });
}

async function confirmUnlock(view: EditorView) {
  await choose(view, '잠금 해제…');
  const box = await screen.findByRole('dialog', { name: '잠금 해제' });
  await act(async () => { fireEvent.click(await within(box).findByRole('button', { name: '잠금 해제' })); });
}

const MARKS = [['저장된 표시', saved], ['임시 표시', '{t}']] as const;

// TC-SEC-37: 새 값만 newSecrets로 저장한다.
it.each(MARKS)('%s의 값을 바꾸면 새 값만 저장한다', async (_name, mark) => {
  const { view, body, control } = setup(`앞 ${mark} 뒤`);
  await replaceWith(view, '  지어낸 새값\n둘째\n ');
  const text = view.state.doc.toString();
  expect(text).not.toBe(body);
  expect(view.state.selection.main.head).toBe(text.length - 2);
  expect(control().isDirty).toBe(true);
  expect(dialog('값 바꾸기')).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(view.contentDOM));
  await act(async () => { await control().save(); });
  const input = (calls('update_note')[0][1] as any).input;
  expect(input.body).toBe(text);
  expect(input.newSecrets).toHaveLength(1);
  expect(input.newSecrets[0].value).toBe('지어낸 새값\n둘째');
  expect(calls('reveal_secret')).toHaveLength(0);
});

// TC-SEC-37: 잠금을 풀면 원래 글자가 본문에 나타나고 그대로 저장한다.
it.each([
  ['저장된 표시', saved, SAVED_VALUE, 1],
  ['임시 표시', '{t}', TEMP_VALUE, 0],
])('%s의 잠금을 푼다', async (_name, mark, value, reveals) => {
  const { view, control } = setup(`앞 ${mark} 뒤`);
  await confirmUnlock(view);
  await waitFor(() => expect(view.state.doc.toString()).toBe(`앞 ${value} 뒤`));
  expect(view.state.selection.main.head).toBe(2 + value.length);
  expect(control().isDirty).toBe(true);
  expect(calls('reveal_secret')).toHaveLength(reveals);
  await act(async () => { await control().save(); });
  const input = (calls('update_note')[0][1] as any).input;
  expect(input.body).toBe(`앞 ${value} 뒤`);
  expect(input.newSecrets).toEqual([]);
});

// TC-SEC-37: 취소하면 그대로다.
it.each(['값 바꾸기', '잠금 해제'])('%s를 취소하면 본문이 그대로다', async (name) => {
  const { view, body } = setup(`앞 ${saved} 뒤`);
  await choose(view, `${name}…`);
  const box = await screen.findByRole('dialog', { name });
  if (name === '값 바꾸기') fireEvent.change(await screen.findByLabelText('새 값'), { target: { value: '버릴 값' } });
  fireEvent.click(await within(box).findByRole('button', { name: '취소' }));
  await waitFor(() => expect(dialog(name)).toBeNull());
  expect(view.state.doc.toString()).toBe(body);
  expect(calls('reveal_secret')).toHaveLength(0);
  if (name === '값 바꾸기') {
    await choose(view, '값 바꾸기…');
    expect(((await screen.findByLabelText('새 값')) as HTMLTextAreaElement).value).toBe('');
  }
});

// TC-SEC-37: 되돌리기 한 번으로 원래 표시가 돌아온다.
it.each(['값 바꾸기', '잠금 해제'])('%s는 undo 한 번으로 돌아온다', async (name) => {
  const { view, body } = setup(`앞 ${saved} 뒤`);
  if (name === '값 바꾸기') await replaceWith(view, '지어낸 새값');
  else await confirmUnlock(view);
  await waitFor(() => expect(view.state.doc.toString()).not.toBe(body));
  act(() => { undo(view); });
  expect(view.state.doc.toString()).toBe(body);
});

// TC-SEC-37: 빈 값은 누를 수 없고, 공백뿐이거나 16KB를 넘으면 거절한다.
it.each([
  ['  \n ', '잠글 글자를 선택하세요'],
  ['a'.repeat(16_385), '잠글 수 있는 길이를 넘었습니다. 16KB까지 잠글 수 있습니다'],
])('잘못된 새 값은 거절한다 (%#)', async (text, message) => {
  const { view, body } = setup(`앞 ${saved} 뒤`);
  await choose(view, '값 바꾸기…');
  await screen.findByLabelText('새 값');
  expect(replaceButton().disabled).toBe(true);
  fireEvent.change(newValue(), { target: { value: text } });
  fireEvent.click(replaceButton());
  expect(screen.getByRole('alert').textContent).toBe(message);
  expect(view.state.doc.toString()).toBe(body);
});

// DLG-12: 가려서 보이고, Ctrl+Enter로만 바꾸며, 기존 값은 없다.
it('새 값 칸은 가려 두고 Ctrl+Enter로 바꾼다', async () => {
  const { view, body } = setup(`${saved}`);
  await choose(view, '값 바꾸기…');
  const input = (await screen.findByLabelText('새 값')) as HTMLTextAreaElement;
  expect(input.value).toBe('');
  expect(input.classList.contains('secret-textarea')).toBe(true);
  expect(input.getAttribute('spellcheck')).toBe('false');
  expect(input.getAttribute('autocomplete')).toBe('off');
  fireEvent.click(screen.getByRole('button', { name: '비밀번호 보기' }));
  expect(input.classList.contains('secret-textarea')).toBe(false);
  fireEvent.change(input, { target: { value: '지어낸 새값' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(view.state.doc.toString()).toBe(body);
  await act(async () => { fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true }); });
  expect(view.state.doc.toString()).not.toBe(body);
});

// TC-SEC-37: 창을 연 뒤 문서가 달라졌으면 바꾸지 않는다.
it.each(['값 바꾸기', '잠금 해제'])('%s 창을 연 뒤 문서가 달라지면 바꾸지 않는다', async (name) => {
  const { view, body } = setup(`앞 ${saved} 뒤`);
  await choose(view, `${name}…`);
  const box = await screen.findByRole('dialog', { name });
  act(() => view.dispatch({ changes: { from: 0, insert: '새' } }));
  if (name === '값 바꾸기') fireEvent.change(await screen.findByLabelText('새 값'), { target: { value: '지어낸 새값' } });
  const button = await within(box).findByRole('button', { name: name === '값 바꾸기' ? '바꾸기' : name });
  await act(async () => { fireEvent.click(button); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });
  expect(view.state.doc.toString()).toBe(`새${body}`);
});

// TC-SEC-37: 값을 가져오지 못하면 본문은 그대로고 알린다.
it('잠금 해제에 실패하면 알린다', async () => {
  commands.reveal_secret = () => Promise.reject({ code: 'SECRET_UNREADABLE', message: '읽을 수 없습니다' });
  const { view, body, showError } = setup(`${saved}`);
  await confirmUnlock(view);
  await waitFor(() => expect(showError).toHaveBeenCalledWith('읽을 수 없습니다'));
  expect(view.state.doc.toString()).toBe(body);
});

// TC-SEC-38: 선택이 표시 하나와 같으면 키보드로도 잠긴 값 메뉴, 아니면 선택 메뉴다.
it('키보드는 선택이 표시와 같을 때만 잠긴 값 메뉴를 연다', async () => {
  const { view } = setup(`가${saved}나`);
  act(() => view.dispatch({ selection: { anchor: 0, head: 1 + saved.length } }));
  fireEvent.contextMenu(view.contentDOM, { button: 0 });
  expect(await screen.findByRole('menu', { name: '본문 메뉴' })).toBeTruthy();
  expect(screen.queryByRole('menu', { name: '잠긴 값 메뉴' })).toBeNull();
  cleanup();
  const next = setup(`가${saved}나`);
  act(() => next.view.dispatch({ selection: { anchor: 1, head: 1 + saved.length } }));
  fireEvent.contextMenu(next.view.contentDOM, { button: 0 });
  const menu = await screen.findByRole('menu', { name: '잠긴 값 메뉴' });
  expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent))
    .toEqual(['복사', '보기', '값 바꾸기…', '잠금 해제…']);
});

// TC-SEC-38: 저장 중에는 위젯 메뉴도 막는다.
it('저장 중 위젯 우클릭은 막기만 한다', () => {
  const { view, setSaving } = setup(`${saved}`);
  setSaving(true);
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 });
  act(() => { chips(view)[0].dispatchEvent(event); });
  expect(event.defaultPrevented).toBe(true);
  expect(screen.queryByRole('menu', { name: '잠긴 값 메뉴' })).toBeNull();
});

// F-20: 보기와 가리기. 가리면 화면 코드에 값이 남지 않는다.
it.each([
  ['저장된 표시', saved, SAVED_VALUE, 1],
  ['임시 표시', '{t}', TEMP_VALUE, 0],
])('%s의 값을 보이고 가린다', async (_name, mark, value, reveals) => {
  const { view, body } = setup(`앞 ${mark} 뒤`);
  await choose(view, '보기');
  const shown = view.contentDOM.querySelector('[aria-label="보이는 값"]')!;
  expect(shown.textContent).toBe(value);
  expect(view.state.doc.toString()).toBe(body);
  expect(calls('reveal_secret')).toHaveLength(reveals);
  await choose(view, '가리기');
  expect(view.contentDOM.innerHTML).not.toContain('지어낸');
  expect(view.contentDOM.querySelector('[aria-label="보이는 값"]')).toBeNull();
});

// F-20: 30초 뒤 가리고, 다시 보면 새로 센다.
it('30초 뒤 가리고 다시 보면 새로 센다', async () => {
  const { view } = setup(`${saved}`);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const show = async () => {
    act(() => { chips(view)[0].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    const menu = screen.getByRole('menu', { name: '잠긴 값 메뉴' });
    await act(async () => { fireEvent.click(within(menu).getAllByRole('menuitem')[1]); });
  };
  await show();
  await act(async () => { await vi.advanceTimersByTimeAsync(29_000); });
  expect(view.contentDOM.textContent).toContain(SAVED_VALUE);
  await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
  expect(view.contentDOM.textContent).not.toContain(SAVED_VALUE);
  await show();
  await act(async () => { await vi.advanceTimersByTimeAsync(29_000); });
  expect(view.contentDOM.textContent).toContain(SAVED_VALUE);
});

// F-20: 한 번에 하나만 보인다.
it('다른 값을 보면 먼저 보던 값을 가린다', async () => {
  const { view } = setup(`${saved} {t}`);
  await choose(view, '보기', 0);
  await choose(view, '보기', 1);
  expect(view.contentDOM.textContent).not.toContain(SAVED_VALUE);
  expect(view.contentDOM.querySelectorAll('[aria-label="보이는 값"]')).toHaveLength(1);
});

// F-20: 저장을 시작하면 가린다.
it('저장을 시작하면 가린다', async () => {
  const { view, setSaving } = setup(`${saved}`);
  await choose(view, '보기');
  setSaving(true);
  expect(view.contentDOM.innerHTML).not.toContain(SAVED_VALUE);
});

// F-20: 늦게 온 값은 버린다.
it.each(['문서 변경', '저장 시작', '다른 값 보기', '편집기 없음'])('%s 뒤에 온 값은 버린다', async (change) => {
  let finish!: (result: unknown) => void;
  commands.reveal_secret = () => new Promise((resolve) => { finish = resolve; });
  const { view, setSaving, unmount, showError } = setup(`${saved} {t}`);
  await choose(view, '보기');
  if (change === '문서 변경') act(() => view.dispatch({ changes: { from: view.state.doc.length, insert: '!' } }));
  // 저장이 끝나 다시 편집할 수 있게 되어도 옛 값은 나타나지 않는다.
  if (change === '저장 시작') { setSaving(true); setSaving(false); }
  if (change === '다른 값 보기') await choose(view, '보기', 1);
  const dom = view.contentDOM;
  if (change === '편집기 없음') unmount();
  await act(async () => finish({ value: SAVED_VALUE }));
  expect(dom.innerHTML).not.toContain(SAVED_VALUE);
  expect(showError).not.toHaveBeenCalled();
});

// F-20: 보이는 값은 표시를 따라가고, 표시가 지워지면 버려진다.
it('앞에 입력해도 같은 표시가 보이고 지우면 버려진다', async () => {
  const { view } = setup(`${saved}{t}`);
  await choose(view, '보기', 0);
  act(() => view.dispatch({ changes: { from: 0, insert: '앞글' } }));
  expect(chips(view)[0].textContent).toBe(SAVED_VALUE);
  expect(chips(view)[1].textContent).toBe('••••••••');
  act(() => view.dispatch({ changes: { from: 2, to: 2 + saved.length } }));
  expect(chips(view)).toHaveLength(1);
  expect(view.contentDOM.innerHTML).not.toContain(SAVED_VALUE);
  act(() => { undo(view); });
  expect(view.contentDOM.innerHTML).not.toContain(SAVED_VALUE);
});

// 복사: 저장된 표시는 빈 newSecrets, 임시 표시는 그 값을 함께 보낸다.
it('저장된 표시와 임시 표시를 복사한다', async () => {
  const { view, temp, showInfo } = setup(`${saved} {t}`);
  await choose(view, '복사', 0);
  await choose(view, '복사', 1);
  const inputs = calls('copy_with_secrets').map(([, args]) => (args as any).input);
  expect(inputs[0]).toEqual({ text: saved, newSecrets: [] });
  expect(inputs[1].text).toBe(temp);
  expect(inputs[1].newSecrets).toEqual([{ tempId: expect.any(Number), value: TEMP_VALUE }]);
  expect(showInfo).toHaveBeenCalledTimes(2);
  expect(showInfo).toHaveBeenLastCalledWith('비밀번호를 복사했습니다. 30초 뒤 지워집니다');
});

// 복사: 실패하면 오류 문구를, 복구 창을 취소하면 아무것도 알리지 않는다.
it('복사 실패는 알리고 취소는 조용하다', async () => {
  commands.copy_with_secrets = () => Promise.reject({ code: 'CLIPBOARD', message: '복사 실패' });
  const { view, showInfo, showError } = setup(`${saved}`);
  await choose(view, '복사');
  await waitFor(() => expect(showError).toHaveBeenCalledExactlyOnceWith('복사 실패'));
  commands.copy_with_secrets = () => Promise.reject(locked);
  await choose(view, '복사');
  const box = await screen.findByRole('dialog', { name: '복구 비밀번호 입력' });
  fireEvent.click(await within(box).findByRole('button', { name: '취소' }));
  await act(async () => {});
  expect(showInfo).not.toHaveBeenCalled();
  expect(showError).toHaveBeenCalledTimes(1);
});

// F-22: VAULT_LOCKED면 복구 비밀번호 창을 거쳐 한 번만 이어서 한다.
it.each(['복사', '보기', '잠금 해제'])('%s: 복구 비밀번호를 넣으면 이어서 한 번 한다', async (action) => {
  const command = action === '복사' ? 'copy_with_secrets' : 'reveal_secret';
  const success = commands[command];
  let first = true;
  commands[command] = (input) => {
    if (first) { first = false; return Promise.reject(locked); }
    return success(input);
  };
  const { view, showInfo } = setup(`${saved}`);
  if (action === '잠금 해제') await confirmUnlock(view);
  else await choose(view, action);
  fireEvent.change(await screen.findByLabelText('복구 비밀번호'), { target: { value: '지어낸 복구 비밀번호' } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: '열기' })); });
  await waitFor(() => expect(calls(command)).toHaveLength(2));
  if (action === '복사') expect(showInfo).toHaveBeenCalledTimes(1);
  if (action === '보기') expect(view.contentDOM.textContent).toContain(SAVED_VALUE);
  if (action === '잠금 해제') expect(view.state.doc.toString()).toBe(SAVED_VALUE);
});

// 대화상자가 열려 있으면 앱 단축키를 실행하지 않는다.
it.each(['값 바꾸기', '잠금 해제'])('%s 창에서는 Ctrl+S/N/K를 막는다', async (name) => {
  const { view, save, create, search } = setup(`${saved}`);
  await choose(view, `${name}…`);
  await screen.findByRole('dialog', { name });
  for (const key of ['s', 'n', 'k']) {
    expect(fireEvent.keyDown(window, { ctrlKey: true, key })).toBe(false);
  }
  expect([save, create, search].map((fn) => fn.mock.calls.length)).toEqual([0, 0, 0]);
});

// 앱 창 닫기의 저장 확인이 뜨면 DLG-12, 13을 닫고, 초점은 저장 확인 창에 둔다.
it.each(['값 바꾸기', '잠금 해제'])('저장 확인이 뜨면 %s 창을 닫는다', async (name) => {
  const { view, body, setConfirming } = setup(`${saved}`);
  await choose(view, `${name}…`);
  await screen.findByRole('dialog', { name });
  setConfirming();
  await waitFor(() => expect(dialog(name)).toBeNull());
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
  expect(view.state.doc.toString()).toBe(body);
});
