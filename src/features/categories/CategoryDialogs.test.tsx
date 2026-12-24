// 분류 대화상자 세 가지의 문구, 검증, 인자를 확인한다.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CategoryDeletionPreview, CategoryNode } from '../../api/types';
import { CategoryNameDialog } from './CategoryNameDialog';
import { CategoryMoveDialog } from './CategoryMoveDialog';
import { CategoryDeleteDialog } from './CategoryDeleteDialog';

afterEach(cleanup);

const grandchild: CategoryNode = { id: 3, name: '손자', parentId: 2, noteCount: 0, children: [] };
const child: CategoryNode = { id: 2, name: '하위', parentId: 1, noteCount: 0, children: [grandchild] };
const tree: CategoryNode[] = [
  { id: 1, name: '상위', parentId: null, noteCount: 0, children: [child] },
  { id: 4, name: '다른', parentId: null, noteCount: 0, children: [] },
];
const preview: CategoryDeletionPreview = { name: '상위', childCount: 1, descendantCount: 2,
  linkedNoteCount: 0, linkedNoteCountWithDescendants: 5, renamesIfKeepChildren: [] };

const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLButtonElement;
const nameInput = () => screen.getByLabelText('분류 이름') as HTMLInputElement;
const type = (value: string) => fireEvent.change(nameInput(), { target: { value } });

// DLG-9: 용도에 따라 제목과 버튼, 상위 경로가 다르다.
it.each([
  { category: null, parentPath: [] as string[], title: '새 분류', action: '만들기' },
  { category: null, parentPath: ['상위', '하위'], title: '하위 분류 만들기', action: '만들기' },
  { category: child, parentPath: [] as string[], title: '이름 바꾸기', action: '바꾸기' },
])('$title 대화상자를 표시한다', ({ category, parentPath, title, action }) => {
  render(<CategoryNameDialog category={category} parentPath={parentPath} onCancel={vi.fn()}
    onSubmit={vi.fn()} />);
  expect(screen.getByRole('dialog', { name: title })).toBeTruthy();
  expect(button(action)).toBeTruthy();
  expect(screen.queryByText('상위: 상위 › 하위') !== null).toBe(parentPath.length > 0);
});

// DLG-9: 빈 이름과 50자 초과는 보내지 않고, 고치면 오류를 지운다. 두 번 눌러도 한 번만 보낸다.
it('분류 이름을 검사하고 중복 제출을 막는다', async () => {
  const submit = vi.fn(() => new Promise<void>(() => {}));
  render(<CategoryNameDialog category={null} parentPath={[]} onCancel={vi.fn()} onSubmit={submit} />);
  fireEvent.click(button('만들기'));
  expect(screen.getByText('분류 이름을 입력하세요')).toBeTruthy();
  type('가'.repeat(51));
  expect(nameInput().getAttribute('aria-invalid')).toBeNull();
  fireEvent.click(button('만들기'));
  expect(screen.getByText('분류 이름은 50자까지 쓸 수 있습니다')).toBeTruthy();
  expect(submit).not.toHaveBeenCalled();
  type('가'.repeat(50));
  const form = nameInput().closest('form')!;
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(submit).toHaveBeenCalledTimes(1);
  expect(button('만들기').disabled).toBe(true);
  expect(button('취소').disabled).toBe(true);
});

// DLG-9: 중복 이름 오류는 입력값과 대화상자를 유지한다.
it('중복 오류를 표시하고 입력값을 유지한다', async () => {
  const submit = vi.fn(() => Promise.reject({ code: 'DUPLICATE_NAME', message: '중복', field: null }));
  const error = vi.fn();
  render(<CategoryNameDialog category={null} parentPath={[]} onCancel={vi.fn()} onSubmit={submit}
    onError={error} />);
  type('개발');
  await act(async () => fireEvent.click(button('만들기')));
  expect(screen.getByText('같은 위치에 같은 이름의 분류가 있습니다')).toBeTruthy();
  expect(nameInput().value).toBe('개발');
  expect(error).not.toHaveBeenCalled();
});

// DLG-9: 조합을 끝내는 Enter는 폼 제출을 막는다.
it('한글 조합 중 Enter는 확정하지 않는다', () => {
  render(<CategoryNameDialog category={null} parentPath={[]} onCancel={vi.fn()} onSubmit={vi.fn()} />);
  expect(fireEvent.keyDown(nameInput(), { key: 'Enter', isComposing: true })).toBe(false);
  expect(fireEvent.keyDown(nameInput(), { key: 'Enter' })).toBe(true);
});

// DLG-9: 이름이 그대로면 명령 없이 닫고, 대소문자만 바꾼 것은 보낸다.
it('그대로인 이름은 보내지 않는다', async () => {
  const cancel = vi.fn();
  const submit = vi.fn(() => Promise.resolve());
  render(<CategoryNameDialog category={{ ...child, name: 'Git' }} parentPath={[]} onCancel={cancel}
    onSubmit={submit} />);
  fireEvent.click(button('바꾸기'));
  expect(cancel).toHaveBeenCalledOnce();
  expect(submit).not.toHaveBeenCalled();
  type('git');
  await act(async () => fireEvent.click(button('바꾸기')));
  expect(submit).toHaveBeenCalledWith('git');
});

