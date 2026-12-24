import type { Definition, Root } from 'mdast';
import { visit } from 'unist-util-visit';

// 이미지와 HTML을 브라우저 요소가 아닌 원문 글자로 바꾼다.
export function markdownText() {
  return (tree: Root, file: { value: string | Uint8Array }) => {
    const definitions = new Map<string, Definition>();
    visit(tree, 'definition', (node) => { definitions.set(node.identifier.toLowerCase(), node); });
    visit(tree, ['image', 'imageReference', 'html'], (node, index, parent) => {
      if (index === undefined || !parent) return;
      if (node.type !== 'image' && node.type !== 'imageReference' && node.type !== 'html') return;
      if (node.type === 'html') {
        const start = node.position?.start.offset;
        const end = node.position?.end.offset;
        const value = start === undefined || end === undefined
          ? node.value
          : String(file.value).slice(start, end).replace(/\r\n?/g, '\n');
        const html = {
          type: 'text' as const,
          value,
          data: {
            hName: 'span',
            hProperties: { className: ['markdown-html'] },
            hChildren: [{ type: 'text' as const, value }],
          },
        };
        if (parent.type === 'root' || parent.type === 'blockquote' || parent.type === 'listItem') {
          parent.children.splice(index, 1, { type: 'paragraph', children: [html] });
        } else {
          parent.children.splice(index, 1, html);
        }
        return;
      }
      const value = `${node.alt ?? ''} (${
        node.type === 'image' ? node.url : definitions.get(node.identifier.toLowerCase())?.url ?? ''
      })`;
      parent.children.splice(index, 1, { type: 'text', value });
    });
  };
}
