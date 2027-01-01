# Выкладка сборки POS Droid в GitHub Releases.
#
# Релизы читает POS agent: по кнопке «Эмулятор» он тянет latest.json, скачивает
# setup.exe и сверяет sha256. Без latest.json установка из приложения невозможна,
# поэтому скрипт всегда кладёт его рядом с установщиком.
param(
  [switch]$Build,          # сначала собрать (npm run tauri:build)
  [string]$Notes = "",     # текст релиза
  [switch]$DryRun          # показать latest.json и ничего не отправлять
)

$ErrorActionPreference = "Stop"
$repo = "reznikov73/POS-droid"
$root = $PSScriptRoot
Set-Location $root

$conf = Get-Content (Join-Path $root "src-tauri\tauri.conf.json") -Raw | ConvertFrom-Json
$ver = $conf.version
$setup = Join-Path $root "src-tauri\target\release\bundle\nsis\POS Droid_${ver}_x64-setup.exe"

if ($Build) { npm run tauri:build }

if (-not (Test-Path $setup)) {
  throw "Нет готового установщика: $setup`nЗапустите с ключом -Build (нужны Node.js 20+ и Rust)."
}

$hash = (Get-FileHash $setup -Algorithm SHA256).Hash.ToLowerInvariant()
$size = (Get-Item $setup).Length
if (-not $Notes) { $Notes = "POS Droid $ver" }

# latest.json — артефакт релиза, в git он не лежит: пишем во временную папку.
$latestPath = Join-Path $env:TEMP "posdroid-latest.json"
[pscustomobject]@{
  version = $ver
  file    = Split-Path $setup -Leaf
  sha256  = $hash
  size    = $size
  notes   = $Notes
  date    = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
} | ConvertTo-Json | ForEach-Object {
  # Без BOM: PowerShell 5.1 по умолчанию приклеивает его к файлу, а JSON.parse
  # на файле со BOM внутри POS agent падает.
  [System.IO.File]::WriteAllText($latestPath, $_, (New-Object System.Text.UTF8Encoding($false)))
}

Write-Host "=== latest.json -> $latestPath ==="
Get-Content $latestPath
Write-Host "=== установщик: $setup ($([math]::Round($size/1MB,1)) МБ) ==="

if ($DryRun) {
  Write-Host "[DryRun] gh release upload не запускался."
  return
}

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
  throw "Не найден gh CLI. Поставьте https://cli.github.com и выполните один раз: gh auth login"
}

$tag = "v$ver"
& gh release view $tag -R $repo *> $null
if ($LASTEXITCODE -eq 0) {
  & gh release upload $tag "$setup" "$latestPath" -R $repo --clobber
} else {
  & gh release create $tag "$setup" "$latestPath" -R $repo --title "POS Droid $ver" --notes $notes --latest
}
if ($LASTEXITCODE -ne 0) { throw "gh завершился с кодом $LASTEXITCODE" }

Write-Host "Готово: https://github.com/$repo/releases/tag/$tag"
Write-Host "Проверить: curl -L https://github.com/$repo/releases/latest/download/latest.json"
