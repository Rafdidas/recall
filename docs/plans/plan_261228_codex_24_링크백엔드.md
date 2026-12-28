# Codex 프롬프트 24 — 메모 링크 백엔드

> 상태: v1 (2026-12-28) · 구현·검증 완료 · [`0.3.0` 구현 계획](plan_261228_p5_14_테스트와구현계획.md)의 작업 24.
> 한 번에 검증할 수 있게 24-1(찾기와 읽기)과 24-2(제목 바꾸기)로 나눠 맡긴다. 24-1의 검증이 끝난 뒤 24-2를 시작한다.

````text
# 작업: 24 메모 링크 백엔드

## 참고 문서
- AGENTS.md
- docs/plans/plan_261228_p5_08_저장과명령.md: 1~3, 6, 8절 (규칙, 이름, 타입, 문구의 기준)
- docs/plans/plan_261228_p5_14_테스트와구현계획.md: 2절의 「24」, 3절의 TC-LINK-01~18
- docs/plans/plan_261228_p5_02_요구사항정책.md: R-34~R-48

## 목표
본문의 `[[메모 제목]]`을 찾아 어느 메모인지 알아내고, 이 메모를 가리키는 메모를 찾고, 제목을 바꿀 때 다른 메모의 링크도 함께 바꾼다. 화면에서 달라지는 것은 없다. DB 구조는 바꾸지 않는다.

## 범위 (Rust 경로는 모두 src-tauri 아래)

### 24-1 찾기와 읽기
- 만들 것: src/services/note_links.rs, src/db/note_links.rs, src/commands/note_links.rs, 테스트
- 고칠 것: Cargo.toml, Cargo.lock, src/models.rs, src/services/notes.rs(read_note가 links를 채움), src/services/secrets.rs(자리 표시가 있는지 보는 함수), src/lib.rs, 각 mod.rs, Note를 만드는 기존 코드와 테스트
- 화면: src/api/types.ts, src/api/notes.ts(새 명령 래퍼), src/api/commands.test.ts. Note에 links가 생겨 타입이 맞지 않는 기존 테스트 자료에 `links: []`
- 명령: search_titles, resolve_note_link, list_backlinks
- 테스트: TC-LINK-01~10, 17, 18

### 24-2 제목 바꾸기
- 고칠 것: src/services/note_links.rs, src/db/note_links.rs, src/services/notes.rs(update_note), src/commands/notes.rs, src/models.rs, src/error.rs, 테스트
- 화면: src/api/types.ts, src/api/notes.ts, src/state/useDraft.ts에서 바뀐 결과 `{ note, linkChange }`의 note를 쓰는 것까지만. 그 때문에 바뀌는 기존 테스트의 자료
- 테스트: TC-LINK-11~16

## 범위 밖
- 링크를 화면에 그리는 일, 알림, 자동 완성(작업 25, 26), md 내보내기(27), 마이그레이션, capabilities, CSP, 문서

## 구현 규칙: 24-1

