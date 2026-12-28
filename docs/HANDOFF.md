# Recall 인수인계 (다른 PC에서 이어서 작업하기)

> 기준: 2026-12-28, `v0.2.0`. 상태가 바뀌면 1절과 8절을 고친다.
> 이 저장소는 공개다. 이 문서에도 실제 메모, 회사 이름·주소, 개인 이메일, 비밀번호를 적지 않는다.

작업 규칙은 [CLAUDE.md](../CLAUDE.md)와 [AGENTS.md](../AGENTS.md)에, 설계는 [설계 문서 목차](plans/README.md)에 있다. 이 문서는 **저장소만 받아서는 알 수 없는 것**을 다룬다: PC 준비, 데이터, 두 PC를 오가는 방법, 자주 걸리는 문제.

## 1. 지금 상태

| 항목 | 상태 |
| --- | --- |
| Phase 1 | 작업 01~15 구현·검증 완료. 태그 `v0.1.0` |
| 사용 | 개발자 본인이 `recall.exe`를 설치 없이 쓰며 불편한 점을 모으는 중 |
| 진행 중인 작업 | Phase 2(비밀번호 값 잠금). 작업 16~20 구현·검증 완료. 작업 21은 성능과 실제 앱 확인까지 끝났고 `v0.2.0`을 실제로 쓰기 시작함. 다른 PC 복구 확인이 남음 (8절). `0.3.0`은 [요구사항](plans/plan_261228_p5_02_요구사항정책.md) 확정, [화면](plans/plan_261228_p5_04_흐름과화면.md) 확정, [저장 구조와 명령](plans/plan_261228_p5_08_저장과명령.md) 확정, [테스트와 구현 계획](plans/plan_261228_p5_14_테스트와구현계획.md) 확정. 작업 24(링크 백엔드), 25(보기 화면) 완료, 26(편집 화면) 진행 중 |
| 다음 | 링크·md 내보내기(`0.3.0`) → 그래프(`0.4.0`). 순서는 [01 · 1.4](plans/plan_261202_01_프로젝트개요.md). 쓰면서 모은 불편은 `0.2.x`로 수정 (8절) |

## 2. git으로 따라오지 않는 것

| 항목 | 새 PC에서 할 일 |
| --- | --- |
| git 작성자 설정 | clone 직후 다시 설정한다 (3.2). **빠뜨리면 그 PC의 기본 이메일이 공개 커밋에 남는다** |
| 도구와 로그인 (Rust, Node.js, Orca, Claude, Codex, GitHub) | 새로 설치하고 로그인한다 (3.1, 3.4) |
| 실제 메모 (`recall.db`) | 내보내기 파일로 옮긴다 (5절) |
| 실제로 쓰는 `recall.exe` | 새로 빌드하거나 복사한다 (5절) |
| 개발용 데이터 | 옮길 필요 없다. `npm run dev:app`을 처음 켜면 새로 생긴다 |
| Claude·Orca 대화, Claude 메모리, 워커 기록 | 옮겨지지 않는다. 필요한 규칙은 CLAUDE.md에, 결정은 설계 문서에 적어 두었다 |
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

| 명령 | `v0.1.0`에서의 결과 |
| --- | --- |
| `npm test` | 358개 통과 |
| `cargo test` | 73개 통과 |
| `cargo test --example seed_dev` | 14개 통과 |
| `npm run dev:app` | 제목이 **「Recall (개발)」**인 창이 뜬다 |

심볼릭 링크를 만들 권한이 없는 PC에서는 `seed_dev`의 링크 거부 시험이 확인 없이 지나간다. 통과로 표시되어도 정상이다.

### 3.4 Claude, Codex, Orca

Claude가 설계·검증을, Codex 워커가 구현을 맡는다. 워커 없이 문서만 볼 때는 필요 없다.

```powershell
winget install -e --id StablyAI.Orca
winget install -e --id Anthropic.ClaudeCode
winget install -e --id OpenAI.Codex
```

1. `claude`와 `codex`를 한 번씩 실행해 각각 로그인한다.
2. Orca에서 `C:\dev\recall`을 프로젝트로 추가하고 Claude 대화를 연다. 워커 실행은 Orca 안에서 연 대화에서만 된다. 확인한 Orca 버전은 1.4.321이다.
3. Claude에게 `orchestration` 스킬이 보이는지 묻는다. 없으면 워커를 부를 수 없다.
4. 선택: 원래 PC에서는 Claude 플러그인 `superpowers`와 `context7`도 켜 두었다. 없어도 작업할 수 있다.

### 3.5 새 PC에서 Claude에게 처음 할 말

