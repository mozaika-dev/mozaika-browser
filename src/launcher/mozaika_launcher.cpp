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
#include <shobjidl.h>
#include <propsys.h>
#include <knownfolders.h>
#include <cwctype>
#include <cstdlib>
#include <string>
#include <vector>

// Explicit Windows Taskbar Application User Model IDs
static const wchar_t* kMozaikaAppUserModelID = L"Mozaika.Browser.App.0.1.0";
static const wchar_t* kMozaikaPrivateAppUserModelID = L"Mozaika.Browser.Private.0.1.0";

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

static std::wstring GetSelfExePath() {
    std::vector<wchar_t> buf(4096, L'\0');
    DWORD len = GetModuleFileNameW(NULL, buf.data(), static_cast<DWORD>(buf.size()));
    while (len == buf.size()) {
        buf.resize(buf.size() * 2, L'\0');
        len = GetModuleFileNameW(NULL, buf.data(), static_cast<DWORD>(buf.size()));
    }
    return len ? std::wstring(buf.data(), len) : L"";
}

static std::wstring RegReadSz(HKEY root, const wchar_t* subkey, const wchar_t* valueName) {
    HKEY hKey = NULL;
    if (RegOpenKeyExW(root, subkey, 0, KEY_QUERY_VALUE, &hKey) != ERROR_SUCCESS) {
        return L"";
    }
    DWORD type = 0;
    DWORD bytes = 0;
    std::wstring result;
    if (RegQueryValueExW(hKey, valueName, NULL, &type, NULL, &bytes) == ERROR_SUCCESS &&
        (type == REG_SZ || type == REG_EXPAND_SZ) && bytes >= sizeof(wchar_t)) {
        std::vector<wchar_t> buf(bytes / sizeof(wchar_t) + 1, L'\0');
        if (RegQueryValueExW(hKey, valueName, NULL, &type,
                             reinterpret_cast<BYTE*>(buf.data()), &bytes) == ERROR_SUCCESS) {
            result = buf.data();
        }
    }
    RegCloseKey(hKey);
    return result;
}

static void RegWriteSz(HKEY root, const wchar_t* subkey, const wchar_t* valueName, const std::wstring& value) {
    HKEY hKey = NULL;
    if (RegCreateKeyExW(root, subkey, 0, NULL, REG_OPTION_NON_VOLATILE,
                        KEY_SET_VALUE, NULL, &hKey, NULL) == ERROR_SUCCESS) {
        DWORD byteLen = static_cast<DWORD>((value.size() + 1) * sizeof(wchar_t));
        RegSetValueExW(hKey, valueName, 0, REG_SZ,
                       reinterpret_cast<const BYTE*>(value.c_str()), byteLen);
        RegCloseKey(hKey);
    }
}

static void RegWriteDword(HKEY root, const wchar_t* subkey, const wchar_t* valueName, DWORD value) {
    HKEY hKey = NULL;
    if (RegCreateKeyExW(root, subkey, 0, NULL, REG_OPTION_NON_VOLATILE,
                        KEY_SET_VALUE, NULL, &hKey, NULL) == ERROR_SUCCESS) {
        RegSetValueExW(hKey, valueName, 0, REG_DWORD,
                       reinterpret_cast<const BYTE*>(&value), sizeof(DWORD));
        RegCloseKey(hKey);
    }
}

