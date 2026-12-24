# Codex 프롬프트 05 — 휴지통·홈 백엔드

> 상태: v1 (2026-12-24) · 구현·검증 완료 (2026-12-24) · [구현 계획](plan_261222_구현계획.md)의 작업 05. 워커에게는 참고 문서의 해당 절만 뽑은 발췌본을 함께 준다.

````text
# 작업: 05 휴지통·홈 백엔드

## 참고 문서
- AGENTS.md
- 05 · F-08·F-13·F-14·F-15, 08 · 8.2(Home)·8.4(trash_note ~ empty_trash), 09 · 9.6, 10 · 10.7(즐겨찾기, 자주 본 메모)
- 11 · 11.9, 13 · 13.3·X-3, 14 · TC-NOTE-09, TC-HOME-03·04, TC-TRASH-01 ~ 07

## 목표
메모를 휴지통으로 보내고, 복원하고, 완전히 지우는 명령과 첫 화면 자료를 읽는 명령을 완성한다.
명령: trash_note, restore_note, delete_note_permanently, empty_trash, get_home

**이 프로젝트에서 메모를 실제로 지우는 유일한 작업이다.** 휴지통 밖의 메모는 어떤 경로로도 지워지면 안 된다.

## 범위 (모두 src-tauri/src/ 아래)
- 만들 파일: commands/home.rs, services/trash_tests.rs, services/home_tests.rs
- 고칠 파일: models.rs, error.rs, db/notes.rs, db/home.rs, services/notes.rs, services/home.rs, commands/mod.rs, commands/notes.rs, lib.rs(명령 등록)

## 범위 밖
- 검색 (작업 06). TC-TRASH-01의 검색 제외도 작업 06에서 확인한다.
- 화면(src/), capabilities, tauri.conf.json, build.rs, 의존성, migrations, 문서

## 구현 규칙
- 함수 시그니처
  services/notes.rs
    pub fn trash_note(conn: &mut Connection, id: i64, now: i64) -> Result<(), AppError>;
    pub fn restore_note(conn: &mut Connection, id: i64) -> Result<(), AppError>;
    pub fn delete_note_permanently(conn: &mut Connection, id: i64) -> Result<(), AppError>;
    pub fn empty_trash(conn: &mut Connection) -> Result<EmptyTrashResult, AppError>;
  services/home.rs
    pub fn get_home(conn: &Connection, now: i64) -> Result<Home, AppError>;
- 명령은 { id }를 받는 입력 구조체를 쓴다(예: NoteIdInput). 인자가 없는 명령은 input이 없다. 모양은 기존 commands/와 같게 한다.

### 휴지통 이동·복원
- trash_note: deleted_at = max(now, created_at). 이미 휴지통이면 아무것도 바꾸지 않고 성공(처음 삭제 시각 유지).
- restore_note: deleted_at = NULL. 이미 밖이면 그대로 성공. 메모가 없으면 둘 다 NOT_FOUND 「이미 삭제된 메모입니다」.
- 둘 다 deleted_at만 바꾼다. updated_at, 연결, 즐겨찾기, 열람 기록은 건드리지 않는다.

### 영구 삭제
- 휴지통 조건은 services의 확인과 SQL 두 곳에 모두 둔다.
  - db/notes.rs의 note DELETE는 정확히 두 개만 만든다.
    DELETE FROM note WHERE id = ?1 AND deleted_at IS NOT NULL
    DELETE FROM note WHERE deleted_at IS NOT NULL
  - 지운 행 수를 돌려준다. 한 건 삭제에서 1이 아니면 커밋하지 않고 INTERNAL.
- 순서는 09 · 9.6 그대로 한 트랜잭션: note_view → note_category → note. note_fts는 트리거가 지우므로 직접 건드리지 않는다.
- 비우기의 note_view와 note_category 삭제는 WHERE note_id IN (SELECT id FROM note WHERE deleted_at IS NOT NULL)로 한다.
  한 건 삭제에서 확인 전에 연결이나 열람 기록을 먼저 지우지 않는다.
- PRAGMA foreign_keys를 끄거나 CASCADE를 쓰지 않는다.
- deletedCount는 note 삭제 행 수다. 비어 있으면 0.

### 첫 화면
- favorites: favorited_at 최신순, frequent: 10.7의 SQL. 둘 다 휴지통 제외. 마지막 기준으로 id가 큰 것 먼저.
- 30일은 services/home.rs에 이미 있는 상수를 쓴다. 정확히 30일 된 열람은 포함한다.
- totalNotes는 SQL로 센다.

### 가독성
- 사용자는 Rust 입문자다. 함수마다 무엇을 왜 하는지 한국어 주석을 쓴다. 특히 삭제 순서와 SQL에 휴지통 조건을 다시 두는 이유.
- 함수 사이에 빈 줄, use와 mod는 파일 위에 모은다. BOM과 깨진 글자(???)를 남기지 않는다. 한글이 든 파일은 apply_patch로 고친다.

## 완료 기준
- [ ] 테스트를 먼저 쓴다. 메모리 DB와 now 인자를 쓴다. TC 번호는 아래에 있는 것만, 상황과 기대 결과를 함께 적는다.
  - TC-TRASH-01 ~ 07 (01에서 검색은 제외), TC-NOTE-09의 휴지통 부분, TC-HOME-03, TC-HOME-04
  - TC-TRASH-02는 이동 전과 복원 뒤의 note, note_category, note_view 행 전체를 비교한다.
  - TC-TRASH-05, 07은 남아 있어야 할 메모의 note, note_category, note_view 행 전체가 그대로인지와 검색 색인 정합성
    (INSERT INTO note_fts(note_fts, rank) VALUES('integrity-check', 1))도 확인한다.
  - TC-TRASH-06은 연결과 열람 기록도 그대로인지 확인한다.
  - TC-HOME-03은 횟수순, 같은 횟수의 최근 열람순, 11개 중 10개, 즐겨찾기·휴지통 제외, 정확히 30일과 30일+1ms를 나눠 확인한다.
  - (번호 없음) 한 건 삭제와 비우기 도중 note DELETE가 트리거로 실패하면 메모·연결·열람 기록·색인이 모두 원래대로
  - (번호 없음) db의 한 건 삭제 함수를 휴지통 밖 메모에 직접 불러도 0행이고 메모가 남음
  - (번호 없음) 없는 메모의 네 동작 → NOT_FOUND와 문구
  - (번호 없음) 빈 DB의 get_home, 새 타입의 JSON 모양
- [ ] 기존 테스트 44개를 지우거나 약하게 하지 않는다. 코드가 틀려도 통과하는 테스트가 없는지 스스로 확인한다.
- [ ] 통과해야 하는 명령: src-tauri에서 `cargo test`, `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check`,
  그리고 `npm test`, `npm run build`, `npm run build:check`. 설치 파일은 실행하지 않는다.

## 작업 환경
- 커밋, 되돌리기, 브랜치 변경, `npm run tauri build`, `npm run tauri dev`, 전역 설치를 하지 않는다. .dev가 없는 com.recall.desktop 데이터 폴더에 접근하지 않는다.
- 설계와 충돌하거나, 권한·CSP를 넓혀야 하거나, 범위 밖 파일을 고쳐야 하면 먼저 질문한다.

## 보고할 것
- 바꾼 파일, 설계와 다르게 한 부분과 이유, 가정, 명령 결과, 남은 문제
````

## 변경 이력

| 날짜 | 버전 | 내용 |
| --- | --- | --- |
| 2026-12-24 | v1 | 최초 작성 |
