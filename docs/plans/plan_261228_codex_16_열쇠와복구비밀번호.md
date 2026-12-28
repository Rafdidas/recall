# Codex 프롬프트 16 — 열쇠와 복구 비밀번호 백엔드

> 상태: v1 (2026-12-28) · 구현·검증 완료 · [Phase 2 구현 계획](plan_261228_p2_14_테스트와구현계획.md)의 작업 16.

````text
# 작업: 16 열쇠와 복구 비밀번호 백엔드

## 참고 문서
- AGENTS.md
- docs/plans/plan_261228_p2_08_암호화와저장.md: 1, 2, 4, 5.1, 5.2, 8, 9절 (SQL, 이름, 타입, 문구의 기준)
- docs/plans/plan_261228_p2_14_테스트와구현계획.md: 2절의 「16」, 3절의 TC-SEC-01~09
- docs/plans/plan_261228_p2_02_요구사항정책.md: R-28~R-31, N-07~N-12

## 목표
데이터 열쇠를 만들어 Windows 계정(DPAPI)과 복구 비밀번호 두 가지로 잠가 저장하고, 둘 중 하나로 다시 연다. 기존 DB는 버전 2로 안전하게 올라간다. 아직 메모의 값을 잠그지는 않는다.

## 범위
- 만들 것: src-tauri/migrations/0002_secret.sql, src/crypto.rs, src/platform/mod.rs, src/platform/dpapi.rs, src/db/vault.rs, src/services/vault.rs, src/commands/vault.rs (모두 src-tauri 아래), 테스트
- 고칠 것: Cargo.toml, Cargo.lock, src/db/mod.rs, src/error.rs, src/models.rs, src/lib.rs, 각 mod.rs, src/commands/mod.rs(log_failure), 버전 1을 가정한 기존 테스트
- 명령: get_vault_status, set_recovery_password, unlock_vault
## 범위 밖
- 화면(src/), 메모 저장·검색·영구 삭제의 변경, 잠긴 값의 저장·복사·보기·정리, delete_auto_backups, 클립보드와 arboard(작업 17), capabilities, CSP, 문서

## 구현 규칙

### 의존성
- chacha20poly1305 =0.11.0, argon2 =0.6.0, getrandom =0.4.4, zeroize =1.9.2, windows =0.62.2(필요한 feature만). arboard는 이번에 넣지 않는다. 다른 crate는 추가하지 않는다. 필요하면 멈추고 묻는다.
- API는 짐작하지 말고 받은 crate의 소스와 문서(~/.cargo/registry/src)에서 그 버전의 것을 확인한다.
- 개발 빌드에서 Argon2가 매우 느리므로 Cargo.toml에 argon2와 그 해시 crate(blake2)의 `[profile.dev.package.*] opt-level = 3`을 둔다.

### DB (db/mod.rs)
- 0002_secret.sql은 설계 4절의 SQL을 그대로 쓴다. 0001_init.sql은 바꾸지 않는다. LATEST_VERSION은 2.
- 버전 1 DB는 지금 있는 규칙대로 백업에 성공한 뒤에만 올린다. 이 흐름을 새로 만들지 않는다.
- 기존 테스트의 기대 버전은 새 버전에 맞게 고치되, 확인하던 규칙을 약하게 만들지 않는다. 지금 테스트의 「버전 2로 올리는 가짜 마이그레이션」은 버전 번호가 겹치므로 의미가 유지되게 조정한다.

### crypto.rs
- 함수 모양은 구현 계획 2절의 「16」을 따른다. DB, Windows, Tauri를 모른다. nonce는 부를 때마다 getrandom으로 새로 만든다.
- 열기에 실패하면 이유를 구분하지 않고 오류 하나로 돌려준다. unwrap과 expect를 쓰지 않는다. 열쇠와 풀어 낸 값은 Zeroizing으로 감싼다. 중간에 생기는 복사본도 남기지 않는다.

### platform/dpapi.rs
- CryptProtectData / CryptUnprotectData. 현재 사용자(LOCAL_MACHINE 금지), CRYPTPROTECT_UI_FORBIDDEN, 추가값(entropy) `recall-vault-v1`.
- 돌려받은 메모리는 성공했을 때 LocalFree로 해제한다. 푼 결과는 해제하기 전에 0으로 덮는다.
- unsafe는 이 파일 안에서 가장 좁게 쓰고 `// SAFETY:` 주석을 단다. 바깥에는 안전한 함수만 보인다.

