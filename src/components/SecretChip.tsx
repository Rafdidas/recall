import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { Lock, LockOpen } from 'lucide-react';
import { makeSecretMark } from '../lib/secretMark';
import { Tooltip } from './motion/tooltip';

export const SecretCopyContext = createContext<(text: string, kind: 'chip' | 'code') => Promise<boolean>>(async () => false);

// 현재 보이는 칩과 보기·가리기 동작을 공유한다.
export const SecretRevealContext = createContext<{
  shown: { key: string; value: string } | null;
  reveal(key: string, id: number): void;
  hide(): void;
}>({ shown: null, reveal: () => {}, hide: () => {} });

// 칩의 위치와 동작을 공유 메뉴에 전달한다.
export const SecretMenuContext = createContext<(
  target: HTMLButtonElement, key: string, id: number, copy: () => void, x: number, y: number
) => void>(() => {});

// 잠긴 표시를 가리고 클릭하면 제공받은 복사 동작을 실행한다.
export function SecretChip({ id }: { id: number }) {
  const copy = useContext(SecretCopyContext);
  const { shown } = useContext(SecretRevealContext);
  const openMenu = useContext(SecretMenuContext);
  const key = useId();
  const visible = shown?.key === key;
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
      const copied = await copy(makeSecretMark(id), 'chip');
      if (copied && mounted.current) {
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
        aria-label={visible ? '보이는 값, 복사' : '잠긴 값, 복사'}
        onContextMenu={(event) => {
          event.preventDefault();
          openMenu(event.currentTarget, key, id, () => void handleCopy(), event.clientX, event.clientY);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          event.currentTarget.dispatchEvent(new MouseEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            clientX: rect.left + 24,
            clientY: rect.top + rect.height / 2,
          }));
        }}
        onClick={() => void handleCopy()}
        onDoubleClick={(event) => event.stopPropagation()}
      >
        {visible ? <LockOpen size={14} aria-hidden="true" /> : <Lock size={14} aria-hidden="true" />}
        <span className="secret-chip-text">
          {visible ? <>
            <span className="secret-chip-value">{shown.value}</span>
            <span className="secret-chip-ghost" aria-hidden="true">••••••••</span>
          </> : <span>••••••••</span>}
          {copied && <span className="secret-chip-copied" aria-hidden="true">복사됨</span>}
        </span>
      </button>
    </Tooltip>
  );
}
