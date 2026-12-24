import { useEffect, useRef } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';

/** isBusy는 끝날 때까지 창을 닫으면 안 되는 작업(내보내기)이 있다는 뜻이다. */
type CloseState = { isSaving: boolean; confirming: boolean; isDirty: boolean; isBusy?: boolean };

export function useCloseGuard(
  getState: () => CloseState, guard: (action: () => void) => void, showError: (message: string) => void,
  whenStateSaved: () => Promise<void>,
) {
  const latest = useRef({ getState, guard, showError, whenStateSaved });
  latest.current = { getState, guard, showError, whenStateSaved };
  useEffect(() => {
    let active = true;
    let closing = false;
    let unlisten: (() => void) | undefined;
    // StrictMode의 즉시 정리 뒤에 등록하여 중복 구독을 피하고 늦은 해제도 처리한다.
    void Promise.resolve().then(async () => {
      if (!active) return;
      const appWindow = getCurrentWindow();
      const destroy = () => {
        if (closing) return;
        closing = true;
        void (async () => {
          let timer: ReturnType<typeof setTimeout> | undefined;
          try {
            await Promise.race([
              latest.current.whenStateSaved(),
              new Promise<void>((resolve) => { timer = setTimeout(resolve, 1000); }),
            ]);
          } catch {
            // 화면 상태 저장 실패가 창 닫기를 막지 않는다.
          } finally {
            if (timer !== undefined) clearTimeout(timer);
          }
          try {
            const state = latest.current.getState();
            if (state.isDirty || state.isBusy) { closing = false; return; }
          } catch {
            // 상태 확인에 실패하더라도 창은 닫을 수 있어야 한다.
          }
          try {
            await appWindow.destroy();
          } catch {
            closing = false;
            latest.current.showError('창을 닫지 못했습니다');
          }
        })();
      };
      const remove = await appWindow.onCloseRequested((event) => {
        let prevented = false;
        try {
          const state = latest.current.getState();
          if (closing) { event.preventDefault(); return; }
          if (state.isSaving || state.confirming || state.isBusy) { event.preventDefault(); return; }
          if (state.isDirty) {
            event.preventDefault();
            prevented = true;
            latest.current.guard(destroy);
          }
        } catch {
          // 닫기를 막은 뒤 처리에 실패해도 창이 닫히지 않는 일이 없도록 한다.
          if (prevented) destroy();
        }
      });
      if (active) unlisten = remove;
      else remove();
    }).catch(() => latest.current.showError('창 닫기 처리를 시작하지 못했습니다'));
    return () => { active = false; unlisten?.(); };
  }, []);
}
