// 가려서 보여 주는 여러 줄 입력 칸이다. Enter는 줄바꿈, Ctrl+Enter는 제출이다.
import { forwardRef, useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { FOCUS_RING } from './focusRing';

type Props = {
  label: string;
  value: string;
  error?: string;
  onChange(value: string): void;
  onSubmit(): void;
};

export const SecretTextarea = forwardRef<HTMLTextAreaElement, Props>(function SecretTextarea(
  { label, value, error, onChange, onSubmit }, ref,
) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div>
      <label htmlFor={id} className="text-sm">{label}</label>
      <div className="mt-1 flex items-start gap-2">
        <textarea ref={ref} id={id} rows={4} value={value}
          className={`w-full rounded-md border border-border bg-background p-2 ${visible ? '' : 'secret-textarea'} ${FOCUS_RING}`}
          autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
          aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || !event.ctrlKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            onSubmit();
          }} />
        <button type="button" className={`rounded p-1 ${FOCUS_RING}`}
          aria-label={visible ? '비밀번호 숨기기' : '비밀번호 보기'} aria-pressed={visible}
          onMouseDown={(event) => event.preventDefault()} onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff aria-hidden="true" className="h-4 w-4" /> : <Eye aria-hidden="true" className="h-4 w-4" />}
        </button>
      </div>
      {error ? <p id={errorId} role="alert" className="mt-1 text-sm text-destructive">{error}</p> : null}
    </div>
  );
});
