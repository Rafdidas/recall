# Recall

메모, 명령어, 링크처럼 오래 보관할 자료를 한곳에 모아 두고, 필요할 때 바로 다시 꺼내 쓰는 **로컬 우선 데스크톱 앱**입니다.

> **현재 상태: Phase 1 완료 (v0.1.0).** 개발자 본인이 Windows에서 써 보는 단계입니다. 내려받아 바로 쓰는 배포 파일은 아직 없고, 쓰려면 소스를 직접 빌드해야 합니다.

## 왜 만드나

자료가 스티커 메모, 브라우저 즐겨찾기, 메신저에 흩어져 있으면 어디에 적었는지부터 떠올려야 합니다. Recall은 메모 속 단어 하나만 기억해도 찾을 수 있게 하는 것을 목표로 합니다.

## 할 수 있는 것

- **메모**: 설명, 소제목, 코드 블록, 링크를 Markdown으로 한 메모에 담기
- **분류**: 직접 만든 분류 트리로 정리하고, 메모 하나를 여러 분류에 연결
- **검색**: 제목과 본문을 함께 검색. 단어의 일부나 한국어 두 글자로도 찾기
- **첫 화면**: 즐겨찾기와 최근 자주 본 메모
- **꺼내 쓰기**: 코드 블록 복사, 기본 브라우저로 링크 열기
- **휴지통과 백업**: 삭제한 메모 복원, DB 파일 내보내기
- **키보드**: 마우스 없이 검색하고, 목록을 오가며, 메모를 쓰고 저장하기

## 원칙

- 서버와 회원가입이 없습니다. 데이터는 내 PC의 SQLite 파일 하나에 저장합니다.
- 앱은 어떤 데이터도 외부로 보내지 않으며, 인터넷 없이 동작합니다.
- DB는 암호화하지 않습니다. 비밀번호나 토큰을 저장하지 마세요.

## 단축키

| 키 | 동작 |
| --- | --- |
| `Ctrl+K` | 검색창으로 이동 |
| `Ctrl+N` | 새 메모 |
| `Ctrl+S` | 저장 |
| `↑` `↓` `Home` `End` | 목록에서 이동 (메모는 `Enter`로 열기) |
| `Delete` | 고른 메모를 휴지통으로 (5초 안에 실행 취소 가능) |
| `F2` | 고른 분류 이름 바꾸기 |
| `Esc` | 검색 지우기, 대화상자 닫기 |

## 직접 빌드하기

Windows 11에서 확인했습니다. 아래 도구가 필요합니다.

- [Rust](https://rustup.rs) (버전은 `src-tauri/rust-toolchain.toml`에 고정)
- Visual Studio Build Tools의 C++ 도구
- Node.js와 npm (Node.js 26에서 확인)
- WebView2 (Windows 11에 포함)

```powershell
git clone https://github.com/Rafdidas/recall.git
cd recall
npm ci
npm run tauri build -- --no-bundle
```

`src-tauri\target\release\recall.exe`가 만들어집니다. 원하는 폴더에 복사해 실행하면 되고, 설치 과정은 없습니다. 서명하지 않은 파일이라 Windows나 백신이 경고할 수 있습니다.

## 데이터와 백업

- 메모는 `%APPDATA%\com.recall.desktop\recall.db`에 저장됩니다. 설정에서 위치를 확인할 수 있습니다.
- 백업은 **설정 → DB 파일 내보내기**로 합니다. 앱을 쓰는 중에 `recall.db`만 복사하면 최근에 쓴 내용이 빠질 수 있습니다.
- 백업으로 되돌리는 방법은 [배포 및 운영 문서의 15.7](docs/plans/plan_261222_15_배포및운영.md)에 있습니다.

## 개발

```powershell
npm run dev:app                       # 개발 실행
npm test                              # 화면 테스트
cargo test --manifest-path src-tauri/Cargo.toml   # Rust 테스트
npm run build:check -- --no-bundle    # 배포 빌드 확인
```

`dev:app`과 `build:check`는 실제 메모와 분리된 개발용 데이터(`com.recall.desktop.dev`)를 씁니다. `npm run tauri dev`는 쓰지 마세요.

## 기술 구성

| 영역 | 사용 |
| --- | --- |
| 앱 | Tauri 2 (Windows 우선) |
| 화면 | React, TypeScript, Vite, Tailwind CSS v4, beUI, TanStack Query |
| 편집·표시 | CodeMirror 6, react-markdown, Shiki |
| 백엔드 | Rust, rusqlite |
| 저장·검색 | SQLite, FTS5 (trigram) |

## 단계

| 단계 | 내용 |
| --- | --- |
| **Phase 1** (완료, 사용하며 다듬는 중) | 메모 저장, 분류, 검색, 다시 보기 |
| Phase 2 | 암호화 보관함 |
| Phase 3 | 프로젝트, 서버 등 여러 정보 유형 |
| Phase 4 | 통합 검색 |
| Phase 5 | 관계 시각화 |
| Phase 6 | 빠른 실행 |
| Phase 7 | 기기 간 동기화, 플러그인 |

## 문서

- [설계 문서 목차](docs/plans/README.md): 요구사항부터 화면, 명령, DB, 테스트, 운영까지 15개 문서
- [인수인계](docs/HANDOFF.md): 다른 PC에서 이어서 작업하기, 확인 도구, 남은 일
- [AGENTS.md](AGENTS.md): 코드 구현 규칙
- [CLAUDE.md](CLAUDE.md): 설계와 코드 검증 규칙

설계와 코드 검증은 Claude, 구현은 AI 워커(Codex, Claude)가 맡고, 결정과 검수는 사람이 합니다.
