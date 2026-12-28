import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { Compartment, EditorState, type StateCommand } from '@codemirror/state';
import { EditorView, highlightActiveLine, keymap } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentLess, indentMore } from '@codemirror/commands';
import { indentUnit } from '@codemirror/language';
import { markdown } from '@codemirror/lang-markdown';
import { editorLanguage } from '../lib/editorLanguages';
import { secretEditor } from '../lib/secretEditor';
import { editorTheme } from '../lib/editorTheme';

export type MarkdownEditorHandle = { view: EditorView };
type Props = {
  initialValue: string;
  readOnly: boolean;
  onChange(value: string): void;
  autoFocus?: boolean;
  hasSecretValue?(tempId: number): boolean;
  onUnknownSecret?(): void;
  onLock?(): void;
  onSelectionChange?(hasSelection: boolean): void;
};

function scrollIndent(command: StateCommand): StateCommand {
  return ({ state, dispatch }) => command({ state, dispatch: (transaction) => {
    dispatch(state.update(transaction, { scrollIntoView: true, userEvent: 'input' }));
  } });
}

export const MarkdownEditor = forwardRef<MarkdownEditorHandle, Props>(function MarkdownEditor(
  { initialValue, readOnly, onChange, autoFocus, hasSecretValue, onUnknownSecret, onLock, onSelectionChange }, ref,
) {
  const parent = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const latestChange = useRef(onChange);
  const latestHasSecretValue = useRef(hasSecretValue);
  const latestUnknownSecret = useRef(onUnknownSecret);
  const latestLock = useRef(onLock);
  const latestSelectionChange = useRef(onSelectionChange);
  const initial = useRef({ value: initialValue, readOnly, autoFocus });
  const editable = useRef(new Compartment()).current;
  latestChange.current = onChange;
  latestHasSecretValue.current = hasSecretValue;
  latestUnknownSecret.current = onUnknownSecret;
  latestLock.current = onLock;
  latestSelectionChange.current = onSelectionChange;
  useImperativeHandle(ref, () => ({ get view() { return editor.current!; } }), []);

  useEffect(() => {
    if (!parent.current) return;
    const view = new EditorView({
      parent: parent.current,
      state: EditorState.create({ doc: initial.current.value, extensions: [
        history(), secretEditor({
          hasValue: (id) => latestHasSecretValue.current?.(id) ?? false,
          onUnknownSecret: () => latestUnknownSecret.current?.(),
        }),
        keymap.of([
          { key: 'Mod-Shift-l', run: () => {
            if (!latestLock.current) return false;
            latestLock.current();
            return true;
          }, preventDefault: true },
          { key: 'Tab', run: (target) => {
            if (target.state.readOnly) return false;
            if (!target.state.selection.main.empty) return scrollIndent(indentMore)(target);
            target.dispatch(target.state.update(target.state.replaceSelection('  '), {
              scrollIntoView: true, userEvent: 'input',
            }));
            return true;
          }, shift: scrollIndent(indentLess) },
          ...defaultKeymap, ...historyKeymap,
        ]),
        indentUnit.of('  '), EditorView.lineWrapping, highlightActiveLine(),
        markdown({ codeLanguages: editorLanguage }), editorTheme,
        editable.of([
          EditorState.readOnly.of(initial.current.readOnly), EditorView.editable.of(!initial.current.readOnly),
        ]),
        EditorView.contentAttributes.of({ 'aria-label': '본문', spellcheck: 'false' }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) latestChange.current(update.state.doc.toString());
          if (update.startState.selection.main.empty !== update.state.selection.main.empty) {
            latestSelectionChange.current?.(!update.state.selection.main.empty);
          }
        }),
      ] }),
    });
    editor.current = view;
    if (initial.current.autoFocus) view.focus();
    return () => { editor.current = null; view.destroy(); };
  }, [editable]);

  // 지연된 이전 props가 입력 중인 내용이나 한글 조합을 덮지 않도록 초기값만 사용한다.
  useLayoutEffect(() => {
    editor.current?.dispatch({ effects: editable.reconfigure([
      EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly),
    ]) });
  }, [editable, readOnly]);
  return <div ref={parent} />;
});
