import type { RefObject } from 'react';
import { Code, Link, Lock } from 'lucide-react';
import type { MarkdownEditorHandle } from './MarkdownEditor';
import { Button } from './motion/button/base';
import { Tooltip } from './motion/tooltip';
import { FOCUS_RING } from './focusRing';
import { codeBlock, heading2, heading3, link } from '../lib/editorCommands';

type Props = { readOnly: boolean; editorRef: RefObject<MarkdownEditorHandle | null>; canLock: boolean; onLock(): void };
const commands = [
  { label: 'H2', description: '소제목 2', command: heading2 },
  { label: 'H3', description: '소제목 3', command: heading3 },
  { label: '코드 블록', description: '코드 블록', command: codeBlock, Icon: Code },
  { label: '링크', description: '웹 링크 (메모는 [[ 를 입력)', command: link, Icon: Link },
];
// 도구 줄 버튼은 좁은 창에서도 줄바꿈되거나 눌려 줄어들지 않는다.
const BUTTON_CLASS = `${FOCUS_RING} shrink-0 whitespace-nowrap`;

export function EditorToolbar({ readOnly, editorRef, canLock, onLock }: Props) {
  return <div role="toolbar" aria-label="본문 서식" className="flex gap-1">
    {commands.map(({ label, description, command, Icon }) => (
      <Tooltip key={label} content={description}>
        <Button variant="outline" size="sm" className={BUTTON_CLASS} disabled={readOnly}
          aria-label={label} onMouseDown={(event) => event.preventDefault()} onClick={() => {
            const view = editorRef.current?.view;
            if (view) { command(view); view.focus(); }
          }}>
          {/* 아이콘이 있는 버튼은 둘 다 그리고, 도구 줄 너비(440px)에 따라 CSS로 하나만 보인다. */}
          {Icon ? <>
            <Icon size={16} className="@min-[440px]:hidden" />
            <span className="hidden @min-[440px]:inline">{label}</span>
          </> : label}
        </Button>
      </Tooltip>
    ))}
    <Tooltip content="비밀번호 잠그기 (Ctrl+Shift+L)">
      <Button variant="outline" size="sm" className={BUTTON_CLASS} disabled={readOnly || !canLock}
        aria-label="비밀번호 잠그기" onMouseDown={(event) => event.preventDefault()} onClick={onLock}>
        <Lock size={16} />
      </Button>
    </Tooltip>
  </div>;
}
