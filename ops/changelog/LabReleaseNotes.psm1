#requires -Version 7.0
Set-StrictMode -Version Latest
$apiModule = if (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'GitHub.psm1')) { Join-Path $PSScriptRoot 'GitHub.psm1' } else { Join-Path $PSScriptRoot '../release/GitHub.psm1' }
Import-Module $apiModule -ErrorAction Stop

function Stop-Notes([string]$Code) { throw "LAB_RELEASE_NOTES_$Code" }
function Assert-NotesSchemaVersion($Value) {
  if (($Value -isnot [long] -and $Value -isnot [int]) -or $Value -ne 1) { Stop-Notes 'SCHEMA' }
}
function Assert-NotesKeys($Value, [string[]]$Keys) {
  if ($Value -isnot [System.Collections.IDictionary] -or $Value.Count -ne $Keys.Count) { Stop-Notes 'SCHEMA' }
  foreach ($key in $Keys) { if (@($Value.Keys) -cnotcontains $key) { Stop-Notes 'SCHEMA' } }
}
function Assert-NotesText($Value, [int]$Limit) {
  if ($Value -isnot [string]) { Stop-Notes 'TEXT' }
  # Use UTF-16 code units as the web reader does; emoji cannot exceed its cap.
  $length=$Value.Length
  if (-not $length -or $length -gt $Limit -or $Value.Trim() -cne $Value -or $Value -match '[\x00-\x1f\x7f-\x9f\u2028\u2029]') { Stop-Notes 'TEXT' }
}
function Assert-NotesChanges($Changes) {
  if ($Changes -isnot [array] -or $Changes.Count -lt 1 -or $Changes.Count -gt 30) { Stop-Notes 'SCHEMA' }
  foreach ($change in $Changes) {
    Assert-NotesKeys $change @('type','text')
    if ($change.type -cnotin @('added','changed','fixed','security')) { Stop-Notes 'SCHEMA' }
    Assert-NotesText $change.text 400
  }
}
function Get-NotesVersion([string]$Value) {
  if ($Value -cnotmatch '^v(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$') { Stop-Notes 'VERSION' }
  return [version]::new([int]$Matches[1], [int]$Matches[2], [int]$Matches[3])
}
function Get-NextNotesVersion([string]$Base, [string]$ReleaseType) {
  $version = Get-NotesVersion $Base
  $major=$version.Major; $minor=$version.Minor; $patch=$version.Build
  switch -CaseSensitive ($ReleaseType) {
    'patch' { $patch++ }
    'minor' { $minor++; $patch=0 }
    'major' { $major++; $minor=0; $patch=0 }
    default { Stop-Notes 'TYPE' }
  }
  $result="v$major.$minor.$patch"
  $null=Get-NotesVersion $result
  return $result
}
function Assert-NotesTimestamp($Value) {
  if ($Value -isnot [string] -or $Value -cnotmatch '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,7})?Z$') { Stop-Notes 'TIMESTAMP' }
  try { $null=[DateTimeOffset]::Parse($Value,[Globalization.CultureInfo]::InvariantCulture) } catch { Stop-Notes 'TIMESTAMP' }
}
function Assert-NotesPath([string]$Path, [switch]$Directory, [switch]$Optional, [long]$MaximumBytes=1MB) {
  if (-not [IO.Path]::IsPathFullyQualified($Path)) { Stop-Notes 'PATH' }
  $full=[IO.Path]::GetFullPath($Path)
  if ($full.StartsWith('\\') -or $full -match '(^|[\\/])\.\.?([\\/]|$)' -or ($IsWindows -and $full.Substring(2).Contains(':'))) { Stop-Notes 'PATH' }
  $cursor=$full
  while ($cursor) {
    if (Test-Path -LiteralPath $cursor) {
      $item=Get-Item -LiteralPath $cursor -Force -ErrorAction Stop
      if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { Stop-Notes 'REPARSE' }
    }
    $parent=[IO.Path]::GetDirectoryName($cursor)
    if ($parent -eq $cursor) { break }; $cursor=$parent
  }
  if (-not (Test-Path -LiteralPath $full)) { if ($Optional) { return }; Stop-Notes 'MISSING_FILE' }
  $item=Get-Item -LiteralPath $full -Force -ErrorAction Stop
  if ($Directory) { if (-not $item.PSIsContainer) { Stop-Notes 'PATH' } }
  elseif ($item.PSIsContainer -or $item.Length -gt $MaximumBytes) { Stop-Notes 'FILE_SIZE' }
}
function Read-NotesJson([string]$Path, [switch]$Optional, [long]$MaximumBytes=1MB) {
  Assert-NotesPath $Path -Optional:$Optional -MaximumBytes $MaximumBytes
  if (-not (Test-Path -LiteralPath $Path)) { return $null }
  try {
    $params=@{AsHashtable=$true;ErrorAction='Stop'}
    if ((Get-Command ConvertFrom-Json).Parameters.ContainsKey('DateKind')) { $params.DateKind='String' }
    $value=[IO.File]::ReadAllText($Path)|ConvertFrom-Json @params
    return Convert-NotesDates $value
  } catch { Stop-Notes 'JSON' }
}
function Convert-NotesDates($Value) {
  # PowerShell before 7.5 automatically converts ISO strings to DateTime.
  if ($Value -is [datetime]) { return $Value.ToUniversalTime().ToString('o') }
  if ($Value -is [System.Collections.IDictionary]) {
    foreach ($key in @($Value.Keys)) { $Value[$key]=Convert-NotesDates $Value[$key] }
  } elseif ($Value -is [array]) {
    $items=@(foreach ($item in $Value) { Convert-NotesDates $item })
    return ,$items
  }
  return $Value
}
function Write-NotesJson([string]$Path, $Value, [long]$MaximumBytes=1MB) {
  Assert-NotesPath $Path -Optional -MaximumBytes $MaximumBytes
  Assert-NotesPath ([IO.Path]::GetDirectoryName($Path)) -Directory
  $json=$Value|ConvertTo-Json -Depth 12 -Compress
  if ([Text.Encoding]::UTF8.GetByteCount($json) -gt $MaximumBytes) { Stop-Notes 'FILE_SIZE' }
  $temp=$Path+'.'+[Guid]::NewGuid().ToString('N')+'.tmp'
  try {
    [IO.File]::WriteAllText($temp,$json,[Text.UTF8Encoding]::new($false))
    Assert-NotesPath $Path -Optional -MaximumBytes $MaximumBytes
    # A new snapshot inherits its existing events directory ACL. When replacing
    # a file, preserve that file's access ACL instead of widening reader access.
    if ($IsWindows -and (Test-Path -LiteralPath $Path)) {
      $acl=Get-Acl -LiteralPath $Path -ErrorAction Stop
      Set-Acl -LiteralPath $temp -AclObject $acl -ErrorAction Stop
    }
    [IO.File]::Move($temp,$Path,$true)
  } finally { if (Test-Path -LiteralPath $temp) { [IO.File]::Delete($temp) } }
}
function Get-NotesSource([string]$Checkout, [string]$Commit) {
  Assert-NotesPath $Checkout -Directory
  $head=& git -C $Checkout rev-parse HEAD 2>$null
  if ($LASTEXITCODE -ne 0 -or $head -cne $Commit) { Stop-Notes 'CHECKOUT' }
  $path=Join-Path $Checkout 'web/content/releases.json'
  $source=Read-NotesJson $path
  $tracked=& git -C $Checkout ls-files --error-unmatch -- web/content/releases.json 2>$null
  if ($LASTEXITCODE -ne 0 -or $tracked -cne 'web/content/releases.json') { Stop-Notes 'SOURCE_UNTRACKED' }
  & git -C $Checkout diff --quiet HEAD -- web/content/releases.json 2>$null
  if ($LASTEXITCODE -ne 0) { Stop-Notes 'SOURCE_CHANGED' }
  Assert-NotesKeys $source @('schemaVersion','releases')
  Assert-NotesSchemaVersion $source.schemaVersion
  if ($source.releases -isnot [array] -or $source.releases.Count -lt 1 -or $source.releases.Count -gt 500) { Stop-Notes 'SCHEMA' }
  $ids=[Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal); $previous='9999-12-31'
  foreach ($entry in $source.releases) {
    Assert-NotesKeys $entry @('id','date','title','summary','changes')
    if ($entry.id -isnot [string] -or $entry.id.Length -gt 64 -or $entry.id -cnotmatch '^[a-z0-9]+(?:-[a-z0-9]+)*$' -or -not $ids.Add($entry.id)) { Stop-Notes 'SOURCE_ID' }
    if ($entry.date -isnot [string] -or $entry.date -cnotmatch '^\d{4}-\d{2}-\d{2}$') { Stop-Notes 'DATE' }
    try { $null=[datetime]::ParseExact($entry.date,'yyyy-MM-dd',[Globalization.CultureInfo]::InvariantCulture) } catch { Stop-Notes 'DATE' }
    if ([string]::CompareOrdinal($entry.date,$previous) -gt 0) { Stop-Notes 'DATE_ORDER' }; $previous=$entry.date
    Assert-NotesText $entry.title 100; Assert-NotesText $entry.summary 400; Assert-NotesChanges $entry.changes
  }
  $latest=$source.releases[0]
  # Stable digest of the public summary, independent of JSON whitespace/date.
  $notes=[ordered]@{id=$latest.id;date=$latest.date;title=$latest.title;summary=$latest.summary;changes=@($latest.changes|ForEach-Object{[ordered]@{type=$_.type;text=$_.text}})}
  $digest=Get-NotesDigest $latest.id $latest.title $latest.summary $latest.changes
  return @{notes=$notes;digest=$digest}
}
function Get-NotesDigest([string]$SourceId,[string]$Title,[string]$Summary,$Changes) {
  $value=[ordered]@{sourceId=$SourceId;title=$Title;summary=$Summary;changes=@($Changes|ForEach-Object{[ordered]@{type=$_.type;text=$_.text}})}
  $bytes=[Text.Encoding]::UTF8.GetBytes(($value|ConvertTo-Json -Depth 8 -Compress))
  $hasher=[Security.Cryptography.SHA256]::Create()
  try { $hash=$hasher.ComputeHash($bytes) } finally { $hasher.Dispose() }
  return ([BitConverter]::ToString($hash)).Replace('-','').ToLowerInvariant()
}
function Get-NotesDockerEvidence {
  $format='{"image":{{json .Image}},"revision":{{json (index .Config.Labels "org.opencontainers.image.revision")}},"project":{{json (index .Config.Labels "com.docker.compose.project")}},"service":{{json (index .Config.Labels "com.docker.compose.service")}},"running":{{json .State.Running}},"health":{{json .State.Health.Status}}}'
  $output=& docker --context desktop-linux inspect --format $format lab-prod-web-1 2>$null
  if ($LASTEXITCODE -ne 0 -or @($output).Count -ne 1 -or $output.Length -gt 4096) { Stop-Notes 'DOCKER' }
  try { return $output|ConvertFrom-Json -AsHashtable -ErrorAction Stop } catch { Stop-Notes 'DOCKER' }
}
function Get-NotesSuccess([string]$RuntimeRoot,[string]$Commit) {
  $last=Read-NotesJson (Join-Path $RuntimeRoot 'delivery/last-success.json')
  if ($last.commit -isnot [string] -or $last.commit -cne $Commit -or $last.imageId -isnot [string] -or $last.imageId -cnotmatch '^sha256:[0-9a-f]{64}$') { Stop-Notes 'SUCCESS_MISMATCH' }
  Assert-NotesTimestamp $last.completedUtc
  $actual=Get-NotesDockerEvidence
  if ($actual.image -cne $last.imageId -or $actual.revision -cne $Commit -or $actual.project -cne 'lab-prod' -or $actual.service -cne 'web' -or $actual.running -isnot [bool] -or -not $actual.running -or $actual.health -cne 'healthy') { Stop-Notes 'RUNTIME_MISMATCH' }
  return $last
}
function Get-LabSuccessfulReleaseEvidence {
  [CmdletBinding()]
  param(
    [Parameter(Mandatory)][string]$RuntimeRoot,
    [Parameter(Mandatory)][string]$Commit
  )
  try {
    if ($Commit -cnotmatch '^[a-f0-9]{40}$') { Stop-Notes 'IDENTITY' }
    Assert-NotesPath $RuntimeRoot -Directory
    $last=Get-NotesSuccess $RuntimeRoot $Commit
    # Project only the evidence needed for coordinator recovery. Do not expose
    # the private success record or create any publication state while reading.
    return [pscustomobject]@{commit=$last.commit;imageId=$last.imageId;completedUtc=$last.completedUtc}
  } catch {
    $code=$_.Exception.Message
    if ($code -cnotmatch '^LAB_RELEASE_NOTES_[A-Z_]+$') { $code='LAB_RELEASE_NOTES_FAILED' }
    throw $code
  }
}
function Get-LabCurrentSuccessfulReleaseEvidence {
  [CmdletBinding()]
  param([Parameter(Mandatory)][string]$RuntimeRoot)
  try {
    Assert-NotesPath $RuntimeRoot -Directory
    $record=Read-NotesJson (Join-Path $RuntimeRoot 'delivery/last-success.json')
    if ($record -isnot [System.Collections.IDictionary]) { Stop-Notes 'SUCCESS_MISMATCH' }
    $commit=$record['commit']
    if ($commit -isnot [string] -or $commit -cnotmatch '^[a-f0-9]{40}$') { Stop-Notes 'SUCCESS_MISMATCH' }
    # Re-read and validate the current durable identity against Docker. A
    # concurrent change fails closed instead of returning a mixed observation.
    $last=Get-NotesSuccess $RuntimeRoot $commit
    return [pscustomobject]@{commit=$last.commit;imageId=$last.imageId;completedUtc=$last.completedUtc}
  } catch {
    $code=$_.Exception.Message
    if ($code -cnotmatch '^LAB_RELEASE_NOTES_[A-Z_]+$') { $code='LAB_RELEASE_NOTES_FAILED' }
    throw $code
  }
}
function Assert-NotesRecord($Record,[string]$Repository) {
  Assert-NotesKeys $Record @('version','commit','releasedAt','sourceId','title','summary','changes','releaseUrl')
  $null=Get-NotesVersion $Record.version
  if ($Record.commit -isnot [string] -or $Record.commit -cnotmatch '^[a-f0-9]{40}$' -or $Record.sourceId -isnot [string] -or $Record.sourceId.Length -gt 64 -or $Record.sourceId -cnotmatch '^[a-z0-9]+(?:-[a-z0-9]+)*$' -or $Record.releaseUrl -isnot [string] -or $Record.releaseUrl -cne "https://github.com/$Repository/releases/tag/$($Record.version)") { Stop-Notes 'SCHEMA' }
  Assert-NotesTimestamp $Record.releasedAt
  Assert-NotesText $Record.title 100; Assert-NotesText $Record.summary 400; Assert-NotesChanges $Record.changes
}
function Read-NotesFeed([string]$Path,[string]$Repository) {
  $feed=Read-NotesJson $Path -Optional -MaximumBytes 256KB
  if ($null -eq $feed) { return @{schemaVersion=1;repository=$Repository;releases=@()} }
  Assert-NotesKeys $feed @('schemaVersion','repository','releases')
  Assert-NotesSchemaVersion $feed.schemaVersion
  if ($feed.repository -isnot [string] -or $feed.repository -cne $Repository -or $feed.releases -isnot [array] -or $feed.releases.Count -gt 20) { Stop-Notes 'FEED' }
  $commits=[Collections.Generic.HashSet[string]]::new(); $versions=[Collections.Generic.HashSet[string]]::new()
  foreach ($record in $feed.releases) {
    Assert-NotesRecord $record $Repository
    if (-not $commits.Add($record.commit) -or -not $versions.Add($record.version)) { Stop-Notes 'FEED_DUPLICATE' }
  }
  return $feed
}
function New-NotesFeed([string]$Repository,$Entries) {
  $feed=@{schemaVersion=1;repository=$Repository;releases=@($Entries|Select-Object -First 20)}
  while ([Text.Encoding]::UTF8.GetByteCount(($feed|ConvertTo-Json -Depth 12 -Compress)) -gt 256KB) {
    if ($feed.releases.Count -le 1) { Stop-Notes 'FEED_SIZE' }
    $feed.releases=@($feed.releases|Select-Object -First ($feed.releases.Count-1))
  }
  return $feed
}
function Invoke-NotesApi($Headers,[string]$Repository,[string]$Path,[string]$Method='GET',$Body,[switch]$AllowNotFound) {
  try { return Invoke-LabRepoApi -Headers $Headers -Repository $Repository -Path $Path -Method $Method -Body $Body -ErrorAction Stop }
  catch {
    $status=$null
    if ($_.Exception.PSObject.Properties['Response'] -and $_.Exception.Response) { $status=[int]$_.Exception.Response.StatusCode }
    if ($AllowNotFound -and $status -eq 404) { return $null }
    Stop-Notes 'API_FAILED'
  }
}
function Get-NotesPages($Headers,[string]$Repository,[string]$Collection) {
  $all=[Collections.Generic.List[object]]::new()
  for ($page=1;$page -le 10;$page++) {
    # Invoke-RestMethod writes JSON arrays as a single pipeline object. Capture
    # first, then normalize; @(<command>) would box even an empty [] as one item.
    $response=Invoke-NotesApi $Headers $Repository "/$($Collection)?per_page=100&page=$page"
    $batch=@()
    if ($null -ne $response) { $batch=@($response) }
    if ($batch.Count -gt 100) { Stop-Notes 'API_SHAPE' }
    foreach ($entry in $batch) { $all.Add($entry) }
    if ($batch.Count -lt 100) { return ,$all.ToArray() }
  }
  Stop-Notes 'API_PAGE_LIMIT'
}
function ConvertTo-NotesMarkdown([string]$Text) {
  $escaped=$Text.Replace('&','&amp;').Replace('<','&lt;').Replace('>','&gt;')
  return [regex]::Replace($escaped,'[\\`*_{}\[\]()#+.!|~\-]','\$0')
}
function Get-NotesBody($Intent) {
  $r=$Intent.record
  $lines=[Collections.Generic.List[string]]::new()
  $lines.Add((ConvertTo-NotesMarkdown $r.summary)); $lines.Add('')
  $labels=@{added='추가';changed='개선';fixed='수정';security='보안'}
  foreach ($change in $r.changes) { $lines.Add("- **$($labels[$change.type])**: $(ConvertTo-NotesMarkdown $change.text)") }
  $lines.Add(''); $lines.Add("<!-- lab-release-notes:v1 commit=$($r.commit) type=$($Intent.releaseType) source=$($Intent.sourceDigest) -->")
  return ($lines -join "`n")
}
function Assert-NotesIntent($Intent,[string]$Repository) {
  Assert-NotesKeys $Intent @('schemaVersion','repository','commit','releaseType','sourceDigest','phase','record')
  Assert-NotesSchemaVersion $Intent.schemaVersion
  if ($Intent.repository -isnot [string] -or $Intent.repository -cne $Repository -or $Intent.commit -isnot [string] -or $Intent.commit -cnotmatch '^[a-f0-9]{40}$' -or $Intent.releaseType -cnotin @('patch','minor','major') -or $Intent.sourceDigest -isnot [string] -or $Intent.sourceDigest -cnotmatch '^[a-f0-9]{64}$' -or $Intent.phase -cnotin @('prepared','published')) { Stop-Notes 'INTENT' }
  Assert-NotesRecord $Intent.record $Repository
  $r=$Intent.record
  if ($r.commit -cne $Intent.commit -or (Get-NotesDigest $r.sourceId $r.title $r.summary $r.changes) -cne $Intent.sourceDigest) { Stop-Notes 'INTENT' }
}

