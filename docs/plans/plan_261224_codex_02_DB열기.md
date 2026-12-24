# Codex 프롬프트 02 — DB 열기, 마이그레이션, 자동 백업, 로그

> 상태: v1 (2026-12-24) · 구현·검증 완료 (2026-12-24) · [구현 계획](plan_261222_구현계획.md)의 작업 02.

````text
# 작업: 02 DB 열기, 마이그레이션, 자동 백업, 로그

## 참고 문서
- AGENTS.md
- docs/plans/plan_261222_구현계획.md 3절, 4절, 6절의 02
- docs/plans/plan_261207_08_명령API설계.md 8.6
- docs/plans/plan_261207_09_DB설계.md 9.1
- docs/plans/plan_261207_10_테이블상세명세.md 10.8 (SQL 전문)
- docs/plans/plan_261207_11_명령호출시퀀스.md 11.3.1
- docs/plans/plan_261222_12_인증및권한.md 12.7
- docs/plans/plan_261222_13_오류및예외처리.md 13.2, 13.3, 13.4, 13.7, 13.8
- docs/plans/plan_261222_14_테스트시나리오.md 14.1, 14.2
- docs/plans/plan_261222_15_배포및운영.md 15.1, 15.5, 15.8, 15.9

## 목표
앱을 켜면 데이터 폴더의 recall.db를 안전하게 열고(없으면 만들고) 최신 구조로 맞춘 뒤 메인 창을 띄운다.
열지 못하면 원본 파일을 지우거나 새로 만들지 않고, 이유를 알린 뒤 끝낸다.

## 범위
- 만들 파일: src-tauri/migrations/0001_init.sql, src-tauri/src/의 error.rs, state.rs, logging.rs,
  db/mod.rs, db/home.rs, services/mod.rs, services/home.rs
- 고칠 파일: src-tauri/src/lib.rs, src-tauri/Cargo.toml, src-tauri/Cargo.lock
- 테스트는 각 모듈의 #[cfg(test)]에 둔다. db/mod.rs가 길어지면 db/tests.rs로 나눠도 된다.

## 범위 밖
- Tauri 명령, models.rs, commands/ (작업 03부터)
- 화면(src/), capabilities, tauri.conf.json, CSP, package.json. 이 작업에서는 바꿀 필요가 없다.
- 문서(AGENTS.md, CLAUDE.md, README.md, docs/)

## 구현 규칙

### 의존성 (모두 `=`로 고정)
- rusqlite 0.43.0(bundled), rusqlite_migration 2.9.0, serde 1.0.230(derive), thiserror 2.0.24, tracing 0.1.45,
  tracing-subscriber 0.3.24, tracing-appender 0.2.6, chrono 0.4.46, tauri-plugin-dialog 2.9.0.
  dev-dependencies: tempfile 3.27.0, serde_json 1.0.157(직렬화 테스트용)
- rusqlite를 0.44로 올리지 않는다. 버전이 맞지 않으면 가까운 버전으로 바꾸고 보고한다.
- tracing-subscriber는 default-features = false로 두고 registry, fmt, std만 켠다.
  tracing-log 기능을 켜면 다른 라이브러리가 남기는 문장(SQL 등)이 로그 파일에 섞인다.
- 모듈은 lib.rs에서 `pub mod`로 연다(작업 15의 examples에서도 쓴다). dead_code 경고를 allow로 덮지 않는다.

### error.rs
- AppError: 08 · 8.6의 코드 10개를 variant로 갖는 thiserror enum. 화면으로는 { code, message, field }로 직렬화한다.
  field는 VALIDATION일 때만 "title" | "body" | "name", 나머지는 null.
- 상황에 따라 문구가 달라지는 코드(VALIDATION, NOT_FOUND, NOTE_IN_TRASH, EXPORT_FAILED, INTERNAL)는
  문구를 담고, 문구가 하나뿐인 코드는 고정 문구를 쓴다. 문구는 13의 글자 그대로 error.rs 한 파일에 둔다.
  이번 작업에서 쓰지 않는 상황별 문구를 미리 다 만들지 않아도 된다. 뒤 작업이 추가한다.
- impl From<rusqlite::Error> for AppError: 13.4의 표대로 INTERNAL과 문구로 바꾼다.
  라이브러리 오류 문장은 어디에도 담지 않는다. 고유 색인 위반(DUPLICATE_NAME)은 작업 04에서 한다.

### state.rs
- 구현 계획 6절 02의 AppState와 lock_db() 그대로(X-7).

### db/mod.rs
- 구현 계획 6절 02의 OpenError, open, open_with, open_in_memory_for_test 이름과 타입 그대로.
  open은 실제 마이그레이션 목록으로 open_with를 부르기만 한다.
