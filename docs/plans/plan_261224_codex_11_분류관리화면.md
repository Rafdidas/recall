# Codex 프롬프트 11 — 분류 관리 화면

> 상태: v1 (2026-12-24) · 구현·검증 완료 · [구현 계획](plan_261222_구현계획.md)의 작업 11. 1부(대화상자 틀과 분류 만들기·이름·이동·삭제)와 2부(메모의 분류 연결과 메모 우클릭 메뉴)로 나눠 맡긴다. 워커에게는 참고 문서의 해당 절만 뽑은 발췌본을 함께 준다.

````text
# 작업: 11 분류 관리 화면

## 참고 문서
- AGENTS.md
- 1부: 05 · F-10·F-12, 06 · M-7, 07 · 7.4·7.4.1·7.7(DLG-3·4·5·9), 11 · 11.10, 13 · 13.3, 08 · 8.7, 14 · TC-CAT-12
- 2부: 05 · F-11, 06 · M-5, 07 · DTL-1([분류 편집])·7.5(메모 우클릭)·DLG-2, 11 · 11.8, 13 · 13.3, 08 · 8.7

## 목표
사이드바에서 분류를 만들고, 이름을 바꾸고, 옮기고, 지운다. 메모를 여러 분류에 연결하고 뺀다.

## 공통 규칙
- 아직 없는 기능은 넣지 않는다: 설정 항목(작업 14), 검색(12), 메모 삭제·복원·영구 삭제와 휴지통 목록의 우클릭 메뉴(13).
- UI 컴포넌트(src/components/)는 src/api/, src/state/를 import하지 않는다. 문구와 자료는 props로 받는다.
- 대화상자는 각자 한 가지만 책임진다. 한 파일이 200줄을 넘으면 나눈다. isX 같은 플래그 props를 늘리지 않는다.
- 분류 이름을 console에 남기지 않는다. 색은 토큰만 쓴다.
- 한 줄에 몰아 쓰지 않는다(120자 이내). import와 첫 함수, 함수와 함수 사이에 빈 줄을 넣는다. 까다로운 곳에는 이유를 한국어 주석으로 쓴다.
- BOM과 깨진 글자(???)를 남기지 않는다. 한글이 든 파일은 apply_patch로 고친다.
- 어떤 분류 동작도 편집 중인 글을 말없이 버리지 않는다.

## 1부 — 대화상자 틀과 분류 관리

### 파일
- 만들 것: src/components/Dialog.tsx(공통 틀), ConfirmDialog.tsx, src/lib/categoryTree.ts(순수 함수), src/features/categories/의 CategoryContextMenu.tsx, CategoryNameDialog.tsx, CategoryMoveDialog.tsx, CategoryDeleteDialog.tsx, useCategoryDialogs.ts(열린 대화상자 하나를 관리), 테스트 파일
- 고칠 것: src/App.tsx, src/state/useAppView.ts, src/api/mutations.ts, Sidebar.tsx, CategoryTree.tsx, useExpandedCategories.ts, UnsavedChangesDialog.tsx(공통 틀 사용), useShortcuts.ts, src/components/motion/file-tree.tsx(행에 data-value를 붙이는 정도만. 파일 맨 위 수정 주석 갱신), package 파일
- beUI: npx shadcn@latest add @beui/context-menu @beui/radio @beui/card. index.css는 바뀌면 안 된다.

### Dialog (07 · 7.7 공통 규칙)
- 제목, 너비(400/440), 안쪽 여백 24px, 오른쪽 아래 버튼, × 버튼, Esc = 취소. 바깥 클릭도 취소. DLG-1만 바깥 클릭으로 닫히지 않는다.
- 처음 초점을 줄 요소를 정할 수 있다(확인형은 [취소], 입력형은 입력 칸). 닫히면 열기 전 요소로 초점이 돌아가고, 그 요소가 사라졌으면 사이드바에서 고른 항목으로 간다.
- 명령이 진행 중이면 버튼이 비활성이고 Esc, 바깥 클릭, ×, Enter를 무시한다. 같은 명령은 한 번만 나간다.
- DLG-1의 동작은 바뀌면 안 된다. 기존 테스트를 그대로 통과한다.

