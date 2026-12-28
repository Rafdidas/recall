# Recall 업데이트 스크립트 (설계: 15 · 15.4.1, Z-8)
# 새 recall.exe를 빌드하고, 지금 파일을 보관한 뒤 안전하게 바꾼다.
# 메모 폴더는 읽지도 고치지도 않고, 켜져 있는 앱을 끄지도 않는다.
param(
    [string]$InstallDir,    # 쓰고 있는 recall.exe가 있는 폴더
    [string]$ReleaseDir,    # 옛 실행 파일을 보관하는 폴더
    [string]$ShortcutPath,  # 시작 메뉴 바로가기
    [string]$BuiltExe,      # 주면 git 확인과 빌드를 건너뛰고 이 파일을 쓴다
    [string]$Version,       # 시험용 새 버전
    [switch]$Yes,           # DB 내보내기 질문 생략
    [switch]$NoStart,       # 끝난 뒤 앱을 켜지 않음
    [int]$WaitSeconds = 300 # 앱이 닫히기를 기다리는 시간
)

$ErrorActionPreference = 'Stop'
$RepoDir = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))

# 이유와 할 일을 알리고 업데이트를 멈춘다. 맨 아래의 catch가 받아 종료 코드 1로 끝낸다.
function Stop-Update([string]$Message) {
    throw $Message
}

# 상대 경로나 짧은 이름(8.3)도 같은 모양의 전체 경로로 바꾼다.
function Get-FullPath([string]$Path) {
    $absolute = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Path)
    return [IO.Path]::GetFullPath($absolute)
}

# 두 파일의 내용이 같은지 비교할 때 쓰는 SHA-256 값.
function Get-Hash([string]$Path) {
    $sha = [Security.Cryptography.SHA256]::Create()
    $stream = [IO.File]::OpenRead($Path)
    try {
        return [BitConverter]::ToString($sha.ComputeHash($stream))
    } finally {
        $stream.Dispose()
        $sha.Dispose()
    }
}

# 남아도 괜찮은 임시 파일을 지운다. 못 지우면 알리기만 한다.
function Remove-Leftover([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) { return }
    try {
        Remove-Item -LiteralPath $Path -Force
    } catch {
        Write-Host "남은 파일을 지우지 못했습니다: $Path"
    }
}

# 지난 실행이 중간에 끊긴 경우를 먼저 정리한다.
function Repair-LastRun([string]$Exe) {
    if (-not (Test-Path -LiteralPath $Exe)) {
        if (Test-Path -LiteralPath "$Exe.old") {
            Rename-Item -LiteralPath "$Exe.old" -NewName (Split-Path $Exe -Leaf)
            Write-Host '지난 업데이트가 끊겨 있어 옛 recall.exe를 되돌렸습니다.'
        }
    }
    if (Test-Path -LiteralPath $Exe) {
        Remove-Leftover "$Exe.new"
        Remove-Leftover "$Exe.old"
    }
}

# 커밋하지 않은 변경이 있으면 멈춘다.
function Test-CleanRepo {
    $ErrorActionPreference = 'Continue' # git의 stderr는 오류로 보지 않고 종료 코드로 판단한다
    $changes = & git -C $RepoDir status --porcelain
    if ($LASTEXITCODE -ne 0) { Stop-Update 'git 상태를 확인하지 못했습니다. git 설치와 저장소 폴더를 확인하세요.' }
    if ($changes) { Stop-Update '커밋하지 않은 변경이 있습니다. 커밋한 뒤 다시 실행하세요.' }
}

