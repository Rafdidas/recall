import { useMutation, useQueryClient } from '@tanstack/react-query';
import { setFavorite } from './notes';
import type { AppError } from './types';
import { useToasts } from '../state/useToasts';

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