// Clean up any partial Firefox-<hash> StartMenuInternet/ProgID entries belonging
// strictly to this Mozaika runtime folder so Windows Default Apps doesn't show a
// broken "Firefox Developer Edition" (PDF-only) duplicate alongside Mozaika.
static bool CleanupStaleRuntimeBrowserEntries(const std::wstring& rootDir) {
    std::wstring lowerDevPrefix = ToLowerASCII(rootDir + L"\\.runtime\\firefox-dev");
    std::wstring lowerCorePrefix = ToLowerASCII(rootDir + L"\\mozaika-core");

    HKEY hStartMenu = NULL;
    if (RegOpenKeyExW(HKEY_CURRENT_USER, L"Software\\Clients\\StartMenuInternet",
                      0, KEY_READ | KEY_WRITE, &hStartMenu) != ERROR_SUCCESS) {
        return false;
    }

    std::vector<std::wstring> toDelete;
    wchar_t nameBuf[256] = {};
    for (DWORD idx = 0;; idx++) {
        DWORD nameLen = static_cast<DWORD>(sizeof(nameBuf) / sizeof(wchar_t));
        LONG rc = RegEnumKeyExW(hStartMenu, idx, nameBuf, &nameLen, NULL, NULL, NULL, NULL);
        if (rc != ERROR_SUCCESS) break;

        std::wstring keyName(nameBuf, nameLen);
        std::wstring lowerKey = ToLowerASCII(keyName);
        if (lowerKey.rfind(L"firefox-", 0) != 0) continue;

        std::wstring base = L"Software\\Clients\\StartMenuInternet\\" + keyName;
        std::wstring icon = ToLowerASCII(RegReadSz(HKEY_CURRENT_USER, (base + L"\\Capabilities").c_str(), L"ApplicationIcon"));
        std::wstring cmd = ToLowerASCII(RegReadSz(HKEY_CURRENT_USER, (base + L"\\shell\\open\\command").c_str(), NULL));

        bool matchesOwnRuntime =
            (!lowerDevPrefix.empty() && (icon.find(lowerDevPrefix) != std::wstring::npos || cmd.find(lowerDevPrefix) != std::wstring::npos)) ||
            (!lowerCorePrefix.empty() && (icon.find(lowerCorePrefix) != std::wstring::npos || cmd.find(lowerCorePrefix) != std::wstring::npos));
        if (matchesOwnRuntime) {
            toDelete.push_back(keyName);
        }
    }
    RegCloseKey(hStartMenu);

    if (toDelete.empty()) return false;

    for (const std::wstring& keyName : toDelete) {
        std::wstring suffix = keyName.substr(8); // after "Firefox-"
        RegDeleteTreeW(HKEY_CURRENT_USER, (L"Software\\Clients\\StartMenuInternet\\" + keyName).c_str());

        HKEY hRegApps = NULL;
        if (RegOpenKeyExW(HKEY_CURRENT_USER, L"Software\\RegisteredApplications",
                          0, KEY_SET_VALUE, &hRegApps) == ERROR_SUCCESS) {
            RegDeleteValueW(hRegApps, keyName.c_str());
            RegCloseKey(hRegApps);
        }

        const wchar_t* progPrefixes[] = { L"FirefoxURL-", L"FirefoxHTML-", L"FirefoxPDF-" };
        for (const wchar_t* prefix : progPrefixes) {
            RegDeleteTreeW(HKEY_CURRENT_USER, (std::wstring(L"Software\\Classes\\") + prefix + suffix).c_str());
        }
    }
    return true;
}

