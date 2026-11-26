$ErrorActionPreference = 'Stop'

Write-Host "Running BloodNet JS/TS workspace checks..."
pnpm check

Write-Host "Running BloodNet Python ML checks..."
$pythonExe = Join-Path $PSScriptRoot "..\..\apps\ml\.venv\Scripts\python.exe"
if (-not (Test-Path $pythonExe)) {
  throw "Python virtualenv not found at $pythonExe"
}
& $pythonExe -m pytest apps/ml/tests
& $pythonExe -m ruff check apps/ml/src apps/ml/tests
