// 편집기의 우클릭 메뉴(DTL-2): 선택한 글자의 메뉴를 열고, 잠긴 값 위에서는 잠긴 값 메뉴를 연다.
import { useRef, type MouseEvent as ReactMouseEvent, type ReactNode, type RefObject } from 'react';
import { Lock } from 'lucide-react';
import type { MarkdownEditorHandle } from '../../components/MarkdownEditor';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from '../../components/motion/context-menu';
import { findSecretAt } from '../../lib/secretEditor';
import { pasteFromMenu } from '../../lib/secretClipboard';
import { useToasts } from '../../state/useToasts';
import { EditorSecretMenu, type EditorSecretMenuHandle } from './EditorSecretMenu';
import { focusEditor } from './focusEditor';

export function EditorContextMenu({ editor, onLock, isSaving, confirming, addSecret, getSecret, children }: {
  editor: RefObject<MarkdownEditorHandle | null>;
  onLock(): void;
  isSaving: boolean;
  confirming: boolean;
  addSecret(value: string): number | null;
  getSecret(id: number): string | undefined;
  children: ReactNode;
}) {
  const secretMenu = useRef<EditorSecretMenuHandle>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { showError } = useToasts();

  function contextMenu(event: ReactMouseEvent<HTMLDivElement>) {
    const view = editor.current?.view;
    if (!view) return;
    if (view.state.readOnly) {
      event.preventDefault();
      return;
    }
    // 잠긴 값 위에서는 그 표시 전체를 선택하고 잠긴 값 메뉴를 연다.
    const chip = event.target instanceof Element ? event.target.closest<HTMLElement>('.secret-chip-editor') : null;
    let secret = chip ? findSecretAt(view.state, view.posAtDOM(chip)) : null;
    // 키보드로 열 때는 선택이 표시 하나와 같은지 본다.
    if (!chip && event.button !== 2) {
      const { from, to } = view.state.selection.main;
      const found = findSecretAt(view.state, from);
      if (found?.to === to) secret = found;
    }
    if (secret) {
      event.preventDefault();
      view.dispatch({ selection: { anchor: secret.from, head: secret.to } });
      secretMenu.current?.open({ ...secret, view, doc: view.state.doc }, event.clientX, event.clientY);
      return;
    }
    const selection = view.state.selection.main;
    if (selection.empty) return;
    // 마우스로 선택 밖을 누르면 Windows 기본 메뉴를 둔다. 키보드로 열 때는 위치를 보지 않는다.
    if (event.button === 2) {
      const position = view.posAtCoords({ x: event.clientX, y: event.clientY });
      if (position === null || position < selection.from || position > selection.to) return;
    }
    event.preventDefault();
    trigger.current?.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true, clientX: event.clientX, clientY: event.clientY,
    }));
  }

  function openChange(open: boolean) {
    if (!open) focusEditor(editor);
  }

  function copy(command: 'cut' | 'copy') {
    editor.current?.view.focus();
    if (!document.execCommand(command)) showError('복사하지 못했습니다. 다시 시도해 주세요');
  }

  async function paste() {
    const view = editor.current?.view;
    if (!view) return;
    const doc = view.state.doc;
    view.focus();
    let text: string;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      showError('붙여 넣지 못했습니다. Ctrl+V를 눌러 주세요');
      return;
    }
    // 읽는 동안 편집기가 달라졌으면 붙이지 않는다.
    if (editor.current?.view !== view || view.state.readOnly || view.state.doc !== doc || !text) return;
    if (!pasteFromMenu(view, text)) showError('잠긴 값은 Ctrl+V로 붙여 넣으세요');
  }

  return (
    <>
      <div onContextMenu={contextMenu}>{children}</div>
      <ContextMenu labels={{ label: '본문 메뉴' }} onOpenChange={openChange}>
        <ContextMenuTrigger>
          <button ref={trigger} type="button" tabIndex={-1} hidden aria-hidden="true" />
        </ContextMenuTrigger>
        <ContextMenuContent ariaLabel="본문 메뉴">
          <ContextMenuItem onSelect={onLock}>
            <Lock aria-hidden="true" className="h-4 w-4" />
            비밀번호 잠그기
            <ContextMenuShortcut>Ctrl+Shift+L</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem inset onSelect={() => copy('cut')}>
            잘라내기
            <ContextMenuShortcut>Ctrl+X</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem inset onSelect={() => copy('copy')}>
            복사
            <ContextMenuShortcut>Ctrl+C</ContextMenuShortcut>
          </ContextMenuItem>
          <ContextMenuItem inset onSelect={() => void paste()}>
            붙여넣기
            <ContextMenuShortcut>Ctrl+V</ContextMenuShortcut>
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      <EditorSecretMenu ref={secretMenu} editor={editor} isSaving={isSaving} confirming={confirming}
        addSecret={addSecret} getSecret={getSecret} />
    </>
  );
}
