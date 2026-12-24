// 열린 분류 대화상자 하나와 그 명령, 명령 뒤의 화면 정리를 관리한다.
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { previewCategoryDeletion } from '../../api/categories';
import { isNoteGone, isStaleNoteError, useCategoryMutations, useSetNoteCategories } from '../../api/mutations';
import type { AppError, CategoryDeletionPreview, CategoryNode, Note } from '../../api/types';
import { categoryPath, descendantIds } from '../../lib/categoryTree';
import type { AppView } from '../../state/useAppView';
import type { DraftControl } from '../../state/useDraft';
import { useToasts } from '../../state/useToasts';
import type { DeleteMode } from './CategoryDeleteDialog';

export type CategoryDialog =
  | { kind: 'create'; parentId: number | null }
  | { kind: 'rename'; id: number }
  | { kind: 'move'; id: number }
  | { kind: 'assign'; noteId: number; categoryIds: number[] }
  | { kind: 'delete'; id: number; preview: CategoryDeletionPreview };

export function useCategoryDialogs({
  categories,
  view,
  draft,
  expand,
  onNoteGone,
}: {
  categories: CategoryNode[];
  view: AppView;
  draft: DraftControl;
  /** 해당 분류와 그 상위를 펼친다. */
  expand(categoryId: number): void;
  /** 분류를 편집하려던 메모가 이미 지워졌다. */
  onNoteGone(noteId: number): void;
}) {
  const client = useQueryClient();
  const mutations = useCategoryMutations();
  const setCategories = useSetNoteCategories();
  const { showError } = useToasts();
  const [dialog, setDialog] = useState<CategoryDialog | null>(null);
  const running = useRef(false);
  // 늦게 도착한 삭제 미리보기를 버리기 위한 요청 번호다.
  const request = useRef(0);
  // 명령을 기다리는 동안 화면 상태가 바뀔 수 있어 가장 최근 값을 읽는다.
  const latest = useRef({ categories, view, draft });
  latest.current = { categories, view, draft };

  function open(next: CategoryDialog) {
    if (running.current || latest.current.draft.getStatus().confirming) return;
    request.current++;
    setDialog(next);
  }

  function close() {
    request.current++;
    setDialog(null);
  }

  function fail(error: AppError) {
    if (error.code !== 'NOT_FOUND') {
      showError(error.message);
      return;
    }
    close();
    showError('이미 삭제된 분류입니다');
    void client.invalidateQueries({ queryKey: ['sidebar'] });
  }

  async function openDelete(id: number) {
    if (running.current) return;
    const sequence = ++request.current;
    try {
      const preview = await previewCategoryDeletion({ id });
      if (request.current !== sequence || latest.current.draft.getStatus().confirming) return;
      setDialog({ kind: 'delete', id, preview });
    } catch (error) {
      if (request.current === sequence) fail(error as AppError);
    }
  }

  // 실패는 그대로 던져서 대화상자가 입력값을 유지한 채 표시하게 한다.
  async function run<T>(command: () => Promise<T>) {
    running.current = true;
    try {
      return await command();
    } finally {
      running.current = false;
    }
  }

  async function create(parentId: number | null, name: string) {
    await run(() => mutations.create.mutateAsync({ name, parentId }));
    if (parentId !== null) expand(parentId);
    close();
  }

  async function rename(id: number, name: string) {
    await run(() => mutations.rename.mutateAsync({ id, name }));
    close();
  }

  async function move(id: number, newParentId: number | null) {
    await run(() => mutations.move.mutateAsync({ id, newParentId }));
    if (newParentId !== null) expand(newParentId);
    close();
  }

  async function remove(id: number, mode: DeleteMode) {
    const deleted =
      mode === 'withDescendants' ? descendantIds(latest.current.categories, id) : [id];
    await run(async () => {
      await mutations.remove.mutateAsync({ id, mode });
      const { view, draft } = latest.current;
      if (view.list.kind === 'category' && deleted.includes(view.list.categoryId)) {
        const status = draft.getStatus();
        // 쓰던 글이 있으면 상세를 그대로 두고 목록만 홈으로 옮긴다(06 · M-7).
        const keepDetail = status.isDirty || status.isSaving;
        if (!keepDetail) draft.guard(() => {});
        view.leaveDeletedCategory(keepDetail);
      }
      // 지워진 분류의 목록은 다시 부르면 NOT_FOUND가 되므로 캐시에서 없앤다.
      for (const categoryId of deleted) {
        client.removeQueries({ queryKey: ['notes', { kind: 'category', categoryId }] });
      }
      void client.invalidateQueries({ queryKey: ['notes'] });
      void client.invalidateQueries({ queryKey: ['note'] });
      // 지워진 행이 사라진 뒤에 닫아야 초점이 남은 항목으로 간다.
      await client.invalidateQueries({ queryKey: ['sidebar'] });
    });
    close();
  }

  async function assign(noteId: number, categoryIds: number[]) {
    try {
      await run(() => setCategories.mutateAsync({ noteId, categoryIds }));
      close();
    } catch (caught) {
      const error = caught as AppError;
      showError(error.message);
      // 그 밖의 오류는 창과 체크 상태를 그대로 둔다.
      if (!isStaleNoteError(error)) return;
      close();
      if (error.code === 'NOT_FOUND' && (await isNoteGone(noteId))) onNoteGone(noteId);
    }
  }

  // 명령 중에는 창을 닫는 동작이 대화상자를 치우지 못한다.
  const isRunning = () => running.current;

  // 대상 분류의 상위 경로. DLG-9의 「상위: …」에 쓴다.
  const parentPath =
    dialog?.kind === 'create' && dialog.parentId !== null
      ? (categoryPath(categories, dialog.parentId)?.map((node) => node.name) ?? [])
      : [];
  const target =
    dialog && 'id' in dialog ? (categoryPath(categories, dialog.id)?.at(-1) ?? null) : null;

  return {
    dialog,
    target,
    parentPath,
    categories,
    openCreate: (parentId: number | null) => open({ kind: 'create', parentId }),
    openRename: (id: number) => open({ kind: 'rename', id }),
    openMove: (id: number) => open({ kind: 'move', id }),
    openDelete,
    openAssign: (note: Note) =>
      open({ kind: 'assign', noteId: note.id, categoryIds: note.categories.map((category) => category.id) }),
    assign,
    close,
    fail,
    create,
    rename,
    move,
    remove,
    isRunning,
  };
}

export type CategoryDialogControl = ReturnType<typeof useCategoryDialogs>;
