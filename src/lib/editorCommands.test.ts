import { EditorSelection, EditorState, type Transaction } from '@codemirror/state';
import { history, undo } from '@codemirror/commands';
import { expect, it } from 'vitest';
import { codeBlock, heading2, heading3, link } from './editorCommands';

function apply(doc: string, from: number, to: number, command: typeof heading2) {
  let state = EditorState.create({ doc, selection: EditorSelection.single(from, to), extensions: [history()] });
  const target = { get state() { return state; }, dispatch: (tr: Transaction) => {
    state = tr.state;
  } };
  command(target);
  return { get state() { return state; }, undo: () => undo(target) };
}

// TC-NOTE-12: 여러 줄의 소제목을 한 번에 바꾸고 한 번에 실행 취소한다.
it('소제목을 줄마다 교체한다', () => {
  const result = apply('첫 줄\n### 둘째', 0, 10, heading2);
  expect(result.state.doc.toString()).toBe('## 첫 줄\n## 둘째');
  result.undo();
  expect(result.state.doc.toString()).toBe('첫 줄\n### 둘째');
  expect(apply('## 글', 0, 0, heading2).state.doc.toString()).toBe('## 글');
  expect(apply('## 글', 0, 0, heading3).state.doc.toString()).toBe('### 글');
});

// TC-NOTE-12: 코드 블록은 줄 중간과 선택 영역에서도 울타리를 줄 처음에 둔다.
it('코드 블록과 커서를 넣는다', () => {
  const empty = apply('', 0, 0, codeBlock).state;
  expect(empty.doc.toString()).toBe('```bash\n\n```');
  expect(empty.selection.main.head).toBe(8);
  const middle = apply('앞뒤', 1, 1, codeBlock).state;
  expect(middle.doc.toString()).toBe('앞\n```bash\n\n```\n뒤');
  expect(apply('글', 0, 1, codeBlock).state.doc.toString()).toBe('```bash\n글\n```');
});

// TC-NOTE-12: 선택 여부에 따라 링크 안의 적절한 위치에 커서를 둔다.
it('링크를 넣는다', () => {
  const empty = apply('', 0, 0, link).state;
  expect(empty.doc.toString()).toBe('[](https://)');
  expect(empty.selection.main.head).toBe(1);
  const selected = apply('글', 0, 1, link).state;
  expect(selected.doc.toString()).toBe('[글](https://)');
  expect(selected.selection.main.head).toBe(12);
});
