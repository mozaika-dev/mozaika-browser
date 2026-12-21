// =============================================================================
// Mozaika Browser — Pinned Essential Apps Bento Dock, URL Lock & Floating Peek
// =============================================================================
// Implements Zen/Arc-style Persistent Essential Apps at the top of the sidebar:
//   1. Persistent Essential Apps Dock (#mozaika-essentials-dock) in #vertical-tabs
//      saved in Services.prefs ("mozaika.essentials.apps") — never lost on close!
//   2. Connected Material You Bento Grid (14px outer group corners, 4px inner
//      connected corners, 2px gap) matching the Split-View Tab containers.
//   3. Dormant (0 MB RAM, monochrome/Material-tinted icon) vs. Open vs. Active
//      app lifecycle — closing/middle-clicking hibernates back to dormant gray.
//   4. Unlimited Pinned Apps with up to 8 visible in the top Bento Dock +
//      Floating Material You App Drawer Popover (#mozaika-essentials-drawer-popover)
//      with instant search, drag-reorder, and live Grid Columns / Size controls.
//   5. Automatic Web App Manifest & High-Res Icon Extraction + Right-Click
//      Custom App Editor Popover (#mozaika-essentials-editor-popover).
//   6. Smart Same-Domain / Strict Exact-URL Locking + Floating Peek Window.
// =============================================================================

