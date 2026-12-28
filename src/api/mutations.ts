// 변경 명령과 그 뒤에 다시 불러올 조회를 정의한다.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getNote, removeNoteFromCategory, setFavorite, setNoteCategories } from './notes';
import type { AppError } from './types';
import { useToasts } from '../state/useToasts';
import { createCategory, renameCategory, moveCategory, deleteCategory } from './categories';

// 삭제 뒤 무효화는 화면을 먼저 옮겨야 해서 호출한 쪽이 한다(11 · 11.10).
export function useCategoryMutations() {
  const client = useQueryClient();
  const invalidate = () => {
    for (const key of ['sidebar', 'note']) void client.invalidateQueries({ queryKey: [key] });
  };
  return {
    create: useMutation({ mutationFn: createCategory, onSuccess: invalidate }),
    rename: useMutation({ mutationFn: renameCategory, onSuccess: invalidate }),
    move: useMutation({ mutationFn: moveCategory, onSuccess: invalidate }),
    remove: useMutation({ mutationFn: deleteCategory }),
  };
}

export function useSetFavorite() {
  const client = useQueryClient();
  const { showError } = useToasts();
  function invalidate(id: number) {
    for (const key of [['home'], ['notes'], ['note', id], ['search']]) {
      void client.invalidateQueries({ queryKey: key });
    }
  }
  return useMutation({
    mutationFn: (input: { id: number; favorite: boolean }) => setFavorite(input),
    onSuccess: (_result, input) => invalidate(input.id),
    onError: (error: AppError, input) => {
      if (error.code === 'NOT_FOUND' || error.code === 'NOTE_IN_TRASH') invalidate(input.id);
      showError(error.message);
    },
  });
}

// 메모나 분류가 그 사이 지워지거나 옮겨진 경우다. 화면을 새 상태로 맞춰야 한다.
export function isStaleNoteError(error: AppError) {
  return error.code === 'NOT_FOUND' || error.code === 'NOTE_IN_TRASH';
}

// NOT_FOUND는 메모와 분류 어느 쪽일 수도 있어, 메모를 다시 읽어 지워졌는지 확인한다.
export async function isNoteGone(id: number) {
  try {
    await getNote({ id, recordView: false });
    return false;
  } catch (error) {
    return (error as AppError).code === 'NOT_FOUND';
  }
}

function useInvalidateNoteLinks() {
  const client = useQueryClient();
  return (noteId: number) => {
    for (const key of [['sidebar'], ['notes'], ['note', noteId]]) {
      void client.invalidateQueries({ queryKey: key });
    }
  };
}

// 오류 때 다시 불러오는 것까지 하고, 알림과 창 닫기는 호출한 쪽이 정한다.
export function useSetNoteCategories() {
  const client = useQueryClient();
  const invalidate = useInvalidateNoteLinks();
  return useMutation({
    mutationFn: setNoteCategories,
    onSuccess: (note) => {
      client.setQueryData(['note', note.id], note);
      invalidate(note.id);
    },
    onError: (error: AppError, input) => {
      if (isStaleNoteError(error)) invalidate(input.noteId);
    },
  });
}

// 돌려주는 값이 true면 그 메모를 목록의 상세에서 치워야 한다.
export function useRemoveFromCategory() {
  const invalidate = useInvalidateNoteLinks();
  const { showError } = useToasts();
  const mutation = useMutation({ mutationFn: removeNoteFromCategory });
  return async (noteId: number, categoryId: number) => {
    try {
      await mutation.mutateAsync({ noteId, categoryId });
      invalidate(noteId);
      return true;
    } catch (caught) {
      const error = caught as AppError;
      showError(error.message);
      if (!isStaleNoteError(error)) return false;
      invalidate(noteId);
      return error.code === 'NOT_FOUND' && (await isNoteGone(noteId));
    }
  };
}

// 휴지통 이동과 복원 뒤에 다시 부를 조회다(08 · 8.7).
export function useInvalidateMoved() {
  const client = useQueryClient();
  return () => {
    // 다른 메모의 링크 상태와 가리키는 메모도 달라지므로 메모 전체를 다시 읽게 한다.
    for (const key of [['sidebar'], ['home'], ['notes'], ['note'], ['backlinks'], ['search']]) {
      void client.invalidateQueries({ queryKey: key });
    }
  };
}
