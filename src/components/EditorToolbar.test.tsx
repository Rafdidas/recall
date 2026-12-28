import { createRef } from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { EditorToolbar } from './EditorToolbar';
import { MarkdownEditor, type MarkdownEditorHandle } from './MarkdownEditor';

afterEach(cleanup);

// TC-NOTE-12: 도구 버튼은 선택을 유지하고 명령 뒤 편집기에 초점을 돌린다.
it('도구 명령을 실행하고 저장 중에는 비활성화한다', () => {
  const ref = createRef<MarkdownEditorHandle>();
  const screen = render(<>
    <EditorToolbar editorRef={ref} readOnly={false} canLock={false} onLock={vi.fn()} />
    <MarkdownEditor ref={ref} initialValue="글" readOnly={false} onChange={vi.fn()} />
  </>);
  const view = ref.current!.view;
  view.dispatch({ selection: { anchor: 0, head: 1 } });
  fireEvent.mouseDown(screen.getByRole('button', { name: '링크' }));
  fireEvent.click(screen.getByRole('button', { name: '링크' }));
  expect(view.state.doc.toString()).toBe('[글](https://)');
  expect(document.activeElement).toBe(view.contentDOM);
  screen.rerender(<EditorToolbar editorRef={ref} readOnly canLock={false} onLock={vi.fn()} />);
  expect((screen.getByRole('button', { name: '링크' }) as HTMLButtonElement).disabled).toBe(true);
});
