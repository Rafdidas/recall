import { StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { splitSecretMarks } from './secretMark';
import { secretClipboard, type SecretClipboardOptions } from './secretClipboard';

// 잠긴 값을 자물쇠와 가림 글자로 보여 주고, 누르면 통째로 선택한다.
class SecretWidget extends WidgetType {
  eq() { return true; }
  toDOM(view: EditorView) {
    const span = document.createElement('span');
    span.className = 'secret-chip secret-chip-editor';
    span.setAttribute('role', 'img');
    span.setAttribute('aria-label', '잠긴 값');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4');
    svg.appendChild(path);
    span.append(svg, document.createTextNode('••••••••'));
    span.addEventListener('mousedown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const pos = view.posAtDOM(span);
      view.state.field(field).between(pos, pos, (from, to) => {
        if (from === pos) view.dispatch({ selection: { anchor: from, head: to } });
      });
      view.focus();
    });
    return span;
  }
  ignoreEvent() { return false; }
}

// 문서 전체의 표시 범위를 구한다. 보이는 곳만 구하면 화면 밖에서 지울 때 표시가 쪼개진다.
function fieldRanges(text: string): DecorationSet {
  let pos = 0;
  const ranges = [];
  for (const part of splitSecretMarks(text)) {
    const end = pos + part.value.length;
    if (part.kind !== 'text') ranges.push(Decoration.replace({ widget: new SecretWidget() }).range(pos, end));
    pos = end;
  }
  return Decoration.set(ranges);
}

const field = StateField.define<DecorationSet>({
  create: (state) => fieldRanges(state.doc.toString()),
  update: (value, transaction) => transaction.docChanged ? fieldRanges(transaction.state.doc.toString()) : value,
  provide: (f) => [EditorView.decorations.from(f), EditorView.atomicRanges.of((view) => view.state.field(f))],
});

// 잠긴 값의 표시, 이동, 복사와 붙여넣기를 편집기에 더한다.
export function secretEditor(options: SecretClipboardOptions): Extension {
  return [field, secretClipboard(options)];
}
