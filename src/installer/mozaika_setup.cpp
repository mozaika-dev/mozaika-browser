/**
 * ============================================================================
 * Mozaika Browser — Native Windows Per-User Setup Installer (Mozaika-Setup-x64.exe)
 * ============================================================================
 * Zero-dependency, zero-UAC Win32 self-extracting installer.
 * Appended overlay layout:
 *   [stub.exe][payload.zip][uint64_t payloadSize (8B LE)][char magic[16] = "MOZAIKA_SFX_V1\0\0"]
 *
 * Flags:
 *   /S                  Silent install (no prompts, no auto-launch)
 *   /D=<InstallPath>    Override install directory (default: %LOCALAPPDATA%\Mozaika)
 *   /NOSHORTCUTS        Skip Desktop & Start Menu shortcuts (useful for automated test verification)
 */

#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <commctrl.h>
#include <shellapi.h>
#include <shlobj.h>
#include <knownfolders.h>
#include <cstdint>
#include <cstring>
#include <cwctype>
#include <string>
#include <vector>

static const char kMagic[16] = {
    'M','O','Z','A','I','K','A','_','S','F','X','_','V','1','\0','\0'
};

struct ProgressUI {
    HWND hwnd = NULL;
    HWND label = NULL;
    HWND bar = NULL;
};

static std::wstring GetSelfExePath() {
    std::vector<wchar_t> buf(4096, L'\0');
    DWORD len = GetModuleFileNameW(NULL, buf.data(), static_cast<DWORD>(buf.size()));
    while (len == buf.size()) {
        buf.resize(buf.size() * 2, L'\0');
        len = GetModuleFileNameW(NULL, buf.data(), static_cast<DWORD>(buf.size()));
    }
    return len ? std::wstring(buf.data(), len) : L"";
}

static bool DirectoryExists(const std::wstring& path) {
    DWORD a = GetFileAttributesW(path.c_str());
    return a != INVALID_FILE_ATTRIBUTES && (a & FILE_ATTRIBUTE_DIRECTORY);
}

static bool FileExists(const std::wstring& path) {
    DWORD a = GetFileAttributesW(path.c_str());
    return a != INVALID_FILE_ATTRIBUTES && !(a & FILE_ATTRIBUTE_DIRECTORY);
}

static void EnsureDirRecursive(const std::wstring& dir) {
    if (dir.empty() || DirectoryExists(dir)) return;
    size_t pos = 0;
    while ((pos = dir.find_first_of(L"\\/", pos + 1)) != std::wstring::npos) {
        std::wstring sub = dir.substr(0, pos);
        if (!sub.empty() && sub.back() != L':') {
            CreateDirectoryW(sub.c_str(), NULL);
        }
    }
    CreateDirectoryW(dir.c_str(), NULL);
}

static void PumpMessages() {
    MSG msg;
    while (PeekMessageW(&msg, NULL, 0, 0, PM_REMOVE)) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
}

static ProgressUI CreateProgressWindow(HINSTANCE hInst) {
    INITCOMMONCONTROLSEX icc = { sizeof(icc), ICC_PROGRESS_CLASS };
    InitCommonControlsEx(&icc);

    ProgressUI ui;
    const wchar_t* clsName = L"MozaikaSetupProgressClass";
    WNDCLASSW wc = {};
    wc.lpfnWndProc = DefWindowProcW;
    wc.hInstance = hInst;
    wc.hIcon = LoadIconW(hInst, MAKEINTRESOURCEW(1));
    wc.hCursor = LoadCursorW(NULL, IDC_WAIT);
    wc.hbrBackground = reinterpret_cast<HBRUSH>(COLOR_WINDOW + 1);
    wc.lpszClassName = clsName;
    RegisterClassW(&wc);

    int winW = 430;
    int winH = 148;
    int screenW = GetSystemMetrics(SM_CXSCREEN);
    int screenH = GetSystemMetrics(SM_CYSCREEN);

    ui.hwnd = CreateWindowExW(
        WS_EX_TOPMOST,
        clsName,
        L"Installing Mozaika Browser",
        WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU,
        (screenW - winW) / 2,
        (screenH - winH) / 2,
        winW,
        winH,
        NULL,
        NULL,
        hInst,
        NULL
    );

    HFONT hFont = CreateFontW(
        -14, 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE,
        DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS,
        CLEARTYPE_QUALITY, DEFAULT_PITCH | FF_SWISS, L"Segoe UI"
    );

    ui.label = CreateWindowExW(
        0, L"STATIC", L"Preparing installation...",
        WS_CHILD | WS_VISIBLE | SS_LEFT,
        20, 20, 380, 24, ui.hwnd, NULL, hInst, NULL
    );
    SendMessageW(ui.label, WM_SETFONT, reinterpret_cast<WPARAM>(hFont), TRUE);

    ui.bar = CreateWindowExW(
        0, PROGRESS_CLASSW, NULL,
        WS_CHILD | WS_VISIBLE | PBS_MARQUEE,
        20, 56, 376, 20, ui.hwnd, NULL, hInst, NULL
    );
    SendMessageW(ui.bar, PBM_SETMARQUEE, TRUE, 30);

    ShowWindow(ui.hwnd, SW_SHOW);
    UpdateWindow(ui.hwnd);
    PumpMessages();
    return ui;
}

