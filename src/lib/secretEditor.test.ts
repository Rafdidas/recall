import { it, expect } from 'vitest';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { cursorCharLeft, cursorCharRight, selectCharRight, deleteCharBackward, deleteCharForward, deleteGroupBackward, history, undo } from '@codemirror/commands';
import { makeSecretMark, makeTempMark } from './secretMark';
import { secretEditor } from './secretEditor';

// TC-SEC-34: 저장 및 임시 표시를 원자 범위로 편집한다.
for (const make of [makeSecretMark, makeTempMark]) {
  it('표시를 숨기고 이동, 선택, 삭제 및 복원한다', () => {
    const mark = make(123);
    const view = new EditorView({ state: EditorState.create({ doc: `a${mark}b`, extensions: [history(), secretEditor({ hasValue: () => false, onUnknownSecret: () => {} })] }), parent: document.body });
    const chip = view.contentDOM.querySelector('.secret-chip-editor')!;
    expect(chip.getAttribute('aria-label')).toBe('잠긴 값');
    expect(view.contentDOM.innerHTML).not.toMatch(/[\u{10ff00}-\u{10ff19}]/u);
    expect(view.contentDOM.textContent).not.toMatch(/[\u{10ff00}-\u{10ff19}]/u);
    view.dispatch({ selection: { anchor: 1 } });
    cursorCharRight(view); expect(view.state.selection.main.head).toBe(1 + mark.length);
    cursorCharLeft(view); expect(view.state.selection.main.head).toBe(1);
    selectCharRight(view); expect(view.state.selection.main.to).toBe(1 + mark.length);
    for (const [command, pos] of [[deleteCharBackward, 1 + mark.length], [deleteCharForward, 1], [deleteGroupBackward, 1 + mark.length]] as const) {
      view.dispatch({ selection: { anchor: pos } }); command(view);
      expect(view.state.doc.toString()).toBe('ab'); undo(view);
      expect(view.state.doc.toString()).toBe(`a${mark}b`);
    }
    view.contentDOM.querySelector('.secret-chip-editor')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    expect(view.state.selection.main.from).toBe(1); expect(view.state.selection.main.to).toBe(1 + mark.length);
    view.destroy();
  });
  it('붙은 표시 하나만 지운다', () => {
    const mark = make(1);
    const view = new EditorView({ state: EditorState.create({ doc: mark + mark, extensions: [secretEditor({ hasValue: () => false, onUnknownSecret: () => {} })] }) });
    view.dispatch({ selection: { anchor: mark.length } }); deleteCharBackward(view);
    expect(view.state.doc.toString()).toBe(mark); view.destroy();
  });
}
it('표시가 없으면 위젯이 없다', () => {
  const view = new EditorView({ state: EditorState.create({ doc: '본문', extensions: [secretEditor({ hasValue: () => false, onUnknownSecret: () => {} })] }) });
  expect(view.contentDOM.querySelector('.secret-chip-editor')).toBeNull(); view.destroy();
});

// TC-SEC-34: 붙어 있는 위젯에서 클릭한 범위만 선택하고 오른쪽 클릭은 무시한다.
it('붙은 표시를 각각 클릭한다', () => {
  const first = makeSecretMark(1), second = makeSecretMark(2);
  const view = new EditorView({ state: EditorState.create({ doc: first + second, extensions: [secretEditor({ hasValue: () => false, onUnknownSecret: () => {} })] }), parent: document.body });
  const chips = view.contentDOM.querySelectorAll('.secret-chip-editor');
  chips[1].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  expect(view.state.selection.main.from).toBe(first.length);
  expect(view.state.selection.main.to).toBe(first.length + second.length);
  chips[0].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  expect(view.state.selection.main.from).toBe(0);
  expect(view.state.selection.main.to).toBe(first.length);
  chips[1].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 2 }));
  expect(view.state.selection.main.from).toBe(0);
  expect(view.state.selection.main.to).toBe(first.length);
  view.destroy();
});