static void EnsureDefaultBrowserRegistration(const std::wstring& rootDir) {
    std::wstring selfExe = GetSelfExePath();
    if (selfExe.empty() || !FileExists(selfExe)) return;

    bool cleanedStale = CleanupStaleRuntimeBrowserEntries(rootDir);

    std::wstring iconRef = selfExe + L",0";
    std::wstring openCmd = L"\"" + selfExe + L"\"";
    std::wstring openUrlCmd = L"\"" + selfExe + L"\" -url \"%1\"";

    std::wstring curAppCap = RegReadSz(HKEY_CURRENT_USER, L"Software\\RegisteredApplications", L"Mozaika Browser");
    std::wstring curIcon = RegReadSz(HKEY_CURRENT_USER, L"Software\\Clients\\StartMenuInternet\\MozaikaBrowser\\Capabilities", L"ApplicationIcon");
    std::wstring curUrlCmd = RegReadSz(HKEY_CURRENT_USER, L"Software\\Classes\\MozaikaURL\\shell\\open\\command", NULL);
    std::wstring curHtmlCmd = RegReadSz(HKEY_CURRENT_USER, L"Software\\Classes\\MozaikaHTML\\shell\\open\\command", NULL);
    std::wstring curPdfCmd = RegReadSz(HKEY_CURRENT_USER, L"Software\\Classes\\MozaikaPDF\\shell\\open\\command", NULL);

    if (curAppCap == L"Software\\Clients\\StartMenuInternet\\MozaikaBrowser\\Capabilities" &&
        curIcon == iconRef &&
        curUrlCmd == openUrlCmd &&
        curHtmlCmd == openUrlCmd &&
        curPdfCmd == openUrlCmd) {
        if (cleanedStale) {
            SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, NULL, NULL);
        }
        return;
    }

    RegWriteSz(HKEY_CURRENT_USER, L"Software\\RegisteredApplications", L"Mozaika Browser",
               L"Software\\Clients\\StartMenuInternet\\MozaikaBrowser\\Capabilities");

    const wchar_t* clientRoot = L"Software\\Clients\\StartMenuInternet\\MozaikaBrowser";
    RegWriteSz(HKEY_CURRENT_USER, clientRoot, NULL, L"Mozaika Browser");
    RegWriteSz(HKEY_CURRENT_USER, clientRoot, L"LocalizedString", L"Mozaika Browser");
    RegWriteSz(HKEY_CURRENT_USER, (std::wstring(clientRoot) + L"\\DefaultIcon").c_str(), NULL, iconRef);
    RegWriteSz(HKEY_CURRENT_USER, (std::wstring(clientRoot) + L"\\shell\\open\\command").c_str(), NULL, openCmd);
    RegWriteDword(HKEY_CURRENT_USER, (std::wstring(clientRoot) + L"\\InstallInfo").c_str(), L"IconsVisible", 1);
    RegWriteSz(HKEY_CURRENT_USER, (std::wstring(clientRoot) + L"\\InstallInfo").c_str(), L"HideIconsCommand", openCmd);
    RegWriteSz(HKEY_CURRENT_USER, (std::wstring(clientRoot) + L"\\InstallInfo").c_str(), L"ShowIconsCommand", openCmd);
    RegWriteSz(HKEY_CURRENT_USER, (std::wstring(clientRoot) + L"\\InstallInfo").c_str(), L"ReinstallCommand", openCmd);

    std::wstring capsRoot = std::wstring(clientRoot) + L"\\Capabilities";
    RegWriteSz(HKEY_CURRENT_USER, capsRoot.c_str(), L"ApplicationName", L"Mozaika Browser");
    RegWriteSz(HKEY_CURRENT_USER, capsRoot.c_str(), L"ApplicationDescription",
               L"Mozaika Browser — 2D Spatial & Material You Web Browser");
    RegWriteSz(HKEY_CURRENT_USER, capsRoot.c_str(), L"ApplicationIcon", iconRef);
    RegWriteSz(HKEY_CURRENT_USER, (capsRoot + L"\\Startmenu").c_str(), L"StartMenuInternet", L"MozaikaBrowser");

    std::wstring urlAssoc = capsRoot + L"\\URLAssociations";
    for (const wchar_t* scheme : { L"http", L"https", L"mailto" }) {
        RegWriteSz(HKEY_CURRENT_USER, urlAssoc.c_str(), scheme, L"MozaikaURL");
    }

    std::wstring fileAssoc = capsRoot + L"\\FileAssociations";
    const wchar_t* htmlExts[] = {
        L".avif", L".htm", L".html", L".mhtml", L".shtml", L".svg", L".webp", L".xht", L".xhtml"
    };
    for (const wchar_t* ext : htmlExts) {
        RegWriteSz(HKEY_CURRENT_USER, fileAssoc.c_str(), ext, L"MozaikaHTML");
    }
    RegWriteSz(HKEY_CURRENT_USER, fileAssoc.c_str(), L".pdf", L"MozaikaPDF");

    // Register ProgIDs under HKCU\Software\Classes so Windows Settings shows ALL associations
    RegWriteSz(HKEY_CURRENT_USER, L"Software\\Classes\\MozaikaURL", NULL, L"Mozaika URL");
    RegWriteSz(HKEY_CURRENT_USER, L"Software\\Classes\\MozaikaURL", L"FriendlyTypeName", L"Mozaika URL");
    RegWriteSz(HKEY_CURRENT_USER, L"Software\\Classes\\MozaikaURL", L"URL Protocol", L"");
    RegWriteDword(HKEY_CURRENT_USER, L"Software\\Classes\\MozaikaURL", L"EditFlags", 2);
    RegWriteSz(HKEY_CURRENT_USER, L"Software\\Classes\\MozaikaURL\\DefaultIcon", NULL, iconRef);
    RegWriteSz(HKEY_CURRENT_USER, L"Software\\Classes\\MozaikaURL\\shell\\open\\command", NULL, openUrlCmd);

    RegWriteSz(HKEY_CURRENT_USER, L"Software\\Classes\\MozaikaHTML", NULL, L"Mozaika HTML Document");
    RegWriteSz(HKEY_CURRENT_USER, L"Software\\Classes\\MozaikaHTML", L"FriendlyTypeName", L"Mozaika HTML Document");
    RegWriteDword(HKEY_CURRENT_USER, L"Software\\Classes\\MozaikaHTML", L"EditFlags", 2);
    RegWriteSz(HKEY_CURRENT_USER, L"Software\\Classes\\MozaikaHTML\\DefaultIcon", NULL, iconRef);
    RegWriteSz(HKEY_CURRENT_USER, L"Software\\Classes\\MozaikaHTML\\shell\\open\\command", NULL, openUrlCmd);

    RegWriteSz(HKEY_CURRENT_USER, L"Software\\Classes\\MozaikaPDF", NULL, L"Mozaika PDF Document");
    RegWriteSz(HKEY_CURRENT_USER, L"Software\\Classes\\MozaikaPDF", L"FriendlyTypeName", L"Mozaika PDF Document");
    RegWriteDword(HKEY_CURRENT_USER, L"Software\\Classes\\MozaikaPDF", L"EditFlags", 2);
    RegWriteSz(HKEY_CURRENT_USER, L"Software\\Classes\\MozaikaPDF\\DefaultIcon", NULL, iconRef);
    RegWriteSz(HKEY_CURRENT_USER, L"Software\\Classes\\MozaikaPDF\\shell\\open\\command", NULL, openUrlCmd);

    // OpenWith / Applications registration for file-picker & "Open with" menus
    const wchar_t* appKey = L"Software\\Classes\\Applications\\mozaika.exe";
    RegWriteSz(HKEY_CURRENT_USER, appKey, L"FriendlyAppName", L"Mozaika Browser");
    RegWriteSz(HKEY_CURRENT_USER, (std::wstring(appKey) + L"\\DefaultIcon").c_str(), NULL, iconRef);
    RegWriteSz(HKEY_CURRENT_USER, (std::wstring(appKey) + L"\\shell\\open\\command").c_str(), NULL, openUrlCmd);
    for (const wchar_t* ext : htmlExts) {
        RegWriteSz(HKEY_CURRENT_USER, (std::wstring(appKey) + L"\\SupportedTypes").c_str(), ext, L"");
        RegWriteSz(HKEY_CURRENT_USER, (std::wstring(L"Software\\Classes\\") + ext + L"\\OpenWithProgids").c_str(),
                   L"MozaikaHTML", L"");
    }
    RegWriteSz(HKEY_CURRENT_USER, (std::wstring(appKey) + L"\\SupportedTypes").c_str(), L".pdf", L"");
    RegWriteSz(HKEY_CURRENT_USER, L"Software\\Classes\\.pdf\\OpenWithProgids", L"MozaikaPDF", L"");

    SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, NULL, NULL);
}

