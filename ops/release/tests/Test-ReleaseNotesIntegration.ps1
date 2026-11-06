#requires -Version 7.0
$ErrorActionPreference='Stop'
$path=Join-Path $PSScriptRoot '../Invoke-LabDelivery.ps1'
$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseFile($path,[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Delivery script parse failure.'}
$helper=$ast.Find({param($node)$node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -ceq 'Complete-ReleaseNotes'},$true)
if(-not $helper){throw 'Missing publication integration.'}
# Run the actual coordinator helper with isolated in-memory publication/storage.
Invoke-Expression $helper.Extent.Text
$repo='juhyunk0820/lab';$checkout='synthetic-checkout';$statePath='synthetic-state'
$script:failure='';$script:saved=$null;$script:calls=@()
function Publish-LabReleaseNotes {
 param($Repository,$Checkout,$Commit,$ReleaseType,$Headers,$RuntimeRoot)
 $script:calls+=@{commit=$Commit;type=$ReleaseType}
 if($script:failure){throw $script:failure}
 return @{version='v0.2.0';outcome='published'}
}
function Save-Record($Value,$Path){$script:saved=$Value|ConvertTo-Json -Depth 8|ConvertFrom-Json -AsHashtable}
$count=0
foreach($failure in @('LAB_RELEASE_NOTES_API_FAILED','an unexpected credential-bearing error must not escape')){
 $script:failure=$failure
 $record=[ordered]@{status='success';deployedCommit=('a'*40);releaseType='minor';releaseNotesPending=$true}
 if(Complete-ReleaseNotes @{} $record){throw 'Publication failure was marked complete.'}
 if($record.status -cne 'success' -or -not $record.releaseNotesPending -or $script:saved.status -cne 'success'){throw 'Metadata error changed application success.'}
 $expected=if($failure.StartsWith('LAB_RELEASE_NOTES_')){$failure}else{'LAB_RELEASE_NOTES_FAILED'}
 if($record.releaseNotesError -cne $expected){throw 'Publication error was not sanitized.'};$count++
}
$script:failure=''
if(-not(Complete-ReleaseNotes @{} $record)){throw 'Publication retry did not complete.'}
if($record.releaseNotesPending -or $record.releaseVersion -cne 'v0.2.0' -or $record.status -cne 'success' -or $record.releaseNotesError){throw 'Successful retry lost the app or publication state.'};$count++
if(@($script:calls|Where-Object { $_.type -cne 'minor' -or $_.commit -cne ('a'*40) }).Count){throw 'Retry changed its frozen release identity.'};$count++
"Release publication coordinator: $count scenarios passed; no API, filesystem or runtime mutation."

foreach($name in @('Restore-InterruptedRelease','Invoke-Cycle')){
 $definition=$ast.Find({param($node)$node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -ceq $name},$true)
 if(-not $definition){throw "Missing $name"};Invoke-Expression $definition.Extent.Text
}
$profile=@{id='lab'};$production='main';$development='develop';$CheckOnly=$false;$RetryFailed=$false
$script:commitA='a'*40;$script:commitB='b'*40;$script:currentMain=$script:commitB;$script:evidenceCommit=$script:commitA;$script:evidenceAt='2026-11-07T00:00:00Z';$script:proof=$true;$script:proofCalls=0;$script:saveCalls=0
$script:state=@{};$script:checkoutCalls=0
function Test-Path {param($LiteralPath) return $LiteralPath -ceq $statePath}
function Get-Content {param($LiteralPath,[switch]$Raw) if($LiteralPath -cne $statePath){throw 'Unexpected read.'};return ($script:state|ConvertTo-Json -Depth 8)}
function Get-LabApiHeaders {return @{}}
function Repo-Api {param($headers,$path) if($path -cne '/commits/main'){throw "Unexpected API $path"};return @{sha=$script:currentMain}}
function Get-LabCurrentSuccessfulReleaseEvidence {param($RuntimeRoot) $script:proofCalls++;if(-not $script:proof){throw 'LAB_RELEASE_NOTES_DOCKER'};return @{commit=$script:evidenceCommit;imageId=('sha256:'+('c'*64));completedUtc=$script:evidenceAt}}
function Write-DeliveryCommitStatus {return $true}
function Write-DeploymentStatus {}
function Find-TestedPush {throw 'A newer deployment must not be considered before recovery.'}
function Sync-Checkout {$script:checkoutCalls++;throw 'A newer checkout must not be reached.'}
function Save-Record($Value,$Path){$script:saveCalls++;$script:saved=$Value|ConvertTo-Json -Depth 8|ConvertFrom-Json -AsHashtable}
function New-InterruptedState {return @{project='lab';commit=$script:commitA;status='in_progress';releaseType='minor';releaseNotesPending=$false;deployment=7;run=11;pendingStatus='';pendingCommitStatus=$false;attemptStartedAt='2026-11-07T00:10:00Z'}}
$script:failure='LAB_RELEASE_NOTES_API_FAILED'
$script:state=New-InterruptedState;$script:calls=@()
$message=Invoke-Cycle
if($message -notlike 'Release publication pending*' -or $script:calls.Count -ne 1 -or $script:calls[0].commit -cne $script:commitA -or $script:saved.status -cne 'success' -or -not $script:saved.releaseNotesPending -or $script:checkoutCalls){throw 'Interrupted successful A was skipped for B.'};$count++
$script:state=New-InterruptedState;$script:proof=$false;$script:saveCalls=0;$script:calls=@()
$message=Invoke-Cycle
if($message -notlike 'Interrupted deployment*' -or $script:calls.Count -or $script:saveCalls -or $script:checkoutCalls){throw 'Unconfirmed A was treated as success or skipped.'};$count++
$script:state=New-InterruptedState;$script:state.status='failure';$script:proof=$true;$script:calls=@()
$message=Invoke-Cycle
if($message -notlike 'Release publication pending*' -or $script:saved.reconciledFrom -cne 'failure' -or $script:calls[0].type -cne 'minor'){throw 'Verified app evidence did not repair an interrupted failure record.'};$count++
$script:state=New-InterruptedState;$CheckOnly=$true;$script:proofCalls=0;$script:saveCalls=0;$script:calls=@()
$message=Invoke-Cycle
if($script:proofCalls -or $script:saveCalls -or $script:calls.Count){throw 'CheckOnly repaired a journal or published notes.'};$count++
$CheckOnly=$false;$script:state=New-InterruptedState;$script:proof=$true;$script:failure='';$script:calls=@();$script:findCalls=0
function Find-TestedPush {$script:findCalls++;return $null}
$message=Invoke-Cycle
if($message -notlike 'Awaiting successful main CI*' -or $script:calls.Count -ne 1 -or $script:findCalls -ne 1 -or $script:saved.releaseNotesPending -or $script:saved.releaseVersion -cne 'v0.2.0'){throw 'Completed recovery did not allow a later main check.'};$count++
$script:state=New-InterruptedState;$script:proof=$false;$script:currentMain=$script:commitA;$script:calls=@();$script:saveCalls=0
$message=Invoke-Cycle
if($message -notlike 'Awaiting successful main CI*' -or $script:calls.Count -or $script:saveCalls){throw 'Unconfirmed current A did not retain its existing retry path.'};$count++
$script:currentMain=$script:commitB;$script:state=New-InterruptedState;$script:state.status='failure';$script:proof=$false;$script:saveCalls=0;$script:calls=@()
$message=Invoke-Cycle
if($message -notlike 'Interrupted deployment*' -or $script:calls.Count -or $script:saveCalls){throw 'Unknown failure evidence skipped A for B.'};$count++
$script:state=New-InterruptedState;$script:state.status='failure';$script:proof=$true;$script:evidenceCommit='d'*40;$script:saveCalls=0;$script:calls=@()
$message=Invoke-Cycle
if($message -notlike 'Awaiting successful main CI*' -or $script:calls.Count -or $script:saveCalls){throw 'Verified rollback did not allow the corrected B release.'};$count++
$script:state=New-InterruptedState;$script:saveCalls=0;$script:calls=@()
$message=Invoke-Cycle
if($message -notlike 'Awaiting successful main CI*' -or $script:calls.Count -or $script:saved.status -cne 'failure' -or $script:saveCalls -lt 1){throw 'A verified non-applied attempt was not settled before B.'};$count++
$script:state=New-InterruptedState;$script:state.status='failure';$script:evidenceAt='2026-11-07T00:20:00Z';$script:saveCalls=0;$script:calls=@()
$message=Invoke-Cycle
if($message -notlike 'Interrupted deployment*' -or $script:calls.Count -or $script:saveCalls){throw 'A later unrelated success was mistaken for an earlier rollback.'};$count++
"Release publication coordinator and interrupted handoff: $count scenarios passed; no external I/O."
