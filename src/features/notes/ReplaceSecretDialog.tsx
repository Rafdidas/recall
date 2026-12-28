// DLG-12: 잠긴 값을 바꿀 새 값을 입력받는다. 기존 값은 보여 주지 않는다.
import { useRef, useState } from 'react';
import { Dialog } from '../../components/Dialog';
import { SecretTextarea } from '../../components/SecretTextarea';
import { Button } from '../../components/motion/button/base';
import { validateSecret } from '../../lib/validateNote';

export function ReplaceSecretDialog({ onCancel, onReplace }: {
  onCancel(): void;
  onReplace(value: string): void;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);

  function submit() {
    if (!text) return;
    // 잠글 때처럼 앞뒤 공백과 줄바꿈을 뺀다(S-14).
    const value = text.trim();
    const problem = validateSecret(value);
    if (problem) { setError(problem); return; }
    onReplace(value);
  }

  return (
    <Dialog open title="값 바꾸기" width={440} outside={false} initialFocus={input} onCancel={onCancel}>
      <div className="mt-4">
        <SecretTextarea ref={input} label="새 값" value={text} error={error}
          onChange={(value) => { setText(value); setError(''); }} onSubmit={submit} />
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>취소</Button>
        <Button type="button" size="sm" disabled={!text} onClick={submit}>바꾸기</Button>
      </div>
    </Dialog>
  );
}
