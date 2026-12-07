/**
 * ============================================================================
 * Mozaika Browser — Native Dark-Mode Material You Windows Installer
 * ============================================================================
 * Zero-dependency, zero-UAC Win32 + GDI+ self-extracting installer.
 * Appended overlay layout:
 *   [stub.exe][payload.zip][uint64_t payloadSize (8B LE)][char magic[16] = "MOZAIKA_SFX_V1\0\0"]
 *
 * Flags:
 *   /S                     Silent install (no UI, no auto-launch)
 *   /D=<InstallPath>       Override install directory (default: %LOCALAPPDATA%\Mozaika)
 *   /NOSHORTCUTS           Skip Desktop & Start Menu shortcuts
 *   /PREVIEW-UI            Show interactive UI preview without extracting (for QA screenshots)
 *   /PREVIEW-STATE=<name>  Initial preview state: welcome | installing | done
 */

#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#define WIN32_LEAN_AND_MEAN

#include <windows.h>
#include <windowsx.h>
#include <dwmapi.h>
#include <objbase.h>
#include <gdiplus.h>
#include <shellapi.h>
#include <shlobj.h>
#include <shobjidl.h>
#include <knownfolders.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <cwctype>
#include <string>
#include <vector>

using namespace Gdiplus;

static const char kMagic[16] = {
    'M','O','Z','A','I','K','A','_','S','F','X','_','V','1','\0','\0'
};

static const UINT WM_APP_PROGRESS = WM_APP + 10;
static const UINT WM_APP_DONE     = WM_APP + 11;
static const UINT_PTR kAnimTimerId = 101;

// Logical window dimensions (scaled cleanly by monitor DPI)
static const int kWinLogicalW = 580;
static const int kWinLogicalH = 440;

enum class UIState {
    Welcome,
    Installing,
    Finished,
    Error
};

enum class HitId {
    None,
    CloseBtn,
    MinBtn,
    ChangePathBtn,
    ToggleShortcuts,
    ToggleLaunch,
    PrimaryBtn,
    SecondaryBtn
};

struct RectFBox {
    float x = 0, y = 0, w = 0, h = 0;
    bool contains(float px, float py) const {
        return px >= x && px <= x + w && py >= y && py <= y + h;
    }
};

struct InstallerApp {
    HINSTANCE hInst = NULL;
    HWND hwnd = NULL;
    HICON hIconBig = NULL;
    HICON hIconSmall = NULL;
    float dpiScale = 1.0f;

    UIState state = UIState::Welcome;
    bool previewMode = false;
    bool createShortcuts = true;
    bool launchAfter = true;
    std::wstring installDir;
    std::wstring statusText = L"Preparing installation...";
    std::wstring errorText;
    int progressPct = 0;
    float animPhase = 0.0f;

    HitId hoverHit = HitId::None;
    HitId pressedHit = HitId::None;
    bool mouseTracked = false;

    // Interactive layout rectangles (in logical px)
    RectFBox rcMinBtn;
    RectFBox rcCloseBtn;
    RectFBox rcChangePath;
    RectFBox rcToggleShortcuts;
    RectFBox rcToggleLaunch;
    RectFBox rcPrimaryBtn;
    RectFBox rcSecondaryBtn;

    HANDLE workerThread = NULL;
    CRITICAL_SECTION cs;
};

static InstallerApp gApp;

// ============================================================================
// Filesystem & Process Utilities
// ============================================================================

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

static std::wstring GetDefaultInstallDir() {
    PWSTR localAppData = NULL;
    if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, NULL, &localAppData)) && localAppData) {
        std::wstring res = std::wstring(localAppData) + L"\\Mozaika";
        CoTaskMemFree(localAppData);
        return res;
    }
    return L"C:\\Mozaika";
}

static void PostStatus(int pct, const std::wstring& text) {
    if (!gApp.hwnd) return;
    EnterCriticalSection(&gApp.cs);
    gApp.progressPct = std::max(0, std::min(100, pct));
    gApp.statusText = text;
    LeaveCriticalSection(&gApp.cs);
    PostMessageW(gApp.hwnd, WM_APP_PROGRESS, static_cast<WPARAM>(pct), 0);
}

static DWORD RunHiddenProcess(const std::wstring& cmdLine, const std::wstring& workDir) {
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
    WaitForSingleObject(pi.hProcess, INFINITE);
    DWORD exitCode = 1;
    GetExitCodeProcess(pi.hProcess, &exitCode);
    CloseHandle(pi.hProcess);
    CloseHandle(pi.hThread);
    return exitCode;
}

static bool ExtractEmbeddedZip(const std::wstring& selfExe, const std::wstring& outZipPath, bool reportProgress) {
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
    uint64_t done = 0;
    int lastPct = -1;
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
        done += got;
        if (reportProgress && payloadSize > 0) {
            int pct = 8 + static_cast<int>((done * 32) / payloadSize);
            if (pct != lastPct) {
                lastPct = pct;
                PostStatus(pct, L"Unpacking Mozaika package...");
            }
        }
    }

    CloseHandle(hOut);
    CloseHandle(hIn);
    return ok;
}

static int PerformInstallCore(const std::wstring& installDir, bool createShortcuts, bool reportProgress, std::wstring* errOut) {
    wchar_t tempRoot[MAX_PATH] = {};
    GetTempPathW(MAX_PATH, tempRoot);
    std::wstring tempDir = std::wstring(tempRoot) + L"MozaikaSetup_" + std::to_wstring(GetCurrentProcessId());
    EnsureDirRecursive(tempDir);
    std::wstring zipPath = tempDir + L"\\payload.zip";

    if (reportProgress) PostStatus(6, L"Unpacking Mozaika package...");
    std::wstring selfExe = GetSelfExePath();
    if (!ExtractEmbeddedZip(selfExe, zipPath, reportProgress)) {
        DeleteFileW(zipPath.c_str());
        RemoveDirectoryW(tempDir.c_str());
        if (errOut) *errOut = L"The Mozaika setup package is damaged or missing its embedded payload.";
        return 2;
    }

    EnsureDirRecursive(installDir);

    if (reportProgress) PostStatus(44, L"Extracting Mozaika browser files...");
    std::wstring tarCmd = L"tar.exe -xf \"" + zipPath + L"\" -C \"" + installDir + L"\"";
    DWORD extractRc = RunHiddenProcess(tarCmd, installDir);
    if (extractRc != 0) {
        if (reportProgress) PostStatus(55, L"Extracting with PowerShell archive helper...");
        std::wstring psCmd =
            L"powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "
            L"\"Expand-Archive -LiteralPath '" + zipPath + L"' -DestinationPath '" + installDir + L"' -Force\"";
        extractRc = RunHiddenProcess(psCmd, installDir);
    }

    DeleteFileW(zipPath.c_str());
    RemoveDirectoryW(tempDir.c_str());

    if (extractRc != 0 || !FileExists(installDir + L"\\mozaika.exe")) {
        if (errOut) *errOut = L"Could not extract Mozaika files. Close any running Mozaika windows and try again.";
        return 3;
    }

    std::wstring finishScript = installDir + L"\\install-finish.ps1";
    if (FileExists(finishScript)) {
        if (reportProgress) PostStatus(84, L"Registering Mozaika & creating shortcuts...");
        std::wstring psFinish =
            L"powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" +
            finishScript + L"\" -InstallDir \"" + installDir + L"\"" +
            (!createShortcuts ? L" -NoShortcuts" : L"");
        RunHiddenProcess(psFinish, installDir);
    }

    if (reportProgress) PostStatus(100, L"Installation complete");
    return 0;
}

