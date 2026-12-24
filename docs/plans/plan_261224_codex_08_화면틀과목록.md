# Codex 프롬프트 08 — 화면 틀, 목록, 마지막 화면 복원

> 상태: v1 (2026-12-24) · 구현·검증 완료 (2026-12-24) · [구현 계획](plan_261222_구현계획.md)의 작업 08. 분량이 커서 1부(데이터와 화면 상태)와 2부(화면)로 나눠 맡긴다. 워커에게는 참고 문서의 해당 절만 뽑은 발췌본을 함께 준다.

````text
# 작업: 08 화면 틀, 목록, 마지막 화면 복원

## 참고 문서
- AGENTS.md
- 1부: 08 · 8.2·8.3·8.7, 11 · 11.3.2·11.6·11.13, 06 · 6.5.1, 13 · 13.5, 14 · TC-HOME-06, TC-APP-13·14
- 2부: 06 · 6.2, 07 · 7.1~7.5·7.10, 13 · 13.5

## 목표
사이드바와 목록이 보이고, 메모를 고르면 제목과 본문이 보이고, 앱을 다시 켜면 마지막 화면이 돌아온다.

## 공통 규칙
- 아직 만들지 않은 기능의 버튼과 메뉴는 넣지 않는다(눌러도 아무 일 없는 버튼을 두지 않는다). 이번에 빼는 것:
  검색창, [새 메모](빈 상태 안의 버튼 포함), 분류 [+]와 우클릭 메뉴, 설정, 메모 우클릭 메뉴, [휴지통 비우기], 편집·즐겨찾기·삭제·복원 버튼, 알림(토스트).
- invoke는 src/api/에서만 부른다. UI 컴포넌트(src/components/)는 src/api/와 src/state/를 import하지 않는다.
- 외부 요청, dangerouslySetInnerHTML, 상태 관리 라이브러리를 넣지 않는다. 메모 제목·본문을 console에 남기지 않는다.
- 사용자는 화면 코드도 읽는다. 파일마다 책임을 한 줄, 까다로운 곳(요청 번호 비교, 저장 순서)에는 이유를 한국어 주석으로 쓴다.
- BOM과 깨진 글자(???)를 남기지 않는다. 한글이 든 파일은 apply_patch로 고친다.

## 1부 — 데이터와 화면 상태

### 파일
- 만들 것: src/api/types.ts, client.ts(invoke를 감싸는 함수 하나), notes.ts, categories.ts, search.ts, app.ts, queries.ts(조회 훅), queryClient.ts, src/state/useAppView.ts, src/state/saveQueue.ts, 테스트 파일(*.test.ts, *.test.tsx)
- 고칠 것: package.json, package-lock.json, src/main.tsx, src/App.tsx
- 지울 것: src/dev/ (CspProbe와 main.tsx의 CSP 위반 수집 코드)
- 의존성: @tanstack/react-query 5.108.9만 추가한다(정확한 버전으로 고정).

### API
- types.ts는 08 · 8.2와 Rust models.rs에 1:1로 맞춘다. 명령 24개의 함수를 모두 만든다. 이름은 명령 이름의 camelCase.
  인자는 invoke(명령, { input }) 모양, 인자가 없는 명령은 input을 보내지 않는다.
- 조회 훅: useSidebar, useHome, useNotes(list), useNote(id). 키는 8.7의 표 그대로. useNote는 recordView: false로만 부른다.
- queryClient.ts는 13.5의 기본 설정 그대로인 QueryClient를 만드는 함수를 내보낸다(테스트마다 새로 만들 수 있게).

### useAppView
  type DetailMode = "empty" | "view" | "edit" | "new" | "trash";
  type AppView = {
    ready: boolean;                       // 마지막 화면 복원이 끝났는가
    list: ListRef;
    noteId: number | null;
    mode: DetailMode;
    openFailure: { id: number; error: AppError } | null;  // 사용자가 연 메모를 불러오지 못함
    selectList(list: ListRef): void;      // D는 empty (M-1)
    openNote(id: number): Promise<void>;  // 11.6의 순서. 마지막에 누른 메모만 반영
    closeDetail(): void;
  };
- openNote 순서(11.6): ① getNote({ id, recordView: true })를 직접 호출 → ② setQueryData(["note", id], note) → ③ noteId와 mode를 바꿈. fetchQuery나 useQuery로 바꾸지 않는다.
- mode는 note.deletedAt이 있으면 "trash", 없으면 "view". "edit"와 "new"는 작업 10에서 쓴다.
- 요청 번호(ref) 하나를 openNote, selectList, closeDetail, 복원이 함께 쓴다. 시작할 때 번호를 올리고, 결과가 왔을 때 번호가 그대로일 때만 화면에 반영한다.
  그래서 A, B를 빠르게 누르면 B만, 불러오는 중에 목록을 바꾸면 빈 상세가 남는다.
