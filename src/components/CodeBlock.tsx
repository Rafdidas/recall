import { useContext, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ActionSwapBlurText } from './motion/action-swap-blur';
import { ErrorBoundary } from './ErrorBoundary';
import { countSecretMarks, hasSavedSecret, maskSecretMarks, splitSecretMarks } from '../lib/secretMark';
import { SecretChip, SecretCopyContext } from './SecretChip';
import { useCopy } from './useCopy';

type Highlight = typeof import('../lib/highlighter').highlight;

export function CodeBlock({ code, language, onCopyError }: {
  code: string; language: string; onCopyError(): void;
}) {
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  const copySecrets = useContext(SecretCopyContext);
  const secret = hasSavedSecret(code);
  const { copied, copy } = useCopy(code, secret ? () => {} : onCopyError, secret ? (text) => copySecrets(text, 'code') : undefined);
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

  const renderParts = (text: string) => splitSecretMarks(text).map((part, index) =>
    part.kind === 'saved' ? <SecretChip key={index} id={part.id!} /> : part.kind === 'temp' ? '••••••••' : part.value);
  const hasMarks = countSecretMarks(code) > 0;
  const expected = hasMarks ? countSecretMarks(code) : 0;
  const actual = hasMarks ? tokens?.flat().reduce((count, token) => count + countSecretMarks(token.content), 0) : 0;
  const safeTokens = actual === expected ? tokens : null;
  return (
    <div className="code-block">
      <div className="code-block-header">
        <span>{maskSecretMarks(language)}</span>
        <button type="button" aria-label={copied ? '복사됨' : '복사'} onClick={copy}>
          <ActionSwapBlurText value={copied ? 'copied' : 'copy'}>
            {copied ? '복사됨' : '복사'}
          </ActionSwapBlurText>
        </button>
      </div>
      <pre><code>
        <ErrorBoundary resetKey={code + language} message="" retryLabel="" fallback={maskSecretMarks(code)}>
          {safeTokens ? safeTokens.map((line, lineIndex) => (
            <span key={lineIndex}>
              {line.map((token, index) => (
                <span key={index} style={token.htmlStyle as CSSProperties}>{hasMarks ? renderParts(token.content) : token.content}</span>
              ))}
              {lineIndex < safeTokens.length - 1 ? '\n' : null}
            </span>
          )) : hasMarks ? renderParts(code) : code}
        </ErrorBoundary>
      </code></pre>
    </div>
  );
}