function Publish-LabReleaseNotes {
  [CmdletBinding()]
  param(
    [Parameter(Mandatory)][string]$Repository,
    [Parameter(Mandatory)][string]$Checkout,
    [Parameter(Mandatory)][string]$Commit,
    [Parameter(Mandatory)][ValidateSet('patch','minor','major')][string]$ReleaseType,
    [Parameter(Mandatory)][hashtable]$Headers,
    [Parameter(Mandatory)][string]$RuntimeRoot
  )
  $lock=$null
  try {
    if ($Repository -cne 'juhyunk0820/lab' -or $Commit -cnotmatch '^[a-f0-9]{40}$' -or $ReleaseType -cnotin @('patch','minor','major')) { Stop-Notes 'IDENTITY' }
    Assert-NotesPath $RuntimeRoot -Directory
    foreach ($name in @('delivery','events')) {
      $path=Join-Path $RuntimeRoot $name; Assert-NotesPath $path -Directory
    }
    $lockPath=Join-Path $RuntimeRoot 'delivery/release-notes.lock'; Assert-NotesPath $lockPath -Optional
    try { $lock=[IO.File]::Open($lockPath,'OpenOrCreate','ReadWrite','None') } catch { Stop-Notes 'BUSY' }
    $success=Get-NotesSuccess $RuntimeRoot $Commit
    $intentPath=Join-Path $RuntimeRoot 'delivery/release-notes-intent.json'
    $feedPath=Join-Path $RuntimeRoot 'events/lab-releases.json'
    $feed=Read-NotesFeed $feedPath $Repository
    $intent=Read-NotesJson $intentPath -Optional
    if ($intent) { Assert-NotesIntent $intent $Repository }
    if ($intent -and $intent.commit -ceq $Commit) {
      if ($intent.releaseType -cne $ReleaseType) { Stop-Notes 'INTENT_MISMATCH' }
    } else {
      if ($intent -and $intent.phase -cne 'published') { Stop-Notes 'PENDING_COMMIT' }
      $source=Get-NotesSource $Checkout $Commit
      $tags=Get-NotesPages $Headers $Repository 'tags'
      $base=[version]'0.1.0'; $matched=@(); $seen=[Collections.Generic.HashSet[string]]::new()
      foreach ($tag in $tags) {
        if ($tag.name -cnotmatch '^v[0-9]+\.[0-9]+\.[0-9]+$') { continue }
        $v=Get-NotesVersion $tag.name
        if ($tag.commit.sha -cnotmatch '^[a-f0-9]{40}$' -or -not $seen.Add($tag.name)) { Stop-Notes 'API_SHAPE' }
        if ($v -gt $base) { $base=$v }
        if ($tag.commit.sha -ceq $Commit -and $v -gt [version]'0.1.0') { $matched+=,$tag }
      }
      if ($matched.Count -gt 1) { Stop-Notes 'DUPLICATE_COMMIT' }
      $version=if ($matched.Count) { $matched[0].name } else { Get-NextNotesVersion ('v'+$base.ToString()) $ReleaseType }
      $record=[ordered]@{version=$version;commit=$Commit;releasedAt=$success.completedUtc;sourceId=$source.notes.id;title=$source.notes.title;summary=$source.notes.summary;changes=$source.notes.changes;releaseUrl="https://github.com/$Repository/releases/tag/$version"}
      $intent=@{schemaVersion=1;repository=$Repository;commit=$Commit;releaseType=$ReleaseType;sourceDigest=$source.digest;phase='prepared';record=$record}
      if ($matched.Count) {
        $prior=Invoke-NotesApi $Headers $Repository "/releases/tags/$version" -AllowNotFound
        if (-not $prior -or $prior.body -cne (Get-NotesBody $intent)) { Stop-Notes 'ORPHAN_TAG' }
      }
      # Freeze version, type and reviewed notes before the first remote mutation.
      Write-NotesJson $intentPath $intent
    }
    $version=$intent.record.version
    $ref=Invoke-NotesApi $Headers $Repository "/git/ref/tags/$version" -AllowNotFound
    if (-not $ref) {
      $null=Invoke-NotesApi $Headers $Repository '/git/refs' 'POST' @{ref="refs/tags/$version";sha=$Commit}
      $ref=Invoke-NotesApi $Headers $Repository "/git/ref/tags/$version"
    }
    if ($ref.ref -cne "refs/tags/$version" -or $ref.object.type -cne 'commit' -or $ref.object.sha -cne $Commit) { Stop-Notes 'TAG_CONFLICT' }
    $body=Get-NotesBody $intent
    $release=Invoke-NotesApi $Headers $Repository "/releases/tags/$version" -AllowNotFound
    if (-not $release) {
      $null=Invoke-NotesApi $Headers $Repository '/releases' 'POST' @{tag_name=$version;target_commitish=$Commit;name="$version · $($intent.record.title)";body=$body;draft=$false;prerelease=$false;generate_release_notes=$false;make_latest='true'}
      $release=Invoke-NotesApi $Headers $Repository "/releases/tags/$version"
    }
    if ($release.tag_name -cne $version -or $release.name -cne "$version · $($intent.record.title)" -or $release.draft -isnot [bool] -or $release.draft -or $release.prerelease -isnot [bool] -or $release.prerelease -or $release.body -cne $body -or $release.html_url -cne $intent.record.releaseUrl) { Stop-Notes 'RELEASE_CONFLICT' }
    # Publication can take time; never replace the public feed if runtime changed.
    $null=Get-NotesSuccess $RuntimeRoot $Commit
    $entries=@($intent.record)+@($feed.releases|Where-Object{$_.commit -cne $Commit})
    if (@($feed.releases|Where-Object{$_.version -ceq $version -and $_.commit -cne $Commit}).Count) { Stop-Notes 'FEED_CONFLICT' }
    Write-NotesJson $feedPath (New-NotesFeed $Repository $entries) -MaximumBytes 256KB
    $intent.phase='published'; Write-NotesJson $intentPath $intent
    return [pscustomobject]@{outcome='published';version=$version;commit=$Commit;releaseType=$intent.releaseType;releaseUrl=$intent.record.releaseUrl}
  } catch {
    $code=$_.Exception.Message
    if ($code -cnotmatch '^LAB_RELEASE_NOTES_[A-Z_]+$') { $code='LAB_RELEASE_NOTES_FAILED' }
    throw $code
  } finally { if ($lock) { $lock.Dispose() } }
}
Export-ModuleMember -Function Publish-LabReleaseNotes,Get-LabSuccessfulReleaseEvidence,Get-LabCurrentSuccessfulReleaseEvidence
