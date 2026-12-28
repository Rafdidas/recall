import { expect, it, vi } from 'vitest';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { secretEditor } from './secretEditor';
import { makeSecretMark, makeTempMark } from './secretMark';
import { pasteFromMenu } from './secretClipboard';

const format = 'application/x-recall-secret';
class FakeData {
  values: Record<string, string> = {};
  files: File[] = [];
  get types() { return Object.keys(this.values); }
  getData(type: string) { return this.values[type.toLowerCase() === 'text' ? 'text/plain' : type] ?? ''; }
  setData = vi.fn((type: string, value: string) => { this.values[type.toLowerCase() === 'text' ? 'text/plain' : type] = value; });
  clearData() { this.values = {}; }
}
function event(view: EditorView, type: string, data: FakeData) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, type.startsWith('drag') || type === 'drop' ? 'dataTransfer' : 'clipboardData', { value: data });
  Object.defineProperties(e, { clientX: { value: 0 }, clientY: { value: 0 } });
  view.contentDOM.dispatchEvent(e);
}
function editor(doc = '', options = { hasValue: (_id: number) => false, onUnknownSecret: () => {} }, readOnly = false) {
  const view = new EditorView({ parent: document.body, state: EditorState.create({ doc, extensions: [secretEditor(options), EditorState.readOnly.of(readOnly)] }) });
  view.focus();
  return view;
}
function select(view: EditorView, from: number, to: number) {
  view.focus();
  view.dispatch({ selection: { anchor: from, head: to } });
}

// TC-SEC-35: 복사와 잘라내기는 평문 표시 대신 가림 글자와 확인값만 보낸다.
for (const action of ['copy', 'cut']) it(`${action} 가림과 복원`, () => {
  const mark = makeSecretMark(3), source = editor(`a${mark}b`), data = new FakeData();
  select(source, 0, source.state.doc.length);
  event(source, action, data);
  expect(data.getData('text/plain')).toBe('a••••••••b');
  expect(Object.values(data.values).join('')).not.toMatch(/[\u{10ff00}-\u{10ff19}]/u);
  expect(data.getData(format)).toBeTruthy();
  expect(source.state.doc.toString()).toBe(action === 'cut' ? '' : `a${mark}b`);
  const target = editor(); event(target, 'paste', data);
  expect(target.state.doc.toString()).toBe(`a${mark}b`);
  source.destroy(); target.destroy();
});

// TC-SEC-35: 확인값이 없거나 틀리면 받은 가림 글자를 그대로 넣는다.
it('확인값 검증과 오래된 값 차단', () => {
  const mark = makeSecretMark(4), source = editor(mark), data = new FakeData();
  select(source, 0, mark.length); event(source, 'copy', data);
  const target = editor();
  data.values[format] = 'wrong'; event(target, 'paste', data);
  delete data.values[format]; event(target, 'paste', data);
  expect(target.state.doc.toString()).toBe('••••••••••••••••');
  source.dispatch({ changes: { from: 0, to: mark.length, insert: 'plain' } });
  select(source, 0, 5); event(source, 'copy', data);
  expect(data.getData(format)).toBe('');
  event(target, 'paste', data);
  expect(target.state.doc.toString()).toBe('••••••••••••••••plain');
  source.destroy(); target.destroy();
});

// TC-SEC-35: 끌기와 복사는 서로의 확인값을 덮어쓰지 않으며 끌기는 원본을 이동한다.
it('복사 후 다른 표시 끌기와 놓기', () => {
  const a = makeSecretMark(1), b = makeSecretMark(2), source = editor(a + b), copy = new FakeData(), drag = new FakeData();
  select(source, 0, a.length); event(source, 'copy', copy);
  select(source, a.length, a.length + b.length); event(source, 'dragstart', drag);
  const target = editor(); event(target, 'paste', copy);
  expect(target.state.doc.toString()).toBe(a);
  vi.spyOn(source, 'posAtCoords').mockReturnValue(0);
  event(source, 'drop', drag);
  expect(source.state.doc.toString()).toBe(b + a);
  source.destroy(); target.destroy();
});