static DWORD WINAPI InstallWorkerProc(LPVOID) {
    std::wstring targetDir;
    bool shortcuts = true;
    EnterCriticalSection(&gApp.cs);
    targetDir = gApp.installDir;
    shortcuts = gApp.createShortcuts;
    LeaveCriticalSection(&gApp.cs);

    std::wstring err;
    int rc = PerformInstallCore(targetDir, shortcuts, true, &err);

    EnterCriticalSection(&gApp.cs);
    gApp.errorText = err;
    LeaveCriticalSection(&gApp.cs);

    PostMessageW(gApp.hwnd, WM_APP_DONE, static_cast<WPARAM>(rc), 0);
    return 0;
}

static bool BrowseForInstallFolder(HWND owner, std::wstring& pathInOut) {
    IFileOpenDialog* pDialog = NULL;
    HRESULT hr = CoCreateInstance(CLSID_FileOpenDialog, NULL, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&pDialog));
    if (FAILED(hr) || !pDialog) return false;

    DWORD opts = 0;
    pDialog->GetOptions(&opts);
    pDialog->SetOptions(opts | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST);
    pDialog->SetTitle(L"Choose Mozaika Install Folder");

    bool changed = false;
    if (SUCCEEDED(pDialog->Show(owner))) {
        IShellItem* pItem = NULL;
        if (SUCCEEDED(pDialog->GetResult(&pItem)) && pItem) {
            PWSTR pszPath = NULL;
            if (SUCCEEDED(pItem->GetDisplayName(SIGDN_FILESYSPATH, &pszPath)) && pszPath) {
                std::wstring chosen(pszPath);
                CoTaskMemFree(pszPath);
                while (!chosen.empty() && (chosen.back() == L'\\' || chosen.back() == L'/')) {
                    chosen.pop_back();
                }
                std::wstring lower = chosen;
                for (wchar_t& c : lower) c = static_cast<wchar_t>(std::towlower(c));
                if (lower.size() < 8 || lower.rfind(L"\\mozaika") != lower.size() - 8) {
                    chosen += L"\\Mozaika";
                }
                pathInOut = chosen;
                changed = true;
            }
            pItem->Release();
        }
    }
    pDialog->Release();
    return changed;
}

static void LaunchInstalledBrowser() {
    std::wstring exePath = gApp.installDir + L"\\mozaika.exe";
    if (FileExists(exePath)) {
        ShellExecuteW(NULL, L"open", exePath.c_str(), NULL, gApp.installDir.c_str(), SW_SHOWNORMAL);
    }
}

// ============================================================================
// GDI+ Material You Bento Dark Renderer (Zero Neon, Zero Gradients)
// ============================================================================

namespace Theme {
    static const Color Bg             (255,  17,  19,  24); // #111318
    static const Color FrameHairline  (255,  36,  40,  50); // #242832
    static const Color Card           (255,  26,  29,  36); // #1a1d24
    static const Color CardHover      (255,  33,  37,  46); // #21252e
    static const Color CardActive     (255,  31,  39,  54); // #1f2736
    static const Color Chip           (255,  39,  43,  54); // #272b36
    static const Color ChipHover      (255,  49,  54,  67); // #313643
    static const Color ChipPressed    (255,  56,  62,  76); // #383e4c
    static const Color Divider        (255,  38,  42,  52); // #262a34
    static const Color Primary        (255, 168, 199, 250); // #a8c7fa (Material You tonal blue)
    static const Color PrimaryHover   (255, 186, 212, 252); // #bad4fc
    static const Color PrimaryPressed (255, 148, 184, 242); // #94b8f2
    static const Color OnPrimary      (255,  17,  24,  39); // #111827
    static const Color PrimaryCont    (255,  37,  51,  74); // #25334a
    static const Color ErrorCont      (255,  61,  34,  38); // #3d2226
    static const Color OnErrorCont    (255, 242, 184, 181); // #f2b8b5
    static const Color Text           (255, 238, 240, 246); // #eef0f6
    static const Color TextMuted      (255, 154, 160, 176); // #9aa0b0
    static const Color TextDim        (255, 118, 124, 140); // #767c8c
    static const Color IconSoft       (255, 196, 202, 216); // #c4cad8
}

static void AddRoundedRectPath(GraphicsPath& path, float x, float y, float w, float h, float r) {
    float rr = std::min(r, std::min(w, h) * 0.5f);
    float d = rr * 2.0f;
    if (rr <= 0.1f) {
        path.AddRectangle(RectF(x, y, w, h));
        return;
    }
    path.AddArc(x, y, d, d, 180.0f, 90.0f);
    path.AddArc(x + w - d, y, d, d, 270.0f, 90.0f);
    path.AddArc(x + w - d, y + h - d, d, d, 0.0f, 90.0f);
    path.AddArc(x, y + h - d, d, d, 90.0f, 90.0f);
    path.CloseFigure();
}

static void FillRoundedRect(Graphics& g, float x, float y, float w, float h, float r, const Brush& brush) {
    GraphicsPath path;
    AddRoundedRectPath(path, x, y, w, h, r);
    g.FillPath(&brush, &path);
}

static void DrawBentoCard(Graphics& g, float x, float y, float w, float h, float r, const Color& fill) {
    SolidBrush bFill(fill);
    FillRoundedRect(g, x, y, w, h, r, bFill);
}

static void DrawCheckMark(Graphics& g, float cx, float cy, float scale, const Color& col, float strokeW) {
    Pen p(col, strokeW);
    p.SetStartCap(LineCapRound);
    p.SetEndCap(LineCapRound);
    p.SetLineJoin(LineJoinRound);
    PointF pts[3] = {
        PointF(cx - 4.5f * scale, cy + 0.3f * scale),
        PointF(cx - 1.2f * scale, cy + 3.6f * scale),
        PointF(cx + 5.0f * scale, cy - 3.2f * scale)
    };
    g.DrawLines(&p, pts, 3);
}

static void DrawFolderIcon(Graphics& g, float x, float y, float size, const Color& col) {
    float s = size / 16.0f;
    Pen p(col, 1.5f);
    p.SetLineJoin(LineJoinRound);
    p.SetStartCap(LineCapRound);
    p.SetEndCap(LineCapRound);
    GraphicsPath path;
    path.AddLine(x + 2.0f * s, y + 4.0f * s, x + 6.4f * s, y + 4.0f * s);
    path.AddLine(x + 8.0f * s, y + 5.8f * s, x + 14.0f * s, y + 5.8f * s);
    path.AddLine(x + 14.0f * s, y + 5.8f * s, x + 14.0f * s, y + 12.5f * s);
    path.AddLine(x + 14.0f * s, y + 12.5f * s, x + 2.0f * s, y + 12.5f * s);
    path.CloseFigure();
    g.DrawPath(&p, &path);
}

