// 설정 창(DLG-8): 데이터 파일 위치, DB 내보내기, 앱 버전을 보여 준다.
import { useEffect, useRef } from 'react';
import { useAppInfo } from '../../api/queries';
import { Dialog } from '../../components/Dialog';
import { QueryError } from '../../components/QueryError';
import { useCopy } from '../../components/useCopy';
import { Button } from '../../components/motion/button/base';
import { StatefulButton } from '../../components/motion/button/stateful';
import { useToasts } from '../../state/useToasts';
import type { ExportState } from './useExport';
import { VaultSection } from './VaultSection';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2';

export function SettingsDialog({ exportState, onExport, onClose }: {
  exportState: ExportState;
  onExport(): void;
  onClose(): void;
}) {
  const info = useAppInfo();
  const close = useRef<HTMLButtonElement>(null);
  const exportButton = useRef<HTMLButtonElement>(null);
  const pending = exportState === 'loading';
  // 진행 중에 잠긴 버튼은 초점을 잃으므로, 다른 곳으로 옮기지 않았으면 돌려놓는다.
  const wasPending = useRef(false);
  useEffect(() => {
    if (wasPending.current && !pending && document.activeElement === document.body) exportButton.current?.focus();
    wasPending.current = pending;
  }, [pending]);

  return (
    <Dialog open title="설정" width={480} pending={pending} onCancel={onClose} initialFocus={close}>
      <section className="mt-4">
        <h3 className="text-xs text-muted-foreground">데이터</h3>
        <p className="mt-2">데이터 파일 위치</p>
        {info.data ? <DataPath path={info.data.dataFilePath} /> : null}
        {!info.data && info.isError ? (
          <QueryError message="앱 정보를 불러오지 못했습니다" retryLabel="다시 시도"
            onRetry={() => void info.refetch()} />
        ) : null}
        <div className="mt-3">
          <StatefulButton ref={exportButton} size="sm" variant="outline" className={FOCUS} state={exportState}
            loadingText="내보내는 중…" successText="완료" onClick={onExport}>
            DB 파일 내보내기
          </StatefulButton>
          <p className="mt-2 text-xs text-muted-foreground">
            잠긴 값만 암호화되어 있습니다. 나머지 메모는 파일을 가진 사람이 읽을 수 있습니다.
          </p>
        </div>
      </section>
      <VaultSection disabled={pending} fallbackFocus={close} />
      <section className="mt-6">
        <h3 className="text-xs text-muted-foreground">정보</h3>
        {info.data ? <p className="mt-2">버전 {info.data.version}</p> : null}
      </section>
      <div className="mt-6 flex justify-end">
        <Button ref={close} size="sm" variant="outline" className={FOCUS} disabled={pending} onClick={onClose}>
          닫기
        </Button>
      </div>
    </Dialog>
  );
}

function DataPath({ path }: { path: string }) {
  const { showError } = useToasts();
  const { copied, copy } = useCopy(path, () => showError('복사하지 못했습니다'));
  return (
    <div className="mt-1 flex items-start gap-2">
      <span className="min-w-0 flex-1 select-text break-all">{path}</span>
      <Button size="sm" variant="outline" className={`shrink-0 whitespace-nowrap ${FOCUS}`} onClick={copy}>
        {copied ? '복사됨' : '복사'}
      </Button>
    </div>
  );
}
