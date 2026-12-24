# Codex 프롬프트 10 — 메모 쓰기

> 상태: v1 (2026-12-24) · 구현·검증 완료 · [구현 계획](plan_261222_구현계획.md)의 작업 10. 1부(편집기 부품과 작성 중 상태)와 2부(화면 연결)로 나눠 맡긴다. 워커에게는 참고 문서의 해당 절만 뽑은 발췌본을 함께 준다.

````text
# 작업: 10 메모 쓰기

## 참고 문서
- AGENTS.md
- 1부: 05 · F-01·F-02·F-03, 07 · DTL-2, 11 · 11.4·11.5, 13 · 13.3·13.8
- 2부: 07 · 7.3([새 메모])·DTL-0·DTL-1([편집])·7.7(공통 규칙, DLG-1), 06 · M-4·M-8·6.6·6.6.1, 13 · 13.5, 14 · TC-NOTE-12~14, TC-APP-11·12·14·16

## 목표
메모를 새로 쓰고 고칠 수 있다. 어떤 경우에도 쓰던 글을 말없이 잃지 않는다.

## 공통 규칙
- 아직 없는 기능의 버튼은 넣지 않는다: 검색창(작업 12), [분류 편집](11), 삭제(13). 상단바에는 앱 이름과 [새 메모]만 둔다.
- UI 컴포넌트(src/components/)는 src/api/, src/state/를 import하지 않는다. 동작은 콜백 props로 알린다.
- 제목·본문을 console에 남기지 않는다. 외부 요청, dangerouslySetInnerHTML을 쓰지 않는다. localStorage 등에 글을 저장하지 않는다.
- 색은 토큰(CSS 변수)과 color-mix만 쓴다. 색 코드를 직접 쓰지 않는다.
- 한 줄에 몰아 쓰지 않는다(120자 이내). import와 첫 함수, 함수와 함수 사이에 빈 줄을 넣는다. 까다로운 곳에는 이유를 한국어 주석으로 쓴다.
- BOM과 깨진 글자(???)를 남기지 않는다. 한글이 든 파일은 apply_patch로 고친다.

## 1부 — 편집기 부품과 작성 중 상태

### 파일
- 만들 것: src/components/MarkdownEditor.tsx, EditorToolbar.tsx, src/lib/editorCommands.ts(도구 줄 명령), src/lib/editorLanguages.ts, src/lib/editorTheme.ts, src/lib/validateNote.ts, src/state/useDraft.ts, 테스트 파일
- 고칠 것: src/state/useAppView.ts, package.json, package-lock.json
- 의존성(정확한 버전으로 고정): @codemirror/state 6.7.6, view 6.44.4, commands 6.11.2, language 6.13.1, legacy-modes 6.5.5. 이미 잠긴 버전과 같아 중복 설치가 없어야 한다.
  묶음 패키지 codemirror는 쓰지 않으므로 package.json에서 뺀다. 다른 CodeMirror 래퍼를 넣지 않는다.

### MarkdownEditor
- props: value, readOnly, onChange(value), autoFocus?, 그리고 도구 줄이 편집기에 명령을 보낼 방법(ref로 EditorView 또는 run(command) 하나만 노출).
- EditorView는 mount 때 한 번 만들고 unmount 때 destroy한다. 글자를 칠 때마다 다시 만들지 않는다. value가 편집기 내용과 다를 때만 바깥 값을 반영한다. StrictMode에서 두 개가 생기지 않는다.
- 확장: history, 기본 키, 줄바꿈(lineWrapping), Markdown(@codemirror/lang-markdown), 코드 블록 언어 강조, 테마, readOnly. 줄 번호·자동 완성·자동 괄호·검색 패널은 넣지 않는다.
  basicSetup을 쓰지 않는다(줄 번호가 함께 들어온다).
- readOnly는 Compartment로 바꾼다. EditorState.readOnly와 EditorView.editable을 함께 바꾼다.
- 탭: 선택이 없으면 공백 2칸, 여러 줄을 고르면 들여쓰기. Shift+Tab은 내어쓰기. indentUnit도 공백 2칸.
- 글꼴: 15px, 코드 글꼴(index.css의 code와 같은 목록). CodeMirror 기본 테마는 .cm-scroller에 monospace를 직접 주므로 .cm-scroller에도 지정해야 한글 글꼴이 적용된다.
- 테마: 배경 투명, 글자 --foreground, 커서·선택·현재 줄이 라이트와 다크에서 모두 보인다. 강조 색은 comment, string, number, keyword, heading(굵게), link, 표시 기호(흐리게)만 정한다.
  --accent 등은 라이트 모드에서 흐리므로 color-mix로 --foreground를 섞는다.
