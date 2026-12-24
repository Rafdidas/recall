// 검색어 주변 본문 한 줄을 그린다. 본문은 글자 그대로만 넣는다(HTML로 해석하지 않는다).
import type { Snippet } from '../../api/types';

// 앞부분은 최대 40자라 그대로 두면 320px 칸에서 강조한 글자가 말줄임 뒤로 밀린다.
const BEFORE_CHARS = 10;

export function SnippetLine({ snippet }: { snippet: Snippet }) {
  // 일치 위치를 찾지 못한 경우 before는 본문 앞부분이라 뒤에서 자르면 안 된다(13 · X-5).
  if (snippet.match === '') return <>{snippet.before}</>;
  // 글자 단위로 잘라야 이모지가 반으로 쪼개지지 않는다.
  const before = Array.from(snippet.before);
  return (
    <>
      {before.length > BEFORE_CHARS ? `…${before.slice(-BEFORE_CHARS).join('')}` : snippet.before}
      <mark className="bg-accent text-accent-foreground">{snippet.match}</mark>
      {snippet.after}
    </>
  );
}
