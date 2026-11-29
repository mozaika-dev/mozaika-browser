# Mozaika Browser

**Mozaika** is a custom 2D spatial, tiling, and privacy-first desktop browser built on Firefox/Gecko.

## Features

- **Foldable 2D Open Canvas & Split View:** Tile up to 4 tabs dynamically, drag-and-drop split snap zones, manual split ratio resizing, bottom-right active split controls, and full-screen split cycling.
- **4-Direction Dock & Rail Mode:** Switch between `Left`, `Right`, `Top`, and `Bottom` navigation/tab rail orientations with auto-hide floating overlay or push-down modes.
- **Essentials & Workspaces (Spaces):** Pinned app dock with dormant/boot/hibernate lifecycle, unlimited app drawer, folder organization, and isolated workspace switching.
- **Material You Dynamic Engine:** Wallpaper-driven or custom adaptive color tokens across browser chrome, settings (`about:preferences#mozaika`), and the custom Mozaika Home (`about:newtab`) widget dashboard.
- **Privacy & Performance First:** Betterfox-inspired fast/privacy defaults (`mozaika-speed-privacy.js`), deterministic fingerprint protection (Farbling), and native enterprise policy defaults.
- **Native Windows Launcher & Installer:** Zero-UAC Win32 C++ launcher (`mozaika.exe`), Portable ZIP packager, and per-user Windows x64 Setup installer (`Mozaika-Setup-x64.exe`).

## Project Structure

```text
mozaika/
├── branding/        # App icons (.ico, .png, .svg) and wordmarks
├── configs/         # Mozconfig and Surfer platform build configs
├── dev-loader/      # AutoConfig dev-loader & isolated launch scripts
├── docs/            # Upstream Gecko, Acorn, Surfer & Betterfox references
├── graphify-out/    # Codebase knowledge graph
├── src/
│   ├── browser/     # Core Mozaika chrome, modules, themes, and preferences
│   ├── installer/   # Native Win32 Setup installer & PowerShell finish/uninstall scripts
│   └── launcher/    # Native Win32 mozaika.exe launcher & manifest
├── tests/           # Automated test suite
└── tools/           # Build, icon patching, chrome omnijar & Windows packagers
```

## Development

### Prerequisites (Windows)
- Node.js (LTS) & npm
- Python 3
- MinGW-w64 (`g++` & `windres`) for building `mozaika.exe` and `Mozaika-Setup-x64.exe`
- 7-Zip (`7z.exe`) for Windows distribution packaging
- Firefox Developer Edition runtime placed in `.runtime/firefox-dev/` (or initialized via Surfer)

### Useful Scripts

```powershell
# Run automated test suite
npm test

# Build native mozaika.exe launcher & patch runtime icons
npm run build:exe

# Launch isolated dev session
npm run dev:isolated

# Package chrome into dist/mozaika-chrome.omni.ja
npm run pack:chrome

# Build Windows x64 Portable ZIP and Setup Installer under dist/
npm run package:win
```

## License

See [`surfer.json`](./surfer.json) (`MPL-2.0` where applicable to Mozilla/Gecko-derived components).
