// 편집기의 잠긴 값 하나를 읽고, 복사하고, 잠시 보여 준다.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import type { Text } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { copyWithSecrets, revealSecret } from '../../api/secrets';
import type { AppError } from '../../api/types';
import type { MarkdownEditorHandle } from '../../components/MarkdownEditor';
import { setRevealed, type SecretRange } from '../../lib/secretEditor';
import { useToasts } from '../../state/useToasts';
import { useVault } from '../vault/VaultProvider';

// 메뉴를 연 순간의 편집기와 문서를 함께 기억한다.
export type SecretTarget = SecretRange & { view: EditorView; doc: Text };

const UNKNOWN = '붙여 넣은 잠긴 값을 찾을 수 없습니다. 지우고 다시 입력해 주세요';

export function useEditorSecretValue({ editor, isSaving, getSecret }: {
  editor: RefObject<MarkdownEditorHandle | null>;
  isSaving: boolean;
  getSecret(id: number): string | undefined;
}) {
  const { run } = useVault();
  const { showInfo, showError } = useToasts();
  // 요청 번호. 번호가 바뀐 뒤에 온 값은 버린다.
  const request = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const copying = useRef(false);

  function hide() {
    request.current += 1;
    clearTimeout(timer.current);
    editor.current?.view.dispatch({ effects: setRevealed.of(null) });
  }

  // 저장을 시작하면 가린다.
  useLayoutEffect(() => {
    if (isSaving) hide();
  }, [isSaving]);
  useEffect(() => () => {
    request.current += 1;
    clearTimeout(timer.current);
  }, []);

  // 아직 저장하지 않은 값은 화면이 가진 것을 쓴다. 취소하면 null이다.
  async function read(target: SecretTarget): Promise<string | null> {
    if (target.kind === 'temp') {
      const value = getSecret(target.id);
      if (value === undefined) showError(UNKNOWN);
      return value ?? null;
    }
    const result = await run(() => revealSecret({ id: target.id }));
    return result.status === 'cancelled' ? null : result.value.value;
  }

  async function show(target: SecretTarget) {
    hide();
    const current = request.current;
    const { view, doc, from } = target;
    try {
      const value = await read(target);
      if (value === null) return;
      // 기다리는 동안 달라진 것이 있으면 늦게 온 값을 버린다.
      if (current !== request.current || editor.current?.view !== view ||
        view.state.doc !== doc || view.state.readOnly) return;
      view.dispatch({ effects: setRevealed.of({ from, value }) });
      timer.current = setTimeout(hide, 30_000);
    } catch (error) {
      if (current === request.current) showError((error as AppError).message);
    }
  }

  async function copy(target: SecretTarget) {
    if (copying.current) return;
    const newSecrets: { tempId: number; value: string }[] = [];
    if (target.kind === 'temp') {
      const value = getSecret(target.id);
      if (value === undefined) { showError(UNKNOWN); return; }
      newSecrets.push({ tempId: target.id, value });
    }
    copying.current = true;
    try {
      const result = await run(() => copyWithSecrets({ text: target.mark, newSecrets }));
      if (result.status === 'done') showInfo('비밀번호를 복사했습니다. 30초 뒤 지워집니다');
    } catch (error) {
      showError((error as AppError).message);
    } finally {
      copying.current = false;
    }
  }

  return { read, show, hide, copy };
}
