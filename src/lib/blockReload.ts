export function isReloadKey(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'shiftKey'>): boolean {
  return event.key === 'F5' || (event.ctrlKey && event.key.toLowerCase() === 'r');
}

export function allowsContextMenu(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('input, textarea, [contenteditable]:not([contenteditable="false"])') !== null;
}

export function blockReload(): void {
  document.addEventListener('keydown', event => { if (isReloadKey(event)) event.preventDefault(); });
  document.addEventListener('contextmenu', event => { if (!allowsContextMenu(event.target)) event.preventDefault(); });
}
