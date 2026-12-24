# Codex 프롬프트 03 — 메모 백엔드

> 상태: v1 (2026-12-24) · 구현·검증 완료 (2026-12-24) · [구현 계획](plan_261222_구현계획.md)의 작업 03.

````text
# 작업: 03 메모 백엔드 (저장, 수정, 열람, 목록, 즐겨찾기)

## 참고 문서
- AGENTS.md (Rust 규칙, DB 규칙, 테스트)
- docs/plans/plan_261222_구현계획.md 5절, 6절의 03
- docs/plans/plan_261204_05_기능별상세흐름.md 5.1, F-01, F-02, F-04, F-09, 5.8의 S-1·S-5
- docs/plans/plan_261207_08_명령API설계.md 8.1, 8.2, 8.3, 8.4(create_note ~ set_favorite), 8.6
- docs/plans/plan_261207_10_테이블상세명세.md 10.1 ~ 10.4, 10.7
- docs/plans/plan_261207_11_명령호출시퀀스.md 11.2, 11.4, 11.6, 11.8
- docs/plans/plan_261222_12_인증및권한.md 12.7
- docs/plans/plan_261222_13_오류및예외처리.md 13.2 ~ 13.4, 13.9의 X-1·X-3·X-7
- docs/plans/plan_261222_14_테스트시나리오.md 14.1, 14.3, 14.4

## 목표
메모를 저장·수정·열람하고, 목록을 읽고, 즐겨찾기를 바꾸는 명령 5개를 Rust에서 완성한다.
명령: create_note, update_note, get_note, list_notes, set_favorite. 화면은 아직 없으므로 테스트로 확인한다.

## 범위 (모두 src-tauri/src/ 아래)
- 만들 파일: models.rs, db/notes.rs, db/categories.rs, services/notes.rs, commands/mod.rs, commands/notes.rs
- 고칠 파일: lib.rs(모듈, 명령 등록), error.rs, db/mod.rs(모듈 선언만), db/home.rs, services/mod.rs, state.rs(테스트)
- 테스트가 길면 services/notes_tests.rs처럼 파일을 나눠도 된다.

## 범위 밖
- 분류를 만들고 바꾸는 기능, set_note_categories, remove_note_from_category (작업 04)
- 휴지통 이동·복원·영구 삭제, get_home (작업 05), 검색 (작업 06)
- 이 작업의 코드에는 note를 DELETE하는 SQL이 없어야 한다.
- 화면(src/), capabilities, tauri.conf.json, build.rs, 의존성, migrations, 문서. 바꿀 필요가 없다.

## 구현 규칙

### 이름과 타입
- 구현 계획 6절 03의 함수 시그니처를 그대로 쓴다.
- models.rs: Note, NoteSummary, CategoryPath, Category, ListRef와 명령 5개의 입력 구조체
  (CreateNoteInput, UpdateNoteInput, GetNoteInput, ListNotesInput, SetFavoriteInput). 나머지 타입은 뒤 작업에서 만든다.
  필드는 08 · 8.2, 8.3 그대로 camelCase. ListRef는 8.2에 적힌 serde 속성을 쓴다.
- 명령은 `#[tauri::command(async)]`를 붙인 일반 fn이고 인자는 input과 State<AppState>. lib.rs의 invoke_handler에 등록한다.

### error.rs
- AppError::Validation의 field를 Option<&'static str>로 바꾼다.
- AppError::Internal에 SQLite 확장 결과 코드(Option<i32>)를 함께 담는다. 로그에만 쓰고 화면으로 보내는 JSON에는 넣지 않는다.
  JSON 모양은 지금처럼 { code, message, field }다.
- 이번에 쓰는 문구를 13.3의 글자 그대로 이름 있는 상수로 둔다. NOT_FOUND와 NOTE_IN_TRASH는 저장할 때와 그 밖의 동작에서 문구가 다르다.

### commands
- commands/mod.rs
  - now_ms() -> i64. lib.rs에 있는 현재 시각 계산을 이리로 옮기고 lib.rs도 이것을 쓴다.
  - 실패 로그 함수 하나. INTERNAL, OPEN_FAILED, EXPORT_FAILED일 때만 명령 이름, 오류 코드, SQLite 결과 코드를 남긴다.
    VALIDATION이나 NOT_FOUND 같은 정상적인 거절은 남기지 않는다. 제목, 본문, 입력 구조체, 오류 문장은 남기지 않는다.
- 명령 함수는 now 구하기 → state.lock_db() → 서비스 호출 → 실패 로그만 한다. 검증과 SQL을 넣지 않는다.

### services/notes.rs
- 검증 함수 하나를 create_note와 update_note가 함께 쓴다. 제목은 trim한 값으로 검사하고 저장한다. 글자 수는 chars().count(), 본문은 바이트 수(len()).
  본문은 줄바꿈(\r\n 포함)과 앞뒤 공백을 바꾸지 않는다. 빈 본문도 저장된다.
- 제목·본문 검증은 트랜잭션 전에, 존재·휴지통 확인은 트랜잭션 안에서 한다.
- create_note: note INSERT, 분류가 있으면 연결, Note 다시 읽기를 한 트랜잭션으로. 없는 분류면 연결만 건너뛴다.
  분류가 「없음」인 경우만 건너뛴다. 조회나 연결 INSERT가 SQL 오류로 실패하면 전체를 롤백한다.
