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
