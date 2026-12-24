# Codex 프롬프트 06 — 검색 백엔드

> 상태: v1 (2026-12-24) · 구현·검증 완료 (2026-12-24) · [구현 계획](plan_261222_구현계획.md)의 작업 06. 워커에게는 참고 문서의 해당 절만 뽑은 발췌본을 함께 준다.

````text
# 작업: 06 검색 백엔드

## 참고 문서
- AGENTS.md
- 05 · F-07, 08 · 8.2(검색)·8.5(search_notes), 10 · 10.7(검색), 11 · 11.7, 13 · 13.8·X-5
- 14 · TC-SRCH-01 ~ 10, TC-TRASH-01의 검색 제외

## 목표
제목과 본문에서 검색어가 든 메모를 찾아 주변 본문과 함께 돌려주는 명령 search_notes를 완성한다.
한글, 1~2글자, 기호가 든 검색어도 오류 없이 글자 그대로 찾는다.

## 범위 (모두 src-tauri/src/ 아래)
- 만들 파일: db/search.rs, services/search.rs, services/search_tests.rs, commands/search.rs
- 고칠 파일: models.rs, db/mod.rs, services/mod.rs, commands/mod.rs, lib.rs(명령 등록)
- 정리만 할 파일: db/notes.rs, db/home.rs, services/home.rs (아래 「정리」)

## 범위 밖
- 화면(src/), capabilities, tauri.conf.json, build.rs, 의존성, migrations, 문서
- 단어별 AND 검색, 관련도 점수, 결과 캐시

## 구현 규칙
- 함수 시그니처
  services/search.rs
    pub fn search_notes(conn: &Connection, input: SearchInput) -> Result<SearchResult, AppError>;
    fn make_snippet(body: &str, query: &str) -> Snippet;
  db/search.rs (TC-SRCH-03이 두 방식을 직접 비교한다)
    pub fn search_like(conn: &Connection, query: &str) -> rusqlite::Result<Vec<SearchRow>>;
    pub fn search_fts(conn: &Connection, query: &str) -> rusqlite::Result<Vec<SearchRow>>;
- 명령은 { query }를 받는 SearchInput 하나를 받는다. 모양은 기존 commands/와 같게 한다.
- models.rs의 SearchResult, SearchResultItem, Snippet은 08의 타입과 JSON 모양이 같아야 한다.
  Rust에서 match는 예약어다. 필드 이름은 matched로 하고 #[serde(rename = "match")]를 붙인다.
- SearchRow는 db/search.rs에 두고 NoteSummary, 본문, in_title만 담는다.

### 방식 선택과 이스케이프
- 검색어는 services에서 trim한다. 빈 문자열이면 DB를 읽지 않고 빈 결과를 준다.
- 글자 수는 바이트 길이(len)가 아니라 chars().count()로 센다. 1~2는 LIKE, 3 이상은 FTS.
- 이스케이프는 각 db 함수 안에서 한다. LIKE는 역슬래시를 먼저 바꾼 뒤 %와 _를 바꾼다. FTS는 "를 ""로 바꾸고 전체를 큰따옴표로 감싼다.
- 값은 항상 바인딩한다. 검색어를 SQL 문자열에 이어 붙이지 않는다. ESCAPE '\'가 든 SQL은 raw string으로 쓴다.
- 조건과 정렬은 10.7의 SQL 그대로다. 같은 시각이면 id가 큰 것 먼저(ORDER BY in_title DESC, n.updated_at DESC, n.id DESC LIMIT 101).

### 스니펫
- 제목 일치면 본문에도 있더라도 matchIn은 "title", snippet은 null.
- 본문에서 처음 일치하는 곳을 영문만 대소문자를 무시하고 찾는다(SQL의 lower()·LIKE와 같은 기준).
  소문자로 바꾼 문자열의 위치로 원문을 자르지 않는다. 원문의 char_indices를 돌며 str::get으로 검색어의 바이트 길이만큼 꺼내
  eq_ignore_ascii_case로 비교한다. str::get은 글자 중간이면 None을 주므로 panic이 나지 않는다.
