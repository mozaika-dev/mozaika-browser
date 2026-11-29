/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * MozaikaBrowserManager.sys.mjs
 *
 * Native Gecko System Module (ESM) for Mozaika Browser.
 * Replaces legacy userChrome hacks with first-class browser lifecycle management:
 *  - Registers `about:mozaika` protocol handler -> opens `about:preferences#mozaika`
 *  - Registers `mozaika.css` via `nsIStyleSheetService`
 *  - Attaches Mozaika's 2D Open Canvas, Pinned Tab Lock, Command Palette, and
 *    Native `about:preferences#mozaika` controller to every navigator:browser window.
 */

const CORE_ES_MODULES = [
  "resource://mozaika/src/browser/components/theme/MaterialYouEngine.sys.mjs",
  "resource://mozaika/src/browser/components/theme/MozaikaThemeManager.sys.mjs",
  "resource://mozaika/src/browser/components/debloat/MozaikaDebloatManager.sys.mjs",
  "resource://mozaika/src/browser/components/overview/MozaikaBirdsEyeManager.sys.mjs",
];

const CORE_MODULES = [
  "browser/components/spatial/SpatialTableManager.js",
  "browser/components/tabs/PinnedTabLock.js",
  "browser/components/palette/CommandPalette.js",
  "browser/components/preferences/MozaikaPreferences.js",
];

const STYLESHEET_SPEC = "resource://mozaika/src/browser/themes/shared/mozaika.css";

const STARTUP_TOOLBAR_BUTTON_PREFS = [
  { id: "back", pref: "mozaika.toolbar.showBack", defaultVal: true },
  { id: "forward", pref: "mozaika.toolbar.showForward", defaultVal: true },
  { id: "reload", pref: "mozaika.toolbar.showReload", defaultVal: true },
  { id: "home", pref: "mozaika.toolbar.showHome", defaultVal: false },
  { id: "sidebar", pref: "mozaika.toolbar.showSidebar", defaultVal: true },
  { id: "split", pref: "mozaika.toolbar.showSplit", defaultVal: true },
  { id: "palette", pref: "mozaika.toolbar.showPalette", defaultVal: true },
  { id: "birdseye", pref: "mozaika.toolbar.showBirdseye", defaultVal: true },
  { id: "media", pref: "mozaika.toolbar.showMedia", defaultVal: true },
  { id: "extensions", pref: "mozaika.toolbar.showExtensions", defaultVal: true },
  { id: "downloads", pref: "mozaika.toolbar.showDownloads", defaultVal: true },
  { id: "bookmarks", pref: "mozaika.toolbar.showBookmarks", defaultVal: true },
  { id: "appmenu", pref: "mozaika.toolbar.showAppMenu", defaultVal: true },
];
const ABOUT_MOZAIKA_CONTRACT = "@mozilla.org/network/protocol/about;1?what=mozaika";
const ABOUT_MOZAIKA_CID_STR = "{8d746e42-4c9a-4d5e-9d1a-62f8b0c71001}";
const ABOUT_NEWTAB_PROCESS_SCRIPT =
  "resource://mozaika/src/browser/components/newtab/mozaika-about-newtab-process.js";
const MOZAIKA_RESOURCE_MSG = "MozaikaResource:Read";
const MOZAIKA_BASEURL_MSG = "MozaikaResource:BaseURL";
const MOZAIKA_RESOURCE_EXT_ID = "mozaika-assets@mozaika.local";
const MOZAIKA_RESOURCE_UUID = "7c42d910-4a12-4b88-9e11-3a0e92b70009";

const RESOURCE_MIME_BY_EXT = {
  ".html": "text/html",
  ".htm": "text/html",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
};

export class MozaikaAboutHandler {
  constructor() {
    this.QueryInterface = ChromeUtils?.generateQI
      ? ChromeUtils.generateQI(["nsIAboutModule"])
      : () => this;
  }

  getURIFlags() {
    return (
      Ci.nsIAboutModule.ALLOW_SCRIPT |
      Ci.nsIAboutModule.IS_SECURE_CHROME_UI |
      Ci.nsIAboutModule.URI_SAFE_FOR_UNTRUSTED_CONTENT
    );
  }

  newChannel(aURI, aLoadInfo) {
    const targetURI = Services.io.newURI(
      "chrome://browser/content/preferences/preferences.xhtml#mozaika"
    );
    const channel = Services.io.newChannelFromURIWithLoadInfo(targetURI, aLoadInfo);
    channel.originalURI = aURI;
    return channel;
  }
}

