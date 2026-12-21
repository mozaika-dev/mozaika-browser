/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * MozaikaDebloatManager.sys.mjs
 *
 * Modular Firefox De-Bloat & Native Chrome/Context-Menu Integration Engine.
 * Extracted from SpatialTableManager.js into a cached native Gecko ES module.
 */

export class MozaikaDebloatManager {
  constructor(spatialManager) {
    this.spatial = spatialManager;
    this.win = spatialManager.win;
    this.doc = spatialManager.doc;

    this.enabled = this.spatial.getPrefBool("mozaika.debloat.enabled", true);

    this.BLOAT_BOOL_PREFS = {
      "browser.ml.enable": false,
      "browser.ml.chat.enabled": false,
      "browser.ml.chat.sidebar": false,
      "browser.ml.chat.shortcuts": false,
      "browser.ml.chat.menu": false,
      "browser.ml.chat.page": false,
      "browser.ml.linkPreview.enabled": false,
      "extensions.ml.enabled": false,
      "browser.tabs.groups.smart.enabled": false,
      "browser.nova.enabled": false,
      "pdfjs.enableNova": false,
      "browser.mini-window.enabled": false,
      "browser.tabs.notes.enabled": false,
      "browser.tabs.hoverPreview.enabled": false,
      "browser.tabs.groups.hoverPreview.enabled": false,
      "browser.tabs.firefox-view": false,
      "browser.tabs.firefox-view-next": false,
      "extensions.pocket.enabled": false,
      "browser.shopping.experience2023.enabled": false,
      "browser.shopping.experience2023.active": false,
      "browser.vpn_promo.enabled": false,
      "browser.promo.focus.enabled": false,
      "browser.promo.pin.enabled": false,
      "identity.fxaccounts.toolbar.pxiToolbarEnabled": false,
      "browser.preferences.moreFromMozilla": false,
      "browser.aboutwelcome.enabled": false,
      "nimbus.rollouts.enabled": false,
      "browser.startup.preXulSkeletonUI": false,
      "layout.css.corner-shape.enabled": true,
      "browser.tabs.unloadOnLowMemory": true,
      "browser.tabs.unloadTabInContextMenu": true,
      "browser.tabs.fadeOutExplicitlyUnloadedTabs": true,
      "browser.urlbar.keepPanelOpenDuringImeComposition": true,
      "browser.urlbar.closeOnWindowBlur": false,
      "findbar.highlightAll": true,
      "browser.download.open_pdf_attachments_inline": true,
      "security.tls.enable_0rtt_data": false,
      "pdfjs.enableScripting": false,
      "network.IDN_show_punycode": true,
      "browser.urlbar.quicksuggest.enabled": false,
      "browser.urlbar.suggest.quicksuggest.nonsponsored": false,
      "browser.urlbar.suggest.quicksuggest.sponsored": false,
      "browser.urlbar.trending.featureGate": false,
      "browser.urlbar.suggest.trending": false,
      "browser.urlbar.addons.featureGate": false,
      "browser.urlbar.mdn.featureGate": false,
      "browser.urlbar.pocket.featureGate": false,
      "browser.urlbar.weather.featureGate": false,
      "browser.urlbar.yelp.featureGate": false,
      "browser.newtabpage.activity-stream.asrouter.userprefs.cfr.addons": false,
      "browser.newtabpage.activity-stream.asrouter.userprefs.cfr.features": false,
      "browser.messaging-system.whatsNewPanel.enabled": false,
      "browser.newtabpage.activity-stream.showSponsored": false,
      "browser.newtabpage.activity-stream.showSponsoredTopSites": false,
      "browser.newtabpage.activity-stream.showSponsoredCheckboxes": false,
      "browser.newtabpage.activity-stream.feeds.section.topstories": false,
      "browser.newtabpage.activity-stream.feeds.system.topstories": false,
      "browser.newtabpage.activity-stream.feeds.recommendationprovider": false,
      "browser.discovery.enabled": false,
      "extensions.getAddons.showPane": false,
      "extensions.htmlaboutaddons.recommendations.enabled": false,
      "browser.uitour.enabled": false,
      "datareporting.policy.dataSubmissionEnabled": false,
      "datareporting.healthreport.uploadEnabled": false,
      "datareporting.usage.uploadEnabled": false,
      "dom.private-attribution.submission.enabled": false,
      "toolkit.telemetry.unified": false,
      "toolkit.telemetry.enabled": false,
      "toolkit.telemetry.archive.enabled": false,
      "toolkit.telemetry.dap_enabled": false,
      "toolkit.telemetry.newProfilePing.enabled": false,
      "toolkit.telemetry.shutdownPingSender.enabled": false,
      "toolkit.telemetry.updatePing.enabled": false,
      "toolkit.telemetry.bhrPing.enabled": false,
      "toolkit.telemetry.firstShutdownPing.enabled": false,
      "toolkit.telemetry.coverage.opt-out": true,
      "toolkit.coverage.opt-out": true,
      "app.shield.optoutstudies.enabled": false,
      "app.normandy.enabled": false,
      "browser.ping-centre.telemetry": false,
      "browser.urlbar.quicksuggest.dataCollection.enabled": false,
      "browser.search.serpEventTelemetry.enabled": false,
      "browser.search.serpEventTelemetryCategorization.enabled": false,
      "browser.crashReports.unsubmittedCheck.enabled": false,
      "browser.crashReports.unsubmittedCheck.autoSubmit2": false,
      "security.protectionspopup.recordEventTelemetry": false,
      "network.trr.confirmation_telemetry_enabled": false,
      "privacy.resistFingerprinting": false,
      "privacy.fingerprintingProtection": false,
      "mozaika.farbling.canvas.enabled": true,
      "mozaika.farbling.audio.enabled": true,
      "mozaika.farbling.webgl.enabled": true,
      "mozaika.farbling.clientrects.enabled": true,
      "mozaika.farbling.hardware.enabled": true,
      "browser.sessionstore.resume_from_crash": true,
      "browser.sessionstore.restore_on_demand": true,
      "browser.sessionstore.restore_pinned_tabs_on_demand": true,
      "ui.key.menuAccessKeyFocuses": false,
    };

    this.BLOAT_INT_PREFS = {
      "ui.key.menuAccessKey": 0,
      "browser.tabs.inTitlebar": 1,
      "browser.tabs.min_inactive_duration_before_unload": 300000,
      "browser.sessionstore.interval": 3000,
      "security.OCSP.enabled": 0,
    };

    this.BLOAT_STRING_PREFS = {
      "browser.ai.control.default": "blocked",
      "signon.firefoxRelay.feature": "disabled",
      "sidebar.main.tools": "history,bookmarks",
      "browser.uitour.url": "",
      "toolkit.telemetry.server": "data:,",
      "browser.urlbar.merino.endpointURL": "",
      "privacy.fingerprintingProtection.overrides": "",
      "mozaika.farbling.mode": "balanced",
      "mozaika.farbling.whitelist": "figma.com,canva.com,photopea.com",
    };

    this.BLOAT_TOOLBAR_WIDGETS = [
      "firefox-view-button",
      "save-to-pocket-button",
      "alltabs-button",
      "whats-new-menu-button",
    ];

    this.BLOAT_TAB_MENU_IDS = [
      "context_sendTabToDevice",
      "context_shareTabURL",
      "context_selectAllTabs",
      "context_bookmarkAllTabs",
      "context_closeDuplicateTabs",
      "context_moveTabToStart",
      "context_moveTabToEnd",
    ];

    this.BLOAT_CONTENT_MENU_IDS = [
      "context-sendpagetodevice",
      "context-sep-sendpagetodevice",
      "context-sendlinktodevice",
      "context-sep-sendlinktodevice",
      "context-pocket",
      "context-savelinktopocket",
      "context-inspect-a11y",
      "context-setDesktopBackground",
      "context-ask-chat",
    ];

    this._boundTabMenuShowing = this.onTabContextMenuShowing.bind(this);
    this._boundContentMenuShowing = this.onContentContextMenuShowing.bind(this);
    this._boundMenubarGuard = null;

    this.init();
  }