static void DrawGridIcon(Graphics& g, float cx, float cy, const Color& col) {
    SolidBrush b(col);
    float s = 4.2f, gap = 2.6f;
    float x0 = cx - s - gap * 0.5f;
    float y0 = cy - s - gap * 0.5f;
    FillRoundedRect(g, x0,           y0,           s, s, 1.2f, b);
    FillRoundedRect(g, x0 + s + gap, y0,           s, s, 1.2f, b);
    FillRoundedRect(g, x0,           y0 + s + gap, s, s, 1.2f, b);
    FillRoundedRect(g, x0 + s + gap, y0 + s + gap, s, s, 1.2f, b);
}

static void DrawSlidersIcon(Graphics& g, float cx, float cy, const Color& col) {
    Pen p(col, 1.4f);
    p.SetStartCap(LineCapRound);
    p.SetEndCap(LineCapRound);
    g.DrawLine(&p, cx - 5.0f, cy - 2.6f, cx + 5.0f, cy - 2.6f);
    g.DrawLine(&p, cx - 5.0f, cy + 2.6f, cx + 5.0f, cy + 2.6f);
    SolidBrush b(col);
    g.FillEllipse(&b, cx - 2.5f, cy - 4.4f, 3.6f, 3.6f);
    g.FillEllipse(&b, cx + 0.3f, cy + 0.8f, 3.6f, 3.6f);
}

static void DrawLaunchArrowIcon(Graphics& g, float cx, float cy, const Color& col) {
    Pen p(col, 1.55f);
    p.SetStartCap(LineCapRound);
    p.SetEndCap(LineCapRound);
    p.SetLineJoin(LineJoinRound);
    g.DrawLine(&p, cx - 4.5f, cy + 4.5f, cx + 4.5f, cy - 4.5f);
    PointF head[3] = {
        PointF(cx - 1.0f, cy - 4.5f),
        PointF(cx + 4.5f, cy - 4.5f),
        PointF(cx + 4.5f, cy + 1.0f)
    };
    g.DrawLines(&p, head, 3);
}

static void DrawPillButton(
    Graphics& g,
    const RectFBox& box,
    const std::wstring& label,
    const Font& font,
    bool isPrimary,
    bool hovered,
    bool pressed
) {
    Color fill = isPrimary
        ? (pressed ? Theme::PrimaryPressed : (hovered ? Theme::PrimaryHover : Theme::Primary))
        : (pressed ? Theme::ChipPressed    : (hovered ? Theme::ChipHover    : Theme::Chip));
    Color textCol = isPrimary ? Theme::OnPrimary : Theme::Text;

    SolidBrush bFill(fill);
    FillRoundedRect(g, box.x, box.y, box.w, box.h, box.h * 0.5f, bFill);

    SolidBrush bText(textCol);
    StringFormat sf;
    sf.SetAlignment(StringAlignmentCenter);
    sf.SetLineAlignment(StringAlignmentCenter);
    sf.SetTrimming(StringTrimmingEllipsisCharacter);
    sf.SetFormatFlags(StringFormatFlagsNoWrap);
    g.DrawString(label.c_str(), -1, &font, RectF(box.x, box.y - 0.5f, box.w, box.h), &sf, &bText);
}

static void DrawSwitchPill(Graphics& g, float x, float y, bool checked) {
    float swW = 38.0f, swH = 22.0f;
    SolidBrush bTrack(checked ? Theme::Primary : Color(255, 45, 50, 62));
    FillRoundedRect(g, x, y, swW, swH, swH * 0.5f, bTrack);

    float thumbR = checked ? 7.8f : 6.2f;
    float thumbCX = checked ? (x + swW - 11.0f) : (x + 11.0f);
    float thumbCY = y + swH * 0.5f;
    SolidBrush bThumb(checked ? Theme::OnPrimary : Theme::TextMuted);
    g.FillEllipse(&bThumb, thumbCX - thumbR, thumbCY - thumbR, thumbR * 2.0f, thumbR * 2.0f);
}

static void DrawToggleBentoCard(
    Graphics& g,
    const RectFBox& box,
    const std::wstring& title,
    const std::wstring& subtitle,
    bool isShortcutIcon,
    bool checked,
    bool hovered,
    const Font& fTitle,
    const Font& fSub
) {
    DrawBentoCard(g, box.x, box.y, box.w, box.h, 18.0f, hovered ? Theme::CardHover : Theme::Card);

    // Top-left icon badge
    float badgeX = box.x + 16.0f;
    float badgeY = box.y + 16.0f;
    SolidBrush bBadge(checked ? Theme::PrimaryCont : Theme::Chip);
    FillRoundedRect(g, badgeX, badgeY, 30.0f, 30.0f, 9.0f, bBadge);
    Color icoCol = checked ? Theme::Primary : Theme::IconSoft;
    if (isShortcutIcon) {
        DrawGridIcon(g, badgeX + 15.0f, badgeY + 15.0f, icoCol);
    } else {
        DrawLaunchArrowIcon(g, badgeX + 15.0f, badgeY + 15.0f, icoCol);
    }

    // Top-right Material You switch
    DrawSwitchPill(g, box.x + box.w - 16.0f - 38.0f, box.y + 20.0f, checked);

    // Bottom title & subtitle
    StringFormat sfL;
    sfL.SetAlignment(StringAlignmentNear);
    sfL.SetLineAlignment(StringAlignmentNear);
    sfL.SetTrimming(StringTrimmingEllipsisCharacter);
    sfL.SetFormatFlags(StringFormatFlagsNoWrap);

    SolidBrush bTitle(Theme::Text);
    SolidBrush bSub(Theme::TextMuted);
    g.DrawString(title.c_str(), -1, &fTitle, RectF(box.x + 16.0f, box.y + 56.0f, box.w - 32.0f, 19.0f), &sfL, &bTitle);
    g.DrawString(subtitle.c_str(), -1, &fSub, RectF(box.x + 16.0f, box.y + 76.0f, box.w - 32.0f, 17.0f), &sfL, &bSub);
}

static void DrawStepPillHeader(Graphics& g, float W, UIState state, const Font& fStep) {
    const float pillW = 216.0f, pillH = 28.0f;
    const float pillX = (W - pillW) * 0.5f;
    const float pillY = 10.0f;
    DrawBentoCard(g, pillX, pillY, pillW, pillH, 14.0f, Theme::Card);

    int activeIdx = 0;
    if (state == UIState::Installing) activeIdx = 1;
    else if (state == UIState::Finished || state == UIState::Error) activeIdx = 2;

    const wchar_t* labels[3] = { L"Setup", L"Install", L"Ready" };
    float segW = (pillW - 6.0f) / 3.0f;
    StringFormat sfC;
    sfC.SetAlignment(StringAlignmentCenter);
    sfC.SetLineAlignment(StringAlignmentCenter);

    for (int i = 0; i < 3; ++i) {
        float sx = pillX + 3.0f + i * segW;
        if (i == activeIdx) {
            SolidBrush bAct(Color(255, 45, 52, 68));
            FillRoundedRect(g, sx, pillY + 3.0f, segW, pillH - 6.0f, 11.0f, bAct);
        }
        SolidBrush bTxt(i == activeIdx ? Theme::Text : Theme::TextDim);
        g.DrawString(labels[i], -1, &fStep, RectF(sx, pillY + 2.5f, segW, pillH - 6.0f), &sfC, &bTxt);
    }
}

