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
    # A normal start must preserve the deployed immutable image and explicit
    # owner origins. Do not silently revert an existing public login to defaults.
    $existingIds = @(docker --context desktop-linux ps -aq --no-trunc --filter 'label=com.docker.compose.project=lab-prod' --filter 'label=com.docker.compose.service=web')
    if ($LASTEXITCODE -ne 0 -or $existingIds.Count -gt 1) { throw 'Cannot identify the existing production web.' }
    if ($existingIds.Count -eq 1) {
        $existingWeb = docker --context desktop-linux inspect $existingIds[0] | ConvertFrom-Json
        if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect the existing production web.' }
        if (-not $Build -and -not $env:LAB_IMAGE) { $env:LAB_IMAGE = $existingWeb[0].Config.Image }
        if (-not $env:LAB_OWNER_ORIGIN) {
            $originEntry = @($existingWeb[0].Config.Env | Where-Object { $_.StartsWith('LAB_OWNER_ORIGIN=') })
            if ($originEntry.Count -gt 1) { throw 'Ambiguous existing owner origin.' }
            if ($originEntry.Count -eq 1) { $env:LAB_OWNER_ORIGIN = $originEntry[0].Substring('LAB_OWNER_ORIGIN='.Length) }
        }
    }
    $env:LAB_EVENTS_DIR = Join-Path $runtime 'events'
    [IO.Directory]::CreateDirectory($env:LAB_EVENTS_DIR) | Out-Null
    $stack += @('-f','compose.logs.yaml')
    $env:LAB_OWNER_FILE = Join-Path $runtime 'owner.json'
    if (Test-Path -LiteralPath $env:LAB_OWNER_FILE -PathType Leaf) { $stack += @('-f','compose.owner.yaml') }
    if ($PublicPreview) {
        if (-not $env:LAB_PUBLIC_PROXY_CONFIG) {
            $gatewayIds = @(docker --context desktop-linux ps -aq --filter 'label=com.docker.compose.project=lab-prod' --filter 'label=com.docker.compose.service=public-gateway')
            if ($LASTEXITCODE -ne 0 -or $gatewayIds.Count -gt 1) { throw 'Cannot identify the existing public gateway.' }
            if ($gatewayIds.Count -eq 1) {
                $mounts = docker --context desktop-linux inspect --format '{{json .Mounts}}' $gatewayIds[0] | ConvertFrom-Json
                if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect the existing public gateway.' }
                $proxy = @($mounts | Where-Object { $_.Destination -ceq '/etc/nginx/nginx.conf' -and $_.Type -ceq 'bind' -and -not $_.RW })
                if ($proxy.Count -ne 1) { throw 'Existing read-only public proxy configuration missing.' }
                $env:LAB_PUBLIC_PROXY_CONFIG = $proxy[0].Source
            } else {
                $source = Join-Path $PSScriptRoot 'public-preview.conf'
                $hash = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash.Substring(0,12)
                $env:LAB_PUBLIC_PROXY_CONFIG = Join-Path $runtime "preview-$hash.conf"
                if (-not (Test-Path -LiteralPath $env:LAB_PUBLIC_PROXY_CONFIG)) { Copy-Item -LiteralPath $source -Destination $env:LAB_PUBLIC_PROXY_CONFIG }
            }
        }
        $proxyFile = Get-Item -LiteralPath $env:LAB_PUBLIC_PROXY_CONFIG
        $runtimePrefix = [IO.Path]::GetFullPath($runtime) + [IO.Path]::DirectorySeparatorChar
        if ($proxyFile.PSIsContainer -or ($proxyFile.Attributes -band [IO.FileAttributes]::ReparsePoint) -or -not $proxyFile.FullName.StartsWith($runtimePrefix,[StringComparison]::OrdinalIgnoreCase)) { throw 'Public proxy must be a regular file in the registered production runtime.' }
        $stack += @('-f','compose.preview.yaml')
    }
    $catalogActivated = Test-Path -LiteralPath (Join-Path $runtime 'catalog-required')
    if ($existingIds.Count -eq 1 -and $existingWeb[0].Config.Env -contains 'LAB_CATALOG_REQUIRED=1') {
        $catalogActivated = $true
    }
    if ($catalogActivated) {
        if ($Build -or -not $env:LAB_IMAGE) { throw 'The production catalog requires a verified compatible image.' }
        $contract = Invoke-CheckedDocker --context desktop-linux image inspect --format '{{index .Config.Labels "io.lab.catalog.contract"}}' $env:LAB_IMAGE
        if ($contract -cne '1') { throw 'The selected image does not support the active production catalog.' }
        $stack += @('-f','compose.catalog-prod.yaml')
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
