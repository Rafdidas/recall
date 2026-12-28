# Recall 인수인계 (다른 PC에서 이어서 작업하기)

> 기준: 2026-12-28, `0.3.0` 작업 26까지. 상태가 바뀌면 1절과 8절을 고친다.
> 이 저장소는 공개다. 이 문서에도 실제 메모, 회사 이름·주소, 개인 이메일, 비밀번호를 적지 않는다.

작업 규칙은 [CLAUDE.md](../CLAUDE.md)와 [AGENTS.md](../AGENTS.md)에, 설계는 [설계 문서 목차](plans/README.md)에 있다. 이 문서는 **저장소만 받아서는 알 수 없는 것**을 다룬다: PC 준비, Claude·Orca 설정과 플러그인, 데이터, 두 PC를 오가는 방법, 실제로 일하는 순서, 자주 걸리는 문제.

**새 PC라면** 3절을 차례대로 한 뒤 3.5의 말로 시작한다. **이미 준비된 PC라면** 6절 「시작할 때」부터 한다.

## 1. 지금 상태

| 항목 | 상태 |
| --- | --- |
| 실제로 쓰는 버전 | `v0.2.0` (Phase 1 + 비밀번호 값 잠금). 설치 없이 `recall.exe`로 쓰며 불편한 점을 모으는 중 |
| 만드는 버전 | `0.3.0` 메모 링크와 md 내보내기. 소스의 버전 번호는 아직 `0.2.0`이고 작업 28에서 올린다 |
| 설계 | [요구사항](plans/plan_261228_p5_02_요구사항정책.md), [흐름과 화면](plans/plan_261228_p5_04_흐름과화면.md), [저장과 명령](plans/plan_261228_p5_08_저장과명령.md), [테스트와 구현 계획](plans/plan_261228_p5_14_테스트와구현계획.md) 모두 확정 |
| 그다음 | 2D 그래프(`0.4.0`) → Phase 3(정보 유형). 순서는 [01 · 1.4](plans/plan_261202_01_프로젝트개요.md). 화면을 Obsidian처럼 바꾸는 일은 정하지 않았다 |

`0.3.0`의 작업:

| # | 작업 | 상태 |
| --- | --- | --- |
| 24 | 링크 백엔드 | 완료 |
| 25 | 보기 화면 (링크 열기, 가리키는 메모, 뒤로 가기) | 완료 |
| 26 | 편집 화면 (`[[` 자동 완성, 제목을 바꾼 뒤 알림) | 구현·검증 완료. **사용자의 한글 입력 확인(MAN-22)이 남음** (8절) |
| 27 | md 내보내기 | **다음 작업.** 프롬프트 문서부터 쓴다 |
| 28 | 성능과 실제 앱 확인, `v0.3.0` | 시작 전 |

## 2. git으로 따라오지 않는 것

| 항목 | 새 PC에서 할 일 |
| --- | --- |
| git 작성자 설정 | clone 직후 다시 설정한다 (3.2). **빠뜨리면 그 PC의 기본 이메일이 공개 커밋에 남는다** |
| 도구와 로그인 (Rust, Node.js, Orca, Claude, Codex, GitHub) | 새로 설치하고 로그인한다 (3.1, 3.4) |
| 실제 메모 (`recall.db`) | 내보내기 파일로 옮긴다 (5절) |
| 실제로 쓰는 `recall.exe` | 새로 빌드하거나 복사한다 (5절) |
| 개발용 데이터 | 옮길 필요 없다. `npm run dev:app`을 처음 켜면 새로 생긴다 |
| Claude·Orca 대화, Claude 메모리, 워커 기록 | 옮겨지지 않는다. 필요한 규칙은 CLAUDE.md에, 결정은 설계 문서에, 일하는 순서는 7절에 적어 두었다 |
| Claude 플러그인, 스킬, 설정 | 새로 설치한다 (3.4) |
| 커밋하지 않은 변경 | 옮겨지지 않는다 (6절) |

## 3. 새 PC 준비

Windows 11 기준이다. 폴더는 문서의 예시와 맞게 `C:\dev\recall`을 권한다.

### 3.1 도구 설치

PowerShell에서 실행하고, 끝나면 터미널을 새로 연다. 이미 있는 것은 건너뛴다.

