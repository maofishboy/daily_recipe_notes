param(
  [Parameter(Mandatory = $true)]
  [string]$Message
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

if (-not (Test-Path ".git")) {
  throw "Git repository not initialized. Run 'git init' first."
}

$timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
$entry = @"

- Checkpoint: `$Message`
- What changed: manual checkpoint
- Verification status: not recorded
- Timestamp: $timestamp
"@

Add-Content -Path "docs/CHECKPOINTS.md" -Value $entry

git add -A
git commit -m "checkpoint: $Message"
