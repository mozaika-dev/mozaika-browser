# =============================================================================
# Mozaika Browser — Isolated Standalone Dev Instance Launcher
# Uses E:\B Projects\mozaika\.runtime\firefox-dev\firefox.exe (Zero Admin/UAC!)
# Launches with -profile "E:\B Projects\mozaika\.dev-profile" --no-remote
# =============================================================================

$ErrorActionPreference = "Stop"

# Allow privileged WebDriver BiDi chrome access for Firefox DevTools MCP
$env:MOZ_REMOTE_ALLOW_SYSTEM_ACCESS = "1"
[Environment]::SetEnvironmentVariable("MOZ_REMOTE_ALLOW_SYSTEM_ACCESS", "1", "User")

$MozaikaRoot = Split-Path -Parent $PSScriptRoot
$RuntimeDir = Join-Path $MozaikaRoot ".runtime\firefox-dev"
$RuntimeExe = Join-Path $RuntimeDir "firefox.exe"

# Gracefully close any running instance of our isolated runtime first so SessionStore writes cleanly
$RuntimeMozExe = Join-Path $RuntimeDir "mozaika.exe"
$runningTargets = @(Get-Process -Name "firefox","mozaika" -ErrorAction SilentlyContinue | Where-Object {
    $_.Path -eq $RuntimeExe -or $_.Path -eq $RuntimeMozExe
})
if ($runningTargets.Count -gt 0) {
    foreach ($p in $runningTargets) {
        try { [void]$p.CloseMainWindow() } catch {}
    }
    for ($i = 0; $i -lt 25; $i++) {
        $still = @(Get-Process -Name "firefox","mozaika" -ErrorAction SilentlyContinue | Where-Object {
            $_.Path -eq $RuntimeExe -or $_.Path -eq $RuntimeMozExe
        })
        if ($still.Count -eq 0) { break }
        Start-Sleep -Milliseconds 200
    }
    Get-Process -Name "firefox","mozaika" -ErrorAction SilentlyContinue | Where-Object {
        $_.Path -eq $RuntimeExe -or $_.Path -eq $RuntimeMozExe
    } | Stop-Process -Force -ErrorAction SilentlyContinue
}

# Auto-provision portable Firefox Dev Edition runtime if not yet copied
if (-not (Test-Path $RuntimeExe)) {
    $SysFxDev = "C:\Program Files\Firefox Developer Edition"
    if (Test-Path "$SysFxDev\firefox.exe") {
        Write-Host "Provisioning local Mozaika runtime from Firefox Developer Edition..." -ForegroundColor Cyan
        New-Item -ItemType Directory -Force -Path $RuntimeDir | Out-Null
        Copy-Item -Path "$SysFxDev\*" -Destination $RuntimeDir -Recurse -Force
    }
}

