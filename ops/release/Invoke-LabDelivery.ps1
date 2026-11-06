#requires -Version 7.0
[CmdletBinding()]
param([switch]$Watch, [switch]$CheckOnly, [switch]$RetryFailed, [string]$ProfilePath)
$ErrorActionPreference = 'Stop'
if ($Watch -and ($CheckOnly -or $RetryFailed)) { throw 'Use -CheckOnly or -RetryFailed in a single interactive cycle.' }
Import-Module (Join-Path $PSScriptRoot 'GitHub.psm1') -Force
Import-Module (Join-Path $PSScriptRoot 'DeliveryPolicy.psm1') -Force
Import-Module (Join-Path $PSScriptRoot 'ReleaseVersion.psm1') -Force
$notesModule=if(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'LabReleaseNotes.psm1')){Join-Path $PSScriptRoot 'LabReleaseNotes.psm1'}else{Join-Path $PSScriptRoot '../changelog/LabReleaseNotes.psm1'}
Import-Module $notesModule -Force
if (-not $ProfilePath) {
    $ProfilePath=if(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'project.json')){Join-Path $PSScriptRoot 'project.json'}else{Join-Path $PSScriptRoot '../pipeline/projects/lab.json'}
}
$profile=Read-DeliveryProfile $ProfilePath
$repo = $profile.repository
$development=$profile.branches.development
$production=$profile.branches.production
$workflow=$profile.workflow
$environmentName=$profile.id + '-desktop'
# The orchestrator is reusable; host adapters must be explicitly registered.
if ($profile.adapter -cne 'lab-desktop' -or $profile.id -cne 'lab' -or $profile.image -cne 'lab-web' -or $profile.platform -cne 'linux/amd64') { throw 'This host has only the validated lab-desktop adapter registered.' }
$url = "https://github.com/$repo.git"
$stateFolder=if($profile.id -ceq 'lab'){'.lab-server/delivery'}else{'.lab-server/delivery-' + $profile.id}
$base = Join-Path $env:USERPROFILE $stateFolder
$checkout = Join-Path $base 'checkout'
$statePath = Join-Path $base 'release.json'
[IO.Directory]::CreateDirectory($base) | Out-Null

function Save-Record($value, $path) {
    $temp = $path + '.' + [guid]::NewGuid().ToString('N')
    [IO.File]::WriteAllText($temp, ($value | ConvertTo-Json -Depth 5))
    [IO.File]::Move($temp, $path, $true)
}

function Repo-Api {
    param($headers,[string]$path,[string]$method='GET',$body)
    Invoke-LabRepoApi $headers $path $method $body -Repository $repo
}

function Find-TestedPush($headers, $branch, $sha) {
    if ($sha -cnotmatch '^[a-f0-9]{40}$') { throw 'Invalid Git revision.' }
    $runs = Repo-Api $headers "/actions/workflows/$workflow/runs?branch=$branch&event=push&head_sha=$sha&per_page=10"
    $tested = $runs.workflow_runs | Where-Object {
        $_.repository.full_name -ceq $repo -and $_.head_repository.full_name -ceq $repo -and
        $_.head_branch -ceq $branch -and $_.head_sha -ceq $sha -and $_.event -ceq 'push' -and
        $_.path -ceq ('.github/workflows/' + $workflow)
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
        Run-Git clone --no-checkout --single-branch --branch $production -- $url $checkout | Out-Null
    } elseif ((Run-Git -C $checkout remote get-url origin) -cne $url) { throw 'Unexpected release checkout origin.' }
    # A new --no-checkout clone has an empty index. Do not reset operator changes in an existing checkout.
    if ((Run-Git -C $checkout ls-files) -and (Run-Git -C $checkout status --porcelain)) { throw 'Release checkout has local changes.' }
    Run-Git -C $checkout fetch --quiet --no-tags origin ('refs/heads/' + $production) | Out-Null
    if ((Run-Git -C $checkout rev-parse FETCH_HEAD) -cne $sha) { throw 'Newer main commit arrived. Retry next cycle.' }
    Run-Git -C $checkout -c advice.detachedHead=false checkout --quiet --detach $sha | Out-Null
    $sourceProfile=Join-Path $checkout ('ops/pipeline/projects/' + $profile.id + '.json')
    if(-not (Test-Path -LiteralPath $sourceProfile) -or
        (Get-FileHash -LiteralPath $sourceProfile).Hash -cne (Get-FileHash -LiteralPath $ProfilePath).Hash){
        throw 'Repository profile changed; review and reinstall the host registration before deployment.'
    }
    $rulesPath=if(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'documentation-paths.json')){Join-Path $PSScriptRoot 'documentation-paths.json'}else{Join-Path $PSScriptRoot '../pipeline/documentation-paths.json'}
    if((Get-FileHash -LiteralPath (Join-Path $checkout 'ops/pipeline/documentation-paths.json')).Hash -cne (Get-FileHash -LiteralPath $rulesPath).Hash){
        throw 'Documentation policy changed; review and reinstall the host registration.'
    }
}

