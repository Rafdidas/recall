import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { searchTitles } from '../../api/notes';
import { EditorToolbar } from '../../components/EditorToolbar';
import { MarkdownEditor, type MarkdownEditorHandle } from '../../components/MarkdownEditor';
import { Button } from '../../components/motion/button/base';
import { Input } from '../../components/motion/input';
import { FOCUS_RING } from '../../components/focusRing';
import type { Draft } from '../../state/useDraft';
import { useToasts } from '../../state/useToasts';
import { EditorContextMenu } from './EditorContextMenu';
import { useLockSelection } from './useLockSelection';

type Props = {
  draft: Draft;
  isSaving: boolean;
  confirming?: boolean;
  error: { field: 'title' | 'body'; message: string } | null;
  onChange(patch: { title?: string; body?: string }): void;
  onSave(): void;
  onCancel(): void;
  addSecret(value: string): number | null;
  getSecret(id: number): string | undefined;
};

export function NoteEditor({ draft, isSaving, confirming, error, onChange, onSave, onCancel, addSecret, getSecret }: Props) {
  const title = useRef<HTMLInputElement>(null);
  const editor = useRef<MarkdownEditorHandle>(null);
  const [hasSelection, setHasSelection] = useState(false);
  const lock = useLockSelection({ editor, addSecret });
  const { showError } = useToasts();
  const bodyError = useRef<HTMLParagraphElement>(null);
  const lastFocus = useRef<'title' | 'body'>('body');
  const wasSaving = useRef(false);
  // 새 메모라도 제목이 채워져 있으면 본문부터 쓴다. 처음 열 때의 값만 본다.
  const [startsInBody] = useState(() => draft.noteId !== null || draft.title !== '');
  useLayoutEffect(() => {
    if (confirming) lastFocus.current = 'body';
  }, [confirming]);
  useLayoutEffect(() => {
    if (wasSaving.current && !isSaving) {
      if (error?.field === 'title' || lastFocus.current === 'title') title.current?.focus();
      else editor.current?.view.focus();
    }
    wasSaving.current = isSaving;
  }, [isSaving, error]);
  useEffect(() => {
    if (!startsInBody) title.current?.focus();
  }, [startsInBody]);
  useEffect(() => {
    if (error?.field === 'title') title.current?.focus();
  }, [error]);
  useEffect(() => {
    if (error?.field === 'body') bodyError.current?.scrollIntoView({ block: 'center' });
  }, [error]);
  return (
    <article
      className="max-w-[760px] px-6 pb-6"
      onFocusCapture={(event) => {
        if (isSaving || confirming) return;
        if (event.target === title.current) lastFocus.current = 'title';
        else if (event.target === editor.current?.view.contentDOM) lastFocus.current = 'body';
      }}
    >
      {/* 도구 줄의 너비를 기준(@container)으로 버튼 모양을 정한다. */}
      <div className="@container sticky top-0 z-20 flex h-12 items-center justify-between gap-2 bg-background">
        <EditorToolbar editorRef={editor} readOnly={isSaving} canLock={hasSelection} onLock={() => void lock()} />
        <div className="flex gap-2">
          <Button size="sm" variant="outline" className={`${FOCUS_RING} shrink-0 whitespace-nowrap`} disabled={isSaving} onClick={onCancel}>
            취소
          </Button>
          <Button size="sm" className={`${FOCUS_RING} shrink-0 whitespace-nowrap`} disabled={isSaving} onClick={onSave}>
            저장 <span className="sr-only @min-[440px]:not-sr-only">Ctrl+S</span>
          </Button>
        </div>
      </div>
      <Input
        ref={title}
        aria-label="제목"
        placeholder="제목"
        value={draft.title}
        readOnly={isSaving}
        classNames={{ input: 'text-[22px]' }}
        error={error?.field === 'title' ? error.message : undefined}
        reserveErrorLine
        onChange={(value) => onChange({ title: value })}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            editor.current?.view.focus();
          }
        }}
      />
      <hr className="my-4 border-border-strong" />
      <EditorContextMenu editor={editor} onLock={() => void lock()} isSaving={isSaving}
        confirming={confirming ?? false} addSecret={addSecret} getSecret={getSecret}>
        <MarkdownEditor
          ref={editor}
          initialValue={draft.body}
          readOnly={isSaving}
          autoFocus={startsInBody}
          onChange={(body) => onChange({ body })}
          hasSecretValue={(id) => getSecret(id) !== undefined}
          onUnknownSecret={() => showError('붙여 넣은 잠긴 값을 찾을 수 없습니다. 지우고 다시 입력해 주세요')}
          onLock={() => void lock()}
          onSelectionChange={setHasSelection}
          searchTitles={(query) => searchTitles({ query, excludeId: draft.noteId })}
        />
      </EditorContextMenu>
      {error?.field === 'body' ? (
        <p ref={bodyError} role="alert" className="text-sm text-destructive">
          {error.message}
        </p>
      ) : null}
    </article>
  );
}
