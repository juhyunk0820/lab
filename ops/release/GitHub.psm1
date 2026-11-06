#requires -Version 7.0
function Assert-DeliveryRepository {
    param([string]$Repository)
    if ($Repository -cnotmatch '^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$') { throw 'Invalid GitHub repository identity.' }
}

function Get-LabApiHeaders {
    param([string]$Repository = 'juhyunk0820/lab')
    Assert-DeliveryRepository $Repository
    $env:GCM_INTERACTIVE = 'never'
    $env:GIT_TERMINAL_PROMPT = '0'
    $query = "protocol=https`nhost=github.com`npath=$Repository.git`n"
    $record = ConvertFrom-StringData (($query | git credential fill) -join "`n")
    if ($LASTEXITCODE -ne 0 -or -not $record.password) { throw 'GitHub repository authentication unavailable.' }
    return @{ Authorization = 'Bearer ' + $record.password; Accept = 'application/vnd.github+json'; 'User-Agent' = 'Lab-desktop-delivery' }
}

function Invoke-LabRepoApi {
    param([hashtable]$Headers, [string]$Path, [ValidateSet('GET','POST','PUT')][string]$Method='GET', $Body,
      [string]$Repository = 'juhyunk0820/lab')
    Assert-DeliveryRepository $Repository
    $repoApi = "https://api.github.com/repos/$Repository"
    if ($Path -notmatch '^/[a-zA-Z0-9_./?=&%-]+$' -or $Path -match '(^|/)\.\.(/|$)') { throw 'Invalid repository API path.' }
    $params = @{ Uri = $repoApi + $Path; Headers = $Headers; Method = $Method; TimeoutSec = 30; MaximumRedirection = 0 }
    if ($null -ne $Body) { $params.Body = $Body | ConvertTo-Json -Depth 7 -Compress; $params.ContentType = 'application/json' }
    Invoke-RestMethod @params
}

function Save-LabArtifact {
    param([hashtable]$Headers, $Artifact, [string]$OutDir,
      [string]$Repository = 'juhyunk0820/lab', [switch]$Plan)
    Assert-DeliveryRepository $Repository
    $repoApi = "https://api.github.com/repos/$Repository"
    if ($Artifact.id -notmatch '^[0-9]+$' -or $Artifact.digest -notmatch '^sha256:[0-9a-f]{64}$' -or
        $Artifact.size_in_bytes -gt 1GB -or $Artifact.expired) { throw 'Expired or invalid GitHub artifact.' }
    $handler = [Net.Http.HttpClientHandler]::new()
    $handler.AllowAutoRedirect = $false
    $api = [Net.Http.HttpClient]::new($handler)
    try {
        foreach ($h in $Headers.GetEnumerator()) { $null=$api.DefaultRequestHeaders.TryAddWithoutValidation($h.Key,$h.Value) }
        $reply=$api.GetAsync("$repoApi/actions/artifacts/$($Artifact.id)/zip").GetAwaiter().GetResult()
        $url=$reply.Headers.Location
        if ([int]$reply.StatusCode -ne 302 -or -not $url.IsAbsoluteUri -or $url.Scheme -ne 'https' -or
            $url.Host -notmatch '\.(blob\.core\.windows\.net|githubusercontent\.com|github\.com)$') {
            throw 'Expected an HTTPS GitHub artifact storage redirect.'
        }
    } finally { if ($reply) { $reply.Dispose() }; $api.Dispose() }
    $zip=Join-Path $OutDir 'artifact.zip'
    # Use a separate request. The short-lived signed URL never receives the GitHub authorization header.
    try { Invoke-WebRequest -Uri $url -OutFile $zip -TimeoutSec 300 -MaximumRedirection 0 -ErrorAction Stop }
    catch { throw 'Artifact download did not complete.' }
    if ((Get-Item -LiteralPath $zip).Length -ne $Artifact.size_in_bytes -or
        ('sha256:' + (Get-FileHash -LiteralPath $zip).Hash.ToLowerInvariant()) -cne $Artifact.digest) {
        throw 'GitHub artifact archive checksum mismatch.'
    }
    $bundle=[IO.Compression.ZipFile]::OpenRead($zip)
    try {
        $expected = if ($Plan) { @('plan.json') } else { @('manifest.json','lab-web.tar.gz') }
        if ($bundle.Entries.Count -ne $expected.Count) { throw 'Unexpected archive contents.' }
        foreach ($name in $expected) {
            $entry=$bundle.GetEntry($name)
            $limit=if($name -in @('manifest.json','plan.json')){64KB}else{1GB}
            if (-not $entry -or $entry.Length -le 0 -or $entry.Length -gt $limit) { throw "Missing or oversized $name." }
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry,(Join-Path $OutDir $name),$false)
        }
    } finally { $bundle.Dispose() }
    # The host promotion accepts only the verified manifest and compressed image.
    [IO.File]::Delete($zip)
}
Export-ModuleMember -Function Get-LabApiHeaders,Invoke-LabRepoApi,Save-LabArtifact
