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
  "resource://mozaika/src/browser/components/contextmenu/MozaikaContextMenuManager.sys.mjs",
  "resource://mozaika/src/browser/components/overview/MozaikaBirdsEyeManager.sys.mjs",
  "resource://mozaika/src/browser/components/setup/MozaikaSetupWizard.sys.mjs",
];

const CORE_MODULES = [
  "browser/components/spatial/SpatialTableManager.js",
  "browser/components/tabs/PinnedTabLock.js",
  "browser/components/palette/CommandPalette.js",
  "browser/components/preferences/MozaikaPreferences.js",
];

const STYLESHEET_SPEC = "resource://mozaika/src/browser/themes/shared/mozaika.css";

const ABOUT_MOZAIKA_CONTRACT = "@mozilla.org/network/protocol/about;1?what=mozaika";
const ABOUT_MOZAIKA_CID_STR = "{8d746e42-4c9a-4d5e-9d1a-62f8b0c71001}";
const ABOUT_NEWTAB_PROCESS_SCRIPT =
  "resource://mozaika/src/browser/components/newtab/mozaika-about-newtab-process.js";
const MOZAIKA_RESOURCE_MSG = "MozaikaResource:Read";
const MOZAIKA_BASEURL_MSG = "MozaikaResource:BaseURL";
const MOZAIKA_WALLPAPER_MSG = "MozaikaResource:ReadWallpaper";
const MOZAIKA_HOME_BUNDLE_MSG = "MozaikaResource:ReadHomeBundle";
const HOME_BUNDLE_MODULE_PATHS = [
  "src/browser/components/newtab/mozaika-home.mjs",
  "src/browser/components/newtab/mozaika-search.mjs",
  "src/browser/components/newtab/mozaika-widgets.mjs",
  "src/browser/components/newtab/mozaika-wallpaper-engine.mjs",
];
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
  _resourceCache: new Map(),
  _resourceTextCache: new Map(),
  _wallpaperDataUriCache: new Map(),
  _wallpaperUrlIndex: new Map(),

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
    this.registerVolumeActor();
    this.initMediaIntegrations();

    if (typeof Services?.tm?.idleDispatchToMainThread === "function") {
      Services.tm.idleDispatchToMainThread(() => {
        if (this._initialized && !this._isAutomationEnvironment()) {
          this.ensureWindowsBrowserRegistration();
          this.ensureDedicatedInstallProfileBinding();
        }
      });
    }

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

    // Prewarm home HTML/modules, active custom wallpaper, and home store into RAM
    Promise.resolve().then(() => {
      if (this._initialized && !this.isHotReloadEnabled()) {
        this.prewarmHomeStartupResources();
      }
    });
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
      Services.ppmm?.removeMessageListener?.(MOZAIKA_WALLPAPER_MSG, this);
      Services.ppmm?.removeMessageListener?.(MOZAIKA_HOME_BUNDLE_MSG, this);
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
        Services.ppmm.addMessageListener(MOZAIKA_WALLPAPER_MSG, this);
        Services.ppmm.addMessageListener(MOZAIKA_HOME_BUNDLE_MSG, this);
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
    if (message?.name === MOZAIKA_WALLPAPER_MSG) {
      return this.readWallpaperDataUriSync(message.data?.url || "");
    }
    if (message?.name === MOZAIKA_HOME_BUNDLE_MSG) {
      return this.readHomeBundleSync(message.data?.customWallpaperFileUrl || "");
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

      const hotReload = this.isHotReloadEnabled();
      if (!hotReload && this._resourceCache.has(clean)) {
        return this._resourceCache.get(clean);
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

      const result = { ok: true, contentType, bytes };
      if (!hotReload) {
        if (this._resourceCache.size >= 64) {
          const oldest = this._resourceCache.keys().next().value;
          if (oldest !== undefined) this._resourceCache.delete(oldest);
        }
        this._resourceCache.set(clean, result);
      }
      return result;
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  },

  _bytesToBase64(bytes) {
    if (!bytes || !bytes.length) return "";
    if (typeof Buffer !== "undefined") {
      return Buffer.from(bytes).toString("base64");
    }
    const CHUNK = 0x8000;
    let str = "";
    for (let i = 0; i < bytes.length; i += CHUNK) {
      str += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
    }
    return btoa(str);
  },

  _detectImageMime(bytes, fileUrl = "") {
    if (bytes && bytes.length >= 4) {
      if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
        return "image/png";
      }
      if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
        return "image/jpeg";
      }
      if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
        return "image/gif";
      }
      if (
        bytes.length >= 12 &&
        bytes[0] === 0x52 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x46 &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50
      ) {
        return "image/webp";
      }
      try {
        const head = new TextDecoder("utf-8", { fatal: false }).decode(
          bytes.subarray(0, Math.min(256, bytes.length))
        );
        if (/^\s*(?:<\?xml[\s\S]*?)?<svg[\s>]/i.test(head)) {
          return "image/svg+xml";
        }
      } catch (_) {}
    }
    const lower = String(fileUrl || "").toLowerCase();
    if (lower.endsWith(".svg")) return "image/svg+xml";
    if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
    if (lower.endsWith(".webp")) return "image/webp";
    if (lower.endsWith(".gif")) return "image/gif";
    if (lower.endsWith(".avif")) return "image/avif";
    return "image/png";
  },

  isAllowedWallpaperFile(file, rawFileUrl) {
    if (!file || !rawFileUrl) return false;
    const normUrl = String(rawFileUrl).trim();
    const normPath = (p) => String(p || "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

    // (a) Allow files stored inside ProfD/mozaika-wallpapers
    try {
      const profD = Services?.dirsvc?.get?.("ProfD", Ci.nsIFile);
      if (profD) {
        const wpDir = profD.clone();
        wpDir.append("mozaika-wallpapers");
        const dirPrefix = normPath(wpDir.path) + "/";
        const candidatePath = normPath(file.path);
        if (candidatePath.startsWith(dirPrefix) && !candidatePath.includes("/../")) {
          return true;
        }
      }
    } catch (_) {}

    // (b) Allow the active global or per-workspace wallpaperData pref value
    try {
      const prefs = Services?.prefs;
      if (prefs) {
        const activeGlobal = String(prefs.getStringPref?.("mozaika.theme.wallpaperData", "") || "").trim();
        if (activeGlobal && activeGlobal === normUrl) {
          return true;
        }
        const wsRaw = String(prefs.getStringPref?.("mozaika.workspaces.themes", "") || "").trim();
        if (wsRaw) {
          const parsed = JSON.parse(wsRaw);
          if (parsed && typeof parsed === "object") {
            for (const entry of Object.values(parsed)) {
              if (
                entry &&
                typeof entry.customWallpaperData === "string" &&
                entry.customWallpaperData.trim() === normUrl
              ) {
                return true;
              }
            }
          }
        }
      }
    } catch (_) {}

    return false;
  },

  getCachedWallpaperDataUri(rawFileUrl) {
    if (!rawFileUrl) return "";
    return this._wallpaperUrlIndex.get(String(rawFileUrl).trim()) || "";
  },

  readWallpaperDataUriSync(rawFileUrl) {
    try {
      const url = String(rawFileUrl || "").trim();
      if (!url || !url.toLowerCase().startsWith("file://")) {
        return { ok: false, error: "Not a file:// URL" };
      }

      let file = null;
      try {
        const uri = Services.io.newURI(url);
        if (typeof Ci !== "undefined" && Ci.nsIFileURL) {
          file = uri.QueryInterface(Ci.nsIFileURL).file;
        } else if (uri?.file) {
          file = uri.file;
        }
      } catch (_) {}
      if (!file || !file.exists() || !file.isFile()) {
        return { ok: false, error: "Wallpaper file not found" };
      }

      if (!this.isAllowedWallpaperFile(file, url)) {
        return { ok: false, error: "Disallowed wallpaper path" };
      }

      if (file.fileSize > 16 * 1024 * 1024) {
        return { ok: false, error: "Wallpaper exceeds max size" };
      }

      const mtime = Number(file.lastModifiedTime || 0);
      const size = Number(file.fileSize || 0);
      const cacheKey = `${url}|${mtime}|${size}`;
      if (this._wallpaperDataUriCache.has(cacheKey)) {
        const cached = this._wallpaperDataUriCache.get(cacheKey);
        this._wallpaperUrlIndex.set(url, cached.dataUri);
        return cached;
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
        bytes = size > 0 ? new Uint8Array(bis.readByteArray(size)) : new Uint8Array(0);
      } finally {
        try { bis.close(); } catch (_) {}
        try { fis.close(); } catch (_) {}
      }

      const contentType = this._detectImageMime(bytes, url);
      const dataUri = `data:${contentType};base64,${this._bytesToBase64(bytes)}`;
      const result = { ok: true, contentType, dataUri };

      if (this._wallpaperDataUriCache.size >= 8) {
        const oldestKey = this._wallpaperDataUriCache.keys().next().value;
        if (oldestKey !== undefined) {
          const oldUrl = String(oldestKey).split("|")[0];
          this._wallpaperDataUriCache.delete(oldestKey);
          if (oldUrl && this._wallpaperUrlIndex.get(oldUrl) !== dataUri) {
            this._wallpaperUrlIndex.delete(oldUrl);
          }
        }
      }
      this._wallpaperDataUriCache.set(cacheKey, result);
      this._wallpaperUrlIndex.set(url, dataUri);
      return result;
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  },

  _readMozaikaResourceTextSync(relPath) {
    const clean = String(relPath || "").replace(/^resource:\/\/mozaika\//, "");
    const hotReload = this.isHotReloadEnabled();
    if (!hotReload && this._resourceTextCache.has(clean)) {
      return this._resourceTextCache.get(clean);
    }
    const res = this.readMozaikaResourceSync(clean);
    if (!res?.ok) return null;
    const text =
      typeof TextDecoder === "function"
        ? new TextDecoder("utf-8").decode(res.bytes)
        : String.fromCharCode(...res.bytes);
    if (!hotReload) {
      if (this._resourceTextCache.size >= 64) {
        const oldest = this._resourceTextCache.keys().next().value;
        if (oldest !== undefined) this._resourceTextCache.delete(oldest);
      }
      this._resourceTextCache.set(clean, text);
    }
    return text;
  },

  readHomeBundleSync(customWallpaperFileUrl = "") {
    try {
      const htmlPath = "src/browser/components/newtab/mozaika-home.html";
      const html = this._readMozaikaResourceTextSync(htmlPath);
      if (html == null) {
        return { ok: false, error: "Failed to read mozaika-home.html" };
      }
      const modules = {};
      for (const modPath of HOME_BUNDLE_MODULE_PATHS) {
        const src = this._readMozaikaResourceTextSync(modPath);
        if (src != null) {
          modules[modPath] = src;
        }
      }
      let wallpaperDataUri = "";
      if (customWallpaperFileUrl && String(customWallpaperFileUrl).startsWith("file://")) {
        const wpRes = this.readWallpaperDataUriSync(customWallpaperFileUrl);
        if (wpRes?.ok && wpRes.dataUri) {
          wallpaperDataUri = wpRes.dataUri;
        }
      }
      return { ok: true, html, modules, wallpaperDataUri };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  },

  prewarmHomeStartupResources() {
    try {
      if (!this._initialized || this.isHotReloadEnabled()) return;
      const snap = Services?.ppmm?.sharedData?.get?.("mozaika:startupTheme") || null;
      this.readHomeBundleSync(snap?.customWallpaperFileUrl || "");
    } catch (_) {}
    try {
      if (typeof ChromeUtils !== "undefined" && typeof ChromeUtils.importESModule === "function") {
        const mod = ChromeUtils.importESModule(
          "resource://mozaika/src/browser/components/newtab/MozaikaNewTabParent.sys.mjs"
        );
        mod?.prewarmHomeStore?.();
      }
    } catch (_) {}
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
    const horizTabbarMode = rawHorizMode === "rail" ? "rail" : "expanded";
    let horizAutoHide = false;
    try {
      const prefType = Services.prefs.getPrefType("mozaika.tabbar.horizontalAutoHide");
      if (prefType === Services.prefs.PREF_BOOL) {
        horizAutoHide = Services.prefs.getBoolPref("mozaika.tabbar.horizontalAutoHide", false);
      } else {
        horizAutoHide = rawHorizMode === "hidden";
      }
    } catch (_) {
      horizAutoHide = getBool("mozaika.tabbar.horizontalAutoHide", rawHorizMode === "hidden");
    }
    const effectiveCompactTopbar = compactTopbar;
    const dockPosition = verticalTabs
      ? posStart
        ? "left"
        : "right"
      : horizTabbarPos;

    root.setAttribute("mozaika-tabbar-axis", verticalTabs ? "vertical" : "horizontal");
    root.setAttribute("mozaika-dock-position", dockPosition);
    root.setAttribute("mozaika-home-enabled", getBool("mozaika.home.enabled", true) ? "true" : "false");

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
        if (railExpandOnHover) {
          root.setAttribute("mozaika-tabbar-rail-hover", "true");
          root.removeAttribute("mozaika-tabbar-rail-static");
        } else {
          root.removeAttribute("mozaika-tabbar-rail-hover");
          root.setAttribute("mozaika-tabbar-rail-static", "true");
        }
      } else {
        root.removeAttribute("mozaika-tabbar-rail");
        root.removeAttribute("mozaika-tabbar-rail-hover");
        root.removeAttribute("mozaika-tabbar-rail-static");
      }
      if (horizAutoHide) {
        root.setAttribute("mozaika-tabbar-autohide", "true");
      } else {
        root.removeAttribute("mozaika-tabbar-autohide");
      }
    }
    if (effectiveCompactTopbar) {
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
    const rawRailScale = getInt("mozaika.tabbar.railScale", 100);
    const railScalePct = Math.max(75, Math.min(135, Math.round(Number.isFinite(rawRailScale) ? rawRailScale : 100)));
    const rawHorizScale = getInt("mozaika.tabbar.horizontalScale", 100);
    const horizScalePct = Math.max(75, Math.min(130, Math.round(Number.isFinite(rawHorizScale) ? rawHorizScale : 100)));
    const rawVertScale = getInt("mozaika.tabbar.verticalScale", 100);
    const vertScalePct = Math.max(75, Math.min(130, Math.round(Number.isFinite(rawVertScale) ? rawVertScale : 100)));
    const rawBezelSize = getInt("mozaika.tabbar.bezelSize", 6);
    const bezelSizePx = Math.max(0, Math.min(12, Math.round(Number.isFinite(rawBezelSize) ? rawBezelSize : 6)));
    const rawCornerRadius = getInt("mozaika.tabbar.cornerRadius", 6);
    const cornerRadiusPx = Math.max(0, Math.min(14, Math.round(Number.isFinite(rawCornerRadius) ? rawCornerRadius : 6)));
    const cornerInnerRadiusPx = Math.max(0, cornerRadiusPx - 1);
    const rScale = railScalePct / 100;
    const vScale = vertScalePct / 100;
    const hScale = (!verticalTabs && horizTabbarMode === "rail" ? railScalePct : horizScalePct) / 100;
    const railTile = Math.round(40 * rScale);
    const railPad = Math.max(6, Math.round(8 * rScale));
    const railWidthPx = railTile + railPad * 2;
    const railIcon = Math.max(13, Math.round(16 * rScale));
    const railSelTile = railTile + Math.max(4, Math.round(6 * rScale));
    const railSelIcon = Math.min(26, railIcon + 2);
    const railGroupPad = Math.max(3, Math.round(4 * rScale));
    const railGroupW = railTile + railGroupPad * 2;
    const hbarItem = Math.round(38 * hScale);
    const hbarPadY = Math.max(4, Math.min(9, Math.round(6 * hScale)));
    const liveSidebarW = !verticalTabs
      ? 0
      : collapsedRail
        ? railWidthPx
        : effectiveSidebarW + (compactSidebar ? bezelSizePx : 0);
    if (root.style?.setProperty) {
      root.style.setProperty("--mozaika-content-bezel", `${bezelSizePx}px`);
      root.style.setProperty("--mozaika-content-radius", `${cornerRadiusPx}px`);
      root.style.setProperty("--mozaika-content-inner-radius", `${cornerInnerRadiusPx}px`);
      root.style.setProperty("--mozaika-sidebar-custom-width", `${effectiveSidebarW}px`);
      root.style.setProperty("--sidebar-expanded-launcher-width", `${effectiveSidebarW}px`);
      root.style.setProperty("--mozaika-sidebar-live-width", `${liveSidebarW}px`);
      root.style.setProperty("--mozaika-topbar-height", "52px");
      // Prehydrate Rail & Horizontal Tab Bar Scale Tokens before first paint
      root.style.setProperty("--mozaika-rail-scale", String(rScale));
      root.style.setProperty("--mozaika-horiz-scale", String(horizScalePct / 100));
      root.style.setProperty("--mozaika-hbar-scale", String(hScale));
      root.style.setProperty("--mozaika-rail-tile", `${railTile}px`);
      root.style.setProperty("--mozaika-rail-pad", `${railPad}px`);
      root.style.setProperty("--mozaika-rail-width", `${railWidthPx}px`);
      root.style.setProperty("--mozaika-rail-tab-h", `${Math.round(36 * rScale)}px`);
      root.style.setProperty("--mozaika-rail-home-h", `${Math.max(24, Math.round(32 * rScale))}px`);
      root.style.setProperty("--mozaika-rail-icon", `${railIcon}px`);
      root.style.setProperty("--mozaika-rail-icon-pad", `${Math.floor((railTile - railIcon) / 2)}px`);
      root.style.setProperty("--mozaika-rail-ess-icon", `${Math.max(15, Math.round(20 * rScale))}px`);
      root.style.setProperty("--mozaika-rail-more-h", `${Math.max(20, Math.round(26 * rScale))}px`);
      root.style.setProperty("--mozaika-rail-sel-tile", `${railSelTile}px`);
      root.style.setProperty("--mozaika-rail-sel-margin", `${Math.max(3, Math.floor((railWidthPx - railSelTile) / 2))}px`);
      root.style.setProperty("--mozaika-rail-sel-h", `${Math.round(42 * rScale)}px`);
      root.style.setProperty("--mozaika-rail-sel-icon", `${railSelIcon}px`);
      root.style.setProperty("--mozaika-rail-sel-icon-pad", `${Math.floor((railSelTile - railSelIcon) / 2)}px`);
      root.style.setProperty("--mozaika-rail-group-pad", `${railGroupPad}px`);
      root.style.setProperty("--mozaika-rail-group-w", `${railGroupW}px`);
      root.style.setProperty("--mozaika-rail-group-mx", `${Math.max(2, Math.floor((railWidthPx - railGroupW) / 2))}px`);
      root.style.setProperty("--mozaika-rail-group-h", `${Math.max(22, Math.round(30 * rScale))}px`);
      root.style.setProperty("--mozaika-rail-group-letter", `${Math.max(10, Math.round(12.5 * rScale * 2) / 2)}px`);
      root.style.setProperty("--mozaika-rail-group-over-h", `${Math.max(16, Math.round(20 * rScale))}px`);
      root.style.setProperty("--mozaika-rail-media-h", `${Math.round(46 * rScale)}px`);
      root.style.setProperty("--mozaika-rail-play-btn", `${Math.max(20, Math.round(28 * rScale))}px`);
      root.style.setProperty("--mozaika-rail-play-svg", `${Math.max(11, Math.round(14 * rScale))}px`);
      root.style.setProperty("--mozaika-rail-badge", `${Math.max(13, Math.round(15 * rScale))}px`);
      root.style.setProperty("--mozaika-rail-tools-size", `${Math.max(26, Math.round(32 * rScale))}px`);
      root.style.setProperty("--mozaika-rail-tools-btn", `${Math.max(22, Math.round(28 * rScale))}px`);
      root.style.setProperty("--mozaika-rail-footer-h", `${Math.max(36, Math.round(44 * rScale))}px`);
      root.style.setProperty("--mozaika-rail-radius", `${Math.max(8, Math.round(12 * rScale))}px`);
      root.style.setProperty("--mozaika-rail-label-size", `${Math.max(11, Math.min(16, Math.round(13 * rScale * 10) / 10))}px`);
      root.style.setProperty("--mozaika-hbar-item", `${hbarItem}px`);
      root.style.setProperty("--mozaika-hbar-strip-h", `${hbarItem + 4}px`);
      root.style.setProperty("--mozaika-hbar-pad-y", `${hbarPadY}px`);
      root.style.setProperty("--mozaika-hbar-min-h", `${hbarItem + hbarPadY * 2 + 2}px`);
      root.style.setProperty("--mozaika-hbar-win-min-h", `${hbarItem + 14 + hbarPadY}px`);
      root.style.setProperty("--mozaika-hbar-radius", `${Math.max(8, Math.min(16, Math.round(12 * hScale)))}px`);
      root.style.setProperty("--mozaika-hbar-icon", `${Math.max(14, Math.min(24, Math.round(18 * hScale)))}px`);
      root.style.setProperty("--mozaika-hbar-ess-wrap", `${Math.max(16, Math.min(28, Math.round(22 * hScale)))}px`);
      root.style.setProperty("--mozaika-hbar-ess-icon", `${Math.max(15, Math.min(26, Math.round(20 * hScale)))}px`);
      root.style.setProperty("--mozaika-hbar-ess-emoji", `${Math.max(13, Math.min(24, Math.round(18 * hScale)))}px`);
      root.style.setProperty("--mozaika-hbar-ess-more-w", `${Math.round(36 * hScale)}px`);
      root.style.setProperty("--mozaika-hbar-ess-more-svg", `${Math.max(13, Math.min(22, Math.round(16 * hScale)))}px`);
      root.style.setProperty("--mozaika-hbar-nav-w", `${Math.round(34 * hScale)}px`);
      root.style.setProperty("--mozaika-hbar-nav-icon", `${Math.max(13, Math.min(22, Math.round(17 * hScale)))}px`);
      root.style.setProperty("--mozaika-hbar-label-size", `${Math.max(11, Math.min(16, Math.round(13 * hScale * 10) / 10))}px`);
      root.style.setProperty("--mozaika-hbar-close-size", `${Math.max(15, Math.min(24, Math.round(20 * hScale)))}px`);
      root.style.setProperty("--mozaika-hbar-tab-min-w", `${Math.max(60, Math.round(76 * hScale))}px`);
      root.style.setProperty("--mozaika-hbar-tab-max-w", `${Math.round(225 * hScale)}px`);
      root.style.setProperty("--mozaika-hbar-group-h", `${Math.max(26, hbarItem - 2)}px`);
      root.style.setProperty("--mozaika-hbar-group-inner-h", `${Math.max(20, hbarItem - 8)}px`);
      root.style.setProperty("--mozaika-hbar-group-label-size", `${Math.max(10, Math.min(15, Math.round(12 * hScale * 10) / 10))}px`);
      root.style.setProperty("--mozaika-hbar-group-icon", `${Math.max(10, Math.min(17, Math.round(13 * hScale)))}px`);
      root.style.setProperty("--mozaika-hbar-tools-btn", `${Math.max(24, hbarItem - 4)}px`);
      root.style.setProperty("--mozaika-hbar-ws-icon", `${Math.max(13, Math.min(22, Math.round(17 * hScale)))}px`);
      root.style.setProperty("--mozaika-hbar-media-min-w", `${Math.round(172 * hScale)}px`);
      root.style.setProperty("--mozaika-hbar-media-max-w", `${Math.round(244 * hScale)}px`);
      root.style.setProperty("--mozaika-hbar-media-play", `${Math.max(20, Math.round(28 * hScale))}px`);
      root.style.setProperty("--mozaika-hbar-media-play-rail", `${Math.max(18, Math.round(26 * hScale))}px`);
      root.style.setProperty("--mozaika-hbar-media-play-svg", `${Math.max(11, Math.round(14 * hScale))}px`);
      root.style.setProperty("--mozaika-hbar-media-next-w", `${Math.max(17, Math.round(22 * hScale))}px`);
      root.style.setProperty("--mozaika-hbar-media-next-h", `${Math.max(20, Math.round(26 * hScale))}px`);
      root.style.setProperty("--mozaika-hbar-media-title", `${Math.max(9.5, Math.min(14, Math.round(11.5 * hScale * 10) / 10))}px`);
      root.style.setProperty("--mozaika-hbar-media-sub", `${Math.max(8.5, Math.min(12.5, Math.round(10 * hScale * 10) / 10))}px`);
      root.style.setProperty("--mozaika-hbar-dl-max-w", `${Math.round(184 * hScale)}px`);
      root.style.setProperty("--mozaika-hrail-tab-w", `${Math.round(40 * rScale)}px`);
      root.style.setProperty("--mozaika-hrail-prox-0", `${Math.round(172 * rScale)}px`);
      root.style.setProperty("--mozaika-hrail-prox-1", `${Math.round(114 * rScale)}px`);
      root.style.setProperty("--mozaika-hrail-prox-2", `${Math.round(76 * rScale)}px`);
      root.style.setProperty("--mozaika-hrail-group-inner-h", `${Math.max(22, Math.round(38 * rScale) - 6)}px`);
      root.style.setProperty("--mozaika-hrail-group-max-w", `${Math.round(84 * rScale)}px`);
      root.style.setProperty("--mozaika-hrail-group-hover-w", `${Math.round(148 * rScale)}px`);
      root.style.setProperty("--mozaika-hrail-close-badge", `${Math.max(13, Math.min(21, Math.round(16 * rScale)))}px`);
      root.style.setProperty("--mozaika-vtab-scale", String(vScale));
      root.style.setProperty("--mozaika-vtab-h", `${Math.round(36 * vScale)}px`);
      root.style.setProperty("--mozaika-vtab-icon", `${Math.max(13, Math.min(22, Math.round(16 * vScale)))}px`);
      root.style.setProperty("--mozaika-vtab-label", `${Math.max(11, Math.min(16, Math.round(13 * vScale * 10) / 10))}px`);
      root.style.setProperty("--mozaika-vtab-close", `${Math.max(16, Math.min(24, Math.round(20 * vScale)))}px`);
      root.style.setProperty("--mozaika-vtab-home-h", `${Math.max(26, Math.round(32 * vScale))}px`);
      root.style.setProperty("--mozaika-vtab-folder-h", `${Math.max(26, Math.round(34 * vScale))}px`);
      root.style.setProperty("--mozaika-vtab-folder-icon", `${Math.max(15, Math.min(24, Math.round(19 * vScale)))}px`);
      root.style.setProperty("--mozaika-vtab-group-h", `${Math.max(24, Math.round(30 * vScale))}px`);
      root.style.setProperty("--mozaika-vtab-group-label", `${Math.max(10.5, Math.min(15, Math.round(12 * vScale * 10) / 10))}px`);
      root.style.setProperty("--mozaika-vtab-radius", `${Math.max(8, Math.min(15, Math.round(12 * vScale)))}px`);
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

    // 4. Centered Address Bar
    const centeredUrlbar = getBool("mozaika.urlbar.centered", true);
    root.setAttribute("mozaika-urlbar-centered", centeredUrlbar ? "true" : "false");

    // 5. Essentials Root Layout Tokens
    const essentialsEnabled = getBool("mozaika.essentials.enabled", true);
    const essentialsCols = Math.max(2, Math.min(5, getInt("mozaika.essentials.columns", 3) || 3));
    const essentialsSize = getStr("mozaika.essentials.tileSize", "compact");
    const essentialsShowLabels = getBool("mozaika.essentials.showLabels", true);
    const essentialsDormant = getStr("mozaika.essentials.dormantStyle", "tinted");
    if (essentialsEnabled) {
      root.setAttribute("mozaika-essentials-enabled", "true");
    } else {
      root.removeAttribute("mozaika-essentials-enabled");
    }
    root.setAttribute("mozaika-essentials-cols", String(essentialsCols));
    root.setAttribute("mozaika-essentials-size", essentialsSize);
    root.setAttribute("mozaika-essentials-show-labels", essentialsShowLabels ? "true" : "false");
    root.setAttribute("mozaika-essentials-dormant", essentialsDormant);
    root.style?.setProperty?.("--mozaika-essentials-cols", String(essentialsCols));

    const rawActiveGlow = String(getStr("mozaika.tabbar.activeGlow", "favicon") || "favicon").toLowerCase();
    const activeTabGlow =
      rawActiveGlow === "accent" || rawActiveGlow === "neutral" || rawActiveGlow === "off"
        ? rawActiveGlow
        : "favicon";
    root.setAttribute("mozaika-active-tab-glow", activeTabGlow);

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
      this.stampWindowTaskbarIdentity(subject);
      return;
    }
    if (topic === "nsPref:changed" && data === "mozaika.home.enabled") {
      this.syncStockNewTabActorRegistration();
      this.invalidatePreloadedNewTabBrowsers();
      try {
        let enabled = true;
        try {
          enabled = Services.prefs.getBoolPref("mozaika.home.enabled", true);
        } catch (_) {}
        const winEnum = Services.wm.getEnumerator("navigator:browser");
        while (winEnum.hasMoreElements()) {
          const w = winEnum.getNext();
          w?.document?.documentElement?.setAttribute?.(
            "mozaika-home-enabled",
            enabled ? "true" : "false"
          );
          try {
            w?.gMozaikaSpatial?.syncHomeEnabledState?.({ fromPrefObserver: true });
          } catch (_) {}
        }
      } catch (_) {}
    }
  },

  ensureHomeDefaultPrefs() {
    try {
      const defBranch = Services?.prefs?.getDefaultBranch?.("");
      if (!defBranch) return;
      if (defBranch.getPrefType("mozaika.home.enabled") === Services.prefs.PREF_INVALID) {
        defBranch.setBoolPref("mozaika.home.enabled", true);
      }
      try {
        if (Services.prefs.getBoolPref("mozaika.home.enabled", true)) {
          Services.prefs.setBoolPref("browser.startup.homepage.abouthome_cache.enabled", false);
        }
        Services.prefs.setBoolPref("browser.taskbar.lists.enabled", false);
        Services.prefs.setBoolPref("browser.privatebrowsing.promo.enabled", false);
        Services.prefs.setStringPref("browser.privatebrowsing.vpnpromourl", "");
      } catch (_) {}
      if (defBranch.getPrefType("mozaika.newtab.action") === Services.prefs.PREF_INVALID) {
        defBranch.setStringPref("mozaika.newtab.action", "new_tab");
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
        defBranch.setIntPref("mozaika.home.blurIntensityPercent", 55);
      }
      if (defBranch.getPrefType("mozaika.home.blurTintPercent") === Services.prefs.PREF_INVALID) {
        defBranch.setIntPref("mozaika.home.blurTintPercent", 12);
      }
      if (defBranch.getPrefType("mozaika.wallpaper.effect") === Services.prefs.PREF_INVALID) {
        defBranch.setStringPref("mozaika.wallpaper.effect", "none");
      }
      if (defBranch.getPrefType("mozaika.wallpaper.effectIntensity") === Services.prefs.PREF_INVALID) {
        defBranch.setStringPref("mozaika.wallpaper.effectIntensity", "medium");
      }
      if (defBranch.getPrefType("mozaika.wallpaper.effectSize") === Services.prefs.PREF_INVALID) {
        defBranch.setStringPref("mozaika.wallpaper.effectSize", "medium");
      }
      if (defBranch.getPrefType("mozaika.wallpaper.effectWind") === Services.prefs.PREF_INVALID) {
        defBranch.setStringPref("mozaika.wallpaper.effectWind", "breeze");
      }
      if (defBranch.getPrefType("mozaika.setup.completed") === Services.prefs.PREF_INVALID) {
        defBranch.setBoolPref("mozaika.setup.completed", false);
      }
      // Register tab bar & toolbar defaults on default branch so fresh installs & skipped setup match
      for (const [prefName, defaultVal] of [
        ["sidebar.verticalTabs", true],
        ["sidebar.position_start", true],
        ["mozaika.compact.sidebar", false],
        ["mozaika.sidebar.collapsedRail", true],
        ["mozaika.sidebar.railExpandOnHover", true],
        ["mozaika.tabbar.horizontalAutoHide", false],
        ["mozaika.sidebar.railShowSettings", true],
        ["mozaika.sidebar.railShowWorkspaces", true],
        ["mozaika.compact.topbar", true],
        ["mozaika.urlbar.centered", true],
        ["mozaika.toolbar.showBack", true],
        ["mozaika.toolbar.showForward", true],
        ["mozaika.toolbar.showReload", true],
        ["mozaika.toolbar.showHome", true],
        ["mozaika.toolbar.showSidebar", true],
        ["mozaika.toolbar.showBookmarks", true],
        ["mozaika.toolbar.showExtensions", true],
        ["mozaika.toolbar.showDownloads", false],
        ["mozaika.toolbar.showMedia", false],
        ["mozaika.toolbar.showSplit", false],
        ["mozaika.toolbar.showBirdseye", false],
        ["mozaika.tabs.openBeforeUnloaded", false],
        ["mozaika.splitView.virtualScreenDefault", false],
      ]) {
        if (defBranch.getPrefType(prefName) === Services.prefs.PREF_INVALID) {
          defBranch.setBoolPref(prefName, defaultVal);
        }
      }
      for (const [prefName, defaultVal] of [
        ["mozaika.tabbar.position", "top"],
        ["mozaika.tabbar.horizontalMode", "rail"],
        ["mozaika.tabbar.activeGlow", "favicon"],
        ["mozaika.sidebar.primaryTool", "history"],
        ["mozaika.sidebar.railPrimaryTool", "mozaika-workspaces"],
        ["mozaika.essentials.columns", "2"],
        ["mozaika.essentials.dormantStyle", "monochrome"],
        ["mozaika.essentials.drawerView", "grid"],
        ["mozaika.essentials.maxVisible", "6"],
        ["mozaika.essentials.tileSize", "large"],
        ["mozaika.compact.topbarStyle", "floating"],
      ]) {
        if (defBranch.getPrefType(prefName) === Services.prefs.PREF_INVALID) {
          defBranch.setStringPref(prefName, defaultVal);
        }
      }
      for (const [prefName, defaultVal] of [
        ["mozaika.sidebar.width", 223],
        ["mozaika.tabbar.railScale", 120],
        ["mozaika.tabbar.horizontalScale", 120],
        ["mozaika.tabbar.verticalScale", 100],
        ["mozaika.tabbar.bezelSize", 6],
        ["mozaika.tabbar.cornerRadius", 6],
      ]) {
        if (defBranch.getPrefType(prefName) === Services.prefs.PREF_INVALID) {
          defBranch.setIntPref(prefName, defaultVal);
        }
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
        ["mozaika.theme.source", "color"],
        ["mozaika.theme.variant", "tonalSpot"],
        ["mozaika.theme.seedHex", "#5b8def"],
        ["mozaika.theme.wallpaperId", "solid-slate"],
        ["mozaika.theme.appearance", "dark"],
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
        defBranch.setIntPref("mozaika.theme.blurIntensityPercent", 55);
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
              pagehide: { capture: true },
              click: { capture: true },
              keydown: { capture: true },
              focusin: { capture: true },
              focusout: { capture: true },
              blur: { capture: true },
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

  registerVolumeActor() {
    try {
      if (typeof ChromeUtils !== "undefined" && ChromeUtils.registerWindowActor) {
        if (ChromeUtils.unregisterWindowActor) {
          try {
            ChromeUtils.unregisterWindowActor("MozaikaVolume");
          } catch (_) {}
        }
        ChromeUtils.registerWindowActor("MozaikaVolume", {
          parent: {
            esModuleURI:
              "resource://mozaika/src/browser/components/media/MozaikaVolumeParent.sys.mjs",
          },
          child: {
            esModuleURI:
              "resource://mozaika/src/browser/components/media/MozaikaVolumeChild.sys.mjs",
            events: {
              DOMWindowCreated: { capture: true },
              DOMContentLoaded: { capture: true },
              pageshow: { capture: true },
            },
          },
          messageManagerGroups: ["browsers"],
          matches: ["*://*/*", "file://*/*"],
          safeForUntrustedWebProcess: true,
          allFrames: true,
        });
      }
    } catch (e) {
      console.warn("[MozaikaBrowserManager] registerVolumeActor warning:", e);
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
    win.gMozaikaDefaultBrowser = {
      ensureRegistration: (opts) => this.ensureWindowsBrowserRegistration(opts),
      getStatus: () => this.getDefaultBrowserStatus(),
      isDefault: () => this.isMozaikaDefaultBrowser(),
      openSettings: () => this.openDefaultBrowserSettings(),
      makeDefault: () => this.openDefaultBrowserSettings(),
      stampWindow: (targetWin) => this.stampWindowTaskbarIdentity(targetWin || win),
    };
    if (win.gBrowserInit?.delayedStartupFinished) {
      this.stampWindowTaskbarIdentity(win);
    }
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
    try {
      if (typeof win.MozaikaSetupWizard === "function") {
        win.gMozaikaSetup?.destroy?.();
        win.gMozaikaSetup = new win.MozaikaSetupWizard(win);
        if (win.gMozaikaSetup.shouldOpenOnFirstRun()) {
          const openDelay = earlyLoad ? 320 : 120;
          if (typeof win.setTimeout === "function") {
            win.setTimeout(() => {
              try {
                if (!win.closed) win.gMozaikaSetup?.maybeOpenFirstRun?.();
              } catch (_) {}
            }, openDelay);
          } else {
            win.gMozaikaSetup.maybeOpenFirstRun();
          }
        }
      }
    } catch (e) {
      console.warn("[MozaikaBrowserManager] Setup wizard init warning:", e);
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

  _isAutomationEnvironment() {
    try {
      if (typeof Cu !== "undefined" && Cu.isInAutomation) return true;
      if (Services?.env?.exists?.("MOZAIKA_NO_DEFAULT_REG") && Services.env.get("MOZAIKA_NO_DEFAULT_REG") === "1") {
        return true;
      }
      const marionette = Cc?.["@mozilla.org/remote/marionette;1"]?.getService?.(Ci.nsIMarionette);
      if (marionette?.running) return true;
    } catch (_) {}
    return false;
  },

  resolveMozaikaLauncherExe() {
    try {
      const rootDir = this._resolveMozaikaRootDir();
      if (rootDir) {
        const rootExe = rootDir.clone();
        rootExe.append("mozaika.exe");
        if (rootExe.exists() && rootExe.isFile()) return rootExe.path;
      }
    } catch (_) {}
    try {
      let cur = Services?.dirsvc?.get?.("GreD", Ci.nsIFile);
      for (let i = 0; i < 4 && cur; i++) {
        const probe = cur.clone();
        probe.append("mozaika.exe");
        // Prefer outer launcher (not .runtime/firefox-dev/mozaika.exe or mozaika-core/mozaika.exe if outer exists)
        if (i >= 1 && probe.exists() && probe.isFile()) {
          return probe.path;
        }
        cur = cur.parent;
      }
      const greDir = Services?.dirsvc?.get?.("GreD", Ci.nsIFile);
      if (greDir) {
        const moz = greDir.clone();
        moz.append("mozaika.exe");
        if (moz.exists() && moz.isFile()) return moz.path;
        const fx = greDir.clone();
        fx.append("firefox.exe");
        if (fx.exists() && fx.isFile()) return fx.path;
      }
    } catch (_) {}
    return "";
  },

  _readHKCUString(subkey, valueName = "") {
    if (typeof Cc === "undefined" || !Cc["@mozilla.org/windows-registry-key;1"]) return "";
    const key = Cc["@mozilla.org/windows-registry-key;1"].createInstance(Ci.nsIWindowsRegKey);
    try {
      key.open(Ci.nsIWindowsRegKey.ROOT_KEY_CURRENT_USER, subkey, Ci.nsIWindowsRegKey.ACCESS_READ);
      if (key.hasValue(valueName)) {
        return String(key.readStringValue(valueName) || "");
      }
    } catch (_) {
    } finally {
      try { key.close(); } catch (_) {}
    }
    return "";
  },

  _writeHKCUValue(subkey, valueName, value, isInt = false) {
    if (typeof Cc === "undefined" || !Cc["@mozilla.org/windows-registry-key;1"]) return false;
    const key = Cc["@mozilla.org/windows-registry-key;1"].createInstance(Ci.nsIWindowsRegKey);
    try {
      key.create(
        Ci.nsIWindowsRegKey.ROOT_KEY_CURRENT_USER,
        subkey,
        Ci.nsIWindowsRegKey.ACCESS_WRITE
      );
      if (isInt) {
        key.writeIntValue(valueName, Number(value) || 0);
      } else {
        key.writeStringValue(valueName, String(value ?? ""));
      }
      return true;
    } catch (_) {
      return false;
    } finally {
      try { key.close(); } catch (_) {}
    }
  },

  _deleteHKCUTree(subkey) {
    if (typeof Cc === "undefined" || !Cc["@mozilla.org/windows-registry-key;1"]) return;
    const stack = [subkey];
    const postOrder = [];
    while (stack.length) {
      const cur = stack.pop();
      postOrder.push(cur);
      const k = Cc["@mozilla.org/windows-registry-key;1"].createInstance(Ci.nsIWindowsRegKey);
      try {
        k.open(Ci.nsIWindowsRegKey.ROOT_KEY_CURRENT_USER, cur, Ci.nsIWindowsRegKey.ACCESS_READ);
        for (let i = 0; i < k.childCount; i++) {
          stack.push(`${cur}\\${k.getChildName(i)}`);
        }
      } catch (_) {
      } finally {
        try { k.close(); } catch (_) {}
      }
    }
    for (let i = postOrder.length - 1; i >= 0; i--) {
      const full = postOrder[i];
      const slash = full.lastIndexOf("\\");
      if (slash <= 0) continue;
      const parentPath = full.slice(0, slash);
      const childName = full.slice(slash + 1);
      const pk = Cc["@mozilla.org/windows-registry-key;1"].createInstance(Ci.nsIWindowsRegKey);
      try {
        pk.open(Ci.nsIWindowsRegKey.ROOT_KEY_CURRENT_USER, parentPath, Ci.nsIWindowsRegKey.ACCESS_WRITE);
        pk.removeChild(childName);
      } catch (_) {
      } finally {
        try { pk.close(); } catch (_) {}
      }
    }
  },

  _cleanupStaleRuntimeStartMenuEntries(rootDirPath) {
    if (!rootDirPath || typeof Cc === "undefined" || !Cc["@mozilla.org/windows-registry-key;1"]) return;
    const normRoot = rootDirPath.replace(/[\\/]+$/, "").toLowerCase();
    const devPrefix = `${normRoot}\\.runtime\\firefox-dev`;
    const corePrefix = `${normRoot}\\mozaika-core`;
    const matchesOwnRuntime = (val) => {
      const lower = String(val || "").toLowerCase();
      return lower.includes(devPrefix) || lower.includes(corePrefix);
    };

    const staleNames = [];
    const smKey = Cc["@mozilla.org/windows-registry-key;1"].createInstance(Ci.nsIWindowsRegKey);
    try {
      smKey.open(
        Ci.nsIWindowsRegKey.ROOT_KEY_CURRENT_USER,
        "Software\\Clients\\StartMenuInternet",
        Ci.nsIWindowsRegKey.ACCESS_READ
      );
      for (let i = 0; i < smKey.childCount; i++) {
        const name = smKey.getChildName(i);
        if (!/^Firefox-/i.test(name)) continue;
        const icon = this._readHKCUString(`Software\\Clients\\StartMenuInternet\\${name}\\Capabilities`, "ApplicationIcon");
        const cmd = this._readHKCUString(`Software\\Clients\\StartMenuInternet\\${name}\\shell\\open\\command`, "");
        if (matchesOwnRuntime(icon) || matchesOwnRuntime(cmd)) {
          staleNames.push(name);
        }
      }
    } catch (_) {
    } finally {
      try { smKey.close(); } catch (_) {}
    }

    for (const keyName of staleNames) {
      this._deleteHKCUTree(`Software\\Clients\\StartMenuInternet\\${keyName}`);
      const regKey = Cc["@mozilla.org/windows-registry-key;1"].createInstance(Ci.nsIWindowsRegKey);
      try {
        regKey.open(Ci.nsIWindowsRegKey.ROOT_KEY_CURRENT_USER, "Software\\RegisteredApplications", Ci.nsIWindowsRegKey.ACCESS_WRITE);
        if (regKey.hasValue(keyName)) regKey.removeValue(keyName);
      } catch (_) {
      } finally {
        try { regKey.close(); } catch (_) {}
      }
      const suffix = keyName.slice(8);
      for (const prefix of ["FirefoxURL-", "FirefoxHTML-", "FirefoxPDF-"]) {
        this._deleteHKCUTree(`Software\\Classes\\${prefix}${suffix}`);
      }
    }
  },

  ensureWindowsBrowserRegistration({ force = false } = {}) {
    try {
      if (Services?.appinfo?.OS && Services.appinfo.OS !== "WINNT") return false;
      if (typeof Cc === "undefined" || !Cc["@mozilla.org/windows-registry-key;1"]) return false;
      const exePath = this.resolveMozaikaLauncherExe();
      if (!exePath) return false;

      const rootDir = this._resolveMozaikaRootDir();
      if (rootDir?.path) {
        this._cleanupStaleRuntimeStartMenuEntries(rootDir.path);
      }

      const iconRef = `${exePath},0`;
      const openCmd = `"${exePath}"`;
      const openUrlCmd = `"${exePath}" -url "%1"`;

      if (!force) {
        const curCap = this._readHKCUString("Software\\RegisteredApplications", "Mozaika Browser");
        const curIcon = this._readHKCUString("Software\\Clients\\StartMenuInternet\\MozaikaBrowser\\Capabilities", "ApplicationIcon");
        const curUrl = this._readHKCUString("Software\\Classes\\MozaikaURL\\shell\\open\\command", "");
        const curHtml = this._readHKCUString("Software\\Classes\\MozaikaHTML\\shell\\open\\command", "");
        const curPdf = this._readHKCUString("Software\\Classes\\MozaikaPDF\\shell\\open\\command", "");
        if (
          curCap === "Software\\Clients\\StartMenuInternet\\MozaikaBrowser\\Capabilities" &&
          curIcon === iconRef &&
          curUrl === openUrlCmd &&
          curHtml === openUrlCmd &&
          curPdf === openUrlCmd
        ) {
          return true;
        }
      }

      this._writeHKCUValue(
        "Software\\RegisteredApplications",
        "Mozaika Browser",
        "Software\\Clients\\StartMenuInternet\\MozaikaBrowser\\Capabilities"
      );

      const clientRoot = "Software\\Clients\\StartMenuInternet\\MozaikaBrowser";
      this._writeHKCUValue(clientRoot, "", "Mozaika Browser");
      this._writeHKCUValue(clientRoot, "LocalizedString", "Mozaika Browser");
      this._writeHKCUValue(`${clientRoot}\\DefaultIcon`, "", iconRef);
      this._writeHKCUValue(`${clientRoot}\\shell\\open\\command`, "", openCmd);
      this._writeHKCUValue(`${clientRoot}\\InstallInfo`, "IconsVisible", 1, true);
      this._writeHKCUValue(`${clientRoot}\\InstallInfo`, "HideIconsCommand", openCmd);
      this._writeHKCUValue(`${clientRoot}\\InstallInfo`, "ShowIconsCommand", openCmd);
      this._writeHKCUValue(`${clientRoot}\\InstallInfo`, "ReinstallCommand", openCmd);

      const capsRoot = `${clientRoot}\\Capabilities`;
      this._writeHKCUValue(capsRoot, "ApplicationName", "Mozaika Browser");
      this._writeHKCUValue(capsRoot, "ApplicationDescription", "Mozaika Browser — 2D Spatial & Material You Web Browser");
      this._writeHKCUValue(capsRoot, "ApplicationIcon", iconRef);
      this._writeHKCUValue(`${capsRoot}\\Startmenu`, "StartMenuInternet", "MozaikaBrowser");

      for (const scheme of ["http", "https", "mailto"]) {
        this._writeHKCUValue(`${capsRoot}\\URLAssociations`, scheme, "MozaikaURL");
      }

      const htmlExts = [".avif", ".htm", ".html", ".mhtml", ".shtml", ".svg", ".webp", ".xht", ".xhtml"];
      for (const ext of htmlExts) {
        this._writeHKCUValue(`${capsRoot}\\FileAssociations`, ext, "MozaikaHTML");
      }
      this._writeHKCUValue(`${capsRoot}\\FileAssociations`, ".pdf", "MozaikaPDF");

      for (const [progId, label, isUrl] of [
        ["MozaikaURL", "Mozaika URL", true],
        ["MozaikaHTML", "Mozaika HTML Document", false],
        ["MozaikaPDF", "Mozaika PDF Document", false],
      ]) {
        const pKey = `Software\\Classes\\${progId}`;
        this._writeHKCUValue(pKey, "", label);
        this._writeHKCUValue(pKey, "FriendlyTypeName", label);
        if (isUrl) this._writeHKCUValue(pKey, "URL Protocol", "");
        this._writeHKCUValue(pKey, "EditFlags", 2, true);
        this._writeHKCUValue(`${pKey}\\DefaultIcon`, "", iconRef);
        this._writeHKCUValue(`${pKey}\\shell\\open\\command`, "", openUrlCmd);
      }

      const appKey = "Software\\Classes\\Applications\\mozaika.exe";
      this._writeHKCUValue(appKey, "FriendlyAppName", "Mozaika Browser");
      this._writeHKCUValue(`${appKey}\\DefaultIcon`, "", iconRef);
      this._writeHKCUValue(`${appKey}\\shell\\open\\command`, "", openUrlCmd);
      for (const ext of htmlExts) {
        this._writeHKCUValue(`${appKey}\\SupportedTypes`, ext, "");
        this._writeHKCUValue(`Software\\Classes\\${ext}\\OpenWithProgids`, "MozaikaHTML", "");
      }
      this._writeHKCUValue(`${appKey}\\SupportedTypes`, ".pdf", "");
      this._writeHKCUValue("Software\\Classes\\.pdf\\OpenWithProgids", "MozaikaPDF", "");

      return true;
    } catch (e) {
      console.warn("[MozaikaBrowserManager] ensureWindowsBrowserRegistration warning:", e);
      return false;
    }
  },

  _readUserChoiceProgId(baseSubkey) {
    for (const leaf of ["UserChoiceLatest\\ProgId", "UserChoice"]) {
      const fullKey = `${baseSubkey}\\${leaf}`;
      for (const valName of ["ProgId", "ProgID"]) {
        const v = this._readHKCUString(fullKey, valName);
        if (v) return v;
      }
    }
    return "";
  },

  getDefaultBrowserStatus() {
    const exePath = this.resolveMozaikaLauncherExe();
    const isWin = !Services?.appinfo?.OS || Services.appinfo.OS === "WINNT";
    if (!isWin || typeof Cc === "undefined" || !Cc["@mozilla.org/windows-registry-key;1"]) {
      return {
        supported: false,
        registered: false,
        isDefault: false,
        isHtmlDefault: false,
        isPdfDefault: false,
        httpProgId: "",
        httpsProgId: "",
        exePath,
      };
    }

    const registered = Boolean(
      this._readHKCUString("Software\\RegisteredApplications", "Mozaika Browser") &&
      this._readHKCUString("Software\\Classes\\MozaikaURL\\shell\\open\\command", "") &&
      this._readHKCUString("Software\\Classes\\MozaikaHTML\\shell\\open\\command", "")
    );
    const httpProgId = this._readUserChoiceProgId(
      "Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\http"
    );
    const httpsProgId = this._readUserChoiceProgId(
      "Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https"
    );
    const htmlProgId = this._readUserChoiceProgId(
      "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.html"
    );
    const pdfProgId = this._readUserChoiceProgId(
      "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.pdf"
    );

    const isMozaikaUrl = (id) => /^MozaikaURL\b/i.test(String(id || "").trim());
    const isDefault = isMozaikaUrl(httpProgId) && isMozaikaUrl(httpsProgId);
    const isHtmlDefault = /^MozaikaHTML\b/i.test(String(htmlProgId || "").trim());
    const isPdfDefault = /^MozaikaPDF\b/i.test(String(pdfProgId || "").trim());

    return {
      supported: true,
      registered,
      isDefault,
      isHtmlDefault,
      isPdfDefault,
      httpProgId,
      httpsProgId,
      exePath,
    };
  },

  isMozaikaDefaultBrowser() {
    try {
      return Boolean(this.getDefaultBrowserStatus().isDefault);
    } catch (_) {
      return false;
    }
  },

  _runMozaikaLauncherHelper(args) {
    try {
      if (Services?.appinfo?.OS && Services.appinfo.OS !== "WINNT") return false;
      if (typeof Cc === "undefined" || !Cc["@mozilla.org/file/local;1"] || !Cc["@mozilla.org/process/util;1"]) {
        return false;
      }
      const exePath = this.resolveMozaikaLauncherExe();
      if (!exePath) return false;
      const lowerExe = exePath.toLowerCase();
      // Only invoke outer Mozaika launcher (never Gecko's inner firefox.exe / mozaika.exe runtime)
      if (
        !lowerExe.endsWith("\\mozaika.exe") ||
        lowerExe.includes("\\.runtime\\") ||
        lowerExe.includes("\\mozaika-core\\")
      ) {
        return false;
      }
      const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      file.initWithPath(exePath);
      if (!file.exists() || !file.isFile()) return false;
      const proc = Cc["@mozilla.org/process/util;1"].createInstance(Ci.nsIProcess);
      proc.init(file);
      const list = Array.isArray(args) ? args.map((a) => String(a)) : [];
      if (typeof proc.runwAsync === "function") {
        proc.runwAsync(list, list.length, null, false);
      } else if (typeof proc.runAsync === "function") {
        proc.runAsync(list, list.length, null, false);
      } else {
        proc.run(false, list, list.length);
      }
      return true;
    } catch (e) {
      console.warn("[MozaikaBrowserManager] _runMozaikaLauncherHelper warning:", e);
      return false;
    }
  },

  stampWindowTaskbarIdentity(win) {
    try {
      if (!win || win.closed) return false;
      if (Services?.appinfo?.OS && Services.appinfo.OS !== "WINNT") return false;
      const baseWin = win.docShell?.treeOwner?.QueryInterface?.(Ci.nsIBaseWindow);
      const nativeHandle = String(baseWin?.nativeHandle || "").trim();
      if (!nativeHandle || nativeHandle === "0" || nativeHandle === "0x0") return false;
      let isPrivate = false;
      try {
        isPrivate =
          win.document?.documentElement?.getAttribute?.("privatebrowsingmode") === "temporary" ||
          Boolean(win.PrivateBrowsingUtils?.isWindowPrivate?.(win));
      } catch (_) {}
      const args = isPrivate
        ? ["--stamp-window", nativeHandle, "--private"]
        : ["--stamp-window", nativeHandle];
      return this._runMozaikaLauncherHelper(args);
    } catch (e) {
      console.warn("[MozaikaBrowserManager] stampWindowTaskbarIdentity warning:", e);
      return false;
    }
  },

  _isCanonicalMozaikaProfilePath(profilePath) {
    if (!profilePath) return false;
    const norm = String(profilePath).replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
    if (!norm || norm.includes("\\temp\\") || norm.includes("\\mozilla\\firefox\\profiles\\")) {
      return false;
    }
    const rootPath = String(this._resolveMozaikaRootDir()?.path || "")
      .replace(/\//g, "\\")
      .replace(/\\+$/, "")
      .toLowerCase();
    if (rootPath) {
      if (norm === `${rootPath}\\.dev-profile` || norm === `${rootPath}\\profile`) {
        return true;
      }
    }
    if (norm.endsWith("\\mozaika\\profile") || norm.endsWith("\\mozaika\\.dev-profile")) {
      return true;
    }
    return false;
  },

  /**
   * Bind this Gecko installation's dedicated install hash (`[Install<HASH>]` in
   * profiles.ini & installs.ini) to Mozaika's active profile directory so even
   * when Windows 11 Taskbar pinning launches `.runtime\firefox-dev\mozaika.exe`
   * (or `mozaika-core\mozaika.exe`) with zero `-profile` flags, Gecko opens the
   * user's real Mozaika profile instead of a blank stock profile.
   */
  ensureDedicatedInstallProfileBinding({ targetProfileDir = null } = {}) {
    try {
      if (typeof Cc === "undefined" || !Cc["@mozilla.org/toolkit/profile-service;1"]) {
        return false;
      }
      const profileFile = targetProfileDir || Services?.dirsvc?.get?.("ProfD", Ci.nsIFile);
      if (!profileFile?.path || (typeof profileFile.exists === "function" && !profileFile.exists())) {
        return false;
      }
      if (!this._isCanonicalMozaikaProfilePath(profileFile.path)) {
        return false;
      }

      const normTarget = String(profileFile.path).replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
      const tps = Cc["@mozilla.org/toolkit/profile-service;1"].getService(Ci.nsIToolkitProfileService);
      const curDefaultPath = String(tps.defaultProfile?.rootDir?.path || "")
        .replace(/\//g, "\\")
        .replace(/\\+$/, "")
        .toLowerCase();
      if (curDefaultPath === normTarget) {
        return true;
      }

      let targetProfile = null;
      try {
        if (typeof tps.getProfileByDir === "function") {
          targetProfile = tps.getProfileByDir(profileFile);
        }
      } catch (_) {}

      if (!targetProfile && tps.profiles) {
        for (const p of tps.profiles) {
          const pPath = String(p?.rootDir?.path || "")
            .replace(/\//g, "\\")
            .replace(/\\+$/, "")
            .toLowerCase();
          if (pPath === normTarget) {
            targetProfile = p;
            break;
          }
        }
      }

      if (!targetProfile) {
        let installHash = "";
        try {
          installHash =
            Cc["@mozilla.org/xre/directory-provider;1"]
              ?.getService?.(Ci.nsIXREDirProvider)
              ?.getInstallHash?.() || "";
        } catch (_) {}
        const baseName = installHash
          ? `mozaika-${String(installHash).slice(0, 8).toLowerCase()}`
          : "mozaika-default";
        let candidateName = baseName;
        let idx = 2;
        while (true) {
          let exists = false;
          try {
            exists = Boolean(tps.getProfileByName?.(candidateName));
          } catch (_) {
            exists = false;
          }
          if (!exists) break;
          candidateName = `${baseName}-${idx++}`;
        }
        targetProfile = tps.createProfile(profileFile, candidateName, "mozaika");
      }

      if (!targetProfile) return false;
      tps.defaultProfile = targetProfile;
      tps.flush();
      return true;
    } catch (e) {
      console.warn("[MozaikaBrowserManager] ensureDedicatedInstallProfileBinding warning:", e);
      return false;
    }
  },

  openDefaultBrowserSettings() {
    try {
      this.ensureWindowsBrowserRegistration();
      if (this._runMozaikaLauncherHelper(["--open-default-apps"])) {
        return true;
      }
      const eps = Cc?.["@mozilla.org/uriloader/external-protocol-service;1"]?.getService?.(
        Ci.nsIExternalProtocolService
      );
      if (eps) {
        const deepUri = Services.io.newURI("ms-settings:defaultapps?registeredAppUser=Mozaika%20Browser");
        const fallbackUri = Services.io.newURI("ms-settings:defaultapps");
        if (typeof eps.getProtocolHandlerInfo === "function") {
          const handler = eps.getProtocolHandlerInfo("ms-settings");
          if (handler && typeof handler.launchWithURI === "function") {
            try {
              handler.launchWithURI(deepUri);
              return true;
            } catch (_) {
              handler.launchWithURI(fallbackUri);
              return true;
            }
          }
        }
        try {
          eps.loadURI(deepUri, null);
          return true;
        } catch (_) {
          eps.loadURI(fallbackUri, null);
          return true;
        }
      }
    } catch (e) {
      console.warn("[MozaikaBrowserManager] openDefaultBrowserSettings warning:", e);
    }
    return false;
  },
};
