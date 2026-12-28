// 메모 링크를 따라온 길을 기억한다(F-28). 화면 안에서만 가지고, 앱을 끄면 잊는다.
import { useMemo, useRef, useState } from 'react';

const LIMIT = 50;

export function useBackStack() {
  const ids = useRef<number[]>([]);
  const [size, setSize] = useState(0);
  const stack = useMemo(() => {
    const replace = (next: number[]) => {
      ids.current = next;
      setSize(next.length);
    };
    return {
      /** 떠난 메모를 쌓는다. 넘치면 오래된 것부터 버린다. */
      push: (id: number) => replace([...ids.current, id].slice(-LIMIT)),
      /** 바로 전 메모. 없으면 undefined다. */
      peek: () => ids.current[ids.current.length - 1],
      pop: () => replace(ids.current.slice(0, -1)),
      clear: () => replace([]),
    };
  }, []);
  return { stack, canGoBack: size > 0 };
}