  init() {
    if (this.enabled) {
      this.applyEngineDebloatPrefs();
    }
    this.enforceCleanTitlebarMenubar();
    this.applyDebloatDOMState();
    this.setupNativeToolbarButtons();
    this.setupNativeTabContextMenu();
    this.setupNativeContentContextMenu();
    this.debloatAboutPreferences();
  }

  destroy() {
    const menubar = this.doc.getElementById("toolbar-menubar");
    if (menubar && this._boundMenubarGuard) {
      for (const evt of ["DOMMenuBarActive", "popupshowing", "toolbarvisibilitychange"]) {
        menubar.removeEventListener(evt, this._boundMenubarGuard, true);
      }
    }
    const tabMenu = this.doc.getElementById("tabContextMenu");
    if (tabMenu) {
      tabMenu.removeEventListener("popupshowing", this._boundTabMenuShowing);
    }
    const contentMenu = this.doc.getElementById("contentAreaContextMenu");
    if (contentMenu) {
      contentMenu.removeEventListener("popupshowing", this._boundContentMenuShowing);
    }

    const cui =
      this.win.CustomizableUI || (typeof CustomizableUI !== "undefined" ? CustomizableUI : null);
    for (const id of [
      "mozaika-toolbar-overview-btn",
      "mozaika-toolbar-split-btn",
    ]) {
      const w = cui?.getWidget?.(id);
      const isApiOwned = Boolean(
        w &&
          (cui.PROVIDER_API
            ? w.provider === cui.PROVIDER_API
            : w.type === "custom" || typeof w.onBuild === "function")
      );
      if (!isApiOwned) {
        this.doc.getElementById(id)?.remove();
      }
    }
    for (const id of [
      "mozaika-toolbar-theme-btn",
      "mozaika-tabctx-split",
      "mozaika-tabctx-add-split",
      "mozaika-tabctx-peek",
      "mozaika-tabctx-essential",
      "mozaika-tabctx-lock",
      "mozaika-tabctx-sep",
      "mozaika-contentctx-split-link",
      "mozaika-contentctx-peek-link",
      "mozaika-contentctx-sep",
    ]) {
      this.doc.getElementById(id)?.remove();
    }
  }

