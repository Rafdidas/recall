# Codex 프롬프트 01 — 프로젝트 뼈대와 배포 빌드 시험

> 상태: v1 (2026-12-22) · 전달 가능 (계획 확정 2026-12-23) · [구현 계획](plan_261222_구현계획.md)의 작업 01. 아래 본문을 그대로 복사해 전달한다.

````text
# 작업: 01 프로젝트 뼈대와 배포 빌드 시험

## 참고 문서
- AGENTS.md
- docs/plans/plan_261202_03_전체시스템구성.md 3.3, 3.4, 3.4.1
- docs/plans/plan_261204_06_화면구성및이동.md 6.7 (창 크기)
- docs/plans/plan_261222_12_인증및권한.md 12.3 ~ 12.6 (capabilities와 CSP JSON은 그대로 쓴다)
- docs/plans/plan_261222_13_오류및예외처리.md 13.8 (새로 고침 차단)
- docs/plans/plan_261222_14_테스트시나리오.md 14.2 (개발용 데이터 분리)
- docs/plans/plan_261222_15_배포및운영.md 15.2 ~ 15.4 (tauri.conf.json, .gitignore)

## 목표
Tauri 2 + React + TypeScript 프로젝트를 만들고 개발 실행과 배포 빌드가 되게 한다.
배포 빌드의 CSP에서 CodeMirror, Shiki, motion(beUI)이 동작하는지 임시 화면으로 확인할 수 있게 한다.

## 범위
- 저장소 루트에 Vite + React + TypeScript 화면, src-tauri/에 Tauri 2 프로젝트
- 이미 있는 README.md, AGENTS.md, CLAUDE.md, docs/는 바꾸거나 덮어쓰지 않는다.
  생성 도구를 쓴다면 임시 폴더에서 만든 뒤 필요한 파일만 옮기고, 임시 폴더는 저장소에 남기지 않는다.
- 만들 파일
  - .gitignore (15.3의 제외 목록)
  - package.json, package-lock.json, vite.config.ts, tsconfig, index.html, components.json
  - src/main.tsx, src/App.tsx, src/index.css, src/lib/theme.ts, src/lib/blockReload.ts, src/dev/CspProbe.tsx
  - src-tauri/: Cargo.toml, Cargo.lock, rust-toolchain.toml, build.rs, tauri.conf.json, tauri.dev.conf.json,
    capabilities/default.json, icons/(Tauri 기본 아이콘), src/main.rs, src/lib.rs, src/window.rs

## 범위 밖
- DB, 로그, 오류 타입, Tauri 명령 (작업 02 이후)
- 실제 화면(사이드바, 목록, 상세). TanStack Query도 아직 넣지 않는다.
- opener, dialog 플러그인 (쓰는 작업에서 추가)

## 구현 규칙

### 버전과 스크립트
- 2026-12-22에 확인한 버전: tauri 2.13.1, @tauri-apps/cli 2.13.1, @tauri-apps/api 2.13.0, react 19.3.1,
  vite 8.4.5, @vitejs/plugin-react 6.3.1, typescript 7.1.2, tailwindcss와 @tailwindcss/vite 4.3.5, motion 15.0.3,
  shiki 4.7.0, codemirror 6.0.2, @codemirror/lang-markdown 6.5.3, vitest 5.1.2, jsdom 31.3.0,
  @testing-library/react 16.3.3, tauri-plugin-single-instance 2.5.5, tauri-plugin-window-state 2.5.1.
  서로 맞지 않으면 맞는 버전으로 바꾸고 보고한다.
- src-tauri/rust-toolchain.toml의 channel은 1.100.1, components는 rustfmt, clippy.
- package.json scripts
  - dev, build(타입 검사 후 vite build), tauri, test(vitest run)
  - "dev:app": "tauri dev --config src-tauri/tauri.dev.conf.json"
  - "build:check": "tauri build --config src-tauri/tauri.dev.conf.json"
- 앱 버전은 package.json, Cargo.toml, tauri.conf.json 모두 0.1.0. Cargo 패키지 이름은 recall.
- Vite 개발 서버는 포트 1420, strictPort: true. `@` 별칭은 src/를 가리킨다.

### Tauri
- tauri.conf.json: 15.4와 12.4의 JSON을 합친다. app.windows는 빈 배열.
- capabilities/default.json: 12.3 전문 그대로. 권한을 더하지 않는다.
- lib.rs: single-instance를 가장 먼저 등록한다(다시 실행하면 최소화를 풀고 기존 창을 앞으로).
  이어서 window-state를 등록하고, setup에서 메인 창을 만든다.
- 메인 창: 라벨 main, 1280×800, 최소 960×600, 화면 가운데. 제목은 식별자가 .dev로 끝나면 「Recall (개발)」, 아니면 「Recall」.
- window.rs에 Tauri 창 없이 테스트할 수 있는 순수 함수 두 개를 둔다.
  - fn is_allowed_identifier(identifier: &str, is_debug: bool) -> bool
    디버그 빌드이면서 .dev로 끝나지 않으면 false. false면 setup 맨 앞에서 이유를 stderr에 쓰고 종료 코드 1로 끝낸다.
  - fn is_app_url(url: &tauri::Url, is_debug: bool) -> bool
    http://tauri.localhost 는 항상 허용, http://localhost:1420 은 디버그에서만 허용.
    문자열 앞부분 비교가 아니라 스킴·호스트·포트를 비교한다. on_navigation에서 쓴다.

