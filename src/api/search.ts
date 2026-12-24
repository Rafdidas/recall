// 검색과 홈 명령을 호출한다.
import { call } from './client';
import type { Home, SearchResult } from './types';

export const searchNotes = (input: { query: string }) => call<SearchResult>('search_notes', input);

export const getHome = () => call<Home>('get_home');