### 대화상자를 여는 규칙 (useCategoryDialogs)
- 한 번에 하나만 열린다. 열린 동안 Ctrl+N과 Ctrl+S는 무시한다(기본 동작은 막는다).
- 열린 동안 창 닫기로 DLG-1이 필요해지면, 명령이 진행 중이 아니면 이 대화상자를 닫고 DLG-1을 연다. 두 개가 겹치지 않는다.
- 편집 중에도 분류를 만들고 고칠 수 있다. 이때 DLG-1을 띄우지 않고, 편집 내용과 상세 칸은 그대로다.

### 사이드바
- 「분류」 제목 오른쪽에 [+] 아이콘 버튼(aria-label과 Tooltip 「새 분류」) → DLG-9(최상위).
- 분류가 없으면 「[+]로 첫 분류를 만드세요」.
- 분류 우클릭 → 7.4.1의 네 항목. 우클릭은 선택(목록 이동)을 바꾸지 않는다. 메뉴가 어느 분류의 것인지 행에 표시된다.
  키보드의 메뉴 키(Shift+F10)로도 열린다. 고정 항목(홈 등) 우클릭은 아무 메뉴도 열지 않는다. 사이드바 빈 곳은 「최상위 분류 만들기」 하나만.
- F2: 초점이 사이드바 안에 있을 때만. 초점이 있는 분류, 없으면 지금 고른 분류의 DLG-9. 입력 칸과 편집기 안에서는 동작하지 않는다.

### DLG-9 만들기·이름 바꾸기
- 제목은 새 분류 / 하위 분류 만들기 / 이름 바꾸기. 버튼은 [만들기] / [바꾸기]. 하위 분류면 「상위: 개발 › 명령어」, 이름 바꾸기면 기존 이름이 전체 선택된 상태.
- 화면에서 먼저 검사한다: trim 뒤 비었음, 50자([...s].length) 초과. 문구는 13.3. DUPLICATE_NAME과 VALIDATION(name)도 같은 오류 줄에 표시하고 대화상자와 입력값을 유지한다. 고치면 오류를 지운다.
- Enter로 확정한다(한글 조합 중에는 제외). 이름이 그대로면 명령 없이 닫는다(대소문자만 바꾼 것은 보낸다).
- 하위 분류를 만들면 상위를 펼쳐 보이게 한다. 목록 이동은 하지 않는다.

### DLG-3 이동
- 맨 위 「최상위」와 분류 트리(모두 펼침, 들여쓰기, 최대 높이 360px 스크롤). beUI Radio 단일 선택. 자기 자신과 모든 하위 분류는 비활성.
- 지금 위치가 선택된 채 열린다. 그대로면 [이동]이 비활성. DUPLICATE_NAME, INVALID_MOVE는 대화상자 안에 표시하고 유지한다.
- 옮긴 뒤 새 상위를 펼친다.

### DLG-4·5 삭제
- 먼저 previewCategoryDeletion을 부르고 결과가 오면 연다. childCount가 0이면 DLG-4, 아니면 DLG-5. 결과가 오기 전에 다른 분류의 메뉴를 고르면 마지막 것만 연다.
- DLG-4: 「'<이름>' 분류를 삭제합니다. 연결된 메모 N개는 지워지지 않습니다.」 N이 0이면 뒤 문장을 뺀다. mode는 keepChildren.
- DLG-5: 07의 문구와 두 선택지(beUI Card, role은 radio와 같게, 방향키와 Space로 고를 수 있게). 처음에는 아무것도 고르지 않은 상태이고 [삭제]가 비활성. N = descendantCount + 1, M = linkedNoteCountWithDescendants.
  이름이 바뀌는 분류가 있으면 ②에 「이름이 바뀌는 분류: 명령어 → 명령어 (2)」. 여러 개면 줄마다 하나, 많으면 스크롤.
