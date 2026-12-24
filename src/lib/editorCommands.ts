import { EditorSelection, type ChangeSpec } from '@codemirror/state';
import type { StateCommand } from '@codemirror/state';

function heading(level: number): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly) return false;
    const { from, to } = state.selection.main;
    const changes: ChangeSpec[] = [];
    const end = to > from && state.doc.lineAt(to).from === to ? to - 1 : to;
    for (let line = state.doc.lineAt(from); line.from <= end; line = state.doc.line(line.number + 1)) {
      const prefix = line.text.match(/^#{1,6}\s+/)?.[0] ?? '';
      const wanted = '#'.repeat(level) + ' ';
      if (prefix !== wanted) changes.push({ from: line.from, to: line.from + prefix.length, insert: wanted });
      if (line.number === state.doc.lines) break;
    }
    if (changes.length) dispatch(state.update({ changes, userEvent: 'input', scrollIntoView: true }));
    return true;
  };
}

export const heading2 = heading(2);
export const heading3 = heading(3);

export const codeBlock: StateCommand = ({ state, dispatch }) => {
  if (state.readOnly) return false;
  const { from, to } = state.selection.main;
  const before = from > state.doc.lineAt(from).from ? '\n' : '';
  const after = to < state.doc.lineAt(to).to ? '\n' : '';
  const selected = state.sliceDoc(from, to);
  const text = `${before}\`\`\`bash\n${selected}\n\`\`\`${after}`;
  dispatch(state.update({ changes: { from, to, insert: text },
    selection: EditorSelection.cursor(from + before.length + 8), userEvent: 'input', scrollIntoView: true }));
  return true;
};

export const link: StateCommand = ({ state, dispatch }) => {
  if (state.readOnly) return false;
  const { from, to } = state.selection.main;
  const selected = state.sliceDoc(from, to);
  const text = `[${selected}](https://)`;
  dispatch(state.update({ changes: { from, to, insert: text },
    selection: EditorSelection.cursor(from + (selected ? selected.length + 11 : 1)),
    userEvent: 'input', scrollIntoView: true }));
  return true;
};
