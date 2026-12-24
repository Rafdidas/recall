import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './ConfirmDialog';

afterEach(cleanup);

// DLG-4: 확인창은 취소에 먼저 초점을 주고 바깥 클릭을 취소로 처리한다.
it('취소에 초점을 주고 바깥 클릭으로 닫는다', async () => {
  const cancel = vi.fn();
  render(<ConfirmDialog open title="확인" onCancel={cancel} onConfirm={vi.fn()} confirmLabel="삭제">
    내용
  </ConfirmDialog>);
  await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: '취소' })));
  fireEvent.click(screen.getByLabelText('대화상자 바깥'));
  expect(cancel).toHaveBeenCalledOnce();
});

// DLG-4: 명령 중에는 닫기와 확인을 모두 막는다.
it('처리 중에는 닫기와 확인을 막는다', () => {
  const cancel = vi.fn();
  const confirm = vi.fn();
  render(<ConfirmDialog open title="확인" onCancel={cancel} onConfirm={confirm} confirmLabel="삭제" pending>
    내용
  </ConfirmDialog>);
  fireEvent.keyDown(window, { key: 'Escape' });
  fireEvent.click(screen.getByLabelText('대화상자 바깥'));
  fireEvent.click(screen.getByRole('button', { name: '삭제' }));
  expect(cancel).not.toHaveBeenCalled();
  expect(confirm).not.toHaveBeenCalled();
});
