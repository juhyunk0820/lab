[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][ValidateSet('dev','prod')][string]$Environment,
    [switch]$PublicPreview,
    [switch]$Build
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
function Invoke-CheckedDocker {
    & docker @args
    if ($LASTEXITCODE -ne 0) { throw "Docker failed (exit $LASTEXITCODE)." }
}
$project = "lab-$Environment"
$dbEnv = Join-Path $env:USERPROFILE ".lab-server\database\$project\compose.db.env"
if (-not (Test-Path -LiteralPath $dbEnv -PathType Leaf)) { throw "Initialize $project first as described in docs/database.md." }
$base = if ($Environment -eq 'prod') { 'compose.yaml' } else { 'compose.dev.yaml' }
$stack = @('compose', '--env-file', $dbEnv, '-p', $project, '-f', $base, '-f', 'compose.db.yaml', '-f', 'compose.db-web.yaml')
if ($Environment -eq 'prod') {
    $runtime = Join-Path $env:USERPROFILE '.lab-server\lab-prod'
    $env:LAB_EVENTS_DIR = Join-Path $runtime 'events'
    [IO.Directory]::CreateDirectory($env:LAB_EVENTS_DIR) | Out-Null
    $stack += @('-f','compose.logs.yaml')
    $env:LAB_OWNER_FILE = Join-Path $runtime 'owner.json'
    if (Test-Path -LiteralPath $env:LAB_OWNER_FILE -PathType Leaf) { $stack += @('-f','compose.owner.yaml') }
    if ($PublicPreview) {
        $source = Join-Path $PSScriptRoot 'public-preview.conf'
        $hash = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash.Substring(0,12)
        $env:LAB_PUBLIC_PROXY_CONFIG = Join-Path $runtime "preview-$hash.conf"
        Copy-Item -LiteralPath $source -Destination $env:LAB_PUBLIC_PROXY_CONFIG -Force
        $stack += @('-f','compose.preview.yaml')
    }
} elseif ($PublicPreview) { throw 'Only the production image may be previewed externally.' }

if ($Build) {
    if ($Environment -eq 'prod' -and $env:LAB_IMAGE -and $env:LAB_IMAGE -ne 'lab-web:local') {
        throw 'Unset LAB_IMAGE before building, or omit -Build to deploy the selected image.'
    }
    if ($Environment -eq 'prod') { Invoke-CheckedDocker build --tag lab-web:local ./web }
    else { Invoke-CheckedDocker @stack build web }
}
Invoke-CheckedDocker @stack up -d --wait db
Invoke-CheckedDocker @stack exec -T --user postgres db sh /opt/lab-db/apply.sh
Invoke-CheckedDocker @stack up -d --no-deps --wait web
if ($PublicPreview) {
    Invoke-CheckedDocker @stack up -d --no-deps public-gateway
    Invoke-CheckedDocker @stack exec -T public-gateway nginx -t
    # The gateway image has BusyBox wget. Check both the success and denied paths
    # before attaching an external tunnel.
    Invoke-CheckedDocker @stack exec -T public-gateway wget -qO /dev/null http://127.0.0.1:8080/projects
    foreach ($path in @('/admin','/admin/logs','/login','/health/live','/health/ready','/api')) {
        $address = 'http://127.0.0.1:8080' + $path
        $result = & docker @stack exec -T public-gateway sh -c 'wget -S -O /dev/null $0 2>&1 || true' $address | Out-String
        if ($result -notmatch 'HTTP/1\.[01] 404') { throw "Public gateway did not deny $path" }
    }
    Invoke-CheckedDocker @stack up -d --no-deps preview-tunnel
}