  get debloatEnabled() {
    return this.enabled;
  }

  setDebloatEnabled(enabled) {
    this.enabled = Boolean(enabled);
    this.spatial.setPrefBool("mozaika.debloat.enabled", this.enabled);
    if (this.enabled) {
      this.applyEngineDebloatPrefs();
    }
    this.applyDebloatDOMState();
    this.spatial.showStatusToast(
      this.enabled
        ? "Firefox De-Bloat Active (Clean Native Chrome)"
        : "Firefox Stock UI Restored"
    );
  }

  toggleDebloat() {
    this.setDebloatEnabled(!this.enabled);
  }

  applyEngineDebloatPrefs() {
    const prefsSvc = this.spatial?.getServices?.()?.prefs || null;
    const hasUserVal = (k) => {
      try {
        return Boolean(prefsSvc?.prefHasUserValue?.(k));
      } catch (_) {
        return false;
      }
    };
    for (const [pref, val] of Object.entries(this.BLOAT_BOOL_PREFS)) {
      if (
        (pref.startsWith("mozaika.farbling.") || pref === "privacy.resistFingerprinting") &&
        hasUserVal(pref)
      ) {
        continue;
      }
      this.spatial.setPrefBool(pref, val);
    }
    for (const [pref, val] of Object.entries(this.BLOAT_INT_PREFS || {})) {
      this.spatial.setPrefInt?.(pref, val);
    }
    if (!this.spatial.getPrefBool("mozaika.sessionstore.startupPageSeeded_v1", false)) {
      this.spatial.setPrefInt?.("browser.startup.page", 3);
      this.spatial.setPrefBool("mozaika.sessionstore.startupPageSeeded_v1", true);
    }
    for (const [pref, val] of Object.entries(this.BLOAT_STRING_PREFS)) {
      if (pref.startsWith("mozaika.farbling.") && hasUserVal(pref)) {
        continue;
      }
      if (
        pref === "sidebar.main.tools" &&
        (this.spatial.getPrefBool("mozaika.sidebar.tools.seeded_v4", false) || hasUserVal(pref))
      ) {
        continue;
      }
      this.spatial.setPrefString(pref, val);
    }
  }

  /**
   * Preserves user Menu Bar (#toolbar-menubar) visibility toggles (repairing any
   * stale legacy `collapsed="true"` / inline `display: none` overrides) and keeps
   * window caption buttons inline in #nav-bar when vertical tabs hide #TabsToolbar.
   */
  enforceCleanTitlebarMenubar() {
    const root = this.doc.documentElement;
    const svc = this.spatial.getServices?.() || this.win.Services;
    const docURI = this.doc.documentURI || "chrome://browser/content/browser.xhtml";

    const menubar = this.doc.getElementById("toolbar-menubar");
    if (menubar) {
      if (this._boundMenubarGuard && menubar._mozaikaMenubarLocked) {
        for (const evt of ["DOMMenuBarActive", "popupshowing", "toolbarvisibilitychange"]) {
          menubar.removeEventListener(evt, this._boundMenubarGuard, true);
        }
        menubar._mozaikaMenubarLocked = false;
      }

      // Remove stale legacy collapsed/inline overrides that previously broke "Menu Bar" toggle,
      // while leaving Firefox's `autohide` attribute under user control.
      menubar.removeAttribute?.("collapsed");
      menubar.collapsed = false;
      menubar.style?.removeProperty?.("display");
      menubar.style?.removeProperty?.("min-height");
      menubar.style?.removeProperty?.("height");
      try {
        svc?.xulStore?.removeValue?.(docURI, "toolbar-menubar", "collapsed");
      } catch (_) {}
    }

    const verticalTabs = this.spatial.getPrefBool("sidebar.verticalTabs", true);
    const navToolbox = this.doc.getElementById("navigator-toolbox");
    const tabsToolbar = this.doc.getElementById("TabsToolbar");
    const navBar = this.doc.getElementById("nav-bar");
    const inTitlebar = this.spatial.getPrefInt?.("browser.tabs.inTitlebar", 1) !== 0;

    if (inTitlebar && !this.win.fullScreen) {
      try {
        this.win.CustomTitlebar?.allowedBy?.("pref", true);
      } catch (_) {}
    }

    if (verticalTabs) {
      navToolbox?.setAttribute?.("tabs-hidden", "true");
      if (tabsToolbar) {
        tabsToolbar.setAttribute("collapsed", "true");
        tabsToolbar.collapsed = true;
        try {
          svc?.xulStore?.setValue?.(docURI, "TabsToolbar", "collapsed", "true");
        } catch (_) {}
      }
      if (navBar && (inTitlebar || root?.hasAttribute?.("customtitlebar"))) {
        navBar.classList?.add?.("browser-titlebar");
      }
    }
  }

