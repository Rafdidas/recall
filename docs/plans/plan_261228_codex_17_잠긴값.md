# Codex 프롬프트 17 — 잠긴 값 백엔드

> 상태: v1 (2026-12-28) · 17-1 구현·검증 완료, 17-2 진행 중 · [Phase 2 구현 계획](plan_261228_p2_14_테스트와구현계획.md)의 작업 17.
> 한 번에 검증할 수 있게 17-1(저장)과 17-2(복사와 정리)로 나눠 맡긴다. 17-1의 검증이 끝난 뒤 17-2를 시작한다.

````text
# 작업: 17 잠긴 값 백엔드

## 참고 문서
- AGENTS.md
- docs/plans/plan_261228_p2_08_암호화와저장.md: 1, 3, 4, 5, 6, 8, 9절 (순서, 이름, 타입, 문구의 기준)
- docs/plans/plan_261228_p2_14_테스트와구현계획.md: 2절의 「17」, 3절의 TC-SEC-10~24
- docs/plans/plan_261228_p2_02_요구사항정책.md: R-15~R-26, R-32, N-07~N-12

## 목표
메모를 저장할 때 새로 잠근 값을 암호화해 본문과 한 트랜잭션으로 저장하고, 잠긴 값을 복사하거나 하나씩 볼 수 있게 한다. 잠그기 전의 글자는 DB 파일과 색인에서 지운다. 화면에서 달라지는 것은 없다.

## 범위 (Rust 경로는 모두 src-tauri 아래)

### 17-1 저장
- 만들 것: src/db/secrets.rs, src/services/secrets.rs, src/commands/secrets.rs, 테스트
- 고칠 것: src/services/notes.rs(create_note, update_note, 영구 삭제, 휴지통 비우기), src/services/search.rs(본문 한 줄), src/db/app.rs(cleanup_pending 키), src/models.rs, src/error.rs, src/lib.rs, 각 mod.rs, src/commands/mod.rs(log_failure), 입력 구조체가 바뀌어 고쳐야 하는 기존 테스트
- 화면: src/api/types.ts(NewSecret), src/api/notes.ts, src/state/useDraft.ts에서 `newSecrets: []`를 보내는 것까지만. 그 때문에 바뀌는 기존 테스트의 기대값
- 명령: create_note·update_note 변경, reveal_secret
- 테스트: TC-SEC-10~20

### 17-2 복사와 정리
- 만들 것: src/platform/clipboard.rs, 테스트
- 고칠 것: Cargo.toml, Cargo.lock, src/state.rs, src/services/secrets.rs, src/db/secrets.rs, src/db/app.rs, src/commands/secrets.rs, src/models.rs, src/error.rs, src/lib.rs, 각 mod.rs, AppState를 만드는 기존 테스트
- 명령: copy_with_secrets, clean_old_text
- 테스트: TC-SEC-21~24

## 범위 밖
- 잠긴 값을 보여 주거나 잠그는 화면(작업 18, 19), delete_auto_backups(작업 20), DB 구조 변경, capabilities, CSP, 문서

## 구현 규칙: 17-1

### 자리 표시
- 찾고 만드는 코드는 services/secrets.rs 한곳에만 둔다. 정규식 crate를 추가하지 않고 글자를 차례로 보는 짧은 함수로 쓴다.
- 번호는 1~15자리이고 0으로 시작하지 않는다. 이 모양이 아니면 자리 표시가 아니라 보통 글자로 보고 그대로 둔다. 시작 글자가 나온 뒤 끝 글자 전에 다시 시작 글자가 나오면 뒤의 것부터 새로 본다.
- 본문을 바꿀 때는 자리 표시 사이의 글자를 앞에서부터 이어 붙여 새 문자열을 만든다. 이미 바꾼 결과를 다시 찾아 바꾸지 않는다(replace를 되풀이하면 다른 번호를 잘못 바꿀 수 있다).

### 저장 (08의 5.3 순서)
- 메모, secret, cleanup_pending을 모두 한 트랜잭션에서 쓴다. 어디서 실패해도 모두 되돌아간다.
- 확인하는 순서: 제목·본문 → 임시 표시와 newSecrets의 짝 → 값의 길이 → 열쇠. 앞의 것이 틀리면 VAULT_LOCKED보다 먼저 알린다.
- 짝: newSecrets의 tempId는 서로 달라야 하고, 본문에 나온 임시 번호의 집합과 정확히 같아야 한다. 같은 임시 표시가 본문에 두 번 나오는 것은 된다. 이때 값은 하나만 저장하고 두 곳이 같은 번호를 쓴다.
- 값은 UTF-8 1~16384바이트. 넘으면 08의 8절 문구. 비었거나 공백뿐이면 VALIDATION(field "body") 「잠글 글자를 선택하세요」. 앞뒤 공백은 지우지 않는다.
- 다른 메모의 표시가 두 번 나와도 한 번만 복제한다. 휴지통에 있는 메모의 값과 detached 상태의 값도 복제할 수 있다. 복제한 줄은 새 메모의 것이고 detached_at은 NULL이다.
- 새 메모에는 「고치기 전 본문」이 없으므로 없는 번호의 표시가 있으면 저장하지 않는다.
- 완성된 본문의 크기(1MB)를 다시 검사한다. 넘으면 전체를 되돌린다.
- detached_at은 max(now, created_at)으로 적는다. 이미 detached인 값의 시각은 바꾸지 않는다.
- 제목과 본문이 같고 newSecrets가 비었으면 지금처럼 아무것도 쓰지 않는다.
- 잠긴 값과 자리 표시가 없는 메모의 저장은 지금과 같은 결과여야 한다. 새 메모의 본문을 두 번 쓰지 않는다.
- notes.rs의 create_note와 update_note는 순서가 그대로 읽히게 짧게 두고, 잠긴 값 처리는 secrets.rs의 함수로 나눈다.

