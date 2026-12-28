import { countSecretMarks } from './secretMark';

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
// 잠글 수 없는 이유를 돌려준다. 잠글 수 있으면 null이다.
export function validateSecret(text: string): string | null {
  if (!text.trim()) return '잠글 글자를 선택하세요';
  if (countSecretMarks(text) > 0) return '이미 잠긴 값이 들어 있습니다';
  if (new TextEncoder().encode(text).length > 16_384) {
    return '잠글 수 있는 길이를 넘었습니다. 16KB까지 잠글 수 있습니다';
  }
  return null;
}