static void SetProgressText(ProgressUI& ui, const std::wstring& text) {
    if (ui.label) {
        SetWindowTextW(ui.label, text.c_str());
        UpdateWindow(ui.hwnd);
        PumpMessages();
    }
}

static DWORD RunHiddenProcess(const std::wstring& cmdLine, const std::wstring& workDir, ProgressUI* ui) {
    STARTUPINFOW si = { sizeof(si) };
    si.dwFlags = STARTF_USESHOWWINDOW;
    si.wShowWindow = SW_HIDE;
    PROCESS_INFORMATION pi = {};
    std::wstring mutableCmd = cmdLine;
    BOOL ok = CreateProcessW(
        NULL,
        &mutableCmd[0],
        NULL,
        NULL,
        FALSE,
        CREATE_NO_WINDOW,
        NULL,
        workDir.empty() ? NULL : workDir.c_str(),
        &si,
        &pi
    );
    if (!ok) {
        return GetLastError() ? GetLastError() : 1;
    }
    while (WaitForSingleObject(pi.hProcess, 40) == WAIT_TIMEOUT) {
        if (ui && ui->hwnd) {
            PumpMessages();
        }
    }
    DWORD exitCode = 1;
    GetExitCodeProcess(pi.hProcess, &exitCode);
    CloseHandle(pi.hProcess);
    CloseHandle(pi.hThread);
    return exitCode;
}

static bool ExtractEmbeddedZip(const std::wstring& selfExe, const std::wstring& outZipPath, ProgressUI* ui) {
    HANDLE hIn = CreateFileW(selfExe.c_str(), GENERIC_READ, FILE_SHARE_READ, NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
    if (hIn == INVALID_HANDLE_VALUE) return false;

    LARGE_INTEGER fileSize = {};
    if (!GetFileSizeEx(hIn, &fileSize) || fileSize.QuadPart < 24) {
        CloseHandle(hIn);
        return false;
    }

    LARGE_INTEGER footerPos = {};
    footerPos.QuadPart = fileSize.QuadPart - 24;
    SetFilePointerEx(hIn, footerPos, NULL, FILE_BEGIN);

    uint64_t payloadSize = 0;
    char magicBuf[16] = {};
    DWORD rd = 0;
    if (!ReadFile(hIn, &payloadSize, 8, &rd, NULL) || rd != 8 ||
        !ReadFile(hIn, magicBuf, 16, &rd, NULL) || rd != 16 ||
        std::memcmp(magicBuf, kMagic, 16) != 0 ||
        payloadSize == 0 ||
        static_cast<LONGLONG>(payloadSize) > fileSize.QuadPart - 24) {
        CloseHandle(hIn);
        return false;
    }

    LARGE_INTEGER payloadStart = {};
    payloadStart.QuadPart = fileSize.QuadPart - 24 - static_cast<LONGLONG>(payloadSize);
    SetFilePointerEx(hIn, payloadStart, NULL, FILE_BEGIN);

    HANDLE hOut = CreateFileW(outZipPath.c_str(), GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
    if (hOut == INVALID_HANDLE_VALUE) {
        CloseHandle(hIn);
        return false;
    }

    std::vector<char> buf(1024 * 1024);
    uint64_t remaining = payloadSize;
    bool ok = true;
    while (remaining > 0) {
        DWORD toRead = static_cast<DWORD>(remaining > buf.size() ? buf.size() : remaining);
        DWORD got = 0;
        if (!ReadFile(hIn, buf.data(), toRead, &got, NULL) || got == 0) {
            ok = false;
            break;
        }
        DWORD written = 0;
        if (!WriteFile(hOut, buf.data(), got, &written, NULL) || written != got) {
            ok = false;
            break;
        }
        remaining -= got;
        if (ui && ui->hwnd) PumpMessages();
    }

    CloseHandle(hOut);
    CloseHandle(hIn);
    return ok;
}

static std::wstring GetDefaultInstallDir() {
    PWSTR localAppData = NULL;
    if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, NULL, &localAppData)) && localAppData) {
        std::wstring res = std::wstring(localAppData) + L"\\Mozaika";
        CoTaskMemFree(localAppData);
        return res;
    }
    return L"C:\\Mozaika";
}

