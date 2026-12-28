# Codex 프롬프트 20 — 설정의 비밀번호 잠금

> 상태: v1 (2026-12-28) · 구현·검증 완료 · [Phase 2 구현 계획](plan_261228_p2_14_테스트와구현계획.md)의 작업 20.

````text
# 작업: 20 설정의 비밀번호 잠금

## 참고 문서
- AGENTS.md
- docs/plans/plan_261228_p2_04_흐름과화면.md: 2절의 F-23, F-24, 4절의 DLG-10, 14, 5절
- docs/plans/plan_261228_p2_08_암호화와저장.md: 5.1, 5.2
- docs/plans/plan_261228_p2_14_테스트와구현계획.md: 2절의 「20」, 3절의 TC-SEC-39~41

## 목표
설정 창에서 잠긴 값의 상태를 보고, 복구 비밀번호를 바꾸거나 입력하고, 앱이 만든 자동 백업을 지울 수 있다.

## 범위 밖
- 내보내기의 동작, 편집기와 보기 화면, 의존성, capabilities, CSP, 문서

## 구현 규칙: Rust
- 명령 delete_auto_backups: 인자 없음, 결과 { deletedCount, failedCount }. commands/vault.rs → services/vault.rs. lib.rs에 등록한다. 로그에는 다른 명령처럼 이름과 오류 코드만 남기고 파일 이름과 경로를 남기지 않는다.
- 지울 대상은 DB 폴더의 `backups` 바로 아래에 있고, 보통 파일이며, 이름이 db::backup_date의 규칙(recall-v<숫자>-<날짜>.db)에 맞는 것뿐이다. get_vault_status가 세는 목록과 같은 함수 하나로 구해 센 것과 지우는 것이 어긋나지 않게 한다.
- `backups`가 진짜 폴더가 아니면(링크, 정션, 파일) 세지도 지우지도 않는다. 이름이 맞아도 폴더나 링크면 건드리지 않는다. 하위 폴더로 들어가지 않는다. 폴더가 없으면 0, 0이다. `backups` 폴더 자체는 지우지 않는다.
- 파일 하나를 지우지 못해도 나머지를 계속 지우고 failedCount로 센다. 읽기 전용 속성을 풀어서 지우지 않는다.
- DB 잠금을 잡은 채 파일을 지우지 않는다.

## 구현 규칙: 화면
- src/api/: deleteAutoBackups(vault.ts), 결과 타입, useVaultStatus(queries.ts). 설정을 열 때마다 새로 읽는다. 바꾸거나 지운 뒤에도 다시 읽는다. commands.test.ts에 더한다.
- SettingsDialog의 「데이터」와 「정보」 사이에 「비밀번호 잠금」 묶음을 넣는다. 묶음은 features/settings의 컴포넌트로 나눈다.
  · notSet: 「메모에서 글자를 선택하고 우클릭하면 비밀번호를 잠글 수 있습니다」. 바꾸기 버튼 없음
  · ready: 「잠긴 값 N개 · 이 PC에서 자동으로 열림」 + [복구 비밀번호 바꾸기]
  · needsPassword: 「잠긴 값 N개 · 복구 비밀번호가 필요합니다」 + [복구 비밀번호 입력]
  · 자동 백업이 1개 이상일 때만: 「자동 백업 N개」, 「잠그기 전의 비밀번호가 들어 있을 수 있습니다.」, [자동 백업 지우기]
  · 읽는 중에는 묶음의 자리만 두고, 실패하면 QueryError 「잠금 상태를 불러오지 못했습니다」 [다시 시도]