// DLG-3: 현재 위치가 선택되고 자신과 모든 자손은 비활성이며, 최상위는 null을 보낸다.
it('이동할 위치를 고른다', async () => {
  const submit = vi.fn(() => Promise.resolve());
  render(<CategoryMoveDialog category={child} categories={tree} onCancel={vi.fn()} onSubmit={submit} />);
  expect(radio('상위').getAttribute('aria-checked')).toBe('true');
  expect(radio('하위').disabled).toBe(true);
  expect(radio('손자').disabled).toBe(true);
  expect(radio('다른').disabled).toBe(false);
  expect(button('이동').disabled).toBe(true);
  await vi.waitFor(() => expect(document.activeElement).toBe(radio('상위')));
  fireEvent.click(radio('최상위'));
  await act(async () => fireEvent.click(button('이동')));
  expect(submit).toHaveBeenCalledWith(null);
});

// DLG-3: 이동 오류는 대화상자 안에 표시한다.
it.each([
  ['DUPLICATE_NAME', '같은 위치에 같은 이름의 분류가 있습니다'],
  ['INVALID_MOVE', '자기 자신이나 하위 분류 밑으로는 옮길 수 없습니다'],
])('%s 오류를 유지해 보여 준다', async (code, message) => {
  const submit = vi.fn(() => Promise.reject({ code, message: '', field: null }));
  render(<CategoryMoveDialog category={child} categories={tree} onCancel={vi.fn()} onSubmit={submit} />);
  fireEvent.click(radio('다른'));
  await act(async () => fireEvent.click(button('이동')));
  expect(screen.getByRole('alert').textContent).toBe(message);
  expect(submit).toHaveBeenCalledWith(4);
});

// DLG-4: 연결된 메모가 없으면 뒤 문장을 빼고 keepChildren을 보낸다.
it.each([
  [2, "'명령어' 분류를 삭제합니다. 연결된 메모 2개는 지워지지 않습니다."],
  [0, "'명령어' 분류를 삭제합니다."],
])('연결 메모 %s개의 확인 문구를 만든다', async (count, text) => {
  const submit = vi.fn(() => Promise.resolve());
  render(<CategoryDeleteDialog preview={{ ...preview, name: '명령어', childCount: 0, linkedNoteCount: count }}
    onCancel={vi.fn()} onSubmit={submit} />);
  expect(screen.getByRole('dialog').querySelector('p')?.textContent).toBe(text);
  await act(async () => fireEvent.click(button('삭제')));
  expect(submit).toHaveBeenCalledWith('keepChildren');
});

// DLG-5: 처음에는 선택이 없어 삭제할 수 없고, 고른 방식을 보낸다.
it.each([
  ['하위 분류까지 삭제', 'withDescendants'],
  ['하위 분류 유지', 'keepChildren'],
])('%s 방식을 보낸다', async (label, mode) => {
  const submit = vi.fn(() => Promise.resolve());
  render(<CategoryDeleteDialog preview={preview} onCancel={vi.fn()} onSubmit={submit} />);
  expect(screen.getByRole('dialog').textContent).toContain("'상위' 아래에 하위 분류 2개가 있습니다.");
  expect(screen.getByText('분류 3개 삭제, 메모 5개의 연결 해제')).toBeTruthy();
  expect(button('삭제').disabled).toBe(true);
  // 선택이 없어도 첫 라디오에는 Tab으로 갈 수 있다.
  expect(radio('하위 분류까지 삭제').tabIndex).toBe(0);
  expect(radio('하위 분류 유지').tabIndex).toBe(-1);
  await vi.waitFor(() => expect(document.activeElement).toBe(button('취소')));
  fireEvent.click(radio(label));
  await act(async () => fireEvent.click(button('삭제')));
  expect(submit).toHaveBeenCalledWith(mode);
});

// DLG-5: 이름이 바뀌는 분류를 줄마다 보여 주고, 그 영역을 눌러도 고른다.
it('이름 변경 목록을 보여 준다', () => {
  const renames = [{ id: 2, from: '명령어', to: '명령어 (2)' }, { id: 3, from: '참고', to: '참고 (2)' }];
  render(<CategoryDeleteDialog preview={{ ...preview, renamesIfKeepChildren: renames }}
    onCancel={vi.fn()} onSubmit={vi.fn()} />);
  fireEvent.click(screen.getByText('이름이 바뀌는 분류: 명령어 → 명령어 (2)'));
  expect(screen.getByText('이름이 바뀌는 분류: 참고 → 참고 (2)')).toBeTruthy();
  expect(radio('하위 분류 유지').getAttribute('aria-checked')).toBe('true');
});

// 07 · 7.7: 실제 앱에서는 0ms 타이머가 모달 내용보다 먼저 실행될 수 있어, 그 순서를 만들어 확인한다.
it.each([
  ['DLG-5', () => <CategoryDeleteDialog preview={preview} onCancel={vi.fn()} onSubmit={vi.fn()} />,
    () => button('취소')],
  ['DLG-3', () => <CategoryMoveDialog category={child} categories={tree} onCancel={vi.fn()}
    onSubmit={vi.fn()} />, () => radio('상위')],
])('%s의 첫 초점은 내용이 늦게 그려져도 정해진 요소다', async (_id, dialog, expected) => {
  const original = globalThis.setTimeout;
  const spy = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((run: () => void, delay?: number) => {
    if (delay) return original(run, delay);
    run();
    return 0;
  }) as typeof setTimeout);
  render(dialog());
  await act(async () => {});
  spy.mockRestore();
  expect(document.activeElement).toBe(expected());
});
