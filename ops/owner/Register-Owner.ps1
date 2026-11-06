[CmdletBinding()]
param(
    [string]$OutputPath = (Join-Path $env:USERPROFILE '.lab-server\lab-prod\owner.json'),
    [switch]$ValidateOnly,
    [switch]$SelfTest
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'worker-pipe.ps1')
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$mutex = $null
$ownsMutex = $false
if (-not $ValidateOnly -and -not $SelfTest) {
    $mutex = New-Object System.Threading.Mutex($true, 'Local\Lab.OwnerRegistration.v1', [ref]$ownsMutex)
    if (-not $ownsMutex) {
        Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class LabOwnerWindow {
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string cls, string title);
  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr hwnd, int command);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
}
'@
        $existing = [LabOwnerWindow]::FindWindow($null, 'Lab 오너 등록')
        if ($existing -ne [IntPtr]::Zero) {
            [void][LabOwnerWindow]::ShowWindowAsync($existing, 9)
            [void][LabOwnerWindow]::SetForegroundWindow($existing)
        }
        $mutex.Dispose()
        return
    }
}

$form = New-Object System.Windows.Forms.Form
$form.Text = 'Lab 오너 등록'
$form.ClientSize = New-Object System.Drawing.Size(600, 570)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.AutoScaleMode = 'Dpi'
$form.Font = New-Object System.Drawing.Font('Malgun Gothic', 10)

function New-TextLabel([string]$Text, [int]$Y, [int]$Height = 25) {
    $label = New-Object System.Windows.Forms.Label
    $label.Text = $Text
    $label.Location = New-Object System.Drawing.Point(24, $Y)
    $label.Size = New-Object System.Drawing.Size(552, $Height)
    $form.Controls.Add($label)
    return $label
}
function New-InputBox([string]$Name, [int]$Y, [int]$Index, [bool]$Secret = $false) {
    $box = New-Object System.Windows.Forms.TextBox
    $box.Name = $Name
    $box.AccessibleName = $Name
    $box.Location = New-Object System.Drawing.Point(24, $Y)
    $box.Size = New-Object System.Drawing.Size(552, 28)
    $box.TabIndex = $Index
    $box.UseSystemPasswordChar = $Secret
    # WinForms MaxLength counts UTF-16 units; 64 permits 32 astral characters.
    $box.MaxLength = 64
    $form.Controls.Add($box)
    return $box
}

$heading = New-TextLabel 'Lab 전용 오너 계정' 20 30
$heading.Font = New-Object System.Drawing.Font('Malgun Gothic', 14, [System.Drawing.FontStyle]::Bold)
[void](New-TextLabel '비밀번호는 가려서 입력하며 화면이나 로그에 남기지 않습니다.' 56)
[void](New-TextLabel '아이디 (영문·숫자·_.-, 3~64자)' 96)
$idInput = New-InputBox '아이디' 122 0
[void](New-TextLabel '비밀번호 (유니코드 문자 기준 10~32자)' 164)
$passwordInput = New-InputBox '비밀번호' 190 1 $true
[void](New-TextLabel '비밀번호 재확인' 232)
$confirmationInput = New-InputBox '비밀번호 재확인' 258 2 $true
[void](New-TextLabel '저장 위치 (기존 파일은 덮어쓰지 않습니다)' 300)
$pathDisplay = New-Object System.Windows.Forms.TextBox
$pathDisplay.Location = New-Object System.Drawing.Point(24, 326)
$pathDisplay.Size = New-Object System.Drawing.Size(552, 44)
$pathDisplay.Multiline = $true
$pathDisplay.ReadOnly = $true
$pathDisplay.TabStop = $false
$pathDisplay.Text = $OutputPath
$form.Controls.Add($pathDisplay)

$status = New-Object System.Windows.Forms.TextBox
$status.Name = '등록 결과'
$status.AccessibleName = '등록 진행 상태와 결과'
$status.Location = New-Object System.Drawing.Point(24, 390)
$status.Size = New-Object System.Drawing.Size(552, 92)
$status.Multiline = $true
$status.ReadOnly = $true
$status.TabStop = $false
$status.ScrollBars = 'Vertical'
$status.Text = '세 칸을 입력한 뒤 [등록]을 한 번 누르세요. 결과는 이 창에 표시됩니다.'
$form.Controls.Add($status)

$register = New-Object System.Windows.Forms.Button
$register.Text = '등록'
$register.Location = New-Object System.Drawing.Point(354, 510)
$register.Size = New-Object System.Drawing.Size(106, 34)
$register.TabIndex = 3
$form.Controls.Add($register)
$close = New-Object System.Windows.Forms.Button
$close.Text = '닫기'
$close.Location = New-Object System.Drawing.Point(470, 510)
$close.Size = New-Object System.Drawing.Size(106, 34)
$close.TabIndex = 4
$close.DialogResult = 'Cancel'
$form.Controls.Add($close)
$form.AcceptButton = $register
$form.CancelButton = $close

