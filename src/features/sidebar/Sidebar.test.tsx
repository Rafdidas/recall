// 사이드바의 선택과 분류 트리 제어를 확인한다.
import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Sidebar } from './Sidebar';
import { MainLayout } from '../../layouts/MainLayout';
import { CategoryTree } from '../categories/CategoryTree';

afterEach(cleanup);
const data = {
  categories: [
    {
      id: 1,
      name: '상위',
      parentId: null,
      noteCount: 0,
      children: [{ id: 2, name: '하위', parentId: 1, noteCount: 3, children: [] }],
    },
  ],
  uncategorizedCount: 0,
  trashCount: 1,
};

it('선택은 하나이며 0은 숨기고 트리는 제어된 펼침 상태를 따른다', () => {
  const select = vi.fn();
  render(
    <Sidebar
      data={data}
      list={{ kind: 'category', categoryId: 2 }}
      onSelect={select}
      tree={
        <CategoryTree
          categories={data.categories}
          selectedId={2}
          expandedIds={['1']}
          onExpandedChange={vi.fn()}
          onSelect={vi.fn()}
        />
      }
    />,
  );
  expect(document.querySelectorAll('[aria-current]')).toHaveLength(1);
  expect(screen.getByRole('treeitem', { name: /하위/ }).getAttribute('aria-current')).toBe('page');
  expect(screen.queryByText('0')).toBeNull();
  expect(screen.getByText('3')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /휴지통/ }));
  expect(select).toHaveBeenCalledWith({ kind: 'trash' });
});

it('빈 분류 안내와 별도 칸을 표시한다', () => {
  render(
    <MainLayout
      sidebar={
        <Sidebar
          data={{ ...data, categories: [] }}
          list={{ kind: 'home' }}
          onSelect={vi.fn()}
          tree={null}
        />
      }
      list={<div>목록 자리</div>}
      detail={<div>상세 자리</div>}
    />,
  );
  expect(screen.getByText('[+]로 첫 분류를 만드세요')).toBeTruthy();
  expect(screen.getByText('목록 자리')).toBeTruthy();
  expect(screen.getByText('상세 자리')).toBeTruthy();
});
