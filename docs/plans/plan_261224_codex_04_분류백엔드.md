# Codex 프롬프트 04 — 분류 백엔드

> 상태: v1 (2026-12-24) · 구현·검증 완료 (2026-12-24) · [구현 계획](plan_261222_구현계획.md)의 작업 04. 1부와 2부로 나눠 맡긴다. 워커에게는 참고 문서의 해당 절만 뽑은 발췌본을 함께 준다.

````text
# 작업: 04 분류 백엔드 (트리, 만들기·이름·이동, 메모 연결, 삭제)

## 참고 문서
- AGENTS.md
- 02 · 2.2, 05 · 5.1·F-10·F-11·F-12·S-4, 08 · 8.2(분류, Sidebar, CategoryDeletionPreview)·8.4(set_note_categories, remove_note_from_category)·8.5(get_sidebar ~ delete_category)
- 09 · 9.5·9.6, 10 · 10.7(분류별 메모 수), 11 · 11.8·11.10, 13 · 13.3·X-3·X-4, 14 · 14.6

## 목표
분류를 만들고, 이름을 바꾸고, 옮기고, 지우고, 메모와 연결하는 명령 8개를 Rust에서 완성한다.
1부: get_sidebar, create_category, rename_category, move_category, set_note_categories, remove_note_from_category
2부: preview_category_deletion, delete_category

## 범위 (모두 src-tauri/src/ 아래)
- 만들 파일: services/categories.rs, services/categories_tests.rs, commands/categories.rs
- 고칠 파일: models.rs, error.rs, db/categories.rs, db/notes.rs, services/mod.rs, services/notes.rs, services/notes_tests.rs,
  commands/mod.rs, commands/notes.rs, lib.rs(명령 등록)

## 범위 밖
- 휴지통 이동·복원·영구 삭제, get_home (작업 05), 검색 (작업 06)
- **note 테이블에서 DELETE하는 SQL을 만들지 않는다.** 분류를 지워도 메모 원본은 남는다(R-10).
- 화면(src/), capabilities, tauri.conf.json, build.rs, 의존성, migrations, 문서

## 구현 규칙

### 공통
- 함수 시그니처는 다음 그대로 쓴다.
  services/categories.rs
    pub fn get_sidebar(conn: &Connection) -> Result<Sidebar, AppError>;
    pub fn create_category(conn: &mut Connection, input: CreateCategoryInput, now: i64) -> Result<Category, AppError>;
    pub fn rename_category(conn: &mut Connection, input: RenameCategoryInput, now: i64) -> Result<Category, AppError>;
    pub fn move_category(conn: &mut Connection, input: MoveCategoryInput, now: i64) -> Result<Category, AppError>;
    pub fn preview_category_deletion(conn: &Connection, id: i64) -> Result<CategoryDeletionPreview, AppError>;
    pub fn delete_category(conn: &mut Connection, input: DeleteCategoryInput, now: i64) -> Result<(), AppError>;
    fn plan_renames(all: &[Category], target: &Category) -> Vec<CategoryRename>;
  services/notes.rs
    pub fn set_note_categories(conn: &mut Connection, input: SetNoteCategoriesInput, now: i64) -> Result<Note, AppError>;
    pub fn remove_note_from_category(conn: &mut Connection, input: NoteCategoryInput) -> Result<(), AppError>;
- 타입과 명령의 모양은 작업 03의 코드(models.rs, commands/notes.rs)와 같게 한다. id 하나만 받는 명령도 input 구조체로 받는다.
- 재귀 SQL을 쓰지 않는다. list_all로 전체를 읽어 Rust에서 계산한다(K-8). 부모 정보가 순환해도 무한 반복하지 않게 한다.
- 이름 비교는 to_lowercase()로 한다. 정렬은 소문자로 바꾼 이름, 같으면 id 순.
- 문구는 error.rs에 상수로 둔다. FAVORITE_IN_TRASH는 분류 편집에도 쓰이므로 NOTE_IN_TRASH로 이름을 바꾼다.

### 1부
- get_sidebar: noteCount는 직접 연결된, 휴지통 밖 메모만. uncategorizedCount와 trashCount도 SQL로 센다(메모 목록을 읽어 세지 않는다).
- 이름 검증은 trim 뒤 1~50자(chars().count()). 오류는 VALIDATION(name). 검증은 트랜잭션 전에 한다.
- 확인 순서: 대상 존재 → 새 상위 존재(NOT_FOUND) → 이동이면 자기 자신·하위 여부(INVALID_MOVE) → 바뀌는 것이 없으면 그대로 성공 → 같은 위치 이름 중복(DUPLICATE_NAME, 자기 자신 제외).
- 바뀌는 것이 없으면 UPDATE하지 않는다. 바뀌면 updated_at = max(now, created_at). 대소문자만 바꾸는 이름 변경은 바뀌는 것이다.
- 분류 INSERT·UPDATE에서 고유 제약 위반(SQLITE_CONSTRAINT_UNIQUE)이 나오면 DUPLICATE_NAME으로 바꾼다. 만들기·이름·이동에서만 한다.
- set_note_categories: 중복 id 제거 → 메모 확인(없음·휴지통) → 모든 분류 확인 → 차이만 INSERT·DELETE → Note 다시 읽기. 한 트랜잭션.
  그대로인 연결의 created_at과 메모의 updated_at은 바꾸지 않는다.
