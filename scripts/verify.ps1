# Verification gate for Windows.
# The desktop runtime is Electron: it does not expose a process exit code to the
# parent shell, so this gate checks the "RESULT: PASS" line each script prints.
# Do not pipe a child stdout (the sandbox denies named pipes) - redirect instead.
# Usage: pwsh -File scripts/verify.ps1   (PowerShell 7; 5.1 cannot spawn here)
$ErrorActionPreference = "Stop"
$env:ELECTRON_RUN_AS_NODE = "1"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$steps = @(
  @{ name = "tests";          script = "scripts/run-tests.mjs" },
  @{ name = "audit-hardcode"; script = "scripts/audit-no-hardcode.mjs" },
  @{ name = "audit-layering"; script = "scripts/audit-layering.mjs" },
  @{ name = "self-test";      script = "scripts/self-test.mjs" },
  @{ name = "audit-network";  script = "scripts/audit-network.mjs" },
  @{ name = "audit-fs";       script = "scripts/audit-fs.mjs" }
)

$results = [ordered]@{}
$failed = @()
foreach ($step in $steps) {
  Write-Host ("=== " + $step.name + " ===")
  $out = Join-Path $env:TEMP ("ctx-kernel-verify-" + $step.name + ".txt")
  $err = $out + ".err"
  Remove-Item $out, $err -ErrorAction SilentlyContinue
  Start-Process -FilePath $env:DSH_NODE_EXECUTABLE -ArgumentList @($step.script) -WorkingDirectory $root -Wait -NoNewWindow -RedirectStandardOutput $out -RedirectStandardError $err | Out-Null
  $text = (Get-Content $out -Raw) + (Get-Content $err -Raw)
  Write-Host $text
  if ($text -match "RESULT: PASS") { $results[$step.name] = "PASS" }
  else { $results[$step.name] = "FAIL"; $failed += $step.name }
}

$summary = [ordered]@{}
$summary["steps"] = @($steps | ForEach-Object { $_.name })
$summary["results"] = $results
$summary["failed"] = $failed.Count
$summary["total"] = $steps.Count
Write-Host ("SUMMARY: " + ($summary | ConvertTo-Json -Compress -Depth 4))

if ($failed.Count -gt 0) {
  Write-Host ("GATE: FAIL (" + ($failed -join ", ") + ")")
  exit 1
}
Write-Host "GATE: PASS"
exit 0