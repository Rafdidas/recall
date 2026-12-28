import { EditorView } from '@codemirror/view';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';

const mix = (token: string) => `color-mix(in srgb, var(${token}) 65%, var(--foreground))`;

export const editorTheme = [
  EditorView.theme({
    '&': { backgroundColor: 'transparent', color: 'var(--foreground)', fontSize: '15px', minHeight: '240px' },
    '&.cm-focused': { outline: 'none', outlineWidth: '0' },
    '.cm-scroller': {
      fontFamily: '"Cascadia Mono", Consolas, "D2Coding", "Malgun Gothic", monospace', overflow: 'visible',
    },
    '.cm-content': { minHeight: '240px', caretColor: 'var(--foreground)' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--foreground)' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
      backgroundColor: 'color-mix(in srgb, var(--accent) 30%, transparent)',
    },
    '.cm-activeLine': { backgroundColor: 'transparent' },
    '&.cm-focused .cm-activeLine': {
      backgroundColor: 'color-mix(in srgb, var(--foreground) 7%, transparent)',
    },
    // 메모 제목 목록. 라이브러리 기본 색과 글꼴보다 구체적인 선택자로 덮는다.
    '.cm-tooltip.cm-tooltip-autocomplete': {
      backgroundColor: 'var(--card)', color: 'var(--foreground)', border: '1px solid var(--border-strong)',
      borderRadius: '8px', boxShadow: '0 8px 24px rgb(0 0 0 / 0.18)', padding: '4px',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul': {
      fontFamily: '"Segoe UI", "Malgun Gothic", sans-serif', fontSize: '14px',
      minWidth: 'min(260px, 90vw)', maxWidth: 'min(360px, 90vw)', height: 'auto',
      maxHeight: '224px', // 28px 줄 8개
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li': {
      display: 'flex', alignItems: 'center', gap: '12px', padding: '4px 8px', lineHeight: '20px',
      borderRadius: '6px',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': {
      backgroundColor: 'color-mix(in srgb, var(--foreground) 10%, transparent)', color: 'var(--foreground)',
    },
    '.cm-tooltip.cm-tooltip-autocomplete > ul > li.cm-noteLink-empty': {
      backgroundColor: 'transparent', color: 'var(--muted-foreground)', cursor: 'default',
    },
    '.cm-tooltip-autocomplete .cm-completionLabel': {
      flex: '1 1 auto', minWidth: '0', overflow: 'hidden', textOverflow: 'ellipsis',
    },
    // 분류는 최대 40%까지만 차지해 제목을 밀어내지 않는다.
    '.cm-tooltip-autocomplete .cm-completionDetail': {
      flex: '0 10 auto', minWidth: '0', maxWidth: '40%', overflow: 'hidden', textOverflow: 'ellipsis',
      marginLeft: '0', fontStyle: 'normal', color: 'var(--muted-foreground)',
    },
  }),
  syntaxHighlighting(HighlightStyle.define([
    { tag: tags.comment, color: 'var(--muted-foreground)' },
    { tag: tags.string, color: mix('--success') },
    { tag: tags.number, color: mix('--warning') },
    { tag: tags.keyword, color: mix('--accent') },
    { tag: tags.heading, fontWeight: 'bold' },
    { tag: tags.link, color: mix('--accent'), textDecoration: 'underline' },
    { tag: tags.processingInstruction, color: 'var(--muted-foreground)' },
  ])),
];
