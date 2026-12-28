# AGENTS.md — Recall

Codex(구현 담당)가 이 저장소에서 코드를 작성할 때 따르는 규칙이다.

## 프로젝트

Recall은 메모·명령어·링크 등 오래 보관할 자료를 모아 두고 다시 꺼내 쓰는 **로컬 우선 데스크톱 앱**이다. Phase 1(메모 저장, 분류 트리, 검색, 휴지통, 첫 화면, `v0.1.0`)과 Phase 2(비밀번호 값 잠금, `v0.2.0`)는 완성되었고, 현재 범위는 **`0.3.0` (메모 링크와 md 내보내기)** 이다.

- 우선 플랫폼: **Windows**
- 서버 없음. 모든 데이터는 PC의 SQLite 파일 하나에 저장한다.
- **앱은 어떤 데이터도 외부 네트워크로 보내지 않는다.**

## 일하는 방식

- 작업은 전달받은 프롬프트 단위로 한다(Claude가 워커로 실행한다, CLAUDE.md). 프롬프트의 **범위 밖** 항목은 건드리지 않는다.
- 설계 문서가 구현의 근거다: [docs/plans/README.md](docs/plans/README.md)
  - 01 개요 · 02 요구사항(R-xx, N-xx, D-x) · 03 시스템 구성(기술, 폴더 구조, 계층 규칙) · 04 업무 흐름(BF-xx, P-x) · 05 기능 흐름(F-xx, S-x) · 06 화면 구성·이동(V-x) · 07 화면 상세(U-x) · **08 명령(API) 계약(K-x) — `src/api/`와 `commands/`는 08의 이름·타입을 그대로 쓴다** · 09 DB 설계(B-x) · **10 테이블 상세(T-x) — `0001_init.sql`은 10 · 10.8을 그대로 쓴다** · 11 호출 순서(Q-x) · **12 권한·보안(W-x) — capabilities와 CSP는 12의 JSON을 그대로 쓴다** · **13 오류 처리(X-x) — 오류 문구는 13을 그대로 쓴다** · 14 테스트(TC-xx, Y-x) · 15 배포·운영(Z-x)
- **Phase 2 설계**는 `plan_261228_p2_*` 네 문서다. 번호는 Phase 1에 이어지고, Phase 1 규칙과 다르면 Phase 2 문서를 따른다.
  - p2_02 요구사항(R-12~, N-07~, D-7~) · p2_04 흐름과 화면(F-17~, DLG-10~) · **p2_08 암호화·테이블·명령·오류 — SQL, 이름, 타입, 문구를 그대로 쓴다** · p2_14 테스트(TC-SEC)와 작업 경계
- **`0.3.0` 설계**는 `plan_261228_p5_*` 네 문서다. 번호는 이어지고, 앞 단계의 규칙과 다르면 이 문서를 따른다.
  - p5_02 요구사항(R-34~, N-13~, D-10~) · p5_04 흐름과 화면(F-25~, DLG-15~) · **p5_08 링크 해석·명령·내보내기·오류 — 규칙, 이름, 타입, 문구를 그대로 쓴다** · p5_14 테스트(TC-LINK)와 작업 경계
- 설계 문서와 다르게 구현해야 할 이유가 있으면 **임의로 바꾸지 말고**, 구현은 설계대로 하거나 멈춘 뒤 보고에 이유를 적는다.
- 설계 문서가 모호하거나 빠진 부분은 가장 단순한 방법으로 구현하고 보고에 「가정」으로 적는다.
- 설계 문서(`docs/plans/`), `CLAUDE.md`, `AGENTS.md`는 수정하지 않는다.
- 작업이 끝나면 바꾼 파일 목록, 설계와 다른 부분과 이유, 가정, 남은 문제를 보고한다.

## 기술 스택

