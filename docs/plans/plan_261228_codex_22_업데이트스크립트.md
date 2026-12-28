# 작업: 업데이트 스크립트 (작업 22)

> 상태: v1 (2026-12-28) · 구현·검증 완료

## 참고 문서
- AGENTS.md
- docs/plans/plan_261222_15_배포및운영.md: 15.4, 15.4.1

## 목표
`npm run update:app` 하나로 새 `recall.exe`를 빌드하고, 옛 파일을 보관하고, 쓰고 있는 파일을 안전하게 바꾼다.

## 범위
- 만들 것: `tools/update-app/update-app.ps1`, `tools/update-app/update-app.test.ps1`
- 고칠 파일: `package.json`의 `scripts`에 `update:app`, `test:update-app` 두 줄

## 범위 밖
- 앱 코드(`src/`, `src-tauri/`), 버전 올리기, 태그, 의존성, 이전 버전으로 되돌리는 기능

## 구현 규칙
- Windows PowerShell 5.1에서 돌아야 한다. 한글이 깨지지 않게 두 `.ps1`은 **UTF-8 BOM**으로 저장한다. `package.json`에는 BOM을 넣지 않는다. 콘솔 출력도 한글이 깨지지 않게 한다.
- `update:app`은 `powershell -NoProfile -ExecutionPolicy Bypass -File tools/update-app/update-app.ps1`이다.
- 15.4.1의 1~8 순서를 그대로 따른다. 멈출 때는 이유와 할 일을 한국어 한두 문장으로 알리고 종료 코드 1로 끝낸다.
- 네이티브 명령(`git`, `npm`)은 `$LASTEXITCODE`로 실패를 확인한다. 5.1에서 네이티브 명령의 stderr를 `2>&1`로 돌리지 않는다.
- 버전은 `[version]`으로 비교한다(`0.10.0` > `0.9.0`). 지금 쓰는 파일의 버전은 `VersionInfo.ProductVersion`에서 읽는다. 같은 버전도 멈춘다.
- 켜져 있는지는 프로세스 이름이 아니라 **실행 파일 경로**가 쓰고 있는 파일과 같은지로 본다. 개발용 앱이 켜져 있는 것은 상관없다. 프로세스를 끄는 명령(`Stop-Process`, `taskkill`, `CloseMainWindow`)을 쓰지 않는다.
- 교체는 같은 폴더에서 한다: `recall.exe.new`로 복사 → 해시 확인 → `recall.exe`를 `recall.exe.old`로 이름 바꾸기 → `.new`를 `recall.exe`로 이름 바꾸기 → `.old` 지우기. 두 번째 이름 바꾸기가 실패하면 `.old`를 되돌린다. **어느 단계에서 실패해도 쓸 수 있는 `recall.exe`가 남아야 한다.**
- 지난 실행이 끊겨 `.new`나 `.old`가 남은 경우: `recall.exe`가 없고 `.old`가 있으면 먼저 되돌리고 알린다. `recall.exe`가 있으면 남은 두 파일은 지운다.
- 시험할 수 있게 경로와 빌드 결과를 인자로 받는다: `-InstallDir`, `-ReleaseDir`, `-ShortcutPath`, `-BuiltExe`(주면 git 확인과 빌드를 건너뜀), `-Version`(시험용 새 버전), `-Yes`(질문 생략), `-NoStart`, `-WaitSeconds`(기본 300). 기본값은 차례로 `%LOCALAPPDATA%\Recall`, 저장소 옆 `recall-releases`, 현재 사용자 시작 메뉴의 `Recall.lnk`다.
- 메모 폴더(`%APPDATA%\com.recall.desktop`)를 읽거나 쓰는 코드를 넣지 않는다.
- 입문자가 위에서 아래로 읽을 수 있게 단계마다 짧은 함수와 한국어 주석을 쓴다.

## 완료 기준
- [ ] `npm run test:update-app`이 임시 폴더에서만 돌고 통과한다. 시험용 exe는 `Add-Type -OutputAssembly`로 버전 정보를 넣어 만든다. 외부 도구와 Pester는 쓰지 않는다.
- [ ] 테스트: 처음 설치(폴더와 바로가기 생성), 업데이트(내용 교체, 옛 파일 보관, `.new`·`.old` 없음), 같은 버전과 낮은 버전 거절, `0.9.0`→`0.10.0` 허용, 개발용 식별자가 든 파일 거절, 만든 파일의 버전이 다르면 거절, 보관 이름이 겹칠 때 같은 내용은 건너뛰고 다른 내용은 새 이름, 쓰고 있는 파일이 켜져 있으면 기다리다 멈추고 파일과 프로세스가 그대로, 다른 경로의 `recall.exe`는 상관없음, 교체 실패 때 옛 파일이 남음, 끊긴 실행의 복구. 거절되는 경우는 모두 기존 `recall.exe`의 해시가 그대로인지 본다.
- [ ] 테스트가 끝나면 임시 폴더와 시험용 프로세스가 남지 않는다. 시험용 프로세스는 테스트가 직접 띄운 것만 PID로 끈다.
- [ ] `npm run test:update-app` 3번, `npm test`, `npm run build` 통과

## 보고할 것
- 바꾼 파일 목록, 설계 문서와 다르게 구현한 부분과 이유, 남은 문제
