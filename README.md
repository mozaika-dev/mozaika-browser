<div align="center">
  <img src="branding/mozaika-128.png" alt="Mozaika Browser" width="88" height="88" />
  <h1>Mozaika Browser</h1>
  <p>
    An experimental Firefox/Gecko fork with spatial tiling, workspaces, Material You theming, and a customizable home screen.
  </p>
  <p>
    <a href="https://github.com/mozaika-dev/mozaika-browser/releases"><strong>Download (Windows x64)</strong></a>
    &nbsp;&middot;&nbsp;
    <a href="https://github.com/mozaika-dev/mozaika-browser/issues"><strong>Report a Bug</strong></a>
  </p>
  <p>
    <img src="https://img.shields.io/badge/platform-Windows%20x64-1a1d24?style=flat-square" alt="Windows x64" />
    <img src="https://img.shields.io/badge/engine-Firefox%20%2F%20Gecko-1a1d24?style=flat-square" alt="Firefox Gecko" />
    <img src="https://img.shields.io/badge/status-experimental%20%2F%20buggy-3d2226?style=flat-square" alt="Experimental" />
    <img src="https://img.shields.io/badge/license-MPL--2.0-1a1d24?style=flat-square" alt="MPL-2.0" />
  </p>
</div>

> [!WARNING]
> **Read before downloading:** Mozaika is **vibe-coded using Google Antigravity and Gemini models** as a personal experimental fork.
>
> **It has a lot of bugs**, rough edges, and things that can break between updates. Treat it as a fun project to test and play around with — not a rock-solid daily driver yet. Back up any bookmarks, passwords, or important data before using it, and feel free to open an issue when something breaks.

---

## Screenshots

<p align="center">
  <img src="docs/screenshots/icon-rail-home.jpg" alt="Mozaika Browser — Icon Rail, Floating Compact Topbar & Home Widgets" width="100%" />
  <br />
  <sub><em>Collapsed Icon Rail, Floating Compact Topbar, and Mozaika Home widgets with adaptive Material You tinted blur.</em></sub>
</p>

<p align="center">
  <img src="docs/screenshots/sidebar-expanded.jpg" alt="Mozaika Browser — Expanded Sidebar with Essentials & Pins Drawer" width="100%" />
  <br />
  <sub><em>Expanded vertical sidebar featuring Essentials tiles, Pins Drawer, and quick download drag-to-paste badge.</em></sub>
</p>

<p align="center">
  <img src="docs/screenshots/top-tabbar.jpg" alt="Mozaika Browser — Top Horizontal Tab Bar Mode" width="100%" />
  <br />
  <sub><em>Top horizontal tab bar layout with Essentials, Home, and compact right-side controls.</em></sub>
</p>

---

## Download & Install (Windows x64)