- update_note: 같은 내용이면 UPDATE하지 않는다. 바뀌면 updated_at = max(now, created_at).
- set_favorite: 켜기는 favorited_at = max(now, created_at), 이미 즐겨찾기면 시각 유지. updated_at은 바꾸지 않는다.
- get_note: 휴지통 메모도 읽는다. recordView이고 휴지통 밖이며 최근 10분 안 열람이 없으면 note_view에 한 건 추가한다.
  경계는 10.7의 SQL(viewed_at >= now - 600000이면 추가하지 않음)을 따른다.
  열람 기록 조회·추가가 실패해도 메모는 돌려준다. 편의 기능 때문에 메모를 못 보면 안 된다.
  이때 단계 이름과 SQLite 결과 코드만 tracing::warn으로 남긴다. 메모 자체를 읽지 못한 오류는 그대로 돌려준다.
- list_notes: 08 · 8.4의 표. 분류가 없으면 NOT_FOUND 「이미 삭제된 분류입니다」.
  home은 VALIDATION, field는 null, 문구는 「문제가 생겼습니다. 다시 시도해 주세요」.
- 분류 경로(CategoryPath): db::categories::list_all로 전체를 읽고 Rust에서 부모를 따라 올라가 만든다(K-8, 재귀 SQL 금지).
  names는 최상위부터. 여러 경로는 소문자로 바꾼 이름 경로 순서로 정렬하고, 같으면 id 순.
  부모 정보가 잘못되어 순환이 있어도 무한 반복하지 않게 한다.
  연결된 분류가 없으면 전체 분류를 읽지 않는다.

### db
- SQL 실행과 행 변환만 한다. 오류는 rusqlite::Result로 돌려준다. 모두 파라미터 바인딩을 쓴다.
- 목록 조회는 본문을 읽지 않는다. 정렬 시각이 같으면 id가 큰 것이 먼저다.
- 10분은 이름 있는 상수로 services에 둔다.

### 가독성
- 사용자는 Rust 입문자다. 공개 함수와 순서가 중요한 곳에 「무엇을, 왜」를 한국어 주석으로 적는다. 함수 사이에 빈 줄을 넣는다.
- 제네릭, 명시적 수명, 매크로 정의, 트레이트 객체를 새로 만들지 않는다. 파일에 BOM을 넣지 않는다.

## 완료 기준
- [ ] 테스트를 먼저 쓰고 실패를 확인한 뒤 구현한다. 테스트는 open_in_memory_for_test()를 쓰고 시각은 now로 넘긴다.
  분류가 필요하면 SQL로 직접 넣는다. TC 번호는 아래에 있는 것만 주석에 적는다.
  - TC-NOTE-01 ~ TC-NOTE-08, TC-NOTE-10: 14.3의 내용 그대로. 바뀌지 않아야 할 것(다른 메모, 생성 시각, 즐겨찾기, 연결)도 확인한다.
  - TC-NOTE-09: 이번에는 수정과 즐겨찾기만. 휴지통은 작업 05.
  - TC-NOTE-11: 테스트 DB에 note_category INSERT를 RAISE(ABORT)로 막는 트리거를 만들어 실패시킨다. note와 검색 색인에 행이 남지 않음
  - TC-HOME-01, TC-HOME-02: 9분 59초, 정확히 10분, 10분 1초를 모두 확인한다. 휴지통 메모는 SQL로 deleted_at을 넣어 만든다.
  - TC-APP-10: 잠금을 잡은 채 panic한 뒤 create_note가 성공 (state.rs의 기존 테스트를 넓힌다)
  - (번호 없음) 본문이 빈 메모, \r\n이 든 본문이 그대로 저장되고 읽힘
  - (번호 없음) 수정하면 검색 색인도 바뀜: 새 단어로 MATCH되고 이전 단어로는 안 됨
  - (번호 없음) list_notes 네 종류: 정렬, 휴지통 제외, 직접 연결된 메모만(하위 분류 메모 제외), 미분류, 없는 분류, home
  - (번호 없음) 분류 경로: 3단계 이름 순서, 여러 경로의 정렬, 순환이 있어도 끝남
  - (번호 없음) note_view INSERT가 트리거로 실패해도 get_note가 메모를 돌려줌
  - (번호 없음) JSON 모양: Note, NoteSummary, ListRef 네 종류, 입력 구조체의 camelCase와 null. Internal의 SQLite 코드가 JSON에 없음
- [ ] 통과해야 하는 명령: `npm test`, `npm run build`, src-tauri에서 `cargo test`,
  `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check`. 기존 테스트 17개를 지우거나 약하게 하지 않는다.
- [ ] `npm run build:check`가 성공한다. 만들어진 설치 파일은 실행하지 않는다.

## 작업 환경
- 커밋, 되돌리기(git restore, reset, stash, checkout), 브랜치 변경을 하지 않는다.
- `npm run tauri build`와 `npm run tauri dev`를 실행하지 않는다. .dev가 없는 com.recall.desktop 데이터 폴더를 만들거나 읽지 않는다.
- 긴 빌드는 끝날 때까지 기다린다. 전역 설치를 하지 않는다.
- 설계와 충돌하거나, 권한·CSP를 넓혀야 하거나, 범위 밖 파일을 고쳐야 하면 먼저 질문한다.

## 보고할 것
- 바꾼 파일 목록
- 설계 문서와 다르게 한 부분과 이유, 가정, 남은 문제
- 완료 기준 항목별 결과(통과 / 실패 / 확인하지 못함)와 실행한 명령의 결과
````

## 변경 이력

| 날짜 | 버전 | 내용 |
| --- | --- | --- |
| 2026-12-24 | v1 | 최초 작성 |
