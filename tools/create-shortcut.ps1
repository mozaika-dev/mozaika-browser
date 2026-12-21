# ==============================================================================
# Mozaika Browser — Windows Shortcut Creation Script
# ==============================================================================
param(
    [switch]$DesktopOnly,
    [switch]$StartMenuOnly
)

$ErrorActionPreference = "Stop"

$repoRoot = (Resolve-Path "$PSScriptRoot\..").Path
$targetExe = Join-Path $repoRoot "mozaika.exe"
$runtimeDir = Join-Path $repoRoot ".runtime\firefox-dev"
$iconPath = Join-Path $repoRoot "branding\mozaika.ico"
$privateIconPath = Join-Path $repoRoot "branding\mozaika-private.ico"
$appUserModelId = "Mozaika.Browser.App.0.1.0"
$privateAppUserModelId = "Mozaika.Browser.Private.0.1.0"

if (-not (Test-Path $targetExe)) {
    Write-Error "mozaika.exe not found at: $targetExe. Please run 'npm run build:exe' first."
    exit 1
}

# Bind Gecko's WinTaskbar lookup so runtime windows use Mozaika's dedicated AppUserModelID
foreach ($regPath in @(
    "HKCU:\Software\Mozilla\Mozaika\TaskBarIDs",
    "HKCU:\Software\Mozilla\Firefox\TaskBarIDs"
)) {
    if (-not (Test-Path $regPath)) {
        New-Item -Path $regPath -Force | Out-Null
    }
    Set-ItemProperty -Path $regPath -Name $runtimeDir -Value $appUserModelId
}

# Remove any per-user Start Menu shortcuts created by Firefox pointing into our runtime
$WshShell = New-Object -ComObject WScript.Shell
foreach ($staleName in @("Firefox Developer Edition.lnk", "Firefox Developer Edition Private Browsing.lnk")) {
    $perUserFxLnk = Join-Path ([Environment]::GetFolderPath("Programs")) $staleName
    if (Test-Path $perUserFxLnk) {
        try {
            $existing = $WshShell.CreateShortcut($perUserFxLnk)
            if ($existing.TargetPath -and $existing.TargetPath.StartsWith($runtimeDir, [System.StringComparison]::OrdinalIgnoreCase)) {
                Remove-Item -Path $perUserFxLnk -Force
                Write-Host "[OK] Removed conflicting Firefox Start Menu shortcut: $perUserFxLnk"
            }
        } catch {}
    }
}

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class MozaikaShortcutProps {
    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    public struct PROPERTYKEY {
        public Guid fmtid;
        public uint pid;
    }

    [StructLayout(LayoutKind.Explicit, Size = 24)]
    public struct PROPVARIANT {
        [FieldOffset(0)] public ushort vt;
        [FieldOffset(8)] public IntPtr ptrVal;
    }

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

    private static void SetStringProp(IPropertyStore store, uint pid, string val) {
        var key = new PROPERTYKEY { fmtid = PKEY_APPID_FMTID, pid = pid };
        var pv = new PROPVARIANT { vt = 31, ptrVal = Marshal.StringToCoTaskMemUni(val) }; // VT_LPWSTR
        try {
            store.SetValue(ref key, ref pv);
        } finally {
            PropVariantClear(ref pv);
        }
    }

    public static void ApplyAppUserModelMetadata(string lnkPath, string appId, string relaunchCmd, string iconRes, string displayName) {
        Guid iid = typeof(IPropertyStore).GUID;
        IPropertyStore store;
        int hr = SHGetPropertyStoreFromParsingName(lnkPath, IntPtr.Zero, 2 /* GPS_READWRITE */, ref iid, out store);
        if (hr != 0 || store == null) {
            throw Marshal.GetExceptionForHR(hr);
        }
        try {
            SetStringProp(store, 2, relaunchCmd);   // PKEY_AppUserModel_RelaunchCommand
            SetStringProp(store, 3, iconRes);       // PKEY_AppUserModel_RelaunchIconResource
            SetStringProp(store, 4, displayName);   // PKEY_AppUserModel_RelaunchDisplayNameResource
            SetStringProp(store, 5, appId);         // PKEY_AppUserModel_ID
            store.Commit();
        } finally {
            Marshal.ReleaseComObject(store);
        }
    }

    public static void RefreshShellIcons() {
        SHChangeNotify(0x08000000, 0x0000, IntPtr.Zero, IntPtr.Zero);
    }
}
"@

function Create-Shortcut {
    param(
        [string]$DestinationPath,
        [string]$Name,
        [string]$Arguments = "",
        [string]$UseIconPath = $iconPath,
        [string]$UseAppId = $appUserModelId,
        [string]$DisplayName = "Mozaika",
        [string]$Description = "Mozaika — Spatial, Tiling & Privacy-First Browser"
    )
    $shortcutPath = Join-Path $DestinationPath "$Name.lnk"
    $iconRes = if (Test-Path $UseIconPath) { "$UseIconPath,0" } else { "$targetExe,0" }
    $relaunchCmd = if ($Arguments) { "`"$targetExe`" $Arguments" } else { "`"$targetExe`"" }
    $shortcut = $WshShell.CreateShortcut($shortcutPath)
    $shortcut.TargetPath = $targetExe
    $shortcut.WorkingDirectory = $repoRoot
    $shortcut.Arguments = $Arguments
    $shortcut.IconLocation = $iconRes
    $shortcut.Description = $Description
    $shortcut.Save()
    [MozaikaShortcutProps]::ApplyAppUserModelMetadata(
        $shortcutPath,
        $UseAppId,
        $relaunchCmd,
        $iconRes,
        $DisplayName
    )
    Write-Host "[OK] Created shortcut (AUMID=$UseAppId): $shortcutPath"
}

# 1. Desktop Shortcut
if (-not $StartMenuOnly) {
    $desktopDir = [Environment]::GetFolderPath("Desktop")
    if (Test-Path $desktopDir) {
        Create-Shortcut -DestinationPath $desktopDir -Name "Mozaika"
    }
}

# 2. Start Menu Programs Shortcuts (Mozaika + Mozaika Private)
if (-not $DesktopOnly) {
    $startMenuDir = [Environment]::GetFolderPath("Programs")
    if (Test-Path $startMenuDir) {
        Create-Shortcut -DestinationPath $startMenuDir -Name "Mozaika"
        Create-Shortcut `
            -DestinationPath $startMenuDir `
            -Name "Mozaika Private" `
            -Arguments "-private-window" `
            -UseIconPath $privateIconPath `
            -UseAppId $privateAppUserModelId `
            -DisplayName "Mozaika Private" `
            -Description "Mozaika Private — Private Browsing Session"
    }
}

[MozaikaShortcutProps]::RefreshShellIcons()
Write-Host "Mozaika shortcuts successfully generated! ✨"
