// 링크나 뒤로 가기로 연 메모가 그려진 뒤 상세 칸에 초점을 둔다(F-27).
import { useCallback, useEffect, useState } from 'react';

export function useDetailFocus() {
  const [request, setRequest] = useState(0);
  useEffect(() => {
    if (request === 0) return;
    const timer = setTimeout(() => {
      const detail = document.querySelector<HTMLElement>('section[aria-label="메모 상세"]');
      const active = document.activeElement;
      // 기다리는 동안 목록이나 검색으로 옮겼으면 빼앗지 않는다.
      if (active && active !== document.body && !detail?.contains(active)) return;
      detail?.focus({ preventScroll: true });
    }, 0);
    return () => clearTimeout(timer);
  }, [request]);
  return useCallback(() => setRequest((value) => value + 1), []);
}