- [DB 파일 내보내기] 아래 보조 글자: 「잠긴 값만 암호화되어 있습니다. 나머지 메모는 파일을 가진 사람이 읽을 수 있습니다.」
- 복구 비밀번호 바꾸기: VaultProvider에 changePassword(): Promise<boolean>을 더한다. 상태를 다시 읽어 ready면 SetPasswordDialog(mode 'change')를 열고, needsPassword면 RecoveryDialog를 거쳐 이어서 연다. notSet이면 false. 창을 하나만 두는 규칙과 cancel()의 규칙을 그대로 지킨다. 성공하면 showInfo 「복구 비밀번호를 바꿨습니다. 백업을 새로 내보내세요」.
- 복구 비밀번호 입력: prepare()를 쓴다.
- DLG-14: ConfirmDialog. 제목 「자동 백업 지우기」, 글은 04의 4절 그대로(N은 지금 개수), 버튼 [취소] [지우기]. 지우는 동안 닫을 수 없고 두 번 보내지 않는다. 모두 지웠으면 showInfo 「자동 백업 N개를 지웠습니다」, 일부 실패면 showError 「자동 백업 N개를 지우지 못했습니다」(N은 failedCount), 명령 실패면 오류의 message.
- 내보내는 동안에는 이 묶음의 버튼도 누를 수 없다.
- 설정 위에 DLG-10, 11, 14가 겹친다. Esc와 닫기는 맨 위 창만 닫고, 닫힌 뒤 설정 창은 그대로 있으며 초점은 누른 버튼(사라졌으면 설정의 [닫기])으로 돌아간다. 초점이 설정 뒤 화면으로 가지 않는다. 필요하면 components/Dialog.tsx가 맨 위 창인지 알게 고친다. 한 창만 쓰는 지금의 동작은 바꾸지 않는다.
- 작업 19에서 빠진 테스트를 더한다: App에서 창 닫기 요청이 오면 열려 있던 DLG-10이나 11이 닫히고 DLG-1만 보인다. DLG-1에서 취소한 뒤 DLG-12, 13이 다시 나타나지 않는다.

## 완료 기준
- [ ] TC-SEC-39, 40, 41이 번호를 적은 주석과 함께 있다. 40은 Rust와 화면 모두
- [ ] Rust 테스트: 맞는 이름, 비슷한 이름(recall-v2.db, recall-vx-…, .db.bak, 대문자), 이름이 맞는 폴더와 그 안의 파일, before-restore-… 폴더, 다른 파일, recall.db 자신, backups가 파일이거나 정션인 경우(정션은 std::process::Command로 mklink /J를 쓰고 만들 수 없으면 이유를 적는다), 읽기 전용 파일이나 열린 파일의 실패 개수
- [ ] 규칙을 깨면 실패하는 테스트인지 확인하고 결과를 보고한다: 이름 규칙 확인을 뺌, 보통 파일 확인을 뺌, backups 링크 확인을 뺌, Esc가 두 창을 모두 닫음
- [ ] 기존 테스트가 확인하던 규칙을 약하게 만들지 않는다
- [ ] `cargo test`, `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check`, `npm test`, `npm run build` 통과

## 작업 환경
- AGENTS.md, CLAUDE.md, README.md, docs/, tools/는 고치지 않는다. 커밋, 되돌리기, 브랜치 변경, `npm run tauri build`·`build:check`·`dev:app`, 설치 파일 만들기와 실행을 하지 않는다.
- %APPDATA%의 com.recall.* 폴더를 열거나 바꾸지 않는다. 파일을 지우는 테스트는 tempfile로 만든 폴더에서만 한다. PC의 클립보드를 쓰지 않는다. 테스트의 값은 모두 지어낸 것을 쓴다.
- 설계와 충돌하거나, 권한·CSP를 넓혀야 하거나, 새 의존성이 필요하면 멈추고 묻는다.

## 보고할 것
- 바꾼 파일 목록, 명령 결과(테스트 수), 깨 본 결과, 설계와 다르게 한 부분과 이유, 남은 문제
````

## 변경 이력

| 날짜 | 버전 | 내용 |
| --- | --- | --- |
| 2026-12-28 | v1 | 최초 작성 |