static std::wstring StripOsIntFlag(const std::wstring& args) {
    if (args.empty()) return args;
    int argc = 0;
    LPWSTR* argv = CommandLineToArgvW(args.c_str(), &argc);
    if (!argv) return args;
    std::wstring out;
    for (int i = 0; i < argc; i++) {
        std::wstring lower = ToLowerASCII(argv[i]);
        if (lower == L"-osint" || lower == L"--osint") continue;
        if (!out.empty()) out += L" ";
        bool needsQuotes = wcschr(argv[i], L' ') != NULL || wcschr(argv[i], L'\t') != NULL;
        if (needsQuotes) {
            out += L"\"";
            out += argv[i];
            out += L"\"";
        } else {
            out += argv[i];
        }
    }
    LocalFree(argv);
    return out;
}

static const GUID kPkeyAppUserModelFmtId =
    { 0x9F4C2855, 0x9F79, 0x4B39, { 0xA8, 0xD0, 0xE1, 0xD4, 0x2D, 0xE1, 0xD5, 0xF3 } };
static const GUID kPkeyTitleFmtId =
    { 0xF29F85E0, 0x4FF9, 0x1068, { 0xAB, 0x91, 0x08, 0x00, 0x2B, 0x27, 0xB3, 0xD9 } };
static const GUID kClsidDestinationList =
    { 0x77F10CF0, 0x3DB5, 0x4966, { 0xB5, 0x20, 0xB7, 0xC5, 0x4F, 0xD3, 0x5E, 0xD6 } };
static const GUID kClsidEnumerableObjectCollection =
    { 0x2D3468C1, 0x36A7, 0x43B6, { 0xAC, 0x24, 0xD3, 0xF0, 0x2F, 0xD9, 0x60, 0x7A } };

static void SetStoreStringKey(IPropertyStore* store, const GUID& fmtid, DWORD pid, const std::wstring& val) {
    if (!store) return;
    PROPERTYKEY key;
    key.fmtid = fmtid;
    key.pid = pid;
    PROPVARIANT pv;
    PropVariantInit(&pv);
    pv.vt = VT_LPWSTR;
    size_t bytes = (val.size() + 1) * sizeof(wchar_t);
    pv.pwszVal = static_cast<LPWSTR>(CoTaskMemAlloc(bytes));
    if (!pv.pwszVal) return;
    memcpy(pv.pwszVal, val.c_str(), bytes);
    store->SetValue(key, pv);
    PropVariantClear(&pv);
}

static void SetStoreString(IPropertyStore* store, DWORD pid, const std::wstring& val) {
    SetStoreStringKey(store, kPkeyAppUserModelFmtId, pid, val);
}

static std::wstring GetStoreString(IPropertyStore* store, DWORD pid) {
    if (!store) return L"";
    PROPERTYKEY key;
    key.fmtid = kPkeyAppUserModelFmtId;
    key.pid = pid;
    PROPVARIANT pv;
    PropVariantInit(&pv);
    std::wstring out;
    if (SUCCEEDED(store->GetValue(key, &pv))) {
        if (pv.vt == VT_LPWSTR && pv.pwszVal) {
            out = pv.pwszVal;
        }
        PropVariantClear(&pv);
    }
    return out;
}

static std::wstring GetPrivateIconResource(const std::wstring& rootDir, const std::wstring& selfExe) {
    if (!rootDir.empty()) {
        std::wstring privIco = rootDir + L"\\branding\\mozaika-private.ico";
        if (FileExists(privIco)) {
            return privIco + L",0";
        }
    }
    return selfExe + L",0";
}

