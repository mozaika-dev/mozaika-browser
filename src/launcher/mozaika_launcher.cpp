/**
 * ============================================================================
 * Mozaika Browser — Native Standalone Portable Windows Launcher (mozaika.exe)
 * ============================================================================
 * High-performance, portable Win32 entrypoint for Mozaika Browser.
 *
 * Capabilities:
 * 1. Sets explicit Windows AppUserModelID ("Mozaika.Browser.App.0.1.0") for
 *    distinct taskbar grouping, pinning, and identity.
 * 2. Auto-resolves bundled Gecko runtime relative to mozaika.exe
 *    (mozaika-core\mozaika.exe, .runtime\firefox-dev\mozaika.exe/firefox.exe).
 * 3. Upgrade-safe syncing of AutoConfig (config.js, autoconfig.js, config-prefs.js)
 *    and distribution policies (policies.json) from relative repo/bundle assets.
 * 4. Preserves native remoting so opening external URLs/links reuses an active
 *    Mozaika session cleanly instead of failing with --no-remote lock errors.
 * 5. Runs DPI-aware asInvoker (Zero Admin/UAC prompts).
 */

#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shellapi.h>
#include <shlobj.h>
#include <knownfolders.h>
#include <cwctype>
#include <string>
#include <vector>

// Explicit Windows Taskbar Application User Model ID
static const wchar_t* kMozaikaAppUserModelID = L"Mozaika.Browser.App.0.1.0";

// Bind Gecko's WinTaskbar registry lookup to Mozaika's own AUMID before launch
// so Taskbar grouping & icons resolve to Mozaika.lnk instead of stock Firefox.
static void RegisterTaskbarAppId(const std::wstring& runtimeDir, const std::wstring& appId) {
    if (runtimeDir.empty() || appId.empty()) {
        return;
    }
    const wchar_t* subkeys[] = {
        L"Software\\Mozilla\\Mozaika\\TaskBarIDs",
        L"Software\\Mozilla\\Firefox\\TaskBarIDs",
    };
    const DWORD byteLen = static_cast<DWORD>((appId.size() + 1) * sizeof(wchar_t));
    for (const wchar_t* subkey : subkeys) {
        HKEY hKey = NULL;
        if (RegCreateKeyExW(HKEY_CURRENT_USER, subkey, 0, NULL, REG_OPTION_NON_VOLATILE,
                            KEY_SET_VALUE, NULL, &hKey, NULL) == ERROR_SUCCESS) {
            RegSetValueExW(hKey, runtimeDir.c_str(), 0, REG_SZ,
                           reinterpret_cast<const BYTE*>(appId.c_str()), byteLen);
            RegCloseKey(hKey);
        }
    }
}

static bool FileExists(const std::wstring& path) {
    DWORD dwAttrib = GetFileAttributesW(path.c_str());
    return (dwAttrib != INVALID_FILE_ATTRIBUTES && !(dwAttrib & FILE_ATTRIBUTE_DIRECTORY));
}

static bool DirectoryExists(const std::wstring& path) {
    DWORD dwAttrib = GetFileAttributesW(path.c_str());
    return (dwAttrib != INVALID_FILE_ATTRIBUTES && (dwAttrib & FILE_ATTRIBUTE_DIRECTORY));
}

static bool ReadSmallFileBytes(const std::wstring& path, std::vector<char>& out) {
    HANDLE hFile = CreateFileW(
        path.c_str(),
        GENERIC_READ,
        FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
        NULL,
        OPEN_EXISTING,
        FILE_ATTRIBUTE_NORMAL,
        NULL
    );
    if (hFile == INVALID_HANDLE_VALUE) {
        return false;
    }

    LARGE_INTEGER fileSize;
    if (!GetFileSizeEx(hFile, &fileSize) || fileSize.QuadPart < 0 || fileSize.QuadPart > (16LL * 1024 * 1024)) {
        CloseHandle(hFile);
        return false;
    }

    out.resize(static_cast<size_t>(fileSize.QuadPart));
    DWORD totalRead = 0;
    while (totalRead < out.size()) {
        DWORD chunk = 0;
        if (!ReadFile(hFile, out.data() + totalRead, static_cast<DWORD>(out.size() - totalRead), &chunk, NULL) || chunk == 0) {
            CloseHandle(hFile);
            return false;
        }
        totalRead += chunk;
    }
    CloseHandle(hFile);
    return true;
}

// Upgrade-safe copy: updates destination whenever missing or byte content changed
static void SyncFileIfStale(const std::wstring& src, const std::wstring& dest) {
    if (!FileExists(src)) {
        return;
    }
    if (!FileExists(dest)) {
        CopyFileW(src.c_str(), dest.c_str(), FALSE);
        return;
    }

    std::vector<char> srcBytes;
    std::vector<char> destBytes;
    if (!ReadSmallFileBytes(src, srcBytes) || !ReadSmallFileBytes(dest, destBytes) || srcBytes != destBytes) {
        CopyFileW(src.c_str(), dest.c_str(), FALSE);
    }
}

