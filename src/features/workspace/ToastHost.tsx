import { AnimatedToastStack } from '../../components/motion/animated-toast-stack';
import { dismissToast, undoToast, useToastList } from '../../state/useToasts';
import { useToastFocus } from './useToastFocus';

export function ToastHost() {
  const items = useToastList();
  const focus = useToastFocus();
  const toasts = items.map((item) => ({
    id: item.id,
    title: item.message,
    description: item.detail,
    duration: item.kind === 'error' ? 0 : item.kind === 'undo' ? 5000 : 3000,
  }));
  return (
    // 알림은 body에 그려지지만 React의 초점 사건은 여기로 올라온다.
    <div className="contents" onFocus={focus.remember}>
      <AnimatedToastStack
        toasts={toasts}
        onDismiss={dismissToast}
        fixed
        position="bottom-center"
        maxVisible={3}
        expand
        sound={false}
        hotkey={[]}
        labels={{ dismiss: '닫기', region: '알림' }}
        renderToast={(toast) => {
          const item = items.find((entry) => entry.id === toast.id);
          if (!item) return null;
          return (
            <div data-toast-id={item.id}
              className={'flex max-w-full items-center gap-4 rounded-lg border border-border-strong '
                + 'bg-background p-3 shadow-lg'}>
              {/* 내보낸 파일의 긴 경로가 화면을 넘지 않게 글자 중간에서도 줄을 바꾼다. */}
              <div className="min-w-0">
                <div>{item.message}</div>
                {item.detail && <div className="break-all">{item.detail}</div>}
              </div>
              {item.kind === 'undo' && (
                <button type="button" onClick={() => { undoToast(item.id); focus.restore(item.id); }}
                  className={'shrink-0 whitespace-nowrap cursor-pointer rounded px-1 hover:bg-card '
                    + 'focus-visible:outline-2 focus-visible:outline-accent'}>
                  실행 취소
                </button>
              )}
              {item.kind === 'error' && (
                <button type="button" onClick={() => { dismissToast(item.id); focus.restore(item.id); }}
                  className={'shrink-0 whitespace-nowrap cursor-pointer rounded px-1 hover:bg-card '
                    + 'focus-visible:outline-2 focus-visible:outline-accent'}>
                  닫기
                </button>
              )}
            </div>
          );
        }}
      />
    </div>
  );
}