| 영역 | 사용 |
| --- | --- |
| 앱 | Tauri 2 |
| 화면 | React + TypeScript + Vite, Tailwind CSS v4, TanStack Query |
| UI 컴포넌트 | **beUI** (https://beui.dev) — shadcn CLI로 소스 복사, motion 사용. 규칙은 아래 「UI 컴포넌트 (beUI)」 |
| 편집기 | CodeMirror 6 (Markdown 직접 입력, 코드 블록별 복사 버튼 — 02 · D-1) |
| Markdown 표시 | react-markdown + remark-gfm + remark-breaks, **raw HTML 비활성화**. 링크 범위는 07 · 7.6.2 |
| 코드 강조 (보기 모드) | Shiki — 필요한 언어·테마만 번들에 포함(목록: 07 · 7.6.1). CDN·원격 로딩 금지. JavaScript 정규식 엔진 + `codeToTokens` 사용, WASM 엔진과 `codeToHtml` 금지(12 · 12.4) |
| Rust | rusqlite **0.43**(`bundled`. rusqlite_migration과 맞는 버전이라 0.44로 올리지 않는다, 03 · 3.2), rusqlite_migration, serde, serde_json, thiserror, tracing, tracing-subscriber, tracing-appender, chrono(백업 파일 이름 전용), url, tauri-plugin-opener, tauri-plugin-dialog, tauri-plugin-window-state, tauri-plugin-single-instance — **플러그인은 모두 Rust 쪽에서만 사용, 화면 권한 없음** |
| 암호화 (Phase 2) | chacha20poly1305, argon2, getrandom, zeroize, arboard(`default-features = false`), windows **0.62.2**(Tauri와 같은 버전). 정확한 버전은 p2_08 · 2.2 |
| 메모 링크 (`0.3.0`) | Rust pulldown-cmark(`default-features = false`), 화면 @codemirror/autocomplete. 정확한 버전은 p5_08 · 1.2 |
| 검색 | SQLite FTS5 trigram. 검색어가 3글자 미만이면 `LIKE` |

새 의존성을 추가하려면 보고에 이름과 이유를 적는다. 위 목록 밖의 큰 라이브러리(SQLx, Tantivy, Zustand, 상태 관리·UI 프레임워크 등)는 프롬프트에서 허용한 경우에만 쓴다.

## 폴더 구조

```text
src/                      화면 (React)
├─ layouts/               Layout: MainLayout (배치만)
├─ state/                 Domain: 화면 상태 (useAppView)
├─ api/                   Domain: Rust 명령 호출 래퍼·조회 훅 — invoke는 여기서만 호출
├─ features/<기능>/        Feature: sidebar, home, categories, notes, search, trash, settings, workspace (07 · 7.10.2)
├─ lib/                   beUI와 함께 설치되는 보조 코드
└─ components/
   ├─ motion/             UI: beUI에서 가져온 컴포넌트
   └─ ...                 UI: 앱 공용 표현 컴포넌트
src-tauri/
├─ capabilities/          Tauri 권한 (최소한)
├─ migrations/            NNNN_설명.sql
└─ src/
   ├─ commands/           Tauri 명령
   ├─ services/           업무 규칙
   ├─ db/                 SQL 실행
   ├─ platform/           Windows 함수 (DPAPI, 클립보드). unsafe는 여기에만
   ├─ crypto.rs           암호화 함수. DB와 Windows를 모른다
   ├─ error.rs  state.rs  lib.rs  main.rs
```

## Rust 규칙

- **계층**: `commands → services → db` 방향으로만 호출한다.
  - `commands`: 인자 받기, 현재 시각 구하기, DB 잠금, 서비스 호출. SQL을 쓰지 않고, 입력 검증도 하지 않는다(`services`가 한다).
  - `services`: 입력 검증과 업무 규칙. 여러 SQL은 **하나의 트랜잭션**으로 묶는다. Tauri 타입을 쓰지 않는다. 현재 시각은 직접 읽지 않고 `now: i64` 인자로 받는다(`commands`가 한 번 구해 넘김, 11 · Q-1).
  - `db`: SQL 실행과 구조체 변환만. 업무 판단을 하지 않는다.
- `crypto.rs`와 `platform/`은 `services`만 부른다. `unsafe`는 `platform/`에만 쓰고, 왜 안전한지 `// SAFETY:` 주석을 단다(p2_08 · A-4).
- 모든 명령은 일반 `fn`에 **`#[tauri::command(async)]`**를 붙인다. `(async)`가 없으면 메인 스레드에서 실행되어 창이 멈춘다(13 · X-1). `async fn`은 쓰지 않는다.
- DB 연결은 `AppState { db: Mutex<Connection>, db_path: PathBuf }` 하나를 공유한다. 잠금은 `lock().unwrap_or_else(PoisonError::into_inner)`로 얻는다(13 · X-7).
- `updated_at`·`deleted_at`·`favorited_at`에는 `max(now, created_at)`을 저장한다(13 · X-3).
- 본문에서 메모 링크 `[[ ]]`를 찾고 해석하는 코드는 `services/note_links.rs`에만 둔다. 화면은 Rust가 준 위치를 쓴다(p5_08 · A-5).
- 소문자로 바꾼 문자열에서 얻은 위치로 원문을 자르지 않는다(글자 경계가 달라 panic이 날 수 있음).
- 오류는 `AppError`(thiserror)로 모으고, 화면에 직렬화해 보낸다. 라이브러리 오류 메시지를 그대로 화면에 노출하지 않는다.
- `unwrap()`·`expect()`는 테스트 코드와 앱 시작 시 복구할 수 없는 경우에만 쓴다.
- SQL은 항상 파라미터 바인딩(`?1`, `:name`)을 쓴다. 문자열 이어 붙이기로 SQL을 만들지 않는다.
- **입문자가 읽을 코드**다. 다음을 지킨다.
  - 불필요한 제네릭, 명시적 수명 매개변수, 사용자 정의 매크로, 트레이트 객체를 피한다.
  - 소유권 문제는 `clone()`으로 단순하게 풀어도 된다(성능이 문제되기 전까지).
  - 공개 함수와 업무 규칙에는 **한국어 주석**으로 무엇을·왜 하는지 적는다.
- `cargo fmt`, `cargo clippy -- -D warnings`를 통과해야 한다.

## DB 규칙

설계 근거: docs/plans 09 (원칙), 10 (컬럼·생성 SQL — 컬럼의 기준 문서)

- 테이블은 단수형 `snake_case`, 시점은 `_at`(UTC 밀리초, Rust가 값을 넣음), 제약·인덱스·트리거는 `pk_`/`fk_`/`uq_`/`ck_`/`ix_`/`tr_` 접두어로 이름을 붙인다.
- 외래 키는 `RESTRICT`. `CASCADE`를 쓰지 않고, 지우는 순서(09 · 9.6)를 `services` 코드에 명시한다.
- 일반 테이블은 `STRICT`. ID는 `INTEGER PRIMARY KEY AUTOINCREMENT`.
- DB 쪽 로직은 검색 색인 트리거(09 · 9.7)만 둔다.
- 스키마 변경은 `src-tauri/migrations/`에 **새 파일을 추가**해서만 한다. 이미 있는 마이그레이션 파일은 수정하지 않는다. 기존 DB는 자동 백업에 성공한 뒤에만 마이그레이션한다(15 · 15.5).
- 연결하면 먼저 `user_version`을 읽고, 앱보다 새 버전이면 파일을 바꾸지 않고 끝낸다(11 · 11.3.1). 그다음 `PRAGMA foreign_keys = ON`, `journal_mode = WAL` 등(09 · 9.1)을 설정한다. 마이그레이션 파일 안에서는 PRAGMA를 설정하지 않는다(10 · T-5).
- 메모 삭제는 휴지통 이동(소프트 삭제)이다. 영구 삭제는 휴지통에서 명시적으로 할 때만 한다.
- 분류 삭제는 메모 원본을 지우지 않는다(R-10). 하위 분류 처리 규칙은 02 · 2.2를 따른다.

## UI 컴포넌트 (beUI)

설계 근거: docs/plans 03 · 3.4.1

- 화면 부품은 **beUI를 먼저 찾는다.** 목록: https://beui.dev/llms.txt, 컴포넌트별 사용법: `https://beui.dev/r/<이름>.md`.
- 설치: `npx shadcn@latest add @beui/<설치 이름>` → `src/components/motion/`과 `src/lib/`에 소스가 복사된다. 화면 이름과 다른 설치 이름은 07 · 7.1을 본다. 함께 설치되는 `@floating-ui/dom`은 허용한다. 런타임 `beui` 패키지는 없다.
- beUI에 없는 부품은 Tailwind와 beUI 테마 토큰(`--background`, `--card`, `--border` 등)으로 직접 만든다. **다른 UI 라이브러리(MUI, Chakra, Radix 단독 사용 등)를 추가하지 않는다.**
- 쓰지 않는다: 유료(Pro) 블록, Sound 컴포넌트, Shader Background, **Code Block**(대신 직접 만든 `CodeBlock`, 07 · U-1), 외부 주소에서 이미지·폰트·소리를 불러오는 코드.
- 다크 모드: `prefers-color-scheme`을 감지해 `<html>`에 `.dark` 클래스를 붙이고 뗀다.
- 컴포넌트 기본 문구는 `labels` prop으로 한국어를 넣는다.
- 복사된 beUI 파일을 고치면 파일 맨 위에 `// beUI <이름>에서 가져와 수정: <무엇을>` 주석을 남기고, 보고에 적는다.
- 애니메이션은 조작 피드백에만 쓴다. 저장·검색 결과 표시를 늦추는 애니메이션은 넣지 않는다.

## 컴포넌트 규칙

설계 근거: docs/plans 07 · 7.10

- 계층: **Layout → Feature → UI**, Feature → Domain(`src/api/`, `src/state/`). 반대 방향 import 금지.
- UI 컴포넌트(`src/components/`)는 `src/api/`·`src/state/`를 import하지 않는다. 데이터와 문구는 props로 받고, 동작은 콜백 props로 알린다.
- Layout은 자리 배치만 한다. 데이터를 읽지 않는다.
- 컴포넌트 이름과 나누는 단위는 07 · 7.10.2 트리를 따른다. 트리에 없는 컴포넌트를 만들면 보고에 적는다.
- 금지: 거대 컴포넌트(한 파일 약 200줄 초과는 나눌 신호), 불리언 플래그 props 늘리기(`showX`, `isY` — 대신 나누거나 내용 자체를 넘긴다), UI 컴포넌트 안 하드코딩 데이터·경로.
- 책임을 한 문장으로 설명할 수 없으면 나눈다.

## 화면 규칙

- `invoke`는 `src/api/`에서만 호출한다. 타입은 `src/api/types.ts`에서 Rust 구조체와 1:1로 맞춘다.
- 사용자에게 보이는 문구는 한국어로 쓴다.
- 본문 Markdown에서 raw HTML을 렌더링하지 않는다(`dangerouslySetInnerHTML` 금지).
- 링크는 Rust 명령 `open_external_url`로 연다(08 · K-2). 화면에서 opener·dialog 플러그인의 JavaScript API를 직접 쓰지 않는다.
- TanStack Query는 `networkMode: "always"`, `retry: false`, `refetchOnWindowFocus: false`로 설정한다(13 · 13.5). 기본값은 오프라인에서 요청을 멈춘다.
- 변경 명령이 진행 중이면 같은 동작을 다시 보내지 않는다. 메모 저장 중에는 편집기를 읽기 전용으로 두고, 이동·새 메모·창 닫기를 무시한다(13 · 13.8).
- 저장에 실패해도 작성 중인 내용을 지우지 않는다. 영역별 Error Boundary를 둔다(13 · 13.5).
- 단축키가 겹치는 상황(입력 칸, 대화상자, 한글 조합 중)은 06 · 6.6.1을 따른다.

## 보안 규칙

- 외부로 나가는 네트워크 요청 코드를 넣지 않는다(텔레메트리, CDN 폰트·스크립트, 원격 이미지 포함).
- Tauri capabilities는 화면에 `core:event:allow-listen`, `core:event:allow-unlisten`, `core:window:allow-destroy` 세 개만 연다. `core:default`는 쓰지 않는다(12 · 12.3). 더 필요하면 추가하지 말고 이유와 함께 보고한다. 플러그인(opener, dialog, window-state, single-instance) 권한은 화면에 주지 않는다. 파일 시스템·셸 플러그인은 추가하지 않는다. 파일 쓰기는 Rust가 직접 연 대화상자가 돌려준 경로에만 한다(08 · K-1). md 내보내기는 고른 폴더 안에 새로 만든 폴더에만 쓰고, 있는 파일을 덮어쓰지 않는다(p5_08 · 5절).
- CSP를 설정하고 외부 스크립트와 인라인 스크립트를 허용하지 않는다.
- 앱 창은 `on_navigation`으로 앱 자신의 주소만 허용한다(12 · 12.5).
- 로그에 메모 제목·본문, 분류 이름, 검색어, 링크 주소, 내보내기 경로를 남기지 않는다(12 · 12.7).
- 잠긴 값, 데이터 열쇠, 복구 비밀번호, 자리 표시를 로그·오류 문구·임시 파일·`app_state`에 남기지 않는다. 이 값을 담는 Rust 타입에는 `Debug`를 붙이지 않고, 다 쓰면 지워지게 `Zeroizing`으로 감싼다(p2_02 · N-09).
- 평문을 화면으로 돌려주는 명령은 `reveal_secret` 하나뿐이다(p2_08 · K-10).

## 테스트

설계 근거: docs/plans 14

- **개발 실행은 항상 `npm run dev:app`을 쓴다.** `npm run tauri dev`를 바로 쓰면 사용자의 실제 메모 DB를 열 수 있다(14 · Y-1). 식별자가 `.dev`로 끝나지 않는 디버그 빌드는 DB를 열기 전에 종료한다.
- **배포 빌드 확인은 `npm run build:check`를 쓴다.** 개발용 DB를 연다. `npm run tauri build`는 사용자가 실제로 설치할 때만 쓴다(14 · 14.2).
- 테스트는 실제 `recall.db`를 열지 않는다. **자동 테스트는 PC의 클립보드를 읽거나 바꾸지 않는다.** 파일이 필요하면 `tempfile`을 쓴다.
- 테스트마다 TC 번호를 한국어 주석으로 적는다. 시각은 `now` 값으로 넘기고 `sleep`을 쓰지 않는다.
- 결함을 고칠 때는 먼저 그 결함을 재현하는 테스트를 추가한다(14 · Y-5).
- 업무 규칙(`services`)은 메모리 DB(`Connection::open_in_memory()`)에 마이그레이션을 적용한 뒤 `cargo test`로 테스트한다.
- 특히 반드시 테스트할 것: 휴지통 이동·복원, 분류 연결·해제와 `미분류`, 분류 삭제 두 가지 방식, 검색(3글자 이상·미만, 한국어, 대소문자).
- 화면 로직 테스트는 Vitest를 쓴다(프롬프트에서 요구한 경우).

## 설정과 저장소

- 앱 식별자는 `com.recall.desktop`(개발용 `com.recall.desktop.dev`), Cargo 패키지 이름은 `recall`이다. 바꾸지 않는다(15 · Z-1).
- 커밋은 검증 후 사용자가 한다. 작업이 끝나면 커밋하지 말고 보고한다.
- `Cargo.lock`과 `package-lock.json`은 저장소에 포함한다. `*.db`, `*.db-wal`, `*.db-shm`은 포함하지 않는다.
- **이 저장소는 공개다.** 코드, 테스트, 예시 자료에 실제 메모, 비밀번호·토큰, 회사 시스템 이름·내부 주소, 개인 이메일을 넣지 않는다(15 · 15.3).

## 명령

프로젝트 생성 후 확정한다. 예정:

```bash
npm install
npm run dev:app          # 개발 실행 (개발용 DB 사용)
npm test                 # 화면 테스트 (Vitest)
npm run build            # 화면 빌드 (타입 검사 포함)
cd src-tauri && cargo test
cd src-tauri && cargo clippy -- -D warnings
cd src-tauri && cargo fmt --check
```
