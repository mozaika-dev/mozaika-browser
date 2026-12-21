# ==============================================================================
# Mozaika Browser — Post-Install Registration & Shortcut Creator
# Runs per-user (no admin/UAC required) after Mozaika-Setup-x64.exe extracts.
# ==============================================================================
param(
    [Parameter(Mandatory = $true)]
    [string]$InstallDir,
    [switch]$NoShortcuts
)

$ErrorActionPreference = "Stop"

$InstallDir = (Resolve-Path $InstallDir).Path
$targetExe = Join-Path $InstallDir "mozaika.exe"
$runtimeDir = Join-Path $InstallDir "mozaika-core"
$iconPath = Join-Path $InstallDir "branding\mozaika.ico"
$privateIconPath = Join-Path $InstallDir "branding\mozaika-private.ico"
$uninstallScript = Join-Path $InstallDir "uninstall.ps1"
$appUserModelId = "Mozaika.Browser.App.0.1.0"
$privateAppUserModelId = "Mozaika.Browser.Private.0.1.0"

# 1. Bind Gecko WinTaskbar AppUserModelID lookup for clean Taskbar grouping & icon
foreach ($regPath in @(
    "HKCU:\Software\Mozilla\Mozaika\TaskBarIDs",
    "HKCU:\Software\Mozilla\Firefox\TaskBarIDs"
)) {
    if (-not (Test-Path $regPath)) {
        New-Item -Path $regPath -Force | Out-Null
    }
    Set-ItemProperty -Path $regPath -Name $runtimeDir -Value $appUserModelId
}

# 2. Register in Windows Installed Apps / Add or Remove Programs (Per-User HKCU)
$uninstallKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\MozaikaBrowser"
if (-not (Test-Path $uninstallKey)) {
    New-Item -Path $uninstallKey -Force | Out-Null
}
$sizeKb = [int][math]::Round(((Get-ChildItem -Path $InstallDir -Recurse -File -ErrorAction SilentlyContinue | Measure-Object -Property Length -Sum).Sum) / 1KB)
Set-ItemProperty -Path $uninstallKey -Name "DisplayName" -Value "Mozaika Browser"
Set-ItemProperty -Path $uninstallKey -Name "DisplayVersion" -Value "0.1.0"
Set-ItemProperty -Path $uninstallKey -Name "Publisher" -Value "Mozaika Team"
Set-ItemProperty -Path $uninstallKey -Name "InstallLocation" -Value $InstallDir
Set-ItemProperty -Path $uninstallKey -Name "DisplayIcon" -Value "$iconPath,0"
Set-ItemProperty -Path $uninstallKey -Name "UninstallString" -Value "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$uninstallScript`" -InstallDir `"$InstallDir`""
Set-ItemProperty -Path $uninstallKey -Name "NoModify" -Type DWord -Value 1
Set-ItemProperty -Path $uninstallKey -Name "NoRepair" -Type DWord -Value 1
Set-ItemProperty -Path $uninstallKey -Name "EstimatedSize" -Type DWord -Value $sizeKb

# 2b. Clean any stale Firefox-* runtime entries pointing inside this InstallDir
$startMenuRoot = "HKCU:\Software\Clients\StartMenuInternet"
if (Test-Path $startMenuRoot) {
    Get-ChildItem -Path $startMenuRoot -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -like "Firefox-*" } | ForEach-Object {
        $keyName = $_.PSChildName
        $base = $_.PSPath
        $capIcon = (Get-ItemProperty -Path (Join-Path $base "Capabilities") -Name "ApplicationIcon" -ErrorAction SilentlyContinue).ApplicationIcon
        $openCmd = (Get-ItemProperty -Path (Join-Path $base "shell\open\command") -ErrorAction SilentlyContinue).'(default)'
        $corePrefix = "$runtimeDir".ToLowerInvariant()
        $devPrefix = (Join-Path $InstallDir ".runtime\firefox-dev").ToLowerInvariant()
        $hit = ($capIcon -and ($capIcon.ToLowerInvariant().Contains($corePrefix) -or $capIcon.ToLowerInvariant().Contains($devPrefix))) -or
               ($openCmd -and ($openCmd.ToLowerInvariant().Contains($corePrefix) -or $openCmd.ToLowerInvariant().Contains($devPrefix)))
        if ($hit) {
            $suffix = $keyName.Substring(8)
            Remove-Item -Path $base -Recurse -Force -ErrorAction SilentlyContinue
            Remove-ItemProperty -Path "HKCU:\Software\RegisteredApplications" -Name $keyName -ErrorAction SilentlyContinue
            foreach ($prefix in @("FirefoxURL-", "FirefoxHTML-", "FirefoxPDF-")) {
                Remove-Item -Path "HKCU:\Software\Classes\$prefix$suffix" -Recurse -Force -ErrorAction SilentlyContinue
            }
        }
    }
}