```powershell
winget install -e --id Git.Git
winget install -e --id OpenJS.NodeJS
winget install -e --id Rustlang.Rustup
winget install -e --id Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

| 도구 | 확인한 버전 | 비고 |
| --- | --- | --- |
| Node.js / npm | 26.13.0 / 11.20.0 | Node.js 26을 쓴다. `tools/app-check`도 Node.js로 돈다 |
| Rust | 1.100.1 | `src-tauri/rust-toolchain.toml`에 고정. 첫 `cargo` 실행 때 rustup이 알아서 받는다 |
| Build Tools | 2022 | 「C++를 사용한 데스크톱 개발」이 있어야 한다. 없으면 `link.exe`를 찾지 못한다 |
| WebView2 | Windows 11에 포함 | |

### 3.2 저장소 받기와 git 설정

```powershell
New-Item -ItemType Directory -Force C:\dev | Out-Null
Set-Location C:\dev
git clone https://github.com/Rafdidas/recall.git
Set-Location recall

git config --local user.name "Rafdidas"
git config --local user.email "49276642+Rafdidas@users.noreply.github.com"
git config --local push.autoSetupRemote true

git config user.email    # 위의 noreply 주소가 나와야 한다
```

첫 `git push` 때 브라우저에서 GitHub 로그인을 묻는다.

### 3.3 동작 확인

첫 Rust 빌드는 라이브러리를 모두 컴파일하므로 몇 분 걸린다.

```powershell
npm ci
npm test
npx tsc -b
cargo test --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml --example seed_dev
npm run dev:app
```

| 명령 | 작업 26까지의 결과 (2026-12-28) |
| --- | --- |
| `npm test` | 649개 통과 |
| `cargo test` | 163개 통과 |
| `cargo test --example seed_dev` | 14개 통과 |
| `npm run dev:app` | 제목이 **「Recall (개발)」**인 창이 뜬다 |

심볼릭 링크를 만들 권한이 없는 PC에서는 `seed_dev`의 링크 거부 시험이 확인 없이 지나간다. 통과로 표시되어도 정상이다.

### 3.4 Claude, Codex, Orca

Claude가 설계·검증을, 워커(Codex 또는 Claude Sonnet)가 구현을 맡는다. 워커는 Orca가 실행한다.

```powershell
winget install -e --id StablyAI.Orca
winget install -e --id Anthropic.ClaudeCode
winget install -e --id OpenAI.Codex
```

| 도구 | 확인한 버전 |
| --- | --- |
| Orca | 1.4.324 |
| Claude Code | 2.1.358 |
| Codex CLI | 0.180.0 |

**순서**

1. 터미널에서 `claude`와 `codex`를 한 번씩 실행해 로그인한다. `codex`는 `C:\dev\recall`에서 켜고, 폴더를 믿을지 물으면 허용한다.
2. Orca에서 `C:\dev\recall`을 프로젝트로 추가하고 Claude 대화를 연다. **워커 실행은 Orca 안에서 연 대화에서만 된다.**
3. 아래의 스킬과 플러그인을 설치하고 대화를 새로 연다.
4. 대화에서 「orchestration 스킬과 켜진 플러그인을 알려줘」라고 물어 확인한다.

**Claude 설정**

| 항목 | 원래 PC의 값 | 비고 |
| --- | --- | --- |
| 모델 / effort | Opus (5.6) / `medium` | 설계와 검증을 맡는 대화. 워커의 모델은 실행할 때 따로 정한다 |
| 권한 | 확인을 묻지 않는 모드 | 선택이다. 묻는 모드로도 똑같이 일할 수 있고, 명령마다 허용을 눌러야 한다 |

**스킬과 플러그인**

| 이름 | 종류 | 이 프로젝트에서 | 필요한가 |
| --- | --- | --- | --- |
| `orchestration` | Orca 스킬 | 워커를 부르고, 보고를 받고, 수정 지시를 보낸다 | **필수** |
| `superpowers` (7.0.2) | Claude 플러그인 | 디버깅과 완료 전 확인 같은 작업 습관을 더한다 | 권장. CLAUDE.md와 다르면 **CLAUDE.md가 먼저**다. 예를 들어 이 플러그인이 하위 에이전트로 구현하자고 해도 구현은 Orca 워커가 한다 |
| `context7` | Claude 플러그인 (또는 claude.ai 커넥터) | 라이브러리 사용법을 최신 문서로 확인한다 | 권장. 없으면 `node_modules`의 타입과 소스를 읽는다. 둘 중 하나만 연결되면 된다 |
| `github`, `cloudflare` | Claude 플러그인 | 쓰지 않는다. 원래 PC에 켜져 있을 뿐이다 | 필요 없음 |

```powershell
orca skills install --skill orchestration

