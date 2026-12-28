# update-app.ps1의 테스트 (설계: 15 · 15.4.1)
# 모든 파일은 임시 폴더에 만들고, 시험용 exe는 Add-Type으로 만든다. Pester를 쓰지 않는다.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false # 자식 프로세스의 한글 출력을 읽는다

$Script = Join-Path $PSScriptRoot 'update-app.ps1'
$Root = [IO.Path]::GetFullPath((Join-Path ([IO.Path]::GetTempPath()) ('recall-update-test-' + [guid]::NewGuid().ToString('N'))))
$Started = New-Object Collections.ArrayList # 테스트가 직접 띄운 프로세스
$script:ClassNumber = 0
$script:CaseNumber = 0
$script:Failed = 0

# ---------- 도우미 ----------

# 버전 정보가 든 시험용 exe를 만든다. 실행하면 60초 동안 잠든다.
function New-FakeExe([string]$Path, [string]$Version, [string]$Marker) {
    $script:ClassNumber++
    $code = @"
using System.Reflection;
[assembly: AssemblyVersion("$Version")]
[assembly: AssemblyFileVersion("$Version")]
[assembly: AssemblyInformationalVersion("$Version")]
public static class Fake$($script:ClassNumber) {
    public static void Main() { System.Threading.Thread.Sleep(60000); }
}
"@
    New-Item -ItemType Directory -Force -Path (Split-Path $Path -Parent) | Out-Null
    Add-Type -TypeDefinition $code -OutputAssembly $Path -OutputType WindowsApplication
    if ($Marker) {
        # 파일 끝에 ASCII 글자를 덧붙인다(실행에는 영향이 없다).
        $bytes = [Text.Encoding]::ASCII.GetBytes($Marker)
        $stream = [IO.File]::Open($Path, 'Append')
        try { $stream.Write($bytes, 0, $bytes.Length) } finally { $stream.Dispose() }
    }
}

# 테스트 하나가 쓰는 폴더 묶음을 만든다. OldVersion이 비어 있으면 처음 설치다.
function New-Case([string]$OldVersion, [string]$NewVersion, [string]$Marker) {
    $script:CaseNumber++
    $dir = Join-Path $Root "case$($script:CaseNumber)"
    $case = @{
        Install  = Join-Path $dir 'install'
        Release  = Join-Path $dir 'releases'
        Shortcut = Join-Path $dir 'menu\Recall.lnk'
        Built    = Join-Path $dir 'built\recall.exe'
        Version  = $NewVersion
        Dir      = $dir
    }
    $case.Exe = Join-Path $case.Install 'recall.exe'
    New-FakeExe $case.Built $NewVersion $Marker
    if ($OldVersion) { New-FakeExe $case.Exe $OldVersion }
    return $case
}

# 스크립트에 넘길 인자. 실제 폴더를 건드리지 않도록 경로를 항상 모두 준다.
function Get-Arguments($Case) {
    return @(
        '-InstallDir', $Case.Install, '-ReleaseDir', $Case.Release,
        '-ShortcutPath', $Case.Shortcut, '-BuiltExe', $Case.Built,
        '-Version', $Case.Version, '-NoStart'
    )
}

function Invoke-Update($Case, [string[]]$Extra = @('-Yes')) {
    $arguments = @(Get-Arguments $Case) + $Extra
    $output = & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Script @arguments
    return @{ Code = $LASTEXITCODE; Output = ($output -join "`n") }
}

function Get-Hash([string]$Path) { return (Get-FileHash -LiteralPath $Path).Hash }

function Assert($Condition, [string]$Message) {
    if (-not $Condition) { throw "확인 실패: $Message" }
}

