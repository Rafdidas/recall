// 글자를 복사하고 잠깐 「복사됨」 상태를 알려 준다. 코드 블록과 설정의 경로 복사가 함께 쓴다.
import { useEffect, useRef, useState } from 'react';

export function useCopy(text: string, onError: () => void, write: (text: string) => Promise<void | boolean> = (value) => navigator.clipboard.writeText(value)) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function copy() {
    try {
      const result = await write(text);
      if (!mounted.current || result === false) return;
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      if (mounted.current) onError();
    }
  }

  return { copied, copy: () => void copy() };
}