- 처음 초점은 [취소]. [삭제]는 위험 색.

### 삭제 뒤의 화면 (06 · M-7, TC-CAT-12)
- 지금 목록이 지워진 분류(하위까지 삭제면 자손 포함)면 목록은 홈으로 간다.
  변경이 있는 편집 중이거나 저장 중이면 상세(편집기, 쓰던 글, 커서)는 그대로 둔다. 아니면 상세는 DTL-0(변경 없는 편집 상태도 닫는다).
- 지금 목록이 지워진 분류가 아니면 목록과 상세를 그대로 둔다.
- useAppView에 이 일을 하는 함수를 추가한다(예: leaveDeletedCategory(keepDetail)). selectList를 쓰면 상세가 비워져 쓰던 글이 사라진다.
- 지워진 분류의 목록 조회(["notes", 그 분류])는 removeQueries로 없애고 다시 부르지 않는다. 다시 부르면 NOT_FOUND 알림이 뜬다. 먼저 홈으로 옮긴 뒤 나머지를 무효화한다.
- 새 메모를 쓰던 중이고 그 분류가 지워졌어도 저장은 된다(Rust가 연결만 건너뛴다).

### 명령 뒤 무효화와 오류
- 8.7의 표 그대로: 만들기·이름·이동 → sidebar, note(전체). 삭제 → sidebar, notes(전체), note(전체).
- NOT_FOUND(그 사이 지워진 분류): 대화상자를 닫고 showError, sidebar 무효화. INTERNAL: 대화상자를 유지하고 showError.

### 1부 완료 기준
- [ ] 테스트를 먼저 쓴다.
  - TC-CAT-12: 보던 분류 삭제, 보던 분류의 상위를 하위까지 삭제, keepChildren이면 보던 하위 분류는 유지, 변경 있는 편집 중(목록만 홈, 글 그대로, DLG-1 없음, 이어서 저장 가능), 변경 없는 편집 중, 저장 중, NOT_FOUND 알림이 뜨지 않음
  - DLG-9: 세 용도의 제목·버튼·인자, 검증, 중복 오류 유지, 조합 중 Enter, 두 번 Enter → 한 번 호출, 그대로면 호출 없음
  - DLG-3: 비활성 항목(손자 포함), 현재 위치, 최상위로 → newParentId null, 오류 유지
  - DLG-4·5: 숫자와 문구, N이 0, 선택 전 비활성, 두 mode의 인자, 이름 변경 목록
  - 우클릭이 목록을 바꾸지 않음, 빈 곳 메뉴, F2의 범위, 대화상자 중 Ctrl+N 무시, 창 닫기와 겹침, 명령 뒤 무효화 키
- [ ] 이전 작업의 테스트를 지우거나 약하게 하지 않는다. npm test, npm run build 통과.

## 2부 — 메모의 분류 연결과 메모 우클릭 메뉴

### 파일
- 만들 것: src/features/categories/CategoryPickerDialog.tsx, src/features/notes/NoteContextMenu.tsx, 테스트 파일
- 고칠 것: src/App.tsx, NoteView.tsx, NoteViewHeader.tsx, NoteList.tsx, HomeList.tsx, src/api/mutations.ts, useCategoryDialogs.ts, package 파일
- beUI: npx shadcn@latest add @beui/checkbox. index.css는 바뀌면 안 된다.

