import type { RefObject } from 'react';
import type { MarkdownEditorHandle } from './MarkdownEditor';
import { Button } from './motion/button/base';
import { Tooltip } from './motion/tooltip';
import { FOCUS_RING } from './focusRing';
import { codeBlock, heading2, heading3, link } from '../lib/editorCommands';

type Props = { readOnly: boolean; editorRef: RefObject<MarkdownEditorHandle | null> };
const commands = [
  { label: 'H2', description: '소제목 2', command: heading2 },
  { label: 'H3', description: '소제목 3', command: heading3 },
  { label: '코드 블록', description: '코드 블록', command: codeBlock },
  { label: '링크', description: '링크', command: link },
];

export function EditorToolbar({ readOnly, editorRef }: Props) {
  return <div role="toolbar" aria-label="본문 서식" className="flex gap-1">
    {commands.map(({ label, description, command }) => (
      <Tooltip key={label} content={description}>
        <Button variant="outline" size="sm" className={FOCUS_RING} disabled={readOnly}
          onMouseDown={(event) => event.preventDefault()} onClick={() => {
            const view = editorRef.current?.view;
            if (view) { command(view); view.focus(); }
          }}>{label}</Button>
      </Tooltip>
    ))}
  </div>;
}
