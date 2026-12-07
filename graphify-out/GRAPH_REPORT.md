# Graph Report - mozaika  (2026-12-07)

## Corpus Check
- 52 files · ~430,447 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 23 file(s) not represented in the graph (top: (none) 4, .bat 3, .mn 3)
- WARNING: 23 of 94 files seen (24%) have no supported extractor and are missing from this graph entirely. It may look complete while representing only part of the codebase.

## Summary
- 2547 nodes · 7846 edges · 99 communities (47 shown, 52 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 43 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `d545c3cf`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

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
- mozaika-widgets.mjs
- mozaika_launcher.cpp
- _tmp_dbg135.mjs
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
- MozaikaSetupWizard
- inversePrimary
- SidebarMainProto148
- MozaikaOpenCanvasSplitManager
- package-windows.mjs
- MozaikaContextMenuManager
- mozaika-wallpaper-engine.mjs
- openContextMenu
- makeEl149
- build-launcher.mjs
- copyTreeFiltered
- Mozaika Browser
- bootHomeScreen
- bindGlobalUIEvents
- InstallerApp
- renderCustomizeLibraryPanel
- mozaika_setup.cpp
- HitId
- RenderWindow
- RectFBox
- UIState

## God Nodes (most connected - your core abstractions)
1. `MozaikaOpenCanvasSplitManager` - 648 edges
2. `MozaikaPinAndPeekManager` - 166 edges
3. `MozaikaPreferencesManager` - 79 edges
4. `MozaikaFloatingSearch` - 71 edges
5. `MozaikaThemeManager` - 65 edges
6. `getArgb()` - 61 edges
7. `constructor()` - 52 edges
8. `MozaikaBirdsEyeManager` - 43 edges
9. `MozaikaSetupWizard` - 42 edges
10. `InstallerApp` - 36 edges

## Surprising Connections (you probably didn't know these)
- `bootHomeScreen()` --calls--> `createWallpaperEngine()`  [EXTRACTED]
  src/browser/components/newtab/mozaika-home.mjs → src/browser/components/newtab/mozaika-wallpaper-engine.mjs
- `applyTheme()` --calls--> `normalizeWallpaperEffectConfig()`  [EXTRACTED]
  src/browser/components/newtab/mozaika-home.mjs → src/browser/components/newtab/mozaika-wallpaper-engine.mjs
- `renderCustomizeAppearancePanel()` --calls--> `normalizeWallpaperEffectConfig()`  [EXTRACTED]
  src/browser/components/newtab/mozaika-home.mjs → src/browser/components/newtab/mozaika-wallpaper-engine.mjs
- `bootHomeScreen()` --calls--> `createWidgetManager()`  [EXTRACTED]
  src/browser/components/newtab/mozaika-home.mjs → src/browser/components/newtab/mozaika-widgets.mjs

## Import Cycles
- None detected.

## Communities (99 total, 52 thin omitted)

### Community 0 - "MaterialYouEngine.sys.mjs"
Cohesion: 0.03
Nodes (56): analogous(), argbFromHex(), At(), averageArgb(), ce(), chroma(), chromaticAdaptation(), clamp01() (+48 more)

### Community 2 - "spatial-table.test.mjs"
Cohesion: 0.01
Nodes (48): altFEvent, catMozaika, chkCompactSidebar, contentCtxMenu, contentPeekLinkItem, contentSplitLinkItem, cssCode, cssText (+40 more)

### Community 7 - "MozaikaThemeManager"
Cohesion: 0.08
Nodes (22): applyThemeSnapshotToWindow(), _applyWin32ModeIconNow(), buildStartupThemeSnapshot(), cleanupDynamicWindowIcons(), getBrandLogoUriForTheme(), _getWin32IconApi(), _getWin32ShellNotifyApi(), MOZAIKA_DEFAULT_WORKSPACE_ID (+14 more)

### Community 8 - "FakeDOMRect110"
Cohesion: 0.50
Nodes (3): FakeDOMRect110, getBoundingClientRect(), getClientRects()

### Community 9 - "getArgb"
Cohesion: 0.14
Nodes (41): background(), constructor(), errorPaletteKeyColor(), getArgb(), gt(), H(), highestSurface(), neutralPaletteKeyColor() (+33 more)

### Community 10 - "mozaika-home.mjs"
Cohesion: 0.08
Nodes (44): appliedCssVarKeys, applyTheme(), applyThemeFromResponse(), bridge, closeContextMenu(), closeCustomizeDrawer(), computeAnchoredPopoverLayout(), computeFallbackWheelColors() (+36 more)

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

### Community 19 - "mozaika-widgets.mjs"
Cohesion: 0.07
Nodes (36): ALL_GRID_SIZES, arrayBufferToBase64(), assembleSandboxedWidgetHtml(), buildDefaultsFromSchema(), buildSdkBootstrapScript(), BUILTIN_WIDGETS, createEl(), createMediaIconSvg() (+28 more)

### Community 20 - "mozaika_launcher.cpp"
Cohesion: 0.18
Nodes (11): DirectoryExists(), FileExists(), GetExecutableDirectory(), HasArgFlag(), ReadSmallFileBytes(), RegisterTaskbarAppId(), ResolveFirstExistingFile(), SeedFileIfMissing() (+3 more)

### Community 21 - "_tmp_dbg135.mjs"
Cohesion: 0.12
Nodes (10): applyFarblingToWindow(), camouflageFunction(), createFarbledPluginArray(), createPlugin(), createMulberry32(), isHostWhitelisted(), MozaikaFarblingCore, murmurHash3() (+2 more)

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
Cohesion: 0.22
Nodes (5): CORE_ES_MODULES, CORE_MODULES, MozaikaAboutHandler, MozaikaBrowserManager, RESOURCE_MIME_BY_EXT

### Community 28 - "MozaikaNewTabParent.sys.mjs"
Cohesion: 0.07
Nodes (55): applyContentWallpaperToThemePayload(), bytesToBase64(), collectContentThemePayload(), collectEssentialsPayload(), collectQuickAccessSuggestions(), collectThemePayload(), createSlimPrefBackupJson(), detectImageMimeFromBytes() (+47 more)

### Community 29 - "config.js"
Cohesion: 0.50
Nodes (3): MOZAIKA_ROOT_DIR, observe(), writeMozaikaLog()

### Community 43 - "mountSearchBar"
Cohesion: 0.13
Nodes (41): buildQuickAccessStripItems(), createEl(), createSvgIcon(), extractSuggestionText(), isSafeIconUrl(), makeBookmarkSvg(), makeCheckSvg(), makeChevronSvg() (+33 more)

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

### Community 51 - "querySelector"
Cohesion: 0.67
Nodes (3): querySelector(), querySelectorAll(), _walk()

### Community 52 - "MozaikaMediaManager.sys.mjs"
Cohesion: 0.08
Nodes (16): bytesToBase64(), clampPosition(), computeLivePosition(), CONTROLLER_EVENTS, gArtworkCache, getCachedArtworkValue(), gPendingArtworkFetches, isBrowserInPip() (+8 more)

### Community 53 - "MozaikaMediaTaskbar.sys.mjs"
Cohesion: 0.18
Nodes (3): lazy, MozaikaMediaTaskbar, TASKBAR_BUTTON_INDEX

### Community 54 - "ye"
Cohesion: 0.18
Nodes (5): buildMonochromeScheme(), hexToRgb01(), normalizeHex(), _origGenerateM3Schemes, ye

### Community 58 - "MozaikaSetupWizard"
Cohesion: 0.10
Nodes (8): ACCENT_PRESETS, BACKDROP_PRESETS, FEATURE_ITEMS, LAYOUT_MODES, LAYOUT_POSITIONS, MozaikaSetupWizard, SETUP_STEPS, THEME_VARIANTS

### Community 60 - "inversePrimary"
Cohesion: 0.30
Nodes (5): inverseOnSurface(), inversePrimary(), inverseSurface(), surfaceContainerHighest(), surfaceVariant()

### Community 66 - "package-windows.mjs"
Cohesion: 0.06
Nodes (31): appStage, coreDest, coreDistDir, coreFxExe, coreIni, coreMozExe, corePrefDir, __dirname (+23 more)

### Community 68 - "MozaikaContextMenuManager"
Cohesion: 0.14
Nodes (7): CONTEXT_MENU_CATALOG, CONTEXT_MENU_PREF, createDefaultContextMenuConfig(), deepClone(), DEFAULT_CONTEXT_MENU_CONFIG, MENU_POPUP_IDS, MozaikaContextMenuManager

### Community 69 - "mozaika-wallpaper-engine.mjs"
Cohesion: 0.09
Nodes (25): buildSnowSprites(), clamp(), createOffscreenSprite(), createSnowfallEffect(), computeTargetCount(), ensureSprites(), reconcileCount(), spawnParticle() (+17 more)

### Community 70 - "openContextMenu"
Cohesion: 0.17
Nodes (28): addContextMenuItem(), attachGridItemDragHandlers(), buildAppTileElement(), buildFolderTileElement(), computeLaunchPortalTransform(), createEl(), createFaviconImg(), createGuideLayer() (+20 more)

### Community 72 - "makeEl149"
Cohesion: 0.67
Nodes (3): createElement(), createElementNS(), makeEl149()

### Community 73 - "build-launcher.mjs"
Cohesion: 0.17
Nodes (10): cppFile, __dirname, __filename, icoPath, outExe, rcFile, repoRoot, resFile (+2 more)

### Community 77 - "Mozaika Browser"
Cohesion: 0.25
Nodes (7): Development, Features, License, Mozaika Browser, Prerequisites (Windows), Project Structure, Useful Scripts

### Community 80 - "bootHomeScreen"
Cohesion: 0.12
Nodes (30): applyWidgetElementGridPosition(), attachWidgetResizeHandlers(), bootHomeScreen(), buildFallbackTheme(), cacheDom(), canPlaceItem(), cloneItem(), collectHomeQuickAccessApps() (+22 more)

### Community 83 - "bindGlobalUIEvents"
Cohesion: 0.16
Nodes (27): addAppToFolder(), addNewPage(), attachPageDropHandlers(), bindGlobalUIEvents(), clearDragVisuals(), clearEdgeFlipTimer(), closeFolderModal(), computeCellFromPointer() (+19 more)

### Community 84 - "InstallerApp"
Cohesion: 0.06
Nodes (28): DrawAppIconAt(), InstallerApp, animPhase, createShortcuts, cs, dpiScale, errorText, hIconBig (+20 more)

### Community 85 - "renderCustomizeLibraryPanel"
Cohesion: 0.24
Nodes (17): addAppTileToHome(), addWidgetToHome(), buildWidgetPreviewStage(), createDefaultHomeState(), createFolderFromApps(), createNewFolderOnCurrentPage(), deriveFaviconFromUrl(), deriveTitleFromUrl() (+9 more)

### Community 87 - "mozaika_setup.cpp"
Cohesion: 0.12
Nodes (14): ComputeLayout(), DirectoryExists(), EnablePerMonitorDpi(), EnsureDirRecursive(), ExtractEmbeddedZip(), FileExists(), GetDefaultInstallDir(), GetSelfExePath() (+6 more)

### Community 91 - "HitId"
Cohesion: 0.12
Nodes (15): BeginInstallation(), BrowseForInstallFolder(), HandleClick(), HitId, ChangePathBtn, CloseBtn, MinBtn, None (+7 more)

### Community 92 - "RenderWindow"
Cohesion: 0.27
Nodes (13): AddRoundedRectPath(), DrawBentoCard(), DrawCheckMark(), DrawFolderIcon(), DrawGridIcon(), DrawLaunchArrowIcon(), DrawPillButton(), DrawSlidersIcon() (+5 more)

### Community 93 - "RectFBox"
Cohesion: 0.33
Nodes (5): RectFBox, h, w, x, y

### Community 94 - "UIState"
Cohesion: 0.40
Nodes (5): UIState, Error, Finished, Installing, Welcome

## Knowledge Gaps
- **42 isolated node(s):** `Welcome`, `Installing`, `Finished`, `Error`, `None` (+37 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 628 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **52 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `MozaikaOpenCanvasSplitManager` connect `MozaikaOpenCanvasSplitManager` to `.ensureSidebarDownloadBadgeDOM`, `.createHTML`, `.openFolderContextMenu`, `.getActiveSession`, `.renderWorkspacesBar`, `.getRectWithoutFlushing`, `.renderVerticalToolsTray`, `.init`, `SpatialTableManager.js`, `.getPrefBool`, `.initFoldersController`, `.getActiveWorkspaceId`, `.scheduleTopbarHeightCSS`, `.getPrefString`, `.applySidebarWidth`, `.isTabUnloaded`, `.isVerticalTabsEnabled`, `.isWorkspacesEnabled`?**
  _High betweenness centrality (0.056) - this node is a cross-community bridge._
- **What connects `Welcome`, `Installing`, `Finished` to the rest of the system?**
  _42 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `MaterialYouEngine.sys.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.026544401544401543 - nodes in this community are weakly interconnected._
- **Why does `MozaikaThemeManager` connect `MozaikaThemeManager` to `spatial-table.test.mjs`, `_tmp_dbg135.mjs`?**
  _High betweenness centrality (0.031) - this node is a cross-community bridge._
- **Should `spatial-table.test.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.009174311926605505 - nodes in this community are weakly interconnected._
- **Should `MozaikaFloatingSearch` be split into smaller, more focused modules?**
  _Cohesion score 0.08098591549295775 - nodes in this community are weakly interconnected._
- **Should `MozaikaPreferencesManager` be split into smaller, more focused modules?**
  _Cohesion score 0.08924050632911393 - nodes in this community are weakly interconnected._