# Ensure Mozaika AutoConfig (config.js), Enterprise Policies, Branding & Taskbar Icon are applied
if (Test-Path $RuntimeExe) {
    New-Item -ItemType Directory -Force -Path (Join-Path $RuntimeDir "defaults\pref") | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $RuntimeDir "distribution") | Out-Null
    Copy-Item -Path (Join-Path $PSScriptRoot "config.js") -Destination (Join-Path $RuntimeDir "config.js") -Force
    Copy-Item -Path (Join-Path $PSScriptRoot "config-prefs.js") -Destination (Join-Path $RuntimeDir "defaults\pref\config-prefs.js") -Force
    Copy-Item -Path (Join-Path $PSScriptRoot "autoconfig.js") -Destination (Join-Path $RuntimeDir "defaults\pref\autoconfig.js") -Force
    Copy-Item -Path (Join-Path $MozaikaRoot "src\browser\app\distribution\policies.json") -Destination (Join-Path $RuntimeDir "distribution\policies.json") -Force

    # Discard any staged Firefox update that would revert runtime icons/binaries
    $UpdatedDir = Join-Path $RuntimeDir "updated"
    if (Test-Path $UpdatedDir) {
        Remove-Item -Path $UpdatedDir -Recurse -Force -ErrorAction SilentlyContinue
    }

    # Bind TaskBarIDs to Mozaika's dedicated AppUserModelID and clear conflicting Firefox Start Menu shortcut
    $MozaikaAppId = "Mozaika.Browser.App.0.1.0"
    foreach ($regPath in @(
        "HKCU:\Software\Mozilla\Mozaika\TaskBarIDs",
        "HKCU:\Software\Mozilla\Firefox\TaskBarIDs"
    )) {
        if (-not (Test-Path $regPath)) {
            New-Item -Path $regPath -Force | Out-Null
        }
        Set-ItemProperty -Path $regPath -Name $RuntimeDir -Value $MozaikaAppId
    }
    $PerUserFxLnk = Join-Path ([Environment]::GetFolderPath("Programs")) "Firefox Developer Edition.lnk"
    if (Test-Path $PerUserFxLnk) {
        try {
            $wsh = New-Object -ComObject WScript.Shell
            $sc = $wsh.CreateShortcut($PerUserFxLnk)
            if ($sc.TargetPath -and $sc.TargetPath.StartsWith($RuntimeDir, [System.StringComparison]::OrdinalIgnoreCase)) {
                Remove-Item -Path $PerUserFxLnk -Force -ErrorAction SilentlyContinue
            }
        } catch {}
    }

    # Re-apply Mozaika PE taskbar icon & application.ini branding if missing or reset by runtime update
    $IcoPath = Join-Path $MozaikaRoot "branding\mozaika.ico"
    $RootMasterPng = Join-Path $MozaikaRoot "mosaic_globe_icon.png"
    if ((-not (Test-Path $IcoPath)) -or ((Test-Path $RootMasterPng) -and ((Get-Item $RootMasterPng).LastWriteTimeUtc -gt (Get-Item $IcoPath).LastWriteTimeUtc))) {
        python (Join-Path $MozaikaRoot "tools\generate-icon.py") | Out-Null
    }
    if (Test-Path $IcoPath) {
        $StampFile = Join-Path $RuntimeDir ".mozaika-icon-stamp"
        $fxInfo = Get-Item $RuntimeExe
        $CurrentStamp = "$($fxInfo.Length)-$($fxInfo.LastWriteTimeUtc.Ticks)-$((Get-Item $IcoPath).LastWriteTimeUtc.Ticks)"
        $SavedStamp = if (Test-Path $StampFile) { (Get-Content $StampFile -Raw).Trim() } else { "" }
        if ($SavedStamp -ne $CurrentStamp) {
            $RuntimeMozExe = Join-Path $RuntimeDir "mozaika.exe"
            Copy-Item -Path $RuntimeExe -Destination $RuntimeMozExe -Force
            python (Join-Path $MozaikaRoot "tools\patch-runtime-icon.py") $RuntimeExe $IcoPath | Out-Null
            python (Join-Path $MozaikaRoot "tools\patch-runtime-icon.py") $RuntimeMozExe $IcoPath | Out-Null
            $fxInfoNew = Get-Item $RuntimeExe
            $NewStamp = "$($fxInfoNew.Length)-$($fxInfoNew.LastWriteTimeUtc.Ticks)-$((Get-Item $IcoPath).LastWriteTimeUtc.Ticks)"
            Set-Content -Path $StampFile -Value $NewStamp -NoNewline
        }
    }
    $AppIni = Join-Path $RuntimeDir "application.ini"
    if (Test-Path $AppIni) {
        $iniContent = Get-Content -Path $AppIni -Raw
        $iniContent = $iniContent -replace "(?m)^Name=.*$", "Name=Mozaika"
        $iniContent = $iniContent -replace "(?m)^RemotingName=.*$", "RemotingName=mozaika"
        $iniContent = $iniContent -replace "(?m)^Vendor=.*$", "Vendor=Mozaika"
        $iniContent = $iniContent -replace "(?m)^CodeName=.*$", "CodeName=Mozaika Browser"
        Set-Content -Path $AppIni -Value $iniContent -NoNewline
    }
}

