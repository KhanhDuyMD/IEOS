[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [string]$OutputRoot,
  [Parameter(Mandatory = $true)]
  [string]$NodeExe,
  [Parameter(Mandatory = $true)]
  [string]$PythonRoot,
  [Parameter(Mandatory = $true)]
  [string]$ModelPath,
  [switch]$Force
)

$ErrorActionPreference = 'Stop'

function Require-File([string]$Path, [string]$Label) {
  $item = Get-Item -LiteralPath $Path -Force -ErrorAction Stop
  if ($item.PSIsContainer) { throw "$Label must be a file: $Path" }
  if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw "$Label cannot be a junction or symlink: $Path" }
  return $item.FullName
}

function Require-Directory([string]$Path, [string]$Label) {
  $item = Get-Item -LiteralPath $Path -Force -ErrorAction Stop
  if (-not $item.PSIsContainer) { throw "$Label must be a directory: $Path" }
  if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw "$Label cannot be a junction or symlink: $Path" }
  return $item.FullName
}

function Is-Contained([string]$Path, [string]$Root) {
  $prefix = $Root.TrimEnd('\') + '\'
  return $Path.Equals($Root, [StringComparison]::OrdinalIgnoreCase) -or $Path.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)
}

function Assert-PhysicalTree([string]$Path, [string]$Label) {
  $items = @(Get-Item -LiteralPath $Path -Force -ErrorAction Stop) + @(Get-ChildItem -LiteralPath $Path -Recurse -Force -ErrorAction Stop)
  $reparsePoints = @($items | Where-Object { ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 })
  if ($reparsePoints.Count -gt 0) {
    $paths = $reparsePoints | Select-Object -First 8 -ExpandProperty FullName
    throw "$Label contains junctions or symlinks: $($paths -join ', ')"
  }
}