```text
docs/HANDOFF.md, CLAUDE.md, docs/plans/README.md를 읽고 지금 상태를 정리해줘.
git 작성자 이메일이 noreply 주소인지, origin/main과 같은지, 테스트가 문서의 결과대로 통과하는지 확인해줘.
아직 코드는 고치지 마.
```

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

```text
사용자 요청 → Claude: 설계 문서·프롬프트 작성 → 워커: 구현 → Claude: 검증 → 사용자: 확인 → 커밋·푸시
```

워커 실행 명령, 지시에 넣을 내용, 검증 순서는 CLAUDE.md에 있다. 지난 프롬프트는 `docs/plans/plan_*_codex_*.md`에 모두 남아 있으니 새 프롬프트의 본보기로 쓴다.

### 실제 앱 조작 시험: `tools/app-check`

개발용 빌드를 켜서 클릭과 키 입력을 보내고, 화면 상태와 콘솔 오류를 출력한다. 자동 테스트가 잡지 못하는 포커스, 스크롤, 화면 갱신 문제를 찾을 때 쓴다.

```powershell
npm run build:check -- --no-bundle
node tools/app-check/run.cjs tools/app-check/scripts/smoke.js
```

- 개발용 DB를 `app-check-backup` 폴더로 옮겨 두고 지어낸 메모로 시험한 뒤 되돌린다. 개발용 빌드가 아니거나 개발용 앱이 켜져 있으면 시작하지 않는다. 실제 앱은 켜 두어도 된다.
- **도중에 강제로 끝내면** 다음 실행이 「지난 시험의 백업이 남아 있습니다」로 멈춘다. 개발용 앱을 닫고, `%APPDATA%\com.recall.desktop.dev`의 `recall.db*`를 지운 다음, `app-check-backup` 안의 파일을 그 자리로 옮기고 빈 폴더를 지운다. 폴더 이름이 `.dev`로 끝나는지 꼭 확인한다.
- 새 시험은 `scripts/smoke.js`를 본떠 만든다. 쓸 수 있는 도우미는 `helpers.js`, 예시 메모는 `demo.js`에 있다.
- 화면 사진은 `%TEMP%\recall-app-check`에 저장된다.

메모가 많은 상태를 보려면 예시 메모를 채운다. 이미 메모가 있는 폴더에는 넣지 않는다.

```powershell
cargo run --release --manifest-path src-tauri/Cargo.toml --example seed_dev -- "$env:APPDATA\com.recall.desktop.dev" 5000
```

### 자주 걸리는 문제

| 증상 | 원인과 해결 |
| --- | --- |
| 빌드 끝에 `recall.exe`를 쓸 수 없다고 나옴 | `target\release\recall.exe`가 켜져 있다. 그 창을 닫는다. 닫을 수 없으면 `$env:CARGO_TARGET_DIR`를 다른 폴더로 정해 빌드한다 |
| 백신이 빌드 중 `nsis-output.exe`를 격리 | 서명 없는 설치 파일을 의심한 것이다. `--no-bundle`을 붙이면 설치 파일을 만들지 않는다 |
| Windows가 `recall.exe` 실행을 경고 | 서명하지 않은 파일이라 그렇다. 직접 빌드한 파일인지 확인하고 실행한다 |
| 켰는데 메모가 하나도 없음 | 창 제목을 본다. 「Recall (개발)」이면 개발용 빌드다 |
| 화면 테스트가 가끔만 실패 | `vi.useFakeTimers()`를 쓰는 파일에서 `motion` 애니메이션이 멈추는 경우가 있었다. 가짜 타이머 대신 필요한 타이머만 잡는다(기존 테스트의 `captureTimer`) |
| `save-dialog.ps1`로 저장한 파일 이름이 깨짐 | 경로에 한글이 있으면 깨진다. `%TEMP%\파일.db`처럼 환경 변수로 넘긴다 |

## 8. 알려진 한계와 남은 일

**알려진 한계** (측정값은 [14 테스트 시나리오](plans/plan_261222_14_테스트시나리오.md))

- 한 목록의 메모가 2,000개를 넘으면 `↓`를 누르고 있거나 마우스로 훑을 때 버벅인다. 1,000개까지는 매끄럽다.
- 문단이 2만 개인 메모는 여는 데 약 6초 걸린다.
- 앱을 닫고 1초 안에 다시 켜면 가끔 약 6초 걸린다. 평소에는 0.75~1.3초다.

**사용자가 직접 확인할 것** (자동으로 확인하지 못함)

- [ ] 실제 키보드로 한글 입력: 제목, 본문, 검색, 분류 이름
- [ ] 인터넷을 끊고 사용
- [ ] 메모의 링크를 눌러 기본 브라우저로 열기

**남은 일**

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
