#requires -Version 7.0
[CmdletBinding()]
param([switch]$Watch, [switch]$CheckOnly, [switch]$RetryFailed)
$ErrorActionPreference = 'Stop'
if ($Watch -and ($CheckOnly -or $RetryFailed)) { throw 'Use -CheckOnly or -RetryFailed in a single interactive cycle.' }
Import-Module (Join-Path $PSScriptRoot 'GitHub.psm1') -Force
$repo = 'juhyunk0820/lab'
$url = "https://github.com/$repo.git"
$base = Join-Path $env:USERPROFILE '.lab-server/delivery'
$checkout = Join-Path $base 'checkout'
$statePath = Join-Path $base 'release.json'
[IO.Directory]::CreateDirectory($base) | Out-Null

function Save-Record($value, $path) {
    $temp = $path + '.' + [guid]::NewGuid().ToString('N')
    [IO.File]::WriteAllText($temp, ($value | ConvertTo-Json -Depth 5))
    [IO.File]::Move($temp, $path, $true)
}

function Find-TestedPush($headers, $branch, $sha) {
    if ($sha -cnotmatch '^[a-f0-9]{40}$') { throw 'Invalid Git revision.' }
    $runs = Invoke-LabRepoApi $headers "/actions/workflows/lab-ci.yml/runs?branch=$branch&event=push&head_sha=$sha&per_page=10"
    $tested = $runs.workflow_runs | Where-Object {
        $_.repository.full_name -ceq $repo -and $_.head_repository.full_name -ceq $repo -and
        $_.head_branch -ceq $branch -and $_.head_sha -ceq $sha -and $_.event -ceq 'push' -and
        $_.path -ceq '.github/workflows/lab-ci.yml'
    } | Sort-Object id -Descending | Select-Object -First 1
    if ($tested.status -eq 'completed' -and $tested.conclusion -eq 'success') { return $tested }
}

function Run-Git {
    $output = & git @args
    if ($LASTEXITCODE -ne 0) { throw 'Release checkout operation failed.' }
    return $output
}

function Sync-Checkout($sha) {
    if (-not (Test-Path -LiteralPath $checkout)) {
        Run-Git clone --no-checkout --single-branch --branch main -- $url $checkout | Out-Null
    } elseif ((Run-Git -C $checkout remote get-url origin) -cne $url) { throw 'Unexpected release checkout origin.' }
    # A new --no-checkout clone has an empty index. Do not reset operator changes in an existing checkout.
    if ((Run-Git -C $checkout ls-files) -and (Run-Git -C $checkout status --porcelain)) { throw 'Release checkout has local changes.' }
    Run-Git -C $checkout fetch --quiet --no-tags origin refs/heads/main | Out-Null
    if ((Run-Git -C $checkout rev-parse FETCH_HEAD) -cne $sha) { throw 'Newer main commit arrived. Retry next cycle.' }
    Run-Git -C $checkout -c advice.detachedHead=false checkout --quiet --detach $sha | Out-Null
}

function Write-DeploymentStatus($headers, $id, $status, $runId) {
    Invoke-LabRepoApi $headers "/deployments/$id/statuses" POST @{
        state=$status; environment='lab-desktop'; log_url="https://github.com/$repo/actions/runs/$runId"
        description="Lab desktop web delivery: $status"
    } | Out-Null
}