// Seed destination file only when it does not yet exist (e.g. initial user.js)
static void SeedFileIfMissing(const std::wstring& src, const std::wstring& dest) {
    if (FileExists(src) && !FileExists(dest)) {
        CopyFileW(src.c_str(), dest.c_str(), FALSE);
    }
}

static std::wstring ResolveFirstExistingFile(const std::vector<std::wstring>& candidates) {
    for (const auto& candidate : candidates) {
        if (FileExists(candidate)) {
            return candidate;
        }
    }
    return L"";
}

static std::wstring GetExecutableDirectory() {
    std::vector<wchar_t> buf(4096, L'\0');
    DWORD len = GetModuleFileNameW(NULL, buf.data(), static_cast<DWORD>(buf.size()));
    while (len == buf.size()) {
        buf.resize(buf.size() * 2, L'\0');
        len = GetModuleFileNameW(NULL, buf.data(), static_cast<DWORD>(buf.size()));
    }
    if (len == 0) {
        return L"";
    }
    std::wstring path(buf.data(), len);
    size_t lastSlash = path.find_last_of(L"\\/");
    return (lastSlash != std::wstring::npos) ? path.substr(0, lastSlash) : path;
}

static std::wstring ToLowerASCII(std::wstring s) {
    for (wchar_t& ch : s) {
        ch = static_cast<wchar_t>(std::towlower(ch));
    }
    return s;
}

static bool HasArgFlag(const std::wstring& lowerCmdLine, const wchar_t* flag) {
    return lowerCmdLine.find(flag) != std::wstring::npos;
}

