import type { Root } from 'mdast';
import { visit } from 'unist-util-visit';
import { splitSecretMarks } from './secretMark';

// 다른 플러그인이 만든 원문 글자까지 표시를 칩으로 바꾼다.
export function remarkSecretMarks() {
  return (tree: Root) => {
    visit(tree, ['text', 'inlineCode'], (node, index, parent) => {
      if (index === undefined || !parent || (node.type !== 'text' && node.type !== 'inlineCode')) return;
      const parts = splitSecretMarks(node.value);
      if (!parts.some((part) => part.kind !== 'text')) return;
      const children = parts.map((part) => part.kind === 'saved'
        ? { type: 'text' as const, value: '', data: { hName: 'secret-chip', hProperties: { secretId: part.id } } }
        : { type: 'text' as const, value: part.kind === 'temp' ? '••••••••' : part.value });
      const name = node.type === 'inlineCode' ? 'code' : node.data?.hName;
      if (name) {
        const hChildren = children.map((child) => child.data?.hName
          ? { type: 'element', tagName: 'secret-chip', properties: child.data.hProperties, children: [] }
          : { type: 'text', value: child.value });
        parent.children.splice(index, 1, {
          type: 'text',
          value: '',
          data: { hName: name, hProperties: node.data?.hProperties, hChildren },
        } as never);
      } else {
        parent.children.splice(index, 1, ...children as never[]);
      }
      return index + 1;
    });
  };
}