- openNote가 실패하면 reject하지 않고 noteId = null, mode = "empty", openFailure를 채운다. NOT_FOUND면 ["sidebar"], ["home"], ["notes"]를 무효화한다. 다음 이동이나 열기에서 openFailure를 지운다.
- 같은 목록을 다시 고르면 아무것도 바꾸지 않는다. 비교는 kind와 categoryId 값으로 한다.

### 복원 (11.3.2, 6.5.1)
- 앱 시작에 한 번. getAppState → 목록을 정함 → home이 아니면 목록 조회가 성공해야 메모를 복원 → getNote(recordView: false) → 휴지통 여부가 목록과 맞는지 확인.
- 목록이 NOT_FOUND면 home + empty. 목록 조회가 다른 오류로 실패하면 목록은 그대로 두고 상세만 empty. getAppState 실패면 home + empty.
- 복원 중의 실패는 openFailure로 만들지 않는다. 복원이 끝날 때까지 ready는 false다.
- 복원 중에 사용자가 목록이나 메모를 고르면 사용자의 선택이 이기고 ready가 true가 된다.
- React StrictMode에서 effect가 두 번 실행되어도 결과가 같아야 한다.

### 화면 상태 저장 (11.13)
- ready가 된 뒤 list나 noteId가 저장된 값과 달라지면 saveAppState를 부른다. 복원한 값 그대로면 부르지 않는다. 복원 실패로 home이 된 경우는 부른다.
  복원이 끝나기 전에는 부르지 않는다(중간 상태가 마지막 메모를 지우게 된다). getAppState가 실패했으면 사용자가 이동하기 전에는 저장하지 않는다.
- Rust 명령은 여러 스레드에서 돌아 먼저 보낸 저장이 나중에 끝날 수 있다. saveQueue.ts에서 한 번에 하나만 보내고, 보내는 동안 바뀐 값은 마지막 것 하나만 이어서 보낸다.
- 실패하면 console.warn에 오류 코드만 남기고, 다음 값은 계속 저장한다.

### 1부의 App.tsx
- QueryClientProvider와 useAppView를 연결하고, 확인용으로 목록 종류와 메모 제목만 보이는 아주 단순한 화면을 둔다. 2부에서 바꾼다.

### 1부 완료 기준
- [ ] 테스트를 먼저 쓴다. @tauri-apps/api/core의 invoke만 가짜로 바꾼다(src/api를 통째로 가짜로 만들지 않는다).
  - TC-HOME-06: 메모를 열 때마다 recordView: true가 정확히 한 번. useNote가 화면에 있는 상태에서 창 포커스(visibilitychange, focus)가 돌아와도 늘지 않음. StrictMode에서도 같음.
    11.6의 순서를 바꾸면 실패하는 테스트: 같은 id의 recordView: false 조회가 진행 중일 때 openNote를 불러도 recordView: true가 나간다.
  - TC-APP-13: 6.5.1 표의 경우마다 하나씩(첫 실행, 네 목록, 분류 삭제됨, 메모 삭제됨, 휴지통 여부 불일치 양쪽 방향, 목록에 없는 메모), getAppState 실패, 복원 중 사용자가 이동
  - TC-APP-14: onlineManager.setOnline(false)에서 조회와 저장이 호출됨. 끝나면 되돌린다.
  - (번호 없음) A, B를 이어 누르고 A가 늦게 옴 → 화면과 마지막 saveAppState가 B. 불러오는 중 목록 이동 → 빈 상세
  - (번호 없음) openNote 실패(NOT_FOUND, INTERNAL), 저장이 겹칠 때의 순서와 마지막 값, 저장 실패 뒤 다음 저장, 복원만 하면 저장 호출 없음
  - (번호 없음) 명령 24개의 이름과 인자 모양을 표로 확인
- [ ] npm test, npm run build 통과

## 2부 — 화면

### 파일
- 만들 것: src/layouts/MainLayout.tsx, src/features/sidebar/Sidebar.tsx, src/features/categories/CategoryTree.tsx, src/features/workspace/ListPane.tsx·DetailPane.tsx,
  src/features/home/HomeList.tsx, src/features/notes/NoteList.tsx, src/features/trash/TrashList.tsx,
  src/components/NavItem.tsx·NoteListItem.tsx·EmptyState.tsx·ErrorBoundary.tsx·QueryError.tsx, src/lib/formatDate.ts, 테스트 파일
- beUI: npx shadcn@latest add @beui/file-tree, @beui/shared-layout-bg, @beui/tooltip. 함께 설치되는 lucide-react, @floating-ui/dom은 허용하고 버전을 정확히 고정한다.
  src/index.css의 기존 내용이 바뀌면 안 된다(바뀌면 되돌리고 필요한 토큰만 보고). src/lib의 beUI 파일이 새 버전으로 바뀌는 것은 괜찮지만 기존 Button이 빌드되어야 한다.
