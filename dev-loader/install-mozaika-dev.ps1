# =============================================================================
# Mozaika Browser — Zero-Storage Dev-Mode Hot Loader Installer
# Installs mozaika-dev-loader.uc.mjs & speed/privacy user.js ONLY into isolated
# local development profile (.dev-profile). Never modifies Zen Browser or system Firefox!
# =============================================================================

$ErrorActionPreference = "Stop"

$MozaikaRoot = Split-Path -Parent $PSScriptRoot
$LoaderScript = Join-Path $PSScriptRoot "mozaika-dev-loader.uc.mjs"
$SpeedPrivacyPrefs = Join-Path $MozaikaRoot "src\browser\app\profile\mozaika-speed-privacy.js"
$FxAutoconfigUtils = "E:\B Projects\fx-autoconfig-src\fx-autoconfig-master\profile\chrome\utils"

Write-Host "===================================================================" -ForegroundColor Cyan
Write-Host "  Mozaika Browser — Isolated Dev Profile Setup (.dev-profile)" -ForegroundColor Cyan
Write-Host "===================================================================" -ForegroundColor Cyan

$ProfileDir = Join-Path $MozaikaRoot ".dev-profile"
$ChromeDir = Join-Path $ProfileDir "chrome"
$JsDir = Join-Path $ChromeDir "JS"
$UtilsDir = Join-Path $ChromeDir "utils"

New-Item -ItemType Directory -Force -Path $JsDir | Out-Null

# Ensure fx-autoconfig utils exist in .dev-profile/chrome/utils
if ((Test-Path $FxAutoconfigUtils) -and -not (Test-Path (Join-Path $UtilsDir "boot.sys.mjs"))) {
    New-Item -ItemType Directory -Force -Path $UtilsDir | Out-Null
    Copy-Item -Path (Join-Path $FxAutoconfigUtils "*") -Destination $UtilsDir -Recurse -Force
    Write-Host "  [+] Installed fx-autoconfig utils into .dev-profile" -ForegroundColor DarkGray
}

# Copy live hot-loader bootstrapper
Copy-Item -Path $LoaderScript -Destination (Join-Path $JsDir "mozaika-dev-loader.uc.mjs") -Force
Write-Host "  [+] Mounted Mozaika Hot-Loader in: .dev-profile" -ForegroundColor Green

# Install Mozaika Speed & Privacy user.js if not already present
$UserJsPath = Join-Path $ProfileDir "user.js"
Copy-Item -Path $SpeedPrivacyPrefs -Destination (Join-Path $ProfileDir "mozaika-speed-privacy.js") -Force
if (-not (Test-Path $UserJsPath)) {
    Copy-Item -Path $SpeedPrivacyPrefs -Destination $UserJsPath -Force
    Write-Host "  [+] Applied Betterfox + Arkenfox user.js to: .dev-profile" -ForegroundColor Green
}

# Clear startupCache in .dev-profile if present
$StartupCache = Join-Path $ProfileDir "startupCache"
if (Test-Path $StartupCache) {
    Remove-Item -Path $StartupCache -Recurse -Force -ErrorAction SilentlyContinue
    Write-Host "  [*] Cleared startupCache for .dev-profile" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Mozaika Dev-Mode Hot Loader installed in isolated .dev-profile!" -ForegroundColor Cyan
Write-Host "Live Source Directory: $MozaikaRoot\src" -ForegroundColor Gray
Write-Host ""
Write-Host "Active Mozaika Controls:" -ForegroundColor White
Write-Host "  - Ctrl + Arrow Keys (Up/Down/Left/Right) : Pan Camera across 2D Spatial Table"
Write-Host "  - Ctrl + Alt + Arrow Keys                : Move / Swap Active Tab on 2D Table"
Write-Host "  - Ctrl + Shift + Space                   : Bird's-Eye 2D Table Canvas Overview"
Write-Host "  - Alt + V / Alt + H / Alt + Shift + G    : Hyprland 2-Pane & 2x2 Quad Split Modes"
Write-Host "  - Alt + G                                : Auto-Pack Open Tabs into 2D Grid"
Write-Host "  - Ctrl + K (or Alt + Space)              : Unified Mozaika Command Palette"
Write-Host "  - Alt + P / Alt + R                      : Floating Peek Window / Reset Pinned URL"
Write-Host "  - Ctrl + Alt + R                         : Instant Hot-Reload from src/"
