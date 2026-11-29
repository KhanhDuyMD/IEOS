$ErrorActionPreference = 'Stop'
$portableScript = Join-Path $PSScriptRoot 'build-portable.ps1'
$tokens = $null
$parseErrors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($portableScript, [ref]$tokens, [ref]$parseErrors)
if ($parseErrors.Count) { throw "build-portable.ps1 parse failed: $($parseErrors[0].Message)" }

$functionNames = @('Require-File', 'Require-Directory', 'Is-Contained', 'Assert-PhysicalTree', 'Copy-PortableSpeakingRecordings', 'Publish-PortableOutput')
$functions = @($ast.FindAll({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $functionNames -contains $node.Name }, $true))
if ($functions.Count -ne $functionNames.Count) { throw 'Portable recording helper functions are missing.' }
foreach ($function in $functions) { . ([ScriptBlock]::Create($function.Extent.Text)) }

$root = Join-Path ([IO.Path]::GetTempPath()) "ieos-portable-test-$([guid]::NewGuid().ToString('N'))"
$recordingRoot = Join-Path $root 'source\data\recordings'
$snapshot = Join-Path $root 'snapshot.sqlite'
$backupScript = Join-Path (Split-Path $PSScriptRoot -Parent) 'scripts\backup_sqlite.py'
$python = Get-Command py -ErrorAction Stop | Select-Object -First 1

function New-RecordingRow([string]$Id, [object]$AudioPath, [object]$Hash) {
  $metadata = if ($null -eq $Hash) { '{}' } else { @{ sha256 = $Hash } | ConvertTo-Json -Compress }
  [pscustomobject]@{ id = $Id; audioPath = $AudioPath; metadataJson = $metadata }
}

function New-Snapshot([string]$DatabasePath, [object[]]$SpeakingRows, [object[]]$ShadowingRows, [string]$SnapshotPath) {
  $createDb = @'
import json, sqlite3, sys
c = sqlite3.connect(sys.argv[1])
c.executescript("CREATE TABLE SpeakingRecording (id TEXT, audioPath TEXT, metadataJson TEXT); CREATE TABLE ShadowingAttempt (id TEXT, audioPath TEXT, metadataJson TEXT);")
fixture = json.loads(sys.argv[2])
c.executemany("INSERT INTO SpeakingRecording VALUES (?, ?, ?)", [(r["id"], r["audioPath"], r["metadataJson"]) for r in fixture["speaking"]])
c.executemany("INSERT INTO ShadowingAttempt VALUES (?, ?, ?)", [(r["id"], r["audioPath"], r["metadataJson"]) for r in fixture["shadowing"]])
c.commit()
c.close()
'@
  $fixture = @{ speaking = @($SpeakingRows); shadowing = @($ShadowingRows) } | ConvertTo-Json -Depth 5 -Compress
  & $python.Source -3 -c $createDb $DatabasePath $fixture
  if ($LASTEXITCODE -ne 0) { throw 'Could not create temporary recording database.' }
  & $python.Source -3 $backupScript $DatabasePath $SnapshotPath
  if ($LASTEXITCODE -ne 0) { throw 'Could not create temporary SQLite snapshot.' }
}

function Assert-Throws([scriptblock]$Action, [string]$Message) {
  try { & $Action }
  catch {
    if ($_.Exception.Message -like "*$Message*") { return }
    throw
  }
  throw "Expected error containing: $Message"
}