- 줄바꿈(\r\n, \n, \r)은 각각 공백 하나로 바꾼 뒤 앞뒤 40자를 센다. 글자 수는 chars() 기준이다.
- 위치를 못 찾으면 before에 본문 앞 80자(줄바꿈을 바꾼 뒤), match와 after는 빈 문자열. 오류로 만들지 않는다.
- unwrap, expect, 바이트 위치로 자르는 코드(&body[a..b])를 제품 코드에 쓰지 않는다. 경계가 확실한 곳도 get이나 split_at_checked를 쓴다.

### 정리 (동작을 바꾸지 않는다)
- db/notes.rs와 db/home.rs에 똑같이 있는 summary 함수를 db/notes.rs의 하나로 합쳐 pub(super)로 두고, home과 search가 함께 쓴다.
- db/home.rs와 services/home.rs에서 붙어 있는 함수 사이에 빈 줄을 넣고, services/home.rs의 home_tests 모듈 선언은 파일 아래쪽 tests 모듈 옆으로 옮긴다.

### 가독성
- 사용자는 Rust 입문자다. 함수마다 무엇을 왜 하는지 한국어 주석을 쓴다. 특히 두 방식으로 나누는 이유(trigram은 3글자부터 찾을 수 있음),
  이스케이프 이유, 원문에서 직접 위치를 찾는 이유.
- 함수 사이에 빈 줄, use와 mod는 파일 위에 모은다. BOM과 깨진 글자(???)를 남기지 않는다. 한글이 든 파일은 apply_patch로 고친다.

## 완료 기준
- [ ] 테스트를 먼저 쓴다. 메모리 DB를 쓴다. TC 번호는 아래에 있는 것만, 상황과 기대 결과를 함께 적는다.
  - TC-SRCH-01 ~ 10
  - TC-SRCH-03은 찾는 메모와 찾지 않는 메모가 섞인 자료로, 검색어마다 예상 ID 목록을 적어 두고 LIKE와 FTS가 둘 다 그 목록과 같은지 확인한다(둘 다 빈 결과라 통과하는 일이 없게).
  - TC-SRCH-04, 05는 비슷하지만 그 글자가 없는 메모(예: 100%와 100원, a_b와 aXb)를 함께 넣어 안 나오는지 확인한다.
  - TC-SRCH-06은 수정 시각이 같은 메모의 id 역순도 확인한다. TC-SRCH-07은 LIKE와 FTS 양쪽에서 확인한다.
  - TC-SRCH-08은 LIKE와 FTS 양쪽에서 확인하고, 휴지통 이동·복원·수정은 services/notes.rs의 함수로 한다.
  - TC-SRCH-09는 정확히 40자와 41자, 이모지·한글 사이, 본문 맨 앞과 맨 끝, 소문자로 바꾸면 길이가 달라지는 글자(İ)가 앞에 있는 본문, \r\n과 \n 본문을 나눠 확인한다.
  - (번호 없음) 본문이 빈 메모를 제목으로 찾기, 제목과 본문에 모두 있을 때 matchIn과 snippet
  - (번호 없음) 빈 검색어와 공백만 있는 검색어 → 빈 결과, 앞뒤 공백이 있는 검색어, 공백이 든 검색어는 연속된 문자열로만 찾음
  - (번호 없음) 새 타입의 JSON 모양(match, matchIn, snippet null)
- [ ] 기존 테스트 54개를 지우거나 약하게 하지 않는다. 코드가 틀려도 통과하는 테스트가 없는지 스스로 확인한다.
- [ ] 통과해야 하는 명령: src-tauri에서 `cargo test`, `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check`,
  그리고 `npm test`, `npm run build`, `npm run build:check`. 설치 파일은 실행하지 않는다.

## 작업 환경
- 커밋, 되돌리기, 브랜치 변경, `npm run tauri build`, `npm run tauri dev`, 전역 설치를 하지 않는다. .dev가 없는 com.recall.desktop 데이터 폴더에 접근하지 않는다.
- 예시 자료에 실제 메모, 회사 시스템 이름, 주소, 개인 정보를 넣지 않는다.
- 설계와 충돌하거나, 권한·CSP를 넓혀야 하거나, 범위 밖 파일을 고쳐야 하면 먼저 질문한다.

## 보고할 것
- 바꾼 파일, 설계와 다르게 한 부분과 이유, 가정, 명령 결과, 남은 문제
````

## 변경 이력

| 날짜 | 버전 | 내용 |
| --- | --- | --- |
| 2026-12-24 | v1 | 최초 작성 |
