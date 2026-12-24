// 저장하지 않은 변경을 어떻게 할지 묻는다(DLG-1).
import { Button } from '../../components/motion/button/base';
import { Dialog } from '../../components/Dialog';

type Choice = 'save' | 'discard' | 'cancel';

const focusStyle = 'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2';

export function UnsavedChangesDialog({
  open,
  title,
  onAnswer,
}: {
  open: boolean;
  title: string;
  onAnswer(choice: Choice): void;
}) {
  return (
    <Dialog
      open={open}
      title="저장하지 않은 변경이 있습니다"
      width={400}
      outside={false}
      onCancel={() => onAnswer('cancel')}
    >
      <p className="mt-4">'{title.trim() || '새 메모'}'의 변경 내용을 저장할까요?</p>
      <div className="mt-6 flex justify-end gap-2">
        <Button
          size="sm"
          variant="outline"
          className={`hover:bg-foreground/10 ${focusStyle}`}
          onClick={() => onAnswer('cancel')}
        >
          취소
        </Button>
        <Button
          size="sm"
          variant="outline"
          className={`hover:bg-foreground/10 ${focusStyle}`}
          onClick={() => onAnswer('discard')}
        >
          저장 안 함
        </Button>
        <Button size="sm" className={focusStyle} onClick={() => onAnswer('save')}>
          저장
        </Button>
      </div>
    </Dialog>
  );
}