  applyDebloatDOMState() {
    this.enforceCleanTitlebarMenubar();
    const root = this.doc.documentElement;
    if (!root) return;

    if (this.enabled) {
      root.setAttribute("mozaika-debloated", "true");

      // Remove bloat widgets via CustomizableUI when available
      if (this.win.CustomizableUI?.removeWidgetFromArea) {
        for (const widgetId of this.BLOAT_TOOLBAR_WIDGETS) {
          try {
            this.win.CustomizableUI.removeWidgetFromArea(widgetId);
          } catch (_) {}
        }
      }

      // Hide bloat toolbar elements in DOM
      for (const id of [
        ...this.BLOAT_TOOLBAR_WIDGETS,
        "cfr-notification-anchor",
        "contextual-feature-recommendation",
      ]) {
        const el = this.doc.getElementById(id);
        if (el) {
          el.hidden = true;
          el.setAttribute("hidden", "true");
        }
      }
    } else {
      root.removeAttribute("mozaika-debloated");
      for (const id of this.BLOAT_TOOLBAR_WIDGETS) {
        const el = this.doc.getElementById(id);
        if (el) {
          el.hidden = false;
          el.removeAttribute("hidden");
        }
      }
    }
  }

  bindToolbarButtonAction(btn, callback) {
    if (!btn || btn._mozaikaActionBound) return;
    btn._mozaikaActionBound = true;
    try {
      btn.style?.setProperty?.("-moz-window-dragging", "no-drag", "important");
      btn.style?.setProperty?.("pointer-events", "auto", "important");
    } catch (_) {}

    const isCustomizing = () =>
      Boolean(btn.ownerDocument?.documentElement?.hasAttribute?.("customizing"));
    let lastMouseDownTs = 0;
    btn.addEventListener(
      "mousedown",
      (e) => {
        if (isCustomizing()) return;
        if (typeof e.button === "number" && e.button !== 0) return;
        lastMouseDownTs = Date.now();
        e.preventDefault?.();
        e.stopPropagation?.();
        callback(e);
      },
      true
    );
    const onClickOrCommand = (e) => {
      if (isCustomizing()) return;
      if (Date.now() - lastMouseDownTs < 320) {
        e?.preventDefault?.();
        e?.stopPropagation?.();
        return;
      }
      e?.preventDefault?.();
      e?.stopPropagation?.();
      callback(e);
    };
    btn.addEventListener("click", onClickOrCommand);
    btn.addEventListener("command", onClickOrCommand);
  }

  _buildManagedToolbarButton(targetDoc, spec) {
    const ownerWin = targetDoc?.defaultView || this.win;
    const ownerSpatial = ownerWin?.gMozaikaSpatial || this.spatial;
    const isXul = typeof targetDoc?.createXULElement === "function";
    const btn = isXul
      ? targetDoc.createXULElement("toolbarbutton")
      : ownerSpatial.createHTML("button");
    btn.id = spec.id;
    btn.className = "toolbarbutton-1 chromeclass-toolbar-additional mozaika-native-toolbar-btn";
    if (isXul) {
      btn.setAttribute("label", spec.label);
      btn.setAttribute("tooltiptext", spec.title);
      btn.setAttribute("removable", "true");
      btn.setAttribute("overflows", "true");
      btn.style?.setProperty?.("list-style-image", `url("${spec.iconUri}")`);
    } else {
      btn.title = spec.title;
      ownerSpatial.setHTML(btn, spec.fallbackHtml);
    }
    this.bindToolbarButtonAction(btn, (e) => {
      const sp = (btn.ownerDocument?.defaultView || ownerWin)?.gMozaikaSpatial || ownerSpatial;
      spec.onInvoke(sp, e);
    });
    return btn;
  }

