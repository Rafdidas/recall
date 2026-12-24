import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { UnsavedChangesDialog } from './UnsavedChangesDialog';

afterEach(cleanup);

// TC-APP-11: 확인창은 바깥 클릭을 무시하고 각 선택과 Escape를 전달한다.
it('저장하지 않은 변경을 확인한다', () => {
  const answer = vi.fn();
  render(<UnsavedChangesDialog open title="" onAnswer={answer} />);
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(screen.getByText("'새 메모'의 변경 내용을 저장할까요?")).toBeTruthy();
  fireEvent.click(screen.getByLabelText('대화상자 바깥'));
  expect(answer).not.toHaveBeenCalled();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(answer).toHaveBeenCalledWith('cancel');
  fireEvent.click(screen.getByRole('button', { name: '저장 안 함' }));
  expect(answer).toHaveBeenCalledWith('discard');
});
