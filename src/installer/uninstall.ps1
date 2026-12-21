# ==============================================================================
# Mozaika Browser — Per-User Uninstaller
# ==============================================================================
param(
    [string]$InstallDir = $PSScriptRoot,
    [switch]$Silent
)

$ErrorActionPreference = "SilentlyContinue"
Add-Type -AssemblyName System.Windows.Forms | Out-Null

if (-not $Silent) {
    $confirm = [System.Windows.Forms.MessageBox]::Show(
        "Are you sure you want to uninstall Mozaika Browser from:`n$InstallDir?",
        "Uninstall Mozaika Browser",
        [System.Windows.Forms.MessageBoxButtons]::YesNo,
        [System.Windows.Forms.MessageBoxIcon]::Question
    )
    if ($confirm -ne [System.Windows.Forms.DialogResult]::Yes) {
        exit 0
    }
}

$removeProfile = $false
$profileDir = Join-Path ([Environment]::GetFolderPath("LocalApplicationData")) "Mozaika\Profile"
if (-not $Silent -and (Test-Path $profileDir)) {
    $profConfirm = [System.Windows.Forms.MessageBox]::Show(
        "Also delete your Mozaika browsing profile (bookmarks, spaces, tabs, settings)?`n`nChoose No to keep your data for future reinstalls.",
        "Uninstall Mozaika Browser",
        [System.Windows.Forms.MessageBoxButtons]::YesNo,
        [System.Windows.Forms.MessageBoxIcon]::Question,
        [System.Windows.Forms.MessageBoxDefaultButton]::Button2
    )
    $removeProfile = ($profConfirm -eq [System.Windows.Forms.DialogResult]::Yes)
}

# Close any running Mozaika processes inside InstallDir
$runtimeDir = Join-Path $InstallDir "mozaika-core"
Get-Process -Name "mozaika","firefox" -ErrorAction SilentlyContinue | ForEach-Object {
    try {
        if ($_.Path -and $_.Path.StartsWith($InstallDir, [System.StringComparison]::OrdinalIgnoreCase)) {
            $_.CloseMainWindow() | Out-Null
            if (-not $_.WaitForExit(3000)) { $_.Kill() }
        }
    } catch {}
}

# Remove shortcuts
foreach ($lnk in @(
    (Join-Path ([Environment]::GetFolderPath("Desktop")) "Mozaika.lnk"),
    (Join-Path ([Environment]::GetFolderPath("Programs")) "Mozaika.lnk"),
    (Join-Path ([Environment]::GetFolderPath("Programs")) "Mozaika Private.lnk")
)) {
    if (Test-Path $lnk) { Remove-Item -LiteralPath $lnk -Force -ErrorAction SilentlyContinue }
}

# Remove registry entries
Remove-Item -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\MozaikaBrowser" -Recurse -Force -ErrorAction SilentlyContinue
foreach ($regPath in @(
    "HKCU:\Software\Mozilla\Mozaika\TaskBarIDs",
    "HKCU:\Software\Mozilla\Firefox\TaskBarIDs"
)) {
    if (Test-Path $regPath) {
        Remove-ItemProperty -Path $regPath -Name $runtimeDir -ErrorAction SilentlyContinue
    }
}

# Remove Mozaika Windows Default Apps registration if it points inside this InstallDir
$regOpenCmd = (Get-ItemProperty -Path "HKCU:\Software\Classes\MozaikaURL\shell\open\command" -ErrorAction SilentlyContinue).'(default)'
$targetExeLower = (Join-Path $InstallDir "mozaika.exe").ToLowerInvariant()
if ($regOpenCmd -and $regOpenCmd.ToLowerInvariant().Contains($targetExeLower)) {
    Remove-ItemProperty -Path "HKCU:\Software\RegisteredApplications" -Name "Mozaika Browser" -ErrorAction SilentlyContinue
    Remove-Item -Path "HKCU:\Software\Clients\StartMenuInternet\MozaikaBrowser" -Recurse -Force -ErrorAction SilentlyContinue
    foreach ($progId in @("MozaikaURL", "MozaikaHTML", "MozaikaPDF")) {
        Remove-Item -Path "HKCU:\Software\Classes\$progId" -Recurse -Force -ErrorAction SilentlyContinue
    }
    Remove-Item -Path "HKCU:\Software\Classes\Applications\mozaika.exe" -Recurse -Force -ErrorAction SilentlyContinue
    foreach ($ext in @(".avif", ".htm", ".html", ".mhtml", ".shtml", ".svg", ".webp", ".xht", ".xhtml")) {
        Remove-ItemProperty -Path "HKCU:\Software\Classes\$ext\OpenWithProgids" -Name "MozaikaHTML" -ErrorAction SilentlyContinue
    }
    Remove-ItemProperty -Path "HKCU:\Software\Classes\.pdf\OpenWithProgids" -Name "MozaikaPDF" -ErrorAction SilentlyContinue
}

# Remove installed application files (preserve Profile unless user asked to delete it)
$itemsToDelete = @("mozaika.exe", "mozaika-core", "src", "branding", "dev-loader", "install-finish.ps1", "mozaika-runtime.log")
foreach ($name in $itemsToDelete) {
    $p = Join-Path $InstallDir $name
    if (Test-Path $p) {
        Remove-Item -LiteralPath $p -Recurse -Force -ErrorAction SilentlyContinue
    }
}

if ($removeProfile -and (Test-Path $profileDir)) {
    Remove-Item -LiteralPath $profileDir -Recurse -Force -ErrorAction SilentlyContinue
}

# Self-delete uninstall.ps1 & empty folder after exit
$cleanupCmd = "Start-Sleep -Milliseconds 600; Remove-Item -LiteralPath '$InstallDir\uninstall.ps1' -Force -ErrorAction SilentlyContinue; if ((Get-ChildItem -LiteralPath '$InstallDir' -Force -ErrorAction SilentlyContinue | Measure-Object).Count -eq 0) { Remove-Item -LiteralPath '$InstallDir' -Force -ErrorAction SilentlyContinue }"
Start-Process -FilePath "powershell.exe" -ArgumentList @("-NoProfile", "-WindowStyle", "Hidden", "-Command", $cleanupCmd) -WindowStyle Hidden

if (-not $Silent) {
    [System.Windows.Forms.MessageBox]::Show(
        "Mozaika Browser has been uninstalled.",
        "Uninstall Mozaika Browser",
        [System.Windows.Forms.MessageBoxButtons]::OK,
        [System.Windows.Forms.MessageBoxIcon]::Information
    ) | Out-Null
}