$DevProfile = Join-Path $MozaikaRoot ".dev-profile"
$ChromeDir = Join-Path $DevProfile "chrome"
$JsDir = Join-Path $ChromeDir "JS"

$LoaderScript = Join-Path $PSScriptRoot "mozaika-dev-loader.uc.mjs"
$SpeedPrivacyPrefs = Join-Path $MozaikaRoot "src\browser\app\profile\mozaika-speed-privacy.js"

New-Item -ItemType Directory -Force -Path $JsDir | Out-Null
Copy-Item -Path $LoaderScript -Destination (Join-Path $JsDir "mozaika-dev-loader.uc.mjs") -Force
# Strip mozaika.theme.*, sidebar.main.tools, and dock/tabbar position overrides from user.js so user choices persist in prefs.js
$FilteredUserPrefs = [string[]](Get-Content -Path $SpeedPrivacyPrefs | Where-Object { $_ -notmatch '^\s*user_pref\("(mozaika\.theme\.|sidebar\.main\.tools"|sidebar\.verticalTabs"|sidebar\.position_start"|mozaika\.tabbar\.)' })
[System.IO.File]::WriteAllLines((Join-Path $DevProfile "user.js"), $FilteredUserPrefs)

# Enable Browser Chrome DevTools, Revamped Sidebar, and Native Split View
# NOTE: Do NOT hardcode sidebar.verticalTabs here — Left/Right/Top/Bottom dock position must persist in prefs.js.
Add-Content -Path (Join-Path $DevProfile "user.js") -Value @"

// Developer Edition Chrome Debugging, Revamped Sidebar & Native Split View
user_pref("devtools.chrome.enabled", true);
user_pref("devtools.debugger.remote-enabled", true);
user_pref("devtools.debugger.prompt-connection", false);
user_pref("marionette.enabled", true);
user_pref("marionette.port", 2828);
user_pref("remote.active-protocols", 3);
user_pref("xpinstall.signatures.required", false);
user_pref("sidebar.revamp", true);
user_pref("browser.tabs.splitView.enabled", true);
user_pref("browser.startup.homepage_override.mstone", "ignore");
user_pref("datareporting.policy.firstRunURL", "");
user_pref("trailhead.firstrun.didSeeAboutWelcome", true);
user_pref("browser.aboutwelcome.enabled", false);
user_pref("browser.shell.customIcon.enabled", false);
user_pref("app.update.enabled", false);
user_pref("app.update.auto", false);
user_pref("mozaika.dev.hotReload", true);
"@

# Remove startupCache inside isolated profile so changes take effect immediately
$StartupCache = Join-Path $DevProfile "startupCache"
if (Test-Path $StartupCache) {
    Remove-Item -Path $StartupCache -Recurse -Force -ErrorAction SilentlyContinue
}

# Clear previous runtime log
$LogFile = Join-Path $MozaikaRoot "mozaika-runtime.log"
if (Test-Path $LogFile) {
    Remove-Item -Path $LogFile -Force -ErrorAction SilentlyContinue
}

if (Test-Path $RuntimeExe) {
    Write-Host "Launching Mozaika Dev Browser (with Marionette & Remote Debugging): $RuntimeExe" -ForegroundColor Green
    $CmdLine = "cmd.exe /c `"set MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1&& start `"`" `"$RuntimeExe`" -profile `"$DevProfile`" --no-remote --marionette --remote-debugging-port 9222 -purgecaches https://example.org https://wikipedia.org https://duckduckgo.com https://news.ycombinator.com`""
    try {
        Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
            CommandLine = $CmdLine
            CurrentDirectory = $MozaikaRoot
        } | Out-Null
    } catch {
        Start-Process -FilePath $RuntimeExe -ArgumentList @(
            "-profile", $DevProfile,
            "--no-remote",
            "--marionette",
            "--remote-debugging-port", "9222",
            "-purgecaches",
            "https://example.org",
            "https://wikipedia.org",
            "https://duckduckgo.com",
            "https://news.ycombinator.com"
        ) -WorkingDirectory $MozaikaRoot
    }
} else {
    Write-Host "No Firefox binary found!" -ForegroundColor Red
}