static void ComputeLayout() {
    gApp.rcMinBtn          = { kWinLogicalW - 86.0f, 10.0f, 28.0f, 28.0f };
    gApp.rcCloseBtn        = { kWinLogicalW - 52.0f, 10.0f, 28.0f, 28.0f };
    gApp.rcChangePath      = { kWinLogicalW - 24.0f - 16.0f - 78.0f, 190.0f, 78.0f, 32.0f };
    gApp.rcToggleShortcuts = { 24.0f, 248.0f, 263.0f, 102.0f };
    gApp.rcToggleLaunch    = { 293.0f, 248.0f, 263.0f, 102.0f };
    gApp.rcPrimaryBtn      = { kWinLogicalW - 24.0f - 156.0f, kWinLogicalH - 64.0f, 156.0f, 40.0f };
    gApp.rcSecondaryBtn    = { kWinLogicalW - 24.0f - 156.0f - 8.0f - 96.0f, kWinLogicalH - 64.0f, 96.0f, 40.0f };
}

static HitId HitTestPoint(float lx, float ly) {
    if (gApp.rcCloseBtn.contains(lx, ly)) return HitId::CloseBtn;
    if (gApp.rcMinBtn.contains(lx, ly)) return HitId::MinBtn;

    if (gApp.state == UIState::Welcome) {
        if (gApp.rcChangePath.contains(lx, ly)) return HitId::ChangePathBtn;
        if (gApp.rcToggleShortcuts.contains(lx, ly)) return HitId::ToggleShortcuts;
        if (gApp.rcToggleLaunch.contains(lx, ly)) return HitId::ToggleLaunch;
        if (gApp.rcPrimaryBtn.contains(lx, ly)) return HitId::PrimaryBtn;
        if (gApp.rcSecondaryBtn.contains(lx, ly)) return HitId::SecondaryBtn;
    } else if (gApp.state == UIState::Finished) {
        if (gApp.rcPrimaryBtn.contains(lx, ly)) return HitId::PrimaryBtn;
        if (gApp.rcSecondaryBtn.contains(lx, ly)) return HitId::SecondaryBtn;
    } else if (gApp.state == UIState::Error) {
        if (gApp.rcPrimaryBtn.contains(lx, ly)) return HitId::PrimaryBtn;
    }
    return HitId::None;
}

static void DrawAppIconAt(HDC memDC, HICON hIcon, float lx, float ly, float lSize) {
    if (!hIcon) return;
    int px = static_cast<int>(std::round(lx * gApp.dpiScale));
    int py = static_cast<int>(std::round(ly * gApp.dpiScale));
    int psz = static_cast<int>(std::round(lSize * gApp.dpiScale));
    DrawIconEx(memDC, px, py, hIcon, psz, psz, 0, NULL, DI_NORMAL);
}

