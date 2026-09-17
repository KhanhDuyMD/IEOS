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
$fulltextRoot = Require-Directory (Join-Path $sourceRoot 'data\content\fulltext') 'data/content/fulltext'
$icon = Require-File (Join-Path $sourceRoot 'packaging\ielts-study.ico') 'packaging/ielts-study.ico'
$pnpmCommand = Get-Command pnpm.cmd -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $pnpmCommand) { $pnpmCommand = Get-Command pnpm -ErrorAction SilentlyContinue | Select-Object -First 1 }
if (-not $pnpmCommand) { throw 'pnpm is required for production dependency staging.' }

$staging = "$output.__staging_$([guid]::NewGuid().ToString('N'))"
New-Item -ItemType Directory -Path $staging | Out-Null
try {
  New-Item -ItemType Directory -Path (Join-Path $staging 'apps'), (Join-Path $staging 'data'), (Join-Path $staging 'content'), (Join-Path $staging 'scripts'), (Join-Path $staging 'runtime\node') | Out-Null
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
  Copy-Item -LiteralPath $database -Destination (Join-Path $staging 'data\ielts.db') -Force
  Copy-Item -LiteralPath $sourceCatalog -Destination (Join-Path $staging 'content\source_catalog.json') -Force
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
  [ordered]@{
    schemaVersion = 1
    generatedAtUtc = [DateTime]::UtcNow.ToString('o')
    files = $files
  } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $manifestPath -Encoding UTF8

  if (Test-Path -LiteralPath $output) { Remove-Item -LiteralPath $output -Recurse -Force }
  Move-Item -LiteralPath $staging -Destination $output
  Write-Output "Portable folder built: $output"
}
catch {
  if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath $staging -Recurse -Force }
  throw
}