### 삭제
- 영구 삭제와 휴지통 비우기는 메모보다 먼저 그 메모의 secret을 같은 트랜잭션에서 지운다. 다른 메모의 값은 지우지 않는다.
- 앱을 켤 때 detached_at이 있는 줄을 지운다. prepare_database에서 열람 기록을 정리하는 곳 옆에 둔다. 실패해도 앱은 켜지고 단계 이름만 로그에 남긴다.

### 보기와 검색
- reveal_secret: `{ id }` → `{ value }`. 줄이 없으면 SECRET_UNREADABLE, 열쇠를 못 풀면 VAULT_LOCKED, 값을 못 풀거나 UTF-8이 아니면 SECRET_UNREADABLE. 줄이 있는지를 열쇠보다 먼저 본다.
- 평문을 돌려주는 명령은 이것 하나다(K-10). Note, 오류, 다른 명령의 결과에 평문이 들어가지 않는다.
- 검색: 본문의 자리 표시를 `••••••••`로 바꾼 뒤 한 줄을 만든다. 40글자로 자르기 전에 바꿔서 표시가 중간에서 잘리지 않게 한다. SQL은 바꾸지 않는다.

### 비밀 다루기
- NewSecret은 Debug, Clone, Serialize를 붙이지 않고, 사라질 때 값을 0으로 덮는다. 그 때문에 CreateNoteInput과 UpdateNoteInput의 Debug, Clone, Serialize도 뗀다. JSON 계약 테스트는 Deserialize 쪽으로 고친다.
- newSecrets는 필수 항목이다(serde default를 쓰지 않는다).
- reveal_secret의 결과 구조체에도 Debug를 붙이지 않는다.
- log_failure에 SECRET_UNREADABLE을 더한다. 코드만 남기고 번호는 남기지 않는다.

## 구현 규칙: 17-2

### 의존성
- arboard =3.7.0, `default-features = false`. windows의 feature는 클립보드에 필요한 것만 더한다. 다른 crate는 추가하지 않는다.
- API는 짐작하지 말고 받은 crate의 소스(~/.cargo/registry/src)에서 확인한다.

### platform/clipboard.rs
- 얇게 둔다. 두 함수면 충분하다.
  - `write_secret(text: &str) -> Result<u32, ClipboardError>`: arboard의 Windows 확장으로 `ExcludeClipboardContentFromMonitorProcessing`을 함께 넣고, 넣은 뒤의 순번을 돌려준다. 순번이 0이면 바뀌었는지 알 수 없으므로 방금 넣은 것을 비우고 오류로 끝낸다.
  - `clear_if_unchanged(sequence: u32) -> Result<(), ClipboardError>`: **클립보드를 연 다음에 순번을 확인하고**, 같을 때만 비운다. 먼저 확인하고 나중에 열면 그 사이 사용자가 복사한 것을 지울 수 있다. 다른 프로그램이 쓰고 있어 열지 못하면 짧게 쉬며 몇 번만 다시 한다. 어느 길로 끝나도 클립보드를 닫는다.
- unsafe는 가장 좁게 쓰고 `// SAFETY:` 주석을 단다.
- **자동 테스트에서 이 두 함수를 부르지 않는다.** 개발자의 클립보드가 바뀐다. `#[ignore]` 테스트로도 만들지 않는다.

