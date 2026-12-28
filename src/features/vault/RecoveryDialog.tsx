// 복구 비밀번호를 입력받고 열쇠를 열 때까지 입력 내용을 유지한다.
import { useRef, useState } from 'react';
import { unlockVault } from '../../api/vault';
import type { AppError } from '../../api/types';
import { Dialog } from '../../components/Dialog';
import { PasswordInput } from '../../components/PasswordInput';
import { Button } from '../../components/motion/button/base';

export function RecoveryDialog({ onFinish }: { onFinish(opened: boolean): void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  async function submit() {
    if (busy.current || !password) return;
    busy.current = true;
    setPending(true);
    try {
      await unlockVault({ password });
      onFinish(true);
    } catch (caught) {
      setError((caught as AppError).message);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return <Dialog open title="복구 비밀번호 입력" width={440} outside={false} pending={pending}
    initialFocus={input} onCancel={() => onFinish(false)}>
    <form onSubmit={(event) => { event.preventDefault(); void submit(); }}
      onKeyDown={(event) => { if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault(); }}>
      <p className="mt-4">이 PC에서 잠긴 값을 처음 엽니다. 백업을 만든 PC에서 정한 복구 비밀번호를 입력하세요. 한 번 맞게 입력하면 다시 묻지 않습니다.</p>
      <div className="mt-4"><PasswordInput ref={input} label="복구 비밀번호" value={password} error={error}
        reserveErrorLine readOnly={pending} onChange={(value) => { setPassword(value); setError(''); }} /></div>
      <div className="mt-6 flex justify-end gap-2">
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => onFinish(false)}>취소</Button>
        <Button type="submit" size="sm" disabled={pending || !password}>{pending ? '확인 중…' : '열기'}</Button>
      </div>
    </form>
  </Dialog>;
}