# 성공한 업데이트: 새 내용으로 바뀌고 임시 파일이 남지 않는다.
function Assert-Updated($Case, $Result) {
    Assert ($Result.Code -eq 0) "종료 코드 0이어야 함: $($Result.Output)"
    Assert ((Get-Hash $Case.Exe) -eq (Get-Hash $Case.Built)) '새 파일의 내용이어야 함'
    Assert (-not (Test-Path "$($Case.Exe).new")) '.new가 남음'
    Assert (-not (Test-Path "$($Case.Exe).old")) '.old가 남음'
}

# 거절: 종료 코드 1, 이유가 있고, 기존 파일이 그대로다.
function Assert-Rejected($Case, $Result, [string]$OldHash, [string]$Reason) {
    Assert ($Result.Code -eq 1) "종료 코드 1이어야 함: $($Result.Output)"
    Assert ($Result.Output.Contains($Reason)) "'$Reason' 문구가 있어야 함: $($Result.Output)"
    Assert ((Get-Hash $Case.Exe) -eq $OldHash) '기존 파일이 바뀜'
    Assert (-not (Test-Path "$($Case.Exe).new")) '.new가 남음'
    Assert (-not (Test-Path "$($Case.Exe).old")) '.old가 남음'
}

function Start-Fake([string]$Path) {
    $process = Start-Process -FilePath $Path -PassThru
    [void]$Started.Add($process)
    return $process
}

function Test-Case([string]$Name, [scriptblock]$Body) {
    try {
        & $Body
        Write-Host "통과  $Name"
    } catch {
        $script:Failed++
        Write-Host "실패  $Name"
        Write-Host "      $($_.Exception.Message)"
    }
}

# ---------- 테스트 ----------

