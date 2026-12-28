// 표시를 넣은 본문을 해석한 결과에서, 보통 글자의 표시만 링크로 바꾸고 나머지는 원래 글자로 되돌린다.
import type { Root, RootContent, Text } from 'mdast';
import { visit } from 'unist-util-visit';
import { noteLinkNumber, noteLinkPattern } from './noteLinkMark';

/** originals[n - 1]은 n번 표시가 바꾸기 전의 `[[ ]]` 글자다. */
type Options = { originals: string[] };
type NoteLinkData = { forbiddenNoteLinks?: Set<number> };
type TreeNode = Root | RootContent;
type File = { value: string | Uint8Array; data: object };

// 이 안의 표시는 링크가 아니다. 각주 정의는 이름만 막고 내용은 링크가 될 수 있다.
const FORBIDDEN = new Set(['code', 'inlineCode', 'html', 'link', 'linkReference', 'image', 'imageReference',
  'definition', 'footnoteReference']);

/**
 * 다른 플러그인보다 먼저 돈다. 뒤의 플러그인이 코드, 링크, 이미지를 보통 글자로 바꾸기 때문에
 * 원래 어디에 있던 표시인지를 여기서 기억해 둔다.
 */
export function remarkNoteLinkContexts() {
  return (tree: Root, file: File) => {
    const source = String(file.value);
    const forbidden = new Set<number>();
    const collect = (text: string) => {
      for (const match of text.matchAll(noteLinkPattern)) forbidden.add(noteLinkNumber(match[1]));
    };
    visit(tree, (node) => {
      if (node.type === 'footnoteDefinition') collect(`${node.identifier} ${node.label ?? ''}`);
      if (!FORBIDDEN.has(node.type)) return;
      // 위치가 없는 자동 링크는 글자를 직접 본다.
      collect(JSON.stringify(node));
      const start = node.position?.start.offset;
      if (start !== undefined) collect(source.slice(start, node.position?.end.offset));
    });
    (file.data as NoteLinkData).forbiddenNoteLinks = forbidden;
  };
}

/** 다른 플러그인 뒤에서 돈다. 어떤 문자열에도 표시가 남지 않게 한다. */
export function remarkNoteLinks({ originals }: Options) {
  const restore = (text: string) =>
    text.replace(noteLinkPattern, (mark, digits) => originals[noteLinkNumber(digits) - 1] ?? mark);

  // 보통 글자 하나를 글자와 링크로 나눈다.
  function split(text: string, forbidden: Set<number>): Text[] {
    const parts: Text[] = [];
    let position = 0;
    let plain = '';
    for (const match of text.matchAll(noteLinkPattern)) {
      const number = noteLinkNumber(match[1]);
      plain += text.slice(position, match.index);
      position = match.index + match[0].length;
      if (forbidden.has(number)) {
        plain += restore(match[0]);
        continue;
      }
      if (plain) parts.push({ type: 'text', value: plain });
      plain = '';
      parts.push({ type: 'text', value: '',
        data: { hName: 'note-link', hProperties: { noteLink: number }, hChildren: [] } });
    }
    plain += text.slice(position);
    if (plain) parts.push({ type: 'text', value: plain });
    return parts;
  }

  // url, 속성, hChildren까지 모든 문자열을 살핀다. 결과를 다시 넣은 값을 돌려준다.
  function walk(value: unknown, key: string, forbidden: Set<number>): unknown {
    if (typeof value === 'string') return restore(value);
    if (Array.isArray(value)) {
      return value.flatMap((each) => {
        const node = each as Text | null;
        if (key === 'children' && node?.type === 'text' && !node.data && node.value.includes('\u{10ff02}')) {
          return split(node.value, forbidden);
        }
        return [walk(each, key, forbidden)];
      });
    }
    if (value && typeof value === 'object') {
      const record = value as Record<string, unknown>;
      for (const name of Object.keys(record)) {
        if (name !== 'position') record[name] = walk(record[name], name, forbidden);
      }
    }
    return value;
  }

  return (tree: TreeNode, file: File) => {
    walk(tree, 'root', (file.data as NoteLinkData).forbiddenNoteLinks ?? new Set());
  };
}