claude plugin install superpowers@claude-plugins-official
claude plugin install context7@claude-plugins-official
claude plugin list
```

- 마켓플레이스를 찾을 수 없다고 나오면 먼저 `claude plugin marketplace add anthropics/claude-plugins-official`을 실행한다.
- Orca에서 Claude 프로필을 따로 쓰면 터미널에서 설치한 플러그인이 대화에 보이지 않을 수 있다. 그때는 Orca의 Claude 대화 안에서 `/plugin`으로 설치한다.
- `orca` 명령을 찾지 못하면 Orca 안의 터미널에서 실행한다. 대화 안에서는 `ORCA_CLI_COMMAND` 환경 변수에 실행 파일의 위치가 들어 있다.
- 플러그인의 토큰이나 로그인 정보를 저장소에 넣지 않는다.

Claude의 메모리는 옮기지 않아도 된다. 들어 있던 것은 「구현은 워커를 직접 불러 시키고 Claude가 검증한다」 하나이고, CLAUDE.md에 같은 내용이 있다.

### 3.5 새 PC에서 Claude에게 처음 할 말

```text
docs/HANDOFF.md, CLAUDE.md, AGENTS.md, docs/plans/README.md를 읽고 지금 상태와 다음 할 일을 정리해줘.
그리고 아래를 확인해줘. 아직 코드는 고치지 마.
- git 작성자 이메일이 noreply 주소인지, origin/main과 같은지
- 테스트가 HANDOFF 3.3의 결과대로 통과하는지
- orchestration 스킬, superpowers, context7을 쓸 수 있는지
- npm run build:check -- --no-bundle 뒤에 HANDOFF 7.3의 앱 시험 두 개가 도는지
```

모두 되면 원래 PC와 똑같이 일할 수 있다. 이어서 「다음 작업 진행해줘」라고 하면 된다.

## 4. 빌드 종류와 데이터 폴더

**실제 메모를 여는 것은 `npm run tauri build`로 만든 파일뿐이다.** 나머지는 모두 개발용 데이터를 쓴다.

| 명령 | 창 제목 | 데이터 폴더 | 쓰는 때 |
| --- | --- | --- | --- |
| `npm run dev:app` | Recall (개발) | `%APPDATA%\com.recall.desktop.dev` | 개발 |
| `npm run build:check -- --no-bundle` | Recall (개발) | `%APPDATA%\com.recall.desktop.dev` | 배포 빌드 확인, `tools/app-check` |
| `npm run tauri build -- --no-bundle` | Recall | `%APPDATA%\com.recall.desktop` | 실제로 쓸 파일을 만들 때만 |
| `npm run tauri dev` | | | **쓰지 않는다** |

- 두 배포 빌드는 **같은 자리**(`src-tauri\target\release\recall.exe`)에 만들어진다. 실제로 쓸 파일은 복사 직전에 다시 빌드한다.
- 실제로 쓰는 앱은 `%LOCALAPPDATA%\Recall\recall.exe`다. 새 버전으로 바꿀 때는 버전을 올려 커밋한 뒤 `npm run update:app`을 실행한다. 하는 일과 앞뒤 순서는 [15 · 15.4](plans/plan_261222_15_배포및운영.md)에 있다.

## 5. 실제 메모를 다른 PC에서 쓰려면

> **두 PC의 메모는 합쳐지지 않는다.** 동기화는 Phase 7이다. 복원은 파일을 통째로 바꾸는 일이라, 양쪽에서 따로 메모를 쓰면 한쪽 내용은 남지 않는다. **메모를 쓰는 PC를 한 대로 정하는 것이 안전하다.** 개발만 할 PC에는 실제 메모를 옮기지 않아도 된다.

옮길 때는 이 순서로 한다.

1. 원래 PC의 Recall에서 **설정 → DB 파일 내보내기**. 탐색기로 `recall.db`만 복사하면 최근 내용이 빠질 수 있다.
2. 파일을 USB 등으로 옮긴다. **암호화되지 않은 파일이다.** 업무 메모가 있으면 회사 밖으로 가져가도 되는지 먼저 확인한다. 저장소 폴더에는 두지 않는다.
3. 새 PC에 같은 버전이나 더 새 버전의 `recall.exe`를 준비한다. 더 낮은 버전은 DB를 열지 않고 끝날 수 있다.

   ```powershell
   npm run tauri build -- --no-bundle
   New-Item -ItemType Directory -Force "$env:LOCALAPPDATA\Recall" | Out-Null
   Copy-Item src-tauri\target\release\recall.exe "$env:LOCALAPPDATA\Recall\recall.exe"
   ```

4. 한 번 켰다가 닫은 뒤 [15 · 15.7](plans/plan_261222_15_배포및운영.md)의 복원 명령을 실행한다. 새 PC에 있던 메모는 지워지지 않고 `before-restore-…` 폴더로 옮겨진다.
5. 메모 수, 최근 메모, 검색을 확인한다.

## 6. 두 PC를 오갈 때

**시작할 때**

```powershell
git status              # 남은 변경이 없는지
git pull --ff-only
npm ci                  # package-lock.json이 바뀌었을 때
```

`--ff-only`가 실패하면 두 PC의 이력이 갈라진 것이다. 강제로 맞추지 말고 `git log --oneline --graph --all -20`으로 확인한다.

**끝낼 때**

1. 워커가 끝났고 검증까지 마쳤는지 확인한다. 워커와 대화는 다른 PC로 옮겨지지 않는다.
2. 커밋하고 푸시한다. `git status -sb`에 `ahead`가 없어야 한다.
3. 정한 내용은 대화에만 두지 말고 설계 문서에, 남은 일은 이 문서의 8절에 적는다.

작업 도중에 옮겨야 하면 `main` 대신 임시 브랜치를 쓴다. 다른 PC에서 마친 뒤 `main`에는 커밋 하나로 합친다.

```powershell
git switch -c wip/작업이름
git add -A
git status              # 올라가면 안 되는 파일이 없는지 본다. 공개 저장소다
git commit -m "작업 중: <내용>"
git push
```

## 7. 작업 흐름과 확인 도구

### 7.1 작업 하나를 끝내는 순서

```text
사용자 요청 → Claude: 설계 문서·프롬프트 → 워커: 구현 → Claude: 검증 → 사용자: 확인 → 커밋·푸시 → 다음 작업
```

| # | 누가 | 하는 일 |
| --- | --- | --- |
| 1 | Claude | 구현 계획에서 다음 작업을 고르고 관련 설계의 절과 지금 코드를 읽는다. 쓰는 라이브러리의 실제 동작도 확인한다 |
| 2 | Claude | `docs/plans/plan_YYMMDD_codex_NN_작업명.md`에 프롬프트를 쓴다. README 목차와 이 문서의 1절을 고친다 |
| 3 | Claude | 워커를 실행하고(7.2) **턴을 끝낸다.** 완료를 계속 조회하지 않는다. 보고가 오면 Orca가 대화를 깨운다 |
| 4 | 워커 | 구현, 테스트, 보고. 문서를 고치거나 커밋하지 않는다 |
| 5 | Claude | 검증한다(7.3). 고칠 것이 있으면 같은 워커에게 보내고 다시 검증한다 |
| 6 | Claude | 결과를 한국어로 보고한다. 설계에 없어 정한 것은 「제안」으로 알린다 |
| 7 | 사용자 | 「확정, 커밋 푸시 후 진행」처럼 답한다. 정한 것은 설계 문서에 확정으로 적고 커밋·푸시한 뒤 다음 작업을 시작한다 |

사용자가 자주 쓰는 말:

| 말 | 뜻 |
| --- | --- |
| 「확정」 | 제안한 설계나 동작을 확정으로 문서에 적는다 |
| 「커밋 푸시 후 진행」 | 지금 작업을 커밋·푸시하고 다음 작업을 워커에게 맡긴다 |
| 「검증 끝나면 커밋 푸시」 | 검증을 통과하면 다시 묻지 않고 올린다. 설계를 바꿔야 하는 문제가 나오면 먼저 묻는다 |
| 「클립보드 시험해도 돼」 | 그 작업의 실제 앱 시험에서만 PC의 클립보드를 써도 된다. 이 말이 없으면 쓰지 않는다 |

### 7.2 워커 실행

모델, 한도가 찼을 때의 규칙, 지시에 항상 넣을 내용은 CLAUDE.md의 「Codex 워커 실행」에 있다. 기본은 Codex `gpt-6.1-terra` `medium`이다. 2026-12-28에는 사용자의 지시로 그날만 Claude Sonnet(`claude-sonnet-5-6`, `medium`)을 썼다.

지시 파일은 짧게 쓰고 저장소 밖에 둔다. 자세한 내용은 프롬프트 문서에 있다. Sonnet 워커라면 CLAUDE.md에 적힌 문단을 맨 앞에 넣는다.

```text
아래 순서로 읽고 작업 NN을 수행한다.
1. AGENTS.md
2. docs/plans/plan_YYMMDD_codex_NN_작업명.md 전체. 이 파일이 지시의 기준이다.
3. 그 파일의 「참고 문서」에 적힌 절만
4. <먼저 읽을 코드 파일>