try {
  $shadowPaths = @(
    'recordings/shadow-clip-1/attempt-1.webm'
    'recordings/shadow-clip-2/attempt-2.m4a'
    'recordings/shadow-clip-3/attempt-3.wav'
    'recordings/shadow-clip-4/attempt-4.ogg'
  )
  $recordingFixtures = @(
    [pscustomobject]@{ RelativePath = 'recordings/speaking-session/recording-1.webm'; Content = 'synthetic speaking recording' }
    [pscustomobject]@{ RelativePath = $shadowPaths[0]; Content = 'synthetic shadowing recording 1' }
    [pscustomobject]@{ RelativePath = $shadowPaths[1]; Content = 'synthetic shadowing recording 2' }
    [pscustomobject]@{ RelativePath = $shadowPaths[2]; Content = 'synthetic shadowing recording 3' }
    [pscustomobject]@{ RelativePath = $shadowPaths[3]; Content = 'synthetic shadowing recording 4' }
  )
  $recordings = foreach ($fixture in $recordingFixtures) {
    $path = Join-Path $recordingRoot $fixture.RelativePath.Substring('recordings/'.Length).Replace('/', '\')
    New-Item -ItemType Directory -Path (Split-Path $path -Parent) -Force | Out-Null
    [IO.File]::WriteAllBytes($path, [Text.Encoding]::UTF8.GetBytes($fixture.Content))
    [pscustomobject]@{ RelativePath = $fixture.RelativePath; Sha256 = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash }
  }
  [IO.File]::WriteAllBytes((Join-Path $recordingRoot 'unused.webm'), [Text.Encoding]::UTF8.GetBytes('unreferenced'))
  New-Item -ItemType Directory -Path (Join-Path $recordingRoot 'backups') -Force | Out-Null
  [IO.File]::WriteAllBytes((Join-Path $recordingRoot 'backups\ielts.db.backup'), [Text.Encoding]::UTF8.GetBytes('unreferenced backup'))
  $providerConfig = Join-Path (Split-Path (Split-Path $recordingRoot -Parent) -Parent) '.env'
  [IO.File]::WriteAllText($providerConfig, 'unreferenced provider config')

  $speakingRows = @(
    (New-RecordingRow 'speaking-1' $recordings[0].RelativePath $recordings[0].Sha256)
    (New-RecordingRow 'speaking-duplicate-shadow-1' $recordings[1].RelativePath $recordings[1].Sha256)
  )
  $shadowingRows = @(
    (New-RecordingRow 'shadow-1' $shadowPaths[0] $recordings[1].Sha256)
    (New-RecordingRow 'shadow-1-case-duplicate' $shadowPaths[0].ToUpperInvariant() $recordings[1].Sha256)
    (New-RecordingRow 'shadow-2' $shadowPaths[1] $recordings[2].Sha256)
    (New-RecordingRow 'shadow-3' $shadowPaths[2] $recordings[3].Sha256)
    (New-RecordingRow 'shadow-4' $shadowPaths[3] $recordings[4].Sha256)
    (New-RecordingRow 'shadow-null' $null $null)
  )
  $database = Join-Path $root 'source.sqlite'
  New-Snapshot $database $speakingRows $shadowingRows $snapshot

  $stagingRoot = Join-Path $root 'staging'
  $stagingData = Join-Path $stagingRoot 'data'
  New-Item -ItemType Directory -Path $stagingData -Force | Out-Null
  $stagingSnapshot = Join-Path $stagingData 'ielts.db'
  Copy-Item -LiteralPath $snapshot -Destination $stagingSnapshot
  $copied = @(Copy-PortableSpeakingRecordings -DatabaseSnapshot $stagingSnapshot -RecordingRoot $recordingRoot -DestinationDataRoot $stagingData)
  if ($copied.Count -ne 5) { throw "Expected five unique recording paths from both tables, got $($copied.Count)." }
  if (Test-Path -LiteralPath (Join-Path $stagingData 'recordings\unused.webm')) { throw 'Unreferenced recording was relocated.' }
  if (Test-Path -LiteralPath (Join-Path $stagingData 'recordings\backups\ielts.db.backup')) { throw 'Unreferenced backup database was relocated.' }

  $relocatedRoot = Join-Path $root 'relocated-bundle'
  Move-Item -LiteralPath $stagingRoot -Destination $relocatedRoot
  $relocatedData = Join-Path $relocatedRoot 'data'
  $relocatedSnapshot = Join-Path $relocatedData 'ielts.db'
  $readRefs = 'import json,sqlite3,sys; c=sqlite3.connect(sys.argv[1]); rows=[{''audioPath'':r[0],''metadataJson'':r[1]} for r in c.execute(''SELECT audioPath, metadataJson FROM SpeakingRecording ORDER BY id'')]; rows += [{''audioPath'':r[0],''metadataJson'':r[1]} for r in c.execute(''SELECT audioPath, metadataJson FROM ShadowingAttempt ORDER BY id'')]; print(json.dumps(rows)); c.close()'
  $refLines = & $python.Source -3 -c $readRefs $relocatedSnapshot
  if ($LASTEXITCODE -ne 0) { throw 'Could not read relocated recording references.' }
  $refs = @(([string[]]$refLines -join [Environment]::NewLine) | ConvertFrom-Json)
  foreach ($ref in $refs) {
    if ($null -eq $ref.audioPath) { continue }
    $relativePath = ([string]$ref.audioPath).Replace('\', '/')
    if (-not $relativePath.StartsWith('recordings/', [StringComparison]::OrdinalIgnoreCase)) { throw "Recording path stopped being relative after relocation: $relativePath" }
    $relocatedPath = Join-Path $relocatedData $relativePath.Replace('/', '\')
    if (-not (Test-Path -LiteralPath $relocatedPath -PathType Leaf)) { throw "Relocated recording reference is missing: $relativePath" }
    $expectedHash = [string]((([string]$ref.metadataJson) | ConvertFrom-Json).sha256)
    if ((Get-FileHash -LiteralPath $relocatedPath -Algorithm SHA256).Hash -ine $expectedHash) { throw "Relocated recording hash mismatch: $relativePath" }
  }
  if (Test-Path -LiteralPath (Join-Path $relocatedRoot '.env')) { throw 'Provider config was relocated.' }
  if (@(Get-ChildItem -LiteralPath (Join-Path $relocatedData 'recordings') -Recurse -File).Count -ne 5) { throw 'Portable recordings tree contains unreferenced files.' }

  $priorBundle = Join-Path $root 'prior-bundle'
  New-Item -ItemType Directory -Path $priorBundle | Out-Null
  $priorMarker = Join-Path $priorBundle 'portable-manifest.json'
  [IO.File]::WriteAllText($priorMarker, 'prior bundle')
  $conflictSnapshot = Join-Path $root 'conflicting.sqlite'
  $conflictSpeakingRows = @((New-RecordingRow 'speaking-conflict' $shadowPaths[0] $recordings[1].Sha256))
  $conflictShadowingRows = @((New-RecordingRow 'shadow-conflict' $shadowPaths[0] ('0' * 64)))
  New-Snapshot (Join-Path $root 'conflicting-source.sqlite') $conflictSpeakingRows $conflictShadowingRows $conflictSnapshot
  Assert-Throws {
    Copy-PortableSpeakingRecordings -DatabaseSnapshot $conflictSnapshot -RecordingRoot $recordingRoot -DestinationDataRoot (Join-Path $priorBundle 'data') | Out-Null
  } 'Conflicting recording hashes'
  if ([IO.File]::ReadAllText($priorMarker) -ne 'prior bundle' -or (Test-Path -LiteralPath (Join-Path $priorBundle 'data'))) { throw 'Failed recording validation changed the prior bundle.' }
  Assert-Throws { Publish-PortableOutput -Staging (Join-Path $root 'missing-staging') -Output $priorBundle } 'does not exist'
  if ([IO.File]::ReadAllText($priorMarker) -ne 'prior bundle') { throw 'Failed publication changed the prior bundle.' }
  $successfulStaging = Join-Path $root 'successful-staging'
  New-Item -ItemType Directory -Path $successfulStaging | Out-Null
  [IO.File]::WriteAllText((Join-Path $successfulStaging 'portable-manifest.json'), 'new bundle')
  Publish-PortableOutput -Staging $successfulStaging -Output $priorBundle
  if ([IO.File]::ReadAllText($priorMarker) -ne 'new bundle') { throw 'Successful publication did not replace the prior bundle.' }

  $missingHashSnapshot = Join-Path $root 'missing-hash.sqlite'
  New-Snapshot (Join-Path $root 'missing-hash-source.sqlite') @() @((New-RecordingRow 'missing-hash' $shadowPaths[0] $null)) $missingHashSnapshot
  Assert-Throws {
    Copy-PortableSpeakingRecordings -DatabaseSnapshot $missingHashSnapshot -RecordingRoot $recordingRoot -DestinationDataRoot (Join-Path $root 'missing-hash-data') | Out-Null
  } 'Missing ShadowingAttempt metadata SHA-256'

  $badHashSnapshot = Join-Path $root 'bad-hash.sqlite'
  New-Snapshot (Join-Path $root 'bad-hash-source.sqlite') @() @((New-RecordingRow 'bad-hash' $shadowPaths[0] ('0' * 64))) $badHashSnapshot
  Assert-Throws {
    Copy-PortableSpeakingRecordings -DatabaseSnapshot $badHashSnapshot -RecordingRoot $recordingRoot -DestinationDataRoot (Join-Path $root 'bad-hash-data') | Out-Null
  } 'ShadowingAttempt metadata SHA-256 mismatch'

  $missingSnapshot = Join-Path $root 'missing.sqlite'
  New-Snapshot (Join-Path $root 'missing-source.sqlite') @() @((New-RecordingRow 'missing-file' 'recordings/shadow-missing/missing.webm' $recordings[1].Sha256)) $missingSnapshot
  Assert-Throws {
    Copy-PortableSpeakingRecordings -DatabaseSnapshot $missingSnapshot -RecordingRoot $recordingRoot -DestinationDataRoot (Join-Path $root 'missing-data') | Out-Null
  } 'Missing recording audio file'

  $traversalSnapshot = Join-Path $root 'traversal.sqlite'
  New-Snapshot (Join-Path $root 'traversal-source.sqlite') @() @((New-RecordingRow 'traversal' 'recordings/shadow-clip/../../outside.webm' $recordings[1].Sha256)) $traversalSnapshot
  Assert-Throws {
    Copy-PortableSpeakingRecordings -DatabaseSnapshot $traversalSnapshot -RecordingRoot $recordingRoot -DestinationDataRoot (Join-Path $root 'traversal-data') | Out-Null
  } 'Unsafe ShadowingAttempt audioPath'

  $junctionTarget = Join-Path $root 'junction-target'
  New-Item -ItemType Directory -Path $junctionTarget | Out-Null
  [IO.File]::WriteAllBytes((Join-Path $junctionTarget 'attempt.webm'), [Text.Encoding]::UTF8.GetBytes('junction recording'))
  $junctionHash = (Get-FileHash -LiteralPath (Join-Path $junctionTarget 'attempt.webm') -Algorithm SHA256).Hash
  New-Item -ItemType Junction -Path (Join-Path $recordingRoot 'shadow-junction') -Target $junctionTarget | Out-Null
  $junctionSnapshot = Join-Path $root 'junction.sqlite'
  New-Snapshot (Join-Path $root 'junction-source.sqlite') @() @((New-RecordingRow 'junction' 'recordings/shadow-junction/attempt.webm' $junctionHash)) $junctionSnapshot
  Assert-Throws {
    Copy-PortableSpeakingRecordings -DatabaseSnapshot $junctionSnapshot -RecordingRoot $recordingRoot -DestinationDataRoot (Join-Path $root 'junction-data') | Out-Null
  } 'cannot be a junction or symlink'

  Write-Output 'PASS: portable recording completeness, path safety, hashes, deduplication, prior-bundle preservation, and relocation'
} finally {
  if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Recurse -Force }
}