  setupNativeToolbarButtons() {
    const cui =
      this.win.CustomizableUI || (typeof CustomizableUI !== "undefined" ? CustomizableUI : null);

    const specs = [
      {
        id: "mozaika-toolbar-overview-btn",
        label: "Workspace Overview",
        title: "Bird's-Eye Workspace Overview — All Open Pages (Alt+W)",
        iconUri: "resource://mozaika/src/browser/themes/shared/icons/overview.svg",
        fallbackHtml:
          `<span class="mozaika-native-toolbar-icon"><svg class="mozaika-native-toolbar-svg" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="1.5" y="2.5" width="3.6" height="4.8" rx="0.8"/><rect x="6.2" y="2.5" width="3.6" height="4.8" rx="0.8"/><rect x="10.9" y="2.5" width="3.6" height="4.8" rx="0.8"/><rect x="1.5" y="8.7" width="3.6" height="4.8" rx="0.8"/><rect x="6.2" y="8.7" width="3.6" height="4.8" rx="0.8"/><rect x="10.9" y="8.7" width="3.6" height="4.8" rx="0.8"/></svg></span>`,
        onInvoke: (sp) => sp?.birdseye?.toggleOverview?.(),
      },
      {
        id: "mozaika-toolbar-split-btn",
        label: "Split View",
        title: "Split View (Alt+V) · Shift+Click to Cycle Layout (Alt+S)",
        iconUri: "resource://mozaika/src/browser/themes/shared/icons/split-view.svg",
        fallbackHtml:
          `<span class="mozaika-native-toolbar-icon"><svg class="mozaika-native-toolbar-svg" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="2"/><line x1="8" y1="2.5" x2="8" y2="13.5"/></svg></span>`,
        onInvoke: (sp, e) => {
          if (e?.shiftKey && sp?.getActiveSession?.()) {
            sp.cycleTopology();
          } else {
            sp?.addTabToSplitOrCreate?.();
          }
        },
      },
    ];

    if (cui && typeof cui.createWidget === "function") {
      try {
        for (const spec of specs) {
          const w = cui.getWidget?.(spec.id);
          const isApiWidget =
            w &&
            (cui.PROVIDER_API
              ? w.provider === cui.PROVIDER_API
              : w.type === "custom" || typeof w.onBuild === "function");
          if (!isApiWidget) {
            this.doc.getElementById(spec.id)?.remove();
            cui.createWidget({
              id: spec.id,
              type: "custom",
              removable: true,
              label: spec.label,
              tooltiptext: spec.title,
              onBuild: (targetDoc) => this._buildManagedToolbarButton(targetDoc, spec),
            });
          }
          // Keep Mozaika tool buttons in the Customize Toolbar palette by default so
          // only Extensions sits to the right of the search bar on a clean setup.
          const placedPref = `mozaika.toolbar.placed.${spec.id}`;
          if (!this.spatial.getPrefBool?.(placedPref, false)) {
            this.spatial.setPrefBool?.(placedPref, true);
          }
        }
        this.spatial.normalizeToolbarLayout?.();
        return;
      } catch (e) {
        console.warn("[MozaikaDebloatManager] CustomizableUI fallback:", e);
      }
    }

    const navTarget =
      this.doc.getElementById("nav-bar-customization-target") ||
      this.doc.getElementById("nav-bar") ||
      this.doc.getElementById("navigator-toolbox");
    if (!navTarget) return;

    for (const spec of specs) {
      if (!this.doc.getElementById(spec.id)) {
        navTarget.appendChild(this._buildManagedToolbarButton(this.doc, spec));
      }
    }
    this.spatial.normalizeToolbarLayout?.();
  }

  createMenuItem(id, label, onCommand, iconUri = null) {
    const item = this.doc.createXULElement
      ? this.doc.createXULElement("menuitem")
      : this.spatial.createHTML("div");
    item.id = id;
    item.setAttribute("label", label);
    item.className = iconUri ? "menuitem-iconic mozaika-native-menuitem" : "mozaika-native-menuitem";
    if (iconUri) {
      item.setAttribute("image", iconUri);
      item.style?.setProperty?.("list-style-image", `url("${iconUri}")`);
    }
    let lastFiredAt = 0;
    const guardedCommand = (event) => {
      const now = Date.now();
      if (now - lastFiredAt < 250) {
        return;
      }
      lastFiredAt = now;
      onCommand(event);
    };
    item.addEventListener("command", guardedCommand);
    item.addEventListener("click", guardedCommand);
    return item;
  }

  createMenuSeparator(id) {
    const sep = this.doc.createXULElement
      ? this.doc.createXULElement("menuseparator")
      : this.spatial.createHTML("hr");
    sep.id = id;
    return sep;
  }