- open_with의 순서
  1. 연결을 연다. 파일이 없으면 만들어진다. 폴더는 여기서 만들지 않는다(lib.rs가 한다).
  2. 아무것도 설정하지 않은 채 user_version을 읽는다. latest보다 크면 TooNew로 끝낸다.
     이때 연결을 닫으면 SQLite가 남아 있던 -wal을 recall.db에 합치면서 파일을 바꿀 수 있다.
     그래서 버전을 읽기 전에 SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE를 켜고, 버전 확인을 통과하면 다시 끈다.
     이 설정은 연결에만 적용되고 파일을 바꾸지 않는다.
  3. PRAGMA 4개를 설정한다(09 · 9.1).
  4. user_version이 1 이상이고 latest보다 작으면 자동 백업한다. 실패하면 BackupFailed로 끝내고 마이그레이션하지 않는다.
  5. 마이그레이션한다. 실패하면 MigrationFailed.
  6. 검색 색인을 점검하고, 오류면 재구축한다(15.8). 재구축도 실패하면 로그만 남기고 계속한다.
     테스트용 마이그레이션 목록에도 note_fts가 있도록 0001_init.sql을 첫 항목으로 쓴다.
- 어느 단계든 SQLite 결과가 CORRUPT나 NOTADB면 Corrupt. 1~3의 나머지 실패는 CannotOpen.
- 어떤 실패 경로에서도 recall.db, -wal, -shm을 지우거나 이름을 바꾸거나 새로 만들지 않는다.
- 자동 백업(15.5)
  - 위치는 db 파일과 같은 폴더의 backups/. 없으면 만든다.
  - 이름 recall-v<이전 버전>-YYYYMMDD-HHmmss.db. 시각은 now를 chrono로 현지 시각으로 바꾼 값이다.
  - 같은 이름의 파일이 이미 있으면 덮어쓰거나 지우지 말고 BackupFailed.
  - `VACUUM INTO ?1`로 만든다. 도중에 실패하면 이번에 만들다 만 파일만 지운다.
  - 성공한 뒤 최신 5개만 남긴다. 이름이 위 형식과 정확히 맞는 파일만 대상이다. 사용자가 넣어 둔 다른 파일은 건드리지 않는다.
    최신 여부는 이름 전체가 아니라 날짜·시각 부분으로 비교한다(이름순이면 v10이 v2보다 앞선다). 방금 만든 백업은 절대 지우지 않는다.
  - 오래된 백업을 지우지 못하면 로그만 남기고 계속한다.
- db 모듈은 Tauri 타입을 쓰지 않는다.

### db/home.rs, services/home.rs
- db::home에 viewed_at < 기준 시각을 지우는 함수, services::home::prune_views(conn, now) -> Result<usize, AppError>.
  30일은 이름 있는 상수(2_592_000_000ms). 정확히 30일 된 기록은 남긴다.

### logging.rs
- app_log_dir()에 하루 한 파일, 14개 보관, 이름 앞 recall, 끝 log(15.9). 배포 INFO, 디버그 DEBUG.
- 이 크레이트(recall_lib)의 로그만 남긴다. tracing_subscriber::filter::Targets를 쓴다.
- 앱이 바로 끝나는 경우에도 마지막 줄이 남도록 tracing_appender::non_blocking을 쓰지 않고 파일에 바로 쓴다. ANSI 색 코드는 끈다.
- 초기화에 실패해도 앱은 계속 시작한다. panic하지 않는다.
- panic hook: 파일 이름과 줄 번호만 로그에 남긴다. panic 문장은 남기지 않는다. 디버그 빌드에서는 기존 hook도 이어서 부른다.
- 로그에 SQLite 오류 문장, SQL, 데이터 파일 경로를 남기지 않는다. 실패하면 단계 이름과 SQLite 확장 결과 코드(숫자)만 남긴다.
  `{err}`나 `{err:?}`로 라이브러리 오류를 통째로 남기지 않는다.
- INFO: 앱 시작(앱 버전), DB 버전, 마이그레이션(이전 → 새 버전), 자동 백업 결과, 색인 재구축 결과, 종료.
  종료는 RunEvent::Exit에서 남긴다. 이를 위해 lib.rs의 .run(...)을 .build(...)와 .run(콜백)으로 나눈다.

### lib.rs
- 플러그인 순서: single-instance(가장 먼저) → window-state → dialog. 화면 권한(capabilities)은 추가하지 않는다.
- setup 순서: 식별자 검사(지금 그대로 맨 앞) → 로그 → 데이터 폴더 생성 → now 구하기 → db::open → prune_views → app.manage → 메인 창 생성.
- prune_views가 실패하면 로그만 남기고 계속한다.
- 데이터 폴더를 만들 수 없거나 db::open이 실패하면
  - 메인 창을 만들지 않는다. 13.7의 문구와 둘째 줄의 데이터 파일 경로를 담은 오류 대화상자를 tauri-plugin-dialog의
    show(콜백)으로 띄우고, 콜백에서 app.exit(1)을 부른다. blocking_show는 쓰지 않는다. 제목은 창 제목과 같다.
  - setup은 Ok(())를 돌려주어 대화상자가 떠 있을 동안 앱이 살아 있게 한다.
