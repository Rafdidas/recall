import { useRef, type RefObject } from 'react';
import { isolateHistory } from '@codemirror/commands';
import type { MarkdownEditorHandle } from '../../components/MarkdownEditor';
import { makeTempMark } from '../../lib/secretMark';
import { validateSecret } from '../../lib/validateNote';
import { useToasts } from '../../state/useToasts';
import { useVault } from '../vault/VaultProvider';

// 선택한 글자를 앞뒤 공백만 남기고 잠긴 값으로 바꾼다.
export function useLockSelection({ editor, addSecret }: {
  editor: RefObject<MarkdownEditorHandle | null>;
  addSecret(value: string): number | null;
}) {
  const { prepare } = useVault();
  const { showError } = useToasts();
  const pending = useRef(false);

  async function lock(): Promise<void> {
    const view = editor.current?.view;
    if (!view || view.state.readOnly || pending.current) return;
    pending.current = true;
    try {
      view.focus();
      const selection = view.state.selection.main;
      const selected = view.state.sliceDoc(selection.from, selection.to);
      const value = selected.trim();
      // 공백까지 잠그면 붙여 넣은 비밀번호가 틀린다(S-14).
      const from = selection.from + selected.length - selected.trimStart().length;
      const to = from + value.length;
      const error = validateSecret(value);
      if (error) { showError(error); return; }
      const doc = view.state.doc;
      try {
        if (!await prepare()) return;
      } catch (caught) {
        showError((caught as { message: string }).message);
        return;
      }
      // 창이 열려 있는 동안 편집기가 달라졌으면 옛 위치를 쓰지 않는다.
      if (editor.current?.view !== view || view.state.doc !== doc || view.state.readOnly) return;
      const id = addSecret(value);
      if (id === null) return;
      const mark = makeTempMark(id);
      view.dispatch({
        changes: { from, to, insert: mark },
        selection: { anchor: from + mark.length },
        userEvent: 'input',
        scrollIntoView: true,
        annotations: isolateHistory.of('full'),
      });
      view.focus();
    } finally {
      pending.current = false;
    }
  }
  return lock;
}