### DLG-2 분류 편집
- 보기 모드 머리 줄, 칩 오른쪽에 [분류 편집](작은 크기, 테두리만). 휴지통 메모와 편집 모드에는 없다. 머리 줄이 좁아도 칩이 먼저 접히고 버튼은 잘리지 않는다.
- 분류 트리 전체를 들여쓴 Checkbox 목록으로 보여 준다(최대 높이 360px, 스크롤). 지금 연결된 분류가 체크되어 있다. 상위를 체크해도 하위는 바뀌지 않는다.
- 위의 Input으로 이름을 거른다(대소문자 무시, 앞뒤 공백 무시). 맞는 분류와 그 상위들을 보여 주고, 맞지 않는 상위는 흐리게 보이되 체크할 수 있다. 걸러져 안 보이는 체크도 유지된다. 맞는 것이 없으면 「일치하는 분류가 없습니다」.
- 분류가 하나도 없으면 「[+]로 첫 분류를 만드세요」와 비활성 [적용].
- [적용]은 setNoteCategories 한 번. 바뀐 것이 없으면 명령 없이 닫는다. 결과 Note를 setQueryData로 넣고 sidebar, notes, note/id를 무효화한다.
- 지금 분류에서 빠져도 상세는 그대로 둔다(M-5의 예외).
- 오류: NOTE_IN_TRASH → 닫고 showError, note/id와 notes, sidebar 무효화. NOT_FOUND → 닫고 showError, 같은 키 무효화. INTERNAL → 유지하고 showError.

### 메모 우클릭 메뉴 (07 · 7.5)
- 홈, 분류, 미분류 목록의 메모: 「열기」, 「즐겨찾기 추가」 또는 「즐겨찾기 해제」, 「이 분류에서 빼기」(분류 목록에서만). 우클릭만으로는 메모가 열리지 않는다.
- 「열기」는 클릭과 같은 길(guard)을 거친다. 즐겨찾기는 useSetFavorite를 함께 쓴다.
- 「이 분류에서 빼기」: removeNoteFromCategory({ noteId, categoryId }) → sidebar, notes, note/id 무효화. 확인창은 없다.
  상세에 보이던 메모면 DTL-0(M-5). 단 그 메모를 고치는 중이고 변경이 있거나 저장 중이면 상세를 그대로 둔다(쓰던 글을 잃지 않게). 다른 메모를 보고 있으면 상세는 그대로다.

### 2부 완료 기준
- [ ] 테스트: 체크 상태와 인자(추가·해제 함께, 모두 해제 → 빈 배열), 거르기 뒤 숨은 체크 유지, 변경 없음 → 호출 없음, 두 번 누름, 오류 세 가지, 적용 뒤 상세 유지,
  메뉴 항목이 목록 종류에 맞음, 열기는 guard를 거침, 빼기 뒤 상세(보던 메모, 다른 메모, 변경 있는 편집 중), 즐겨찾기 인자
- [ ] npm test, npm run build, `npm run build:check -- --no-bundle` 통과(설치 파일을 만들지 않는다).

## 범위 밖
- src-tauri/의 모든 파일(capabilities, tauri.conf.json, CSP 포함), 문서, 드래그로 옮기기와 순서 바꾸기

## 작업 환경
- 커밋, 되돌리기, 브랜치 변경, `npm run tauri build`, `npm run tauri dev`, 전역 설치, 설치 파일 만들기와 실행을 하지 않는다. 백신 설정과 target의 설치 파일을 건드리지 않는다. .dev가 없는 com.recall.desktop 데이터 폴더에 접근하지 않는다.
- 예시 자료에 실제 메모, 회사 시스템 이름, 주소, 개인 정보를 넣지 않는다.
- 설계와 충돌하거나, 권한·CSP를 넓혀야 하거나, 범위 밖 파일을 고쳐야 하면 먼저 질문한다.

## 보고할 것
- 바꾼 파일, 추가된 패키지와 버전, 설계와 다르게 한 부분과 이유, 가정, 명령 결과, 남은 문제
````

## 변경 이력

| 날짜 | 버전 | 내용 |
| --- | --- | --- |
| 2026-12-24 | v1 | 최초 작성 |
