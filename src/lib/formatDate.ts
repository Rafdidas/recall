// 현지 달력 날짜를 목록의 짧은 시각으로 바꾼다.
export function formatDate(timestamp: number, now: number, action: '수정' | '삭제'): string {
  const date = new Date(timestamp);
  const today = new Date(now);
  if (
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate()
  ) {
    const hour = date.getHours();
    const period = hour < 12 ? '오전' : '오후';
    return `${period} ${hour % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')} ${action}`;
  }
  if (date.getFullYear() === today.getFullYear()) {
    return `${date.getMonth() + 1}월 ${date.getDate()}일 ${action}`;
  }
  return `${date.getFullYear()}. ${date.getMonth() + 1}. ${date.getDate()}. ${action}`;
}

// 상세 화면은 시각 대신 현지 달력 날짜를 표시한다.
export function formatDetailDate(timestamp: number, now: number): string {
  const date = new Date(timestamp);
  if (date.getFullYear() !== new Date(now).getFullYear()) {
    return `${date.getFullYear()}. ${date.getMonth() + 1}. ${date.getDate()}.`;
  }
  return `${date.getMonth() + 1}월 ${date.getDate()}일`;
}
