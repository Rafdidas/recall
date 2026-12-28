import { createRef } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MarkdownEditor, type MarkdownEditorHandle } from '../components/MarkdownEditor';
import type { TitleChoice } from './noteLinkComplete';
import { makeSecretMark } from './secretMark';

// jsdom에는 글자 위치를 재는 함수가 없어 CodeMirror의 측정이 실패하지 않게 빈 값을 둔다.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const items: TitleChoice[] = [
  { title: '예시 개발 DB', categories: [{ names: ['개발', 'DB'] }] },
  { title: '예시 개발 서버', categories: [{ names: ['개발', '서버'] }, { names: ['기타'] }] },
  { title: '연습 메모', categories: [] },
];
// Rust 대신 「들어 있는 제목」만 돌려주는 가짜 찾기
const find = async (query: string) => items.filter((item) => item.title.includes(query));

// 시간을 흘려 라이브러리의 입력 대기와 결과 반영을 끝낸다.
const settle = (ms = 300) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

function setup(initial = '', search: (query: string) => Promise<TitleChoice[]> = find) {
  const ref = createRef<MarkdownEditorHandle>();
  const spy = vi.fn(search);
  const element = (readOnly: boolean) => (
    <MarkdownEditor ref={ref} initialValue={initial} readOnly={readOnly} onChange={() => {}} searchTitles={spy} />
  );
  const { rerender } = render(element(false));
  const view = ref.current!.view;
  act(() => { view.focus(); view.dispatch({ selection: { anchor: view.state.doc.length } }); });
  const list = () => view.dom.querySelector('.cm-tooltip-autocomplete');
  return {
    view, search: spy, list,
    doc: () => view.state.doc.toString(),
    cursor: () => view.state.selection.main.head,
    labels: () => Array.from(list()?.querySelectorAll('.cm-completionLabel') ?? [], (node) => node.textContent),
    type: (text: string, userEvent = 'input.type') => act(() => {
      view.dispatch(view.state.update(view.state.replaceSelection(text), { userEvent }));
    }),
    at: (anchor: number) => act(() => { view.dispatch({ selection: { anchor } }); }),
    press: (key: string, init: KeyboardEventInit = {}) =>
      act(() => { fireEvent.keyDown(view.contentDOM, { key, ...init }); }),
    readOnly: (value: boolean) => act(() => { rerender(element(value)); }),
  };
}

// TC-LINK-29: [[를 치면 목록이 나오고 이어 치면 좁혀진다. 분류는 첫 번째와 나머지 수를 보인다.
it('목록을 보이고 입력에 따라 좁힌다', async () => {
  const editor = setup('DB ');
  editor.type('[[');
  await settle();
  expect(editor.search).toHaveBeenLastCalledWith('');
  expect(editor.labels()).toEqual(['예시 개발 DB', '예시 개발 서버', '연습 메모']);
  expect(Array.from(editor.list()!.querySelectorAll('.cm-completionDetail'), (node) => node.textContent))
    .toEqual(['개발 › DB', '개발 › 서버 +1']);
  expect(editor.list()!.querySelector('[role="listbox"]')!.getAttribute('aria-label')).toBe('메모 제목');
  expect(editor.list()!.querySelector('.cm-completionIcon')).toBeNull();
  editor.type('예시');
  await settle();
  expect(editor.search).toHaveBeenLastCalledWith('예시');
  expect(editor.labels()).toEqual(['예시 개발 DB', '예시 개발 서버']);
});

// TC-LINK-29: 한글 조합의 입력도 찾고, 지우면 다시 찾는다.
it('조합 입력과 지우기에도 다시 찾는다', async () => {
  const editor = setup();
  editor.type('[[');
  await settle();
  editor.type('연', 'input.type.compose');
  await settle();
  expect(editor.labels()).toEqual(['연습 메모']);
  act(() => { editor.view.dispatch({ changes: { from: 2, to: 3 }, selection: { anchor: 2 }, userEvent: 'delete.backward' }); });
  await settle();
  expect(editor.search).toHaveBeenLastCalledWith('');
  expect(editor.labels()).toHaveLength(3);
});