(function () {
  "use strict";

  const win = typeof window !== "undefined" ? window : globalThis;

  if (win.gMozaikaPinPeek && typeof win.gMozaikaPinPeek.destroy === "function") {
    try {
      win.gMozaikaPinPeek.destroy();
    } catch (e) {
      console.warn("[Mozaika Essentials] Cleanup warning:", e);
    }
  }

  const FALLBACK_APP_ICON_DATA_URI =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#bac3ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><line x1="3.6" y1="9" x2="20.4" y2="9"/><line x1="3.6" y1="15" x2="20.4" y2="15"/><path d="M11.5 3a17 17 0 0 0 0 18"/><path d="M12.5 3a17 17 0 0 1 0 18"/></svg>`
    );

  // Fresh installs start clean with zero preloaded Essential / pinned tabs.
  const DEFAULT_ESSENTIAL_APPS = [];

  const COMMON_SECOND_LEVEL_TLDS = new Set([
    "co.uk",
    "org.uk",
    "ac.uk",
    "gov.uk",
    "com.au",
    "net.au",
    "org.au",
    "co.jp",
    "ne.jp",
    "or.jp",
    "com.br",
    "co.in",
    "co.nz",
    "co.za",
    "com.mx",
    "com.sg",
    "com.tr",
  ]);

  class MozaikaPinAndPeekManager {
    constructor(targetWin) {
      this.win = targetWin;
      this.doc = targetWin.document;
      this.peekUrl = "";
      this.peekTitle = "";
      this.peekSourceTab = null;
      this.peekBrowser = null;
      this.peekUserContextId = 0;
      this._peekProgressListener = null;
      this._peekTitleListener = null;
      this._peekCloseTimer = null;
      this._peekCopyTimer = null;
      this._peekCloseToken = 0;
      this.isPeekMinimized = false;
      this._peekPipX = 0;
      this._peekPipY = 0;
      this._peekPipDragState = null;

      this.apps = [];
      this.drawerSearchQuery = "";
      this.drawerSelectedAppId = null;
      this.drawerFilter = "all";
      this._activeScrollLetter = "";
      this._drawerOpen = false;
      this._letterPickerOpen = false;
      this._editorOpen = false;
      this._editingAppId = null;
      this._contextMenuOpen = false;
      this._contextAppId = null;
      this._draggedAppId = null;
      this._suppressTabUnpinRemove = false;
      this._hibernatingTabs = new WeakSet();
      this._revertingLockByTab = new WeakMap();
      this._bypassPinnedGlanceDepth = 0;
      this._pinnedRedirectWatchers = new Set();
      this._origPinnedLinkFns = null;
      this._origOpenURIInFrame = null;
      this._origCreateContentWindowInFrame = null;
      this._lastPinnedOpenURIInFrame = null;
      this._lastGlanceOpenURIInFrame = null;
      this._openFromGlanceDepth = 0;
      this._lastGlanceOpenURIInFrame = null;
      this._openFromGlanceDepth = 0;

      this._boundKeyDown = this.onKeyDown.bind(this);
      this._boundTabSelect = this.onTabSelect.bind(this);
      this._boundTabPinned = this.onTabPinned.bind(this);
      this._boundTabUnpinned = this.onTabUnpinned.bind(this);
      this._boundTabOpen = this.onTabOpen.bind(this);
      this._boundTabClose = this.onTabClose.bind(this);
      this._boundTabDiscarded = this.onTabDiscarded.bind(this);
      this._boundTabAttrModified = this.onTabAttrModified.bind(this);
      this._boundContentClick = this.onContentAreaClick.bind(this);
      this._boundWindowMouseDown = this.onWindowMouseDown.bind(this);

      this.init();
    }

    getServices() {
      return this.win.Services || (typeof Services !== "undefined" ? Services : null);
    }

    getPrefBool(prefName, fallback = false) {
      try {
        const svc = this.getServices();
        if (svc?.prefs?.getPrefType(prefName) === svc.prefs.PREF_BOOL) {
          return svc.prefs.getBoolPref(prefName);
        }
      } catch (_) {}
      return fallback;
    }

    setPrefBool(prefName, val) {
      try {
        this.getServices()?.prefs?.setBoolPref(prefName, Boolean(val));
      } catch (_) {}
    }

    getPrefString(prefName, fallback = "") {
      try {
        const svc = this.getServices();
        if (svc?.prefs?.getPrefType(prefName) === svc.prefs.PREF_STRING) {
          const val = svc.prefs.getStringPref(prefName);
          if (val !== undefined && val !== null && val !== "") return val;
        }
      } catch (_) {}
      return fallback;
    }

    setPrefString(prefName, val) {
      try {
        this.getServices()?.prefs?.setStringPref(prefName, String(val));
      } catch (_) {}
    }

    get enabled() {
      return this.getPrefBool("mozaika.essentials.enabled", true);
    }

    setEnabled(val) {
      this.setPrefBool("mozaika.essentials.enabled", Boolean(val));
      this.syncRootAttributes();
      this.renderEssentialsDock();
    }

    get columns() {
      const raw = parseInt(this.getPrefString("mozaika.essentials.columns", "4"), 10);
      return [2, 3, 4].includes(raw) ? raw : 4;
    }

    get gridCols() {
      return this.columns;
    }

    setColumns(cols) {
      const c = [2, 3, 4].includes(Number(cols)) ? Number(cols) : 4;
      this.setPrefString("mozaika.essentials.columns", String(c));
      this.syncRootAttributes();
      this.renderEssentialsDock();
      if (this._drawerOpen) this.renderDrawerContent();
      this.win.gMozaikaPreferences?.checkAllPreferenceTabs?.();
    }

    setGridCols(cols) {
      return this.setColumns(cols);
    }

    get tileSize() {
      const s = this.getPrefString("mozaika.essentials.tileSize", "balanced");
      return ["compact", "balanced", "large"].includes(s) ? s : "balanced";
    }

    setTileSize(size) {
      const s = ["compact", "balanced", "large"].includes(size) ? size : "balanced";
      this.setPrefString("mozaika.essentials.tileSize", s);
      this.syncRootAttributes();
      this.renderEssentialsDock();
      if (this._drawerOpen) this.renderDrawerContent();
      this.win.gMozaikaPreferences?.checkAllPreferenceTabs?.();
    }

    get showLabels() {
      return this.getPrefBool("mozaika.essentials.showLabels", true);
    }

    setShowLabels(val) {
      this.setPrefBool("mozaika.essentials.showLabels", Boolean(val));
      this.syncRootAttributes();
      this.renderEssentialsDock();
      this.win.gMozaikaPreferences?.checkAllPreferenceTabs?.();
    }

    get maxVisible() {
      const raw = parseInt(this.getPrefString("mozaika.essentials.maxVisible", "8"), 10);
      return Number.isFinite(raw) && raw >= 2 && raw <= 24 ? raw : 8;
    }

    get maxDockApps() {
      return this.maxVisible;
    }

    setMaxVisible(max) {
      const m = Math.max(2, Math.min(24, parseInt(max, 10) || 8));
      this.setPrefString("mozaika.essentials.maxVisible", String(m));
      this.renderEssentialsDock();
      if (this._drawerOpen) this.renderDrawerContent();
      this.win.gMozaikaPreferences?.checkAllPreferenceTabs?.();
    }

    get dormantStyle() {
      const st = this.getPrefString("mozaika.essentials.dormantStyle", "monochrome");
      return ["monochrome", "tinted"].includes(st) ? st : "monochrome";
    }

    setDormantStyle(style) {
      const st = ["monochrome", "tinted"].includes(style) ? style : "monochrome";
      this.setPrefString("mozaika.essentials.dormantStyle", st);
      this.syncRootAttributes();
      this.renderEssentialsDock();
      if (this._drawerOpen) this.renderDrawerContent();
      this.win.gMozaikaPreferences?.checkAllPreferenceTabs?.();
    }

    get urlLockMode() {
      const m = this.getPrefString("mozaika.essentials.urlLockMode", "domain");
      return ["domain", "strict", "off"].includes(m) ? m : "domain";
    }

    setUrlLockMode(mode) {
      const m = ["domain", "strict", "off"].includes(mode) ? mode : "domain";
      this.setPrefString("mozaika.essentials.urlLockMode", m);
      this.checkActivePinnedTabDrift();
      this.renderEssentialsDock();
      if (this._drawerOpen) this.renderDrawerContent();
      this.syncPinnedGlanceSharedState();
      this.win.gMozaikaPreferences?.checkAllPreferenceTabs?.();
    }

    get externalLinkTarget() {
      const t = this.getPrefString("mozaika.essentials.externalLinkTarget", "peek");
      return ["newtab", "peek"].includes(t) ? t : "peek";
    }

    get rightClickMode() {
      const m = this.getPrefString("mozaika.essentials.rightClickMode", "quick");
      return m === "editor" ? "editor" : "quick";
    }

    setRightClickMode(mode) {
      const m = mode === "editor" ? "editor" : "quick";
      this.setPrefString("mozaika.essentials.rightClickMode", m);
      this.win.gMozaikaPreferences?.checkAllPreferenceTabs?.();
      return m;
    }

    setExternalLinkTarget(target) {
      const t = ["newtab", "peek"].includes(target) ? target : "peek";
      this.setPrefString("mozaika.essentials.externalLinkTarget", t);
      this.syncPinnedGlanceSharedState();
      this.win.gMozaikaPreferences?.checkAllPreferenceTabs?.();
    }

    get peekEnabled() {
      return this.getPrefBool("mozaika.peek.enabled", true);
    }

    setPeekEnabled(enabled) {
      this.setPrefBool("mozaika.peek.enabled", Boolean(enabled));
      this.syncPinnedGlanceSharedState();
      this.win.gMozaikaPreferences?.checkAllPreferenceTabs?.();
    }

    get peekActivationMethod() {
      const m = this.getPrefString("mozaika.peek.activationMethod", "alt");
      return ["alt", "ctrl+alt", "shift+alt", "off"].includes(m) ? m : "alt";
    }

    setPeekActivationMethod(method) {
      const m = ["alt", "ctrl+alt", "shift+alt", "off"].includes(method) ? method : "alt";
      this.setPrefString("mozaika.peek.activationMethod", m);
      this.win.gMozaikaPreferences?.checkAllPreferenceTabs?.();
    }

    matchesPeekModifier(event) {
      if (!event) return false;
      const m = this.peekActivationMethod;
      if (m === "off") return false;
      if (m === "ctrl+alt") {
        return Boolean(event.altKey && event.ctrlKey && !event.shiftKey && !event.metaKey);
      }
      if (m === "shift+alt") {
        return Boolean(event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey);
      }
      return Boolean(event.altKey && !event.ctrlKey && !event.shiftKey && !event.metaKey);
    }

    get drawerView() {
      const v = this.getPrefString("mozaika.essentials.drawerView", "grid");
      return v === "compact" ? "compact" : "grid";
    }

    setDrawerView(view) {
      const v = view === "compact" ? "compact" : "grid";
      this.setPrefString("mozaika.essentials.drawerView", v);
      this._letterPickerOpen = false;
      if (this._drawerOpen) this.renderDrawerContent();
    }

    setLetterPickerOpen(isOpen) {
      const pop = this.doc.getElementById("mozaika-essentials-drawer-popover");
      const overlay = pop?.querySelector?.("#mozaika-pins-letter-overlay") || null;
      const trigger = pop?.querySelector?.("#mozaika-pins-letter-trigger") || null;
      const letterBtns = Array.from(pop?.querySelectorAll?.(".mozaika-pins-letter-btn") || []);
      const hasAnyLetter =
        letterBtns.some((b) => Boolean(b.getAttribute?.("data-letter") || b.classList?.contains?.("has-pins"))) ||
        Boolean(trigger);
      const next = Boolean(isOpen && hasAnyLetter);
      this._letterPickerOpen = next;
      if (pop) {
        pop.setAttribute("data-letter-picker", next ? "true" : "false");
      }
      if (trigger) {
        trigger.classList?.toggle?.("active", next);
        trigger.setAttribute?.("aria-expanded", next ? "true" : "false");
      }
      if (overlay) {
        if (next) {
          overlay.removeAttribute?.("hidden");
          overlay.hidden = false;
          overlay.setAttribute?.("data-open", "true");
          overlay.setAttribute?.("aria-hidden", "false");
        } else {
          overlay.setAttribute?.("data-open", "false");
          overlay.setAttribute?.("aria-hidden", "true");
        }
      }
      return next;
    }

    toggleLetterPicker() {
      return this.setLetterPickerOpen(!this._letterPickerOpen);
    }

    setDrawerFilter(filter) {
      const f = ["all", "active", "dormant"].includes(filter) ? filter : "all";
      this.drawerFilter = f;
      if (this._drawerOpen) this.renderDrawerContent();
    }

    getAppLetter(app) {
      const rawTitle = String(app?.title || this.getHostnameTitle(app?.url) || "").trim();
      const firstChar = rawTitle.charAt(0).toUpperCase();
      if (firstChar >= "A" && firstChar <= "Z") return firstChar;
      return "#";
    }

    openPinSettings() {
      this.closeDrawerPopover();
      if (this.win.gMozaikaPreferences?.openPreferencesPane) {
        return this.win.gMozaikaPreferences.openPreferencesPane("mozaika-pref-essentials-group");
      }
      if (this.win.gBrowser) {
        const tab =
          typeof this.win.gBrowser.addTrustedTab === "function"
            ? this.win.gBrowser.addTrustedTab("about:preferences#mozaika", { inBackground: false })
            : this.win.gBrowser.addTab?.("about:preferences#mozaika");
        if (tab) this.win.gBrowser.selectedTab = tab;
        return tab;
      }
      return null;
    }

    setHTML(el, html) {
      if (!el) return;
      if (this.win.MozaikaDOM?.setHTML) {
        this.win.MozaikaDOM.setHTML(el, html);
        return;
      }
      if (!html) {
        if (typeof el.replaceChildren === "function") el.replaceChildren();
        else el.textContent = "";
        return;
      }
      if (typeof this.win.DOMParser !== "undefined") {
        const parser = new this.win.DOMParser();
        const parsed = parser.parseFromString(
          `<!DOCTYPE html><html><body>${html}</body></html>`,
          "text/html"
        );
        const nodes = Array.from(parsed.body.childNodes).map((n) => this.doc.importNode(n, true));
        el.replaceChildren(...nodes);
      } else {
        el.innerHTML = html;
      }
    }

    createHTML(tag) {
      return typeof this.doc.createElementNS === "function"
        ? this.doc.createElementNS("http://www.w3.org/1999/xhtml", tag)
        : this.doc.createElement(tag);
    }

    escapeHTML(str) {
      return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    init() {
      this.loadAppsFromPrefs();
      this.syncRootAttributes();
      this.persistEssentialTabAttributes();
      this.hydrateRestoredEssentialTabs();
      this.recordInitialPinnedUrls();
      this.adoptExistingPinnedTabs();
      this.ensureAllEssentialTabContainers();
      this.createUI();
      this.ensureEssentialsDockDOM();
      this.renderEssentialsDock();
      this.hookRemoveTabForHibernate();
      this.hookPinnedRedirectInterception();
      this.syncPinnedGlanceSharedState();

      this._boundSSRestored = () => {
        this.hydrateRestoredEssentialTabs();
        this.ensureAllEssentialTabContainers();
        this.renderEssentialsDock();
        this.syncPinnedGlanceSharedState();
      };
      this.win.addEventListener("SSTabRestoring", this._boundSSRestored);
      this.win.addEventListener("SSTabRestored", this._boundSSRestored);
      this.win.addEventListener("SSWindowStateReady", this._boundSSRestored);

      this.win.addEventListener("keydown", this._boundKeyDown, true);
      this.win.addEventListener("mousedown", this._boundWindowMouseDown, true);
      this.win.addEventListener("click", this._boundContentClick, true);

      if (this.win.gBrowser?.tabContainer) {
        const tc = this.win.gBrowser.tabContainer;
        tc.addEventListener("TabSelect", this._boundTabSelect);
        tc.addEventListener("TabPinned", this._boundTabPinned);
        tc.addEventListener("TabUnpinned", this._boundTabUnpinned);
        tc.addEventListener("TabOpen", this._boundTabOpen);
        tc.addEventListener("TabClose", this._boundTabClose);
        tc.addEventListener("TabBrowserDiscarded", this._boundTabDiscarded);
        tc.addEventListener("TabAttrModified", this._boundTabAttrModified);
      }

      this._driftInterval = this.win.setInterval?.(() => {
        this.checkActivePinnedTabDrift();
      }, 1000);
    }

    getAppLiveState(app) {
      return this.getAppState(app);
    }

    addEssentialByUrl(url, title = "") {
      return this.addCustomEssentialApp({ url, title });
    }

    openAppDrawerPopover(options = {}) {
      return this.openDrawerPopover(options);
    }

    closeAppDrawerPopover() {
      return this.closeDrawerPopover();
    }

    toggleAppDrawerPopover(options = {}) {
      return this.toggleDrawerPopover(options);
    }

    destroy() {
      this.closePeek({ immediate: true });
      this.closeDrawerPopover();
      this.closeContextMenu();
      this.closeEditorPopover();
      if (this._peekCloseTimer) {
        this.win.clearTimeout?.(this._peekCloseTimer);
        this._peekCloseTimer = null;
      }
      if (this._peekCopyTimer) {
        this.win.clearTimeout?.(this._peekCopyTimer);
        this._peekCopyTimer = null;
      }
      if (this._boundSSRestored) {
        this.win.removeEventListener("SSTabRestoring", this._boundSSRestored);
        this.win.removeEventListener("SSTabRestored", this._boundSSRestored);
        this.win.removeEventListener("SSWindowStateReady", this._boundSSRestored);
      }
      this.win.removeEventListener("keydown", this._boundKeyDown, true);
      this.win.removeEventListener("mousedown", this._boundWindowMouseDown, true);
      this.win.removeEventListener("click", this._boundContentClick, true);

      if (this.win.gBrowser?.tabContainer) {
        const tc = this.win.gBrowser.tabContainer;
        tc.removeEventListener("TabSelect", this._boundTabSelect);
        tc.removeEventListener("TabPinned", this._boundTabPinned);
        tc.removeEventListener("TabUnpinned", this._boundTabUnpinned);
        tc.removeEventListener("TabOpen", this._boundTabOpen);
        tc.removeEventListener("TabClose", this._boundTabClose);
        tc.removeEventListener("TabBrowserDiscarded", this._boundTabDiscarded);
        tc.removeEventListener("TabAttrModified", this._boundTabAttrModified);
      }

      if (this._origRemoveTab && this.win.gBrowser) {
        this.win.gBrowser.removeTab = this._origRemoveTab;
        this._origRemoveTab = null;
      }
      if (this._origPinnedLinkFns) {
        for (const [fnName, origFn] of this._origPinnedLinkFns.entries()) {
          if (this.win[fnName]?._mozaikaPinnedGlanceWrapped) {
            this.win[fnName] = origFn;
          }
        }
        this._origPinnedLinkFns.clear();
        this._origPinnedLinkFns = null;
      }
      if (this._origOpenURIInFrame && this.win.browserDOMWindow) {
        try {
          if (this.win.browserDOMWindow.openURIInFrame?._mozaikaPinnedGlanceWrapped) {
            this.win.browserDOMWindow.openURIInFrame = this._origOpenURIInFrame;
          }
        } catch (_) {}
        this._origOpenURIInFrame = null;
      }
      if (this._origCreateContentWindowInFrame && this.win.browserDOMWindow) {
        try {
          if (this.win.browserDOMWindow.createContentWindowInFrame?._mozaikaPinnedGlanceWrapped) {
            this.win.browserDOMWindow.createContentWindowInFrame =
              this._origCreateContentWindowInFrame;
          }
        } catch (_) {}
        this._origCreateContentWindowInFrame = null;
      }
      this._lastPinnedOpenURIInFrame = null;
      this._lastGlanceOpenURIInFrame = null;
      this._openFromGlanceDepth = 0;
      if (this._pinnedRedirectWatchers?.size) {
        for (const cleanup of Array.from(this._pinnedRedirectWatchers)) {
          try {
            cleanup();
          } catch (_) {}
        }
        this._pinnedRedirectWatchers.clear();
      }
      this._destroyed = true;
      this.syncPinnedGlanceSharedState();

      if (this._driftInterval) {
        this.win.clearInterval?.(this._driftInterval);
      }
      this.doc.getElementById("mozaika-pin-drift-pill")?.remove();
      this.doc.getElementById("mozaika-peek-overlay")?.remove();
      this.doc.getElementById("mozaika-essentials-dock")?.remove();
      this.doc.getElementById("mozaika-essentials-drawer-popover")?.remove();
      this.doc.getElementById("mozaika-essentials-context-menu")?.remove();
      this.doc.getElementById("mozaika-essentials-editor-popover")?.remove();
    }

    /* ========================================================================
       1. Storage, Base Domain Resolution & Web App Manifest Extraction
       ======================================================================== */

    loadAppsFromPrefs() {
      const raw = this.getPrefString("mozaika.essentials.apps", "");
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const valid = parsed.filter(
              (a) => a && a.url && !a.url.startsWith("about:") && !a.url.startsWith("chrome:")
            );
            const hasExplicitDockFlags = valid.some((a) => typeof a?.inDock === "boolean");
            const maxVis = this.maxVisible;
            this.apps = valid.map((a, idx) => ({
              id: String(a.id || `app-${idx}-${Date.now()}`),
              title: String(a.title || this.getHostnameTitle(a.url)),
              url: String(a.url),
              icon: String(
                a.icon && !String(a.icon).includes("youtube.com/s/desktop/")
                  ? a.icon
                  : this.getFallbackFaviconUrl(a.url)
              ),
              inDock: hasExplicitDockFlags ? a.inDock !== false : idx < maxVis,
              userContextId: Number(a.userContextId || 0),
              ...(a.explicitContainer ? { explicitContainer: true } : {}),
              urlLockMode: ["inherit", "domain", "strict", "off"].includes(a.urlLockMode)
                ? a.urlLockMode
                : "inherit",
            }));
            let migrated = !hasExplicitDockFlags;
            const knownIds = new Set(
              (this.win.gMozaikaSpatial?.getContainerIdentitiesList?.() || []).map((c) =>
                Number(c.userContextId)
              )
            );
            const runDefaultMigration = !this.getPrefBool(
              "mozaika.essentials.defaultContainerMigrated_v1",
              false
            );
            for (const app of this.apps) {
              if (app.userContextId > 0) {
                const isOrphanedCustom =
                  app.userContextId > 4 && knownIds.size > 0 && !knownIds.has(app.userContextId);
                if (isOrphanedCustom || (runDefaultMigration && !app.explicitContainer)) {
                  app.userContextId = 0;
                  delete app.explicitContainer;
                  migrated = true;
                }
              }
            }
            if (runDefaultMigration) {
              this.setPrefBool("mozaika.essentials.defaultContainerMigrated_v1", true);
            }
            if (migrated || this.apps.length !== parsed.length) {
              this.saveAppsToPrefs();
            }
            return;
          }
        } catch (e) {
          console.warn("[Mozaika Essentials] Failed to parse apps pref:", e);
        }
      }

      // First run: seed default Essential Apps
      const maxVis = this.maxVisible;
      this.apps = DEFAULT_ESSENTIAL_APPS.map((a, idx) => ({
        ...a,
        inDock: typeof a.inDock === "boolean" ? a.inDock : idx < maxVis,
      }));
      this.saveAppsToPrefs();
    }

    saveAppsToPrefs() {
      try {
        this.setPrefString("mozaika.essentials.apps", JSON.stringify(this.apps));
      } catch (e) {
        console.warn("[Mozaika Essentials] Failed to save apps pref:", e);
      }
    }

    syncRootAttributes() {
      const root = this.doc.documentElement;
      if (!root) return;
      if (this.enabled) {
        root.setAttribute("mozaika-essentials-enabled", "true");
      } else {
        root.removeAttribute("mozaika-essentials-enabled");
      }
      root.setAttribute("mozaika-essentials-cols", String(this.columns));
      root.setAttribute("mozaika-essentials-size", this.tileSize);
      root.setAttribute("mozaika-essentials-show-labels", this.showLabels ? "true" : "false");
      root.setAttribute("mozaika-essentials-dormant", this.dormantStyle);
      root.style?.setProperty?.("--mozaika-essentials-cols", String(this.columns));
    }

    parseUrlHostAndOrigin(urlStr) {
      const s = String(urlStr || "").trim();
      const URLCtor = this.win?.URL || (typeof URL !== "undefined" ? URL : null);
      if (URLCtor) {
        try {
          const u = new URLCtor(s);
          return {
            protocol: u.protocol,
            hostname: u.hostname.toLowerCase(),
            origin: u.origin,
          };
        } catch (_) {}
      }
      const m = s.match(/^([a-zA-Z][a-zA-Z0-9+.-]*:)\/\/([^/?#]+)/);
      if (m) {
        const protocol = m[1].toLowerCase();
        const hostPort = m[2];
        const hostname = hostPort.split(":")[0].toLowerCase();
        return {
          protocol,
          hostname,
          origin: `${protocol}//${hostPort}`,
        };
      }
      return null;
    }

    getBaseDomain(urlStr) {
      const parsed = this.parseUrlHostAndOrigin(urlStr);
      if (!parsed || !parsed.hostname) {
        return String(urlStr || "").toLowerCase();
      }
      const host = parsed.hostname.replace(/^www\./, "");
      if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host) || host.includes(":")) {
        return host;
      }
      const parts = host.split(".");
      if (parts.length <= 2) return host;
      const lastTwo = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
      if (COMMON_SECOND_LEVEL_TLDS.has(lastTwo) && parts.length >= 3) {
        return `${parts[parts.length - 3]}.${lastTwo}`;
      }
      return lastTwo;
    }

    getHostnameTitle(urlStr) {
      const parsed = this.parseUrlHostAndOrigin(urlStr);
      if (parsed && parsed.hostname) {
        const host = parsed.hostname.replace(/^www\./, "");
        const first = host.split(".")[0] || host;
        return first.charAt(0).toUpperCase() + first.slice(1);
      }
      return "Web App";
    }

    getFallbackFaviconUrl(urlStr) {
      const parsed = this.parseUrlHostAndOrigin(urlStr);
      if (parsed && (parsed.protocol === "http:" || parsed.protocol === "https:")) {
        return `${parsed.origin}/favicon.ico`;
      }
      return FALLBACK_APP_ICON_DATA_URI;
    }

    /**
     * Extracts high-res Web App / PWA metadata (manifest icons, apple-touch-icon,
     * clean application name, and start URL) from a live tab or document.
     */
    extractWebAppMetadata(tab) {
      const rawSpec = tab?.linkedBrowser?.currentURI?.spec || "https://example.com/";
      const rawTitle = tab?.getAttribute?.("label") || tab?.label || "";
      const tabFavicon = tab?.getAttribute?.("image") || tab?.image || "";

      let cleanTitle = this.cleanAppTitle(rawTitle, rawSpec);
      let bestIcon = tabFavicon || this.getFallbackFaviconUrl(rawSpec);
      let startUrl = rawSpec;

      try {
        // Never touch contentDocument on an unloaded/lazy tab (would force frame creation)
        const isLazy =
          tab?.linkedPanel === null ||
          tab?.hasAttribute?.("discarded") ||
          tab?.hasAttribute?.("pending");
        const contentDoc = !isLazy ? tab?.linkedBrowser?.contentDocument : null;
        if (contentDoc) {
          // 1. Check application-name / apple-mobile-web-app-title / og:site_name
          const appNameMeta =
            contentDoc.querySelector?.('meta[name="application-name"]')?.getAttribute?.("content") ||
            contentDoc
              .querySelector?.('meta[name="apple-mobile-web-app-title"]')
              ?.getAttribute?.("content") ||
            contentDoc.querySelector?.('meta[property="og:site_name"]')?.getAttribute?.("content");
          if (appNameMeta && appNameMeta.trim()) {
            cleanTitle = appNameMeta.trim();
          }

          // 2. Scan link[rel*="apple-touch-icon"] or largest link[rel*="icon"]
          const iconLinks = Array.from(
            contentDoc.querySelectorAll?.(
              'link[rel*="apple-touch-icon"], link[rel="fluid-icon"], link[rel*="icon"]'
            ) || []
          );
          let bestScore = -1;
          for (const link of iconLinks) {
            const href = link.getAttribute?.("href");
            if (!href) continue;
            const rel = (link.getAttribute?.("rel") || "").toLowerCase();
            const type = (link.getAttribute?.("type") || "").toLowerCase();
            const sizes = (link.getAttribute?.("sizes") || "").toLowerCase();

            let score = 10;
            if (rel.includes("apple-touch-icon")) score += 50;
            if (type.includes("svg") || href.endsWith(".svg")) score += 80;
            if (sizes === "any") score += 70;
            const sizeMatch = sizes.match(/(\d+)x(\d+)/);
            if (sizeMatch) {
              const dim = parseInt(sizeMatch[1], 10);
              if (dim >= 64 && dim <= 512) score += Math.min(dim, 256) / 2;
            }
            if (score > bestScore) {
              bestScore = score;
              bestIcon = new URL(href, rawSpec).href;
            }
          }
        }
      } catch (_) {}

      return {
        title: cleanTitle,
        url: startUrl,
        icon: bestIcon,
      };
    }

    cleanAppTitle(rawTitle, urlStr) {
      const fallback = this.getHostnameTitle(urlStr);
      if (!rawTitle) return fallback;
      // Strip leading notification counters like "(12) YouTube"
      let cleaned = String(rawTitle).replace(/^\(\d+\)\s*/, "").trim();
      // If title has " - SiteName" or " | SiteName", take the shorter brand segment if it matches hostname
      const segments = cleaned.split(/\s+[-|·•—]\s+/);
      if (segments.length > 1) {
        const last = segments[segments.length - 1].trim();
        if (last.length >= 2 && last.length <= 24) {
          return last;
        }
      }
      return cleaned.slice(0, 28) || fallback;
    }

    /* ========================================================================
       2. Tab <-> Essential App Binding & Lifecycle (Dormant / Open / Hibernate)
       ======================================================================== */

    onWorkspaceSwitched() {
      this.renderEssentialsDock();
      if (this._drawerOpen) {
        this.renderDrawerContent();
      }
    }

    findTabForApp(app) {
      if (!app || !this.win.gBrowser?.tabs) return null;
      const allTabs = Array.from(this.win.gBrowser.tabs).filter((t) => !t.closing);

      // 1. Direct ID match (global across all workspaces)
      const direct = allTabs.find((t) => t.getAttribute?.("mozaika-essential-id") === app.id);
      if (direct) return direct;

      // 2. Pinned tab matching same origin / base domain
      const appDomain = this.getBaseDomain(app.url);
      for (const tab of allTabs) {
        if (!tab.pinned) continue;
        if (tab.getAttribute?.("mozaika-essential-id")) continue;
        const spec = tab.linkedBrowser?.currentURI?.spec || "";
        if (!spec || spec.startsWith("about:")) continue;
        if (this.getBaseDomain(spec) === appDomain) {
          tab.setAttribute("mozaika-essential-id", app.id);
          if (!tab.getAttribute("mozaika-locked-url")) {
            tab.setAttribute("mozaika-locked-url", app.url);
          }
          return tab;
        }
      }
      return null;
    }

    findAppForTab(tab) {
      if (!tab) return null;
      const appId = tab.getAttribute?.("mozaika-essential-id");
      if (appId) {
        return this.apps.find((a) => a.id === appId) || null;
      }
      if (tab.pinned) {
        const spec = tab.linkedBrowser?.currentURI?.spec || "";
        if (spec && !spec.startsWith("about:")) {
          const dom = this.getBaseDomain(spec);
          const match = this.apps.find((a) => this.getBaseDomain(a.url) === dom);
          if (match) {
            tab.setAttribute("mozaika-essential-id", match.id);
            return match;
          }
        }
      }
      return null;
    }

    getTabOriginUserContextId(tab) {
      if (!tab) return null;
      const browser = tab.linkedBrowser;
      if (browser) {
        try {
          const bcCtx = browser.browsingContext?.originAttributes?.userContextId;
          if (typeof bcCtx === "number" && Number.isFinite(bcCtx)) return bcCtx;
        } catch (_) {}
        try {
          const oaCtx = browser.contentPrincipal?.originAttributes?.userContextId;
          if (typeof oaCtx === "number" && Number.isFinite(oaCtx)) return oaCtx;
        } catch (_) {}
      }
      return null;
    }

    /**
     * Ensures an existing/SessionStore-restored Essential pinned tab actually uses its
     * configured shared container (defaults to 0 = No Container under Option A) rather than
     * staying trapped inside an old/deleted workspace container such as "Space 2".
     */
    ensureTabMatchesAppContainer(tab, appOverride = null, { allowUnloaded = false } = {}) {
      const gBrowser = this.win.gBrowser;
      if (!tab || !gBrowser || tab.closing || tab._mozaikaRecontainerizing) return tab;
      const isUnloaded =
        !tab.linkedPanel ||
        tab.hasAttribute?.("pending") ||
        tab.hasAttribute?.("discarded");
      if (isUnloaded && !allowUnloaded) return tab;
      const app = appOverride || this.findAppForTab(tab);
      if (!app) return tab;

      const expectedCtx = Math.max(0, Number(app.userContextId) || 0);
      const oaCtx = this.getTabOriginUserContextId(tab);
      const attrCtx = Math.max(0, Number(tab.getAttribute?.("usercontextid") || tab.userContextId || 0));
      const hasMismatch =
        (oaCtx !== null && oaCtx !== expectedCtx) || attrCtx !== expectedCtx;
      if (!hasMismatch) return tab;

      const rawUri = String(tab.linkedBrowser?.currentURI?.spec || "").trim();
      const targetUrl =
        rawUri && !rawUri.startsWith("about:blank") && !rawUri.startsWith("about:newtab")
          ? rawUri
          : app.url;

      tab._mozaikaRecontainerizing = true;
      this._suppressTabUnpinRemove = true;
      try {
        const wasSelected = gBrowser.selectedTab === tab;
        const sysP =
          this.getServices()?.scriptSecurityManager?.getSystemPrincipal?.() || undefined;
        const createOpts = {
          triggeringPrincipal: sysP,
          userContextId: expectedCtx,
          inBackground: true,
          mozaikaEssential: true,
          mozaikaExplicitContainer: true,
        };
        const replacement =
          typeof gBrowser.addTrustedTab === "function"
            ? gBrowser.addTrustedTab(targetUrl, createOpts)
            : gBrowser.addTab?.(targetUrl, createOpts);
        if (replacement) {
          replacement.setAttribute?.("mozaika-essential", "true");
          replacement.setAttribute?.("mozaika-explicit-container", "true");
          replacement.setAttribute?.("mozaika-essential-id", app.id);
          replacement.setAttribute?.("mozaika-locked-url", app.url);
          if (expectedCtx > 0) {
            replacement.setAttribute?.("usercontextid", String(expectedCtx));
            try {
              replacement.userContextId = expectedCtx;
            } catch (_) {}
          } else {
            replacement.removeAttribute?.("usercontextid");
            try {
              replacement.userContextId = 0;
            } catch (_) {}
          }
          if (typeof gBrowser.pinTab === "function") {
            gBrowser.pinTab(replacement);
          } else {
            replacement.setAttribute?.("pinned", "true");
            try {
              replacement.pinned = true;
            } catch (_) {}
          }
          if (typeof gBrowser.removeTab === "function") {
            gBrowser.removeTab(tab, {
              animate: false,
              mozaikaForceRemove: true,
              skipSessionStore: true,
            });
          } else {
            tab.remove?.();
          }
          if (wasSelected) {
            gBrowser.selectedTab = replacement;
          }
          return replacement;
        }
      } catch (e) {
        console.warn("[Mozaika Essentials] Failed to recontainerize Essential tab:", e);
      } finally {
        this._suppressTabUnpinRemove = false;
        try {
          delete tab._mozaikaRecontainerizing;
        } catch (_) {}
      }
      return tab;
    }

    ensureAllEssentialTabContainers() {
      if (!this.win.gBrowser?.tabs) return;
      for (const tab of Array.from(this.win.gBrowser.tabs)) {
        if (!tab || tab.closing || !tab.pinned) continue;
        const app = this.findAppForTab(tab);
        if (app) {
          this.ensureTabMatchesAppContainer(tab, app);
        }
      }
    }

    getAppAudioState(app) {
      const tab = this.findTabForApp(app);
      if (!tab || tab.closing) return "none";
      if (tab.hasAttribute?.("muted") || tab.mutedInfo?.muted) return "muted";
      if (tab.hasAttribute?.("soundplaying") || tab.soundPlaying) return "playing";
      return "none";
    }

    getAppState(app) {
      const tab = this.findTabForApp(app);
      if (!tab || tab.closing) return "dormant";
      const isDiscarded =
        !tab.linkedPanel ||
        tab.hasAttribute?.("discarded") ||
        tab.getAttribute?.("discarded") === "true" ||
        tab.getAttribute?.("pending") === "true" ||
        tab.hasAttribute?.("pending");
      if (isDiscarded) return "dormant";

      const selectedTab = this.win.gBrowser?.selectedTab;
      const activeSession = this.win.gMozaikaSpatial?.getActiveSession?.();
      if (
        tab === selectedTab ||
        (activeSession && Array.isArray(activeSession.tabs) && activeSession.tabs.includes(tab))
      ) {
        return "active";
      }
      return "open";
    }

    isAppDrifted(app) {
      const tab = this.findTabForApp(app);
      if (
        !tab ||
        tab.closing ||
        !tab.linkedPanel ||
        tab.hasAttribute?.("discarded") ||
        tab.hasAttribute?.("pending")
      ) {
        return false;
      }
      const curUrl = tab.linkedBrowser?.currentURI?.spec || "";
      if (!curUrl || curUrl.startsWith("about:")) return false;
      return this.normalizeComparableUrl(curUrl) !== this.normalizeComparableUrl(app.url);
    }

    normalizeComparableUrl(urlStr) {
      try {
        const u = new URL(urlStr);
        return `${u.origin}${u.pathname.replace(/\/+$/, "")}${u.search}`;
      } catch (_) {
        return String(urlStr || "").replace(/\/+$/, "");
      }
    }

    _getSessionStore() {
      let ss =
        this.win?.gMozaikaSpatial?.getSessionStore?.() ||
        this.win?.SessionStore ||
        null;
      const cu =
        this.win?.ChromeUtils ||
        (typeof ChromeUtils !== "undefined" ? ChromeUtils : null);
      if (!ss && typeof cu?.importESModule === "function") {
        for (const modSpec of [
          "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
          "resource:///modules/sessionstore/SessionStore.sys.mjs",
        ]) {
          try {
            ss = cu.importESModule(modSpec)?.SessionStore || null;
            if (ss) break;
          } catch (_) {}
        }
      }
      return ss;
    }

    persistEssentialTabAttributes() {
      if (this._essentialAttrsPersisted) return;
      try {
        const ss = this._getSessionStore();
        if (typeof ss?.persistTabAttribute === "function") {
          ss.persistTabAttribute("mozaika-essential");
          ss.persistTabAttribute("mozaika-essential-id");
          ss.persistTabAttribute("mozaika-locked-url");
          ss.persistTabAttribute("mozaika-explicit-container");
          this._essentialAttrsPersisted = true;
        }
      } catch (_) {}
    }

    _getCustomTabValue(tab, key) {
      if (!tab || !key) return "";
      try {
        const ss = this._getSessionStore();
        if (typeof ss?.getCustomTabValue === "function") {
          return String(ss.getCustomTabValue(tab, key) || "");
        }
        if (typeof ss?.getTabValue === "function") {
          return String(ss.getTabValue(tab, key) || "");
        }
      } catch (_) {}
      return "";
    }

    _setCustomTabValue(tab, key, value) {
      if (!tab || !key) return;
      try {
        const ss = this._getSessionStore();
        if (typeof ss?.setCustomTabValue === "function") {
          ss.setCustomTabValue(tab, key, String(value));
        } else if (typeof ss?.setTabValue === "function") {
          ss.setTabValue(tab, key, String(value));
        }
      } catch (_) {}
    }

    _deleteCustomTabValue(tab, key) {
      if (!tab || !key) return;
      try {
        const ss = this._getSessionStore();
        if (typeof ss?.deleteCustomTabValue === "function") {
          ss.deleteCustomTabValue(tab, key);
        } else if (typeof ss?.deleteTabValue === "function") {
          ss.deleteTabValue(tab, key);
        } else if (typeof ss?.setCustomTabValue === "function") {
          ss.setCustomTabValue(tab, key, "");
        }
      } catch (_) {}
    }

    stampEssentialTabMetadata(tab, app) {
      if (!tab || !app) return;
      tab.setAttribute?.("mozaika-essential", "true");
      tab.setAttribute?.("mozaika-explicit-container", "true");
      tab.setAttribute?.("mozaika-essential-id", app.id);
      if (app.url) {
        tab.setAttribute?.("mozaika-locked-url", app.url);
      }
      this._setCustomTabValue(tab, "mozaika-essential-id", app.id);
      if (app.url) {
        this._setCustomTabValue(tab, "mozaika-locked-url", app.url);
      }
    }

    clearEssentialTabMetadata(tab) {
      if (!tab) return;
      tab.removeAttribute?.("mozaika-essential");
      tab.removeAttribute?.("mozaika-explicit-container");
      tab.removeAttribute?.("mozaika-essential-id");
      tab.removeAttribute?.("mozaika-locked-url");
      this._deleteCustomTabValue(tab, "mozaika-essential-id");
      this._deleteCustomTabValue(tab, "mozaika-locked-url");
    }

    hydrateRestoredEssentialTabs() {
      if (!this.win.gBrowser?.tabs || !Array.isArray(this.apps) || !this.apps.length) return;
      const ss = this._getSessionStore();
      for (const tab of this.win.gBrowser.tabs) {
        if (!tab || !tab.pinned || tab.closing) continue;
        let app = null;
        const storedId =
          tab.getAttribute?.("mozaika-essential-id") ||
          this._getCustomTabValue(tab, "mozaika-essential-id");
        if (storedId) {
          app = this.apps.find((a) => a.id === storedId) || null;
        }
        if (!app) {
          let lazyUrl =
            tab.getAttribute?.("mozaika-locked-url") ||
            this._getCustomTabValue(tab, "mozaika-locked-url");
          if (!lazyUrl) {
            try {
              lazyUrl = ss?.getLazyTabValue?.(tab, "url") || "";
            } catch (_) {}
          }
          if (!lazyUrl) {
            const spec = tab.linkedBrowser?.currentURI?.spec || "";
            if (spec && spec !== "about:blank") lazyUrl = spec;
          }
          if (lazyUrl && !lazyUrl.startsWith("about:")) {
            const lazyDomain = this.getBaseDomain(lazyUrl);
            if (lazyDomain) {
              app =
                this.apps.find((a) => this.getBaseDomain(a.url) === lazyDomain) || null;
            }
          }
        }
        if (app) {
          this.stampEssentialTabMetadata(tab, app);
        }
      }
    }

    adoptExistingPinnedTabs() {
      if (!this.win.gBrowser?.tabs) return;
      let changed = false;
      for (const tab of this.win.gBrowser.tabs) {
        if (!tab.pinned || tab.closing) continue;
        // Leave SessionStore-restored unloaded pinned tabs dormant until clicked
        if (!tab.linkedPanel || tab.hasAttribute?.("pending") || tab.hasAttribute?.("discarded")) {
          continue;
        }
        const existingApp = this.findAppForTab(tab);
        if (!existingApp) {
          const spec = tab.linkedBrowser?.currentURI?.spec || "";
          if (spec && !spec.startsWith("about:blank") && !spec.startsWith("about:newtab")) {
            const meta = this.extractWebAppMetadata(tab);
            const newApp = {
              id: `app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              title: meta.title,
              url: meta.url,
              icon: meta.icon,
              userContextId: 0,
              urlLockMode: "inherit",
            };
            this.apps.push(newApp);
            this.stampEssentialTabMetadata(tab, newApp);
            this.ensureTabMatchesAppContainer(tab, newApp);
            changed = true;
          }
        }
      }
      if (changed) {
        this.saveAppsToPrefs();
      }
    }

    /**
     * Hibernates a running Essential App non-destructively using Gecko's native
     * `gBrowser.discardBrowser()` (freeing its docShell & content process while
     * keeping session history, back/forward stack, and scroll state), falling back
     * to tab removal only when discarding is unavailable or refused.
     */
    hibernateTabNonDestructively(tab, app) {
      const gBrowser = this.win.gBrowser;
      if (!gBrowser || !tab || tab.closing) return false;

      this._hibernatingTabs.add(tab);
      this._suppressTabUnpinRemove = true;
      let handled = false;
      try {
        // 1. Cleanly detach any active split mirror or split session before discarding
        const spatial = this.win.gMozaikaSpatial;
        const mirror = tab._mozaikaMirrorTab;
        if (spatial?.customSession && Array.isArray(spatial.customSession.tabs)) {
          const sess = spatial.customSession;
          const hadTab = sess.tabs.includes(tab) || (mirror && sess.tabs.includes(mirror));
          if (hadTab) {
            sess.tabs = sess.tabs.filter((t) => t !== tab && t !== mirror);
            if (sess.tabs.length < 2) {
              spatial.cleanupSplitMirrorTabs?.(sess);
              spatial.customSession = null;
              spatial.deactivateCanvasDOM?.();
            } else {
              spatial.normalizeTopologyForCount?.(sess);
              spatial.applySessionLayout?.(sess, { animate: false });
            }
          }
        }
        if (mirror && !mirror.closing && this._origRemoveTab) {
          try {
            this._origRemoveTab(mirror, { animate: false, mozaikaForceRemove: true });
          } catch (_) {}
          delete tab._mozaikaMirrorTab;
        }

        // 2. Gecko discardBrowser refuses the selected tab — switch away first
        const allTabs = Array.from(gBrowser.tabs || []).filter((t) => t && !t.closing);
        if (gBrowser.selectedTab === tab) {
          const spatial = this.win.gMozaikaSpatial;
          let fallback =
            typeof spatial?._pickFallbackTabBeforeUnload === "function"
              ? spatial._pickFallbackTabBeforeUnload(new Set([tab]))
              : null;
          if (!fallback) {
            const isHomeTab = (t) => t?.getAttribute?.("mozaika-home-tab") === "true";
            const isUnloadedTab = (t) =>
              !t ||
              t.linkedPanel === null ||
              t.linkedPanel === "" ||
              t.hasAttribute?.("pending") ||
              t.getAttribute?.("pending") === "true" ||
              t.hasAttribute?.("discarded") ||
              t.getAttribute?.("discarded") === "true" ||
              t.getAttribute?.("mozaika-tab-state") === "dormant";
            fallback =
              allTabs.find(
                (t) =>
                  t !== tab &&
                  !t.pinned &&
                  !isHomeTab(t) &&
                  !t.hasAttribute?.("mozaika-workspace-hidden") &&
                  t.getAttribute?.("mozaika-split-mirror") !== "true" &&
                  !isUnloadedTab(t)
              ) ||
              allTabs.find(
                (t) =>
                  t !== tab &&
                  !t.pinned &&
                  !t.hasAttribute?.("mozaika-workspace-hidden") &&
                  isHomeTab(t)
              );
          }
          if (!fallback) {
            const svc = this.getServices?.() || this.win.Services;
            const activeWsCtx = Number(
              spatial?.isWorkspacesEnabled?.()
                ? spatial?.getActiveWorkspace?.()?.userContextId || 0
                : 0
            );
            const createOpts = {
              inBackground: false,
              mozaikaHomeTab: true,
              triggeringPrincipal:
                svc?.scriptSecurityManager?.getSystemPrincipal?.() || undefined,
              ...(activeWsCtx > 0 ? { userContextId: activeWsCtx } : {}),
            };
            fallback =
              typeof gBrowser.addTrustedTab === "function"
                ? gBrowser.addTrustedTab("about:newtab", createOpts)
                : gBrowser.addTab?.("about:newtab", createOpts);
            if (fallback) {
              if (spatial?.setHomeTabState) {
                spatial.setHomeTabState(fallback, true);
              } else {
                fallback.setAttribute?.("mozaika-home-tab", "true");
              }
            }
          }
          if (fallback && fallback !== tab) {
            gBrowser.selectedTab = fallback;
            if (spatial) {
              spatial._currentActiveTab = fallback;
              spatial.syncHomeButtonActiveState?.();
            }
          }
        }

        // 3. Prefer native non-destructive browser discard over destructive close
        if (!tab.linkedPanel) {
          handled = true;
        } else if (typeof gBrowser.discardBrowser === "function") {
          try {
            const discarded = gBrowser.discardBrowser(tab, {
              forceDiscard: true,
              renderDiscarded: true,
              skipOnClose: true,
            });
            if (discarded || !tab.linkedPanel) {
              tab.setAttribute?.("discarded", "true");
              handled = true;
            }
          } catch (_) {}
        }

        // 4. Fallback for environments/pages where discardBrowser is unavailable or refused
        if (!handled) {
          if (this._origRemoveTab) {
            this._origRemoveTab(tab, { animate: false, mozaikaForceRemove: true });
          } else {
            gBrowser.removeTab?.(tab, { animate: false, mozaikaForceRemove: true });
          }
          handled = true;
        }
      } finally {
        this._suppressTabUnpinRemove = false;
      }

      if (app) {
        this.win.gMozaikaSpatial?.showStatusToast?.(`Hibernated ${app.title} (0 MB Dormant)`);
      }
      return handled;
    }

    /**
     * Intercepts gBrowser.removeTab so closing an Essential App's tab hibernates
     * the app back to its dormant gray icon in the Bento Dock without deleting the pin.
     */
    hookRemoveTabForHibernate() {
      const gBrowser = this.win.gBrowser;
      if (!gBrowser || typeof gBrowser.removeTab !== "function" || gBrowser.removeTab._mozaikaHooked) {
        return;
      }
      const origRemoveTab = gBrowser.removeTab.bind(gBrowser);
      this._origRemoveTab = origRemoveTab;

      const wrappedRemoveTab = (tab, params) => {
        if (params?.mozaikaForceRemove) {
          return origRemoveTab(tab, params);
        }
        const app = this.findAppForTab(tab);
        if (app && this.enabled) {
          const wasAddedByThis = !this._hibernatingTabs.has(tab);
          if (wasAddedByThis) {
            this.hibernateTabNonDestructively(tab, app);
            this.win.setTimeout(() => {
              this.renderEssentialsDock();
              if (this._drawerOpen) this.renderDrawerContent();
            }, 20);
            return;
          }
        }
        return origRemoveTab(tab, params);
      };
      wrappedRemoveTab._mozaikaHooked = true;
      gBrowser.removeTab = wrappedRemoveTab;
    }

    /**
     * Activates an Essential App when clicked in the Bento Dock or App Drawer:
     *  - If dormant (never booted OR discarded via discardBrowser): boots or wakes in place!
     *  - If open in background: switches to the app's tab.
     */
    activateEssentialApp(appId, { openInSplit = false } = {}) {
      const app = this.apps.find((a) => a.id === appId);
      if (!app || !this.win.gBrowser) return null;

      if (openInSplit) {
        return this.openAppInSplitView(app);
      }

      let tab = this.findTabForApp(app);
      if (tab && !tab.closing) {
        tab = this.ensureTabMatchesAppContainer(tab, app, { allowUnloaded: true }) || tab;
      }
      const selectedTab = this.win.gBrowser.selectedTab;

      // Case 1: App is already focused (live, not discarded)
      if (
        tab &&
        tab.linkedPanel &&
        !tab.hasAttribute?.("discarded") &&
        (tab === selectedTab || tab._mozaikaMirrorTab === selectedTab) &&
        !tab.closing
      ) {
        const spatial = this.win.gMozaikaSpatial;
        const splitSess =
          spatial?.getSessionForTab?.(tab) ||
          (tab._mozaikaMirrorTab ? spatial?.getSessionForTab?.(tab._mozaikaMirrorTab) : null);
        if (splitSess && splitSess.tabs?.length >= 2) {
          const target =
            tab._mozaikaMirrorTab && splitSess.tabs.includes(tab._mozaikaMirrorTab)
              ? tab._mozaikaMirrorTab
              : tab;
          spatial.focusTabInSession(splitSess, target, { animate: true, isJuggle: true });
        }
        this.renderEssentialsDock();
        return tab;
      }

      // Case 2: App tab exists in strip (either open in background OR lazy/discarded with history intact)
      if (tab && !tab.closing) {
        const wasDiscarded = !tab.linkedPanel || tab.hasAttribute?.("discarded");
        this._hibernatingTabs.delete(tab);
        const spatial = this.win.gMozaikaSpatial;
        const activeSession = spatial?.getActiveSession?.();
        const mirror = tab._mozaikaMirrorTab;
        const ownedSession =
          (mirror ? spatial?.getSessionForTab?.(mirror) : null) ||
          spatial?.getSessionForTab?.(tab) ||
          null;
        const ensureInsertedForSplit = () => {
          if (wasDiscarded && typeof this.win.gBrowser.insertBrowser === "function" && !tab.linkedPanel) {
            try {
              this.win.gBrowser.insertBrowser(tab);
            } catch (_) {}
          }
        };
        if (activeSession && (activeSession.tabs.includes(tab) || (mirror && activeSession.tabs.includes(mirror)))) {
          const target = (mirror && activeSession.tabs.includes(mirror)) ? mirror : tab;
          spatial.focusTabInSession(activeSession, target, { animate: true });
          ensureInsertedForSplit();
        } else if (ownedSession && ownedSession.tabs?.length >= 2) {
          const target = (mirror && ownedSession.tabs.includes(mirror)) ? mirror : tab;
          spatial.focusTabInSession(ownedSession, target, { animate: true });
          ensureInsertedForSplit();
        } else {
          // Select first so Firefox's native selection pipeline (getRelatedElement -> insertBrowser ->
          // SessionStore foreground restore -> AsyncTabSwitcher) runs in native order.
          this.win.gBrowser.selectedTab = tab;
          if (!tab.linkedPanel && typeof this.win.gBrowser.insertBrowser === "function") {
            try {
              this.win.gBrowser.insertBrowser(tab);
            } catch (_) {}
          }
        }
        this.renderEssentialsDock();
        if (this._drawerOpen) this.renderDrawerContent();
        return tab;
      }

      // Case 3: App is Dormant (no tab yet) — boot it now using its shared global container!
      this._suppressTabUnpinRemove = true;
      try {
        const effectiveCtx = Math.max(0, Number(app.userContextId) || 0);
        const createOpts = {
          triggeringPrincipal:
            this.getServices()?.scriptSecurityManager?.getSystemPrincipal?.() || undefined,
          userContextId: effectiveCtx,
          inBackground: false,
          mozaikaEssential: true,
          mozaikaExplicitContainer: true,
        };
        if (typeof this.win.gBrowser.addTrustedTab === "function") {
          tab = this.win.gBrowser.addTrustedTab(app.url, createOpts);
        } else if (typeof this.win.gBrowser.addTab === "function") {
          tab = this.win.gBrowser.addTab(app.url, createOpts);
        }
        if (tab) {
          this.stampEssentialTabMetadata(tab, app);
          if (effectiveCtx > 0) {
            tab.setAttribute("usercontextid", String(effectiveCtx));
            try {
              tab.userContextId = effectiveCtx;
            } catch (_) {}
          }
          if (typeof this.win.gBrowser.pinTab === "function") {
            this.win.gBrowser.pinTab(tab);
          } else {
            tab.setAttribute("pinned", "true");
            try { tab.pinned = true; } catch (_) {}
          }
          this.win.gBrowser.selectedTab = tab;
        }
      } catch (e) {
        console.warn("[Mozaika Essentials] Failed to boot app tab:", e);
      } finally {
        this._suppressTabUnpinRemove = false;
      }

      this.renderEssentialsDock();
      if (this._drawerOpen) this.renderDrawerContent();
      return tab;
    }

    /**
     * Hibernates (discards/unloads the live browser of) an Essential App so it returns
     * to its 0 MB dormant monochrome state in the Bento Dock while preserving history.
     */
    hibernateEssentialApp(appId) {
      const app = this.apps.find((a) => a.id === appId);
      if (!app || !this.win.gBrowser) return false;
      const tab = this.findTabForApp(app);
      if (!tab || tab.closing) return false;

      const ok = this.hibernateTabNonDestructively(tab, app);
      this.renderEssentialsDock();
      if (this._drawerOpen) this.renderDrawerContent();
      return ok;
    }

    bootEssentialTabInBackground(app) {
      if (!app || !this.win.gBrowser) return null;
      const existing = this.findTabForApp(app);
      if (existing && !existing.closing) {
        if (
          (!existing.linkedPanel || existing.hasAttribute?.("discarded")) &&
          typeof this.win.gBrowser.insertBrowser === "function"
        ) {
          try {
            this.win.gBrowser.insertBrowser(existing);
          } catch (_) {}
        }
        return existing;
      }

      let tab = null;
      this._suppressTabUnpinRemove = true;
      try {
        const effectiveCtx = Math.max(0, Number(app.userContextId) || 0);
        const createOpts = {
          triggeringPrincipal:
            this.getServices()?.scriptSecurityManager?.getSystemPrincipal?.() || undefined,
          userContextId: effectiveCtx,
          inBackground: true,
          mozaikaEssential: true,
          mozaikaExplicitContainer: true,
        };
        if (typeof this.win.gBrowser.addTrustedTab === "function") {
          tab = this.win.gBrowser.addTrustedTab(app.url, createOpts);
        } else if (typeof this.win.gBrowser.addTab === "function") {
          tab = this.win.gBrowser.addTab(app.url, createOpts);
        }
        if (tab) {
          this.stampEssentialTabMetadata(tab, app);
          if (effectiveCtx > 0) {
            tab.setAttribute("usercontextid", String(effectiveCtx));
            try {
              tab.userContextId = effectiveCtx;
            } catch (_) {}
          }
          if (typeof this.win.gBrowser.pinTab === "function") {
            this.win.gBrowser.pinTab(tab);
          } else {
            tab.setAttribute("pinned", "true");
            try { tab.pinned = true; } catch (_) {}
          }
          if (!tab.linkedPanel && typeof this.win.gBrowser.insertBrowser === "function") {
            try {
              this.win.gBrowser.insertBrowser(tab);
            } catch (_) {}
          }
        }
      } catch (e) {
        console.warn("[Mozaika Essentials] Failed to boot app tab in background:", e);
      } finally {
        this._suppressTabUnpinRemove = false;
      }
      return tab;
    }

    openAppInSplitView(app) {
      if (!app || !this.win.gBrowser) return null;
      const spatial = this.win.gMozaikaSpatial;
      const baseTab = this.win.gBrowser.selectedTab;
      let tab = this.findTabForApp(app);
      if (!tab || tab.closing) {
        tab = this.bootEssentialTabInBackground(app) || this.activateEssentialApp(app.id);
      } else if (
        (!tab.linkedPanel || tab.hasAttribute?.("discarded")) &&
        typeof this.win.gBrowser.insertBrowser === "function"
      ) {
        try {
          this.win.gBrowser.insertBrowser(tab);
        } catch (_) {}
      }
      if (tab && spatial && baseTab && baseTab !== tab) {
        spatial._preDragActiveTab = baseTab;
        spatial._previousActiveTab = baseTab;
        spatial.splitWithTab(tab, "auto");
      }
      this.renderEssentialsDock();
      if (this._drawerOpen) this.renderDrawerContent();
      return tab;
    }

    /**
     * Returns Split View membership details for an Essential App so the Bento Dock tile
     * can display a corner split-pane badge, subtle tonal border, and partner tooltip.
     */
    getAppSplitInfo(app) {
      const empty = {
        inSplit: false,
        isFocusedSplit: false,
        isFocusedPane: false,
        isVisiblePartner: false,
        partners: [],
      };
      if (!app) return empty;
      const tab = this.findTabForApp(app);
      if (!tab || tab.closing) return empty;
      const spatial = this.win.gMozaikaSpatial;
      if (!spatial) return empty;
      const mirror = tab._mozaikaMirrorTab || null;
      const sess =
        (mirror ? spatial.getSessionForTab?.(mirror) : null) ||
        spatial.getSessionForTab?.(tab) ||
        null;
      if (!sess || !Array.isArray(sess.tabs) || sess.tabs.length < 2) {
        return empty;
      }
      const activeSess = spatial.getActiveSession?.();
      const isFocusedSplit = Boolean(activeSess && activeSess === sess);
      const focusedTab = activeSess
        ? activeSess.tabs?.[activeSess.focusedIndex] || this.win.gBrowser?.selectedTab
        : null;
      const isFocusedPane = Boolean(
        isFocusedSplit &&
          (focusedTab === tab ||
            (mirror && focusedTab === mirror) ||
            focusedTab?._mozaikaPinnedTab === tab ||
            this.win.gBrowser?.selectedTab === tab)
      );
      const container =
        spatial.getTabPanelContainer?.(tab) ||
        (mirror ? spatial.getTabPanelContainer?.(mirror) : null);
      const isVisiblePane = Boolean(
        isFocusedSplit &&
          (!activeSess.isSplitFullscreen || isFocusedPane) &&
          !container?.hasAttribute?.("mozaika-split-hidden") &&
          !container?.hasAttribute?.("mozaika-split-collapsed")
      );
      const isVisiblePartner = Boolean(isVisiblePane && !isFocusedPane);
      const partners = sess.tabs
        .filter((t) => t && t !== tab && t !== mirror && t._mozaikaPinnedTab !== tab)
        .map((t) => {
          const real = t._mozaikaPinnedTab || t;
          return (real.getAttribute?.("label") || real.label || "Tab").trim();
        })
        .filter(Boolean);
      return {
        inSplit: true,
        isFocusedSplit,
        isFocusedPane,
        isVisiblePartner,
        partners,
      };
    }

    /**
     * Pins a tab (or URL + title) into the Persistent Essential Apps Dock.
     */
    pinTabToEssentials(tab = this.win.gBrowser?.selectedTab) {
      if (!tab) return null;
      const currentUrl = tab.linkedBrowser?.currentURI?.spec || "";
      if (!currentUrl || currentUrl.startsWith("about:") || currentUrl.startsWith("chrome:")) {
        return null;
      }
      const existing = this.findAppForTab(tab);
      if (existing) {
        this.win.gMozaikaSpatial?.showStatusToast?.(`${existing.title} is already in Essentials`);
        return existing;
      }

      const meta = this.extractWebAppMetadata(tab);
      const { maxVis, visibleApps } = this.getDockPartition();
      const hasOpenDockSlot = visibleApps.length < maxVis;
      const newApp = {
        id: `app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: meta.title,
        url: meta.url,
        icon: meta.icon,
        inDock: hasOpenDockSlot,
        userContextId: 0,
        urlLockMode: "inherit",
      };

      this.apps.push(newApp);
      this.saveAppsToPrefs();

      this.stampEssentialTabMetadata(tab, newApp);

      if (!tab.pinned) {
        this._suppressTabUnpinRemove = true;
        try {
          if (typeof this.win.gBrowser?.pinTab === "function") {
            this.win.gBrowser.pinTab(tab);
          } else {
            tab.setAttribute("pinned", "true");
            try { tab.pinned = true; } catch (_) {}
          }
        } catch (_) {}
        this._suppressTabUnpinRemove = false;
      }
      this.ensureTabMatchesAppContainer(tab, newApp);

      this.renderEssentialsDock();
      if (this._drawerOpen) this.renderDrawerContent();
      this.win.gMozaikaPreferences?.checkAllPreferenceTabs?.();
      this.win.gMozaikaSpatial?.showStatusToast?.(
        hasOpenDockSlot
          ? `Pinned ${newApp.title} to Essentials`
          : `Pinned ${newApp.title} to Pins Drawer`
      );
      return newApp;
    }

    addCustomEssentialApp({ title, url, icon, userContextId = 0, urlLockMode = "inherit" }) {
      const normalizedUrl = this.normalizeUrlOrSearch(url);
      const { maxVis, visibleApps } = this.getDockPartition();
      const hasOpenDockSlot = visibleApps.length < maxVis;
      const newApp = {
        id: `app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: String(title || this.getHostnameTitle(normalizedUrl)).trim(),
        url: normalizedUrl,
        icon: String(icon || this.getFallbackFaviconUrl(normalizedUrl)).trim(),
        inDock: hasOpenDockSlot,
        userContextId: Math.max(0, Number(userContextId || 0)),
        ...(Number(userContextId || 0) > 0 ? { explicitContainer: true } : {}),
        urlLockMode: ["inherit", "domain", "strict", "off"].includes(urlLockMode)
          ? urlLockMode
          : "inherit",
      };
      this.apps.push(newApp);
      this.saveAppsToPrefs();
      this.renderEssentialsDock();
      if (this._drawerOpen) this.renderDrawerContent();
      this.win.gMozaikaPreferences?.checkAllPreferenceTabs?.();
      this.win.gMozaikaSpatial?.showStatusToast?.(
        hasOpenDockSlot
          ? `Added ${newApp.title} to Essentials`
          : `Added ${newApp.title} to Pins Drawer`
      );
      return newApp;
    }

    updateEssentialApp(appId, updates = {}) {
      const idx = this.apps.findIndex((a) => a.id === appId);
      if (idx === -1) return null;
      const app = this.apps[idx];
      if (updates.title !== undefined && String(updates.title).trim()) {
        app.title = String(updates.title).trim();
      }
      if (updates.url !== undefined && String(updates.url).trim()) {
        app.url = this.normalizeUrlOrSearch(updates.url);
      }
      if (updates.icon !== undefined) {
        const ic = String(updates.icon).trim();
        app.icon = ic || this.getFallbackFaviconUrl(app.url);
      }
      if (updates.userContextId !== undefined) {
        app.userContextId = Math.max(0, Number(updates.userContextId || 0));
        if (app.userContextId > 0) {
          app.explicitContainer = true;
        } else {
          delete app.explicitContainer;
        }
      }
      if (
        updates.urlLockMode !== undefined &&
        ["inherit", "domain", "strict", "off"].includes(updates.urlLockMode)
      ) {
        app.urlLockMode = updates.urlLockMode;
      }

      const tab = this.findTabForApp(app);
      if (tab) {
        tab.setAttribute("mozaika-locked-url", app.url);
        if (updates.userContextId !== undefined) {
          this.ensureTabMatchesAppContainer(tab, app);
        }
      }

      this.saveAppsToPrefs();
      this.renderEssentialsDock();
      if (this._drawerOpen) this.renderDrawerContent();
      return app;
    }

    unpinEssentialApp(appId) {
      const idx = this.apps.findIndex((a) => a.id === appId);
      if (idx === -1) return false;
      const [removed] = this.apps.splice(idx, 1);
      this.saveAppsToPrefs();

      const tab = this.findTabForApp(removed);
      if (tab) {
        this.clearEssentialTabMetadata(tab);
        this._suppressTabUnpinRemove = true;
        try {
          if (typeof this.win.gBrowser?.unpinTab === "function") {
            this.win.gBrowser.unpinTab(tab);
          } else {
            tab.removeAttribute?.("pinned");
            try { tab.pinned = false; } catch (_) {}
          }
        } catch (_) {}
        this._suppressTabUnpinRemove = false;
      }

      this.renderEssentialsDock();
      if (this._drawerOpen) this.renderDrawerContent();
      this.win.gMozaikaPreferences?.checkAllPreferenceTabs?.();
      this.win.gMozaikaSpatial?.showStatusToast?.(`Unpinned ${removed.title} from Essentials`);
      return true;
    }

    getDockPartition() {
      const maxVis = this.maxVisible;
      const visibleApps = [];
      const overflowApps = [];
      for (const app of this.apps) {
        if (app.inDock !== false && visibleApps.length < maxVis) {
          visibleApps.push(app);
        } else {
          overflowApps.push(app);
        }
      }
      return { maxVis, visibleApps, overflowApps };
    }

    isAppVisibleInDock(appOrId) {
      const id = typeof appOrId === "string" ? appOrId : appOrId?.id;
      if (!id) return false;
      return this.getDockPartition().visibleApps.some((a) => a.id === id);
    }

    setAppInDock(appId, shouldShow, { targetAppId = null, silent = false } = {}) {
      const app = this.apps.find((a) => a.id === appId);
      if (!app) return false;
      const wantDock = Boolean(shouldShow);
      const { maxVis, visibleApps } = this.getDockPartition();
      const wasVisible = visibleApps.some((a) => a.id === appId);

      if (!wantDock) {
        if (!wasVisible && app.inDock === false) return false;
        app.inDock = false;
        this.saveAppsToPrefs();
        this.renderEssentialsDock();
        if (this._drawerOpen) this.renderDrawerContent();
        this.win.gMozaikaPreferences?.checkAllPreferenceTabs?.();
        if (!silent) {
          this.win.gMozaikaSpatial?.showStatusToast?.(`Removed ${app.title} from Grid`);
        }
        return true;
      }

      if (wasVisible) {
        if (targetAppId && targetAppId !== appId) {
          return this.reorderEssentialApp(appId, targetAppId);
        }
        return false;
      }

      app.inDock = true;
      let evictedApp = null;
      const currentlyDocked = this.apps.filter((a) => a.id !== appId && a.inDock !== false);
      if (currentlyDocked.length >= maxVis) {
        evictedApp =
          visibleApps[visibleApps.length - 1] ||
          currentlyDocked[currentlyDocked.length - 1] ||
          null;
        if (evictedApp && evictedApp.id !== appId) {
          evictedApp.inDock = false;
        }
      }

      const fromIdx = this.apps.findIndex((a) => a.id === appId);
      if (fromIdx !== -1) this.apps.splice(fromIdx, 1);

      if (targetAppId && targetAppId !== appId) {
        const toIdx = this.apps.findIndex((a) => a.id === targetAppId);
        if (toIdx !== -1) this.apps.splice(toIdx, 0, app);
        else this.apps.push(app);
      } else {
        const remainingVisibleIds = new Set(
          visibleApps.filter((a) => a.id !== evictedApp?.id).map((a) => a.id)
        );
        let insertAt = 0;
        for (let i = 0; i < this.apps.length; i++) {
          if (remainingVisibleIds.has(this.apps[i].id)) insertAt = i + 1;
        }
        this.apps.splice(insertAt, 0, app);
      }

      this.saveAppsToPrefs();
      this.renderEssentialsDock();
      if (this._drawerOpen) this.renderDrawerContent();
      this.win.gMozaikaPreferences?.checkAllPreferenceTabs?.();
      if (!silent) {
        const msg = evictedApp
          ? `Showing ${app.title} on Grid (moved ${evictedApp.title} to Drawer)`
          : `Showing ${app.title} on Grid`;
        this.win.gMozaikaSpatial?.showStatusToast?.(msg);
      }
      return true;
    }

    reorderEssentialApp(draggedId, targetId) {
      if (!draggedId || !targetId || draggedId === targetId) return false;
      if (!this.isAppVisibleInDock(draggedId) && this.isAppVisibleInDock(targetId)) {
        return this.setAppInDock(draggedId, true, { targetAppId: targetId });
      }
      const fromIdx = this.apps.findIndex((a) => a.id === draggedId);
      const toIdx = this.apps.findIndex((a) => a.id === targetId);
      if (fromIdx === -1 || toIdx === -1) return false;
      const [moved] = this.apps.splice(fromIdx, 1);
      this.apps.splice(toIdx, 0, moved);
      this.saveAppsToPrefs();
      this.renderEssentialsDock();
      if (this._drawerOpen) this.renderDrawerContent();
      this.win.gMozaikaPreferences?.checkAllPreferenceTabs?.();
      return true;
    }

    /* ========================================================================
       3. Connected Material You Bento Grid (#mozaika-essentials-dock)
       ======================================================================== */

    /**
     * Computes the exact CSS border-radius string (e.g. "14px 4px 4px 4px")
     * for tile `index` inside a connected Bento Grid of `totalTiles` across `cols` columns.
     * If `hasConnectedFooter` is true (e.g. the overflow "+N more apps" pill is attached below),
     * the bottom row of tiles uses `4px` bottom corners so the footer pill completes the `14px` bottom!
     */
    computeConnectedTileRadii(index, totalTiles, cols, hasConnectedFooter = false) {
      const OUTER = "14px";
      const INNER = "4px";
      const safeCols = Math.max(1, cols || 4);
      const totalRows = Math.ceil(totalTiles / safeCols);
      const row = Math.floor(index / safeCols);
      const col = index % safeCols;
      const isFirstRow = row === 0;
      const isLastRow = row === totalRows - 1;
      const isFirstCol = col === 0;
      const isLastInRow = col === safeCols - 1 || index === totalTiles - 1;

      const tl = isFirstRow && isFirstCol ? OUTER : INNER;
      const tr = isFirstRow && isLastInRow ? OUTER : INNER;
      const bl = !hasConnectedFooter && isLastRow && isFirstCol ? OUTER : INNER;
      const br = !hasConnectedFooter && isLastRow && isLastInRow ? OUTER : INNER;

      return `${tl} ${tr} ${br} ${bl}`;
    }

    ensureEssentialsDockDOM() {
      const isHoriz =
        this.doc.documentElement?.getAttribute?.("mozaika-tabbar-axis") === "horizontal" ||
        this.win?.gMozaikaSpatial?.isVerticalTabsEnabled?.() === false;
      let dock = this.doc.getElementById("mozaika-essentials-dock");
      const targetHost = isHoriz
        ? this.doc.getElementById("TabsToolbar-customization-target") ||
          this.doc.getElementById("TabsToolbar")
        : this.doc.getElementById("vertical-tabs") ||
          this.doc.getElementById("tabbrowser-tabs")?.parentElement ||
          this.doc.getElementById("sidebar-main") ||
          this.doc.getElementById("sidebar-container");
      if (!targetHost) return null;

      if (!dock) {
        dock = this.createHTML("div");
        dock.id = "mozaika-essentials-dock";
        dock.className = "mozaika-essentials-dock";
      }
      dock.setAttribute("data-axis", isHoriz ? "horizontal" : "vertical");

      const horizHome = isHoriz ? this.doc.getElementById("mozaika-horiz-home-btn") : null;
      const horizNav = isHoriz ? this.doc.getElementById("mozaika-horiz-nav-controls") : null;
      const refNode =
        (horizHome && horizHome.parentElement === targetHost ? horizHome : null) ||
        this.doc.getElementById("tabbrowser-tabs") ||
        (horizNav && horizNav.parentElement === targetHost ? horizNav.nextSibling : targetHost.firstChild);
      const inExpectedSlot =
        dock.parentElement === targetHost &&
        (!refNode || refNode.parentElement !== targetHost || dock.nextSibling === refNode);
      if (!inExpectedSlot) {
        if (refNode && refNode.parentElement === targetHost) {
          targetHost.insertBefore(dock, refNode);
        } else if (isHoriz && horizNav && horizNav.parentElement === targetHost) {
          targetHost.insertBefore(dock, horizNav.nextSibling || null);
        } else if (isHoriz && targetHost.firstChild) {
          targetHost.insertBefore(dock, targetHost.firstChild);
        } else {
          targetHost.appendChild(dock);
        }
      }
      if (isHoriz) {
        this.win?.gMozaikaSpatial?.ensureHorizontalNavControls?.();
      }

      if (!dock._mozaikaDockDropBound) {
        dock._mozaikaDockDropBound = true;
        const getDraggedId = (e) => {
          try {
            const dtId = e?.dataTransfer?.getData?.("text/x-mozaika-essential-app");
            if (dtId) return dtId;
          } catch (_) {}
          return this._draggedAppId || this.win.gMozaikaSpatial?._draggedEssentialAppId || null;
        };
        const isEssentialDrag = (e) => {
          if (this._draggedAppId || this.win.gMozaikaSpatial?._draggedEssentialAppId) return true;
          try {
            const types = e?.dataTransfer?.types ? Array.from(e.dataTransfer.types) : [];
            return types.includes("text/x-mozaika-essential-app");
          } catch (_) {
            return false;
          }
        };

        dock.addEventListener("dragover", (e) => {
          if (!isEssentialDrag(e)) return;
          e.preventDefault();
          try {
            if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
          } catch (_) {}
          dock.setAttribute("data-dock-drop-active", "true");
        });

        dock.addEventListener("dragleave", (e) => {
          const rel = e.relatedTarget;
          if (!rel || !dock.contains?.(rel)) {
            dock.removeAttribute("data-dock-drop-active");
          }
        });

        dock.addEventListener("drop", (e) => {
          const fromId = getDraggedId(e);
          dock.removeAttribute("data-dock-drop-active");
          if (!fromId) return;
          e.preventDefault();
          e.stopPropagation();
          this._draggedAppId = null;
          this.setAppInDock(fromId, true);
          this.win.gMozaikaSpatial?.endEssentialTileDrag?.();
        });
      }

      return dock;
    }

    isEmojiIcon(iconStr) {
      const s = String(iconStr || "").trim();
      if (!s) return false;
      return (
        !s.startsWith("http://") &&
        !s.startsWith("https://") &&
        !s.startsWith("chrome://") &&
        !s.startsWith("resource://") &&
        !s.startsWith("data:") &&
        s.length <= 6
      );
    }

    renderEssentialsDock() {
      const dock = this.ensureEssentialsDockDOM();
      if (!dock) return;

      this.syncRootAttributes();

      if (!this.enabled) {
        dock.hidden = true;
        dock.setAttribute("hidden", "true");
        return;
      }

      dock.hidden = false;
      dock.removeAttribute("hidden");

      const cols = this.columns;
      const { maxVis, visibleApps, overflowApps } = this.getDockPartition();
      const openedOverflowApps = overflowApps.filter((app) => this.getAppState(app) !== "dormant");
      const overflowCount = overflowApps.length;
      const hasFooterBar = true; // Always show connected bottom bar (Pins Drawer / + Pin App)

      dock.setAttribute("data-cols", String(cols));
      dock.setAttribute("data-size", this.tileSize);
      dock.setAttribute("data-show-labels", this.showLabels ? "true" : "false");
      dock.setAttribute("data-dormant", this.dormantStyle);
      dock.setAttribute("data-overflow-count", String(overflowCount));
      dock.setAttribute("data-overflow-open-count", String(openedOverflowApps.length));

      const SPLIT_BADGE_SVG = `<span class="mozaika-essential-split-badge" aria-hidden="true"><svg viewBox="0 0 14 14" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"><rect x="1.5" y="2.25" width="11" height="9.5" rx="2"/><line x1="7" y1="2.25" x2="7" y2="11.75"/></svg></span>`;
      const renderAudioBadge = (app, audioState) => {
        if (audioState !== "playing" && audioState !== "muted") return "";
        const svg =
          audioState === "muted"
            ? `<svg viewBox="0 0 16 16" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6.2h2.6l3.4-3v9.6l-3.4-3H2.5z"/><line x1="11" y1="5.5" x2="14.5" y2="10.5"/><line x1="14.5" y1="5.5" x2="11" y2="10.5"/></svg>`
            : `<svg viewBox="0 0 16 16" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6.2h2.6l3.4-3v9.6l-3.4-3H2.5z"/><path d="M11 5.6a3.4 3.4 0 0 1 0 4.8"/><path d="M12.9 3.8a5.8 5.8 0 0 1 0 8.4"/></svg>`;
        const tip = audioState === "muted" ? `Unmute ${app.title}` : `Mute ${app.title}`;
        return `<span role="button" tabindex="-1" class="mozaika-rail-audio-badge" data-audio="${audioState}" data-audio-app-id="${this.escapeHTML(app.id)}" title="${this.escapeHTML(tip)}">${svg}</span>`;
      };

      const permanentTilesHTML = visibleApps
        .map((app, idx) => {
          const state = this.getAppState(app);
          const audioState = state !== "dormant" ? this.getAppAudioState(app) : "none";
          const splitInfo = this.getAppSplitInfo(app);
          const drifted = state !== "dormant" && this.isAppDrifted(app);
          const radius = this.computeConnectedTileRadii(
            idx,
            visibleApps.length,
            cols,
            hasFooterBar || openedOverflowApps.length > 0
          );
          const isEmoji = this.isEmojiIcon(app.icon);
          const effectiveLock =
            app.urlLockMode === "inherit" ? this.urlLockMode : app.urlLockMode;
          const isLocked = effectiveLock !== "off";
          const partnerText = splitInfo.partners.length
            ? ` with ${splitInfo.partners.slice(0, 2).join(", ")}`
            : "";
          const stateLabel = splitInfo.inSplit
            ? `In Split View${partnerText} · Click to Focus Split`
            : state === "dormant"
              ? "Dormant · Click to Open · Drag onto page to Split"
              : "Active · Drag onto page to Split";

          return `
            <button type="button"
                    class="mozaika-essential-tile"
                    data-app-id="${this.escapeHTML(app.id)}"
                    data-state="${state}"
                    data-in-split="${splitInfo.inSplit ? "true" : "false"}"
                    data-split-active="${splitInfo.isFocusedSplit ? "true" : "false"}"
                    data-split-focused="${splitInfo.isFocusedPane ? "true" : "false"}"
                    data-split-partner="${splitInfo.isVisiblePartner ? "true" : "false"}"
                    data-drifted="${drifted ? "true" : "false"}"
                    data-locked="${isLocked ? "true" : "false"}"
                    draggable="true"
                    style="border-radius: ${radius};"
                    title="${this.escapeHTML(app.title)} (${this.escapeHTML(stateLabel)}) — Right-click for Quick Menu">
              ${splitInfo.inSplit ? SPLIT_BADGE_SVG : ""}
              <span class="mozaika-essential-icon-wrap">
                ${
                  isEmoji
                    ? `<span class="mozaika-essential-emoji">${this.escapeHTML(app.icon)}</span>`
                    : `<img class="mozaika-essential-icon" src="${this.escapeHTML(app.icon)}" alt="" />`
                }
              </span>
              <span class="mozaika-essential-label">${this.escapeHTML(app.title)}</span>
              ${
                state !== "dormant"
                  ? `<span role="button" tabindex="-1" class="mozaika-rail-tile-close" data-close-app-id="${this.escapeHTML(app.id)}" title="Close / Hibernate ${this.escapeHTML(app.title)}">✕</span>`
                  : ""
              }
              ${renderAudioBadge(app, audioState)}
            </button>
          `;
        })
        .join("");

      const overflowOpenTilesHTML = openedOverflowApps
        .map((app) => {
          const state = this.getAppState(app);
          const audioState = state !== "dormant" ? this.getAppAudioState(app) : "none";
          const splitInfo = this.getAppSplitInfo(app);
          const drifted = state !== "dormant" && this.isAppDrifted(app);
          const isEmoji = this.isEmojiIcon(app.icon);
          const effectiveLock =
            app.urlLockMode === "inherit" ? this.urlLockMode : app.urlLockMode;
          const isLocked = effectiveLock !== "off";
          const partnerText = splitInfo.partners.length
            ? ` with ${splitInfo.partners.slice(0, 2).join(", ")}`
            : "";
          const tileTitle = splitInfo.inSplit
            ? `${app.title} (In Split View${partnerText}) — Click to Focus Split · Click ✕ to Close`
            : `${app.title} (Opened from Pins Drawer) — Click to Focus · Click ✕ to Close`;

          return `
            <div role="button"
                 tabindex="0"
                 class="mozaika-essential-tile mozaika-essential-overflow-open-tile"
                 data-app-id="${this.escapeHTML(app.id)}"
                 data-state="${state}"
                 data-in-split="${splitInfo.inSplit ? "true" : "false"}"
                 data-split-active="${splitInfo.isFocusedSplit ? "true" : "false"}"
                 data-split-focused="${splitInfo.isFocusedPane ? "true" : "false"}"
                 data-split-partner="${splitInfo.isVisiblePartner ? "true" : "false"}"
                 data-drifted="${drifted ? "true" : "false"}"
                 data-locked="${isLocked ? "true" : "false"}"
                 data-overflow-open="true"
                 draggable="true"
                 style="border-radius: 4px;"
                 title="${this.escapeHTML(tileTitle)}">
              <span class="mozaika-essential-icon-wrap">
                ${
                  isEmoji
                    ? `<span class="mozaika-essential-emoji">${this.escapeHTML(app.icon)}</span>`
                    : `<img class="mozaika-essential-icon" src="${this.escapeHTML(app.icon)}" alt="" />`
                }
              </span>
              <span class="mozaika-essential-overflow-title">${this.escapeHTML(app.title)}</span>
              ${splitInfo.inSplit ? SPLIT_BADGE_SVG : ""}
              <button type="button"
                      class="mozaika-essential-overflow-close"
                      data-close-app-id="${this.escapeHTML(app.id)}"
                      title="Close ${this.escapeHTML(app.title)}">✕</button>
              ${renderAudioBadge(app, audioState)}
            </div>
          `;
        })
        .join("");

      const tilesHTML = permanentTilesHTML + overflowOpenTilesHTML;
      const drawerLabel = "Pins Drawer";

      const nextDockHTML = `
        <div class="mozaika-essentials-bento-grid" style="--mozaika-essentials-cols: ${cols};">
          ${tilesHTML}
        </div>
        <div class="mozaika-essentials-footer-row ${visibleApps.length === 0 && openedOverflowApps.length === 0 ? "only-row" : ""}">
          <button type="button"
                  id="mozaika-essentials-more-btn"
                  class="mozaika-essentials-footer-seg mozaika-essentials-drawer-trigger ${this._drawerOpen ? "active" : ""}"
                  title="Open Pins Drawer (Ctrl+Space)">
            <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true">
              <rect x="2" y="2" width="3.2" height="3.2" rx="0.8"/>
              <rect x="6.4" y="2" width="3.2" height="3.2" rx="0.8"/>
              <rect x="10.8" y="2" width="3.2" height="3.2" rx="0.8"/>
              <rect x="2" y="6.4" width="3.2" height="3.2" rx="0.8"/>
              <rect x="6.4" y="6.4" width="3.2" height="3.2" rx="0.8"/>
              <rect x="10.8" y="6.4" width="3.2" height="3.2" rx="0.8"/>
              <rect x="2" y="10.8" width="3.2" height="3.2" rx="0.8"/>
              <rect x="6.4" y="10.8" width="3.2" height="3.2" rx="0.8"/>
              <rect x="10.8" y="10.8" width="3.2" height="3.2" rx="0.8"/>
            </svg>
            <span class="mozaika-essentials-drawer-label">${this.escapeHTML(drawerLabel)}</span>
          </button>
          <button type="button"
                  id="mozaika-essentials-pin-current-btn"
                  class="mozaika-essentials-footer-seg mozaika-essentials-pin-btn"
                  title="Pin Current Tab as Essential App">
            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
              <line x1="8" y1="3.5" x2="8" y2="12.5"/>
              <line x1="3.5" y1="8" x2="12.5" y2="8"/>
            </svg>
          </button>
        </div>
        `;

      const spatial = this.win?.gMozaikaSpatial;
      const dockHtmlChanged = dock._mozaikaLastDockHTML !== nextDockHTML;
      if (dockHtmlChanged) {
        let prevHoverAppId = null;
        let prevHoverX = "";
        let prevHoverY = "";
        const prevHoverEl = spatial?._hoverGlowEl || null;
        if (prevHoverEl && (dock.contains?.(prevHoverEl) || prevHoverEl.parentElement === dock || prevHoverEl.parentElement?.parentElement === dock)) {
          prevHoverAppId = prevHoverEl.getAttribute?.("data-app-id") || null;
          prevHoverX = prevHoverEl.style?.getPropertyValue?.("--mozaika-hover-x") || "";
          prevHoverY = prevHoverEl.style?.getPropertyValue?.("--mozaika-hover-y") || "";
        }
        dock._mozaikaLastDockHTML = nextDockHTML;
        this.setHTML(dock, nextDockHTML);
        this.bindDockTileEvents(dock);
        spatial?.ensureGlowHoverHost?.(dock);
        if (prevHoverAppId) {
          const newTile = Array.from(dock.querySelectorAll?.(".mozaika-essential-tile") || []).find(
            (t) => t.getAttribute?.("data-app-id") === prevHoverAppId
          );
          if (newTile && newTile.matches?.(":hover")) {
            spatial._hoverGlowEl = newTile;
            spatial._hoverGlowSurfaceEl = newTile;
            spatial._hoverGlowRect = null;
            if (prevHoverX) newTile.style?.setProperty?.("--mozaika-hover-x", prevHoverX);
            if (prevHoverY) newTile.style?.setProperty?.("--mozaika-hover-y", prevHoverY);
            newTile.setAttribute?.("mozaika-hover-glow", "true");
            spatial._syncTabHoverGlowColor?.(newTile);
          } else {
            spatial?._clearTabHoverSpotlight?.();
          }
        }
      } else {
        spatial?.ensureGlowHoverHost?.(dock);
      }

      // Lock Collapsed Icon Rail dock height to match the expanded Bento dock height
      // so expanding/retracting the rail produces 0px vertical shift for folders & tabs below.
      let gridRows = 0;
      let colCursor = 0;
      const placeSpan = (span) => {
        if (gridRows === 0) gridRows = 1;
        if (colCursor + span > cols) {
          gridRows += 1;
          colCursor = span;
        } else {
          colCursor += span;
        }
      };
      for (let i = 0; i < visibleApps.length; i++) placeSpan(1);
      for (let i = 0; i < openedOverflowApps.length; i++) placeSpan(Math.min(2, cols));
      const baseRowH = this.tileSize === "compact" ? 36 : this.tileSize === "large" ? 56 : 44;
      const isVerticalRail = Boolean(
        spatial?.isVerticalTabsEnabled?.() && spatial?.sidebarCollapsedRail && !spatial?.compactSidebar
      );
      const railScale = isVerticalRail ? Number(spatial?.getRailScaleFactor?.() || 1) : 1;
      const rowH = Math.max(28, Math.round(baseRowH * railScale));
      const footerH = Math.max(20, Math.round(26 * railScale));
      const gridH = gridRows > 0 ? gridRows * rowH + Math.max(0, gridRows - 1) * 2 : 0;
      const lockedRailH = gridRows > 0 ? gridH + 2 + footerH : footerH;
      dock.style?.setProperty?.("--mozaika-dock-rail-height", `${lockedRailH}px`);
      dock.style?.setProperty?.("--mozaika-dock-row-height", `${rowH}px`);

      // Tag visible non-dormant / split tiles for connected vertical Bento corners in Collapsed Icon Rail mode
      if (dockHtmlChanged) {
        const railVisibleTiles = Array.from(dock.querySelectorAll?.(".mozaika-essential-tile") || []).filter((t) => {
          const st = t.getAttribute?.("data-state") || "dormant";
          const inSplit = t.getAttribute?.("data-in-split") === "true";
          return st !== "dormant" || inSplit;
        });
        dock.setAttribute?.("data-rail-has-active", railVisibleTiles.length > 0 ? "true" : "false");
        railVisibleTiles.forEach((t, i) => {
          const pos =
            railVisibleTiles.length === 1
              ? "single"
              : i === 0
                ? "first"
                : i === railVisibleTiles.length - 1
                  ? "last"
                  : "middle";
          t.setAttribute?.("data-rail-pos", pos);
        });
      }

      spatial?.syncActiveTabGlowColor?.();
      spatial?.scheduleActiveTabGlowPosition?.();
    }

    bindDockTileEvents(containerEl) {
      const tiles = containerEl.querySelectorAll(".mozaika-essential-tile");
      tiles.forEach((tile) => {
        const appId = tile.getAttribute("data-app-id");
        if (!appId) return;

        // Fallback icon if remote URL fails to load
        const img = tile.querySelector("img.mozaika-essential-icon");
        if (img) {
          img.addEventListener("error", () => {
            if (img.src !== FALLBACK_APP_ICON_DATA_URI) {
              img.src = FALLBACK_APP_ICON_DATA_URI;
            }
          });
        }

        // Left-click: Boot / Activate / Reset to Home; Ctrl+Click or Shift+Click: Open in Split View
        tile.addEventListener("click", (e) => {
          if (
            typeof e.target?.closest === "function" &&
            (e.target.closest(".mozaika-pin-card-actions") ||
              e.target.closest(".mozaika-essential-overflow-close") ||
              e.target.closest(".mozaika-rail-tile-close") ||
              e.target.closest(".mozaika-rail-audio-badge"))
          ) {
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          this.win.gMozaikaSpatial?.hideRailAppPreview?.({ immediate: true });
          this.activateEssentialApp(appId, { openInSplit: Boolean(e.ctrlKey || e.shiftKey) });
        });

        const audioBadge = tile.querySelector(".mozaika-rail-audio-badge");
        audioBadge?.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const app = this.apps.find((a) => a.id === appId);
          const liveTab = app ? this.findTabForApp(app) : null;
          if (liveTab && !liveTab.closing) {
            try {
              liveTab.toggleMuteAudio?.();
            } catch (_) {}
            this.renderEssentialsDock();
          }
        });

        const closeBtn =
          tile.querySelector(".mozaika-essential-overflow-close") ||
          tile.querySelector(".mozaika-rail-tile-close");
        closeBtn?.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.win.gMozaikaSpatial?.hideRailAppPreview?.({ immediate: true });
          const closeId = closeBtn.getAttribute("data-close-app-id") || appId;
          this.hibernateEssentialApp(closeId);
        });

        // Static Icon Rail live preview + speculative compositor warmup on hover for loaded tiles
        if (containerEl?.id === "mozaika-essentials-dock") {
          tile.addEventListener("mouseenter", () => {
            const spatial = this.win.gMozaikaSpatial;
            const app = this.apps.find((a) => a.id === appId);
            if (app) {
              const liveTab = this.findTabForApp(app);
              const isUnloaded = Boolean(
                !liveTab ||
                  !liveTab.linkedPanel ||
                  liveTab.hasAttribute?.("pending") ||
                  liveTab.getAttribute?.("discarded") === "true" ||
                  spatial?.isTabUnloaded?.(liveTab)
              );
              const inActiveVisibleSplit = Boolean(
                liveTab?.linkedBrowser &&
                  spatial?.getVisibleSplitBrowsers?.()?.includes?.(liveTab.linkedBrowser)
              );
              if (!isUnloaded && !inActiveVisibleSplit && liveTab !== this.win.gBrowser?.selectedTab) {
                try {
                  this.win.gBrowser?.warmupTab?.(liveTab);
                } catch (_) {}
              }
            }
            if (!spatial?.isAnyAxisStaticRail?.()) return;
            if (app) spatial.showRailAppPreview?.(app, tile);
          });
          tile.addEventListener("mouseleave", () => {
            this.win.gMozaikaSpatial?.hideRailAppPreview?.();
          });
          tile.addEventListener("mousedown", () => {
            this.win.gMozaikaSpatial?.hideRailAppPreview?.({ immediate: true });
          });
        }

        // Middle-click: Hibernate App (unload tab back to dormant gray without unpinning!)
        tile.addEventListener("auxclick", (e) => {
          if (e.button === 1) {
            e.preventDefault();
            e.stopPropagation();
            this.hibernateEssentialApp(appId);
          }
        });

        // Right-click: Fast Essential Context Menu (or Full Editor if configured in Settings)
        tile.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.win.gMozaikaSpatial?.hideRailAppPreview?.({ immediate: true });
          if (this.rightClickMode === "editor") {
            this.openEditorPopover(appId, tile);
          } else {
            this.openContextMenu(appId, e, tile);
          }
        });

        // Drag & Drop Reordering inside Bento Dock + Drag from Drawer into Dock + Drag onto Webpage to Split View!
        tile.addEventListener("dragstart", (e) => {
          e.stopPropagation();
          this._draggedAppId = appId;
          tile.classList.add("dragging");
          try {
            e.dataTransfer?.setData?.("text/x-mozaika-essential-app", appId);
            if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
          } catch (_) {}
          this.win.gMozaikaSpatial?.beginEssentialTileDrag?.(appId, e);
        });

        tile.addEventListener("dragend", () => {
          this._draggedAppId = null;
          tile.classList.remove("dragging");
          this.doc.getElementById("mozaika-essentials-dock")?.removeAttribute?.("data-dock-drop-active");
          this.win.gMozaikaSpatial?.endEssentialTileDrag?.();
        });

        const isDockContainer = containerEl?.id === "mozaika-essentials-dock";
        const isOverflowOpenTile = tile.hasAttribute?.("data-overflow-open");
        tile.addEventListener("dragover", (e) => {
          if (!isDockContainer) return;
          const draggedId =
            this._draggedAppId || this.win.gMozaikaSpatial?._draggedEssentialAppId || null;
          if (!draggedId || draggedId === appId) return;
          e.preventDefault();
          e.stopPropagation();
          tile.classList.add("drag-over");
        });

        tile.addEventListener("dragleave", () => {
          tile.classList.remove("drag-over");
        });

        tile.addEventListener("drop", (e) => {
          if (!isDockContainer) return;
          let fromId = this._draggedAppId || this.win.gMozaikaSpatial?._draggedEssentialAppId || null;
          try {
            fromId = e.dataTransfer?.getData?.("text/x-mozaika-essential-app") || fromId;
          } catch (_) {}
          tile.classList.remove("drag-over");
          this.doc.getElementById("mozaika-essentials-dock")?.removeAttribute?.("data-dock-drop-active");
          if (!fromId) return;
          e.preventDefault();
          e.stopPropagation();
          this._draggedAppId = null;
          if (isOverflowOpenTile) {
            this.setAppInDock(fromId, true);
          } else {
            this.setAppInDock(fromId, true, { targetAppId: appId });
          }
          this.win.gMozaikaSpatial?.endEssentialTileDrag?.();
        });
      });

      const moreBtn = containerEl.querySelector("#mozaika-essentials-more-btn");
      moreBtn?.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.toggleDrawerPopover();
      });

      const pinBtn = containerEl.querySelector("#mozaika-essentials-pin-current-btn");
      pinBtn?.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.pinTabToEssentials(this.win.gBrowser?.selectedTab);
      });
    }

    /* ========================================================================
       4. Floating Material You App Drawer Popover (#mozaika-essentials-drawer-popover)
       ======================================================================== */

    lockCompactSidebarOpen(isOpen) {
      const root = this.doc.documentElement;
      const spatial = this.win.gMozaikaSpatial;
      spatial?.syncHorizontalPopupLock?.();
      const isStaticRail = Boolean(spatial?.isStaticSidebarRail?.());
      if (isOpen) {
        if (root && !isStaticRail) root.setAttribute("mozaika-sidebar-popup-open", "true");
        if (spatial?.compactSidebar) spatial.setSidebarHovered(true);
        if (spatial?.sidebarCollapsedRail && !isStaticRail) {
          spatial.setSidebarRailExpanded?.(true, { immediate: true });
        }
      } else {
        if (!this._drawerOpen && !this._editorOpen && !this._contextMenuOpen) {
          if (spatial) spatial._sidebarPopupLockUntil = 0;
          if (!spatial?.isAnySidebarPopupOpen?.()) {
            root?.removeAttribute("mozaika-sidebar-popup-open");
            if (spatial?.compactSidebar && !spatial._sidebarHoveredByMouse) {
              spatial.setSidebarHovered(false);
            }
            if (spatial?.sidebarCollapsedRail && !isStaticRail && !spatial._sidebarHoveredByMouse) {
              spatial.setSidebarRailExpanded?.(false);
            }
          }
        }
      }
    }

    ensureDrawerPopoverDOM() {
      let pop = this.doc.getElementById("mozaika-essentials-drawer-popover");
      if (pop) return pop;

      const host = this.doc.getElementById("main-window") || this.doc.documentElement;
      pop = this.createHTML("div");
      pop.id = "mozaika-essentials-drawer-popover";
      pop.className = "mozaika-essentials-floating-popover";
      pop.setAttribute("tabindex", "-1");
      pop.hidden = true;
      pop.setAttribute("hidden", "true");
      host.appendChild(pop);
      return pop;
    }

    openDrawerPopover({ fromKeyboard = false } = {}) {
      this.closeContextMenu();
      this.closeEditorPopover();
      this.win.gMozaikaSpatial?.closeFolderContextMenu?.();
      this.win.gMozaikaSpatial?.closeFolderEditorPopover?.();
      this.win.gMozaikaSpatial?.closeRailFolderPopover?.();
      this.win.gMozaikaSpatial?.closeRailSpacesPopover?.();
      this.win.gMozaikaMedia?.closeRailMediaPopover?.(this.win, { force: true });
      this.win.gMozaikaSpatial?.hideRailAppPreview?.({ immediate: true });
      if (this.win.SidebarController?.isOpen && this.win.SidebarController?.currentID === "viewCustomizeSidebar") {
        this.win.SidebarController.hide();
      }
      const pop = this.ensureDrawerPopoverDOM();
      if (!pop) return;

      this.win.gMozaikaSpatial?.updateSidebarLiveWidthCSS?.();
      const moreBtn = this.doc.getElementById("mozaika-essentials-more-btn");
      const dockEl = this.doc.getElementById("mozaika-essentials-dock");
      this.win.gMozaikaSpatial?.positionFloatingPopoverToAnchor?.(pop, moreBtn || dockEl, {
        preferWidth: 376,
      });
      this._drawerOpen = true;
      this._letterPickerOpen = false;
      this.drawerSearchQuery = "";
      this.drawerSelectedAppId = null;
      pop.hidden = false;
      pop.removeAttribute("hidden");
      pop.setAttribute("data-open-source", fromKeyboard ? "keyboard" : "pointer");
      pop.setAttribute("open", "true");
      pop.setAttribute("data-letter-picker", "false");
      pop.setAttribute("tabindex", "-1");
      this.lockCompactSidebarOpen(true);

      this.renderDrawerContent();
      this.renderEssentialsDock();

      // Open with focus on the drawer container rather than the search input;
      // typing a printable character focuses & seeds the search bar automatically.
      pop.focus?.({ preventScroll: true });
      this.win.setTimeout(() => {
        if (this._drawerOpen) {
          pop.focus?.({ preventScroll: true });
        }
      }, 30);
    }

    closeDrawerPopover() {
      this.closeContextMenu();
      const pop = this.doc.getElementById("mozaika-essentials-drawer-popover");
      const activeEl = this.doc.activeElement;
      const hadFocusInsideDrawer = Boolean(
        pop && activeEl && (activeEl === pop || pop.contains?.(activeEl))
      );
      this._drawerOpen = false;
      this._letterPickerOpen = false;
      this.drawerSelectedAppId = null;
      if (pop) {
        pop.hidden = true;
        pop.setAttribute("hidden", "true");
        pop.removeAttribute("open");
        pop.setAttribute("data-letter-picker", "false");
      }
      this.lockCompactSidebarOpen(false);
      this.renderEssentialsDock();
      if (hadFocusInsideDrawer) {
        this.win.gBrowser?.selectedBrowser?.focus?.();
      }
    }

    toggleDrawerPopover({ fromKeyboard = false } = {}) {
      if (this._drawerOpen) this.closeDrawerPopover();
      else this.openDrawerPopover({ fromKeyboard });
    }

    scrollToLetter(letter) {
      const pop = this.doc.getElementById("mozaika-essentials-drawer-popover");
      if (!pop || !letter) return false;
      const scrollEl = pop.querySelector("#mozaika-pins-drawer-scroll");
      if (!scrollEl) return false;

      const targetLetter = String(letter).toUpperCase();
      this._activeScrollLetter = targetLetter;

      let targetItem =
        scrollEl.querySelector(`.mozaika-drawer-tile[data-letter-anchor="${targetLetter}"]`) ||
        scrollEl.querySelector(`.mozaika-drawer-tile[data-letter="${targetLetter}"]`);
      if (!targetItem) {
        const allTiles = Array.from(scrollEl.querySelectorAll(".mozaika-drawer-tile[data-letter]"));
        targetItem =
          allTiles.find((t) => (t.getAttribute("data-letter") || "") >= targetLetter) ||
          allTiles[allTiles.length - 1] ||
          null;
      }

      this.setLetterPickerOpen(false);
      if (targetItem) {
        try {
          if (typeof targetItem.scrollIntoView === "function") {
            targetItem.scrollIntoView({ behavior: "smooth", block: "start" });
          } else if (typeof targetItem.offsetTop === "number") {
            scrollEl.scrollTop = targetItem.offsetTop;
          }
        } catch (_) {}
        targetItem.setAttribute?.("data-jump-flash", "true");
        this.win.setTimeout?.(() => {
          targetItem.removeAttribute?.("data-jump-flash");
        }, 520);
      }

      const letterBtns = pop.querySelectorAll(".mozaika-pins-letter-btn");
      letterBtns.forEach((btn) => {
        btn.classList.toggle("active", btn.getAttribute("data-letter") === targetLetter);
      });
      return Boolean(targetItem);
    }

    renderDrawerContent() {
      const pop = this.doc.getElementById("mozaika-essentials-drawer-popover");
      if (!pop) return;

      const q = String(this.drawerSearchQuery || "").trim().toLowerCase();
      const gridCols = 3;
      const activeView = this.drawerView;
      const activeFilter = ["all", "active", "dormant"].includes(this.drawerFilter)
        ? this.drawerFilter
        : "all";

      pop.setAttribute("data-view", activeView);
      pop.setAttribute("data-filter", activeFilter);

      let activeCount = 0;
      let dormantCount = 0;
      for (const app of this.apps) {
        if (this.getAppState(app) === "dormant") dormantCount++;
        else activeCount++;
      }

      const filtered = this.apps.filter((app) => {
        const state = this.getAppState(app);
        if (activeFilter === "active" && state === "dormant") return false;
        if (activeFilter === "dormant" && state !== "dormant") return false;
        if (!q) return true;
        return (
          app.title.toLowerCase().includes(q) ||
          app.url.toLowerCase().includes(q)
        );
      });

      // Sort filtered pins alphabetically (A–Z, then #)
      const sortedPins = [...filtered].sort((a, b) => {
        const la = this.getAppLetter(a);
        const lb = this.getAppLetter(b);
        if (la !== lb) {
          if (la === "#") return 1;
          if (lb === "#") return -1;
          return la.localeCompare(lb);
        }
        return String(a.title || "").localeCompare(String(b.title || ""));
      });

      const populatedLetters = [];
      const seenLetters = new Set();
      for (const app of sortedPins) {
        const letter = this.getAppLetter(app);
        if (!seenLetters.has(letter)) {
          seenLetters.add(letter);
          populatedLetters.push(letter);
        }
      }

      this._drawerOrderedAppIds = sortedPins.map((a) => a.id);
      if (this.drawerSelectedAppId && !this._drawerOrderedAppIds.includes(this.drawerSelectedAppId)) {
        this.drawerSelectedAppId = null;
      }
      if (q && !this.drawerSelectedAppId && this._drawerOrderedAppIds.length > 0) {
        this.drawerSelectedAppId = this._drawerOrderedAppIds[0];
      }
      if (populatedLetters.length === 0) {
        this._letterPickerOpen = false;
      }
      pop.setAttribute("data-letter-picker", this._letterPickerOpen ? "true" : "false");

      const firstPopulatedLetter = populatedLetters[0] || "";
      const selectedApp = this.drawerSelectedAppId
        ? sortedPins.find((a) => a.id === this.drawerSelectedAppId)
        : null;
      const currentActiveLetter =
        selectedApp
          ? this.getAppLetter(selectedApp)
          : this._activeScrollLetter && seenLetters.has(this._activeScrollLetter)
            ? this._activeScrollLetter
            : firstPopulatedLetter;

      const anchoredLetters = new Set();
      const renderPinItem = (app, idx, total) => {
        const state = this.getAppState(app);
        const drifted = state !== "dormant" && this.isAppDrifted(app);
        const isEmoji = this.isEmojiIcon(app.icon);
        const domain = this.getBaseDomain(app.url) || this.getHostnameTitle(app.url);
        const letter = this.getAppLetter(app);
        const isFirstOfLetter = !anchoredLetters.has(letter);
        if (isFirstOfLetter) {
          anchoredLetters.add(letter);
        }
        const letterAttrs = `data-letter="${letter}"${isFirstOfLetter ? ` data-letter-anchor="${letter}"` : ""}`;
        const kbSelectedAttr = app.id === this.drawerSelectedAppId ? ' data-kb-selected="true"' : "";

        if (activeView === "compact") {
          return `
            <div class="mozaika-essential-tile mozaika-drawer-tile mozaika-pin-fullwidth-row mozaika-pin-compact-row"
                 data-app-id="${this.escapeHTML(app.id)}"
                 data-state="${state}"
                 data-drifted="${drifted ? "true" : "false"}"
                 ${kbSelectedAttr}
                 ${letterAttrs}
                 draggable="true"
                 title="${this.escapeHTML(app.title)} (${this.escapeHTML(app.url)}) — Click to Open · Right-click to Edit">
              <span class="mozaika-essential-icon-wrap">
                ${
                  isEmoji
                    ? `<span class="mozaika-essential-emoji">${this.escapeHTML(app.icon)}</span>`
                    : `<img class="mozaika-essential-icon" src="${this.escapeHTML(app.icon)}" alt="" />`
                }
              </span>
              <span class="mozaika-pin-row-title">${this.escapeHTML(app.title)}</span>
              <span class="mozaika-pin-row-domain">${this.escapeHTML(domain)}</span>
              <div class="mozaika-pin-card-actions">
                <button type="button" class="mozaika-pin-card-action-btn mozaika-pin-card-action-split" data-app-id="${this.escapeHTML(app.id)}" title="Open in Split View">
                  <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6">
                    <rect x="2" y="2.5" width="12" height="11" rx="2"/>
                    <line x1="8" y1="2.5" x2="8" y2="13.5"/>
                  </svg>
                </button>
                <button type="button" class="mozaika-pin-card-action-btn mozaika-pin-card-action-edit" data-app-id="${this.escapeHTML(app.id)}" title="Edit Pin">⋯</button>
              </div>
            </div>
          `;
        }

        // Default: Continuous 3-Col Bento Grid View ("grid")
        const radius = this.computeConnectedTileRadii(idx, total, gridCols, false);
        return `
          <div class="mozaika-essential-tile mozaika-drawer-tile mozaika-pin-grid-tile"
               data-app-id="${this.escapeHTML(app.id)}"
               data-state="${state}"
               data-drifted="${drifted ? "true" : "false"}"
               ${kbSelectedAttr}
               ${letterAttrs}
               draggable="true"
               style="border-radius: ${radius};"
               title="${this.escapeHTML(app.title)} (${this.escapeHTML(app.url)}) — Right-click to Edit">
            <span class="mozaika-essential-icon-wrap">
              ${
                isEmoji
                  ? `<span class="mozaika-essential-emoji">${this.escapeHTML(app.icon)}</span>`
                  : `<img class="mozaika-essential-icon" src="${this.escapeHTML(app.icon)}" alt="" />`
              }
            </span>
            <span class="mozaika-essential-label">${this.escapeHTML(app.title)}</span>
          </div>
        `;
      };

      const allItemsMarkup = sortedPins
        .map((app, i) => renderPinItem(app, i, sortedPins.length))
        .join("");

      const pinsListHTML =
        activeView === "grid"
          ? `<div class="mozaika-essentials-bento-grid mozaika-pins-continuous-grid" style="--mozaika-essentials-cols: ${gridCols};">${allItemsMarkup}</div>`
          : `<div class="mozaika-pins-fullwidth-stack">${allItemsMarkup}</div>`;

      const ALL_INDEX_CHARS = [
        "#",
        "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M",
        "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z",
      ];
      const letterGridHTML = ALL_INDEX_CHARS
        .map((letter) => {
          const hasPins = seenLetters.has(letter);
          const isActive = hasPins && letter === currentActiveLetter;
          if (hasPins) {
            return `
              <button type="button"
                      class="mozaika-pins-letter-btn has-pins ${isActive ? "active" : ""}"
                      data-letter="${letter}"
                      title="Jump to ${letter}">${letter}</button>
            `;
          }
          return `
            <button type="button"
                    class="mozaika-pins-letter-btn is-empty"
                    disabled
                    aria-disabled="true"
                    tabindex="-1">${letter}</button>
          `;
        })
        .join("");

      this.setHTML(
        pop,
        `
        <!-- 1. Sleek Top Search + View + A-Z Jump Row -->
        <div class="mozaika-essentials-pop-header mozaika-pins-drawer-header">
          <div class="mozaika-pins-search-capsule" id="mozaika-pins-search-capsule">
            <span class="mozaika-pins-search-icon" aria-hidden="true">
              <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="8.5" cy="8.5" r="5.5"/>
                <line x1="13" y1="13" x2="17.5" y2="17.5"/>
              </svg>
            </span>
            <input type="text"
                   id="mozaika-essentials-drawer-search"
                   class="mozaika-essentials-search-input mozaika-pins-search-input"
                   placeholder="Search pins or URL…"
                   value="${this.escapeHTML(this.drawerSearchQuery)}" />
            ${
              q && (q.includes(".") || q.startsWith("http"))
                ? `<button type="button" id="mozaika-drawer-quick-add-btn" class="mozaika-essentials-pill-btn primary">+ Add</button>`
                : ""
            }
            ${
              q
                ? `<button type="button" id="mozaika-drawer-search-clear-btn" class="mozaika-pins-search-clear-btn" title="Clear search">✕</button>`
                : ""
            }
          </div>

          ${
            populatedLetters.length > 0
              ? `<button type="button"
                         id="mozaika-pins-letter-trigger"
                         class="mozaika-pins-letter-trigger ${this._letterPickerOpen ? "active" : ""}"
                         aria-expanded="${this._letterPickerOpen ? "true" : "false"}"
                         aria-label="Jump by letter"
                         title="Jump by letter (A–Z)">A–Z</button>`
              : ""
          }

          <div class="mozaika-pins-view-switcher" id="mozaika-pins-view-switcher" role="group" aria-label="Change Pins Drawer View">
            <button type="button" class="mozaika-pins-view-btn ${activeView === "compact" ? "active" : ""}" data-view="compact" title="List View">
              <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                <line x1="2.5" y1="4" x2="13.5" y2="4"/>
                <line x1="2.5" y1="8" x2="13.5" y2="8"/>
                <line x1="2.5" y1="12" x2="13.5" y2="12"/>
              </svg>
            </button>
            <button type="button" class="mozaika-pins-view-btn ${activeView === "grid" ? "active" : ""}" data-view="grid" title="Bento Grid View">
              <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6">
                <rect x="2" y="2" width="5" height="5" rx="1"/>
                <rect x="9" y="2" width="5" height="5" rx="1"/>
                <rect x="2" y="9" width="5" height="5" rx="1"/>
                <rect x="9" y="9" width="5" height="5" rx="1"/>
              </svg>
            </button>
          </div>
        </div>

        <!-- 2. Clean Main Body + Windows-Style Pop-Out A-Z Overlay -->
        <div class="mozaika-pins-drawer-body" id="mozaika-pins-drawer-body">
          <div class="mozaika-essentials-drawer-scroll" id="mozaika-pins-drawer-scroll">
            ${
              sortedPins.length > 0
                ? pinsListHTML
                : `
                <div class="mozaika-essentials-empty-hint">
                  No matching pins found in Pins Drawer.
                </div>
                `
            }
          </div>
          ${
            populatedLetters.length > 0
              ? `
              <div class="mozaika-pins-letter-overlay"
                   id="mozaika-pins-letter-overlay"
                   data-open="${this._letterPickerOpen ? "true" : "false"}"
                   aria-hidden="${this._letterPickerOpen ? "false" : "true"}"
                   role="navigation"
                   aria-label="Alphabetical Pin Index">
                <div class="mozaika-pins-letter-grid" id="mozaika-pins-letter-grid">
                  ${letterGridHTML}
                </div>
              </div>
              `
              : ""
          }
        </div>

        <!-- 3. Compact Footer: Small Filter Pills Left + Icon-Only Gear & + Pin Right -->
        <div class="mozaika-pins-drawer-footer" id="mozaika-pins-drawer-footer">
          <div class="mozaika-pins-filter-tabs" id="mozaika-pins-filter-tabs" role="group" aria-label="Filter pinned apps">
            <button type="button" class="mozaika-pins-filter-btn ${activeFilter === "all" ? "active" : ""}" data-filter="all">All <span>${this.apps.length}</span></button>
            <button type="button" class="mozaika-pins-filter-btn ${activeFilter === "active" ? "active" : ""}" data-filter="active">Active <span>${activeCount}</span></button>
            <button type="button" class="mozaika-pins-filter-btn ${activeFilter === "dormant" ? "active" : ""}" data-filter="dormant">Dormant <span>${dormantCount}</span></button>
          </div>
          <div class="mozaika-pins-footer-actions">
            <button type="button" id="mozaika-drawer-settings-btn" class="mozaika-pins-footer-icon-btn settings" aria-label="Pin Settings" title="Pin Settings">
              <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="8" cy="8" r="2.2"/>
                <path d="M13.4 8a5.4 5.4 0 0 0-.1-1l1.4-1.1-1.3-2.2-1.7.6a5.4 5.4 0 0 0-1.7-1L9.7 1.5H6.3L6 3.3a5.4 5.4 0 0 0-1.7 1l-1.7-.6-1.3 2.2L2.7 7a5.4 5.4 0 0 0 0 2l-1.4 1.1 1.3 2.2 1.7-.6a5.4 5.4 0 0 0 1.7 1l.3 1.8h3.4l.3-1.8a5.4 5.4 0 0 0 1.7-1l1.7.6 1.3-2.2-1.4-1.1c.1-.3.1-.7.1-1z"/>
              </svg>
            </button>
            <button type="button" id="mozaika-drawer-pin-active-btn" class="mozaika-pins-footer-icon-btn primary" aria-label="Pin Current Tab" title="Pin Current Tab">
              <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true">
                <line x1="8" y1="3" x2="8" y2="13"/>
                <line x1="3" y1="8" x2="13" y2="8"/>
              </svg>
            </button>
          </div>
        </div>
        `
      );

      this.bindDockTileEvents(pop);

      // Inline card action buttons (Split View & Edit Pin)
      pop.querySelectorAll(".mozaika-pin-card-action-split").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const appId = btn.getAttribute("data-app-id");
          const app = this.apps.find((a) => a.id === appId);
          if (app) {
            this.closeDrawerPopover();
            this.openAppInSplitView(app);
          }
        });
      });

      pop.querySelectorAll(".mozaika-pin-card-action-edit").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const appId = btn.getAttribute("data-app-id");
          if (appId) {
            this.openEditorPopover(appId, btn);
          }
        });
      });

      pop.querySelector("#mozaika-drawer-close-btn")?.addEventListener("click", () => {
        this.closeDrawerPopover();
      });

      pop.querySelector("#mozaika-drawer-search-clear-btn")?.addEventListener("click", () => {
        this.drawerSearchQuery = "";
        this.drawerSelectedAppId = null;
        this.renderDrawerContent();
        pop.querySelector("#mozaika-essentials-drawer-search")?.focus?.();
      });

      pop.querySelector("#mozaika-drawer-pin-active-btn")?.addEventListener("click", () => {
        this.pinTabToEssentials(this.win.gBrowser?.selectedTab);
      });

      pop.querySelector("#mozaika-drawer-settings-btn")?.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.openPinSettings();
      });

      // Filter tabs (All / Active / Dormant)
      pop.querySelectorAll(".mozaika-pins-filter-btn").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.setDrawerFilter(btn.getAttribute("data-filter"));
        });
      });

      // View switcher buttons (Cards / Compact / Grid)
      pop.querySelectorAll(".mozaika-pins-view-btn").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.setDrawerView(btn.getAttribute("data-view"));
        });
      });

      // Windows-style A-Z Pop-Out Letter Jump Overlay
      pop.querySelector("#mozaika-pins-letter-trigger")?.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.toggleLetterPicker();
      });

      const letterOverlay = pop.querySelector("#mozaika-pins-letter-overlay");
      letterOverlay?.addEventListener("click", (e) => {
        const letterBtn = e.target?.closest?.(".mozaika-pins-letter-btn.has-pins");
        if (letterBtn) {
          e.preventDefault();
          e.stopPropagation();
          this.scrollToLetter(letterBtn.getAttribute("data-letter"));
          return;
        }
        if (!e.target?.closest?.(".mozaika-pins-letter-btn")) {
          e.preventDefault();
          e.stopPropagation();
          this.setLetterPickerOpen(false);
        }
      });

      const searchInput = pop.querySelector("#mozaika-essentials-drawer-search");
      searchInput?.addEventListener("input", () => {
        this._letterPickerOpen = false;
        this.drawerSearchQuery = searchInput.value || "";
        const cursorPos = searchInput.selectionStart || this.drawerSearchQuery.length;
        if (!this.drawerSearchQuery.trim()) {
          this.drawerSelectedAppId = null;
        }
        this.renderDrawerContent();
        const newInput = pop.querySelector("#mozaika-essentials-drawer-search");
        if (newInput) {
          newInput.focus();
          try {
            newInput.setSelectionRange(cursorPos, cursorPos);
          } catch (_) {}
        }
      });

      searchInput?.addEventListener("keydown", (e) => {
        if (e._mozaikaHandled) return;
        if (e.key === "Enter" && this.drawerSearchQuery.trim()) {
          e.preventDefault();
          const firstMatch = sortedPins[0];
          if (firstMatch) {
            this.activateEssentialApp(firstMatch.id);
            this.closeDrawerPopover();
          } else {
            this.addCustomEssentialApp({ url: this.drawerSearchQuery.trim() });
            this.drawerSearchQuery = "";
            this.drawerSelectedAppId = null;
            this.renderDrawerContent();
          }
        } else if (e.key === "Escape") {
          e.preventDefault();
          if (this._letterPickerOpen) {
            e.stopPropagation();
            this.setLetterPickerOpen(false);
            return;
          }
          this.closeDrawerPopover();
        }
      });

      pop.querySelector("#mozaika-drawer-quick-add-btn")?.addEventListener("click", () => {
        if (this.drawerSearchQuery.trim()) {
          this.addCustomEssentialApp({ url: this.drawerSearchQuery.trim() });
          this.drawerSearchQuery = "";
          this.drawerSelectedAppId = null;
          this.renderDrawerContent();
        }
      });
    }

    isEditableInputElement(el) {
      if (!el) return false;
      const tag = String(el.tagName || el.localName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return true;
      return Boolean(el.isContentEditable || el.getAttribute?.("contenteditable") === "true");
    }

    getDrawerTiles(pop = this.doc.getElementById("mozaika-essentials-drawer-popover")) {
      if (!pop || typeof pop.querySelectorAll !== "function") return [];
      return Array.from(pop.querySelectorAll(".mozaika-drawer-tile[data-app-id]"));
    }

    getDrawerOrderedAppIds(pop = this.doc.getElementById("mozaika-essentials-drawer-popover")) {
      const tiles = this.getDrawerTiles(pop);
      if (tiles.length > 0) {
        return tiles.map((t) => t.getAttribute("data-app-id")).filter(Boolean);
      }
      return Array.isArray(this._drawerOrderedAppIds) ? [...this._drawerOrderedAppIds] : [];
    }

    syncDrawerSelectionDOM(pop = this.doc.getElementById("mozaika-essentials-drawer-popover"), { scroll = true } = {}) {
      if (!pop) return;
      const tiles = this.getDrawerTiles(pop);
      let selectedTile = null;
      for (const tile of tiles) {
        const isSelected = Boolean(
          this.drawerSelectedAppId && tile.getAttribute("data-app-id") === this.drawerSelectedAppId
        );
        if (isSelected) {
          tile.setAttribute("data-kb-selected", "true");
          selectedTile = tile;
        } else {
          tile.removeAttribute("data-kb-selected");
        }
      }
      if (selectedTile) {
        const letter = selectedTile.getAttribute("data-letter");
        if (letter) {
          this._activeScrollLetter = letter;
          pop.querySelectorAll?.(".mozaika-pins-letter-btn")?.forEach((btn) => {
            btn.classList.toggle("active", btn.getAttribute("data-letter") === letter);
          });
        }
        if (scroll) {
          try {
            selectedTile.scrollIntoView?.({ block: "nearest", inline: "nearest" });
          } catch (_) {}
        }
      }
    }

    focusDrawerSearchInput({ seedChar = "", backspace = false } = {}) {
      const pop = this.doc.getElementById("mozaika-essentials-drawer-popover");
      if (!pop) return false;
      const prev = String(this.drawerSearchQuery || "");
      const next = backspace ? prev.slice(0, -1) : `${prev}${seedChar}`;
      this.drawerSearchQuery = next;
      this.drawerSelectedAppId = null;
      this.renderDrawerContent();
      const input = pop.querySelector?.("#mozaika-essentials-drawer-search");
      if (input) {
        input.focus?.();
        const end = String(input.value || next).length;
        try {
          input.setSelectionRange?.(end, end);
        } catch (_) {}
      }
      return true;
    }

    navigateDrawerByArrow(key) {
      const pop = this.doc.getElementById("mozaika-essentials-drawer-popover");
      if (!pop) return false;
      const orderedIds = this.getDrawerOrderedAppIds(pop);
      const total = orderedIds.length;
      if (total === 0) return false;

      const cols = this.drawerView === "grid" ? 3 : 1;
      const curIdx = this.drawerSelectedAppId ? orderedIds.indexOf(this.drawerSelectedAppId) : -1;
      let nextIdx = 0;

      if (cols === 1) {
        if (key === "ArrowDown" || key === "ArrowRight") {
          nextIdx = curIdx === -1 ? 0 : (curIdx + 1) % total;
        } else {
          nextIdx = curIdx === -1 ? total - 1 : (curIdx - 1 + total) % total;
        }
      } else if (key === "ArrowRight") {
        nextIdx = curIdx === -1 ? 0 : (curIdx + 1) % total;
      } else if (key === "ArrowLeft") {
        nextIdx = curIdx === -1 ? total - 1 : (curIdx - 1 + total) % total;
      } else if (key === "ArrowDown") {
        if (curIdx === -1) {
          nextIdx = 0;
        } else if (total <= cols) {
          nextIdx = (curIdx + 1) % total;
        } else if (curIdx + cols < total) {
          nextIdx = curIdx + cols;
        } else {
          nextIdx = curIdx % cols;
        }
      } else if (key === "ArrowUp") {
        if (curIdx === -1) {
          nextIdx = total - 1;
        } else if (total <= cols) {
          nextIdx = (curIdx - 1 + total) % total;
        } else if (curIdx - cols >= 0) {
          nextIdx = curIdx - cols;
        } else {
          nextIdx = curIdx + Math.floor((total - 1 - curIdx) / cols) * cols;
        }
      }

      this.drawerSelectedAppId = orderedIds[nextIdx] || null;
      const searchInput = pop.querySelector?.("#mozaika-essentials-drawer-search");
      if (this.doc.activeElement === searchInput || !pop.contains?.(this.doc.activeElement)) {
        pop.focus?.({ preventScroll: true });
      }
      this.syncDrawerSelectionDOM(pop, { scroll: true });
      return true;
    }

    activateSelectedDrawerPin({ openInSplit = false } = {}) {
      const pop = this.doc.getElementById("mozaika-essentials-drawer-popover");
      if (!pop) return false;
      const orderedIds = this.getDrawerOrderedAppIds(pop);
      const targetId =
        this.drawerSelectedAppId && orderedIds.includes(this.drawerSelectedAppId)
          ? this.drawerSelectedAppId
          : this.drawerSearchQuery.trim()
            ? orderedIds[0] || null
            : null;
      if (targetId) {
        this.activateEssentialApp(targetId, { openInSplit });
        this.closeDrawerPopover();
        return true;
      }
      if (this.drawerSearchQuery.trim()) {
        this.addCustomEssentialApp({ url: this.drawerSearchQuery.trim() });
        this.drawerSearchQuery = "";
        this.drawerSelectedAppId = null;
        this.renderDrawerContent();
        return true;
      }
      return false;
    }

    handleDrawerKeyDown(event) {
      if (!this._drawerOpen || this._editorOpen) return false;
      const pop = this.doc.getElementById("mozaika-essentials-drawer-popover");
      if (!pop) return false;

      const activeEl = this.doc.activeElement;
      const searchInput = pop.querySelector?.("#mozaika-essentials-drawer-search");
      const inSearchInput = Boolean(searchInput && activeEl === searchInput);

      // Ignore keystrokes targeting unrelated text inputs (e.g., browser URL bar)
      if (!inSearchInput && this.isEditableInputElement(activeEl)) {
        return false;
      }

      if (
        !event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        (event.key === "ArrowDown" ||
          event.key === "ArrowUp" ||
          event.key === "ArrowLeft" ||
          event.key === "ArrowRight")
      ) {
        // Keep Left/Right caret editing when the search box is focused and non-empty
        if (
          inSearchInput &&
          (event.key === "ArrowLeft" || event.key === "ArrowRight") &&
          String(searchInput.value || "").length > 0
        ) {
          return false;
        }
        event._mozaikaHandled = true;
        event.preventDefault();
        event.stopPropagation();
        return this.navigateDrawerByArrow(event.key);
      }

      if ((event.key === "Enter" || event.code === "Enter") && !event.altKey && !event.metaKey) {
        const onNativeButton =
          activeEl &&
          String(activeEl.tagName || activeEl.localName || "").toLowerCase() === "button" &&
          pop.contains?.(activeEl);
        if (!onNativeButton && (this.drawerSelectedAppId || inSearchInput)) {
          if (this.activateSelectedDrawerPin({ openInSplit: Boolean(event.ctrlKey || event.shiftKey) })) {
            event._mozaikaHandled = true;
            event.preventDefault();
            event.stopPropagation();
            return true;
          }
        }
        return false;
      }

      // Focus search input and delete last character when Backspace is pressed with an existing query
      if (
        !inSearchInput &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        event.key === "Backspace" &&
        String(this.drawerSearchQuery || "").length > 0
      ) {
        event._mozaikaHandled = true;
        event.preventDefault();
        event.stopPropagation();
        return this.focusDrawerSearchInput({ backspace: true });
      }

      // Focus search input automatically only once the user starts typing
      if (
        !inSearchInput &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        typeof event.key === "string" &&
        event.key.length === 1 &&
        event.key !== " "
      ) {
        if (this._letterPickerOpen) {
          this.setLetterPickerOpen(false);
        }
        event._mozaikaHandled = true;
        event.preventDefault();
        event.stopPropagation();
        return this.focusDrawerSearchInput({ seedChar: event.key });
      }

      return false;
    }

    /* ========================================================================
       4b. Fast Right-Click Context Menu (#mozaika-essentials-context-menu)
       ======================================================================== */

    ensureContextMenuDOM() {
      let menu = this.doc.getElementById("mozaika-essentials-context-menu");
      if (menu) return menu;

      const host = this.doc.getElementById("main-window") || this.doc.documentElement;
      menu = this.createHTML("div");
      menu.id = "mozaika-essentials-context-menu";
      menu.className = "mozaika-essentials-floating-popover mozaika-essentials-ctx-menu";
      menu.setAttribute("role", "menu");
      menu.setAttribute("tabindex", "-1");
      menu.hidden = true;
      menu.setAttribute("hidden", "true");
      host.appendChild(menu);
      return menu;
    }

    openContextMenu(appId, eventOrAnchor = null, anchorEl = null) {
      const app = this.apps.find((a) => a.id === appId);
      if (!app) return;

      this.closeEditorPopover();
      this.win.gMozaikaSpatial?.closeFolderContextMenu?.();
      this.win.gMozaikaSpatial?.closeFolderEditorPopover?.();
      this.win.gMozaikaSpatial?.closeRailFolderPopover?.();
      this.win.gMozaikaSpatial?.closeRailSpacesPopover?.();
      this.win.gMozaikaMedia?.closeRailMediaPopover?.(this.win, { force: true });
      this.win.gMozaikaSpatial?.hideRailAppPreview?.({ immediate: true });

      const menu = this.ensureContextMenuDOM();
      if (!menu) return;

      const state = this.getAppState(app);
      const isOpen = state !== "dormant";
      const inGrid = this.isAppVisibleInDock(appId);
      const resolvedAnchor = anchorEl || (eventOrAnchor?.nodeType ? eventOrAnchor : null);

      this._contextMenuOpen = true;
      this._contextAppId = appId;
      menu.hidden = false;
      menu.removeAttribute("hidden");
      menu.setAttribute("open", "true");
      this.lockCompactSidebarOpen(true);

      const ICON_OPEN_TAB = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.5 2.5H13.5V5.5"/><path d="M7.5 8.5L13.5 2.5"/><path d="M13 8.8V12A1.8 1.8 0 0 1 11.2 13.8H4A1.8 1.8 0 0 1 2.2 12V4.8A1.8 1.8 0 0 1 4 3H7.2"/></svg>`;
      const ICON_UNLOAD_TAB = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.2 10.2A5.5 5.5 0 0 1 5.8 2.8a5.5 5.5 0 1 0 7.4 7.4z"/></svg>`;
      const ICON_SPLIT = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="2"/><line x1="8" y1="2.5" x2="8" y2="13.5"/></svg>`;
      const ICON_PEEK = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="2"/><rect x="4.5" y="5" width="7" height="6" rx="1"/></svg>`;
      const ICON_SHOW_GRID = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><rect x="2.2" y="2.2" width="4.8" height="4.8" rx="1.1"/><rect x="9" y="2.2" width="4.8" height="4.8" rx="1.1"/><rect x="2.2" y="9" width="4.8" height="4.8" rx="1.1"/><rect x="9" y="9" width="4.8" height="4.8" rx="1.1"/></svg>`;
      const ICON_REMOVE_GRID = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.2" y="2.2" width="4.8" height="4.8" rx="1.1"/><rect x="9" y="2.2" width="4.8" height="4.8" rx="1.1"/><rect x="2.2" y="9" width="4.8" height="4.8" rx="1.1"/><line x1="9.2" y1="11.4" x2="13.8" y2="11.4"/></svg>`;
      const ICON_SETTINGS = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><line x1="2.5" y1="5" x2="13.5" y2="5"/><circle cx="6" cy="5" r="1.4" fill="currentColor" stroke="none"/><line x1="2.5" y1="11" x2="13.5" y2="11"/><circle cx="10.2" cy="11" r="1.4" fill="currentColor" stroke="none"/></svg>`;
      const ICON_UNPIN = `<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4.5h10"/><path d="M6 4.5V3h4v1.5"/><path d="M4.5 4.5l.7 8a1 1 0 0 0 1 .9h3.6a1 1 0 0 0 1-.9l.7-8"/></svg>`;

      this.setHTML(
        menu,
        `
        <button type="button" id="mozaika-ctx-open-unload" class="mozaika-essentials-ctx-item" role="menuitem">
          <span class="mozaika-essentials-ctx-icon">${isOpen ? ICON_UNLOAD_TAB : ICON_OPEN_TAB}</span>
          <span class="mozaika-essentials-ctx-label">${isOpen ? "Unload Tab" : "Open Tab"}</span>
        </button>
        <button type="button" id="mozaika-ctx-split" class="mozaika-essentials-ctx-item" role="menuitem">
          <span class="mozaika-essentials-ctx-icon">${ICON_SPLIT}</span>
          <span class="mozaika-essentials-ctx-label">Open in Split</span>
        </button>
        <button type="button" id="mozaika-ctx-peek" class="mozaika-essentials-ctx-item" role="menuitem">
          <span class="mozaika-essentials-ctx-icon">${ICON_PEEK}</span>
          <span class="mozaika-essentials-ctx-label">Peek</span>
        </button>
        <button type="button" id="mozaika-ctx-toggle-grid" class="mozaika-essentials-ctx-item" role="menuitem">
          <span class="mozaika-essentials-ctx-icon">${inGrid ? ICON_REMOVE_GRID : ICON_SHOW_GRID}</span>
          <span class="mozaika-essentials-ctx-label">${inGrid ? "Remove from Grid" : "Show on Grid"}</span>
        </button>
        <div class="mozaika-essentials-ctx-sep" role="separator"></div>
        <button type="button" id="mozaika-ctx-settings" class="mozaika-essentials-ctx-item" role="menuitem">
          <span class="mozaika-essentials-ctx-icon">${ICON_SETTINGS}</span>
          <span class="mozaika-essentials-ctx-label">App Settings</span>
        </button>
        <button type="button" id="mozaika-ctx-unpin" class="mozaika-essentials-ctx-item danger" role="menuitem">
          <span class="mozaika-essentials-ctx-icon">${ICON_UNPIN}</span>
          <span class="mozaika-essentials-ctx-label">Unpin</span>
        </button>
        `
      );

      // Position near click coordinates or fallback anchor rect, clamped to viewport
      if (menu.style) {
        const winW = this.win.innerWidth || 1280;
        const winH = this.win.innerHeight || 800;
        const rect = menu.getBoundingClientRect?.() || { width: 196, height: 248 };
        const menuW = Math.max(180, rect.width || 196);
        const menuH = Math.max(180, rect.height || 248);
        let x = 228;
        let y = 64;
        if (typeof eventOrAnchor?.clientX === "number" && typeof eventOrAnchor?.clientY === "number") {
          x = eventOrAnchor.clientX + 4;
          y = eventOrAnchor.clientY + 4;
        } else if (resolvedAnchor?.getBoundingClientRect) {
          const ar = resolvedAnchor.getBoundingClientRect();
          const dockPos = this.win.gMozaikaSpatial?.getDockPosition?.() || "left";
          if (dockPos === "top") {
            x = ar.left || 16;
            y = (ar.bottom || 52) + 6;
          } else if (dockPos === "bottom") {
            x = ar.left || 16;
            y = Math.max(8, (ar.top || winH - 52) - menuH - 6);
          } else {
            x = (ar.right || 220) + 6;
            y = ar.top || 64;
          }
        }
        x = Math.max(8, Math.min(x, winW - menuW - 10));
        y = Math.max(8, Math.min(y, winH - menuH - 10));
        menu.style.left = `${Math.round(x)}px`;
        menu.style.top = `${Math.round(y)}px`;
        this.win.gMozaikaSpatial?.applyPopoverOrigin?.(
          menu,
          typeof eventOrAnchor?.clientX === "number" ? eventOrAnchor : resolvedAnchor,
          { fallbackWidth: menuW, fallbackHeight: menuH, isContextMenu: true }
        );
      }

      menu.querySelector("#mozaika-ctx-open-unload")?.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.closeContextMenu();
        if (isOpen) {
          this.hibernateEssentialApp(appId);
        } else {
          this.activateEssentialApp(appId);
        }
      });

      menu.querySelector("#mozaika-ctx-split")?.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.closeContextMenu();
        this.closeDrawerPopover();
        this.openAppInSplitView(app);
      });

      menu.querySelector("#mozaika-ctx-peek")?.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const originRect =
          resolvedAnchor?.getBoundingClientRect?.() ||
          (typeof e?.clientX === "number"
            ? { left: e.clientX, top: e.clientY, width: 1, height: 1 }
            : null);
        this.closeContextMenu();
        this.closeDrawerPopover();
        this.openPeek(app.url, { originRect });
      });

      menu.querySelector("#mozaika-ctx-toggle-grid")?.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.closeContextMenu();
        this.setAppInDock(appId, !inGrid);
      });

      menu.querySelector("#mozaika-ctx-settings")?.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.closeContextMenu();
        this.openEditorPopover(appId, resolvedAnchor);
      });

      menu.querySelector("#mozaika-ctx-unpin")?.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.closeContextMenu();
        this.unpinEssentialApp(appId);
      });
    }

    closeContextMenu() {
      const menu = this.doc.getElementById("mozaika-essentials-context-menu");
      this._contextMenuOpen = false;
      this._contextAppId = null;
      if (menu) {
        menu.hidden = true;
        menu.setAttribute("hidden", "true");
        menu.removeAttribute("open");
      }
      this.lockCompactSidebarOpen(false);
    }

    /* ========================================================================
       5. Custom App Editor & Context Menu Popover (#mozaika-essentials-editor-popover)
       ======================================================================== */

    ensureEditorPopoverDOM() {
      let pop = this.doc.getElementById("mozaika-essentials-editor-popover");
      if (pop) return pop;

      const host = this.doc.getElementById("main-window") || this.doc.documentElement;
      pop = this.createHTML("div");
      pop.id = "mozaika-essentials-editor-popover";
      pop.className = "mozaika-essentials-floating-popover mozaika-essentials-editor";
      pop.hidden = true;
      pop.setAttribute("hidden", "true");
      host.appendChild(pop);
      return pop;
    }

    openEditorPopover(appId, anchorEl = null) {
      const app = this.apps.find((a) => a.id === appId);
      if (!app) return;

      this.closeContextMenu();
      this.closeDrawerPopover();
      this.win.gMozaikaSpatial?.closeFolderContextMenu?.();
      this.win.gMozaikaSpatial?.closeFolderEditorPopover?.();
      if (this.win.SidebarController?.isOpen && this.win.SidebarController?.currentID === "viewCustomizeSidebar") {
        this.win.SidebarController.hide();
      }

      const pop = this.ensureEditorPopoverDOM();
      if (!pop) return;

      this.win.gMozaikaSpatial?.updateSidebarLiveWidthCSS?.();
      this.win.gMozaikaSpatial?.positionFloatingPopoverToAnchor?.(
        pop,
        anchorEl || this.doc.getElementById("mozaika-essentials-dock"),
        { preferWidth: 364 }
      );
      this._editingAppId = appId;
      this._editorOpen = true;
      pop.hidden = false;
      pop.removeAttribute("hidden");
      pop.setAttribute("data-open-source", "pointer");
      pop.setAttribute("open", "true");
      this.lockCompactSidebarOpen(true);

      const state = this.getAppState(app);
      const isOpen = state !== "dormant";

      this.setHTML(
        pop,
        `
        <div class="mozaika-essentials-pop-header">
          <div class="mozaika-essentials-pop-title-row">
            <div>
              <h3 class="mozaika-essentials-pop-title">${this.escapeHTML(app.title)}</h3>
              <span class="mozaika-essentials-pop-sub">${state === "dormant" ? "Dormant (0 MB RAM)" : "Running in Memory"}</span>
            </div>
            <button type="button" id="mozaika-editor-close-btn" class="mozaika-essentials-icon-close" title="Close">✕</button>
          </div>
        </div>

        <!-- Quick App Actions -->
        <div class="mozaika-essentials-editor-actions">
          <button type="button" id="mozaika-editor-boot-hibernate-btn" class="mozaika-essentials-action-row">
            <span>${isOpen ? "Hibernate App (Unload Memory)" : "Open App"}</span>
            <kbd>Middle-Click</kbd>
          </button>
          <button type="button" id="mozaika-editor-split-btn" class="mozaika-essentials-action-row">
            <span>Open App in 2D Split View</span>
            <kbd>Ctrl+Click</kbd>
          </button>
          <button type="button" id="mozaika-editor-peek-btn" class="mozaika-essentials-action-row">
            <span>Peek App in Floating Window</span>
            <kbd>Alt+P</kbd>
          </button>
        </div>

        <!-- Custom App Metadata Editor -->
        <div class="mozaika-essentials-editor-form">
          <label class="mozaika-essentials-field">
            <span>App Name</span>
            <input type="text" id="mozaika-editor-title" value="${this.escapeHTML(app.title)}" />
          </label>
          <label class="mozaika-essentials-field">
            <span>Locked Home URL</span>
            <input type="text" id="mozaika-editor-url" value="${this.escapeHTML(app.url)}" />
          </label>
          <label class="mozaika-essentials-field">
            <span>Custom Icon URL or Emoji (e.g. 🚀)</span>
            <input type="text" id="mozaika-editor-icon" value="${this.escapeHTML(app.icon)}" />
          </label>
          <div class="mozaika-essentials-field-row">
            <label class="mozaika-essentials-field">
              <span>URL Lock Mode</span>
              <select id="mozaika-editor-lock">
                <option value="inherit" ${app.urlLockMode === "inherit" ? "selected" : ""}>Default (${this.urlLockMode})</option>
                <option value="domain" ${app.urlLockMode === "domain" ? "selected" : ""}>Same Domain</option>
                <option value="strict" ${app.urlLockMode === "strict" ? "selected" : ""}>Strict Exact URL</option>
                <option value="off" ${app.urlLockMode === "off" ? "selected" : ""}>Unlocked (Off)</option>
              </select>
            </label>
            <label class="mozaika-essentials-field">
              <span>Container</span>
              <select id="mozaika-editor-container">
                <option value="0" ${!app.userContextId ? "selected" : ""}>Default (No Container)</option>
                ${(
                  this.win.gMozaikaSpatial?.getContainerIdentitiesList?.() || [
                    { userContextId: 1, name: "Personal" },
                    { userContextId: 2, name: "Work" },
                    { userContextId: 3, name: "Banking" },
                    { userContextId: 4, name: "Shopping" },
                  ]
                )
                  .map(
                    (c) =>
                      `<option value="${Number(c.userContextId)}" ${app.userContextId === Number(c.userContextId) ? "selected" : ""}>${this.escapeHTML(c.name)}</option>`
                  )
                  .join("")}
              </select>
            </label>
          </div>
          <div class="mozaika-essentials-editor-footer">
            <button type="button" id="mozaika-editor-unpin-btn" class="mozaika-essentials-pill-btn danger">Unpin App</button>
            <button type="button" id="mozaika-editor-save-btn" class="mozaika-essentials-pill-btn primary">Save Changes</button>
          </div>
        </div>
        `
      );

      pop.querySelector("#mozaika-editor-close-btn")?.addEventListener("click", () => {
        this.closeEditorPopover();
      });

      pop.querySelector("#mozaika-editor-boot-hibernate-btn")?.addEventListener("click", () => {
        this.closeEditorPopover();
        if (isOpen) {
          this.hibernateEssentialApp(appId);
        } else {
          this.activateEssentialApp(appId);
        }
      });

      pop.querySelector("#mozaika-editor-split-btn")?.addEventListener("click", () => {
        this.closeEditorPopover();
        this.openAppInSplitView(app);
      });

      pop.querySelector("#mozaika-editor-peek-btn")?.addEventListener("click", (e) => {
        const originRect =
          anchorEl?.getBoundingClientRect?.() ||
          (typeof e?.clientX === "number"
            ? { left: e.clientX, top: e.clientY, width: 1, height: 1 }
            : null);
        this.closeEditorPopover();
        this.openPeek(app.url, { originRect });
      });

      pop.querySelector("#mozaika-editor-unpin-btn")?.addEventListener("click", () => {
        this.closeEditorPopover();
        this.unpinEssentialApp(appId);
      });

      pop.querySelector("#mozaika-editor-save-btn")?.addEventListener("click", () => {
        const title = pop.querySelector("#mozaika-editor-title")?.value;
        const url = pop.querySelector("#mozaika-editor-url")?.value;
        const icon = pop.querySelector("#mozaika-editor-icon")?.value;
        const urlLockMode = pop.querySelector("#mozaika-editor-lock")?.value;
        const userContextId = Number(pop.querySelector("#mozaika-editor-container")?.value || 0);
        this.updateEssentialApp(appId, { title, url, icon, urlLockMode, userContextId });
        this.closeEditorPopover();
        this.win.gMozaikaSpatial?.showStatusToast?.("Saved Essential App Settings");
      });
    }

    closeEditorPopover() {
      const pop = this.doc.getElementById("mozaika-essentials-editor-popover");
      this._editorOpen = false;
      this._editingAppId = null;
      if (pop) {
        pop.hidden = true;
        pop.setAttribute("hidden", "true");
        pop.removeAttribute("open");
      }
      this.lockCompactSidebarOpen(false);
    }

    onWindowMouseDown(event) {
      const target = event?.target;
      if (!target) return;

      // 1. Ignore native menus, popups, selects, options, panels anywhere
      const isMenuOrSelect =
        target.tagName?.toLowerCase() === "option" ||
        target.tagName?.toLowerCase() === "select" ||
        (typeof target.closest === "function" && target.closest("menupopup, menuitem, panel, select, option"));
      if (isMenuOrSelect) return;

      const path = typeof event.composedPath === "function" ? event.composedPath() : [];

      // 1b. Context Menu outside-click handling
      if (this._contextMenuOpen) {
        const ctxMenu = this.doc.getElementById("mozaika-essentials-context-menu");
        const clickedInsideCtx =
          (ctxMenu && (ctxMenu.contains(target) || path.includes(ctxMenu))) ||
          (typeof target.closest === "function" && target.closest("#mozaika-essentials-context-menu"));
        if (!clickedInsideCtx) {
          this.closeContextMenu();
        }
      }

      // 2. Drawer Popover outside-click handling
      if (this._drawerOpen) {
        const drawer = this.doc.getElementById("mozaika-essentials-drawer-popover");
        const moreBtn = this.doc.getElementById("mozaika-essentials-more-btn");
        const ctxMenu = this.doc.getElementById("mozaika-essentials-context-menu");
        const clickedInsideDrawer =
          (drawer && (drawer.contains(target) || path.includes(drawer))) ||
          (moreBtn && (moreBtn.contains(target) || path.includes(moreBtn))) ||
          (ctxMenu && this._contextMenuOpen && (ctxMenu.contains(target) || path.includes(ctxMenu))) ||
          (typeof target.closest === "function" &&
            (target.closest("#mozaika-essentials-drawer-popover") ||
              target.closest("#mozaika-essentials-more-btn") ||
              target.closest("#mozaika-essentials-context-menu")));

        if (!clickedInsideDrawer) {
          this.closeDrawerPopover();
        }
      }

      // 3. Editor Popover outside-click handling
      if (this._editorOpen) {
        const editor = this.doc.getElementById("mozaika-essentials-editor-popover");
        const clickedInsideEditor =
          (editor && (editor.contains(target) || path.includes(editor))) ||
          (typeof target.closest === "function" && target.closest("#mozaika-essentials-editor-popover"));

        if (!clickedInsideEditor) {
          this.closeEditorPopover();
        }
      }
    }

    /* ========================================================================
       6. Smart URL Locking (Same-Domain / Strict Exact-URL / Off) & Drift Pill
       ======================================================================== */

    getEffectiveLockModeForTab(tab) {
      if (!tab) return "off";
      const app = this.findAppForTab(tab);
      if (app) {
        return app.urlLockMode === "inherit" ? this.urlLockMode : app.urlLockMode;
      }
      if (tab.pinned || tab.getAttribute?.("pinned") === "true") {
        return this.urlLockMode;
      }
      return "off";
    }

    getLockedUrlForTab(tab) {
      if (!tab) return "";
      const app = this.findAppForTab(tab);
      if (app && app.url && !app.url.startsWith("about:") && !app.url.startsWith("chrome:")) {
        return app.url;
      }
      const attr = tab.getAttribute?.("mozaika-locked-url") || "";
      if (attr && !attr.startsWith("about:") && !attr.startsWith("chrome:")) {
        return attr;
      }
      return "";
    }

    isLikelyAuthUrl(urlStr) {
      try {
        const s = String(urlStr || "").trim();
        let host = "";
        const UrlCtor = typeof URL === "function" ? URL : this.win?.URL;
        if (UrlCtor) {
          host = new UrlCtor(s).hostname.toLowerCase();
        } else {
          const m = s.match(/^https?:\/\/([^\/:?#]+)/i);
          host = m ? m[1].toLowerCase() : "";
        }
        if (
          host === "accounts.google.com" ||
          host === "login.microsoftonline.com" ||
          host === "login.live.com" ||
          host === "appleid.apple.com" ||
          host === "id.atlassian.com" ||
          host.endsWith(".auth0.com") ||
          host.endsWith(".okta.com") ||
          host.startsWith("auth.") ||
          host.startsWith("sso.") ||
          host.startsWith("oauth.")
        ) {
          return true;
        }
      } catch (_) {}
      return false;
    }

    /**
     * Evaluates whether navigating `tab` to `targetUrl` should be blocked by URL Lock
     * and routed to a New Tab or Floating Peek Window instead.
     */
    shouldInterceptLockedNavigation(tab, targetUrl) {
      if (!tab || !targetUrl) return false;
      const urlStr = String(targetUrl).trim();
      if (
        !urlStr ||
        urlStr.startsWith("javascript:") ||
        urlStr.startsWith("mailto:") ||
        urlStr.startsWith("tel:") ||
        urlStr.startsWith("#") ||
        urlStr.startsWith("data:") ||
        urlStr.startsWith("blob:") ||
        urlStr.startsWith("chrome:") ||
        urlStr.startsWith("about:")
      ) {
        return false;
      }

      if (!/^https?:\/\//i.test(urlStr)) return false;
      if (this.isLikelyAuthUrl(urlStr)) return false;

      const mode = this.getEffectiveLockModeForTab(tab);
      if (mode === "off") return false;

      const lockedUrl = this.getLockedUrlForTab(tab);
      if (!lockedUrl) return false;

      if (mode === "strict") {
        return (
          this.normalizeComparableUrl(urlStr) !==
          this.normalizeComparableUrl(lockedUrl)
        );
      }

      if (mode === "domain") {
        const targetBase = this.getBaseDomain(urlStr);
        const lockedBase = this.getBaseDomain(lockedUrl);
        return Boolean(targetBase && lockedBase && targetBase !== lockedBase);
      }

      return false;
    }

    /**
     * Routes an intercepted external link from a URL-locked Essential App into either
     * a Floating Peek Window or a New Normal Tab.
     */
    handleLockedExternalNavigation(targetUrl, options = {}) {
      if (!targetUrl) return;
      if (this.externalLinkTarget === "peek" && this.peekEnabled) {
        this.openPeek(targetUrl, {
          ...options,
          trigger: options.trigger || "essential-lock",
        });
        this.win.gMozaikaSpatial?.showStatusToast?.("URL Locked · Opened External Link in Glance");
        return;
      }

      if (this.win.gBrowser) {
        let newTab = null;
        const sourceTab = options.sourceTab || this.win.gBrowser.selectedTab || null;
        const ucId = Number(
          options.userContextId ??
            sourceTab?.getAttribute?.("usercontextid") ??
            sourceTab?.userContextId ??
            0
        ) || 0;
        const tabOpts = ucId > 0 ? { inBackground: false, userContextId: ucId } : { inBackground: false };
        if (typeof this.win.gBrowser.addTrustedTab === "function") {
          newTab = this.win.gBrowser.addTrustedTab(targetUrl, tabOpts);
        } else if (typeof this.win.gBrowser.addTab === "function") {
          newTab = this.win.gBrowser.addTab(targetUrl, tabOpts);
        }
        if (newTab) {
          if (ucId > 0 && !newTab.getAttribute?.("usercontextid")) {
            newTab.setAttribute?.("usercontextid", String(ucId));
          }
          this.win.gBrowser.selectedTab = newTab;
        }
        this.win.gMozaikaSpatial?.showStatusToast?.("URL Locked · Opened External Link in New Tab");
      }
    }

    findAnchorFromEvent(event) {
      if (!event) return null;
      const isLinkEl = (node) => {
        if (!node || (node.nodeType && node.nodeType !== 1)) return false;
        const tag = String(node.localName || node.tagName || "").toLowerCase();
        if (tag && tag !== "a" && tag !== "area") return false;
        return Boolean(
          tag === "a" || tag === "area"
            ? node.hasAttribute?.("href") ||
              node.hasAttribute?.("xlink:href") ||
              node.href?.baseVal ||
              node.href
            : false
        );
      };

      if (typeof event.composedPath === "function") {
        try {
          const path = event.composedPath();
          if (Array.isArray(path)) {
            for (const node of path) {
              if (isLinkEl(node)) return node;
              if (node?.nodeType === 3 && isLinkEl(node.parentElement)) {
                return node.parentElement;
              }
            }
          }
        } catch (_) {}
      }

      const starts = [event.originalTarget, event.target].filter(Boolean);
      for (const start of starts) {
        let cur = start.nodeType === 3 ? (start.parentElement || start.parentNode) : start;
        let steps = 0;
        while (cur && steps < 64) {
          steps++;
          if (isLinkEl(cur)) return cur;
          const closest = cur.closest?.("a[href]") || cur.closest?.("area[href]");
          if (closest) return closest;
          cur = cur.parentElement || cur.parentNode || cur.getRootNode?.()?.host || null;
        }
      }
      return null;
    }

    onContentAreaClick(event) {
      if (!event || event.defaultPrevented || event.button !== 0) return;

      const activeTab = this.win.gBrowser?.selectedTab || null;
      const anchor = this.findAnchorFromEvent(event);
      if (!anchor) return;

      const rawHref = String(
        anchor.getAttribute?.("href") ||
          anchor.getAttribute?.("xlink:href") ||
          anchor.href?.baseVal ||
          anchor.href ||
          ""
      ).trim();
      if (
        !rawHref ||
        rawHref.startsWith("#") ||
        rawHref.startsWith("javascript:") ||
        rawHref.startsWith("mailto:") ||
        rawHref.startsWith("tel:")
      ) {
        return;
      }

      let resolvedUrl = rawHref;
      try {
        const UrlCtor = typeof URL === "function" ? URL : this.win?.URL;
        const base =
          anchor.ownerDocument?.location?.href ||
          activeTab?.linkedBrowser?.currentURI?.spec ||
          this.getLockedUrlForTab(activeTab);
        if (UrlCtor) {
          resolvedUrl = base ? new UrlCtor(rawHref, base).href : rawHref;
        } else if (/^[a-zA-Z]+:\/\//.test(String(anchor.href || ""))) {
          resolvedUrl = String(anchor.href);
        }
      } catch (_) {
        if (/^[a-zA-Z]+:\/\//.test(String(anchor.href || ""))) {
          resolvedUrl = String(anchor.href);
        }
      }

      const rect = anchor.getBoundingClientRect?.() || {
        left: event.clientX || 0,
        top: event.clientY || 0,
        width: 0,
        height: 0,
      };
      const originRect = {
        left: Number(rect.left) || 0,
        top: Number(rect.top) || 0,
        width: Number(rect.width) || 0,
        height: Number(rect.height) || 0,
      };
      const linkTitle = String(anchor.textContent || "").trim().slice(0, 120);

      if (this.peekEnabled && this.matchesPeekModifier(event)) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
        this.openPeek(resolvedUrl, {
          title: linkTitle,
          originRect,
          trigger: "alt-click",
          sourceTab: activeTab,
        });
        return;
      }

      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;

      // In minimized Picture-in-Picture Glance mode, plain left clicks on parent-page links
      // swap the URL inside the mini Glance window seamlessly instead of leaving the parent page.
      if (this.isPeekMinimized) {
        const peekOverlay = this.doc.getElementById("mozaika-peek-overlay");
        const clickedInsidePeek =
          Boolean(event.target?.closest?.("#mozaika-peek-overlay")) ||
          Boolean(peekOverlay && this.peekBrowser && event.target?.ownerDocument === this.peekBrowser.contentDocument);
        if (!clickedInsidePeek && !anchor.hasAttribute?.("download")) {
          const isSamePageHash = (() => {
            try {
              const curHref = anchor.ownerDocument?.location?.href || activeTab?.linkedBrowser?.currentURI?.spec;
              if (!curHref || !resolvedUrl) return false;
              const tUrl = new URL(resolvedUrl);
              const cUrl = new URL(curHref);
              return (
                Boolean(tUrl.hash) &&
                tUrl.origin === cUrl.origin &&
                tUrl.pathname === cUrl.pathname &&
                tUrl.search === cUrl.search
              );
            } catch (_) {
              return false;
            }
          })();
          if (!isSamePageHash) {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation?.();
            this.updateMinimizedPeek(resolvedUrl, {
              title: linkTitle,
              originRect,
              trigger: "minimized-parent-click",
              sourceTab: activeTab,
            });
            return;
          }
        }
      }

      if (!activeTab) return;

      const isPinnedTab = Boolean(
        activeTab.pinned || activeTab.getAttribute?.("pinned") === "true"
      );
      const anchorTarget = String(anchor.getAttribute?.("target") || "").trim().toLowerCase();
      const opensNewTabContext = Boolean(
        anchorTarget &&
          anchorTarget !== "_self" &&
          anchorTarget !== "_top" &&
          anchorTarget !== "_parent"
      );

      if (
        isPinnedTab &&
        opensNewTabContext &&
        this.peekEnabled &&
        this.externalLinkTarget === "peek" &&
        this.isHttpRedirectUrl(resolvedUrl)
      ) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
        this.openPeek(resolvedUrl, {
          title: linkTitle,
          originRect,
          trigger: "pinned-redirect",
          sourceTab: activeTab,
        });
        return;
      }

      const mode = this.getEffectiveLockModeForTab(activeTab);
      if (mode === "off") return;

      if (this.shouldInterceptLockedNavigation(activeTab, resolvedUrl)) {
        event.preventDefault();
        event.stopPropagation();
        this.handleLockedExternalNavigation(resolvedUrl, {
          title: linkTitle,
          originRect,
          trigger: "essential-lock",
          sourceTab: activeTab,
        });
      }
    }

    isHttpRedirectUrl(url) {
      const s = String(url || "").trim();
      return /^https?:\/\//i.test(s);
    }

    syncPinnedGlanceSharedState() {
      try {
        const svc = this.getServices?.() || this.win.Services;
        const shared = svc?.ppmm?.sharedData;
        if (!shared?.set) return;

        const tabsMap = {};
        const peekBrowserIds = [];
        let anyEnabled = false;

        const wins = [];
        try {
          const enumWins = svc?.wm?.getEnumerator?.("navigator:browser");
          if (enumWins) {
            while (enumWins.hasMoreElements()) {
              wins.push(enumWins.getNext());
            }
          }
        } catch (_) {}
        if (!wins.length && this.win) wins.push(this.win);

        for (const w of wins) {
          const isSelfWin =
            w === this.win ||
            (w && this.win && (w.document === this.win.document || w.gBrowser === this.win.gBrowser));
          const mgr = isSelfWin ? (this._destroyed ? null : this) : w?.gMozaikaPinPeek;
          if (!mgr || mgr._destroyed) continue;
          const winEnabled = Boolean(mgr.peekEnabled && mgr.externalLinkTarget === "peek");
          if (winEnabled) anyEnabled = true;

          const pBcId =
            mgr.peekBrowser?.browsingContext?.browserId ??
            mgr.peekBrowser?.browsingContext?.top?.id;
          if (pBcId != null && pBcId !== "") {
            const s = String(pBcId);
            if (!peekBrowserIds.includes(s)) peekBrowserIds.push(s);
          }

          if (!winEnabled) continue;
          const gB = w.gBrowser;
          if (!gB?.tabs) continue;
          for (const tab of Array.from(gB.tabs)) {
            if (!tab || tab.closing) continue;
            if (!tab.pinned && tab.getAttribute?.("pinned") !== "true") continue;
            const lb = tab.linkedBrowser;
            const bcId = lb?.browsingContext?.browserId ?? lb?.browsingContext?.top?.id ?? lb?.browserId;
            if (bcId == null || bcId === "") continue;
            const rawLocked = mgr.getLockedUrlForTab(tab) || lb?.currentURI?.spec || "";
            const lockedUrl =
              rawLocked && !rawLocked.startsWith("about:") && !rawLocked.startsWith("chrome:")
                ? rawLocked
                : "";
            tabsMap[String(bcId)] = {
              lockMode: mgr.getEffectiveLockModeForTab(tab),
              lockedUrl,
              baseDomain: lockedUrl ? mgr.getBaseDomain(lockedUrl) : "",
            };
          }
        }

        const payload = {
          enabled: anyEnabled && Object.keys(tabsMap).length > 0,
          peekBrowserIds,
          tabs: tabsMap,
        };
        const sig = JSON.stringify(payload);
        if (sig === this._lastPinnedGlanceSig) return;
        this._lastPinnedGlanceSig = sig;
        shared.set("mozaika:pinnedGlance", payload);
        shared.flush?.();
      } catch (_) {}
    }

    shouldDivertPinnedNewTabToGlance(sourceTab, url, where, params = {}) {
      if (!this.peekEnabled || this.externalLinkTarget !== "peek") return false;
      if (this._bypassPinnedGlanceDepth > 0) return false;
      if (!sourceTab || sourceTab.closing) return false;
      if (!sourceTab.pinned && sourceTab.getAttribute?.("pinned") !== "true") return false;
      if (where && where !== "tab") return false;
      if (!this.isHttpRedirectUrl(url)) return false;
      if (
        params?.fromChrome ||
        params?.inBackground ||
        params?.mozaikaBypassPinnedGlance ||
        params?.mozaikaFromGlanceExpand ||
        params?.mozaikaEssential
      ) {
        return false;
      }
      return true;
    }

    isPeekOverlayVisible() {
      const overlay = this.doc.getElementById("mozaika-peek-overlay");
      return Boolean(overlay?.classList?.contains?.("open") && !this.isPeekMinimized);
    }

    resolveLockedCurrentNav(url, where, params = {}) {
      if (where !== "current" || params?.mozaikaAllowLockedCurrent) {
        return null;
      }
      const gB = this.win?.gBrowser;
      if (!gB) return null;
      const targetTab =
        (params?.targetBrowser && gB.getTabForBrowser?.(params.targetBrowser)) ||
        gB.selectedTab ||
        null;
      if (
        !targetTab ||
        targetTab.closing ||
        (!targetTab.pinned && targetTab.getAttribute?.("pinned") !== "true")
      ) {
        return null;
      }

      const mode = this.getEffectiveLockModeForTab(targetTab);
      if (mode === "off") return null;

      const urlStr = typeof url === "string" ? url.trim() : String(url?.spec || "").trim();
      if (!urlStr) return null;

      const isSettingsAbout = /^about:(preferences|settings|addons|config|mozaika|downloads|debugging|profiles|support)/i.test(
        urlStr
      );
      if (!isSettingsAbout && !this.shouldInterceptLockedNavigation(targetTab, urlStr)) {
        return null;
      }

      const nextParams = { ...(params || {}), inBackground: false, mozaikaBypassPinnedGlance: true };
      delete nextParams.targetBrowser;
      delete nextParams.avoidBrowserFocus;

      // #prepareAddressbarLoad() writes the typed URL onto the current pinned browser's
      // userTypedValue before calling openLinkIn/openTrustedLinkIn. Clear it and revert
      // gURLBar so the pinned Essential tab never displays the redirected URL in its bar.
      const sourceBrowser = params?.targetBrowser || targetTab.linkedBrowser || null;
      const activeBrowser = gB.selectedBrowser || gB.selectedTab?.linkedBrowser || null;
      if (sourceBrowser) {
        try {
          sourceBrowser.userTypedValue = null;
        } catch (_) {}
      }
      if (
        (!sourceBrowser || sourceBrowser === activeBrowser) &&
        typeof this.win?.gURLBar?.handleRevert === "function"
      ) {
        try {
          this.win.gURLBar.handleRevert();
        } catch (_) {}
      }

      return {
        where: "tab",
        params: nextParams,
        intercepted: true,
      };
    }

    hookPinnedRedirectInterception() {
      if (!this._origPinnedLinkFns) {
        this._origPinnedLinkFns = new Map();
      }

      // Explicit user new-tab actions in Firefox — middle-click / Ctrl+Click
      // (ClickHandlerParent), right-click -> "Open Link in New Tab" / Container / Split View
      // (nsContextMenu), bookmarks, history, URL bar — all route through openLinkIn /
      // openWebLinkIn / openTrustedLinkIn / URILoadingHelper.openLinkIn.
      // Never divert these into Glance: wrap them with a bypass guard so any tab they open
      // stays a real tab even when browser.tabs.loadInBackground is false.
      // Additionally, when navigating `where === "current"` from the address bar / chrome
      // while on a URL-locked Essential pinned tab, route off-domain (or off-URL in Strict mode)
      // navigations directly into a New Normal Tab so the pinned Essential stays untouched
      // (Arc / Zen style) and never reloads or loops into Glance.
      const resolveMgrForWin = (targetWin) =>
        targetWin === this.win ||
        (targetWin &&
          this.win &&
          (targetWin.document === this.win.document || targetWin.gBrowser === this.win.gBrowser))
          ? this
          : targetWin?.gMozaikaPinPeek;

      const runWithPinnedGlanceBypass = (targetWin, invoke) => {
        const mgr = resolveMgrForWin(targetWin);
        if (!mgr) return invoke();
        mgr._bypassPinnedGlanceDepth = (mgr._bypassPinnedGlanceDepth || 0) + 1;
        try {
          return invoke();
        } finally {
          mgr._bypassPinnedGlanceDepth = Math.max(0, (mgr._bypassPinnedGlanceDepth || 1) - 1);
        }
      };

      for (const fnName of ["openWebLinkIn", "openLinkIn", "openTrustedLinkIn"]) {
        const origFn = this.win[fnName];
        if (typeof origFn !== "function" || origFn._mozaikaPinnedGlanceWrapped) continue;
        this._origPinnedLinkFns.set(fnName, origFn);
        const wrapped = (url, where, params = {}, ...rest) => {
          const redirected = this.resolveLockedCurrentNav(url, where, params);
          const effWhere = redirected ? redirected.where : where;
          const effParams = redirected ? redirected.params : params;
          return runWithPinnedGlanceBypass(this.win, () => {
            const res = origFn.call(this.win, url, effWhere, effParams, ...rest);
            if (redirected?.intercepted) {
              this.win.gMozaikaSpatial?.showStatusToast?.("URL Locked · Opened in New Tab");
            }
            return res;
          });
        };
        wrapped._mozaikaPinnedGlanceWrapped = true;
        if (origFn._mozaikaWsHooked) wrapped._mozaikaWsHooked = true;
        if (origFn._mozaikaWrapped) wrapped._mozaikaWrapped = true;
        this.win[fnName] = wrapped;
      }

      if (typeof ChromeUtils !== "undefined" && ChromeUtils?.importESModule) {
        for (const spec of [
          "resource:///modules/URILoadingHelper.sys.mjs",
          "moz-src:///browser/modules/URILoadingHelper.sys.mjs",
        ]) {
          try {
            const mod = ChromeUtils.importESModule(spec);
            const ulh = mod?.URILoadingHelper;
            if (ulh && typeof ulh.openLinkIn === "function" && !ulh.openLinkIn._mozaikaPinnedGlanceWrapped) {
              const origUlh = ulh.openLinkIn.bind(ulh);
              const wrappedUlh = (targetWindow, url, where, params = {}) => {
                const targetWin = targetWindow || this.win;
                const mgr = resolveMgrForWin(targetWin);
                const redirected = mgr?.resolveLockedCurrentNav?.(url, where, params);
                const effWhere = redirected ? redirected.where : where;
                const effParams = redirected ? redirected.params : params;
                return runWithPinnedGlanceBypass(targetWin, () => {
                  const res = origUlh(targetWindow, url, effWhere, effParams);
                  if (redirected?.intercepted) {
                    targetWin?.gMozaikaSpatial?.showStatusToast?.("URL Locked · Opened in New Tab");
                  }
                  return res;
                });
              };
              wrappedUlh._mozaikaPinnedGlanceWrapped = true;
              if (ulh.openLinkIn._mozaikaWsHooked) wrappedUlh._mozaikaWsHooked = true;
              ulh.openLinkIn = wrappedUlh;
              break;
            }
          } catch (_) {}
        }
      }

      // Track page-initiated new-tab redirects from pinned tabs (window.open("_blank"),
      // target="_blank" with rel="noopener", form target="_blank", synthetic anchor.click()).
      // Gecko routes these through browserDOMWindow.openURIInFrame / createContentWindowInFrame,
      // NOT openLinkIn — cleanly separating them from middle-click and context-menu opens.
      try {
        const bdw = this.win.browserDOMWindow;
        const classifyFrameOpen = (aURI, aParams, aWhere, aFlags) => {
          const OPEN_NEWTAB =
            (typeof Ci !== "undefined" && Ci.nsIBrowserDOMWindow?.OPEN_NEWTAB) || 3;
          const OPEN_NEWTAB_FOREGROUND =
            (typeof Ci !== "undefined" && Ci.nsIBrowserDOMWindow?.OPEN_NEWTAB_FOREGROUND) || 6;
          const OPEN_EXTERNAL =
            (typeof Ci !== "undefined" && Ci.nsIBrowserDOMWindow?.OPEN_EXTERNAL) || 1;
          const isExternal = Boolean(Number(aFlags || 0) & OPEN_EXTERNAL);
          if (isExternal) return { fromGlance: false };
          const gB = this.win?.gBrowser;
          const openerBrowser = aParams?.openerBrowser || null;
          const isGlanceOpener = Boolean(
            (openerBrowser && openerBrowser === this.peekBrowser) ||
              (!openerBrowser &&
                this.isPeekOverlayVisible() &&
                !(this._bypassPinnedGlanceDepth > 0))
          );
          if (isGlanceOpener) {
            this._lastGlanceOpenURIInFrame = {
              uri: aURI?.spec || "",
              time: Date.now(),
            };
            return { fromGlance: true };
          }
          if (aWhere !== OPEN_NEWTAB && aWhere !== OPEN_NEWTAB_FOREGROUND) {
            return { fromGlance: false };
          }
          if (
            !this.peekEnabled ||
            this.externalLinkTarget !== "peek" ||
            this._bypassPinnedGlanceDepth > 0
          ) {
            return { fromGlance: false };
          }
          const srcTab =
            (openerBrowser && gB?.getTabForBrowser?.(openerBrowser)) ||
            gB?.selectedTab ||
            null;
          if (
            srcTab &&
            !srcTab.closing &&
            (srcTab.pinned || srcTab.getAttribute?.("pinned") === "true")
          ) {
            this._lastPinnedOpenURIInFrame = {
              tab: srcTab,
              uri: aURI?.spec || "",
              time: Date.now(),
            };
          }
          return { fromGlance: false };
        };

        if (
          bdw &&
          typeof bdw.openURIInFrame === "function" &&
          !bdw.openURIInFrame._mozaikaPinnedGlanceWrapped
        ) {
          const origOpenURIInFrame = bdw.openURIInFrame.bind(bdw);
          this._origOpenURIInFrame = bdw.openURIInFrame;
          const wrappedOpenURIInFrame = (aURI, aParams, aWhere, aFlags, aNextTabParentId, aName) => {
            const { fromGlance } = classifyFrameOpen(aURI, aParams, aWhere, aFlags);
            if (fromGlance) {
              this._openFromGlanceDepth = (this._openFromGlanceDepth || 0) + 1;
              try {
                return origOpenURIInFrame(aURI, aParams, aWhere, aFlags, aNextTabParentId, aName);
              } finally {
                this._openFromGlanceDepth = Math.max(0, (this._openFromGlanceDepth || 1) - 1);
              }
            }
            return origOpenURIInFrame(aURI, aParams, aWhere, aFlags, aNextTabParentId, aName);
          };
          wrappedOpenURIInFrame._mozaikaPinnedGlanceWrapped = true;
          bdw.openURIInFrame = wrappedOpenURIInFrame;
        }

        if (
          bdw &&
          typeof bdw.createContentWindowInFrame === "function" &&
          !bdw.createContentWindowInFrame._mozaikaPinnedGlanceWrapped
        ) {
          const origCreateContentWindowInFrame = bdw.createContentWindowInFrame.bind(bdw);
          this._origCreateContentWindowInFrame = bdw.createContentWindowInFrame;
          const wrappedCreateContentWindowInFrame = (
            aURI,
            aParams,
            aWhere,
            aFlags,
            aName
          ) => {
            const { fromGlance } = classifyFrameOpen(aURI, aParams, aWhere, aFlags);
            if (fromGlance) {
              this._openFromGlanceDepth = (this._openFromGlanceDepth || 0) + 1;
              try {
                return origCreateContentWindowInFrame(aURI, aParams, aWhere, aFlags, aName);
              } finally {
                this._openFromGlanceDepth = Math.max(0, (this._openFromGlanceDepth || 1) - 1);
              }
            }
            return origCreateContentWindowInFrame(aURI, aParams, aWhere, aFlags, aName);
          };
          wrappedCreateContentWindowInFrame._mozaikaPinnedGlanceWrapped = true;
          bdw.createContentWindowInFrame = wrappedCreateContentWindowInFrame;
        }
      } catch (_) {}
    }

    watchPinnedChildTabRedirect(newTab, openerTab, pendingHintUrl = "") {
      const gB = this.win?.gBrowser;
      if (
        !newTab ||
        !openerTab ||
        !gB ||
        newTab._mozaikaDivertedToGlance ||
        newTab._mozaikaOpenedFromGlance ||
        this._openFromGlanceDepth > 0
      ) {
        return;
      }

      const divertNow = (targetUrl) => {
        if (
          !targetUrl ||
          !this.isHttpRedirectUrl(targetUrl) ||
          newTab.closing ||
          newTab._mozaikaDivertedToGlance ||
          this._bypassPinnedGlanceDepth > 0 ||
          !this.peekEnabled ||
          this.externalLinkTarget !== "peek"
        ) {
          return false;
        }
        // Only divert foreground redirects/new-page opens; leave deliberate background
        // Ctrl+Click / Middle-click tabs untouched.
        if (gB.selectedTab && gB.selectedTab !== newTab) {
          return false;
        }
        newTab._mozaikaDivertedToGlance = true;
        const ucId =
          Number(
            openerTab.getAttribute?.("usercontextid") ??
              openerTab.userContextId ??
              newTab.getAttribute?.("usercontextid") ??
              0
          ) || 0;
        if (!openerTab.closing) {
          try {
            gB.selectedTab = openerTab;
          } catch (_) {}
        }
        this.openPeek(targetUrl, {
          sourceTab: openerTab,
          userContextId: ucId,
          trigger: "pinned-redirect",
        });
        const removeTempTab = () => {
          if (!newTab || newTab.closing) return;
          try {
            gB.removeTab(newTab, { animate: false, mozaikaForceRemove: true });
          } catch (_) {}
        };
        if (typeof this.win.setTimeout === "function") {
          this.win.setTimeout(removeTempTab, 0);
        } else {
          removeTempTab();
        }
        return true;
      };

      const initialSpec = newTab.linkedBrowser?.currentURI?.spec || pendingHintUrl || "";
      if (this.isHttpRedirectUrl(initialSpec)) {
        if (gB.selectedTab === newTab) {
          divertNow(initialSpec);
          return;
        }
        if (typeof this.win.setTimeout === "function") {
          this.win.setTimeout(() => {
            if (!newTab.closing && gB.selectedTab === newTab) {
              divertNow(newTab.linkedBrowser?.currentURI?.spec || initialSpec);
            }
          }, 0);
          return;
        }
      }

      const browser = newTab.linkedBrowser;
      let cleaned = false;
      let timerId = null;

      const tabsListener = {
        onLocationChange: (aBrowser, _wp, _req, aLocationURI) => {
          if (aBrowser !== newTab.linkedBrowser) return;
          const spec = aLocationURI?.spec || aBrowser?.currentURI?.spec || "";
          if (this.isHttpRedirectUrl(spec)) {
            if (divertNow(spec)) {
              cleanup();
            }
          }
        },
        onStateChange: (aBrowser, _wp, aRequest) => {
          if (aBrowser !== newTab.linkedBrowser) return;
          const spec = aRequest?.URI?.spec || aBrowser?.currentURI?.spec || "";
          if (this.isHttpRedirectUrl(spec)) {
            if (divertNow(spec)) {
              cleanup();
            }
          }
        },
      };
      const directListener = {
        onLocationChange: (_wp, _req, locationURI) => {
          const spec = locationURI?.spec || browser?.currentURI?.spec || "";
          if (this.isHttpRedirectUrl(spec)) {
            if (divertNow(spec)) {
              cleanup();
            }
          }
        },
        onStateChange: (_wp, req) => {
          const spec = req?.URI?.spec || browser?.currentURI?.spec || "";
          if (this.isHttpRedirectUrl(spec)) {
            if (divertNow(spec)) {
              cleanup();
            }
          }
        },
      };

      let usedTabsListener = false;
      let usedDirectListener = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        this._pinnedRedirectWatchers.delete(cleanup);
        if (timerId !== null) {
          try {
            this.win.clearTimeout?.(timerId);
          } catch (_) {}
          timerId = null;
        }
        if (usedTabsListener) {
          try {
            gB.removeTabsProgressListener?.(tabsListener);
          } catch (_) {}
        }
        if (usedDirectListener) {
          try {
            browser?.removeProgressListener?.(directListener);
          } catch (_) {}
        }
        try {
          newTab.removeEventListener?.("TabClose", cleanup);
        } catch (_) {}
      };
      this._pinnedRedirectWatchers.add(cleanup);

      if (typeof gB.addTabsProgressListener === "function") {
        try {
          gB.addTabsProgressListener(tabsListener);
          usedTabsListener = true;
        } catch (_) {}
      } else if (browser && typeof browser.addProgressListener === "function") {
        try {
          browser.addProgressListener(directListener);
          usedDirectListener = true;
        } catch (_) {}
      }

      if (!usedTabsListener && !usedDirectListener) {
        cleanup();
        return;
      }

      try {
        newTab.addEventListener?.("TabClose", cleanup, { once: true });
      } catch (_) {}

      if (typeof this.win.setTimeout === "function") {
        timerId = this.win.setTimeout(() => {
          const lateSpec = newTab.linkedBrowser?.currentURI?.spec || "";
          if (this.isHttpRedirectUrl(lateSpec)) {
            divertNow(lateSpec);
          }
          cleanup();
        }, 2500);
      }
    }

    loadUrlIntoTab(tab, url) {
      if (!tab || !url) return;
      try {
        const svc = this.getServices();
        if (svc?.io && tab.linkedBrowser?.loadURI) {
          tab.linkedBrowser.loadURI(svc.io.newURI(url), {
            triggeringPrincipal: svc.scriptSecurityManager.getSystemPrincipal(),
          });
        } else if (tab.linkedBrowser) {
          tab.linkedBrowser.currentURI = { spec: url };
        }
      } catch (e) {
        console.warn("[Mozaika Essentials] loadUrlIntoTab warning:", e);
      }
    }

    recordInitialPinnedUrls() {
      if (!this.win.gBrowser?.tabs) return;
      for (const tab of this.win.gBrowser.tabs) {
        if (tab.pinned) {
          const locked = tab.getAttribute?.("mozaika-locked-url");
          if (locked && (locked.startsWith("about:") || locked.startsWith("chrome:"))) {
            tab.removeAttribute("mozaika-locked-url");
          }
          if (!tab.getAttribute("mozaika-locked-url")) {
            const spec = tab.linkedBrowser?.currentURI?.spec;
            if (spec && !spec.startsWith("about:") && !spec.startsWith("chrome:")) {
              tab.setAttribute("mozaika-locked-url", spec);
            }
          }
        }
      }
    }

    onTabSelect() {
      const activeSel = this.win.gBrowser?.selectedTab || null;
      if (
        activeSel &&
        activeSel.linkedPanel &&
        !activeSel.hasAttribute?.("discarded")
      ) {
        this._hibernatingTabs.delete(activeSel);
      }
      this.checkActivePinnedTabDrift();
      this.renderEssentialsDock();
      if (this._drawerOpen) this.renderDrawerContent();
      this.syncPinnedGlanceSharedState();
      if (this.isPeekMinimized) {
        const sel = this.win.gBrowser?.selectedTab || null;
        if (sel && !sel.closing) {
          this.peekSourceTab = sel;
        }
        this.syncPeekPiPSharedState();
      }
    }

    onTabPinned(event) {
      const tab = event?.target;
      if (!tab) return;
      const spec = tab.linkedBrowser?.currentURI?.spec;
      if (spec && !spec.startsWith("about:") && !spec.startsWith("chrome:")) {
        tab.setAttribute("mozaika-locked-url", spec);
        if (!this._suppressTabUnpinRemove) {
          this.pinTabToEssentials(tab);
        }
      } else {
        this.renderEssentialsDock();
      }
      this.syncPinnedGlanceSharedState();
    }

    onTabUnpinned(event) {
      const tab = event?.target;
      if (!tab || this._suppressTabUnpinRemove) return;
      const app = this.findAppForTab(tab);
      if (app) {
        this.unpinEssentialApp(app.id);
      }
      this.syncPinnedGlanceSharedState();
    }

    onTabOpen(event) {
      const newTab = event?.target;
      const mayAffectEssentials = Boolean(
        !newTab ||
          newTab.pinned ||
          newTab.getAttribute?.("pinned") === "true" ||
          newTab.hasAttribute?.("mozaika-essential-id") ||
          newTab.getAttribute?.("mozaika-essential") === "true" ||
          newTab._mozaikaEssentialId
      );
      if (mayAffectEssentials) {
        this.renderEssentialsDock();
      }
      const recentGlanceOpen =
        this._lastGlanceOpenURIInFrame &&
        Date.now() - this._lastGlanceOpenURIInFrame.time < 500
          ? this._lastGlanceOpenURIInFrame
          : null;
      const recentFrameOpen =
        this._lastPinnedOpenURIInFrame &&
        Date.now() - this._lastPinnedOpenURIInFrame.time < 500
          ? this._lastPinnedOpenURIInFrame
          : null;
      const isPeekVisible = this.isPeekOverlayVisible();
      const openedFromGlance = Boolean(
        newTab &&
          !newTab.closing &&
          !newTab.pinned &&
          newTab.getAttribute?.("pinned") !== "true" &&
          !newTab._mozaikaPinnedTab &&
          newTab.getAttribute?.("mozaika-split-mirror") !== "true" &&
          !newTab._mozaikaBypassPinnedGlance &&
          !newTab._mozaikaFromGlanceExpand &&
          (this._openFromGlanceDepth > 0 ||
            Boolean(recentGlanceOpen) ||
            (isPeekVisible && !recentFrameOpen && !(this._bypassPinnedGlanceDepth > 0)))
      );

      if (openedFromGlance) {
        this._lastGlanceOpenURIInFrame = null;
        newTab._mozaikaOpenedFromGlance = true;
        // Minimize the full-screen Glance card to PiP when it spawns a foreground child tab
        // (e.g., Google OAuth / target="_blank" sign-in) so the user can see and complete
        // sign-in without losing the Glance page or its window.opener context.
        if (typeof this.win.setTimeout === "function") {
          this.win.setTimeout(() => {
            if (
              !this._destroyed &&
              newTab &&
              !newTab.closing &&
              this.win.gBrowser?.selectedTab === newTab &&
              this.isPeekOverlayVisible()
            ) {
              this.minimizePeek();
            }
          }, 0);
        }
        this.syncPinnedGlanceSharedState();
        return;
      }

      if (
        newTab &&
        !newTab.closing &&
        !newTab.pinned &&
        newTab.getAttribute?.("pinned") !== "true" &&
        !newTab._mozaikaPinnedTab &&
        newTab.getAttribute?.("mozaika-split-mirror") !== "true" &&
        !newTab._mozaikaBypassPinnedGlance &&
        !newTab._mozaikaFromGlanceExpand &&
        !newTab._mozaikaOpenedFromGlance &&
        this.peekEnabled &&
        this.externalLinkTarget === "peek" &&
        !(this._bypassPinnedGlanceDepth > 0)
      ) {
        if (recentFrameOpen) {
          this._lastPinnedOpenURIInFrame = null;
        }
        const openerTab = newTab.openerTab || recentFrameOpen?.tab || null;
        const hintUrl = recentFrameOpen?.uri || "";
        if (
          openerTab &&
          openerTab !== newTab &&
          !openerTab.closing &&
          (openerTab.pinned || openerTab.getAttribute?.("pinned") === "true")
        ) {
          this.watchPinnedChildTabRedirect(newTab, openerTab, hintUrl);
        }
      }
      this.syncPinnedGlanceSharedState();
    }

    onTabClose(event) {
      const tab = event?.target;
      if (tab) {
        this._hibernatingTabs.delete(tab);
      }
      this.win.setTimeout(() => {
        this.renderEssentialsDock();
        if (this._drawerOpen) this.renderDrawerContent();
        this.syncPinnedGlanceSharedState();
      }, 20);
    }

    onTabDiscarded(event) {
      const tab = event?.target;
      if (tab) {
        this._hibernatingTabs.add(tab);
      }
      this.renderEssentialsDock();
      if (this._drawerOpen) this.renderDrawerContent();
    }

    onTabAttrModified(event) {
      const tab = event?.target;
      if (
        !tab ||
        (!tab.pinned &&
          tab.getAttribute?.("pinned") !== "true" &&
          !tab.hasAttribute?.("mozaika-essential-id") &&
          tab.getAttribute?.("mozaika-essential") !== "true" &&
          !tab._mozaikaEssentialId)
      ) {
        return;
      }
      const changed = event?.detail?.changed || [];
      if (
        changed.includes("image") ||
        changed.includes("label") ||
        changed.includes("busy") ||
        changed.includes("soundplaying") ||
        changed.includes("muted") ||
        changed.includes("activemedia-blocked")
      ) {
        const app = this.findAppForTab(tab);
        if (app && tab) {
          const fav = tab.getAttribute?.("image") || tab.image;
          if (
            fav &&
            (app.icon.endsWith("/favicon.ico") || app.icon.includes("defaultFavicon"))
          ) {
            app.icon = fav;
            this.saveAppsToPrefs();
          }
          this.renderEssentialsDock();
        }
      }
    }

    lockCurrentTabUrl() {
      const tab = this.win.gBrowser?.selectedTab;
      if (!tab) return;
      const spec = tab.linkedBrowser?.currentURI?.spec;
      if (!spec) return;
      tab.setAttribute("mozaika-locked-url", spec);
      const app = this.findAppForTab(tab);
      if (app) {
        app.url = spec;
        this.saveAppsToPrefs();
      }
      this.win.gMozaikaSpatial?.flashHUD?.(`Locked Home URL: ${this.getBaseDomain(spec)}`);
      this.checkActivePinnedTabDrift();
      this.renderEssentialsDock();
    }

    resetCurrentPinnedTab() {
      const tab = this.win.gBrowser?.selectedTab;
      if (!tab) return;
      const lockedUrl = this.getLockedUrlForTab(tab);
      if (!lockedUrl) {
        this.lockCurrentTabUrl();
        return;
      }
      this.loadUrlIntoTab(tab, lockedUrl);
      this.win.gMozaikaSpatial?.flashHUD?.("Reset to Locked Pinned URL");
      this.checkActivePinnedTabDrift();
      this.renderEssentialsDock();
    }

    _enforceLockedTabDriftOnce(tab, currentUrl, lockedUrl) {
      if (!tab || !currentUrl || !lockedUrl) return false;
      const normCur = this.normalizeComparableUrl(currentUrl);
      const prev = this._revertingLockByTab.get(tab);
      if (prev && prev.driftedUrl === normCur && Date.now() - prev.time < 15000) {
        return false;
      }
      this._revertingLockByTab.set(tab, {
        driftedUrl: normCur,
        lockedUrl: this.normalizeComparableUrl(lockedUrl),
        time: Date.now(),
      });
      this.loadUrlIntoTab(tab, lockedUrl);
      const alreadyShowingInPeek =
        this.isPeekOverlayVisible() &&
        this.peekUrl &&
        this.normalizeComparableUrl(this.peekUrl) === normCur;
      if (!alreadyShowingInPeek) {
        this.handleLockedExternalNavigation(currentUrl, { sourceTab: tab });
      }
      return true;
    }

    checkActivePinnedTabDrift() {
      // 1. Maintain mozaika-drifted attribute on live (non-lazy) pinned tabs for visual badges
      if (this.win.gBrowser?.tabs) {
        for (const t of this.win.gBrowser.tabs) {
          if (!t.pinned || !t.linkedPanel || t.hasAttribute?.("discarded") || t.hasAttribute?.("pending")) {
            if (t.hasAttribute?.("mozaika-drifted")) t.removeAttribute("mozaika-drifted");
            continue;
          }
          const a = this.findAppForTab(t);
          const isDrift = a ? this.isAppDrifted(a) : false;
          if (isDrift) {
            t.setAttribute?.("mozaika-drifted", "true");
          } else if (t.hasAttribute?.("mozaika-drifted")) {
            t.removeAttribute("mozaika-drifted");
          }
        }
      }

      const pill = this.doc.getElementById("mozaika-pin-drift-pill");
      if (!pill || !this.win.gBrowser) return;

      const tab = this.win.gBrowser.selectedTab;
      if (!tab) {
        pill.classList.remove("visible");
        return;
      }

      let lockedUrl = this.getLockedUrlForTab(tab);
      const currentUrl = tab.linkedBrowser?.currentURI?.spec || "";

      if (
        tab.pinned &&
        !lockedUrl &&
        currentUrl &&
        !currentUrl.startsWith("about:") &&
        !currentUrl.startsWith("chrome:")
      ) {
        tab.setAttribute("mozaika-locked-url", currentUrl);
        lockedUrl = currentUrl;
      }

      if (
        !lockedUrl ||
        !currentUrl ||
        lockedUrl.startsWith("about:") ||
        currentUrl.startsWith("about:") ||
        lockedUrl.startsWith("chrome:") ||
        currentUrl.startsWith("chrome:") ||
        this.normalizeComparableUrl(lockedUrl) === this.normalizeComparableUrl(currentUrl)
      ) {
        this._revertingLockByTab.delete(tab);
        pill.classList.remove("visible");
        return;
      }

      const mode = this.getEffectiveLockModeForTab(tab);

      // In domain lock mode or unlocked (off) mode, do NOT show a notification that you have drifted
      // and do NOT show options to restart and lock here. The user must be able to freely use the website.
      if (mode === "domain" || mode === "off") {
        if (mode === "domain" && this.shouldInterceptLockedNavigation(tab, currentUrl)) {
          this._enforceLockedTabDriftOnce(tab, currentUrl, lockedUrl);
        } else {
          this._revertingLockByTab.delete(tab);
        }
        pill.classList.remove("visible");
        return;
      }

      // If active URL lock is enforcing strict lock, enforce redirect once without looping
      if (mode === "strict" && this.shouldInterceptLockedNavigation(tab, currentUrl)) {
        this._enforceLockedTabDriftOnce(tab, currentUrl, lockedUrl);
        pill.classList.remove("visible");
        return;
      }

      this._revertingLockByTab.delete(tab);
      pill.classList.remove("visible");
    }

    /* ========================================================================
       7. Drift Pill & Floating Peek Window UI
       ======================================================================== */

    createUI() {
      const mainWindow = this.doc.getElementById("main-window") || this.doc.documentElement;

      if (!this.doc.getElementById("mozaika-pin-drift-pill")) {
        const pill = this.createHTML("div");
        pill.id = "mozaika-pin-drift-pill";
        this.setHTML(
          pill,
          `
          <span class="mozaika-drift-dot"></span>
          <span id="mozaika-drift-label">Reset to Locked URL</span>
          <button id="mozaika-drift-reset-btn" class="mozaika-pill-btn">Reset</button>
          <button id="mozaika-drift-relock-btn" class="mozaika-pill-btn secondary" title="Update Lock to Current URL">Lock Here</button>
          `
        );
        mainWindow.appendChild(pill);

        pill.querySelector("#mozaika-drift-reset-btn")?.addEventListener("click", () => {
          this.resetCurrentPinnedTab();
        });
        pill.querySelector("#mozaika-drift-relock-btn")?.addEventListener("click", () => {
          this.lockCurrentTabUrl();
        });
      }

      const existingOverlay = this.doc.getElementById("mozaika-peek-overlay");
      const existingExpand = this.doc.getElementById("mozaika-peek-rail-expand");
      if (
        existingOverlay &&
        (!existingExpand ||
          existingExpand.classList?.contains?.("primary") ||
          !existingOverlay.querySelector?.("#mozaika-peek-rail-split-right svg") ||
          !existingOverlay.querySelector?.("#mozaika-peek-rail-minimize svg"))
      ) {
        existingOverlay.remove();
      }

      if (!this.doc.getElementById("mozaika-peek-overlay")) {
        const overlay = this.createHTML("div");
        overlay.id = "mozaika-peek-overlay";
        this.setHTML(
          overlay,
          `
          <div class="mozaika-peek-shell" id="mozaika-peek-shell">
            <div class="mozaika-peek-card" id="mozaika-peek-card">
              <div class="mozaika-peek-pip-pill" id="mozaika-peek-pip-pill" title="Drag mini Glance window">
                <svg class="mozaika-peek-pip-grip" viewBox="0 0 12 12" width="11" height="11" fill="currentColor" aria-hidden="true"><circle cx="3" cy="3" r="1.1"/><circle cx="8" cy="3" r="1.1"/><circle cx="3" cy="6" r="1.1"/><circle cx="8" cy="6" r="1.1"/><circle cx="3" cy="9" r="1.1"/><circle cx="8" cy="9" r="1.1"/></svg>
                <span class="mozaika-peek-pip-domain" id="mozaika-peek-pip-domain">Glance</span>
              </div>
              <div class="mozaika-peek-header">
                <div class="mozaika-peek-nav-controls">
                  <button id="mozaika-peek-back" class="mozaika-peek-nav-btn" title="Back" aria-label="Back" disabled>&#x2039;</button>
                  <button id="mozaika-peek-forward" class="mozaika-peek-nav-btn" title="Forward" aria-label="Forward" disabled>&#x203A;</button>
                  <button id="mozaika-peek-reload" class="mozaika-peek-nav-btn" title="Reload Glance" aria-label="Reload Glance">&#x21BB;</button>
                </div>
                <div class="mozaika-peek-title-group">
                  <span class="mozaika-badge" id="mozaika-peek-badge">Glance</span>
                  <div class="mozaika-peek-url-pill" id="mozaika-peek-url-pill" title="Click to edit URL or search">
                    <span class="mozaika-peek-lock-icon" id="mozaika-peek-lock-icon"></span>
                    <span class="mozaika-peek-domain" id="mozaika-peek-domain"></span>
                    <span class="mozaika-peek-title-text" id="mozaika-peek-title-text"></span>
                    <input id="mozaika-peek-url-input" class="mozaika-peek-input" type="text" placeholder="Enter URL or search…" />
                  </div>
                </div>
                <div class="mozaika-peek-actions">
                  <button id="mozaika-peek-copy-url" class="mozaika-btn mozaika-peek-icon-btn" title="Copy Link">Copy</button>
                  <button id="mozaika-peek-promote-right" class="mozaika-btn" title="Split Right">Split Right</button>
                  <button id="mozaika-peek-promote-down" class="mozaika-btn" title="Split Below">Split Below</button>
                  <button id="mozaika-peek-expand-tab" class="mozaika-btn mozaika-btn-tonal" title="Expand to Full Tab (Alt+Enter)">Expand</button>
                  <button id="mozaika-peek-close" class="mozaika-btn mozaika-btn-primary" title="Close Glance (Esc)">Close</button>
                </div>
              </div>
              <div class="mozaika-peek-progress-track">
                <div class="mozaika-peek-progress-bar" id="mozaika-peek-progress-bar"></div>
              </div>
              <div class="mozaika-peek-body" id="mozaika-peek-body"></div>
            </div>
            <div class="mozaika-peek-side-rail" id="mozaika-peek-side-rail">
              <button id="mozaika-peek-rail-close" class="mozaika-peek-rail-btn" title="Close Glance (Esc)" aria-label="Close Glance">
                <svg viewBox="0 0 18 18" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M4.5 4.5L13.5 13.5M13.5 4.5L4.5 13.5"/></svg>
              </button>
              <button id="mozaika-peek-rail-minimize" class="mozaika-peek-rail-btn" title="Minimize to PiP" aria-label="Minimize to PiP">
                <svg class="mozaika-pip-icon-min" viewBox="0 0 18 18" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><rect x="2.25" y="3" width="13.5" height="12" rx="2.5"/><path d="M5.25 6L8.75 9.5M8.75 6.75V9.5H6"/><rect x="9.5" y="10" width="4.75" height="3.5" rx="1" fill="currentColor" stroke="none"/></svg>
                <svg class="mozaika-pip-icon-restore" viewBox="0 0 18 18" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.25" y="3" width="13.5" height="12" rx="2.5"/><path d="M12.5 5.5H8.75V9.25M12.5 5.5L8 10"/></svg>
              </button>
              <button id="mozaika-peek-rail-expand" class="mozaika-peek-rail-btn" title="Expand to Full Tab (Alt+Enter)" aria-label="Expand to Full Tab">
                <svg viewBox="0 0 18 18" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 3.5H14.5V7.5M14.5 3.5L10 8M7.5 14.5H3.5V10.5M3.5 14.5L8 10"/></svg>
              </button>
              <button id="mozaika-peek-rail-split-right" class="mozaika-peek-rail-btn" title="Split Right" aria-label="Split Right">
                <svg viewBox="0 0 18 18" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"><rect x="2.25" y="3" width="13.5" height="12" rx="2.5"/><path class="mozaika-split-fill-right" d="M9 3H13.25C14.63 3 15.75 4.12 15.75 5.5V12.5C15.75 13.88 14.63 15 13.25 15H9V3Z" fill="currentColor" stroke="none"/></svg>
              </button>
              <button id="mozaika-peek-rail-split-down" class="mozaika-peek-rail-btn" title="Split Below" aria-label="Split Below">
                <svg viewBox="0 0 18 18" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"><rect x="2.25" y="3" width="13.5" height="12" rx="2.5"/><path class="mozaika-split-fill-bottom" d="M2.25 9H15.75V12.5C15.75 13.88 14.63 15 13.25 15H4.75C3.37 15 2.25 13.88 2.25 12.5V9Z" fill="currentColor" stroke="none"/></svg>
              </button>
            </div>
          </div>
          `
        );
        mainWindow.appendChild(overlay);

        overlay.addEventListener("mousedown", (e) => {
          if (
            !overlay.classList.contains("minimized") &&
            (e.target === overlay || e.target?.classList?.contains?.("mozaika-peek-shell"))
          ) {
            this.closePeek();
          }
        });

        this._wirePeekPipDrag(overlay);

        const urlPill = overlay.querySelector("#mozaika-peek-url-pill");
        const urlInput = overlay.querySelector("#mozaika-peek-url-input");
        urlPill?.addEventListener("click", () => {
          if (!urlPill.classList.contains("editing")) {
            urlPill.classList.add("editing");
            if (urlInput) {
              urlInput.value = this.peekUrl || urlInput.value || "";
              urlInput.focus?.();
              urlInput.select?.();
            }
          }
        });

        urlInput?.addEventListener("blur", () => {
          urlPill?.classList?.remove?.("editing");
        });

        urlInput?.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            this.loadUrlInPeek(urlInput.value);
            urlPill?.classList?.remove?.("editing");
            urlInput.blur?.();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation?.();
            urlPill?.classList?.remove?.("editing");
            this.closePeek();
          }
        });

        overlay.querySelector("#mozaika-peek-back")?.addEventListener("click", () => {
          this.peekGoBack();
        });
        overlay.querySelector("#mozaika-peek-forward")?.addEventListener("click", () => {
          this.peekGoForward();
        });
        overlay.querySelector("#mozaika-peek-reload")?.addEventListener("click", () => {
          this.peekReload();
        });
        overlay.querySelector("#mozaika-peek-copy-url")?.addEventListener("click", () => {
          this.copyPeekUrl();
        });
        overlay.querySelector("#mozaika-peek-expand-tab")?.addEventListener("click", () => {
          this.expandPeekToTab();
        });
        overlay.querySelector("#mozaika-peek-promote-right")?.addEventListener("click", () => {
          this.promotePeekToTable(1, 0);
        });
        overlay.querySelector("#mozaika-peek-promote-down")?.addEventListener("click", () => {
          this.promotePeekToTable(0, 1);
        });
        overlay.querySelector("#mozaika-peek-close")?.addEventListener("click", () => {
          this.closePeek();
        });

        overlay.querySelector("#mozaika-peek-rail-close")?.addEventListener("click", () => {
          this.closePeek();
        });
        overlay.querySelector("#mozaika-peek-rail-minimize")?.addEventListener("click", () => {
          this.toggleMinimizePeek();
        });
        overlay.querySelector("#mozaika-peek-rail-expand")?.addEventListener("click", () => {
          this.expandPeekToTab();
        });
        overlay.querySelector("#mozaika-peek-rail-split-right")?.addEventListener("click", () => {
          this.promotePeekToTable(1, 0);
        });
        overlay.querySelector("#mozaika-peek-rail-split-down")?.addEventListener("click", () => {
          this.promotePeekToTable(0, 1);
        });
      }
    }

    normalizeUrlOrSearch(raw) {
      const trimmed = String(raw || "").trim();
      if (!trimmed) return "https://duckduckgo.com";
      if (/^[a-zA-Z]+:\/\//.test(trimmed) || trimmed.startsWith("about:")) {
        return trimmed;
      }
      if (/^[^\s]+\.[a-zA-Z]{2,}(\/.*)?$/.test(trimmed)) {
        return `https://${trimmed}`;
      }
      return `https://duckduckgo.com/?q=${encodeURIComponent(trimmed)}`;
    }

    updatePeekMetaUI(url, title = "") {
      const domainEl = this.doc.getElementById("mozaika-peek-domain");
      const titleEl = this.doc.getElementById("mozaika-peek-title-text");
      const lockEl = this.doc.getElementById("mozaika-peek-lock-icon");
      const input = this.doc.getElementById("mozaika-peek-url-input");

      const urlStr = String(url || this.peekUrl || "").trim();
      if (urlStr) {
        this.peekUrl = urlStr;
      }
      if (title) {
        this.peekTitle = String(title).trim();
      }

      let domainLabel = urlStr;
      let isSecure = false;
      try {
        const UrlCtor = typeof URL === "function" ? URL : this.win?.URL;
        if (UrlCtor) {
          const u = new UrlCtor(urlStr);
          domainLabel = u.hostname ? u.hostname.replace(/^www\./, "") : urlStr;
          isSecure = u.protocol === "https:" || u.protocol === "about:" || u.protocol === "chrome:";
        } else {
          const m = urlStr.match(/^(https?|about|chrome):\/\/(?:www\.)?([^\/:?#]+)/i);
          domainLabel = m ? m[2] : urlStr;
          isSecure = urlStr.startsWith("https://") || urlStr.startsWith("about:");
        }
      } catch (_) {
        isSecure = urlStr.startsWith("https://") || urlStr.startsWith("about:");
      }

      if (domainEl) domainEl.textContent = domainLabel || "Glance";
      const pipDomainEl = this.doc.getElementById("mozaika-peek-pip-domain");
      if (pipDomainEl) pipDomainEl.textContent = domainLabel || "Glance";
      if (titleEl) {
        const cleanTitle = this.peekTitle && this.peekTitle !== domainLabel ? this.peekTitle : "";
        titleEl.textContent = cleanTitle ? `· ${cleanTitle}` : "";
      }
      if (lockEl) {
        lockEl.textContent = isSecure ? "🔒" : "ⓘ";
        lockEl.setAttribute("data-secure", isSecure ? "true" : "false");
      }
      if (input && !this.doc.getElementById("mozaika-peek-url-pill")?.classList?.contains?.("editing")) {
        input.value = urlStr;
      }
    }

    _syncPeekNavButtons() {
      const backBtn = this.doc.getElementById("mozaika-peek-back");
      const fwdBtn = this.doc.getElementById("mozaika-peek-forward");
      const b = this.peekBrowser;
      const canBack = Boolean(b?.canGoBack);
      const canFwd = Boolean(b?.canGoForward);
      if (backBtn) {
        backBtn.disabled = !canBack;
        if (canBack) backBtn.removeAttribute?.("disabled");
        else backBtn.setAttribute?.("disabled", "true");
      }
      if (fwdBtn) {
        fwdBtn.disabled = !canFwd;
        if (canFwd) fwdBtn.removeAttribute?.("disabled");
        else fwdBtn.setAttribute?.("disabled", "true");
      }
    }

    _setPeekProgressState(state) {
      const bar = this.doc.getElementById("mozaika-peek-progress-bar");
      if (!bar) return;
      if (state === "loading") {
        bar.classList.remove("complete");
        bar.classList.add("loading");
      } else if (state === "complete") {
        bar.classList.remove("loading");
        bar.classList.add("complete");
      } else {
        bar.classList.remove("loading", "complete");
      }
    }

    detachPeekProgressListener() {
      if (this.peekBrowser && this._peekProgressListener) {
        try {
          this.peekBrowser.removeProgressListener?.(this._peekProgressListener);
        } catch (_) {}
      }
      if (this.peekBrowser && this._peekTitleListener) {
        try {
          this.peekBrowser.removeEventListener?.("DOMTitleChanged", this._peekTitleListener);
        } catch (_) {}
      }
      this._peekProgressListener = null;
      this._peekTitleListener = null;
    }

    _setPeekMinimizedAttrs(minimized) {
      const flag = Boolean(minimized);
      this.isPeekMinimized = flag;
      const overlay = this.doc.getElementById("mozaika-peek-overlay");
      const minBtn = this.doc.getElementById("mozaika-peek-rail-minimize");
      const tabpanels = this.doc.getElementById("tabbrowser-tabpanels");
      const isOpen = Boolean(overlay?.classList?.contains?.("open"));

      if (overlay) {
        if (flag) {
          overlay.classList?.add?.("minimized");
          overlay.setAttribute?.("mozaika-peek-minimized", "true");
        } else {
          overlay.classList?.remove?.("minimized");
          overlay.removeAttribute?.("mozaika-peek-minimized");
        }
      }

      if (minBtn) {
        if (flag) {
          minBtn.setAttribute?.("data-minimized", "true");
          minBtn.setAttribute?.("title", "Restore Glance");
          minBtn.setAttribute?.("aria-label", "Restore Glance");
        } else {
          minBtn.removeAttribute?.("data-minimized");
          minBtn.setAttribute?.("title", "Minimize to PiP");
          minBtn.setAttribute?.("aria-label", "Minimize to PiP");
        }
      }

      if (flag) {
        tabpanels?.removeAttribute?.("mozaika-peek-backdrop-active");
        this.doc.documentElement?.removeAttribute?.("mozaika-peek-backdrop-active");
        this.doc.documentElement?.setAttribute?.("mozaika-peek-minimized", "true");
      } else {
        this.doc.documentElement?.removeAttribute?.("mozaika-peek-minimized");
        if (isOpen) {
          tabpanels?.setAttribute?.("mozaika-peek-backdrop-active", "true");
          this.doc.documentElement?.setAttribute?.("mozaika-peek-backdrop-active", "true");
        }
      }
    }

    syncPeekPiPSharedState() {
      try {
        const svc = this.getServices?.() || this.win.Services;
        const shared = svc?.ppmm?.sharedData;
        if (!shared?.set) return;

        const peekIds = [];
        const parentIds = [];
        const addId = (arr, id) => {
          if (id == null || id === "") return;
          const s = String(id);
          if (!arr.includes(s)) arr.push(s);
        };

        const wins = [];
        try {
          const enumWins = svc?.wm?.getEnumerator?.("navigator:browser");
          if (enumWins) {
            while (enumWins.hasMoreElements()) {
              wins.push(enumWins.getNext());
            }
          }
        } catch (_) {}
        if (!wins.length && this.win) wins.push(this.win);

        for (const w of wins) {
          const mgr = w?.gMozaikaPinPeek;
          if (!mgr?.isPeekMinimized) continue;
          const overlay = w.document?.getElementById?.("mozaika-peek-overlay");
          if (!overlay?.classList?.contains?.("open")) continue;

          const pBcId = mgr.peekBrowser?.browsingContext?.browserId ?? mgr.peekBrowser?.browsingContext?.top?.id;
          addId(peekIds, pBcId);

          const gB = w.gBrowser;
          if (gB?.selectedBrowser) {
            addId(parentIds, gB.selectedBrowser.browsingContext?.browserId ?? gB.selectedBrowser.browsingContext?.top?.id);
          }
          if (mgr.peekSourceTab?.linkedBrowser) {
            const sb = mgr.peekSourceTab.linkedBrowser;
            addId(parentIds, sb.browsingContext?.browserId ?? sb.browsingContext?.top?.id);
          }
          const session = w.gMozaikaSpatial?.getActiveSession?.();
          if (Array.isArray(session?.tabs)) {
            for (const st of session.tabs) {
              const lb = st?.linkedBrowser;
              if (lb) {
                addId(parentIds, lb.browsingContext?.browserId ?? lb.browsingContext?.top?.id);
              }
            }
          }
        }

        shared.set("mozaika:glancePiP", {
          active: peekIds.length > 0 || parentIds.length > 0,
          peekBrowserIds: peekIds,
          parentBrowserIds: parentIds,
        });
        shared.flush?.();
      } catch (_) {}
    }

    _applyPeekPipOffset(x, y) {
      this._peekPipX = Math.round(Number(x) || 0);
      this._peekPipY = Math.round(Number(y) || 0);
      const shell = this.doc.getElementById("mozaika-peek-shell");
      if (shell?.style?.setProperty) {
        shell.style.setProperty("--mozaika-peek-pip-x", `${this._peekPipX}px`);
        shell.style.setProperty("--mozaika-peek-pip-y", `${this._peekPipY}px`);
      }
    }

    _wirePeekPipDrag(overlay) {
      const pill = overlay?.querySelector?.("#mozaika-peek-pip-pill");
      const shell = overlay?.querySelector?.("#mozaika-peek-shell");
      const card = overlay?.querySelector?.("#mozaika-peek-card");
      if (!pill || !shell || !card || pill._mozaikaDragWired) return;
      pill._mozaikaDragWired = true;

      let state = null;
      const onPointerMove = (e) => {
        if (!state || e.pointerId !== state.pointerId) return;
        const dx = e.clientX - state.startX;
        const dy = e.clientY - state.startY;
        const nextX = Math.min(state.maxX, Math.max(state.minX, state.baseX + dx));
        const nextY = Math.min(state.maxY, Math.max(state.minY, state.baseY + dy));
        this._applyPeekPipOffset(nextX, nextY);
      };

      const finishDrag = (e) => {
        if (!state || (e && e.pointerId !== undefined && e.pointerId !== state.pointerId)) return;
        const curState = state;
        state = null;
        this._peekPipDragState = null;

        // Measure current dragged rect and commit its transform BEFORE re-enabling CSS transition
        // so corner snapping springs smoothly from the release point.
        const rect = card.getBoundingClientRect?.();
        try {
          if (curState.pointerId != null) {
            pill.releasePointerCapture?.(curState.pointerId);
          }
        } catch (_) {}
        this.win.removeEventListener?.("pointermove", onPointerMove, true);
        this.win.removeEventListener?.("pointerup", finishDrag, true);
        this.win.removeEventListener?.("pointercancel", finishDrag, true);

        shell.classList?.remove?.("pip-dragging");
        if (rect && rect.width > 0 && curState.vw > 0 && curState.vh > 0) {
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          const snapLeft = cx < curState.vw / 2;
          const snapTop = cy < curState.vh / 2;
          const targetX = snapLeft ? curState.minX : curState.maxX;
          const targetY = snapTop ? curState.minY : curState.maxY;
          this._applyPeekPipOffset(targetX, targetY);
        }
      };

      pill.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || !overlay.classList.contains("minimized")) return;
        e.preventDefault?.();
        e.stopPropagation?.();

        const rect = card.getBoundingClientRect?.() || { left: 0, top: 0, width: 380, height: 260 };
        const vw = Number(this.win.innerWidth) || 1280;
        const vh = Number(this.win.innerHeight) || 800;
        const margin = 18;
        const topSafe = 58;
        const minX = -(vw - rect.width - margin * 2);
        const maxX = 0;
        const minY = -(vh - rect.height - margin - topSafe);
        const maxY = 0;

        state = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          baseX: this._peekPipX || 0,
          baseY: this._peekPipY || 0,
          minX: Math.min(0, minX),
          maxX,
          minY: Math.min(0, minY),
          maxY,
          vw,
          vh,
        };
        this._peekPipDragState = state;
        shell.classList?.add?.("pip-dragging");
        try {
          if (e.pointerId != null) pill.setPointerCapture?.(e.pointerId);
        } catch (_) {}
        this.win.addEventListener?.("pointermove", onPointerMove, true);
        this.win.addEventListener?.("pointerup", finishDrag, true);
        this.win.addEventListener?.("pointercancel", finishDrag, true);
      });
    }

    _animatePeekFlip(card, beforeRect, afterRect, duration = 240) {
      if (
        !card ||
        typeof card.animate !== "function" ||
        !beforeRect ||
        !afterRect ||
        afterRect.width <= 0 ||
        afterRect.height <= 0
      ) {
        return;
      }
      const beforeCx = beforeRect.left + beforeRect.width / 2;
      const beforeCy = beforeRect.top + beforeRect.height / 2;
      const afterCx = afterRect.left + afterRect.width / 2;
      const afterCy = afterRect.top + afterRect.height / 2;
      const dx = Math.round(beforeCx - afterCx);
      const dy = Math.round(beforeCy - afterCy);
      const sx = Math.max(0.22, Math.min(3.5, beforeRect.width / afterRect.width));
      const sy = Math.max(0.22, Math.min(3.5, beforeRect.height / afterRect.height));
      try {
        card.animate(
          [
            {
              transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`,
              opacity: 0.94,
            },
            {
              transform: "translate3d(0px, 0px, 0) scale(1, 1)",
              opacity: 1,
            },
          ],
          {
            duration,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          }
        );
      } catch (_) {}
    }

    minimizePeek() {
      const overlay = this.doc.getElementById("mozaika-peek-overlay");
      const card = overlay?.querySelector?.(".mozaika-peek-card");
      if (!overlay || !overlay.classList?.contains?.("open") || this.isPeekMinimized) return;

      const beforeRect = card?.getBoundingClientRect?.() || null;
      this._applyPeekPipOffset(this._peekPipX || 0, this._peekPipY || 0);
      this._setPeekMinimizedAttrs(true);
      const afterRect = card?.getBoundingClientRect?.() || null;
      this._animatePeekFlip(card, beforeRect, afterRect, 240);
      this.syncPeekPiPSharedState();
    }

    restorePeek() {
      const overlay = this.doc.getElementById("mozaika-peek-overlay");
      const card = overlay?.querySelector?.(".mozaika-peek-card");
      if (!overlay || !overlay.classList?.contains?.("open") || !this.isPeekMinimized) return;

      const beforeRect = card?.getBoundingClientRect?.() || null;
      this._setPeekMinimizedAttrs(false);
      const afterRect = card?.getBoundingClientRect?.() || null;
      this._animatePeekFlip(card, beforeRect, afterRect, 250);
      this.syncPeekPiPSharedState();
    }

    toggleMinimizePeek() {
      if (this.isPeekMinimized) {
        this.restorePeek();
      } else {
        this.minimizePeek();
      }
    }

    updateMinimizedPeek(url, options = {}) {
      const overlay = this.doc.getElementById("mozaika-peek-overlay");
      if (!overlay || !overlay.classList?.contains?.("open") || !this.isPeekMinimized) {
        return this.openPeek(url, options);
      }

      if (options.sourceTab && !options.sourceTab.closing) {
        this.peekSourceTab = options.sourceTab;
      }

      const sourceUcId = Number(
        options.userContextId ??
          this.peekSourceTab?.getAttribute?.("usercontextid") ??
          this.peekSourceTab?.userContextId ??
          this.peekUserContextId ??
          0
      ) || 0;

      const targetUrl = url ? this.normalizeUrlOrSearch(url) : this.peekUrl;
      this.loadUrlInPeek(targetUrl, {
        title: String(options.title || "").trim(),
        userContextId: sourceUcId,
      });

      const card = overlay.querySelector?.(".mozaika-peek-card");
      if (card && typeof card.animate === "function") {
        try {
          card.animate(
            [
              { transform: "scale(0.975)", opacity: 0.9 },
              { transform: "scale(1)", opacity: 1 },
            ],
            {
              duration: 165,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            }
          );
        } catch (_) {}
      }
      this.syncPeekPiPSharedState();
    }

    openPeek(url, options = {}) {
      const overlay = this.doc.getElementById("mozaika-peek-overlay");
      const body = this.doc.getElementById("mozaika-peek-body");
      const input = this.doc.getElementById("mozaika-peek-url-input");
      const pill = this.doc.getElementById("mozaika-peek-url-pill");
      if (!overlay || !body) return;

      this._peekCloseToken += 1;
      if (this._peekCloseTimer) {
        this.win.clearTimeout?.(this._peekCloseTimer);
        this._peekCloseTimer = null;
      }

      const sourceTab = options.sourceTab || this.win.gBrowser?.selectedTab || null;
      this.peekSourceTab = sourceTab;
      const sourceUcId = Number(
        options.userContextId ??
          sourceTab?.getAttribute?.("usercontextid") ??
          sourceTab?.userContextId ??
          0
      ) || 0;
      this.peekUserContextId = sourceUcId;

      const targetUrl = url
        ? this.normalizeUrlOrSearch(url)
        : this.win.gBrowser?.selectedBrowser?.currentURI?.spec || "https://example.org";

      this.peekUrl = targetUrl;
      this.peekTitle = String(options.title || "").trim();
      pill?.classList?.remove?.("editing");
      this.updatePeekMetaUI(targetUrl, this.peekTitle);

      // Compute origin-aware transform parameters for crisp spatial entrance & mirrored exit
      const rect = options.originRect;
      const vw = Number(this.win.innerWidth) || 1280;
      const vh = Number(this.win.innerHeight) || 800;
      let shiftX = 0;
      let shiftY = 12;
      let originX = "50%";
      let originY = "50%";
      if (rect && Number.isFinite(rect.left) && Number.isFinite(rect.top)) {
        const cx = rect.left + (Number(rect.width) || 0) / 2;
        const cy = rect.top + (Number(rect.height) || 0) / 2;
        const px = Math.max(8, Math.min(92, (cx / vw) * 100));
        const py = Math.max(8, Math.min(92, (cy / vh) * 100));
        originX = `${px.toFixed(1)}%`;
        originY = `${py.toFixed(1)}%`;
        shiftX = Math.round(Math.max(-64, Math.min(64, (cx - vw / 2) * 0.18)));
        shiftY = Math.round(Math.max(-52, Math.min(52, (cy - vh / 2) * 0.18)));
      }
      this._peekOriginMotion = { shiftX, shiftY, originX, originY };
      overlay.style?.setProperty?.("--mozaika-peek-origin-x", originX);
      overlay.style?.setProperty?.("--mozaika-peek-origin-y", originY);
      overlay.style?.setProperty?.("--mozaika-peek-shift-x", `${shiftX}px`);
      overlay.style?.setProperty?.("--mozaika-peek-shift-y", `${shiftY}px`);

      const shouldRemainMinimized = Boolean(options.keepMinimized && this.isPeekMinimized);
      if (!shouldRemainMinimized) {
        this._setPeekMinimizedAttrs(false);
        this._applyPeekPipOffset(0, 0);
        const tabpanels = this.doc.getElementById("tabbrowser-tabpanels");
        tabpanels?.setAttribute?.("mozaika-peek-backdrop-active", "true");
        this.doc.documentElement?.setAttribute?.("mozaika-peek-backdrop-active", "true");
      }

      overlay.classList.remove("closing");
      overlay.classList.add("open");

      const card = overlay.querySelector?.(".mozaika-peek-card");
      const rail = overlay.querySelector?.(".mozaika-peek-side-rail");
      const pipPillEl = overlay.querySelector?.("#mozaika-peek-pip-pill");
      for (const el of [card, rail, pipPillEl]) {
        if (typeof el?.getAnimations === "function") {
          try {
            for (const anim of el.getAnimations()) anim.cancel();
          } catch (_) {}
        }
      }
      if (!shouldRemainMinimized && card && typeof card.animate === "function") {
        try {
          card.animate(
            [
              {
                opacity: 0,
                transform: `translate3d(${shiftX}px, ${shiftY}px, 0) scale(0.92)`,
              },
              {
                opacity: 1,
                transform: "translate3d(0px, 0px, 0) scale(1)",
              },
            ],
            {
              duration: 215,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            }
          );
        } catch (_) {}
      }
      if (!shouldRemainMinimized && rail && typeof rail.animate === "function") {
        try {
          rail.animate(
            [
              { opacity: 0, transform: "translate3d(-8px, 0, 0) scale(0.95)" },
              { opacity: 1, transform: "translate3d(0px, 0, 0) scale(1)" },
            ],
            {
              duration: 185,
              delay: 35,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
              fill: "backwards",
            }
          );
        } catch (_) {}
      }

      this.loadUrlInPeek(targetUrl, {
        title: this.peekTitle,
        userContextId: sourceUcId,
      });
      this.syncPeekPiPSharedState();
      this.syncPinnedGlanceSharedState();

      if (options.focusInput && input) {
        pill?.classList?.add?.("editing");
        this.win.setTimeout?.(() => {
          input.focus?.();
          input.select?.();
        }, 50);
      }
    }

    loadUrlInPeek(rawUrl, options = {}) {
      const body = this.doc.getElementById("mozaika-peek-body");
      if (!body) return;

      const url = this.normalizeUrlOrSearch(rawUrl);
      this.peekUrl = url;
      if (options.title !== undefined) {
        this.peekTitle = String(options.title || "").trim();
      }
      this.updatePeekMetaUI(url, this.peekTitle);
      this._setPeekProgressState("loading");

      const ucId = Number(options.userContextId ?? this.peekUserContextId ?? 0) || 0;
      const canReuseExisting =
        Boolean(this.peekBrowser) &&
        (this.peekBrowser.parentElement === body || body.contains?.(this.peekBrowser)) &&
        ucId === (Number(this.peekUserContextId) || 0) &&
        !options.forceRecreate &&
        (this.doc.createXULElement ? typeof this.peekBrowser.loadURI === "function" : "src" in this.peekBrowser);

      if (canReuseExisting) {
        try {
          const svc = this.getServices();
          if (svc?.io?.newURI && this.peekBrowser.loadURI) {
            this.peekBrowser.loadURI(svc.io.newURI(url), {
              triggeringPrincipal: svc.scriptSecurityManager.getSystemPrincipal(),
            });
          } else if (this.peekBrowser.loadURI) {
            this.peekBrowser.loadURI({ spec: url });
          } else {
            this.peekBrowser.src = url;
            this._setPeekProgressState("complete");
          }
          this._syncPeekNavButtons();
          this.syncPeekPiPSharedState();
          return;
        } catch (e) {
          console.warn("[Mozaika Essentials] Peek browser reuse fallback:", e);
        }
      }

      this.peekUserContextId = ucId;
      this.detachPeekProgressListener();
      this.setHTML(body, "");

      try {
        const browserEl = this.doc.createXULElement
          ? this.doc.createXULElement("browser")
          : this.createHTML("iframe");

        if (ucId > 0) {
          browserEl.setAttribute?.("usercontextid", String(ucId));
        }

        if (this.doc.createXULElement) {
          browserEl.setAttribute("type", "content");
          browserEl.setAttribute("remote", "true");
          browserEl.setAttribute("maychangeremoteness", "true");
          browserEl.setAttribute("disableglobalhistory", "true");
          browserEl.setAttribute("messagemanagergroup", "browsers");
          browserEl.setAttribute("message", "true");
          browserEl.setAttribute("nodefaultsrc", "true");
          browserEl.setAttribute("contextmenu", "contentAreaContextMenu");
          browserEl.setAttribute("tooltip", "aHTMLTooltip");
          browserEl.setAttribute("autocompletepopup", "PopupAutoComplete");
          browserEl.style.width = "100%";
          browserEl.style.height = "100%";
          browserEl.style.border = "none";
          body.appendChild(browserEl);
          this.peekBrowser = browserEl;

          const svc = this.getServices();
          this._peekProgressListener = {
            onLocationChange: (_wp, _req, locationURI) => {
              const spec = locationURI?.spec || browserEl.currentURI?.spec || "";
              if (spec && !spec.startsWith("about:blank")) {
                this.updatePeekMetaUI(spec, browserEl.contentTitle || this.peekTitle);
              }
              this._syncPeekNavButtons();
              if (this.isPeekMinimized) {
                this.syncPeekPiPSharedState();
              }
            },
            onStateChange: (_wp, _req, stateFlags) => {
              const STATE_START = 0x00000001;
              const STATE_STOP = 0x00000010;
              if (stateFlags & STATE_START) {
                this._setPeekProgressState("loading");
              } else if (stateFlags & STATE_STOP) {
                this._setPeekProgressState("complete");
                this.updatePeekMetaUI(
                  browserEl.currentURI?.spec || this.peekUrl,
                  browserEl.contentTitle || this.peekTitle
                );
                this._syncPeekNavButtons();
              }
            },
          };
          try {
            browserEl.addProgressListener?.(this._peekProgressListener);
          } catch (_) {}

          this._peekTitleListener = () => {
            this.updatePeekMetaUI(
              browserEl.currentURI?.spec || this.peekUrl,
              browserEl.contentTitle || ""
            );
          };
          try {
            browserEl.addEventListener?.("DOMTitleChanged", this._peekTitleListener);
          } catch (_) {}

          if (svc?.io?.newURI && browserEl.loadURI) {
            browserEl.loadURI(svc.io.newURI(url), {
              triggeringPrincipal: svc.scriptSecurityManager.getSystemPrincipal(),
            });
          } else {
            browserEl.currentURI = { spec: url };
          }
          this._syncPeekNavButtons();
          if (this.isPeekMinimized) {
            this.syncPeekPiPSharedState();
          }
        } else {
          browserEl.src = url;
          browserEl.style.width = "100%";
          browserEl.style.height = "100%";
          browserEl.style.border = "none";
          body.appendChild(browserEl);
          this.peekBrowser = browserEl;
          this._syncPeekNavButtons();
          this._setPeekProgressState("complete");
          if (this.isPeekMinimized) {
            this.syncPeekPiPSharedState();
          }
        }
      } catch (e) {
        console.error("[Mozaika Essentials] Peek browser creation error:", e);
        this._setPeekProgressState("idle");
      }
    }

    peekGoBack() {
      if (this.peekBrowser?.canGoBack) {
        try {
          this.peekBrowser.goBack();
        } catch (_) {}
      }
      this._syncPeekNavButtons();
    }

    peekGoForward() {
      if (this.peekBrowser?.canGoForward) {
        try {
          this.peekBrowser.goForward();
        } catch (_) {}
      }
      this._syncPeekNavButtons();
    }

    peekReload() {
      this._setPeekProgressState("loading");
      if (typeof this.peekBrowser?.reload === "function") {
        try {
          this.peekBrowser.reload();
        } catch (_) {}
      } else if (this.peekUrl) {
        this.loadUrlInPeek(this.peekUrl);
      }
    }

    copyPeekUrl() {
      const url = this.peekBrowser?.currentURI?.spec || this.peekUrl;
      if (!url) return;
      try {
        if (typeof Cc !== "undefined" && Ci?.nsIClipboardHelper) {
          Cc["@mozilla.org/widget/clipboardhelper;1"]
            .getService(Ci.nsIClipboardHelper)
            .copyString(url);
        } else {
          this.win.navigator?.clipboard?.writeText?.(url);
        }
      } catch (_) {}

      const copyBtn = this.doc.getElementById("mozaika-peek-copy-url");
      if (copyBtn) {
        copyBtn.setAttribute("data-copied", "true");
        copyBtn.textContent = "Copied";
        if (this._peekCopyTimer) this.win.clearTimeout?.(this._peekCopyTimer);
        this._peekCopyTimer = this.win.setTimeout?.(() => {
          copyBtn.removeAttribute("data-copied");
          copyBtn.textContent = "Copy";
        }, 1200);
      }
    }

    expandPeekToTab() {
      const targetUrl = this.peekBrowser?.currentURI?.spec || this.peekUrl;
      if (!targetUrl || !this.win.gBrowser) return null;

      const ucId = Number(this.peekUserContextId) || 0;
      const sourceTab = this.peekSourceTab || this.win.gBrowser.selectedTab || null;
      const tabOpts =
        ucId > 0
          ? { inBackground: false, userContextId: ucId, mozaikaFromGlanceExpand: true }
          : { inBackground: false, mozaikaFromGlanceExpand: true };

      let newTab = null;
      this._bypassPinnedGlanceDepth = (this._bypassPinnedGlanceDepth || 0) + 1;
      try {
        if (typeof this.win.gBrowser.addTrustedTab === "function") {
          newTab = this.win.gBrowser.addTrustedTab(targetUrl, tabOpts);
        } else if (typeof this.win.gBrowser.addTab === "function") {
          newTab = this.win.gBrowser.addTab(targetUrl, tabOpts);
        }
        if (newTab) {
          newTab._mozaikaFromGlanceExpand = true;
        }
      } finally {
        this._bypassPinnedGlanceDepth = Math.max(0, (this._bypassPinnedGlanceDepth || 1) - 1);
      }

      if (newTab) {
        if (ucId > 0) {
          if (!newTab.getAttribute?.("usercontextid")) {
            newTab.setAttribute?.("usercontextid", String(ucId));
          }
          if (newTab.userContextId == null) {
            newTab.userContextId = ucId;
          }
        }
        try {
          if (sourceTab && !sourceTab.closing && !sourceTab.pinned) {
            this.win.gBrowser.moveTabAfter?.(newTab, sourceTab);
          }
        } catch (_) {}
        this.win.gBrowser.selectedTab = newTab;
        try {
          newTab.setAttribute?.("data-mozaika-glance-promoted", "true");
          this.win.setTimeout?.(() => {
            try {
              newTab.removeAttribute?.("data-mozaika-glance-promoted");
            } catch (_) {}
          }, 520);
        } catch (_) {}
      }

      const overlay = this.doc.getElementById("mozaika-peek-overlay");
      const card = overlay?.querySelector?.(".mozaika-peek-card");
      if (card && typeof card.animate === "function") {
        try {
          overlay?.style?.setProperty?.("--mozaika-peek-origin-x", "50%");
          overlay?.style?.setProperty?.("--mozaika-peek-origin-y", "50%");
          card.animate(
            [
              { transform: "translate3d(0, 0, 0) scale(1)", borderRadius: "16px", opacity: 1 },
              { transform: "translate3d(0, 0, 0) scale(1.045)", borderRadius: "0px", opacity: 0 },
            ],
            {
              duration: 175,
              easing: "cubic-bezier(0.22, 1, 0.36, 1)",
              fill: "forwards",
            }
          );
        } catch (_) {}
      }

      this.closePeek({ preserveCardAnims: true });
      return newTab;
    }

    promotePeekToTable(dCol, dRow) {
      const targetUrl = this.peekBrowser?.currentURI?.spec || this.peekUrl;
      if (!targetUrl || !this.win.gBrowser) return;
      const spatial = this.win.gMozaikaSpatial;
      const prevTab = this.peekSourceTab || this.win.gBrowser.selectedTab;
      const ucId = Number(this.peekUserContextId) || 0;
      const tabOpts =
        ucId > 0
          ? { inBackground: false, userContextId: ucId, mozaikaFromGlanceExpand: true }
          : { inBackground: false, mozaikaFromGlanceExpand: true };

      let newTab = null;
      this._bypassPinnedGlanceDepth = (this._bypassPinnedGlanceDepth || 0) + 1;
      try {
        newTab = this.win.gBrowser.addTrustedTab
          ? this.win.gBrowser.addTrustedTab(targetUrl, tabOpts)
          : this.win.gBrowser.addTab(targetUrl, tabOpts);
        if (newTab) {
          newTab._mozaikaFromGlanceExpand = true;
        }
      } finally {
        this._bypassPinnedGlanceDepth = Math.max(0, (this._bypassPinnedGlanceDepth || 1) - 1);
      }

      if (newTab && ucId > 0) {
        if (!newTab.getAttribute?.("usercontextid")) {
          newTab.setAttribute?.("usercontextid", String(ucId));
        }
        if (newTab.userContextId == null) {
          newTab.userContextId = ucId;
        }
      }

      this.closePeek({ immediate: true });

      if (spatial && newTab) {
        if (prevTab && prevTab !== newTab) {
          spatial._preDragActiveTab = prevTab;
          spatial._previousActiveTab = prevTab;
        }
        const zone = dRow > 0 ? "bottom" : "right";
        spatial.splitWithTab(newTab, zone);
      }
    }

    closePeek(options = {}) {
      const overlay = this.doc.getElementById("mozaika-peek-overlay");
      const card = overlay?.querySelector?.(".mozaika-peek-card");
      const rail = overlay?.querySelector?.(".mozaika-peek-side-rail");
      const pipPillEl = overlay?.querySelector?.("#mozaika-peek-pip-pill");
      const body = this.doc.getElementById("mozaika-peek-body");
      const pill = this.doc.getElementById("mozaika-peek-url-pill");
      const tabpanels = this.doc.getElementById("tabbrowser-tabpanels");

      const wasMinimized = Boolean(
        !options.immediate &&
          overlay &&
          (this.isPeekMinimized || overlay.classList?.contains?.("minimized"))
      );

      // Snapshot current computed transform/opacity before tearing down state so even an
      // interrupted entrance glides out smoothly without popping.
      let startCardTransform = "translate3d(0, 0, 0) scale(1)";
      let startCardOpacity = 1;
      let startRailOpacity = 1;
      let startPillOpacity = 0.62;
      if (!options.immediate && typeof this.win.getComputedStyle === "function") {
        try {
          if (card) {
            const csCard = this.win.getComputedStyle(card);
            if (csCard?.transform && csCard.transform !== "none") {
              startCardTransform = csCard.transform;
            }
            const op = Number(csCard?.opacity);
            if (Number.isFinite(op) && op > 0.01) startCardOpacity = op;
          }
          if (rail) {
            const rop = Number(this.win.getComputedStyle(rail)?.opacity);
            if (Number.isFinite(rop) && rop > 0.01) startRailOpacity = rop;
          }
          if (pipPillEl && wasMinimized) {
            const pop = Number(this.win.getComputedStyle(pipPillEl)?.opacity);
            if (Number.isFinite(pop) && pop > 0.01) startPillOpacity = pop;
          }
        } catch (_) {}
      }

      tabpanels?.removeAttribute?.("mozaika-peek-backdrop-active");
      this.doc.documentElement?.removeAttribute?.("mozaika-peek-backdrop-active");
      this.doc.documentElement?.removeAttribute?.("mozaika-peek-minimized");
      pill?.classList?.remove?.("editing");
      this._setPeekProgressState("idle");

      this.detachPeekProgressListener();
      this.peekBrowser = null;
      this.isPeekMinimized = false;
      this.syncPeekPiPSharedState();
      this.syncPinnedGlanceSharedState();

      if (this._peekCloseTimer) {
        this.win.clearTimeout?.(this._peekCloseTimer);
        this._peekCloseTimer = null;
      }

      for (const el of [options.preserveCardAnims ? null : card, rail, pipPillEl]) {
        if (typeof el?.getAnimations === "function") {
          try {
            for (const anim of el.getAnimations()) anim.cancel();
          } catch (_) {}
        }
      }

      if (overlay) {
        overlay.classList.remove("open");
      }

      if (options.immediate || typeof this.win.setTimeout !== "function") {
        this._setPeekMinimizedAttrs(false);
        this._applyPeekPipOffset(0, 0);
        overlay?.classList?.remove?.("closing");
        if (body) this.setHTML(body, "");
        return;
      }

      // Preserve .minimized + corner offset during the exit animation so PiP fades cleanly
      // in-place instead of flashing back to centered Glance.
      if (!wasMinimized) {
        this._setPeekMinimizedAttrs(false);
        this._applyPeekPipOffset(0, 0);
      }

      const token = ++this._peekCloseToken;
      overlay?.classList?.add?.("closing");

      const exitDuration = wasMinimized ? 170 : 175;
      const exitAnims = [];
      if (!options.preserveCardAnims && typeof card?.animate === "function") {
        try {
          const originShift = this._peekOriginMotion || { shiftX: 0, shiftY: 12 };
          const retX = Math.round((Number(originShift.shiftX) || 0) * 0.82);
          const retY = Math.round((Number(originShift.shiftY) || 12) * 0.82);
          const endTransform = wasMinimized
            ? "translate3d(0, 10px, 0) scale(0.92)"
            : `translate3d(${retX}px, ${retY}px, 0) scale(0.935)`;
          const cardAnim = card.animate(
            [
              {
                offset: 0,
                opacity: startCardOpacity,
                transform: startCardTransform,
                easing: "cubic-bezier(0.32, 0, 0.2, 1)",
              },
              {
                offset: 1,
                opacity: 0,
                transform: endTransform,
              },
            ],
            {
              duration: exitDuration,
              fill: "forwards",
            }
          );
          if (cardAnim?.finished) exitAnims.push(cardAnim.finished);
        } catch (_) {}
      }

      if (typeof rail?.animate === "function") {
        try {
          const railAnim = rail.animate(
            [
              { opacity: startRailOpacity, transform: "translate3d(0, 0, 0) scale(1)" },
              {
                opacity: 0,
                transform: wasMinimized
                  ? "translate3d(0, 0, 0) scale(0.94)"
                  : "translate3d(-6px, 0, 0) scale(0.94)",
              },
            ],
            {
              duration: 135,
              easing: "ease-out",
              fill: "forwards",
            }
          );
          if (railAnim?.finished) exitAnims.push(railAnim.finished);
        } catch (_) {}
      }

      if (wasMinimized && typeof pipPillEl?.animate === "function") {
        try {
          const pillAnim = pipPillEl.animate(
            [{ opacity: startPillOpacity }, { opacity: 0 }],
            { duration: 120, easing: "ease-out", fill: "forwards" }
          );
          if (pillAnim?.finished) exitAnims.push(pillAnim.finished);
        } catch (_) {}
      }

      const finalizeClose = () => {
        if (token !== this._peekCloseToken) return;
        this._peekCloseToken = token + 1;
        if (this._peekCloseTimer) {
          this.win.clearTimeout?.(this._peekCloseTimer);
          this._peekCloseTimer = null;
        }
        overlay?.classList?.remove?.("closing");
        if (!overlay?.classList?.contains?.("open")) {
          this._setPeekMinimizedAttrs(false);
          this._applyPeekPipOffset(0, 0);
          for (const el of [card, rail, pipPillEl]) {
            if (typeof el?.getAnimations === "function") {
              try {
                for (const anim of el.getAnimations()) anim.cancel();
              } catch (_) {}
            }
          }
          if (body) {
            this.setHTML(body, "");
          }
        }
      };

      if (exitAnims.length) {
        Promise.allSettled(exitAnims).then(finalizeClose, finalizeClose);
      }
      this._peekCloseTimer = this.win.setTimeout(
        finalizeClose,
        exitAnims.length ? exitDuration + 220 : exitDuration + 25
      );
    }

    onKeyDown(event) {
      if (event._mozaikaHandled || this.win.__mozaikaRecordingShortcut) return;

      const sc = this.win.MozaikaShortcuts;
      const matchesShortcut = (id, legacyFn) =>
        sc ? sc.matches(event, id) : Boolean(legacyFn?.());

      // Ctrl + Space: Toggle Pins Drawer
      if (
        event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        !event.metaKey &&
        (event.code === "Space" || event.key === " ")
      ) {
        event._mozaikaHandled = true;
        event.preventDefault();
        event.stopPropagation();
        this.toggleDrawerPopover({ fromKeyboard: true });
        return;
      }

      if (this.handleDrawerKeyDown(event)) {
        return;
      }

      if (
        matchesShortcut(
          "glanceOpen",
          () => event.altKey && !event.ctrlKey && !event.shiftKey && !event.metaKey && event.code === "KeyP"
        )
      ) {
        event._mozaikaHandled = true;
        event.preventDefault();
        event.stopPropagation();
        const overlay = this.doc.getElementById("mozaika-peek-overlay");
        if (overlay?.classList.contains("open")) {
          if (this.isPeekMinimized || overlay.classList.contains("minimized")) {
            this.restorePeek();
          } else {
            this.closePeek();
          }
        } else {
          this.openPeek();
        }
        return;
      }

      const overlay = this.doc.getElementById("mozaika-peek-overlay");
      if (overlay?.classList.contains("open")) {
        if (
          matchesShortcut(
            "glanceExpand",
            () => event.altKey && !event.ctrlKey && !event.shiftKey && !event.metaKey && (event.key === "Enter" || event.code === "Enter")
          )
        ) {
          event._mozaikaHandled = true;
          event.preventDefault();
          event.stopPropagation();
          this.expandPeekToTab();
          return;
        }

        const isSplitArrow = sc
          ? sc.matchesSplitArrow(event)
          : Boolean(
              event.altKey &&
                !event.ctrlKey &&
                !event.shiftKey &&
                !event.metaKey &&
                (event.key === "ArrowLeft" ||
                  event.key === "ArrowRight" ||
                  event.key === "ArrowUp" ||
                  event.key === "ArrowDown")
            );
        if (isSplitArrow) {
          const isMac = Boolean(this.win?.navigator?.platform?.toUpperCase?.().includes("MAC"));
          const isTextEditingArrow = Boolean(
            (event.ctrlKey && !event.altKey) || (isMac && event.altKey && !event.ctrlKey)
          );
          if (
            this.win.gMozaikaSpatial?.isTypingInEditableInput?.(event, {
              chromeOnly: !isTextEditingArrow,
            })
          ) {
            return;
          }
          event._mozaikaHandled = true;
          event.preventDefault();
          event.stopPropagation();
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            this.promotePeekToTable(0, 1);
          } else {
            this.promotePeekToTable(1, 0);
          }
          return;
        }
      }

      if (
        matchesShortcut(
          "lockPinned",
          () => event.altKey && !event.ctrlKey && !event.shiftKey && !event.metaKey && event.code === "KeyR"
        )
      ) {
        const activeTab = this.win.gBrowser?.selectedTab;
        if (activeTab?.pinned || this.getLockedUrlForTab(activeTab)) {
          event._mozaikaHandled = true;
          event.preventDefault();
          event.stopPropagation();
          this.resetCurrentPinnedTab();
          return;
        }
      }

      if (event.key === "Escape") {
        if (this._contextMenuOpen) {
          event._mozaikaHandled = true;
          event.preventDefault();
          event.stopPropagation();
          this.closeContextMenu();
          return;
        }
        if (this._editorOpen) {
          event._mozaikaHandled = true;
          event.preventDefault();
          event.stopPropagation();
          this.closeEditorPopover();
          return;
        }
        if (this._drawerOpen) {
          event._mozaikaHandled = true;
          event.preventDefault();
          event.stopPropagation();
          if (this._letterPickerOpen) {
            this.setLetterPickerOpen(false);
            return;
          }
          this.closeDrawerPopover();
          return;
        }
        const focusedInsidePeek = Boolean(
          overlay?.contains?.(this.doc.activeElement) ||
            (this.peekBrowser && this.doc.activeElement === this.peekBrowser)
        );
        if (
          overlay?.classList.contains("open") &&
          (!this.isPeekMinimized && !overlay.classList.contains("minimized") || focusedInsidePeek)
        ) {
          event._mozaikaHandled = true;
          event.preventDefault();
          event.stopPropagation();
          this.closePeek();
        }
      }
    }
  }

  const instance = new MozaikaPinAndPeekManager(win);
  win.gMozaikaPinPeek = instance;
  win.gMozaikaEssentials = instance;
})();