static void RenderWindow(HWND hwnd) {
    PAINTSTRUCT ps;
    HDC hdc = BeginPaint(hwnd, &ps);

    RECT rcClient = {};
    GetClientRect(hwnd, &rcClient);
    int physW = std::max(1, static_cast<int>(rcClient.right - rcClient.left));
    int physH = std::max(1, static_cast<int>(rcClient.bottom - rcClient.top));

    HDC memDC = CreateCompatibleDC(hdc);
    HBITMAP memBmp = CreateCompatibleBitmap(hdc, physW, physH);
    HGDIOBJ oldBmp = SelectObject(memDC, memBmp);

    {
        Graphics g(memDC);
        g.SetSmoothingMode(SmoothingModeAntiAlias);
        g.SetTextRenderingHint(TextRenderingHintClearTypeGridFit);
        g.SetInterpolationMode(InterpolationModeHighQualityBicubic);
        g.ScaleTransform(gApp.dpiScale, gApp.dpiScale);

        const float W = static_cast<float>(kWinLogicalW);
        const float H = static_cast<float>(kWinLogicalH);

        // 1. Clean Flat Material You Dark Surface (zero ambient glow, zero gradients)
        SolidBrush bBg(Theme::Bg);
        g.FillRectangle(&bBg, 0.0f, 0.0f, W, H);

        // Subtle 1px outer window hairline
        Pen pFrame(Theme::FrameHairline, 1.0f);
        g.DrawRectangle(&pFrame, 0.5f, 0.5f, W - 1.0f, H - 1.0f);

        FontFamily ff(L"Segoe UI");
        Font fBrand(&ff, 12.5f, FontStyleBold, UnitPixel);
        Font fStep(&ff, 11.0f, FontStyleBold, UnitPixel);
        Font fHero(&ff, 21.0f, FontStyleBold, UnitPixel);
        Font fSub(&ff, 12.0f, FontStyleRegular, UnitPixel);
        Font fCardTitle(&ff, 13.0f, FontStyleBold, UnitPixel);
        Font fSmallBold(&ff, 11.5f, FontStyleBold, UnitPixel);
        Font fCardSub(&ff, 11.5f, FontStyleRegular, UnitPixel);
        Font fLabel(&ff, 11.0f, FontStyleBold, UnitPixel);
        Font fPath(&ff, 12.5f, FontStyleRegular, UnitPixel);
        Font fBtn(&ff, 12.5f, FontStyleBold, UnitPixel);
        Font fBtnSmall(&ff, 11.5f, FontStyleBold, UnitPixel);

        StringFormat sfL;
        sfL.SetAlignment(StringAlignmentNear);
        sfL.SetLineAlignment(StringAlignmentCenter);
        sfL.SetTrimming(StringTrimmingEllipsisPath);
        sfL.SetFormatFlags(StringFormatFlagsNoWrap);

        StringFormat sfLTop;
        sfLTop.SetAlignment(StringAlignmentNear);
        sfLTop.SetLineAlignment(StringAlignmentNear);
        sfLTop.SetTrimming(StringTrimmingEllipsisCharacter);
        sfLTop.SetFormatFlags(StringFormatFlagsNoWrap);

        StringFormat sfC;
        sfC.SetAlignment(StringAlignmentCenter);
        sfC.SetLineAlignment(StringAlignmentCenter);

        // 2. Minimal Top Bar (Brand + Material You Step Pill + Flat Window Controls)
        {
            SolidBrush bBrand(Theme::Text);
            g.DrawString(L"Mozaika", -1, &fBrand, RectF(48.0f, 12.0f, 110.0f, 24.0f), &sfL, &bBrand);

            DrawStepPillHeader(g, W, gApp.state, fStep);

            // Minimize button
            if (gApp.hoverHit == HitId::MinBtn) {
                SolidBrush bH(Theme::Chip);
                FillRoundedRect(g, gApp.rcMinBtn.x, gApp.rcMinBtn.y, gApp.rcMinBtn.w, gApp.rcMinBtn.h, 14.0f, bH);
            }
            Pen pCap(Theme::TextMuted, 1.5f);
            g.DrawLine(&pCap, gApp.rcMinBtn.x + 9.0f, gApp.rcMinBtn.y + 15.0f, gApp.rcMinBtn.x + 19.0f, gApp.rcMinBtn.y + 15.0f);

            // Close button
            bool canClose = (gApp.state != UIState::Installing || gApp.previewMode);
            if (canClose && gApp.hoverHit == HitId::CloseBtn) {
                SolidBrush bH(Theme::ErrorCont);
                FillRoundedRect(g, gApp.rcCloseBtn.x, gApp.rcCloseBtn.y, gApp.rcCloseBtn.w, gApp.rcCloseBtn.h, 14.0f, bH);
            }
            Pen pClose(canClose ? (gApp.hoverHit == HitId::CloseBtn ? Theme::OnErrorCont : Theme::TextMuted) : Color(90, 118, 124, 140), 1.5f);
            float cx = gApp.rcCloseBtn.x + 14.0f;
            float cy = gApp.rcCloseBtn.y + 14.0f;
            g.DrawLine(&pClose, cx - 4.2f, cy - 4.2f, cx + 4.2f, cy + 4.2f);
            g.DrawLine(&pClose, cx + 4.2f, cy - 4.2f, cx - 4.2f, cy + 4.2f);
        }

        // Snapshot mutable strings safely
        std::wstring curDir, curStatus, curError;
        int curPct = 0;
        EnterCriticalSection(&gApp.cs);
        curDir = gApp.installDir;
        curStatus = gApp.statusText;
        curError = gApp.errorText;
        curPct = gApp.progressPct;
        LeaveCriticalSection(&gApp.cs);

        // 3. State Body (Pure Material You Bento Containers)
        if (gApp.state == UIState::Welcome) {
            // Row 1 Left: Hero Bento Tile
            DrawBentoCard(g, 24.0f, 58.0f, 344.0f, 106.0f, 18.0f, Theme::Card);
            SolidBrush bIconBox(Theme::Chip);
            FillRoundedRect(g, 42.0f, 86.0f, 50.0f, 50.0f, 14.0f, bIconBox);

            SolidBrush bWhite(Theme::Text);
            SolidBrush bMuted(Theme::TextMuted);
            SolidBrush bDim(Theme::TextDim);
            g.DrawString(L"Install Mozaika", -1, &fHero, RectF(106.0f, 83.0f, 248.0f, 30.0f), &sfL, &bWhite);
            g.DrawString(L"Spatial browsing. Pure Material You.", -1, &fSub, RectF(106.0f, 114.0f, 248.0f, 20.0f), &sfL, &bMuted);

            // Row 1 Right: Compact Info Bento Tile
            DrawBentoCard(g, 374.0f, 58.0f, 182.0f, 106.0f, 18.0f, Theme::Card);
            {
                // Mini row 1: Per-user
                SolidBrush bBadge1(Theme::PrimaryCont);
                FillRoundedRect(g, 388.0f, 72.0f, 24.0f, 24.0f, 7.0f, bBadge1);
                DrawCheckMark(g, 400.0f, 84.0f, 0.9f, Theme::Primary, 1.6f);
                g.DrawString(L"Per-user", -1, &fSmallBold, RectF(420.0f, 69.0f, 124.0f, 16.0f), &sfLTop, &bWhite);
                g.DrawString(L"No admin needed", -1, &fCardSub, RectF(420.0f, 85.0f, 124.0f, 16.0f), &sfLTop, &bMuted);

                Pen pDiv(Theme::Divider, 1.0f);
                g.DrawLine(&pDiv, 388.0f, 111.0f, 542.0f, 111.0f);

                // Mini row 2: Guided setup
                SolidBrush bBadge2(Theme::Chip);
                FillRoundedRect(g, 388.0f, 125.0f, 24.0f, 24.0f, 7.0f, bBadge2);
                DrawSlidersIcon(g, 400.0f, 137.0f, Theme::IconSoft);
                g.DrawString(L"Guided setup", -1, &fSmallBold, RectF(420.0f, 122.0f, 124.0f, 16.0f), &sfLTop, &bWhite);
                g.DrawString(L"Themes & layout next", -1, &fCardSub, RectF(420.0f, 138.0f, 124.0f, 16.0f), &sfLTop, &bMuted);
            }

            // Row 2: Install Folder Bento Tile
            DrawBentoCard(g, 24.0f, 170.0f, 532.0f, 72.0f, 18.0f, Theme::Card);
            FillRoundedRect(g, 40.0f, 188.0f, 36.0f, 36.0f, 10.0f, bIconBox);
            DrawFolderIcon(g, 50.0f, 198.0f, 16.0f, Theme::IconSoft);

            g.DrawString(L"Install folder", -1, &fLabel, RectF(88.0f, 185.0f, 354.0f, 16.0f), &sfLTop, &bMuted);
            g.DrawString(curDir.c_str(), -1, &fPath, RectF(88.0f, 202.0f, 356.0f, 22.0f), &sfL, &bWhite);

            DrawPillButton(
                g, gApp.rcChangePath, L"Change", fBtnSmall, false,
                gApp.hoverHit == HitId::ChangePathBtn, gApp.pressedHit == HitId::ChangePathBtn
            );

            // Row 3: Two Side-by-Side Toggle Bento Tiles
            DrawToggleBentoCard(
                g, gApp.rcToggleShortcuts,
                L"Shortcuts", L"Desktop & Start Menu",
                true, gApp.createShortcuts, gApp.hoverHit == HitId::ToggleShortcuts,
                fCardTitle, fCardSub
            );
            DrawToggleBentoCard(
                g, gApp.rcToggleLaunch,
                L"Launch after", L"Open Mozaika when done",
                false, gApp.launchAfter, gApp.hoverHit == HitId::ToggleLaunch,
                fCardTitle, fCardSub
            );

            // Footer
            g.DrawString(L"Windows x64  \x00B7  Clean install", -1, &fCardSub, RectF(28.0f, 386.0f, 240.0f, 20.0f), &sfL, &bDim);
            DrawPillButton(
                g, gApp.rcSecondaryBtn, L"Cancel", fBtn, false,
                gApp.hoverHit == HitId::SecondaryBtn, gApp.pressedHit == HitId::SecondaryBtn
            );
            DrawPillButton(
                g, gApp.rcPrimaryBtn, L"Install Mozaika", fBtn, true,
                gApp.hoverHit == HitId::PrimaryBtn, gApp.pressedHit == HitId::PrimaryBtn
            );
        } else if (gApp.state == UIState::Installing) {
            SolidBrush bWhite(Theme::Text);
            SolidBrush bMuted(Theme::TextMuted);
            SolidBrush bPrimary(Theme::Primary);
            SolidBrush bChip(Theme::Chip);
            SolidBrush bPrimCont(Theme::PrimaryCont);

            // Top Progress Bento Tile
            DrawBentoCard(g, 24.0f, 58.0f, 532.0f, 250.0f, 18.0f, Theme::Card);
            float cx = W * 0.5f;
            FillRoundedRect(g, cx - 30.0f, 84.0f, 60.0f, 60.0f, 16.0f, bChip);

            g.DrawString(L"Installing Mozaika", -1, &fHero, RectF(48.0f, 158.0f, W - 96.0f, 30.0f), &sfC, &bWhite);
            g.DrawString(curStatus.c_str(), -1, &fSub, RectF(48.0f, 190.0f, W - 96.0f, 22.0f), &sfC, &bMuted);

            // Flat Material You Progress Track & Fill (zero gradient, zero neon glow)
            float barX = 64.0f, barY = 234.0f, barW = W - 128.0f, barH = 8.0f;
            FillRoundedRect(g, barX, barY, barW, barH, 4.0f, bChip);

            float pctFrac = std::max(0.05f, std::min(1.0f, curPct / 100.0f));
            float fillW = barW * pctFrac;
            FillRoundedRect(g, barX, barY, fillW, barH, 4.0f, bPrimary);

            std::wstring pctStr = std::to_wstring(curPct) + L"%";
            g.DrawString(pctStr.c_str(), -1, &fCardTitle, RectF(48.0f, 254.0f, W - 96.0f, 22.0f), &sfC, &bPrimary);

            // Bottom 3-Tile Step Bento Strip
            const float gap = 6.0f;
            const float stepW = (532.0f - gap * 2.0f) / 3.0f;
            const float stepY = 314.0f, stepH = 102.0f;
            const wchar_t* stepTitles[3] = { L"Unpack", L"Extract", L"Finish" };
            const wchar_t* stepSubs[3]   = { L"Package payload", L"Browser files", L"Shortcuts & setup" };
            const wchar_t* stepNums[3]   = { L"1", L"2", L"3" };
            int thresholds[3]            = { 42, 82, 100 };

            for (int i = 0; i < 3; ++i) {
                float sx = 24.0f + i * (stepW + gap);
                bool done = curPct >= thresholds[i];
                bool active = !done && (i == 0 || curPct >= thresholds[i - 1]);
                DrawBentoCard(g, sx, stepY, stepW, stepH, 18.0f, active ? Theme::CardActive : Theme::Card);

                float bx = sx + 16.0f, by = stepY + 16.0f;
                FillRoundedRect(g, bx, by, 26.0f, 26.0f, 8.0f, (done || active) ? bPrimCont : bChip);
                if (done) {
                    DrawCheckMark(g, bx + 13.0f, by + 13.0f, 0.95f, Theme::Primary, 1.8f);
                } else if (active) {
                    SolidBrush bDot(Theme::Primary);
                    g.FillEllipse(&bDot, bx + 9.5f, by + 9.5f, 7.0f, 7.0f);
                } else {
                    SolidBrush bNum(Theme::TextDim);
                    g.DrawString(stepNums[i], -1, &fStep, RectF(bx, by, 26.0f, 26.0f), &sfC, &bNum);
                }

                SolidBrush bST((done || active) ? Theme::Text : Theme::TextMuted);
                g.DrawString(stepTitles[i], -1, &fCardTitle, RectF(sx + 16.0f, stepY + 52.0f, stepW - 32.0f, 19.0f), &sfLTop, &bST);
                g.DrawString(stepSubs[i], -1, &fCardSub, RectF(sx + 16.0f, stepY + 72.0f, stepW - 32.0f, 17.0f), &sfLTop, &bMuted);
            }
        } else if (gApp.state == UIState::Finished) {
            SolidBrush bWhite(Theme::Text);
            SolidBrush bMuted(Theme::TextMuted);
            SolidBrush bDim(Theme::TextDim);

            // Top Ready Bento Tile
            DrawBentoCard(g, 24.0f, 58.0f, 532.0f, 216.0f, 18.0f, Theme::Card);
            float cx = W * 0.5f;
            SolidBrush bOkBox(Theme::PrimaryCont);
            FillRoundedRect(g, cx - 28.0f, 92.0f, 56.0f, 56.0f, 16.0f, bOkBox);
            DrawCheckMark(g, cx, 120.0f, 2.2f, Theme::Primary, 2.8f);

            g.DrawString(L"Mozaika is ready", -1, &fHero, RectF(48.0f, 166.0f, W - 96.0f, 30.0f), &sfC, &bWhite);
            g.DrawString(L"Your browser is installed and ready to open.", -1, &fSub, RectF(48.0f, 198.0f, W - 96.0f, 22.0f), &sfC, &bMuted);

            // Bottom 2-Column Info Bento Strip
            DrawBentoCard(g, 24.0f, 280.0f, 344.0f, 74.0f, 18.0f, Theme::Card);
            g.DrawString(L"Installed to", -1, &fLabel, RectF(40.0f, 295.0f, 312.0f, 16.0f), &sfLTop, &bMuted);
            g.DrawString(curDir.c_str(), -1, &fPath, RectF(40.0f, 314.0f, 312.0f, 22.0f), &sfL, &bWhite);

            DrawBentoCard(g, 374.0f, 280.0f, 182.0f, 74.0f, 18.0f, Theme::Card);
            g.DrawString(L"Next up", -1, &fLabel, RectF(390.0f, 295.0f, 150.0f, 16.0f), &sfLTop, &bMuted);
            g.DrawString(L"First-run setup", -1, &fCardTitle, RectF(390.0f, 314.0f, 150.0f, 22.0f), &sfL, &bWhite);

            // Footer
            g.DrawString(L"Ready to launch", -1, &fCardSub, RectF(28.0f, 386.0f, 220.0f, 20.0f), &sfL, &bDim);
            DrawPillButton(
                g, gApp.rcSecondaryBtn, L"Close", fBtn, false,
                gApp.hoverHit == HitId::SecondaryBtn, gApp.pressedHit == HitId::SecondaryBtn
            );
            DrawPillButton(
                g, gApp.rcPrimaryBtn, L"Launch Mozaika", fBtn, true,
                gApp.hoverHit == HitId::PrimaryBtn, gApp.pressedHit == HitId::PrimaryBtn
            );
        } else if (gApp.state == UIState::Error) {
            DrawBentoCard(g, 24.0f, 58.0f, 532.0f, 296.0f, 18.0f, Theme::Card);
            float cx = W * 0.5f;
            SolidBrush bErrBox(Theme::ErrorCont);
            FillRoundedRect(g, cx - 28.0f, 102.0f, 56.0f, 56.0f, 16.0f, bErrBox);

            Pen pErr(Theme::OnErrorCont, 2.6f);
            pErr.SetStartCap(LineCapRound);
            pErr.SetEndCap(LineCapRound);
            g.DrawLine(&pErr, cx - 8.5f, 121.5f, cx + 8.5f, 138.5f);
            g.DrawLine(&pErr, cx + 8.5f, 121.5f, cx - 8.5f, 138.5f);

            SolidBrush bWhite(Theme::Text);
            SolidBrush bMuted(Theme::TextMuted);
            g.DrawString(L"Couldn\x2019t install Mozaika", -1, &fHero, RectF(48.0f, 178.0f, W - 96.0f, 30.0f), &sfC, &bWhite);

            StringFormat sfWrap;
            sfWrap.SetAlignment(StringAlignmentCenter);
            sfWrap.SetLineAlignment(StringAlignmentNear);
            g.DrawString(curError.c_str(), -1, &fSub, RectF(64.0f, 218.0f, W - 128.0f, 80.0f), &sfWrap, &bMuted);

            DrawPillButton(
                g, gApp.rcPrimaryBtn, L"Close", fBtn, true,
                gApp.hoverHit == HitId::PrimaryBtn, gApp.pressedHit == HitId::PrimaryBtn
            );
        }
    }

    // Blit embedded high-res Mozaika icon crisp on top via DrawIconEx
    DrawAppIconAt(memDC, gApp.hIconSmall ? gApp.hIconSmall : gApp.hIconBig, 24.0f, 15.0f, 18.0f);
    if (gApp.state == UIState::Welcome) {
        DrawAppIconAt(memDC, gApp.hIconBig, 50.0f, 94.0f, 34.0f);
    } else if (gApp.state == UIState::Installing) {
        DrawAppIconAt(memDC, gApp.hIconBig, kWinLogicalW * 0.5f - 19.0f, 95.0f, 38.0f);
    }

    BitBlt(hdc, 0, 0, physW, physH, memDC, 0, 0, SRCCOPY);
    SelectObject(memDC, oldBmp);
    DeleteObject(memBmp);
    DeleteDC(memDC);
    EndPaint(hwnd, &ps);
}

