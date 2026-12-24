import { AnimatedToastStack } from '../../components/motion/animated-toast-stack';
import { dismissToast, undoToast, useToastList } from '../../state/useToasts';

export function ToastHost() {
  const items = useToastList();
  const toasts = items.map((item) => ({
    id: item.id,
    title: item.message,
    description: item.detail,
    duration: item.kind === 'error' ? 0 : item.kind === 'undo' ? 5000 : 3000,
  }));
  return (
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
            className="flex items-center gap-4 rounded-lg border border-border-strong bg-background p-3 shadow-lg">
            <div><div>{item.message}</div>{item.detail && <div>{item.detail}</div>}</div>
            {item.kind === 'undo' && (
              <button type="button" onClick={() => undoToast(item.id)}
                className={'shrink-0 whitespace-nowrap cursor-pointer rounded px-1 hover:bg-card '
                  + 'focus-visible:outline-2 focus-visible:outline-accent'}>
                실행 취소
              </button>
            )}
            {item.kind === 'error' && (
              <button type="button" onClick={() => dismissToast(item.id)}
                className={'shrink-0 whitespace-nowrap cursor-pointer rounded px-1 hover:bg-card '
                  + 'focus-visible:outline-2 focus-visible:outline-accent'}>
                닫기
              </button>
            )}
          </div>
        );
      }}
    />
  );
}
