import { type Extension } from '@codemirror/state';
import { EditorView, ViewPlugin } from '@codemirror/view';
import { maskSecretMarks, splitSecretMarks } from './secretMark';

export type SecretClipboardOptions = {
  hasValue(tempId: number): boolean;
  onUnknownSecret(): void;
};

type SecretTransfer = { token: string; text: string };
const format = 'application/x-recall-secret';
// trusted: 복사한 뒤 클립보드가 바뀌었을 만한 일이 없었는가. 메뉴 붙여넣기만 본다.
let copied: (SecretTransfer & { trusted: boolean }) | undefined;
let dragged: SecretTransfer | undefined;

function distrustCopied() {
  if (copied) copied.trusted = false;
}
// 다른 앱으로 나갔거나 앱 안에서 다시 복사했으면 클립보드의 글자를 더는 믿지 않는다.
window.addEventListener('blur', distrustCopied);
// capture에서 받아야 편집기 자신의 복사가 방금 적은 것을 되돌리지 않는다.
document.addEventListener('copy', distrustCopied, true);
document.addEventListener('cut', distrustCopied, true);

// 메뉴의 붙여넣기는 글자만 읽을 수 있으므로, 브라우저의 붙여넣기 이벤트를 만들어 같은 처리를 거친다.
// 잠긴 값의 가림 글자인데 믿을 수 없으면 아무것도 붙이지 않고 false를 돌려준다.
export function pasteFromMenu(view: EditorView, text: string): boolean {
  const data = new DataTransfer();
  data.setData('text/plain', text);
  if (copied && text.replace(/\r\n?/g, '\n') === maskSecretMarks(copied.text)) {
    if (!copied.trusted) return false;
    data.setData(format, copied.token);
  }
  view.contentDOM.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  return true;
}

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
        else copied = { ...transfer, trusted: true };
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