static void BeginInstallation() {
    gApp.state = UIState::Installing;
    gApp.progressPct = 4;
    gApp.statusText = L"Preparing installation...";
    gApp.hoverHit = HitId::None;
    gApp.pressedHit = HitId::None;
    SetTimer(gApp.hwnd, kAnimTimerId, 30, NULL);
    InvalidateRect(gApp.hwnd, NULL, FALSE);

    if (gApp.previewMode) {
        gApp.progressPct = 62;
        gApp.statusText = L"Extracting Mozaika browser files...";
        InvalidateRect(gApp.hwnd, NULL, FALSE);
        return;
    }

    gApp.workerThread = CreateThread(NULL, 0, InstallWorkerProc, NULL, 0, NULL);
}

static void HandleClick(HitId hit) {
    if (hit == HitId::CloseBtn) {
        if (gApp.state != UIState::Installing || gApp.previewMode) {
            DestroyWindow(gApp.hwnd);
        }
        return;
    }
    if (hit == HitId::MinBtn) {
        ShowWindow(gApp.hwnd, SW_MINIMIZE);
        return;
    }

    if (gApp.state == UIState::Welcome) {
        if (hit == HitId::ChangePathBtn) {
            std::wstring nextDir = gApp.installDir;
            if (BrowseForInstallFolder(gApp.hwnd, nextDir)) {
                EnterCriticalSection(&gApp.cs);
                gApp.installDir = nextDir;
                LeaveCriticalSection(&gApp.cs);
                InvalidateRect(gApp.hwnd, NULL, FALSE);
            }
        } else if (hit == HitId::ToggleShortcuts) {
            gApp.createShortcuts = !gApp.createShortcuts;
            InvalidateRect(gApp.hwnd, NULL, FALSE);
        } else if (hit == HitId::ToggleLaunch) {
            gApp.launchAfter = !gApp.launchAfter;
            InvalidateRect(gApp.hwnd, NULL, FALSE);
        } else if (hit == HitId::SecondaryBtn) {
            DestroyWindow(gApp.hwnd);
        } else if (hit == HitId::PrimaryBtn) {
            BeginInstallation();
        }
    } else if (gApp.state == UIState::Finished) {
        if (hit == HitId::PrimaryBtn) {
            if (!gApp.previewMode) LaunchInstalledBrowser();
            DestroyWindow(gApp.hwnd);
        } else if (hit == HitId::SecondaryBtn) {
            DestroyWindow(gApp.hwnd);
        }
    } else if (gApp.state == UIState::Error) {
        if (hit == HitId::PrimaryBtn) {
            DestroyWindow(gApp.hwnd);
        }
    }
}