# 2c. Register Mozaika Browser as a Windows Default Apps candidate (URLs, HTML & PDF)
$exeIconRef = "$targetExe,0"
$exeLaunchCmd = "`"$targetExe`""
$exeUrlCmd = "`"$targetExe`" -url `"%1`""
$htmlExts = @(".avif", ".htm", ".html", ".mhtml", ".shtml", ".svg", ".webp", ".xht", ".xhtml")

if (-not (Test-Path "HKCU:\Software\RegisteredApplications")) {
    New-Item -Path "HKCU:\Software\RegisteredApplications" -Force | Out-Null
}
Set-ItemProperty -Path "HKCU:\Software\RegisteredApplications" -Name "Mozaika Browser" -Value "Software\Clients\StartMenuInternet\MozaikaBrowser\Capabilities"

$clientRoot = "HKCU:\Software\Clients\StartMenuInternet\MozaikaBrowser"
foreach ($k in @(
    $clientRoot,
    "$clientRoot\DefaultIcon",
    "$clientRoot\InstallInfo",
    "$clientRoot\shell\open\command",
    "$clientRoot\Capabilities",
    "$clientRoot\Capabilities\Startmenu",
    "$clientRoot\Capabilities\URLAssociations",
    "$clientRoot\Capabilities\FileAssociations"
)) {
    if (-not (Test-Path $k)) { New-Item -Path $k -Force | Out-Null }
}
Set-Item -Path $clientRoot -Value "Mozaika Browser"
Set-ItemProperty -Path $clientRoot -Name "LocalizedString" -Value "Mozaika Browser"
Set-Item -Path "$clientRoot\DefaultIcon" -Value $exeIconRef
Set-Item -Path "$clientRoot\shell\open\command" -Value $exeLaunchCmd
Set-ItemProperty -Path "$clientRoot\InstallInfo" -Name "IconsVisible" -Type DWord -Value 1
Set-ItemProperty -Path "$clientRoot\InstallInfo" -Name "HideIconsCommand" -Value $exeLaunchCmd
Set-ItemProperty -Path "$clientRoot\InstallInfo" -Name "ShowIconsCommand" -Value $exeLaunchCmd
Set-ItemProperty -Path "$clientRoot\InstallInfo" -Name "ReinstallCommand" -Value $exeLaunchCmd

Set-ItemProperty -Path "$clientRoot\Capabilities" -Name "ApplicationName" -Value "Mozaika Browser"
Set-ItemProperty -Path "$clientRoot\Capabilities" -Name "ApplicationDescription" -Value "Mozaika Browser — 2D Spatial & Material You Web Browser"
Set-ItemProperty -Path "$clientRoot\Capabilities" -Name "ApplicationIcon" -Value $exeIconRef
Set-ItemProperty -Path "$clientRoot\Capabilities\Startmenu" -Name "StartMenuInternet" -Value "MozaikaBrowser"