int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR pCmdLine, int) {
    // 1. Isolate Taskbar Identity to Mozaika Browser
    SetCurrentProcessExplicitAppUserModelID(kMozaikaAppUserModelID);

    // 2. Resolve Portable Root Directory relative to mozaika.exe
    std::wstring rootDir = GetExecutableDirectory();
    if (rootDir.empty()) {
        return 1;
    }

    // 3. Locate Runtime Binary relative to launcher directory
    std::wstring portableRuntimeDir = rootDir + L"\\mozaika-core";
    std::wstring devRuntimeDir = rootDir + L"\\.runtime\\firefox-dev";
    std::wstring activeRuntimeDir = L"";
    std::wstring runtimeExe = L"";

    if (FileExists(portableRuntimeDir + L"\\mozaika.exe")) {
        activeRuntimeDir = portableRuntimeDir;
        runtimeExe = portableRuntimeDir + L"\\mozaika.exe";
    } else if (FileExists(portableRuntimeDir + L"\\firefox.exe")) {
        activeRuntimeDir = portableRuntimeDir;
        runtimeExe = portableRuntimeDir + L"\\firefox.exe";
    } else if (FileExists(devRuntimeDir + L"\\mozaika.exe")) {
        activeRuntimeDir = devRuntimeDir;
        runtimeExe = devRuntimeDir + L"\\mozaika.exe";
    } else if (FileExists(devRuntimeDir + L"\\firefox.exe")) {
        activeRuntimeDir = devRuntimeDir;
        runtimeExe = devRuntimeDir + L"\\firefox.exe";
    } else {
        std::wstring sysFxDev = L"C:\\Program Files\\Firefox Developer Edition\\firefox.exe";
        if (FileExists(sysFxDev)) {
            runtimeExe = sysFxDev;
        }
    }

    if (!FileExists(runtimeExe)) {
        MessageBoxW(
            NULL,
            L"Could not locate the Mozaika Gecko runtime.\n\nPlease ensure .runtime\\firefox-dev or mozaika-core exists next to mozaika.exe.",
            L"Mozaika Browser — Error",
            MB_ICONERROR | MB_OK
        );
        return 1;
    }

    // 4. Synchronize Bundled Configuration & AutoConfig Files (Portable + Upgrade-Safe)
    if (!activeRuntimeDir.empty() && DirectoryExists(activeRuntimeDir)) {
        RegisterTaskbarAppId(activeRuntimeDir, kMozaikaAppUserModelID);
        std::wstring defaultsDir = activeRuntimeDir + L"\\defaults";
        std::wstring prefDir = defaultsDir + L"\\pref";
        std::wstring distDir = activeRuntimeDir + L"\\distribution";
        CreateDirectoryW(defaultsDir.c_str(), NULL);
        CreateDirectoryW(prefDir.c_str(), NULL);
        CreateDirectoryW(distDir.c_str(), NULL);

        std::wstring configJsSrc = ResolveFirstExistingFile({
            rootDir + L"\\dev-loader\\config.js",
            rootDir + L"\\src\\browser\\app\\config.js",
        });
        std::wstring configPrefsSrc = ResolveFirstExistingFile({
            rootDir + L"\\dev-loader\\config-prefs.js",
            rootDir + L"\\src\\browser\\app\\defaults\\pref\\config-prefs.js",
        });
        std::wstring autoconfigSrc = ResolveFirstExistingFile({
            rootDir + L"\\dev-loader\\autoconfig.js",
            rootDir + L"\\src\\browser\\app\\defaults\\pref\\autoconfig.js",
        });
        std::wstring policiesSrc = ResolveFirstExistingFile({
            rootDir + L"\\src\\browser\\app\\distribution\\policies.json",
            rootDir + L"\\distribution\\policies.json",
        });

        SyncFileIfStale(configJsSrc, activeRuntimeDir + L"\\config.js");
        SyncFileIfStale(configPrefsSrc, prefDir + L"\\config-prefs.js");
        SyncFileIfStale(autoconfigSrc, prefDir + L"\\autoconfig.js");
        SyncFileIfStale(policiesSrc, distDir + L"\\policies.json");
    }

    // 5. Resolve Profile Directory across Dev Repo, Portable ZIP, and Per-User Installed layouts
    std::wstring devProfileDir = rootDir + L"\\.dev-profile";
    std::wstring portableProfileDir = rootDir + L"\\profile";
    bool isDevLayout =
        DirectoryExists(devProfileDir) ||
        DirectoryExists(rootDir + L"\\.runtime\\firefox-dev");
    bool isPortableLayout =
        !isDevLayout &&
        (FileExists(rootDir + L"\\portable.txt") || DirectoryExists(portableProfileDir));

    std::wstring profileDir = L"";
    if (isDevLayout) {
        profileDir = devProfileDir;
    } else if (isPortableLayout) {
        profileDir = portableProfileDir;
    } else {
        // Installed layout (e.g. %LOCALAPPDATA%\Mozaika or Program Files):
        // Keep user profile safely in %LOCALAPPDATA%\Mozaika\Profile
        PWSTR localAppData = NULL;
        if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, NULL, &localAppData)) && localAppData) {
            std::wstring appDataRoot = std::wstring(localAppData) + L"\\Mozaika";
            CoTaskMemFree(localAppData);
            CreateDirectoryW(appDataRoot.c_str(), NULL);
            profileDir = appDataRoot + L"\\Profile";
        } else {
            profileDir = portableProfileDir;
        }
    }

    if (!profileDir.empty() && !DirectoryExists(profileDir)) {
        CreateDirectoryW(profileDir.c_str(), NULL);
    }
    if (!profileDir.empty() && DirectoryExists(profileDir)) {
        std::wstring speedPrefsSrc = ResolveFirstExistingFile({
            rootDir + L"\\src\\browser\\app\\profile\\mozaika-speed-privacy.js",
        });
        SeedFileIfMissing(speedPrefsSrc, profileDir + L"\\user.js");
    }

    std::wstring rawArgs = (pCmdLine && wcslen(pCmdLine) > 0) ? pCmdLine : L"";
    std::wstring lowerArgs = ToLowerASCII(rawArgs);

    // Enable privileged Marionette automation only when remote debugging flags are explicitly requested
    if (HasArgFlag(lowerArgs, L"--marionette") ||
        HasArgFlag(lowerArgs, L"-marionette") ||
        HasArgFlag(lowerArgs, L"--remote-debugging")) {
        SetEnvironmentVariableW(L"MOZ_REMOTE_ALLOW_SYSTEM_ACCESS", L"1");
    }

    // 6. Construct Launch Command Line (Allow native instance reuse unless user passed --no-remote)
    std::wstring cmdLine = L"\"" + runtimeExe + L"\"";
    bool userSpecifiedProfile =
        HasArgFlag(lowerArgs, L"-profile") ||
        HasArgFlag(lowerArgs, L"--profile") ||
        HasArgFlag(lowerArgs, L"-p ") ||
        HasArgFlag(lowerArgs, L"--profile-manager") ||
        HasArgFlag(lowerArgs, L"-profilemanager");

    if (!userSpecifiedProfile && DirectoryExists(profileDir)) {
        cmdLine += L" -profile \"" + profileDir + L"\"";
    }

    if (!rawArgs.empty()) {
        cmdLine += L" ";
        cmdLine += rawArgs;
    }

    // 7. Launch Mozaika Browser Process
    STARTUPINFOW si = { sizeof(si) };
    PROCESS_INFORMATION pi = { 0 };

    BOOL success = CreateProcessW(
        NULL,
        &cmdLine[0],
        NULL,
        NULL,
        FALSE,
        0,
        NULL,
        rootDir.c_str(),
        &si,
        &pi
    );

    if (!success) {
        DWORD err = GetLastError();
        wchar_t errMsg[256];
        wsprintfW(errMsg, L"Failed to start Mozaika process (Error code: %lu).", err);
        MessageBoxW(NULL, errMsg, L"Mozaika Browser — Launch Error", MB_ICONERROR | MB_OK);
        return 1;
    }

    CloseHandle(pi.hProcess);
    CloseHandle(pi.hThread);
    return 0;
}
