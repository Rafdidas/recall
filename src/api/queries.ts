// 화면에서 쓰는 조회와 캐시 키를 정의한다.
import { useQuery } from '@tanstack/react-query';
import { getSidebar } from './categories';
import { getHome, searchNotes } from './search';
import { getNote, listNotes } from './notes';
import type { ListRef } from './types';

export const useSidebar = () => useQuery({ queryKey: ['sidebar'], queryFn: getSidebar });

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

// 결과에 검색어를 함께 담는다. 다음 결과를 기다리며 앞 결과를 보여 줄 때 머리글에 쓴다.
export const useSearchNotes = (query: string) =>
  useQuery({
    queryKey: ['search', query],
    queryFn: async () => ({ query, ...(await searchNotes({ query })) }),
    enabled: query !== '',
  });