foreach ($scheme in @("http", "https", "mailto")) {
    Set-ItemProperty -Path "$clientRoot\Capabilities\URLAssociations" -Name $scheme -Value "MozaikaURL"
}
foreach ($ext in $htmlExts) {
    Set-ItemProperty -Path "$clientRoot\Capabilities\FileAssociations" -Name $ext -Value "MozaikaHTML"
}
Set-ItemProperty -Path "$clientRoot\Capabilities\FileAssociations" -Name ".pdf" -Value "MozaikaPDF"

foreach ($progDef in @(
    @{ Id = "MozaikaURL"; Label = "Mozaika URL"; IsUrl = $true },
    @{ Id = "MozaikaHTML"; Label = "Mozaika HTML Document"; IsUrl = $false },
    @{ Id = "MozaikaPDF"; Label = "Mozaika PDF Document"; IsUrl = $false }
)) {
    $pRoot = "HKCU:\Software\Classes\$($progDef.Id)"
    foreach ($sub in @($pRoot, "$pRoot\DefaultIcon", "$pRoot\shell\open\command")) {
        if (-not (Test-Path $sub)) { New-Item -Path $sub -Force | Out-Null }
    }
    Set-Item -Path $pRoot -Value $progDef.Label
    Set-ItemProperty -Path $pRoot -Name "FriendlyTypeName" -Value $progDef.Label
    if ($progDef.IsUrl) {
        Set-ItemProperty -Path $pRoot -Name "URL Protocol" -Value ""
    }
    Set-ItemProperty -Path $pRoot -Name "EditFlags" -Type DWord -Value 2
    Set-Item -Path "$pRoot\DefaultIcon" -Value $exeIconRef
    Set-Item -Path "$pRoot\shell\open\command" -Value $exeUrlCmd
}

$appKey = "HKCU:\Software\Classes\Applications\mozaika.exe"
foreach ($sub in @($appKey, "$appKey\DefaultIcon", "$appKey\shell\open\command", "$appKey\SupportedTypes")) {
    if (-not (Test-Path $sub)) { New-Item -Path $sub -Force | Out-Null }
}
Set-ItemProperty -Path $appKey -Name "FriendlyAppName" -Value "Mozaika Browser"
Set-Item -Path "$appKey\DefaultIcon" -Value $exeIconRef
Set-Item -Path "$appKey\shell\open\command" -Value $exeUrlCmd
foreach ($ext in $htmlExts) {
    Set-ItemProperty -Path "$appKey\SupportedTypes" -Name $ext -Value ""
    $owKey = "HKCU:\Software\Classes\$ext\OpenWithProgids"
    if (-not (Test-Path $owKey)) { New-Item -Path $owKey -Force | Out-Null }
    Set-ItemProperty -Path $owKey -Name "MozaikaHTML" -Value ""
}
Set-ItemProperty -Path "$appKey\SupportedTypes" -Name ".pdf" -Value ""
if (-not (Test-Path "HKCU:\Software\Classes\.pdf\OpenWithProgids")) {
    New-Item -Path "HKCU:\Software\Classes\.pdf\OpenWithProgids" -Force | Out-Null
}
Set-ItemProperty -Path "HKCU:\Software\Classes\.pdf\OpenWithProgids" -Name "MozaikaPDF" -Value ""