export const MozaikaBrowserManager = {
  _initialized: false,
  _aboutFactory: null,
  _styleURI: null,
  _newTabProcessRegistered: false,

  init() {
    if (this._initialized) return;
    this._initialized = true;

    this.ensureHomeDefaultPrefs();
    this.registerResourceMessageHandler();
    this.ensureResourceExtensionPolicy();
    this.syncStartupThemeSharedData();
    this.registerAboutMozaika();
    this.registerAboutNewTab();
    this.registerGlobalStylesheet();
    if (typeof Services?.tm?.idleDispatchToMainThread === "function") {
      Services.tm.idleDispatchToMainThread(() => {
        if (this._initialized) {
          this.ensureNewTabFeeds();
        }
      });
    } else {
      this.ensureNewTabFeeds();
    }
    this.registerNewTabActor();
    this.registerFarblingActor();
    this.initMediaIntegrations();

    Services.obs.addObserver(this, "domwindowopened");
    Services.obs.addObserver(this, "browser-delayed-startup-finished");
    try {
      Services.prefs?.addObserver?.("mozaika.home.enabled", this);
    } catch (_) {}

    // Initialize on any already-open browser windows
    const winEnum = Services.wm.getEnumerator("navigator:browser");
    while (winEnum.hasMoreElements()) {
      const win = winEnum.getNext();
      if (win && win.gBrowser) {
        this.attachToWindow(win);
      }
    }
  },

  uninit() {
    if (!this._initialized) return;
    this._initialized = false;
    this.uninitMediaIntegrations();
    try {
      Services.obs.removeObserver(this, "domwindowopened");
    } catch (_) {}
    try {
      Services.obs.removeObserver(this, "browser-delayed-startup-finished");
    } catch (_) {}
    try {
      Services.prefs?.removeObserver?.("mozaika.home.enabled", this);
    } catch (_) {}
    try {
      Services.ppmm?.removeMessageListener?.(MOZAIKA_RESOURCE_MSG, this);
      Services.ppmm?.removeMessageListener?.(MOZAIKA_BASEURL_MSG, this);
    } catch (_) {}
  },

  ensureResourceExtensionPolicy() {
    try {
      const rootDir = this._resolveMozaikaRootDir();
      if (!rootDir) return;
      const baseURL = Services.io.newFileURI(rootDir).spec;
      if (Services?.ppmm?.sharedData) {
        Services.ppmm.sharedData.set("mozaika:resourceExt", {
          id: MOZAIKA_RESOURCE_EXT_ID,
          uuid: MOZAIKA_RESOURCE_UUID,
          baseURL,
        });
        Services.ppmm.sharedData.flush?.();
      }
      if (
        typeof WebExtensionPolicy === "function" &&
        !WebExtensionPolicy.getByID(MOZAIKA_RESOURCE_EXT_ID)
      ) {
        const MatchPatternSetCtor = globalThis.MatchPatternSet;
        const policy = new WebExtensionPolicy({
          id: MOZAIKA_RESOURCE_EXT_ID,
          mozExtensionHostname: MOZAIKA_RESOURCE_UUID,
          baseURL,
          version: "1.0",
          isPrivileged: true,
          allowedOrigins: MatchPatternSetCtor ? new MatchPatternSetCtor([]) : null,
          localizeCallback(str) {
            return str;
          },
          readyPromise: Promise.resolve(),
        });
        policy.active = true;
        this._resourcePolicy = policy;
      }
    } catch (e) {
      console.warn("[MozaikaBrowserManager] ensureResourceExtensionPolicy warning:", e);
    }
  },

  _resolveMozaikaRootDir() {
    if (this._mozaikaRootDir?.exists?.()) {
      return this._mozaikaRootDir;
    }
    try {
      const resProto = Services.io
        .getProtocolHandler("resource")
        .QueryInterface(Ci.nsISubstitutingProtocolHandler || Ci.nsIResProtocolHandler);
      if (resProto.hasSubstitution("mozaika")) {
        const sub = resProto.getSubstitution("mozaika");
        if (sub instanceof Ci.nsIFileURL && sub.file?.exists()) {
          this._mozaikaRootDir = sub.file.clone();
          return this._mozaikaRootDir;
        }
      }
    } catch (_) {}
    try {
      let cur = Services.dirsvc.get("GreD", Ci.nsIFile);
      for (let i = 0; i < 4 && cur; i++) {
        const probe = cur.clone();
        probe.append("src");
        probe.append("browser");
        probe.append("components");
        probe.append("mozaika");
        probe.append("MozaikaBrowserManager.sys.mjs");
        if (probe.exists()) {
          this._mozaikaRootDir = cur.clone();
          return this._mozaikaRootDir;
        }
        cur = cur.parent;
      }
    } catch (_) {}
    return null;
  },

  registerResourceMessageHandler() {
    if (this._resourceListenerAdded) return;
    try {
      if (Services?.ppmm?.addMessageListener) {
        this._resolveMozaikaRootDir();
        Services.ppmm.addMessageListener(MOZAIKA_RESOURCE_MSG, this);
        Services.ppmm.addMessageListener(MOZAIKA_BASEURL_MSG, this);
        this._resourceListenerAdded = true;
      }
    } catch (e) {
      console.warn("[MozaikaBrowserManager] registerResourceMessageHandler warning:", e);
    }
  },

  receiveMessage(message) {
    if (message?.name === MOZAIKA_BASEURL_MSG) {
      const rootDir = this._resolveMozaikaRootDir();
      return {
        id: MOZAIKA_RESOURCE_EXT_ID,
        uuid: MOZAIKA_RESOURCE_UUID,
        baseURL: rootDir ? Services.io.newFileURI(rootDir).spec : "",
      };
    }
    if (message?.name !== MOZAIKA_RESOURCE_MSG) {
      return null;
    }
    return this.readMozaikaResourceSync(message.data?.path || "");
  },

  readMozaikaResourceSync(rawPath) {
    try {
      const rootDir = this._resolveMozaikaRootDir();
      if (!rootDir) {
        return { ok: false, error: "Root directory not resolved" };
      }

      let clean = String(rawPath || "").split(/[?#]/)[0];
      try {
        clean = decodeURIComponent(clean);
      } catch (_) {}
      clean = clean.replace(/\\/g, "/").replace(/^\/+/, "");

      if (!clean || clean.includes("\0") || clean.includes(":")) {
        return { ok: false, error: "Invalid resource path" };
      }
      const parts = clean.split("/").filter(Boolean);
      if (parts.length < 2 || (parts[0] !== "src" && parts[0] !== "branding")) {
        return { ok: false, error: "Disallowed resource path" };
      }
      for (const p of parts) {
        if (p === "." || p === "..") {
          return { ok: false, error: "Path traversal rejected" };
        }
      }

      const file = rootDir.clone();
      for (const p of parts) {
        file.append(p);
      }
      if (!file.exists() || !file.isFile()) {
        return { ok: false, error: "File not found" };
      }
      if (file.fileSize > 16 * 1024 * 1024) {
        return { ok: false, error: "File exceeds max resource size" };
      }

      const fis = Cc["@mozilla.org/network/file-input-stream;1"].createInstance(
        Ci.nsIFileInputStream
      );
      fis.init(file, -1, 0, 0);
      const bis = Cc["@mozilla.org/binaryinputstream;1"].createInstance(
        Ci.nsIBinaryInputStream
      );
      bis.setInputStream(fis);
      let bytes;
      try {
        const size = file.fileSize;
        bytes = size > 0 ? new Uint8Array(bis.readByteArray(size)) : new Uint8Array(0);
      } finally {
        try { bis.close(); } catch (_) {}
        try { fis.close(); } catch (_) {}
      }

      const lower = clean.toLowerCase();
      const dotIdx = lower.lastIndexOf(".");
      const ext = dotIdx >= 0 ? lower.slice(dotIdx) : "";
      const contentType = RESOURCE_MIME_BY_EXT[ext] || "application/octet-stream";

      return { ok: true, contentType, bytes };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  },

  _getStartupThemeHelpers() {
    try {
      if (typeof ChromeUtils !== "undefined" && typeof ChromeUtils.importESModule === "function") {
        const engineMod = ChromeUtils.importESModule(
          "resource://mozaika/src/browser/components/theme/MaterialYouEngine.sys.mjs"
        );
        const themeMod = ChromeUtils.importESModule(
          "resource://mozaika/src/browser/components/theme/MozaikaThemeManager.sys.mjs"
        );
        if (themeMod?.buildStartupThemeSnapshot) {
          return {
            engine: engineMod?.MaterialYouEngine || null,
            buildStartupThemeSnapshot: themeMod.buildStartupThemeSnapshot,
            applyThemeSnapshotToWindow: themeMod.applyThemeSnapshotToWindow,
            publishStartupThemeSnapshot: themeMod.publishStartupThemeSnapshot,
          };
        }
      }
    } catch (_) {}
    return null;
  },

  syncStartupThemeSharedData(win = null) {
    try {
      const helpers = this._getStartupThemeHelpers();
      if (!helpers) return null;
      const prefSvc = win?.Services?.prefs || (typeof Services !== "undefined" ? Services.prefs : null);
      if (!prefSvc) return null;
      const snapshot = helpers.buildStartupThemeSnapshot({
        prefs: prefSvc,
        win,
        engine: helpers.engine,
      });
      helpers.publishStartupThemeSnapshot?.(snapshot);
      return snapshot;
    } catch (_) {
      return null;
    }
  },

  /**
   * Synchronously hydrates a browser.xhtml window at DOMContentLoaded (BEFORE
   * Gecko's very first paint) with the user's persisted Material You / Monochrome
   * colors, Tinted Blur + Wallpaper backdrop, Compact Mode (sidebar + topbar),
   * sidebar side & exact width, toolbar visibility & URL bar centering, and
   * Essentials root layout tokens — eliminating visible "loading on top of Firefox".
   */
  prehydrateBrowserWindow(win) {
    if (!win || win._mozaikaPrehydrated || win._mozaikaAttached) return false;
    const doc = win.document;
    const root = doc?.documentElement;
    if (!root) return false;

    const prefSvc = win.Services?.prefs || (typeof Services !== "undefined" ? Services.prefs : null);
    if (!prefSvc) return false;

    win._mozaikaPrehydrated = true;

    const getBool = (k, d = false) => {
      try {
        return Boolean(prefSvc.getBoolPref(k, d));
      } catch (_) {
        return d;
      }
    };
    const getStr = (k, d = "") => {
      try {
        return prefSvc.getStringPref(k, d) || d;
      } catch (_) {
        return d;
      }
    };
    const getInt = (k, d = 0) => {
      try {
        return Number(prefSvc.getIntPref(k, d));
      } catch (_) {
        return d;
      }
    };

    // 1. Material You / Monochrome Theme, OKLab pills, Blur & Wallpaper Backdrop
    try {
      const helpers = this._getStartupThemeHelpers();
      if (helpers) {
        const snapshot = helpers.buildStartupThemeSnapshot({
          prefs: prefSvc,
          win,
          engine: helpers.engine,
        });
        helpers.applyThemeSnapshotToWindow?.(win, snapshot);
        helpers.publishStartupThemeSnapshot?.(snapshot);
      }
    } catch (_) {}

    // 2. Compact Mode & 4-Direction Dock Axis / Bar Mode (Left | Right | Top | Bottom)
    const verticalTabs = getBool("sidebar.verticalTabs", true);
    const posStart = getBool("sidebar.position_start", true);
    const compactSidebar = verticalTabs && getBool("mozaika.compact.sidebar", false);
    const collapsedRail = verticalTabs && !compactSidebar && getBool("mozaika.sidebar.collapsedRail", false);
    const railExpandOnHover = getBool("mozaika.sidebar.railExpandOnHover", true);
    const compactTopbar = getBool("mozaika.compact.topbar", false);
    const topbarStyle = getStr("mozaika.compact.topbarStyle", "pushdown");
    const rawTabbarPos = getStr("mozaika.tabbar.position", "top");
    const horizTabbarPos = rawTabbarPos === "bottom" ? "bottom" : "top";
    const rawHorizMode = getStr("mozaika.tabbar.horizontalMode", "expanded");
    const horizTabbarMode =
      rawHorizMode === "rail" || rawHorizMode === "hidden" ? rawHorizMode : "expanded";
    const dockPosition = verticalTabs
      ? posStart
        ? "left"
        : "right"
      : horizTabbarPos;

    root.setAttribute("mozaika-tabbar-axis", verticalTabs ? "vertical" : "horizontal");
    root.setAttribute("mozaika-dock-position", dockPosition);

    if (compactSidebar) {
      root.setAttribute("mozaika-compact-sidebar", "true");
    } else {
      root.removeAttribute("mozaika-compact-sidebar");
    }
    if (collapsedRail) {
      root.setAttribute("mozaika-sidebar-rail", "true");
      if (railExpandOnHover) {
        root.setAttribute("mozaika-sidebar-rail-hover", "true");
        root.removeAttribute("mozaika-sidebar-rail-static");
      } else {
        root.removeAttribute("mozaika-sidebar-rail-hover");
        root.setAttribute("mozaika-sidebar-rail-static", "true");
      }
    } else {
      root.removeAttribute("mozaika-sidebar-rail");
      root.removeAttribute("mozaika-sidebar-rail-hover");
      root.removeAttribute("mozaika-sidebar-rail-static");
    }
    if (verticalTabs) {
      root.setAttribute("mozaika-vertical-tabs", "true");
      root.removeAttribute("mozaika-tabbar-bottom");
      root.removeAttribute("mozaika-tabbar-rail");
      root.removeAttribute("mozaika-tabbar-rail-hover");
      root.removeAttribute("mozaika-tabbar-rail-static");
      root.removeAttribute("mozaika-tabbar-autohide");
    } else {
      root.removeAttribute("mozaika-vertical-tabs");
      if (horizTabbarPos === "bottom") {
        root.setAttribute("mozaika-tabbar-bottom", "true");
      } else {
        root.removeAttribute("mozaika-tabbar-bottom");
      }
      if (horizTabbarMode === "rail") {
        root.setAttribute("mozaika-tabbar-rail", "true");
        root.removeAttribute("mozaika-tabbar-autohide");
        if (railExpandOnHover) {
          root.setAttribute("mozaika-tabbar-rail-hover", "true");
          root.removeAttribute("mozaika-tabbar-rail-static");
        } else {
          root.removeAttribute("mozaika-tabbar-rail-hover");
          root.setAttribute("mozaika-tabbar-rail-static", "true");
        }
      } else if (horizTabbarMode === "hidden") {
        root.removeAttribute("mozaika-tabbar-rail");
        root.removeAttribute("mozaika-tabbar-rail-hover");
        root.removeAttribute("mozaika-tabbar-rail-static");
        root.setAttribute("mozaika-tabbar-autohide", "true");
      } else {
        root.removeAttribute("mozaika-tabbar-rail");
        root.removeAttribute("mozaika-tabbar-rail-hover");
        root.removeAttribute("mozaika-tabbar-rail-static");
        root.removeAttribute("mozaika-tabbar-autohide");
      }
    }
    if (compactTopbar) {
      root.setAttribute("mozaika-compact-topbar", "true");
    } else {
      root.removeAttribute("mozaika-compact-topbar");
    }
    root.setAttribute(
      "mozaika-compact-topbar-style",
      topbarStyle === "floating" ? "floating" : "pushdown"
    );

    // 3. Sidebar Side, Saved Custom Width, Always-Expanded Strip / Rail & Initial Folders/Workspace
    if (!posStart) {
      root.setAttribute("mozaika-sidebar-right", "true");
    } else {
      root.removeAttribute("mozaika-sidebar-right");
    }

    const savedSidebarW = getInt("mozaika.sidebar.width", 0);
    const effectiveSidebarW =
      savedSidebarW > 0 ? Math.max(180, Math.min(420, Math.round(savedSidebarW))) : 220;
    const liveSidebarW = !verticalTabs
      ? 0
      : collapsedRail
        ? 56
        : effectiveSidebarW + (compactSidebar ? 6 : 0);
    if (root.style?.setProperty) {
      root.style.setProperty("--mozaika-sidebar-custom-width", `${effectiveSidebarW}px`);
      root.style.setProperty("--sidebar-expanded-launcher-width", `${effectiveSidebarW}px`);
      root.style.setProperty("--mozaika-sidebar-live-width", `${liveSidebarW}px`);
      root.style.setProperty("--mozaika-topbar-height", "52px");
    }

    const wsEnabled = getBool("mozaika.workspaces.enabled", true);
    const activeWsId = getStr("mozaika.workspaces.active", "ws-default") || "ws-default";
    if (wsEnabled) {
      root.setAttribute("mozaika-active-workspace", activeWsId);
    }

    const sc = doc.getElementById?.("sidebar-container");
    const sidebarMain =
      doc.getElementById?.("sidebar-main") || doc.querySelector?.("sidebar-main");
    const tc = doc.getElementById?.("tabbrowser-tabs");
    const asb = tc?.arrowScrollbox || doc.getElementById?.("tabbrowser-arrowscrollbox");

    if (verticalTabs) {
      if (collapsedRail) {
        if (sc) {
          sc.setAttribute?.("sidebar-launcher-expanded", "");
          sc.style?.setProperty?.("--mozaika-sidebar-custom-width", `${effectiveSidebarW}px`);
        }
        if (sidebarMain) {
          sidebarMain.setAttribute?.("expanded", "");
          sidebarMain.setAttribute?.("customWidth", "");
          sidebarMain.setAttribute?.("mozaika-rail-collapsed", "true");
        }
        if (tc && tc.getAttribute?.("orient") === "vertical") {
          tc.setAttribute?.("expanded", "");
        }
        if (asb) {
          asb.setAttribute?.("mozaika-rail-mode", "true");
          asb.setAttribute?.("mozaika-rail-collapsed", "true");
        }
      } else {
        if (sc) {
          sc.setAttribute?.("sidebar-launcher-expanded", "");
          if (sc.style?.setProperty) {
            sc.style.setProperty("--mozaika-sidebar-custom-width", `${effectiveSidebarW}px`);
            sc.style.setProperty("width", `${effectiveSidebarW}px`, "important");
            sc.style.setProperty("flex-basis", `${effectiveSidebarW}px`, "important");
          }
        }
        if (sidebarMain) {
          sidebarMain.setAttribute?.("expanded", "");
          sidebarMain.setAttribute?.("customWidth", "");
        }
        if (tc && tc.getAttribute?.("orient") === "vertical") {
          tc.setAttribute?.("expanded", "");
        }
      }

      // Pre-mark mozaika-folders-above-home so #vertical-tabs-newtab-button never flashes at top on boot
      let hasActiveFolders = false;
      try {
        const rawFolders = getStr("mozaika.folders.catalog", "[]");
        const parsedFolders = JSON.parse(rawFolders);
        if (Array.isArray(parsedFolders)) {
          hasActiveFolders = parsedFolders.some(
            (f) => f && f.id && (!wsEnabled || !f.workspaceId || f.workspaceId === activeWsId)
          );
        }
      } catch (_) {}
      if (hasActiveFolders) {
        tc?.setAttribute?.("mozaika-folders-above-home", "true");
        asb?.setAttribute?.("mozaika-folders-above-home", "true");
        asb?.setAttribute?.("mozaika-sidebar-expanded", "true");
      }
    } else {
      // Horizontal mode: clear vertical rail/sidebar ghost attributes & inline widths before first paint
      if (sc?.style?.removeProperty) {
        sc.style.removeProperty("width");
        sc.style.removeProperty("min-width");
        sc.style.removeProperty("max-width");
        sc.style.removeProperty("flex-basis");
      }
      sidebarMain?.removeAttribute?.("mozaika-rail-collapsed");
      asb?.removeAttribute?.("mozaika-rail-mode");
      asb?.removeAttribute?.("mozaika-rail-collapsed");
      if (horizTabbarMode === "rail") {
        tc?.setAttribute?.("mozaika-tabbar-rail", "true");
        asb?.setAttribute?.("mozaika-tabbar-rail", "true");
      } else {
        tc?.removeAttribute?.("mozaika-tabbar-rail");
        asb?.removeAttribute?.("mozaika-tabbar-rail");
      }
      // Pre-mount bottom dock before first paint if Bottom dock is active,
      // or place #TabsToolbar directly BELOW #nav-bar when Top dock is active.
      const tabsToolbar = doc.getElementById?.("TabsToolbar");
      if (horizTabbarPos === "bottom") {
        const browserEl = doc.getElementById?.("browser");
        if (tabsToolbar && browserEl?.parentNode) {
          let bottomDock = doc.getElementById?.("mozaika-bottom-dock");
          if (!bottomDock && typeof doc.createXULElement === "function") {
            bottomDock = doc.createXULElement("vbox");
            bottomDock.id = "mozaika-bottom-dock";
            bottomDock.className = "mozaika-bottom-dock";
            browserEl.parentNode.insertBefore(bottomDock, browserEl.nextSibling || null);
          } else if (!bottomDock && typeof doc.createElement === "function") {
            bottomDock = doc.createElement("div");
            bottomDock.id = "mozaika-bottom-dock";
            bottomDock.className = "mozaika-bottom-dock";
            browserEl.parentNode.insertBefore(bottomDock, browserEl.nextSibling || null);
          }
          if (bottomDock && tabsToolbar.parentNode !== bottomDock) {
            bottomDock.appendChild(tabsToolbar);
          }
        }
      } else if (tabsToolbar) {
        const toolbox = doc.getElementById?.("navigator-toolbox");
        const navBar = doc.getElementById?.("nav-bar");
        if (toolbox && navBar && navBar.parentNode === toolbox && tabsToolbar.previousSibling !== navBar) {
          toolbox.insertBefore(tabsToolbar, navBar.nextSibling || null);
        }
      }
    }

    // 4. Toolbar Visibility & Centered Address Bar
    const centeredUrlbar = getBool("mozaika.toolbar.centeredUrlbar", true);
    root.setAttribute("mozaika-urlbar-centered", centeredUrlbar ? "true" : "false");
    for (const btn of STARTUP_TOOLBAR_BUTTON_PREFS) {
      const visible = getBool(btn.pref, btn.defaultVal);
      root.setAttribute(`mozaika-hide-btn-${btn.id}`, visible ? "false" : "true");
    }

    // 5. Essentials Root Layout Tokens
    const essentialsEnabled = getBool("mozaika.essentials.enabled", true);
    const essentialsCols = Math.max(2, Math.min(5, getInt("mozaika.essentials.columns", 3) || 3));
    const essentialsSize = getStr("mozaika.essentials.tileSize", "compact");
    const essentialsDormant = getStr("mozaika.essentials.dormantStyle", "tinted");
    if (essentialsEnabled) {
      root.setAttribute("mozaika-essentials-enabled", "true");
    } else {
      root.removeAttribute("mozaika-essentials-enabled");
    }
    root.setAttribute("mozaika-essentials-cols", String(essentialsCols));
    root.setAttribute("mozaika-essentials-size", essentialsSize);
    root.setAttribute("mozaika-essentials-dormant", essentialsDormant);
    root.style?.setProperty?.("--mozaika-essentials-cols", String(essentialsCols));

    // 6. Scroll Profile Attribute
    const explicitScroll = getStr("mozaika.scrolling.profile", "");
    const scrollProfile =
      explicitScroll === "stock" || explicitScroll === "msd-120hz"
        ? explicitScroll
        : getBool("general.smoothScroll.msdPhysics.enabled", true)
          ? "msd-120hz"
          : "stock";
    root.setAttribute("mozaika-scroll-profile", scrollProfile);

    return true;
  },

  markWindowBeforeLoaded(win) {
    if (!win) return;
    try {
      const href = win.location?.href || "";
      const isInitialOrBrowser =
        !href || href === "about:blank" || href === "chrome://browser/content/browser.xhtml";
      if (isInitialOrBrowser && !win._mozaikaAttached && !win._mozaikaManagedByDevLoader) {
        win.document?.documentElement?.setAttribute?.("mozaika-before-loaded", "true");
      }
      if (!win._mozaikaBeforeLoadedHooked && typeof win.addEventListener === "function") {
        win._mozaikaBeforeLoadedHooked = true;
        win.addEventListener(
          "DOMContentLoaded",
          () => {
            try {
              if (
                win.location?.href === "chrome://browser/content/browser.xhtml" &&
                !win._mozaikaAttached &&
                !win._mozaikaManagedByDevLoader
              ) {
                win.document?.documentElement?.setAttribute?.("mozaika-before-loaded", "true");
                this.prehydrateBrowserWindow(win);
              } else if (win.location?.href && win.location.href !== "chrome://browser/content/browser.xhtml") {
                win.document?.documentElement?.removeAttribute?.("mozaika-before-loaded");
                const hostWin = Services?.wm?.getMostRecentWindow?.("navigator:browser");
                if (win.location.href.startsWith("chrome://browser/content/places/places.xhtml")) {
                  hostWin?.gMozaikaPreferences?.syncThemeToPlacesWindow?.(win);
                } else if (hostWin?.gMozaikaPreferences?.isChromeDialogUrl?.(win.location.href)) {
                  hostWin.gMozaikaPreferences.applyThemeToChromeDialogDocument?.(win.document);
                }
              }
            } catch (_) {}
          },
          { once: true }
        );
        win.addEventListener(
          "load",
          () => {
            try {
              if (win.location?.href !== "chrome://browser/content/browser.xhtml") return;
              // Run immediately after gBrowserInit.onLoad() in the same microtask turn,
              // BEFORE MozAfterPaint / _delayedStartup / browser-delayed-startup-finished!
              Promise.resolve().then(() => {
                try {
                  if (
                    win.closed ||
                    win._mozaikaAttached ||
                    win._mozaikaManagedByDevLoader ||
                    !win.gBrowser?.tabContainer
                  ) {
                    return;
                  }
                  this.attachToWindow(win, { earlyLoad: true });
                } catch (_) {}
              });
            } catch (_) {}
          },
          { once: true }
        );
      }
    } catch (_) {}
  },

  clearWindowBeforeLoaded(win) {
    const clear = () => {
      try {
        win?.document?.documentElement?.removeAttribute?.("mozaika-before-loaded");
      } catch (_) {}
    };
    if (typeof win?.requestAnimationFrame === "function") {
      win.requestAnimationFrame(clear);
    } else {
      clear();
    }
  },

  observe(subject, topic, data) {
    if (topic === "domwindowopened" && subject) {
      this.markWindowBeforeLoaded(subject);
      return;
    }
    if (topic === "browser-delayed-startup-finished" && subject) {
      if (!subject._mozaikaAttached && !subject._mozaikaManagedByDevLoader) {
        this.attachToWindow(subject);
      } else {
        try {
          subject.gMozaikaSpatial?.onDelayedStartupFinished?.();
        } catch (_) {}
        const stillRestoring = Boolean(
          subject.gMozaikaSpatial?._isRestoringSession ||
            subject.gMozaikaSpatial?._awaitingSessionRestore
        );
        if (!stillRestoring) {
          this.clearWindowBeforeLoaded(subject);
        }
      }
      return;
    }
    if (topic === "nsPref:changed" && data === "mozaika.home.enabled") {
      this.syncStockNewTabActorRegistration();
      this.invalidatePreloadedNewTabBrowsers();
    }
  },

  ensureHomeDefaultPrefs() {
    try {
      const defBranch = Services?.prefs?.getDefaultBranch?.("");
      if (!defBranch) return;
      if (defBranch.getPrefType("mozaika.home.enabled") === Services.prefs.PREF_INVALID) {
        defBranch.setBoolPref("mozaika.home.enabled", true);
      }
      if (defBranch.getPrefType("mozaika.home.gridPreset") === Services.prefs.PREF_INVALID) {
        defBranch.setStringPref("mozaika.home.gridPreset", "5x4");
      }
      if (defBranch.getPrefType("mozaika.home.iconSize") === Services.prefs.PREF_INVALID) {
        defBranch.setStringPref("mozaika.home.iconSize", "medium");
      }
      if (defBranch.getPrefType("mozaika.home.searchPosition") === Services.prefs.PREF_INVALID) {
        defBranch.setStringPref("mozaika.home.searchPosition", "top");
      }
      if (defBranch.getPrefType("mozaika.home.blurCustom") === Services.prefs.PREF_INVALID) {
        defBranch.setBoolPref("mozaika.home.blurCustom", false);
      }
      if (defBranch.getPrefType("mozaika.home.blurEnabled") === Services.prefs.PREF_INVALID) {
        defBranch.setBoolPref("mozaika.home.blurEnabled", true);
      }
      if (defBranch.getPrefType("mozaika.home.blurIntensity") === Services.prefs.PREF_INVALID) {
        defBranch.setStringPref("mozaika.home.blurIntensity", "balanced");
      }
      if (defBranch.getPrefType("mozaika.home.blurIntensityPercent") === Services.prefs.PREF_INVALID) {
        defBranch.setIntPref("mozaika.home.blurIntensityPercent", 60);
      }
      if (defBranch.getPrefType("mozaika.home.blurTintPercent") === Services.prefs.PREF_INVALID) {
        defBranch.setIntPref("mozaika.home.blurTintPercent", 14);
      }
      if (defBranch.getPrefType("mozaika.taskbar.mediaControls") === Services.prefs.PREF_INVALID) {
        defBranch.setBoolPref("mozaika.taskbar.mediaControls", true);
      }
      if (defBranch.getPrefType("mozaika.media.sidebarCompact") === Services.prefs.PREF_INVALID) {
        defBranch.setBoolPref("mozaika.media.sidebarCompact", true);
      }
      // Register Material You & Blur defaults on default branch so prefs.js overrides survive restarts.
      for (const [prefName, defaultVal] of [
        ["mozaika.theme.mode", "materialYou"],
        ["mozaika.theme.source", "wallpaper"],
        ["mozaika.theme.variant", "tonalSpot"],
        ["mozaika.theme.seedHex", "#818cf8"],
        ["mozaika.theme.wallpaperId", "nebula"],
        ["mozaika.theme.appearance", "system"],
        ["mozaika.theme.blurIntensity", "balanced"],
      ]) {
        if (defBranch.getPrefType(prefName) === Services.prefs.PREF_INVALID) {
          defBranch.setStringPref(prefName, defaultVal);
        }
      }
      if (defBranch.getPrefType("mozaika.theme.blur") === Services.prefs.PREF_INVALID) {
        defBranch.setBoolPref("mozaika.theme.blur", true);
      }
      if (defBranch.getPrefType("mozaika.theme.blurIntensityPercent") === Services.prefs.PREF_INVALID) {
        defBranch.setIntPref("mozaika.theme.blurIntensityPercent", 60);
      }
      // Keep restored pinned & essential tabs unloaded until explicitly clicked.
      defBranch.setBoolPref("browser.sessionstore.restore_on_demand", true);
      defBranch.setBoolPref("browser.sessionstore.restore_pinned_tabs_on_demand", true);
      // Enable Ctrl+Tab MRU cycling by default in Mozaika (user can still toggle in Settings).
      defBranch.setBoolPref("browser.ctrlTab.sortByRecentlyUsed", true);
      try {
        const ss = ChromeUtils?.importESModule?.(
          "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs"
        )?.SessionStore;
        if (typeof ss?.persistTabAttribute === "function") {
          for (const attr of [
            "mozaika-essential",
            "mozaika-essential-id",
            "mozaika-locked-url",
            "mozaika-explicit-container",
          ]) {
            ss.persistTabAttribute(attr);
          }
        }
      } catch (_) {}
    } catch (_) {}
  },

  initMediaIntegrations() {
    try {
      if (typeof ChromeUtils !== "undefined" && typeof ChromeUtils.importESModule === "function") {
        const mediaMod = ChromeUtils.importESModule(
          "resource://mozaika/src/browser/components/media/MozaikaMediaManager.sys.mjs"
        );
        mediaMod?.MozaikaMediaManager?.init?.();
        const taskbarMod = ChromeUtils.importESModule(
          "resource://mozaika/src/browser/components/media/MozaikaMediaTaskbar.sys.mjs"
        );
        taskbarMod?.MozaikaMediaTaskbar?.init?.();
      }
    } catch (e) {
      console.warn("[MozaikaBrowserManager] initMediaIntegrations warning:", e);
    }
  },

  uninitMediaIntegrations() {
    try {
      if (typeof ChromeUtils !== "undefined" && typeof ChromeUtils.importESModule === "function") {
        const taskbarMod = ChromeUtils.importESModule(
          "resource://mozaika/src/browser/components/media/MozaikaMediaTaskbar.sys.mjs"
        );
        taskbarMod?.MozaikaMediaTaskbar?.destroy?.();
        const mediaMod = ChromeUtils.importESModule(
          "resource://mozaika/src/browser/components/media/MozaikaMediaManager.sys.mjs"
        );
        mediaMod?.MozaikaMediaManager?.destroy?.();
      }
    } catch (_) {}
  },

  registerAboutNewTab() {
    if (this._newTabProcessRegistered) {
      this.syncStockNewTabActorRegistration();
      return;
    }
    this._newTabProcessRegistered = true;

    try {
      if (Services?.scriptloader?.loadSubScript) {
        Services.scriptloader.loadSubScript(ABOUT_NEWTAB_PROCESS_SCRIPT, globalThis);
      }
    } catch (e) {
      console.warn("[MozaikaBrowserManager] Parent about:newtab registration warning:", e);
    }

    try {
      if (Services?.ppmm?.loadProcessScript) {
        Services.ppmm.loadProcessScript(ABOUT_NEWTAB_PROCESS_SCRIPT, true);
      }
    } catch (e) {
      console.warn("[MozaikaBrowserManager] ppmm about:newtab process script warning:", e);
    }

    this.syncStockNewTabActorRegistration();
  },

  syncStockNewTabActorRegistration() {
    if (typeof ChromeUtils === "undefined" || !ChromeUtils.registerWindowActor) return;
    let homeEnabled = true;
    try {
      homeEnabled = Services.prefs.getBoolPref("mozaika.home.enabled", true);
    } catch (_) {}

    if (homeEnabled) {
      // Prevent stock AboutNewTabChild from injecting Activity Stream / React into mozaika-home.html
      if (typeof ChromeUtils.unregisterWindowActor === "function") {
        try {
          ChromeUtils.unregisterWindowActor("AboutNewTab");
        } catch (_) {}
      }
    } else {
      try {
        ChromeUtils.registerWindowActor("AboutNewTab", {
          parent: {
            esModuleURI: "resource:///actors/AboutNewTabParent.sys.mjs",
          },
          child: {
            esModuleURI: "resource:///actors/AboutNewTabChild.sys.mjs",
            events: {
              DOMDocElementInserted: {},
              DOMContentLoaded: { capture: true },
              load: { capture: true },
              unload: { capture: true },
              pageshow: {},
              visibilitychange: {},
            },
            observers: ["intl:l10n-sources-changed"],
          },
          matches: ["about:home*", "about:newtab*"],
          remoteTypes: ["privilegedabout"],
        });
      } catch (_) {}
    }
  },

  invalidatePreloadedNewTabBrowsers() {
    try {
      const { NewTabPagePreloading } = ChromeUtils.importESModule(
        "moz-src:///browser/components/tabbrowser/NewTabPagePreloading.sys.mjs"
      );
      const winEnum = Services.wm.getEnumerator("navigator:browser");
      while (winEnum.hasMoreElements()) {
        const win = winEnum.getNext();
        if (win?.gBrowser) {
          try {
            NewTabPagePreloading?.removePreloadedBrowser?.(win);
          } catch (_) {}
        }
      }
    } catch (_) {}
    try {
      const { AboutNewTab } = ChromeUtils.importESModule(
        "resource:///modules/AboutNewTab.sys.mjs"
      );
      AboutNewTab?.notifyChange?.();
    } catch (_) {}
  },

  registerAboutMozaika() {
    try {
      const registrar = Components.manager.QueryInterface(Ci.nsIComponentRegistrar);
      if (registrar.isContractIDRegistered(ABOUT_MOZAIKA_CONTRACT)) {
        return;
      }
      const cid = Components.ID(ABOUT_MOZAIKA_CID_STR);
      const factory = {
        createInstance(iid) {
          return new MozaikaAboutHandler().QueryInterface(iid);
        },
      };
      registrar.registerFactory(
        cid,
        "Mozaika About Module (about:mozaika)",
        ABOUT_MOZAIKA_CONTRACT,
        factory
      );
      this._aboutFactory = factory;
    } catch (e) {
      console.warn("[MozaikaBrowserManager] registerAboutMozaika warning:", e);
    }
  },

  isHotReloadEnabled() {
    try {
      return Boolean(Services?.prefs?.getBoolPref?.("mozaika.dev.hotReload", false));
    } catch (_) {
      return false;
    }
  },

  ensureWindowESModules(win) {
    if (!win || typeof ChromeUtils === "undefined" || typeof ChromeUtils.importESModule !== "function") {
      return;
    }
    for (const spec of CORE_ES_MODULES) {
      try {
        const mod = ChromeUtils.importESModule(spec);
        if (mod && typeof mod === "object") {
          for (const [key, val] of Object.entries(mod)) {
            if (key && val !== undefined) {
              win[key] = val;
            }
          }
        }
      } catch (e) {
        console.warn(`[MozaikaBrowserManager] Failed to import ${spec}:`, e);
      }
    }
  },

  registerGlobalStylesheet() {
    try {
      const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(
        Ci.nsIStyleSheetService
      );
      const hotReload = this.isHotReloadEnabled();
      const spec = hotReload ? `${STYLESHEET_SPEC}?t=${Date.now()}` : STYLESHEET_SPEC;
      const uri = Services.io.newURI(spec);
      if (!hotReload && sss.sheetRegistered(uri, sss.USER_SHEET)) {
        this._styleURI = uri;
        return;
      }
      if (this._styleURI) {
        if (sss.sheetRegistered(this._styleURI, sss.USER_SHEET)) {
          sss.unregisterSheet(this._styleURI, sss.USER_SHEET);
        }
        if (sss.sheetRegistered(this._styleURI, sss.AUTHOR_SHEET)) {
          sss.unregisterSheet(this._styleURI, sss.AUTHOR_SHEET);
        }
      }
      sss.loadAndRegisterSheet(uri, sss.USER_SHEET);
      this._styleURI = uri;
    } catch (e) {
      console.warn("[MozaikaBrowserManager] registerGlobalStylesheet warning:", e);
    }
  },

  ensureNewTabFeeds() {
    try {
      Services.prefs.setBoolPref(
        "browser.newtabpage.activity-stream.testing.shouldInitializeFeeds",
        true
      );
      Services.prefs.setBoolPref("browser.newtabpage.enabled", true);
      Services.prefs.setBoolPref("browser.newtab.preload", true);

      const { AboutNewTab } = ChromeUtils.importESModule(
        "resource:///modules/AboutNewTab.sys.mjs"
      );
      if (AboutNewTab?.activityStream?.store) {
        const as = AboutNewTab.activityStream;
        const store = as.store;
        store._feedFactories = as.feeds;
        for (const [pref] of as.feeds) {
          if (!store.feeds.has(pref) && store._prefs.get(pref)) {
            try {
              store.initFeed(pref);
            } catch (_) {}
          }
        }
      }
    } catch (e) {
      console.warn("[MozaikaBrowserManager] ensureNewTabFeeds warning:", e);
    }
  },

  registerNewTabActor() {
    try {
      if (typeof ChromeUtils !== "undefined" && ChromeUtils.registerWindowActor) {
        if (ChromeUtils.unregisterWindowActor) {
          try {
            ChromeUtils.unregisterWindowActor("MozaikaNewTab");
          } catch (_) {}
        }
        ChromeUtils.registerWindowActor("MozaikaNewTab", {
          parent: {
            esModuleURI:
              "resource://mozaika/src/browser/components/newtab/MozaikaNewTabParent.sys.mjs",
          },
          child: {
            esModuleURI:
              "resource://mozaika/src/browser/components/newtab/MozaikaNewTabChild.sys.mjs",
            events: {
              DOMDocElementInserted: {},
              DOMWindowCreated: { capture: true },
              DOMContentLoaded: { capture: true },
              pageshow: { capture: true },
            },
          },
          matches: [
            "about:newtab*",
            "about:home*",
            "about:logins*",
            "about:privatebrowsing*",
            "about:protections*",
          ],
        });
      }
    } catch (e) {
      console.warn("[MozaikaBrowserManager] registerNewTabActor warning:", e);
    }
  },

  registerFarblingActor() {
    try {
      if (typeof ChromeUtils !== "undefined" && ChromeUtils.registerWindowActor) {
        if (ChromeUtils.unregisterWindowActor) {
          try {
            ChromeUtils.unregisterWindowActor("MozaikaFarbling");
          } catch (_) {}
        }
        try {
          const farblingMod = ChromeUtils.importESModule(
            "resource://mozaika/src/browser/components/farbling/MozaikaFarblingCore.js"
          );
          const farblingCore = farblingMod?.MozaikaFarblingCore;
          if (
            typeof farblingCore?.getFarblingBootstrapScript === "function" &&
            Services?.ppmm?.initialProcessData
          ) {
            Services.ppmm.initialProcessData.mozaikaFarblingTemplate =
              farblingCore.getFarblingBootstrapScript("__MOZAIKA_CFG_TOKEN__");
          }
        } catch (coreErr) {
          console.warn("[MozaikaBrowserManager] Farbling preload warning:", coreErr);
        }
        ChromeUtils.registerWindowActor("MozaikaFarbling", {
          parent: {
            esModuleURI:
              "resource://mozaika/src/browser/components/farbling/MozaikaFarblingParent.sys.mjs",
          },
          child: {
            esModuleURI:
              "resource://mozaika/src/browser/components/farbling/MozaikaFarblingChild.sys.mjs",
            events: {
              DOMWindowCreated: { capture: true },
              DOMContentLoaded: { capture: true },
              pageshow: { capture: true },
              click: { capture: true },
              keydown: { capture: true },
            },
          },
          messageManagerGroups: ["browsers"],
          matches: ["*://*/*", "file://*/*"],
          safeForUntrustedWebProcess: true,
          allFrames: true,
        });
      }
    } catch (e) {
      console.warn("[MozaikaBrowserManager] registerFarblingActor warning:", e);
    }
  },

  ensureWindowDOMHelpers(win) {
    if (win.MozaikaDOM) return;
    win.MozaikaDOM = {
      setHTML(element, htmlString) {
        if (!element) return;
        if (!htmlString) {
          element.replaceChildren();
          return;
        }
        const doc = element.ownerDocument || win.document;
        if (typeof win.DOMParser !== "undefined") {
          const parser = new win.DOMParser();
          const parsed = parser.parseFromString(
            `<!DOCTYPE html><html><body>${htmlString}</body></html>`,
            "text/html"
          );
          const nodes = Array.from(parsed.body.childNodes).map((n) => doc.importNode(n, true));
          element.replaceChildren(...nodes);
        } else {
          element.textContent = htmlString;
        }
      },
      clear(element) {
        if (element) element.replaceChildren();
      },
    };
  },

  attachToWindow(win, { forceReload = false, earlyLoad = false } = {}) {
    if (!win || !win.document) return;
    if (!forceReload && (win._mozaikaAttached || win._mozaikaManagedByDevLoader)) {
      return;
    }
    if (!win._mozaikaPrehydrated) {
      try {
        this.prehydrateBrowserWindow(win);
      } catch (_) {}
    }
    win._mozaikaAttached = true;
    this.ensureWindowDOMHelpers(win);
    this.ensureWindowESModules(win);
    const hotReload = this.isHotReloadEnabled();
    for (const rel of CORE_MODULES) {
      try {
        const baseSpec = `resource://mozaika/src/${rel}`;
        const spec = hotReload ? `${baseSpec}?t=${Date.now()}` : baseSpec;
        Services.scriptloader.loadSubScriptWithOptions(spec, {
          target: win,
          ignoreCache: hotReload,
        });
      } catch (e) {
        console.error(`[MozaikaBrowserManager] Failed to load ${rel}:`, e);
      }
    }
    const awaitingDelayed =
      earlyLoad && Boolean(win.gBrowserInit && !win.gBrowserInit.delayedStartupFinished);
    if (awaitingDelayed) {
      if (typeof win.setTimeout === "function") {
        win.setTimeout(() => this.clearWindowBeforeLoaded(win), 650);
      }
    } else {
      this.clearWindowBeforeLoaded(win);
    }
  },

  openMozaikaPreferences(win) {
    const targetWin = win || Services.wm.getMostRecentWindow("navigator:browser");
    if (!targetWin) return;
    if (targetWin.gMozaikaPreferences) {
      targetWin.gMozaikaPreferences.openPreferencesPane();
    } else if (typeof targetWin.openPreferences === "function") {
      targetWin.openPreferences("paneMozaika");
    } else if (targetWin.gBrowser) {
      targetWin.gBrowser.addTrustedTab("about:preferences#mozaika", { inBackground: false });
    }
  },
};
