// 비밀번호를 기본으로 가리고 사용자가 선택할 때만 보여 준다.
import { forwardRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Input, type InputProps } from './motion/input';

export const PasswordInput = forwardRef<HTMLInputElement, InputProps>(function PasswordInput(props, ref) {
  const [visible, setVisible] = useState(false);
  return <Input {...props} ref={ref} type={visible ? 'text' : 'password'} autoComplete="new-password"
    spellCheck={false} classNames={{ ...props.classNames, input: `password-input ${props.classNames?.input ?? ''}` }}
    rightIcon={<button type="button" aria-label={visible ? '비밀번호 숨기기' : '비밀번호 보기'}
      aria-pressed={visible} onMouseDown={(event) => event.preventDefault()}
      onClick={() => setVisible(!visible)}>{visible ? <EyeOff /> : <Eye />}</button>} />;
});
