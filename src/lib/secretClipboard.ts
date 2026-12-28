import { type Extension } from '@codemirror/state';
import { EditorView, ViewPlugin } from '@codemirror/view';
import { maskSecretMarks, splitSecretMarks } from './secretMark';

export type SecretClipboardOptions = {
  hasValue(tempId: number): boolean;
  onUnknownSecret(): void;
};

type SecretTransfer = { token: string; text: string };
const format = 'application/x-recall-secret';
let copied: SecretTransfer | undefined;
let dragged: SecretTransfer | undefined;

// 외부에는 가림 글자와 임의 확인값만 내보낸다.
export function secretClipboard(options: SecretClipboardOptions): Extension {
  let outgoing: string | undefined;
  let incoming: string | undefined;
  const plugin = ViewPlugin.define((view) => {
    const send = (event: Event) => {
      const data = event.type === 'dragstart'
        ? (event as DragEvent).dataTransfer : (event as ClipboardEvent).clipboardData;
      if (outgoing && data) {
        const transfer = { token: crypto.randomUUID(), text: outgoing };
        data.setData(format, transfer.token);
        if (event.type === 'dragstart') dragged = transfer;
        else copied = transfer;
      } else if (event.type === 'dragstart') dragged = undefined;
      else copied = undefined;
      outgoing = undefined;
    };
    view.dom.addEventListener('copy', send);
    view.dom.addEventListener('cut', send);
    view.dom.addEventListener('dragstart', send);
    return { destroy() {
      view.dom.removeEventListener('copy', send);
      view.dom.removeEventListener('cut', send);
      view.dom.removeEventListener('dragstart', send);
    } };
  });
  return [
    plugin,
    EditorView.clipboardOutputFilter.of((text) => {
      const masked = maskSecretMarks(text);
      outgoing = masked === text ? undefined : text;
      return masked;
    }),
    EditorView.domEventHandlers({
      paste(event) {
        incoming = undefined;
        const token = event.clipboardData?.getData(format);
        if (token && token === copied?.token) incoming = copied.text;
        return false;
      },
      drop(event) {
        incoming = undefined;
        const token = event.dataTransfer?.getData(format);
        if (token && token === dragged?.token) incoming = dragged.text;
        return false;
      },
    }),
    EditorView.clipboardInputFilter.of((text) => {
      const source = incoming ?? text;
      incoming = undefined;
      let unknown = false;
      const result = splitSecretMarks(source).map((part) => {
        if (part.kind === 'temp' && !options.hasValue(part.id!)) {
          unknown = true;
          return '';
        }
        return part.value;
      }).join('');
      if (unknown) options.onUnknownSecret();
      return result;
    }),
  ];
}