try {
    New-Item -ItemType Directory -Path $Root | Out-Null

    Test-Case '처음 설치: 폴더와 바로가기를 만든다' {
        $case = New-Case '' '0.2.0'
        $result = Invoke-Update $case @() # 처음 설치는 묻지 않는다
        Assert-Updated $case $result
        Assert (Test-Path $case.Shortcut) '바로가기가 있어야 함'
        $target = (New-Object -ComObject WScript.Shell).CreateShortcut($case.Shortcut).TargetPath
        Assert ($target -eq $case.Exe) "바로가기 대상이 다름: $target"
        Assert (-not (Test-Path $case.Release)) '보관할 파일이 없어야 함'
    }

    Test-Case '업데이트: 내용을 바꾸고 옛 파일을 보관한다' {
        $case = New-Case '0.1.0' '0.2.0'
        $oldHash = Get-Hash $case.Exe
        $result = Invoke-Update $case
        Assert-Updated $case $result
        Assert ((Get-Hash (Join-Path $case.Release 'recall-0.1.0.exe')) -eq $oldHash) '옛 파일이 보관되어야 함'
    }

    Test-Case '질문에 y가 아니면 멈춘다' {
        $case = New-Case '0.1.0' '0.2.0'
        $oldHash = Get-Hash $case.Exe
        $arguments = @(Get-Arguments $case)
        $output = 'n' | & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Script @arguments
        Assert-Rejected $case @{ Code = $LASTEXITCODE; Output = ($output -join "`n") } $oldHash '먼저 내보낸 뒤'
    }

    Test-Case '같은 버전은 거절한다' {
        $case = New-Case '0.2.0' '0.2.0'
        $oldHash = Get-Hash $case.Exe
        Assert-Rejected $case (Invoke-Update $case) $oldHash '높지 않습니다'
    }

    Test-Case '낮은 버전은 거절한다' {
        $case = New-Case '0.3.0' '0.2.0'
        $oldHash = Get-Hash $case.Exe
        Assert-Rejected $case (Invoke-Update $case) $oldHash '높지 않습니다'
    }

    Test-Case '0.9.0에서 0.10.0은 허용한다' {
        $case = New-Case '0.9.0' '0.10.0'
        Assert-Updated $case (Invoke-Update $case)
    }

    Test-Case '개발용 식별자가 든 파일은 거절한다' {
        $case = New-Case '0.1.0' '0.2.0' 'com.recall.desktop.dev'
        $oldHash = Get-Hash $case.Exe
        Assert-Rejected $case (Invoke-Update $case) $oldHash '개발용'
    }

    Test-Case '만든 파일의 버전이 다르면 거절한다' {
        $case = New-Case '0.1.0' '0.2.0'
        $case.Version = '0.3.0'
        $oldHash = Get-Hash $case.Exe
        Assert-Rejected $case (Invoke-Update $case) $oldHash '다릅니다'
    }

    Test-Case '보관 이름이 겹치고 내용이 같으면 건너뛴다' {
        $case = New-Case '0.1.0' '0.2.0'
        New-Item -ItemType Directory -Path $case.Release | Out-Null
        Copy-Item $case.Exe (Join-Path $case.Release 'recall-0.1.0.exe')
        Assert-Updated $case (Invoke-Update $case)
        Assert (@(Get-ChildItem $case.Release).Count -eq 1) '보관 파일은 하나여야 함'
    }

    Test-Case '보관 이름이 겹치고 내용이 다르면 새 이름을 쓴다' {
        $case = New-Case '0.1.0' '0.2.0'
        $oldHash = Get-Hash $case.Exe
        $first = Join-Path $case.Release 'recall-0.1.0.exe'
        New-Item -ItemType Directory -Path $case.Release | Out-Null
        Set-Content -LiteralPath $first -Value 'other'
        $otherHash = Get-Hash $first
        Assert-Updated $case (Invoke-Update $case)
        Assert ((Get-Hash $first) -eq $otherHash) '먼저 있던 보관 파일이 바뀜'
        $added = @(Get-ChildItem $case.Release -Filter 'recall-0.1.0-*.exe')
        Assert ($added.Count -eq 1) '날짜가 붙은 파일이 하나 있어야 함'
        Assert ((Get-Hash $added[0].FullName) -eq $oldHash) '새 이름의 파일이 옛 내용이어야 함'
    }

    Test-Case '보관에 실패하면 바꾸지 않는다' {
        $case = New-Case '0.1.0' '0.2.0'
        Set-Content -LiteralPath $case.Release -Value 'not a folder' # 폴더 자리에 파일
        $oldHash = Get-Hash $case.Exe
        Assert-Rejected $case (Invoke-Update $case) $oldHash '보관하지 못해'
    }

    Test-Case '쓰고 있는 파일이 켜져 있으면 기다리다 멈춘다' {
        $case = New-Case '0.1.0' '0.2.0'
        $oldHash = Get-Hash $case.Exe
        $process = Start-Fake $case.Exe
        $result = Invoke-Update $case @('-Yes', '-WaitSeconds', '2')
        Assert-Rejected $case $result $oldHash '아직 켜져 있습니다'
        Assert ($result.Output.Contains('닫아 주세요')) '닫아 달라고 알려야 함'
        Assert (-not $process.HasExited) '프로세스를 끄면 안 됨'
        Assert (-not (Test-Path $case.Release)) '기다리다 멈추면 보관하지 않음'
    }

    Test-Case '다른 경로의 recall.exe는 상관없다' {
        $case = New-Case '0.1.0' '0.2.0'
        $other = Join-Path $case.Dir 'other\recall.exe'
        New-FakeExe $other '0.1.0'
        $process = Start-Fake $other
        Assert-Updated $case (Invoke-Update $case @('-Yes', '-WaitSeconds', '0'))
        Assert (-not $process.HasExited) '프로세스를 끄면 안 됨'
    }

    Test-Case '옛 파일의 이름을 바꿀 수 없으면 그대로 남는다' {
        $case = New-Case '0.1.0' '0.2.0'
        $oldHash = Get-Hash $case.Exe
        # 읽기만 허용해 열어 두면 이름을 바꿀 수 없다.
        $lock = [IO.File]::Open($case.Exe, 'Open', 'Read', 'Read')
        try { $result = Invoke-Update $case } finally { $lock.Dispose() }
        Assert-Rejected $case $result $oldHash '바꾸지 못해'
    }

    Test-Case '새 파일의 이름 바꾸기가 실패하면 옛 파일을 되돌린다' {
        $case = New-Case '0.1.0' '0.2.0'
        $oldHash = Get-Hash $case.Exe
        # .new의 이름을 바꿀 때만 실패하는 Rename-Item으로 바꿔 놓고 스크립트를 부른다.
        $quoted = (Get-Arguments $case) + '-Yes' | ForEach-Object {
            if ($_.StartsWith('-')) { $_ } else { "'" + $_.Replace("'", "''") + "'" }
        }
        $command = @"
function Rename-Item(`$LiteralPath, `$NewName) {
    if (`$LiteralPath.EndsWith('.new')) { throw 'test failure' }
    Microsoft.PowerShell.Management\Rename-Item -LiteralPath `$LiteralPath -NewName `$NewName
}
& '$($Script.Replace("'", "''"))' $($quoted -join ' ')
exit `$LASTEXITCODE
"@
        $output = & powershell.exe -NoProfile -ExecutionPolicy Bypass -Command $command
        Assert-Rejected $case @{ Code = $LASTEXITCODE; Output = ($output -join "`n") } $oldHash 'test failure'
    }

    Test-Case '끊긴 실행: recall.exe가 없고 .old가 있으면 되돌린 뒤 바꾼다' {
        $case = New-Case '0.1.0' '0.2.0'
        $oldHash = Get-Hash $case.Exe
        Move-Item $case.Exe "$($case.Exe).old"
        Set-Content -LiteralPath "$($case.Exe).new" -Value 'partial'
        $result = Invoke-Update $case
        Assert-Updated $case $result
        Assert ($result.Output.Contains('되돌렸습니다')) '되돌렸다고 알려야 함'
        Assert ((Get-Hash (Join-Path $case.Release 'recall-0.1.0.exe')) -eq $oldHash) '되돌린 파일이 보관되어야 함'
    }

    Test-Case '끊긴 실행: 되돌린 뒤 거절되어도 옛 파일이 남는다' {
        $case = New-Case '0.2.0' '0.2.0'
        $oldHash = Get-Hash $case.Exe
        Move-Item $case.Exe "$($case.Exe).old"
        Assert-Rejected $case (Invoke-Update $case) $oldHash '높지 않습니다'
    }

    Test-Case '끊긴 실행: recall.exe가 있으면 남은 파일을 지운다' {
        $case = New-Case '0.2.0' '0.2.0'
        $oldHash = Get-Hash $case.Exe
        Set-Content -LiteralPath "$($case.Exe).old" -Value 'leftover'
        Set-Content -LiteralPath "$($case.Exe).new" -Value 'leftover'
        Assert-Rejected $case (Invoke-Update $case) $oldHash '높지 않습니다'
    }
} finally {
    # 직접 띄운 프로세스만 PID로 끄고, 임시 폴더를 지운다.
    foreach ($process in $Started) {
        if (-not $process.HasExited) {
            Stop-Process -Id $process.Id -Force
            $process.WaitForExit()
        }
    }
    for ($try = 1; $try -le 60 -and (Test-Path -LiteralPath $Root); $try++) {
        try {
            Remove-Item -LiteralPath $Root -Recurse -Force
        } catch {
            if ($try -eq 60) { Write-Host "지우지 못함: $($_.TargetObject) $($_.Exception.Message)" }
            Start-Sleep -Milliseconds 500
        }
    }
}

if (Test-Path -LiteralPath $Root) {
    Write-Host "임시 폴더가 남았습니다: $Root"
    $script:Failed++
}
if ($script:Failed -gt 0) {
    Write-Host "실패 $($script:Failed)건 (모두 $($script:CaseNumber)건)"
    exit 1
}
Write-Host "모두 통과 ($($script:CaseNumber)건)"
exit 0
