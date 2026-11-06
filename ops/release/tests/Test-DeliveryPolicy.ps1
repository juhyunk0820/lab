#requires -Version 7.0
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
Import-Module (Join-Path $PSScriptRoot '../DeliveryPolicy.psm1') -Force
function Assert-Policy($value,$message){if(-not $value){throw $message};$script:checks++}
function Reject-Plan($value,$label){
  $rejected=$false
  try{Assert-DeliveryPlan $value $profile $sha $run}catch{$rejected=$true}
  Assert-Policy $rejected $label
}
$script:checks=0
$profile=@{version=1;id='lab';repository='juhyunk0820/lab';branches=@{development='develop';production='main'};workflow='lab-ci.yml';artifactPrefix='lab-web';image='lab-web';platform='linux/amd64';adapter='lab-desktop'}
$sha='a'*40
$run=@{id=12345;run_attempt=2}
$plan=@{version=1;project='lab';repository='juhyunk0820/lab';workflow='.github/workflows/lab-ci.yml';commit=$sha;event='push';ref='refs/heads/main';runId='12345';runAttempt='2';deploy=$true;imageArtifact="lab-web-$sha";reason='runtime-changed'}
Assert-DeliveryPlan $plan $profile $sha $run
Assert-Policy $true 'verified code release accepted'
foreach($entry in @(@('repository','evil/lab'),@('commit',('b'*40)),@('runId','99'),@('runAttempt','1'),@('ref','refs/heads/develop'),@('event','pull_request'),@('workflow','.github/workflows/other.yml'),@('imageArtifact','other'),@('deploy','false'))){
  $bad=$plan.Clone();$bad[$entry[0]]=$entry[1]
  Reject-Plan $bad ('untrusted plan '+$entry[0])
}
$docs=$plan.Clone();$docs.deploy=$false;$docs.reason='documentation-only';$docs.imageArtifact=$null
Assert-DeliveryPlan $docs $profile $sha $run
Assert-Policy $true 'verified documentation plan accepted'
$bad=$docs.Clone();$bad.reason='no changes'
Reject-Plan $bad 'arbitrary no-deploy reason rejected'
foreach($paths in @(@('docs/STATUS.md','docs/design/screenshot.jpg'),@('README.md','web/README.md','ops/ci/README.md'))){
  Assert-Policy (Test-DocumentationPaths $paths) 'documentation-only paths accepted'
}
foreach($path in @('web/app/page.tsx','.github/workflows/lab-ci.yml','ops/release/Invoke-LabDelivery.ps1','compose.yaml','package.json','Docs/readme.md')){
  Assert-Policy (-not (Test-DocumentationPaths @('docs/STATUS.md',$path))) ('runtime change cannot skip: '+$path)
}
$folder=Join-Path ([IO.Path]::GetTempPath()) ('lab-policy-'+[Guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($folder)|Out-Null
$file=Join-Path $folder 'project.json'
try{
  [IO.File]::WriteAllText($file,($profile|ConvertTo-Json -Depth 4))
  Assert-Policy ((Read-DeliveryProfile $file).repository -ceq 'juhyunk0820/lab') 'profile accepted'
  foreach($entry in @(@('workflow','../bad.yml'),@('repository','evil/path/../lab'),@('id','../lab'),@('platform','windows/amd64'))){
    $bad=$profile.Clone();$bad[$entry[0]]=$entry[1]
    [IO.File]::WriteAllText($file,($bad|ConvertTo-Json -Depth 4))
    $rejected=$false;try{$null=Read-DeliveryProfile $file}catch{$rejected=$true}
    Assert-Policy $rejected ('profile rejects '+$entry[0])
  }
}finally{[IO.File]::Delete($file);[IO.Directory]::Delete($folder)}
[pscustomobject]@{result='passed';checks=$script:checks}|ConvertTo-Json -Compress
