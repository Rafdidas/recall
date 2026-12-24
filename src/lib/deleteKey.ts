// 메모를 지우는 Delete로 볼 키인지 판단한다. 조합키, 한글 조합 중, 눌러서 반복되는 것은 뺀다(06 · 6.6.1).
export function isDeleteKey(event: KeyboardEvent) {
  return event.key === 'Delete' && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey &&
    !event.repeat && !event.isComposing && event.keyCode !== 229;
}
