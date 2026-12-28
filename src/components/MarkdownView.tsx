import { isValidElement, memo, useMemo, type ReactNode } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import { markdownLinks } from '../lib/markdownLinks';
import { markdownText } from '../lib/markdownText';
import { remarkSecretMarks } from '../lib/remarkSecretMarks';
import { SecretChip } from './SecretChip';
import { CodeBlock } from './CodeBlock';

const plugins = [remarkGfm, remarkBreaks, markdownLinks, markdownText, remarkSecretMarks];
const rehypeOptions = { footnoteLabel: '각주', footnoteLabelProperties: {} };
const keepUrl = (url: string) => url;

export const MarkdownView = memo(function MarkdownView({
  body,
  onOpenLink,
  onCopyError,
}: { body: string; onOpenLink(url: string): void; onCopyError(): void }) {
  const components = useMemo<Components>(() => ({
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
      <Markdown remarkPlugins={plugins} urlTransform={keepUrl}
        remarkRehypeOptions={rehypeOptions} components={components}>
        {body}
      </Markdown>
    </div>
  );
});
