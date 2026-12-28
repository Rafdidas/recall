import { createContext, isValidElement, memo, useContext, useMemo, type ReactNode } from 'react';
import Markdown, { type Components, type Options } from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import { markdownLinks } from '../lib/markdownLinks';
import { markdownText } from '../lib/markdownText';
import { markNoteLinks, type NoteLinkSpan } from '../lib/noteLinkMark';
import { remarkNoteLinkContexts, remarkNoteLinks } from '../lib/remarkNoteLinks';
import { remarkSecretMarks } from '../lib/remarkSecretMarks';
import { SecretChip } from './SecretChip';
import { CodeBlock } from './CodeBlock';
import { NoteLink } from './NoteLink';

const plugins = [remarkGfm, remarkBreaks, markdownLinks, markdownText, remarkSecretMarks];
const rehypeOptions = { footnoteLabel: '각주', footnoteLabelProperties: {} };
const keepUrl = (url: string) => url;
const noLinks: NoteLinkSpan[] = [];
const ignore = () => {};

// 링크 정보는 components를 새로 만들지 않고 넘긴다. 새로 만들면 코드 블록과 칩이 다시 만들어진다.
const NoteLinksContext = createContext<{ links: NoteLinkSpan[]; open(target: string): void }>({
  links: noLinks, open: ignore,
});

function MarkedNoteLink({ noteLink }: { noteLink?: number }) {
  const { links, open } = useContext(NoteLinksContext);
  const link = links[Number(noteLink) - 1];
  return link ? <NoteLink link={link} onOpen={open} /> : null;
}

export const MarkdownView = memo(function MarkdownView({
  body,
  onOpenLink,
  onCopyError,
  links = noLinks,
  onOpenNoteLink = ignore,
}: {
  body: string;
  onOpenLink(url: string): void;
  onCopyError(): void;
  /** Rust가 찾은 메모 링크. 무엇이 링크인지는 이것으로만 정한다. */
  links?: NoteLinkSpan[];
  onOpenNoteLink?(target: string): void;
}) {
  // 메모 링크가 없으면 본문과 플러그인이 지금과 같다.
  const source = useMemo(() => {
    const marked = markNoteLinks(body, links);
    if (marked === null) return { text: body, plugins };
    const originals = links.map((link) => body.slice(link.start, link.end));
    const withLinks: Options['remarkPlugins'] = [remarkGfm, remarkBreaks, remarkNoteLinkContexts, markdownLinks,
      markdownText, remarkSecretMarks, [remarkNoteLinks, { originals }]];
    return { text: marked, plugins: withLinks };
  }, [body, links]);
  const noteLinks = useMemo(() => ({ links, open: onOpenNoteLink }), [links, onOpenNoteLink]);
  const components = useMemo<Components>(() => ({
    'note-link': MarkedNoteLink,
    'secret-chip': ({ secretId }: { secretId?: number }) => <SecretChip id={Number(secretId)} />,
    // href가 있으면 가운데 클릭이나 끌기로 앱 창이 외부로 이동할 수 있다.
    a: ({ href, children, node }) => {
      const original = node?.properties?.['data-original-url'] ?? node?.properties?.dataOriginalUrl;
      const url = typeof original === 'string' ? original : href;
      if (!url || !/^https?:\/\//i.test(url)) return <>{children}</>;
      return (
        <a
          role="link"
          tabIndex={0}
          title={url}
          onClick={() => onOpenLink(url)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onOpenLink(url);
          }}
        >
          {children}
        </a>
      );
    },
    pre: ({ children }) => {
      if (!isValidElement<{ className?: string; children?: ReactNode }>(children)) {
        return <pre>{children}</pre>;
      }
      const language = children.props.className?.replace(/^language-/, '') ?? '';
      const code = String(children.props.children ?? '').replace(/\n$/, '');
      return <CodeBlock code={code} language={language} onCopyError={onCopyError} />;
    },
  } as Components), [onOpenLink, onCopyError]);
  return (
    <div className="markdown-body">
      <NoteLinksContext.Provider value={noteLinks}>
        <Markdown remarkPlugins={source.plugins} urlTransform={keepUrl}
          remarkRehypeOptions={rehypeOptions} components={components}>
          {source.text}
        </Markdown>
      </NoteLinksContext.Provider>
    </div>
  );
});