function Invoke-Cycle {
    $headers=Get-LabApiHeaders
    $main=Invoke-LabRepoApi $headers '/commits/main'
    $sha=$main.sha
    $state=if(Test-Path -LiteralPath $statePath){Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json}
    if ($state.pendingStatus -and -not $CheckOnly) {
        Write-DeploymentStatus $headers $state.deployment $state.pendingStatus $state.run
        $state.pendingStatus=''; Save-Record $state $statePath
    }
    if ($state.commit -ceq $sha -and $state.status -eq 'success') { return "Current $sha" }
    $run=Find-TestedPush $headers 'main' $sha
    if (-not $run) { return "Awaiting successful main CI $sha" }
    if ($state.commit -ceq $sha -and $state.status -eq 'failure' -and $state.attempt -eq $run.run_attempt -and -not $RetryFailed) {
        return "Failed deployment requires review $sha"
    }
    $prs=(Invoke-LabRepoApi $headers "/commits/$sha/pulls") | Where-Object {
        $_.merged_at -and $_.base.ref -ceq 'main' -and $_.head.ref -ceq 'develop' -and
        $_.head.repo.full_name -ceq $repo -and $_.merge_commit_sha -ceq $sha
    }
    $from=($prs | Select-Object -First 1).head.sha
    if (-not $from) {
        # Also accept fast-forward and two-parent local merges of a tested develop revision.
        $from=if ($main.parents.Count -eq 2) { $main.parents[1].sha } else { $sha }
        $comparison=Invoke-LabRepoApi $headers "/compare/$from...develop"
        if ($comparison.status -notin @('ahead','identical')) { return "Not integrated from develop $sha" }
    }
    if (-not (Find-TestedPush $headers 'develop' $from)) { return "Awaiting successful develop CI $from" }
    $list=Invoke-LabRepoApi $headers "/actions/runs/$($run.id)/artifacts?per_page=100"
    $matching=@($list.artifacts | Where-Object { $_.name -ceq "lab-web-$sha" -and -not $_.expired -and $_.workflow_run.id -eq $run.id -and $_.workflow_run.head_sha -ceq $sha })
    if ($matching.Count -ne 1) { throw 'Expected exactly one unexpired image artifact from the successful main run.' }
    if ($CheckOnly) { return "Eligible $sha from develop $from / run $($run.id)" }
    Sync-Checkout $sha
    $incoming=Join-Path $base ('incoming-' + [guid]::NewGuid().ToString('N'))
    [IO.Directory]::CreateDirectory($incoming) | Out-Null
    try {
        Save-LabArtifact $headers $matching[0] $incoming
        $deployment=Invoke-LabRepoApi $headers '/deployments' POST @{
            ref=$sha; environment='lab-desktop'; description='Validated Lab web image'; auto_merge=$false
            required_contexts=@(); production_environment=$true; transient_environment=$false
        }
        $record=[ordered]@{commit=$sha;develop=$from;run=$run.id;attempt=$run.run_attempt;deployment=$deployment.id;status='in_progress';pendingStatus='';time=[DateTimeOffset]::UtcNow.ToString('o')}
        Save-Record $record $statePath
        Write-DeploymentStatus $headers $deployment.id 'in_progress' $run.id
        try {
            $currentHead = {
                if ((Invoke-LabRepoApi $headers '/commits/main').sha -cne $sha) { throw 'main moved before promotion.' }
            }.GetNewClosure()
            & (Join-Path $checkout 'ops/delivery/Promote-Lab.ps1') -ArtifactDirectory $incoming -Commit $sha -BeforeCutover $currentHead | Out-Host
            $record.status='success'
        } catch {
            $record.status='failure'
            $record.error=($_.Exception.Message -replace 'https?://\S+','[URL]') -replace '[\r\n]',' '
        }
        $record.time=[DateTimeOffset]::UtcNow.ToString('o')
        $record.pendingStatus=$record.status; Save-Record $record $statePath
        Write-DeploymentStatus $headers $deployment.id $record.status $run.id
        $record.pendingStatus=''; Save-Record $record $statePath
        if ($record.status -eq 'failure') { throw "Deployment failed: $($record.error)" }
        return "Deployed $sha"
    } finally {
        foreach ($name in 'manifest.json','lab-web.tar.gz','artifact.zip') { [IO.File]::Delete((Join-Path $incoming $name)) }
        if (-not [IO.Directory]::EnumerateFileSystemEntries($incoming).GetEnumerator().MoveNext()) { [IO.Directory]::Delete($incoming) }
    }
}

do {
    $lock=$null
    try {
        try { $lock=[IO.File]::Open((Join-Path $base 'poll.lock'),'OpenOrCreate','ReadWrite','None') } catch [IO.IOException] {}
        if ($lock) {
            $message=Invoke-Cycle
            if (-not $CheckOnly) { Save-Record @{utc=[DateTimeOffset]::UtcNow.ToString('o');status=$message} (Join-Path $base 'poll.json') }
            if (-not $Watch) { Write-Output $message }
        } elseif (-not $Watch) { throw 'Another delivery cycle is in progress.' }
    } catch {
        if (-not $Watch) { throw }
        Save-Record @{utc=[DateTimeOffset]::UtcNow.ToString('o');status='Delivery check failed';detail=($_.Exception.Message -replace 'https?://\S+','[URL]')} (Join-Path $base 'poll.json')
    } finally { if ($lock) { $lock.Dispose() } }
    if ($Watch) { Start-Sleep -Seconds 60 }
} while ($Watch)