### services/vault.rs
- 다루는 상태: notSet(vault 줄 없음), ready(windows_blob이 풀림), needsPassword(줄은 있으나 못 풂).
- `data_key(conn: &Connection) -> Result<DataKey, AppError>`: notSet과 needsPassword 모두 VAULT_LOCKED. 작업 17이 쓴다.
- 열쇠를 AppState나 전역에 보관하지 않는다(W-7).
- set_recovery_password: 12자(글자 수, chars) 미만이면 VALIDATION, field "password". 공백을 지우지 않는다. notSet이면 새 열쇠를 만들고, ready면 같은 열쇠를 새 비밀번호로 다시 잠근다(salt와 nonce는 새로). needsPassword면 VAULT_LOCKED이고 DB는 그대로다.
- unlock_vault: 틀리면 WRONG_PASSWORD이고 DB는 그대로. 맞으면 DPAPI로 다시 잠가 windows_blob만 바꾼다. notSet이면 VAULT_LOCKED.
- 저장된 kdf 설정값으로 계산한다. 새로 정할 때의 값은 256MiB, 3회, 병렬 1. **DB에서 읽은 설정값이 터무니없이 크면(메모리 1GiB 초과, 반복 20회 초과) 계산하지 않고 VAULT_FAILED로 끝낸다.** 손상된 파일이 앱을 멈추게 하지 않기 위해서다.
- **저장 직전에 두 잠긴 열쇠를 실제로 다시 풀어 보고, 원래 열쇠와 같을 때만 저장한다(W-9).** 아니면 VAULT_FAILED이고 DB는 그대로.
- **Argon2 계산 동안 DB 잠금을 잡지 않는다(W-10).** 읽기 → 잠금 해제 → 계산 → 다시 잠그고 쓰기. 그 사이 vault 줄이 바뀌었으면 덮어쓰지 않고 VAULT_FAILED로 끝낸다. AppState는 Tauri 타입이 아니므로 서비스 함수가 `&AppState`를 받아 직접 잠가도 된다.
- 시각은 now로 받고 updated_at에는 max(now, created_at)을 저장한다.
- get_vault_status: secretCount는 detached_at이 NULL인 secret 수, autoBackupCount는 DB 폴더의 backups에서 앱이 만든 이름(db/mod.rs의 backup_date 규칙)의 일반 파일 수. backups 폴더가 없으면 0. 폴더를 읽지 못해도 명령은 실패하지 않고 0.

### 오류와 로그
- 08 문서 8절의 코드와 문구로 AppError에 VAULT_LOCKED, WRONG_PASSWORD, VAULT_FAILED를 더한다. 나머지 코드는 쓰는 작업에서 더한다.
- log_failure는 VAULT_FAILED만 기록한다. VAULT_LOCKED와 WRONG_PASSWORD는 예상되는 거절이라 기록하지 않는다. crate의 오류 문장을 로그나 화면에 넣지 않는다.
- 비밀번호를 받는 입력 구조체에는 Debug와 Serialize를 붙이지 않는다. 받은 비밀번호는 바로 Zeroizing으로 감싼다.

### 그 밖
- Rust 입문자가 읽을 코드다. 단순한 함수, 한국어 주석. 왜 이 순서인지, 왜 unsafe가 안전한지를 적는다.

## 완료 기준
- [ ] TC-SEC-01~09가 번호를 적은 주석과 함께 있다. 여기에 더해: 설정값이 터무니없는 DB → 바로 VAULT_FAILED, 계산하는 사이 vault 줄이 바뀐 경우 → 덮어쓰지 않음, 실제로 쓰는 설정값이 256MiB·3회임을 확인하는 테스트
- [ ] 테스트마다 256MiB를 쓰면 느리고 메모리를 많이 쓴다. 설정값을 인자로 받는 안쪽 함수로 작은 값을 써서 시험하고, 실제 값으로는 한 번만 시험한다. `cfg(test)`로 제품 코드의 값을 바꾸지 않는다.
- [ ] `cargo test`, `cargo test --example seed_dev`, `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check`, `npm test`, `npm run build` 통과
- [ ] `cargo tree -d`에서 windows crate의 버전이 이번 작업 때문에 늘지 않았는지 보고한다

## 작업 환경
- 고칠 수 있는 것은 위 「범위」의 파일뿐이다. AGENTS.md, CLAUDE.md, README.md, docs/, tools/는 고치지 않는다.
- 커밋, 되돌리기, 브랜치 변경, `npm run tauri build`·`build:check`·`dev:app`, 설치 파일 만들기와 실행을 하지 않는다.
- %APPDATA%의 com.recall.desktop, com.recall.desktop.dev 폴더를 열거나 바꾸지 않는다. 시험은 메모리 DB와 임시 폴더로만 한다. PC의 클립보드를 읽거나 바꾸지 않는다.
- 설계와 충돌하거나, 권한·CSP를 넓혀야 하거나, 목록 밖의 의존성이 필요하면 멈추고 묻는다.

## 보고할 것
- 바꾼 파일 목록, 명령 결과(테스트 수), 설계와 다르게 한 부분과 이유, 가정, 남은 문제
````

## 변경 이력

| 날짜 | 버전 | 내용 |
| --- | --- | --- |
| 2026-12-28 | v1 | 최초 작성 |
