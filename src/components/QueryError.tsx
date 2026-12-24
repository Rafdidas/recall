// 조회 오류 문구와 재시도 동작을 표시한다.
import { Button } from './motion/button/base';
export function QueryError({
  message,
  retryLabel,
  onRetry,
}: {
  message: string;
  retryLabel: string;
  onRetry(): void;
}) {
  return (
    <div role="alert" className="flex flex-col items-center gap-2 p-4 text-center">
      <span>{message}</span>
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>
        {retryLabel}
      </Button>
    </div>
  );
}
