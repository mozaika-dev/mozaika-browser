// skip 1st line - required by Mozilla AutoConfig
const { Services } = globalThis;

function resolveMozaikaRootDir() {
  const probe = (dir) => {
    try {
      if (!dir || !dir.exists()) return false;
      const check = dir.clone();
      check.append("src");
      check.append("browser");
      check.append("components");
      check.append("mozaika");
      check.append("MozaikaBrowserManager.sys.mjs");
      return check.exists();
    } catch (_) {
      return false;
    }
  };

  try {
    if (Services?.dirsvc) {
      let cur = Services.dirsvc.get("GreD", Ci.nsIFile);
      for (let i = 0; i < 4 && cur; i++) {
        if (probe(cur)) return cur;
        cur = cur.parent;
      }
    }
  } catch (_) {}

  try {
    const fallback = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    fallback.initWithPath("E:\\B Projects\\mozaika");
    if (probe(fallback)) return fallback;
  } catch (_) {}
  return null;
}

const MOZAIKA_ROOT_DIR = resolveMozaikaRootDir();

function writeMozaikaLog(msg) {
  try {
    if (!MOZAIKA_ROOT_DIR) return;
    const file = MOZAIKA_ROOT_DIR.clone();
    file.append("mozaika-runtime.log");
    const fos = Cc["@mozilla.org/network/file-output-stream;1"].createInstance(
      Ci.nsIFileOutputStream
    );
    fos.init(file, 0x02 | 0x08 | 0x10, 0o666, 0);
    const line = `[${new Date().toISOString()}] [AutoConfig] ${msg}\n`;
    fos.write(line, line.length);
    fos.close();
  } catch (_) {}
}