static void StampPropertyStore(
    IPropertyStore* store,
    const std::wstring& selfExe,
    const std::wstring& rootDir = L"",
    bool isPrivate = false
) {
    if (!store || selfExe.empty()) return;
    if (isPrivate) {
        std::wstring relaunchCmd = L"\"" + selfExe + L"\" -private-window";
        std::wstring iconRes = GetPrivateIconResource(rootDir, selfExe);
        SetStoreString(store, 2, relaunchCmd);                    // PKEY_AppUserModel_RelaunchCommand
        SetStoreString(store, 3, iconRes);                        // PKEY_AppUserModel_RelaunchIconResource
        SetStoreString(store, 4, L"Mozaika Private");             // PKEY_AppUserModel_RelaunchDisplayNameResource
        SetStoreString(store, 5, kMozaikaPrivateAppUserModelID);  // PKEY_AppUserModel_ID
    } else {
        std::wstring relaunchCmd = L"\"" + selfExe + L"\"";
        std::wstring iconRes = selfExe + L",0";
        SetStoreString(store, 2, relaunchCmd);                    // PKEY_AppUserModel_RelaunchCommand
        SetStoreString(store, 3, iconRes);                        // PKEY_AppUserModel_RelaunchIconResource
        SetStoreString(store, 4, L"Mozaika Browser");             // PKEY_AppUserModel_RelaunchDisplayNameResource
        SetStoreString(store, 5, kMozaikaAppUserModelID);         // PKEY_AppUserModel_ID
    }
    store->Commit();
}

static bool StampWindowTaskbarProperties(
    HWND hwnd,
    const std::wstring& selfExe,
    const std::wstring& rootDir = L"",
    bool isPrivate = false
) {
    if (!hwnd || !IsWindow(hwnd) || selfExe.empty()) return false;
    HRESULT hrInit = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
    IPropertyStore* store = NULL;
    HRESULT hr = SHGetPropertyStoreForWindow(hwnd, IID_PPV_ARGS(&store));
    bool ok = false;
    if (SUCCEEDED(hr) && store) {
        StampPropertyStore(store, selfExe, rootDir, isPrivate);
        store->Release();
        ok = true;
    }
    if (SUCCEEDED(hrInit)) CoUninitialize();
    return ok;
}

static IShellLinkW* CreateTaskLink(
    const std::wstring& exePath,
    const std::wstring& args,
    const std::wstring& workDir,
    const std::wstring& iconPath,
    const std::wstring& title
) {
    IShellLinkW* psl = NULL;
    if (FAILED(CoCreateInstance(CLSID_ShellLink, NULL, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&psl))) || !psl) {
        return NULL;
    }
    psl->SetPath(exePath.c_str());
    psl->SetArguments(args.c_str());
    psl->SetWorkingDirectory(workDir.c_str());
    psl->SetIconLocation(iconPath.c_str(), 0);
    psl->SetDescription(title.c_str());

    IPropertyStore* store = NULL;
    if (SUCCEEDED(psl->QueryInterface(IID_PPV_ARGS(&store))) && store) {
        SetStoreStringKey(store, kPkeyTitleFmtId, 2, title); // PKEY_Title
        store->Commit();
        store->Release();
    }
    return psl;
}

static void UpdateMozaikaJumpList(const std::wstring& rootDir, const std::wstring& selfExe) {
    if (rootDir.empty() || selfExe.empty()) return;
    HRESULT hrInit = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
    ICustomDestinationList* pcdl = NULL;
    if (SUCCEEDED(CoCreateInstance(kClsidDestinationList, NULL, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&pcdl))) && pcdl) {
        pcdl->SetAppID(kMozaikaAppUserModelID);
        UINT minSlots = 0;
        IObjectArray* removed = NULL;
        if (SUCCEEDED(pcdl->BeginList(&minSlots, IID_PPV_ARGS(&removed)))) {
            if (removed) removed->Release();
            IObjectCollection* poc = NULL;
            if (SUCCEEDED(CoCreateInstance(kClsidEnumerableObjectCollection, NULL, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&poc))) && poc) {
                std::wstring normalIco = rootDir + L"\\branding\\mozaika.ico";
                if (!FileExists(normalIco)) normalIco = selfExe;
                std::wstring privIco = rootDir + L"\\branding\\mozaika-private.ico";
                if (!FileExists(privIco)) privIco = normalIco;

                IShellLinkW* linkNewWin = CreateTaskLink(selfExe, L"", rootDir, normalIco, L"New Window");
                IShellLinkW* linkPrivWin = CreateTaskLink(selfExe, L"-private-window", rootDir, privIco, L"New Private Window");
                if (linkNewWin) {
                    poc->AddObject(linkNewWin);
                    linkNewWin->Release();
                }
                if (linkPrivWin) {
                    poc->AddObject(linkPrivWin);
                    linkPrivWin->Release();
                }
                IObjectArray* poa = NULL;
                if (SUCCEEDED(poc->QueryInterface(IID_PPV_ARGS(&poa))) && poa) {
                    pcdl->AddUserTasks(poa);
                    poa->Release();
                }
                poc->Release();
            }
            pcdl->CommitList();
        }
        pcdl->Release();
    }
    if (SUCCEEDED(hrInit)) CoUninitialize();
}