function Write-DeploymentStatus($headers, $id, $status, $runId) {
    Repo-Api $headers "/deployments/$id/statuses" POST @{
        state=$status; environment=$environmentName; log_url="https://github.com/$repo/actions/runs/$runId"
        description="Lab desktop web delivery: $status"
    } | Out-Null
}

function Write-DeliveryCommitStatus($headers,$sha,$status,$description,$runId) {
    try {
        Repo-Api $headers "/statuses/$sha" POST @{
            state=$status;context='Lab desktop deployment';description=$description
            target_url="https://github.com/$repo/actions/runs/$runId"
        } | Out-Null
        return $true
    } catch { return $false }
}

function Get-TestedReleasePlan($headers,$run,$sha) {
    $artifacts=(Repo-Api $headers "/actions/runs/$($run.id)/artifacts?per_page=100").artifacts
    $planArtifact=@($artifacts | Where-Object { $_.name -ceq "$($profile.artifactPrefix)-plan-$sha" -and -not $_.expired -and $_.workflow_run.id -eq $run.id -and $_.workflow_run.head_sha -ceq $sha })
    if($planArtifact.Count -ne 1){throw 'Expected one verified release-plan artifact from the successful production push.'}
    $directory=Join-Path $base ('plan-' + [Guid]::NewGuid().ToString('N'))
    [IO.Directory]::CreateDirectory($directory)|Out-Null
    try {
        Save-LabArtifact $headers $planArtifact[0] $directory -Repository $repo -Plan
        $plan=Get-Content -LiteralPath (Join-Path $directory 'plan.json') -Raw|ConvertFrom-Json -AsHashtable
        Assert-DeliveryPlan $plan $profile $sha $run
        return $plan
    } finally {
        foreach($name in @('plan.json','artifact.zip')){[IO.File]::Delete((Join-Path $directory $name))}
        if(@([IO.Directory]::EnumerateFileSystemEntries($directory)).Count -eq 0){[IO.Directory]::Delete($directory)}
    }
}

function Assert-DocumentationOnly($old,$sha) {
    if($old -cnotmatch '^[a-f0-9]{40}$'){throw 'Missing actual deployed commit for documentation-only validation.'}
    $paths=@((Run-Git -C $checkout diff --name-only $old $sha --) -split '\r?\n'|Where-Object {$_})
    if(-not (Test-DocumentationPaths $paths)){throw 'Release plan skipped a change outside the registered documentation paths.'}
}

function Complete-ReleaseNotes($headers, [System.Collections.IDictionary]$record) {
    try {
        $published=Publish-LabReleaseNotes -Repository $repo -Checkout $checkout -Commit $record.deployedCommit -ReleaseType $record.releaseType -Headers $headers -RuntimeRoot (Join-Path $env:USERPROFILE '.lab-server/lab-prod')
        $record['releaseNotesPending']=$false
        $record['releaseVersion']=$published.version
        $record['releaseNotesError']=''
    } catch {
        # The app is already verified. A metadata outage must not roll it back.
        $record['releaseNotesPending']=$true
        $record['releaseNotesError']=if($_.Exception.Message -cmatch '^LAB_RELEASE_NOTES_[A-Z_]+$'){$_.Exception.Message}else{'LAB_RELEASE_NOTES_FAILED'}
    }
    Save-Record $record $statePath
    return -not $record.releaseNotesPending
}

function Restore-InterruptedRelease([System.Collections.IDictionary]$record) {
    if($record.status -cnotin @('in_progress','failure')){return 'not-needed'}
    if($record.commit -cnotmatch '^[a-f0-9]{40}$' -or $record.releaseType -cnotin @('patch','minor','major') -or
       [string]$record.deployment -cnotmatch '^[1-9][0-9]*$' -or [string]$record.run -cnotmatch '^[1-9][0-9]*$'){return 'unconfirmed'}
    try {
        $evidence=Get-LabCurrentSuccessfulReleaseEvidence -RuntimeRoot (Join-Path $env:USERPROFILE '.lab-server/lab-prod')
        if($evidence.commit -cnotmatch '^[a-f0-9]{40}$' -or $evidence.imageId -cnotmatch '^sha256:[a-f0-9]{64}$'){return 'unconfirmed'}
        if($evidence.commit -cne $record.commit){
            # A proven older release that predates this attempt confirms that
            # A was not committed as successful (including a verified rollback).
            $attempt=if($record.attemptStartedAt -is [datetime]){[DateTimeOffset]$record.attemptStartedAt}else{[DateTimeOffset]::Parse([string]$record.attemptStartedAt,[Globalization.CultureInfo]::InvariantCulture)}
            $completed=[DateTimeOffset]::Parse($evidence.completedUtc,[Globalization.CultureInfo]::InvariantCulture)
            if($completed -lt $attempt){return 'not-applied'}
            return 'unconfirmed'
        }
    } catch { return 'unconfirmed' }
    # Only the proven successful app can repair an interrupted coordinator.
    # Persist publication intent before another network operation or checkout.
    $record['reconciledFrom']=$record.status
    $record['status']='success';$record['deployedCommit']=$record.commit
    $record['releaseNotesPending']=$true;$record['pendingStatus']='success';$record['pendingCommitStatus']=$true
    $record['time']=[DateTimeOffset]::UtcNow.ToString('o')
    Save-Record $record $statePath
    return 'restored'
}