# 세 설정 파일의 버전이 같은지 확인하고 그 버전을 돌려준다.
function Get-RepoVersion {
    $tauri = (Get-Content -LiteralPath (Join-Path $RepoDir 'src-tauri\tauri.conf.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
    $package = (Get-Content -LiteralPath (Join-Path $RepoDir 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
    $cargoText = Get-Content -LiteralPath (Join-Path $RepoDir 'src-tauri\Cargo.toml') -Raw -Encoding UTF8
    # [package] 절 안의 version 줄만 읽는다.
    $cargo = [regex]::Match($cargoText, '(?ms)^\[package\][^\[]*?^version\s*=\s*"([^"]+)"').Groups[1].Value

    if ($tauri -ne $package -or $tauri -ne $cargo) {
        Stop-Update "버전이 서로 다릅니다(tauri.conf.json $tauri, package.json $package, Cargo.toml $cargo). 같게 맞춘 뒤 다시 실행하세요."
    }
    return $tauri
}

# 실행 파일에 적힌 버전 글자를 읽는다.
function Get-ExeVersion([string]$Path) {
    $text = (Get-Item -LiteralPath $Path).VersionInfo.ProductVersion
    $parsed = $null
    if (-not [version]::TryParse("$text".Trim(), [ref]$parsed)) {
        Stop-Update "파일의 버전을 읽지 못했습니다: $Path. 파일을 확인하세요."
    }
    return $parsed
}

# 새 버전이 지금 쓰는 버전보다 높아야 한다. 같아도 멈춘다.
function Test-NewerVersion([version]$New, [version]$Old) {
    if ($New -le $Old) {
        Stop-Update "새 버전($New)이 지금 쓰는 버전($Old)보다 높지 않습니다. 버전을 올린 뒤 다시 실행하세요."
    }
}

# DB 파일을 내보냈는지 묻는다.
function Confirm-Export {
    $answer = Read-Host '설정에서 DB 파일을 내보냈나요? (y/N)'
    if ($answer -ne 'y') { Stop-Update 'DB 파일을 먼저 내보낸 뒤 다시 실행하세요.' }
}

# 실행 파일을 만들고 그 경로를 $script:BuiltExe에 적는다.
function Build-App {
    $ErrorActionPreference = 'Continue' # 빌드 도구는 진행 상황을 stderr로 낸다
    Push-Location -LiteralPath $RepoDir
    try {
        # npm.ps1은 '--'를 삼키므로 npm.cmd를 직접 부른다.
        & npm.cmd run tauri build -- --no-bundle
        if ($LASTEXITCODE -ne 0) { Stop-Update '빌드에 실패했습니다. 위의 빌드 출력을 확인하세요.' }
    } finally {
        Pop-Location
    }

    $target = Join-Path $RepoDir 'src-tauri\target'
    if ($env:CARGO_TARGET_DIR) {
        $target = [IO.Path]::Combine((Join-Path $RepoDir 'src-tauri'), $env:CARGO_TARGET_DIR)
    }
    $script:BuiltExe = Join-Path $target 'release\recall.exe'
}

# 만든 파일이 원하는 버전이고 개발용이 아닌지 확인한다.
function Test-BuiltExe([string]$Path, [version]$Expected) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        Stop-Update "만든 파일이 없습니다: $Path. 빌드 결과를 확인하세요."
    }
    $actual = Get-ExeVersion $Path
    if ($actual -ne $Expected) {
        Stop-Update "만든 파일의 버전($actual)이 새 버전($Expected)과 다릅니다. 다시 빌드하세요."
    }
    # 바이트를 그대로 글자로 바꿔 개발용 식별자가 들어 있는지 찾는다.
    $content = [Text.Encoding]::GetEncoding(28591).GetString([IO.File]::ReadAllBytes($Path))
    if ($content.Contains('com.recall.desktop.dev')) {
        Stop-Update '만든 파일이 개발용 빌드입니다. 배포용으로 다시 빌드하세요.'
    }
}

# 쓰고 있는 recall.exe가 닫힐 때까지 기다린다. 앱을 끄지는 않는다.
function Wait-AppClosed([string]$Exe) {
    $deadline = (Get-Date).AddSeconds($WaitSeconds)
    $told = $false
    # 프로세스 이름이 아니라 실행 파일 경로로 판단한다.
    while (Get-Process | Where-Object { $_.Path -and (Get-FullPath $_.Path) -eq $Exe }) {
        if ((Get-Date) -ge $deadline) {
            Stop-Update 'Recall이 아직 켜져 있습니다. 앱을 닫은 뒤 다시 실행하세요.'
        }
        if (-not $told) {
            Write-Host "Recall이 켜져 있습니다. 앱을 닫아 주세요. (최대 $WaitSeconds 초 기다립니다)"
            $told = $true
        }
        Start-Sleep -Seconds 1
    }
}

# 지금 파일을 보관 폴더에 복사한다.
function Save-OldExe([string]$Exe, [version]$Old) {
    try {
        New-Item -ItemType Directory -Force -Path $ReleaseDir | Out-Null
        $hash = Get-Hash $Exe

        # 같은 버전 이름으로 이미 같은 내용이 있으면 건너뛴다.
        $saved = Get-ChildItem -LiteralPath $ReleaseDir -File | Where-Object {
            $_.Name -eq "recall-$Old.exe" -or $_.Name -like "recall-$Old-*.exe"
        }
        foreach ($file in $saved) {
            if ((Get-Hash $file.FullName) -eq $hash) {
                Write-Host "같은 파일이 이미 보관되어 있습니다: $($file.FullName)"
                return
            }
        }

        $destination = Join-Path $ReleaseDir "recall-$Old.exe"
        if (Test-Path -LiteralPath $destination) {
            $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
            $destination = Join-Path $ReleaseDir "recall-$Old-$stamp.exe"
        }
        [IO.File]::Copy($Exe, $destination) # 이미 있는 파일은 덮어쓰지 않는다
        if ((Get-Hash $destination) -ne $hash) { throw '보관한 파일의 내용이 다릅니다.' }
        Write-Host "옛 파일을 보관했습니다: $destination"
    } catch {
        Stop-Update "옛 파일을 보관하지 못해 바꾸지 않았습니다. 보관 폴더를 확인하세요. ($($_.Exception.Message))"
    }
}

# 새 파일을 같은 폴더에 복사해 확인한 뒤 이름을 바꿔 교체한다.
# 어느 단계에서 실패해도 쓸 수 있는 recall.exe가 남는다.
function Install-NewExe([string]$Source, [string]$Exe) {
    $name = Split-Path $Exe -Leaf
    $movedOld = $false
    try {
        New-Item -ItemType Directory -Force -Path (Split-Path $Exe -Parent) | Out-Null
        Copy-Item -LiteralPath $Source -Destination "$Exe.new" -Force
        if ((Get-Hash "$Exe.new") -ne (Get-Hash $Source)) { throw '복사한 파일의 내용이 다릅니다.' }

        if (Test-Path -LiteralPath $Exe) {
            Rename-Item -LiteralPath $Exe -NewName "$name.old"
            $movedOld = $true
        }
        Rename-Item -LiteralPath "$Exe.new" -NewName $name
    } catch {
        $reason = $_.Exception.Message
        if ($movedOld) { Rename-Item -LiteralPath "$Exe.old" -NewName $name }
        Remove-Leftover "$Exe.new"
        Stop-Update "새 파일로 바꾸지 못해 옛 파일을 그대로 두었습니다. 다시 실행해 보세요. ($reason)"
    }
    Remove-Leftover "$Exe.old"
}

# 시작 메뉴 바로가기가 없으면 만든다.
function New-AppShortcut([string]$Exe) {
    if (Test-Path -LiteralPath $ShortcutPath) { return }
    New-Item -ItemType Directory -Force -Path (Split-Path $ShortcutPath -Parent) | Out-Null
    $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($ShortcutPath)
    $shortcut.TargetPath = $Exe
    $shortcut.WorkingDirectory = Split-Path $Exe -Parent
    $shortcut.Save()
    Write-Host "시작 메뉴 바로가기를 만들었습니다: $ShortcutPath"
}

# 15.4.1의 순서 1~8.
function Update-App {
    $exe = Join-Path $InstallDir 'recall.exe'
    Repair-LastRun $exe
    $installed = Test-Path -LiteralPath $exe

    # 1. 빌드하기 전에 저장소 상태와 버전을 확인한다.
    if (-not $BuiltExe) { Test-CleanRepo }
    if ($Version) { $new = [version]$Version } else { $new = [version](Get-RepoVersion) }
    if ($installed) {
        $old = Get-ExeVersion $exe
        Test-NewerVersion $new $old
    }

    # 2. 처음 설치가 아니면 DB를 내보냈는지 묻는다.
    if ($installed -and -not $Yes) { Confirm-Export }

    # 3. 빌드 / 4. 만든 파일 확인
    if (-not $BuiltExe) { Build-App }
    $source = Get-FullPath $script:BuiltExe
    Test-BuiltExe $source $new

    # 5. 앱 닫기를 기다림 / 6. 옛 파일 보관
    if ($installed) {
        Wait-AppClosed $exe
        Save-OldExe $exe $old
    }

    # 7. 교체
    Install-NewExe $source $exe

    # 8. 바로가기와 실행
    New-AppShortcut $exe
    if (-not $NoStart) { Start-Process -FilePath $exe -WorkingDirectory $InstallDir }
    Write-Host "Recall $new 버전으로 바꿨습니다."
}

$oldEncoding = [Console]::OutputEncoding
$exitCode = 0
try {
    [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false # 한글 출력

    if (-not $InstallDir) { $InstallDir = Join-Path $env:LOCALAPPDATA 'Recall' }
    if (-not $ReleaseDir) { $ReleaseDir = Join-Path (Split-Path $RepoDir -Parent) 'recall-releases' }
    if (-not $ShortcutPath) { $ShortcutPath = Join-Path ([Environment]::GetFolderPath('Programs')) 'Recall.lnk' }
    $InstallDir = Get-FullPath $InstallDir
    $ReleaseDir = Get-FullPath $ReleaseDir
    $ShortcutPath = Get-FullPath $ShortcutPath

    Update-App
} catch {
    Write-Host "업데이트를 멈췄습니다. $($_.Exception.Message)"
    $exitCode = 1
} finally {
    [Console]::OutputEncoding = $oldEncoding
}
exit $exitCode
