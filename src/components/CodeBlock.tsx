import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ActionSwapBlurText } from './motion/action-swap-blur';
import { ErrorBoundary } from './ErrorBoundary';
import { useCopy } from './useCopy';

type Highlight = typeof import('../lib/highlighter').highlight;

export function CodeBlock({ code, language, onCopyError }: {
  code: string; language: string; onCopyError(): void;
}) {
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  const { copied, copy } = useCopy(code, onCopyError);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    void import('../lib/highlighter')
      .then((module) => {
        if (mounted.current) setHighlight(() => module.highlight);
      })
      .catch(() => {});
    return () => {
      mounted.current = false;
    };
  }, []);

  const tokens = useMemo(() => {
    try {
      return highlight?.(code, language) ?? null;
    } catch {
      return null;
    }
  }, [highlight, code, language]);

  return (
    <div className="code-block">
      <div className="code-block-header">
        <span>{language}</span>
        <button type="button" aria-label={copied ? '복사됨' : '복사'} onClick={copy}>
          <ActionSwapBlurText value={copied ? 'copied' : 'copy'}>
            {copied ? '복사됨' : '복사'}
          </ActionSwapBlurText>
        </button>
      </div>
      <pre><code>
        <ErrorBoundary resetKey={code + language} message="" retryLabel="" fallback={code}>
          {tokens ? tokens.map((line, lineIndex) => (
            <span key={lineIndex}>
              {line.map((token, index) => (
                <span key={index} style={token.htmlStyle as CSSProperties}>{token.content}</span>
              ))}
              {lineIndex < tokens.length - 1 ? '\n' : null}
            </span>
          )) : code}
        </ErrorBoundary>
      </code></pre>
    </div>
  );
}