function Invoke-Cycle {
    # A local owner's deliberate web stop survives CI and Windows logon.
    # Existence is fail-closed; only the local control tool clears its marker.
    $operatorStop=Join-Path $env:USERPROFILE '.lab-server/lab-prod/control/manual-stop.json'
    if($profile.id -ceq 'lab' -and (Test-Path -LiteralPath $operatorStop)) { return 'Operator stopped lab-prod/web; deployment deferred.' }
    $headers=Get-LabApiHeaders -Repository $repo
    $main=Repo-Api $headers ('/commits/' + $production)
    $sha=$main.sha
    $state=if(Test-Path -LiteralPath $statePath){Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json -AsHashtable}
    if($state -and $state.status -cin @('in_progress','failure')){
        # CheckOnly never repairs a journal or writes a public release.
        if(-not $CheckOnly){$recovery=Restore-InterruptedRelease $state}else{$recovery='unconfirmed'}
        if($recovery -ceq 'unconfirmed' -and $state.commit -cne $sha){
            return "Interrupted deployment $($state.commit) needs verified recovery before newer main $sha."
        }
        if($recovery -ceq 'not-applied' -and $state.status -ceq 'in_progress' -and $state.commit -cne $sha){
            $state.status='failure';$state['error']='Interrupted attempt did not replace the verified earlier release.'
            $state.pendingStatus='failure';$state.pendingCommitStatus=$true
            Save-Record $state $statePath
        }
    }
    if($state.pendingCommitStatus -and -not $CheckOnly){
        if(Write-DeliveryCommitStatus $headers $state.commit $state.status 'Desktop result recorded; see deployment history.' $state.run){
            $state.pendingCommitStatus=$false;Save-Record $state $statePath
        }
    }
    if ($state.pendingStatus -and -not $CheckOnly) {
        Write-DeploymentStatus $headers $state.deployment $state.pendingStatus $state.run
        $state.pendingStatus=''; Save-Record $state $statePath
    }
    if ($state.status -ceq 'success' -and $state.releaseNotesPending) {
        if($CheckOnly -or -not(Complete-ReleaseNotes $headers $state)){return "Release publication pending for $($state.deployedCommit); verified app remains active."}
    }
    if ($state.commit -ceq $sha -and $state.status -eq 'success') { return "Current $sha" }
    $run=Find-TestedPush $headers $production $sha
    if (-not $run) { return "Awaiting successful main CI $sha" }
    if ($state.commit -ceq $sha -and $state.status -eq 'failure' -and $state.attempt -eq $run.run_attempt -and -not $RetryFailed) {
        return "Failed deployment requires review $sha"
    }
    $pullRequests=Repo-Api $headers "/commits/$sha/pulls"
    $prs=@($pullRequests | Where-Object {
        $_.merged_at -and $_.base.ref -ceq $production -and $_.head.ref -ceq $development -and
        $_.head.repo.full_name -ceq $repo -and $_.merge_commit_sha -ceq $sha
    })
    $from=($prs | Select-Object -First 1).head.sha
    if (-not $from) {
        # Also accept fast-forward and two-parent local merges of a tested develop revision.
        $from=if ($main.parents.Count -eq 2) { $main.parents[1].sha } else { $sha }
        $comparison=Repo-Api $headers "/compare/$from...$development"
        if ($comparison.status -notin @('ahead','identical')) { return "Not integrated from develop $sha" }
    }
    if (-not (Find-TestedPush $headers $development $from)) { return "Awaiting successful develop CI $from" }
    $list=Repo-Api $headers "/actions/runs/$($run.id)/artifacts?per_page=100"
    $plan=Get-TestedReleasePlan $headers $run $sha
    $releaseType=$null
    if($plan.deploy){
        if(@($prs).Count -ne 1){return "Application release requires one merged develop-to-main PR $sha"}
        $releaseType=Get-LabReleaseType -Labels @($prs[0].labels)
    }
    if($CheckOnly){return "Eligible $sha / plan deploy=$($plan.deploy) / run $($run.id)"}
    Sync-Checkout $sha
    if(-not $plan.deploy){
        $actual=Get-Content -LiteralPath (Join-Path $env:USERPROFILE '.lab-server/lab-prod/delivery/last-success.json') -Raw|ConvertFrom-Json
        $deployed=$actual.commit
        $activeImage=docker --context desktop-linux inspect --format '{{.Image}}' lab-prod-web-1
        if($LASTEXITCODE -ne 0 -or $activeImage -cne $actual.imageId){throw 'The running image differs from the registered successful release.'}
        Assert-DocumentationOnly $deployed $sha
        $published=Write-DeliveryCommitStatus $headers $sha 'success' 'Documentation verified; running image preserved.' $run.id
        Save-Record @{project=$profile.id;commit=$sha;deployedCommit=$deployed;develop=$from;run=$run.id;attempt=$run.run_attempt;status='success';outcome='not-required';pendingStatus='';pendingCommitStatus=(-not $published);time=[DateTimeOffset]::UtcNow.ToString('o')} $statePath
        return "Documentation-only $sha; runtime image unchanged at $deployed"
    }
    $matching=@($list.artifacts | Where-Object { $_.name -ceq "$($profile.artifactPrefix)-$sha" -and -not $_.expired -and $_.workflow_run.id -eq $run.id -and $_.workflow_run.head_sha -ceq $sha })
    if ($matching.Count -ne 1) { throw 'Expected exactly one unexpired image artifact from the successful main run.' }
    $incoming=Join-Path $base ('incoming-' + [guid]::NewGuid().ToString('N'))
    [IO.Directory]::CreateDirectory($incoming) | Out-Null
    try {
        Save-LabArtifact $headers $matching[0] $incoming -Repository $repo
        $deployment=Repo-Api $headers '/deployments' POST @{
            ref=$sha; environment=$environmentName; description='Validated Lab web image'; auto_merge=$false
            required_contexts=@(); production_environment=$true; transient_environment=$false
        }
        $null=Write-DeliveryCommitStatus $headers $sha 'pending' 'Verified image is being deployed on the desktop.' $run.id
        $startedAt=[DateTimeOffset]::UtcNow.ToString('o')
        $record=[ordered]@{project=$profile.id;commit=$sha;develop=$from;run=$run.id;attempt=$run.run_attempt;deployment=$deployment.id;status='in_progress';releaseType=$releaseType;releaseNotesPending=$false;pendingStatus='';pendingCommitStatus=$false;attemptStartedAt=$startedAt;time=$startedAt}
        Save-Record $record $statePath
        Write-DeploymentStatus $headers $deployment.id 'in_progress' $run.id
        try {
            $currentHead = {
                if ((Invoke-LabRepoApi $headers ('/commits/' + $production) -Repository $repo).sha -cne $sha) { throw 'main moved before promotion.' }
            }.GetNewClosure()
            & (Join-Path $checkout 'ops/delivery/Promote-Lab.ps1') -ArtifactDirectory $incoming -Commit $sha -BeforeCutover $currentHead | Out-Host
            $record.status='success'
            $record['deployedCommit']=$sha
            $record['releaseNotesPending']=$true
            $record.pendingStatus='success';$record.pendingCommitStatus=$true
            $record.time=[DateTimeOffset]::UtcNow.ToString('o')
            Save-Record $record $statePath
            $record.pendingCommitStatus=-not (Write-DeliveryCommitStatus $headers $sha 'success' 'Desktop deployment and HTTP verification succeeded.' $run.id)
        } catch {
            if($record.status -ceq 'success'){throw}
            $record.status='failure'
            $record.pendingCommitStatus=-not (Write-DeliveryCommitStatus $headers $sha 'failure' 'Desktop deployment failed; inspect rollback record.' $run.id)
            $record.error=($_.Exception.Message -replace 'https?://\S+','[URL]') -replace '[\r\n]',' '
        }
        $record.time=[DateTimeOffset]::UtcNow.ToString('o')
        $record.pendingStatus=$record.status; Save-Record $record $statePath
        Write-DeploymentStatus $headers $deployment.id $record.status $run.id
        $record.pendingStatus=''; Save-Record $record $statePath
        if ($record.status -eq 'failure') { throw "Deployment failed: $($record.error)" }
        if(Complete-ReleaseNotes $headers $record){return "Deployed $sha / $($record.releaseVersion)"}
        return "Deployed $sha; release publication pending."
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