static void DeleteStaleRuntimeShortcut(const std::wstring& lnkPath, const std::wstring& rootDir) {
    if (!FileExists(lnkPath) || rootDir.empty()) return;
    bool shouldDelete = false;
    IShellLinkW* psl = NULL;
    if (SUCCEEDED(CoCreateInstance(CLSID_ShellLink, NULL, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&psl))) && psl) {
        IPersistFile* ppf = NULL;
        if (SUCCEEDED(psl->QueryInterface(IID_PPV_ARGS(&ppf))) && ppf) {
            if (SUCCEEDED(ppf->Load(lnkPath.c_str(), STGM_READ))) {
                wchar_t targetBuf[MAX_PATH * 2] = {};
                psl->GetPath(targetBuf, MAX_PATH * 2, NULL, 0);
                if (wcslen(targetBuf) == 0) {
                    psl->GetPath(targetBuf, MAX_PATH * 2, NULL, SLGP_RAWPATH);
                }
                std::wstring lowerTarget = ToLowerASCII(targetBuf);
                std::wstring lowerDev = ToLowerASCII(rootDir + L"\\.runtime\\firefox-dev\\");
                std::wstring lowerCore = ToLowerASCII(rootDir + L"\\mozaika-core\\");
                if ((!lowerDev.empty() && lowerTarget.rfind(lowerDev, 0) == 0) ||
                    (!lowerCore.empty() && lowerTarget.rfind(lowerCore, 0) == 0)) {
                    shouldDelete = true;
                }
            }
            ppf->Release();
        }
        psl->Release();
    }
    if (shouldDelete) {
        DeleteFileW(lnkPath.c_str());
    }
}

static void EnsurePrivateShortcut(
    const std::wstring& startMenuDir,
    const std::wstring& rootDir,
    const std::wstring& selfExe
) {
    if (startMenuDir.empty() || rootDir.empty() || selfExe.empty()) return;
    std::wstring lnkPath = startMenuDir + L"\\Mozaika Private.lnk";
    std::wstring privIco = rootDir + L"\\branding\\mozaika-private.ico";
    if (!FileExists(privIco)) privIco = selfExe;

    IShellLinkW* psl = NULL;
    if (SUCCEEDED(CoCreateInstance(CLSID_ShellLink, NULL, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&psl))) && psl) {
        psl->SetPath(selfExe.c_str());
        psl->SetArguments(L"-private-window");
        psl->SetWorkingDirectory(rootDir.c_str());
        psl->SetIconLocation(privIco.c_str(), 0);
        psl->SetDescription(L"Mozaika Private — Private Browsing Session");

        IPropertyStore* store = NULL;
        if (SUCCEEDED(psl->QueryInterface(IID_PPV_ARGS(&store))) && store) {
            StampPropertyStore(store, selfExe, rootDir, true);
            store->Release();
        }
        IPersistFile* ppf = NULL;
        if (SUCCEEDED(psl->QueryInterface(IID_PPV_ARGS(&ppf))) && ppf) {
            ppf->Save(lnkPath.c_str(), TRUE);
            ppf->Release();
        }
        psl->Release();
    }
}