$worker = Join-Path $PSScriptRoot 'setup-owner.mjs'
$node = @(Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue)[0]
$nodePath = $(if ($node) { [string]$node.Source } else { '' })
$state = @{ Busy = $false; Saved = $false; Process = $null; Output = $null; Errors = $null; Started = $null }
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 100

function Get-CodePointLength([string]$Text) {
    $count = 0
    for ($index = 0; $index -lt $Text.Length; $index++) {
        if ([char]::IsHighSurrogate($Text[$index]) -and $index + 1 -lt $Text.Length -and [char]::IsLowSurrogate($Text[$index + 1])) { $index++ }
        $count++
    }
    return $count
}

function Show-Result([string]$Message, [bool]$Success = $false) {
    $status.Text = $Message
    $status.ForeColor = $(if ($Success) { [Drawing.Color]::DarkGreen } else { [Drawing.Color]::Firebrick })
}
function Finish-Worker([bool]$Success, [string]$Message) {
    $timer.Stop()
    $state.Busy = $false
    $state.Saved = $Success
    if ($state.Process) { $state.Process.Dispose(); $state.Process = $null }
    $state.Output = $null
    $state.Errors = $null
    $idInput.Enabled = -not $Success
    $passwordInput.Enabled = -not $Success
    $confirmationInput.Enabled = -not $Success
    $register.Enabled = -not $Success
    $register.Text = $(if ($Success) { '저장 완료' } else { '등록' })
    Show-Result $Message $Success
}

$register.Add_Click({
    if ($state.Busy -or $state.Saved) { return }
    if (-not $node -or -not (Test-Path -LiteralPath $worker -PathType Leaf)) {
        Show-Result 'Node.js 또는 등록 도구를 찾지 못했습니다. 설치 경로와 파일을 확인하세요.'
        return
    }
    if ($OutputPath.Contains('"')) { Show-Result '저장 경로에 큰따옴표를 사용할 수 없습니다.'; return }
    if ($idInput.Text.Trim() -notmatch '^[A-Za-z0-9_.-]{3,64}$') { Show-Result '아이디는 영문·숫자·_.-로 3~64자를 입력하세요.'; $idInput.Focus(); return }
    $passwordLength = Get-CodePointLength $passwordInput.Text
    if ($passwordLength -lt 10 -or $passwordLength -gt 32) { Show-Result '비밀번호는 유니코드 문자 기준 10~32자를 입력하세요.'; $passwordInput.Focus(); return }
    if ($passwordInput.Text -cne $confirmationInput.Text) { Show-Result '비밀번호와 재확인이 일치하지 않습니다. 두 칸을 확인하세요.'; $confirmationInput.Focus(); return }
    try {
        $state.Busy = $true
        $idInput.Enabled = $false; $passwordInput.Enabled = $false; $confirmationInput.Enabled = $false
        $register.Enabled = $false; $register.Text = '저장 중…'
        $status.ForeColor = [Drawing.Color]::FromArgb(67,70,80)
        $status.Text = '보안 해시와 파일 권한을 준비하고 있습니다. 잠시 기다려 주세요.'
        # Plaintext exists only in UI/process memory and this private stdin pipe.
        # It is never an argument, environment value, temporary file or log.
        $values = @{ username = $idInput.Text.Trim(); password = $passwordInput.Text; confirmation = $confirmationInput.Text }
        $started = Start-OwnerRegistrationWorker -NodePath $nodePath -WorkerPath $worker -OutputPath $OutputPath -Values $values
        $values = $null
        $state.Process = $started.Process
        $state.Output = $started.Output
        $state.Errors = $started.Errors
        $state.Started = [DateTime]::UtcNow
        $passwordInput.Clear(); $confirmationInput.Clear()
        $timer.Start()
    } catch {
        if ($state.Process -and -not $state.Process.HasExited) { $state.Process.Kill() }
        $passwordInput.Clear(); $confirmationInput.Clear()
        $diagnostic = $_.Exception.GetType().Name + ', 줄 ' + $_.InvocationInfo.ScriptLineNumber
        Finish-Worker $false ('등록 도구를 실행하지 못했습니다. Node.js 실행 경로와 저장 폴더 권한을 확인하세요. [진단: ' + $diagnostic + ']')
    }
})

