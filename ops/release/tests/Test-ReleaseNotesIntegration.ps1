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
