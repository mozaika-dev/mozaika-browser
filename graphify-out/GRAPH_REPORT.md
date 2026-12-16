# Graph Report - mozaika  (2026-12-17)

## Corpus Check
- 54 files · ~487,468 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 24 file(s) not represented in the graph (top: (none) 5, .bat 3, .mn 3)
- WARNING: 24 of 102 files seen (24%) have no supported extractor and are missing from this graph entirely. It may look complete while representing only part of the codebase.

## Summary
- 2743 nodes · 8558 edges · 104 communities (52 shown, 52 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 43 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `654e92d8`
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
- MozaikaFarblingCore.js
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
- error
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
- surfaceContainerHighest
- SidebarMainProto148
- bootHomeScreen
- package-windows.mjs
- getActiveGridDimensions
- MozaikaContextMenuManager
- mozaika-wallpaper-engine.mjs
- openContextMenu
- makeEl149
- build-launcher.mjs
- copyTreeFiltered
- README.md
- InstallerApp
- renderCustomizeLibraryPanel
- MozaikaOpenCanvasSplitManager
- mozaika_setup.cpp
- findNearestFreeSlot
- bindGlobalUIEvents
- tone
- HitId
- RenderWindow
- RectFBox
- UIState
- onSurface
- ._injectOrUpdateVolume
- attachPageDropHandlers
- MockAudioNode
- MozaikaVolumeParent.sys.mjs
- MockHTMLMediaElement

## God Nodes (most connected - your core abstractions)
1. `MozaikaOpenCanvasSplitManager` - 734 edges
2. `MozaikaPinAndPeekManager` - 173 edges
3. `MozaikaPreferencesManager` - 86 edges
4. `MozaikaThemeManager` - 74 edges
5. `MozaikaFloatingSearch` - 71 edges
6. `getArgb()` - 61 edges
7. `constructor()` - 52 edges
8. `MozaikaBirdsEyeManager` - 44 edges
9. `MozaikaSetupWizard` - 43 edges
10. `InstallerApp` - 36 edges

## Surprising Connections (you probably didn't know these)
- `bootHomeScreen()` --calls--> `createWidgetManager()`  [EXTRACTED]
  src/browser/components/newtab/mozaika-home.mjs → src/browser/components/newtab/mozaika-widgets.mjs
- `applyTheme()` --calls--> `normalizeWallpaperEffectConfig()`  [EXTRACTED]
  src/browser/components/newtab/mozaika-home.mjs → src/browser/components/newtab/mozaika-wallpaper-engine.mjs
- `renderCustomizeAppearancePanel()` --calls--> `normalizeWallpaperEffectConfig()`  [EXTRACTED]
  src/browser/components/newtab/mozaika-home.mjs → src/browser/components/newtab/mozaika-wallpaper-engine.mjs
- `bootHomeScreen()` --calls--> `createWallpaperEngine()`  [EXTRACTED]
  src/browser/components/newtab/mozaika-home.mjs → src/browser/components/newtab/mozaika-wallpaper-engine.mjs

## Import Cycles
- None detected.

## Communities (104 total, 52 thin omitted)

### Community 0 - "MaterialYouEngine.sys.mjs"
Cohesion: 0.03
Nodes (55): analogous(), argbFromHex(), At(), ce(), chromaticAdaptation(), clamp01(), complement(), create() (+47 more)

### Community 2 - "spatial-table.test.mjs"
Cohesion: 0.01
Nodes (49): altFEvent, catMozaika, chkCompactSidebar, contentCtxMenu, contentPeekLinkItem, contentSplitLinkItem, cssCode, cssText (+41 more)

### Community 7 - "MozaikaThemeManager"
Cohesion: 0.07
Nodes (28): applyThemeSnapshotToWindow(), _applyWin32ModeIconNow(), buildStartupThemeSnapshot(), cleanupDynamicWindowIcons(), getBrandIconModePref(), getBrandLogoUriForTheme(), _getWin32IconApi(), _getWin32ShellNotifyApi() (+20 more)

### Community 8 - "FakeDOMRect110"
Cohesion: 0.50
Nodes (3): FakeDOMRect110, getBoundingClientRect(), getClientRects()

### Community 9 - "getArgb"
Cohesion: 0.14
Nodes (56): constructor(), E(), Ee(), errorPaletteKeyColor(), getArgb(), gt(), H(), highestSurface() (+48 more)

### Community 10 - "mozaika-home.mjs"
Cohesion: 0.08
Nodes (38): appliedCssVarKeys, applyTheme(), applyThemeFromResponse(), bridge, computeAnchoredPopoverLayout(), computeFallbackWheelColors(), computeResponsiveGridDimensions(), createHomeCheckSvg() (+30 more)

### Community 14 - "G"
Cohesion: 0.22
Nodes (14): constructHistogram(), dt(), extractSeedFromCanvas(), extractSeedFromPixels(), fromInt(), ft(), hexFromArgb(), I() (+6 more)

### Community 15 - "scripts"
Cohesion: 0.10
Nodes (21): description, devDependencies, @zen-browser/surfer@^1.8.11, name, private, scripts, build:exe, build:icon (+13 more)

### Community 16 - "package-chrome.mjs"
Cohesion: 0.17
Nodes (8): __dirname, distDir, __filename, jarMnPath, keyFiles, mozBuildPath, repoRoot, srcDir

### Community 18 - "style-audit.py"
Cohesion: 0.08
Nodes (23): build_hybrid_ico(), build_squircle_polygon(), generate_all(), generate_variant_assets(), make_squircle_mask(), prepare_masters(), render_squircle_master(), patch_exe_icon() (+15 more)

### Community 19 - "mozaika-widgets.mjs"
Cohesion: 0.06
Nodes (40): ALL_GRID_SIZES, arrayBufferToBase64(), assembleSandboxedWidgetHtml(), buildDefaultsFromSchema(), buildSdkBootstrapScript(), BUILTIN_WIDGETS, CLOCK_VALID_FONTS, CLOCK_VALID_STYLES (+32 more)

### Community 20 - "mozaika_launcher.cpp"
Cohesion: 0.13
Nodes (26): CleanupStaleRuntimeBrowserEntries(), DirectoryExists(), EnsureDefaultBrowserRegistration(), ExtractFlagValue(), FileExists(), GetExecutableDirectory(), GetSelfExePath(), GetStoreString() (+18 more)

### Community 21 - "MozaikaFarblingCore.js"
Cohesion: 0.31
Nodes (8): applyFarblingToWindow(), camouflageFunction(), createFarbledPluginArray(), createPlugin(), createMulberry32(), isHostWhitelisted(), MozaikaFarblingCore, murmurHash3()

### Community 22 - "MozaikaNewTabChild"
Cohesion: 0.23
Nodes (3): MozaikaNewTabChild, PUSH, sendWin()

### Community 23 - "getIndex"
Cohesion: 0.26
Nodes (12): bottom(), computeMoments(), createBoxes(), createResult(), cut(), getIndex(), he(), maximize() (+4 more)

### Community 25 - "MozaikaFarblingChild.sys.mjs"
Cohesion: 0.19
Nodes (4): findAnchorFromEvent(), getConfigSync(), logToRuntime(), MozaikaFarblingChild

### Community 26 - "MozaikaAboutHandler"
Cohesion: 0.22
Nodes (5): CORE_ES_MODULES, CORE_MODULES, MozaikaAboutHandler, MozaikaBrowserManager, RESOURCE_MIME_BY_EXT

### Community 28 - "MozaikaNewTabParent.sys.mjs"
Cohesion: 0.07
Nodes (57): applyContentWallpaperToThemePayload(), broadcastThemeForWorkspace(), bytesToBase64(), collectContentThemePayload(), collectEssentialsPayload(), collectQuickAccessSuggestions(), collectThemePayload(), computeThemePayloadSignature() (+49 more)

### Community 29 - "config.js"
Cohesion: 0.50
Nodes (3): MOZAIKA_ROOT_DIR, observe(), writeMozaikaLog()

### Community 43 - "mountSearchBar"
Cohesion: 0.13
Nodes (41): buildQuickAccessStripItems(), createEl(), createSvgIcon(), extractSuggestionText(), isSafeIconUrl(), makeBookmarkSvg(), makeCheckSvg(), makeChevronSvg() (+33 more)

### Community 44 - "MozaikaHomeWidgetHost.sys.mjs"
Cohesion: 0.11
Nodes (35): bytesToBase64(), createGeckoStorageAdapter(), createWidgetHost(), fetchWithTimeout(), hydrateWidgetFromDir(), importWidget(), listWidgets(), readLimitedText() (+27 more)

### Community 45 - "error"
Cohesion: 0.48
Nodes (7): error(), errorContainer(), errorDim(), ge(), it(), onError(), onErrorContainer()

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
Cohesion: 0.07
Nodes (16): bytesToBase64(), clampPosition(), computeLivePosition(), CONTROLLER_EVENTS, gArtworkCache, getCachedArtworkValue(), gPendingArtworkFetches, isBrowserInPip() (+8 more)

### Community 53 - "MozaikaMediaTaskbar.sys.mjs"
Cohesion: 0.18
Nodes (3): lazy, MozaikaMediaTaskbar, TASKBAR_BUTTON_INDEX

### Community 54 - "ye"
Cohesion: 0.18
Nodes (7): buildLighterMonochromeScheme(), buildLighterScheme(), buildMonochromeScheme(), hexToRgb01(), normalizeHex(), _origGenerateM3Schemes, ye

### Community 58 - "MozaikaSetupWizard"
Cohesion: 0.10
Nodes (8): ACCENT_PRESETS, BACKDROP_PRESETS, FEATURE_ITEMS, LAYOUT_MODES, LAYOUT_POSITIONS, MozaikaSetupWizard, SETUP_STEPS, THEME_VARIANTS

### Community 63 - "bootHomeScreen"
Cohesion: 0.21
Nodes (13): bootHomeScreen(), buildFallbackTheme(), cacheDom(), collectHomeQuickAccessApps(), ensureBridgeListeners(), fetchInitialStateWithRetry(), focusHomeSearch(), handleRemoveWidget() (+5 more)

### Community 66 - "package-windows.mjs"
Cohesion: 0.06
Nodes (31): appStage, coreDest, coreDistDir, coreFxExe, coreIni, coreMozExe, corePrefDir, __dirname (+23 more)

### Community 67 - "getActiveGridDimensions"
Cohesion: 0.17
Nodes (19): applyWidgetElementGridPosition(), attachGridItemDragHandlers(), attachWidgetResizeHandlers(), computeGridMetricsForPage(), computeResizedGridBounds(), createSvgIcon(), ejectAppFromFolder(), ensureWidgetResizeObserver() (+11 more)

### Community 68 - "MozaikaContextMenuManager"
Cohesion: 0.14
Nodes (7): CONTEXT_MENU_CATALOG, CONTEXT_MENU_PREF, createDefaultContextMenuConfig(), deepClone(), DEFAULT_CONTEXT_MENU_CONFIG, MENU_POPUP_IDS, MozaikaContextMenuManager

### Community 69 - "mozaika-wallpaper-engine.mjs"
Cohesion: 0.09
Nodes (24): buildSnowSprites(), clamp(), createOffscreenSprite(), createSnowfallEffect(), computeTargetCount(), ensureSprites(), reconcileCount(), spawnParticle() (+16 more)

### Community 70 - "openContextMenu"
Cohesion: 0.25
Nodes (19): addContextMenuItem(), buildAppTileElement(), buildFolderTileElement(), closeContextMenu(), closeFolderModal(), computeLaunchPortalTransform(), createEl(), createFaviconImg() (+11 more)

### Community 72 - "makeEl149"
Cohesion: 0.67
Nodes (3): createElement(), createElementNS(), makeEl149()

### Community 73 - "build-launcher.mjs"
Cohesion: 0.15
Nodes (11): cppFile, darkSrc, __dirname, __filename, icoPath, lightSrc, outExe, rcFile (+3 more)

### Community 77 - "README.md"
Cohesion: 0.17
Nodes (11): Building From Source (Windows), Commands, Credits & License, Download & Install (Windows x64), Keyboard Shortcuts, Known Limitations, Prerequisites, Reporting Bugs (+3 more)

### Community 84 - "InstallerApp"
Cohesion: 0.06
Nodes (28): DrawAppIconAt(), InstallerApp, animPhase, createShortcuts, cs, dpiScale, errorText, hIconBig (+20 more)

### Community 85 - "renderCustomizeLibraryPanel"
Cohesion: 0.33
Nodes (10): addWidgetToHome(), buildWidgetPreviewStage(), closeCustomizeDrawer(), handleImportWidgetFiles(), normalizeHttpUrl(), parseSizeStr(), renderCustomizeDrawer(), renderCustomizeLibraryPanel() (+2 more)

### Community 87 - "mozaika_setup.cpp"
Cohesion: 0.13
Nodes (14): ComputeLayout(), DirectoryExists(), EnablePerMonitorDpi(), EnsureDirRecursive(), ExtractEmbeddedZip(), FileExists(), GetDefaultInstallDir(), GetSelfExePath() (+6 more)

### Community 88 - "findNearestFreeSlot"
Cohesion: 0.28
Nodes (13): addAppToFolder(), canPlaceItem(), cloneItem(), createDefaultHomeState(), deduplicatePageItemsPreservingPositions(), deriveFaviconFromUrl(), deriveTitleFromUrl(), findNearestFreeSlot() (+5 more)

### Community 89 - "bindGlobalUIEvents"
Cohesion: 0.20
Nodes (22): addAppTileToHome(), addNewPage(), bindGlobalUIEvents(), clearEdgeFlipTimer(), createNewFolderOnCurrentPage(), findFirstFreeSlotAcrossPages(), flushPendingHomeStateSave(), goToPage() (+14 more)

### Community 90 - "tone"
Cohesion: 0.20
Nodes (10): averageArgb(), chroma(), getHct(), getTone(), hue(), pe(), ratioOfTones(), setInternalState() (+2 more)

### Community 91 - "HitId"
Cohesion: 0.11
Nodes (16): BeginInstallation(), BrowseForInstallFolder(), HandleClick(), HitId, ChangePathBtn, CloseBtn, MinBtn, None (+8 more)

### Community 92 - "RenderWindow"
Cohesion: 0.27
Nodes (13): AddRoundedRectPath(), DrawBentoCard(), DrawCheckMark(), DrawFolderIcon(), DrawGridIcon(), DrawLaunchArrowIcon(), DrawPillButton(), DrawSlidersIcon() (+5 more)

### Community 93 - "RectFBox"
Cohesion: 0.33
Nodes (5): RectFBox, h, w, x, y

### Community 94 - "UIState"
Cohesion: 0.40
Nodes (5): UIState, Error, Finished, Installing, Welcome

### Community 95 - "onSurface"
Cohesion: 0.50
Nodes (4): background(), onBackground(), onSurface(), surface()

### Community 99 - "._injectOrUpdateVolume"
Cohesion: 0.54
Nodes (3): buildVolumeBootstrapScript(), clampVolume(), MozaikaVolumeChild

### Community 100 - "attachPageDropHandlers"
Cohesion: 0.24
Nodes (12): attachPageDropHandlers(), clearDragVisuals(), computeCellFromPointer(), createFolderFromApps(), createGuideLayer(), detachDraggedSource(), dropDraggedItemOntoPage(), finalizeDropLayout() (+4 more)

## Knowledge Gaps
- **42 isolated node(s):** `animPhase`, `createShortcuts`, `cs`, `dpiScale`, `errorText` (+37 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 660 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **52 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `MozaikaOpenCanvasSplitManager` connect `MozaikaOpenCanvasSplitManager` to `.openFolderContextMenu`, `.renderWorkspacesBar`, `.renderVerticalToolsTray`, `.getActiveSession`, `.isWorkspacesEnabled`, `.initFoldersController`, `.getTabFolderId`, `SpatialTableManager.js`, `.getRectWithoutFlushing`, `.initFoldersController`, `.ensureSidebarDownloadBadgeDOM`, `.onDragOver`, `.init`, `.onSidebarCustomizeShown`, `.isVerticalTabsEnabled`?**
  _High betweenness centrality (0.073) - this node is a cross-community bridge._
- **What connects `animPhase`, `createShortcuts`, `cs` to the rest of the system?**
  _42 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `MaterialYouEngine.sys.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.02702702702702703 - nodes in this community are weakly interconnected._
- **Why does `MozaikaThemeManager` connect `MozaikaThemeManager` to `spatial-table.test.mjs`?**
  _High betweenness centrality (0.012) - this node is a cross-community bridge._
- **Should `spatial-table.test.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.008368200836820083 - nodes in this community are weakly interconnected._
- **Should `MozaikaFloatingSearch` be split into smaller, more focused modules?**
  _Cohesion score 0.08098591549295775 - nodes in this community are weakly interconnected._
- **Should `.renderVerticalToolsTray` be split into smaller, more focused modules?**
  _Cohesion score 0.11616161616161616 - nodes in this community are weakly interconnected._