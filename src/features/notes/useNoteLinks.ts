// 메모 링크를 누른 순간에 다시 찾아 열기, 고르기(DLG-15), 알림, 새 메모로 잇는다(F-27).
import { useCallback, useEffect, useRef, useState } from 'react';
import { resolveNoteLink } from '../../api/notes';
import type { AppError, ResolvedLink } from '../../api/types';
import type { AppView } from '../../state/useAppView';
import { useToasts } from '../../state/useToasts';

export type LinkChoice = { title: string; notes: ResolvedLink['notes'] };

type Options = {
  view: AppView;
  open(noteId: number): void;
  createTitled(title: string): void;
  /** 대화상자나 저장 확인이 열려 있는가. */
  isBlocked(): boolean;
};

export function useNoteLinks(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const { showInfo, showError } = useToasts();
  // 결과를 기다리는 요청이 시작된 때의 화면 번호.
  const pending = useRef<number | null>(null);
  const [choice, setChoice] = useState<LinkChoice | null>(null);

  const openLink = useCallback(async (target: string, fromId: number) => {
    const version = latest.current.view.version();
    // 같은 화면에서 기다리는 중에 다시 누른 것은 보내지 않는다.
    if (pending.current === version) return;
    pending.current = version;
    // 기다리는 동안 다른 곳으로 옮겼거나 편집을 시작했으면 결과를 버린다.
    const isStale = () => {
      const { view, isBlocked } = latest.current;
      return view.version() !== version || view.noteId !== fromId || isBlocked();
    };
    try {
      const result = await resolveNoteLink({ target, fromId });
      if (isStale()) return;
      if (result.notes.length === 1) latest.current.open(result.notes[0].id);
      else if (result.notes.length > 1) setChoice({ title: result.title, notes: result.notes });
      else if (result.isSelf) {
        const detail = document.querySelector('section[aria-label="메모 상세"]');
        if (detail) detail.scrollTop = 0;
      } else if (result.inTrash) showInfo('휴지통에 있는 메모입니다');
      else latest.current.createTitled(result.title);
    } catch (error) {
      if (!isStale()) showError((error as AppError).message);
    } finally {
      if (pending.current === version) pending.current = null;
    }
  }, [showInfo, showError]);

  const close = useCallback(() => setChoice(null), []);
  const [picked, setPicked] = useState<number | null>(null);
  const choose = useCallback((noteId: number) => {
    setChoice(null);
    setPicked(noteId);
  }, []);
  // 대화상자가 초점을 링크로 돌려놓은 다음에 연다. 그래야 연 뒤의 초점이 상세 칸에 남는다.
  useEffect(() => {
    if (picked === null) return;
    const timer = setTimeout(() => {
      setPicked(null);
      latest.current.open(picked);
    }, 0);
    return () => clearTimeout(timer);
  }, [picked]);

  return { openLink, choice, choose, close };
}
