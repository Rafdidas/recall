import type { RefObject } from 'react';
import type { MarkdownEditorHandle } from '../../components/MarkdownEditor';

// 메뉴가 닫힌 뒤 본문에 초점을 돌려준다.
export function focusEditor(editor: RefObject<MarkdownEditorHandle | null>) {
  editor.current?.view.focus();
  // 초점을 받지 않는 곳을 눌러 닫으면 누르기가 초점을 다시 빼앗으므로 한 번 더 돌려준다.
  setTimeout(() => {
    if (document.activeElement === document.body) editor.current?.view.focus();
  });
}
