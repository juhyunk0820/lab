#requires -Version 7.0
$ErrorActionPreference='Stop'
Import-Module (Join-Path $PSScriptRoot '../ReleaseVersion.psm1') -Force
$count=0
foreach($type in @('patch','minor','major')){
 if((Get-LabReleaseType -Labels @(@{name='documentation'},@{name="release:$type"})) -cne $type){throw 'Release type mismatch.'};$count++
}
foreach($labels in @(@(),@('release:patch','release:minor'),@('release:preview'),@('Release:minor'),@('release:minor','release:minor'))){
 $denied=$false;try{$null=Get-LabReleaseType -Labels $labels}catch{if($_.Exception.Message -notlike 'RELEASE_TYPE_REQUIRED:*'){throw};$denied=$true}
 if(-not $denied){throw 'Ambiguous or missing type was accepted.'};$count++
}
"Release version selection: $count assertions passed."