// TC-LINK-29: ↑ ↓ Enter와 클릭으로 [[제목]]을 넣고 커서는 뒤다. Ctrl+Z 한 번으로 되돌아간다.
it.each(['Enter', '클릭'])('%s 로 제목을 넣는다', async (how) => {
  const editor = setup('DB ');
  editor.type('[[예시');
  await settle();
  if (how === 'Enter') {
    editor.press('ArrowDown');
    editor.press('ArrowDown');
    editor.press('ArrowUp');
    editor.press('Enter');
  } else {
    act(() => { fireEvent.mouseDown(editor.list()!.querySelectorAll('li')[1]); });
  }
  expect(editor.doc()).toBe('DB [[예시 개발 서버]]');
  expect(editor.cursor()).toBe(editor.doc().length);
  await settle();
  expect(editor.list()).toBeNull();
  editor.press('z', { ctrlKey: true, keyCode: 90 });
  expect(editor.doc()).toBe('DB [[예시');
});

// TC-LINK-29: 이미 있는 ]]는 두 번 넣지 않고, 남은 글자는 바꾸며, |보일 글자는 남긴다.
it.each([
  ['[[', ']]', '[[예시 개발 DB]]', 0],
  ['[[예시', ' 옛 제목]] 뒤', '[[예시 개발 DB]] 뒤', 2],
  ['[[예시', '옛|보일 글자]] 뒤', '[[예시 개발 DB|보일 글자]] 뒤', 2],
  ['[[예시', '\\|보일]]', '[[예시 개발 DB\\|보일]]', 0],
  ['[[예시', ']]] 뒤', '[[예시 개발 DB]] 뒤', 2],
  ['[[예시', ' [[다른]]', '[[예시 개발 DB]] [[다른]]', 7],
])('%s|%s 에서 고른다', async (before, after, expected, tail) => {
  const editor = setup(after);
  editor.at(0);
  editor.type(before);
  await settle();
  editor.press('Enter');
  expect(editor.doc()).toBe(expected);
  expect(editor.cursor()).toBe(expected.length - tail);
});

// TC-LINK-29: 커서와 ]] 사이에 잠긴 값이 있으면 덮어쓰지 않는다.
it('잠긴 값은 제목을 넣을 때 지우지 않는다', async () => {
  const mark = makeSecretMark(1);
  const editor = setup(`${mark}]]`);
  editor.at(0);
  editor.type('[[');
  await settle();
  editor.press('Enter');
  expect(editor.doc()).toBe(`[[예시 개발 DB]]${mark}]]`);
});

// TC-LINK-29: 제목의 |는 표 안에서만 \|로 넣는다.
it.each([
  ['| 가 | 나 |\n|---|---|\n| ', ' | 값 |', 'A \\| B'],
  ['본문 ', '', 'A | B'],
])('표 안에서는 |를 바꿔 넣는다 (%#)', async (before, after, title) => {
  const editor = setup(before + after, async () => [{ title: 'A | B', categories: [] }]);
  editor.at(before.length);
  editor.type('[[');
  await settle();
  editor.press('Enter');
  expect(editor.doc()).toBe(`${before}[[${title}]]${after}`);
});

// TC-LINK-29: [가 이어져 있으면 맨 앞 두 개가 여는 표시다.
it('[[[는 [를 찾을 글자로 본다', async () => {
  const editor = setup();
  editor.type('[[[운영');
  await settle();
  expect(editor.search).toHaveBeenLastCalledWith('[운영');
});

// TC-LINK-29: 여는 표시가 아닌 자리에서는 찾지 않는다.
it.each(['\\[[', `[[${makeSecretMark(1)}`, `[[${'가'.repeat(201)}`, '[예시', '[[가]] 뒤'])('%s 뒤에는 나오지 않는다', async (text) => {
  const editor = setup();
  editor.type(text);
  await settle();
  expect(editor.search).not.toHaveBeenCalled();
  expect(editor.list()).toBeNull();
});