고칠 수 있는 범위는 프롬프트에 적힌 파일이다. 문서(AGENTS.md, CLAUDE.md, README.md, docs/)를 고치지 않는다.
커밋과 되돌리기를 하지 않는다. 실제 식별자 빌드(npm run tauri build)와 설치 파일 실행을 하지 않는다.
설계와 충돌하거나 권한·CSP를 넓혀야 하면 먼저 질문한다. 끝나면 프롬프트의 「보고할 것」을 보고한다.
```

```bash
# Orca 안의 Bash
"$ORCA_CLI_COMMAND" orchestration worker-start --environment local --worktree current \
  --agent codex --model gpt-6.1-terra --effort medium \
  --task-title "작업 NN ..." --spec-file "$(cygpath -m "$ORCA_CHAT_SCRATCH_DIR/spec.md")"
```

- 결과에 나오는 `dispatchId`로 같은 워커에게 수정 지시를 보낸다(`orchestration send --to dispatch:<id> --subject ... --body-file ...`). 보낼 때마다 새 `dispatchId`가 나온다.
- 한글 경로 때문에 파일은 `cygpath -m`으로 바꿔 넘긴다.
- 지난 프롬프트는 `docs/plans/plan_*_codex_*.md`에 모두 남아 있다. 새 프롬프트는 가장 최근 것을 본보기로 쓴다.

### 7.3 검증

확인 순서와 기준은 CLAUDE.md의 「코드 검증」이다. 실제로는 이렇게 한다.

1. 바뀐 코드를 모두 읽는다. 워커가 정한 가정이 설계와 맞는지 본다.
2. `npm test`를 3번, Rust를 바꿨으면 `cargo test`도 3번과 `cargo clippy`, `cargo fmt --check`를 실행한다.
3. `npm run build:check -- --no-bundle`로 빌드하고 실제 앱을 조작한다. 최소 창(960px), 밝은 화면과 어두운 화면의 사진도 본다. **앱 시험은 다른 무거운 명령과 동시에 돌리지 않는다.**
4. 핵심 규칙을 일부러 깨서 테스트가 잡는지 본다. 워커가 깨 본 것과 다른 것을 고른다.
5. 되돌렸는지 `git diff`로 확인하고 보고한다.

#### 실제 앱 조작: `tools/app-check`

개발용 빌드를 켜서 클릭과 키 입력을 보내고 화면 상태를 출력한다. 자동 테스트가 잡지 못하는 포커스, 스크롤, 화면 갱신 문제를 찾을 때 쓴다.

```powershell
npm run build:check -- --no-bundle
node tools/app-check/run.cjs tools/app-check/scripts/smoke.js
node tools/app-check/session.cjs tools/app-check/scripts/note-links.cjs
```

| 도구 | 쓰는 때 | 본보기 |
| --- | --- | --- |
| `run.cjs` | 예시 메모가 채워진 앱을 한 번 켜서 키보드로 조작한다. 도우미는 `helpers.js`, 예시 메모는 `demo.js` | `scripts/smoke.js` |
| `session.cjs` | 빈 DB나 정한 DB로 시작해 여러 번 켜고 끈다. 마우스, 창 크기, 밝은/어두운 화면, 한글 조합 흉내, 강제 종료도 된다 | `scripts/note-links.cjs` |

- 둘 다 개발용 DB를 `app-check-backup` 폴더로 옮겨 두고 지어낸 메모로 시험한 뒤 되돌린다. 개발용 빌드가 아니거나 개발용 앱이 켜져 있으면 시작하지 않는다. 실제 앱은 켜 두어도 된다.
- 개발용 앱에서 자동 백업이 만들어져 `backups` 폴더가 있으면 `session.cjs`는 시작하지 않는다. 내용을 보고 다른 곳으로 옮긴다.
- **도중에 강제로 끝내면** 다음 실행이 「지난 시험의 백업이 남아 있습니다」로 멈춘다. 개발용 앱을 닫고, `%APPDATA%\com.recall.desktop.dev`의 `recall.db*`를 지운 다음, `app-check-backup` 안의 파일을 그 자리로 옮기고 빈 폴더를 지운다. 폴더 이름이 `.dev`로 끝나는지 꼭 확인한다.
- 화면 사진은 `%TEMP%\recall-app-check`에 저장된다.
- 한글 조합은 흉내일 뿐이다. 실제 입력기의 동작은 사용자가 직접 확인한다.

메모가 많은 상태를 보려면 예시 메모를 채운다. 이미 메모가 있는 폴더에는 넣지 않는다.

```powershell
cargo run --release --manifest-path src-tauri/Cargo.toml --example seed_dev -- "$env:APPDATA\com.recall.desktop.dev" 5000
```

#### 일부러 깨 보기: `tools/break-check`

깰 곳의 목록을 저장소 밖의 임시 파일에 적고 저장소 폴더에서 실행한다. 하나씩 깨고 테스트를 돌린 뒤 되돌린다.

```js
// 임시폴더/list.cjs
module.exports = {
  command: 'npx vitest run src/lib',   // Rust라면 'cargo test --manifest-path src-tauri/Cargo.toml'
  cases: [{ name: '역슬래시', file: 'src/lib/noteLinkComplete.ts', find: 'if (slashes % 2 === 1) return null;', replace: '' }],
};
```

```powershell
node tools/break-check/run.cjs 임시폴더/list.cjs
git diff --stat
```

「안 잡힘」이 나오면 테스트를 추가하게 하거나, 다른 곳에서 막고 있는지 확인한다. 도중에 강제로 끝내면 깨진 코드가 남을 수 있다.

### 7.4 커밋

CLAUDE.md의 「커밋과 공개 저장소」를 따른다. 제목은 한국어 한 줄에 작업 번호를 붙이고(`가리키는 메모와 뒤로 가기 추가 (작업 25-2)`), 본문에 바뀐 점을 짧게 적는다. 커밋 전에 바뀐 내용에서 이메일, Windows 사용자 이름, 회사 이름을 찾아본다. 앱 시험의 출력에는 사용자 폴더의 경로가 나오므로 문서에 그대로 붙이지 않는다.

### 7.5 자주 걸리는 문제

| 증상 | 원인과 해결 |
| --- | --- |
| 빌드 끝에 `recall.exe`를 쓸 수 없다고 나옴 | `target\release\recall.exe`가 켜져 있다. 그 창을 닫는다. 닫을 수 없으면 `$env:CARGO_TARGET_DIR`를 다른 폴더로 정해 빌드한다 |
| 백신이 빌드 중 `nsis-output.exe`를 격리 | 서명 없는 설치 파일을 의심한 것이다. `--no-bundle`을 붙이면 설치 파일을 만들지 않는다 |
| Windows가 `recall.exe` 실행을 경고 | 서명하지 않은 파일이라 그렇다. 직접 빌드한 파일인지 확인하고 실행한다 |
| 켰는데 메모가 하나도 없음 | 창 제목을 본다. 「Recall (개발)」이면 개발용 빌드다 |
| 화면 테스트가 가끔만 실패 | `vi.useFakeTimers()`를 쓰는 파일에서 `motion` 애니메이션이 멈추는 경우가 있었다. 가짜 타이머 대신 필요한 타이머만 잡는다(기존 테스트의 `captureTimer`) |
| 워커를 부를 수 없음 | Orca 밖에서 연 대화이거나 `orchestration` 스킬이 없다 (3.4) |
| Codex 워커가 한도로 멈춤 | CLAUDE.md의 규칙대로 Sonnet 워커를 쓰고, 한도가 풀리면 다음 작업부터 Codex로 돌아간다 |
| `save-dialog.ps1`로 저장한 파일 이름이 깨짐 | 경로에 한글이 있으면 깨진다. `%TEMP%\파일.db`처럼 환경 변수로 넘긴다 |

## 8. 알려진 한계와 남은 일

**알려진 한계** (측정값은 [14 테스트 시나리오](plans/plan_261222_14_테스트시나리오.md))

- 한 목록의 메모가 2,000개를 넘으면 `↓`를 누르고 있거나 마우스로 훑을 때 버벅인다. 1,000개까지는 매끄럽다.
- 문단이 2만 개인 메모는 여는 데 약 6초 걸린다.
- 앱을 닫고 1초 안에 다시 켜면 가끔 약 6초 걸린다. 평소에는 0.75~1.3초다.

**사용자가 직접 확인할 것** (자동으로 확인하지 못함)

- [ ] **한글로 제목 자동 완성 (MAN-22, 아래)**
- [ ] 실제 키보드로 한글 입력: 제목, 본문, 검색, 분류 이름
- [ ] 인터넷을 끊고 사용
- [ ] 메모의 링크를 눌러 기본 브라우저로 열기

**한글 자동 완성을 확인하는 방법 (MAN-22)**

1. `npm run dev:app`을 켠다. 창 제목이 「Recall (개발)」인지 본다. `예시 개발 서버`, `예시 자료` 메모를 만든다.
2. 새 메모의 본문에 한글로 `[[예시`를 친다 → 목록이 좁혀지고, 글자가 끊기거나 두 번 들어가지 않아야 한다.
3. 마지막 글자를 조합하는 중에(밑줄이나 블록이 보일 때) `Enter` → 엉뚱한 제목이 들어가지 않아야 한다. 한 번 더 `Enter` → 고른 제목이 들어간다.
4. 치는 동안 「일치하는 메모가 없습니다」가 깜빡여 거슬리는지 본다. 「예시」를 치면 중간에 「옛」이 되는 순간 맞는 제목이 없어 잠깐 나올 수 있다. 거슬리면 조합 중에는 앞 목록을 그대로 두는 방법을 검토한다.

**남은 일**

- [ ] `0.3.0` 작업 27 md 내보내기, 28 마감과 `v0.3.0` ([계획](plans/plan_261228_p5_14_테스트와구현계획.md)). 28에서 내보낸 폴더를 Obsidian으로 열어 본다(MAN-23, 사용자)
- [ ] 좁은 창의 편집기 도구 줄(작업 23) 모양을 확정할지 묻기. 문서에는 아직 「제안」이다
- [ ] 작업 26에서 알게 된 작은 점: 목록을 `Esc`로 닫고 2초 안에 `Tab`을 누르면 들여쓰기 대신 초점이 옮겨진다(편집기 라이브러리의 접근성 동작). 불편하면 고친다
- [ ] 1~2주 쓰며 불편한 점 모으기 → `0.2.x`
- [x] Phase 2 작업 16~20 구현과 검증
- [x] 잠긴 값을 복사한 뒤 `Win+V` 기록에 없는지 확인 (MAN-15)
- [ ] 다른 PC에서 복구 비밀번호로 잠긴 값이 열리는지 확인 (MAN-18, 아래)
- [x] 버전을 `0.2.0`으로 올리기 (사용자 결정: 위의 두 확인보다 먼저 바꾼다)
- [x] DB 파일을 내보내고 `npm run update:app`으로 바꾼 뒤 메모 확인, `v0.2.0` 태그 ([순서](plans/plan_261228_p2_14_테스트와구현계획.md) 6절)
- [ ] MAN-18이 끝나기 전까지 실제 비밀번호를 잠그지 않기. 새 비밀번호도 메모에 적지 않기
- [ ] 배포한다면: 라이선스, 서명과 백신 경고, exe에 남는 빌드 경로 점검, README의 내려받기 안내

**다른 PC에서 복구 확인하는 방법 (MAN-18)**

1. 원래 PC의 개발용 앱에서 지어낸 값을 잠근 메모를 만들고 설정에서 내보낸다. 이 파일을 다른 PC로 옮긴다.
2. 다른 PC에서 `git pull`, `npm ci` 뒤 `npm run dev:app`을 한 번 켰다가 닫는다. 창 제목이 「Recall (개발)」인지 본다.
3. `%APPDATA%\com.recall.desktop.dev`의 `recall.db*`를 다른 폴더로 옮기고, 가져온 파일을 `recall.db`라는 이름으로 넣는다. 폴더 이름이 `.dev`로 끝나는지 확인한다.
4. 다시 켜고 메모의 잠긴 값을 누른다 → 복구 비밀번호를 물어야 한다. 틀린 것은 거절되고, 맞는 것을 넣으면 복사된다. 앱을 껐다 켜면 다시 묻지 않아야 한다.