static void RepairSingleShortcutIfNeeded(
    const std::wstring& lnkPath,
    const std::wstring& rootDir,
    const std::wstring& selfExe
) {
    if (!FileExists(lnkPath) || selfExe.empty()) return;
    IShellLinkW* psl = NULL;
    if (FAILED(CoCreateInstance(CLSID_ShellLink, NULL, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&psl))) || !psl) {
        return;
    }
    IPersistFile* ppf = NULL;
    if (SUCCEEDED(psl->QueryInterface(IID_PPV_ARGS(&ppf))) && ppf) {
        if (SUCCEEDED(ppf->Load(lnkPath.c_str(), STGM_READWRITE))) {
            wchar_t targetBuf[MAX_PATH * 2] = {};
            wchar_t argsBuf[MAX_PATH * 2] = {};
            psl->GetPath(targetBuf, MAX_PATH * 2, NULL, 0);
            if (wcslen(targetBuf) == 0) {
                psl->GetPath(targetBuf, MAX_PATH * 2, NULL, SLGP_RAWPATH);
            }
            psl->GetArguments(argsBuf, MAX_PATH * 2);

            std::wstring lowerTarget = ToLowerASCII(targetBuf);
            std::wstring lowerArgs = ToLowerASCII(argsBuf);
            std::wstring lowerSelf = ToLowerASCII(selfExe);
            std::wstring lowerDev = ToLowerASCII(rootDir + L"\\.runtime\\firefox-dev\\");
            std::wstring lowerCore = ToLowerASCII(rootDir + L"\\mozaika-core\\");

            bool isPrivateShortcut =
                lowerArgs.find(L"-private-window") != std::wstring::npos ||
                lowerTarget.find(L"private_browsing.exe") != std::wstring::npos;
            bool pointsToRawRuntime =
                (!lowerDev.empty() && lowerTarget.rfind(lowerDev, 0) == 0) ||
                (!lowerCore.empty() && lowerTarget.rfind(lowerCore, 0) == 0);
            bool pointsToLauncher = (lowerTarget == lowerSelf);

            if (pointsToRawRuntime || pointsToLauncher) {
                bool changed = false;
                if (pointsToRawRuntime) {
                    psl->SetPath(selfExe.c_str());
                    psl->SetWorkingDirectory(rootDir.c_str());
                    if (isPrivateShortcut) {
                        std::wstring privIco = rootDir + L"\\branding\\mozaika-private.ico";
                        psl->SetIconLocation(FileExists(privIco) ? privIco.c_str() : selfExe.c_str(), 0);
                        psl->SetArguments(L"-private-window");
                    } else {
                        psl->SetIconLocation(selfExe.c_str(), 0);
                        if (wcslen(argsBuf) == 0) {
                            psl->SetArguments(L"");
                        }
                    }
                    changed = true;
                }
                IPropertyStore* store = NULL;
                if (SUCCEEDED(psl->QueryInterface(IID_PPV_ARGS(&store))) && store) {
                    std::wstring curId = GetStoreString(store, 5);
                    std::wstring curCmd = GetStoreString(store, 2);
                    std::wstring wantId = isPrivateShortcut ? kMozaikaPrivateAppUserModelID : kMozaikaAppUserModelID;
                    std::wstring wantCmd = isPrivateShortcut
                        ? (L"\"" + selfExe + L"\" -private-window")
                        : (L"\"" + selfExe + L"\"");
                    if (curId != wantId || curCmd != wantCmd) {
                        StampPropertyStore(store, selfExe, rootDir, isPrivateShortcut);
                        changed = true;
                    }
                    store->Release();
                }
                if (changed) {
                    ppf->Save(lnkPath.c_str(), TRUE);
                }
            }
        }
        ppf->Release();
    }
    psl->Release();
}

static void RepairShortcutsInDir(
    const std::wstring& dirPath,
    const std::wstring& rootDir,
    const std::wstring& selfExe,
    bool recurseOneLevel
) {
    if (!DirectoryExists(dirPath)) return;
    WIN32_FIND_DATAW fd = {};
    HANDLE hFind = FindFirstFileW((dirPath + L"\\*").c_str(), &fd);
    if (hFind == INVALID_HANDLE_VALUE) return;
    do {
        std::wstring name = fd.cFileName;
        if (name == L"." || name == L"..") continue;
        std::wstring full = dirPath + L"\\" + name;
        if (fd.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) {
            if (recurseOneLevel) {
                RepairShortcutsInDir(full, rootDir, selfExe, false);
            }
        } else {
            std::wstring lower = ToLowerASCII(name);
            if (lower.size() > 4 && lower.rfind(L".lnk") == lower.size() - 4) {
                RepairSingleShortcutIfNeeded(full, rootDir, selfExe);
            }
        }
    } while (FindNextFileW(hFind, &fd));
    FindClose(hFind);
}

static void RepairMozaikaShortcuts(const std::wstring& rootDir, const std::wstring& selfExe) {
    if (selfExe.empty() || rootDir.empty()) return;
    HRESULT hrInit = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
    PWSTR roaming = NULL;
    if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_RoamingAppData, 0, NULL, &roaming)) && roaming) {
        std::wstring appData(roaming);
        CoTaskMemFree(roaming);
        std::wstring startMenuPrograms = appData + L"\\Microsoft\\Windows\\Start Menu\\Programs";
        DeleteStaleRuntimeShortcut(startMenuPrograms + L"\\Firefox Developer Edition.lnk", rootDir);
        DeleteStaleRuntimeShortcut(startMenuPrograms + L"\\Firefox Developer Edition Private Browsing.lnk", rootDir);
        RepairSingleShortcutIfNeeded(startMenuPrograms + L"\\Mozaika.lnk", rootDir, selfExe);
        EnsurePrivateShortcut(startMenuPrograms, rootDir, selfExe);
        RepairShortcutsInDir(appData + L"\\Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar", rootDir, selfExe, false);
        RepairShortcutsInDir(appData + L"\\Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\ImplicitAppShortcuts", rootDir, selfExe, true);
    }
    if (SUCCEEDED(hrInit)) CoUninitialize();
}

static void OpenWindowsDefaultAppsForMozaika(const std::wstring& rootDir) {
    EnsureDefaultBrowserRegistration(rootDir);
    RepairMozaikaShortcuts(rootDir, GetSelfExePath());
    HINSTANCE rc = ShellExecuteW(
        NULL,
        L"open",
        L"ms-settings:defaultapps?registeredAppUser=Mozaika%20Browser",
        NULL,
        NULL,
        SW_SHOWNORMAL
    );
    if (reinterpret_cast<INT_PTR>(rc) <= 32) {
        ShellExecuteW(NULL, L"open", L"ms-settings:defaultapps", NULL, NULL, SW_SHOWNORMAL);
    }
}

