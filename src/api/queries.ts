// 화면에서 쓰는 조회와 캐시 키를 정의한다.
import { useQuery } from '@tanstack/react-query';
import { getSidebar } from './categories';
import { getHome } from './search';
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