# 3. Compile Shell Helper & Create Desktop / Start Menu shortcuts with AppUserModelID
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class MozaikaInstallShell {
    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    public struct PROPERTYKEY { public Guid fmtid; public uint pid; }

    [StructLayout(LayoutKind.Explicit, Size = 24)]
    public struct PROPVARIANT { [FieldOffset(0)] public ushort vt; [FieldOffset(8)] public IntPtr ptrVal; }

    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IPropertyStore {
        int GetCount(out uint cProps);
        int GetAt(uint iProp, out PROPERTYKEY pkey);
        int GetValue(ref PROPERTYKEY key, out PROPVARIANT pv);
        int SetValue(ref PROPERTYKEY key, ref PROPVARIANT pv);
        int Commit();
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = true)]
    private static extern int SHGetPropertyStoreFromParsingName(
        string pszPath, IntPtr pbc, uint flags, ref Guid riid,
        [MarshalAs(UnmanagedType.Interface)] out IPropertyStore ppv);

    [DllImport("shell32.dll")]
    private static extern void SHChangeNotify(uint wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);

    [DllImport("ole32.dll")]
    private static extern int PropVariantClear(ref PROPVARIANT pvar);

    private static readonly Guid PKEY_APPID_FMTID = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3");

    private static void SetStr(IPropertyStore s, uint pid, string v) {
        var k = new PROPERTYKEY { fmtid = PKEY_APPID_FMTID, pid = pid };
        var pv = new PROPVARIANT { vt = 31, ptrVal = Marshal.StringToCoTaskMemUni(v) };
        try { s.SetValue(ref k, ref pv); } finally { PropVariantClear(ref pv); }
    }

    public static void StampShortcut(string lnkPath, string appId, string relaunchCmd, string iconRes, string displayName) {
        Guid iid = typeof(IPropertyStore).GUID;
        IPropertyStore store;
        if (SHGetPropertyStoreFromParsingName(lnkPath, IntPtr.Zero, 2, ref iid, out store) != 0 || store == null) return;
        try {
            SetStr(store, 2, relaunchCmd);
            SetStr(store, 3, iconRes);
            SetStr(store, 4, displayName);
            SetStr(store, 5, appId);
            store.Commit();
        } finally {
            Marshal.ReleaseComObject(store);
        }
    }

    public static void RefreshIcons() {
        SHChangeNotify(0x08000000, 0x0000, IntPtr.Zero, IntPtr.Zero);
    }
}
"@

if (-not $NoShortcuts) {
    $WshShell = New-Object -ComObject WScript.Shell
    $programsDir = [Environment]::GetFolderPath("Programs")
    # Remove any stale Firefox Developer Edition / Private Browsing shortcuts pointing into this InstallDir
    foreach ($staleName in @("Firefox Developer Edition.lnk", "Firefox Developer Edition Private Browsing.lnk")) {
        $stalePath = Join-Path $programsDir $staleName
        if (Test-Path $stalePath) {
            try {
                $existing = $WshShell.CreateShortcut($stalePath)
                $t = if ($existing.TargetPath) { $existing.TargetPath.ToLowerInvariant() } else { "" }
                if ($t.StartsWith($InstallDir.ToLowerInvariant())) {
                    Remove-Item -LiteralPath $stalePath -Force -ErrorAction SilentlyContinue
                }
            } catch {}
        }
    }
    $shortcutPaths = @(
        (Join-Path ([Environment]::GetFolderPath("Desktop")) "Mozaika.lnk"),
        (Join-Path $programsDir "Mozaika.lnk")
    )
    foreach ($lnk in $shortcutPaths) {
        try {
            $sc = $WshShell.CreateShortcut($lnk)
            $sc.TargetPath = $targetExe
            $sc.WorkingDirectory = $InstallDir
            $sc.IconLocation = "$iconPath,0"
            $sc.Description = "Mozaika Browser — 2D Spatial & Material You Web Browser"
            $sc.Save()
            [MozaikaInstallShell]::StampShortcut($lnk, $appUserModelId, "`"$targetExe`"", "$iconPath,0", "Mozaika")
        } catch {}
    }
    try {
        $privLnk = Join-Path $programsDir "Mozaika Private.lnk"
        $privIconRef = if (Test-Path $privateIconPath) { "$privateIconPath,0" } else { "$iconPath,0" }
        $scPriv = $WshShell.CreateShortcut($privLnk)
        $scPriv.TargetPath = $targetExe
        $scPriv.WorkingDirectory = $InstallDir
        $scPriv.Arguments = "-private-window"
        $scPriv.IconLocation = $privIconRef
        $scPriv.Description = "Mozaika Private — Private Browsing Session"
        $scPriv.Save()
        [MozaikaInstallShell]::StampShortcut($privLnk, $privateAppUserModelId, "`"$targetExe`" -private-window", $privIconRef, "Mozaika Private")
    } catch {}
}
[MozaikaInstallShell]::RefreshIcons()