static LRESULT CALLBACK SetupWndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    switch (msg) {
        case WM_NCHITTEST: {
            POINT pt = { GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam) };
            ScreenToClient(hwnd, &pt);
            float lx = pt.x / gApp.dpiScale;
            float ly = pt.y / gApp.dpiScale;
            if (HitTestPoint(lx, ly) == HitId::None && ly < 52.0f) {
                return HTCAPTION;
            }
            return HTCLIENT;
        }
        case WM_MOUSEMOVE: {
            if (!gApp.mouseTracked) {
                TRACKMOUSEEVENT tme = { sizeof(tme), TME_LEAVE, hwnd, 0 };
                TrackMouseEvent(&tme);
                gApp.mouseTracked = true;
            }
            float lx = GET_X_LPARAM(lParam) / gApp.dpiScale;
            float ly = GET_Y_LPARAM(lParam) / gApp.dpiScale;
            HitId next = HitTestPoint(lx, ly);
            if (next != gApp.hoverHit) {
                gApp.hoverHit = next;
                InvalidateRect(hwnd, NULL, FALSE);
            }
            SetCursor(LoadCursorW(NULL, next != HitId::None ? IDC_HAND : IDC_ARROW));
            return 0;
        }
        case WM_MOUSELEAVE: {
            gApp.mouseTracked = false;
            if (gApp.hoverHit != HitId::None) {
                gApp.hoverHit = HitId::None;
                InvalidateRect(hwnd, NULL, FALSE);
            }
            return 0;
        }
        case WM_LBUTTONDOWN: {
            float lx = GET_X_LPARAM(lParam) / gApp.dpiScale;
            float ly = GET_Y_LPARAM(lParam) / gApp.dpiScale;
            HitId h = HitTestPoint(lx, ly);
            if (h != HitId::None) {
                gApp.pressedHit = h;
                SetCapture(hwnd);
                InvalidateRect(hwnd, NULL, FALSE);
            } else {
                // Allow smooth dragging anywhere on blank canvas
                ReleaseCapture();
                SendMessageW(hwnd, WM_NCLBUTTONDOWN, HTCAPTION, 0);
            }
            return 0;
        }
        case WM_LBUTTONUP: {
            if (gApp.pressedHit != HitId::None) {
                ReleaseCapture();
                float lx = GET_X_LPARAM(lParam) / gApp.dpiScale;
                float ly = GET_Y_LPARAM(lParam) / gApp.dpiScale;
                HitId hit = HitTestPoint(lx, ly);
                HitId was = gApp.pressedHit;
                gApp.pressedHit = HitId::None;
                InvalidateRect(hwnd, NULL, FALSE);
                if (hit == was) {
                    HandleClick(hit);
                }
            }
            return 0;
        }
        case WM_KEYDOWN: {
            if (wParam == VK_ESCAPE && (gApp.state != UIState::Installing || gApp.previewMode)) {
                DestroyWindow(hwnd);
            } else if (wParam == VK_RETURN && (gApp.state == UIState::Welcome || gApp.state == UIState::Finished)) {
                HandleClick(HitId::PrimaryBtn);
            }
            return 0;
        }
        case WM_TIMER: {
            if (wParam == kAnimTimerId && gApp.state == UIState::Installing) {
                gApp.animPhase += 0.03f;
                InvalidateRect(hwnd, NULL, FALSE);
            }
            return 0;
        }
        case WM_APP_PROGRESS: {
            InvalidateRect(hwnd, NULL, FALSE);
            return 0;
        }
        case WM_APP_DONE: {
            KillTimer(hwnd, kAnimTimerId);
            if (gApp.workerThread) {
                CloseHandle(gApp.workerThread);
                gApp.workerThread = NULL;
            }
            int rc = static_cast<int>(wParam);
            if (rc == 0) {
                if (gApp.launchAfter) {
                    LaunchInstalledBrowser();
                    DestroyWindow(hwnd);
                    return 0;
                }
                gApp.state = UIState::Finished;
                gApp.progressPct = 100;
            } else {
                gApp.state = UIState::Error;
            }
            InvalidateRect(hwnd, NULL, FALSE);
            return 0;
        }
        case WM_ERASEBKGND:
            return 1;
        case WM_PAINT:
            RenderWindow(hwnd);
            return 0;
        case WM_DESTROY:
            KillTimer(hwnd, kAnimTimerId);
            PostQuitMessage(0);
            return 0;
    }
    return DefWindowProcW(hwnd, msg, wParam, lParam);
}

