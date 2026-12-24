import { useEffect } from 'react';
import { Button } from '../../components/motion/button/base';
import { CenterMorphModal, CenterMorphModalContent } from '../../components/motion/center-morph-modal';

type Choice = 'save' | 'discard' | 'cancel';

export function UnsavedChangesDialog({ open, title, onAnswer }: {
  open: boolean; title: string; onAnswer(choice: Choice): void;
}) {
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onAnswer('cancel'); }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [open, onAnswer]);
  const focusStyle = 'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2';
  return (
    <CenterMorphModal
      open={open}
      onOpenChange={(next) => { if (!next) onAnswer('cancel'); }}
      labels={{ close: '닫기', dismiss: '대화상자 바깥' }}
    >
      <CenterMorphModalContent
        ariaLabel="저장하지 않은 변경이 있습니다"
        dismissible={false}
        showCloseButton={false}
        className="relative w-full max-w-[400px] p-6"
      >
        <h2 className="pr-8 text-lg font-semibold">저장하지 않은 변경이 있습니다</h2>
        <p className="mt-4">'{title.trim() || '새 메모'}'의 변경 내용을 저장할까요?</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button size="sm" variant="outline" className={`hover:bg-foreground/10 ${focusStyle}`}
            onClick={() => onAnswer('cancel')}>
            취소
          </Button>
          <Button size="sm" variant="outline" className={`hover:bg-foreground/10 ${focusStyle}`}
            onClick={() => onAnswer('discard')}>
            저장 안 함
          </Button>
          <Button size="sm" className={focusStyle} onClick={() => onAnswer('save')}>
            저장
          </Button>
        </div>
        <button
          type="button"
          aria-label="닫기"
          className={`absolute right-6 top-6 rounded hover:bg-foreground/10 ${focusStyle}`}
          onClick={() => onAnswer('cancel')}
        >
          ×
        </button>
      </CenterMorphModalContent>
    </CenterMorphModal>
  );
}
