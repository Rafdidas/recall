// 화면에서 쓰는 조회와 캐시 키를 정의한다.
import { useQuery } from '@tanstack/react-query';
import { getSidebar } from './categories';
import { getHome, searchNotes } from './search';
import { getAppInfo } from './app';
import { getVaultStatus } from './vault';
import { getNote, listBacklinks, listNotes } from './notes';
import type { ListRef } from './types';

export const useSidebar = () => useQuery({ queryKey: ['sidebar'], queryFn: getSidebar });

// 설정 창에서만 읽는다.
export const useAppInfo = () => useQuery({ queryKey: ['appInfo'], queryFn: getAppInfo });

// 설정 창에서만 읽는다. 남겨 두지 않아 열 때마다 새로 읽는다.
export const useVaultStatus = () =>
  useQuery({ queryKey: ['vaultStatus'], queryFn: getVaultStatus, gcTime: 0, refetchOnMount: 'always' });

export const useHome = () => useQuery({ queryKey: ['home'], queryFn: getHome });

export const useNotes = (list: ListRef) =>
  useQuery({
    queryKey: ['notes', list],
    queryFn: () => listNotes({ list }),
    enabled: list.kind !== 'home',
  });

export const useNote = (id: number | null) =>
  useQuery({
    queryKey: ['note', id],
    queryFn: () => getNote({ id: id!, recordView: false }),
    enabled: id !== null,
  });

export const useBacklinks = (id: number) =>
  useQuery({ queryKey: ['backlinks', id], queryFn: () => listBacklinks({ id }) });

// 결과에 검색어를 함께 담는다. 다음 결과를 기다리며 앞 결과를 보여 줄 때 머리글에 쓴다.
export const useSearchNotes = (query: string) =>
  useQuery({
    queryKey: ['search', query],
    queryFn: async () => ({ query, ...(await searchNotes({ query })) }),
    enabled: query !== '',
  });
