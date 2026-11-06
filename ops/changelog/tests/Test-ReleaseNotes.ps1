#requires -Version 7.0
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$module=Import-Module (Join-Path $PSScriptRoot '../LabReleaseNotes.psm1') -Force -PassThru
$script:checks=0
$script:skipped=@()
function Assert-NotesTest($Value,[string]$Label) { if (-not $Value) { throw "FAIL: $Label" }; $script:checks++ }
function Reject-NotesTest([scriptblock]$Action,[string]$Code) {
  $errorCode=''; try { & $Action|Out-Null } catch { $errorCode=$_.Exception.Message }
  Assert-NotesTest ($errorCode -ceq "LAB_RELEASE_NOTES_$Code") "expected $Code, got $errorCode"
}
$tempBase=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../../.local'))
$null=[IO.Directory]::CreateDirectory($tempBase)
$testRoot=Join-Path $tempBase ('lab-notes-tests-'+[Guid]::NewGuid().ToString('N'))
$null=[IO.Directory]::CreateDirectory($testRoot)
function New-NotesFixture {
  $folder=Join-Path $testRoot ([Guid]::NewGuid().ToString('N'))
  foreach ($name in @('runtime/delivery','runtime/events','checkout/web/content')) { $null=[IO.Directory]::CreateDirectory((Join-Path $folder $name)) }
  $sha='a'*40; $image='sha256:'+('b'*64)
  $source=@{schemaVersion=1;releases=@(@{id='test-change';date='2026-11-07';title='검토한 기능';summary='공개 요약';changes=@(@{type='added';text='새 기능'})})}
  [IO.File]::WriteAllText((Join-Path $folder 'checkout/web/content/releases.json'),($source|ConvertTo-Json -Depth 8))
  [IO.File]::WriteAllText((Join-Path $folder 'runtime/delivery/last-success.json'),(@{commit=$sha;imageId=$image;completedUtc='2026-11-07T01:02:03.0000000Z'}|ConvertTo-Json))
  & $module {
    param($Commit,$Image)
    $script:mock=@{sha=$Commit;image=$Image;head=$Commit;dirty=$false;tracked=$true;tags=@{};releases=@{};writes=0;mode='';dockerMismatch=$false;runtimeMoved=$false;dockerCalls=0;failFeed=$false;fullPages=$false}
    function script:git {
      if ($args -contains 'rev-parse') { $global:LASTEXITCODE=0; return $script:mock.head }
      if ($args -contains 'ls-files') { $global:LASTEXITCODE=if($script:mock.tracked){0}else{1};return 'web/content/releases.json' }
      if ($args -contains 'diff') { $global:LASTEXITCODE=if($script:mock.dirty){1}else{0};return }
      throw 'unexpected git command'
    }
    function script:Get-NotesDockerEvidence {
      $script:mock.dockerCalls++
      $revision=if($script:mock.dockerMismatch -or ($script:mock.runtimeMoved -and $script:mock.dockerCalls -gt 1)){'c'*40}else{$script:mock.sha}
      return @{image=$script:mock.image;revision=$revision;project='lab-prod';service='web';running=$true;health='healthy'}
    }
    function script:Throw-Notes404 {
      $exception=[Exception]::new('fake private URL and credential must not escape')
      $exception|Add-Member -NotePropertyName Response -NotePropertyValue ([pscustomobject]@{StatusCode=404})
      throw $exception
    }
    function script:Invoke-LabRepoApi {
      [CmdletBinding()]
      param($Headers,$Repository,$Path,$Method='GET',$Body)
      if($Repository -cne 'juhyunk0820/lab'){throw 'wrong repo'}
      if($Path -match '^/tags\?per_page=100&page=([0-9]+)$') {
        if($script:mock.fullPages){return @(1..100|ForEach-Object{@{name='ignored';commit=@{sha=('f'*40)}}})}
        if($Matches[1] -ne '1'){return @()}
        return @($script:mock.tags.Keys|ForEach-Object{@{name=$_;commit=@{sha=$script:mock.tags[$_]}}})
      }
      if($Path -match '^/git/ref/tags/(v[0-9.]+)$') {
        $tag=$Matches[1]
        if(-not $script:mock.tags.ContainsKey($tag)){Throw-Notes404}
        return @{ref="refs/tags/$tag";object=@{type='commit';sha=$script:mock.tags[$tag]}}
      }
      if($Path -eq '/git/refs' -and $Method -eq 'POST') {
        $script:mock.writes++;$tag=$Body.ref.Substring(10)
        if($script:mock.mode -ceq 'tag-conflict'){$script:mock.tags[$tag]='c'*40}else{$script:mock.tags[$tag]=$Body.sha}
        if($script:mock.mode -ceq 'tag-timeout'){$script:mock.mode='';throw 'secret tag timeout'}
        return @{}
      }
      if($Path -match '^/releases/tags/(v[0-9.]+)$') {
        $tag=$Matches[1]
        if(-not $script:mock.releases.ContainsKey($tag)){Throw-Notes404}
        return $script:mock.releases[$tag]
      }
      if($Path -eq '/releases' -and $Method -eq 'POST') {
        $script:mock.writes++;$tag=$Body.tag_name
        $script:mock.releases[$tag]=@{tag_name=$tag;name=$Body.name;body=$Body.body;draft=$false;prerelease=$false;html_url="https://github.com/juhyunk0820/lab/releases/tag/$tag"}
        if($script:mock.mode -ceq 'release-conflict'){$script:mock.releases[$tag].body='other content'}
        if($script:mock.mode -ceq 'release-timeout'){$script:mock.mode='';throw 'secret release timeout'}
        return $script:mock.releases[$tag]
      }
      throw "unexpected API: $Method $Path"
    }
    if(-not (Get-Variable -Name originalNotesWriter -Scope Script -ErrorAction SilentlyContinue)){$script:originalNotesWriter=${function:Write-NotesJson}}
    function script:Write-NotesJson([string]$Path,$Value,[long]$MaximumBytes=1MB) {
      if($script:mock.failFeed -and $Path.EndsWith('lab-releases.json')){throw 'simulated private file error'}
      & $script:originalNotesWriter $Path $Value -MaximumBytes $MaximumBytes
    }
  } $sha $image
  return @{Repository='juhyunk0820/lab';Checkout=(Join-Path $folder 'checkout');Commit=$sha;ReleaseType='patch';Headers=@{Authorization='placeholder'};RuntimeRoot=(Join-Path $folder 'runtime')}
}
try {
  foreach($case in @(@('patch','v0.1.1'),@('minor','v0.2.0'),@('major','v1.0.0'))) {
    $p=New-NotesFixture;$p.ReleaseType=$case[0]
    $result=Publish-LabReleaseNotes @p
    Assert-NotesTest ($result.version -ceq $case[1]) "correct $($case[0]) version"
    $feed=Get-Content -LiteralPath (Join-Path $p.RuntimeRoot 'events/lab-releases.json') -Raw|ConvertFrom-Json -AsHashtable
    Assert-NotesTest ($feed.releases.Count -eq 1 -and $feed.releases[0].commit -ceq $p.Commit -and $feed.releases[0].summary -ceq '공개 요약') 'safe feed matches reviewed source and actual success'
    $second=Publish-LabReleaseNotes @p
    Assert-NotesTest ($second.version -ceq $result.version -and (& $module {$script:mock.writes}) -eq 2) 'same commit creates exactly one tag and release'
  }
  $p=New-NotesFixture
  & $module {$script:mock.tags['v2.3.4']='f'*40}
  $p.ReleaseType='minor'
  Assert-NotesTest ((Publish-LabReleaseNotes @p).version -ceq 'v2.4.0') 'highest existing semantic version is the baseline'
  Assert-NotesTest ((& $module {Get-NextNotesVersion 'v2.3.4' 'major'}) -ceq 'v3.0.0') 'major resets both minor and patch'
  Assert-NotesTest ((& $module {Get-NextNotesVersion 'v2.3.4' 'patch'}) -ceq 'v2.3.5') 'patch retains major and minor'
  Assert-NotesTest ((& $module {ConvertTo-NotesMarkdown '<img> [x](javascript:alert(1))'}) -ceq '&lt;img&gt; \[x\]\(javascript:alert\(1\)\)') 'published Markdown treats HTML and links as literal text'
  Reject-NotesTest {& $module {Assert-NotesText ('😀'*51) 100}} 'TEXT'

  $p=New-NotesFixture;$null=Publish-LabReleaseNotes @p
  $p.Commit='c'*40
  & $module {$script:mock.sha='c'*40;$script:mock.head='c'*40}
  [IO.File]::WriteAllText((Join-Path $p.RuntimeRoot 'delivery/last-success.json'),(@{commit=$p.Commit;imageId=('sha256:'+('b'*64));completedUtc='2026-11-07T02:03:04Z'}|ConvertTo-Json))
  Assert-NotesTest ((Publish-LabReleaseNotes @p).version -ceq 'v0.1.2') 'a distinct subsequent successful commit advances exactly once'
  $feed=Get-Content -LiteralPath (Join-Path $p.RuntimeRoot 'events/lab-releases.json') -Raw|ConvertFrom-Json -AsHashtable
  Assert-NotesTest ($feed.releases.Count -eq 2 -and $feed.releases[0].commit -ceq $p.Commit) 'successful history is newest first'

  $p=New-NotesFixture
  $history=@(1..20|ForEach-Object{@{version="v0.0.$_";commit=($_.ToString('x').PadLeft(40,'0'));releasedAt='2026-11-06T01:02:03Z';sourceId="old-$_";title='과거 요약';summary='공개 설명';changes=@(@{type='changed';text='기존 변경'});releaseUrl="https://github.com/juhyunk0820/lab/releases/tag/v0.0.$_"}})
  [IO.File]::WriteAllText((Join-Path $p.RuntimeRoot 'events/lab-releases.json'),(@{schemaVersion=1;repository=$p.Repository;releases=$history}|ConvertTo-Json -Depth 8))
  $null=Publish-LabReleaseNotes @p
  $feed=Get-Content -LiteralPath (Join-Path $p.RuntimeRoot 'events/lab-releases.json') -Raw|ConvertFrom-Json -AsHashtable
  Assert-NotesTest ($feed.releases.Count -eq 20 -and $feed.releases[0].version -ceq 'v0.1.1' -and $feed.releases[19].sourceId -ceq 'old-19') 'public snapshot contains at most twenty reviewed records'

  $p=New-NotesFixture
  $sourcePath=Join-Path $p.Checkout 'web/content/releases.json'
  $source=Get-Content -LiteralPath $sourcePath -Raw|ConvertFrom-Json -AsHashtable
  $source.releases[0].title='가'*100;$source.releases[0].summary='나'*400
  $source.releases[0].changes=@(1..30|ForEach-Object{@{type='added';text=('다'*400)}})
  [IO.File]::WriteAllText($sourcePath,($source|ConvertTo-Json -Depth 8 -Compress))
  $history=@(1..6|ForEach-Object{@{version="v0.0.$_";commit=($_.ToString('x').PadLeft(40,'0'));releasedAt='2026-11-06T01:02:03Z';sourceId="old-$_";title=('가'*100);summary=('나'*400);changes=$source.releases[0].changes;releaseUrl="https://github.com/juhyunk0820/lab/releases/tag/v0.0.$_"}})
  $feedPath=Join-Path $p.RuntimeRoot 'events/lab-releases.json'
  [IO.File]::WriteAllText($feedPath,(@{schemaVersion=1;repository=$p.Repository;releases=$history}|ConvertTo-Json -Depth 8 -Compress))
  Assert-NotesTest ((Get-Item -LiteralPath $feedPath).Length -lt 256KB) 'large Korean history fixture starts within the web byte limit'
  $null=Publish-LabReleaseNotes @p
  $feed=Get-Content -LiteralPath $feedPath -Raw|ConvertFrom-Json -AsHashtable
  Assert-NotesTest ((Get-Item -LiteralPath $feedPath).Length -le 256KB -and $feed.releases.Count -eq 6) 'UTF-8 byte budget trims oldest history even below twenty entries'
  Assert-NotesTest ($feed.releases[0].sourceId -ceq 'test-change' -and $feed.releases[0].changes.Count -eq 30 -and $feed.releases[5].sourceId -ceq 'old-5') 'byte trimming retains the complete newest entry'
  if($IsWindows){
    $before=(Get-Acl -LiteralPath $feedPath).Sddl
    $null=Publish-LabReleaseNotes @p
    Assert-NotesTest ((Get-Acl -LiteralPath $feedPath).Sddl -ceq $before) 'atomic feed replacement preserves the existing file ACL'
    $inheritRoot=Join-Path $p.RuntimeRoot 'events'
    Assert-NotesTest (-not(Get-Acl -LiteralPath $feedPath).AreAccessRulesProtected -and (Get-Acl -LiteralPath $inheritRoot).Access.Count -gt 0) 'new feed inherits the existing events directory access rules'
  }
  $p=New-NotesFixture;$feedPath=Join-Path $p.RuntimeRoot 'events/lab-releases.json'
  [IO.File]::WriteAllText($feedPath,(' '*(256KB+1)))
  Reject-NotesTest {Publish-LabReleaseNotes @p} 'FILE_SIZE'
  Assert-NotesTest ((& $module {$script:mock.writes}) -eq 0) 'oversized existing public feed is rejected before remote writes'

  foreach($mode in @('tag-timeout','release-timeout')) {
    $p=New-NotesFixture;& $module {param($Mode)$script:mock.mode=$Mode} $mode
    Reject-NotesTest {Publish-LabReleaseNotes @p} 'API_FAILED'
    $intent=Get-Content -LiteralPath (Join-Path $p.RuntimeRoot 'delivery/release-notes-intent.json') -Raw|ConvertFrom-Json -AsHashtable
    Assert-NotesTest ($intent.record.version -ceq 'v0.1.1' -and $intent.phase -ceq 'prepared') 'intent saved before remote mutation'
    # Retry must use frozen notes even after a checkout has moved or disappeared.
    & $module {$script:mock.head='d'*40}
    $p.Checkout=Join-Path $p.RuntimeRoot 'absent-checkout'
    $result=Publish-LabReleaseNotes @p
    Assert-NotesTest ($result.version -ceq 'v0.1.1' -and (& $module {$script:mock.writes}) -eq 2) "$mode retry converges without a new version"
  }
  $p=New-NotesFixture;& $module {$script:mock.failFeed=$true}
  Reject-NotesTest {Publish-LabReleaseNotes @p} 'FAILED'
  & $module {$script:mock.failFeed=$false}
  Assert-NotesTest ((Publish-LabReleaseNotes @p).version -ceq 'v0.1.1' -and (& $module {$script:mock.writes}) -eq 2) 'local feed failure retries the same remote release'

  $p=New-NotesFixture;& $module {$script:mock.mode='tag-timeout'}
  Reject-NotesTest {Publish-LabReleaseNotes @p} 'API_FAILED'
  $p.Commit='d'*40
  & $module {$script:mock.sha='d'*40;$script:mock.head='d'*40}
  [IO.File]::WriteAllText((Join-Path $p.RuntimeRoot 'delivery/last-success.json'),(@{commit=$p.Commit;imageId=('sha256:'+('b'*64));completedUtc='2026-11-07T02:03:04Z'}|ConvertTo-Json))
  Reject-NotesTest {Publish-LabReleaseNotes @p} 'PENDING_COMMIT'
  Assert-NotesTest ((& $module {$script:mock.writes}) -eq 1) 'a different commit cannot overwrite an unfinished remote publication intent'

  $p=New-NotesFixture;$null=Publish-LabReleaseNotes @p
  $p.ReleaseType='major'
  Reject-NotesTest {Publish-LabReleaseNotes @p} 'INTENT_MISMATCH'
  Assert-NotesTest ((& $module {$script:mock.writes}) -eq 2) 'changed requested type cannot mutate the frozen version'

  foreach($mode in @('tag-conflict','release-conflict')) {
    $p=New-NotesFixture;& $module {param($Mode)$script:mock.mode=$Mode} $mode
    $code=if($mode -ceq 'tag-conflict'){'TAG_CONFLICT'}else{'RELEASE_CONFLICT'}
    Reject-NotesTest {Publish-LabReleaseNotes @p} $code
    Assert-NotesTest (-not(Test-Path -LiteralPath (Join-Path $p.RuntimeRoot 'events/lab-releases.json'))) 'conflict never publishes a success feed'
  }
  $p=New-NotesFixture;& $module {$script:mock.dockerMismatch=$true}
  Reject-NotesTest {Publish-LabReleaseNotes @p} 'RUNTIME_MISMATCH'
  Assert-NotesTest ((& $module {$script:mock.writes}) -eq 0) 'runtime mismatch causes no API write'

  $p=New-NotesFixture;& $module {$script:mock.runtimeMoved=$true}
  Reject-NotesTest {Publish-LabReleaseNotes @p} 'RUNTIME_MISMATCH'
  Assert-NotesTest (-not(Test-Path -LiteralPath (Join-Path $p.RuntimeRoot 'events/lab-releases.json'))) 'runtime moving during publication cannot change the feed'

  $p=New-NotesFixture;& $module {$script:mock.head='c'*40}
  Reject-NotesTest {Publish-LabReleaseNotes @p} 'CHECKOUT'
  $p=New-NotesFixture;& $module {$script:mock.dirty=$true}
  Reject-NotesTest {Publish-LabReleaseNotes @p} 'SOURCE_CHANGED'
  $p=New-NotesFixture;& $module {$script:mock.tracked=$false}
  Reject-NotesTest {Publish-LabReleaseNotes @p} 'SOURCE_UNTRACKED'
  $p=New-NotesFixture;& $module {$script:mock.fullPages=$true}
  Reject-NotesTest {Publish-LabReleaseNotes @p} 'API_PAGE_LIMIT'
  Assert-NotesTest ((& $module {$script:mock.writes}) -eq 0) 'truncated history cannot allocate a version'

  $p=New-NotesFixture;$sourcePath=Join-Path $p.Checkout 'web/content/releases.json'
  $value=Get-Content -LiteralPath $sourcePath -Raw|ConvertFrom-Json -AsHashtable
  $value.releases[0]['secret']='placeholder'
  [IO.File]::WriteAllText($sourcePath,($value|ConvertTo-Json -Depth 8))
  Reject-NotesTest {Publish-LabReleaseNotes @p} 'SCHEMA'
  $p=New-NotesFixture;$last=Join-Path $p.RuntimeRoot 'delivery/last-success.json'
  [IO.File]::WriteAllText($last,(@{commit=('c'*40);imageId=('sha256:'+('b'*64));completedUtc='2026-11-07T01:02:03Z'}|ConvertTo-Json))
  Reject-NotesTest {Publish-LabReleaseNotes @p} 'SUCCESS_MISMATCH'

  $p=New-NotesFixture;$null=Publish-LabReleaseNotes @p
  # Local intent loss is recovered only from the matching published remote body.
  [IO.File]::Delete((Join-Path $p.RuntimeRoot 'delivery/release-notes-intent.json'))
  Assert-NotesTest ((Publish-LabReleaseNotes @p).version -ceq 'v0.1.1' -and (& $module {$script:mock.writes}) -eq 2) 'remote provenance prevents duplicate version after local intent loss'
  $p=New-NotesFixture;& $module {$script:mock.tags['v0.1.1']=$script:mock.sha}
  Reject-NotesTest {Publish-LabReleaseNotes @p} 'ORPHAN_TAG'
  $p=New-NotesFixture;& $module {$script:mock.tags['v0.1.1']=$script:mock.sha;$script:mock.tags['v0.1.2']=$script:mock.sha}
  Reject-NotesTest {Publish-LabReleaseNotes @p} 'DUPLICATE_COMMIT'

  $p=New-NotesFixture;$null=Publish-LabReleaseNotes @p
  $intentPath=Join-Path $p.RuntimeRoot 'delivery/release-notes-intent.json'
  $intent=Get-Content -LiteralPath $intentPath -Raw|ConvertFrom-Json -AsHashtable
  $intent.record.summary='changed after review'
  [IO.File]::WriteAllText($intentPath,($intent|ConvertTo-Json -Depth 10))
  Reject-NotesTest {Publish-LabReleaseNotes @p} 'INTENT'

  $p=New-NotesFixture;$lockPath=Join-Path $p.RuntimeRoot 'delivery/release-notes.lock'
  $handle=[IO.File]::Open($lockPath,'OpenOrCreate','ReadWrite','None')
  try{Reject-NotesTest {Publish-LabReleaseNotes @p} 'BUSY'}finally{$handle.Dispose()}

  $p=New-NotesFixture;$feedPath=Join-Path $p.RuntimeRoot 'events/lab-releases.json'
  [IO.File]::WriteAllText($feedPath,'{"schemaVersion":1,"repository":"juhyunk0820/lab","releases":[],"secret":"placeholder"}')
  Reject-NotesTest {Publish-LabReleaseNotes @p} 'SCHEMA'
  $p=New-NotesFixture;$p.Repository='other/repo'
  Reject-NotesTest {Publish-LabReleaseNotes @p} 'IDENTITY'

  $p=New-NotesFixture
  Reject-NotesTest {& $module {Assert-NotesPath 'relative/path'}} 'PATH'
  & $module {
    param($Target)
    $script:mockReparsePath=$Target
    function script:Get-Item {
      [CmdletBinding()]param([string]$LiteralPath,[switch]$Force)
      if($LiteralPath -ceq $script:mockReparsePath){return [pscustomobject]@{Attributes=[IO.FileAttributes]::ReparsePoint;PSIsContainer=$true}}
      return Microsoft.PowerShell.Management\Get-Item -LiteralPath $LiteralPath -Force:$Force
    }
  } $p.RuntimeRoot
  try{Reject-NotesTest {& $module {param($Path)Assert-NotesPath $Path -Directory} $p.RuntimeRoot} 'REPARSE'}finally{& $module {Remove-Item Function:script:Get-Item}}

  # Validate path boundaries with a real temporary junction (no production data).
  if($IsWindows){
    $p=New-NotesFixture;$target=Join-Path $testRoot 'junction-target';$null=[IO.Directory]::CreateDirectory($target)
    $link=Join-Path $testRoot 'junction-runtime'
    $created=$false
    try{$null=New-Item -ItemType Junction -Path $link -Target $target;$created=$true}catch{$script:skipped+='junction creation unavailable in this environment'}
    if($created){try{$p.RuntimeRoot=$link;Reject-NotesTest {Publish-LabReleaseNotes @p} 'REPARSE'}finally{[IO.Directory]::Delete($link)}}
  }
  $install=Join-Path $testRoot 'installed-module';$null=[IO.Directory]::CreateDirectory($install)
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot '../LabReleaseNotes.psm1') -Destination (Join-Path $install 'LabReleaseNotes.psm1')
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot '../../release/GitHub.psm1') -Destination (Join-Path $install 'GitHub.psm1')
  $loader=Join-Path $install 'load.ps1'
  [IO.File]::WriteAllText($loader,'param([string]$ModulePath) $ErrorActionPreference="Stop"; Import-Module $ModulePath; if(-not(Get-Command Publish-LabReleaseNotes -ErrorAction SilentlyContinue)){exit 1}; "module-loaded"')
  $child=& pwsh -NoProfile -NonInteractive -File $loader -ModulePath (Join-Path $install 'LabReleaseNotes.psm1') 2>$null
  Assert-NotesTest ($LASTEXITCODE -eq 0 -and $child -contains 'module-loaded') 'installed adjacent GitHub module import works without API calls'
  [pscustomobject]@{result='passed';checks=$script:checks;skipped=$script:skipped;scope='synthetic API, Docker evidence and private temporary runtime only'}|ConvertTo-Json -Compress
} finally {
  # Confirm the resolved cleanup target belongs to this test's temp workspace.
  $resolved=[IO.Path]::GetFullPath($testRoot)
  if(-not $resolved.StartsWith($tempBase,[StringComparison]::OrdinalIgnoreCase) -or [IO.Path]::GetFileName($resolved) -notmatch '^lab-notes-tests-[a-f0-9]{32}$'){throw 'Unsafe test cleanup path'}
  [IO.Directory]::Delete($resolved,$true)
}
