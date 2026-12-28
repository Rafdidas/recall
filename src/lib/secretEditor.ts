import { MapMode, StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { splitSecretMarks } from './secretMark';
import { secretClipboard, type SecretClipboardOptions } from './secretClipboard';

// 지금 보이는 값 하나. from은 그 표시가 시작하는 위치다.
type Revealed = { from: number; value: string };
export type SecretRange = { from: number; to: number; mark: string; kind: 'saved' | 'temp'; id: number };

// 값을 보이거나(값) 가린다(null).
export const setRevealed = StateEffect.define<Revealed | null>();

const LOCKED = 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4';
const UNLOCKED = 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 7.5-2';

// 잠긴 값을 자물쇠와 가림 글자(보일 때는 값)로 보여 주고, 누르면 통째로 선택한다.
class SecretWidget extends WidgetType {
  constructor(readonly value: string | null) { super(); }
  eq(other: SecretWidget) { return other.value === this.value; }
  toDOM(view: EditorView) {
    const span = document.createElement('span');
    span.className = 'secret-chip secret-chip-editor';
    span.setAttribute('role', 'img');
    // 값은 aria-label에 넣지 않는다.
    span.setAttribute('aria-label', this.value === null ? '잠긴 값' : '보이는 값');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', this.value === null ? LOCKED : UNLOCKED);
    svg.appendChild(path);
    const text = document.createElement('span');
    text.className = 'secret-chip-editor-value';
    text.textContent = this.value ?? '••••••••';
    span.append(svg, text);
    span.addEventListener('mousedown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const found = findSecretAt(view.state, view.posAtDOM(span));
      if (found) view.dispatch({ selection: { anchor: found.from, head: found.to } });
      view.focus();
    });
    return span;
  }
  ignoreEvent() { return false; }
}

// 문서의 모든 잠긴 값 표시와 위치를 구한다.
function secretRanges(text: string): SecretRange[] {
  let pos = 0;
  const ranges: SecretRange[] = [];
  for (const part of splitSecretMarks(text)) {
    const end = pos + part.value.length;
    if (part.kind !== 'text') ranges.push({ from: pos, to: end, mark: part.value, kind: part.kind, id: part.id! });
    pos = end;
  }
  return ranges;
}

// from에서 시작하는 표시를 찾는다.
export function findSecretAt(state: EditorState, from: number): SecretRange | null {
  return secretRanges(state.doc.toString()).find((range) => range.from === from) ?? null;
}

type FieldValue = { revealed: Revealed | null; decorations: DecorationSet };

// 문서 전체의 표시를 구한다. 보이는 곳만 구하면 화면 밖에서 지울 때 표시가 쪼개진다.
function build(text: string, revealed: Revealed | null): FieldValue {
  const ranges = secretRanges(text);
  // 보이던 자리에 표시가 없어지면 값을 버린다.
  const kept = revealed && ranges.some((range) => range.from === revealed.from) ? revealed : null;
  return {
    revealed: kept,
    decorations: Decoration.set(ranges.map((range) => Decoration.replace({
      widget: new SecretWidget(kept?.from === range.from ? kept.value : null),
    }).range(range.from, range.to))),
  };
}

const field = StateField.define<FieldValue>({
  create: (state) => build(state.doc.toString(), null),
  update(current, transaction) {
    let revealed = current.revealed;
    if (revealed && transaction.docChanged) {
      // 표시가 지워지면 null이 되어 옆의 다른 표시로 옮겨 가지 않는다.
      const from = transaction.changes.mapPos(revealed.from, 1, MapMode.TrackAfter);
      revealed = from === null ? null : { from, value: revealed.value };
    }
    for (const effect of transaction.effects) {
      if (effect.is(setRevealed)) revealed = effect.value;
    }
    if (revealed === current.revealed && !transaction.docChanged) return current;
    return build(transaction.state.doc.toString(), revealed);
  },
  provide: (f) => [
    EditorView.decorations.from(f, (value) => value.decorations),
    EditorView.atomicRanges.of((view) => view.state.field(f).decorations),
  ],
});

// 지금 보이는 값의 위치를 알려 준다. 없으면 null이다.
export const revealedFrom = (state: EditorState) => state.field(field).revealed?.from ?? null;

// 잠긴 값의 표시, 이동, 복사와 붙여넣기를 편집기에 더한다.
export function secretEditor(options: SecretClipboardOptions): Extension {
  return [field, secretClipboard(options)];
}