- OpenError마다의 문구는 error.rs에 둔다.
- setup이 길어지면 이름 있는 함수로 나눈다(예: 메인 창 만들기, 시작 실패 알리기).

### 가독성
- 사용자는 Rust 입문자다. 공개 함수와 순서가 중요한 곳에 「무엇을, 왜」를 한국어 주석으로 적는다.

## 완료 기준
- [ ] 테스트를 먼저 쓰고 실패를 확인한 뒤 구현한다. TC 번호는 아래에 있는 것만 주석에 적고 새로 만들지 않는다.
  - TC-APP-01: 저장 → 연결 닫기 → 다시 열기 → 내용 동일. 두 번 열어도 데이터와 user_version이 그대로
  - TC-APP-02: user_version이 앱보다 큰 DB → TooNew, recall.db의 바이트가 그대로.
    일반 저널 DB와, 합쳐지지 않은 -wal이 남아 있는 WAL DB 두 경우를 모두 확인한다.
    뒤의 경우는 연결을 연 채로 db와 -wal을 다른 폴더에 복사해 만든다. -wal의 바이트도 그대로여야 한다.
  - TC-APP-03: SQLite가 아닌 파일 → Corrupt, 바이트 그대로
  - TC-APP-18: 이전 버전 DB → 백업이 생긴 뒤 마이그레이션, 백업의 user_version과 내용은 이전 상태.
    새 DB와 최신 DB면 백업 없음. 6번째 백업 뒤 최신 5개만 남고, 형식이 다른 파일은 남음. v2와 v10이 섞여도 시각 기준으로 남김
  - TC-APP-19: backups 자리에 일반 파일을 두어 쓸 수 없게 함 → BackupFailed, user_version과 내용 그대로
  - TC-APP-20: 색인을 일부러 비운 DB 열기 → 자동 재구축 후 MATCH로 검색됨
  - TC-HOME-05: 30일 지난 기록만 지워짐. 정확히 30일 된 기록과 메모는 남음
  - (번호 없음) 두 번째 마이그레이션 SQL이 실패 → MigrationFailed, user_version과 메모 그대로, 백업은 있음
  - (번호 없음) 같은 이름의 백업이 이미 있음 → BackupFailed, 기존 백업 바이트 그대로
  - (번호 없음) 연결을 열면 foreign_keys=1, journal_mode=wal, synchronous=1, busy_timeout=5000
  - (번호 없음) AppError 직렬화 모양(VALIDATION의 field, INTERNAL의 null)과 13.4 표의 문구 변환
  - (번호 없음) 잠금을 잡은 스레드가 panic한 뒤에도 lock_db로 DB를 쓸 수 있음 (X-7)
- [ ] 테스트는 tempfile 폴더나 메모리 DB만 쓴다. sleep과 실제 시계를 쓰지 않는다.
- [ ] 0001_init.sql이 10 · 10.8의 SQL과 글자까지 같다.
- [ ] 통과해야 하는 명령: `npm test`, `npm run build`, src-tauri에서 `cargo test`,
  `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check`
- [ ] `npm run build:check`가 성공한다. 만들어진 설치 파일은 실행하지 않는다.
- [ ] `npm run dev:app`: 창이 뜨고 %APPDATA%\com.recall.desktop.dev\recall.db와
  %LOCALAPPDATA%\com.recall.desktop.dev\logs\의 로그 파일이 생긴다. 확인한 뒤 앱을 닫는다.
  대화상자를 띄우는 실패 상황은 Claude가 따로 확인하므로 데이터 폴더의 파일을 일부러 망가뜨리지 않는다.

## 작업 환경
- 커밋, 되돌리기(git restore, reset, stash, checkout), 브랜치 변경을 하지 않는다.
- `npm run tauri build`와 `npm run tauri dev`를 실행하지 않는다. 설치 파일을 실행하지 않는다.
- com.recall.desktop(.dev 없음) 데이터 폴더를 만들거나 읽지 않는다.
- rusqlite의 bundled SQLite와 배포 빌드는 처음에 몇 분 걸릴 수 있다. 멈춘 것으로 보고 중단하지 말고 끝날 때까지 기다린다.
- 고정된 Rust 1.100.1 툴체인과 위 의존성 내려받기는 허용한다. 그 밖의 전역 설치는 하지 않는다.
- 설계와 충돌하거나, 권한·CSP를 넓혀야 하거나, 범위 밖 파일을 고쳐야 하면 먼저 질문한다.

## 보고할 것
- 바꾼 파일 목록, 실제로 고정된 버전
- 설계 문서와 다르게 한 부분과 이유, 가정, 남은 문제
- 완료 기준 항목별 결과(통과 / 실패 / 확인하지 못함)와 실행한 명령의 결과
````

## 변경 이력

| 날짜 | 버전 | 내용 |
| --- | --- | --- |
| 2026-12-24 | v1 | 최초 작성 |
