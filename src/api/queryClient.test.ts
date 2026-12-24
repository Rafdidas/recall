import { expect, it } from 'vitest';
import { createQueryClient } from './queryClient';
import { useToasts } from '../state/useToasts';
import { renderHook } from '@testing-library/react';
import { dismissToast, useToastList } from '../state/useToasts';

// 13.5: 첫 조회 실패에는 알리지 않고 기존 자료의 재조회 실패만 알린다.
it('재조회 실패만 알린다', async () => {
  const client = createQueryClient();
  const list = renderHook(useToastList);
  const error = { code: 'INTERNAL', message: '조회 실패', field: null };
  await expect(client.fetchQuery({ queryKey: ['first'], queryFn: () => Promise.reject(error) })).rejects.toEqual(error);
  expect(list.result.current).toHaveLength(0);
  client.setQueryData(['existing'], '기존 내용');
  await expect(client.fetchQuery({ queryKey: ['existing'], queryFn: () => Promise.reject(error) })).rejects.toEqual(error);
  expect(client.getQueryData(['existing'])).toBe('기존 내용');
  expect(list.result.current[0]?.message).toBe('조회 실패');
  dismissToast(list.result.current[0].id);
  list.unmount();
  expect(useToasts().showError).toBe(useToasts().showError);
});
