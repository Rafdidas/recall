import type { Definition, Link, LinkReference, Root } from 'mdast';
import { visit } from 'unist-util-visit';

// 자동 링크만 원문 위치를 기준으로 한글 접미사를 분리한다.
export function markdownLinks() {
  return (tree: Root, file: { value: string | Uint8Array }) => {
    const source = String(file.value);
    const definitions = new Map<string, Definition>();
    visit(tree, 'definition', (node) => { definitions.set(node.identifier.toLowerCase(), node); });
    visit(tree, ['link', 'linkReference'], (node, index, parent) => {
      if (index === undefined || !parent) return;
      const link = node as Link | LinkReference;
      const url = link.type === 'link' ? link.url : definitions.get(link.identifier.toLowerCase())?.url ?? '';
      const start = link.position?.start.offset;
      const raw = start === undefined ? '' : source.slice(start, link.position?.end.offset);
      const automatic = start === undefined || (!raw.startsWith('[') && !raw.startsWith('<'));
      if (!/^https?:\/\//i.test(url) || (automatic && /^(www\.|[^/\s@]+@)/i.test(raw))) {
        parent.children.splice(index, 1, ...link.children);
        return index;
      }
      if (automatic && link.type === 'link') {
        const match = /[a-z0-9](?=[가-힣ㄱ-ㅎㅏ-ㅣ])/i.exec(url);
        if (match) {
          const cut = match.index + 1;
          const suffix = url.slice(cut);
          link.url = url.slice(0, cut);
          link.children = [{ type: 'text', value: link.url }];
          parent.children.splice(index + 1, 0, { type: 'text', value: suffix });
        }
      }
      link.data = { ...link.data, hProperties: { ...link.data?.hProperties,
        'data-original-url': link.type === 'link' ? link.url : url } };
    });
  };
}