try {
  writeMozaikaLog("Mozaika AutoConfig (config.js) initializing...");

  const rootDir = MOZAIKA_ROOT_DIR;
  if (!rootDir) {
    throw new Error("Could not resolve Mozaika root directory");
  }
  const rootPathEscaped = rootDir.path.replace(/\\/g, "\\\\");
  const resProto = Services.io
    .getProtocolHandler("resource")
    .QueryInterface(Ci.nsISubstitutingProtocolHandler || Ci.nsIResProtocolHandler);
  const contentFlag = Ci.nsISubstitutingProtocolHandler?.ALLOW_CONTENT_ACCESS || 1;
  if (typeof resProto.setSubstitutionWithFlags === "function") {
    resProto.setSubstitutionWithFlags("mozaika", Services.io.newFileURI(rootDir), contentFlag);
  } else {
    resProto.setSubstitution("mozaika", Services.io.newFileURI(rootDir));
  }
  writeMozaikaLog("Registered resource://mozaika/ with ALLOW_CONTENT_ACCESS");

  try {
    const processScript = `data:text/javascript,
      try {
        const rootDir = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
        rootDir.initWithPath("${rootPathEscaped}");
        const resProto = Services.io
          .getProtocolHandler("resource")
          .QueryInterface(Ci.nsISubstitutingProtocolHandler || Ci.nsIResProtocolHandler);
        const contentFlag = Ci.nsISubstitutingProtocolHandler?.ALLOW_CONTENT_ACCESS || 1;
        if (typeof resProto.setSubstitutionWithFlags === "function") {
          resProto.setSubstitutionWithFlags("mozaika", Services.io.newFileURI(rootDir), contentFlag);
        } else {
          resProto.setSubstitution("mozaika", Services.io.newFileURI(rootDir));
        }
      } catch (_) {}
    `;
    Services.ppmm.loadProcessScript(processScript, true);
    writeMozaikaLog("Registered ppmm process script for resource://mozaika/ substitution.");
  } catch (procErr) {
    writeMozaikaLog("ppmm process script warning: " + procErr);
  }

  try {
    Services.prefs.setBoolPref("browser.newtabpage.activity-stream.testing.shouldInitializeFeeds", true);
    Services.prefs.setBoolPref("browser.newtabpage.enabled", true);
    Services.prefs.setBoolPref("browser.newtab.preload", true);
    Services.prefs.setBoolPref("sidebar.revamp", true);
    if (
      !Services.prefs.getBoolPref("mozaika.tabbar.verticalSeeded_v1", false) &&
      !Services.prefs.prefHasUserValue("sidebar.verticalTabs")
    ) {
      Services.prefs.setBoolPref("sidebar.verticalTabs", true);
      Services.prefs.setBoolPref("mozaika.tabbar.verticalSeeded_v1", true);
    }
    if (
      !Services.prefs.getBoolPref("mozaika.sidebar.tools.seeded_v4", false) &&
      !Services.prefs.prefHasUserValue("sidebar.main.tools")
    ) {
      Services.prefs.setCharPref("sidebar.main.tools", "history,bookmarks");
    }
    Services.prefs.setBoolPref("browser.tabs.splitView.enabled", true);
    Services.prefs.setBoolPref("browser.tabs.groups.enabled", true);
    Services.prefs.setIntPref("browser.tabs.dragDrop.moveOverThresholdPercent", 50);
    Services.prefs.setIntPref("browser.tabs.dragDrop.createGroup.delayMS", 550);
    if (!Services.prefs.getBoolPref("mozaika.sessionstore.startupPageSeeded_v1", false)) {
      Services.prefs.setIntPref("browser.startup.page", 3);
      Services.prefs.setBoolPref("mozaika.sessionstore.startupPageSeeded_v1", true);
    }
    Services.prefs.setBoolPref("browser.sessionstore.resume_from_crash", true);
    Services.prefs.setBoolPref("browser.sessionstore.restore_on_demand", true);
    Services.prefs.setBoolPref("browser.sessionstore.restore_pinned_tabs_on_demand", true);
    Services.prefs.setIntPref("browser.sessionstore.interval", 3000);
    Services.prefs.setBoolPref("browser.tabs.firefox-view", false);
    Services.prefs.setBoolPref("browser.tabs.firefox-view-next", false);
    Services.prefs.setStringPref("browser.ai.control.default", "blocked");
    Services.prefs.setBoolPref("browser.ml.enable", false);
    Services.prefs.setBoolPref("browser.ml.chat.enabled", false);
    Services.prefs.setBoolPref("browser.ml.chat.sidebar", false);
    Services.prefs.setBoolPref("browser.ml.linkPreview.enabled", false);
    Services.prefs.setBoolPref("browser.tabs.groups.smart.enabled", false);
    Services.prefs.setBoolPref("browser.nova.enabled", false);
    Services.prefs.setBoolPref("pdfjs.enableNova", false);
    Services.prefs.setBoolPref("browser.mini-window.enabled", false);
    Services.prefs.setBoolPref("browser.tabs.notes.enabled", false);
    Services.prefs.setBoolPref("browser.tabs.hoverPreview.enabled", false);
    Services.prefs.setBoolPref("browser.tabs.groups.hoverPreview.enabled", false);
    Services.prefs.setBoolPref("browser.newtabpage.activity-stream.showSponsoredCheckboxes", false);
    Services.prefs.setBoolPref("extensions.getAddons.showPane", false);
    Services.prefs.setBoolPref("extensions.htmlaboutaddons.recommendations.enabled", false);
    Services.prefs.setBoolPref("browser.aboutwelcome.enabled", false);
    Services.prefs.setBoolPref("nimbus.rollouts.enabled", false);
    Services.prefs.setBoolPref("browser.startup.preXulSkeletonUI", false);
    Services.prefs.setBoolPref("browser.startup.blankWindow", false);
    Services.prefs.setBoolPref("browser.startup.homepage.abouthome_cache.enabled", false);
    Services.prefs.setBoolPref("browser.taskbar.lists.enabled", false);
    Services.prefs.setBoolPref("browser.privatebrowsing.promo.enabled", false);
    Services.prefs.setStringPref("browser.privatebrowsing.vpnpromourl", "");
    Services.prefs.setBoolPref("layout.css.corner-shape.enabled", true);
    Services.prefs.setBoolPref("browser.tabs.unloadOnLowMemory", true);
    Services.prefs.setIntPref("browser.tabs.min_inactive_duration_before_unload", 300000);
    Services.prefs.setBoolPref("browser.tabs.unloadTabInContextMenu", true);
    Services.prefs.setBoolPref("browser.tabs.fadeOutExplicitlyUnloadedTabs", true);
    Services.prefs.setBoolPref("browser.urlbar.keepPanelOpenDuringImeComposition", true);
    Services.prefs.setBoolPref("browser.urlbar.closeOnWindowBlur", false);
    Services.prefs.setBoolPref("findbar.highlightAll", true);
    Services.prefs.setBoolPref("browser.download.open_pdf_attachments_inline", true);
    Services.prefs.setBoolPref("security.tls.enable_0rtt_data", false);
    Services.prefs.setIntPref("security.OCSP.enabled", 0);
    Services.prefs.setBoolPref("pdfjs.enableScripting", false);
    Services.prefs.setBoolPref("network.IDN_show_punycode", true);
    Services.prefs.setBoolPref("extensions.pocket.enabled", false);
    Services.prefs.setBoolPref("browser.preferences.moreFromMozilla", false);
    Services.prefs.setBoolPref("browser.shell.checkDefaultBrowser", false);
    Services.prefs.setBoolPref("app.update.enabled", false);
    Services.prefs.setBoolPref("app.update.auto", false);
    Services.prefs.setBoolPref("app.update.background.enabled", false);
    Services.prefs.setBoolPref("browser.shell.customIcon.enabled", false);
    Services.prefs.getDefaultBranch("").setBoolPref("browser.shell.customIcon.enabled", false);
    if (Services.prefs.prefHasUserValue("browser.shell.customIcon.id")) {
      Services.prefs.clearUserPref("browser.shell.customIcon.id");
    }
    if (Services.prefs.prefHasUserValue("browser.shell.customIcon.perUserStartMenuShortcutCreated")) {
      Services.prefs.clearUserPref("browser.shell.customIcon.perUserStartMenuShortcutCreated");
    }
    Services.prefs.setBoolPref("ui.key.menuAccessKeyFocuses", false);
    Services.prefs.setIntPref("ui.key.menuAccessKey", 0);
    Services.prefs.setIntPref("browser.tabs.inTitlebar", 1);
    Services.prefs.setIntPref("toolkit.startup.max_resumed_crashes", -1);
    Services.prefs.setBoolPref("datareporting.policy.dataSubmissionEnabled", false);
    Services.prefs.setBoolPref("datareporting.healthreport.uploadEnabled", false);
    Services.prefs.setBoolPref("datareporting.usage.uploadEnabled", false);
    Services.prefs.setBoolPref("dom.private-attribution.submission.enabled", false);
    Services.prefs.setBoolPref("toolkit.telemetry.unified", false);
    Services.prefs.setBoolPref("toolkit.telemetry.enabled", false);
    Services.prefs.setBoolPref("toolkit.telemetry.archive.enabled", false);
    Services.prefs.setBoolPref("toolkit.telemetry.dap_enabled", false);
    Services.prefs.setBoolPref("toolkit.telemetry.newProfilePing.enabled", false);
    Services.prefs.setBoolPref("toolkit.telemetry.shutdownPingSender.enabled", false);
    Services.prefs.setBoolPref("toolkit.telemetry.updatePing.enabled", false);
    Services.prefs.setBoolPref("toolkit.telemetry.bhrPing.enabled", false);
    Services.prefs.setBoolPref("toolkit.telemetry.firstShutdownPing.enabled", false);
    Services.prefs.setBoolPref("toolkit.telemetry.coverage.opt-out", true);
    Services.prefs.setBoolPref("toolkit.coverage.opt-out", true);
    Services.prefs.setStringPref("toolkit.telemetry.server", "data:,");
    Services.prefs.setBoolPref("app.shield.optoutstudies.enabled", false);
    Services.prefs.setBoolPref("app.normandy.enabled", false);
    Services.prefs.setBoolPref("browser.ping-centre.telemetry", false);
    Services.prefs.setBoolPref("browser.urlbar.quicksuggest.dataCollection.enabled", false);
    Services.prefs.setStringPref("browser.urlbar.merino.endpointURL", "");
    Services.prefs.setBoolPref("browser.search.serpEventTelemetry.enabled", false);
    Services.prefs.setBoolPref("browser.search.serpEventTelemetryCategorization.enabled", false);
    Services.prefs.setBoolPref("browser.crashReports.unsubmittedCheck.enabled", false);
    Services.prefs.setBoolPref("browser.crashReports.unsubmittedCheck.autoSubmit2", false);
    Services.prefs.setBoolPref("security.protectionspopup.recordEventTelemetry", false);
    Services.prefs.setBoolPref("network.trr.confirmation_telemetry_enabled", false);
    Services.prefs.setBoolPref("privacy.fingerprintingProtection", false);
    Services.prefs.setStringPref("privacy.fingerprintingProtection.overrides", "");

    // Register theme & farbling defaults on the default branch so user customizations in prefs.js survive restarts
    const defBranch = Services.prefs.getDefaultBranch("");
    defBranch.setBoolPref("privacy.resistFingerprinting", false);
    defBranch.setStringPref("mozaika.farbling.mode", "balanced");
    defBranch.setBoolPref("mozaika.farbling.canvas.enabled", true);
    defBranch.setBoolPref("mozaika.farbling.audio.enabled", true);
    defBranch.setBoolPref("mozaika.farbling.webgl.enabled", true);
    defBranch.setBoolPref("mozaika.farbling.clientrects.enabled", true);
    defBranch.setBoolPref("mozaika.farbling.hardware.enabled", true);
    defBranch.setStringPref("mozaika.farbling.whitelist", "figma.com,canva.com,photopea.com");
    defBranch.setIntPref("browser.startup.page", 3);
    defBranch.setStringPref("mozaika.theme.mode", "materialYou");
    defBranch.setStringPref("mozaika.theme.source", "color");
    defBranch.setStringPref("mozaika.theme.variant", "tonalSpot");
    defBranch.setStringPref("mozaika.theme.seedHex", "#5b8def");
    defBranch.setStringPref("mozaika.theme.wallpaperId", "solid-slate");
    defBranch.setStringPref("mozaika.wallpaper.effect", "none");
    defBranch.setStringPref("mozaika.wallpaper.effectIntensity", "medium");
    defBranch.setStringPref("mozaika.wallpaper.effectSize", "medium");
    defBranch.setStringPref("mozaika.wallpaper.effectWind", "breeze");
    defBranch.setStringPref("mozaika.theme.appearance", "dark");
    defBranch.setBoolPref("mozaika.theme.blur", true);
    defBranch.setStringPref("mozaika.theme.blurIntensity", "balanced");
    defBranch.setIntPref("mozaika.theme.blurIntensityPercent", 55);
    defBranch.setStringPref("mozaika.home.gridPreset", "5x4");
    defBranch.setStringPref("mozaika.home.iconSize", "medium");
    defBranch.setStringPref("mozaika.home.searchPosition", "top");
    defBranch.setBoolPref("mozaika.home.blurCustom", false);
    defBranch.setBoolPref("mozaika.taskbar.mediaControls", true);
    defBranch.setBoolPref("mozaika.home.blurEnabled", true);
    defBranch.setStringPref("mozaika.home.blurIntensity", "balanced");
    defBranch.setIntPref("mozaika.home.blurIntensityPercent", 55);
    defBranch.setIntPref("mozaika.home.blurTintPercent", 12);
    defBranch.setBoolPref("mozaika.setup.completed", false);
    // Default tab bar & toolbar configuration for fresh installs (also used when Setup is skipped)
    defBranch.setBoolPref("sidebar.verticalTabs", true);
    defBranch.setBoolPref("sidebar.position_start", true);
    defBranch.setBoolPref("mozaika.compact.sidebar", false);
    defBranch.setBoolPref("mozaika.sidebar.collapsedRail", true);
    defBranch.setBoolPref("mozaika.sidebar.railExpandOnHover", true);
    defBranch.setIntPref("mozaika.sidebar.width", 223);
    defBranch.setStringPref("mozaika.tabbar.position", "top");
    defBranch.setStringPref("mozaika.tabbar.horizontalMode", "rail");
    defBranch.setBoolPref("mozaika.tabbar.horizontalAutoHide", false);
    defBranch.setIntPref("mozaika.tabbar.railScale", 120);
    defBranch.setIntPref("mozaika.tabbar.horizontalScale", 120);
    defBranch.setIntPref("mozaika.tabbar.bezelSize", 6);
    defBranch.setIntPref("mozaika.tabbar.cornerRadius", 6);
    defBranch.setStringPref("mozaika.sidebar.primaryTool", "history");
    defBranch.setStringPref("mozaika.sidebar.railPrimaryTool", "mozaika-workspaces");
    defBranch.setBoolPref("mozaika.sidebar.railShowSettings", true);
    defBranch.setBoolPref("mozaika.sidebar.railShowWorkspaces", true);
    defBranch.setStringPref("mozaika.essentials.columns", "2");
    defBranch.setStringPref("mozaika.essentials.dormantStyle", "monochrome");
    defBranch.setStringPref("mozaika.essentials.drawerView", "grid");
    defBranch.setStringPref("mozaika.essentials.maxVisible", "6");
    defBranch.setStringPref("mozaika.essentials.tileSize", "large");
    defBranch.setBoolPref("mozaika.compact.topbar", true);
    defBranch.setStringPref("mozaika.compact.topbarStyle", "floating");
    defBranch.setBoolPref("mozaika.urlbar.centered", true);
    defBranch.setBoolPref("mozaika.toolbar.showBack", true);
    defBranch.setBoolPref("mozaika.toolbar.showForward", true);
    defBranch.setBoolPref("mozaika.toolbar.showReload", true);
    defBranch.setBoolPref("mozaika.toolbar.showHome", true);
    defBranch.setBoolPref("mozaika.toolbar.showSidebar", true);
    defBranch.setBoolPref("mozaika.toolbar.showBookmarks", true);
    defBranch.setBoolPref("mozaika.toolbar.showExtensions", true);
    defBranch.setBoolPref("mozaika.toolbar.showDownloads", false);
    defBranch.setBoolPref("mozaika.toolbar.showMedia", false);
    defBranch.setBoolPref("mozaika.toolbar.showSplit", false);
    defBranch.setBoolPref("mozaika.toolbar.showBirdseye", false);
    defBranch.setBoolPref("mozaika.peek.enabled", true);
    defBranch.setStringPref("mozaika.peek.activationMethod", "alt");
    defBranch.setBoolPref("browser.altClickSave", false);
    defBranch.setStringPref("mozaika.shortcuts.glanceOpen", "Alt+P");
    defBranch.setStringPref("mozaika.shortcuts.glanceExpand", "Alt+Enter");
    defBranch.setStringPref("mozaika.shortcuts.splitArrows", "both");
    defBranch.setStringPref("mozaika.shortcuts.splitToggle", "Alt+V");
    defBranch.setStringPref("mozaika.shortcuts.splitFullscreen", "Alt+F");
    defBranch.setStringPref("mozaika.shortcuts.splitCycle", "Alt+S");
    defBranch.setStringPref("mozaika.shortcuts.splitJuggle", "Alt+J");
    defBranch.setStringPref("mozaika.shortcuts.splitEqualize", "Alt+E");
    defBranch.setStringPref("mozaika.shortcuts.splitExit", "Alt+U");
    defBranch.setStringPref("mozaika.shortcuts.birdseye", "Alt+W");
    defBranch.setStringPref("mozaika.shortcuts.compactSidebar", "Alt+C");
    defBranch.setStringPref("mozaika.shortcuts.compactTopbar", "Alt+T");
    defBranch.setStringPref("mozaika.shortcuts.lockPinned", "Alt+R");
    defBranch.setStringPref("mozaika.shortcuts.workspacePrev", "Alt+[");
    defBranch.setStringPref("mozaika.shortcuts.workspaceNext", "Alt+]");
    defBranch.setBoolPref("mozaika.workspaces.enabled", true);
    defBranch.setStringPref("mozaika.workspaces.active", "ws-default");
    defBranch.setBoolPref("mozaika.workspaces.scrollWheel", true);
    defBranch.setBoolPref("browser.tabs.closeWindowWithLastTab", false);
    defBranch.setBoolPref("browser.ctrlTab.sortByRecentlyUsed", true);
    // Keep stock tabCacheSize=0 for AsyncTabSwitcher stability; keep safe hover warmup & 0ms chrome UI delays
    defBranch.setIntPref("browser.tabs.remote.tabCacheSize", 0);
    defBranch.setBoolPref("browser.tabs.remote.warmup.enabled", true);
    defBranch.setIntPref("ui.submenuDelay", 0);
    defBranch.setIntPref("ui.tooltipDelay", 300);
    defBranch.setIntPref("nglayout.initialpaint.delay", 0);
    defBranch.setIntPref("nglayout.initialpaint.delay_in_oopif", 0);
  } catch (prefErr) {
    writeMozaikaLog("Pref warning: " + prefErr);
  }

  let mozaikaBrowserManagerRef = null;
  try {
    const { MozaikaBrowserManager } = ChromeUtils.importESModule(
      "resource://mozaika/src/browser/components/mozaika/MozaikaBrowserManager.sys.mjs"
    );
    mozaikaBrowserManagerRef = MozaikaBrowserManager;
    MozaikaBrowserManager.init();
    writeMozaikaLog("Initialized native MozaikaBrowserManager.sys.mjs, registered actors & about:mozaika protocol.");
  } catch (esmErr) {
    writeMozaikaLog("ESM registration warning: " + esmErr);
  }

  Services.obs.addObserver(
    {
      observe(subject) {
        const win = subject;
        if (!win) return;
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
                mozaikaBrowserManagerRef?.prehydrateBrowserWindow?.(win);
              }
            } catch (_) {}
          },
          { once: true }
        );
      },
    },
    "domwindowopened"
  );

  // Only load the file-watching dev hot-loader & invalidate startup cache when
  // mozaika.dev.hotReload is explicitly enabled. In standalone mode,
  // MozaikaBrowserManager mounts cleanly on DOMContentLoaded + load with
  // Gecko's compiled startup cache intact.
  const devHotReloadEnabled = (() => {
    try {
      return Boolean(Services.prefs.getBoolPref("mozaika.dev.hotReload", false));
    } catch (_) {
      return false;
    }
  })();
  if (devHotReloadEnabled) {
    Services.obs.addObserver(
      {
        observe(subject) {
          const win = subject;
          if (!win || !win.document) return;
          if (win.gMozaikaDevLoader) {
            writeMozaikaLog("mozaika-dev-loader already initialized; skipping duplicate startup load.");
            return;
          }

          try {
            Services.obs.notifyObservers(null, "startupcache-invalidate");
            Services.scriptloader.loadSubScriptWithOptions(
              `resource://mozaika/dev-loader/mozaika-dev-loader.uc.mjs?t=${Date.now()}`,
              {
                target: win,
                ignoreCache: true,
              }
            );
            writeMozaikaLog("Mounted mozaika-dev-loader.uc.mjs into browser window.");
          } catch (err) {
            writeMozaikaLog("ERROR in observer: " + err + "\n" + (err?.stack || ""));
          }
        },
      },
      "browser-delayed-startup-finished"
    );
    writeMozaikaLog("Dev hot-reload enabled: registered mozaika-dev-loader observer.");
  }
} catch (ex) {
  writeMozaikaLog("FATAL AutoConfig Error: " + ex + "\n" + (ex?.stack || ""));
}
