// DB 내보내기(F-16)의 진행 상태, 결과 알림, 다시 보내지 않기를 맡는다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { exportDatabase } from '../../api/app';
import type { AppError } from '../../api/types';
import { useToasts } from '../../state/useToasts';

export type ExportState = 'idle' | 'loading' | 'success';

export function useExport() {
  const { showError, showInfo } = useToasts();
  const [state, setState] = useState<ExportState>('idle');
  // 창 닫기 요청은 다시 그리기 전에도 올 수 있어 state가 아니라 ref로 판단한다.
  const running = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const start = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    clearTimeout(timer.current);
    setState('loading');
    try {
      // 저장 위치를 고르는 창은 Rust가 연다. null은 사용자가 취소한 것이다.
      const result = await exportDatabase();
      if (result) {
        setState('success');
        showInfo('내보냈습니다', result.path);
        timer.current = setTimeout(() => setState('idle'), 1500);
      } else {
        setState('idle');
      }
    } catch (error) {
      showError((error as AppError).message);
      setState('idle');
    } finally {
      running.current = false;
    }
  }, [showError, showInfo]);
  const isRunning = useCallback(() => running.current, []);

  return { state, start, isRunning };
}
