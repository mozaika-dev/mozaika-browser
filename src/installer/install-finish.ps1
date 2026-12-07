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
$uninstallScript = Join-Path $InstallDir "uninstall.ps1"
$appUserModelId = "Mozaika.Browser.App.0.1.0"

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

# 3. Create Desktop & Start Menu shortcuts with explicit AppUserModelID & icon
if (-not $NoShortcuts) {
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

    $WshShell = New-Object -ComObject WScript.Shell
    $shortcutPaths = @(
        (Join-Path ([Environment]::GetFolderPath("Desktop")) "Mozaika.lnk"),
        (Join-Path ([Environment]::GetFolderPath("Programs")) "Mozaika.lnk")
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
    [MozaikaInstallShell]::RefreshIcons()
}
