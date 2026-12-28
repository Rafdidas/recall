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

// TC-NOTE-12: 좁은 도구 줄에서는 아이콘, 440px 이상에서는 글자를 보인다. 이름은 그대로다.
it.each(['코드 블록', '링크'])('%s 버튼은 글자와 아이콘 중 너비에 맞는 하나만 보인다', (name) => {
  const screen = render(<EditorToolbar editorRef={createRef()} readOnly={false} canLock={false} onLock={vi.fn()} />);
  const button = screen.getByRole('button', { name });
  const icon = button.querySelector('svg')!;
  const text = screen.getByText(name, { selector: 'span' });
  expect(button.contains(text)).toBe(true);
  expect(icon.getAttribute('width')).toBe('16');
  expect(icon.classList.contains('@min-[440px]:hidden')).toBe(true);
  expect(text.classList.contains('hidden')).toBe(true);
  expect(text.classList.contains('@min-[440px]:inline')).toBe(true);
});

// TC-NOTE-12: 도구 줄의 버튼은 글자가 줄바꿈되거나 눌려 줄어들지 않는다.
it('모든 서식 버튼에 줄바꿈 방지가 있다', () => {
  const screen = render(<EditorToolbar editorRef={createRef()} readOnly={false} canLock={false} onLock={vi.fn()} />);
  const buttons = screen.getAllByRole('button');
  expect(buttons).toHaveLength(5);
  for (const button of buttons) {
    expect(button.classList.contains('whitespace-nowrap')).toBe(true);
    expect(button.classList.contains('shrink-0')).toBe(true);
  }
});