$timer.Add_Tick({
    if (-not $state.Busy -or -not $state.Process) { return }
    try {
        if (-not $state.Process.HasExited) {
            if (([DateTime]::UtcNow - $state.Started).TotalSeconds -gt 60) {
                $state.Process.Kill()
                Finish-Worker $false '저장 작업 시간이 초과됐습니다. 파일 상태와 Node.js 실행 환경을 확인하세요. 자동으로 다시 실행하지 않습니다.'
            }
            return
        }
        if (-not $state.Output.IsCompleted -or -not $state.Errors.IsCompleted) { return }
        $result = $state.Output.Result.Trim() | ConvertFrom-Json
        $known = @('OUTPUT_REQUIRED','REPO_PATH','INVALID_ID','PASSWORD_LENGTH','PASSWORD_MISMATCH','ALREADY_EXISTS','ACCESS_DENIED','OUTPUT_PARENT','ACL_FAILED','CRYPTO_FAILED','WRITE_FAILED','CLEANUP_FAILED','INVALID_INPUT','INPUT_TOO_LARGE','INPUT_TIMEOUT','NON_INTERACTIVE','CANCELLED')
        if ($state.Process.ExitCode -eq 0 -and $result.ok -eq $true -and $result.code -eq 'CREATED') {
            Finish-Worker $true ($result.message + "`r`n저장 위치: " + $result.path)
        } elseif ($known -contains $result.code) {
            Finish-Worker $false ($result.message + ' (' + $result.code + ')')
        } else {
            Finish-Worker $false '등록 결과를 확인하지 못했습니다. 파일 상태와 등록 도구 버전을 확인하세요.'
        }
    } catch {
        Finish-Worker $false '등록 결과를 읽지 못했습니다. 입력값은 표시하지 않았습니다. 파일 상태와 Node.js 버전을 확인하세요.'
    }
})
$form.Add_FormClosing({ param($sender, $event) if ($state.Busy) { $event.Cancel = $true; $status.Text = '저장 중입니다. 완료 또는 오류 결과가 표시된 뒤 닫아주세요.' } })

if (-not $node) { Show-Result 'Node.js를 찾지 못했습니다. Node.js 24 설치 후 이 등록 창을 다시 열어 주세요.'; $register.Enabled = $false }
elseif (Test-Path -LiteralPath $OutputPath -PathType Leaf) { Show-Result '이미 자격 파일이 있습니다. 기존 파일을 보호하기 위해 등록을 잠갔습니다. 현재 계정으로 로그인하세요.'; $register.Enabled = $false }

try {
    if ($SelfTest) {
        $temporaryRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\') + '\'
        $testPath = [IO.Path]::GetFullPath($OutputPath)
        if (-not $PSBoundParameters.ContainsKey('OutputPath') -or -not $testPath.StartsWith($temporaryRoot, [StringComparison]::OrdinalIgnoreCase)) { throw 'SelfTest requires an explicit temporary output path.' }
        if (Test-Path -LiteralPath $OutputPath) { throw 'SelfTest refuses existing files.' }
        $bytes = New-Object byte[] 18
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        $temporaryPassword = '검사-' + [Convert]::ToBase64String($bytes)
        $idInput.Text = 'qa-owner'
        $passwordInput.Text = $temporaryPassword
        $confirmationInput.Text = $temporaryPassword
        $temporaryPassword = $null
        [Array]::Clear($bytes, 0, $bytes.Length)
        $flags = [Reflection.BindingFlags]'Instance,NonPublic'
        $clickMethod = [Windows.Forms.Button].GetMethod('OnClick', $flags)
        [void]$clickMethod.Invoke($register, @([EventArgs]::Empty))
        $tickMethod = [Windows.Forms.Timer].GetMethod('OnTick', $flags)
        $deadline = [DateTime]::UtcNow.AddSeconds(65)
        while ($state.Busy -and [DateTime]::UtcNow -lt $deadline) {
            [void]$tickMethod.Invoke($timer, @([EventArgs]::Empty))
            [Threading.Thread]::Sleep(30)
        }
        if (-not $state.Saved -or -not (Test-Path -LiteralPath $OutputPath -PathType Leaf)) { throw ('GUI button test failed: ' + $status.Text) }
        if ($register.Enabled -or $passwordInput.Text.Length -ne 0 -or $confirmationInput.Text.Length -ne 0) { throw 'GUI save state test failed.' }
        [void]$clickMethod.Invoke($close, @([EventArgs]::Empty))
        $form.Close()
        if (-not $form.IsDisposed) { throw 'GUI close test failed.' }
        Write-Output 'GUI_BUTTON_TEST_OK saved_once=true closed=true windows_shown=false'
    } elseif ($ValidateOnly) {
        if (-not $passwordInput.UseSystemPasswordChar -or -not $confirmationInput.UseSystemPasswordChar -or $passwordInput.MaxLength -ne 64 -or $register.Text -ne '등록') { throw 'GUI validation failed.' }
        $astral = [char]::ConvertFromUtf32(0x1F600)
        foreach ($length in @(9,10,32,33)) {
            if ((Get-CodePointLength ($astral * $length)) -ne $length) { throw 'Unicode count validation failed.' }
        }
        Write-Output 'GUI 구성 검사 통과: 창 표시·자격 생성·자식 실행 없음.'
    } else { [void]$form.ShowDialog() }
} finally {
    $timer.Stop(); $timer.Dispose(); $form.Dispose()
    if ($mutex) { if ($ownsMutex) { $mutex.ReleaseMutex() }; $mutex.Dispose() }
}
