import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { revealSecret } from '../../api/secrets';
import type { AppError } from '../../api/types';
import { SecretMenuContext, SecretRevealContext } from '../../components/SecretChip';
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '../../components/motion/context-menu';
import { useToasts } from '../../state/useToasts';
import { useVault } from '../vault/VaultProvider';

type Target = { element: HTMLButtonElement; key: string; id: number; copy(): void };

// 메모에서 한 칩의 값만 잠시 보관하고 칩 메뉴를 공유한다.
export function SecretRevealProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<{ key: string; value: string } | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = useRef<Target | null>(null);
  const request = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { run } = useVault();
  const { showError } = useToasts();

  const hide = useCallback(() => {
    request.current += 1;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setShown(null);
  }, []);

  useEffect(() => () => {
    request.current += 1;
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const reveal = useCallback((key: string, id: number) => {
    const current = ++request.current;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setShown(null);
    void (async () => {
      try {
        const result = await run(() => revealSecret({ id }));
        if (current !== request.current || result.status === 'cancelled') return;
        if (timer.current) clearTimeout(timer.current);
        setShown({ key, value: result.value.value });
        timer.current = setTimeout(hide, 30000);
      } catch (error) {
        if (current === request.current) showError((error as AppError).message);
      }
    })();
  }, [hide, run, showError]);

  function openMenu(element: HTMLButtonElement, key: string, id: number, copy: () => void, x: number, y: number) {
    const next = { element, key, id, copy };
    selected.current = next;
    setTarget(next);
    trigger.current?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
  }

  return (
    <SecretRevealContext.Provider value={{ shown, reveal, hide }}>
      <SecretMenuContext.Provider value={openMenu}>
        {children}
        <ContextMenu labels={{ label: '잠긴 값 메뉴' }} onOpenChange={(open) => {
          if (!open) queueMicrotask(() => selected.current?.element.focus());
        }}>
          <ContextMenuTrigger>
            <button ref={trigger} type="button" tabIndex={-1} hidden aria-hidden="true" />
          </ContextMenuTrigger>
          <ContextMenuContent ariaLabel="잠긴 값 메뉴">
            <ContextMenuItem onSelect={() => target?.copy()}>복사</ContextMenuItem>
            <ContextMenuItem onSelect={() => {
              if (!target) return;
              if (shown?.key === target.key) hide();
              else reveal(target.key, target.id);
            }}>
              {shown?.key === target?.key ? '가리기' : '보기'}
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
      </SecretMenuContext.Provider>
    </SecretRevealContext.Provider>
  );
}