- 높이는 내용만큼 늘고 스크롤은 상세 칸이 한다. 빈 편집기도 높이가 최소 240px이고, 빈 곳을 눌러도 커서가 들어간다.
- 접근성 이름 「본문」(contentAttributes의 aria-label). 맞춤법 검사는 끈다.
- 코드 블록 언어(editorLanguages.ts): 7.6.1의 이름을 legacy-modes와 StreamLanguage로 연결한다. bat은 모드가 없으므로 강조 없이 둔다. shell·dockerfile·properties 이름도 된다.

### EditorToolbar와 명령
- 버튼 [H2] [H3] [코드 블록] [링크]. beUI Button 작은 크기 + Tooltip. 저장 중에는 눌러지지 않는다. 버튼을 눌러도 편집기의 선택이 유지되고, 실행 뒤 초점은 편집기에 있다.
- H2/H3: 선택한 줄의 앞에 붙인다. 이미 다른 소제목 기호가 있으면 바꾸고, 같은 기호면 그대로 둔다.
- 코드 블록: ```bash / 빈 줄 / ``` 세 줄을 넣고 커서를 가운데 줄에 둔다. 줄 중간이면 앞뒤에 줄바꿈을 넣어 ```가 줄의 처음에 온다. 글을 고른 상태면 그 글을 가운데에 넣는다.
- 링크: 고른 글자를 [글자](https://)로 감싸고 커서를 https:// 뒤에 둔다. 고른 글자가 없으면 [](https://)를 넣고 커서를 [] 안에 둔다.
- 실행 취소(Ctrl+Z) 한 번에 되돌아간다.

### validateNote(title, body)
- 화면에서 먼저 확인한다. 제목은 trim한 뒤 비었는지, 글자 수([...s].length) 200 이하, 본문은 UTF-8 1,048,576바이트 이하. 문구는 13.3 그대로. 결과는 { field: 'title' | 'body', message } | null.

### useAppView에 추가
- showNote(note): 저장한 메모를 보기 모드로 보인다. getNote를 부르지 않고 setQueryData(["note", id], note) 뒤 noteId와 mode를 바꾼다. 요청 번호를 올린다.
- startNew(): noteId = null, mode = "new". startEdit(): mode가 "view"이고 noteId가 있을 때만 mode = "edit". 둘 다 요청 번호를 올린다.
  불러오는 중이던 다른 메모가 늦게 도착해 편집 화면을 덮어쓰면 쓰던 글을 잃기 때문이다. 그 이유를 주석으로 쓴다.
- stopEdit(): edit → view, new → empty.
- "edit"일 때 save_app_state에 저장되는 값은 보기 모드와 같다(목록과 메모 번호).

### useDraft
type Draft = { noteId: number | null; categoryId: number | null; title: string; body: string };
type DraftControl = {
  draft: Draft | null;
  isDirty: boolean;
  isSaving: boolean;
  error: { field: 'title' | 'body'; message: string } | null;
  confirming: boolean;                 // DLG-1이 열려 있는가
  startNew(categoryId: number | null): void;
  startEdit(note: Note): void;
  change(patch: { title?: string; body?: string }): void;
  save(): Promise<boolean>;            // 성공하면 true. 실패하면 false, 내용 유지
  cancel(): void;                      // [취소] 버튼
  guard(action: () => void): void;
  answer(choice: 'save' | 'discard' | 'cancel'): void;   // DLG-1의 버튼
};
- App이 가진다. 성공했을 때 화면을 바꾸는 일은 인자로 받은 콜백(onSaved(note), onDiscard())으로 한다. 오류 알림은 useToasts.
- 최신 값은 ref에도 둔다. 저장, guard, 창 닫기는 항상 ref의 값을 읽는다(그려지기 전의 마지막 글자도 저장되게).
- isDirty: 처음 값과 비교한다. 제목은 trim해서, 본문은 \r\n을 \n으로 바꿔 비교한다(CodeMirror가 줄바꿈을 \n으로 바꾸므로 고치지 않은 메모가 바뀐 것으로 보이면 안 된다).
  새 메모는 제목과 본문이 모두 비어 있으면 변경 없음.
- save: 저장 중이거나 draft가 없으면 아무것도 하지 않고 false. validateNote에 걸리면 error를 채우고 false. 고치는 중이고 변경이 없으면 명령을 부르지 않고 보기로 돌아가며 true.
  새 메모면 createNote({ title, body, categoryId }), 아니면 updateNote({ id, title, body }).
  성공: 8.7의 표대로 무효화(sidebar, home, notes, note/id, search), draft를 비우고 onSaved(note).
  실패: draft를 그대로 둔다. VALIDATION이고 field가 title/body면 error에, 그 밖은 showError(message). NOT_FOUND와 NOTE_IN_TRASH도 편집 화면과 내용을 유지하고, note/id를 무효화하지 않는다.
- change: 저장 중에는 무시한다. 고친 칸의 error를 지운다.
- guard(action):
  저장 중이거나 DLG-1이 이미 열려 있으면 무시한다(기억하지 않는다).
  변경이 없으면 draft를 비우고 onDiscard() 뒤 바로 action. draft가 없으면 바로 action.
  변경이 있으면 action을 기억하고 confirming = true.
- answer: save → 대화상자를 닫고 저장, 성공하면 기억한 action 실행, 실패하면 편집 유지하고 action을 버린다. discard → draft를 비우고 onDiscard() 뒤 action. cancel → action만 버린다.
  두 번 불려도 action은 한 번만 실행된다.
- cancel(): guard로 처리한다(기억할 동작은 빈 함수). 새 메모면 DTL-0, 고치는 중이면 그 메모의 보기.

### 1부 완료 기준
- [ ] 테스트를 먼저 쓴다. invoke만 가짜로 바꾼다.
  - useDraft: TC-NOTE-12의 상태 부분(응답 전 save 두 번 → create_note 한 번, 저장 중 change·guard 무시, 실패하면 내용 그대로), TC-NOTE-13(NOT_FOUND, NOTE_IN_TRASH, INTERNAL), 검증 오류 세 가지(200자/201자, 이모지, 한글 1MB 경계),
    변경 없음 저장 → 호출 없음, \r\n 본문은 변경 아님, 제목 끝 공백만 → 변경 아님, 되돌려 쓰면 변경 없음, guard의 세 선택과 저장 실패, answer 두 번, DLG-1이 열린 동안 다른 guard 무시, 무효화 키 확인, 오프라인에서도 저장(TC-APP-14)
  - useAppView: 메모 B를 불러오는 중에 startEdit/startNew → B가 늦게 와도 편집 유지. showNote는 get_note를 부르지 않음
  - editorCommands: EditorState로 결과 글과 커서 위치. 줄 처음, 줄 중간, 여러 줄 선택, 빈 글, 실행 취소
  - MarkdownEditor: 입력 → onChange, 바깥 value 반영, readOnly에서 입력 안 됨, StrictMode에서 편집기 하나, unmount 뒤 정리
- [ ] npm test, npm run build 통과

## 2부 — 화면 연결

### 파일
- 만들 것: src/features/notes/NoteEditor.tsx, src/features/search/TopBar.tsx, src/features/workspace/UnsavedChangesDialog.tsx, src/features/workspace/useShortcuts.ts, useCloseGuard.ts, 테스트 파일
- 고칠 것: src/App.tsx, DetailPane.tsx, src/features/notes/NoteView.tsx·NoteViewHeader.tsx, HomeList.tsx(첫 메모 안내의 [새 메모]), src/layouts/MainLayout.tsx(상단바 자리 A, 대화상자 자리), Sidebar·CategoryTree·NoteList·TrashList(memo만)
- beUI: npx shadcn@latest add @beui/input @beui/center-morph-modal. index.css는 바뀌면 안 된다.

### 규칙
- 08의 selectList, openNote, 칩 이동, [새 메모]는 모두 guard를 거친다. 지금 목록을 다시 고른 경우는 guard보다 먼저 걸러 아무 일도 하지 않는다(대화상자도 띄우지 않는다).
- [새 메모]: 상단바, DTL-0, 첫 메모 안내. categoryId는 누른 때의 목록이 분류면 그 ID, 아니면 null. 저장 뒤 목록은 그대로 둔다(M-4).
- [편집]: 머리 줄의 ✎ 아이콘 버튼(Tooltip 「편집」)과 본문 더블 클릭(링크와 버튼 위는 제외). 본문 서식 표시에 실패해도 [편집]은 된다. 휴지통 메모에는 없다.
- DetailPane은 mode가 "edit"나 "new"면 조회 결과와 관계없이 NoteEditor를 그린다. 편집 중 재조회가 실패하거나 끝나도 편집기가 사라지거나 내용이 바뀌지 않는다.
- NoteEditor: 도구 줄 48px(왼쪽 도구, 오른쪽 [취소] [저장]), 제목(beUI Input, 22px, 자리 표시 「제목」, error, reserveErrorLine), 구분선, 본문 편집기, 편집기 아래 본문 오류 줄. 도구 줄은 스크롤해도 위에 남는다. 최대 760px.
  새 메모는 제목에, 고치기는 본문에 커서를 둔다. 제목 오류가 나면 제목으로 초점을 옮긴다. 제목에서 Enter를 누르면 본문으로 간다(한글 조합 중에는 제외).
  저장 중에는 제목·편집기가 읽기 전용이고 버튼이 비활성이다. 저장 버튼에는 「저장」과 「Ctrl+S」를 보인다.
- 보기에서 편집으로, 편집에서 보기로 바뀌면 상세 칸은 맨 위로 간다. 저장 결과의 재조회로는 움직이지 않는다.
- DLG-1: 07 · 7.7. 제목이 비어 있으면 「'새 메모'의 변경 내용을 저장할까요?」. Esc와 닫기 버튼은 [취소], 바깥 클릭으로 닫히지 않는다. 첫 초점은 [취소]. 닫히면 초점이 편집기로 돌아간다. 뒤 화면은 조작할 수 없다.
- 단축키(useShortcuts, window에 하나): Ctrl+S는 항상 기본 동작을 막고 편집 중이면 저장. Ctrl+N은 항상 기본 동작을 막고 새 메모. 대화상자가 열려 있으면 둘 다 무시한다.
  키는 event.code(KeyS, KeyN)로도 확인한다(한글 입력 상태에서 key가 다르게 올 수 있다). 누르고 있는 동안의 반복(event.repeat)은 무시한다. Shift나 Alt가 함께 눌리면 처리하지 않는다.
  한글 조합 중에 Ctrl+S를 누르면 입력 칸의 초점을 잠깐 빼서 조합을 끝내고 다음 순서(setTimeout 0)에 저장한다. 마지막 글자가 빠지면 안 된다.
- 창 닫기(useCloseGuard): getCurrentWindow().onCloseRequested를 한 번 등록한다(StrictMode와 늦은 등록 해제 포함).
  저장 중이거나 DLG-1이 열려 있으면 preventDefault만. 변경이 없으면 막지 않는다. 변경이 있으면 preventDefault 뒤 guard(() => getCurrentWindow().destroy()).
  처리 함수 안에서 오류가 나 창이 닫히지 않게 되는 경우가 없어야 한다. destroy 실패는 showError.
- 작성 중인 글은 App이 가진다. 편집기가 그리기 오류를 내도 [다시 표시]로 이어 쓴다.
- 글자를 칠 때 사이드바와 목록을 다시 그리지 않는다(memo와 고정된 콜백).

### 2부 완료 기준
- [ ] 테스트: TC-NOTE-12(화면 전체: 저장 중 읽기 전용, 이동·새 메모·창 닫기 무시), TC-NOTE-13, TC-NOTE-14, TC-APP-11(세 선택 × 다른 메모·다른 목록·새 메모, 저장 실패, 변경 없음), TC-APP-12(닫기: 세 선택, 저장 실패, 변경 없음, 두 번 누름 → 대화상자 하나),
  TC-APP-16(편집기 오류 뒤 [다시 표시] → 쓰던 글 유지, 본문 표시 오류에서도 [편집]), TC-APP-22의 Ctrl+N 부분, 분류 목록에서 만든 메모의 categoryId, 홈·휴지통에서는 null, 지금 목록을 다시 누름 → 대화상자 없음,
  편집 중 재조회 실패 → 편집기 유지, 글자 입력에 목록이 다시 그려지지 않음, 저장 뒤 recordView: true 호출이 늘지 않음
- [ ] 1부와 이전 작업의 테스트를 지우거나 약하게 하지 않는다.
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
