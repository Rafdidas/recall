import { useEffect, useRef, useState } from 'react';
import { EditorView, basicSetup } from 'codemirror';
import { markdown } from '@codemirror/lang-markdown';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { createHighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import bash from 'shiki/langs/bash.mjs';
import java from 'shiki/langs/java.mjs';
import githubLight from 'shiki/themes/github-light.mjs';
import { motion } from 'motion/react';
import { Button } from '@/components/motion/button/base';

type Token = { content: string; color?: string };
const samples = { bash: 'echo "안녕하세요"\npwd', java: 'class Example { int value = 42; }' } as const;

export function CspProbe({ violations, listeners }: { violations: string[]; listeners: Set<() => void> }) {
  const editor = useRef<HTMLDivElement>(null);
  const [tokens, setTokens] = useState<Record<string, Token[][]>>({});
  const [moved, setMoved] = useState(false);
  const [, refresh] = useState(0);

  useEffect(() => {
    const listener = () => refresh(value => value + 1);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, [listeners]);
  useEffect(() => {
    if (!editor.current) return;
    const view = new EditorView({ parent: editor.current, doc: '## 예시 메모\n\n```bash\necho "안녕하세요"\n```', extensions: [basicSetup, markdown()] });
    return () => view.destroy();
  }, []);
  useEffect(() => {
    let active = true;
    void createHighlighterCore({ themes: [githubLight], langs: [bash, java], engine: createJavaScriptRegexEngine() }).then(highlighter => {
      if (active) setTokens(Object.fromEntries(Object.entries(samples).map(([lang, code]) => [lang, highlighter.codeToTokens(code, { lang, theme: 'github-light' }).tokens])));
    });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let stop: (() => void) | undefined;
    let active = true;
    void getCurrentWindow().onCloseRequested(() => {}).then(unlisten => { if (active) stop = unlisten; else unlisten(); });
    return () => { active = false; stop?.(); };
  }, []);

  return <main className="mx-auto max-w-4xl space-y-5 p-8">
    <h1 className="text-2xl font-bold">CSP 시험 화면</h1>
    <section><h2>Markdown 편집기</h2><div ref={editor} className="border border-border" /></section>
    <section><h2>코드 강조</h2>{Object.entries(tokens).map(([lang, lines]) => <pre key={lang} className="rounded bg-white p-3 text-black"><strong>{lang}</strong>{'\n'}{lines.map((line, i) => <span key={i}>{line.map((token, j) => <span key={j} style={{ color: token.color }}>{token.content}</span>)}{'\n'}</span>)}</pre>)}</section>
    <div className="flex items-center gap-4"><Button onClick={() => setMoved(value => !value)}>움직이기</Button><motion.div animate={{ x: moved ? 80 : 0 }} className="h-8 w-8 rounded bg-blue-500" /></div>
    <p>CSP 위반: {violations.length}건 {violations.join(', ')}</p>
    <Button onClick={() => { window.location.href = 'https://example.invalid/'; }}>외부로 이동</Button>
  </main>;
}
