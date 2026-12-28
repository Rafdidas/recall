// 편집기의 잠긴 값 메뉴(복사, 보기, 값 바꾸기, 잠금 해제)와 그 대화상자를 다룬다.
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { isolateHistory } from '@codemirror/commands';
import type { AppError } from '../../api/types';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import type { MarkdownEditorHandle } from '../../components/MarkdownEditor';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '../../components/motion/context-menu';
import { revealedFrom } from '../../lib/secretEditor';
import { makeTempMark } from '../../lib/secretMark';
import { useToasts } from '../../state/useToasts';
import { focusEditor } from './focusEditor';
import { ReplaceSecretDialog } from './ReplaceSecretDialog';
import { useEditorSecretValue, type SecretTarget } from './useEditorSecretValue';

export type EditorSecretMenuHandle = { open(target: SecretTarget, x: number, y: number): void };

type Props = {
  editor: RefObject<MarkdownEditorHandle | null>;
  isSaving: boolean;
  confirming: boolean;
  addSecret(value: string): number | null;
  getSecret(id: number): string | undefined;
};

export const EditorSecretMenu = forwardRef<EditorSecretMenuHandle, Props>(function EditorSecretMenu(
  { editor, isSaving, confirming, addSecret, getSecret }, ref,
) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<{ target: SecretTarget; shown: boolean } | null>(null);
  const [dialog, setDialog] = useState<{ type: 'replace' | 'unlock'; target: SecretTarget } | null>(null);
  // 잠금 해제의 값을 기다리는 동안 저장 확인 창이 뜨면 결과를 버린다.
  const unlocking = useRef(0);
  const values = useEditorSecretValue({ editor, isSaving, getSecret });
  const { showError } = useToasts();

  // 앱 창을 닫으며 저장 확인(DLG-1)이 뜨면 DLG-12, 13을 닫는다.
  useLayoutEffect(() => {
    if (!confirming) return;
    unlocking.current += 1;
    setDialog(null);
  }, [confirming]);
  useEffect(() => () => { unlocking.current += 1; }, []);

  useImperativeHandle(ref, () => ({
    open(target, x, y) {
      setMenu({ target, shown: revealedFrom(target.view.state) === target.from });
      trigger.current?.dispatchEvent(new MouseEvent('contextmenu', {
        bubbles: true, cancelable: true, clientX: x, clientY: y,
      }));
    },
  }), []);

  // 메뉴나 창을 연 뒤 편집기가 그대로인지 확인한다.
  function unchanged({ view, doc }: SecretTarget) {
    return editor.current?.view === view && view.state.doc === doc && !view.state.readOnly;
  }

  // 표시를 새 글자로 바꾼다. 되돌리기 한 번으로 돌아온다.
  function replaceMark({ view, from, to }: SecretTarget, text: string) {
    const insert = view.state.toText(text);
    view.dispatch({
      changes: { from, to, insert },
      selection: { anchor: from + insert.length },
      userEvent: 'input',
      scrollIntoView: true,
      annotations: isolateHistory.of('full'),
    });
    view.focus();
  }

  function replaceValue(target: SecretTarget, value: string) {
    setDialog(null);
    if (!unchanged(target)) return;
    const id = addSecret(value);
    if (id !== null) replaceMark(target, makeTempMark(id));
  }

  async function unlock(target: SecretTarget) {
    setDialog(null);
    const current = ++unlocking.current;
    // 닫히는 DLG-13이 초점을 돌려놓은 뒤에 복구 비밀번호 창이 열리게 한다.
    await new Promise((resolve) => setTimeout(resolve));
    if (current !== unlocking.current) return;
    try {
      const value = await values.read(target);
      if (value !== null && current === unlocking.current && unchanged(target)) replaceMark(target, value);
    } catch (error) {
      showError((error as AppError).message);
    }
  }

  return (
    <>
      <ContextMenu labels={{ label: '잠긴 값 메뉴' }} onOpenChange={(open) => { if (!open) focusEditor(editor); }}>
        <ContextMenuTrigger>
          <button ref={trigger} type="button" tabIndex={-1} hidden aria-hidden="true" />
        </ContextMenuTrigger>
        <ContextMenuContent ariaLabel="잠긴 값 메뉴">
          <ContextMenuItem onSelect={() => { if (menu) void values.copy(menu.target); }}>복사</ContextMenuItem>
          <ContextMenuItem onSelect={() => {
            if (!menu) return;
            if (menu.shown) values.hide();
            else void values.show(menu.target);
          }}>
            {menu?.shown ? '가리기' : '보기'}
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem onSelect={() => { if (menu) setDialog({ type: 'replace', target: menu.target }); }}>
            값 바꾸기…
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => { if (menu) setDialog({ type: 'unlock', target: menu.target }); }}>
            잠금 해제…
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      {dialog?.type === 'replace' && !confirming ? (
        <ReplaceSecretDialog onCancel={() => setDialog(null)}
          onReplace={(value) => replaceValue(dialog.target, value)} />
      ) : null}
      {dialog?.type === 'unlock' && !confirming ? (
        <ConfirmDialog open title="잠금 해제" confirmLabel="잠금 해제"
          onCancel={() => setDialog(null)} onConfirm={() => void unlock(dialog.target)}>
          이 값이 암호화되지 않은 글자로 저장됩니다. 메모를 저장하면 검색에도 나타납니다.
        </ConfirmDialog>
      ) : null}
    </>
  );
});