  setupNativeTabContextMenu() {
    const tabMenu = this.doc.getElementById("tabContextMenu");
    if (!tabMenu) return;

    if (!this.doc.getElementById("mozaika-tabctx-split")) {
      const splitItem = this.createMenuItem(
        "mozaika-tabctx-split",
        "Split with Active Tab (Alt+V)",
        () => {
          const contextTab =
            this.win.TabContextMenu?.contextTab || this.win.gBrowser?.selectedTab;
          const session = this.spatial.getActiveSession();
          const inSplit = Boolean(
            session &&
              contextTab &&
              (session.tabs.includes(contextTab) ||
                (contextTab._mozaikaMirrorTab &&
                  session.tabs.includes(contextTab._mozaikaMirrorTab)) ||
                (contextTab._mozaikaPinnedTab &&
                  session.tabs.includes(contextTab._mozaikaPinnedTab)))
          );
          if (inSplit) {
            this.spatial.unsplitCurrentSession();
          } else if (contextTab && contextTab !== this.win.gBrowser?.selectedTab) {
            this.spatial.splitWithTab(contextTab, "auto");
          } else {
            this.spatial.addTabToSplitOrCreate();
          }
        },
        "resource://mozaika/src/browser/themes/shared/icons/split-view.svg"
      );

      const addSplitItem = this.createMenuItem(
        "mozaika-tabctx-add-split",
        "Add Tab to Split View…",
        () => {
          this.spatial.openSplitViewPicker({ toggleIfAlreadyOpen: false });
        },
        "resource://mozaika/src/browser/themes/shared/icons/split-view.svg"
      );
      addSplitItem.hidden = true;

      const peekItem = this.createMenuItem(
        "mozaika-tabctx-peek",
        "Peek Tab in Floating Preview (Alt+P)",
        () => {
          const contextTab =
            this.win.TabContextMenu?.contextTab || this.win.gBrowser?.selectedTab;
          const url = contextTab?.linkedBrowser?.currentURI?.spec;
          this.win.gMozaikaPinPeek?.openPeek(url);
        },
        "resource://mozaika/src/browser/themes/shared/icons/glance.svg"
      );

      const pinLockItem = this.createMenuItem(
        "mozaika-tabctx-lock",
        "Lock Pinned Tab Home URL",
        () => {
          this.win.gMozaikaPinPeek?.lockCurrentTabUrl();
        },
        "resource://mozaika/src/browser/themes/shared/icons/lock-home.svg"
      );

      const pinEssentialItem = this.createMenuItem(
        "mozaika-tabctx-essential",
        "Pin as Essential App",
        () => {
          const contextTab =
            this.win.TabContextMenu?.contextTab || this.win.gBrowser?.selectedTab;
          const essentials = this.win.gMozaikaEssentials || this.win.gMozaikaPinPeek;
          if (!essentials || !contextTab) return;
          const existing = essentials.findAppForTab?.(contextTab);
          if (existing) {
            essentials.unpinEssentialApp(existing.id);
          } else {
            essentials.pinTabToEssentials(contextTab);
          }
        },
        "resource://mozaika/src/browser/themes/shared/icons/essential-pin.svg"
      );

      const sep = this.createMenuSeparator("mozaika-tabctx-sep");

      if (typeof tabMenu.prepend === "function") {
        tabMenu.prepend(sep);
        tabMenu.prepend(pinLockItem);
        tabMenu.prepend(pinEssentialItem);
        tabMenu.prepend(peekItem);
        tabMenu.prepend(addSplitItem);
        tabMenu.prepend(splitItem);
      } else {
        tabMenu.appendChild(splitItem);
        tabMenu.appendChild(addSplitItem);
        tabMenu.appendChild(peekItem);
        tabMenu.appendChild(pinEssentialItem);
        tabMenu.appendChild(pinLockItem);
        tabMenu.appendChild(sep);
      }
    }

    tabMenu.removeEventListener("popupshowing", this._boundTabMenuShowing);
    tabMenu.addEventListener("popupshowing", this._boundTabMenuShowing);

    const ctxSep = this.doc.getElementById("context_separateSplitView");
    if (ctxSep && !ctxSep._mozaikaHooked) {
      ctxSep._mozaikaHooked = true;
      ctxSep.addEventListener(
        "command",
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.spatial.unsplitCurrentSession();
        },
        true
      );
    }

