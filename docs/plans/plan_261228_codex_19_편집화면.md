# Codex 프롬프트 19 — 편집 화면에서 비밀번호 잠그기

> 상태: v1 (2026-12-28) · 구현·검증 완료 · [Phase 2 구현 계획](plan_261228_p2_14_테스트와구현계획.md)의 작업 19.
> 19-1(편집기 안의 잠긴 값), 19-2(잠그기와 저장), 19-3(우클릭 메뉴, 보기, 값 바꾸기, 잠금 해제)으로 나눠 맡긴다. 앞부분의 검증이 끝난 뒤 다음을 시작한다.

````text
# 작업: 19 편집 화면에서 비밀번호 잠그기

## 참고 문서
- AGENTS.md
- docs/plans/plan_261228_p2_04_흐름과화면.md: 2절의 F-17, F-18, F-21, 3절의 DTL-2, 4절의 DLG-10·12·13, 6절
- docs/plans/plan_261228_p2_08_암호화와저장.md: 3절, 5.1~5.3, 6절, 8절, 9.1, 9.2
- docs/plans/plan_261228_p2_14_테스트와구현계획.md: 3절의 TC-SEC-31~38

## 목표
편집 모드에서 글자를 드래그해 우클릭, 단축키, 도구 줄 버튼으로 잠그면 `🔒 ••••••••`로 바뀌고, 저장하면 암호화된다. 잠긴 값은 편집기에서 글자 하나처럼 움직인다.

## 범위 밖
- 설정 화면(작업 20), Rust 코드, 의존성, capabilities, CSP, 문서

## 구현 규칙: 공통
- 새로 잠근 값의 평문은 useDraft의 ref(임시 번호 → 값) 한곳에만 둔다. React 상태, React Query, 알림, 콘솔, aria-label, title, data 속성에 넣지 않는다. 편집기의 실행 취소 기록에 남는 것은 편집기가 없어질 때 함께 사라지므로 괜찮다.
- 임시 번호는 앱이 켜져 있는 동안 1씩 커지고 다시 쓰지 않는다. 편집을 새로 시작해도 1로 돌아가지 않는다. 다른 편집에서 온 임시 표시가 엉뚱한 값과 이어지는 일을 막는다.
- 표시를 찾는 정규식은 secretMark.ts에만 둔다.
- 잠긴 값이 없는 메모의 편집, 단축키, 한글 입력, 저장은 지금과 같다.

## 구현 규칙: 19-1 편집기 안의 잠긴 값
- 만들 것: src/lib/secretEditor.ts와 테스트. 고칠 것: src/components/MarkdownEditor.tsx와 테스트, src/lib/secretMark.ts(위치나 임시 표시 만들기가 필요하면), src/index.css
- 저장된 표시와 임시 표시를 똑같이 `🔒 ••••••••` 위젯(Decoration.replace)으로 보여 준다. 문서 전체를 StateField로 계산하고 문서가 바뀔 때만 다시 계산한다. 보이는 부분만 계산하면 화면 밖의 커서에서 Backspace를 눌렀을 때 표시가 쪼개진다.
- 같은 범위를 EditorView.atomicRanges에 넣는다. 방향 키, Shift+방향 키, Ctrl+방향 키, Backspace, Delete, Ctrl+Backspace가 표시를 하나로 다룬다.
- 위젯은 WidgetType으로 만들고 eq를 구현해 다시 그리지 않게 한다. 모양은 보기 화면의 .secret-chip과 같되 커서는 기본 모양이다. aria-label은 「잠긴 값」. 번호를 화면 코드에 넣지 않는다.
- 위젯을 왼쪽 클릭하면 그 표시 전체가 선택된다. 복사하지 않는다(V-15).
- 복사, 잘라내기, 끌어서 옮기기로 나가는 글자는 clipboardOutputFilter에서 maskSecretMarks로 가린다.
- Recall 편집기로 다시 들어올 때 잠긴 값으로 돌려놓는 방법:
  1. 가릴 때 원래 글자(표시가 든 글자)를 모듈 변수에 기억한다. 클립보드용과 끌기용을 따로 둔다.
  2. copy, cut, dragstart에서 dataTransfer/clipboardData에 형식 `application/x-recall-secret`으로 무작위 확인값(crypto.randomUUID)을 함께 넣는다. 확인값은 기억한 글자와 짝이다. 표시가 없는 글자면 넣지 않는다. 클립보드에 표시, 번호, 값은 넣지 않는다.
  3. CodeMirror는 자기 복사 처리에서 clearData를 부르므로, 확인값은 그 뒤에 도는 view.dom의 이벤트 리스너에서 넣는다. 리스너는 편집기가 없어질 때 뗀다.
  4. paste와 drop에서 확인값이 기억한 것과 같을 때만 clipboardInputFilter가 기억한 글자를 넣는다. 다르거나 없으면 들어온 글자 그대로다. 우연히 같은 `••••••••`를 붙인 것을 잠긴 값으로 바꾸지 않는다.