### 찾기 (find_links, can_link)
- DB를 모르는 순수한 함수다. 규칙은 08의 2.1과 2.3 그대로다.
- pulldown-cmark =0.13.6, `default-features = false`. ENABLE_TABLES, ENABLE_FOOTNOTES, ENABLE_STRIKETHROUGH, ENABLE_TASKLISTS를 켜고 into_offset_iter로 코드, HTML, 웹 링크, 이미지의 바이트 범위와 표의 범위를 얻는다. API는 받은 crate의 소스에서 확인한다.
- 본문에 `[[`가 없으면 해석기를 돌리지 않고 빈 목록을 돌려준다.
- 본문은 앞에서부터 한 번만 훑는다. 링크마다 앞쪽을 다시 읽거나, 제외 범위를 처음부터 다시 훑지 않는다(제외 범위도 순서대로 함께 나아간다). 앞에 `\`나 `[`가 아주 길게 이어진 본문도 느려지지 않아야 한다.
- 웹 주소에 이어진 링크인지는 마지막 공백 뒤에 `http://`, `https://`, `www.`가 나왔는지를 훑으면서 기억해 판단한다(대소문자 무시).
- RawLink의 start와 end는 바이트 위치이고 `[[`와 `]]`를 포함한다. `[`가 3개 이상이면 맨 앞 두 개, `]`가 3개 이상이면 맨 뒤 두 개가 표시다.
- 정규식 crate를 추가하지 않는다.

### 해석
- 08의 2.2 순서 그대로다. 제목 비교 열쇠를 만드는 함수는 하나만 둔다(앞뒤 공백 제거, to_ascii_lowercase).
- 본문에 링크가 있을 때만 note의 id, title, deleted_at을 한 번 읽어 제목 → 메모들의 HashMap을 만든다. 링크마다 SQL을 부르지 않는다.
- 해석한 결과에는 원문에서 제목 부분이 어디까지인지도 남긴다. 24-2에서 보일 글자를 원문 그대로 남기는 데 쓴다.
- NoteLink의 start와 end는 UTF-16 단위다. 본문을 한 번 훑으면서 바꾼다. 링크마다 처음부터 세지 않는다.
- state: 휴지통 밖에 1개면 found, 2개 이상이면 many, 휴지통에만 있으면 trashed, 없으면 missing. count는 휴지통 밖의 수(자기 자신 포함).
- 자리 표시 모양은 services/secrets.rs의 함수로 확인한다. note_links.rs에 특수 글자를 다시 적지 않는다.

### 명령
- search_titles: 08의 3.2. 제목 조건은 LIKE와 ESCAPE로 하고, 앞부분이 맞는 것 먼저 → updated_at 최신순 → id 순. can_link가 아닌 제목은 건너뛰고 20개가 찰 때까지 읽는다. query의 앞뒤 공백은 뺀다.
- resolve_note_link: target을 08의 2.2로 해석한다. fromId의 메모는 notes에서 빼고 isSelf로 알린다. 아무 메모도 없으면 title은 첫 번째 `|` 앞의 글자다.
- list_backlinks: 08의 3.3. 받은 id의 메모가 없으면 NOT_FOUND(NOTE_NOT_FOUND), 휴지통에 있으면 빈 목록. updated_at 최신순, 같으면 id 큰 것 먼저.
- line: 잠긴 값을 `••••••••`로 바꾸는 일을 자르기보다 먼저 한다. 바꾸면 위치가 달라지므로, 그 줄을 조각으로 나눠 새 문자열을 만들고 링크가 시작하는 곳을 새로 기억한다. 자르기는 글자 단위이고 결과는 `…`을 포함해 120자 이하다.
- TitleItem의 분류 경로는 notes.rs의 기존 함수를 함께 쓴다.
- 명령의 실패 로그에 제목, 검색어, target을 남기지 않는다. 기존 log_failure를 쓴다.

## 구현 규칙: 24-2
- 08의 3.4 순서 그대로, update_note의 한 트랜잭션 안에서 한다. 옛 제목으로 해석하는 HashMap은 제목을 바꾸기 **전에** 만든다.
- 제목이 그대로면(비교 열쇠가 같으면) 링크 처리 코드를 전혀 타지 않는다. 지금과 같은 결과와 속도여야 한다.
- 본문을 바꿀 때는 링크 사이의 원문 조각을 앞에서부터 이어 붙여 새 문자열을 만든다. replace로 글자를 찾아 바꾸지 않는다.
- 다른 메모는 body만 UPDATE하는 새 SQL을 쓴다. updated_at을 건드리지 않는다. 바뀐 메모만 쓴다.
- 편집 중인 본문은 잠긴 값을 저장하기 전의 input.body에서 링크를 바꾼 뒤 secrets::save에 넘긴다. 임시 표시와 저장된 표시는 그대로 남아야 한다.
- 다른 메모의 본문이 1MB를 넘으면 08의 6절 문구(VALIDATION, field "title")로 전체를 되돌린다. 편집 중인 본문이 넘으면 지금의 본문 길이 오류다.
- 결과 타입은 08의 3.1 그대로다. LinkChange는 serde의 tag = "kind".
- update_note의 결과가 바뀌어도 기존 테스트가 확인하던 내용을 지우지 않는다. `.note`를 읽게만 고친다.

## 완료 기준
- [ ] 24-1은 TC-LINK-01~10, 17, 18, 24-2는 TC-LINK-11~16이 번호를 적은 주석과 함께 있다
- [ ] TC-LINK-01, 02는 08의 2.1 표와 2.3 표의 예시를 모두 넣는다. `[[[운영] 서버]]`, `[[서버 [운영]]]`, `[[A]][[B]]`, `([[A]])`, `[[A [[B]]`도 넣는다
- [ ] TC-LINK-10은 1MB 가까운 본문 네 가지(`[[a]]` 반복, `[[a` 반복, `[` 반복, `\` 반복 뒤 `[[a]]`)로 하고 각각 디버그 빌드에서 2초 안에 끝난다. 걸린 시간을 보고한다
- [ ] 24-2에 더할 테스트: 한 본문에 같은 링크 여러 개와 다른 제목의 링크가 섞임, 새 제목이 옛 제목을 포함함(「서버」 → 「서버 2」), 임시 표시가 있는 본문에서 제목 바꾸기, 새 제목이 이미 있는 다른 메모와 같아짐
- [ ] 아래를 하나씩 깨서 테스트가 실패하는지 확인하고 되돌린다. 결과를 보고한다
  - 24-1: 코드 범위 제외, UTF-16 변환, 휴지통 제외, 자르기 전 가리기
  - 24-2: updated_at 유지, 트랜잭션 되돌리기, 같은 제목 확인, 보일 글자 유지
- [ ] `cargo test`, `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check`, `npm test`, `npm run build` 통과

## 작업 환경
- 고칠 수 있는 것은 위 「범위」에서 맡은 부분(24-1 또는 24-2)의 파일뿐이다. AGENTS.md, CLAUDE.md, README.md, docs/, tools/는 고치지 않는다.
- 커밋, 되돌리기, 브랜치 변경, `npm run tauri build`·`build:check`·`dev:app`, 설치 파일 만들기와 실행을 하지 않는다.
- %APPDATA%의 com.recall.desktop, com.recall.desktop.dev 폴더를 열거나 바꾸지 않는다. 시험은 메모리 DB와 임시 폴더로만 한다. PC의 클립보드를 읽거나 바꾸지 않는다.
- 테스트의 제목과 본문은 모두 지어낸 것을 쓴다.
- 설계와 충돌하거나, 권한·CSP를 넓혀야 하거나, 목록 밖의 의존성이 필요하면 멈추고 묻는다.
- Rust 입문자가 읽을 코드다. 단순한 함수, 한국어 주석. 왜 이 순서인지를 적는다.

## 보고할 것
- 바꾼 파일 목록, 명령 결과(테스트 수), 일부러 깨 본 결과, 설계와 다르게 한 부분과 이유, 가정, 남은 문제
````

## 변경 이력

| 날짜 | 버전 | 내용 |
| --- | --- | --- |
| 2026-12-28 | v1 | 최초 작성 |