// TC-LINK-29: \가 짝수 개면 링크를 적는 중이다. 선택한 글자가 있으면 나오지 않는다.
it('짝수 개의 \\ 뒤에는 나오고 선택이 있으면 나오지 않는다', async () => {
  const editor = setup();
  editor.type('\\\\[[');
  await settle();
  expect(editor.list()).not.toBeNull();
  act(() => { editor.view.dispatch({ selection: { anchor: 0, head: 2 } }); });
  await settle();
  expect(editor.list()).toBeNull();
});

// TC-LINK-30: Esc는 목록만 닫고 친 글자는 그대로이며 바깥으로 전파되지 않는다.
it('Esc는 목록만 닫는다', async () => {
  const editor = setup();
  const outside = vi.fn();
  window.addEventListener('keydown', outside);
  try {
    editor.type('[[예');
    await settle();
    let notPrevented = true;
    act(() => { notPrevented = fireEvent.keyDown(editor.view.contentDOM, { key: 'Escape' }); });
    expect(editor.list()).toBeNull();
    expect(editor.doc()).toBe('[[예');
    expect(notPrevented).toBe(false);
    expect(outside).not.toHaveBeenCalled();
    // 닫혀 있으면 지금처럼 전파된다.
    editor.press('Escape');
    expect(outside).toHaveBeenCalledTimes(1);
  } finally {
    window.removeEventListener('keydown', outside);
  }
});

// TC-LINK-30: |, ]], 줄바꿈, 커서 이동은 목록을 닫는다.
it.each(['|', ']]', '\n', '커서 이동'])('%j 뒤에 목록이 닫힌다', async (action) => {
  const editor = setup('앞 ');
  editor.type('[[예');
  await settle();
  expect(editor.list()).not.toBeNull();
  if (action === '커서 이동') editor.at(0);
  else editor.type(action);
  await settle();
  expect(editor.list()).toBeNull();
});

// TC-LINK-30: 닫는 글자를 친 직후의 Enter는 곧 닫힐 목록에 삼켜지지 않는다.
it.each(['|', ']]'])('%s 직후의 Enter는 줄을 바꾼다', async (text) => {
  const editor = setup();
  editor.type('[[예');
  await settle();
  editor.type(text);
  editor.press('Enter');
  expect(editor.doc()).toBe(`[[예${text}\n`);
});

// TC-LINK-31: 코드 블록과 인라인 코드 안에서는 목록이 나오지 않고 찾지도 않는다.
it.each([
  ['```\n', '\n```'], ['~~~\n', '\n~~~'], ['```bash\n', ''], ['글\n\n    ', ''], ['`a ', ' b`'], ['`', '`'],
  ['`[[', '` 뒤'],
])('%j 와 %j 사이에서는 나오지 않는다', async (before, after) => {
  const editor = setup(before + after);
  editor.at(before.length);
  editor.type('[[');
  await settle();
  expect(editor.search).not.toHaveBeenCalled();
  expect(editor.list()).toBeNull();
});

// TC-LINK-31: 인라인 코드 바로 뒤와 닫힌 코드 블록 뒤는 코드가 아니다.
it.each(['`코드`', '```\n코드\n```\n'])('%j 뒤에는 나온다', async (before) => {
  const editor = setup(before);
  editor.type('[[');
  await settle();
  expect(editor.list()).not.toBeNull();
});

// TC-LINK-32: 늦게 온 이전 결과는 버리고, 새 글자의 찾기는 이전 것을 기다리지 않는다.
it('늦게 온 이전 결과를 버린다', async () => {
  let finishOld!: (value: TitleChoice[]) => void;
  const editor = setup('', (query) => query === ''
    ? new Promise<TitleChoice[]>((resolve) => { finishOld = resolve; })
    : find(query));
  editor.type('[[');
  await settle();
  editor.type('연');
  await settle();
  expect(editor.labels()).toEqual(['연습 메모']);
  await act(async () => { finishOld([{ title: '옛 결과', categories: [] }]); });
  await settle();
  expect(editor.labels()).toEqual(['연습 메모']);
});

