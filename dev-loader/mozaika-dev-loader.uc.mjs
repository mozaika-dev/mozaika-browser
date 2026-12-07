// ==UserScript==
// @name                 Mozaika Browser — Dev-Mode Hot Loader
// @version              0.2.2
// @description          Live-mounts and hot-reloads Mozaika's 2D Spatial Table, Hyprland Split-View, Pinned URL Lock, Peek, and Command Palette via resource://mozaika/
// @author               Mozaika
// @include              chrome://browser/content/browser.xhtml
// @ignorecache
// ==/UserScript==

(function () {
  "use strict";

  const win = typeof window !== "undefined" ? window : globalThis;
  if (!win || !win.document) return;

  if (win.gMozaikaDevLoader) {
    win.gMozaikaDevLoader.reloadAll(false);
    return;
  }

  function resolveMozaikaRootDir() {
    try {
      const resProto = Services.io
        .getProtocolHandler("resource")
        .QueryInterface(Ci.nsISubstitutingProtocolHandler || Ci.nsIResProtocolHandler);
      if (resProto.hasSubstitution("mozaika")) {
        const fileUri = resProto.getSubstitution("mozaika").QueryInterface(Ci.nsIFileURL);
        if (fileUri?.file?.exists()) return fileUri.file;
      }
    } catch (_) {}
    try {
      if (Services?.dirsvc) {
        let cur = Services.dirsvc.get("ProfD", Ci.nsIFile)?.parent;
        for (let i = 0; i < 3 && cur; i++) {
          const check = cur.clone();
          check.append("src");
          check.append("browser");
          if (check.exists()) return cur;
          cur = cur.parent;
        }
      }
    } catch (_) {}
    const fallback = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    fallback.initWithPath("E:\\B Projects\\mozaika");
    return fallback;
  }

  const MOZAIKA_ROOT_DIR = resolveMozaikaRootDir();
  const MOZAIKA_SRC_PATH = (() => {
    const s = MOZAIKA_ROOT_DIR.clone();
    s.append("src");
    return s.path;
  })();

  function logToFile(msg) {
    try {
      const file = MOZAIKA_ROOT_DIR.clone();
      file.append("mozaika-runtime.log");
      const fos = Cc["@mozilla.org/network/file-output-stream;1"].createInstance(
        Ci.nsIFileOutputStream
      );
      fos.init(file, 0x02 | 0x08 | 0x10, 0o666, 0);
      const line = `[${new Date().toISOString()}] [DevLoader] ${msg}\n`;
      fos.write(line, line.length);
      fos.close();
    } catch (_) {}
  }

  try {
    const resProto = Services.io
      .getProtocolHandler("resource")
      .QueryInterface(Ci.nsISubstitutingProtocolHandler || Ci.nsIResProtocolHandler);
    const contentFlag = Ci.nsISubstitutingProtocolHandler?.ALLOW_CONTENT_ACCESS || 1;
    if (!resProto.hasSubstitution("mozaika")) {
      const rootDir = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      rootDir.initWithPath("E:\\B Projects\\mozaika");
      if (typeof resProto.setSubstitutionWithFlags === "function") {
        resProto.setSubstitutionWithFlags("mozaika", Services.io.newFileURI(rootDir), contentFlag);
      } else {
        resProto.setSubstitution("mozaika", Services.io.newFileURI(rootDir));
      }
    }
  } catch (e) {
    logToFile("Resource substitution warning: " + e);
  }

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
    log: logToFile,
  };

  const MODULES = [
    "browser/components/mozaika/MozaikaBrowserManager.sys.mjs",
    "browser/components/theme/MaterialYouEngine.sys.mjs",
    "browser/components/theme/MozaikaThemeManager.sys.mjs",
    "browser/components/debloat/MozaikaDebloatManager.sys.mjs",
    "browser/components/overview/MozaikaBirdsEyeManager.sys.mjs",
    "browser/components/newtab/MozaikaNewTabParent.sys.mjs",
    "browser/components/newtab/MozaikaNewTabChild.sys.mjs",
    "browser/components/media/MozaikaMediaManager.sys.mjs",
    "browser/components/media/MozaikaMediaTaskbar.sys.mjs",
    "browser/components/farbling/MozaikaFarblingParent.sys.mjs",
    "browser/components/farbling/MozaikaFarblingChild.sys.mjs",
    "browser/components/spatial/SpatialTableManager.js",
    "browser/components/tabs/PinnedTabLock.js",
    "browser/components/palette/CommandPalette.js",
    "browser/components/preferences/MozaikaPreferences.js",
  ];

  const STYLESHEET_REL = "browser/themes/shared/mozaika.css";

  class MozaikaDevHotLoader {
    constructor(targetWin) {
      this.win = targetWin;
      this.sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(
        Ci.nsIStyleSheetService
      );
      this.currentStyleURI = null;
      this.lastModifiedMap = new Map();
      this._watchInterval = null;
      this._boundKeyDown = this.onKeyDown.bind(this);

      this.waitForGBrowserAndInit();
    }

    waitForGBrowserAndInit() {
      if (this.win.gBrowser && this.win.gBrowser.tabContainer) {
        this.init();
      } else if (this.win.delayedStartupPromise) {
        this.win.delayedStartupPromise.then(() => this.init());
      } else {
        this.win.setTimeout(() => this.waitForGBrowserAndInit(), 100);
      }
    }

    getNsFile(relPath) {
      const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      file.initWithPath(`${MOZAIKA_SRC_PATH}\\${relPath.replace(/\//g, "\\")}`);
      return file;
    }

    getResourceURI(relPath, bustCache = false) {
      const spec = `resource://mozaika/src/${relPath}${bustCache ? `?t=${Date.now()}` : ""}`;
      return Services.io.newURI(spec);
    }

    recordInitialMtimes() {
      for (const rel of [STYLESHEET_REL, ...MODULES]) {
        try {
          const f = this.getNsFile(rel);
          if (f.exists()) {
            this.lastModifiedMap.set(rel, f.lastModifiedTime);
          }
        } catch (_) {}
      }
    }

    init() {
      this.win._mozaikaManagedByDevLoader = true;
      if (this.win._mozaikaAttached) {
        logToFile("Window already attached by MozaikaBrowserManager; enabling file-watch hot reload without double init.");
        this.recordInitialMtimes();
      } else {
        logToFile("Initializing MozaikaDevHotLoader (gBrowser ready)...");
        this.reloadAll(true);
      }
      this.win.addEventListener("keydown", this._boundKeyDown, { capture: true, mozSystemGroup: true });

      this.win.setTimeout(() => {
        try {
          const doc = this.win.document;
          logToFile("=== COMPREHENSIVE ICON PROBE START ===");
          const icons = doc.querySelectorAll(".toolbarbutton-icon, .toolbarbutton-badge-stack, .subviewbutton-nav::after, .menu-iconic-icon, image, img");
          logToFile(`Found ${icons.length} icon-related elements in main window.`);
          let countNonTransparent = 0;
          for (const icon of icons) {
            const cs = this.win.getComputedStyle(icon);
            const bg = cs.backgroundColor;
            if (bg && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)") {
              countNonTransparent++;
              logToFile(`[OPAQUE-ICON-BG] tag=<${icon.tagName}> id="${icon.id}" class="${icon.className}" parent=<${icon.parentElement?.tagName} id="${icon.parentElement?.id}" class="${icon.parentElement?.className}"> bg="${bg}" stroke="${cs.stroke}" fill="${cs.fill}"`);
            }
          }
          logToFile(`Total icons with opaque background: ${countNonTransparent}`);
          logToFile("=== COMPREHENSIVE ICON PROBE END ===");
        } catch (e) {
          logToFile("Icon probe error: " + e);
        }
      }, 2000);

      this._watchInterval = this.win.setInterval(() => {
        this.checkForFileUpdates();
      }, 1000);
    }

    loadStylesheet() {
      try {
        if (this.currentStyleURI) {
          if (this.sss.sheetRegistered(this.currentStyleURI, this.sss.USER_SHEET)) {
            this.sss.unregisterSheet(this.currentStyleURI, this.sss.USER_SHEET);
          }
          if (this.sss.sheetRegistered(this.currentStyleURI, this.sss.AUTHOR_SHEET)) {
            this.sss.unregisterSheet(this.currentStyleURI, this.sss.AUTHOR_SHEET);
          }
        }

        const cssFile = this.getNsFile(STYLESHEET_REL);
        if (!cssFile.exists()) {
          logToFile("CSS file not found: " + cssFile.path);
          return;
        }

        this.lastModifiedMap.set(STYLESHEET_REL, cssFile.lastModifiedTime);
        const uri = this.getResourceURI(STYLESHEET_REL, true);
        this.sss.loadAndRegisterSheet(uri, this.sss.USER_SHEET);
        this.currentStyleURI = uri;
        logToFile("Registered stylesheet (USER_SHEET): " + uri.spec);
      } catch (e) {
        logToFile("Failed to load mozaika.css: " + e);
      }
    }

    loadModules() {
      for (const rel of MODULES) {
        try {
          const jsFile = this.getNsFile(rel);
          if (!jsFile.exists()) {
            logToFile("Module not found: " + jsFile.path);
            continue;
          }
          this.lastModifiedMap.set(rel, jsFile.lastModifiedTime);
          if (rel.endsWith(".sys.mjs")) {
            const spec = `resource://mozaika/src/${rel}`;
            try {
              const mod = ChromeUtils.importESModule(spec);
              if (mod) {
                for (const [key, val] of Object.entries(mod)) {
                  this.win[key] = val;
                  if (key === "MozaikaBrowserManager" && val?.registerFarblingActor) {
                    try {
                      val.registerFarblingActor();
                    } catch (_) {}
                  }
                }
              }
              logToFile("Imported ESModule: " + spec);
            } catch (e) {
              logToFile(`Error importing ESModule ${rel}: ${e}\n${e?.stack || ""}`);
            }
          } else {
            const uri = this.getResourceURI(rel, true);
            Services.scriptloader.loadSubScriptWithOptions(uri.spec, {
              target: this.win,
              ignoreCache: true,
            });
            logToFile("Loaded module: " + uri.spec);
          }
        } catch (e) {
          logToFile(`Error loading ${rel}: ${e}\n${e?.stack || ""}`);
        }
      }
    }

    reloadAll(showHud = true) {
      this.win._mozaikaManagedByDevLoader = true;
      this.win._mozaikaAttached = true;
      try {
        Services.obs.notifyObservers(null, "startupcache-invalidate");
      } catch (_) {}
      this.loadStylesheet();
      this.loadModules();
      if (this.win.MozaikaBrowserManager?.init) {
        try {
          this.win.MozaikaBrowserManager.init();
        } catch (_) {}
      }
      if (showHud && this.win.gMozaikaSpatial) {
        this.win.gMozaikaSpatial.flashHUD("Mozaika 2D Table Active ⚡");
      }
    }

    checkForFileUpdates() {
      try {
        let changed = false;
        const allPaths = [STYLESHEET_REL, ...MODULES];
        for (const rel of allPaths) {
          const f = this.getNsFile(rel);
          if (!f.exists()) continue;
          const mtime = f.lastModifiedTime;
          const prev = this.lastModifiedMap.get(rel);
          if (prev !== undefined && mtime > prev) {
            changed = true;
            this.lastModifiedMap.set(rel, mtime);
          }
        }
        if (changed) {
          logToFile("Detected file change in src/, hot-reloading...");
          this.reloadAll(true);
        }
      } catch (_) {}
    }

    onKeyDown(event) {
      if (event.ctrlKey && event.altKey && !event.shiftKey && event.code === "KeyR") {
        event.preventDefault();
        event.stopPropagation();
        this.reloadAll(true);
      }
    }
  }

  win.gMozaikaDevLoader = new MozaikaDevHotLoader(win);
})();