### 화면
- src/index.css: Tailwind v4와 beUI 테마(https://beui.dev/theme.css의 내용을 복사). 실행 중에 외부 주소를 불러오지 않는다.
  글꼴은 07 · 7.1의 시스템 글꼴.
- src/lib/theme.ts: prefers-color-scheme을 따라 <html>의 .dark를 붙이고 뗀다. 실행 중에 바뀌어도 따라간다.
- src/lib/blockReload.ts: 배포 빌드에서만 등록한다.
  - F5, Ctrl+R, Ctrl+Shift+R의 기본 동작을 막는다.
  - 우클릭 기본 메뉴는 input, textarea, contenteditable 안에서만 허용한다.
  - 판단은 순수 함수 isReloadKey(event), allowsContextMenu(target)로 나눈다.
- beUI Button은 `npx shadcn@latest add @beui/button-base`로 넣는다. sound는 켜지 않는다.

### 임시 시험 화면 src/dev/CspProbe.tsx
작업 08에서 지울 화면이다. 한 화면에 다음을 보여 준다.
1. CodeMirror 6 편집기: Markdown 모드, 예시 본문(소제목과 bash 코드 블록)
2. Shiki 결과: JavaScript 정규식 엔진 + codeToTokens로 bash와 java 예시를 React 요소로 그린다. 언어와 테마는 번들에 넣는다.
3. beUI Button과, 누르면 움직이는 motion 요소 하나
4. CSP 위반 수: 문서의 securitypolicyviolation 이벤트를 세고, 위반한 directive 이름을 함께 표시한다.
   이벤트 구독은 다른 것을 그리기 전에(main.tsx에서) 시작해 처음 위반도 놓치지 않는다.
5. 「외부로 이동」 버튼: window.location.href = "https://example.invalid/". 창이 그대로여야 정상이다.
6. onCloseRequested를 구독한다(막지 않음). 창이 정상으로 닫히면 권한 세 개가 충분하다는 뜻이다.

예시 내용은 모두 지어낸 값을 쓴다(공개 저장소).

## 완료 기준
- [ ] `npm run dev:app`: 제목이 「Recall (개발)」인 창이 뜨고 시험 화면이 보인다.
- [ ] `npm run tauri dev`(.dev 설정 없음): 창을 만들지 않고 이유를 출력한 뒤 종료한다.
- [ ] `npm run build:check`가 성공하고, `src-tauri/target/release/recall.exe`를 실행하면
  - 편집기 입력, 코드 색, 버튼 움직임이 정상이고 CSP 위반이 0이다.
  - 「외부로 이동」을 눌러도 창이 그대로다.
  - 편집기에 글을 쓴 뒤 F5, Ctrl+R을 눌러도 글이 남아 있다.
  - 실행 중에 다시 실행하면 새 창 없이 기존 창이 앞으로 온다.
  - 창이 정상으로 닫히고, 다시 켜면 위치와 크기가 복원된다.
- [ ] 테스트 (먼저 쓰고 실패를 확인한 뒤 구현한다)
  - Rust is_allowed_identifier: (com.recall.desktop, 디버그) → false, (com.recall.desktop.dev, 디버그) → true,
    (com.recall.desktop, 배포) → true
  - Rust is_app_url: http://tauri.localhost/ 허용. http://localhost:1420/ 은 디버그만 허용.
    https://example.com/, http://tauri.localhost.example.com/, http://localhost:3000/ 은 거부
  - Vitest isReloadKey: F5, Ctrl+R, Ctrl+Shift+R은 true. 그냥 r, Ctrl+S는 false
  - Vitest allowsContextMenu: input과 contenteditable 안쪽 요소는 true, 일반 div는 false
- [ ] 통과해야 하는 명령: `npm test`, `npm run build`, src-tauri에서 `cargo test`,
  `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check`
- [ ] `git status`에 node_modules, dist, target, *.db가 나오지 않는다.

창을 직접 조작해 확인할 수 없는 항목은 통과로 적지 말고 「사용자 확인 필요」로 보고한다.

## 보고할 것
- 바꾼 파일 목록, 실제로 고정된 주요 버전
- 설계 문서와 다르게 한 부분과 이유, 가정, 남은 문제
- CSP 위반이 있었다면 directive 이름과 원인. CSP나 권한을 임의로 넓히지 말고 보고한다.
- 위 완료 기준 항목별 결과(통과 / 실패 / 사용자 확인 필요)
- 커밋은 하지 않는다.
````

## 변경 이력

| 날짜 | 버전 | 내용 |
| --- | --- | --- |
| 2026-12-22 | v1 | 최초 작성 |