- remove_note_from_category: 메모와 분류를 확인하고 그 연결 하나만 지운다. 연결이 없어도 성공. 휴지통 메모는 NOTE_IN_TRASH(D-4: 휴지통 메모의 연결은 그대로 둔다).

### 2부
- plan_renames는 바로 아래 분류 중 이름이 바뀌는 것만 돌려준다. 미리보기와 삭제가 함께 쓴다.
  - 부딪히는 이름: 새 위치(대상의 상위)에 이미 있는 분류. 지우는 대상은 뺀다.
  - 부딪히면 ` (2)`, ` (3)` 순으로 붙인다. 후보는 새 위치의 분류, 함께 올라가는 모든 분류의 원래 이름, 이미 정한 새 이름과 겹치지 않아야 한다.
  - 접미어를 포함해 50자가 되도록 원래 이름의 뒤를 글자 단위로 자른다. 바이트 위치로 자르지 않는다.
  - 결과가 항상 같도록 이름, id 순으로 처리한다.
- preview: DB를 바꾸지 않는다. 메모 수는 휴지통을 빼고, 하위 포함 수는 같은 메모를 한 번만 센다.
- delete_category: 트랜잭션 안에서 전체 분류를 다시 읽어 다시 계산한다. 순서는 09 · 9.6 그대로.
  - keepChildren: 새 이름 계산 → 대상을 임시 이름(\u{1} + id)으로 → 바로 아래 분류마다 name과 parent_id를 한 UPDATE로 → 대상의 연결 삭제 → 대상 삭제
  - withDescendants: 대상과 모든 하위의 연결 삭제 → 깊은 것부터 분류 삭제
  - 휴지통 메모의 연결도 지운다.
  - 옮겨진 분류의 updated_at = max(now, created_at). 손자 이하는 바꾸지 않는다.
  - 여기서 나온 DB 제약 위반은 코드 결함이므로 DUPLICATE_NAME이 아니라 INTERNAL로 둔다.

### 가독성
- 사용자는 Rust 입문자다. 함수마다 무엇을 왜 하는지 한국어 주석을 쓴다. 같은 문장을 되풀이하지 않는다. 함수 사이에 빈 줄을 넣고 use와 mod는 파일 위에 모은다.
- 이름 충돌 계산과 하위 분류 찾기는 이름 있는 작은 함수로 나눈다. 제네릭, 명시적 수명, 매크로 정의를 새로 만들지 않는다. BOM을 넣지 않는다.

## 완료 기준
- [ ] 테스트를 먼저 쓴다. 메모리 DB와 now 인자를 쓴다. TC 번호는 아래에 있는 것만 적고, 상황과 기대 결과를 함께 적는다.
  1부
  - TC-CAT-01 ~ TC-CAT-07: 14.6의 내용 그대로. code뿐 아니라 field와 message도 확인한다.
  - (번호 없음) 분류 메모 수·미분류·휴지통 수에서 휴지통 메모 처리
  - (번호 없음) 없는 상위에 만들기, 없는 분류의 이름 변경·이동 → NOT_FOUND
  - (번호 없음) 같은 이름·같은 상위면 updated_at이 그대로. now가 과거여도 성공(X-3)
  - (번호 없음) 휴지통 메모의 분류 편집과 빼기 → NOTE_IN_TRASH, 연결 그대로
  - (번호 없음) set_note_categories 도중 INSERT가 트리거로 실패하면 먼저 한 DELETE도 되돌아감
  2부
  - TC-CAT-08 ~ TC-CAT-11: 14.6의 내용 그대로. TC-CAT-09의 여섯 상황을 모두 확인한다.
  - (번호 없음) 삭제 전후로 note 행 전체(id, 제목, 본문, 모든 시각)가 같음. 휴지통 메모 포함
  - (번호 없음) 두 방식 모두 도중에 실패하면(트리거로 category DELETE를 막음) 분류와 연결이 전부 원래대로
  - (번호 없음) 이모지와 한글이 섞인 50자 이름의 충돌에서 panic 없이 50자 이하
  - (번호 없음) 없는 분류의 미리보기·삭제 → NOT_FOUND
  - (번호 없음) 새 타입의 JSON 모양과 mode 두 값("withDescendants", "keepChildren")
- [ ] 기존 테스트 30개를 지우거나 약하게 하지 않는다.
- [ ] 통과해야 하는 명령: src-tauri에서 `cargo test`, `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check`.
  2부에서는 `npm test`, `npm run build`, `npm run build:check`도 실행한다. 설치 파일은 실행하지 않는다.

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
