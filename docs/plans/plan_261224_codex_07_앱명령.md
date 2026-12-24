# Codex 프롬프트 07 — 앱 명령

> 상태: v1 (2026-12-24) · 구현·검증 완료 (2026-12-24) · [구현 계획](plan_261222_구현계획.md)의 작업 07. 워커에게는 참고 문서의 해당 절만 뽑은 발췌본을 함께 준다.

````text
# 작업: 07 앱 명령

## 참고 문서
- AGENTS.md
- 05 · F-06·F-16, 08 · 8.2(AppState, AppInfo)·8.5, 10 · 10.6, 11 · 11.11~11.13, 12 · 12.5, 13 · 13.6·X-6
- 14 · TC-APP-04 ~ 09

## 목표
마지막 화면 상태 저장, 앱 정보, DB 내보내기, 외부 링크 열기 명령을 만들어 명령 24개를 완성한다.
명령: get_app_state, save_app_state, get_app_info, export_database, open_external_url

**내보내기는 사용 중인 recall.db와 기존 백업 파일을 절대 망가뜨리면 안 된다.**

## 범위 (모두 src-tauri/ 아래)
- 만들 파일: src/db/app.rs, src/services/app.rs, src/services/app_tests.rs, src/services/export.rs, src/services/export_tests.rs, src/commands/app.rs
- 고칠 파일: src/models.rs, src/error.rs(문구 상수), src/db/mod.rs, src/services/mod.rs, src/commands/mod.rs(모듈 선언), src/lib.rs(명령·플러그인 등록), Cargo.toml, Cargo.lock

## 범위 밖
- 화면(src/), capabilities, tauri.conf.json, build.rs, migrations, 문서
- 자동 백업 코드(db/mod.rs의 backup)는 고치지 않는다.

## 의존성
- 추가하는 것은 이 셋뿐이다: tauri-plugin-opener = "=2.7.3", url = "=2.5.9", serde_json = "=1.0.157"(dev-dependencies에서 dependencies로 옮긴다).
- cargo update를 실행하지 않는다. Cargo.lock에서 다른 패키지 버전이 바뀌면 안 된다.

## 구현 규칙
- 함수 시그니처
  services/app.rs
    pub fn get_app_state(conn: &Connection) -> Result<SavedAppState, AppError>;
    pub fn save_app_state(conn: &mut Connection, input: SavedAppState, now: i64) -> Result<(), AppError>;
    pub fn validate_url(input: &str) -> Result<Url, AppError>;
  services/export.rs
    pub fn export_to(conn: &Connection, db_path: &Path, target: &Path, now: i64) -> Result<(), AppError>;
    pub fn default_file_name(now: i64) -> String;
- 08의 AppState는 Rust에서 SavedAppState로 부른다(state.rs의 AppState와 겹침). JSON 모양은 08과 같다.
- services와 db는 Tauri 타입을 쓰지 않는다. 대화상자와 브라우저 실행은 commands/app.rs에서만 한다.

### 화면 상태
- 키 이름은 Rust enum(LastList, LastNoteId)으로 관리하고 "last_list", "last_note_id"로 바꾼다.
- 저장은 한 트랜잭션에서 두 키를 INSERT … ON CONFLICT(state_key) DO UPDATE. null도 JSON null로 저장한다. 존재 여부를 검사하지 않는다.
- 행이 없으면 null. 저장된 JSON을 해석할 수 없으면(나중 버전이 쓴 값 등) 오류로 만들지 않고 그 값만 null로 보고, 키 이름만 warn 로그로 남긴다. 값은 로그에 쓰지 않는다.

### 주소 검사
- 08과 12.5를 모두 지킨다: 입력이 http:// 또는 https://로 시작하고(영문 대소문자 무시), url 크레이트로 해석되고, 스킴이 http/https이고, 호스트가 있어야 한다.
- 어긋나면 INVALID_URL. localhost와 IP 주소는 통과한다. 주소를 로그에 남기지 않는다.
- 명령은 입력 문자열이 아니라 해석된 Url의 문자열을 opener에 넘긴다. 실패하면 OPEN_FAILED. DB 잠금을 잡지 않는다.
- 플러그인은 tauri_plugin_opener::Builder::new().open_js_links_on_click(false).build()로 등록한다.
  기본값은 화면에 링크 클릭을 가로채는 스크립트를 넣는데, 링크는 Rust 명령으로만 연다(K-2).

### 내보내기 명령 (commands/app.rs)
- 순서: 기본 이름 만들기 → 저장 대화상자(blocking_save_file, 부모는 메인 창, 필터 *.db) → 취소면 Ok(None) → 그 뒤에 DB를 잠그고 export_to → Ok(Some({ path })).
- 대화상자가 열려 있는 동안 lock_db()를 잡지 않는다. 화면에서 경로를 받는 인자를 만들지 않는다.
- 기본 이름은 recall-backup-YYYYMMDD-HHmm.db, 현지 시각(chrono::Local).