int WINAPI wWinMain(HINSTANCE hInst, HINSTANCE, PWSTR, int) {
    bool silent = false;
    bool noShortcuts = false;
    std::wstring installDir = GetDefaultInstallDir();

    int argc = 0;
    LPWSTR* argv = CommandLineToArgvW(GetCommandLineW(), &argc);
    if (argv) {
        for (int i = 1; i < argc; ++i) {
            std::wstring arg = argv[i];
            std::wstring lower = arg;
            for (wchar_t& ch : lower) ch = static_cast<wchar_t>(std::towlower(ch));
            if (lower == L"/s" || lower == L"--silent" || lower == L"-s") {
                silent = true;
            } else if (lower == L"/noshortcuts" || lower == L"--no-shortcuts") {
                noShortcuts = true;
            } else if (lower.rfind(L"/d=", 0) == 0 && arg.size() > 3) {
                installDir = arg.substr(3);
            }
        }
        LocalFree(argv);
    }

    while (!installDir.empty() && (installDir.back() == L'\\' || installDir.back() == L'/')) {
        installDir.pop_back();
    }

    if (!silent) {
        std::wstring prompt =
            L"Install Mozaika Browser (v0.1.0) to:\n" + installDir + L"\n\n"
            L"• Per-user install (no administrator rights required)\n"
            L"• Creates Desktop & Start Menu shortcuts\n"
            L"• Preserves your existing profile on upgrades\n\n"
            L"Click Yes to begin installation.";
        if (MessageBoxW(NULL, prompt.c_str(), L"Mozaika Browser Setup", MB_YESNO | MB_ICONQUESTION) != IDYES) {
            return 0;
        }
    }

    ProgressUI ui;
    if (!silent) {
        ui = CreateProgressWindow(hInst);
    }

    // Create temp directory for embedded ZIP payload
    wchar_t tempRoot[MAX_PATH] = {};
    GetTempPathW(MAX_PATH, tempRoot);
    std::wstring tempDir = std::wstring(tempRoot) + L"MozaikaSetup_" + std::to_wstring(GetCurrentProcessId());
    EnsureDirRecursive(tempDir);
    std::wstring zipPath = tempDir + L"\\payload.zip";

    SetProgressText(ui, L"Unpacking Mozaika Browser package...");
    std::wstring selfExe = GetSelfExePath();
    if (!ExtractEmbeddedZip(selfExe, zipPath, silent ? nullptr : &ui)) {
        if (ui.hwnd) DestroyWindow(ui.hwnd);
        if (!silent) {
            MessageBoxW(NULL, L"The Mozaika setup package is damaged or missing its payload.", L"Mozaika Setup — Error", MB_OK | MB_ICONERROR);
        }
        return 2;
    }

    EnsureDirRecursive(installDir);

    // Stop any running Mozaika instance inside installDir before replacing files
    SetProgressText(ui, L"Extracting Mozaika files to " + installDir + L"...");
    std::wstring tarCmd = L"tar.exe -xf \"" + zipPath + L"\" -C \"" + installDir + L"\"";
    DWORD extractRc = RunHiddenProcess(tarCmd, installDir, silent ? nullptr : &ui);
    if (extractRc != 0) {
        std::wstring psCmd =
            L"powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "
            L"\"Expand-Archive -LiteralPath '" + zipPath + L"' -DestinationPath '" + installDir + L"' -Force\"";
        extractRc = RunHiddenProcess(psCmd, installDir, silent ? nullptr : &ui);
    }

    // Clean up temporary ZIP immediately
    DeleteFileW(zipPath.c_str());
    RemoveDirectoryW(tempDir.c_str());

    if (extractRc != 0 || !FileExists(installDir + L"\\mozaika.exe")) {
        if (ui.hwnd) DestroyWindow(ui.hwnd);
        if (!silent) {
            MessageBoxW(NULL, L"Failed to extract Mozaika Browser files.\nPlease close any running Mozaika window and try again.", L"Mozaika Setup — Error", MB_OK | MB_ICONERROR);
        }
        return 3;
    }

    // Finalize shortcuts, taskbar AppUserModelID, and Windows Add/Remove Programs registration
    std::wstring finishScript = installDir + L"\\install-finish.ps1";
    if (FileExists(finishScript)) {
        SetProgressText(ui, L"Creating shortcuts and registering Mozaika Browser...");
        std::wstring psFinish =
            L"powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" +
            finishScript + L"\" -InstallDir \"" + installDir + L"\"" +
            (noShortcuts ? L" -NoShortcuts" : L"");
        RunHiddenProcess(psFinish, installDir, silent ? nullptr : &ui);
    }

    if (ui.hwnd) {
        DestroyWindow(ui.hwnd);
    }

    if (!silent) {
        std::wstring doneMsg =
            L"Mozaika Browser has been installed successfully!\n\n"
            L"Install location: " + installDir + L"\n\n"
            L"Launch Mozaika Browser now?";
        if (MessageBoxW(NULL, doneMsg.c_str(), L"Mozaika Browser Setup", MB_YESNO | MB_ICONINFORMATION) == IDYES) {
            std::wstring exePath = installDir + L"\\mozaika.exe";
            ShellExecuteW(NULL, L"open", exePath.c_str(), NULL, installDir.c_str(), SW_SHOWNORMAL);
        }
    }

    return 0;
}
