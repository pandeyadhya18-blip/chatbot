$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$ai = Join-Path $root '.local-ai'
$runtime = Join-Path $ai 'runtime'
$model = Join-Path $ai 'qwen3-4b.gguf'
$zip = Join-Path $ai 'llama.zip'
New-Item -ItemType Directory -Force -Path $ai | Out-Null

if (-not (Test-Path -LiteralPath (Join-Path $runtime 'llama-server.exe'))) {
  curl.exe -L --fail --retry 3 --output $zip 'https://github.com/ggml-org/llama.cpp/releases/download/b13792/llama-b13792-bin-win-cpu-x64.zip'
  if ($LASTEXITCODE -ne 0) { throw 'Runtime download nahi hua.' }
  Expand-Archive -LiteralPath $zip -DestinationPath $runtime -Force
}

$expectedSize = 2497281120
if (-not (Test-Path -LiteralPath $model) -or (Get-Item -LiteralPath $model).Length -ne $expectedSize) {
  curl.exe -L --fail --retry 3 --continue-at - --output $model 'https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/6823cbe023756796ec86dc37864be826bfcd9fde/Qwen3-4B-Instruct-2507-Q4_K_M.gguf'
  if ($LASTEXITCODE -ne 0 -or (Get-Item -LiteralPath $model).Length -ne $expectedSize) {
    throw 'Model download poora nahi hua. Script dobara chalao.'
  }
}
Write-Host 'Local model ready hai. Ab node server.js chala sakte ho.'
