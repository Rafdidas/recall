import { useSyncExternalStore } from 'react';

export type Toast = {
  id: string;
  kind: 'error' | 'info' | 'undo';
  message: string;
  detail?: string;
  onUndo?: () => void;
};

let items: Toast[] = [];
let nextId = 0;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

function add(toast: Omit<Toast, 'id'>) {
  if (toast.kind === 'error' && items.some((item) => item.kind === 'error' && item.message === toast.message)) return;
  items = [...items, { ...toast, id: String(++nextId) }].slice(-3);
  notify();
}

export function dismissToast(id: string) {
  items = items.filter((item) => item.id !== id);
  notify();
}

export function undoToast(id: string) {
  const toast = items.find((item) => item.id === id);
  if (!toast) return;
  dismissToast(id);
  toast.onUndo?.();
}

export const toastActions = {
  showError: (message: string) => add({ kind: 'error', message }),
  showInfo: (message: string, detail?: string) => add({ kind: 'info', message, detail }),
  showUndo: (message: string, onUndo: () => void) => add({ kind: 'undo', message, onUndo }),
};

// 호출 함수는 렌더링과 관계없이 같은 참조를 유지한다.
export function useToasts() {
  return toastActions;
}

export function useToastList() {
  return useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    () => items,
  );
}
