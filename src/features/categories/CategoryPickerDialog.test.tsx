// DLG-2 분류 편집의 체크 상태, 거르기, 적용 인자를 확인한다.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CategoryNode } from '../../api/types';
import { CategoryPickerDialog } from './CategoryPickerDialog';

afterEach(cleanup);

const commands: CategoryNode = { id: 2, name: '명령어', parentId: 1, noteCount: 0, children: [] };
const tree: CategoryNode[] = [
  { id: 1, name: '개발', parentId: null, noteCount: 0, children: [commands] },
  { id: 3, name: 'Git', parentId: null, noteCount: 0, children: [] },
];

const box = (name: string) => screen.getByRole('checkbox', { name }) as HTMLButtonElement;
const checked = (name: string) => box(name).getAttribute('aria-checked');
const apply = () => screen.getByRole('button', { name: '적용' }) as HTMLButtonElement;
const filter = (value: string) =>
  fireEvent.change(screen.getByLabelText('분류 검색'), { target: { value } });

function open(selected: number[], categories = tree) {
  const submit = vi.fn(() => Promise.resolve());
  const cancel = vi.fn();
  render(<CategoryPickerDialog categories={categories} selectedIds={selected} onCancel={cancel}
    onSubmit={submit} />);
  return { submit, cancel };
}

// F-11: 연결된 분류가 체크되어 열리고, 상위를 체크해도 하위는 바뀌지 않는다.
it('연결 상태를 보여 주고 추가와 해제를 한 번에 보낸다', async () => {
  const { submit } = open([2]);
  expect(checked('명령어')).toBe('true');
  expect(checked('개발')).toBe('false');
  await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('분류 검색')));
  fireEvent.click(box('개발'));
  expect(checked('명령어')).toBe('true');
  fireEvent.click(box('명령어'));
  fireEvent.click(box('Git'));
  await act(async () => fireEvent.click(apply()));
  expect(submit).toHaveBeenCalledWith([1, 3]);
});

// F-11: 모두 해제하면 빈 배열을 보낸다.
it('모두 해제하면 빈 배열을 보낸다', async () => {
  const { submit } = open([2]);
  fireEvent.click(box('명령어'));
  await act(async () => fireEvent.click(apply()));
  expect(submit).toHaveBeenCalledWith([]);
});

// DLG-2: 대소문자와 앞뒤 공백을 무시해 거르고, 숨은 체크는 유지한다.
it('거른 뒤에도 보이지 않는 체크를 유지한다', async () => {
  const { submit } = open([2]);
  filter('  gIt ');
  expect(screen.queryByRole('checkbox', { name: '명령어' })).toBeNull();
  fireEvent.click(box('Git'));
  await act(async () => fireEvent.click(apply()));
  expect(submit).toHaveBeenCalledWith([2, 3]);
});

// DLG-2: 맞는 분류의 상위는 흐리게 보이되 체크할 수 있다.
it('맞는 분류의 상위를 흐리게 보여 준다', () => {
  open([]);
  filter('명령');
  expect(box('개발').closest('label')!.className).toContain('opacity-50');
  expect(box('명령어').closest('label')!.className).not.toContain('opacity-50');
  fireEvent.click(box('개발'));
  expect(checked('개발')).toBe('true');
  filter('없는 이름');
  expect(screen.getByText('일치하는 분류가 없습니다')).toBeTruthy();
});

// DLG-2: 바뀐 것이 없으면 명령 없이 닫는다.
it('변경이 없으면 보내지 않고 닫는다', () => {
  const { submit, cancel } = open([2]);
  fireEvent.click(box('Git'));
  fireEvent.click(box('Git'));
  fireEvent.click(apply());
  expect(cancel).toHaveBeenCalledOnce();
  expect(submit).not.toHaveBeenCalled();
});

// DLG-2: 진행 중에 두 번 눌러도 한 번만 보낸다.
it('두 번 눌러도 한 번만 보낸다', () => {
  const submit = vi.fn(() => new Promise<void>(() => {}));
  render(<CategoryPickerDialog categories={tree} selectedIds={[]} onCancel={vi.fn()} onSubmit={submit} />);
  fireEvent.click(box('Git'));
  act(() => {
    apply().click();
    apply().click();
  });
  expect(submit).toHaveBeenCalledTimes(1);
});

// DLG-2: 분류가 없으면 안내와 비활성 [적용]을 보여 준다.
it('분류가 없으면 적용할 수 없다', () => {
  open([], []);
  expect(screen.getByText('[+]로 첫 분류를 만드세요')).toBeTruthy();
  expect(apply().disabled).toBe(true);
});