// TC-SEC-35: 알 수 없는 임시 표시만 제거하고 한 번 알린다.
it('임시 표시 확인', () => {
  const unknown = vi.fn(), a = makeTempMark(1), b = makeTempMark(2);
  const source = editor(a + b + a), data = new FakeData();
  select(source, 0, source.state.doc.length); event(source, 'copy', data);
  const target = editor('', { hasValue: (id) => id === 2, onUnknownSecret: unknown });
  event(target, 'paste', data);
  expect(target.state.doc.toString()).toBe(b);
  expect(unknown).toHaveBeenCalledTimes(1);
  source.destroy(); target.destroy();
});

class FakeClipboardEvent extends Event {
  clipboardData: FakeData;
  constructor(type: string, init: EventInit & { clipboardData: FakeData }) {
    super(type, init);
    this.clipboardData = init.clipboardData;
  }
}

// 표시 하나를 복사한 편집기와 붙일 편집기를 만든다.
function copiedMark() {
  vi.stubGlobal('DataTransfer', FakeData);
  vi.stubGlobal('ClipboardEvent', FakeClipboardEvent);
  const mark = makeSecretMark(7), source = editor(`a${mark}\nb`), data = new FakeData();
  select(source, 0, source.state.doc.length);
  event(source, 'copy', data);
  return { mark, source, data, target: editor() };
}

// TC-SEC-38: 복사한 직후의 메뉴 붙여넣기는 줄바꿈 모양이 달라도 잠긴 값으로 붙는다.
for (const [name, text] of [['LF', 'a••••••••\nb'], ['CRLF', 'a••••••••\r\nb']]) {
  it(`메뉴 붙여넣기 ${name}`, () => {
    const { mark, source, target } = copiedMark();
    expect(pasteFromMenu(target, text)).toBe(true);
    expect(target.state.doc.toString()).toBe(`a${mark}\nb`);
    source.destroy(); target.destroy(); vi.unstubAllGlobals();
  });
}

// TC-SEC-38: 창을 벗어났거나 앱의 다른 곳에서 복사했으면 메뉴로는 붙이지 않는다.
for (const action of ['blur', 'copy', 'cut']) {
  it(`${action} 뒤에는 메뉴로 잠긴 값을 붙이지 않는다`, () => {
    const { mark, source, data, target } = copiedMark();
    if (action === 'blur') window.dispatchEvent(new Event('blur'));
    else document.body.dispatchEvent(new Event(action, { bubbles: true }));
    expect(pasteFromMenu(target, 'a••••••••\nb')).toBe(false);
    expect(target.state.doc.toString()).toBe('');
    // 다른 글자는 그대로 붙는다.
    expect(pasteFromMenu(target, '보통 글자')).toBe(true);
    expect(target.state.doc.toString()).toBe('보통 글자');
    // Ctrl+V는 확인값만 보므로 잠긴 값으로 붙는다.
    select(target, 0, target.state.doc.length);
    event(target, 'paste', data);
    expect(target.state.doc.toString()).toBe(`a${mark}\nb`);
    source.destroy(); target.destroy(); vi.unstubAllGlobals();
  });
}

// TC-SEC-35: 읽기 전용과 파괴된 뷰는 본문이나 전송 객체를 바꾸지 않는다.
it('읽기 전용과 리스너 정리', () => {
  const mark = makeSecretMark(1), view = editor(mark, undefined, true), data = new FakeData();
  select(view, 0, mark.length); event(view, 'cut', data); event(view, 'paste', data);
  expect(view.state.doc.toString()).toBe(mark);
  view.destroy(); data.setData.mockClear();
  const e = new Event('copy', { bubbles: true });
  Object.defineProperty(e, 'clipboardData', { value: data });
  view.dom.dispatchEvent(e);
  expect(data.setData).not.toHaveBeenCalled();
});