- 고칠 것: src/App.tsx, src/index.css(높이와 스크롤에 필요한 것만), package.json, package-lock.json

### 화면 규칙
- MainLayout: 상단바 48px(지금은 앱 이름 「Recall」만), 사이드바 240px, 목록 320px, 상세는 나머지(최소 400px). 창 전체는 스크롤되지 않고 칸마다 따로 스크롤된다. 데이터를 읽지 않고 자리(children)만 받는다.
- 사이드바: 홈, 「분류」 묶음, 미분류, 휴지통. 숫자는 0이면 표시하지 않는다. 선택 표시는 전체에서 하나뿐이고 aria-current를 붙인다.
  분류가 없으면 「분류」 아래에 「아직 분류가 없습니다」(만들기 버튼이 생기는 작업 11에서 07의 문구로 바꾼다).
- CategoryTree: beUI File Tree를 고쳐 숫자를 붙이고, 하위가 없으면 펼침 화살표를 숨긴다(파일 맨 위에 수정 주석). 선택과 펼침 모두 제어 방식.
  펼침 상태는 App에서 useState로 가지고 저장하지 않는다. 고른 분류가 접힌 상위 안에 있으면(복원 직후) 상위들을 펼친다. 사용자가 그 뒤에 접은 것을 다시 펼치지 않는다.
  긴 이름은 말줄임 + Tooltip.
- 목록: 머리글 40px 「이름 · 개수」. 홈은 즐겨찾기와 자주 본 메모 묶음. 상태별 문구는 7.5 그대로. 메모가 하나도 없으면(totalNotes 0) 「첫 메모를 만들어 보세요」만 보인다.
  분류 이름은 sidebar 자료에서 찾는다. 항목은 button으로 만들어 Tab과 Enter로도 열 수 있게 한다. 목록 순서는 Rust가 준 순서 그대로다.
- NoteListItem의 둘째 줄은 meta 글자로 받는다. isTrash 같은 플래그를 만들지 않는다.
- 날짜: formatDate.ts에 U-8 형식을 만든다. 지금 시각을 인자로 받는 순수 함수. 「오후 3:20 수정」, 「12월 3일 수정」, 「2025. 11. 28. 수정」, 휴지통은 「삭제」. 현지 시각 기준.
- 상세: 제목(22px)과 서식 없는 본문(줄바꿈 유지, 최대 760px)만. 빈 상태는 「왼쪽 목록에서 메모를 고르세요」.
  openFailure가 있으면 상세에 표시한다: NOT_FOUND는 오류의 문구만, 그 외는 「메모를 불러오지 못했습니다」와 [다시 시도].
- 조회 실패는 13.5의 문구와 [다시 시도]를 그 칸에만 보인다. 이미 보이는 내용이 있으면 그대로 둔다. 불러오는 동안은 빈 칸으로 둔다(깜빡이는 표시를 넣지 않는다).
- ErrorBoundary: 사이드바, 목록, 상세 각각과 앱 전체. 목록이나 메모가 바뀌면 영역의 오류 상태도 풀린다.
- ready가 false인 동안에는 목록과 상세 칸을 비워 둔다(홈이 잠깐 보였다 바뀌지 않게).

### 2부 완료 기준
- [ ] 테스트: 목록 종류별 표시와 빈 상태 문구, 선택 표시가 하나뿐, 메모 누르기 → 상세 표시, 사이드바 이동 → 빈 상세, 숫자 0 숨김, 조회 실패와 [다시 시도],
  한 칸의 그리기 오류가 다른 칸을 없애지 않음, 상위 분류 자동 펼침, 날짜 형식(오늘 자정 직후, 정오, 어제, 작년 12월 31일)
- [ ] 1부 테스트를 지우거나 약하게 하지 않는다.
- [ ] npm test, npm run build, npm run build:check, src-tauri에서 cargo test 통과. 설치 파일은 실행하지 않는다.

## 범위 밖
- src-tauri/의 모든 파일(capabilities, tauri.conf.json, CSP 포함), 문서, Markdown 표시와 코드 강조(작업 09)

## 작업 환경
- 커밋, 되돌리기, 브랜치 변경, `npm run tauri build`, `npm run tauri dev`, 전역 설치를 하지 않는다. .dev가 없는 com.recall.desktop 데이터 폴더에 접근하지 않는다.
- 예시 자료에 실제 메모, 회사 시스템 이름, 주소, 개인 정보를 넣지 않는다.
- 설계와 충돌하거나, 권한·CSP를 넓혀야 하거나, 범위 밖 파일을 고쳐야 하면 먼저 질문한다.

## 보고할 것
- 바꾼 파일, 추가된 패키지와 버전, 설계와 다르게 한 부분과 이유, 가정, 명령 결과, 남은 문제
````

## 변경 이력

| 날짜 | 버전 | 내용 |
| --- | --- | --- |
| 2026-12-24 | v1 | 최초 작성 |
