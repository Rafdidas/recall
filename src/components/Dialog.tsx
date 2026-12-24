// 모든 대화상자가 함께 쓰는 틀(제목, 너비, 닫기, 초점)을 제공한다.
import { useEffect, type ReactNode, type RefObject } from 'react';
import { CenterMorphModal, CenterMorphModalContent } from './motion/center-morph-modal';
import { Tooltip } from './motion/tooltip';

const SIDEBAR_SELECTION = 'nav [aria-current="page"]';
const WIDTH_CLASS = { 400: 'max-w-[400px]', 440: 'max-w-[440px]', 480: 'max-w-[480px]' };

// 모달은 첫 렌더 뒤에야 내용을 그린다. 내용 안에 두면 대상이 생긴 다음에 초점을 줄 수 있다.
// 모달의 focus trap보다 먼저 실행되므로 trap은 초점을 옮기지 않는다.
function InitialFocus({ target }: { target: RefObject<HTMLElement | null> }) {
  useEffect(() => {
    target.current?.focus();
  }, [target]);
  return null;
}

export function Dialog({
  open,
  title,
  width,
  children,
  onCancel,
  pending = false,
  outside = true,
  initialFocus,
}: {
  open: boolean;
  title: string;
  width: 400 | 440 | 480;
  children: ReactNode;
  onCancel(): void;
  pending?: boolean;
  /** 바깥 클릭으로 닫을 수 있는가. DLG-1만 false다. */
  outside?: boolean;
  initialFocus?: RefObject<HTMLElement | null>;
}) {
  // 처음 초점을 정한 대화상자만 닫을 때 초점도 직접 돌려놓는다. 나머지는 모달의 기본 동작을 따른다.
  useEffect(() => {
    if (!open || !initialFocus) return;
    const previous = document.activeElement as HTMLElement | null;
    return () => {
      setTimeout(() => {
        if (previous === document.body) return;
        if (previous?.isConnected) previous.focus();
        else document.querySelector<HTMLElement>(SIDEBAR_SELECTION)?.focus();
      }, 0);
    };
  }, [open, initialFocus]);

  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      // 모달이 이미 처리한 Esc로 취소를 두 번 보내지 않는다. 조합 중 Esc는 글자 취소다.
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      if (!pending) onCancel();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [open, pending, onCancel]);

  return (
    <CenterMorphModal
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onCancel();
      }}
      labels={{ close: '닫기', dismiss: '대화상자 바깥' }}
    >
      <CenterMorphModalContent
        ariaLabel={title}
        dismissible={outside && !pending}
        showCloseButton={false}
        className={`relative w-full ${WIDTH_CLASS[width]} p-6`}
      >
        <h2 className="pr-8 text-lg font-semibold">{title}</h2>
        {children}
        <Tooltip content="닫기 (Esc)">
          <button
            type="button"
            aria-label="닫기"
            disabled={pending}
            onClick={onCancel}
            className={'absolute right-6 top-6 rounded hover:bg-foreground/10 focus-visible:outline-2 ' +
              'focus-visible:outline-accent focus-visible:outline-offset-2'}
          >
            ×
          </button>
        </Tooltip>
        {initialFocus && <InitialFocus target={initialFocus} />}
      </CenterMorphModalContent>
    </CenterMorphModal>
  );
}