### 내보내기 서비스 (export_to)
1. 원본 거부: target이 db_path 또는 거기에 -wal, -shm을 붙인 파일이면 아무것도 쓰기 전에 EXPORT_FAILED.
   - 문자열 비교로 끝내지 않는다. std::path::absolute로 절대 경로로 만들고(Windows에서 끝의 점과 공백, `..`도 정리됨), 부모 폴더는 canonicalize하고, 파일 이름은 소문자로 바꿔 비교한다.
   - target이 이미 있으면 target 자체도 canonicalize해서 비교한다(심볼릭 링크).
   - 원본인지 판단할 수 없는 경우(부모 폴더 없음 등)는 쓰지 않고 EXPORT_FAILED로 끝낸다.
2. 임시 파일은 같은 폴더의 `<고른 이름>.tmp-<now>`. 이미 있으면 그 파일을 건드리지 않고 실패로 끝낸다(우리가 만든 파일이 아님).
3. VACUUM INTO ?1 (경로는 바인딩). 성공하면 임시 파일을 쓰기로 열어 sync_all()로 디스크에 확실히 쓴 뒤 std::fs::rename으로 고른 이름으로 바꾼다. 기존 파일을 먼저 지우지 않는다.
4. 2번 확인 뒤 어느 단계에서 실패해도 임시 파일을 지운다. 기존 백업 파일은 rename이 성공하기 전까지 그대로다.
- 문구(13.6)는 error.rs의 상수로 둔다. 판단 기준:
  - VACUUM의 DiskFull → 공간 부족. CannotOpen, ReadOnly, PermissionDenied → 권한 없음.
  - rename 실패: 대상 파일이 읽기 전용이면 권한 없음. 그 외에 대상 파일이 있고 raw_os_error가 5, 32, 33이면 사용 중. 32, 33은 다른 프로그램이 파일을 쓰는 중이라는 뜻이고 Windows는 5로도 알려 준다.
  - IO 오류의 StorageFull → 공간 부족, PermissionDenied → 권한 없음(위 사용 중 판단 다음).
  - 나머지, 없는 폴더, 경로를 문자열로 바꿀 수 없음 → 그 외 문구.
- 경로와 라이브러리 오류 문장을 오류 문구나 로그에 넣지 않는다.

### 앱 정보
- version은 app.package_info().version, dataFilePath는 AppState의 db_path. DB 잠금을 잡지 않는다.

### 가독성
- 사용자는 Rust 입문자다. 함수마다 무엇을 왜 하는지 한국어 주석을 쓴다. 특히 임시 파일을 쓰는 이유, 대화상자 뒤에 잠그는 이유, 원본 경로를 비교하는 방법.
- 함수 사이에 빈 줄, use와 mod는 파일 위에 모은다(테스트 모듈 선언은 파일 맨 아래). BOM과 깨진 글자(???)를 남기지 않는다. 한글이 든 파일은 apply_patch로 고친다.

## 완료 기준
- [ ] 테스트를 먼저 쓴다. 상태와 주소는 메모리 DB, 내보내기는 tempfile의 실제 파일 DB(WAL)를 쓴다. TC 번호는 아래에 있는 것만, 상황과 기대 결과를 함께 적는다.
  - TC-APP-04: 분류·연결·열람 기록도 있는 DB를 내보내 새 연결로 열고, 메모 전체 행, integrity_check, user_version, 검색을 확인한다. 원본의 행도 그대로다. 같은 이름의 기존 파일이 새 사본으로 바뀌는 것, 폴더에 임시 파일이 남지 않는 것, 이름에 한글·공백·작은따옴표가 든 경로도 확인한다.
  - TC-APP-05: 없는 폴더, 읽기 전용인 기존 파일, 다른 핸들이 공유 없이 열어 둔 기존 파일(Windows의 OpenOptionsExt::share_mode(0)) 각각의 문구. 임시 파일 없음, 기존 파일의 바이트가 그대로. 같은 이름의 임시 파일이 미리 있으면 그 파일이 그대로 남고 실패한다.
  - TC-APP-06: 원본, -wal, -shm 각각에 대해 그대로, 대문자, `하위폴더\..\`를 넣은 경로, 이름 끝에 점을 붙인 경로 → 거부 문구. 원본 파일 바이트와 폴더 목록이 그대로고 메모가 읽힌다. 다른 폴더의 recall.db와 같은 폴더의 다른 이름은 허용한다.
  - TC-APP-07: 저장된 적 없음, ListRef 네 종류, 덮어쓰기, null로 되돌리기, 두 번째 저장이 실패하면(트리거) 첫 키도 그대로, 해석할 수 없는 JSON 값
  - TC-APP-08: 14의 목록과 `http//a`, `https:a.com`, 앞 공백, 대문자 스킴. 한글 주소는 해석된 문자열을 비교한다.
  - TC-APP-09: 08의 모든 결과 타입(Note, NoteSummary, CategoryPath, Category, CategoryNode, Sidebar, Home, CategoryDeletionPreview, EmptyTrashResult, SearchResult, AppState, AppInfo, 내보내기 결과)과 ListRef 네 종류, AppError의 모든 코드를 JSON 전체로 비교한다. 이미 있는 확인은 다시 쓰지 않고 빠진 것만 추가한다.
  - (번호 없음) 기본 파일 이름의 모양
- [ ] 기존 테스트 63개를 지우거나 약하게 하지 않는다. 코드가 틀려도 통과하는 테스트가 없는지 스스로 확인한다.
- [ ] lib.rs에 명령이 정확히 24개 등록되어 있다.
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