- 들어오는 글자에 이 편집기가 값을 모르는 임시 표시가 있으면 그 표시를 빼고 넣고, onUnknownSecret을 한 번 부른다. 저장된 표시는 그대로 넣는다(없는 번호는 Rust가 거절한다).
- secretEditor.ts는 `secretEditor({ hasValue(tempId): boolean, onUnknownSecret(): void })` 확장 하나를 내보낸다. MarkdownEditor는 이 두 가지를 선택 속성으로 받고, 없으면 hasValue는 항상 false다. 최신 함수를 쓰도록 onChange처럼 ref로 둔다.
- 저장 중(읽기 전용)에는 붙여넣기와 잘라내기가 지금처럼 본문을 바꾸지 않는다.

## 구현 규칙: 19-2 잠그기와 저장
- 만들 것: src/features/vault/의 DLG-10. 고칠 것: VaultProvider.tsx, useDraft.ts, validateNote.ts, NoteEditor.tsx, EditorToolbar.tsx, MarkdownEditor.tsx, DetailPane.tsx, secretEditor.ts
- 잠그기는 함수 하나로 만들고 Ctrl+Shift+L과 도구 줄 [🔒]가 함께 쓴다. 19-3의 메뉴도 쓴다.
  1. 선택의 앞뒤 공백과 줄바꿈을 뺀 범위를 구한다(S-14).
  2. 검사와 문구: 비었거나 공백뿐 「잠글 글자를 선택하세요」, 표시 포함 「이미 잠긴 값이 들어 있습니다」, UTF-8로 16,384바이트 초과 「잠글 수 있는 길이를 넘었습니다. 16KB까지 잠글 수 있습니다」. 검사 함수는 validateNote.ts에 둔다.
  3. useVault()에 더한 prepare()로 열쇠를 준비한다. notSet이면 DLG-10, needsPassword면 DLG-11, ready면 바로 통과. 취소면 false. 창은 지금처럼 앱에 하나만 연다.
  4. 준비하는 동안 문서가 바뀌었거나, 저장이 시작됐거나, 편집기가 사라졌으면 잠그지 않는다.
  5. 새 임시 번호에 값을 적고, 한 트랜잭션으로 글자를 임시 표시로 바꾼다. 커서는 표시 바로 뒤. isolateHistory로 앞뒤 입력과 묶이지 않게 해 Ctrl+Z 한 번에 원래 글자로 돌아온다.
- 실행 취소와 다시 실행을 되풀이해도 값이 어긋나지 않게, 적은 값은 편집이 끝날 때까지 지우지 않는다. 저장할 때는 본문에 실제로 있는 임시 표시의 값만 번호마다 한 번씩 보낸다.
- 저장: createNote, updateNote를 vault.run으로 감싼다. 취소하면 편집을 유지하고 false. 실패하면 값을 유지한다.
- 저장 성공, [저장 안 함], 새 편집 시작에서 값을 모두 버린다.
- newSecrets를 보냈으면 저장 성공 뒤 cleanOldText를 기다리지 않고 부른다. 실패하면 오류의 message를 알림으로 보인다. 저장 결과에는 영향을 주지 않는다.
- onUnknownSecret 알림: 「붙여 넣은 잠긴 값을 찾을 수 없습니다. 지우고 다시 입력해 주세요」
- DLG-10: 문구와 모양은 04의 4절. PasswordInput 두 개. 제목과 버튼은 「정하기」와 「바꾸기」를 고를 수 있게 한다(작업 20이 쓴다). 12자는 글자 수([...값].length)로 센다. 두 입력이 다르면 두 번째 칸 아래에 「두 비밀번호가 다릅니다」. 앞뒤 공백을 지우지 않는다. 바깥 클릭으로 닫히지 않는다. 진행 중에는 닫거나 다시 누를 수 없다.
- 창이 닫히면 초점은 본문으로 돌아가고 선택은 그대로다.
- 도구 줄 [🔒]: 선택이 있어야 눌린다. Tooltip 「비밀번호 잠그기 (Ctrl+Shift+L)」. 저장 중에는 못 누른다.

