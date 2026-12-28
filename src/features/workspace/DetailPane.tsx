// 선택한 메모의 원문과 열기 오류를 표시한다.
import { useCallback } from 'react';
import { useNote } from '../../api/queries';
import { openExternalUrl } from '../../api/app';
import type { AppError, ListRef, Note } from '../../api/types';
import type { DetailMode } from '../../state/useAppView';
import type { DraftControl } from '../../state/useDraft';
import { EmptyState } from '../../components/EmptyState';
import { QueryError } from '../../components/QueryError';
import { useToasts } from '../../state/useToasts';
import { SecretRevealProvider } from '../notes/SecretRevealProvider';
import { SecretCopyProvider } from '../notes/SecretCopyProvider';
import { NoteView } from '../notes/NoteView';
import { TrashNoteView } from '../trash/TrashNoteView';
import type { TrashControls } from '../trash/useTrashActions';
import { NoteEditor } from '../notes/NoteEditor';
import { Button } from '../../components/motion/button/base';

export function DetailPane({
  noteId,
  failure,
  onRetry,
  onSelectList,
  mode,
  draft,
  onNew,
  onEdit,
  onEditCategories,
  onTrash,
  trashControls,
  onOpenNoteLink,
  onOpenBacklink,
  onBack,
  onCancelEdit,
}: {
  noteId: number | null;
  failure: { id: number; error: AppError } | null;
  onRetry(id: number): void;
  onSelectList(list: ListRef): void;
  mode?: DetailMode;
  draft?: DraftControl;
  onNew?(): void;
  onEdit?(note: Note): void;
  onEditCategories?(note: Note): void;
  onTrash?(noteId: number): void;
  trashControls?: TrashControls;
  onOpenNoteLink?(target: string, fromId: number): void;
  onOpenBacklink?(id: number): void;
  /** 돌아갈 메모가 있을 때만 준다. */
  onBack?(): void;
  onCancelEdit?(): void;
}) {
  const query = useNote(noteId);
  const { showError } = useToasts();
  const openLink = useCallback((url: string) => {
    void openExternalUrl({ url }).catch((error: AppError) => showError(error.message));
  }, [showError]);
  const copyError = useCallback(() => showError('복사하지 못했습니다'), [showError]);
  // MarkdownView의 memo가 효과 있게 보고 있는 메모가 같으면 같은 함수를 넘긴다.
  const shownId = query.data?.id;
  const openNoteLink = useCallback((target: string) => {
    if (shownId !== undefined) onOpenNoteLink?.(target, shownId);
  }, [shownId, onOpenNoteLink]);
  if ((mode === 'edit' || mode === 'new') && draft?.draft) {
    return (
      <NoteEditor
        key={draft.draft.session}
        draft={draft.draft}
        isSaving={draft.isSaving}
        error={draft.error}
        confirming={draft.confirming}
        onChange={draft.change}
        onSave={() => void draft.save()}
        onCancel={onCancelEdit ?? (() => draft.cancel())}
        addSecret={draft.addSecret}
        getSecret={draft.getSecret}
      />
    );
  }
  if (failure)
    return failure.error.code === 'NOT_FOUND' ? (
      <EmptyState>{failure.error.message}</EmptyState>
    ) : (
      <QueryError
        message="메모를 불러오지 못했습니다"
        retryLabel="다시 시도"
        onRetry={() => onRetry(failure.id)}
      />
    );
  if (noteId === null) return <EmptyState><div className="flex flex-col items-center gap-2">
    <span>왼쪽 목록에서 메모를 고르세요</span>
    {onNew ? <Button variant="outline" size="sm" onClick={onNew}>새 메모</Button> : null}
  </div></EmptyState>;
  if (!query.data)
    return query.isError ? (
      <QueryError
        message="메모를 불러오지 못했습니다"
        retryLabel="다시 시도"
        onRetry={() => void query.refetch()}
      />
    ) : null;
  return <SecretCopyProvider><SecretRevealProvider key={JSON.stringify([query.data.id, query.data.body])}>{query.data.deletedAt !== null ? (
    <TrashNoteView note={query.data} onOpenLink={openLink} onCopyError={copyError} onOpenNoteLink={openNoteLink}
      onRestore={() => trashControls?.restore(query.data!.id, true)}
      onDelete={() => trashControls?.askDelete(query.data!.id, query.data!.title)} />
  ) : (
    <NoteView note={query.data} onSelectList={onSelectList} onOpenLink={openLink} onCopyError={copyError}
      onOpenNoteLink={openNoteLink} onOpenBacklink={onOpenBacklink} onBack={onBack}
      onEdit={onEdit ? () => onEdit(query.data!) : undefined}
      onEditCategories={onEditCategories ? () => onEditCategories(query.data!) : undefined}
      onTrash={onTrash ? () => onTrash(query.data!.id) : undefined} />
  )}</SecretRevealProvider></SecretCopyProvider>;
}
