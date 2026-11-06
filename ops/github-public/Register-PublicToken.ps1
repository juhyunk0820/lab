[CmdletBinding()]
param([switch]$SelfTest)
$ErrorActionPreference = 'Stop'

function Test-PublicTokenFormat([string]$Value) { return $Value -cmatch '\Agithub_pat_[A-Za-z0-9_]{10,240}\z' }
function Set-TokenFileAcl([string]$Path) {
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $acl = [Security.AccessControl.FileSecurity]::new()
    $acl.SetOwner($sid)
    $acl.SetAccessRuleProtection($true, $false)
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid, 'FullControl', 'Allow'))
    if ($PSVersionTable.PSEdition -eq 'Desktop') { [IO.File]::SetAccessControl($Path, $acl) }
    else { [IO.FileSystemAclExtensions]::SetAccessControl([IO.FileInfo]::new($Path), $acl) }
    $stored = if ($PSVersionTable.PSEdition -eq 'Desktop') { [IO.File]::GetAccessControl($Path) } else { [IO.FileSystemAclExtensions]::GetAccessControl([IO.FileInfo]::new($Path)) }
    $rules = @($stored.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
    if (-not $stored.AreAccessRulesProtected -or $rules.Count -ne 1 -or $rules[0].IdentityReference -ne $sid -or $rules[0].AccessControlType -ne 'Allow') { throw 'Private ACL verification failed.' }
}
function Assert-TokenFileAcl([string]$Path) {
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $stored = if ($PSVersionTable.PSEdition -eq 'Desktop') { [IO.File]::GetAccessControl($Path) } else { [IO.FileSystemAclExtensions]::GetAccessControl([IO.FileInfo]::new($Path)) }
    $rules = @($stored.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
    if (-not $stored.AreAccessRulesProtected -or $rules.Count -ne 1 -or $rules[0].IdentityReference -ne $sid -or $rules[0].AccessControlType -ne 'Allow') { throw 'Private ACL verification failed.' }
}
if ($SelfTest) {
    if (-not (Test-PublicTokenFormat ('github_pat_' + ('A' * 30))) -or (Test-PublicTokenFormat ('ghp_' + ('A' * 30))) -or (Test-PublicTokenFormat "github_pat_AAAAAAAAAA`n")) { throw 'Token validation failed.' }
    $testPath = Join-Path ([IO.Path]::GetTempPath()) ('lab-public-token-test-' + [Guid]::NewGuid().ToString('N'))
    try { [IO.File]::WriteAllText($testPath, 'synthetic-only'); Set-TokenFileAcl $testPath; Write-Output 'PASS public token format and current-user-only ACL' }
    finally { if ([IO.File]::Exists($testPath)) { [IO.File]::Delete($testPath) } }
}

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
$owned = $false
$mutex = $null
if (-not $SelfTest) {
    $mutex = [Threading.Mutex]::new($true, 'Local\Lab.PublicCalendarToken.v1', [ref]$owned)
    if (-not $owned) { $mutex.Dispose(); return }
}
$target = Join-Path $env:USERPROFILE '.lab-server/github-public/token'
if ($SelfTest) { $target = Join-Path ([IO.Path]::GetTempPath()) ('lab-public-token-gui-' + [Guid]::NewGuid().ToString('N')) }
$form = [Windows.Forms.Form]::new()
$form.Text = 'Lab GitHub 공개 기여표 토큰 등록 · 수정본 2'
$form.ClientSize = [Drawing.Size]::new(660, 390)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.Font = [Drawing.Font]::new('Malgun Gothic', 10)
function Add-Label([string]$Text, [int]$Y, [int]$Height) {
    $label = [Windows.Forms.Label]::new(); $label.Text = $Text
    $label.SetBounds(24, $Y, 612, $Height); $form.Controls.Add($label); return $label
}
[void](Add-Label 'Fine-grained token · Public repositories · 추가 권한 없음' 20 30)
[void](Add-Label "GitHub에서 새로 만든 공개 조회 전용 토큰만 입력하세요.`n비공개 저장소·계정 권한 또는 배포용 기존 토큰을 사용하지 마세요." 56 60)
$inputBox = [Windows.Forms.TextBox]::new(); $inputBox.SetBounds(24, 128, 612, 32)
$inputBox.UseSystemPasswordChar = $true; $inputBox.MaxLength = 260
$inputBox.AccessibleName = 'GitHub 공개 조회 전용 토큰'; $form.Controls.Add($inputBox)
[void](Add-Label "저장: OneDrive와 Git 밖, 현재 Windows 사용자만 읽을 수 있습니다.`n앱에는 토큰 대신 공개 날짜별 집계만 전달합니다." 180 60)
$status = Add-Label '입력 후 저장을 누르세요. 기존 파일은 덮어쓰지 않습니다.' 254 54
$save = [Windows.Forms.Button]::new(); $save.Text = '저장'; $save.SetBounds(388, 326, 112, 38); $form.Controls.Add($save)
$close = [Windows.Forms.Button]::new(); $close.Text = '닫기'; $close.SetBounds(512, 326, 124, 38); $form.Controls.Add($close)
$close.Add_Click({ $form.Close() })
$form.AcceptButton = $save; $form.CancelButton = $close
$save.Add_Click({
    if (-not (Test-PublicTokenFormat $inputBox.Text.Trim())) { $status.Text = 'Fine-grained 토큰 형식이 아닙니다. GitHub의 새 전용 토큰을 확인하세요.'; return }
    if ([IO.File]::Exists($target)) { $status.Text = '이미 등록 파일이 있어 덮어쓰지 않았습니다. 창을 닫아 주세요.'; return }
    $created = $false
    $saveStage = 'directory'
    try {
        $folder = Split-Path $target
        [IO.Directory]::CreateDirectory($folder) | Out-Null
        $cursor = $folder
        while ($cursor) {
            if ((Get-Item -LiteralPath $cursor -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Reparse destination refused.' }
            $next = Split-Path $cursor
            if ($next -eq $cursor) { break }; $cursor = $next
        }
        $saveStage = 'create-file'
        $stream = [IO.File]::Open($target, 'CreateNew', 'Write', 'None'); $stream.Dispose(); $created = $true
        $saveStage = 'restrict-permissions'
        Set-TokenFileAcl $target
        $saveStage = 'write-file'
        [IO.File]::WriteAllText($target, $inputBox.Text.Trim(), [Text.UTF8Encoding]::new($false))
        $saveStage = 'verify-permissions'
        Assert-TokenFileAcl $target
        $inputBox.Clear(); $inputBox.Enabled = $false; $save.Enabled = $false
        $status.ForeColor = [Drawing.Color]::DarkGreen
        $status.Text = '저장 완료. 토큰을 가렸으며 출력하지 않았습니다. 닫기를 눌러 주세요.'
    } catch {
        if ($created -and [IO.File]::Exists($target)) { try { [IO.File]::Delete($target) } catch {} }
        $status.Text = "저장 실패: $saveStage / $($_.Exception.GetType().Name), $($_.InvocationInfo.ScriptLineNumber)행. 입력값은 출력하지 않았습니다."
    }
})
try {
    if ($SelfTest) {
        $inputBox.Text = 'github_pat_' + ('SyntheticOnly' * 3)
        $click = [Windows.Forms.Button].GetMethod('OnClick', [Reflection.BindingFlags]'Instance,NonPublic')
        [void]$click.Invoke($save, @([EventArgs]::Empty))
        if (-not [IO.File]::Exists($target) -or $save.Enabled -or $inputBox.Text.Length) { throw ('GUI button test failed: ' + $status.Text) }
        if ([IO.File]::ReadAllText($target) -cne ('github_pat_' + ('SyntheticOnly' * 3))) { throw 'Synthetic content differs.' }
        [void]$click.Invoke($close, @([EventArgs]::Empty))
        Write-Output 'PASS actual GUI save event, synthetic content, input clearing and close'
    } else { [void]$form.ShowDialog() }
} finally {
    $inputBox.Clear(); $form.Dispose()
    if ($mutex) { $mutex.ReleaseMutex(); $mutex.Dispose() }
    if ($SelfTest -and [IO.File]::Exists($target)) { [IO.File]::Delete($target) }
}