static std::wstring ExtractFlagValue(const std::wstring& rawArgs, const wchar_t* flagLower) {
    int argc = 0;
    LPWSTR* argv = CommandLineToArgvW(rawArgs.c_str(), &argc);
    if (!argv) return L"";
    std::wstring val;
    for (int i = 0; i < argc; i++) {
        std::wstring low = ToLowerASCII(argv[i]);
        if (low == flagLower && i + 1 < argc) {
            val = argv[i + 1];
            break;
        }
        std::wstring eqPrefix = std::wstring(flagLower) + L"=";
        if (low.rfind(eqPrefix, 0) == 0) {
            val = std::wstring(argv[i]).substr(eqPrefix.size());
            break;
        }
    }
    LocalFree(argv);
    return val;
}

int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR pCmdLine, int) {
    std::wstring earlyArgs = (pCmdLine && wcslen(pCmdLine) > 0) ? pCmdLine : L"";
    std::wstring earlyLower = ToLowerASCII(earlyArgs);
    bool launchedPrivate =
        HasArgFlag(earlyLower, L"-private-window") ||
        HasArgFlag(earlyLower, L"--private-window");

    // 1. Isolate Taskbar Identity to Mozaika Browser (or Mozaika Private)
    SetCurrentProcessExplicitAppUserModelID(launchedPrivate ? kMozaikaPrivateAppUserModelID : kMozaikaAppUserModelID);

    // 2. Resolve Portable Root Directory relative to mozaika.exe
    std::wstring rootDir = GetExecutableDirectory();
    if (rootDir.empty()) {
        return 1;
    }

    if (HasArgFlag(earlyLower, L"--stamp-window")) {
        std::wstring hwndStr = ExtractFlagValue(earlyArgs, L"--stamp-window");
        bool stampPrivate = HasArgFlag(earlyLower, L"--private");
        if (!hwndStr.empty()) {
            unsigned long long rawVal = std::wcstoull(hwndStr.c_str(), NULL, 0);
            if (rawVal != 0) {
                StampWindowTaskbarProperties(
                    reinterpret_cast<HWND>(static_cast<uintptr_t>(rawVal)),
                    GetSelfExePath(),
                    rootDir,
                    stampPrivate
                );
            }
        }
        return 0;
    }
    if (HasArgFlag(earlyLower, L"--open-default-apps")) {
        OpenWindowsDefaultAppsForMozaika(rootDir);
        return 0;
    }
    if (HasArgFlag(earlyLower, L"--register-default-browser")) {
        EnsureDefaultBrowserRegistration(rootDir);
        RepairMozaikaShortcuts(rootDir, GetSelfExePath());
        UpdateMozaikaJumpList(rootDir, GetSelfExePath());
        return 0;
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

    bool isAutomationRun =
        HasArgFlag(lowerArgs, L"--marionette") ||
        HasArgFlag(lowerArgs, L"-marionette") ||
        HasArgFlag(lowerArgs, L"--remote-debugging") ||
        HasArgFlag(lowerArgs, L"--headless") ||
        HasArgFlag(lowerArgs, L"-headless");

    // Enable privileged Marionette automation only when remote debugging flags are explicitly requested
    if (HasArgFlag(lowerArgs, L"--marionette") ||
        HasArgFlag(lowerArgs, L"-marionette") ||
        HasArgFlag(lowerArgs, L"--remote-debugging")) {
        SetEnvironmentVariableW(L"MOZ_REMOTE_ALLOW_SYSTEM_ACCESS", L"1");
    }

    // 6. Construct Launch Command Line (Allow native instance reuse unless user passed --no-remote)
    bool userSpecifiedProfile =
        HasArgFlag(lowerArgs, L"-profile") ||
        HasArgFlag(lowerArgs, L"--profile") ||
        HasArgFlag(lowerArgs, L"-p ") ||
        HasArgFlag(lowerArgs, L"--profile-manager") ||
        HasArgFlag(lowerArgs, L"-profilemanager");

    wchar_t noRegBuf[8] = {};
    bool skipReg = isAutomationRun || userSpecifiedProfile ||
                   (GetEnvironmentVariableW(L"MOZAIKA_NO_DEFAULT_REG", noRegBuf, 8) > 0 && noRegBuf[0] == L'1');
    if (!skipReg) {
        EnsureDefaultBrowserRegistration(rootDir);
        RepairMozaikaShortcuts(rootDir, GetSelfExePath());
        UpdateMozaikaJumpList(rootDir, GetSelfExePath());
    }

    std::wstring launchArgs = StripOsIntFlag(rawArgs);
    std::wstring cmdLine = L"\"" + runtimeExe + L"\"";

    if (!userSpecifiedProfile && DirectoryExists(profileDir)) {
        cmdLine += L" -profile \"" + profileDir + L"\"";
    }

    if (!launchArgs.empty()) {
        cmdLine += L" ";
        cmdLine += launchArgs;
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
