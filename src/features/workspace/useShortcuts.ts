import { useEffect, useRef } from 'react';

export function useShortcuts(options: {
  confirming: boolean; dialogOpen?: boolean; editing: boolean; save(): void; create(): void;
}) {
  const latest = useRef(options);
  latest.current = options;
  useEffect(() => {
    let composing = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const begin = () => { composing = true; };
    const end = () => { composing = false; };
    const keydown = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
      const save = event.code === 'KeyS' || event.key.toLowerCase() === 's';
      const create = event.code === 'KeyN' || event.key.toLowerCase() === 'n';
      if (!save && !create) return;
      event.preventDefault();
      if (event.repeat || latest.current.confirming || latest.current.dialogOpen) return;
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
