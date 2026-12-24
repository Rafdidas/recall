// 설정 창의 열림 상태와 내보내기 상태를 맡는다. 내보내기는 창 닫기 판단에도 쓰여 창 밖에서 가진다.
import { useCallback, useState } from 'react';
import { useExport } from './useExport';

export function useSettings() {
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  const exporting = useExport();
  return { open, show, close, exporting };
}
