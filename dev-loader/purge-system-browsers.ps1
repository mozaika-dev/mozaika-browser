# =============================================================================
# Mozaika Browser — System Browsers Isolation Cleanup
# Removes Mozaika loader and overrides from Zen Browser and system Firefox profiles.
# Mozaika must run ONLY in .runtime\firefox-dev with .dev-profile!
# =============================================================================

$ErrorActionPreference = "Continue"

Write-Host "Purging Mozaika injections from Zen Browser..." -ForegroundColor Cyan

# 1. Clean Zen Browser profiles
$ZenProfileRoot = Join-Path $env:APPDATA "zen\Profiles"
if (Test-Path $ZenProfileRoot) {
    Get-ChildItem -Path $ZenProfileRoot -Directory | ForEach-Object {
        $pDir = $_.FullName
        Write-Host "  Checking Zen profile: $($_.Name)" -ForegroundColor Gray

        # Remove mozaika-dev-loader.uc.mjs
        $loader = Join-Path $pDir "chrome\JS\mozaika-dev-loader.uc.mjs"
        if (Test-Path $loader) {
            Remove-Item -Path $loader -Force
            Write-Host "    [-] Removed mozaika-dev-loader.uc.mjs" -ForegroundColor Yellow
        }

        # Remove mozaika-speed-privacy.js
        $speed = Join-Path $pDir "mozaika-speed-privacy.js"
        if (Test-Path $speed) {
            Remove-Item -Path $speed -Force
            Write-Host "    [-] Removed mozaika-speed-privacy.js" -ForegroundColor Yellow
        }

        # Remove mozaika.* preferences from prefs.js
        $prefsFile = Join-Path $pDir "prefs.js"
        if (Test-Path $prefsFile) {
            $lines = Get-Content -Path $prefsFile
            $filtered = $lines | Where-Object { $_ -notmatch 'user_pref\("mozaika\.' }
            if ($filtered.Count -ne $lines.Count) {
                Set-Content -Path $prefsFile -Value $filtered -Encoding UTF8
                Write-Host "    [-] Cleaned mozaika preferences from prefs.js" -ForegroundColor Yellow
            }
        }
    }
}

# 2. Clear Zen startupCache in LocalAppData
$ZenLocalRoot = Join-Path $env:LOCALAPPDATA "zen\Profiles"
if (Test-Path $ZenLocalRoot) {
    Get-ChildItem -Path $ZenLocalRoot -Directory | ForEach-Object {
        $sc = Join-Path $_.FullName "startupCache"
        if (Test-Path $sc) {
            Remove-Item -Path $sc -Recurse -Force -ErrorAction SilentlyContinue
            Write-Host "  [*] Purged startupCache for Zen profile: $($_.Name)" -ForegroundColor Green
        }
    }
}

Write-Host "`nPurging Mozaika injections from system Firefox..." -ForegroundColor Cyan

# 3. Clean system Firefox profiles
$FxProfileRoot = Join-Path $env:APPDATA "Mozilla\Firefox\Profiles"
if (Test-Path $FxProfileRoot) {
    Get-ChildItem -Path $FxProfileRoot -Directory | ForEach-Object {
        $pDir = $_.FullName
        Write-Host "  Checking Firefox profile: $($_.Name)" -ForegroundColor Gray

        $loader = Join-Path $pDir "chrome\JS\mozaika-dev-loader.uc.mjs"
        if (Test-Path $loader) {
            Remove-Item -Path $loader -Force
            Write-Host "    [-] Removed mozaika-dev-loader.uc.mjs" -ForegroundColor Yellow
        }

        $speed = Join-Path $pDir "mozaika-speed-privacy.js"
        if (Test-Path $speed) {
            Remove-Item -Path $speed -Force
            Write-Host "    [-] Removed mozaika-speed-privacy.js" -ForegroundColor Yellow
        }

        $prefsFile = Join-Path $pDir "prefs.js"
        if (Test-Path $prefsFile) {
            $lines = Get-Content -Path $prefsFile
            $filtered = $lines | Where-Object { $_ -notmatch 'user_pref\("mozaika\.' }
            if ($filtered.Count -ne $lines.Count) {
                Set-Content -Path $prefsFile -Value $filtered -Encoding UTF8
                Write-Host "    [-] Cleaned mozaika preferences from prefs.js" -ForegroundColor Yellow
            }
        }
    }
}

# 4. Clear Firefox startupCache in LocalAppData
$FxLocalRoot = Join-Path $env:LOCALAPPDATA "Mozilla\Firefox\Profiles"
if (Test-Path $FxLocalRoot) {
    Get-ChildItem -Path $FxLocalRoot -Directory | ForEach-Object {
        $sc = Join-Path $_.FullName "startupCache"
        if (Test-Path $sc) {
            Remove-Item -Path $sc -Recurse -Force -ErrorAction SilentlyContinue
            Write-Host "  [*] Purged startupCache for Firefox profile: $($_.Name)" -ForegroundColor Green
        }
    }
}

Write-Host "`nIsolation cleanup complete! Zen Browser and system Firefox are 100% clean." -ForegroundColor Green
