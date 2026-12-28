import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { makeSecretMark } from '../lib/secretMark';
import { Tooltip } from './motion/tooltip';

export const SecretCopyContext = createContext<(text: string, kind: 'chip' | 'code') => Promise<void>>(async () => {});

// 잠긴 표시를 가리고 클릭하면 제공받은 복사 동작을 실행한다.
export function SecretChip({ id }: { id: number }) {
  const copy = useContext(SecretCopyContext);
  const pending = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function handleCopy() {
    if (pending.current) return;
    pending.current = true;
    try {
      await copy(makeSecretMark(id), 'chip');
      if (mounted.current) {
        setCopied(true);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 1500);
      }
    } catch {
      // 오류는 제공 컴포넌트가 알린다.
    } finally {
      pending.current = false;
    }
  }

  return (
    <Tooltip content="클릭해서 복사">
      <button
        type="button"
        className="secret-chip"
        aria-label="잠긴 값, 복사"
        onClick={() => void handleCopy()}
        onDoubleClick={(event) => event.stopPropagation()}
      >
        <Lock size={14} aria-hidden="true" />
        <span className="secret-chip-text">
          <span>••••••••</span>
          {copied && <span className="secret-chip-copied" aria-hidden="true">복사됨</span>}
        </span>
      </button>
    </Tooltip>
  );
}