Grab the latest build from the [**Releases**](https://github.com/mozaika-dev/mozaika-browser/releases) page:

| Package | File | Notes |
| --- | --- | --- |
| **Per-User Installer** | `Mozaika-Setup-x64.exe` | Installs to `%LOCALAPPDATA%\Mozaika` without admin/UAC prompts, adds Desktop & Start Menu shortcuts, and launches the first-run setup wizard. |
| **Portable ZIP** | `Mozaika-Windows-x64-Portable.zip` | Unzip anywhere and run `mozaika.exe`. Profile data stays self-contained in `.\profile`. |

> [!NOTE]
> Release binaries are not code-signed yet, so Windows SmartScreen may show an "Unknown publisher" warning on first run (**More info → Run anyway**).

---

## What's Different From Stock Firefox

- **Spatial Split View:** Stack as many tabs as you want into a single split session (viewing up to 4 at a time in the window with sliding ribbon/juggle switching), complete with drag-and-drop snap zones, resizable split gutters, and fullscreen split cycling.
- **Spaces, Folders & Essentials:** Keep separate workspaces with isolated tabs, organize tabs into collapsible folders, and pin frequently used apps to the Essentials dock & drawer.
- **4-Side Tab Bar & Icon Rail:** Place tabs on the **Left**, **Right**, **Top**, or **Bottom** in full sidebar, compact auto-hide, or collapsed icon rail mode with hover-to-expand.
- **Tabs & Spaces Overview (`Alt+W`):** Full-screen `Win+Tab`-style overview for switching across open tabs, tab groups (with sleeping tabs tucked inside a toggle), and spaces.
- **Mozaika Home (`about:newtab`):** Free-grid start page with movable widgets (Search, Clock, Weather, Notes, Focus Timer, etc.), custom wallpapers, and a built-in snowfall wallpaper effect.
- **Material You Theming:** Adaptive dark/light palettes derived from your wallpaper or custom seed colors across the browser chrome, Settings (`about:preferences#mozaika`), and First-Run Setup.
- **Privacy & Debloat Defaults:** Strips stock Firefox telemetry/Pocket/sponsored clutter, applies Betterfox-inspired fast/privacy prefs (`mozaika-speed-privacy.js`), and includes deterministic fingerprint Farbling.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Alt + U` | Unsplit active Split View |
| `Alt + F` | Toggle Split View fullscreen |
| `Alt + W` | Open Tabs & Spaces Overview |
| `Alt + Space` | Open Essentials App Drawer |
| `Alt + C` | Toggle Compact Mode |
| `Alt + Click` / `Alt + P` | Peek link in Glance |
| `Ctrl + Tab` | Visual Tab Switcher |

Most shortcuts can be customized in `about:preferences#mozaika`.

---

## Known Limitations

- **Windows x64 only** right now (no macOS or Linux builds).
- **Bugs & UI glitches:** Since this is heavily vibe-coded with Antigravity + Gemini models, expect occasional layout quirks, animation hiccups, session edge cases, or broken interactions after Firefox runtime updates.
- **No auto-updater:** To update, download the newer installer or portable zip from Releases.

---

## Building From Source (Windows)

### Prerequisites
- **Node.js** (LTS) & npm
- **Python 3**
- **MinGW-w64** (`g++` and `windres` on `PATH`) for compiling `mozaika.exe` and `Mozaika-Setup-x64.exe`
- **7-Zip** (`7z.exe`) for packaging the Windows ZIP and installer
- **Firefox Developer Edition** runtime in `.runtime/firefox-dev/` (or initialized via Surfer)

### Commands

```powershell
# Run automated test suite
npm test

# Launch an isolated dev session with live local chrome files
npm run dev:isolated

# Package chrome into dist/mozaika-chrome.omni.ja
npm run pack:chrome

# Build native mozaika.exe launcher & patch icons
npm run build:exe

# Build dist/Mozaika-Windows-x64-Portable.zip and dist/Mozaika-Setup-x64.exe
npm run package:win
```

### Repository Layout

```text
mozaika/
├── branding/        # Icons (.ico, .png, .svg) and wordmarks
├── configs/         # Mozconfig and Surfer platform build configs
├── dev-loader/      # AutoConfig dev-loader & isolated launch scripts
├── docs/            # Gecko, Acorn, Surfer & Betterfox reference notes
├── src/
│   ├── browser/     # Mozaika UI chrome, themes, modules, widgets & settings
│   ├── installer/   # Native Win32 Material You setup installer & scripts
│   └── launcher/    # Native Win32 mozaika.exe launcher & manifest
├── tests/           # Automated test suite
└── tools/           # Icon, chrome omnijar & Windows release packagers
```

---

## Reporting Bugs

Found something broken (you probably will)? Open an [Issue](https://github.com/mozaika-dev/mozaika-browser/issues) with:
- What you were doing when it happened
- A screenshot or short screen recording if it's visual
- Your tab bar mode (`Left`/`Right`/`Top`/`Bottom`, Icon Rail vs Sidebar) if it's a UI bug

---

## Credits & License

- Built on **Mozilla Firefox / Gecko**
- Privacy and performance tuning inspired by **Betterfox**
- Packaging workflow assisted by **Surfer**
- Vibe-coded with **Google Antigravity** and **Gemini** models
- Licensed under **MPL-2.0** where applicable to Mozilla/Gecko-derived components (see [`surfer.json`](./surfer.json)).
