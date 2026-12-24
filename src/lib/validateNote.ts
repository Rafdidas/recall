export function validateNote(title: string, body: string) {
  const trimmed = title.trim();
  if (!trimmed) return { field: 'title' as const, message: '제목을 입력하세요' };
  if ([...trimmed].length > 200) {
    return { field: 'title' as const, message: '제목은 200자까지 쓸 수 있습니다' };
  }
  if (new TextEncoder().encode(body).length > 1_048_576) {
    return { field: 'body' as const, message: '본문이 너무 깁니다. 1MB까지 저장할 수 있습니다' };
  }
  return null;
}
