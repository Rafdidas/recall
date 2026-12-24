import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ActionSwapBlurText } from './motion/action-swap-blur';
import { ErrorBoundary } from './ErrorBoundary';

type Highlight = typeof import('../lib/highlighter').highlight;

export function CodeBlock({ code, language, onCopyError }: {
  code: string; language: string; onCopyError(): void;
}) {
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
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
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const tokens = useMemo(() => {
    try {
      return highlight?.(code, language) ?? null;
    } catch {
      return null;
    }
  }, [highlight, code, language]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      if (!mounted.current) return;
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    } catch {
      if (mounted.current) onCopyError();
    }
  }

  return (
    <div className="code-block">
      <div className="code-block-header">
        <span>{language}</span>
        <button type="button" aria-label={copied ? '복사됨' : '복사'} onClick={() => void copy()}>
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
