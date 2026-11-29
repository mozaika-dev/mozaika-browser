# Graph Report - mozaika  (2026-11-27)

## Corpus Check
- 49 files · ~346,111 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 23 file(s) not represented in the graph (top: (none) 4, .bat 3, .mn 3)
- WARNING: 23 of 87 files seen (26%) have no supported extractor and are missing from this graph entirely. It may look complete while representing only part of the codebase.

## Summary
- 2080 nodes · 6282 edges · 77 communities (31 shown, 46 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 39 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- MaterialYouEngine.sys.mjs
- spatial-table.test.mjs
- MozaikaFloatingSearch
- MozaikaPreferencesManager
- MozaikaThemeManager
- FakeDOMRect110
- getArgb
- mozaika-home.mjs
- MozaikaBirdsEyeManager
- MozaikaDebloatManager
- G
- scripts
- package-chrome.mjs
- MozaikaDevHotLoader
- style-audit.py
- WidgetManager
- mozaika_setup.cpp
- MozaikaNewTabChild
- getIndex
- MozaikaFarblingChild.sys.mjs
- MozaikaAboutHandler
- MozaikaFarblingParent.sys.mjs
- MozaikaNewTabParent.sys.mjs
- config.js
- hasAttribute
- MozaikaPinAndPeekManager
- configure.sh
- mountSearchBar
- MozaikaHomeWidgetHost.sys.mjs
- k
- MozaikaAboutNewTabModule
- SpatialTableManager.js
- manifest.json
- MockCustomEvent
- appendChild
- querySelector
- MozaikaMediaManager.sys.mjs
- MozaikaMediaTaskbar.sys.mjs
- ye
- _tmp_dbg135.mjs
- inversePrimary
- MozaikaOpenCanvasSplitManager
- package-windows.mjs
- MozaikaFarblingCore.js
- build-launcher.mjs
- copyTreeFiltered

## God Nodes (most connected - your core abstractions)
1. `MozaikaOpenCanvasSplitManager` - 544 edges
2. `MozaikaPinAndPeekManager` - 166 edges
3. `MozaikaFloatingSearch` - 72 edges
4. `MozaikaPreferencesManager` - 65 edges
5. `getArgb()` - 61 edges
6. `constructor()` - 52 edges
7. `MozaikaThemeManager` - 50 edges
8. `k()` - 36 edges
9. `WidgetManager()` - 31 edges
10. `MozaikaBirdsEyeManager` - 27 edges

## Surprising Connections (you probably didn't know these)
- `bootHomeScreen()` --calls--> `mountSearchBar()`  [EXTRACTED]
  src/browser/components/newtab/mozaika-home.mjs → src/browser/components/newtab/mozaika-search.mjs
- `bootHomeScreen()` --calls--> `createWidgetManager()`  [EXTRACTED]
  src/browser/components/newtab/mozaika-home.mjs → src/browser/components/newtab/mozaika-widgets.mjs

## Import Cycles
- None detected.

## Communities (77 total, 46 thin omitted)

### Community 0 - "MaterialYouEngine.sys.mjs"
Cohesion: 0.03
Nodes (56): analogous(), argbFromHex(), At(), averageArgb(), ce(), chroma(), chromaticAdaptation(), clamp01() (+48 more)

### Community 2 - "spatial-table.test.mjs"
Cohesion: 0.01
Nodes (48): altFEvent, catMozaika, chkCompactSidebar, contentCtxMenu, contentPeekLinkItem, contentSplitLinkItem, cssCode, cssText (+40 more)

### Community 7 - "MozaikaThemeManager"
Cohesion: 0.08
Nodes (14): applyThemeSnapshotToWindow(), _applyWin32ModeIconNow(), buildStartupThemeSnapshot(), cleanupDynamicWindowIcons(), getBrandLogoUriForTheme(), _getWin32IconApi(), _getWin32ShellNotifyApi(), MOZAIKA_LEGACY_WALLPAPERS (+6 more)

### Community 8 - "FakeDOMRect110"
Cohesion: 0.50
Nodes (3): FakeDOMRect110, getBoundingClientRect(), getClientRects()

### Community 9 - "getArgb"
Cohesion: 0.14
Nodes (41): background(), constructor(), errorPaletteKeyColor(), getArgb(), gt(), H(), highestSurface(), neutralPaletteKeyColor() (+33 more)

### Community 10 - "mozaika-home.mjs"
Cohesion: 0.05
Nodes (137): addAppTileToHome(), addAppToFolder(), addContextMenuItem(), addNewPage(), addWidgetToHome(), appliedCssVarKeys, applyTheme(), applyThemeFromResponse() (+129 more)

### Community 14 - "G"
Cohesion: 0.12
Nodes (23): complement(), constructHistogram(), dt(), fromInt(), fromIntInViewingConditions(), ft(), G(), getNeutralPalette() (+15 more)

### Community 15 - "scripts"
Cohesion: 0.10
Nodes (21): description, devDependencies, @zen-browser/surfer@^1.8.11, name, private, scripts, build:exe, build:icon (+13 more)

### Community 16 - "package-chrome.mjs"
Cohesion: 0.17
Nodes (8): __dirname, distDir, __filename, jarMnPath, keyFiles, mozBuildPath, repoRoot, srcDir

### Community 18 - "style-audit.py"
Cohesion: 0.09
Nodes (17): generate_sizes(), patch_exe_icon(), build_profile(), call(), close_all_popups(), close_home_overlays(), ensure_audit_folder_on_home(), main() (+9 more)

### Community 19 - "WidgetManager"
Cohesion: 0.07
Nodes (36): ALL_GRID_SIZES, arrayBufferToBase64(), assembleSandboxedWidgetHtml(), buildDefaultsFromSchema(), buildSdkBootstrapScript(), BUILTIN_WIDGETS, createEl(), createMediaIconSvg() (+28 more)

### Community 20 - "mozaika_setup.cpp"
Cohesion: 0.09
Nodes (26): CreateProgressWindow(), DirectoryExists(), EnsureDirRecursive(), ExtractEmbeddedZip(), FileExists(), GetDefaultInstallDir(), GetSelfExePath(), ProgressUI (+18 more)

### Community 22 - "MozaikaNewTabChild"
Cohesion: 0.23
Nodes (3): MozaikaNewTabChild, PUSH, sendWin()

### Community 23 - "getIndex"
Cohesion: 0.26
Nodes (12): bottom(), computeMoments(), createBoxes(), createResult(), cut(), getIndex(), he(), maximize() (+4 more)

### Community 25 - "MozaikaFarblingChild.sys.mjs"
Cohesion: 0.22
Nodes (4): findAnchorFromEvent(), getConfigSync(), logToRuntime(), MozaikaFarblingChild

### Community 26 - "MozaikaAboutHandler"
Cohesion: 0.20
Nodes (6): CORE_ES_MODULES, CORE_MODULES, MozaikaAboutHandler, MozaikaBrowserManager, RESOURCE_MIME_BY_EXT, STARTUP_TOOLBAR_BUTTON_PREFS

### Community 28 - "MozaikaNewTabParent.sys.mjs"
Cohesion: 0.09
Nodes (38): applyContentWallpaperToThemePayload(), bytesToBase64(), collectContentThemePayload(), collectEssentialsPayload(), collectThemePayload(), detectImageMimeFromBytes(), ensureGlobalObservers(), fileUrlToLocalPath() (+30 more)

### Community 29 - "config.js"
Cohesion: 0.50
Nodes (3): MOZAIKA_ROOT_DIR, observe(), writeMozaikaLog()

### Community 43 - "mountSearchBar"
Cohesion: 0.16
Nodes (33): createEl(), createSvgIcon(), extractSuggestionText(), isSafeIconUrl(), makeBookmarkSvg(), makeCheckSvg(), makeChevronSvg(), makeClearSvg() (+25 more)

### Community 44 - "MozaikaHomeWidgetHost.sys.mjs"
Cohesion: 0.11
Nodes (35): bytesToBase64(), createGeckoStorageAdapter(), createWidgetHost(), fetchWithTimeout(), hydrateWidgetFromDir(), importWidget(), listWidgets(), readLimitedText() (+27 more)

### Community 45 - "k"
Cohesion: 0.23
Nodes (23): E(), Ee(), error(), errorContainer(), errorDim(), ge(), it(), k() (+15 more)

### Community 46 - "MozaikaAboutNewTabModule"
Cohesion: 0.10
Nodes (32): applyAdoptedSheetSafe(), applyInContentThemeAndBranding(), bootHomeModules(), buildInContentTokens(), buildStartupThemeInlineStyle(), checkLegacyCustomizeMenu(), createFallbackStockModule(), decodeUtf8() (+24 more)

### Community 47 - "SpatialTableManager.js"
Cohesion: 0.47
Nodes (3): animateSpring(), interpolateTemplate(), solveSpringCurve()

### Community 48 - "manifest.json"
Cohesion: 0.17
Nodes (11): allowedDomains, author, defaultSize, description, entry, id, name, permissions (+3 more)

### Community 52 - "MozaikaMediaManager.sys.mjs"
Cohesion: 0.08
Nodes (16): bytesToBase64(), clampPosition(), computeLivePosition(), CONTROLLER_EVENTS, gArtworkCache, getCachedArtworkValue(), gPendingArtworkFetches, isBrowserInPip() (+8 more)

### Community 53 - "MozaikaMediaTaskbar.sys.mjs"
Cohesion: 0.18
Nodes (3): lazy, MozaikaMediaTaskbar, TASKBAR_BUTTON_INDEX

### Community 54 - "ye"
Cohesion: 0.18
Nodes (5): buildMonochromeScheme(), hexToRgb01(), normalizeHex(), _origGenerateM3Schemes, ye

### Community 60 - "inversePrimary"
Cohesion: 0.30
Nodes (5): inverseOnSurface(), inversePrimary(), inverseSurface(), surfaceContainerHighest(), surfaceVariant()

### Community 66 - "package-windows.mjs"
Cohesion: 0.06
Nodes (31): appStage, coreDest, coreDistDir, coreFxExe, coreIni, coreMozExe, corePrefDir, __dirname (+23 more)

### Community 68 - "MozaikaFarblingCore.js"
Cohesion: 0.31
Nodes (8): applyFarblingToWindow(), camouflageFunction(), createFarbledPluginArray(), createPlugin(), createMulberry32(), isHostWhitelisted(), MozaikaFarblingCore, murmurHash3()

### Community 73 - "build-launcher.mjs"
Cohesion: 0.17
Nodes (10): cppFile, __dirname, __filename, icoPath, outExe, rcFile, repoRoot, resFile (+2 more)

## Knowledge Gaps
- **3 isolated node(s):** `hwnd`, `label`, `bar`
  These have ≤1 connection - possible missing edges. (Counts symbols only; 487 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **46 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `MozaikaOpenCanvasSplitManager` connect `MozaikaOpenCanvasSplitManager` to `.initSidebarEnhancements`, `.ensureSidebarDownloadBadgeDOM`, `.renderVerticalToolsTray`, `.getFolderById`, `.createHTML`, `.getActiveSession`, `.scheduleTopbarHeightCSS`, `.onSidebarCustomizeShown`, `.init`, `.openFolderContextMenu`, `SpatialTableManager.js`, `.init`, `.renderWorkspacesBar`, `.ensureCompactModeIntegration`, `.isVerticalTabsEnabled`?**
  _High betweenness centrality (0.071) - this node is a cross-community bridge._
- **What connects `hwnd`, `label`, `bar` to the rest of the system?**
  _3 weakly-connected nodes found - possible missing edges._
- **Should `MaterialYouEngine.sys.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.026544401544401543 - nodes in this community are weakly interconnected._
- **Why does `MozaikaThemeManager` connect `MozaikaThemeManager` to `spatial-table.test.mjs`, `_tmp_dbg135.mjs`?**
  _High betweenness centrality (0.015) - this node is a cross-community bridge._
- **Should `spatial-table.test.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.011299435028248588 - nodes in this community are weakly interconnected._
- **Why does `MozaikaBirdsEyeManager` connect `MozaikaBirdsEyeManager` to `_tmp_dbg135.mjs`, `spatial-table.test.mjs`?**
  _High betweenness centrality (0.014) - this node is a cross-community bridge._
- **Should `MozaikaFloatingSearch` be split into smaller, more focused modules?**
  _Cohesion score 0.0791476407914764 - nodes in this community are weakly interconnected._