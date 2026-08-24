import crypto from 'node:crypto';
import {sourceIsPacked,decodePackedSource} from './xmlForge.js';

function normPath(p=''){return String(p).replace(/\\/g,'/').replace(/^\/+|\.\//g,'')}
export function sourceBuffer(source){
  if(!source)throw new Error('Missing XML source.');
  if(sourceIsPacked(source))return decodePackedSource(source);
  return Buffer.from(String(source.content??''),'utf8');
}
export function datasetFingerprint(status={}){
  const stable=JSON.stringify({vehicleCount:status.vehicleCount,componentCount:status.componentCount,nations:status.nations,generatedAt:status.generatedAt,packs:status.packs});
  return crypto.createHash('sha256').update(stable).digest('hex').slice(0,24);
}
export function closeSharedGunShellPairs(changed,sources){
  const byChanged=new Map((changed||[]).map(f=>[normPath(f.path),f]));
  const bySource=new Map((sources||[]).map(s=>[normPath(s.path),s]));
  const nations=new Set();
  for(const f of changed||[]){const m=normPath(f.path).match(/^([^/]+)\/components\/(guns|shells)\.xml$/i);if(m)nations.add(m[1]);}
  const runtime=[...(changed||[])];
  for(const nation of nations){
    for(const base of ['guns','shells']){
      const p=`${nation}/components/${base}.xml`;
      if(byChanged.has(p))continue;
      const src=bySource.get(p);if(!src)throw new Error(`Runtime safety: ${p} is required as the matching companion file but is missing from the built-in XML dataset.`);
      runtime.push({path:p,content:sourceBuffer(src),edits:[],format:sourceIsPacked(src)?'packed':'plain',companion:true});
    }
  }
  return {files:runtime,sharedNations:[...nations]};
}

export function makeInstaller({affectedNations=[],datasetId=''}){
  const nations=JSON.stringify([...new Set(affectedNations)]);
  // State-tracked Windows installer. It can clean files from a previous VORSMO
  // export, something a normal ZIP copy can never do. Unknown legacy component
  // overrides are backed up and removed only after explicit confirmation.
  const ps=`param([string]$VehiclesRoot = "")
$ErrorActionPreference = "Stop"
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Payload = Join-Path $Here "payload\\scripts\\item_defs\\vehicles"
if (!(Test-Path $Payload)) { throw "VORSMO payload folder is missing." }
if ([string]::IsNullOrWhiteSpace($VehiclesRoot)) {
  $VehiclesRoot = Read-Host "Path to your WoT override folder (either ...\\scripts\\item_defs\\vehicles or a root containing that path)"
}
$VehiclesRoot = [Environment]::ExpandEnvironmentVariables($VehiclesRoot.Trim('"'))
if (Test-Path (Join-Path $VehiclesRoot "scripts\\item_defs\\vehicles")) { $VehiclesRoot = Join-Path $VehiclesRoot "scripts\\item_defs\\vehicles" }
elseif (Test-Path (Join-Path $VehiclesRoot "item_defs\\vehicles")) { $VehiclesRoot = Join-Path $VehiclesRoot "item_defs\\vehicles" }
if (!(Test-Path $VehiclesRoot)) { New-Item -ItemType Directory -Force -Path $VehiclesRoot | Out-Null }
$VehiclesRoot = (Resolve-Path $VehiclesRoot).Path
$StatePath = Join-Path $VehiclesRoot ".vorsmo_xml_state.json"
$Stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$BackupRoot = Join-Path $VehiclesRoot (".vorsmo_backups\\" + $Stamp)
$AffectedNations = @(${[...new Set(affectedNations)].map(x=>'"'+x.replace(/"/g,'')+'"').join(',')})
$DatasetId = "${datasetId}"
function Rel([string]$base,[string]$full) { return $full.Substring($base.Length).TrimStart('\\','/').Replace('\\','/') }
function Backup-One([string]$full,[string]$rel) {
  if (!(Test-Path $full)) { return }
  $dst = Join-Path $BackupRoot $rel
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dst) | Out-Null
  Copy-Item -LiteralPath $full -Destination $dst -Force
}
$current = @()
Get-ChildItem -Path $Payload -Recurse -File | ForEach-Object { $current += (Rel $Payload $_.FullName) }
$previous = @()
if (Test-Path $StatePath) {
  try { $old = Get-Content -Raw $StatePath | ConvertFrom-Json; if ($old.files) { $previous = @($old.files) } } catch { Write-Warning "Could not read previous VORSMO state; legacy cleanup will be used." }
}
# Remove files owned by the previous VORSMO batch that are not in this batch.
foreach ($rel in $previous) {
  if ($current -notcontains $rel) {
    $dst = Join-Path $VehiclesRoot $rel
    if (Test-Path $dst) { Backup-One $dst $rel; Remove-Item -LiteralPath $dst -Force; Write-Host "Removed stale VORSMO file: $rel" -ForegroundColor Yellow }
  }
}
# Older Forge versions had no ownership state. A stale guns.xml/shells.xml can
# keep crashing WoT even when the new request only changes a vehicle XML.
foreach ($nation in $AffectedNations) {
  foreach ($name in @("guns.xml","shells.xml")) {
    $rel = ($nation + "/components/" + $name)
    if (($current -notcontains $rel) -and ($previous -notcontains $rel)) {
      $dst = Join-Path $VehiclesRoot $rel
      if (Test-Path $dst) {
        Write-Host "Legacy shared override detected: $rel" -ForegroundColor Yellow
        $ans = Read-Host "Back it up and remove it so WoT falls back to its own matching component file? [Y/n]"
        if ([string]::IsNullOrWhiteSpace($ans) -or $ans.ToLower().StartsWith('y')) { Backup-One $dst $rel; Remove-Item -LiteralPath $dst -Force; Write-Host "Removed legacy shared override: $rel" -ForegroundColor Yellow }
      }
    }
  }
}
# Back up and install the new payload.
Get-ChildItem -Path $Payload -Recurse -File | ForEach-Object {
  $rel = Rel $Payload $_.FullName
  $dst = Join-Path $VehiclesRoot $rel
  if (Test-Path $dst) { Backup-One $dst $rel }
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dst) | Out-Null
  Copy-Item -LiteralPath $_.FullName -Destination $dst -Force
  Write-Host "Installed: $rel" -ForegroundColor Green
}
$state = [ordered]@{ installedAt=(Get-Date).ToString('o'); datasetId=$DatasetId; files=$current }
$state | ConvertTo-Json -Depth 5 | Set-Content -Encoding UTF8 $StatePath
Write-Host ""
Write-Host "VORSMO XML install complete." -ForegroundColor Green
Write-Host ("Backup: " + $BackupRoot)
Write-Host "If WoT still reports component/shell names not present in the VORSMO manifest, your active game XML build differs from the website dataset. Do not replace shared component XML until the exact active-build XML pack is supplied."
`;
  const bat=`@echo off\r\nsetlocal\r\npowershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0INSTALL_VORSMO.ps1" %*\r\nif errorlevel 1 pause\r\n`;
  return {ps,bat};
}

export function runtimeWarnings({sharedNations=[],changed=[],requests=[]}={}){
  const out=[];
  const hasFiring=(requests||[]).some(r=>(r.modifications||[]).some(m=>String(m?.meta?.kind||'')==='firingMode'));
  if(hasFiring)out.push(`Firing-mode conversion is vehicle-local in native WoT XML. A guns.xml file is NOT required for the conversion itself${sharedNations.length?'; any shared guns.xml in this package is present because another selected statistic edits shared gun/shell data.':'.'}`);
  if(sharedNations.length)out.push(`This batch replaces shared component XML for: ${sharedNations.join(', ')}. guns.xml and shells.xml are exported as a matched pair from the same bundled snapshot. That snapshot must match the active WoT build.`);
  out.push('Use INSTALL_VORSMO.bat for testing. It tracks previous VORSMO files and can remove stale guns.xml/shells.xml overrides that a ZIP copy cannot delete.');
  return out;
}