// TC-LINK-32: 맞는 메모가 없으면 안내를 보인다. 눌러도 본문은 그대로다.
it('안내 문구는 고를 수 없다', async () => {
  const editor = setup();
  editor.type('[[없는');
  await settle();
  expect(editor.labels()).toEqual(['일치하는 메모가 없습니다']);
  const item = editor.list()!.querySelector('li')!;
  expect(item.classList.contains('cm-noteLink-empty')).toBe(true);
  act(() => { fireEvent.mouseDown(item); });
  expect(editor.doc()).toBe('[[없는');
});

// TC-LINK-32: 안내만 있을 때 Enter와 ↑ ↓는 편집 동작을 하고 닫는다. Esc는 안내만 닫는다.
it.each(['Enter', 'ArrowUp', 'ArrowDown', 'Escape'])('안내만 있을 때의 %s', async (key) => {
  const editor = setup('첫 줄\n');
  editor.type('[[없는');
  await settle();
  editor.press(key);
  expect(editor.list()).toBeNull();
  expect(editor.doc()).toBe(key === 'Enter' ? '첫 줄\n[[없는\n' : '첫 줄\n[[없는');
  if (key === 'ArrowUp') expect(editor.cursor()).toBeLessThan(5);
});

// TC-LINK-32: 다음 결과를 기다리는 중의 Enter와 ↑ ↓는 삼킨다.
it.each(['Enter', 'ArrowUp', 'ArrowDown'])('기다리는 중의 %s 는 아무 일도 하지 않는다', async (key) => {
  const editor = setup('첫 줄\n', (query) => query === '' ? find(query) : new Promise<TitleChoice[]>(() => {}));
  editor.type('[[');
  await settle();
  editor.type('예');
  await settle();
  const cursor = editor.cursor();
  editor.press(key);
  expect(editor.doc()).toBe('첫 줄\n[[예');
  expect(editor.cursor()).toBe(cursor);
  expect(editor.list()).not.toBeNull();
});

// TC-LINK-32: 목록이 뜬 직후(interactionDelay 안)의 Enter도 삼키고, 그 뒤에는 고른다.
it('목록이 뜬 직후의 Enter는 삼킨다', async () => {
  const editor = setup();
  editor.type('[[');
  await settle(110);
  expect(editor.list()).not.toBeNull();
  editor.press('Enter');
  expect(editor.doc()).toBe('[[');
  await settle(100);
  editor.press('Enter');
  expect(editor.doc()).toBe('[[예시 개발 DB]]');
});

// TC-LINK-32: 목록이 보이지 않으면 평범한 글의 Enter는 지금처럼 줄을 바꾼다.
it('목록이 없으면 Enter는 줄을 바꾼다', async () => {
  const editor = setup();
  editor.type('글');
  editor.press('Enter');
  expect(editor.doc()).toBe('글\n');
});

// TC-LINK-32: 찾기에 실패하면 목록을 닫을 뿐이고 아무것도 남기지 않는다.
it('찾기에 실패하면 목록만 닫는다', async () => {
  const logged = vi.spyOn(console, 'error');
  const editor = setup('', async (query) => {
    if (query) throw new Error('실패');
    return items;
  });
  editor.type('[[');
  await settle();
  editor.type('예');
  await settle();
  expect(editor.list()).toBeNull();
  expect(logged).not.toHaveBeenCalled();
  logged.mockRestore();
});

// TC-LINK-32: 저장이 시작되면 열린 목록을 닫고, 늦은 결과로 다시 열지 않는다.
it.each(['열림', '찾는 중'])('%s 일 때 읽기 전용이 되면 닫힌다', async (state) => {
  let finish!: (value: TitleChoice[]) => void;
  const editor = setup('', state === '열림' ? find : () => new Promise<TitleChoice[]>((resolve) => { finish = resolve; }));
  editor.type('[[');
  await settle();
  editor.readOnly(true);
  expect(editor.list()).toBeNull();
  if (state === '찾는 중') await act(async () => { finish(items); });
  await settle();
  expect(editor.list()).toBeNull();
});
