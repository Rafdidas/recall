import { useRef, useState } from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useShortcuts } from './useShortcuts';

afterEach(() => { cleanup(); vi.useRealTimers(); });

// TC-APP-22: 단축키는 대화상자와 조합 입력 및 반복 키를 고려한다.
it('Ctrl+N과 Ctrl+S를 처리한다', () => {
  vi.useFakeTimers();
  const save = vi.fn();
  const create = vi.fn();
  const { rerender } = renderHook(({ confirming }) => useShortcuts({ confirming, editing: true, save, create }),
    { initialProps: { confirming: false } });
  act(() => window.dispatchEvent(new KeyboardEvent('keydown', { ctrlKey: true, code: 'KeyN', key: 'n' })));
  expect(create).toHaveBeenCalledTimes(1);
  act(() => window.dispatchEvent(new KeyboardEvent('keydown', { ctrlKey: true, code: 'KeyS', isComposing: true })));
  expect(save).not.toHaveBeenCalled();
  act(() => vi.runAllTimers());
  expect(save).toHaveBeenCalledTimes(1);
  rerender({ confirming: true });
  act(() => window.dispatchEvent(new KeyboardEvent('keydown', { ctrlKey: true, code: 'KeyN' })));
  expect(create).toHaveBeenCalledTimes(1);
});

// TC-NOTE-12: 조합 종료 직후 입력 이벤트가 보낸 마지막 글자를 저장한다.
it('조합 종료 후 입력 이벤트의 마지막 글자를 저장한다', () => {
  vi.useFakeTimers();
  const save = vi.fn();
  function Editor() {
    const [value, setValue] = useState('');
    const current = useRef('');
    useShortcuts({ confirming: false, editing: true, create: () => {}, save: () => save(current.current) });
    return (
      <input
        aria-label="제목"
        value={value}
        onChange={(event) => {
          current.current = event.target.value;
          setValue(event.target.value);
        }}
      />
    );
  }
  render(<Editor />);
  const input = screen.getByLabelText('제목');
  act(() => input.focus());
  fireEvent.compositionStart(input);
  fireEvent.keyDown(input, { ctrlKey: true, code: 'KeyS', key: 's', isComposing: true });
  fireEvent.compositionEnd(input, { data: '한' });
  fireEvent.change(input, { target: { value: '한' } });
  expect(save).not.toHaveBeenCalled();
  act(() => vi.runAllTimers());
  expect(save).toHaveBeenCalledWith('한');
});

// TC-APP-22: 반복 키는 무시하고 조합 종료의 마지막 변경을 저장한다.
it('조합 종료와 마지막 변경 뒤에 저장하며 반복 키는 무시한다', () => {
  vi.useFakeTimers();
  let body = '';
  const saved = vi.fn(() => body);
  renderHook(() => useShortcuts({ confirming: false, editing: true, save: saved, create: vi.fn() }));
  act(() => window.dispatchEvent(new KeyboardEvent('keydown', {
    ctrlKey: true, code: 'KeyS', key: 's', repeat: true,
  })));
  expect(saved).not.toHaveBeenCalled();
  act(() => {
    window.dispatchEvent(new CompositionEvent('compositionstart'));
    window.dispatchEvent(new KeyboardEvent('keydown', { ctrlKey: true, code: 'KeyS', isComposing: true }));
    window.dispatchEvent(new CompositionEvent('compositionend'));
    body = '마지막 글자';
    vi.runAllTimers();
  });
  expect(saved).toHaveReturnedWith('마지막 글자');
});