## 구현 규칙: 19-3 우클릭 메뉴, 보기, 값 바꾸기, 잠금 해제
- 둘로 나눈다: 19-3a 선택한 글자의 메뉴, 19-3b 잠긴 값의 메뉴(복사, 보기, 값 바꾸기, 잠금 해제).
- 메뉴는 편집기를 감싸는 컴포넌트 하나(features/notes)에 두고 기존 components/motion/context-menu를 쓴다.
- 우클릭한 곳으로 메뉴를 고른다: 잠긴 값 위 → 잠긴 값 메뉴, 선택한 글자 위 → 선택 메뉴, 그 밖 → preventDefault를 하지 않아 Windows 기본 메뉴. Shift+F10과 메뉴 키는 선택이 표시 하나와 같으면 잠긴 값 메뉴, 선택이 있으면 선택 메뉴, 없으면 기본 메뉴.
- 저장 중에는 어떤 메뉴도 열지 않는다(기본 메뉴도 막는다).
- 잘라내기와 복사는 편집기에 초점을 돌려준 뒤 document.execCommand로 해서 19-1의 가림과 확인값이 그대로 적용되게 한다.
- 붙여넣기는 08의 9.2대로다. 창을 만들 때 enable_clipboard_access를 켠다(src-tauri/src/lib.rs 한 줄).
- 잠긴 값의 「복사」는 copy_with_secrets를 쓰고 임시 표시면 newSecrets에 그 값을 보낸다. 「보기」는 저장된 값이면 reveal_secret, 임시 값이면 getSecret이다. 30초 규칙과 가리는 때는 보기 화면(F-20)과 같다.
- DLG-12, 13과 F-21은 04의 문구를 그대로 쓴다. 값 바꾸기는 새 임시 번호의 표시로 바꾸고, 잠금 해제는 그 자리에 원래 글자를 넣는다. 둘 다 Ctrl+Z 한 번으로 돌아온다.

## 완료 기준
- [ ] 19-1은 TC-SEC-34(되돌리기 제외), 35, 19-2는 TC-SEC-31(메뉴 제외), 32, 33, 34, 36, 19-3은 31, 37, 38이 번호를 적은 주석과 함께 있다
- [ ] 규칙을 깨면 실패하는 테스트인지 스스로 확인하고 결과를 보고한다
- [ ] 기존 테스트가 확인하던 규칙을 약하게 만들지 않는다
- [ ] `npm test`, `npm run build` 통과

## 작업 환경
- 고칠 수 있는 것은 맡은 부분의 파일뿐이다. src-tauri/, AGENTS.md, CLAUDE.md, README.md, docs/, tools/는 고치지 않는다.
- 커밋, 되돌리기, 브랜치 변경, `npm run tauri build`·`build:check`·`dev:app`, 설치 파일 만들기와 실행을 하지 않는다.
- %APPDATA%의 com.recall.desktop, com.recall.desktop.dev 폴더를 열거나 바꾸지 않는다. PC의 클립보드를 읽거나 바꾸지 않는다.
- 테스트의 값은 모두 지어낸 것을 쓴다.
- 설계와 충돌하거나, 권한·CSP를 넓혀야 하거나, 새 의존성이 필요하면 멈추고 묻는다.

## 보고할 것
- 바꾼 파일 목록, 명령 결과(테스트 수), 깨 본 결과, 설계와 다르게 한 부분과 이유, 가정, 남은 문제
````

## 변경 이력

| 날짜 | 버전 | 내용 |
| --- | --- | --- |
| 2026-12-28 | v1 | 최초 작성 |
