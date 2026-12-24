import { StrictMode, createRef } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MarkdownEditor, type MarkdownEditorHandle } from './MarkdownEditor';

afterEach(cleanup);

// TC-NOTE-12: 이전 초기값으로 다시 그려도 입력을 잃지 않는다.
it('입력과 읽기 전용 및 정리를 처리한다', () => {
  const ref = createRef<MarkdownEditorHandle>();
  const onChange = vi.fn();
  const element = (value: string, readOnly: boolean) => (
    <StrictMode><MarkdownEditor ref={ref} initialValue={value} readOnly={readOnly} onChange={onChange} /></StrictMode>
  );
  const { container, rerender, unmount } = render(element('처음', false));
  expect(container.querySelectorAll('.cm-editor')).toHaveLength(1);
  const view = ref.current!.view;
  act(() => view.dispatch({ changes: { from: 2, insert: '!' } }));
  expect(onChange).toHaveBeenCalledWith('처음!');
  rerender(element('외부', true));
  expect(ref.current!.view).toBe(view);
  expect(view.state.doc.toString()).toBe('처음!');
  expect(view.state.readOnly).toBe(true);
  expect(view.contentDOM.getAttribute('contenteditable')).toBe('false');
  unmount();
  expect(container.querySelectorAll('.cm-editor')).toHaveLength(0);
  expect(ref.current).toBeNull();
});

// TC-APP-16: 새 편집 세션과 오류 복구 재생성은 각각 현재 초안에서 시작한다.
it('새 세션과 재생성 때 초기 본문을 사용한다', () => {
  const ref = createRef<MarkdownEditorHandle>();
  const make = (key: number, body: string) => (
    <MarkdownEditor key={key} ref={ref} initialValue={body} readOnly={false} onChange={vi.fn()} />
  );
  const { rerender, unmount } = render(make(1, '이전'));
  rerender(make(2, '새 본문'));
  expect(ref.current!.view.state.doc.toString()).toBe('새 본문');
  unmount();
  render(make(2, '복구 본문'));
  expect(ref.current!.view.state.doc.toString()).toBe('복구 본문');
});

// TC-NOTE-12: 탭과 내어쓰기는 커서까지 스크롤하고 입력 이력으로 남긴다.
it('탭 명령이 스크롤과 입력 이력을 표시한다', () => {
  const ref = createRef<MarkdownEditorHandle>();
  render(<MarkdownEditor ref={ref} initialValue="가\n나" readOnly={false} onChange={vi.fn()} />);
  const view = ref.current!.view;
  const dispatch = vi.spyOn(view, 'dispatch');
  fireEvent.keyDown(view.contentDOM, { key: 'Tab' });
  expect(dispatch.mock.calls.at(-1)?.[0].scrollIntoView).toBe(true);
  view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
  fireEvent.keyDown(view.contentDOM, { key: 'Tab', shiftKey: true });
  expect(dispatch.mock.calls.at(-1)?.[0].scrollIntoView).toBe(true);
});

// TC-NOTE-12: 초점 없는 현재 줄은 투명하고 초점 테두리는 표시하지 않는다.
it('현재 줄과 초점 테두리 테마를 적용한다', () => {
  render(<MarkdownEditor initialValue="본문" readOnly={false} onChange={vi.fn()} />);
  const css = Array.from(document.styleSheets).flatMap((sheet) => Array.from(sheet.cssRules))
    .map((rule) => rule.cssText).join('\n');
  expect(css).toMatch(/\.cm-activeLine\s*\{[^}]*background-color:\s*transparent/);
  expect(css).toMatch(/\.cm-focused\s*\{[^}]*outline:\s*0/);
  expect(css).toMatch(/\.cm-focused\s+\.cm-activeLine/);
});

// TC-NOTE-12: 저장 중 읽기 전용 전환이 본문 커서 위치를 바꾸지 않는다.
it('읽기 전용 전환 뒤 커서 위치를 보존한다', () => {
  const ref = createRef<MarkdownEditorHandle>();
  const element = (readOnly: boolean) => (
    <MarkdownEditor ref={ref} initialValue="가나다" readOnly={readOnly} onChange={vi.fn()} />
  );
  const { rerender } = render(element(false));
  act(() => ref.current!.view.dispatch({ selection: { anchor: 1, head: 2 } }));
  rerender(element(true));
  rerender(element(false));
  expect(ref.current!.view.state.selection.main.anchor).toBe(1);
  expect(ref.current!.view.state.selection.main.head).toBe(2);
});