### 복사
- services: text의 표시를 실제 값으로 바꾼 `Zeroizing<String>`을 만드는 함수를 따로 두고 이것을 시험한다. 임시 표시는 newSecrets에서, 저장된 표시는 DB에서 찾는다. 짝이 없으면 SECRET_UNREADABLE. 쓰이지 않은 newSecrets는 무시한다. 하나라도 실패하면 전체 실패.
- 저장된 표시가 없으면 열쇠를 풀지 않는다. 줄이 있는지를 열쇠보다 먼저 본다.
- 문자열이 커지면서 옛 메모리에 평문이 남지 않게 필요한 크기를 먼저 계산해 with_capacity로 만든다.
- Phase 1의 복사(WebView2의 writeText)와 맞추기 위해, 앞에 `\r`이 없는 `\n`은 `\r\n`으로 바꿔 클립보드에 넣는다. 이것도 순수 함수로 두고 시험한다.
- DB 잠금은 값을 읽고 푸는 동안만 잡는다. 클립보드에 쓰는 동안에는 잡지 않는다.
- AppState에 마지막으로 넣은 순번 `Mutex<Option<u32>>`을 둔다. 클립보드에 넣고 순번을 기억하는 동안 이 잠금을 잡아, 거의 동시에 두 번 복사해도 나중 것이 남게 한다. 잠금이 오염되어도 lock_db처럼 계속 쓴다. AppState를 만드는 곳이 많으므로 `AppState::new(conn, path)`를 두고 기존 코드와 테스트가 쓰게 한다.
- 30초는 별도 스레드가 센다. 깨어나면 기억한 순번이 자기 것과 같을 때만 clear_if_unchanged를 부르고, 부른 뒤 기억을 지운다. 「지울지」는 순번만 받는 순수 함수로 판단하고 TC-SEC-22로 시험한다.
- 앱을 닫을 때(RunEvent::Exit)도 기억한 순번이 있으면 clear_if_unchanged를 부른다. DB를 열지 못해 AppState가 없는 경우에도 죽지 않는다(try_state).
- 클립보드 실패는 CLIPBOARD_FAILED. 30초 뒤와 종료 때의 실패는 경고 로그만 남긴다.

### 옛 글자 정리
- clean_old_text: cleanup_pending이 없으면 바로 끝낸다. 있으면 08의 6절 순서(optimize → VACUUM → wal_checkpoint(TRUNCATE))로 하고, 모두 성공하고 busy가 0일 때만 표시를 지운다. 전체를 DB 잠금 하나 안에서 한다.
- 실패하면 CLEANUP_FAILED이고 표시는 남는다. 메모는 이미 저장되어 있다.
- 앱을 켤 때 표시가 있으면 **창을 만든 뒤 별도 스레드에서** 다시 한다.
- get_app_state와 save_app_state의 결과는 바뀌지 않는다.

### 로그
- log_failure에 CLIPBOARD_FAILED와 CLEANUP_FAILED를 더한다.

## 완료 기준
- [ ] 17-1은 TC-SEC-10~20, 17-2는 TC-SEC-21~24가 번호를 적은 주석과 함께 있다
- [ ] 17-1에 더할 테스트: 같은 임시 표시 두 번, 다른 메모의 같은 표시 두 번, 번호 1과 12처럼 앞부분이 같은 표시, 자리 표시 모양이 아닌 특수 글자, 완성된 본문이 1MB를 넘으면 모두 되돌아감, 잠긴 값이 있는 메모의 제목만 고쳐도 값이 그대로
- [ ] TC-SEC-10은 note 테이블뿐 아니라 색인에서도 평문이 검색되지 않는지 본다
- [ ] TC-SEC-23은 임시 폴더의 실제 파일 DB로 한다. 드문 글자로 된 긴 값을 쓰고, recall.db와 -wal의 바이트에서 값 전체와 세 글자 조각을 찾는다. 정리하기 전에는 찾아지고 정리한 뒤에는 없어야 한다. **optimize를 빼면 이 테스트가 실패하는지 직접 확인하고** 원래대로 되돌린다. 확인한 결과를 보고한다
- [ ] TC-SEC-24는 정리를 실제로 실패하게 만들어 확인한다(예: 다른 연결이 읽기 트랜잭션을 잡고 있음). busy_timeout 때문에 오래 걸리지 않게 시험용 연결의 대기 시간을 줄인다
- [ ] Argon2가 필요한 준비는 작은 설정값으로 한다(vault.rs의 안쪽 함수). 테스트용 도우미가 필요하면 `#[cfg(test)]`로 둔다
- [ ] `cargo test`, `cargo test --example seed_dev`, `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check`, `npm test`, `npm run build` 통과

## 작업 환경
- 고칠 수 있는 것은 위 「범위」에서 맡은 부분(17-1 또는 17-2)의 파일뿐이다. AGENTS.md, CLAUDE.md, README.md, docs/, tools/는 고치지 않는다.
- 커밋, 되돌리기, 브랜치 변경, `npm run tauri build`·`build:check`·`dev:app`, 설치 파일 만들기와 실행을 하지 않는다.
- %APPDATA%의 com.recall.desktop, com.recall.desktop.dev 폴더를 열거나 바꾸지 않는다. 시험은 메모리 DB와 임시 폴더로만 한다. PC의 클립보드를 읽거나 바꾸지 않는다.
- 테스트의 값은 모두 지어낸 것을 쓴다.
- 설계와 충돌하거나, 권한·CSP를 넓혀야 하거나, 목록 밖의 의존성이 필요하면 멈추고 묻는다.
- Rust 입문자가 읽을 코드다. 단순한 함수, 한국어 주석. 왜 이 순서인지를 적는다.

## 보고할 것
- 바꾼 파일 목록, 명령 결과(테스트 수), 설계와 다르게 한 부분과 이유, 가정, 남은 문제
````

## 변경 이력

| 날짜 | 버전 | 내용 |
| --- | --- | --- |
| 2026-12-28 | v1 | 최초 작성 |
