import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ToastHost } from './ToastHost';
import { dismissToast, useToastList, useToasts } from '../../state/useToasts';

afterEach(() => { cleanup(); vi.useRealTimers(); });

// TST-3: 긴 오류 문구가 닫기 버튼을 줄바꿈하거나 압축하지 않는다.
it('긴 알림의 닫기 버튼을 한 줄로 유지한다', () => {
  render(<ToastHost />);
  act(() => useToasts().showError('긴 오류 안내 문구입니다'));
  const button = screen.getByRole('button', { name: '닫기' });
  expect(button.className).toContain('whitespace-nowrap');
  expect(button.className).toContain('shrink-0');
  fireEvent.click(button);
});

// TST-1~3: 유지 시간, 오류 중복과 실행 취소의 단일 실행을 확인한다.
it('알림 시간과 실행 취소를 처리한다', () => {
  vi.useFakeTimers();
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  const undo = vi.fn();
  render(<ToastHost />);
  const list = renderHook(useToastList);
  const { showError, showInfo, showUndo } = useToasts();
  act(() => { showError('실패'); showError('실패'); showInfo('완료', '상세'); showUndo('이동', undo); });
  expect(screen.getAllByRole('button', { name: '닫기' })).toHaveLength(1);
  expect(screen.getByText('상세')).toBeTruthy();
  act(() => vi.advanceTimersByTime(3000));
  expect(list.result.current).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: '실행 취소' }));
  expect(undo).toHaveBeenCalledOnce();
  expect(list.result.current).toHaveLength(1);
  act(() => vi.advanceTimersByTime(10000));
  expect(screen.getByRole('button', { name: '닫기' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '닫기' }));
});

// TST-1: 실행 취소를 누르지 않으면 5초 뒤 사라진다.
it('실행 취소 알림은 5초 유지된다', () => {
  vi.useFakeTimers();
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  render(<ToastHost />);
  const list = renderHook(useToastList);
  act(() => useToasts().showUndo('이동됨', vi.fn()));
  act(() => vi.advanceTimersByTime(4999));
  expect(list.result.current).toHaveLength(1);
  act(() => vi.advanceTimersByTime(1));
  expect(list.result.current).toHaveLength(0);
});

// TST-3: 네 번째 알림이 들어오면 가장 오래된 알림을 뺀다.
it('알림은 최근 세 개만 보관한다', () => {
  const list = renderHook(useToastList);
  act(() => {
    for (const message of ['첫째', '둘째', '셋째', '넷째']) useToasts().showError(message);
  });
  expect(list.result.current.map((item) => item.message)).toEqual(['둘째', '셋째', '넷째']);
  act(() => list.result.current.forEach((item) => dismissToast(item.id)));
});
