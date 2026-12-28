// 복구 비밀번호를 두 번 확인한 뒤 열쇠를 준비한다.
import { useRef, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { setRecoveryPassword } from '../../api/vault';
import type { AppError } from '../../api/types';
import { Dialog } from '../../components/Dialog';
import { PasswordInput } from '../../components/PasswordInput';
import { Button } from '../../components/motion/button/base';

export function SetPasswordDialog({ mode, onFinish }: { mode: 'set' | 'change'; onFinish(done: boolean): void }) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [confirmationError, setConfirmationError] = useState('');
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const first = useRef<HTMLInputElement>(null);
  const second = useRef<HTMLInputElement>(null);

  async function submit() {
    if (busy.current || !password || !confirmation) return;
    if ([...password].length < 12) {
      setError('복구 비밀번호는 12자 이상이어야 합니다');
      first.current?.focus();
      return;
    }
    if (password !== confirmation) {
      setConfirmationError('두 비밀번호가 다릅니다');
      second.current?.focus();
      return;
    }
    busy.current = true;
    setPending(true);
    try {
      await setRecoveryPassword({ password });
      onFinish(true);
    } catch (caught) {
      setError((caught as AppError).message);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return <Dialog open title={mode === 'set' ? '복구 비밀번호 정하기' : '복구 비밀번호 바꾸기'}
    width={440} outside={false} pending={pending} initialFocus={first} onCancel={() => onFinish(false)}>
    <form onSubmit={(event) => { event.preventDefault(); void submit(); }}
      onKeyDown={(event) => { if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault(); }}>
      <p className="mt-4">평소에는 묻지 않습니다. 다른 PC로 옮기거나 Windows를 다시 설치했을 때 필요합니다.</p>
      <div className="mt-4"><PasswordInput ref={first} label="복구 비밀번호 (12자 이상)" value={password}
        error={error} reserveErrorLine readOnly={pending} onChange={(value) => {
          setPassword(value);
          setError('');
          setConfirmationError('');
        }} /></div>
      <div className="mt-4"><PasswordInput ref={second} label="한 번 더 입력" value={confirmation}
        error={confirmationError} reserveErrorLine readOnly={pending} onChange={(value) => {
          setConfirmation(value);
          setConfirmationError('');
        }} /></div>
      <p className="mt-2 flex items-start gap-2"><TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
        잊으면 그때 잠긴 값을 되살릴 수 없습니다. Recall이 아닌 곳에 따로 적어 두세요.</p>
      <div className="mt-6 flex justify-end gap-2">
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => onFinish(false)}>취소</Button>
        <Button type="submit" size="sm" disabled={pending || !password || !confirmation}>
          {pending ? '확인 중…' : mode === 'set' ? '정하기' : '바꾸기'}
        </Button>
      </div>
    </form>
  </Dialog>;
}
