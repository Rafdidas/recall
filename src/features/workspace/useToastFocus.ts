// 알림의 버튼을 누르면 버튼이 사라지므로, 누르기 전에 있던 곳으로 초점을 돌려놓는다.
import { useRef, type FocusEvent } from 'react';

export function useToastFocus() {
  // 알림 밖에서 마지막으로 초점이 있던 요소다. 초점이 아무 데도 없었으면 null이다.
  const origin = useRef<HTMLElement | null>(null);

  function remember(event: FocusEvent) {
    const from = event.relatedTarget as HTMLElement | null;
    // 알림 안에서 옮겨 다닌 것은 「누르기 전」이 아니다.
    if (from && (event.target as HTMLElement).closest('section')?.contains(from)) return;
    origin.current = from;
  }

  /** 버튼의 동작을 부른 뒤에 쓴다. */
  function restore(toastId: string) {
    const previous = origin.current;
    origin.current = null;
    setTimeout(() => {
      const active = document.activeElement;
      // 누른 알림은 사라지는 움직임 동안 남아 있다. 다른 곳으로 옮겼으면 빼앗지 않는다.
      if (active !== document.body && !active?.closest(`[data-toast-id="${toastId}"]`)) return;
      if (previous?.isConnected) previous.focus();
      else document.querySelector<HTMLElement>('[data-list-area]')?.focus();
    }, 0);
  }

  return { remember, restore };
}
