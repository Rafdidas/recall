# Codex 프롬프트 09 — 메모 보기

> 상태: v1 (2026-12-24) · 구현·검증 완료 · [구현 계획](plan_261222_구현계획.md)의 작업 09. 1부(본문 표시)와 2부(머리 줄, 알림)로 나눠 맡긴다. 워커에게는 참고 문서의 해당 절만 뽑은 발췌본을 함께 준다.

````text
# 작업: 09 메모 보기

## 참고 문서
- AGENTS.md
- 1부: 07 · 7.6.1·7.6.2, 12 · 12.4(코드 강조), 05 · F-05·F-06, 13 · 13.5, 14 · TC-APP-15·16·17·21
- 2부: 07 · DTL-1·DTL-3·7.8, 05 · F-09, 11 · 11.8, 08 · 8.7, 13 · 13.5

## 목표
메모 본문을 Markdown 서식으로 보여 주고, 코드 블록을 강조하고 복사하며, 링크를 기본 브라우저로 열고, 즐겨찾기를 켜고 끈다.

## 공통 규칙
- 아직 없는 기능의 버튼은 넣지 않는다: [분류 편집](작업 11), 편집(10), 삭제·복원·영구 삭제(13).
- dangerouslySetInnerHTML, codeToHtml, rehype-raw, WASM 엔진, shiki의 전체 묶음(shiki, shiki/bundle/*, shiki/wasm)을 쓰지 않는다. 외부 요청을 만들지 않는다.
- UI 컴포넌트(src/components/)는 src/api/, src/state/를 import하지 않는다. 동작은 콜백 props로 알린다.
- 메모 제목·본문·주소·복사한 글을 console에 남기지 않는다.
- 한 줄에 몰아 쓰지 않는다(120자 이내). import와 첫 함수, 함수와 함수 사이에 빈 줄을 넣는다. 까다로운 곳에는 이유를 한국어 주석으로 쓴다.
- BOM과 깨진 글자(???)를 남기지 않는다. 한글이 든 파일은 apply_patch로 고친다.

## 1부 — 본문 표시

### 파일
- 만들 것: src/components/MarkdownView.tsx, CodeBlock.tsx, src/lib/highlighter.ts, src/lib/markdownLinks.ts(링크 정리 remark 플러그인), src/lib/markdownText.ts(이미지·HTML을 글자로 바꾸는 플러그인), 테스트 파일
- 고칠 것: src/components/ErrorBoundary.tsx(fallback prop), src/index.css(본문 모양과 Shiki 색 전환에 필요한 것만), src/features/workspace/DetailPane.tsx(본문을 MarkdownView로 바꾸는 최소 연결), package.json, package-lock.json
- 의존성: react-markdown 10.1.0, remark-gfm 4.0.1, remark-breaks 4.0.0, unist-util-visit 5.2.0, 개발용 @types/mdast. 버전을 정확히 고정한다. shiki 4.7.0은 이미 있다.
- beUI: npx shadcn@latest add @beui/action-swap-blur. index.css는 바뀌면 안 된다.

### MarkdownView
- props: body, onOpenLink(url), onCopyError(). 모든 규칙은 07 · 7.6.2의 표 그대로.
- 링크는 href가 없는 `<a role="link" tabIndex={0}>`로 그리고 클릭과 Enter에서 onOpenLink를 부른다. title에 주소를 넣는다.
  href를 두면 가운데 클릭, Ctrl+클릭, 끌어 놓기로 앱 창이 움직이거나 새 창이 열릴 수 있기 때문이다. 그 이유를 주석으로 쓴다.
- 링크 정리(markdownLinks.ts):
  - http://, https://가 아니면(mailto:, javascript:, file:, 상대 주소, #각주 등) 링크를 풀고 글자만 남긴다. 서식(굵게 등)은 유지한다.
  - 본문에 그대로 적은 주소인지는 원문으로 구분한다: 위치(position)가 없거나, 원문이 `[`나 `<`로 시작하지 않는 link 노드. 그중 www.로 시작하는 것과 이메일은 글자로 되돌린다.
  - 그대로 적은 주소에서 영문·숫자 바로 뒤에 한글이 나오면 그 앞까지만 링크로 하고 나머지는 글자로 붙인다. `[글자](주소)`와 `<주소>`는 바꾸지 않는다.
  - `[글자][참조]` 형식(linkReference)의 주소에도 스킴 규칙을 지킨다.
- 이미지는 `대체 글자 (주소)`를 글자로 보여 준다. img 요소를 만들지 않는다.
- raw HTML은 태그까지 글자 그대로, 여러 줄이면 줄바꿈도 유지한다.
- 각주 묶음 제목은 「각주」로 한다(remarkRehypeOptions).
- react-markdown의 components와 플러그인 배열은 컴포넌트 밖의 상수로 두거나 useMemo로 고정한다. 매번 새로 만들면 CodeBlock이 다시 만들어져 「복사됨」 표시가 사라진다. MarkdownView는 memo로 감싼다.

### CodeBlock과 highlighter
- 머리 줄: 언어 이름(없으면 비움)과 [복사]. 복사하는 글은 코드 텍스트 그대로(마지막 줄바꿈 하나만 제외, ``` 줄과 언어 이름 제외).
- navigator.clipboard.writeText를 쓴다. 성공하면 1.5초 동안 「복사됨」, 다시 누르면 1.5초를 새로 센다. 실패하면 onCopyError. 사라진 뒤 상태를 바꾸지 않도록 타이머를 정리한다.
- highlighter.ts: createHighlighterCoreSync(shiki/core) + createJavaScriptRegexEngine(shiki/engine/javascript). 언어와 테마는 shiki/langs/*, shiki/themes/*에서 필요한 것만 가져온다.
  언어 파일은 bash, powershell, bat, sql, java, xml, yaml, json, ini(properties를 포함), javascript, typescript, rust, python, docker, diff, markdown. 테마는 github-light, github-dark.
  모두 JavaScript 엔진에서 동작하고 shell, properties, dockerfile 이름도 되는 것을 확인했다.
- highlighter는 처음 코드 블록이 나올 때 import()로 불러온다(앱 시작을 늦추지 않게). 불러오기 전과 실패했을 때는 강조 없는 코드를 보여 준다.
- codeToTokens에 themes { light, dark }와 defaultColor: false를 주고, 토큰의 htmlStyle(--shiki-light, --shiki-dark)을 React style로 넣는다. 색 선택은 index.css에서 .dark로 바꾼다. 배경은 --card.
- 언어 이름은 소문자로 비교한다. 지원하지 않는 언어는 강조 없이 이름만 보여 준다. 코드가 100,000자를 넘으면 강조하지 않는다(화면 멈춤 방지).
- 강조 결과는 useMemo로 기억한다.

### 오류
- ErrorBoundary에 fallback?: ReactNode를 추가한다. MarkdownView의 그리기 오류 → 「서식을 표시하지 못해 원문을 보여 줍니다」와 원문(줄바꿈 유지). 본문이 바뀌면 풀린다. CodeBlock의 강조 오류 → 강조 없는 코드, 복사는 가능.

### 1부 완료 기준
- [ ] 테스트를 먼저 쓴다.
  - TC-APP-15: <script>, <img onerror>, javascript: 링크(대문자, 앞 공백, 참조 형식 포함), 외부 이미지 → img·script 요소와 href가 화면에 없음, 태그는 글자로 보임
  - TC-APP-16(본문): 그리기 오류 → 원문. 다른 본문으로 바뀌면 다시 서식 표시
  - TC-APP-17: 복사한 글이 정확히 코드뿐(여러 줄, 들여쓰기, 빈 줄, 끝 공백 유지), 「복사됨」 1.5초, 다시 누름, 실패 시 onCopyError
  - TC-APP-21: 14의 문장 그대로와 추가 경우: 줄 끝의 주소, 괄호 안 주소, `https://a.com입니다`, `https://a.com/?q=was한글`, `[글자](https://a.com/was한글)`은 그대로, 굵은 글자 안 주소
  - (번호 없음) 표, 체크 목록(누를 수 없음), 소제목, 인라인 코드, 코드 블록 안의 주소와 HTML은 바뀌지 않음, 지원하지 않는 언어, 강조 색이 토큰에 들어감, 100,000자 초과
- [ ] npm test, npm run build 통과. 빌드 결과에 onig.wasm이 없고, highlighter가 따로 나뉜 파일인지 확인해 크기를 보고한다.

## 2부 — 머리 줄, 즐겨찾기, 알림

### 파일
- 만들 것: src/features/notes/NoteView.tsx, NoteViewHeader.tsx, src/features/trash/TrashNoteView.tsx, src/features/workspace/ToastHost.tsx, src/state/useToasts.ts, src/api/mutations.ts(변경 훅), src/components/ChipRow.tsx, 테스트 파일
- 고칠 것: src/App.tsx, DetailPane.tsx, src/layouts/MainLayout.tsx(알림 자리 E와 상세 스크롤), src/api/queryClient.ts, src/lib/formatDate.ts, package 파일
- beUI: npx shadcn@latest add @beui/animated-toast-stack. sound는 끈다.

### 알림
- useToasts(): { showError(message): void; showInfo(message, detail?): void; showUndo(message, onUndo): void }. 구현 계획의 이름 그대로.
  React 밖의 작은 저장소와 useSyncExternalStore로 만든다. 목록을 읽는 훅은 ToastHost만 쓴다. 돌려주는 함수는 그릴 때마다 바뀌지 않는다.
- 7.8의 표대로: 화면 아래 가운데, 최대 3개, showUndo 5초 [실행 취소], showInfo 3초(detail은 두 번째 줄), showError는 [닫기]를 누를 때까지.
  같은 오류 문구가 이미 떠 있으면 새로 쌓지 않는다. [실행 취소]는 한 번만 실행되고 알림을 닫는다.
- 이미 보이는 내용을 다시 불러오다 실패하면 내용은 두고 showError만 띄운다(13.5). QueryCache의 onError에서 query.state.data가 있을 때만 알린다. 문구는 AppError.message.

### 머리 줄 (07 · DTL-1)
- 분류 경로 칩: 연결된 분류마다 버튼 하나, 「개발 › 명령어」. 누르면 그 분류 목록으로 간다. 연결이 없으면 「미분류」 칩 하나이고 누르면 미분류 목록으로 간다.
  칩 전체가 버튼 하나이므로 beUI Breadcrumb(항목마다 따로인 탐색 줄) 대신 직접 만든다.
- 칩이 한 줄을 넘으면 뒤쪽을 「+2」로 접고 Tooltip에 나머지 이름을 보여 준다. ChipRow가 너비를 재고 ResizeObserver로 다시 계산한다. ResizeObserver가 없는 환경(jsdom)에서는 모두 보인다. 칩 하나가 칸보다 길면 말줄임.
- ☆/★ 아이콘 버튼 + Tooltip 「즐겨찾기」, aria-pressed. 켜짐은 --accent.
  setFavorite가 진행 중이면 다시 보내지 않는다. 성공하면 8.7의 표대로 무효화한다. 실패하면 showError, NOT_FOUND와 NOTE_IN_TRASH면 8.7의 같은 키도 무효화한다. 미리 바꿔 보여 주지 않는다.
- 제목 22px, 그 아래 「12월 3일 수정 · 11월 20일 만듦」(12px 보조), 구분선, 본문. 본문 최대 760px, 왼쪽 정렬.
- 휴지통 메모는 TrashNoteView: 칩과 ☆ 대신 「12월 3일 삭제됨」, 본문은 같은 MarkdownView. 링크와 복사는 된다.

### 연결
- 링크: openExternalUrl({ url }). 실패하면 showError(message). 복사 실패: showError("복사하지 못했습니다").
- 다른 메모를 열면 상세 칸의 스크롤이 맨 위로 간다. 같은 메모의 자료가 갱신될 때는 스크롤과 「복사됨」 표시가 그대로다.

### 2부 완료 기준
- [ ] 테스트: 즐겨찾기 켜기·끄기의 인자와 무효화, 진행 중 두 번 누름 → 한 번만 호출, 실패 → 알림과 별 모양 유지, 칩 누르기 → 그 목록 + 빈 상세, 미분류 칩, 휴지통 메모에 ☆와 칩 없음,
  링크 누르기 → open_external_url 한 번과 실패 알림, 알림 시간(3초, 5초, 계속), 같은 오류 중복 없음, 실행 취소 한 번, 다시 불러오기 실패 시 내용 유지 + 알림, 처음 불러오기 실패는 알림 없음, 날짜 문구
- [ ] 1부와 이전 작업의 테스트를 지우거나 약하게 하지 않는다. TC-HOME-06이 그대로 통과한다.
- [ ] npm test, npm run build, npm run build:check 통과. 설치 파일은 실행하지 않는다.

## 범위 밖
- src-tauri/의 모든 파일(capabilities, tauri.conf.json, CSP 포함), 문서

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