function Copy-DirectoryContents([string]$Source, [string]$Destination) {
  # Replace destination so stale build artifacts cannot survive staging.
  Assert-PhysicalTree $Source 'Source directory'
  $destinationItem = Get-Item -LiteralPath $Destination -Force -ErrorAction SilentlyContinue
  if ($destinationItem) {
    Assert-PhysicalTree $Destination 'Destination directory'
    if (($destinationItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
      throw "Destination cannot be a junction or symlink: $Destination"
    }
    Remove-Item -LiteralPath $Destination -Recurse -Force
  }
  New-Item -ItemType Directory -Path $Destination -Force | Out-Null
  foreach ($item in Get-ChildItem -LiteralPath $Source -Force) {
    Copy-Item -LiteralPath $item.FullName -Destination $Destination -Recurse -Force
  }
}

function Copy-PortableSpeakingRecordings([string]$DatabaseSnapshot, [string]$RecordingRoot, [string]$DestinationDataRoot) {
  $query = 'import json,sqlite3,sys; c=sqlite3.connect(sys.argv[1]); rows=[{''table'':''SpeakingRecording'',''audioPath'':row[0],''metadataJson'':row[1]} for row in c.execute(''SELECT audioPath, metadataJson FROM SpeakingRecording ORDER BY id'').fetchall()]; rows += [{''table'':''ShadowingAttempt'',''audioPath'':row[0],''metadataJson'':row[1]} for row in c.execute(''SELECT audioPath, metadataJson FROM ShadowingAttempt WHERE audioPath IS NOT NULL ORDER BY id'').fetchall()]; print(json.dumps(rows)); c.close()'
  $jsonLines = & py -3 -c $query $DatabaseSnapshot
  if ($LASTEXITCODE -ne 0) { throw 'Could not read recording rows from SQLite snapshot.' }
  try { $rows = @(([string[]]$jsonLines -join [Environment]::NewLine) | ConvertFrom-Json) }
  catch { throw 'Recording rows in SQLite snapshot are invalid JSON.' }

  $recordings = [System.Collections.Generic.Dictionary[string, object]]::new([System.StringComparer]::OrdinalIgnoreCase)
  foreach ($row in $rows) {
    $relativePath = ([string]$row.audioPath).Replace('\', '/')
    if ($relativePath -notmatch '^recordings/[A-Za-z0-9_-]{1,120}/[A-Za-z0-9_-]{1,120}\.(webm|wav|ogg|m4a)$') {
      throw "Unsafe $($row.table) audioPath: $relativePath"
    }
    try { $metadata = [string]$row.metadataJson | ConvertFrom-Json }
    catch { throw "Invalid $($row.table) metadataJson: $relativePath" }
    $expectedHash = [string]$metadata.sha256
    if ($expectedHash -notmatch '^[A-Fa-f0-9]{64}$') { throw "Missing $($row.table) metadata SHA-256: $relativePath" }
    if ($recordings.ContainsKey($relativePath)) {
      if ($recordings[$relativePath].Sha256 -ine $expectedHash) { throw "Conflicting recording hashes: $relativePath" }
      continue
    }
    $recordings[$relativePath] = [pscustomobject]@{ Table = [string]$row.table; RelativePath = $relativePath; Sha256 = $expectedHash; SourcePath = $null }
  }

  if ($recordings.Count -gt 0) {
    $recordingRootPath = Require-Directory $RecordingRoot 'data/recordings'
    foreach ($relativePath in $recordings.Keys) {
      $recording = $recordings[$relativePath]
      $sourcePath = [IO.Path]::GetFullPath((Join-Path $recordingRootPath $relativePath.Substring('recordings/'.Length).Replace('/', '\')))
      if (-not (Is-Contained $sourcePath $recordingRootPath)) { throw "$($recording.Table) path escapes data/recordings: $relativePath" }
      if (-not (Test-Path -LiteralPath $sourcePath -PathType Leaf)) { throw "Missing recording audio file: $relativePath" }
      Require-Directory (Split-Path -Parent $sourcePath) 'Recording directory' | Out-Null
      $sourcePath = Require-File $sourcePath "Recording $relativePath"
      if ((Get-FileHash -LiteralPath $sourcePath -Algorithm SHA256).Hash -ine $recording.Sha256) {
        throw "$($recording.Table) metadata SHA-256 mismatch: $relativePath"
      }
      $recording.SourcePath = $sourcePath
    }
  }

  foreach ($relativePath in ($recordings.Keys | Sort-Object)) {
    $recording = $recordings[$relativePath]
    $destinationPath = Join-Path $DestinationDataRoot $relativePath.Replace('/', '\')
    New-Item -ItemType Directory -Path (Split-Path -Parent $destinationPath) -Force | Out-Null
    Copy-Item -LiteralPath $recording.SourcePath -Destination $destinationPath
    Require-File $destinationPath "staged recording $relativePath" | Out-Null
    if ((Get-FileHash -LiteralPath $destinationPath -Algorithm SHA256).Hash -ine $recording.Sha256) {
      throw "Staged recording SHA-256 mismatch: $relativePath"
    }
    [pscustomobject]@{ RelativePath = $relativePath; Sha256 = $recording.Sha256 }
  }
}

function Publish-PortableOutput([string]$Staging, [string]$Output) {
  $previous = $null
  if (Test-Path -LiteralPath $Output) {
    Assert-PhysicalTree $Output 'Existing portable output'
    $previous = "$Output.__previous_$([guid]::NewGuid().ToString('N'))"
    Move-Item -LiteralPath $Output -Destination $previous | Out-Null
  }
  try { Move-Item -LiteralPath $Staging -Destination $Output | Out-Null }
  catch {
    if (Test-Path -LiteralPath $Output) { Remove-Item -LiteralPath $Output -Recurse -Force }
    if ($previous -and (Test-Path -LiteralPath $previous)) { Move-Item -LiteralPath $previous -Destination $Output | Out-Null }
    throw
  }
  if ($previous -and (Test-Path -LiteralPath $previous)) { Remove-Item -LiteralPath $previous -Recurse -Force -ErrorAction SilentlyContinue }
}

$sourceRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$output = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputRoot)
if ($output.TrimEnd('\').Equals(([IO.Path]::GetPathRoot($output)).TrimEnd('\'), [StringComparison]::OrdinalIgnoreCase)) { throw 'OutputRoot cannot be a drive root.' }
if (Is-Contained $output $sourceRoot) { throw 'OutputRoot must be outside the source workspace.' }
$parent = Split-Path -Parent $output
if (-not (Test-Path -LiteralPath $parent -PathType Container)) { throw "OutputRoot parent does not exist: $parent" }
if (Test-Path -LiteralPath $output) {
  $existing = Get-Item -LiteralPath $output -Force
  if (($existing.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'OutputRoot cannot be a junction or symlink.' }
  if (-not $Force) { throw "OutputRoot exists; pass -Force to replace it: $output" }
  if (-not $existing.PSIsContainer) { throw "OutputRoot must be a directory: $output" }
}

$nodePath = Require-File $NodeExe 'NodeExe'
$pythonPath = Require-Directory $PythonRoot 'PythonRoot'
Require-File (Join-Path $pythonPath 'python.exe') 'PythonRoot\python.exe' | Out-Null
Require-Directory (Join-Path $pythonPath 'Lib\site-packages\faster_whisper') 'PythonRoot\Lib\site-packages\faster_whisper' | Out-Null
$modelPath = Require-Directory $ModelPath 'ModelPath'
foreach ($modelFile in @('config.json', 'model.bin', 'tokenizer.json', 'vocabulary.txt')) {
  Require-File (Join-Path $modelPath $modelFile) "ModelPath\$modelFile" | Out-Null
}

$serverDist = Require-Directory (Join-Path $sourceRoot 'apps\server\dist') 'apps/server/dist'
Require-File (Join-Path $serverDist 'main.js') 'apps/server/dist/main.js' | Out-Null
$webDist = Require-Directory (Join-Path $sourceRoot 'apps\web\dist') 'apps/web/dist'
Require-File (Join-Path $webDist 'index.html') 'apps/web/dist/index.html' | Out-Null
$database = Require-File (Join-Path $sourceRoot 'data\ielts.db') 'data/ielts.db'
$sttScript = Require-File (Join-Path $sourceRoot 'scripts\local_stt.py') 'scripts/local_stt.py'
$sourceCatalog = Require-File (Join-Path $sourceRoot 'content\source_catalog.json') 'content/source_catalog.json'
$portableCatalog = Get-Content -LiteralPath $sourceCatalog -Raw | ConvertFrom-Json
if (-not $portableCatalog.roots -or -not $portableCatalog.files) { throw 'Source catalog is invalid.' }
# ponytail: These three audited clips only; add audio after rights and transcript/answer audit.
$approvedAudio = @(
  [pscustomobject]@{ RelativePath = 'librispeech-listening/2277-149896-0026.flac'; Sha256 = '3909a6c5ae93112518681fcbf0a74df43615a4f88bd6d5cd788775255296e3f6' }
  [pscustomobject]@{ RelativePath = 'librispeech-listening/2277-149896-0001.flac'; Sha256 = 'f9c3371b4d1c6e95e7c01298a26215c2be97bee22c5408885d8d29b6e0e4171c' }
  [pscustomobject]@{ RelativePath = 'minilibrispeech-listening/5694-64038-0001.flac'; Sha256 = '516a135f567b9ea824220da62909ab56b7f4451bd6f3e785503c773f7af0be02' }
)
$audioRoot = Require-Directory ([string]$portableCatalog.roots.'ieos-data-audio') 'source catalog audio root'
$stagedAudio = foreach ($approved in $approvedAudio) {
  $audioEntries = @($portableCatalog.files | Where-Object {
    $_.rootId -eq 'ieos-data-audio' -and
    ([string]$_.relativePath).Replace('\', '/') -eq $approved.RelativePath -and
    $_.kind -eq 'audio'
  })
  if ($audioEntries.Count -ne 1) { throw "Verified local audio must appear exactly once in the source catalog: $($approved.RelativePath)" }
  $audioEntry = $audioEntries[0]
  $audioPath = [IO.Path]::GetFullPath((Join-Path $audioRoot ($approved.RelativePath.Replace('/', '\'))))
  $catalogAudioPath = [IO.Path]::GetFullPath([string]$audioEntry.absolutePath)
  if (-not (Is-Contained $audioPath $audioRoot) -or -not $catalogAudioPath.Equals($audioPath, [StringComparison]::OrdinalIgnoreCase)) {
    throw "Verified local audio path does not match the source catalog: $($approved.RelativePath)"
  }
  $audioSource = Require-File $audioPath 'verified LibriSpeech audio'
  if ($audioEntry.bytes -ne (Get-Item -LiteralPath $audioSource).Length -or
      $audioEntry.sha256 -ine $approved.Sha256 -or
      (Get-FileHash -LiteralPath $audioSource -Algorithm SHA256).Hash -ine $approved.Sha256) {
    throw "Verified local audio failed size or SHA-256 validation: $($approved.RelativePath)"
  }
  [pscustomobject]@{ Entry = $audioEntry; RelativePath = $approved.RelativePath; SourcePath = $audioSource; Sha256 = $approved.Sha256 }
}
$fulltextRoot = Require-Directory (Join-Path $sourceRoot 'data\content\fulltext') 'data/content/fulltext'
$icon = Require-File (Join-Path $sourceRoot 'packaging\ielts-study.ico') 'packaging/ielts-study.ico'
$pnpmCommand = Get-Command pnpm.cmd -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $pnpmCommand) { $pnpmCommand = Get-Command pnpm -ErrorAction SilentlyContinue | Select-Object -First 1 }
if (-not $pnpmCommand) { throw 'pnpm is required for production dependency staging.' }

$staging = $null
$databaseSnapshot = "${output}.__database_snapshot_$([guid]::NewGuid().ToString('N')).sqlite"
$databaseSnapshotCreated = $false
try {
  & py -3 (Join-Path $sourceRoot 'scripts\backup_sqlite.py') $database $databaseSnapshot
  if ($LASTEXITCODE -ne 0) { throw 'SQLite online backup failed; portable staging was not started.' }
  $databaseSnapshotCreated = $true

  $staging = "${output}.__staging_$([guid]::NewGuid().ToString('N'))"
  New-Item -ItemType Directory -Path $staging | Out-Null
  New-Item -ItemType Directory -Path (Join-Path $staging 'apps'), (Join-Path $staging 'data'), (Join-Path $staging 'content'), (Join-Path $staging 'scripts'), (Join-Path $staging 'runtime\node') | Out-Null
  Move-Item -LiteralPath $databaseSnapshot -Destination (Join-Path $staging 'data\ielts.db')
  $databaseSnapshotCreated = $false
  Copy-PortableSpeakingRecordings -DatabaseSnapshot (Join-Path $staging 'data\ielts.db') -RecordingRoot (Join-Path $sourceRoot 'data\recordings') -DestinationDataRoot (Join-Path $staging 'data') | Out-Null
  $serverTarget = Join-Path $staging 'apps\server'
  Push-Location $sourceRoot
  try {
    & $pnpmCommand.Source --filter '@ielts/server' deploy $serverTarget --prod --legacy --config.node-linker=hoisted
    $deployExitCode = $LASTEXITCODE
  }
  finally {
    Pop-Location
  }
  $previousCi = $env:CI
  $env:CI = 'true'
  Push-Location $sourceRoot
  try {
    & $pnpmCommand.Source install --offline --frozen-lockfile
    if ($LASTEXITCODE -ne 0) { throw 'Workspace dependency restore failed after pnpm deploy.' }
  }
  finally {
    Pop-Location
    if ($null -eq $previousCi) { Remove-Item Env:CI -ErrorAction SilentlyContinue } else { $env:CI = $previousCi }
  }
  if ($deployExitCode -ne 0) { throw 'pnpm deploy failed; production dependencies were not staged.' }
  Copy-DirectoryContents $serverDist (Join-Path $serverTarget 'dist')
  $generatedPrisma = Get-ChildItem (Join-Path $sourceRoot 'node_modules\.pnpm') -Directory -Filter '@prisma+client@*' |
    ForEach-Object { Join-Path $_.FullName 'node_modules\.prisma\client' } |
    Where-Object { Test-Path (Join-Path $_ 'default.js') } |
    Select-Object -First 1
  if (-not $generatedPrisma) { throw 'Generated Prisma client not found; run pnpm run db:generate first.' }
  Copy-DirectoryContents $generatedPrisma (Join-Path $serverTarget 'node_modules\.prisma\client')
  Copy-DirectoryContents $webDist (Join-Path $staging 'apps\web\dist')
  $portableCatalog.roots.'ieos-data-audio' = 'data\content\audio'
  foreach ($audio in $stagedAudio) {
    $audio.Entry.absolutePath = Join-Path 'data\content\audio' ($audio.RelativePath.Replace('/', '\'))
  }
  $catalogJson = $portableCatalog | ConvertTo-Json -Depth 10
  [IO.File]::WriteAllText((Join-Path $staging 'content\source_catalog.json'), $catalogJson, [System.Text.UTF8Encoding]::new($false))
  foreach ($audio in $stagedAudio) {
    $audioRelativePath = $audio.RelativePath.Replace('/', '\')
    $stagedAudioPath = Join-Path $staging (Join-Path 'data\content\audio' $audioRelativePath)
    New-Item -ItemType Directory -Path (Split-Path -Parent $stagedAudioPath) -Force | Out-Null
    Copy-Item -LiteralPath $audio.SourcePath -Destination $stagedAudioPath -Force
    Require-File $stagedAudioPath 'staged LibriSpeech audio' | Out-Null
    if ((Get-FileHash -LiteralPath $stagedAudioPath -Algorithm SHA256).Hash -ine $audio.Sha256) {
      throw "Staged local audio failed SHA-256 validation: $($audio.RelativePath)"
    }
  }
  Copy-DirectoryContents $fulltextRoot (Join-Path $staging 'data\content\fulltext')
  Copy-Item -LiteralPath $sttScript -Destination (Join-Path $staging 'scripts\local_stt.py') -Force
  Copy-Item -LiteralPath $nodePath -Destination (Join-Path $staging 'runtime\node\node.exe') -Force
  Copy-DirectoryContents $pythonPath (Join-Path $staging 'runtime\python')
  Copy-DirectoryContents $modelPath (Join-Path $staging 'runtime\whisper-base')
  $launcher = Join-Path $staging 'IELTSCompass.exe'
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $sourceRoot 'packaging\build-exe.ps1') -OutputPath $launcher
  if ($LASTEXITCODE -ne 0) { throw 'Launcher compilation failed.' }
  Require-File $launcher 'staged IELTSCompass.exe' | Out-Null
  New-Item -ItemType Directory -Path (Join-Path $staging 'packaging') | Out-Null
  Copy-Item -LiteralPath $icon -Destination (Join-Path $staging 'packaging\ielts-study.ico') -Force

  $serverNodeModules = Join-Path $serverTarget 'node_modules'
  Require-Directory $serverNodeModules 'staged server/node_modules' | Out-Null
  $reparsePoints = @(Get-ChildItem -LiteralPath $staging -Recurse -Force -ErrorAction Stop |
    Where-Object { ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 })
  if ($reparsePoints.Count -gt 0) {
    $paths = $reparsePoints | Select-Object -ExpandProperty FullName
    throw "Portable staging contains junctions or symlinks: $($paths -join ', ')"
  }

  $manifestPath = Join-Path $staging 'portable-manifest.json'
  $files = @(Get-ChildItem -LiteralPath $staging -Recurse -File | Where-Object { $_.FullName -ne $manifestPath } | ForEach-Object {
    $relativePath = $_.FullName.Substring($staging.Length).TrimStart('\')
    $mutable = $relativePath -eq 'data\ielts.db'
    $sha256 = if ($mutable) { $null } else { (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash }
    [ordered]@{
      path = $relativePath
      bytes = $_.Length
      mutable = $mutable
      sha256 = $sha256
    }
  })
  foreach ($audio in $stagedAudio) {
    $audioManifestPath = Join-Path 'data\content\audio' ($audio.RelativePath.Replace('/', '\'))
    $audioManifestEntries = @($files | Where-Object { $_.path -eq $audioManifestPath })
    if ($audioManifestEntries.Count -ne 1 -or $audioManifestEntries[0].sha256 -ine $audio.Sha256) {
      throw "Portable manifest does not contain the verified audio hash: $($audio.RelativePath)"
    }
  }
  [ordered]@{
    schemaVersion = 1
    generatedAtUtc = [DateTime]::UtcNow.ToString('o')
    files = $files
  } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $manifestPath -Encoding UTF8

  Publish-PortableOutput -Staging $staging -Output $output
  Write-Output "Portable folder built: $output"
}
catch {
  if ($staging -and (Test-Path -LiteralPath $staging)) { Remove-Item -LiteralPath $staging -Recurse -Force }
  if ($databaseSnapshotCreated -and (Test-Path -LiteralPath $databaseSnapshot)) { Remove-Item -LiteralPath $databaseSnapshot -Force }
  throw
}