    const ctxMoveSplit = this.doc.getElementById("context_moveTabToSplitView");
    if (ctxMoveSplit && !ctxMoveSplit._mozaikaHooked) {
      ctxMoveSplit._mozaikaHooked = true;
      ctxMoveSplit.addEventListener(
        "command",
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          const contextTab =
            this.win.TabContextMenu?.contextTab || this.win.gBrowser?.selectedTab;
          if (contextTab && contextTab !== this.win.gBrowser?.selectedTab) {
            this.spatial.splitWithTab(contextTab, "auto");
          } else {
            this.spatial.openSplitViewPicker({ anchorTab: contextTab, toggleIfAlreadyOpen: false });
          }
        },
        true
      );
    }

    const ctxRevSplit = this.doc.getElementById("context_reverseSplitView");
    if (ctxRevSplit && !ctxRevSplit._mozaikaHooked) {
      ctxRevSplit._mozaikaHooked = true;
      ctxRevSplit.addEventListener(
        "command",
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.spatial.reverseCurrentSplitSession();
        },
        true
      );
    }

    if (this.win.TabContextMenu && !this.win.TabContextMenu._mozaikaUnsplitHooked) {
      this.win.TabContextMenu._mozaikaUnsplitHooked = true;
      this.win.TabContextMenu.unsplitTabs = () => {
        this.spatial.unsplitCurrentSession();
      };
      this.win.TabContextMenu.moveTabsToSplitView = () => {
        const contextTab =
          this.win.TabContextMenu?.contextTab || this.win.gBrowser?.selectedTab;
        if (contextTab && contextTab !== this.win.gBrowser?.selectedTab) {
          this.spatial.splitWithTab(contextTab, "auto");
        } else {
          this.spatial.openSplitViewPicker({ anchorTab: contextTab, toggleIfAlreadyOpen: false });
        }
      };
      this.win.TabContextMenu.reverseSplitView = () => {
        this.spatial.reverseCurrentSplitSession();
      };
    }
  }

  onTabContextMenuShowing() {
    if (this.enabled) {
      for (const id of this.BLOAT_TAB_MENU_IDS) {
        const el = this.doc.getElementById(id);
        if (el) {
          el.hidden = true;
          el.setAttribute("hidden", "true");
        }
      }
    }

    for (const stockId of [
      "context_moveTabToSplitView",
      "context_separateSplitView",
      "context_reverseSplitView",
    ]) {
      const el = this.doc.getElementById(stockId);
      if (el) {
        el.hidden = true;
        el.setAttribute("hidden", "true");
      }
    }

    const contextTab =
      this.win.TabContextMenu?.contextTab || this.win.gBrowser?.selectedTab;
    const session = this.spatial.getActiveSession();
    const inSplit = Boolean(
      session &&
        contextTab &&
        (session.tabs.includes(contextTab) ||
          (contextTab._mozaikaMirrorTab &&
            session.tabs.includes(contextTab._mozaikaMirrorTab)) ||
          (contextTab._mozaikaPinnedTab &&
            session.tabs.includes(contextTab._mozaikaPinnedTab)))
    );
    const splitItem = this.doc.getElementById("mozaika-tabctx-split");
    if (splitItem) {
      splitItem.setAttribute(
        "label",
        inSplit ? "Exit Split View (Alt+U)" : "Split with Active Tab (Alt+V)"
      );
    }

    const addSplitItem = this.doc.getElementById("mozaika-tabctx-add-split");
    if (addSplitItem) {
      addSplitItem.hidden = !inSplit;
      if (inSplit) {
        addSplitItem.removeAttribute("hidden");
      } else {
        addSplitItem.setAttribute("hidden", "true");
      }
    }

    const essentialItem = this.doc.getElementById("mozaika-tabctx-essential");
    if (essentialItem) {
      const essentials = this.win.gMozaikaEssentials || this.win.gMozaikaPinPeek;
      const app = essentials?.findAppForTab?.(contextTab);
      essentialItem.setAttribute(
        "label",
        app ? `Unpin "${app.title}" from Essentials` : "Pin as Essential App"
      );
    }
  }

  getContextLinkUrl() {
    const ctx = this.win?.gContextMenu;
    if (!ctx || ctx.onLink === false) return "";
    const raw = typeof ctx.linkURL === "string" ? ctx.linkURL.trim() : "";
    if (!raw || raw === "#") return "";
    const lower = raw.toLowerCase();
    if (
      lower.startsWith("javascript:") ||
      lower.startsWith("mailto:") ||
      lower.startsWith("tel:")
    ) {
      return "";
    }
    return raw;
  }

  resolveCommandLinkUrl() {
    if (this.win?.gContextMenu) {
      return this.getContextLinkUrl();
    }
    return this._lastContextLinkUrl || "";
  }

  setupNativeContentContextMenu() {
    const contentMenu = this.doc.getElementById("contentAreaContextMenu");
    if (!contentMenu) return;

    if (!this.doc.getElementById("mozaika-contentctx-split-link")) {
      const splitLinkItem = this.createMenuItem(
        "mozaika-contentctx-split-link",
        "Open Link in Split View",
        () => {
          const url = this.resolveCommandLinkUrl();
          if (url) {
            this.openLinkInSplitView(url, "auto");
          }
        },
        "resource://mozaika/src/browser/themes/shared/icons/split-view.svg"
      );

      const peekLinkItem = this.createMenuItem(
        "mozaika-contentctx-peek-link",
        "Glance Link in Floating Preview (Alt+Click)",
        () => {
          const url = this.resolveCommandLinkUrl();
          if (url) {
            this.win.gMozaikaPinPeek?.openPeek(url);
          }
        },
        "resource://mozaika/src/browser/themes/shared/icons/glance.svg"
      );

      const sep = this.createMenuSeparator("mozaika-contentctx-sep");

      for (const el of [splitLinkItem, peekLinkItem, sep]) {
        el.hidden = true;
        el.setAttribute("hidden", "true");
      }

      if (typeof contentMenu.prepend === "function") {
        contentMenu.prepend(sep);
        contentMenu.prepend(peekLinkItem);
        contentMenu.prepend(splitLinkItem);
      } else {
        contentMenu.appendChild(splitLinkItem);
        contentMenu.appendChild(peekLinkItem);
        contentMenu.appendChild(sep);
      }
    }

    contentMenu.removeEventListener("popupshowing", this._boundContentMenuShowing);
    contentMenu.addEventListener("popupshowing", this._boundContentMenuShowing);
  }

  onContentContextMenuShowing(event) {
    if (event?.target && event.target.id && event.target.id !== "contentAreaContextMenu") {
      return;
    }

    if (this.enabled) {
      for (const id of this.BLOAT_CONTENT_MENU_IDS) {
        const el = this.doc.getElementById(id);
        if (el) {
          el.hidden = true;
          el.setAttribute("hidden", "true");
        }
      }
    }

    const stockOpenSplit = this.doc.getElementById("context-openlinkinsplitview");
    if (stockOpenSplit) {
      stockOpenSplit.hidden = true;
      stockOpenSplit.setAttribute("hidden", "true");
    }

    const linkUrl = this.getContextLinkUrl();
    this._lastContextLinkUrl = linkUrl;
    const hasLink = Boolean(linkUrl);

    const setLinkItemVisibility = (el, visible) => {
      if (!el) return;
      el.hidden = !visible;
      if (visible) {
        el.removeAttribute("hidden");
      } else {
        el.setAttribute("hidden", "true");
      }
    };

    const splitLinkItem = this.doc.getElementById("mozaika-contentctx-split-link");
    setLinkItemVisibility(splitLinkItem, hasLink);
    if (splitLinkItem && hasLink) {
      splitLinkItem.setAttribute("label", "Open Link in Split View");
    }

    const peekLinkItem = this.doc.getElementById("mozaika-contentctx-peek-link");
    setLinkItemVisibility(peekLinkItem, hasLink);
    if (peekLinkItem && hasLink) {
      peekLinkItem.setAttribute("label", "Glance Link in Floating Preview (Alt+Click)");
    }

    const sep = this.doc.getElementById("mozaika-contentctx-sep");
    setLinkItemVisibility(sep, hasLink);
  }

  openLinkInSplitView(url, zone = "auto") {
    if (!url || !this.win.gBrowser) return null;
    if (this.spatial && typeof this.spatial.openLinkInSplitView === "function") {
      return this.spatial.openLinkInSplitView(url, zone);
    }
    const baseTab = this.win.gBrowser.selectedTab;
    let newTab = null;
    try {
      if (typeof this.win.gBrowser.addTrustedTab === "function") {
        newTab = this.win.gBrowser.addTrustedTab(url);
      } else if (typeof this.win.gBrowser.addTab === "function") {
        newTab = this.win.gBrowser.addTab(url);
      }
    } catch (_) {}

    if (newTab && baseTab && newTab !== baseTab) {
      this.spatial._preDragActiveTab = baseTab;
      this.spatial._previousActiveTab = baseTab;
      this.spatial.splitWithTab(newTab, zone);
    }
    return newTab;
  }

  debloatAboutPreferences() {
    try {
      const selectedTab = this.win.gBrowser?.selectedTab;
      if (selectedTab && this.spatial?.isLazyTab?.(selectedTab)) return;
      const curBrowser = this.win.gBrowser?.selectedBrowser;
      const spec = curBrowser?.currentURI?.spec || "";
      if (!spec.startsWith("about:preferences")) return;

      const prefDoc = curBrowser?.contentDocument;
      if (!prefDoc) return;

      const bloatIds = [
        "category-more-from-mozilla",
        "moreFromMozillaCategory",
        "dataCollectionGroup",
        "firefoxSuggestGroup",
        "cfrRecommendations",
      ];
      for (const id of bloatIds) {
        const el = prefDoc.getElementById(id);
        if (el) {
          el.hidden = true;
          el.style.display = "none";
        }
      }
    } catch (_) {}
  }
}
