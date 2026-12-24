// 오프라인에서도 동작하는 조회 클라이언트를 만든다.
import { QueryCache, QueryClient } from '@tanstack/react-query';
import { toastActions } from '../state/useToasts';

export function createQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (query.state.data !== undefined) toastActions.showError(error.message);
      },
    }),
    defaultOptions: {
      queries: { networkMode: 'always', retry: false, refetchOnWindowFocus: false },
      mutations: { networkMode: 'always', retry: false },
    },
  });
}
