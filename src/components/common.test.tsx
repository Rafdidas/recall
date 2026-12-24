// 공용 화면 부품과 날짜 표시를 확인한다.
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { formatDate } from '../lib/formatDate';
import { NavItem } from './NavItem';
import { NoteListItem } from './NoteListItem';
import { EmptyState } from './EmptyState';
import { QueryError } from './QueryError';
import { ErrorBoundary } from './ErrorBoundary';

afterEach(cleanup);

// U-8: 현지 날짜 경계와 정오의 시간 형식을 확인한다.
it('날짜를 오늘, 올해, 이전 해로 구분한다', () => {
  const now = new Date(2026, 0, 1, 13).getTime();
  expect(formatDate(new Date(2026, 0, 1, 0, 3).getTime(), now, '수정')).toBe('오전 12:03 수정');
  expect(formatDate(new Date(2026, 0, 1, 12, 0).getTime(), now, '수정')).toBe('오후 12:00 수정');
  expect(formatDate(new Date(2025, 11, 31, 23).getTime(), now, '삭제')).toBe('2025. 12. 31. 삭제');
  expect(formatDate(new Date(2026, 0, 1, 15, 20).getTime(), now, '수정')).toBe('오후 3:20 수정');
  expect(formatDate(new Date(2026, 0, 1).getTime(), new Date(2026, 0, 2).getTime(), '수정')).toBe(
    '1월 1일 수정',
  );
});

it('선택과 개수, 전달받은 내용과 다시 시도 동작을 표시한다', () => {
  const click = vi.fn();
  render(
    <>
      <NavItem label="홈" count={0} current onClick={click} />
      <NoteListItem title="메모" meta="날짜" current favorite favoriteLabel="즐겨찾기" onClick={click} />
      <EmptyState>비었습니다</EmptyState>
      <QueryError message="오류" retryLabel="다시 시도" onRetry={click} />
    </>,
  );
  expect(screen.getAllByRole('button')).toHaveLength(3);
  expect(screen.getByRole('button', { name: '홈' }).getAttribute('aria-current')).toBe('page');
  expect(screen.getByRole('button', { name: '홈' }).querySelector('[data-selection]')).toBeTruthy();
  expect(screen.queryByText('0')).toBeNull();
  fireEvent.click(screen.getByText('다시 시도'));
  expect(click).toHaveBeenCalledOnce();
});

it('한 영역의 그리기 오류만 대체하고 다시 표시할 수 있다', () => {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
  let fail = true;
  function Broken() {
    if (fail) throw new Error('test');
    return <div>복구됨</div>;
  }
  render(
    <>
      <div>다른 영역</div>
      <ErrorBoundary message="화면을 표시하지 못했습니다" retryLabel="다시 표시">
        <Broken />
      </ErrorBoundary>
    </>,
  );
  expect(screen.getByText('다른 영역')).toBeTruthy();
  fail = false;
  fireEvent.click(screen.getByText('다시 표시'));
  expect(screen.getByText('복구됨')).toBeTruthy();
  spy.mockRestore();
});
