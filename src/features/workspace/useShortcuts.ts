import { useEffect, useRef } from 'react';
import { isDeleteKey } from '../../lib/deleteKey';

// 상세 칸 안이거나 초점이 아무 데도 없을 때의 Delete만 메모를 지운다. 입력 칸에서는 글자를 지운다.
function deletesDetail(event: KeyboardEvent) {
  const target = event.target as HTMLElement;
  if (!isDeleteKey(event) || event.defaultPrevented) return false;
  if (target.closest?.('input, textarea, [contenteditable="true"]')) return false;
  if (document.querySelector('[role="menu"], [role="dialog"]')) return false;
  return target === document.body || Boolean(target.closest?.('section[aria-label="메모 상세"]'));
}

export function useShortcuts(options: {
  confirming: boolean; dialogOpen?: boolean; editing: boolean; save(): void; create(): void; search?(): void;
  /** 상세에 보기 모드인 메모가 있을 때 그 메모를 지운다. */
  remove?(): void;
  /** 돌아갈 메모가 있을 때만 준다(Alt+←). */
  back?(): void;
}) {
  const latest = useRef(options);
  latest.current = options;
  useEffect(() => {
    let composing = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const begin = () => { composing = true; };
    const end = () => { composing = false; };
    const keydown = (event: KeyboardEvent) => {
      const { remove, confirming, dialogOpen } = latest.current;
      if (remove && !confirming && !dialogOpen && deletesDetail(event)) {
        event.preventDefault();
        remove();
        return;
      }
      if (event.altKey && event.key === 'ArrowLeft' && !event.ctrlKey && !event.shiftKey && !event.metaKey) {
        // 편집 모드에서는 편집기의 커서 이동에 쓰도록 그대로 둔다.
        if (latest.current.editing) return;
        // 돌아갈 메모가 없어도 WebView의 뒤로 가기는 막는다.
        event.preventDefault();
        const target = event.target as HTMLElement;
        if (event.repeat || confirming || dialogOpen || target.closest?.('input, textarea, [contenteditable="true"]') ||
          document.querySelector('[role="menu"], [role="dialog"]')) return;
        latest.current.back?.();
        return;
      }
      if (!event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
      const save = event.code === 'KeyS' || event.key.toLowerCase() === 's';
      const create = event.code === 'KeyN' || event.key.toLowerCase() === 'n';
      const search = event.code === 'KeyK' || event.key.toLowerCase() === 'k';
      if (!save && !create && !search) return;
      event.preventDefault();
      // 편집기 안의 창(DLG-12, 13)은 dialogOpen에 없으므로 화면도 확인한다.
      if (event.repeat || latest.current.confirming || latest.current.dialogOpen ||
        document.querySelector('[role="dialog"]')) return;
      if (search) { latest.current.search?.(); return; }
      if (create) { latest.current.create(); return; }
      if (!latest.current.editing) return;
      if (event.isComposing || composing) {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        timer = setTimeout(() => {
          if (!latest.current.confirming && latest.current.editing) latest.current.save();
        }, 0);
      } else latest.current.save();
    };
    window.addEventListener('compositionstart', begin);
    window.addEventListener('compositionend', end);
    window.addEventListener('keydown', keydown);
    return () => {
      window.removeEventListener('compositionstart', begin);
      window.removeEventListener('compositionend', end);
      window.removeEventListener('keydown', keydown);
      if (timer !== undefined) clearTimeout(timer);
    };
  }, []);
}