static void EnablePerMonitorDpi() {
    HMODULE u32 = GetModuleHandleW(L"user32.dll");
    if (u32) {
        using SetDpiCtxFn = BOOL(WINAPI*)(HANDLE);
        auto fn = reinterpret_cast<SetDpiCtxFn>(GetProcAddress(u32, "SetProcessDpiAwarenessContext"));
        if (fn && fn(reinterpret_cast<HANDLE>(-4))) {
            return;
        }
    }
    SetProcessDPIAware();
}

static float QuerySystemDpiScale() {
    HDC hdc = GetDC(NULL);
    int dpi = hdc ? GetDeviceCaps(hdc, LOGPIXELSX) : 96;
    if (hdc) ReleaseDC(NULL, hdc);
    return std::max(1.0f, dpi / 96.0f);
}

int WINAPI wWinMain(HINSTANCE hInst, HINSTANCE, PWSTR, int) {
    EnablePerMonitorDpi();
    CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
    InitializeCriticalSection(&gApp.cs);

    bool silent = false;
    bool noShortcuts = false;
    bool previewMode = false;
    std::wstring previewState = L"welcome";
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
            } else if (lower == L"/preview-ui" || lower == L"--preview-ui") {
                previewMode = true;
            } else if (lower.rfind(L"/preview-state=", 0) == 0 && arg.size() > 15) {
                previewState = lower.substr(15);
            } else if (lower.rfind(L"/d=", 0) == 0 && arg.size() > 3) {
                installDir = arg.substr(3);
            }
        }
        LocalFree(argv);
    }

    while (!installDir.empty() && (installDir.back() == L'\\' || installDir.back() == L'/')) {
        installDir.pop_back();
    }

    if (silent && !previewMode) {
        int rc = PerformInstallCore(installDir, !noShortcuts, false, nullptr);
        DeleteCriticalSection(&gApp.cs);
        CoUninitialize();
        return rc;
    }

    GdiplusStartupInput gdiInput;
    ULONG_PTR gdiToken = 0;
    GdiplusStartup(&gdiToken, &gdiInput, NULL);

    gApp.hInst = hInst;
    gApp.dpiScale = QuerySystemDpiScale();
    gApp.installDir = installDir;
    gApp.createShortcuts = !noShortcuts;
    gApp.launchAfter = true;
    gApp.previewMode = previewMode;

    if (previewMode) {
        if (previewState == L"installing") {
            gApp.state = UIState::Installing;
            gApp.progressPct = 64;
            gApp.statusText = L"Extracting Mozaika browser files...";
        } else if (previewState == L"done" || previewState == L"finished") {
            gApp.state = UIState::Finished;
            gApp.progressPct = 100;
        }
    }

    gApp.hIconBig = static_cast<HICON>(LoadImageW(hInst, MAKEINTRESOURCEW(1), IMAGE_ICON, 64, 64, LR_DEFAULTCOLOR));
    gApp.hIconSmall = static_cast<HICON>(LoadImageW(hInst, MAKEINTRESOURCEW(1), IMAGE_ICON, 24, 24, LR_DEFAULTCOLOR));

    ComputeLayout();

    const wchar_t* clsName = L"MozaikaModernSetupWindowClass";
    WNDCLASSEXW wc = { sizeof(wc) };
    wc.style = CS_HREDRAW | CS_VREDRAW | CS_DROPSHADOW;
    wc.lpfnWndProc = SetupWndProc;
    wc.hInstance = hInst;
    wc.hIcon = gApp.hIconBig;
    wc.hIconSm = gApp.hIconSmall;
    wc.hCursor = LoadCursorW(NULL, IDC_ARROW);
    wc.lpszClassName = clsName;
    RegisterClassExW(&wc);

    int physW = static_cast<int>(std::round(kWinLogicalW * gApp.dpiScale));
    int physH = static_cast<int>(std::round(kWinLogicalH * gApp.dpiScale));
    int screenW = GetSystemMetrics(SM_CXSCREEN);
    int screenH = GetSystemMetrics(SM_CYSCREEN);

    gApp.hwnd = CreateWindowExW(
        WS_EX_APPWINDOW,
        clsName,
        L"Mozaika Browser Setup",
        WS_POPUP | WS_MINIMIZEBOX | WS_SYSMENU,
        (screenW - physW) / 2,
        (screenH - physH) / 2,
        physW,
        physH,
        NULL,
        NULL,
        hInst,
        NULL
    );

    // Apply Windows 11 dark mode + rounded corners via DWM
    BOOL darkMode = TRUE;
    DwmSetWindowAttribute(gApp.hwnd, 20 /* DWMWA_USE_IMMERSIVE_DARK_MODE */, &darkMode, sizeof(darkMode));
    DWORD cornerPref = 2 /* DWMWCP_ROUND */;
    DwmSetWindowAttribute(gApp.hwnd, 33 /* DWMWA_WINDOW_CORNER_PREFERENCE */, &cornerPref, sizeof(cornerPref));

    ShowWindow(gApp.hwnd, SW_SHOW);
    UpdateWindow(gApp.hwnd);

    if (gApp.state == UIState::Installing) {
        SetTimer(gApp.hwnd, kAnimTimerId, 30, NULL);
    }

    MSG msg = {};
    while (GetMessageW(&msg, NULL, 0, 0) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }

    if (gApp.hIconBig) DestroyIcon(gApp.hIconBig);
    if (gApp.hIconSmall) DestroyIcon(gApp.hIconSmall);
    GdiplusShutdown(gdiToken);
    DeleteCriticalSection(&gApp.cs);
    CoUninitialize();
    return 0;
}
