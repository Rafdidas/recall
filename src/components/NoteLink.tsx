// 본문의 메모 링크 하나를 상태에 맞는 모양으로 보여 주고, 누르면 받은 콜백을 부른다(DTL-1).
import { FileText } from 'lucide-react';
import type { NoteLinkSpan } from '../lib/noteLinkMark';

const segmenter = new Intl.Segmenter();

function tooltip({ state, title, label, count }: NoteLinkSpan) {
  if (state === 'missing') return '없는 메모입니다. 누르면 새로 만듭니다';
  if (state === 'trashed') return '휴지통에 있는 메모입니다';
  if (state === 'many') return `같은 제목의 메모 ${count}개`;
  return label === title ? undefined : title;
}

export function NoteLink({ link, onOpen }: { link: NoteLinkSpan; onOpen(target: string): void }) {
  // 이모지가 깨지지 않게 화면의 글자 단위로 첫 글자를 나눈다.
  const first = segmenter.segment(link.label)[Symbol.iterator]().next().value?.segment ?? '';
  return (
    // href가 있으면 가운데 클릭이나 끌기로 앱 창이 다른 주소로 갈 수 있다.
    <a
      role="link"
      tabIndex={0}
      className="note-link"
      data-state={link.state}
      title={tooltip(link)}
      aria-label={`${link.state === 'missing' ? '없는 메모' : '메모 링크'}, ${link.label}`}
      onClick={() => onOpen(link.target)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') onOpen(link.target);
      }}
    >
      <span className="note-link-head"><FileText size="1em" aria-hidden="true" />{first}</span>
      {link.label.slice(first.length)}
    </a>
  );
}
