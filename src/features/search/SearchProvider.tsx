// 검색 상태를 검색창과 목록 칸에만 나눠 준다. 입력해도 사이드바와 상세는 다시 그리지 않는다.
import {
  createContext,
  useContext,
  useEffect,
  useImperativeHandle,
  useRef,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import { useSearch } from './useSearch';

/** 앱의 이동 동작이 검색에 시키는 일. */
export type SearchControl = {
  isSearching(): boolean;
  clear(): void;
  cancelEnter(): void;
  focus(): void;
};

type SearchValue = ReturnType<typeof useSearch> & { input: RefObject<HTMLInputElement | null> };

const SearchContext = createContext<SearchValue | null>(null);

export function useSearchContext() {
  const value = useContext(SearchContext);
  if (!value) throw new Error('SearchProvider 안에서 써야 합니다');
  return value;
}

export function SearchProvider({ control, blocked, onOpen, onSearchingChange, children }: {
  control: Ref<SearchControl>;
  blocked: boolean;
  onOpen(id: number): void;
  /** 검색이 시작되거나 끝날 때만 부른다. */
  onSearchingChange(searching: boolean): void;
  children: ReactNode;
}) {
  const search = useSearch({ blocked, onOpen });
  const input = useRef<HTMLInputElement>(null);
  const searching = search.query !== '';
  useEffect(() => onSearchingChange(searching), [searching, onSearchingChange]);
  useImperativeHandle(control, () => ({
    isSearching: () => searching,
    clear: search.clear,
    cancelEnter: search.cancelEnter,
    focus: () => {
      input.current?.focus();
      input.current?.select();
    },
  }));
  return <SearchContext.Provider value={{ ...search, input }}>{children}</SearchContext.Provider>;
}
