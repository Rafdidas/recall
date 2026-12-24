// 상단바의 검색창이다. Esc, ↑↓, Enter를 처리한다(06 · 6.6).
import type { KeyboardEvent } from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '../../components/motion/input';
import { Tooltip } from '../../components/motion/tooltip';
import { useSearchContext } from './SearchProvider';
import { isDismissKey } from './searchKeys';

export function SearchBox() {
  const search = useSearchContext();

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    // 한글 조합 중의 키는 입력기의 것이다. keyCode 229는 조합 중 Enter를 알리는 브라우저가 있어서 본다.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (isDismissKey(event)) {
      search.clear();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      // 글자 사이의 커서가 움직이지 않게 한다.
      event.preventDefault();
      search.move(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (!event.repeat) search.enter();
    }
  }

  return (
    <Input
      ref={search.input}
      label="메모 검색"
      placeholder="메모 검색"
      autoComplete="off"
      spellCheck={false}
      value={search.text}
      onChange={search.setText}
      onKeyDown={keyDown}
      onBlur={search.unpick}
      leftIcon={<Search aria-hidden="true" />}
      rightIcon={search.text ? (
        <Tooltip content="검색어 지우기 (Esc)">
          <button
            type="button"
            aria-label="검색어 지우기"
            onClick={() => {
              search.input.current?.focus();
              search.clear();
            }}
            className="rounded-full focus-visible:outline-2 focus-visible:outline-accent"
          >
            <X aria-hidden="true" />
          </button>
        </Tooltip>
      ) : (
        <kbd className="pr-3 text-xs font-normal">Ctrl+K</kbd>
      )}
      className="w-[480px] shrink-0"
      classNames={{
        label: 'sr-only',
        field: 'h-8',
        input: 'pr-16 text-sm font-normal',
        rightIcon: '[&_button]:size-8',
      }}
    />
  );
}
