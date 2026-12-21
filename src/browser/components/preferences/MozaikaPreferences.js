// =============================================================================
// Mozaika Browser — Native `about:preferences#mozaika` & `about:mozaika` Pane
// =============================================================================
// Promotes Mozaika's configuration into a first-class native category inside
// Firefox Settings (`about:preferences#mozaika` / `about:mozaika`):
//   1. Injects `#category-mozaika` into `#categories` in `about:preferences`
//   2. Registers `paneMozaika` with Firefox's `gCategoryInits` / `gotoPref`
//   3. Renders live controls for Compact Chrome, 2D Split View,
//      Native Firefox De-Bloat, and Keyboard Shortcuts inside `#mainPrefPane`
//   4. Bi-directionally syncs with `gMozaikaSpatial` and `gMozaikaDebloat`
// =============================================================================

(function () {
  "use strict";

  const win = typeof window !== "undefined" ? window : globalThis;

  const MOZAIKA_CATEGORY_SVG_DARK =
    "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 16 16' fill='%23ffffff'><path d='M2.5 2A1.5 1.5 0 0 0 1 3.5v9A1.5 1.5 0 0 0 2.5 14h11a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 13.5 2h-11zm0 1.2h4.9v9.6H2.5a.3.3 0 0 1-.3-.3v-9a.3.3 0 0 1 .3-.3zm6.1 0h4.9a.3.3 0 0 1 .3.3v4.2H8.6V3.2zm0 5.4h5.2v4.2a.3.3 0 0 1-.3.3H8.6V8.6z'/></svg>";

  const MOZAIKA_CATEGORY_SVG_LIGHT =
    "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 16 16' fill='%231b1b21'><path d='M2.5 2A1.5 1.5 0 0 0 1 3.5v9A1.5 1.5 0 0 0 2.5 14h11a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 13.5 2h-11zm0 1.2h4.9v9.6H2.5a.3.3 0 0 1-.3-.3v-9a.3.3 0 0 1 .3-.3zm6.1 0h4.9a.3.3 0 0 1 .3.3v4.2H8.6V3.2zm0 5.4h5.2v4.2a.3.3 0 0 1-.3.3H8.6V8.6z'/></svg>";

  const MOZAIKA_CATEGORY_SVG = MOZAIKA_CATEGORY_SVG_DARK;

  const MOZAIKA_LOGO_URI = "resource://mozaika/branding/mozaika-64.png";

  // Canonical list of all 30 Material Design 3 tokens with Dark / Light defaults (#818cf8 tonalSpot)
  const M3_TOKEN_SPECS = [
    ["primary", "--md-sys-color-primary", "#bdc2ff", "#545a92"],
    ["onPrimary", "--md-sys-color-on-primary", "#262b61", "#ffffff"],
    ["primaryContainer", "--md-sys-color-primary-container", "#3c4279", "#e0e0ff"],
    ["onPrimaryContainer", "--md-sys-color-on-primary-container", "#e0e0ff", "#3c4279"],
    ["secondary", "--md-sys-color-secondary", "#c4c4dd", "#5c5d72"],
    ["onSecondary", "--md-sys-color-on-secondary", "#2d2f42", "#ffffff"],
    ["secondaryContainer", "--md-sys-color-secondary-container", "#444559", "#e1e0f9"],
    ["onSecondaryContainer", "--md-sys-color-on-secondary-container", "#e1e0f9", "#444559"],
    ["tertiary", "--md-sys-color-tertiary", "#e7b9d6", "#78536b"],
    ["onTertiary", "--md-sys-color-on-tertiary", "#45263c", "#ffffff"],
    ["tertiaryContainer", "--md-sys-color-tertiary-container", "#5e3c53", "#ffd7ef"],
    ["onTertiaryContainer", "--md-sys-color-on-tertiary-container", "#ffd7ef", "#5e3c53"],
    ["surfaceContainerLowest", "--md-sys-color-surface-container-lowest", "#0d0e13", "#ffffff"],
    ["surface", "--md-sys-color-surface", "#131318", "#fbf8ff"],
    ["surfaceDim", "--md-sys-color-surface-dim", "#131318", "#dbd9e0"],
    ["surfaceContainerLow", "--md-sys-color-surface-container-low", "#1b1b21", "#f5f2fa"],
    ["surfaceContainer", "--md-sys-color-surface-container", "#1f1f25", "#efedf4"],
    ["surfaceContainerHigh", "--md-sys-color-surface-container-high", "#29292f", "#eae7ef"],
    ["surfaceContainerHighest", "--md-sys-color-surface-container-highest", "#34343a", "#e4e1e9"],
    ["surfaceBright", "--md-sys-color-surface-bright", "#39393f", "#fbf8ff"],
    ["surfaceVariant", "--md-sys-color-surface-variant", "#46464f", "#e3e1ec"],
    ["onSurface", "--md-sys-color-on-surface", "#e4e1e9", "#1b1b21"],
    ["onSurfaceVariant", "--md-sys-color-on-surface-variant", "#c7c5d0", "#46464f"],
    ["outline", "--md-sys-color-outline", "#91909a", "#777680"],
    ["outlineVariant", "--md-sys-color-outline-variant", "#46464f", "#c7c5d0"],
    ["inverseSurface", "--md-sys-color-inverse-surface", "#e4e1e9", "#303036"],
    ["inverseOnSurface", "--md-sys-color-inverse-on-surface", "#303036", "#f2eff7"],
    ["inversePrimary", "--md-sys-color-inverse-primary", "#545a92", "#bdc2ff"],
    ["shadow", "--md-sys-color-shadow", "#000000", "#000000"],
    ["scrim", "--md-sys-color-scrim", "#000000", "#000000"],
  ];

  if (win.gMozaikaPreferences && typeof win.gMozaikaPreferences.destroy === "function") {
    try {
      win.gMozaikaPreferences.destroy();
    } catch (e) {
      console.warn("[Mozaika Preferences] Cleanup warning:", e);
    }
  }

  class MozaikaPreferencesManager {
    constructor(targetWin) {
      this.win = targetWin;
      this.doc = targetWin.document;
      this.activeSubpage = "overview";
      this._pendingScrollSectionId = null;
      this._destroyed = false;
      this._activeControllers = new Set();
      this._activeObservers = new Set();

      this._boundCheckTabs = this.checkAllPreferenceTabs.bind(this);
      this._boundDocLoad = this.onContentEvent.bind(this);
      this._injectedDocs = new WeakSet();

      this.init();
    }

    getSpatial() {
      return this.win?.gMozaikaSpatial || null;
    }

    getTheme() {
      return this.win?.gMozaikaTheme || this.win?.gMozaikaSpatial?.theme || null;
    }

    /**
     * Resolve blur enabled state without defaulting undefined values to true.
     * Prefers explicit boolean on active theme manager, then persisted user pref.
     */
    isBlurEnabled(theme = this.getTheme()) {
      if (theme && typeof theme.blurEnabled === "boolean") {
        return theme.blurEnabled;
      }
      return this.getPrefBool("mozaika.theme.blur", true);
    }

    getDebloat() {
      return this.win?.gMozaikaDebloat || this.win?.gMozaikaSpatial?.debloat || null;
    }

    getContextMenuManager() {
      return this.win?.gMozaikaContextMenu || this.win?.gMozaikaSpatial?.contextMenu || null;
    }

    getEssentials() {
      return this.win?.gMozaikaEssentials || this.win?.gMozaikaPinPeek || null;
    }

    createListenerOptions(target, key) {
      try {
        if (target?.[key] && typeof target[key].abort === "function") {
          target[key].abort();
        }
        if (typeof AbortController === "function") {
          const ctrl = new AbortController();
          if (target) {
            target[key] = ctrl;
          }
          this._activeControllers.add(ctrl);
          return { signal: ctrl.signal };
        }
      } catch (_) {}
      return undefined;
    }

    init() {
      this.win.addEventListener("DOMContentLoaded", this._boundDocLoad, true);
      this.win.addEventListener("pageshow", this._boundDocLoad, true);
      this.win.addEventListener("hashchange", this._boundDocLoad, true);
      this.win.gBrowser?.tabContainer?.addEventListener("TabSelect", this._boundCheckTabs);

      this._homePrefObserver = {
        observe: () => {
          if (!this._destroyed) {
            this.syncHomeToOpenPreferences();
          }
        },
      };
      try {
        if (typeof Services !== "undefined" && typeof Services.prefs?.addObserver === "function") {
          Services.prefs.addObserver("mozaika.home.", this._homePrefObserver);
          Services.prefs.addObserver("mozaika.taskbar.", this._homePrefObserver);
        }
      } catch (_) {}

      // Initial check on any already-open about:preferences tabs
      this.checkAllPreferenceTabs();
    }

    destroy() {
      this._destroyed = true;
      for (const ctrl of this._activeControllers) {
        try {
          ctrl.abort();
        } catch (_) {}
      }
      this._activeControllers.clear();
      for (const obs of this._activeObservers) {
        try {
          obs.disconnect();
        } catch (_) {}
      }
      this._activeObservers.clear();
      try {
        if (
          this._homePrefObserver &&
          typeof Services !== "undefined" &&
          typeof Services.prefs?.removeObserver === "function"
        ) {
          Services.prefs.removeObserver("mozaika.home.", this._homePrefObserver);
          Services.prefs.removeObserver("mozaika.taskbar.", this._homePrefObserver);
        }
      } catch (_) {}
      this._homePrefObserver = null;
      this.win.removeEventListener("DOMContentLoaded", this._boundDocLoad, true);
      this.win.removeEventListener("pageshow", this._boundDocLoad, true);
      this.win.removeEventListener("hashchange", this._boundDocLoad, true);
      this.win.gBrowser?.tabContainer?.removeEventListener("TabSelect", this._boundCheckTabs);
    }

    getPrefBool(name, fallback = false) {
      const spatial = this.getSpatial();
      if (spatial && typeof spatial.getPrefBool === "function") {
        return spatial.getPrefBool(name, fallback);
      }
      if (typeof Services !== "undefined" && typeof Services.prefs?.getBoolPref === "function") {
        try {
          return Services.prefs.getBoolPref(name, fallback);
        } catch (_) {}
      }
      return fallback;
    }

    setPrefBool(name, value) {
      const val = Boolean(value);
      const spatial = this.getSpatial();
      if (spatial && typeof spatial.setPrefBool === "function") {
        spatial.setPrefBool(name, val);
      } else if (typeof Services !== "undefined" && typeof Services.prefs?.setBoolPref === "function") {
        try {
          Services.prefs.setBoolPref(name, val);
        } catch (_) {}
      }
    }

    getPrefString(name, fallback = "") {
      const spatial = this.getSpatial();
      if (spatial && typeof spatial.getPrefString === "function") {
        return spatial.getPrefString(name, fallback);
      }
      if (typeof Services !== "undefined" && typeof Services.prefs?.getStringPref === "function") {
        try {
          return Services.prefs.getStringPref(name, fallback);
        } catch (_) {}
      }
      return fallback;
    }

    setPrefString(name, value) {
      const val = String(value ?? "");
      const spatial = this.getSpatial();
      if (spatial && typeof spatial.setPrefString === "function") {
        spatial.setPrefString(name, val);
      } else if (typeof Services !== "undefined" && typeof Services.prefs?.setStringPref === "function") {
        try {
          Services.prefs.setStringPref(name, val);
        } catch (_) {}
      }
    }

    getPrefInt(name, fallback = 0) {
      const spatial = this.getSpatial();
      if (spatial && typeof spatial.getPrefInt === "function") {
        return spatial.getPrefInt(name, fallback);
      }
      if (typeof Services !== "undefined" && typeof Services.prefs?.getIntPref === "function") {
        try {
          return Services.prefs.getIntPref(name, fallback);
        } catch (_) {}
      }
      return fallback;
    }

    setPrefInt(name, value) {
      const val = Math.round(Number(value));
      if (!Number.isFinite(val)) return;
      const spatial = this.getSpatial();
      if (spatial && typeof spatial.setPrefInt === "function") {
        spatial.setPrefInt(name, val);
      } else if (typeof Services !== "undefined" && typeof Services.prefs?.setIntPref === "function") {
        try {
          Services.prefs.setIntPref(name, val);
        } catch (_) {}
      }
    }

    syncHomeToOpenPreferences() {
      if (this._destroyed || !this.win.gBrowser?.tabs) return;
      for (const tab of this.win.gBrowser.tabs) {
        if (this.isLazyTab(tab)) continue;
        const spec = tab.linkedBrowser?.currentURI?.spec || "";
        if (this.isPreferencesUrl(spec)) {
          const prefDoc = tab.linkedBrowser?.contentDocument;
          if (prefDoc) {
            this.syncHomeControls(prefDoc);
          }
        }
      }
    }

    onContentEvent(event) {
      const targetDoc = event?.target?.ownerDocument || event?.target;
      if (targetDoc && targetDoc.location) {
        const href = String(targetDoc.location.href || "");
        if (this.isPreferencesUrl(href)) {
          this.injectIntoPreferencesDocument(targetDoc, targetDoc.defaultView);
          return;
        }
        if (this.isAddonsUrl(href)) {
          this.applyThemeToAddonsDocument(targetDoc);
          return;
        }
        if (this.isSidebarPanelUrl(href)) {
          this.syncThemeToSidebarDocument(targetDoc);
          return;
        }
        if (this.isSystemAboutUrl(href)) {
          this.applyThemeToSystemAboutDocument(targetDoc);
          return;
        }
        if (this.isChromeDialogUrl(href)) {
          this.applyThemeToChromeDialogDocument(targetDoc);
          return;
        }
        if (this.isNewTabUrl(href)) {
          this.injectIntoNewTabDocument(targetDoc, targetDoc.defaultView);
          return;
        }
      }
      this.checkAllPreferenceTabs();
    }

    isPreferencesUrl(url) {
      const u = String(url || "").toLowerCase();
      return (
        u.startsWith("about:preferences") ||
        u.startsWith("about:mozaika") ||
        u.includes("chrome://browser/content/preferences/preferences.xhtml")
      );
    }

    isAddonsUrl(url) {
      const u = String(url || "").toLowerCase();
      return (
        u.startsWith("about:addons") ||
        u.includes("chrome://mozapps/content/extensions/aboutaddons.html")
      );
    }

    syncActiveSidebarTheme() {
      const sbDoc = this.win.document?.getElementById?.("sidebar")?.contentDocument;
      if (!sbDoc) return;
      const href = String(sbDoc.location?.href || "");
      if (this.isSidebarPanelUrl(href)) {
        this.syncThemeToSidebarDocument(sbDoc);
      } else if (
        this.win.gMozaikaSpatial?.isCustomizeSidebarOpen?.() ||
        href.toLowerCase().includes("sidebar-customize")
      ) {
        this.win.gMozaikaSpatial?.styleCustomizeSidebarDocument?.();
        this.win.gMozaikaSpatial?.refreshCustomizeSidebarControls?.();
      }
    }

    isSidebarPanelUrl(url) {
      const u = String(url || "").toLowerCase();
      return (
        u.includes("chrome://browser/content/sidebar/sidebar-history") ||
        u.includes("chrome://browser/content/places/historysidebar") ||
        u.includes("chrome://browser/content/places/bookmarkssidebar") ||
        u.includes("chrome://browser/content/sidebar/sidebar-bookmarks")
      );
    }

    isSystemAboutUrl(url) {
      const u = String(url || "").toLowerCase();
      return (
        u.startsWith("about:downloads") ||
        u.includes("chrome://browser/content/downloads/contentareadownloadsview") ||
        u.startsWith("about:config") ||
        u.startsWith("about:support") ||
        u.startsWith("about:processes") ||
        u.startsWith("about:performance") ||
        u.startsWith("about:profiles") ||
        u.startsWith("about:about") ||
        u.startsWith("about:memory") ||
        u.startsWith("about:networking") ||
        u.startsWith("about:cache") ||
        u.startsWith("about:sessionrestore") ||
        u.startsWith("about:welcomeback")
      );
    }

    isChromeDialogUrl(url) {
      const u = String(url || "").toLowerCase();
      return (
        u.startsWith("chrome://global/content/commondialog.xhtml") ||
        u.startsWith("chrome://global/content/selectdialog.xhtml") ||
        u.startsWith("chrome://browser/content/places/bookmarkproperties") ||
        u.startsWith("chrome://browser/content/sanitize")
      );
    }

    isNewTabUrl(url) {
      const u = String(url || "").toLowerCase();
      return u.startsWith("about:newtab") || u.startsWith("about:home");
    }

    isLazyTab(tab) {
      if (!tab) return true;
      if (tab.linkedPanel === null) return true;
      return Boolean(
        tab.hasAttribute?.("discarded") ||
          tab.getAttribute?.("discarded") === "true" ||
          tab.hasAttribute?.("pending") ||
          tab.getAttribute?.("pending") === "true"
      );
    }

    checkAllPreferenceTabs() {
      if (!this.win.gBrowser?.tabs) return;
      for (const tab of this.win.gBrowser.tabs) {
        if (this.isLazyTab(tab)) continue;
        const browser = tab.linkedBrowser;
        const spec = browser?.currentURI?.spec || "";
        if (this.isPreferencesUrl(spec)) {
          const prefDoc = browser?.contentDocument;
          const prefWin = browser?.contentWindow || prefDoc?.defaultView;
          if (prefDoc) {
            this.injectIntoPreferencesDocument(prefDoc, prefWin, spec);
          }
        } else if (this.isAddonsUrl(spec)) {
          const addonsDoc = browser?.contentDocument;
          if (addonsDoc) {
            this.applyThemeToAddonsDocument(addonsDoc);
          }
        } else if (this.isSystemAboutUrl(spec)) {
          const sysDoc = browser?.contentDocument;
          if (sysDoc) {
            this.applyThemeToSystemAboutDocument(sysDoc);
          }
        } else if (this.isNewTabUrl(spec)) {
          const newtabDoc = browser?.contentDocument;
          const newtabWin = browser?.contentWindow || newtabDoc?.defaultView;
          if (newtabDoc) {
            this.injectIntoNewTabDocument(newtabDoc, newtabWin);
          }
        }
      }
      this.syncActiveSidebarTheme();
    }

    bindNewTabThemeSection(section) {
      if (!section || this._destroyed) return;
      section._mozaikaBoundManager = this;
      const listenerOpts = this.createListenerOptions(section, "_mozaikaNtCtrl");

      let currentVariant = "tonalSpot";
      let currentAppearance = "system";
      let currentBlur = true;
      let currentBlurIntensity = "balanced";
      try {
        if (typeof Services !== "undefined" && Services.prefs) {
          currentVariant = Services.prefs.getStringPref("mozaika.theme.variant", "tonalSpot");
          currentAppearance = Services.prefs.getStringPref("mozaika.theme.appearance", "system");
          currentBlur = Services.prefs.getBoolPref("mozaika.theme.blur", true);
          currentBlurIntensity = Services.prefs.getStringPref("mozaika.theme.blurIntensity", "balanced");
        }
      } catch (_) {}

      const appChips = section.querySelectorAll(".mozaika-app-chip[data-appmode]");
      appChips.forEach((chip) => {
        chip.classList.toggle("active", chip.getAttribute("data-appmode") === currentAppearance);
        chip.addEventListener("click", (e) => {
          if (this._destroyed) return;
          e.preventDefault();
          e.stopPropagation();
          const mode = chip.getAttribute("data-appmode");
          if (mode) {
            appChips.forEach((c) => c.classList.remove("active"));
            chip.classList.add("active");
            const activeTheme = this.getTheme();
            if (activeTheme) {
              activeTheme.setAppearanceMode(mode);
            } else if (typeof Services !== "undefined" && Services.prefs) {
              Services.prefs.setStringPref("mozaika.theme.appearance", mode);
            }
          }
        }, listenerOpts);
      });

      const blurToggleBtn = section.querySelector("#mozaika-newtab-blur-toggle");
      if (blurToggleBtn) {
        blurToggleBtn.classList.toggle("active", Boolean(currentBlur));
        blurToggleBtn.textContent = currentBlur ? "On" : "Off";
        blurToggleBtn.addEventListener("click", (e) => {
          if (this._destroyed) return;
          e.preventDefault();
          e.stopPropagation();
          const nextState = !blurToggleBtn.classList.contains("active");
          blurToggleBtn.classList.toggle("active", nextState);
          blurToggleBtn.textContent = nextState ? "On" : "Off";
          const activeTheme = this.getTheme();
          if (activeTheme?.setBlurEnabled) {
            activeTheme.setBlurEnabled(nextState);
          } else if (typeof Services !== "undefined" && Services.prefs) {
            Services.prefs.setBoolPref("mozaika.theme.blur", nextState);
          }
        }, listenerOpts);
      }

      const blurIntChips = section.querySelectorAll(".mozaika-blur-int-chip");
      blurIntChips.forEach((chip) => {
        chip.classList.toggle("active", chip.getAttribute("data-intensity") === currentBlurIntensity);
        chip.addEventListener("click", (e) => {
          if (this._destroyed) return;
          e.preventDefault();
          e.stopPropagation();
          const intensity = chip.getAttribute("data-intensity");
          if (intensity) {
            const activeTheme = this.getTheme();
            if (!this.isBlurEnabled(activeTheme)) {
              return;
            }
            blurIntChips.forEach((c) => c.classList.remove("active"));
            chip.classList.add("active");
            if (activeTheme) {
              activeTheme.setBlurIntensity?.(intensity);
            } else if (typeof Services !== "undefined" && Services.prefs) {
              Services.prefs.setStringPref("mozaika.theme.blurIntensity", intensity);
            }
          }
        }, listenerOpts);
      });

      const chips = section.querySelectorAll(".mozaika-variant-chip");
      chips.forEach((chip) => {
        chip.classList.toggle("active", chip.getAttribute("data-variant") === currentVariant);
        chip.addEventListener("click", (e) => {
          if (this._destroyed) return;
          e.preventDefault();
          e.stopPropagation();
          const variant = chip.getAttribute("data-variant");
          if (variant) {
            chips.forEach((c) => c.classList.remove("active"));
            chip.classList.add("active");
            const activeTheme = this.getTheme();
            if (activeTheme) {
              activeTheme.setVariant(variant);
            } else if (typeof Services !== "undefined" && Services.prefs) {
              Services.prefs.setStringPref("mozaika.theme.variant", variant);
            }
          }
        }, listenerOpts);
      });
    }

    injectIntoNewTabDocument(doc, win) {
      if (this._destroyed || !doc || !doc.body || this._injectedDocs.has(doc)) return;
      this._injectedDocs.add(doc);

      const checkCustomize = () => {
        if (this._destroyed) return;
        const dialog = doc.querySelector("dialog.customize-menu");
        if (!dialog) return;

        const host = dialog.querySelector(".customize-menu-content .home-section");
        if (!host) return;

        let section = doc.getElementById("mozaika-newtab-theme-section");
        if (!section) {
          section = this.createHTML(doc, "div");
          section.id = "mozaika-newtab-theme-section";
          section.className = "section mozaika-material-you-section";

          const VARIANTS = [
            { id: "tonalSpot", name: "Tonal Spot", desc: "Default Android balance" },
            { id: "vibrant", name: "Vibrant", desc: "Punchy, saturated accents" },
            { id: "expressive", name: "Expressive", desc: "Artistic hue shifts" },
            { id: "neutral", name: "Neutral", desc: "Calm, muted minimalism" },
            { id: "lighter", name: "Lighter", desc: "Soft pastel accents & lighter surfaces" },
          ];

          const chipsHTML = VARIANTS.map(
            (v) => `
              <button type="button" class="mozaika-variant-chip" data-variant="${v.id}" title="${v.desc}">
                <div class="mozaika-chip-dots">
                  <span class="dot dot-primary"></span>
                  <span class="dot dot-secondary"></span>
                  <span class="dot dot-tertiary"></span>
                  <span class="dot dot-surface"></span>
                </div>
                <span class="mozaika-chip-title">${v.name}</span>
              </button>
            `
          ).join("");

          this.setHTML(
            doc,
            section,
            `
            <div class="category-header">
              <h2 class="mozaika-section-title">Material You Theme</h2>
              <span class="mozaika-badge">M3 Adaptive</span>
            </div>
            <p class="mozaika-section-subtitle">
              Your browser chrome dynamically syncs with the wallpaper selected below.
            </p>

            <div class="mozaika-variant-label">Appearance Mode</div>
            <div class="mozaika-appearance-chips" style="display:flex; gap:6px; margin-top:4px; margin-bottom:12px;">
              <button type="button" class="mozaika-app-chip" data-appmode="system">System</button>
              <button type="button" class="mozaika-app-chip" data-appmode="light">Light</button>
              <button type="button" class="mozaika-app-chip" data-appmode="dark">Dark</button>
            </div>

            <div class="mozaika-variant-label" style="display:flex; justify-content:space-between; align-items:center;">
              <span>Android 17 Tonal Blur</span>
              <button type="button" id="mozaika-newtab-blur-toggle" class="mozaika-app-chip" style="flex:0 0 auto; padding:3px 10px;">On</button>
            </div>
            <div class="mozaika-appearance-chips" id="mozaika-newtab-blur-intensity-chips" style="display:flex; gap:6px; margin-top:4px; margin-bottom:12px;">
              <button type="button" class="mozaika-app-chip mozaika-blur-int-chip" data-intensity="subtle">Subtle</button>
              <button type="button" class="mozaika-app-chip mozaika-blur-int-chip" data-intensity="balanced">Balanced</button>
              <button type="button" class="mozaika-app-chip mozaika-blur-int-chip" data-intensity="deep">Deep</button>
            </div>

            <div class="mozaika-variant-label">Dynamic Variant</div>
            <div class="mozaika-variant-chips">
              ${chipsHTML}
            </div>

            <div class="mozaika-palette-preview">
              <div class="mozaika-swatches">
                <div class="mozaika-swatch swatch-primary" title="Primary Accent"></div>
                <div class="mozaika-swatch swatch-secondary" title="Secondary Accent"></div>
                <div class="mozaika-swatch swatch-tertiary" title="Tertiary Accent"></div>
                <div class="mozaika-swatch swatch-surface" title="Surface Container"></div>
              </div>
              <span class="mozaika-sync-label">✓ Synced with Wallpaper</span>
            </div>
          `
          );

          const appearanceSection = host.querySelector(".appearance-section");
          if (appearanceSection && appearanceSection.nextSibling) {
            host.insertBefore(section, appearanceSection.nextSibling);
          } else if (appearanceSection) {
            host.appendChild(section);
          } else {
            host.prepend(section);
          }
        }

        if (section._mozaikaBoundManager !== this) {
          this.bindNewTabThemeSection(section);
        }

        const wallpaperSection = host.querySelector(".wallpapers-section");
        if (wallpaperSection && wallpaperSection._mozaikaBoundManager !== this) {
          wallpaperSection._mozaikaBoundManager = this;
          wallpaperSection.setAttribute("mozaika-observed", "true");
          const wpObsOpts = this.createListenerOptions(wallpaperSection, "_mozaikaWpObsCtrl");
          wallpaperSection.addEventListener(
            "click",
            () => {
              if (this._destroyed) return;
              setTimeout(() => {
                if (this._destroyed) return;
                this.getTheme()?.syncWithNewTabWallpaper?.();
              }, 150);
            },
            wpObsOpts ? { ...wpObsOpts, capture: true } : true
          );
        }
      };

      const ObsCtor =
        win?.MutationObserver || (typeof MutationObserver === "function" ? MutationObserver : null);
      if (ObsCtor) {
        const obs = new ObsCtor(() => {
          if (this._destroyed) {
            try {
              obs.disconnect();
            } catch (_) {}
            return;
          }
          checkCustomize();
        });
        this._activeObservers.add(obs);
        obs.observe(doc.body, { childList: true, subtree: true });
      }
      checkCustomize();
    }

    _isTabInActiveWorkspace(tab) {
      if (!tab || tab.closing) return false;
      const spatial = this.win?.gMozaikaSpatial;
      if (!spatial?.isWorkspacesEnabled?.()) return true;
      if (typeof spatial.isTabVisibleInActiveWorkspace === "function") {
        return Boolean(spatial.isTabVisibleInActiveWorkspace(tab));
      }
      return tab.getAttribute?.("mozaika-workspace-hidden") !== "true";
    }

    /**
     * Opens `about:preferences#mozaika` in an existing preferences tab in the active
     * workspace or opens a new tab in the active workspace, and immediately activates
     * the Mozaika category pane (and optionally scrolls to `sectionId`).
     */
    openPreferencesPane(sectionId = null) {
      if (sectionId) {
        this._pendingScrollSectionId = sectionId;
      }
      const gBrowser = this.win.gBrowser;
      if (!gBrowser) return null;

      // Only reuse an already-open about:preferences tab that belongs to the ACTIVE workspace
      for (const tab of gBrowser.tabs) {
        if (this.isLazyTab(tab)) continue;
        if (!this._isTabInActiveWorkspace(tab)) continue;
        const spec = tab.linkedBrowser?.currentURI?.spec || "";
        if (this.isPreferencesUrl(spec)) {
          gBrowser.selectedTab = tab;
          const prefDoc = tab.linkedBrowser?.contentDocument;
          const prefWin = tab.linkedBrowser?.contentWindow || prefDoc?.defaultView;
          if (prefDoc) {
            this.injectIntoPreferencesDocument(prefDoc, prefWin, "about:preferences#mozaika");
            this.activateMozaikaPane(prefDoc, prefWin);
          }
          return tab;
        }
      }

      const spatial = this.win?.gMozaikaSpatial;
      const activeWsId = spatial?.isWorkspacesEnabled?.() ? spatial.getActiveWorkspaceId?.() : null;
      const createOpts = {
        inBackground: false,
        ...(activeWsId ? { mozaikaWorkspaceId: activeWsId } : {}),
      };
      const newTab =
        typeof gBrowser.addTrustedTab === "function"
          ? gBrowser.addTrustedTab("about:preferences#mozaika", createOpts)
          : gBrowser.addTab?.("about:preferences#mozaika", createOpts);

      if (newTab) {
        if (activeWsId && typeof spatial?.setTabWorkspaceId === "function") {
          spatial.setTabWorkspaceId(newTab, activeWsId);
          spatial.applyWorkspaceTabVisibility?.(activeWsId);
        }
        gBrowser.selectedTab = newTab;
        const prefDoc = newTab.linkedBrowser?.contentDocument;
        const prefWin = newTab.linkedBrowser?.contentWindow || prefDoc?.defaultView;
        if (prefDoc) {
          this.injectIntoPreferencesDocument(prefDoc, prefWin, "about:preferences#mozaika");
          this.activateMozaikaPane(prefDoc, prefWin);
        }
      }
      return newTab;
    }

    getSubpageForSection(sectionId) {
      if (!sectionId) return "overview";
      const s = String(sectionId).toLowerCase();
      if (s.includes("material-you") || s.includes("blur") || s.includes("theme") || s.includes("palette")) return "theme";
      if (s.includes("home") || s.includes("newtab")) return "home";
      if (s.includes("toolbar") || s.includes("urlbar")) return "toolbar";
      if (s.includes("contextmenu") || s.includes("context-menu") || s.includes("right-click")) return "contextmenu";
      if (s.includes("essentials") || s.includes("pin") || s.includes("dock")) return "essentials";
      if (s.includes("compact") || s.includes("sidebar") || s.includes("glow") || s.includes("unloaded") || s.includes("tabbar")) return "compact";
      if (s.includes("search")) return "search";
      if (s.includes("split")) return "split";
      if (s.includes("perf") || s.includes("scroll") || s.includes("motion") || s.includes("speed")) return "performance";
      if (s.includes("debloat") || s.includes("farbling") || s.includes("privacy")) return "privacy";
      if (s.includes("shortcut")) return "shortcuts";
      return "overview";
    }

    getOpenPreferencesDocument() {
      const gBrowser = this.win.gBrowser;
      if (!gBrowser?.tabs) return null;
      // Prefer currently selected tab if it's about:preferences
      const sel = gBrowser.selectedTab;
      if (sel && !this.isLazyTab(sel)) {
        const selSpec = sel.linkedBrowser?.currentURI?.spec || "";
        if (this.isPreferencesUrl(selSpec) && sel.linkedBrowser?.contentDocument) {
          return sel.linkedBrowser.contentDocument;
        }
      }
      // Next prefer an open about:preferences tab in the active workspace
      let fallbackDoc = null;
      for (const tab of gBrowser.tabs) {
        if (this.isLazyTab(tab)) continue;
        const spec = tab.linkedBrowser?.currentURI?.spec || "";
        if (this.isPreferencesUrl(spec)) {
          const doc = tab.linkedBrowser?.contentDocument;
          if (!doc) continue;
          if (this._isTabInActiveWorkspace(tab)) return doc;
          if (!fallbackDoc) fallbackDoc = doc;
        }
      }
      return fallbackDoc;
    }

    setSubpage(docOrSubpage, maybeSubpageId = null, scrollTargetId = null) {
      let prefDoc = null;
      let subpageId = "overview";
      let scrollTarget = scrollTargetId;

      if (docOrSubpage && typeof docOrSubpage === "object" && typeof docOrSubpage.getElementById === "function") {
        prefDoc = docOrSubpage;
        subpageId = maybeSubpageId || "overview";
      } else {
        subpageId = typeof docOrSubpage === "string" ? docOrSubpage : "overview";
        scrollTarget = typeof maybeSubpageId === "string" ? maybeSubpageId : scrollTargetId;
        prefDoc = this.getOpenPreferencesDocument();
      }

      const validPages = [
        "overview",
        "theme",
        "home",
        "toolbar",
        "contextmenu",
        "essentials",
        "compact",
        "search",
        "split",
        "performance",
        "privacy",
        "shortcuts",
      ];
      const targetPage = validPages.includes(subpageId) ? subpageId : "overview";
      this.activeSubpage = targetPage;

      if (!prefDoc) return targetPage;

      for (const pageId of validPages) {
        const pageEl = prefDoc.getElementById(`mozaika-subpage-${pageId}`);
        if (pageEl) {
          pageEl.style.display = pageId === targetPage ? "flex" : "none";
        }
      }

      if (targetPage === "theme") {
        if (scrollTarget !== "mozaika-pref-active-palette-section") {
          const palSec = prefDoc.getElementById("mozaika-pref-active-palette-section");
          if (palSec) {
            palSec.hidden = true;
            palSec.setAttribute?.("hidden", "true");
            if (palSec.style) palSec.style.display = "none";
          }
          const toggleBtn = prefDoc.getElementById("mozaika-pref-toggle-palette-details");
          if (toggleBtn) toggleBtn.textContent = "Show";
        }
        this.renderActivePaletteContainer(prefDoc);
        this.updateThemePreview(prefDoc, this.getTheme());
      }

      if (targetPage === "contextmenu") {
        this.renderContextMenuEditor(prefDoc);
      }

      if (targetPage === "privacy") {
        const diagBox = prefDoc.getElementById("mozaika-farbling-test-box");
        const toggleDiagBtn = prefDoc.getElementById("mozaika-pref-toggle-farbling-diag");
        if (scrollTarget === "mozaika-farbling-test-box") {
          if (diagBox) {
            diagBox.hidden = false;
            diagBox.removeAttribute?.("hidden");
            if (diagBox.style) diagBox.style.display = "flex";
          }
          if (toggleDiagBtn) toggleDiagBtn.textContent = "Hide";
        } else {
          if (diagBox) {
            diagBox.hidden = true;
            diagBox.setAttribute?.("hidden", "true");
            if (diagBox.style) diagBox.style.display = "none";
          }
          if (toggleDiagBtn) toggleDiagBtn.textContent = "Show";
        }
      }

      if (scrollTarget) {
        if (scrollTarget === "mozaika-pref-active-palette-section") {
          const palSec = prefDoc.getElementById("mozaika-pref-active-palette-section");
          if (palSec) {
            palSec.hidden = false;
            palSec.removeAttribute?.("hidden");
            if (palSec.style) palSec.style.display = "flex";
          }
          const toggleBtn = prefDoc.getElementById("mozaika-pref-toggle-palette-details");
          if (toggleBtn) toggleBtn.textContent = "Hide";
        }
        const targetEl = prefDoc.getElementById(scrollTarget);
        if (targetEl) {
          try {
            targetEl.scrollIntoView?.({ behavior: "smooth", block: "start" });
          } catch (_) {}
        }
      } else {
        try {
          const paneScroller = prefDoc.getElementById?.("mainPrefPane");
          if (paneScroller && typeof paneScroller.scrollTop === "number") {
            paneScroller.scrollTop = 0;
          }
          const scroller =
            prefDoc.querySelector?.(".main-content") ||
            prefDoc.querySelector?.("#preferences-stack > hbox") ||
            prefDoc.scrollingElement ||
            prefDoc.documentElement;
          if (scroller && typeof scroller.scrollTop === "number") {
            scroller.scrollTop = 0;
          }
        } catch (_) {}
      }

      this.updateUniversalBackButton(prefDoc);
      return targetPage;
    }

    createHTML(prefDoc, tag) {
      return typeof prefDoc.createElementNS === "function"
        ? prefDoc.createElementNS("http://www.w3.org/1999/xhtml", tag)
        : prefDoc.createElement(tag);
    }

    setHTML(prefDoc, el, html) {
      // Defensive: tolerate accidental 2-arg calls setHTML(el, html)
      if (arguments.length === 2 && prefDoc && typeof el === "string") {
        html = el;
        el = prefDoc;
      }
      if (!el || typeof el === "string") return;
      if (this.win.MozaikaDOM?.setHTML) {
        this.win.MozaikaDOM.setHTML(el, html);
      } else {
        el.innerHTML = html;
      }
    }

    getThemeTokens(prefDoc = null) {
      const themeMgr = this.win.gMozaikaTheme || this.win.gMozaikaSpatial?.theme;
      const rootEl = this.win.document?.documentElement;
      const prefDocEl = prefDoc?.documentElement;
      const rootStyle = rootEl?.style;
      const computed =
        typeof this.win.getComputedStyle === "function" && rootEl
          ? this.win.getComputedStyle(rootEl)
          : null;

      let isDark;
      if (typeof themeMgr?.isDark === "boolean") {
        isDark = themeMgr.isDark;
      } else {
        const rootDarkAttr = rootEl?.getAttribute?.("mozaika-theme-dark");
        if (rootDarkAttr === "true" || rootDarkAttr === "false") {
          isDark = rootDarkAttr === "true";
        } else {
          isDark =
            (rootEl?.hasAttribute?.("lwt-newtab-brighttext") ?? false) ||
            (this.win.matchMedia?.("(prefers-color-scheme: dark)")?.matches ?? false) ||
            (prefDoc?.defaultView?.matchMedia?.("(prefers-color-scheme: dark)")?.matches ?? false) ||
            (prefDocEl?.getAttribute?.("mozaika-theme-dark") === "true");
        }
      }

      const isFirefoxMode = themeMgr?.mode === "firefox";
      const variant = isFirefoxMode ? "neutral" : (themeMgr?.variant || "tonalSpot");
      const rawSeed = isFirefoxMode ? "#818cf8" : (themeMgr?.getEffectiveSeed?.() || "#818cf8");
      const effectiveSeed = rawSeed === "AccentColor" ? "#818cf8" : rawSeed;

      let scheme = null;
      if (!isFirefoxMode && themeMgr?.activeSchemes && Boolean(themeMgr.isDark) === isDark) {
        scheme = themeMgr.activeSchemes[variant] || themeMgr.activeSchemes.tonalSpot || null;
      }
      if (!scheme) {
        const engine = themeMgr?.getEngine?.() || this.win.MaterialYouEngine || globalThis.MaterialYouEngine;
        const generated = engine?.generateM3Schemes?.(effectiveSeed, isDark)
          || themeMgr?.generateFallbackSchemes?.(effectiveSeed, isDark);
        scheme = generated?.variants?.[variant] || generated?.variants?.tonalSpot || null;
      }

      const tokens = { isDark, scheme: {} };
      const canReadChromeCssVars = !isFirefoxMode && (themeMgr ? Boolean(themeMgr.isDark) === isDark : true);

      for (const [camel, cssVar, darkDef, lightDef] of M3_TOKEN_SPECS) {
        const fromScheme = scheme?.[camel];
        const fromChrome = canReadChromeCssVars
          ? (rootStyle?.getPropertyValue?.(cssVar)?.trim() || computed?.getPropertyValue?.(cssVar)?.trim())
          : "";
        const val = fromScheme || fromChrome || (isDark ? darkDef : lightDef);
        tokens[camel] = val;
        tokens.scheme[camel] = val;
      }

      if (!isFirefoxMode && themeMgr?.accent && Boolean(themeMgr.isDark) === isDark) {
        tokens.primary = themeMgr.accent;
        tokens.scheme.primary = themeMgr.accent;
      }
      return tokens;
    }

    getBrandLogoUri(fallback = MOZAIKA_LOGO_URI) {
      return this.win?.__mozaikaDynamicTabIconUri || fallback;
    }

    applyThemeToPreferencesDocument(prefDoc) {
      if (!prefDoc) return;
      const tokens = this.getThemeTokens(prefDoc);
      const logoUri = this.getBrandLogoUri(MOZAIKA_LOGO_URI);
      prefDoc.documentElement?.setAttribute?.("mozaika-theme-dark", tokens.isDark ? "true" : "false");

      let themeStyle = prefDoc.getElementById("mozaika-in-content-theme");
      if (!themeStyle) {
        themeStyle = this.createHTML(prefDoc, "style");
        themeStyle.id = "mozaika-in-content-theme";
        (prefDoc.head || prefDoc.documentElement).appendChild(themeStyle);
      }

      const m3VarDecls = M3_TOKEN_SPECS
        .map(([camel, cssVar]) => `          ${cssVar}: ${tokens[camel]};`)
        .join("\n");

      themeStyle.textContent = `
        :root {
          color-scheme: ${tokens.isDark ? "dark" : "light"};
          /* All 30 Mozaika M3 Design Tokens */
${m3VarDecls}
          --mozaika-primary-color: ${tokens.primary};
          --mozaika-brand-logo-url: url("${logoUri}");
          --mozaika-hover-bg: color-mix(in srgb, var(--md-sys-color-on-surface) 8%, transparent);
          --mozaika-active-bg: var(--md-sys-color-primary-container);
          --mozaika-text-primary: var(--md-sys-color-on-surface);
          --mozaika-text-muted: var(--md-sys-color-on-surface-variant);
          --mozaika-border-subtle: var(--md-sys-color-outline-variant);

          /* Accent color tokens for Firefox MDS */
          --color-accent-primary: ${tokens.primary} !important;
          --color-accent-primary-hover: color-mix(in srgb, ${tokens.primary} 88%, ${tokens.onPrimary}) !important;
          --color-accent-primary-active: color-mix(in srgb, ${tokens.primary} 76%, ${tokens.onPrimary}) !important;
          --color-accent-primary-selected: ${tokens.primary} !important;
          --text-color-accent-primary-selected: ${tokens.onPrimary} !important;

          /* Firefox In-Content & Modern Mozilla Design System (MDS) Tokens */
          --in-content-page-background: ${tokens.surface} !important;
          --in-content-page-color: ${tokens.onSurface} !important;
          --in-content-box-background: ${tokens.surfaceContainer} !important;
          --in-content-box-border-color: ${tokens.outlineVariant} !important;
          --in-content-deemphasized-text: ${tokens.onSurfaceVariant} !important;
          --in-content-button-background: ${tokens.surfaceContainerHigh} !important;
          --in-content-button-background-hover: ${tokens.secondaryContainer} !important;
          --in-content-button-background-active: ${tokens.primaryContainer} !important;
          --in-content-item-hover: ${tokens.secondaryContainer} !important;
          --in-content-item-hover-text: ${tokens.onSecondaryContainer} !important;
          --in-content-item-selected: ${tokens.primary} !important;
          --in-content-item-selected-text: ${tokens.onPrimary} !important;
          --background-color-canvas: ${tokens.surface} !important;
          --background-color-box: ${tokens.surfaceContainer} !important;
          --background-color-box-info: ${tokens.surfaceContainerHigh} !important;
          --background-color-list-item-hover: color-mix(in srgb, ${tokens.secondaryContainer} 82%, transparent) !important;
          --card-background-color: ${tokens.surfaceContainer} !important;
          --card-border-color: ${tokens.outlineVariant} !important;
          --border-color: ${tokens.outlineVariant} !important;
          --border-color-interactive: ${tokens.outline} !important;
          --border-color-interactive-hover: ${tokens.primary} !important;
          --text-color: ${tokens.onSurface} !important;
          --text-color-deemphasized: ${tokens.onSurfaceVariant} !important;
          --link-color: ${tokens.primary} !important;
          --link-color-hover: var(--color-accent-primary-hover) !important;
          --link-color-active: var(--color-accent-primary-active) !important;
          --input-background-color: ${tokens.surfaceContainerHighest} !important;
          --input-text-color: ${tokens.onSurface} !important;
          --input-border-color: ${tokens.outlineVariant} !important;
          --focus-outline-color: ${tokens.primary} !important;
          --icon-color: ${tokens.onSurface} !important;

          /* Replace Firefox Acorn pink button hovers with Mozaika Secondary Container */
          --button-background-color: ${tokens.surfaceContainerHigh} !important;
          --button-background-color-hover: ${tokens.secondaryContainer} !important;
          --button-background-color-active: ${tokens.primaryContainer} !important;
          --button-background-color-selected: ${tokens.secondaryContainer} !important;
          --button-background-color-ghost: transparent !important;
          --button-background-color-ghost-hover: ${tokens.secondaryContainer} !important;
          --button-background-color-ghost-active: ${tokens.primaryContainer} !important;
          --button-background-color-primary: ${tokens.primary} !important;
          --button-background-color-primary-hover: var(--color-accent-primary-hover) !important;
          --button-background-color-primary-active: var(--color-accent-primary-active) !important;
          --button-text-color: ${tokens.onSurface} !important;
          --button-text-color-hover: ${tokens.onSecondaryContainer} !important;
          --button-text-color-active: ${tokens.onPrimaryContainer} !important;
          --button-text-color-ghost: ${tokens.onSurface} !important;
          --button-text-color-ghost-hover: ${tokens.onSecondaryContainer} !important;
          --button-text-color-ghost-active: ${tokens.onPrimaryContainer} !important;
          --button-text-color-primary: ${tokens.onPrimary} !important;
          --button-text-color-primary-hover: ${tokens.onPrimary} !important;
          --button-text-color-primary-active: ${tokens.onPrimary} !important;
          --button-border-color: ${tokens.outlineVariant} !important;

          /* Page Navigation Sidebar Tokens (Nova / Modern Settings Nav) */
          --page-nav-button-border-radius: 10px !important;
          --page-nav-button-border-radius-focused: 14px !important;
          --page-nav-button-background-color: var(--md-sys-color-surface-container) !important;
          --page-nav-button-background-color-hover: ${tokens.secondaryContainer} !important;
          --page-nav-button-background-color-active: ${tokens.primaryContainer} !important;
          --page-nav-button-background-color-selected: ${tokens.secondaryContainer} !important;
          --page-nav-button-text-color: ${tokens.onSurfaceVariant} !important;
          --page-nav-button-text-color-hover: ${tokens.onSecondaryContainer} !important;
          --page-nav-button-text-color-active: ${tokens.onPrimaryContainer} !important;
          --page-nav-button-text-color-selected: ${tokens.onSecondaryContainer} !important;
          --page-nav-button-indicator-background-color: transparent !important;
          --page-nav-button-indicator-width: 0px !important;
        }

        /* =========================================================================
           Centered Two-Column Viewport Layout (Side Menu + All Settings Pages)
           ========================================================================= */
        html,
        body,
        #preferences-body {
          width: 100% !important;
          height: 100vh !important;
          min-height: 100vh !important;
          margin: 0 !important;
          padding: 0 !important;
          overflow: hidden !important;
          background-color: var(--md-sys-color-surface, ${tokens.surface}) !important;
          color: var(--md-sys-color-on-surface, ${tokens.onSurface}) !important;
        }

        #preferences-stack {
          width: 100% !important;
          height: 100vh !important;
          max-height: 100vh !important;
          min-height: 100vh !important;
          overflow: hidden !important;
        }

        #preferences-stack > #dialogStack,
        #dialogStack {
          position: fixed !important;
          inset: 0 !important;
          width: 100vw !important;
          height: 100vh !important;
          z-index: 9999 !important;
        }

        #preferences-stack > hbox {
          display: flex !important;
          flex-direction: row !important;
          justify-content: center !important;
          align-items: flex-start !important;
          width: 100% !important;
          max-width: none !important;
          height: 100vh !important;
          max-height: 100vh !important;
          overflow: hidden !important;
          margin: 0 !important;
          padding: 0 24px !important;
          gap: 32px !important;
          box-sizing: border-box !important;
        }

        .sticky-container {
          position: static !important;
          width: 100% !important;
          max-width: 760px !important;
          background: transparent !important;
          box-shadow: none !important;
          border: none !important;
          margin: 0 !important;
          padding: 0 !important;
        }
        .sticky-inner-container {
          width: 100% !important;
          max-width: 760px !important;
          background: transparent !important;
          border: none !important;
          box-shadow: none !important;
          margin: 0 !important;
          padding: 0 !important;
        }

        /* Centered Navigation Sidebar — Locked in place (non-scrolling) & NO outer Bento wrapper */
        #categories,
        moz-page-nav#categories {
          flex: 0 0 248px !important;
          width: 248px !important;
          max-width: 248px !important;
          min-width: 220px !important;
          height: 100vh !important;
          max-height: 100vh !important;
          margin: 0 !important;
          padding: 52px 0 28px 0 !important;
          background-color: transparent !important;
          background: transparent !important;
          border: none !important;
          border-radius: 0 !important;
          box-shadow: none !important;
          box-sizing: border-box !important;
          position: relative !important;
          top: 0 !important;
          overflow: hidden !important;
          align-self: flex-start !important;
          display: flex !important;
          flex-direction: column !important;
          gap: 2px !important;
        }

        /* Centered Main Content Column — pinned top search bar + scrollable settings pane */
        .main-content {
          flex: 0 1 780px !important;
          width: 100% !important;
          max-width: 780px !important;
          min-width: 0 !important;
          height: 100vh !important;
          max-height: 100vh !important;
          overflow: hidden !important;
          margin: 0 !important;
          padding: 48px 12px 0 4px !important;
          display: flex !important;
          flex-direction: column !important;
          align-items: stretch !important;
          background-color: transparent !important;
          color: var(--md-sys-color-on-surface, ${tokens.onSurface}) !important;
          box-sizing: border-box !important;
        }

        .pane-container,
        #search-container,
        #mainPrefPane,
        #mainPrefPane > setting-pane,
        #mainPrefPane > setting-pane > section,
        #mozaika-preferences-pane {
          width: 100% !important;
          max-width: 760px !important;
          margin-left: auto !important;
          margin-right: auto !important;
          box-sizing: border-box !important;
          background-color: transparent !important;
          color: var(--md-sys-color-on-surface, ${tokens.onSurface}) !important;
        }

        .pane-container {
          flex: 1 1 0 !important;
          min-height: 0 !important;
          height: 100% !important;
          display: flex !important;
          flex-direction: column !important;
          overflow: hidden !important;
        }

        #search-container {
          position: relative !important;
          top: auto !important;
          z-index: 10 !important;
          flex: 0 0 auto !important;
          display: flex !important;
          flex-direction: row !important;
          flex-wrap: wrap !important;
          align-items: center !important;
          justify-content: flex-start !important;
          padding: 0 8px 12px 2px !important;
          margin: 0 auto 4px auto !important;
          gap: 10px !important;
          background: transparent !important;
          box-shadow: none !important;
        }

        #search-container > nav-notice,
        #search-container > #policies-container-content,
        #search-container > #tls-key-logging-container-content {
          flex: 0 0 100% !important;
          width: 100% !important;
          order: -1 !important;
        }

        html body #search-container > #searchInput,
        html body #search-container > moz-input-search,
        #search-container > #searchInput,
        #search-container > moz-input-search {
          flex: 1 1 0 !important;
          min-width: 0 !important;
          width: auto !important;
          max-width: none !important;
          order: 2 !important;
        }

        #mozaika-pref-universal-back {
          order: 1 !important;
          flex: 0 0 auto !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          width: 34px !important;
          min-width: 34px !important;
          max-width: 34px !important;
          height: 34px !important;
          min-height: 34px !important;
          max-height: 34px !important;
          padding: 0 !important;
          margin: 0 !important;
          border-radius: 9999px !important;
          background-color: var(--md-sys-color-surface-container-high, ${tokens.surfaceContainerHigh}) !important;
          color: var(--md-sys-color-on-surface, ${tokens.onSurface}) !important;
          border: 1px solid var(--md-sys-color-outline-variant, ${tokens.outlineVariant}) !important;
          cursor: pointer !important;
          transition: background-color 140ms ease, opacity 140ms ease, transform 120ms ease !important;
          box-shadow: none !important;
        }

        #mozaika-pref-universal-back:hover:not(:disabled) {
          background-color: var(--md-sys-color-surface-container-highest, ${tokens.surfaceContainerHighest}) !important;
        }

        #mozaika-pref-universal-back:active:not(:disabled) {
          transform: scale(0.95) !important;
        }

        #mozaika-pref-universal-back:disabled {
          opacity: 0.36 !important;
          cursor: default !important;
        }

        #mainPrefPane {
          flex: 1 1 0 !important;
          min-height: 0 !important;
          overflow-y: auto !important;
          overflow-x: hidden !important;
          scrollbar-width: thin !important;
          padding: 4px 8px 72px 2px !important;
          margin-top: 0 !important;
          margin-bottom: 0 !important;
        }
        #policies-container {
          position: static !important;
          background: transparent !important;
          box-shadow: none !important;
        }

        #search-container moz-input-search,
        #search-container #searchInput {
          width: 100% !important;
          max-width: 760px !important;
          flex: 1 1 auto !important;
          margin: 0 !important;
        }

        setting-pane > section {
          display: flex !important;
          flex-direction: column !important;
          gap: 22px !important;
        }

        /* =========================================================================
           Stock Firefox Sections (NO outer Bento box on whole sections or titles)
           Only actual setting controls are segmented Bento tiles
           ========================================================================= */
        setting-group {
          width: 100% !important;
          background: transparent !important;
          border: none !important;
          padding: 0 !important;
          margin: 0 !important;
          box-sizing: border-box !important;
        }
        setting-group[hidden],
        [hidden] {
          display: none !important;
        }

        moz-card,
        security-privacy-card,
        moz-box-group,
        moz-box-item,
        moz-box-button,
        moz-box-link {
          display: block !important;
          width: 100% !important;
          background: transparent !important;
          border: none !important;
          --box-border-color: transparent !important;
          box-shadow: none !important;
          padding: 0 !important;
          margin: 0 !important;
          box-sizing: border-box !important;
        }

        /* Legacy non-moz-card groupboxes — transparent section container, no outer Bento card */
        groupbox:not(#categories),
        .card:not(moz-card) {
          width: 100% !important;
          background-color: transparent !important;
          background: transparent !important;
          border: none !important;
          border-radius: 0 !important;
          padding: 0 !important;
          margin: 0 0 22px 0 !important;
          box-sizing: border-box !important;
          box-shadow: none !important;
        }

        .extension-controlled {
          width: 100% !important;
          background-color: var(--md-sys-color-surface-container, ${tokens.surfaceContainer}) !important;
          border: none !important;
          border-radius: 24px !important;
          padding: 14px 18px !important;
          margin: 0 0 4px 0 !important;
          box-sizing: border-box !important;
          box-shadow: none !important;
        }

        groupbox:not(#categories) > label:first-child,
        groupbox:not(#categories) > h2,
        groupbox:not(#categories) > h3 {
          font-size: 13px !important;
          font-weight: 700 !important;
          color: var(--md-sys-color-on-surface-variant, ${tokens.onSurfaceVariant}) !important;
          padding: 0 14px !important;
          margin: 0 0 8px 0 !important;
        }

        /* Tagged Segmented Bento Tiles across Stock Firefox Settings (ONLY actual settings) */
        .mozaika-bento-tile {
          display: flex !important;
          flex-direction: column !important;
          width: 100% !important;
          box-sizing: border-box !important;
          background-color: var(--md-sys-color-surface-container, ${tokens.surfaceContainer}) !important;
          border: none !important;
          border-radius: 4px !important;
          padding: 14px 18px !important;
          margin: 0 0 2px 0 !important;
          box-shadow: none !important;
          transition: background-color 140ms ease !important;
        }
        .mozaika-bento-tile:hover {
          background-color: var(--md-sys-color-surface-container-high, ${tokens.surfaceContainerHigh}) !important;
        }
        .mozaika-bento-tile.mozaika-bento-tile-first {
          border-top-left-radius: 24px !important;
          border-top-right-radius: 24px !important;
          border-bottom-left-radius: 4px !important;
          border-bottom-right-radius: 4px !important;
        }
        .mozaika-bento-tile.mozaika-bento-tile-last {
          border-top-left-radius: 4px !important;
          border-top-right-radius: 4px !important;
          border-bottom-left-radius: 24px !important;
          border-bottom-right-radius: 24px !important;
          margin-bottom: 0 !important;
        }
        .mozaika-bento-tile.mozaika-bento-tile-single {
          border-radius: 24px !important;
          margin-bottom: 0 !important;
        }

        #mainPrefPane richlistbox,
        #mainPrefPane tree,
        #mainPrefPane table {
          border-radius: 18px !important;
          background-color: var(--md-sys-color-surface-container, ${tokens.surfaceContainer}) !important;
          border: 1px solid color-mix(in srgb, var(--md-sys-color-outline-variant, ${tokens.outlineVariant}) 38%, transparent) !important;
          overflow: hidden !important;
        }
        #mainPrefPane menulist,
        #mainPrefPane select:not(.mozaika-pref-select):not(.mozaika-privacy-hidden-select),
        #mainPrefPane input[type="text"]:not(.mozaika-pref-text-input):not(.mozaika-ctx-section-title-input),
        #mainPrefPane input[type="number"],
        #mainPrefPane input[type="search"]:not(.mozaika-ctx-filter-input) {
          border-radius: 14px !important;
          background-color: var(--md-sys-color-surface-container-highest, ${tokens.surfaceContainerHighest}) !important;
          color: var(--md-sys-color-on-surface, ${tokens.onSurface}) !important;
          border: 1px solid color-mix(in srgb, var(--md-sys-color-outline-variant, ${tokens.outlineVariant}) 50%, transparent) !important;
          padding: 6px 12px !important;
        }

        /* Hide Firefox's built-in Custom Browser Icon picker in Mozaika */
        setting-group[groupid="browserIconEntry"],
        setting-group[groupid="browserIconBasic"],
        setting-group[groupid="browserIconBonus"],
        #browserIconEntry,
        #browser-icon-box-group,
        #paneBrowserIcon,
        [data-category="paneBrowserIcon"] {
          display: none !important;
        }

        /* Hide stock Firefox Browser layout (Horizontal/Vertical tabs) option that conflicts with Mozaika Tab Bar layout */
        setting-group[groupid="browserLayout"],
        setting-group[data-subcategory="layout"],
        #browserLayoutGroup,
        #setting-control-browserLayoutRadioGroup,
        #browserLayoutRadioGroup,
        #browserLayoutHorizontalTabs,
        #browserLayoutVerticalTabs {
          display: none !important;
        }

        /* about:preferences#about Specific Elements */
        [data-category="paneAbout"],
        setting-group[groupid="updates"],
        #updateDeck,
        #updateState,
        #aboutDialogContent {
          color: var(--md-sys-color-on-surface, ${tokens.onSurface}) !important;
        }

        /* Links */
        a.text-link,
        .openLink,
        [data-category="paneAbout"] a.text-link {
          color: var(--md-sys-color-primary, ${tokens.primary}) !important;
        }

        /* Mozaika Harmonized Bento Pill Buttons across Content Preferences */
        #mainPrefPane button:not(.mozaika-pref-mode-tab):not(.mozaika-pref-var-chip):not(.mozaika-pref-appearance-btn):not(.mozaika-pref-blur-intensity-btn):not(.mozaika-pref-topbar-style-btn):not(.mozaika-theme-wheel-btn):not(.mozaika-theme-solid-btn):not(.mozaika-theme-style-chip):not(.mozaika-theme-action-pill):not(.mozaika-privacy-mode-btn):not(.mozaika-ctx-sec-btn):not(.mozaika-ctx-move-btn):not(.mozaika-ctx-demo-more-btn):not(.mozaika-ctx-chip-pill):not(.mozaika-icon-picker-card),
        #mainPrefPane button[is="highlightable-button"],
        #mainPrefPane .accessory-button,
        #mainPrefPane menulist:not(.mozaika-pref-select),
        .mozaika-pref-action-btn {
          border-radius: 9999px !important;
          font-family: inherit !important;
          font-size: 12.5px !important;
          font-weight: 600 !important;
          min-height: 36px !important;
          padding: 7px 16px !important;
          transition: background-color 140ms ease, color 140ms ease, transform 120ms ease, border-color 140ms ease, box-shadow 140ms ease !important;
          cursor: pointer !important;
        }
        #mainPrefPane moz-button {
          font-family: inherit !important;
          cursor: pointer !important;
        }

        /* Secondary / Tonal Bento Pill Buttons in Content */
        #mainPrefPane button:not(.primary):not([type="primary"]):not(.mozaika-pref-action-btn.primary):not(.mozaika-pref-mode-tab):not(.mozaika-pref-var-chip):not(.mozaika-pref-appearance-btn):not(.mozaika-pref-blur-intensity-btn):not(.mozaika-pref-topbar-style-btn):not(.mozaika-theme-wheel-btn):not(.mozaika-theme-solid-btn):not(.mozaika-theme-style-chip):not(.mozaika-theme-action-pill):not(.mozaika-privacy-mode-btn):not(.mozaika-pref-dock-chip):not([data-sync-select]):not(.mozaika-ctx-sec-btn):not(.mozaika-ctx-move-btn):not(.mozaika-ctx-demo-more-btn):not(.mozaika-ctx-chip-pill):not(.mozaika-icon-picker-card),
        #mainPrefPane button.accessory-button:not(.primary) {
          background: var(--md-sys-color-secondary-container, ${tokens.secondaryContainer}) !important;
          color: var(--md-sys-color-on-secondary-container, ${tokens.onSecondaryContainer}) !important;
          border: 1px solid color-mix(in srgb, var(--md-sys-color-outline-variant, ${tokens.outlineVariant}) 45%, transparent) !important;
        }
        #mainPrefPane button:not(.primary):not([type="primary"]):not(.mozaika-pref-action-btn.primary):not(.mozaika-pref-mode-tab):not(.mozaika-pref-var-chip):not(.mozaika-pref-appearance-btn):not(.mozaika-pref-blur-intensity-btn):not(.mozaika-pref-topbar-style-btn):not(.mozaika-theme-wheel-btn):not(.mozaika-theme-solid-btn):not(.mozaika-theme-style-chip):not(.mozaika-theme-action-pill):not(.mozaika-privacy-mode-btn):not(.mozaika-pref-dock-chip):not([data-sync-select]):not(.mozaika-ctx-sec-btn):not(.mozaika-ctx-move-btn):not(.mozaika-ctx-demo-more-btn):not(.mozaika-ctx-chip-pill):not(.mozaika-icon-picker-card):hover,
        #mainPrefPane button.accessory-button:not(.primary):hover {
          background: var(--button-background-color-hover, var(--md-sys-color-secondary-container)) !important;
          color: var(--button-text-color-hover, var(--md-sys-color-on-secondary-container)) !important;
          filter: brightness(1.06);
          border-color: var(--border-color-interactive-hover, var(--md-sys-color-outline)) !important;
          transform: translateY(-1px) !important;
        }
        #mainPrefPane button:not(.primary):not([type="primary"]):not(.mozaika-pref-action-btn.primary):not(.mozaika-pref-mode-tab):not(.mozaika-pref-var-chip):not(.mozaika-pref-appearance-btn):not(.mozaika-pref-blur-intensity-btn):not(.mozaika-pref-topbar-style-btn):not(.mozaika-theme-wheel-btn):not(.mozaika-theme-solid-btn):not(.mozaika-theme-style-chip):not(.mozaika-theme-action-pill):not(.mozaika-privacy-mode-btn):not(.mozaika-pref-dock-chip):not([data-sync-select]):not(.mozaika-ctx-sec-btn):not(.mozaika-ctx-move-btn):not(.mozaika-ctx-demo-more-btn):not(.mozaika-ctx-chip-pill):not(.mozaika-icon-picker-card):active,
        #mainPrefPane button.accessory-button:not(.primary):active {
          background: var(--button-background-color-active, var(--md-sys-color-primary-container)) !important;
          color: var(--button-text-color-active, var(--md-sys-color-on-primary-container)) !important;
          transform: scale(0.98) !important;
        }

        /* Primary Action Buttons in Content */
        #mainPrefPane button.primary,
        #mainPrefPane button[type="primary"],
        .mozaika-pref-action-btn.primary,
        #checkForUpdatesButton.primary,
        #updateButton {
          background: var(--md-sys-color-primary, ${tokens.primary}) !important;
          color: var(--md-sys-color-on-primary, ${tokens.onPrimary}) !important;
          font-weight: 600 !important;
          border: none !important;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.22) !important;
        }
        #mainPrefPane button.primary:hover,
        #mainPrefPane button[type="primary"]:hover,
        .mozaika-pref-action-btn.primary:hover,
        #checkForUpdatesButton.primary:hover,
        #updateButton:hover {
          background: var(--color-accent-primary-hover, var(--md-sys-color-primary)) !important;
          color: var(--md-sys-color-on-primary, ${tokens.onPrimary}) !important;
          transform: translateY(-1px) !important;
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3) !important;
        }
        #mainPrefPane button.primary:active,
        #mainPrefPane button[type="primary"]:active,
        .mozaika-pref-action-btn.primary:active,
        #checkForUpdatesButton.primary:active,
        #updateButton:active {
          background: var(--color-accent-primary-active, var(--md-sys-color-primary)) !important;
          transform: scale(0.98) !important;
        }

        /* Ensure moz-page-nav-button host acts as a clean segmented Bento menu tile */
        moz-page-nav-button,
        moz-page-nav moz-page-nav-button,
        #category-mozaika {
          background-color: transparent !important;
          background: transparent !important;
          border: none !important;
          border-radius: 8px !important;
          box-shadow: none !important;
          padding: 0 !important;
          margin: 0 !important;
          width: 100% !important;
          box-sizing: border-box !important;
        }
        moz-page-nav-button[data-bento-nav-pos="first"] {
          border-top-left-radius: 16px !important;
          border-top-right-radius: 16px !important;
        }
        moz-page-nav-button[data-bento-nav-pos="last"] {
          border-bottom-left-radius: 16px !important;
          border-bottom-right-radius: 16px !important;
        }
        moz-page-nav-button[data-bento-nav-pos="single"] {
          border-radius: 16px !important;
        }
        moz-page-nav-button:hover,
        #category-mozaika:hover,
        moz-page-nav-button[selected],
        #category-mozaika[selected="true"],
        #category-mozaika.selected {
          background-color: transparent !important;
          background: transparent !important;
          box-shadow: none !important;
        }

        /* Fallback styling for older non-Nova XUL richlistitem sidebar categories */
        #categories:not(moz-page-nav) richlistitem.category {
          border-radius: 4px !important;
          margin: 0 !important;
          padding: 11px 16px !important;
          background-color: var(--md-sys-color-surface-container, ${tokens.surfaceContainer}) !important;
          color: var(--md-sys-color-on-surface-variant, ${tokens.onSurfaceVariant}) !important;
          transition: background-color 140ms ease, color 140ms ease !important;
        }
        #categories:not(moz-page-nav) richlistitem.category:first-of-type {
          border-top-left-radius: 20px !important;
          border-top-right-radius: 20px !important;
        }
        #categories:not(moz-page-nav) richlistitem.category:last-of-type {
          border-bottom-left-radius: 20px !important;
          border-bottom-right-radius: 20px !important;
        }
        #categories:not(moz-page-nav) richlistitem.category:hover {
          background-color: var(--md-sys-color-surface-container-high, ${tokens.surfaceContainerHigh}) !important;
          color: var(--md-sys-color-on-surface, ${tokens.onSurface}) !important;
        }
        #categories:not(moz-page-nav) richlistitem.category[selected="true"] {
          background-color: var(--md-sys-color-secondary-container, ${tokens.secondaryContainer}) !important;
          color: var(--md-sys-color-on-secondary-container, ${tokens.onSecondaryContainer}) !important;
          font-weight: 700 !important;
        }
      `;

      const catItem = prefDoc.getElementById("category-mozaika");
      if (catItem) {
        const iconUri = tokens.isDark ? MOZAIKA_CATEGORY_SVG_DARK : MOZAIKA_CATEGORY_SVG_LIGHT;
        catItem.setAttribute("iconsrc", iconUri);
        const shadowImg = catItem.shadowRoot?.querySelector?.("img.page-nav-icon");
        if (shadowImg && shadowImg.getAttribute("src") !== iconUri) {
          shadowImg.setAttribute("src", iconUri);
        }
      }

      const categories = prefDoc.getElementById("categories");
      if (categories) {
        try {
          const navButtons = categories.querySelectorAll?.("moz-page-nav-button") || [];
          for (const btn of navButtons) {
            if (btn.shadowRoot) {
              const oldSh = btn.shadowRoot.getElementById("mozaika-nav-button-shadow-theme");
              if (oldSh) oldSh.remove();
            }
          }
        } catch (_) {}
      }

      this.enhanceStockFirefoxBentoDOM(prefDoc);
    }

    injectShadowBentoStyle(el, cssText, fallbackDoc = null) {
      const root = el?.shadowRoot;
      if (!root) return false;
      const doc = el.ownerDocument || fallbackDoc;
      let styleEl = root.getElementById?.("mozaika-shadow-bento-style");
      if (!styleEl && doc) {
        styleEl = this.createHTML(doc, "style");
        styleEl.id = "mozaika-shadow-bento-style";
        root.appendChild(styleEl);
      }
      if (styleEl && styleEl.textContent !== cssText) {
        styleEl.textContent = cssText;
      }
      return true;
    }

    enhanceStockFirefoxBentoDOM(prefDoc) {
      if (this._destroyed || !prefDoc?.querySelectorAll) return;

      const isVisibleEl = (el) => {
        if (!el || el.hidden) return false;
        if (el.getAttribute?.("hidden") !== null) return false;
        if (el.style?.display === "none") return false;
        const win = prefDoc.defaultView;
        if (win && typeof win.getComputedStyle === "function") {
          try {
            if (win.getComputedStyle(el).display === "none") return false;
          } catch (_) {}
        }
        return true;
      };

      const applySegmentedPos = (items, classPrefix, attrName = null) => {
        const visible = items.filter(isVisibleEl);
        for (let i = 0; i < visible.length; i++) {
          const el = visible[i];
          const pos =
            visible.length === 1
              ? "single"
              : i === 0
                ? "first"
                : i === visible.length - 1
                  ? "last"
                  : "middle";
          if (classPrefix && el.classList) {
            el.classList.add(classPrefix);
            el.classList.toggle(`${classPrefix}-first`, pos === "first");
            el.classList.toggle(`${classPrefix}-last`, pos === "last");
            el.classList.toggle(`${classPrefix}-single`, pos === "single");
          }
          if (attrName && typeof el.setAttribute === "function") {
            el.setAttribute(attrName, pos);
          }
        }
      };

      // 1. Segmented positions for side navigation buttons (`#categories`)
      const categories = prefDoc.getElementById("categories");
      if (categories) {
        this.injectShadowBentoStyle(
          categories,
          `
          :host {
            display: flex !important;
            flex-direction: column !important;
            background: transparent !important;
            border: none !important;
            padding: 48px 0 28px 0 !important;
            height: 100% !important;
            max-height: 100% !important;
            box-sizing: border-box !important;
            overflow: hidden !important;
          }
          .page-nav-heading-wrapper {
            display: flex !important;
            align-items: center !important;
            justify-content: flex-start !important;
            gap: 10px !important;
            padding: 4px 12px 12px 12px !important;
            margin: 0 !important;
            background: transparent !important;
            border: none !important;
            flex-shrink: 0 !important;
          }
          .page-nav-heading-wrapper > .logo,
          .logo {
            background-image: var(--mozaika-brand-logo-url, url("${MOZAIKA_LOGO_URI}")) !important;
            background-size: contain !important;
            background-position: center center !important;
            background-repeat: no-repeat !important;
            width: 28px !important;
            height: 28px !important;
            border-radius: 8px !important;
            margin-inline-start: 2px !important;
            flex-shrink: 0 !important;
          }
          .page-nav-heading {
            font-size: 16px !important;
            font-weight: 700 !important;
            letter-spacing: -0.01em !important;
            margin: 0 !important;
          }
          nav {
            display: flex !important;
            flex-direction: column !important;
            gap: 2px !important;
            background: transparent !important;
            border: none !important;
            overflow: hidden !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          .primary-nav-group,
          #secondary-nav-group {
            display: flex !important;
            flex-direction: column !important;
            gap: 2px !important;
            background: transparent !important;
            border: none !important;
          }
          hr {
            width: 100% !important;
            border: none !important;
            border-top: 1px solid color-mix(in srgb, var(--md-sys-color-outline-variant, currentColor) 32%, transparent) !important;
            margin: 8px 0 !important;
          }
        `,
          prefDoc
        );

        const allCatKids = Array.from(categories.children || []);
        const hrIdx = allCatKids.findIndex((c) => c.tagName?.toLowerCase?.() === "hr" || c.id === "nav-separator");
        const navBtns = Array.from(categories.querySelectorAll("moz-page-nav-button") || []);
        if (hrIdx !== -1) {
          const primaryTop = allCatKids
            .slice(0, hrIdx)
            .filter((c) => c.tagName?.toLowerCase?.().includes("moz-page-nav-button") && !c.getAttribute?.("slot"));
          const primaryBottom = allCatKids
            .slice(hrIdx + 1)
            .filter((c) => c.tagName?.toLowerCase?.().includes("moz-page-nav-button") && !c.getAttribute?.("slot"));
          applySegmentedPos(primaryTop, null, "data-bento-nav-pos");
          applySegmentedPos(primaryBottom, null, "data-bento-nav-pos");
        } else {
          const primaryNavBtns = navBtns.filter((b) => !b.getAttribute?.("slot"));
          applySegmentedPos(primaryNavBtns, null, "data-bento-nav-pos");
        }
        const secondaryNavBtns = navBtns.filter((b) => b.getAttribute?.("slot") === "secondary-nav");
        applySegmentedPos(secondaryNavBtns, null, "data-bento-nav-pos");

        const navBtnShadowCss = `
          a[href],
          button {
            width: 100% !important;
            border-radius: 4px !important;
            background-color: var(--md-sys-color-surface-container) !important;
            color: var(--md-sys-color-on-surface-variant) !important;
            fill: currentColor !important;
            padding: 11px 16px !important;
            min-height: 44px !important;
            font-weight: 600 !important;
            border: none !important;
            box-shadow: none !important;
            outline: none !important;
            transition: background-color 140ms ease, color 140ms ease !important;
          }
          button::before,
          button[selected]::before,
          :host([selected]) button::before {
            display: none !important;
            content: none !important;
            width: 0 !important;
            background: transparent !important;
          }
          .page-nav-icon {
            fill: currentColor !important;
            color: inherit !important;
          }
          :host([data-bento-nav-pos="first"]) a[href],
          :host([data-bento-nav-pos="first"]) button,
          :host([data-bento-nav-pos="first"][selected]) button {
            border-top-left-radius: 20px !important;
            border-top-right-radius: 20px !important;
            border-bottom-left-radius: 4px !important;
            border-bottom-right-radius: 4px !important;
          }
          :host([data-bento-nav-pos="middle"]) a[href],
          :host([data-bento-nav-pos="middle"]) button,
          :host([data-bento-nav-pos="middle"][selected]) button {
            border-radius: 4px !important;
          }
          :host([data-bento-nav-pos="last"]) a[href],
          :host([data-bento-nav-pos="last"]) button,
          :host([data-bento-nav-pos="last"][selected]) button {
            border-top-left-radius: 4px !important;
            border-top-right-radius: 4px !important;
            border-bottom-left-radius: 20px !important;
            border-bottom-right-radius: 20px !important;
          }
          :host([data-bento-nav-pos="single"]) a[href],
          :host([data-bento-nav-pos="single"]) button,
          :host([data-bento-nav-pos="single"][selected]) button {
            border-radius: 20px !important;
          }
          a[href]:hover,
          button:hover {
            background-color: var(--md-sys-color-surface-container-high) !important;
            color: var(--md-sys-color-on-surface) !important;
          }
          :host([selected]) button,
          button[selected],
          button[aria-selected="true"] {
            background-color: var(--md-sys-color-secondary-container) !important;
            color: var(--md-sys-color-on-secondary-container) !important;
            font-weight: 700 !important;
          }
        `;
        for (const navBtn of navBtns) {
          this.injectShadowBentoStyle(navBtn, navBtnShadowCss, prefDoc);
        }
      }

      // 2. Style Lit custom element shadowRoots across stock Firefox preference panes
      const searchInput = prefDoc.getElementById("searchInput");
      if (searchInput) {
        this.injectShadowBentoStyle(
          searchInput,
          `
          .content-wrapper,
          input#input {
            border-radius: 9999px !important;
            background-color: var(--md-sys-color-surface-container) !important;
            color: var(--md-sys-color-on-surface) !important;
            border: none !important;
          }
        `,
          prefDoc
        );
      }

      for (const notice of Array.from(prefDoc.querySelectorAll("nav-notice") || [])) {
        if (notice.shadowRoot) {
          for (const innerLink of Array.from(notice.shadowRoot.querySelectorAll("moz-box-link") || [])) {
            this.injectShadowBentoStyle(
              innerLink,
              `
              .button,
              a.button {
                border-radius: 20px !important;
                background-color: var(--md-sys-color-surface-container) !important;
                border: none !important;
                padding: 10px 16px !important;
              }
            `,
              prefDoc
            );
          }
        }
      }

      const mainPrefPane = prefDoc.getElementById("mainPrefPane");
      if (!mainPrefPane) return;

      // Remove stock Firefox Browser layout (Horizontal / Vertical tabs) option — managed exclusively in Mozaika Settings
      for (const stockLayoutEl of Array.from(
        mainPrefPane.querySelectorAll?.(
          'setting-group[groupid="browserLayout"], setting-group[data-subcategory="layout"], #browserLayoutGroup, #setting-control-browserLayoutRadioGroup, #browserLayoutRadioGroup'
        ) || []
      )) {
        try {
          stockLayoutEl.hidden = true;
          stockLayoutEl.setAttribute?.("hidden", "true");
          stockLayoutEl.setAttribute?.("data-hidden-from-search", "true");
          stockLayoutEl.remove?.();
        } catch (_) {}
      }

      // Menu / Page titles (moz-page-header) — NO Bento container box around the title, hide redundant per-page back button
      for (const el of Array.from(mainPrefPane.querySelectorAll("moz-page-header") || [])) {
        this.injectShadowBentoStyle(
          el,
          `
          :host {
            background: transparent !important;
            border: none !important;
            padding: 0 !important;
          }
          .page-header-container {
            background-color: transparent !important;
            background: transparent !important;
            border: none !important;
            border-radius: 0 !important;
            padding: 4px 4px 10px 4px !important;
            margin: 0 !important;
            box-shadow: none !important;
          }
          moz-button[data-l10n-id^="back"],
          moz-button[data-l10n-id*="back"],
          moz-button.back-button,
          button.back-button,
          .back-button {
            display: none !important;
          }
        `,
          prefDoc
        );
      }

      // Whole sections (moz-card) — NO outer Bento container around the whole section!
      const sectionCardShadowCss = `
        :host {
          background: transparent !important;
          border: none !important;
          padding: 0 !important;
        }
        article.moz-card {
          background-color: transparent !important;
          background: transparent !important;
          border: none !important;
          border-radius: 0 !important;
          padding: 0 !important;
          margin: 0 !important;
          box-shadow: none !important;
        }
        .moz-card-heading {
          padding: 0 14px 6px 14px !important;
        }
        #moz-card-details {
          gap: 2px !important;
        }
      `;
      const accordionCardShadowCss = `
        article.moz-card {
          background-color: var(--md-sys-color-surface-container) !important;
          border: none !important;
          border-radius: 24px !important;
          padding: 14px 18px !important;
          box-shadow: none !important;
        }
        #moz-card-details {
          gap: 2px !important;
        }
      `;
      for (const el of Array.from(mainPrefPane.querySelectorAll("moz-card") || [])) {
        const isAccordion = el.getAttribute?.("type") === "accordion";
        this.injectShadowBentoStyle(
          el,
          isAccordion ? accordionCardShadowCss : sectionCardShadowCss,
          prefDoc
        );
      }

      // security-privacy-card status widget (Privacy & Security dashboard) is an actual setting tile
      const statusTileCardShadowCss = `
        article.moz-card {
          background-color: var(--md-sys-color-surface-container) !important;
          border: none !important;
          border-radius: 24px !important;
          padding: 16px 20px !important;
          box-shadow: none !important;
        }
      `;
      for (const secCard of Array.from(mainPrefPane.querySelectorAll("security-privacy-card") || [])) {
        if (secCard.shadowRoot) {
          for (const innerCard of Array.from(secCard.shadowRoot.querySelectorAll("moz-card") || [])) {
            this.injectShadowBentoStyle(innerCard, statusTileCardShadowCss, prefDoc);
          }
          for (const innerBtn of Array.from(secCard.shadowRoot.querySelectorAll("moz-button") || [])) {
            this.injectShadowBentoStyle(
              innerBtn,
              `
              button#main-button,
              span[part="button"],
              .button-background {
                border-radius: 9999px !important;
                background-color: var(--md-sys-color-secondary-container) !important;
                color: var(--md-sys-color-on-secondary-container) !important;
                border: none !important;
                font-weight: 600 !important;
              }
            `,
              prefDoc
            );
          }
        }
      }

      // Section fieldsets & radio groups — section title sits directly on page surface, inputs have 2px Bento gap
      for (const el of Array.from(mainPrefPane.querySelectorAll("moz-fieldset, moz-radio-group") || [])) {
        this.injectShadowBentoStyle(
          el,
          `
          :host {
            background: transparent !important;
            border: none !important;
            padding: 0 !important;
          }
          fieldset {
            border: none !important;
            background: transparent !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          legend#label {
            padding: 0 14px !important;
            margin-bottom: 8px !important;
            font-size: 13px !important;
            font-weight: 700 !important;
            color: var(--md-sys-color-on-surface-variant) !important;
          }
          #description {
            padding: 0 14px !important;
            margin-bottom: 10px !important;
          }
          #inputs {
            display: flex !important;
            flex-direction: column !important;
            gap: 2px !important;
          }
        `,
          prefDoc
        );
        if (el.shadowRoot) {
          const innerFieldset = el.shadowRoot.querySelector?.("moz-fieldset");
          if (innerFieldset) {
            this.injectShadowBentoStyle(
              innerFieldset,
              `
              fieldset { border: none !important; background: transparent !important; padding: 0 !important; margin: 0 !important; }
              legend#label { padding: 0 14px !important; margin-bottom: 8px !important; font-size: 13px !important; font-weight: 700 !important; color: var(--md-sys-color-on-surface-variant) !important; }
              #description { padding: 0 14px !important; margin-bottom: 10px !important; }
              #inputs { display: flex !important; flex-direction: column !important; gap: 2px !important; }
            `,
              prefDoc
            );
          }
        }
      }

      const mozButtonShadowCss = `
        button#main-button,
        span[part="button"],
        .button-background {
          border-radius: 9999px !important;
          background-color: var(--md-sys-color-secondary-container) !important;
          color: var(--md-sys-color-on-secondary-container) !important;
          border: none !important;
          padding: 7px 16px !important;
          min-height: 36px !important;
          font-weight: 600 !important;
          box-shadow: none !important;
          transition: background-color 140ms ease, filter 140ms ease, transform 120ms ease !important;
        }
        span[part="button"][type="primary"],
        .button-background[type="primary"] {
          background-color: var(--md-sys-color-primary) !important;
          color: var(--md-sys-color-on-primary) !important;
          border-color: transparent !important;
        }
        span[part="button"][type="ghost"],
        .button-background[type="ghost"] {
          background-color: var(--md-sys-color-surface-container-high) !important;
          color: var(--md-sys-color-on-surface) !important;
        }
        button#main-button:hover span[part="button"] {
          filter: brightness(1.06);
        }
      `;
      for (const el of Array.from(prefDoc.querySelectorAll("moz-button") || [])) {
        this.injectShadowBentoStyle(el, mozButtonShadowCss, prefDoc);
      }

      const boxRowCss = `
        :host,
        :host([slot]),
        :host(:not(:first-child)) {
          --box-border-color: transparent !important;
          --box-border-radius: 24px !important;
          border: none !important;
          border-top: none !important;
          border-bottom: none !important;
          border-left: none !important;
          border-right: none !important;
          background: transparent !important;
          box-shadow: none !important;
        }
        .box-container,
        button.button,
        div.button,
        a.button {
          background-color: var(--md-sys-color-surface-container) !important;
          border-radius: 4px !important;
          border: none !important;
          box-shadow: none !important;
          padding: 14px 18px !important;
          color: var(--md-sys-color-on-surface) !important;
          transition: background-color 140ms ease !important;
        }
        :host([data-bento-nav-pos="first"]) .box-container,
        :host([data-bento-nav-pos="first"]) button.button,
        :host([data-bento-nav-pos="first"]) div.button,
        :host([data-bento-nav-pos="first"]) a.button {
          border-top-left-radius: 24px !important;
          border-top-right-radius: 24px !important;
          border-bottom-left-radius: 4px !important;
          border-bottom-right-radius: 4px !important;
        }
        :host([data-bento-nav-pos="last"]) .box-container,
        :host([data-bento-nav-pos="last"]) button.button,
        :host([data-bento-nav-pos="last"]) div.button,
        :host([data-bento-nav-pos="last"]) a.button {
          border-top-left-radius: 4px !important;
          border-top-right-radius: 4px !important;
          border-bottom-left-radius: 24px !important;
          border-bottom-right-radius: 24px !important;
        }
        :host([data-bento-nav-pos="single"]) .box-container,
        :host([data-bento-nav-pos="single"]) button.button,
        :host([data-bento-nav-pos="single"]) div.button,
        :host([data-bento-nav-pos="single"]) a.button,
        :host(:not([data-bento-nav-pos])) .box-container,
        :host(:not([data-bento-nav-pos])) button.button,
        :host(:not([data-bento-nav-pos])) div.button,
        :host(:not([data-bento-nav-pos])) a.button {
          border-radius: 24px !important;
        }
        button.button:hover,
        a.button:hover {
          background-color: var(--md-sys-color-surface-container-high) !important;
        }
      `;
      for (const el of Array.from(mainPrefPane.querySelectorAll("moz-box-item, moz-box-button, moz-box-link") || [])) {
        this.injectShadowBentoStyle(el, boxRowCss, prefDoc);
      }

      const boxGroupCss = `
        :host {
          --box-border-color: transparent !important;
          border: none !important;
          background: transparent !important;
        }
        .scroll-container,
        moz-reorderable-list {
          display: flex !important;
          flex-direction: column !important;
          gap: 2px !important;
          border-radius: 0 !important;
          border: none !important;
          background: transparent !important;
        }
      `;
      const styleBoxGroup = (el) => {
        this.injectShadowBentoStyle(el, boxGroupCss, prefDoc);
        const boxKids = [];
        for (const child of Array.from(el.children || [])) {
          const ct = child.tagName?.toLowerCase?.() || "";
          if (["moz-box-item", "moz-box-button", "moz-box-link"].includes(ct)) {
            this.injectShadowBentoStyle(child, boxRowCss, prefDoc);
            boxKids.push(child);
          } else if (ct === "placeholder-message") {
            const inner = child.shadowRoot?.querySelector?.("moz-box-item");
            if (inner) {
              this.injectShadowBentoStyle(inner, boxRowCss, prefDoc);
              if (isVisibleEl(child)) boxKids.push(inner);
            }
          } else if (ct === "setting-control") {
            const inner =
              child.querySelector?.("moz-box-item, moz-box-button, moz-box-link") ||
              child.querySelector?.("placeholder-message")?.shadowRoot?.querySelector?.("moz-box-item");
            if (inner) {
              this.injectShadowBentoStyle(inner, boxRowCss, prefDoc);
              if (isVisibleEl(child)) boxKids.push(inner);
            }
          }
        }
        applySegmentedPos(boxKids, null, "data-bento-nav-pos");
      };
      for (const el of Array.from(mainPrefPane.querySelectorAll("moz-box-group") || [])) {
        styleBoxGroup(el);
      }
      for (const host of Array.from(mainPrefPane.querySelectorAll("backup-settings, setting-control > *") || [])) {
        if (host.shadowRoot) {
          for (const innerBg of Array.from(host.shadowRoot.querySelectorAll?.("moz-box-group") || [])) {
            styleBoxGroup(innerBg);
          }
          for (const innerBox of Array.from(host.shadowRoot.querySelectorAll?.("moz-box-item, moz-box-button, moz-box-link") || [])) {
            this.injectShadowBentoStyle(innerBox, boxRowCss, prefDoc);
          }
        }
      }

      const inputShadowCss = `
        .content-wrapper {
          padding: 2px 0 !important;
        }
        .toggle-button {
          border-radius: 9999px !important;
        }
        select,
        select#input {
          border-radius: 9999px !important;
          background-color: var(--md-sys-color-surface-container-highest) !important;
          color: var(--md-sys-color-on-surface) !important;
          border: none !important;
          padding: 6px 14px !important;
          font-weight: 600 !important;
        }
      `;
      for (const el of Array.from(mainPrefPane.querySelectorAll("moz-checkbox, moz-toggle, moz-radio, moz-select") || [])) {
        this.injectShadowBentoStyle(el, inputShadowCss, prefDoc);
      }

      for (const el of Array.from(mainPrefPane.querySelectorAll("moz-promo, moz-message-bar") || [])) {
        this.injectShadowBentoStyle(
          el,
          `
          .container {
            background-color: var(--md-sys-color-surface-container) !important;
            border: none !important;
            border-radius: 24px !important;
            padding: 16px 20px !important;
          }
        `,
          prefDoc
        );
      }

      for (const pm of Array.from(mainPrefPane.querySelectorAll("placeholder-message") || [])) {
        if (pm.shadowRoot) {
          for (const innerBox of Array.from(pm.shadowRoot.querySelectorAll("moz-box-item") || [])) {
            this.injectShadowBentoStyle(innerBox, boxRowCss, prefDoc);
          }
        }
      }

      const isPureContainerControl = (c) => {
        const t = c.tagName?.toLowerCase?.() || "";
        if (t !== "setting-control") return false;
        const inner = Array.from(c.children || []).find((k) => {
          const kt = k.tagName?.toLowerCase?.() || "";
          if (k.shadowRoot?.querySelector?.("moz-box-group, moz-card")) return true;
          return [
            "moz-card",
            "security-privacy-card",
            "moz-promo",
            "moz-message-bar",
            "moz-box-group",
            "placeholder-message",
            "moz-box-item",
            "moz-box-button",
            "moz-box-link",
            "moz-radio-group",
            "moz-fieldset",
            "backup-settings",
          ].includes(kt);
        });
        return Boolean(inner);
      };

      // 3. Tag individual radio options inside moz-radio-group as segmented Bento tiles
      for (const rg of Array.from(mainPrefPane.querySelectorAll("moz-radio-group") || [])) {
        if (rg.closest?.("#mozaika-preferences-pane")) continue;
        const radioTiles = Array.from(rg.children || []).filter((c) => {
          const t = c.tagName?.toLowerCase?.() || "";
          return ["moz-radio", "setting-control"].includes(t);
        });
        applySegmentedPos(radioTiles, "mozaika-bento-tile");
      }

      // 4. Tag direct setting-control tiles inside moz-fieldset / moz-card (skipping pure container controls & Mozaika pane)
      for (const container of Array.from(mainPrefPane.querySelectorAll("moz-fieldset, moz-card") || [])) {
        if (container.closest?.("#mozaika-preferences-pane")) continue;
        const directTiles = [];
        for (const c of Array.from(container.children || [])) {
          const t = c.tagName?.toLowerCase?.() || "";
          if (t === "moz-fieldset" || isPureContainerControl(c)) {
            c.classList?.remove?.("mozaika-bento-tile", "mozaika-bento-tile-first", "mozaika-bento-tile-last", "mozaika-bento-tile-single");
            continue;
          }
          if (["setting-control", "moz-checkbox", "moz-toggle", "moz-select"].includes(t)) {
            directTiles.push(c);
          }
        }
        applySegmentedPos(directTiles, "mozaika-bento-tile");
      }

      // 5. Tag top-level setting rows inside legacy XUL <groupbox> blocks
      for (const gb of Array.from(mainPrefPane.querySelectorAll("groupbox:not(#categories)") || [])) {
        if (gb.closest?.("#mozaika-preferences-pane")) continue;
        const directRows = Array.from(gb.children || []).filter((c) => {
          const t = c.tagName?.toLowerCase?.() || "";
          return ["setting-control", "hbox", "vbox", "checkbox", "radiogroup", "moz-checkbox", "moz-toggle"].includes(t) && !c.classList?.contains?.("subcategory");
        });
        applySegmentedPos(directRows, "mozaika-bento-tile");
      }

      // 6. Mount Mozaika's Browser Icon picker in Firefox's Appearance pane
      this.ensureAppearanceBrowserIconCard(prefDoc);
    }

    getBrandIconMode() {
      const theme = this.getTheme?.();
      if (theme && typeof theme.getIconMode === "function") {
        return theme.getIconMode();
      }
      try {
        if (typeof Services !== "undefined" && Services.prefs?.getStringPref) {
          const raw = String(Services.prefs.getStringPref("mozaika.theme.iconMode", "auto")).trim().toLowerCase();
          if (raw === "dark" || raw === "light" || raw === "auto") return raw;
        }
      } catch (_) {}
      return "auto";
    }

    setBrandIconMode(mode, prefDoc = null) {
      const valid = mode === "dark" || mode === "light" ? mode : "auto";
      const theme = this.getTheme?.();
      if (theme && typeof theme.setIconMode === "function") {
        theme.setIconMode(valid);
      } else {
        try {
          if (typeof Services !== "undefined" && Services.prefs?.setStringPref) {
            Services.prefs.setStringPref("mozaika.theme.iconMode", valid);
            Services.prefs.savePrefFile?.(null);
          }
        } catch (_) {}
      }
      if (prefDoc) {
        this.syncBrandIconPickers(prefDoc);
        this.syncPaneControls(prefDoc);
      }
      return valid;
    }

    buildBrandIconPickerMarkup(idPrefix = "mozaika-icon") {
      return `
        <div class="mozaika-icon-picker-grid" id="${idPrefix}-grid" role="radiogroup" aria-label="Browser icon">
          <button type="button" class="mozaika-icon-picker-card" data-icon-mode="auto" role="radio" aria-checked="false">
            <span class="mozaika-icon-picker-preview mozaika-icon-picker-auto-split" aria-hidden="true">
              <img class="mozaika-icon-split-dark" src="resource://mozaika/branding/mozaika-dark-64.png" alt="" draggable="false" />
              <img class="mozaika-icon-split-light" src="resource://mozaika/branding/mozaika-light-64.png" alt="" draggable="false" />
            </span>
            <span class="mozaika-icon-picker-meta">
              <span class="mozaika-icon-picker-label">Auto</span>
              <span class="mozaika-icon-picker-sub">Match theme</span>
            </span>
            <span class="mozaika-icon-picker-check" aria-hidden="true">✓</span>
          </button>
          <button type="button" class="mozaika-icon-picker-card" data-icon-mode="dark" role="radio" aria-checked="false">
            <span class="mozaika-icon-picker-preview" aria-hidden="true">
              <img src="resource://mozaika/branding/mozaika-dark-64.png" alt="" draggable="false" />
            </span>
            <span class="mozaika-icon-picker-meta">
              <span class="mozaika-icon-picker-label">Dark</span>
              <span class="mozaika-icon-picker-sub">Default</span>
            </span>
            <span class="mozaika-icon-picker-check" aria-hidden="true">✓</span>
          </button>
          <button type="button" class="mozaika-icon-picker-card" data-icon-mode="light" role="radio" aria-checked="false">
            <span class="mozaika-icon-picker-preview" aria-hidden="true">
              <img src="resource://mozaika/branding/mozaika-light-64.png" alt="" draggable="false" />
            </span>
            <span class="mozaika-icon-picker-meta">
              <span class="mozaika-icon-picker-label">Light</span>
              <span class="mozaika-icon-picker-sub">Light tile</span>
            </span>
            <span class="mozaika-icon-picker-check" aria-hidden="true">✓</span>
          </button>
        </div>
      `;
    }

    ensureAppearanceBrowserIconCard(prefDoc) {
      if (!prefDoc?.querySelector) return;
      const anchor =
        prefDoc.querySelector('setting-group[groupid="browserIconEntry"]') ||
        prefDoc.querySelector('setting-group[groupid="themes"]') ||
        prefDoc.querySelector('setting-group[groupid="webAppearance"]');
      if (!anchor || !anchor.parentNode) return;

      const anchorCat = anchor.getAttribute?.("data-category") || "paneAppearance";
      let card = prefDoc.getElementById("mozaika-appearance-browser-icon-section");
      if (!card) {
        card = this.createHTML(prefDoc, "section");
        card.id = "mozaika-appearance-browser-icon-section";
        card.className = "mozaika-appearance-icon-section";
        card.setAttribute("data-category", anchorCat);
        card.setAttribute("data-mozaika-appearance-icon", "true");
        this.setHTML(
          prefDoc,
          card,
          `
            <h2 class="mozaika-appearance-icon-heading">Browser icon</h2>
            <div class="mozaika-appearance-icon-box">
              <div class="mozaika-appearance-icon-copy">
                <div class="mozaika-appearance-icon-title">App &amp; taskbar icon</div>
                <div class="mozaika-appearance-icon-subtitle" id="mozaika-appearance-icon-subtitle">Auto uses Dark by default and switches to Light in Light Mode</div>
              </div>
              ${this.buildBrandIconPickerMarkup("mozaika-appearance-icon")}
            </div>
          `
        );
        anchor.parentNode.insertBefore(card, anchor.nextSibling);

        const cards = Array.from(card.querySelectorAll?.(".mozaika-icon-picker-card") || []);
        for (const btn of cards) {
          btn.addEventListener?.("click", (e) => {
            e?.preventDefault?.();
            const mode = btn.getAttribute?.("data-icon-mode");
            if (mode) this.setBrandIconMode(mode, prefDoc);
          });
        }
      }

      // Mirror visibility of the host Appearance group so category switching hides/shows cleanly
      const anchorHidden = Boolean(anchor.hidden || anchor.getAttribute?.("hidden") !== null);
      const isMozaikaPane = prefDoc.documentElement?.getAttribute?.("mozaika-active-pane") === "paneMozaika";
      const shouldHide = isMozaikaPane || anchorHidden;
      card.hidden = shouldHide;
      if (shouldHide) {
        card.setAttribute("hidden", "true");
      } else {
        card.removeAttribute("hidden");
      }
      this.syncBrandIconPickers(prefDoc);
    }

    syncBrandIconPickers(prefDoc) {
      if (!prefDoc) return;
      const mode = this.getBrandIconMode();
      const theme = this.getTheme?.();
      const isDark = theme ? Boolean(theme.isDark) : true;
      const effectiveLabel = mode === "dark" ? "Dark" : mode === "light" ? "Light" : (isDark ? "Dark" : "Light");
      const subtitleText =
        mode === "auto"
          ? `Follows appearance · Currently ${effectiveLabel}`
          : `Always using the ${effectiveLabel} browser icon`;

      const buttons = prefDoc.querySelectorAll
        ? prefDoc.querySelectorAll(".mozaika-icon-picker-card")
        : (prefDoc.documentElement?.querySelectorAll?.(".mozaika-icon-picker-card") || []);
      for (const btn of Array.from(buttons)) {
        const isActive = btn.getAttribute?.("data-icon-mode") === mode;
        btn.classList?.toggle?.("active", isActive);
        btn.setAttribute?.("aria-checked", isActive ? "true" : "false");
        btn.setAttribute?.("aria-pressed", isActive ? "true" : "false");
      }
      for (const subId of ["mozaika-pref-browser-icon-subtitle", "mozaika-appearance-icon-subtitle"]) {
        const subEl = prefDoc.getElementById?.(subId);
        if (subEl) subEl.textContent = subtitleText;
      }
    }

    rebrandPreferencesDocument(prefDoc) {
      if (!prefDoc) return;
      try {
        if (prefDoc.title && /firefox\s+(?:developer\s+edition|nightly)/i.test(prefDoc.title)) {
          prefDoc.title = prefDoc.title.replace(
            /(?:Mozilla\s+)?Firefox\s+(?:Developer\s+Edition|Nightly)/gi,
            "Mozaika"
          );
        }

        const aboutBtn = prefDoc.getElementById("category-about-firefox");
        if (aboutBtn) {
          if (aboutBtn.hasAttribute?.("data-l10n-id")) {
            aboutBtn.removeAttribute("data-l10n-id");
          }
          const nameEl = aboutBtn.querySelector?.(".category-name");
          if (nameEl) {
            nameEl.textContent = "About Mozaika";
          } else {
            aboutBtn.textContent = "About Mozaika";
          }
          try {
            const aboutIconUri = this.getBrandLogoUri("resource://mozaika/branding/mozaika-16.png");
            aboutBtn.setAttribute("iconsrc", aboutIconUri);
            if ("iconSrc" in aboutBtn) {
              aboutBtn.iconSrc = aboutIconUri;
            }
            const shadowImg = aboutBtn.shadowRoot?.querySelector?.("img");
            if (shadowImg) {
              shadowImg.src = aboutIconUri;
              shadowImg.style.borderRadius = "4px";
            }
          } catch (_) {}
          if (!aboutBtn._mozaikaAboutBound) {
            aboutBtn._mozaikaAboutBound = true;
            aboutBtn.addEventListener(
              "click",
              (ev) => {
                ev.preventDefault?.();
                ev.stopPropagation?.();
                if (typeof this.win.openAboutDialog === "function") {
                  this.win.openAboutDialog();
                } else {
                  this.win.gMozaikaSpatial?.openMozaikaAboutDialog?.();
                }
              },
              true
            );
          }
        }

        const labsBtn = prefDoc.getElementById("category-experimental");
        if (labsBtn) {
          if (labsBtn.hasAttribute?.("data-l10n-id")) {
            labsBtn.removeAttribute("data-l10n-id");
          }
          const labsName = labsBtn.querySelector?.(".category-name");
          if (labsName) {
            labsName.textContent = "Browser Labs";
          } else if (/firefox/i.test(labsBtn.textContent || "")) {
            labsBtn.textContent = "Browser Labs";
          }
        }

        const helpBtn = prefDoc.getElementById("helpButton");
        if (helpBtn && /firefox/i.test(helpBtn.textContent || "")) {
          if (helpBtn.hasAttribute?.("data-l10n-id")) {
            helpBtn.removeAttribute("data-l10n-id");
          }
          const helpLabel = helpBtn.querySelector?.(".sidebar-footer-label");
          if (helpLabel) {
            helpLabel.textContent = "Browser Support";
          } else {
            helpBtn.textContent = "Browser Support";
          }
        }

        // Selectively rebrand stock Firefox Developer Edition copy to Mozaika inside mainPrefPane,
        // intentionally preserving Firefox identity on Accounts, Sync, Share Firefox, Relay, VPN, Themes & Home.
        const mainPrefPane = prefDoc.getElementById("mainPrefPane");
        if (!mainPrefPane) return;

        const isKeptFirefoxScope = (el) => {
          if (!el || typeof el.closest !== "function") return false;
          if (el.closest("#mozaika-preferences-pane")) return false;
          if (
            el.closest(
              'setting-group[groupid="defaultBrowser"], setting-group[groupid="defaultBrowserSync"], #setDefaultPane, #isDefaultPane, #isNotDefaultPane, #alwaysCheckDefault'
            )
          ) {
            return false;
          }
          if (
            el.closest(
              'setting-group[groupid="fxa"], setting-group[groupid="sync"], setting-group[groupid="mobilePromo"], #noFxaAccount, #fxaSyncStatus, #referrals-link'
            )
          ) {
            return true;
          }
          const selfOrParent = el.closest?.("[id], [data-l10n-id]");
          const marker = `${el.id || ""} ${el.getAttribute?.("data-l10n-id") || ""} ${selfOrParent?.id || ""} ${selfOrParent?.getAttribute?.("data-l10n-id") || ""}`;
          return /(?:^|[-_])(fxa|sync(?!-select)|relay|ipprotection|vpn|share-firefox|referrals|firefox-home|home-firefox|firefox-view|firefox-suggest|addons-themes|pocket)/i.test(
            marker
          );
        };

        const applySelectiveString = (raw, keepFxService) => {
          if (!raw || !/firefox/i.test(raw)) return raw;
          if (keepFxService) {
            return raw.replace(/(?:Mozilla\s+)?Firefox\s+(?:Developer\s+Edition|Nightly|Beta|Developer)/gi, "Firefox");
          }
          let out = raw.replace(
            /(?:Mozilla\s+)?Firefox\s+(?:Developer\s+Edition|Nightly|Beta|Developer)/gi,
            "Mozaika"
          );
          out = out.replace(
            /(?<!Share\s)(?<!Mozilla\s)\bFirefox\b(?!\s+(?:Account|Accounts|Sync|Relay|Home|Suggest|View|VPN|Colorways|themes?|add-?ons?|Multi-Account))/gi,
            "Mozaika"
          );
          return out;
        };

        const rebrandL10nAttrs = (el, keepFxService) => {
          const textAttrs = ["heading", "message", "label", "description", "title", "tooltiptext", "aria-label", "placeholder"];
          let changed = false;
          for (const attr of textAttrs) {
            const val = el.getAttribute?.(attr);
            if (val && /firefox/i.test(val)) {
              const next = applySelectiveString(val, keepFxService);
              if (next !== val) {
                el.setAttribute(attr, next);
                const prop = attr === "aria-label" ? "ariaLabel" : attr;
                if (prop in el) {
                  try { el[prop] = next; } catch (_) {}
                }
                changed = true;
                const l10nAttrs = el.getAttribute?.("data-l10n-attrs");
                if (l10nAttrs) {
                  const kept = l10nAttrs
                    .split(",")
                    .map((s) => s.trim())
                    .filter((s) => s && s !== attr);
                  if (kept.length > 0) {
                    el.setAttribute("data-l10n-attrs", kept.join(","));
                  } else {
                    el.removeAttribute("data-l10n-attrs");
                  }
                }
              }
            }
          }
          if (changed && el.hasAttribute?.("data-l10n-id") && !el.getAttribute?.("data-l10n-attrs")) {
            el.removeAttribute("data-l10n-id");
          }
        };

        // Default Browser promos (#setDefaultPane, #isDefaultPane, #isNotDefaultPane): swap text + Kit illustration to Mozaika
        const brandLogoLarge = this.getBrandLogoUri("resource://mozaika/branding/mozaika-128.png");
        for (const promo of Array.from(
          mainPrefPane.querySelectorAll?.(
            'setting-group[groupid*="defaultBrowser" i] moz-promo, #setDefaultPane, #isDefaultPane, #isNotDefaultPane, moz-promo'
          ) || []
        )) {
          const curImg = promo.getAttribute?.("imagesrc") || promo.imageSrc || "";
          const isDefaultPromo =
            /^(?:setDefaultPane|isDefaultPane|isNotDefaultPane)$/i.test(promo.id || "") ||
            Boolean(promo.closest?.('setting-group[groupid*="defaultBrowser" i]')) ||
            /kit-|illustrations\//i.test(curImg);
          if (!isDefaultPromo) continue;
          rebrandL10nAttrs(promo, false);
          if (!curImg || /kit-|illustrations\/|firefox/i.test(curImg)) {
            try { promo.setAttribute("imagesrc", brandLogoLarge); } catch (_) {}
            try { promo.setAttribute("imagedisplay", "contain"); } catch (_) {}
            if ("imageSrc" in promo) {
              try { promo.imageSrc = brandLogoLarge; } catch (_) {}
            }
            const promoImg = promo.shadowRoot?.querySelector?.("img");
            if (promoImg) {
              if (promoImg.src !== brandLogoLarge) {
                try { promoImg.src = brandLogoLarge; } catch (_) {}
              }
              try {
                promoImg.style.width = "54px";
                promoImg.style.height = "54px";
                promoImg.style.maxWidth = "54px";
                promoImg.style.maxHeight = "54px";
                promoImg.style.objectFit = "contain";
                promoImg.style.borderRadius = "14px";
              } catch (_) {}
            }
          }
          if (!promo._mozaikaDefaultBtnHooked) {
            promo._mozaikaDefaultBtnHooked = true;
            promo.addEventListener?.(
              "click",
              (ev) => {
                if (this._destroyed || !this.win.gMozaikaDefaultBrowser?.openSettings) return;
                const path = ev.composedPath?.() || [ev.target];
                const clickedBtn = path.find(
                  (el) => el?.tagName?.toLowerCase?.() === "button" || el?.id === "setDefaultButton"
                );
                if (!clickedBtn) return;
                ev.preventDefault?.();
                ev.stopPropagation?.();
                this.win.gMozaikaDefaultBrowser.openSettings();
              },
              true
            );
          }
        }
        const rawSetDefaultBtn = prefDoc.getElementById("setDefaultButton");
        if (rawSetDefaultBtn && !rawSetDefaultBtn._mozaikaDefaultBtnHooked) {
          rawSetDefaultBtn._mozaikaDefaultBtnHooked = true;
          rawSetDefaultBtn.addEventListener?.(
            "click",
            (ev) => {
              if (this._destroyed || !this.win.gMozaikaDefaultBrowser?.openSettings) return;
              ev.preventDefault?.();
              ev.stopPropagation?.();
              this.win.gMozaikaDefaultBrowser.openSettings();
            },
            true
          );
        }

        // Walk light DOM controls and text nodes under #mainPrefPane outside Mozaika's own pane
        for (const el of Array.from(mainPrefPane.querySelectorAll?.("*") || [])) {
          if (el.closest?.("#mozaika-preferences-pane")) continue;
          const keepFxService = isKeptFirefoxScope(el);
          rebrandL10nAttrs(el, keepFxService);
        }

        const walker = prefDoc.createTreeWalker?.(mainPrefPane, 4 /* NodeFilter.SHOW_TEXT */);
        if (walker) {
          let node;
          while ((node = walker.nextNode())) {
            const val = node.nodeValue;
            if (!val || !/firefox/i.test(val)) continue;
            const parent = node.parentElement || node.parentNode;
            if (!parent) continue;
            const tag = parent.tagName?.toLowerCase?.() || "";
            if (tag === "script" || tag === "style" || tag === "code") continue;
            if (parent.closest?.("#mozaika-preferences-pane")) continue;
            const keepFxService = isKeptFirefoxScope(parent);
            const next = applySelectiveString(val, keepFxService);
            if (next !== val) {
              node.nodeValue = next;
              if (parent.hasAttribute?.("data-l10n-id")) {
                parent.removeAttribute("data-l10n-id");
              }
            }
          }
        }
      } catch (_) {}
    }

    buildSharedM3VarsCss(tokens) {
      const m3VarDecls = M3_TOKEN_SPECS
        .map(([camel, cssVar]) => `          ${cssVar}: ${tokens[camel]};`)
        .join("\n");
      const logoUri = this.getBrandLogoUri(MOZAIKA_LOGO_URI);
      return `
        :root {
          color-scheme: ${tokens.isDark ? "dark" : "light"} !important;
${m3VarDecls}
          --mozaika-brand-logo-url: url("${logoUri}");
          --background-color-canvas: ${tokens.surface} !important;
          --in-content-page-background: ${tokens.surface} !important;
          --background-color-box: ${tokens.surfaceContainer} !important;
          --background-color-box-info: ${tokens.surfaceContainerLow} !important;
          --in-content-box-background: ${tokens.surfaceContainer} !important;
          --in-content-box-background-odd: ${tokens.surfaceContainerLow} !important;
          --in-content-box-border-color: ${tokens.outlineVariant} !important;
          --border-color: ${tokens.outlineVariant} !important;
          --border-color-card: ${tokens.outlineVariant} !important;
          --border-color-deemphasized: ${tokens.outlineVariant} !important;
          --text-color: ${tokens.onSurface} !important;
          --in-content-page-color: ${tokens.onSurface} !important;
          --text-color-deemphasized: ${tokens.onSurfaceVariant} !important;
          --in-content-deemphasized-text: ${tokens.onSurfaceVariant} !important;
          --color-accent-primary: ${tokens.primary} !important;
          --color-accent-primary-hover: color-mix(in srgb, ${tokens.primary} 88%, ${tokens.onPrimary}) !important;
          --color-accent-primary-active: color-mix(in srgb, ${tokens.primary} 76%, ${tokens.onPrimary}) !important;
          --in-content-accent-color: ${tokens.primary} !important;
          --in-content-primary-button-background: ${tokens.primary} !important;
          --in-content-primary-button-text-color: ${tokens.onPrimary} !important;
          --button-background-color: ${tokens.surfaceContainerHigh} !important;
          --button-background-color-hover: ${tokens.secondaryContainer} !important;
          --button-background-color-active: ${tokens.primaryContainer} !important;
          --button-background-color-primary: ${tokens.primary} !important;
          --button-text-color-primary: ${tokens.onPrimary} !important;
          --button-text-color: ${tokens.onSurface} !important;
          --in-content-button-background: ${tokens.surfaceContainerHigh} !important;
          --in-content-button-background-hover: ${tokens.secondaryContainer} !important;
          --in-content-button-text-color: ${tokens.onSurface} !important;
          --link-color: ${tokens.primary} !important;
          --focus-outline-color: ${tokens.primary} !important;
          --border-radius-small: 10px !important;
          --border-radius-medium: 16px !important;
          --border-radius-large: 22px !important;
          --button-border-radius: 9999px !important;
        }
      `;
    }

    applyThemeToAddonsDocument(addonsDoc) {
      if (!addonsDoc?.documentElement) return;
      try {
        const tokens = this.getThemeTokens(addonsDoc);
        addonsDoc.documentElement.setAttribute("mozaika-theme-dark", tokens.isDark ? "true" : "false");
        addonsDoc.documentElement.setAttribute("mozaika-addons-themed", "true");

        let styleEl = addonsDoc.getElementById("mozaika-addons-theme");
        if (!styleEl) {
          styleEl = this.createHTML(addonsDoc, "style");
          styleEl.id = "mozaika-addons-theme";
          (addonsDoc.head || addonsDoc.documentElement).appendChild(styleEl);
        }
        styleEl.textContent = `
          ${this.buildSharedM3VarsCss(tokens)}
          body {
            background: var(--md-sys-color-surface) !important;
            color: var(--md-sys-color-on-surface) !important;
          }
          #sidebar {
            background: var(--md-sys-color-surface-container-low) !important;
            border-inline-end: 1px solid var(--md-sys-color-outline-variant) !important;
          }
          .category,
          categories-box button.category {
            border-radius: 9999px !important;
            margin-inline: 10px !important;
            padding-inline: 14px !important;
            transition: background-color 140ms ease, color 140ms ease !important;
          }
          .category:hover {
            background: color-mix(in srgb, var(--md-sys-color-on-surface) 8%, transparent) !important;
          }
          .category[selected],
          .category[aria-selected="true"] {
            background: var(--md-sys-color-secondary-container) !important;
            color: var(--md-sys-color-on-secondary-container) !important;
            font-weight: 600 !important;
          }
          .card,
          addon-card .card,
          .addon.card {
            background: var(--md-sys-color-surface-container) !important;
            border: 1px solid var(--md-sys-color-outline-variant) !important;
            border-radius: 20px !important;
            box-shadow: none !important;
            transition: background-color 140ms ease, border-color 140ms ease !important;
          }
          .card:hover,
          addon-card .card:hover {
            background: var(--md-sys-color-surface-container-high) !important;
            border-color: var(--md-sys-color-outline) !important;
          }
          search-addons,
          .sticky-container {
            background: color-mix(in srgb, var(--md-sys-color-surface) 90%, transparent) !important;
            backdrop-filter: blur(16px) !important;
          }
          button:not(.category):not(.tab-button) {
            border-radius: 9999px !important;
          }
          #help-button,
          .sidebar-footer-link[href*="support.mozilla.org"] {
            border-radius: 9999px !important;
          }
          .disco-pane-cta,
          recommended-extensions-section .amo-link-container,
          message-bar[type="info"] a[href*="mozilla.org"] {
            border-radius: 9999px !important;
          }
        `;

        // Scrub visible Firefox text in footer/help links on about:addons
        const helpBtn = addonsDoc.getElementById("help-button");
        if (helpBtn && /firefox/i.test(helpBtn.textContent || "")) {
          helpBtn.removeAttribute("data-l10n-id");
          const lbl = helpBtn.querySelector?.(".sidebar-footer-label");
          if (lbl) lbl.textContent = "Add-ons Help";
          else helpBtn.textContent = "Add-ons Help";
        }
        const prefsBtn = addonsDoc.getElementById("preferencesButton");
        if (prefsBtn && /firefox/i.test(prefsBtn.textContent || "")) {
          prefsBtn.removeAttribute("data-l10n-id");
          const lbl = prefsBtn.querySelector?.(".sidebar-footer-label");
          if (lbl) lbl.textContent = "Mozaika Settings";
          else prefsBtn.textContent = "Mozaika Settings";
        }

        // Replace stock Firefox logo inside <moz-page-nav> shadow DOM on about:addons
        const applyNavLogo = () => {
          const nav = addonsDoc.querySelector("moz-page-nav");
          const sr = nav?.shadowRoot;
          if (!sr) return;
          const logoUri = this.getBrandLogoUri(MOZAIKA_LOGO_URI);
          const logoEl = sr.querySelector(".logo");
          if (logoEl) {
            logoEl.style.setProperty("background-image", `url("${logoUri}")`, "important");
            logoEl.style.setProperty("background-size", "contain", "important");
            logoEl.style.setProperty("border-radius", "6px", "important");
          }
          try {
            const SheetCtor = addonsDoc.defaultView?.CSSStyleSheet;
            if (SheetCtor && Array.isArray(sr.adoptedStyleSheets)) {
              const sheet = new SheetCtor();
              sheet.replaceSync(`
                .logo {
                  background-image: url("${logoUri}") !important;
                  background-size: contain !important;
                  border-radius: 6px !important;
                }
              `);
              sr.adoptedStyleSheets = [...sr.adoptedStyleSheets.filter(s => !s._mozaikaLogo), Object.assign(sheet, { _mozaikaLogo: true })];
            }
          } catch (_) {}
        };
        applyNavLogo();
        addonsDoc.defaultView?.setTimeout?.(applyNavLogo, 200);

        // Style shadow roots of search-addons & categories-box if present
        const searchHost = addonsDoc.querySelector("search-addons");
        if (searchHost?.shadowRoot) {
          let sst = searchHost.shadowRoot.getElementById("mozaika-addons-search-style");
          if (!sst) {
            sst = this.createHTML(addonsDoc, "style");
            sst.id = "mozaika-addons-search-style";
            searchHost.shadowRoot.appendChild(sst);
          }
          sst.textContent = `
            input {
              border-radius: 9999px !important;
              background: var(--md-sys-color-surface-container-high) !important;
              border: 1px solid var(--md-sys-color-outline-variant) !important;
              color: var(--md-sys-color-on-surface) !important;
            }
          `;
        }
      } catch (_) {}
    }

    syncThemeToSidebarDocument(sbDoc) {
      if (!sbDoc?.documentElement) return;
      try {
        const tokens = this.getThemeTokens(sbDoc);
        sbDoc.documentElement.setAttribute("mozaika-theme-dark", tokens.isDark ? "true" : "false");
        sbDoc.documentElement.setAttribute("mozaika-sidebar-themed", "true");

        let styleEl = sbDoc.getElementById("mozaika-sidebar-panel-theme");
        if (!styleEl) {
          styleEl = this.createHTML(sbDoc, "style");
          styleEl.id = "mozaika-sidebar-panel-theme";
          (sbDoc.head || sbDoc.documentElement).appendChild(styleEl);
        }
        styleEl.textContent = `
          ${this.buildSharedM3VarsCss(tokens)}
          :root, html, body, window {
            background: var(--md-sys-color-surface-container-low) !important;
            color: var(--md-sys-color-on-surface) !important;
          }
          #sidebar-search-container {
            padding: 10px 10px 8px 10px !important;
            background: transparent !important;
          }
          #search-box,
          moz-input-search {
            --input-border-radius: 9999px !important;
            border-radius: 9999px !important;
          }
          tree.sidebar-placesTree {
            background: transparent !important;
            color: var(--md-sys-color-on-surface) !important;
            border: none !important;
            margin: 0 6px 8px 6px !important;
          }
          treechildren::-moz-tree-row {
            min-height: 30px !important;
            border-radius: 10px !important;
            margin-inline: 2px !important;
          }
          treechildren::-moz-tree-row(hover) {
            background-color: color-mix(in srgb, var(--md-sys-color-on-surface) 8%, transparent) !important;
          }
          treechildren::-moz-tree-row(selected) {
            background-color: var(--md-sys-color-secondary-container) !important;
          }
          treechildren::-moz-tree-cell-text(selected) {
            color: var(--md-sys-color-on-secondary-container) !important;
            font-weight: 600 !important;
          }
        `;

        // Polish Revamp <sidebar-history> / <sidebar-bookmarks> Shadow DOM (CSP-safe adoptedStyleSheets + DOM cleanup)
        const polishSidebarShadow = () => {
          const sh = sbDoc.querySelector("sidebar-history, sidebar-bookmarks");
          const sr = sh?.shadowRoot;
          if (!sr) return;
          try {
            const SheetCtor = sbDoc.defaultView?.CSSStyleSheet;
            if (SheetCtor && Array.isArray(sr.adoptedStyleSheets)) {
              const sheet = new SheetCtor();
              sheet.replaceSync(`
                .sidebar-panel {
                  background: var(--md-sys-color-surface-container-low) !important;
                  color: var(--md-sys-color-on-surface) !important;
                }
                .options-container {
                  padding: 8px 10px !important;
                  gap: 8px !important;
                }
                moz-card,
                .card {
                  --card-background-color: var(--md-sys-color-surface-container) !important;
                  --card-border-color: var(--md-sys-color-outline-variant) !important;
                  --border-radius-medium: 16px !important;
                }
                moz-promo,
                moz-promo.import-history-promo {
                  display: none !important;
                }
                moz-input-search {
                  --input-border-radius: 9999px !important;
                }
              `);
              sr.adoptedStyleSheets = [
                ...sr.adoptedStyleSheets.filter((s) => !s._mozaikaSidebarSheet),
                Object.assign(sheet, { _mozaikaSidebarSheet: true }),
              ];
            }
          } catch (_) {}

          // Hide Firefox import promo banner directly
          for (const promo of sr.querySelectorAll("moz-promo")) {
            promo.hidden = true;
            promo.style.setProperty("display", "none", "important");
          }

          // Clean fox illustration & Firefox branding inside fxview-empty-state shadowRoot
          const empty = sr.querySelector("fxview-empty-state");
          const esr = empty?.shadowRoot;
          if (esr) {
            const imgWrap = esr.querySelector(".image-container");
            if (imgWrap) {
              imgWrap.hidden = true;
              imgWrap.style.setProperty("display", "none", "important");
            }
            for (const p of esr.querySelectorAll(".description, .header, span, p")) {
              if (p.textContent && /firefox/i.test(p.textContent)) {
                p.removeAttribute?.("data-l10n-id");
                const walker = sbDoc.createTreeWalker(p, sbDoc.defaultView?.NodeFilter?.SHOW_TEXT || 4);
                let tn;
                while ((tn = walker.nextNode())) {
                  if (tn.nodeValue && /firefox/i.test(tn.nodeValue)) {
                    tn.nodeValue = tn.nodeValue.replace(
                      /(?:Mozilla\s+)?Firefox(?:\s+Developer\s+Edition|\s+Nightly)?/gi,
                      "Mozaika"
                    );
                  }
                }
              }
            }
          }
        };

        polishSidebarShadow();
        const shEl = sbDoc.querySelector("sidebar-history, sidebar-bookmarks");
        if (shEl) {
          try {
            shEl.updateComplete?.then?.(polishSidebarShadow);
          } catch (_) {}
          if (shEl.shadowRoot && !shEl._mozaikaShadowObs && sbDoc.defaultView?.MutationObserver) {
            shEl._mozaikaShadowObs = new sbDoc.defaultView.MutationObserver(polishSidebarShadow);
            shEl._mozaikaShadowObs.observe(shEl.shadowRoot, { childList: true, subtree: true });
          }
          sbDoc.defaultView?.setTimeout?.(polishSidebarShadow, 200);
          sbDoc.defaultView?.setTimeout?.(polishSidebarShadow, 550);
        }
      } catch (_) {}
    }

    syncThemeToPlacesWindow(placesWin) {
      if (!placesWin?.document?.documentElement) return;
      try {
        const pdoc = placesWin.document;
        const tokens = this.getThemeTokens(pdoc);
        pdoc.documentElement.setAttribute("mozaika-theme-dark", tokens.isDark ? "true" : "false");
        pdoc.documentElement.setAttribute("mozaika-places-themed", "true");
        if (pdoc.title && /firefox/i.test(pdoc.title)) {
          pdoc.title = pdoc.title.replace(/(?:Mozilla\s+)?Firefox(?:\s+Developer\s+Edition|\s+Nightly)?/gi, "Mozaika");
        }
        let styleEl = pdoc.getElementById("mozaika-places-theme");
        if (!styleEl) {
          styleEl = this.createHTML(pdoc, "style");
          styleEl.id = "mozaika-places-theme";
          (pdoc.head || pdoc.documentElement).appendChild(styleEl);
        }
        styleEl.textContent = `
          ${this.buildSharedM3VarsCss(tokens)}
          #places, #placesView {
            background: var(--md-sys-color-surface) !important;
            color: var(--md-sys-color-on-surface) !important;
          }
          #placesToolbox, #placesToolbar {
            background: var(--md-sys-color-surface-container-low) !important;
            color: var(--md-sys-color-on-surface) !important;
            border-bottom: 1px solid var(--md-sys-color-outline-variant) !important;
            padding: 6px 10px !important;
          }
          #placesToolbar toolbarbutton,
          #placesMenu menu {
            border-radius: 9999px !important;
            color: var(--md-sys-color-on-surface) !important;
          }
          #placesList {
            background: var(--md-sys-color-surface-container-low) !important;
            color: var(--md-sys-color-on-surface) !important;
            border-inline-end: 1px solid var(--md-sys-color-outline-variant) !important;
          }
          #placeContent, #detailsPane {
            background: var(--md-sys-color-surface) !important;
            color: var(--md-sys-color-on-surface) !important;
          }
          #detailsPane {
            border-top: 1px solid var(--md-sys-color-outline-variant) !important;
            background: var(--md-sys-color-surface-container-low) !important;
          }
          treechildren::-moz-tree-row(hover) {
            background-color: color-mix(in srgb, var(--md-sys-color-on-surface) 8%, transparent) !important;
          }
          treechildren::-moz-tree-row(selected) {
            background-color: var(--md-sys-color-secondary-container) !important;
          }
          treechildren::-moz-tree-cell-text(selected) {
            color: var(--md-sys-color-on-secondary-container) !important;
          }
        `;
      } catch (_) {}
    }

    applyThemeToSystemAboutDocument(sysDoc) {
      if (!sysDoc?.documentElement) return;
      try {
        const tokens = this.getThemeTokens(sysDoc);
        const href = String(sysDoc.location?.href || sysDoc.documentURI || "").toLowerCase();
        sysDoc.documentElement.setAttribute("mozaika-theme-dark", tokens.isDark ? "true" : "false");
        sysDoc.documentElement.setAttribute("mozaika-system-about-themed", "true");

        let styleEl = sysDoc.getElementById("mozaika-system-about-theme");
        if (!styleEl) {
          styleEl = this.createHTML(sysDoc, "style");
          styleEl.id = "mozaika-system-about-theme";
          (sysDoc.head || sysDoc.documentElement).appendChild(styleEl);
        }
        styleEl.textContent = `
          ${this.buildSharedM3VarsCss(tokens)}
          :root, html, window, :root > body {
            background-color: var(--md-sys-color-surface) !important;
            color: var(--md-sys-color-on-surface) !important;
            font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif !important;
          }
          /* Full-tab Downloads (about:downloads) */
          #contentAreaDownloadsView {
            background-color: var(--md-sys-color-surface) !important;
            padding: 20px 28px !important;
          }
          #contentAreaDownloadsView #downloadsListBox {
            background-color: var(--md-sys-color-surface-container-low) !important;
            border: 1px solid var(--md-sys-color-outline-variant) !important;
            border-radius: 22px !important;
            padding: 10px !important;
            max-width: 960px !important;
            margin-inline: auto !important;
            width: 100% !important;
          }
          #contentAreaDownloadsView #downloadsListBox > richlistitem.download-state {
            border-radius: 14px !important;
            margin-block: 4px !important;
            padding: 8px 12px !important;
            background-color: var(--md-sys-color-surface-container) !important;
            border: 1px solid transparent !important;
          }
          #contentAreaDownloadsView #downloadsListBox > richlistitem.download-state:hover {
            background-color: var(--md-sys-color-surface-container-high) !important;
          }
          #contentAreaDownloadsView #downloadsListBox > richlistitem.download-state[selected] {
            background-color: var(--md-sys-color-secondary-container) !important;
            color: var(--md-sys-color-on-secondary-container) !important;
          }
          #downloadsListEmptyDescription {
            color: var(--md-sys-color-on-surface-variant) !important;
            font-size: 14px !important;
          }

          /* Shared Material You cards, inputs, tables, and buttons for system about: pages */
          button:not(.tab-button):not(.close-icon),
          input[type="button"],
          input[type="submit"] {
            border-radius: 9999px !important;
          }
          button.primary,
          button[autofocus].primary {
            background-color: var(--md-sys-color-primary) !important;
            color: var(--md-sys-color-on-primary) !important;
            border: none !important;
            font-weight: 600 !important;
          }
          input[type="text"],
          input[type="search"],
          #about-config-search,
          #search-bar {
            border-radius: 9999px !important;
            background-color: var(--md-sys-color-surface-container-high) !important;
            border: 1px solid var(--md-sys-color-outline-variant) !important;
            color: var(--md-sys-color-on-surface) !important;
            padding: 8px 16px !important;
          }
          input[type="text"]:focus,
          input[type="search"]:focus,
          #about-config-search:focus {
            border-color: var(--md-sys-color-primary) !important;
            outline: 2px solid color-mix(in srgb, var(--md-sys-color-primary) 28%, transparent) !important;
          }
          table,
          #prefs,
          #process-table {
            background-color: var(--md-sys-color-surface-container) !important;
            border: 1px solid var(--md-sys-color-outline-variant) !important;
            border-radius: 18px !important;
            overflow: hidden !important;
            border-collapse: separate !important;
            border-spacing: 0 !important;
          }
          th,
          th.column,
          table th {
            background-color: var(--md-sys-color-surface-container-high) !important;
            color: var(--md-sys-color-on-surface) !important;
            border-color: var(--md-sys-color-outline-variant) !important;
            font-weight: 600 !important;
          }
          td {
            border-color: var(--md-sys-color-outline-variant) !important;
            color: var(--md-sys-color-on-surface) !important;
          }
          tr:nth-child(odd) {
            background-color: var(--md-sys-color-surface-container-low) !important;
          }
          .container,
          .page-subtitle,
          #action-box,
          .profile-box,
          .section,
          #warning-container {
            border-radius: 22px !important;
          }
          #action-box,
          .profile-box,
          .section {
            background-color: var(--md-sys-color-surface-container) !important;
            border: 1px solid var(--md-sys-color-outline-variant) !important;
            padding: 18px 22px !important;
          }
          /* about:config warning gate card */
          :root > body .container:has(#warningButton),
          #warning-container {
            background-color: var(--md-sys-color-surface-container) !important;
            border: 1px solid var(--md-sys-color-outline-variant) !important;
            padding: 32px 36px !important;
          }
          /* about:processes replace stock Firefox icon on browser/about rows */
          .favicon[style*="chrome://branding/content/icon"] {
            background-image: var(--mozaika-brand-logo-url, url("resource://mozaika/branding/mozaika-16.png")) !important;
            border-radius: 4px !important;
          }
          /* about:about clean grid */
          ul.columns {
            background-color: var(--md-sys-color-surface-container) !important;
            border: 1px solid var(--md-sys-color-outline-variant) !important;
            border-radius: 20px !important;
            padding: 20px 28px !important;
          }
          a {
            color: var(--md-sys-color-primary) !important;
          }
        `;

        // Scrub visible Firefox prose headings/descriptions on non-technical areas (never touching pref keys or diagnostics tables)
        const scrubProse = () => {
          if (href.startsWith("about:config")) {
            // Only scrub warning page text (never preference keys/values)
            const warnNodes = sysDoc.querySelectorAll(
              ".title-text, #warningText, .container p, .button-container button, .checkbox-container label"
            );
            for (const el of warnNodes) {
              if (el.textContent && /firefox/i.test(el.textContent)) {
                el.removeAttribute?.("data-l10n-id");
                el.textContent = el.textContent.replace(
                  /(?:Mozilla\s+)?Firefox(?:\s+Developer\s+Edition|\s+Nightly)?/gi,
                  "Mozaika"
                );
              }
            }
          } else if (href.startsWith("about:processes")) {
            const tbody = sysDoc.getElementById("process-tbody");
            const scrubRows = () => {
              if (!tbody) return;
              for (const el of tbody.querySelectorAll(".name, td.name")) {
                if (el.textContent && /firefox/i.test(el.textContent)) {
                  const walker = sysDoc.createTreeWalker(el, sysDoc.defaultView?.NodeFilter?.SHOW_TEXT || 4);
                  let tn;
                  while ((tn = walker.nextNode())) {
                    if (tn.nodeValue && /firefox/i.test(tn.nodeValue)) {
                      tn.nodeValue = tn.nodeValue.replace(
                        /(?:Mozilla\s+)?Firefox(?:\s+Developer\s+Edition|\s+Nightly)?/gi,
                        "Mozaika Browser"
                      );
                    }
                  }
                }
              }
              const brandIcon16 = this.getBrandLogoUri("resource://mozaika/branding/mozaika-16.png");
              for (const fav of tbody.querySelectorAll(".favicon, img")) {
                const bg = fav.style?.backgroundImage || "";
                const src = fav.getAttribute?.("src") || "";
                if (bg.includes("chrome://branding/content/icon") || fav.getAttribute?.("mozaika-brand-fav") === "true") {
                  fav.setAttribute?.("mozaika-brand-fav", "true");
                  fav.style.setProperty("background-image", `url("${brandIcon16}")`, "important");
                }
                if (src.includes("chrome://branding/content/icon") || fav.getAttribute?.("mozaika-brand-src") === "true") {
                  fav.setAttribute?.("mozaika-brand-src", "true");
                  fav.setAttribute("src", brandIcon16);
                }
              }
            };
            scrubRows();
            if (tbody && !tbody._mozaikaProcObs && sysDoc.defaultView?.MutationObserver) {
              tbody._mozaikaProcObs = new sysDoc.defaultView.MutationObserver(scrubRows);
              tbody._mozaikaProcObs.observe(tbody, { childList: true, subtree: true });
            }
          } else if (
            href.startsWith("about:support") ||
            href.startsWith("about:profiles") ||
            href.startsWith("about:about") ||
            href.startsWith("about:sessionrestore") ||
            href.startsWith("about:welcomeback")
          ) {
            const proseSel = "h1, h2, .page-subtitle, #action-box h3, #action-box p, #action-box button, .info-box p, .title-text, #errorLongDesc";
            for (const el of sysDoc.querySelectorAll(proseSel)) {
              if (el.textContent && /firefox/i.test(el.textContent)) {
                el.removeAttribute?.("data-l10n-id");
                const walker = sysDoc.createTreeWalker(el, sysDoc.defaultView?.NodeFilter?.SHOW_TEXT || 4);
                let tn;
                while ((tn = walker.nextNode())) {
                  if (tn.nodeValue && /firefox/i.test(tn.nodeValue)) {
                    tn.nodeValue = tn.nodeValue.replace(
                      /(?:Mozilla\s+)?Firefox(?:\s+Developer\s+Edition|\s+Nightly)?/gi,
                      "Mozaika"
                    );
                  }
                }
              }
            }
          }
        };
        scrubProse();
        try {
          sysDoc.l10n?.ready?.then?.(scrubProse);
        } catch (_) {}
        sysDoc.defaultView?.setTimeout?.(scrubProse, 250);
      } catch (_) {}
    }

    applyThemeToChromeDialogDocument(dialogDoc) {
      if (!dialogDoc?.documentElement) return;
      try {
        const tokens = this.getThemeTokens(dialogDoc);
        dialogDoc.documentElement.setAttribute("mozaika-theme-dark", tokens.isDark ? "true" : "false");
        dialogDoc.documentElement.setAttribute("mozaika-dialog-themed", "true");

        let styleEl = dialogDoc.getElementById("mozaika-chrome-dialog-theme");
        if (!styleEl) {
          styleEl = this.createHTML(dialogDoc, "style");
          styleEl.id = "mozaika-chrome-dialog-theme";
          (dialogDoc.head || dialogDoc.documentElement).appendChild(styleEl);
        }
        styleEl.textContent = `
          ${this.buildSharedM3VarsCss(tokens)}
          :root, window, dialog {
            background-color: var(--md-sys-color-surface-container) !important;
            color: var(--md-sys-color-on-surface) !important;
            font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif !important;
          }
          #titleCropper, #infoTitle {
            font-weight: 700 !important;
            color: var(--md-sys-color-on-surface) !important;
          }
          #infoBody {
            color: var(--md-sys-color-on-surface-variant) !important;
            line-height: 1.5 !important;
          }
          input[type="text"],
          input[type="password"],
          #loginTextbox,
          #password1Textbox {
            border-radius: 12px !important;
            background-color: var(--md-sys-color-surface-container-low) !important;
            border: 1px solid var(--md-sys-color-outline-variant) !important;
            color: var(--md-sys-color-on-surface) !important;
            padding: 8px 12px !important;
          }
          input:focus {
            border-color: var(--md-sys-color-primary) !important;
            outline: 2px solid color-mix(in srgb, var(--md-sys-color-primary) 28%, transparent) !important;
          }
          button {
            border-radius: 9999px !important;
            padding: 7px 18px !important;
            font-weight: 600 !important;
          }
          button[default="true"],
          button[dlgtype="accept"] {
            background-color: var(--md-sys-color-primary) !important;
            color: var(--md-sys-color-on-primary) !important;
            border: none !important;
          }
          button[dlgtype="cancel"],
          button[dlgtype="extra1"] {
            background-color: var(--md-sys-color-surface-container-high) !important;
            color: var(--md-sys-color-on-surface) !important;
            border: 1px solid var(--md-sys-color-outline-variant) !important;
          }
        `;

        // Also style shadow DOM buttons inside <dialog> element
        const dlgEl = dialogDoc.querySelector("dialog");
        const sr = dlgEl?.shadowRoot;
        if (sr) {
          try {
            const SheetCtor = dialogDoc.defaultView?.CSSStyleSheet;
            if (SheetCtor && Array.isArray(sr.adoptedStyleSheets)) {
              const sheet = new SheetCtor();
              sheet.replaceSync(`
                button {
                  border-radius: 9999px !important;
                  padding: 7px 18px !important;
                  font-weight: 600 !important;
                }
                button[dlgtype="accept"] {
                  background-color: var(--md-sys-color-primary, #bdc2ff) !important;
                  color: var(--md-sys-color-on-primary, #262b61) !important;
                  border: none !important;
                }
                button[dlgtype="cancel"],
                button[dlgtype="extra1"] {
                  background-color: var(--md-sys-color-surface-container-high, #29292f) !important;
                  color: var(--md-sys-color-on-surface, #e4e1e9) !important;
                  border: 1px solid var(--md-sys-color-outline-variant, rgba(255,255,255,0.14)) !important;
                }
              `);
              sr.adoptedStyleSheets = [
                ...sr.adoptedStyleSheets.filter((s) => !s._mozaikaDlgSheet),
                Object.assign(sheet, { _mozaikaDlgSheet: true }),
              ];
            }
          } catch (_) {}
        }

        // Scrub "Firefox" from dialog titles/body copy
        for (const el of dialogDoc.querySelectorAll("#titleCropper, #infoTitle, #infoBody")) {
          if (el.textContent && /firefox/i.test(el.textContent)) {
            el.textContent = el.textContent.replace(
              /(?:Mozilla\s+)?Firefox(?:\s+Developer\s+Edition|\s+Nightly)?/gi,
              "Mozaika"
            );
          }
        }
      } catch (_) {}
    }

    syncThemeToOpenPreferences() {
      if (this._destroyed || !this.win.gBrowser?.tabs) return;
      for (const tab of this.win.gBrowser.tabs) {
        if (this.isLazyTab(tab)) continue;
        const spec = tab.linkedBrowser?.currentURI?.spec || "";
        if (this.isPreferencesUrl(spec)) {
          const prefDoc = tab.linkedBrowser?.contentDocument;
          if (prefDoc) {
            this.applyThemeToPreferencesDocument(prefDoc);
            this.rebrandPreferencesDocument(prefDoc);
            this.updateThemePreview(prefDoc, this.getTheme());
            this.syncPaneControls(prefDoc);
          }
        } else if (this.isAddonsUrl(spec)) {
          const addonsDoc = tab.linkedBrowser?.contentDocument;
          if (addonsDoc) {
            this.applyThemeToAddonsDocument(addonsDoc);
          }
        } else if (this.isSystemAboutUrl(spec)) {
          const sysDoc = tab.linkedBrowser?.contentDocument;
          if (sysDoc) {
            this.applyThemeToSystemAboutDocument(sysDoc);
          }
        }
      }
      this.syncActiveSidebarTheme();
      try {
        const aboutEnum = Services?.wm?.getEnumerator?.("Mozaika:About");
        const dynUri = this.getBrandLogoUri("resource://mozaika/branding/mozaika-128.png");
        while (aboutEnum?.hasMoreElements?.()) {
          const aw = aboutEnum.getNext();
          const badge = aw?.document?.querySelector?.(".about-badge");
          if (badge && badge.src !== dynUri) badge.src = dynUri;
        }
      } catch (_) {}
      try {
        const winEnum = Services?.wm?.getEnumerator?.("Places:Organizer");
        while (winEnum?.hasMoreElements?.()) {
          const pw = winEnum.getNext();
          if (pw && !pw.closed) {
            this.syncThemeToPlacesWindow(pw);
          }
        }
      } catch (_) {}
    }

    injectIntoPreferencesDocument(prefDoc, prefWin, urlHint = "") {
      if (!prefDoc) return;

      // 1. De-bloat about:preferences if debloat is enabled
      this.win.gMozaikaDebloat?.debloatAboutPreferences?.();

      const categories = prefDoc.getElementById("categories");
      const mainPrefPane = prefDoc.getElementById("mainPrefPane");
      if (!categories || !mainPrefPane) return;

      // Apply Mozaika active Material You theme to about:preferences (:root, cards, buttons)
      this.applyThemeToPreferencesDocument(prefDoc);
      this.rebrandPreferencesDocument(prefDoc);

      // 2. Register paneMozaika with Firefox's gCategoryInits if present
      if (prefWin) {
        try {
          if (typeof prefWin.register_module === "function") {
            prefWin.register_module("paneMozaika", { init() {} });
          } else if (prefWin.gCategoryInits && typeof prefWin.gCategoryInits.set === "function") {
            if (!prefWin.gCategoryInits.has("paneMozaika")) {
              prefWin.gCategoryInits.set("paneMozaika", { _initted: true, init() {} });
            }
          }
        } catch (_) {}
      }

      // 3. Inject scoped CSS for Mozaika Preferences Pane
      if (!prefDoc.getElementById("mozaika-pref-styles")) {
        const styleEl = this.createHTML(prefDoc, "style");
        styleEl.id = "mozaika-pref-styles";
        styleEl.textContent = `
          #category-mozaika .category-icon {
            list-style-image: url("${MOZAIKA_CATEGORY_SVG}");
          }
          #mozaika-preferences-pane {
            display: flex;
            flex-direction: column;
            gap: 16px;
            padding: 0 0 48px 0;
            color: var(--text-color, var(--in-content-page-color, #f4f4f5));
          }
          #mozaika-preferences-pane[hidden="true"],
          #mozaika-preferences-pane[hidden],
          :root:not([mozaika-active-pane="paneMozaika"]) #mozaika-preferences-pane {
            display: none !important;
          }
          :root[mozaika-active-pane="paneMozaika"] #mainPrefPane > *:not(#mozaika-preferences-pane),
          :root[mozaika-active-pane="paneMozaika"] #mainPrefPane > [data-category]:not([data-category="paneMozaika"]),
          :root[mozaika-active-pane="paneMozaika"] #mainPrefPane > setting-group:not([data-category="paneMozaika"]),
          :root[mozaika-active-pane="paneMozaika"] #mainPrefPane > groupbox:not([data-category="paneMozaika"]) {
            display: none !important;
          }
          .mozaika-pref-header-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin: 0 0 4px 0;
            padding-bottom: 12px;
            border-bottom: 1px solid var(--border-color, rgba(255, 255, 255, 0.08));
          }
          .mozaika-pref-title {
            font-family: inherit;
            font-size: 24px;
            font-weight: 700;
            letter-spacing: -0.015em;
            margin: 0 0 4px 0;
            color: var(--in-content-page-color, inherit);
          }
          .mozaika-pref-desc {
            font-family: inherit;
            font-size: 13px;
            color: var(--in-content-deemphasized-text, inherit);
            margin: 0;
          }

          /* Material 3 Button Toggle Sliders (Switches) */
          .mozaika-m3-switch {
            position: relative;
            display: inline-flex;
            align-items: center;
            width: 46px;
            height: 26px;
            flex-shrink: 0;
            cursor: pointer;
            user-select: none;
          }
          .mozaika-m3-switch input[type="checkbox"] {
            position: absolute;
            opacity: 0;
            width: 0;
            height: 0;
            margin: 0;
            pointer-events: none;
          }
          .mozaika-m3-switch-track {
            position: absolute;
            inset: 0;
            border-radius: 9999px;
            background-color: var(--md-sys-color-surface-container-highest, rgba(128, 128, 128, 0.24));
            border: 1.5px solid var(--md-sys-color-outline, rgba(128, 128, 128, 0.55));
            transition: background-color 200ms cubic-bezier(0.2, 0, 0, 1),
                        border-color 200ms cubic-bezier(0.2, 0, 0, 1),
                        box-shadow 200ms cubic-bezier(0.2, 0, 0, 1);
            box-sizing: border-box;
          }
          .mozaika-m3-switch-thumb {
            position: absolute;
            top: 3px;
            left: 3px;
            width: 18px;
            height: 18px;
            border-radius: 50%;
            background-color: var(--md-sys-color-outline, #91909a);
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
            transition: transform 200ms cubic-bezier(0.2, 0, 0, 1),
                        background-color 200ms cubic-bezier(0.2, 0, 0, 1);
          }
          .mozaika-m3-switch input:checked + .mozaika-m3-switch-track {
            background-color: var(--md-sys-color-primary, #818cf8);
            border-color: var(--md-sys-color-primary, #818cf8);
          }
          .mozaika-m3-switch input:checked + .mozaika-m3-switch-track .mozaika-m3-switch-thumb {
            transform: translateX(20px);
            background-color: var(--md-sys-color-on-primary, #ffffff);
          }
          .mozaika-m3-switch:hover .mozaika-m3-switch-track {
            border-color: var(--md-sys-color-outline, rgba(128, 128, 128, 0.7));
          }
          .mozaika-m3-switch input:focus-visible + .mozaika-m3-switch-track {
            outline: 2px solid var(--md-sys-color-outline, rgba(128, 128, 128, 0.6));
            outline-offset: 2px;
          }

          /* Material 3 Range Slider & Badge */
          .mozaika-m3-slider {
            appearance: none;
            -webkit-appearance: none;
            width: 100%;
            height: 6px;
            border-radius: 9999px;
            background: var(--md-sys-color-surface-container-highest, rgba(128, 128, 128, 0.24));
            outline: none;
            cursor: pointer;
            accent-color: var(--md-sys-color-primary, #818cf8);
            transition: background-color 160ms ease;
          }
          .mozaika-m3-slider::-webkit-slider-thumb {
            appearance: none;
            -webkit-appearance: none;
            width: 18px;
            height: 18px;
            border-radius: 50%;
            background: var(--md-sys-color-primary, #818cf8);
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.28);
            cursor: pointer;
            border: 2px solid var(--md-sys-color-surface-container, #1f1f25);
            transition: transform 120ms ease;
          }
          .mozaika-m3-slider::-webkit-slider-thumb:hover {
            transform: scale(1.12);
          }
          .mozaika-m3-slider:disabled,
          .mozaika-m3-slider:disabled::-moz-range-thumb,
          .mozaika-m3-slider:disabled::-webkit-slider-thumb,
          .mozaika-pref-blur-intensity-btn:disabled {
            cursor: default;
            pointer-events: none;
          }
          .mozaika-slider-badge {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            padding: 3px 10px;
            border-radius: 9999px;
            font-size: 11.5px;
            font-weight: 600;
            background: var(--md-sys-color-surface-container-high, rgba(128, 128, 128, 0.16));
            color: var(--md-sys-color-on-surface, inherit);
            border: none;
            min-width: 44px;
            text-align: center;
            box-sizing: border-box;
          }

          /* Android Settings Subpages */
          .mozaika-pref-subpage {
            display: flex;
            flex-direction: column;
            gap: 16px;
          }
          .mozaika-pref-subpage-header {
            display: flex;
            align-items: center;
            gap: 12px;
            margin: 2px 0 8px 0;
            padding-bottom: 12px;
            border-bottom: 1px solid var(--md-sys-color-outline-variant, var(--border-color, rgba(128, 128, 128, 0.18)));
          }
          .mozaika-pref-subpage-title {
            font-family: inherit;
            font-size: 18px;
            font-weight: 700;
            margin: 0;
            color: var(--text-color, var(--in-content-page-color, inherit));
          }
          .mozaika-pref-subpage-desc {
            font-family: inherit;
            font-size: 12.5px;
            color: var(--text-color-deemphasized, var(--in-content-deemphasized-text, inherit));
            margin: 2px 0 0 0;
          }

          /* =========================================================================
             Material 3 Expressive Segmented Settings Lists (Android Settings Style)
             ========================================================================= */

          .mozaika-pref-section {
            display: flex;
            flex-direction: column;
            width: 100%;
            margin-bottom: 20px;
            box-sizing: border-box;
          }
          .mozaika-pref-section[hidden],
          #mozaika-pref-active-palette-section[hidden] {
            display: none !important;
          }

          .mozaika-pref-section-title {
            font-family: inherit;
            font-size: 13px;
            font-weight: 600;
            color: var(--md-sys-color-on-surface-variant, var(--text-color-deemphasized, inherit));
            padding-left: 16px;
            margin: 0 0 8px 0;
            letter-spacing: 0.02em;
            line-height: 1.3;
            user-select: none;
            text-transform: none;
          }

          /* Segmented Gap (No Borders): Stack items vertically with 2px gap */
          .mozaika-pref-segmented-group,
          .mozaika-pref-group {
            display: flex;
            flex-direction: column;
            gap: 2px;
            width: 100%;
            box-sizing: border-box;
            background: transparent;
            border: none;
          }

          /* Full-width horizontal rectangle with elevated surface container */
          .mozaika-pref-segmented-item,
          .mozaika-pref-hub-card {
            font-family: inherit;
            color: var(--md-sys-color-on-surface, var(--text-color, inherit));
            position: relative;
            display: flex;
            flex-direction: row;
            align-items: center;
            justify-content: space-between;
            gap: 16px;
            padding: 16px 20px;
            background-color: var(--background-color-box, var(--md-sys-color-surface-container));
            border: none !important;
            border-radius: 4px;
            box-sizing: border-box;
            transition: background-color 140ms ease, color 140ms ease, transform 120ms ease;
            user-select: none;
            width: 100%;
          }

          /* Dynamic Corner Radius */
          .mozaika-pref-segmented-item:first-child,
          .mozaika-pref-hub-card:first-child {
            border-top-left-radius: 24px !important;
            border-top-right-radius: 24px !important;
            border-bottom-left-radius: 4px !important;
            border-bottom-right-radius: 4px !important;
          }

          .mozaika-pref-segmented-item:last-child,
          .mozaika-pref-hub-card:last-child {
            border-bottom-left-radius: 24px !important;
            border-bottom-right-radius: 24px !important;
            border-top-left-radius: 4px !important;
            border-top-right-radius: 4px !important;
          }

          .mozaika-pref-segmented-item:only-child,
          .mozaika-pref-hub-card:only-child {
            border-radius: 24px !important;
          }

          /* Interactive Ripple / Hover State - Uses Mozaika M3 Secondary Container */
          .mozaika-pref-segmented-item.clickable,
          .mozaika-pref-hub-card,
          label.mozaika-pref-segmented-item {
            cursor: pointer;
          }

          .mozaika-pref-segmented-item.clickable:hover,
          .mozaika-pref-hub-card:hover,
          .mozaika-pref-btn-toggle-item:hover,
          label.mozaika-pref-segmented-item:hover {
            background-color: var(--button-background-color-hover, var(--md-sys-color-secondary-container)) !important;
            color: var(--button-text-color-hover, var(--md-sys-color-on-secondary-container)) !important;
          }
          .mozaika-pref-segmented-item.clickable:hover .mozaika-pref-item-title,
          .mozaika-pref-hub-card:hover .mozaika-pref-item-title,
          .mozaika-pref-btn-toggle-item:hover .mozaika-pref-item-title,
          label.mozaika-pref-segmented-item:hover .mozaika-pref-item-title,
          .mozaika-pref-hub-card:hover .mozaika-pref-chevron {
            color: var(--button-text-color-hover, var(--md-sys-color-on-secondary-container)) !important;
          }
          .mozaika-pref-segmented-item.clickable:hover .mozaika-pref-item-subtitle,
          .mozaika-pref-hub-card:hover .mozaika-pref-item-subtitle,
          .mozaika-pref-btn-toggle-item:hover .mozaika-pref-item-subtitle,
          label.mozaika-pref-segmented-item:hover .mozaika-pref-item-subtitle {
            color: color-mix(in srgb, var(--button-text-color-hover, var(--md-sys-color-on-secondary-container)) 82%, transparent) !important;
          }

          .mozaika-pref-segmented-item.clickable:active,
          .mozaika-pref-hub-card:active,
          .mozaika-pref-btn-toggle-item:active,
          label.mozaika-pref-segmented-item:active {
            background-color: var(--button-background-color-active, var(--md-sys-color-primary-container)) !important;
            color: var(--button-text-color-active, var(--md-sys-color-on-primary-container)) !important;
            transform: scale(0.996);
          }

          /* Row Anatomy: Leading 24px Icon */
          .mozaika-pref-item-leading {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 24px;
            height: 24px;
            font-size: 20px;
            line-height: 1;
            flex-shrink: 0;
          }

          /* Row Anatomy: Center Content Column */
          .mozaika-pref-item-center {
            display: flex;
            flex-direction: column;
            gap: 3px;
            flex: 1 1 auto;
            min-width: 0;
          }

          .mozaika-pref-item-title {
            font-family: inherit;
            font-size: 15px;
            font-weight: 500;
            color: var(--md-sys-color-on-surface, var(--in-content-page-color, inherit));
            letter-spacing: -0.01em;
            line-height: 1.25;
          }

          .mozaika-pref-item-subtitle {
            font-family: inherit;
            font-size: 13px;
            font-weight: 400;
            color: var(--md-sys-color-on-surface-variant, var(--in-content-deemphasized-text, inherit));
            line-height: 1.35;
            margin: 0;
          }

          /* Row Anatomy: Trailing Controls */
          .mozaika-pref-item-trailing {
            display: flex;
            align-items: center;
            gap: 12px;
            flex-shrink: 0;
          }

          .mozaika-pref-chevron {
            font-family: inherit;
            font-size: 20px;
            line-height: 1;
            color: var(--md-sys-color-on-surface-variant, var(--in-content-deemphasized-text, inherit));
            transition: transform 140ms ease, color 140ms ease;
          }

          .mozaika-pref-hub-card:hover .mozaika-pref-chevron {
            transform: translateX(4px);
          }

          .mozaika-pref-split-divider {
            width: 1px;
            height: 22px;
            background-color: var(--md-sys-color-outline-variant, rgba(128, 128, 128, 0.25));
            margin: 0 4px;
          }

          .mozaika-pref-card {
            display: flex;
            flex-direction: column;
            gap: 14px;
            padding: 20px 22px;
            border-radius: 16px;
            background-color: var(--card-background-color, var(--in-content-box-background, rgba(255, 255, 255, 0.04)));
            border: 1px solid var(--border-color, var(--in-content-box-border-color, rgba(255, 255, 255, 0.08)));
            box-sizing: border-box;
          }
          .mozaika-pref-card-title {
            font-size: 15.5px;
            font-weight: 600;
            margin: 0;
            color: var(--text-color, inherit);
            letter-spacing: -0.01em;
          }
          .mozaika-pref-card-desc {
            font-size: 12.5px;
            color: var(--text-color-deemphasized, rgba(255, 255, 255, 0.65));
            margin: -6px 0 2px 0;
            line-height: 1.45;
          }

          /* Official Android Settings Segmented Controls (Calm Tonal — Zero Neon) */
          .mozaika-pref-mode-tabs {
            display: inline-flex;
            align-self: flex-start;
            background: var(--md-sys-color-surface-container-high, var(--in-content-box-background));
            border: none;
            border-radius: 9999px;
            padding: 3px;
            gap: 2px;
          }
          .mozaika-pref-mode-tab,
          .mozaika-pref-appearance-btn,
          .mozaika-pref-blur-intensity-btn,
          .mozaika-pref-topbar-style-btn {
            font-family: inherit;
            min-width: 0 !important;
            min-height: 0 !important;
            padding: 6px 14px !important;
            margin: 0 !important;
            border-radius: 9999px;
            border: none;
            background: transparent;
            color: var(--md-sys-color-on-surface-variant, var(--text-color, inherit));
            font-size: 12.5px;
            font-weight: 500;
            cursor: pointer;
            transition: background-color 140ms ease, color 140ms ease;
            outline: none;
          }
          .mozaika-pref-mode-tab:not(.active):hover,
          .mozaika-pref-appearance-btn:not(.active):hover,
          .mozaika-pref-blur-intensity-btn:not(.active):hover,
          .mozaika-pref-topbar-style-btn:not(.active):hover {
            background: color-mix(in srgb, var(--md-sys-color-on-surface, #ffffff) 8%, transparent) !important;
            color: var(--md-sys-color-on-surface, inherit) !important;
          }
          .mozaika-pref-mode-tab.active,
          .mozaika-pref-appearance-btn.active,
          .mozaika-pref-blur-intensity-btn.active,
          .mozaika-pref-topbar-style-btn.active {
            background: var(--md-sys-color-secondary-container, rgba(128, 128, 128, 0.24));
            color: var(--md-sys-color-on-secondary-container, var(--md-sys-color-on-surface, inherit));
            font-weight: 600;
            box-shadow: none;
          }

          /* Browser Icon 3-Option Visual Picker (Theme & Appearance) */
          .mozaika-icon-picker-grid {
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 10px;
            width: 100%;
          }
          .mozaika-icon-picker-card {
            position: relative;
            appearance: none;
            display: flex !important;
            flex-direction: column !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 8px !important;
            min-width: 0 !important;
            min-height: 104px !important;
            padding: 12px 10px 10px 10px !important;
            margin: 0 !important;
            border-radius: 16px !important;
            border: 1.5px solid color-mix(in srgb, var(--md-sys-color-outline-variant, rgba(128, 128, 128, 0.3)) 70%, transparent) !important;
            background: var(--md-sys-color-surface-container-low, rgba(128, 128, 128, 0.08)) !important;
            color: var(--md-sys-color-on-surface, inherit) !important;
            font-family: inherit !important;
            cursor: pointer !important;
            outline: none !important;
            transition: background-color 140ms ease, border-color 140ms ease, transform 140ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 140ms ease !important;
          }
          .mozaika-icon-picker-card:hover {
            background: var(--md-sys-color-surface-container-high, rgba(128, 128, 128, 0.14)) !important;
            border-color: var(--md-sys-color-outline, rgba(128, 128, 128, 0.5)) !important;
            transform: translateY(-1px) !important;
          }
          .mozaika-icon-picker-card.active {
            background: color-mix(in srgb, var(--md-sys-color-primary-container, rgba(128, 128, 128, 0.2)) 68%, var(--md-sys-color-surface-container, transparent)) !important;
            border-color: var(--md-sys-color-primary, #82b8ff) !important;
            box-shadow: none !important;
          }
          .mozaika-icon-picker-preview {
            position: relative;
            width: 44px;
            height: 44px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            border-radius: 12px;
            overflow: hidden;
            flex-shrink: 0;
            filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.22));
          }
          .mozaika-icon-picker-preview img {
            width: 44px;
            height: 44px;
            object-fit: contain;
            display: block;
          }
          .mozaika-icon-picker-auto-split img {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
          }
          .mozaika-icon-split-dark {
            clip-path: polygon(0 0, 100% 0, 0 100%);
          }
          .mozaika-icon-split-light {
            clip-path: polygon(100% 0, 100% 100%, 0 100%);
          }
          .mozaika-icon-picker-meta {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 1px;
            min-width: 0;
          }
          .mozaika-icon-picker-label {
            font-size: 12.5px;
            font-weight: 600;
            line-height: 1.2;
            color: var(--md-sys-color-on-surface, inherit);
          }
          .mozaika-icon-picker-sub {
            font-size: 10.5px;
            font-weight: 500;
            line-height: 1.2;
            color: var(--md-sys-color-on-surface-variant, rgba(160, 160, 175, 0.85));
          }
          .mozaika-icon-picker-check {
            position: absolute;
            top: 8px;
            right: 8px;
            width: 18px;
            height: 18px;
            border-radius: 999px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 11px;
            font-weight: 700;
            background: var(--md-sys-color-primary, #82b8ff);
            color: var(--md-sys-color-on-primary, #0b1729);
            opacity: 0;
            transform: scale(0.65);
            transition: opacity 140ms ease, transform 180ms cubic-bezier(0.22, 1.2, 0.36, 1);
            pointer-events: none;
          }
          .mozaika-icon-picker-card.active .mozaika-icon-picker-check {
            opacity: 1;
            transform: scale(1);
          }

          /* Appearance Pane Native-Matched Card */
          .mozaika-appearance-icon-section {
            display: flex;
            flex-direction: column;
            gap: 10px;
            margin: 16px 0 12px 0;
            width: 100%;
          }
          .mozaika-appearance-icon-section[hidden] {
            display: none !important;
          }
          .mozaika-appearance-icon-heading {
            margin: 0;
            padding: 0 4px;
            font-size: 16px;
            font-weight: 600;
            color: var(--md-sys-color-on-surface, inherit);
          }
          .mozaika-appearance-icon-box {
            display: flex;
            flex-direction: column;
            gap: 14px;
            padding: 16px 18px;
            border-radius: 20px;
            background: var(--md-sys-color-surface-container, var(--in-content-box-background));
            border: 1px solid color-mix(in srgb, var(--md-sys-color-outline-variant, rgba(128, 128, 128, 0.25)) 55%, transparent);
          }
          .mozaika-appearance-icon-copy {
            display: flex;
            flex-direction: column;
            gap: 2px;
          }
          .mozaika-appearance-icon-title {
            font-size: 14px;
            font-weight: 600;
            color: var(--md-sys-color-on-surface, inherit);
          }
          .mozaika-appearance-icon-subtitle {
            font-size: 12px;
            color: var(--md-sys-color-on-surface-variant, rgba(160, 160, 175, 0.85));
          }

          /* =========================================================================
             Official Android Settings: Theme Preview, Circular Wheels & Solid Colors
             ========================================================================= */
          .mozaika-theme-preview-stage {
            display: flex;
            flex-direction: column;
            gap: 12px;
            padding: 18px 20px 14px 20px;
            border-radius: 24px;
            background: var(--md-sys-color-surface-container, var(--background-color-box));
            box-sizing: border-box;
            width: 100%;
          }
          .mozaika-theme-preview-window {
            position: relative;
            width: 100%;
            height: 204px;
            border-radius: 14px;
            overflow: hidden;
            border: 1px solid color-mix(in srgb, var(--md-sys-color-outline-variant, #888) 70%, transparent);
            box-shadow: 0 6px 20px rgba(0, 0, 0, 0.16);
            box-sizing: border-box;
            background-color: var(--md-sys-color-surface, #131318);
          }
          .mozaika-preview-backdrop {
            position: absolute;
            inset: 0;
            background-size: cover;
            background-position: center;
            background-repeat: no-repeat;
            transition: background-color 180ms ease;
          }
          .mozaika-preview-shell {
            position: relative;
            z-index: 1;
            display: flex;
            flex-direction: column;
            width: 100%;
            height: 100%;
            box-sizing: border-box;
            transition: background-color 180ms ease;
          }
          .mozaika-preview-topbar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            height: 32px;
            padding: 0 10px;
            box-sizing: border-box;
            flex-shrink: 0;
          }
          .mozaika-preview-nav-dots {
            display: flex;
            align-items: center;
            gap: 6px;
            opacity: 0.72;
          }
          .mozaika-preview-nav-dot {
            width: 7px;
            height: 7px;
            border-radius: 50%;
          }
          .mozaika-preview-urlbar {
            flex: 0 1 250px;
            height: 20px;
            border-radius: 9999px;
            padding: 0 10px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            font-size: 9.5px;
            font-weight: 500;
            letter-spacing: 0.01em;
            box-sizing: border-box;
          }
          .mozaika-preview-win-dots {
            display: flex;
            align-items: center;
            gap: 5px;
            opacity: 0.55;
          }
          .mozaika-preview-win-dot {
            width: 6px;
            height: 6px;
            border-radius: 50%;
          }
          .mozaika-preview-body {
            flex: 1;
            min-height: 0;
            display: flex;
            gap: 8px;
            padding: 0 8px 8px 8px;
            box-sizing: border-box;
          }
          .mozaika-preview-sidebar {
            width: 112px;
            flex-shrink: 0;
            display: flex;
            flex-direction: column;
            gap: 7px;
            padding: 6px 4px 4px 2px;
            box-sizing: border-box;
          }
          .mozaika-preview-bento {
            display: grid;
            grid-template-columns: repeat(2, 1fr);
            gap: 4px;
          }
          .mozaika-preview-bento-tile {
            height: 20px;
            border-radius: 6px;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .mozaika-preview-bento-dot {
            width: 7px;
            height: 7px;
            border-radius: 50%;
          }
          .mozaika-preview-tab-active {
            height: 22px;
            border-radius: 8px;
            padding: 0 8px;
            display: flex;
            align-items: center;
            gap: 6px;
            font-size: 9.5px;
            font-weight: 600;
            box-sizing: border-box;
          }
          .mozaika-preview-tab-idle {
            height: 18px;
            border-radius: 7px;
            padding: 0 8px;
            display: flex;
            align-items: center;
            gap: 6px;
            font-size: 9px;
            opacity: 0.72;
            box-sizing: border-box;
          }
          .mozaika-preview-tab-line {
            height: 5px;
            border-radius: 9999px;
            flex: 1;
            opacity: 0.45;
          }
          .mozaika-preview-viewport {
            flex: 1;
            min-width: 0;
            border-radius: 10px;
            position: relative;
            overflow: hidden;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 10px;
            padding: 12px 16px;
            box-sizing: border-box;
          }
          .mozaika-preview-page-search {
            width: 68%;
            max-width: 210px;
            height: 22px;
            border-radius: 9999px;
            padding: 0 10px;
            display: flex;
            align-items: center;
            gap: 6px;
            font-size: 9px;
            box-sizing: border-box;
          }
          .mozaika-preview-page-tiles {
            display: flex;
            align-items: center;
            gap: 10px;
          }
          .mozaika-preview-app-tile {
            width: 28px;
            height: 28px;
            border-radius: 8px;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .mozaika-preview-app-glyph {
            width: 11px;
            height: 11px;
            border-radius: 3px;
          }
          .mozaika-preview-page-bar {
            display: flex;
            align-items: center;
            gap: 8px;
          }
          .mozaika-preview-cta {
            height: 18px;
            padding: 0 11px;
            border-radius: 9999px;
            font-size: 8.5px;
            font-weight: 600;
            display: inline-flex;
            align-items: center;
          }
          .mozaika-preview-chip {
            height: 18px;
            padding: 0 10px;
            border-radius: 9999px;
            font-size: 8.5px;
            font-weight: 500;
            display: inline-flex;
            align-items: center;
          }
          .mozaika-theme-preview-caption {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            font-size: 12px;
            color: var(--md-sys-color-on-surface-variant, var(--text-color-deemphasized, inherit));
            padding: 0 2px;
          }

          /* Vertical Stack Rows & Clean Headers (Sanitizer-Safe CSS) */
          .mozaika-pref-segmented-item.mozaika-theme-stack {
            flex-direction: column !important;
            align-items: stretch !important;
            gap: 12px !important;
          }
          .mozaika-theme-row-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 12px;
            width: 100%;
            flex-wrap: wrap;
          }
          .mozaika-theme-sub-block {
            display: flex;
            flex-direction: column;
            gap: 6px;
            padding-top: 8px;
            border-top: 1px solid var(--md-sys-color-outline-variant, rgba(128, 128, 128, 0.16));
          }
          .mozaika-pref-dock-count-pill {
            font-size: 11px;
            font-weight: 600;
            padding: 2px 9px;
            border-radius: 999px;
            background: var(--md-sys-color-surface-container-highest, rgba(128, 128, 128, 0.18));
            color: var(--md-sys-color-on-surface-variant, inherit);
            font-variant-numeric: tabular-nums;
          }
          .mozaika-pref-dock-picker-grid {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            padding-top: 2px;
            width: 100%;
          }
          .mozaika-pref-dock-chip {
            display: inline-flex;
            align-items: center;
            gap: 7px;
            padding: 6px 11px;
            border-radius: 12px;
            border: 1px solid var(--md-sys-color-outline-variant, rgba(128, 128, 128, 0.22));
            background: var(--md-sys-color-surface-container, rgba(128, 128, 128, 0.1));
            color: var(--md-sys-color-on-surface, inherit);
            font-size: 12px;
            font-weight: 500;
            cursor: pointer;
            transition: background-color 140ms ease, border-color 140ms ease, transform 100ms ease;
          }
          .mozaika-pref-dock-chip:hover {
            background: var(--md-sys-color-surface-container-highest, rgba(128, 128, 128, 0.2));
          }
          .mozaika-pref-dock-chip.active {
            background: var(--md-sys-color-primary-container, rgba(129, 140, 248, 0.26));
            color: var(--md-sys-color-on-primary-container, inherit);
            border-color: color-mix(in srgb, var(--md-sys-color-primary, #818cf8) 55%, transparent);
            font-weight: 600;
          }
          .mozaika-pref-dock-chip-ico {
            width: 15px;
            height: 15px;
            border-radius: 4px;
            object-fit: contain;
            flex-shrink: 0;
          }
          .mozaika-pref-dock-chip-emoji {
            font-size: 13px;
            line-height: 1;
            flex-shrink: 0;
          }
          .mozaika-pref-dock-chip-check {
            font-size: 11px;
            opacity: 0.72;
          }
          #mozaika-pref-wp-file {
            display: none !important;
          }
          #mozaika-pref-seed-color {
            position: fixed;
            left: -9999px;
            width: 1px;
            height: 1px;
            opacity: 0;
            pointer-events: none;
          }
          #mozaika-pref-seed-input {
            width: 88px;
            text-align: center;
            padding: 5px 8px;
            font-family: ui-monospace, Consolas, monospace;
            font-size: 12px;
            border-radius: 9999px;
          }

          /* Android 3-Segment Circular Color Palette Picker */
          .mozaika-theme-wheel-row {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px;
            padding: 2px 0;
            width: 100%;
          }
          .mozaika-theme-wheel-divider {
            width: 1px;
            height: 26px;
            background: var(--md-sys-color-outline-variant, rgba(128, 128, 128, 0.32));
            flex-shrink: 0;
            margin: 0 2px;
          }
          .mozaika-theme-wheel-btn {
            position: relative;
            width: 40px !important;
            height: 40px !important;
            min-width: 0 !important;
            min-height: 0 !important;
            padding: 0 !important;
            margin: 0 !important;
            border-radius: 50% !important;
            border: none !important;
            background: transparent !important;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            transition: transform 140ms cubic-bezier(0.2, 0, 0, 1), opacity 140ms ease;
            outline: none;
            box-shadow: none !important;
          }
          .mozaika-theme-wheel-btn:hover {
            transform: scale(1.08);
          }
          .mozaika-theme-wheel-btn:active {
            transform: scale(0.95);
          }
          .mozaika-theme-wheel-btn:focus-visible {
            outline: 2px solid var(--md-sys-color-outline, rgba(128, 128, 128, 0.55));
            outline-offset: 3px;
          }
          .mozaika-theme-wheel-svg {
            width: 40px;
            height: 40px;
            display: block;
            border-radius: 50%;
          }
          .mozaika-theme-custom-circle {
            width: 40px;
            height: 40px;
            border-radius: 50%;
            border: 1.5px dashed var(--md-sys-color-outline, rgba(128, 128, 128, 0.5));
            background: var(--md-sys-color-surface-container-high, transparent);
            color: var(--md-sys-color-on-surface-variant, inherit);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            box-sizing: border-box;
          }
          .mozaika-theme-custom-hex-row {
            display: inline-flex;
            align-items: center;
            gap: 8px;
          }

          /* Quiet Palette Style Chips (Zero Neon) */
          .mozaika-pref-variants-row {
            display: inline-flex;
            flex-wrap: wrap;
            gap: 6px;
          }
          .mozaika-theme-style-chip {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 5px;
            min-width: 0 !important;
            min-height: 0 !important;
            margin: 0 !important;
            padding: 6px 13px !important;
            border-radius: 9999px !important;
            border: none !important;
            background: var(--md-sys-color-surface-container-high, rgba(128, 128, 128, 0.14));
            color: var(--md-sys-color-on-surface-variant, inherit);
            font-family: inherit;
            font-size: 12px;
            font-weight: 500;
            cursor: pointer;
            transition: background-color 140ms ease, color 140ms ease;
            outline: none;
            box-shadow: none !important;
          }
          .mozaika-theme-style-chip:hover {
            background: color-mix(in srgb, var(--md-sys-color-on-surface, #ffffff) 10%, var(--md-sys-color-surface-container-high));
            color: var(--md-sys-color-on-surface, inherit);
          }
          .mozaika-theme-style-chip.active {
            background: var(--md-sys-color-secondary-container, rgba(128, 128, 128, 0.25));
            color: var(--md-sys-color-on-secondary-container, var(--md-sys-color-on-surface, inherit));
            font-weight: 600;
          }

          /* Solid Color Wallpapers Row (Clean Circles — Zero AI Wallpapers, Zero Neon) */
          .mozaika-pref-wp-grid {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 10px;
            padding: 2px 0;
            width: 100%;
          }
          .mozaika-theme-solid-btn {
            position: relative;
            width: 36px !important;
            height: 36px !important;
            min-width: 0 !important;
            min-height: 0 !important;
            padding: 0 !important;
            margin: 0 !important;
            border-radius: 50% !important;
            border: 1px solid rgba(128, 128, 128, 0.32) !important;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            transition: transform 140ms cubic-bezier(0.2, 0, 0, 1);
            outline: none;
            box-shadow: none !important;
          }
          .mozaika-theme-solid-btn:hover {
            transform: scale(1.09);
          }
          .mozaika-theme-solid-btn:active {
            transform: scale(0.95);
          }
          .mozaika-theme-solid-btn:focus-visible {
            outline: 2px solid var(--md-sys-color-outline, rgba(128, 128, 128, 0.55));
            outline-offset: 2px;
          }
          .mozaika-theme-custom-wp-strip {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            padding: 8px 10px;
            border-radius: 14px;
            background: var(--md-sys-color-surface-container-high, rgba(128, 128, 128, 0.12));
          }
          .mozaika-theme-custom-wp-thumb {
            width: 56px;
            height: 36px;
            border-radius: 8px;
            object-fit: cover;
            border: 1px solid rgba(128, 128, 128, 0.22);
            flex-shrink: 0;
          }
          .mozaika-theme-action-pill {
            font-family: inherit;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            min-width: 0 !important;
            min-height: 0 !important;
            margin: 0 !important;
            padding: 6px 14px !important;
            border-radius: 9999px !important;
            border: none !important;
            background: var(--md-sys-color-surface-container-high, rgba(128, 128, 128, 0.18));
            color: var(--md-sys-color-on-surface, inherit);
            font-size: 12.5px;
            font-weight: 500;
            cursor: pointer;
            transition: background-color 140ms ease, color 140ms ease;
            outline: none;
            box-shadow: none !important;
          }
          .mozaika-theme-action-pill:hover {
            background: var(--md-sys-color-secondary-container);
            color: var(--md-sys-color-on-secondary-container);
          }
          .mozaika-theme-action-pill:active {
            transform: scale(0.98);
          }

          /* Privacy & Security Subpage Controls (Official Android Settings Style) */
          .mozaika-pref-segmented-item[hidden] {
            display: none !important;
          }
          .mozaika-pref-segmented-item:has(+ .mozaika-pref-segmented-item[hidden]:last-child) {
            border-bottom-left-radius: 24px;
            border-bottom-right-radius: 24px;
          }
          .mozaika-privacy-status-pill {
            display: inline-flex;
            align-items: center;
            padding: 4px 10px;
            border-radius: 9999px;
            font-size: 11.5px;
            font-weight: 600;
            background: var(--md-sys-color-secondary-container, rgba(128, 128, 128, 0.2));
            color: var(--md-sys-color-on-secondary-container, var(--md-sys-color-on-surface, inherit));
            white-space: nowrap;
            flex-shrink: 0;
          }
          .mozaika-privacy-seg-tabs {
            display: inline-flex;
            align-items: center;
            gap: 2px;
            padding: 3px;
            border-radius: 9999px;
            background: var(--md-sys-color-surface-container-high, rgba(128, 128, 128, 0.16));
          }
          .mozaika-privacy-mode-btn {
            font-family: inherit;
            font-size: 12px;
            font-weight: 500;
            padding: 6px 13px !important;
            min-width: 0 !important;
            min-height: 0 !important;
            margin: 0 !important;
            border: none !important;
            border-radius: 9999px !important;
            background: transparent !important;
            color: var(--md-sys-color-on-surface-variant, inherit);
            cursor: pointer;
            transition: background-color 140ms ease, color 140ms ease;
            outline: none;
            box-shadow: none !important;
          }
          .mozaika-privacy-mode-btn:hover:not(.active) {
            background: color-mix(in srgb, var(--md-sys-color-on-surface, #fff) 8%, transparent) !important;
            color: var(--md-sys-color-on-surface, inherit);
          }
          .mozaika-privacy-mode-btn.active {
            background: var(--md-sys-color-secondary-container, rgba(128, 128, 128, 0.25)) !important;
            color: var(--md-sys-color-on-secondary-container, var(--md-sys-color-on-surface, inherit)) !important;
            font-weight: 600;
          }
          .mozaika-privacy-hidden-select {
            display: none !important;
          }
          .mozaika-privacy-diag-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px;
            font-size: 12px;
            color: var(--md-sys-color-on-surface-variant, inherit);
          }
          .mozaika-privacy-diag-grid code {
            font-family: ui-monospace, Consolas, monospace;
            font-size: 11.5px;
            color: var(--md-sys-color-on-surface, inherit);
          }

          /* Active Color Palette & Token Sources Inspector */
          .mozaika-palette-summary-pills {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            margin-top: 4px;
          }
          .mozaika-palette-group-label {
            font-size: 11.5px;
            font-weight: 700;
            letter-spacing: 0.03em;
            color: var(--text-color-deemphasized, inherit);
            margin: 8px 0 4px 0;
          }
          .mozaika-palette-token-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px;
            width: 100%;
          }
          .mozaika-palette-swatch-card {
            display: flex;
            flex-direction: column;
            gap: 6px;
            padding: 8px;
            border-radius: 12px;
            border: 1px solid var(--border-color, rgba(128, 128, 128, 0.2));
            background: var(--background-color-canvas, transparent);
            min-width: 0;
            box-sizing: border-box;
            cursor: pointer;
            transition: transform 120ms ease, border-color 120ms ease;
          }
          .mozaika-palette-swatch-card:hover {
            border-color: var(--color-accent-primary, #818cf8);
            transform: translateY(-1px);
          }
          .mozaika-palette-swatch-box {
            position: relative;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            gap: 3px;
            min-height: 52px;
            padding: 7px 9px;
            border-radius: 8px;
            border: 1px solid rgba(128, 128, 128, 0.25);
            box-sizing: border-box;
            min-width: 0;
          }
          .mozaika-palette-swatch-code {
            font-family: ui-monospace, Consolas, monospace;
            font-size: 10.5px;
            font-weight: 700;
            line-height: 1.25;
            word-break: break-word;
          }
          .mozaika-palette-swatch-hex {
            font-family: ui-monospace, Consolas, monospace;
            font-size: 10px;
            font-weight: 600;
            opacity: 0.92;
            word-break: break-word;
          }
          .mozaika-palette-swatch-meta {
            display: flex;
            flex-direction: column;
            gap: 2px;
            min-width: 0;
          }
          .mozaika-palette-swatch-title {
            font-size: 11.5px;
            font-weight: 600;
            color: var(--text-color, inherit);
            line-height: 1.25;
          }
          .mozaika-palette-swatch-source {
            font-size: 10.5px;
            line-height: 1.3;
            color: var(--text-color-deemphasized, inherit);
            word-break: break-word;
          }
          .mozaika-palette-source-badge {
            display: inline-block;
            align-self: flex-start;
            margin-top: 2px;
            padding: 1px 7px;
            border-radius: 9999px;
            font-size: 9.5px;
            font-weight: 600;
            border: 1px solid var(--border-color, rgba(128, 128, 128, 0.22));
            color: var(--text-color-deemphasized, inherit);
          }
          .mozaika-pref-seed-row {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 6px 0;
          }

          .mozaika-pref-toggle-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 16px;
            padding: 12px 0;
            border-bottom: 1px solid var(--border-color, rgba(255, 255, 255, 0.06));
          }
          .mozaika-pref-toggle-row:last-child {
            border-bottom: none;
          }
          .mozaika-pref-toggle-label {
            display: flex;
            flex-direction: column;
            gap: 2px;
            flex: 1;
            min-width: 0;
          }
          .mozaika-pref-toggle-label strong {
            font-size: 13px;
            font-weight: 500;
            color: var(--text-color, inherit);
          }
          .mozaika-pref-toggle-label span {
            font-size: 12px;
            color: var(--md-sys-color-on-surface-variant, var(--text-color-deemphasized, inherit));
          }
          .mozaika-pref-actions-row {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
          }
          .mozaika-pref-action-btn {
            padding: 7px 14px;
            border-radius: 8px;
            border: 1px solid var(--md-sys-color-outline-variant, var(--border-color));
            background: var(--button-background-color, var(--md-sys-color-surface-container-high));
            color: var(--button-text-color, var(--md-sys-color-on-surface, inherit));
            font-size: 12.5px;
            font-weight: 500;
            cursor: pointer;
            transition: all 120ms ease;
          }
          .mozaika-pref-action-btn:hover {
            background: var(--button-background-color-hover, var(--md-sys-color-secondary-container));
            color: var(--button-text-color-hover, var(--md-sys-color-on-secondary-container));
            transform: translateY(-1px);
          }
          .mozaika-pref-action-btn.primary {
            background: var(--md-sys-color-primary, #818cf8);
            color: var(--md-sys-color-on-primary, #ffffff);
            border: none;
            font-weight: 600;
          }
          .mozaika-pref-badges {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
          }
          .mozaika-pref-badge {
            padding: 3px 9px;
            border-radius: 5px;
            font-size: 11px;
            font-weight: 500;
            background: var(--md-sys-color-surface-container-high, var(--in-content-button-background));
            color: var(--md-sys-color-on-surface-variant, var(--text-color, inherit));
            border: 1px solid var(--md-sys-color-outline-variant, var(--border-color));
          }
          .mozaika-pref-shortcuts-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
            gap: 8px;
          }
          .mozaika-pref-shortcut-item {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 8px 12px;
            border-radius: 8px;
            background: var(--md-sys-color-surface-container, var(--in-content-box-background));
            border: 1px solid var(--md-sys-color-outline-variant, var(--border-color));
            font-size: 12.5px;
          }
          .mozaika-pref-kbd {
            padding: 2px 7px;
            border-radius: 5px;
            background: var(--md-sys-color-surface-container-high, var(--in-content-button-background));
            border: 1px solid var(--md-sys-color-outline-variant, var(--border-color));
            color: var(--md-sys-color-on-surface, inherit);
            font-family: ui-monospace, Consolas, monospace;
            font-size: 11px;
            font-weight: 500;
          }
          .mozaika-pref-shortcut-btn {
            font-family: inherit;
            min-width: 88px;
            padding: 6px 14px;
            border-radius: 9999px;
            border: none;
            background: var(--md-sys-color-surface-container-high, var(--in-content-button-background));
            color: var(--md-sys-color-on-surface, inherit);
            font-family: ui-monospace, Consolas, monospace;
            font-size: 12px;
            font-weight: 600;
            cursor: pointer;
            text-align: center;
            transition: background-color 140ms ease, color 140ms ease, transform 120ms ease;
            box-shadow: none !important;
          }
          .mozaika-pref-shortcut-btn:hover {
            background: var(--md-sys-color-secondary-container, var(--in-content-button-background-hover));
            color: var(--md-sys-color-on-secondary-container, inherit);
          }
          .mozaika-pref-shortcut-btn.recording {
            background: var(--md-sys-color-primary, #18181b);
            color: var(--md-sys-color-on-primary, #fafafa);
          }
          .mozaika-theme-action-pill.primary {
            background: var(--md-sys-color-secondary-container, rgba(128, 128, 128, 0.24));
            color: var(--md-sys-color-on-secondary-container, var(--md-sys-color-on-surface, inherit));
            font-weight: 600;
          }
          .mozaika-pref-btn-toggle-item {
            cursor: pointer;
            user-select: none;
          }
          .mozaika-pref-select {
            font-family: inherit;
            padding: 7px 12px;
            border-radius: 8px;
            background-color: var(--button-background-color, var(--md-sys-color-surface-container-high));
            color: var(--button-text-color, var(--md-sys-color-on-surface, inherit));
            border: 1px solid var(--md-sys-color-outline-variant, var(--border-color));
            font-size: 13px;
            cursor: pointer;
            transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease;
          }
          .mozaika-pref-select:hover {
            background-color: var(--button-background-color-hover, var(--md-sys-color-secondary-container)) !important;
            color: var(--button-text-color-hover, var(--md-sys-color-on-secondary-container)) !important;
            border-color: var(--border-color-interactive-hover, var(--md-sys-color-outline));
          }
          .mozaika-pref-select option {
            font-family: inherit;
            background-color: var(--md-sys-color-surface-container-high, var(--background-color-box));
            color: var(--md-sys-color-on-surface, var(--text-color));
          }
          .mozaika-pref-appearance-tabs,
          .mozaika-pref-blur-intensity-tabs,
          .mozaika-pref-topbar-style-tabs {
            display: inline-flex;
            background: var(--md-sys-color-surface-container-high, var(--in-content-box-background));
            border: none;
            border-radius: 9999px;
            padding: 3px;
            gap: 2px;
          }
          .mozaika-pref-text-input {
            width: 100%;
            box-sizing: border-box;
            padding: 8px 12px;
            border-radius: 8px;
            background: var(--input-background-color, var(--md-sys-color-surface-container-highest));
            color: var(--input-text-color, var(--md-sys-color-on-surface, inherit));
            border: 1px solid var(--md-sys-color-outline-variant, var(--border-color));
            font-size: 13px;
            font-family: inherit;
          }
          .mozaika-pref-text-input:focus {
            outline: none;
            border-color: var(--color-accent-primary, #818cf8);
          }

          /* Context Menu Live Demo Studio */
          .mozaika-ctx-toolbar-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            flex-wrap: wrap;
            margin-bottom: 10px;
          }
          .mozaika-ctx-context-bar {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
            margin-bottom: 14px;
            padding: 8px 12px;
            border-radius: 14px;
            background: var(--md-sys-color-surface-container, rgba(128, 128, 128, 0.08));
            border: 1px solid var(--md-sys-color-outline-variant, rgba(128, 128, 128, 0.14));
          }
          .mozaika-ctx-context-label {
            font-size: 12px;
            font-weight: 600;
            color: var(--md-sys-color-on-surface-variant, rgba(128, 128, 128, 0.88));
            margin-inline-end: 2px;
          }
          .mozaika-ctx-chip-pill {
            height: 28px !important;
            min-height: 28px !important;
            padding: 0 11px !important;
            border-radius: 9999px !important;
            font-size: 11.5px !important;
            font-weight: 600 !important;
            font-family: inherit !important;
            background: transparent !important;
            color: var(--md-sys-color-on-surface-variant, inherit) !important;
            border: 1px solid transparent !important;
            cursor: pointer !important;
            transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease !important;
          }
          .mozaika-ctx-chip-pill:hover {
            background: color-mix(in srgb, var(--md-sys-color-on-surface, #fff) 8%, transparent) !important;
            color: var(--md-sys-color-on-surface, inherit) !important;
          }
          .mozaika-ctx-chip-pill.active {
            background: var(--md-sys-color-primary-container, rgba(129, 140, 248, 0.24)) !important;
            color: var(--md-sys-color-on-primary-container, inherit) !important;
            border-color: color-mix(in srgb, var(--md-sys-color-primary, #818cf8) 38%, transparent) !important;
          }
          .mozaika-ctx-filter-input {
            flex: 1 1 160px;
            min-width: 130px;
            max-width: 240px;
            height: 34px;
            padding: 0 12px;
            border-radius: 9999px;
            background: var(--md-sys-color-surface-container-high, rgba(128, 128, 128, 0.14));
            color: var(--md-sys-color-on-surface, inherit);
            border: 1px solid var(--md-sys-color-outline-variant, rgba(128, 128, 128, 0.24));
            font-size: 12.5px;
            font-family: inherit;
            box-sizing: border-box;
          }
          .mozaika-ctx-filter-input:focus {
            outline: none;
            border-color: var(--md-sys-color-primary, #818cf8);
          }
          .mozaika-ctx-studio {
            display: grid;
            grid-template-columns: minmax(300px, 335px) minmax(0, 1fr);
            gap: 18px;
            align-items: start;
          }
          @media (max-width: 720px) {
            .mozaika-ctx-studio {
              grid-template-columns: 1fr;
            }
          }
          .mozaika-ctx-zone {
            display: flex;
            flex-direction: column;
            gap: 8px;
            min-width: 0;
          }
          .mozaika-ctx-zone-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 0 2px;
          }
          .mozaika-ctx-zone-title-wrap {
            display: flex;
            align-items: center;
            gap: 7px;
            min-width: 0;
          }
          .mozaika-ctx-zone-title {
            font-size: 13px;
            font-weight: 700;
            color: var(--md-sys-color-primary, inherit);
            letter-spacing: 0.01em;
          }
          .mozaika-ctx-zone-count {
            font-size: 11px;
            font-weight: 600;
            padding: 2px 8px;
            border-radius: 9999px;
            background: var(--md-sys-color-surface-container-high, rgba(128, 128, 128, 0.16));
            color: var(--md-sys-color-on-surface-variant, inherit);
          }
          .mozaika-ctx-zone-subtitle {
            font-size: 11.5px;
            line-height: 1.38;
            color: var(--md-sys-color-on-surface-variant, rgba(128, 128, 128, 0.85));
            margin: -2px 2px 2px 2px;
          }

          /* Floating Demo Context Menu Card (Left Column) */
          .mozaika-ctx-demo-surface {
            padding: 12px;
            border-radius: 20px;
            background: radial-gradient(circle at top left, color-mix(in srgb, var(--md-sys-color-primary, #818cf8) 10%, transparent), transparent 65%),
                        var(--md-sys-color-surface-container-low, rgba(128, 128, 128, 0.06));
            border: 1px dashed color-mix(in srgb, var(--md-sys-color-outline-variant, rgba(128, 128, 128, 0.28)) 65%, transparent);
          }
          .mozaika-ctx-demo-popup {
            border-radius: 14px;
            background: var(--md-sys-color-surface-container-high, #24242b);
            border: 1px solid color-mix(in srgb, var(--md-sys-color-outline-variant, rgba(255, 255, 255, 0.14)) 72%, transparent);
            box-shadow: 0 12px 32px rgba(0, 0, 0, 0.32), 0 2px 6px rgba(0, 0, 0, 0.18);
            padding: 6px;
            display: flex;
            flex-direction: column;
            gap: 2px;
          }
          .mozaika-ctx-demo-popup .mozaika-ctx-sections-list {
            gap: 0;
          }
          .mozaika-ctx-demo-popup .mozaika-ctx-section-card {
            background: transparent;
            border: 1px solid transparent;
            border-radius: 10px;
            overflow: visible;
          }
          .mozaika-ctx-demo-popup .mozaika-ctx-section-card + .mozaika-ctx-section-card:not(.mozaika-ctx-context-hidden) {
            margin-top: 4px;
            padding-top: 4px;
            border-top: 1px solid color-mix(in srgb, var(--md-sys-color-outline-variant, rgba(128, 128, 128, 0.25)) 60%, transparent);
            border-radius: 0;
          }
          .mozaika-ctx-demo-popup .mozaika-ctx-section-card.drag-over-section {
            background: color-mix(in srgb, var(--md-sys-color-primary-container, #312e81) 24%, transparent);
            border-color: var(--md-sys-color-primary, #818cf8);
            border-radius: 10px;
          }
          .mozaika-ctx-demo-popup .mozaika-ctx-section-header {
            padding: 2px 6px 3px 6px;
            background: transparent;
            border-bottom: none;
            min-height: 22px;
          }
          .mozaika-ctx-demo-popup .mozaika-ctx-section-title-input {
            font-size: 10.5px !important;
            font-weight: 700 !important;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: var(--md-sys-color-on-surface-variant, rgba(160, 160, 175, 0.8)) !important;
            padding: 1px 4px !important;
          }
          .mozaika-ctx-demo-popup .mozaika-ctx-section-header .mozaika-ctx-section-actions,
          .mozaika-ctx-demo-popup .mozaika-ctx-section-header .mozaika-ctx-grip {
            display: none !important;
          }
          .mozaika-ctx-demo-popup .mozaika-ctx-section-header:hover .mozaika-ctx-section-actions,
          .mozaika-ctx-demo-popup .mozaika-ctx-section-header:hover .mozaika-ctx-grip,
          .mozaika-ctx-demo-popup .mozaika-ctx-section-header:focus-within .mozaika-ctx-section-actions {
            display: inline-flex !important;
          }
          .mozaika-ctx-demo-popup .mozaika-ctx-section-items {
            min-height: 24px;
            gap: 1px;
          }
          .mozaika-ctx-demo-popup .mozaika-ctx-item-row {
            padding: 5px 8px;
            border-radius: 8px;
            gap: 6px;
            min-height: 30px;
            box-sizing: border-box;
          }
          .mozaika-ctx-demo-popup .mozaika-ctx-item-row + .mozaika-ctx-item-row {
            box-shadow: none;
          }
          .mozaika-ctx-demo-popup .mozaika-ctx-item-row:hover {
            background: color-mix(in srgb, var(--md-sys-color-primary, #818cf8) 14%, transparent);
          }
          .mozaika-ctx-demo-popup .mozaika-ctx-item-label {
            font-size: 12.5px;
            font-weight: 500;
          }
          .mozaika-ctx-row-controls {
            display: inline-flex;
            align-items: center;
            gap: 3px;
            flex-shrink: 0;
          }
          .mozaika-ctx-demo-popup .mozaika-ctx-row-controls,
          .mozaika-ctx-demo-popup .mozaika-ctx-item-row .mozaika-ctx-grip {
            display: none !important;
          }
          .mozaika-ctx-demo-popup .mozaika-ctx-item-row:hover .mozaika-ctx-row-controls,
          .mozaika-ctx-demo-popup .mozaika-ctx-item-row:focus-within .mozaika-ctx-row-controls {
            display: inline-flex !important;
          }
          .mozaika-ctx-demo-popup .mozaika-ctx-item-row:hover .mozaika-ctx-grip {
            display: inline-flex !important;
          }
          .mozaika-ctx-nav-strip-demo {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 4px;
            width: 100%;
          }
          .mozaika-ctx-nav-demo-cell {
            height: 28px;
            border-radius: 7px;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 13px;
            font-weight: 600;
            background: color-mix(in srgb, var(--md-sys-color-on-surface, #fff) 6%, transparent);
            color: var(--md-sys-color-on-surface, inherit);
          }
          .mozaika-ctx-demo-more-sep {
            height: 1px;
            margin: 5px 4px 3px 4px;
            background: color-mix(in srgb, var(--md-sys-color-outline-variant, rgba(128, 128, 128, 0.3)) 70%, transparent);
          }
          .mozaika-ctx-demo-more-drawer {
            display: flex;
            flex-direction: column;
            gap: 2px;
            padding: 2px 0 4px 0;
          }
          .mozaika-ctx-demo-more-item {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 5px 8px;
            border-radius: 7px;
            font-size: 12px;
            color: var(--md-sys-color-on-surface-variant, inherit);
            background: color-mix(in srgb, var(--md-sys-color-on-surface, #fff) 3%, transparent);
          }
          .mozaika-ctx-demo-more-btn {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            width: 100% !important;
            min-height: 30px !important;
            height: 30px !important;
            padding: 4px 10px !important;
            margin: 0 !important;
            border-radius: 8px !important;
            border: 1px solid transparent !important;
            background: color-mix(in srgb, var(--md-sys-color-primary, #818cf8) 12%, transparent) !important;
            color: var(--md-sys-color-primary, #9aa4ff) !important;
            font-size: 12.5px !important;
            font-weight: 600 !important;
            font-family: inherit !important;
            cursor: pointer !important;
          }
          .mozaika-ctx-demo-more-btn:hover {
            background: color-mix(in srgb, var(--md-sys-color-primary, #818cf8) 20%, transparent) !important;
          }
          .mozaika-ctx-demo-more-btn.drag-over-section {
            border-color: var(--md-sys-color-primary, #818cf8) !important;
            background: color-mix(in srgb, var(--md-sys-color-primary-container, #312e81) 35%, transparent) !important;
          }

          /* Right Column: Expanded Tray */
          .mozaika-ctx-sections-list {
            display: flex;
            flex-direction: column;
            gap: 10px;
          }
          .mozaika-ctx-context-hidden {
            display: none !important;
          }
          .mozaika-ctx-section-card {
            display: flex;
            flex-direction: column;
            border-radius: 16px;
            background: var(--md-sys-color-surface-container, rgba(128, 128, 128, 0.08));
            border: 1px solid var(--md-sys-color-outline-variant, rgba(128, 128, 128, 0.16));
            overflow: hidden;
            transition: border-color 140ms ease, background-color 140ms ease;
          }
          .mozaika-ctx-section-card.drag-over-section {
            border-color: var(--md-sys-color-primary, #818cf8);
            background: color-mix(in srgb, var(--md-sys-color-primary-container, #312e81) 24%, var(--md-sys-color-surface-container, transparent));
          }
          .mozaika-ctx-section-header {
            display: flex;
            align-items: center;
            gap: 6px;
            padding: 7px 10px;
            background: color-mix(in srgb, var(--md-sys-color-surface-container-high, rgba(128,128,128,0.12)) 65%, transparent);
            border-bottom: 1px solid var(--md-sys-color-outline-variant, rgba(128, 128, 128, 0.12));
            cursor: grab;
          }
          .mozaika-ctx-section-title-input {
            flex: 1 1 0;
            min-width: 0;
            background: transparent !important;
            border: 1px solid transparent !important;
            border-radius: 6px !important;
            padding: 2px 5px !important;
            margin: 0 !important;
            font-family: inherit !important;
            font-size: 12px !important;
            font-weight: 600 !important;
            color: var(--md-sys-color-on-surface, inherit) !important;
            box-shadow: none !important;
          }
          .mozaika-ctx-section-title-input:hover {
            border-color: var(--md-sys-color-outline-variant, rgba(128, 128, 128, 0.28)) !important;
          }
          .mozaika-ctx-section-title-input:focus {
            outline: none !important;
            background: var(--md-sys-color-surface-container-highest, rgba(128, 128, 128, 0.22)) !important;
            border-color: var(--md-sys-color-primary, #818cf8) !important;
          }
          .mozaika-ctx-section-actions {
            display: inline-flex;
            align-items: center;
            gap: 3px;
            flex-shrink: 0;
          }
          .mozaika-ctx-sec-btn {
            min-width: 22px !important;
            width: 22px !important;
            height: 22px !important;
            min-height: 22px !important;
            padding: 0 !important;
            margin: 0 !important;
            border-radius: 9999px !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            font-size: 10.5px !important;
            background: transparent !important;
            color: var(--md-sys-color-on-surface-variant, inherit) !important;
            border: 1px solid var(--md-sys-color-outline-variant, rgba(128, 128, 128, 0.22)) !important;
            cursor: pointer !important;
          }
          .mozaika-ctx-sec-btn:hover:not(:disabled) {
            background: var(--md-sys-color-secondary-container, rgba(128, 128, 128, 0.22)) !important;
            color: var(--md-sys-color-on-secondary-container, inherit) !important;
          }
          .mozaika-ctx-sec-btn:disabled {
            opacity: 0.3 !important;
            cursor: default !important;
          }
          .mozaika-ctx-section-items {
            display: flex;
            flex-direction: column;
            min-height: 32px;
          }
          .mozaika-ctx-empty-drop {
            padding: 10px 12px;
            font-size: 11.5px;
            color: var(--md-sys-color-on-surface-variant, rgba(128, 128, 128, 0.72));
            text-align: center;
            font-style: italic;
          }
          .mozaika-ctx-item-row {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 7px 10px;
            border-top: 2px solid transparent;
            border-bottom: 2px solid transparent;
            cursor: grab;
            user-select: none;
            transition: background-color 110ms ease, opacity 110ms ease;
            position: relative;
          }
          .mozaika-ctx-item-row + .mozaika-ctx-item-row {
            box-shadow: inset 0 1px 0 color-mix(in srgb, var(--md-sys-color-outline-variant, rgba(128,128,128,0.2)) 48%, transparent);
          }
          .mozaika-ctx-item-row:hover {
            background: color-mix(in srgb, var(--md-sys-color-on-surface, #fff) 6%, transparent);
          }
          .mozaika-ctx-item-row.dragging {
            opacity: 0.42;
          }
          .mozaika-ctx-item-row.drop-before {
            border-top-color: var(--md-sys-color-primary, #818cf8);
          }
          .mozaika-ctx-item-row.drop-after {
            border-bottom-color: var(--md-sys-color-primary, #818cf8);
          }
          .mozaika-ctx-grip {
            opacity: 0.45;
            font-size: 11px;
            letter-spacing: -1px;
            flex-shrink: 0;
            user-select: none;
          }
          .mozaika-ctx-item-label {
            flex: 1 1 0;
            min-width: 0;
            font-size: 12.5px;
            font-weight: 500;
            color: var(--md-sys-color-on-surface, inherit);
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
          }
          .mozaika-ctx-item-tag {
            font-size: 10px;
            font-weight: 600;
            padding: 1px 6px;
            border-radius: 9999px;
            background: var(--md-sys-color-surface-container-high, rgba(128, 128, 128, 0.16));
            color: var(--md-sys-color-on-surface-variant, inherit);
            flex-shrink: 0;
          }
          .mozaika-ctx-move-btn {
            min-width: 0 !important;
            width: auto !important;
            min-height: 22px !important;
            height: 22px !important;
            padding: 0 8px !important;
            margin: 0 !important;
            border-radius: 9999px !important;
            font-size: 10.5px !important;
            font-weight: 600 !important;
            background: var(--md-sys-color-surface-container-high, rgba(128, 128, 128, 0.18)) !important;
            color: var(--md-sys-color-on-surface, inherit) !important;
            border: 1px solid var(--md-sys-color-outline-variant, rgba(128, 128, 128, 0.22)) !important;
            cursor: pointer !important;
            flex-shrink: 0 !important;
          }
          .mozaika-ctx-move-btn:hover {
            background: var(--md-sys-color-secondary-container, rgba(128, 128, 128, 0.28)) !important;
            color: var(--md-sys-color-on-secondary-container, inherit) !important;
          }
        `;
        (prefDoc.head || prefDoc.documentElement).appendChild(styleEl);
      }

      // 4. Inject `#category-mozaika` into `#categories`
      let catItem = prefDoc.getElementById("category-mozaika");
      if (!catItem) {
        const isMozPageNav =
          categories.tagName?.toLowerCase() === "moz-page-nav" ||
          Boolean(categories.querySelector?.("moz-page-nav-button"));

        if (isMozPageNav) {
          const isDarkTheme = this.getThemeTokens(prefDoc).isDark;
          const iconUri = isDarkTheme ? MOZAIKA_CATEGORY_SVG_DARK : MOZAIKA_CATEGORY_SVG_LIGHT;
          catItem = this.createHTML(prefDoc, "moz-page-nav-button");
          catItem.id = "category-mozaika";
          catItem.setAttribute("view", "paneMozaika");
          catItem.setAttribute("value", "paneMozaika");
          catItem.setAttribute("role", "none");
          catItem.setAttribute("iconsrc", iconUri);
          catItem.setAttribute("title", "Mozaika");
          catItem.textContent = "Mozaika";
        } else {
          catItem = prefDoc.createXULElement
            ? prefDoc.createXULElement("richlistitem")
            : this.createHTML(prefDoc, "div");
          catItem.id = "category-mozaika";
          catItem.className = "category";
          catItem.setAttribute("value", "paneMozaika");
          catItem.setAttribute("view", "paneMozaika");
          catItem.setAttribute("tooltiptext", "Mozaika Workspace & 2D Open Canvas");
          catItem.setAttribute("align", "center");

          const icon = prefDoc.createXULElement
            ? prefDoc.createXULElement("image")
            : this.createHTML(prefDoc, "span");
          icon.className = "category-icon";

          const label = prefDoc.createXULElement
            ? prefDoc.createXULElement("label")
            : this.createHTML(prefDoc, "span");
          label.className = "category-name";
          label.setAttribute("flex", "1");
          label.textContent = "Mozaika";

          catItem.appendChild(icon);
          catItem.appendChild(label);
        }

        const generalCat = prefDoc.getElementById("category-general");
        if (generalCat && generalCat.nextSibling && typeof categories.insertBefore === "function") {
          categories.insertBefore(catItem, generalCat.nextSibling);
        } else {
          categories.appendChild(catItem);
        }
      }

      if (catItem && catItem._mozaikaBoundManager !== this && typeof catItem.addEventListener === "function") {
        catItem._mozaikaBoundManager = this;
        const catOpts = this.createListenerOptions(catItem, "_mozaikaCatCtrl");
        const onActivate = (e) => {
          if (this._destroyed) return;
          e?.preventDefault?.();
          this.activateMozaikaPane(prefDoc, prefWin);
        };
        catItem.addEventListener("click", onActivate, catOpts);
        catItem.addEventListener("change-view", onActivate, catOpts);
      }

      // Bind category navigation to cleanly toggle Mozaika pane
      if (prefDoc._mozaikaNavManager !== this) {
        prefDoc._mozaikaNavManager = this;
        prefDoc._mozaikaNavBound = true;
        const navOpts = this.createListenerOptions(prefDoc, "_mozaikaNavCtrl");
        const onCategoryNav = (e) => {
          if (this._destroyed) return;
          const btn = e.target?.closest?.(".category, moz-page-nav-button") || e.target;
          const view = btn?.getAttribute?.("view") || btn?.getAttribute?.("value") || e.detail?.category;
          const localTag = (btn?.localName || btn?.tagName || "").toLowerCase();
          if (e.type === "click" && (localTag === "moz-page-nav-button" || localTag.endsWith(":moz-page-nav-button"))) {
            prefDoc._mozaikaUserNavigated = true;
            if (btn.id !== "category-mozaika") {
              const path = e.composedPath?.() || [];
              const hitShadowBtn = path.some((n) => n && n !== btn && (n?.localName || n?.tagName || "").toLowerCase() === "button");
              if (!hitShadowBtn) {
                const shadowBtn = btn.shadowRoot?.querySelector?.("button");
                if (shadowBtn && typeof shadowBtn.click === "function") {
                  shadowBtn.click();
                } else if (view && typeof prefWin?.gotoPref === "function") {
                  prefWin.gotoPref(view);
                }
              }
            }
            return;
          }
          if (btn && btn.id !== "category-mozaika" && view !== "paneMozaika") {
            prefDoc.documentElement?.removeAttribute?.("mozaika-active-pane");
            const mozPane = prefDoc.getElementById("mozaika-preferences-pane");
            if (mozPane) {
              mozPane.hidden = true;
              mozPane.setAttribute("hidden", "true");
            }
            const generalSec = prefDoc.getElementById("generalCategory");
            if (generalSec && (view === "paneGeneral" || !view)) {
              generalSec.hidden = false;
              generalSec.removeAttribute?.("hidden");
            }
            const cat = prefDoc.getElementById("category-mozaika");
            if (cat) {
              cat.removeAttribute("selected");
              cat.selected = false;
            }
            const paneScroller = prefDoc.getElementById?.("mainPrefPane");
            if (paneScroller && typeof paneScroller.scrollTop === "number") {
              paneScroller.scrollTop = 0;
            }
            const scroller = prefDoc.querySelector?.(".main-content");
            if (scroller && typeof scroller.scrollTop === "number") {
              scroller.scrollTop = 0;
            }
            this.updateUniversalBackButton(prefDoc);
            const winTimer = prefDoc.defaultView || this.win;
            winTimer?.setTimeout?.(() => {
              if (!this._destroyed) {
                this.enhanceStockFirefoxBentoDOM(prefDoc);
                this.rebrandPreferencesDocument(prefDoc);
                this.updateUniversalBackButton(prefDoc);
              }
            }, 35);
          }
        };
        if (typeof categories.addEventListener === "function") {
          categories.addEventListener("click", onCategoryNav, navOpts);
        }
        if (typeof prefDoc.addEventListener === "function") {
          prefDoc.addEventListener("change-view", onCategoryNav, navOpts);
          prefDoc.addEventListener("paneshown", onCategoryNav, navOpts);
        }
      }

      // 5. Inject `#mozaika-preferences-pane` into `#mainPrefPane`
      let pane = prefDoc.getElementById("mozaika-preferences-pane");
      if (!pane) {
        pane = this.createHTML(prefDoc, "div");
        pane.id = "mozaika-preferences-pane";
        pane.setAttribute("data-category", "paneMozaika");
        pane.setAttribute("hidden", "true");
        pane.hidden = true;

        this.setHTML(
          prefDoc,
          pane,
          `
          <div class="mozaika-pref-header-row" id="mozaika-pref-header">
            <div style="display:flex; align-items:center; gap:14px;">
              <span class="mozaika-pref-brand-logo" aria-hidden="true" style="display:inline-block; width:42px; height:42px; flex:0 0 42px; border-radius:11px; background-image:var(--mozaika-brand-logo-url, url('resource://mozaika/branding/mozaika-64.png')); background-size:contain; background-position:center; background-repeat:no-repeat;"></span>
              <div>
                <h1 class="mozaika-pref-title">Mozaika</h1>
                <p class="mozaika-pref-desc">Appearance, workspace canvas, shortcuts, and privacy protection</p>
              </div>
            </div>
          </div>

          <!-- ======================================================== -->
          <!-- SUBPAGE: OVERVIEW (Android Settings Hub)                 -->
          <!-- ======================================================== -->
          <div class="mozaika-pref-subpage" id="mozaika-subpage-overview" style="display:flex; flex-direction:column; gap:4px;">
            <!-- Section 1: Appearance & Home -->
            <div class="mozaika-pref-section">
              <div class="mozaika-pref-section-title">Appearance &amp; home</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item mozaika-pref-hub-card clickable" id="mozaika-hub-card-theme" data-hub-target="theme">
                  <span class="mozaika-pref-item-leading" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r="1.5"/><circle cx="17.5" cy="10.5" r="1.5"/><circle cx="8.5" cy="7.5" r="1.5"/><circle cx="6.5" cy="12.5" r="1.5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6H16c3.3 0 6-2.7 6-6 0-4.9-4.5-8.6-10-8.6z"/></svg></span>
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Theme &amp; style</div>
                    <div class="mozaika-pref-item-subtitle">Color palette, wallpapers, light or dark mode, and translucency</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <span class="mozaika-pref-chevron">›</span>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-pref-hub-card clickable" id="mozaika-hub-card-home" data-hub-target="home">
                  <span class="mozaika-pref-item-leading" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/></svg></span>
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Home screen</div>
                    <div class="mozaika-pref-item-subtitle">New tab launcher, app grid density, icon size, and taskbar media controls</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <span class="mozaika-pref-chevron">›</span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Section 2: Bars, Dock & Layout -->
            <div class="mozaika-pref-section">
              <div class="mozaika-pref-section-title">Bars, dock &amp; layout</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item mozaika-pref-hub-card clickable" id="mozaika-hub-card-toolbar" data-hub-target="toolbar">
                  <span class="mozaika-pref-item-leading" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18"/><path d="M7 7.5h4"/></svg></span>
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Toolbar &amp; address bar</div>
                    <div class="mozaika-pref-item-subtitle">Centered URL capsule, full URL display, and native toolbar customization</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <span class="mozaika-pref-chevron">›</span>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-pref-hub-card clickable" id="mozaika-hub-card-contextmenu" data-hub-target="contextmenu">
                  <span class="mozaika-pref-item-leading" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8"/><path d="M8 12h8"/><path d="M8 16h5"/></svg></span>
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Context menu</div>
                    <div class="mozaika-pref-item-subtitle">Drag to reorder right-click sections and hide extra actions under More options</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <span class="mozaika-pref-chevron">›</span>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-pref-hub-card clickable" id="mozaika-hub-card-compact" data-hub-target="compact">
                  <span class="mozaika-pref-item-leading" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg></span>
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Compact chrome &amp; sidebar</div>
                    <div class="mozaika-pref-item-subtitle">Tab bar position, auto-hiding bars, icon rail, and workspaces</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <span class="mozaika-pref-chevron">›</span>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-pref-hub-card clickable" id="mozaika-hub-card-essentials" data-hub-target="essentials">
                  <span class="mozaika-pref-item-leading" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/></svg></span>
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Pinned apps &amp; Bento dock</div>
                    <div class="mozaika-pref-item-subtitle">Dock grid columns, dormant style, URL lock mode, and external links</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <span class="mozaika-pref-chevron">›</span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Section 3: Browsing & Controls -->
            <div class="mozaika-pref-section">
              <div class="mozaika-pref-section-title">Browsing &amp; controls</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item mozaika-pref-hub-card clickable" id="mozaika-hub-card-split" data-hub-target="split">
                  <span class="mozaika-pref-item-leading" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/></svg></span>
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Split View &amp; 2D canvas</div>
                    <div class="mozaika-pref-item-subtitle">Multi-pane tab layouts, quick topology cycling, and pane balancing</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <span class="mozaika-pref-chevron">›</span>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-pref-hub-card clickable" id="mozaika-hub-card-search" data-hub-target="search">
                  <span class="mozaika-pref-item-leading" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></span>
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Floating search</div>
                    <div class="mozaika-pref-item-subtitle">Centered Ctrl+T &amp; + button launcher, live search suggestions, and commands</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <span class="mozaika-pref-chevron">›</span>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-pref-hub-card clickable" id="mozaika-hub-card-shortcuts" data-hub-target="shortcuts">
                  <span class="mozaika-pref-item-leading" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/></svg></span>
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Keyboard shortcuts</div>
                    <div class="mozaika-pref-item-subtitle">Glance hover triggers, arrow split keys, and custom keybindings</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <span class="mozaika-pref-chevron">›</span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Section 4: Privacy & Performance -->
            <div class="mozaika-pref-section">
              <div class="mozaika-pref-section-title">Privacy &amp; performance</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item mozaika-pref-hub-card clickable" id="mozaika-hub-card-privacy" data-hub-target="privacy">
                  <span class="mozaika-pref-item-leading" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v6c0 4.5-3 8.2-7 9-4-.8-7-4.5-7-9V6l7-3z"/></svg></span>
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Privacy &amp; security</div>
                    <div class="mozaika-pref-item-subtitle">Fingerprinting protection, zero telemetry, and Firefox tracking protection</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <span class="mozaika-pref-chevron">›</span>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-pref-hub-card clickable" id="mozaika-hub-card-performance" data-hub-target="performance">
                  <span class="mozaika-pref-item-leading" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg></span>
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Performance &amp; scrolling</div>
                    <div class="mozaika-pref-item-subtitle">120Hz spring scrolling, instant fullscreen, and background CPU priority</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <span class="mozaika-pref-chevron">›</span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Section 5: System & First-Run Setup -->
            <div class="mozaika-pref-section">
              <div class="mozaika-pref-section-title">System &amp; setup</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item" id="mozaika-pref-default-browser-row">
                  <span class="mozaika-pref-item-leading" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3.6 9h16.8"/><path d="M3.6 15h16.8"/><path d="M12 3a13 13 0 0 0 0 18"/><path d="M12 3a13 13 0 0 1 0 18"/></svg></span>
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Default browser</div>
                    <div class="mozaika-pref-item-subtitle" id="mozaika-pref-default-browser-desc">Make Mozaika your default for web links, HTML files, and PDFs</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <button type="button" class="mozaika-theme-action-pill primary" id="mozaika-pref-make-default-btn">Make default</button>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-pref-hub-card clickable" id="mozaika-pref-open-setup-wizard">
                  <span class="mozaika-pref-item-leading" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.2 5.4L20 10.6l-4.5 3.6L17 20l-5-3.2L7 20l1.5-5.8L4 10.6l5.8-2.2L12 3z"/></svg></span>
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Run setup experience</div>
                    <div class="mozaika-pref-item-subtitle">Revisit themes, tab bar layout, and feature previews in full screen</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <span class="mozaika-pref-chevron">›</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- ======================================================== -->
          <!-- SUBPAGE: THEME & STYLE (Official Android Settings Style) -->
          <!-- ======================================================== -->
          <div class="mozaika-pref-subpage" id="mozaika-subpage-theme" style="display:none; flex-direction:column; gap:4px;">
            <div class="mozaika-pref-subpage-header">
              <div style="min-width:0; flex:1;">
                <h2 class="mozaika-pref-subpage-title">Theme &amp; style</h2>
                <p class="mozaika-pref-subpage-desc">Colors, wallpaper, appearance mode, and translucency</p>
              </div>
            </div>

            <!-- Live Browser Preview -->
            <div class="mozaika-pref-section" id="mozaika-theme-preview-section">
              <div class="mozaika-pref-section-title">Preview</div>
              <div class="mozaika-theme-preview-stage" id="mozaika-theme-preview">
                <div class="mozaika-theme-preview-window" id="mozaika-preview-window">
                  <div class="mozaika-preview-backdrop" id="mozaika-preview-backdrop"></div>
                  <div class="mozaika-preview-shell" id="mozaika-preview-shell">
                    <div class="mozaika-preview-topbar" id="mozaika-preview-topbar">
                      <div class="mozaika-preview-nav-dots">
                        <span class="mozaika-preview-nav-dot" id="mozaika-preview-nav-1"></span>
                        <span class="mozaika-preview-nav-dot" id="mozaika-preview-nav-2"></span>
                        <span class="mozaika-preview-nav-dot" id="mozaika-preview-nav-3"></span>
                      </div>
                      <div class="mozaika-preview-urlbar" id="mozaika-preview-urlbar">
                        <span style="opacity:0.65;">Search or enter address</span>
                        <span style="opacity:0.55;">★</span>
                      </div>
                      <div class="mozaika-preview-win-dots">
                        <span class="mozaika-preview-win-dot" id="mozaika-preview-win-1"></span>
                        <span class="mozaika-preview-win-dot" id="mozaika-preview-win-2"></span>
                        <span class="mozaika-preview-win-dot" id="mozaika-preview-win-3"></span>
                      </div>
                    </div>
                    <div class="mozaika-preview-body">
                      <div class="mozaika-preview-sidebar" id="mozaika-preview-sidebar">
                        <div class="mozaika-preview-bento">
                          <div class="mozaika-preview-bento-tile" id="mozaika-preview-bento-1"><span class="mozaika-preview-bento-dot" id="mozaika-preview-bento-dot-1"></span></div>
                          <div class="mozaika-preview-bento-tile" id="mozaika-preview-bento-2"><span class="mozaika-preview-bento-dot" id="mozaika-preview-bento-dot-2"></span></div>
                          <div class="mozaika-preview-bento-tile" id="mozaika-preview-bento-3"><span class="mozaika-preview-bento-dot" id="mozaika-preview-bento-dot-3"></span></div>
                          <div class="mozaika-preview-bento-tile" id="mozaika-preview-bento-4"><span class="mozaika-preview-bento-dot" id="mozaika-preview-bento-dot-4"></span></div>
                        </div>
                        <div class="mozaika-preview-tab-active" id="mozaika-preview-tab-active">
                          <span style="width:6px; height:6px; border-radius:50%; background:currentColor; opacity:0.85; flex-shrink:0;"></span>
                          <span>Home</span>
                        </div>
                        <div class="mozaika-preview-tab-idle" id="mozaika-preview-tab-idle-1">
                          <span style="width:5px; height:5px; border-radius:50%; background:currentColor; opacity:0.5; flex-shrink:0;"></span>
                          <span class="mozaika-preview-tab-line" id="mozaika-preview-line-1"></span>
                        </div>
                        <div class="mozaika-preview-tab-idle" id="mozaika-preview-tab-idle-2">
                          <span style="width:5px; height:5px; border-radius:50%; background:currentColor; opacity:0.5; flex-shrink:0;"></span>
                          <span class="mozaika-preview-tab-line" id="mozaika-preview-line-2"></span>
                        </div>
                      </div>
                      <div class="mozaika-preview-viewport" id="mozaika-preview-viewport">
                        <div class="mozaika-preview-page-search" id="mozaika-preview-page-search">
                          <span style="width:7px; height:7px; border-radius:50%; background:currentColor; opacity:0.5;"></span>
                          <span style="opacity:0.6;">Mozaika Home</span>
                        </div>
                        <div class="mozaika-preview-page-tiles">
                          <div class="mozaika-preview-app-tile" id="mozaika-preview-app-1"><span class="mozaika-preview-app-glyph" id="mozaika-preview-glyph-1"></span></div>
                          <div class="mozaika-preview-app-tile" id="mozaika-preview-app-2"><span class="mozaika-preview-app-glyph" id="mozaika-preview-glyph-2"></span></div>
                          <div class="mozaika-preview-app-tile" id="mozaika-preview-app-3"><span class="mozaika-preview-app-glyph" id="mozaika-preview-glyph-3"></span></div>
                          <div class="mozaika-preview-app-tile" id="mozaika-preview-app-4"><span class="mozaika-preview-app-glyph" id="mozaika-preview-glyph-4"></span></div>
                        </div>
                        <div class="mozaika-preview-page-bar">
                          <span class="mozaika-preview-cta" id="mozaika-preview-cta">Action</span>
                          <span class="mozaika-preview-chip" id="mozaika-preview-chip">Tonal chip</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <div class="mozaika-theme-preview-caption">
                  <span id="mozaika-preview-caption-left">Dark · Material You</span>
                  <span id="mozaika-preview-caption-right">Translucent UI · 60%</span>
                </div>
              </div>
            </div>

            <!-- Section 0: Per-Space Theme Scope -->
            <div class="mozaika-pref-section" id="mozaika-pref-space-theme-section">
              <div class="mozaika-pref-section-title">Space theme</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Editing theme for</div>
                    <div class="mozaika-pref-item-subtitle" id="mozaika-pref-theme-space-subtitle">Customize your default theme or give any space its own theme</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <select id="mozaika-pref-theme-space-select" class="mozaika-pref-select" aria-label="Space to customize theme for">
                      <option value="ws-default">Default (Personal &amp; inherited)</option>
                    </select>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item" id="mozaika-pref-space-theme-custom-row" style="display:none;">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title" id="mozaika-pref-space-theme-custom-title">Custom theme for this space</div>
                    <div class="mozaika-pref-item-subtitle" id="mozaika-pref-space-theme-custom-subtitle">Inheriting Default theme — enable or pick any option below to customize</div>
                  </div>
                  <div class="mozaika-pref-item-trailing" style="display:flex;align-items:center;gap:10px;">
                    <button type="button" class="mozaika-theme-action-pill" id="mozaika-pref-space-theme-reset" style="display:none;">Reset</button>
                    <label class="mozaika-m3-switch" for="mozaika-pref-space-theme-enabled" title="Use custom theme for this space">
                      <input type="checkbox" id="mozaika-pref-space-theme-enabled" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>
              </div>
            </div>

            <!-- Section 1: Appearance -->
            <div class="mozaika-pref-section" id="mozaika-pref-material-you-group">
              <div class="mozaika-pref-section-title">Appearance</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Theme mode</div>
                    <div class="mozaika-pref-item-subtitle">Follow your system setting or pick Light or Dark</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <div class="mozaika-pref-appearance-tabs" id="mozaika-pref-appearance-tabs">
                      <button type="button" class="mozaika-pref-appearance-btn" data-mode="system">System</button>
                      <button type="button" class="mozaika-pref-appearance-btn" data-mode="light">Light</button>
                      <button type="button" class="mozaika-pref-appearance-btn" data-mode="dark">Dark</button>
                    </div>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack" id="mozaika-pref-browser-icon-row">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Browser icon</div>
                      <div class="mozaika-pref-item-subtitle" id="mozaika-pref-browser-icon-subtitle">Follows appearance · Currently Dark</div>
                    </div>
                  </div>
                  ${this.buildBrandIconPickerMarkup("mozaika-pref-icon")}
                </div>
              </div>
            </div>

            <!-- Section 2: Color palette -->
            <div class="mozaika-pref-section" id="mozaika-pref-palette-section">
              <div class="mozaika-pref-section-title">Color palette</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Use wallpaper colors</div>
                    <div class="mozaika-pref-item-subtitle">Automatically match browser colors to your wallpaper</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-use-wp-colors" title="Use colors from wallpaper">
                      <input type="checkbox" id="mozaika-pref-use-wp-colors" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack" id="mozaika-pref-palette-row">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Color theme</div>
                      <div class="mozaika-pref-item-subtitle" id="mozaika-pref-palette-subtitle">Pure Black, Pure White, or choose a color palette</div>
                    </div>
                    <input type="color" id="mozaika-pref-seed-color" value="#818cf8" aria-label="Pick custom color" />
                    <div class="mozaika-theme-custom-hex-row" id="mozaika-pref-custom-hex-wrap">
                      <input type="text" id="mozaika-pref-seed-input" value="#818CF8" class="mozaika-pref-text-input" aria-label="Custom hex color" />
                    </div>
                  </div>
                  <div class="mozaika-theme-wheel-row" id="mozaika-pref-palette-grid" role="group" aria-label="Color palettes"></div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack" id="mozaika-pref-variants-block">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Palette style</div>
                      <div class="mozaika-pref-item-subtitle">Adjust how vivid or muted generated colors appear</div>
                    </div>
                    <div class="mozaika-pref-variants-row" id="mozaika-pref-variants-row"></div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Section 3: Wallpaper -->
            <div class="mozaika-pref-section" id="mozaika-pref-wallpaper-section">
              <div class="mozaika-pref-section-title">Wallpaper</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item mozaika-theme-stack" id="mozaika-pref-wp-block">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Solid colors</div>
                      <div class="mozaika-pref-item-subtitle">Choose a clean solid backdrop or add your own wallpaper image</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <input type="file" id="mozaika-pref-wp-file" accept="image/*" />
                      <button type="button" class="mozaika-theme-action-pill" id="mozaika-pref-wp-upload">Add wallpaper</button>
                    </div>
                  </div>
                  <div class="mozaika-theme-custom-wp-strip" id="mozaika-pref-custom-wp-strip">
                    <div class="mozaika-theme-row-header" style="flex-wrap: nowrap;">
                      <img id="mozaika-pref-custom-wp-thumb" class="mozaika-theme-custom-wp-thumb" alt="" />
                      <div class="mozaika-pref-item-center" style="min-width: 0; flex: 1;">
                        <div class="mozaika-pref-item-title" id="mozaika-pref-custom-wp-name" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">Custom wallpaper</div>
                        <div class="mozaika-pref-item-subtitle">Active on Home and browser backdrop</div>
                      </div>
                      <button type="button" class="mozaika-theme-action-pill" id="mozaika-pref-wp-remove">Remove</button>
                    </div>
                  </div>
                  <div class="mozaika-pref-wp-grid" id="mozaika-pref-wp-grid" role="group" aria-label="Solid wallpaper colors"></div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack" id="mozaika-pref-wp-effect-block">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Live wallpaper effects</div>
                      <div class="mozaika-pref-item-subtitle">Add subtle animated atmosphere over your Home wallpaper</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-pref-blur-intensity-tabs" id="mozaika-pref-wp-effect-tabs">
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-wp-effect-btn" data-wp-effect="none">Off</button>
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-wp-effect-btn" data-wp-effect="snowfall">Snowfall</button>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack" id="mozaika-pref-wp-effect-tuning-row" hidden>
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Snowfall density</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-pref-blur-intensity-tabs" id="mozaika-pref-wp-intensity-tabs">
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-wp-intensity-btn" data-wp-intensity="light">Light</button>
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-wp-intensity-btn" data-wp-intensity="medium">Medium</button>
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-wp-intensity-btn" data-wp-intensity="heavy">Heavy</button>
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-wp-intensity-btn" data-wp-intensity="storm">Blizzard</button>
                      </div>
                    </div>
                  </div>
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Snowflake size</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-pref-blur-intensity-tabs" id="mozaika-pref-wp-size-tabs">
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-wp-size-btn" data-wp-size="small">Small</button>
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-wp-size-btn" data-wp-size="medium">Medium</button>
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-wp-size-btn" data-wp-size="large">Big</button>
                      </div>
                    </div>
                  </div>
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Wind</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-pref-blur-intensity-tabs" id="mozaika-pref-wp-wind-tabs">
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-wp-wind-btn" data-wp-wind="calm">Calm</button>
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-wp-wind-btn" data-wp-wind="breeze">Breeze</button>
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-wp-wind-btn" data-wp-wind="gust">Gust</button>
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-wp-wind-btn" data-wp-wind="storm">Storm</button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Section 4: Transparency -->
            <div class="mozaika-pref-section" id="mozaika-pref-blur-section">
              <div class="mozaika-pref-section-title">Transparency</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item" id="mozaika-pref-blur-card">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Translucent UI</div>
                    <div class="mozaika-pref-item-subtitle">Softly frosted toolbar and sidebar over your wallpaper</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-blur-enabled" title="Toggle translucent blurred browser UI">
                      <input type="checkbox" id="mozaika-pref-blur-enabled" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack" id="mozaika-pref-blur-strength-row">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Blur strength</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-pref-blur-intensity-tabs" id="mozaika-pref-blur-intensity-tabs">
                        <button type="button" class="mozaika-pref-blur-intensity-btn" data-intensity="subtle">Subtle</button>
                        <button type="button" class="mozaika-pref-blur-intensity-btn" data-intensity="balanced">Balanced</button>
                        <button type="button" class="mozaika-pref-blur-intensity-btn" data-intensity="deep">Deep</button>
                      </div>
                      <span id="mozaika-pref-blur-pct-badge" class="mozaika-slider-badge">60%</span>
                    </div>
                  </div>
                  <div class="mozaika-theme-row-header">
                    <input type="range" id="mozaika-pref-blur-slider" class="mozaika-m3-slider" min="10" max="100" step="1" value="60" />
                  </div>
                </div>
              </div>
            </div>

            <!-- Section 5: More -->
            <div class="mozaika-pref-section" id="mozaika-pref-theme-more-section">
              <div class="mozaika-pref-section-title">More</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item mozaika-theme-stack">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Use Firefox theme</div>
                      <div class="mozaika-pref-item-subtitle">Use an installed Mozilla Add-ons or built-in Firefox theme instead</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <label class="mozaika-m3-switch" for="mozaika-pref-use-fx-theme" title="Use Firefox native theme">
                        <input type="checkbox" id="mozaika-pref-use-fx-theme" />
                        <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                      </label>
                    </div>
                  </div>
                  <div id="mozaika-pref-fx-block" class="mozaika-theme-sub-block">
                    <select id="mozaika-pref-fx-select" class="mozaika-pref-select"></select>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Color details</div>
                    <div class="mozaika-pref-item-subtitle">Inspect active Material 3 tokens and CSS variables</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <button type="button" class="mozaika-theme-action-pill" id="mozaika-pref-toggle-palette-details">Show</button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Hidden by default — revealed via Color details or Overview Color Palette card -->
            <div class="mozaika-pref-section" id="mozaika-pref-active-palette-section" hidden>
              <div class="mozaika-pref-section-title">Color details</div>
              <div class="mozaika-pref-segmented-group" id="mozaika-pref-active-palette-group">
                <div class="mozaika-pref-segmented-item mozaika-theme-stack" id="mozaika-pref-palette-summary">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Active Color Pipeline Summary</div>
                    <div class="mozaika-pref-item-subtitle">Loading active theme source details...</div>
                  </div>
                </div>
                <div class="mozaika-pref-segmented-item mozaika-theme-stack" id="mozaika-pref-palette-ui-live">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Settings Page &amp; Hover Colors Currently Active</div>
                    <div class="mozaika-pref-item-subtitle">Inspecting live CSS variables in about:preferences...</div>
                  </div>
                </div>
                <div class="mozaika-pref-segmented-item mozaika-theme-stack" id="mozaika-pref-palette-m3-all">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Full Mozaika Material You Palette (30 M3 Colors)</div>
                    <div class="mozaika-pref-item-subtitle">Click any color swatch to copy its exact CSS variable code name.</div>
                  </div>
                </div>
                <div class="mozaika-pref-segmented-item mozaika-theme-stack" id="mozaika-pref-palette-mixes">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Mozaika UI Mixes, Pinned Dock, Split View &amp; Blur Tokens</div>
                    <div class="mozaika-pref-item-subtitle">Computed derived mixes used across chrome features.</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- ======================================================== -->
          <!-- SUBPAGE: HOME SCREEN (Android Settings Style)            -->
          <!-- ======================================================== -->
          <div class="mozaika-pref-subpage" id="mozaika-subpage-home" style="display:none; flex-direction:column; gap:4px;">
            <div class="mozaika-pref-subpage-header">
              <div style="min-width:0; flex:1;">
                <h2 class="mozaika-pref-subpage-title">Home screen</h2>
                <p class="mozaika-pref-subpage-desc">New tab launcher, grid layout, and icon sizing</p>
              </div>
            </div>

            <div class="mozaika-pref-section" id="mozaika-pref-home-group">
              <div class="mozaika-pref-section-title">Launcher &amp; grid</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Mozaika Home on new tabs</div>
                    <div class="mozaika-pref-item-subtitle">Use Mozaika's launcher, folders, and widgets on new tabs. Turn off for the standard New Tab page and to hide the Home icon.</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-home-enabled">
                      <input type="checkbox" id="mozaika-pref-home-enabled" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Grid layout</div>
                      <div class="mozaika-pref-item-subtitle">Columns and rows shown per home screen page</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-privacy-seg-tabs" role="group" aria-label="Home grid layout">
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-home-grid-4x4" data-sync-select="mozaika-pref-home-grid" data-sync-value="4x4">4 × 4</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-home-grid-5x4" data-sync-select="mozaika-pref-home-grid" data-sync-value="5x4">5 × 4</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-home-grid-6x4" data-sync-select="mozaika-pref-home-grid" data-sync-value="6x4">6 × 4</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-home-grid-7x5" data-sync-select="mozaika-pref-home-grid" data-sync-value="7x5">7 × 5</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-home-grid-9x7" data-sync-select="mozaika-pref-home-grid" data-sync-value="9x7">9 × 7</button>
                      </div>
                      <select id="mozaika-pref-home-grid" class="mozaika-pref-select mozaika-privacy-hidden-select" aria-hidden="true">
                        <option value="4x4">4 × 4</option>
                        <option value="5x4">5 × 4</option>
                        <option value="6x4">6 × 4</option>
                        <option value="7x5">7 × 5</option>
                        <option value="9x7">9 × 7</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Icon size</div>
                      <div class="mozaika-pref-item-subtitle">App squircle and folder thumbnail sizing</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-privacy-seg-tabs" role="group" aria-label="Home icon size">
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-home-icon-small" data-sync-select="mozaika-pref-home-icon-size" data-sync-value="small">Small</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-home-icon-medium" data-sync-select="mozaika-pref-home-icon-size" data-sync-value="medium">Medium</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-home-icon-large" data-sync-select="mozaika-pref-home-icon-size" data-sync-value="large">Large</button>
                      </div>
                      <select id="mozaika-pref-home-icon-size" class="mozaika-pref-select mozaika-privacy-hidden-select" aria-hidden="true">
                        <option value="small">Small</option>
                        <option value="medium">Medium</option>
                        <option value="large">Large</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Auto-focus search on Home</div>
                    <div class="mozaika-pref-item-subtitle">Automatically focus the Home search widget when opening or switching to Home so you can start typing right away</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-home-autofocus-search">
                      <input type="checkbox" id="mozaika-pref-home-autofocus-search" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Windows taskbar media controls</div>
                    <div class="mozaika-pref-item-subtitle">Show Previous, Play/Pause, and Next controls on taskbar previews</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-taskbar-media-controls">
                      <input type="checkbox" id="mozaika-pref-taskbar-media-controls" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- ======================================================== -->
          <!-- SUBPAGE: TOOLBAR (Android Settings Style)                -->
          <!-- ======================================================== -->
          <div class="mozaika-pref-subpage" id="mozaika-subpage-toolbar" style="display:none; flex-direction:column; gap:4px;">
            <div class="mozaika-pref-subpage-header">
              <div style="min-width:0; flex:1;">
                <h2 class="mozaika-pref-subpage-title">Toolbar &amp; address bar</h2>
                <p class="mozaika-pref-subpage-desc">Address bar alignment, full URL display, and top bar controls</p>
              </div>
            </div>

            <div class="mozaika-pref-section" id="mozaika-pref-toolbar-group">
              <div class="mozaika-pref-section-title">Address bar</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Centered address bar</div>
                    <div class="mozaika-pref-item-subtitle">Centers the URL capsule horizontally inside the window toolbar</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-urlbar-centered">
                      <input type="checkbox" id="mozaika-pref-urlbar-centered" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Show full URL</div>
                    <div class="mozaika-pref-item-subtitle">Display the https:// scheme and full path without trimming</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-urlbar-full-url">
                      <input type="checkbox" id="mozaika-pref-urlbar-full-url" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>
              </div>

              <div class="mozaika-pref-section-title" style="margin-top:18px;">Toolbar layout</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Customize toolbar buttons</div>
                    <div class="mozaika-pref-item-subtitle">Drag buttons in or out of the top toolbar using native Customize mode</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <button type="button" class="mozaika-pref-action-btn" id="mozaika-pref-open-native-customize">Customize toolbar</button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- ======================================================== -->
          <!-- SUBPAGE: CONTEXT MENU (Live Demo Preview + More Shelf)   -->
          <!-- ======================================================== -->
          <div class="mozaika-pref-subpage" id="mozaika-subpage-contextmenu" style="display:none; flex-direction:column; gap:4px;">
            <div class="mozaika-pref-subpage-header">
              <div style="min-width:0; flex:1;">
                <h2 class="mozaika-pref-subpage-title">Context menu</h2>
                <p class="mozaika-pref-subpage-desc">Preview how the right-click menu looks and drag or move options between the main menu and “More options”</p>
              </div>
            </div>

            <div class="mozaika-pref-section" id="mozaika-pref-contextmenu-group">
              <div class="mozaika-ctx-toolbar-row">
                <div class="mozaika-privacy-seg-tabs" role="group" aria-label="Context menu type">
                  <button type="button" class="mozaika-privacy-mode-btn active" id="mozaika-ctx-tab-page" data-ctx-menu="page">Page right-click</button>
                  <button type="button" class="mozaika-privacy-mode-btn" id="mozaika-ctx-tab-tab" data-ctx-menu="tab">Tab right-click</button>
                </div>
                <input type="search" id="mozaika-ctx-filter" class="mozaika-ctx-filter-input" placeholder="Search options…" aria-label="Filter context menu options" />
                <button type="button" class="mozaika-theme-action-pill" id="mozaika-ctx-reset">Reset defaults</button>
              </div>

              <div class="mozaika-ctx-context-bar" id="mozaika-ctx-context-bar" role="group" aria-label="Right-click target preview">
                <span class="mozaika-ctx-context-label">Show items for:</span>
                <button type="button" class="mozaika-ctx-chip-pill active" id="mozaika-ctx-preview-always" data-ctx-preview="always">Page (Always shown)</button>
                <button type="button" class="mozaika-ctx-chip-pill" id="mozaika-ctx-preview-link" data-ctx-preview="link">+ Link</button>
                <button type="button" class="mozaika-ctx-chip-pill" id="mozaika-ctx-preview-text" data-ctx-preview="text">+ Text / Input</button>
                <button type="button" class="mozaika-ctx-chip-pill" id="mozaika-ctx-preview-media" data-ctx-preview="media">+ Image / Media</button>
                <button type="button" class="mozaika-ctx-chip-pill" id="mozaika-ctx-preview-all" data-ctx-preview="all">All options</button>
              </div>

              <div class="mozaika-ctx-studio">
                <!-- Left Column: Realistic Demo Context Menu -->
                <div class="mozaika-ctx-zone" id="mozaika-ctx-zone-primary" data-ctx-zone="primary">
                  <div class="mozaika-ctx-zone-header">
                    <div class="mozaika-ctx-zone-title-wrap">
                      <span class="mozaika-ctx-zone-title">Demo menu</span>
                      <span class="mozaika-ctx-zone-count" id="mozaika-ctx-primary-count">0 options</span>
                    </div>
                    <button type="button" class="mozaika-theme-action-pill" id="mozaika-ctx-add-primary-sec">+ Section</button>
                  </div>
                  <div class="mozaika-ctx-zone-subtitle" id="mozaika-ctx-primary-subtitle">What appears immediately on right-click. Drag items or use ↑ ↓ / ▾ Hide.</div>

                  <div class="mozaika-ctx-demo-surface">
                    <div class="mozaika-ctx-demo-popup" id="mozaika-ctx-demo-popup">
                      <div class="mozaika-ctx-sections-list" id="mozaika-ctx-primary-sections"></div>
                      <div class="mozaika-ctx-demo-more-drawer" id="mozaika-ctx-demo-more-drawer" style="display:none;"></div>
                      <div class="mozaika-ctx-demo-more-sep" id="mozaika-ctx-demo-more-sep"></div>
                      <button type="button" class="mozaika-ctx-demo-more-btn" id="mozaika-ctx-demo-more-btn" aria-expanded="false">
                        <span id="mozaika-ctx-demo-more-label">More options (0)</span>
                        <span id="mozaika-ctx-demo-more-arrow">▾</span>
                      </button>
                    </div>
                  </div>
                </div>

                <!-- Right Column: More options (Hidden Tray) -->
                <div class="mozaika-ctx-zone" id="mozaika-ctx-zone-expanded" data-ctx-zone="expanded">
                  <div class="mozaika-ctx-zone-header">
                    <div class="mozaika-ctx-zone-title-wrap">
                      <span class="mozaika-ctx-zone-title">More options (hidden)</span>
                      <span class="mozaika-ctx-zone-count" id="mozaika-ctx-expanded-count">0 options</span>
                    </div>
                    <button type="button" class="mozaika-theme-action-pill" id="mozaika-ctx-add-expanded-sec">+ Section</button>
                  </div>
                  <div class="mozaika-ctx-zone-subtitle">Hidden under “More options” until clicked. Drag onto the demo menu or click “← Show” to move.</div>
                  <div class="mozaika-ctx-sections-list" id="mozaika-ctx-expanded-sections"></div>
                </div>
              </div>
            </div>
          </div>

          <!-- ======================================================== -->
          <!-- SUBPAGE: PINNED ESSENTIAL APPS (Android Settings Style)  -->
          <!-- ======================================================== -->
          <div class="mozaika-pref-subpage" id="mozaika-subpage-essentials" style="display:none; flex-direction:column; gap:4px;">
            <div class="mozaika-pref-subpage-header">
              <div style="min-width:0; flex:1;">
                <h2 class="mozaika-pref-subpage-title">Pinned apps &amp; Bento dock</h2>
                <p class="mozaika-pref-subpage-desc">Sidebar pin tiles, dormant hibernation, and URL lock behavior</p>
              </div>
            </div>

            <div class="mozaika-pref-section" id="mozaika-pref-essentials-group">
              <div class="mozaika-pref-section-title">Dock layout</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Pinned apps Bento dock</div>
                    <div class="mozaika-pref-item-subtitle">Show connected pin tiles at the top of the vertical sidebar</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-essentials-enabled">
                      <input type="checkbox" id="mozaika-pref-essentials-enabled" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Grid columns</div>
                      <div class="mozaika-pref-item-subtitle">Number of pinned app tiles per row</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-privacy-seg-tabs" role="group" aria-label="Pinned grid columns">
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-essentials-cols-2" data-sync-select="mozaika-pref-essentials-cols" data-sync-value="2">2</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-essentials-cols-3" data-sync-select="mozaika-pref-essentials-cols" data-sync-value="3">3</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-essentials-cols-4" data-sync-select="mozaika-pref-essentials-cols" data-sync-value="4">4</button>
                      </div>
                      <select id="mozaika-pref-essentials-cols" class="mozaika-pref-select mozaika-privacy-hidden-select" aria-hidden="true">
                        <option value="2">2 Columns</option>
                        <option value="3">3 Columns</option>
                        <option value="4">4 Columns</option>
                      </select>
                    </div>
                  </div>
                  <div class="mozaika-theme-sub-block">
                    <div class="mozaika-theme-row-header">
                      <div class="mozaika-pref-item-center">
                        <div class="mozaika-pref-item-title">Tile density</div>
                      </div>
                      <div class="mozaika-pref-item-trailing">
                        <div class="mozaika-privacy-seg-tabs" role="group" aria-label="Pinned tile density">
                          <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-essentials-size-compact" data-sync-select="mozaika-pref-essentials-size" data-sync-value="compact">Compact</button>
                          <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-essentials-size-balanced" data-sync-select="mozaika-pref-essentials-size" data-sync-value="balanced">Balanced</button>
                          <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-essentials-size-large" data-sync-select="mozaika-pref-essentials-size" data-sync-value="large">Large</button>
                        </div>
                        <select id="mozaika-pref-essentials-size" class="mozaika-pref-select mozaika-privacy-hidden-select" aria-hidden="true">
                          <option value="compact">Compact (Icon Only)</option>
                          <option value="balanced">Balanced (Medium)</option>
                          <option value="large">Large (Icon + App Label)</option>
                        </select>
                      </div>
                    </div>
                  </div>
                  <div class="mozaika-theme-sub-block">
                    <div class="mozaika-theme-row-header">
                      <div class="mozaika-pref-item-center">
                        <div class="mozaika-pref-item-title">Show app names on tab bar grid</div>
                        <div class="mozaika-pref-item-subtitle">Turn off for icon-only tiles in the sidebar grid</div>
                      </div>
                      <div class="mozaika-pref-item-trailing">
                        <label class="mozaika-m3-switch" for="mozaika-pref-essentials-show-labels">
                          <input type="checkbox" id="mozaika-pref-essentials-show-labels" />
                          <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                        </label>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Visible dock slots</div>
                      <div class="mozaika-pref-item-subtitle">Maximum apps shown in sidebar grid; choose which apps appear below or drag from Pins drawer</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-privacy-seg-tabs" role="group" aria-label="Maximum visible pinned apps">
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-essentials-max-4" data-sync-select="mozaika-pref-essentials-max" data-sync-value="4">4</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-essentials-max-6" data-sync-select="mozaika-pref-essentials-max" data-sync-value="6">6</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-essentials-max-8" data-sync-select="mozaika-pref-essentials-max" data-sync-value="8">8</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-essentials-max-12" data-sync-select="mozaika-pref-essentials-max" data-sync-value="12">12</button>
                      </div>
                      <select id="mozaika-pref-essentials-max" class="mozaika-pref-select mozaika-privacy-hidden-select" aria-hidden="true">
                        <option value="4">4 Apps</option>
                        <option value="6">6 Apps</option>
                        <option value="8">8 Apps (Default)</option>
                        <option value="12">12 Apps</option>
                      </select>
                    </div>
                  </div>
                  <div class="mozaika-theme-sub-block">
                    <div class="mozaika-theme-row-header">
                      <div class="mozaika-pref-item-center">
                        <div class="mozaika-pref-item-title">Apps shown in grid</div>
                        <div class="mozaika-pref-item-subtitle">Toggle which pinned tabs occupy the visible sidebar grid</div>
                      </div>
                      <div class="mozaika-pref-item-trailing">
                        <span class="mozaika-pref-dock-count-pill" id="mozaika-pref-essentials-dock-count">0 / 8</span>
                      </div>
                    </div>
                    <div class="mozaika-pref-dock-picker-grid" id="mozaika-pref-essentials-dock-picker"></div>
                  </div>
                </div>
              </div>

              <div class="mozaika-pref-section-title" style="margin-top:18px;">Behavior &amp; URL lock</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item mozaika-theme-stack">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Unopened icon style</div>
                      <div class="mozaika-pref-item-subtitle">Appearance of hibernated apps before first click</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-privacy-seg-tabs" role="group" aria-label="Unopened app icon style">
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-essentials-dormant-monochrome" data-sync-select="mozaika-pref-essentials-dormant" data-sync-value="monochrome">Monochrome</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-essentials-dormant-tinted" data-sync-select="mozaika-pref-essentials-dormant" data-sync-value="tinted">Theme tint</button>
                      </div>
                      <select id="mozaika-pref-essentials-dormant" class="mozaika-pref-select mozaika-privacy-hidden-select" aria-hidden="true">
                        <option value="monochrome">Monochrome Grayscale</option>
                        <option value="tinted">Material You Theme Color Tint</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Pinned URL lock</div>
                      <div class="mozaika-pref-item-subtitle">Keep pinned apps anchored to their home domain or URL (address bar navigation opens a new tab)</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-privacy-seg-tabs" role="group" aria-label="Pinned URL lock mode">
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-essentials-lock-domain" data-sync-select="mozaika-pref-essentials-lock" data-sync-value="domain">Domain lock</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-essentials-lock-strict" data-sync-select="mozaika-pref-essentials-lock" data-sync-value="strict">Strict URL</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-essentials-lock-off" data-sync-select="mozaika-pref-essentials-lock" data-sync-value="off">Unlocked</button>
                      </div>
                      <select id="mozaika-pref-essentials-lock" class="mozaika-pref-select mozaika-privacy-hidden-select" aria-hidden="true">
                        <option value="domain">Smart Same-Domain Lock (Recommended)</option>
                        <option value="strict">Strict Exact-URL Lock</option>
                        <option value="off">Unlocked (Off)</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">External links open in</div>
                      <div class="mozaika-pref-item-subtitle">Where external links clicked inside pinned apps open</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-privacy-seg-tabs" role="group" aria-label="External links destination">
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-essentials-ext-peek" data-sync-select="mozaika-pref-essentials-ext-target" data-sync-value="peek">Glance preview</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-essentials-ext-newtab" data-sync-select="mozaika-pref-essentials-ext-target" data-sync-value="newtab">New tab</button>
                      </div>
                      <select id="mozaika-pref-essentials-ext-target" class="mozaika-pref-select mozaika-privacy-hidden-select" aria-hidden="true">
                        <option value="peek">Glance Floating Preview (Recommended)</option>
                        <option value="newtab">New Normal Tab</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Right-click on pinned app</div>
                      <div class="mozaika-pref-item-subtitle">Choose between fast action icons or opening the full app settings editor</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-privacy-seg-tabs" role="group" aria-label="Pinned app right-click menu">
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-essentials-rc-quick" data-sync-select="mozaika-pref-essentials-right-click" data-sync-value="quick">Quick menu</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-essentials-rc-editor" data-sync-select="mozaika-pref-essentials-right-click" data-sync-value="editor">App settings</button>
                      </div>
                      <select id="mozaika-pref-essentials-right-click" class="mozaika-pref-select mozaika-privacy-hidden-select" aria-hidden="true">
                        <option value="quick">Quick Actions Menu (Recommended)</option>
                        <option value="editor">Full App Settings Editor</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- ======================================================== -->
          <!-- SUBPAGE: COMPACT CHROME & SIDEBAR                        -->
          <!-- ======================================================== -->
          <div class="mozaika-pref-subpage" id="mozaika-subpage-compact" style="display:none; flex-direction:column; gap:4px;">
            <div class="mozaika-pref-subpage-header">
              <div style="min-width:0; flex:1;">
                <h2 class="mozaika-pref-subpage-title">Compact chrome &amp; sidebar</h2>
                <p class="mozaika-pref-subpage-desc">Auto-hiding bars, workspaces, and sidebar controls</p>
              </div>
            </div>

            <div class="mozaika-pref-section" id="mozaika-pref-compact-group">
              <div class="mozaika-pref-section-title">Tab bar &amp; dock layout</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item mozaika-theme-stack" id="mozaika-pref-dock-pos-row">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Tab bar position</div>
                      <div class="mozaika-pref-item-subtitle">Dock tabs, pinned apps, workspaces &amp; tools on any edge</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-privacy-seg-tabs" id="mozaika-pref-dock-pos-tabs" role="group" aria-label="Tab bar position">
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-pref-dock-pos-btn" id="mozaika-pref-dock-pos-left" data-dock-pos="left">Left</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-pref-dock-pos-btn" id="mozaika-pref-dock-pos-right" data-dock-pos="right">Right</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-pref-dock-pos-btn" id="mozaika-pref-dock-pos-top" data-dock-pos="top">Top</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-pref-dock-pos-btn" id="mozaika-pref-dock-pos-bottom" data-dock-pos="bottom">Bottom</button>
                      </div>
                      <input type="checkbox" id="mozaika-pref-sidebar-right" style="display:none;" aria-hidden="true" />
                    </div>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack" id="mozaika-pref-sidebar-mode-row">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Tab bar mode</div>
                      <div class="mozaika-pref-item-subtitle" id="mozaika-pref-sidebar-mode-subtitle">Keep full tabs visible, collapse to an icon rail, or auto-hide on hover</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-privacy-seg-tabs" id="mozaika-pref-sidebar-mode-tabs" role="group" aria-label="Tab bar mode">
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-pref-sidebar-mode-btn" id="mozaika-pref-sidebar-mode-expanded" data-sidebar-mode="expanded">Expanded</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-pref-sidebar-mode-btn" id="mozaika-pref-sidebar-mode-rail" data-sidebar-mode="rail">Icon rail</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-pref-sidebar-mode-btn" id="mozaika-pref-sidebar-mode-hidden" data-sidebar-mode="hidden">Auto-hide</button>
                      </div>
                      <input type="checkbox" id="mozaika-pref-compact-sidebar" style="display:none;" aria-hidden="true" />
                    </div>
                  </div>
                  <div class="mozaika-theme-sub-block" id="mozaika-pref-sidebar-rail-hover-row">
                    <div class="mozaika-theme-row-header">
                      <div class="mozaika-pref-item-center">
                        <div class="mozaika-pref-item-title">Icon rail behavior</div>
                        <div class="mozaika-pref-item-subtitle">Static stays compact (Alt+B to extend) with hover close (×), folder &amp; media popouts &amp; live previews</div>
                      </div>
                      <div class="mozaika-pref-item-trailing">
                        <div class="mozaika-privacy-seg-tabs" id="mozaika-pref-sidebar-rail-behavior-tabs" role="group" aria-label="Icon rail behavior">
                          <button type="button" class="mozaika-privacy-mode-btn mozaika-pref-rail-behavior-btn" id="mozaika-pref-sidebar-rail-static-btn" data-rail-behavior="static">Static</button>
                          <button type="button" class="mozaika-privacy-mode-btn mozaika-pref-rail-behavior-btn" id="mozaika-pref-sidebar-rail-hover-btn" data-rail-behavior="hover">Expand on hover</button>
                        </div>
                        <input type="checkbox" id="mozaika-pref-sidebar-rail-hover" style="display:none;" aria-hidden="true" />
                      </div>
                    </div>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack" id="mozaika-pref-tabbar-scale-row">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title" id="mozaika-pref-tabbar-scale-title">Tab bar scale</div>
                      <div class="mozaika-pref-item-subtitle" id="mozaika-pref-tabbar-scale-subtitle">Scale tab height, icons, pinned apps, and controls</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-pref-blur-intensity-tabs" id="mozaika-pref-tabbar-scale-presets" role="group" aria-label="Scale presets">
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-tabbar-scale-preset-btn" data-scale-preset="85">Compact</button>
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-tabbar-scale-preset-btn" data-scale-preset="100">Default</button>
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-tabbar-scale-preset-btn" data-scale-preset="120">Large</button>
                      </div>
                      <span id="mozaika-pref-tabbar-scale-badge" class="mozaika-slider-badge">100%</span>
                    </div>
                  </div>
                  <div class="mozaika-theme-row-header">
                    <input type="range" id="mozaika-pref-tabbar-scale-slider" class="mozaika-m3-slider" min="75" max="135" step="5" value="100" />
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack" id="mozaika-pref-bezel-size-row">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Bezel size</div>
                      <div class="mozaika-pref-item-subtitle">Frame gap around the page viewport and compact sidebar across all modes</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-pref-blur-intensity-tabs" id="mozaika-pref-bezel-size-presets" role="group" aria-label="Bezel size presets">
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-bezel-preset-btn" data-bezel-preset="3">Thin</button>
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-bezel-preset-btn" data-bezel-preset="6">Default</button>
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-bezel-preset-btn" data-bezel-preset="9">Wide</button>
                      </div>
                      <span id="mozaika-pref-bezel-size-badge" class="mozaika-slider-badge">6px</span>
                    </div>
                  </div>
                  <div class="mozaika-theme-row-header">
                    <input type="range" id="mozaika-pref-bezel-size-slider" class="mozaika-m3-slider" min="0" max="12" step="1" value="6" />
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack" id="mozaika-pref-corner-radius-row">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Corner radius</div>
                      <div class="mozaika-pref-item-subtitle">Rounding on the page frame, split view tiles, and compact sidebar</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-pref-blur-intensity-tabs" id="mozaika-pref-corner-radius-presets" role="group" aria-label="Corner radius presets">
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-radius-preset-btn" data-radius-preset="2">Sharp</button>
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-radius-preset-btn" data-radius-preset="6">Default</button>
                        <button type="button" class="mozaika-pref-blur-intensity-btn mozaika-pref-radius-preset-btn" data-radius-preset="10">Round</button>
                      </div>
                      <span id="mozaika-pref-corner-radius-badge" class="mozaika-slider-badge">6px</span>
                    </div>
                  </div>
                  <div class="mozaika-theme-row-header">
                    <input type="range" id="mozaika-pref-corner-radius-slider" class="mozaika-m3-slider" min="0" max="14" step="1" value="6" />
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item" id="mozaika-pref-horiz-autohide-row" hidden>
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Auto-hide tab bar</div>
                    <div class="mozaika-pref-item-subtitle">Hide the top or bottom tab bar until hovered (works with both Expanded &amp; Icon rail)</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-horiz-autohide">
                      <input type="checkbox" id="mozaika-pref-horiz-autohide" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Auto-hide top toolbar</div>
                    <div class="mozaika-pref-item-subtitle">Reveal the address bar smoothly when hovering the top edge</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-compact-topbar">
                      <input type="checkbox" id="mozaika-pref-compact-topbar" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack" id="mozaika-pref-compact-topbar-style-row">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Top bar reveal style</div>
                      <div class="mozaika-pref-item-subtitle">Push content down cleanly or float frosted over the page</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-pref-topbar-style-tabs mozaika-privacy-seg-tabs" id="mozaika-pref-compact-topbar-style-tabs">
                        <button type="button" class="mozaika-pref-topbar-style-btn" id="mozaika-pref-topbar-style-pushdown" data-style="pushdown">Push-down</button>
                        <button type="button" class="mozaika-pref-topbar-style-btn" id="mozaika-pref-topbar-style-floating" data-style="floating">Floating overlay</button>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Compact sidebar media bar</div>
                    <div class="mozaika-pref-item-subtitle">Single-line player that expands on hover to save sidebar space</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-sidebar-media-compact">
                      <input type="checkbox" id="mozaika-pref-sidebar-media-compact" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack" id="mozaika-pref-active-glow-row">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Active tab glow</div>
                      <div class="mozaika-pref-item-subtitle">Soft ambient light from the active tab's icon or theme that illuminates surrounding controls</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-privacy-seg-tabs" id="mozaika-pref-active-glow-tabs" role="group" aria-label="Active tab glow">
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-pref-active-glow-btn" id="mozaika-pref-active-glow-favicon" data-glow-style="favicon">Tab icon</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-pref-active-glow-btn" id="mozaika-pref-active-glow-accent" data-glow-style="accent">Accent</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-pref-active-glow-btn" id="mozaika-pref-active-glow-neutral" data-glow-style="neutral">Glass</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-pref-active-glow-btn" id="mozaika-pref-active-glow-off" data-glow-style="off">Off</button>
                      </div>
                    </div>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item" id="mozaika-pref-open-before-unloaded-row">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Open new tabs before unloaded tabs</div>
                    <div class="mozaika-pref-item-subtitle">Treat trailing unloaded tabs as asleep so new tabs open ahead of them instead of at the bottom</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-open-before-unloaded">
                      <input type="checkbox" id="mozaika-pref-open-before-unloaded" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Last download badge</div>
                    <div class="mozaika-pref-item-subtitle">Show a draggable badge for your latest download above sidebar tools</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-sidebar-download-badge">
                      <input type="checkbox" id="mozaika-pref-sidebar-download-badge" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>
              </div>

              <div class="mozaika-pref-section-title" style="margin-top:18px;">Workspaces &amp; folders</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Workspace switcher</div>
                    <div class="mozaika-pref-item-subtitle">Group tabs and folders into spaces while keeping pinned apps global</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-workspaces-enabled">
                      <input type="checkbox" id="mozaika-pref-workspaces-enabled" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Scroll wheel workspace switch</div>
                    <div class="mozaika-pref-item-subtitle">Hold Ctrl and scroll over the sidebar to cycle spaces</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-workspaces-wheel">
                      <input type="checkbox" id="mozaika-pref-workspaces-wheel" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>
              </div>

              <div class="mozaika-pref-section-title" style="margin-top:18px;">Sidebar quick tools</div>
              <div class="mozaika-pref-item-subtitle" style="margin:0 0 10px 16px;">Star one primary button for direct click access and drag or reorder remaining tools.</div>
              <div class="mozaika-pref-segmented-group" id="mozaika-pref-vertical-tools-list"></div>
            </div>
          </div>

          <!-- ======================================================== -->
          <!-- SUBPAGE: FLOATING SEARCH                                 -->
          <!-- ======================================================== -->
          <div class="mozaika-pref-subpage" id="mozaika-subpage-search" style="display:none; flex-direction:column; gap:4px;">
            <div class="mozaika-pref-subpage-header">
              <div style="min-width:0; flex:1;">
                <h2 class="mozaika-pref-subpage-title">Floating search</h2>
                <p class="mozaika-pref-subpage-desc">Centered floating search bar with live suggestions and browsing history</p>
              </div>
            </div>

            <div class="mozaika-pref-section" id="mozaika-pref-floating-search-group">
              <div class="mozaika-pref-section-title">Triggers &amp; suggestions</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item mozaika-theme-stack">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Clicking &ldquo;+&rdquo; New Tab button opens</div>
                      <div class="mozaika-pref-item-subtitle">Choose whether clicking + in the tab bar opens a new tab page or the floating search bar</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-privacy-seg-tabs" role="group" aria-label="New Tab button action">
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-newtab-action-tab" data-sync-select="mozaika-pref-newtab-action" data-sync-value="new_tab">New page</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-newtab-action-search" data-sync-select="mozaika-pref-newtab-action" data-sync-value="floating_search">Floating search</button>
                      </div>
                      <select id="mozaika-pref-newtab-action" class="mozaika-pref-select mozaika-privacy-hidden-select" aria-hidden="true">
                        <option value="new_tab">New Tab Page</option>
                        <option value="floating_search">Floating Search Bar</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Open floating search on Ctrl+T</div>
                    <div class="mozaika-pref-item-subtitle">Launch the centered spotlight bar when opening a new tab</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-floating-search-ctrl-t">
                      <input type="checkbox" id="mozaika-pref-floating-search-ctrl-t" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Live search suggestions</div>
                    <div class="mozaika-pref-item-subtitle">Show instant search completions and matching sites as you type</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-floating-search-suggestions">
                      <input type="checkbox" id="mozaika-pref-floating-search-suggestions" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- ======================================================== -->
          <!-- SUBPAGE: SPLIT CANVAS                                    -->
          <!-- ======================================================== -->
          <div class="mozaika-pref-subpage" id="mozaika-subpage-split" style="display:none; flex-direction:column; gap:4px;">
            <div class="mozaika-pref-subpage-header">
              <div style="min-width:0; flex:1;">
                <h2 class="mozaika-pref-subpage-title">Split View &amp; 2D canvas</h2>
                <p class="mozaika-pref-subpage-desc">Tile up to four tabs in columns, rows, or a 2×2 grid</p>
              </div>
            </div>

            <div class="mozaika-pref-section" id="mozaika-pref-split-badge-group">
              <div class="mozaika-pref-section-title">Pane badges</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Split pane badges</div>
                    <div class="mozaika-pref-item-subtitle">Show domain &amp; close badge, compact close button only, or hide badges completely</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <div class="mozaika-pref-mode-tabs" id="mozaika-pref-split-badge-mode-tabs">
                      <button type="button" class="mozaika-pref-mode-tab" data-split-badge-mode="on">On</button>
                      <button type="button" class="mozaika-pref-mode-tab" data-split-badge-mode="compact">Compact (✕)</button>
                      <button type="button" class="mozaika-pref-mode-tab" data-split-badge-mode="off">Off</button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div class="mozaika-pref-section" id="mozaika-pref-split-vscreen-group">
              <div class="mozaika-pref-section-title">Virtual screen scaling</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Virtual Screen by default</div>
                    <div class="mozaika-pref-item-subtitle">Keep full desktop viewport dimensions and scale split panes proportionally without stretching</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-toggle">
                      <input type="checkbox" id="mozaika-pref-split-vscreen-default" />
                      <span class="mozaika-toggle-track"></span>
                    </label>
                  </div>
                </div>
              </div>
            </div>

            <div class="mozaika-pref-section" id="mozaika-pref-split-group">
              <div class="mozaika-pref-section-title">Canvas actions</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Start or add tab to Split View</div>
                    <div class="mozaika-pref-item-subtitle">Split the active tab with the next tab in the strip</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <button type="button" class="mozaika-theme-action-pill primary" id="mozaika-pref-action-split">Split tab</button>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Cycle split layout</div>
                    <div class="mozaika-pref-item-subtitle">Rotate between side-by-side columns, stacked rows, and grid views</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <button type="button" class="mozaika-theme-action-pill" id="mozaika-pref-action-cycle">Cycle</button>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Balance split sizes</div>
                    <div class="mozaika-pref-item-subtitle">Reset all visible split panes to equal proportions</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <button type="button" class="mozaika-theme-action-pill" id="mozaika-pref-action-balance">Balance</button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- ======================================================== -->
          <!-- SUBPAGE: PERFORMANCE & SCROLLING                         -->
          <!-- ======================================================== -->
          <div class="mozaika-pref-subpage" id="mozaika-subpage-performance" style="display:none; flex-direction:column; gap:4px;">
            <div class="mozaika-pref-subpage-header">
              <div style="min-width:0; flex:1;">
                <h2 class="mozaika-pref-subpage-title">Performance &amp; scrolling</h2>
                <p class="mozaika-pref-subpage-desc">Spring scroll physics, fullscreen timing, and background CPU scheduling</p>
              </div>
            </div>

            <div class="mozaika-pref-section" id="mozaika-pref-performance-group">
              <div class="mozaika-pref-section-title">Responsiveness</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">120Hz spring smooth scrolling</div>
                    <div class="mozaika-pref-item-subtitle">Mass-spring-damper scrolling physics (turn off for stock Firefox scroll)</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-scroll-msd">
                      <input type="checkbox" id="mozaika-pref-scroll-msd" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Instant fullscreen transitions</div>
                    <div class="mozaika-pref-item-subtitle">Remove fade animations when entering or exiting video fullscreen</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-instant-fullscreen">
                      <input type="checkbox" id="mozaika-pref-instant-fullscreen" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Keep background tabs at full CPU</div>
                    <div class="mozaika-pref-item-subtitle">Prevent Windows Efficiency Mode from throttling inactive background tabs</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-disable-ecoqos">
                      <input type="checkbox" id="mozaika-pref-disable-ecoqos" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- ======================================================== -->
          <!-- SUBPAGE: PRIVACY & SECURITY                               -->
          <!-- ======================================================== -->
          <div class="mozaika-pref-subpage" id="mozaika-subpage-privacy" style="display:none; flex-direction:column; gap:4px;">
            <div class="mozaika-pref-subpage-header">
              <div style="min-width:0; flex:1;">
                <h2 class="mozaika-pref-subpage-title">Privacy &amp; security</h2>
                <p class="mozaika-pref-subpage-desc">Mozaika fingerprinting shield and zero-telemetry lockdown working alongside Firefox tracking protection.</p>
              </div>
            </div>

            <!-- Section 1: Fingerprinting -->
            <div class="mozaika-pref-section" id="mozaika-pref-farbling-group">
              <div class="mozaika-pref-section-title">Fingerprinting</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item mozaika-theme-stack">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Fingerprinting protection</div>
                      <div class="mozaika-pref-item-subtitle" id="mozaika-pref-farbling-mode-summary">Randomized per-site fingerprint with zero site breakage</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-privacy-seg-tabs" id="mozaika-pref-farbling-mode-tabs" role="group" aria-label="Fingerprinting protection mode">
                        <button type="button" class="mozaika-privacy-mode-btn" data-farbling-mode="balanced">Balanced</button>
                        <button type="button" class="mozaika-privacy-mode-btn" data-farbling-mode="strict">Strict</button>
                        <button type="button" class="mozaika-privacy-mode-btn" data-farbling-mode="disabled">Off</button>
                      </div>
                      <select id="mozaika-pref-farbling-mode" class="mozaika-pref-select mozaika-privacy-hidden-select" aria-hidden="true">
                        <option value="balanced">Balanced</option>
                        <option value="strict">Strict</option>
                        <option value="disabled">Off</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-farbling-vector-row">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Canvas 2D</div>
                    <div class="mozaika-pref-item-subtitle">Adds invisible per-site pixel noise to canvas readouts</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-farbling-canvas">
                      <input type="checkbox" id="mozaika-pref-farbling-canvas" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-farbling-vector-row">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Web Audio</div>
                    <div class="mozaika-pref-item-subtitle">Applies inaudible buffer noise to block audio fingerprinting</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-farbling-audio">
                      <input type="checkbox" id="mozaika-pref-farbling-audio" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-farbling-vector-row">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">WebGL &amp; GPU</div>
                    <div class="mozaika-pref-item-subtitle">Masks GPU renderer strings and adds WebGL readout noise</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-farbling-webgl">
                      <input type="checkbox" id="mozaika-pref-farbling-webgl" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-farbling-vector-row">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">DOM geometry &amp; fonts</div>
                    <div class="mozaika-pref-item-subtitle">Applies sub-pixel jitter to element and font measurements</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-farbling-clientrects">
                      <input type="checkbox" id="mozaika-pref-farbling-clientrects" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-farbling-vector-row">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Hardware &amp; media devices</div>
                    <div class="mozaika-pref-item-subtitle">Normalizes CPU core count and randomizes device IDs per site</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-farbling-hardware">
                      <input type="checkbox" id="mozaika-pref-farbling-hardware" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Exempt sites</div>
                    <div class="mozaika-pref-item-subtitle">Comma-separated domains where fingerprinting protection is paused</div>
                  </div>
                  <input type="text" id="mozaika-pref-farbling-whitelist" class="mozaika-pref-text-input" placeholder="figma.com, canva.com, photopea.com" />
                </div>

                <div class="mozaika-pref-segmented-item mozaika-theme-stack">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Fingerprint diagnostics</div>
                      <div class="mozaika-pref-item-subtitle">Preview per-origin seed and hash variation</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <span class="mozaika-pref-badge" id="mozaika-farbling-status-badge">✓ Protected</span>
                      <button type="button" class="mozaika-theme-action-pill" id="mozaika-pref-toggle-farbling-diag">Show</button>
                    </div>
                  </div>
                  <div class="mozaika-theme-sub-block" id="mozaika-farbling-test-box" hidden style="display:none;">
                    <div class="mozaika-privacy-diag-grid">
                      <div>Origin: <code id="mozaika-farbling-test-origin">https://example.com</code></div>
                      <div>Seed: <code id="mozaika-farbling-test-seed">0x8F4A21B9</code></div>
                      <div>Canvas 2D: <code id="mozaika-farbling-test-canvas">a89f72b1</code></div>
                      <div>Web Audio: <code id="mozaika-farbling-test-audio">3e721a9c</code></div>
                    </div>
                    <div style="margin-top:6px;">
                      <button type="button" class="mozaika-theme-action-pill" id="mozaika-farbling-test-rotate-btn">Test another site</button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Section 2: Data collection & telemetry -->
            <div class="mozaika-pref-section" id="mozaika-pref-telemetry-group">
              <div class="mozaika-pref-section-title">Data collection &amp; telemetry</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Mozilla telemetry &amp; usage pings</div>
                    <div class="mozaika-pref-item-subtitle">Health reports, Daily Usage Pings, Studies, Nimbus rollouts, and Crash auto-submit</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <span class="mozaika-privacy-status-pill" id="mozaika-pref-telemetry-core-status">Blocked</span>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Ad measurement &amp; search data</div>
                    <div class="mozaika-pref-item-subtitle">Privacy-Preserving Attribution (PPA), DAP, Firefox Suggest collection, and SERP pings</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <span class="mozaika-privacy-status-pill" id="mozaika-pref-telemetry-ads-status">Blocked</span>
                  </div>
                </div>

                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Firefox Enhanced Tracking Protection</div>
                    <div class="mozaika-pref-item-subtitle">Blocks tracking ads, cookies, and cryptominers alongside Mozaika's shield</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <span class="mozaika-privacy-status-pill" id="mozaika-pref-etp-status">Strict</span>
                    <button type="button" class="mozaika-theme-action-pill" id="mozaika-pref-open-fx-privacy">Manage</button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Section 3: Browser cleanup -->
            <div class="mozaika-pref-section" id="mozaika-pref-debloat-group">
              <div class="mozaika-pref-section-title">Browser cleanup</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Remove Firefox clutter &amp; AI prompts</div>
                    <div class="mozaika-pref-item-subtitle">Hides AI chatbot, Pocket, Shopping, Firefox View, and sponsored recommendations</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <label class="mozaika-m3-switch" for="mozaika-pref-debloat-enabled">
                      <input type="checkbox" id="mozaika-pref-debloat-enabled" />
                      <span class="mozaika-m3-switch-track"><span class="mozaika-m3-switch-thumb"></span></span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- ======================================================== -->
          <!-- SUBPAGE: SHORTCUTS (Android Settings Style)              -->
          <!-- ======================================================== -->
          <div class="mozaika-pref-subpage" id="mozaika-subpage-shortcuts" style="display:none; flex-direction:column; gap:4px;">
            <div class="mozaika-pref-subpage-header">
              <div style="min-width:0; flex:1;">
                <h2 class="mozaika-pref-subpage-title">Keyboard shortcuts</h2>
                <p class="mozaika-pref-subpage-desc">Hover preview triggers, split navigation, and custom bindings</p>
              </div>
            </div>

            <div class="mozaika-pref-section" id="mozaika-pref-shortcuts-glance-group">
              <div class="mozaika-pref-section-title">Glance preview &amp; split arrows</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item mozaika-theme-stack">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Glance link trigger</div>
                      <div class="mozaika-pref-item-subtitle">Modifier held while clicking links to open a floating preview</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-privacy-seg-tabs" role="group" aria-label="Glance link click trigger">
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-peek-alt" data-sync-select="mozaika-pref-peek-activation" data-sync-value="alt">Alt + Click</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-peek-ctrl-alt" data-sync-select="mozaika-pref-peek-activation" data-sync-value="ctrl+alt">Ctrl + Alt</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-peek-shift-alt" data-sync-select="mozaika-pref-peek-activation" data-sync-value="shift+alt">Shift + Alt</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-peek-off" data-sync-select="mozaika-pref-peek-activation" data-sync-value="off">Off</button>
                      </div>
                      <select class="mozaika-pref-select mozaika-privacy-hidden-select" id="mozaika-pref-peek-activation" aria-hidden="true">
                        <option value="alt">Alt + Click</option>
                        <option value="ctrl+alt">Ctrl + Alt + Click</option>
                        <option value="shift+alt">Shift + Alt + Click</option>
                        <option value="off">Disabled</option>
                      </select>
                    </div>
                  </div>
                </div>
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Open Glance preview</div>
                    <div class="mozaika-pref-item-subtitle">Toggle the floating Glance window for the active page</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <button type="button" class="mozaika-pref-kbd mozaika-pref-shortcut-btn" id="mozaika-pref-shortcut-glanceOpen" data-shortcut="glanceOpen">Alt+P</button>
                  </div>
                </div>
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center">
                    <div class="mozaika-pref-item-title">Expand floating window</div>
                    <div class="mozaika-pref-item-subtitle">Promote open Glance to a full tab or zoom focused split pane</div>
                  </div>
                  <div class="mozaika-pref-item-trailing">
                    <button type="button" class="mozaika-pref-kbd mozaika-pref-shortcut-btn" id="mozaika-pref-shortcut-glanceExpand" data-shortcut="glanceExpand">Alt+Enter</button>
                  </div>
                </div>
                <div class="mozaika-pref-segmented-item mozaika-theme-stack">
                  <div class="mozaika-theme-row-header">
                    <div class="mozaika-pref-item-center">
                      <div class="mozaika-pref-item-title">Split with arrow keys</div>
                      <div class="mozaika-pref-item-subtitle">Modifier + Arrows to split tabs or move between panes</div>
                    </div>
                    <div class="mozaika-pref-item-trailing">
                      <div class="mozaika-privacy-seg-tabs" role="group" aria-label="Split arrow modifier">
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-split-arrows-both" data-sync-select="mozaika-pref-split-arrows-mod" data-sync-value="both">Alt &amp; Ctrl</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-split-arrows-alt" data-sync-select="mozaika-pref-split-arrows-mod" data-sync-value="alt">Alt only</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-split-arrows-ctrl" data-sync-select="mozaika-pref-split-arrows-mod" data-sync-value="ctrl">Ctrl only</button>
                        <button type="button" class="mozaika-privacy-mode-btn mozaika-sync-select-btn" id="mozaika-pill-split-arrows-off" data-sync-select="mozaika-pref-split-arrows-mod" data-sync-value="off">Off</button>
                      </div>
                      <select class="mozaika-pref-select mozaika-privacy-hidden-select" id="mozaika-pref-split-arrows-mod" aria-hidden="true">
                        <option value="both">Alt + Arrows &amp; Ctrl + Arrows</option>
                        <option value="alt">Alt + Arrows Only</option>
                        <option value="ctrl">Ctrl + Arrows Only</option>
                        <option value="off">Disabled</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div class="mozaika-pref-section" id="mozaika-pref-shortcuts-group">
              <div class="mozaika-pref-section-title">Keybindings (click a pill to record)</div>
              <div class="mozaika-pref-segmented-group">
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center"><div class="mozaika-pref-item-title">Bird's-eye workspace overview</div></div>
                  <div class="mozaika-pref-item-trailing"><button type="button" class="mozaika-pref-kbd mozaika-pref-shortcut-btn" id="mozaika-pref-shortcut-birdseye" data-shortcut="birdseye">Alt+W</button></div>
                </div>
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center"><div class="mozaika-pref-item-title">Add tab to Split View</div></div>
                  <div class="mozaika-pref-item-trailing"><button type="button" class="mozaika-pref-kbd mozaika-pref-shortcut-btn" id="mozaika-pref-shortcut-splitToggle" data-shortcut="splitToggle">Alt+V</button></div>
                </div>
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center"><div class="mozaika-pref-item-title">Cycle split layout</div></div>
                  <div class="mozaika-pref-item-trailing"><button type="button" class="mozaika-pref-kbd mozaika-pref-shortcut-btn" id="mozaika-pref-shortcut-splitCycle" data-shortcut="splitCycle">Alt+S</button></div>
                </div>
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center"><div class="mozaika-pref-item-title">Juggle split stage</div></div>
                  <div class="mozaika-pref-item-trailing"><button type="button" class="mozaika-pref-kbd mozaika-pref-shortcut-btn" id="mozaika-pref-shortcut-splitJuggle" data-shortcut="splitJuggle">Alt+J</button></div>
                </div>
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center"><div class="mozaika-pref-item-title">Balance split 50/50</div></div>
                  <div class="mozaika-pref-item-trailing"><button type="button" class="mozaika-pref-kbd mozaika-pref-shortcut-btn" id="mozaika-pref-shortcut-splitEqualize" data-shortcut="splitEqualize">Alt+E</button></div>
                </div>
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center"><div class="mozaika-pref-item-title">Fullscreen focused pane</div></div>
                  <div class="mozaika-pref-item-trailing"><button type="button" class="mozaika-pref-kbd mozaika-pref-shortcut-btn" id="mozaika-pref-shortcut-splitFullscreen" data-shortcut="splitFullscreen">Alt+F</button></div>
                </div>
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center"><div class="mozaika-pref-item-title">Exit Split View</div></div>
                  <div class="mozaika-pref-item-trailing"><button type="button" class="mozaika-pref-kbd mozaika-pref-shortcut-btn" id="mozaika-pref-shortcut-splitExit" data-shortcut="splitExit">Alt+U</button></div>
                </div>
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center"><div class="mozaika-pref-item-title">Auto-hide vertical sidebar</div></div>
                  <div class="mozaika-pref-item-trailing"><button type="button" class="mozaika-pref-kbd mozaika-pref-shortcut-btn" id="mozaika-pref-shortcut-compactSidebar" data-shortcut="compactSidebar">Alt+C</button></div>
                </div>
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center"><div class="mozaika-pref-item-title">Extend static icon rail</div></div>
                  <div class="mozaika-pref-item-trailing"><button type="button" class="mozaika-pref-kbd mozaika-pref-shortcut-btn" id="mozaika-pref-shortcut-sidebarRailExtend" data-shortcut="sidebarRailExtend">Alt+B</button></div>
                </div>
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center"><div class="mozaika-pref-item-title">Auto-hide top toolbar</div></div>
                  <div class="mozaika-pref-item-trailing"><button type="button" class="mozaika-pref-kbd mozaika-pref-shortcut-btn" id="mozaika-pref-shortcut-compactTopbar" data-shortcut="compactTopbar">Alt+T</button></div>
                </div>
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center"><div class="mozaika-pref-item-title">Reset pinned tab URL</div></div>
                  <div class="mozaika-pref-item-trailing"><button type="button" class="mozaika-pref-kbd mozaika-pref-shortcut-btn" id="mozaika-pref-shortcut-lockPinned" data-shortcut="lockPinned">Alt+R</button></div>
                </div>
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center"><div class="mozaika-pref-item-title">Previous workspace</div></div>
                  <div class="mozaika-pref-item-trailing"><button type="button" class="mozaika-pref-kbd mozaika-pref-shortcut-btn" id="mozaika-pref-shortcut-workspacePrev" data-shortcut="workspacePrev">Alt+[</button></div>
                </div>
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center"><div class="mozaika-pref-item-title">Next workspace</div></div>
                  <div class="mozaika-pref-item-trailing"><button type="button" class="mozaika-pref-kbd mozaika-pref-shortcut-btn" id="mozaika-pref-shortcut-workspaceNext" data-shortcut="workspaceNext">Alt+]</button></div>
                </div>
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center"><div class="mozaika-pref-item-title">Jump to workspace 1–9</div></div>
                  <div class="mozaika-pref-item-trailing"><kbd class="mozaika-pref-kbd">Alt+1..9</kbd></div>
                </div>
                <div class="mozaika-pref-segmented-item">
                  <div class="mozaika-pref-item-center"><div class="mozaika-pref-item-title">Toggle Pins drawer</div></div>
                  <div class="mozaika-pref-item-trailing"><button type="button" class="mozaika-pref-kbd mozaika-pref-shortcut-btn" id="mozaika-pref-shortcut-pinsDrawer" data-shortcut="pinsDrawer">Ctrl+Space</button></div>
                </div>
              </div>
              <div style="margin-top:12px; display:flex; justify-content:flex-end;">
                <button type="button" class="mozaika-theme-action-pill" id="mozaika-pref-shortcuts-reset">Reset defaults</button>
              </div>
            </div>
          </div>
          `
        );

        mainPrefPane.appendChild(pane);
        const palSecInit = prefDoc.getElementById("mozaika-pref-active-palette-section");
        if (palSecInit) {
          palSecInit.hidden = true;
          palSecInit.setAttribute?.("hidden", "true");
          if (palSecInit.style) palSecInit.style.display = "none";
        }
        const diagBoxInit = prefDoc.getElementById("mozaika-farbling-test-box");
        if (diagBoxInit) {
          diagBoxInit.hidden = true;
          diagBoxInit.setAttribute?.("hidden", "true");
          if (diagBoxInit.style) diagBoxInit.style.display = "none";
        }
        this.bindPaneEvents(prefDoc, pane);
      } else if (prefDoc._mozaikaBoundManager !== this) {
        this.bindPaneEvents(prefDoc, pane);
      }

      // Legacy XUL .category fallback hook (moz-page-nav-button is handled via onCategoryNav / gotoPref wrapper)
      if (categories._mozaikaCatHookManager !== this) {
        categories._mozaikaCatHookManager = this;
        categories._mozaikaCatHooked = true;
        const hookOpts = this.createListenerOptions(categories, "_mozaikaCatHookCtrl");
        categories.addEventListener(
          "click",
          (e) => {
            if (this._destroyed) return;
            const clickedCat = e.target?.closest?.(".category") || e.target;
            const clickedLocal = (clickedCat?.localName || clickedCat?.tagName || "").toLowerCase();
            if (
              clickedCat &&
              clickedCat.id &&
              clickedCat.id !== "category-mozaika" &&
              clickedLocal !== "moz-page-nav-button" &&
              !clickedLocal.endsWith(":moz-page-nav-button")
            ) {
              const mozPane = prefDoc.getElementById("mozaika-preferences-pane");
              if (mozPane) {
                mozPane.hidden = true;
                mozPane.setAttribute("hidden", "true");
              }
              const mozCat = prefDoc.getElementById("category-mozaika");
              if (mozCat) {
                mozCat.removeAttribute("selected");
              }
            }
          },
          hookOpts
        );
      }

      // Observe lazy stock Firefox pane hydration so new shadow DOM elements & rows get styled
      if (mainPrefPane && !mainPrefPane._mozaikaBentoObs) {
        const ObsCtor =
          prefWin?.MutationObserver ||
          prefDoc.defaultView?.MutationObserver ||
          (typeof MutationObserver === "function" ? MutationObserver : null);
        if (ObsCtor) {
          let debounceTimer = null;
          const obs = new ObsCtor(() => {
            if (this._destroyed) {
              try { obs.disconnect(); } catch (_) {}
              return;
            }
            if (debounceTimer) return;
            const winTimer = prefDoc.defaultView || this.win;
            debounceTimer = winTimer?.setTimeout?.(() => {
              debounceTimer = null;
              if (!this._destroyed) {
                this.enhanceStockFirefoxBentoDOM(prefDoc);
                this.rebrandPreferencesDocument(prefDoc);
                this.updateUniversalBackButton(prefDoc);
              }
            }, 40);
          });
          mainPrefPane._mozaikaBentoObs = obs;
          this._activeObservers.add(obs);
          try {
            obs.observe(mainPrefPane, {
              childList: true,
              subtree: true,
              attributes: true,
              attributeFilter: ["hidden", "selected"],
            });
          } catch (_) {}
        }
      }

      if (!prefDoc._mozaikaL10nReadyHooked && prefDoc.l10n?.ready?.then) {
        prefDoc._mozaikaL10nReadyHooked = true;
        prefDoc.l10n.ready.then(() => {
          if (!this._destroyed) {
            this.rebrandPreferencesDocument(prefDoc);
            this.enhanceStockFirefoxBentoDOM(prefDoc);
          }
        }).catch?.(() => {});
      }

      this.injectUniversalBackButton(prefDoc);
      this.installDefaultPaneAndBackHooks(prefDoc, prefWin);

      if (!prefDoc._mozaikaDefaultFocusHooked) {
        prefDoc._mozaikaDefaultFocusHooked = true;
        const onFocusRefresh = () => {
          if (this._destroyed) return;
          this.syncDefaultBrowserControls(prefDoc);
        };
        prefWin?.addEventListener?.("focus", onFocusRefresh);
        prefDoc.addEventListener?.("visibilitychange", () => {
          if (prefDoc.visibilityState === "visible") onFocusRefresh();
        });
      }

      this.syncPaneControls(prefDoc);
      this.applyThemeToPreferencesDocument(prefDoc);
      this.enhanceStockFirefoxBentoDOM(prefDoc);
      this.rebrandPreferencesDocument(prefDoc);

      // 6. Auto-activate Mozaika pane on default empty/#general/#mozaika load (or about:mozaika),
      // while preserving explicit deep links (#privacy, #sync, #search, etc.)
      const hash = String(prefDoc.location?.hash || "").toLowerCase();
      const fullUrl = String(urlHint || prefDoc.location?.href || "").toLowerCase();
      const isDefaultOrMozaika =
        !hash ||
        hash === "#" ||
        hash === "#general" ||
        hash === "#mozaika" ||
        hash === "#panemozaika" ||
        fullUrl.includes("#mozaika") ||
        fullUrl.startsWith("about:mozaika");
      if (isDefaultOrMozaika) {
        if (!prefDoc._mozaikaUserNavigated) {
          prefDoc._mozaikaStartupGuardUntil = Date.now() + 1200;
        }
        this.activateMozaikaPane(prefDoc, prefWin);
      }
      this.updateUniversalBackButton(prefDoc);
    }

    getActiveSettingsView(prefDoc, prefWin) {
      if (!prefDoc) return "";
      if (prefDoc.documentElement?.getAttribute?.("mozaika-active-pane") === "paneMozaika") {
        return "paneMozaika";
      }
      const mozPane = prefDoc.getElementById?.("mozaika-preferences-pane");
      if (mozPane && !mozPane.hidden && mozPane.getAttribute?.("hidden") !== "true") {
        return "paneMozaika";
      }
      const categories = prefDoc.getElementById?.("categories");
      if (categories?.currentView) {
        return String(categories.currentView);
      }
      const selected =
        categories?.selectedItem ||
        Array.from(categories?.children || []).find(
          (c) => c?.selected === true || c?.getAttribute?.("selected") === "true"
        );
      return String(
        selected?.getAttribute?.("view") ||
          selected?.getAttribute?.("value") ||
          prefWin?.gLastHash ||
          ""
      );
    }

    recordNavigationState(prefDoc, prevState, nextState) {
      if (!prefDoc || this._mozaikaSuppressHistory || !prevState?.pane || !nextState?.pane) return;
      if (prevState.pane === "paneSearchResults" || nextState.pane === "paneSearchResults") return;
      if (
        prevState.pane === nextState.pane &&
        (prevState.pane !== "paneMozaika" || prevState.subpage === nextState.subpage)
      ) {
        return;
      }
      if (!Array.isArray(prefDoc._mozaikaNavHistory)) {
        prefDoc._mozaikaNavHistory = [];
      }
      const top = prefDoc._mozaikaNavHistory[prefDoc._mozaikaNavHistory.length - 1];
      if (top && top.pane === prevState.pane && top.subpage === prevState.subpage) {
        return;
      }
      prefDoc._mozaikaNavHistory.push({
        pane: prevState.pane,
        subpage: prevState.pane === "paneMozaika" ? (prevState.subpage || "overview") : null,
      });
      if (prefDoc._mozaikaNavHistory.length > 40) {
        prefDoc._mozaikaNavHistory.shift();
      }
    }

    getNativeSubpageParent(view) {
      const parentMap = {
        paneContainers: "paneTabsBrowsing",
        paneConnectionSecurity: "panePrivacy",
        paneDnsOverHttps: "panePrivacy",
        paneEtp: "panePrivacy",
        paneEtpCustomize: "panePrivacy",
        paneHistory: "panePrivacy",
        paneVpnSiteRules: "panePrivacy",
        paneManageAddresses: "panePasswordsAutofill",
        paneManagePersonalInfo: "panePasswordsAutofill",
        paneManagePayments: "panePasswordsAutofill",
        paneManageMemories: "paneAi",
        panePersonalizeSmartWindow: "paneAi",
        paneCustomHomepage: "paneHome",
      };
      return parentMap[view] || "";
    }

    injectUniversalBackButton(prefDoc) {
      if (!prefDoc) return null;
      const searchContainer = prefDoc.getElementById?.("search-container");
      if (!searchContainer) return null;
      let btn = prefDoc.getElementById?.("mozaika-pref-universal-back");
      if (!btn) {
        btn = this.createHTML(prefDoc, "button");
        btn.id = "mozaika-pref-universal-back";
        btn.type = "button";
        btn.className = "mozaika-pref-universal-back";
        btn.setAttribute("aria-label", "Back");
        btn.setAttribute("title", "Back");
        this.setHTML(
          prefDoc,
          btn,
          `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg>`
        );
        const searchInput = prefDoc.getElementById?.("searchInput");
        if (searchInput && searchInput.parentNode === searchContainer && typeof searchContainer.insertBefore === "function") {
          searchContainer.insertBefore(btn, searchInput);
        } else {
          searchContainer.appendChild?.(btn);
        }
      }
      if (!btn._mozaikaBackBound && typeof btn.addEventListener === "function") {
        btn._mozaikaBackBound = true;
        const backOpts = this.createListenerOptions(btn, "_mozaikaUniversalBackCtrl");
        const onBackClick = () => {
          if (this._destroyed) return;
          this.navigateBackInPreferences(prefDoc, prefDoc.defaultView || this.win);
        };
        if (backOpts) {
          btn.addEventListener("click", onBackClick, backOpts);
        } else {
          btn.addEventListener("click", onBackClick);
        }
      }
      return btn;
    }

    updateUniversalBackButton(prefDoc) {
      if (!prefDoc) return;
      const btn = prefDoc.getElementById?.("mozaika-pref-universal-back");
      if (!btn) return;
      const prefWin = prefDoc.defaultView || this.win;
      const activeView = this.getActiveSettingsView(prefDoc, prefWin);
      const searchInput = prefDoc.getElementById?.("searchInput");
      const hasSearch = Boolean(searchInput?.value && String(searchInput.value).trim());
      const inSearch = activeView === "paneSearchResults" || hasSearch;
      const inMozaikaSubpage = activeView === "paneMozaika" && this.activeSubpage && this.activeSubpage !== "overview";
      const hasHistory = Array.isArray(prefDoc._mozaikaNavHistory) && prefDoc._mozaikaNavHistory.length > 0;
      const hasNativeHeaderBack = Boolean(
        Array.from(prefDoc.querySelectorAll?.("#mainPrefPane moz-page-header") || []).find((h) => {
          const rect = h.getBoundingClientRect?.();
          return rect && rect.height > 0 && h.shadowRoot?.querySelector?.('moz-button[data-l10n-id*="back"], .back-button');
        })
      );
      const canGoBack = Boolean(inSearch || inMozaikaSubpage || hasHistory || hasNativeHeaderBack);
      btn.disabled = !canGoBack;
      btn.setAttribute?.("aria-disabled", String(!canGoBack));
      const label = inSearch
        ? "Clear search"
        : inMozaikaSubpage
          ? "Back to Mozaika"
          : hasHistory || hasNativeHeaderBack
            ? "Back"
            : "Back";
      btn.setAttribute?.("title", label);
      btn.setAttribute?.("aria-label", label);
    }

    navigateBackInPreferences(prefDoc, prefWin = null) {
      if (!prefDoc) return false;
      const winTarget = prefWin || prefDoc.defaultView || this.win;
      const activeView = this.getActiveSettingsView(prefDoc, winTarget);
      const searchInput = prefDoc.getElementById?.("searchInput");
      const hasSearch = Boolean(searchInput?.value && String(searchInput.value).trim());

      if (activeView === "paneSearchResults" || hasSearch) {
        if (searchInput) {
          searchInput.value = "";
          try { searchInput.dispatchEvent(new Event("input", { bubbles: true })); } catch (_) {}
          try { searchInput.dispatchEvent(new Event("search", { bubbles: true })); } catch (_) {}
        }
        const preSearch = prefDoc._mozaikaPreSearchState;
        prefDoc._mozaikaPreSearchState = null;
        if (preSearch?.pane === "paneMozaika") {
          this.activeSubpage = preSearch.subpage || "overview";
          this.activateMozaikaPane(prefDoc, winTarget);
        }
        this.updateUniversalBackButton(prefDoc);
        return true;
      }

      if (activeView === "paneMozaika" && this.activeSubpage && this.activeSubpage !== "overview") {
        let targetSubpage = "overview";
        if (Array.isArray(prefDoc._mozaikaNavHistory) && prefDoc._mozaikaNavHistory.length > 0) {
          const top = prefDoc._mozaikaNavHistory[prefDoc._mozaikaNavHistory.length - 1];
          if (top?.pane === "paneMozaika") {
            prefDoc._mozaikaNavHistory.pop();
            targetSubpage = top.subpage || "overview";
          }
        }
        this._mozaikaSuppressHistory = true;
        try {
          this.setSubpage(prefDoc, targetSubpage);
        } finally {
          this._mozaikaSuppressHistory = false;
        }
        this.updateUniversalBackButton(prefDoc);
        return true;
      }

      if (Array.isArray(prefDoc._mozaikaNavHistory) && prefDoc._mozaikaNavHistory.length > 0) {
        const prev = prefDoc._mozaikaNavHistory.pop();
        this._mozaikaSuppressHistory = true;
        try {
          if (prev.pane === "paneMozaika") {
            this.activeSubpage = prev.subpage || "overview";
            this.activateMozaikaPane(prefDoc, winTarget);
          } else if (typeof winTarget?.gotoPref === "function") {
            winTarget.gotoPref(prev.pane);
          }
        } finally {
          this._mozaikaSuppressHistory = false;
        }
        this.updateUniversalBackButton(prefDoc);
        return true;
      }

      const visHeader = Array.from(prefDoc.querySelectorAll?.("#mainPrefPane moz-page-header") || []).find((h) => {
        const rect = h.getBoundingClientRect?.();
        return rect && rect.height > 0 && h.shadowRoot?.querySelector?.('moz-button[data-l10n-id*="back"], .back-button');
      });
      if (visHeader) {
        const shadowBack = visHeader.shadowRoot.querySelector('moz-button[data-l10n-id*="back"], .back-button');
        if (shadowBack && typeof shadowBack.click === "function") {
          shadowBack.click();
          this.updateUniversalBackButton(prefDoc);
          return true;
        }
      }

      const fallbackParent = this.getNativeSubpageParent(activeView);
      if (fallbackParent && fallbackParent !== activeView && typeof winTarget?.gotoPref === "function") {
        this._mozaikaSuppressHistory = true;
        try {
          winTarget.gotoPref(fallbackParent);
        } finally {
          this._mozaikaSuppressHistory = false;
        }
        this.updateUniversalBackButton(prefDoc);
        return true;
      }

      if (activeView !== "paneMozaika") {
        this._mozaikaSuppressHistory = true;
        try {
          this.activeSubpage = "overview";
          this.activateMozaikaPane(prefDoc, winTarget);
        } finally {
          this._mozaikaSuppressHistory = false;
        }
        this.updateUniversalBackButton(prefDoc);
        return true;
      }

      this.updateUniversalBackButton(prefDoc);
      return false;
    }

    installDefaultPaneAndBackHooks(prefDoc, prefWin) {
      if (!prefDoc || prefDoc._mozaikaHooksInstalled) return;
      prefDoc._mozaikaHooksInstalled = true;
      const opts = this.createListenerOptions(prefDoc, "_mozaikaDefaultBackHooksCtrl");
      const self = this;

      const categories = prefDoc.getElementById?.("categories");
      const mainPrefPane = prefDoc.getElementById?.("mainPrefPane");
      const searchInput = prefDoc.getElementById?.("searchInput");

      const markUserNav = (ev) => {
        if (self._destroyed) return;
        if (ev?.isTrusted === false) return;
        prefDoc._mozaikaUserNavigated = true;
      };
      if (categories && typeof categories.addEventListener === "function") {
        categories.addEventListener("pointerdown", markUserNav, { ...(opts || {}), capture: true });
        categories.addEventListener("keydown", markUserNav, { ...(opts || {}), capture: true });
      }
      if (mainPrefPane && typeof mainPrefPane.addEventListener === "function") {
        mainPrefPane.addEventListener("click", markUserNav, { ...(opts || {}), capture: true });
      }
      if (searchInput && typeof searchInput.addEventListener === "function") {
        const onSearchEvt = () => {
          if (self._destroyed) return;
          prefDoc._mozaikaUserNavigated = true;
          const val = String(searchInput.value || "").trim();
          const curView = self.getActiveSettingsView(prefDoc, prefWin);
          if (val && curView !== "paneSearchResults" && !prefDoc._mozaikaPreSearchState) {
            prefDoc._mozaikaPreSearchState = {
              pane: curView || "paneMozaika",
              subpage: curView === "paneMozaika" ? (self.activeSubpage || "overview") : null,
            };
          } else if (!val && prefDoc._mozaikaPreSearchState?.pane === "paneMozaika") {
            const restoreSub = prefDoc._mozaikaPreSearchState.subpage || "overview";
            prefDoc._mozaikaPreSearchState = null;
            const timerWin = prefDoc.defaultView || self.win;
            timerWin?.setTimeout?.(() => {
              if (!self._destroyed && !String(searchInput.value || "").trim()) {
                self.activeSubpage = restoreSub;
                self.activateMozaikaPane(prefDoc, prefWin);
              }
            }, 25);
          }
          self.updateUniversalBackButton(prefDoc);
        };
        searchInput.addEventListener("input", onSearchEvt, opts);
        searchInput.addEventListener("search", onSearchEvt, opts);
      }

      if (prefWin && typeof prefWin.gotoPref === "function" && !prefWin._mozaikaGotoPrefWrapped) {
        const origGotoPref = prefWin.gotoPref.bind(prefWin);
        prefWin._mozaikaGotoPrefWrapped = true;
        prefWin.gotoPref = function (aCategory, ...rest) {
          if (self._destroyed) {
            return origGotoPref(aCategory, ...rest);
          }
          const req = String(aCategory || "");
          const hash = String(prefDoc.location?.hash || "").toLowerCase();
          const startupBlocking =
            !self._mozaikaInActivate &&
            !prefDoc._mozaikaUserNavigated &&
            Date.now() < (prefDoc._mozaikaStartupGuardUntil || 0) &&
            (!hash || hash === "#" || hash === "#general" || hash === "#mozaika" || hash === "#panemozaika") &&
            (!req || req === "paneSync" || req === "paneGeneral");
          if (startupBlocking) {
            self.activateMozaikaPane(prefDoc, prefWin);
            return undefined;
          }

          const prevPane = self.getActiveSettingsView(prefDoc, prefWin);
          const prevSub = prevPane === "paneMozaika" ? (self.activeSubpage || "overview") : null;
          const nextPane = req || "paneMozaika";

          if (!self._mozaikaInActivate && nextPane === "paneMozaika") {
            self.recordNavigationState(
              prefDoc,
              { pane: prevPane, subpage: prevSub },
              { pane: "paneMozaika", subpage: self.activeSubpage || "overview" }
            );
            self.activateMozaikaPane(prefDoc, prefWin);
            return undefined;
          }

          if (nextPane !== "paneMozaika") {
            self.recordNavigationState(
              prefDoc,
              { pane: prevPane, subpage: prevSub },
              { pane: nextPane, subpage: null }
            );
            prefDoc.documentElement?.removeAttribute?.("mozaika-active-pane");
            const mozPane = prefDoc.getElementById?.("mozaika-preferences-pane");
            if (mozPane) {
              mozPane.hidden = true;
              mozPane.setAttribute?.("hidden", "true");
            }
            const cat = prefDoc.getElementById?.("category-mozaika");
            if (cat) {
              cat.removeAttribute?.("selected");
              cat.selected = false;
            }
          }

          const res = origGotoPref(aCategory, ...rest);
          if (nextPane !== "paneMozaika") {
            const paneScroller = prefDoc.getElementById?.("mainPrefPane");
            if (paneScroller && typeof paneScroller.scrollTop === "number") {
              paneScroller.scrollTop = 0;
            }
          }
          const timerWin = prefDoc.defaultView || self.win;
          timerWin?.setTimeout?.(() => {
            if (!self._destroyed) {
              self.rebrandPreferencesDocument(prefDoc);
              self.enhanceStockFirefoxBentoDOM(prefDoc);
              self.updateUniversalBackButton(prefDoc);
            }
          }, 25);
          self.updateUniversalBackButton(prefDoc);
          return res;
        };
      }
    }

    bindPaneEvents(prefDoc, pane) {
      const listenerOpts = this.createListenerOptions(prefDoc, "_mozaikaPaneEventsCtrl");
      if (prefDoc) {
        prefDoc._mozaikaBoundManager = this;
      }
      const bindEvt = (el, type, handler) => {
        if (!el || typeof el.addEventListener !== "function") return;
        const wrapped = (e) => {
          if (this._destroyed) return;
          return handler(e);
        };
        if (listenerOpts) {
          el.addEventListener(type, wrapped, listenerOpts);
        } else {
          el.addEventListener(type, wrapped);
        }
      };

      // Android Settings Overview Hub Card Navigation
      const hubCards = prefDoc.querySelectorAll
        ? prefDoc.querySelectorAll(".mozaika-pref-hub-card")
        : (prefDoc.documentElement?.querySelectorAll?.(".mozaika-pref-hub-card") || []);
      Array.from(hubCards).forEach((card) => {
        bindEvt(card, "click", () => {
          const targetSubpage = card.dataset?.hubTarget;
          const scrollTarget = card.dataset?.scrollTarget || null;
          if (targetSubpage) {
            this.recordNavigationState(
              prefDoc,
              { pane: "paneMozaika", subpage: this.activeSubpage || "overview" },
              { pane: "paneMozaika", subpage: targetSubpage }
            );
            this.setSubpage(prefDoc, targetSubpage, scrollTarget);
          }
        });
      });

      // Universal Top Back Button (ensure bound even if bindPaneEvents re-runs without injectUniversalBackButton)
      const universalBackBtn = prefDoc.getElementById?.("mozaika-pref-universal-back");
      if (universalBackBtn && !universalBackBtn._mozaikaBackBound) {
        universalBackBtn._mozaikaBackBound = true;
        bindEvt(universalBackBtn, "click", () => {
          this.navigateBackInPreferences(prefDoc, prefDoc.defaultView || this.win);
        });
      }

      // Context Menu Live Demo Studio Controls
      const ctxTabPage = prefDoc.getElementById("mozaika-ctx-tab-page");
      const ctxTabTab = prefDoc.getElementById("mozaika-ctx-tab-tab");
      const switchCtxMenuTab = (menuKey) => {
        prefDoc._mozaikaCtxActiveMenu = menuKey === "tab" ? "tab" : "page";
        prefDoc._mozaikaCtxDemoMoreOpen = false;
        ctxTabPage?.classList?.toggle?.("active", prefDoc._mozaikaCtxActiveMenu === "page");
        ctxTabTab?.classList?.toggle?.("active", prefDoc._mozaikaCtxActiveMenu === "tab");
        this.renderContextMenuEditor(prefDoc);
      };
      bindEvt(ctxTabPage, "click", () => switchCtxMenuTab("page"));
      bindEvt(ctxTabTab, "click", () => switchCtxMenuTab("tab"));

      for (const pillId of [
        "mozaika-ctx-preview-always",
        "mozaika-ctx-preview-link",
        "mozaika-ctx-preview-text",
        "mozaika-ctx-preview-media",
        "mozaika-ctx-preview-all",
      ]) {
        const btn = prefDoc.getElementById(pillId);
        bindEvt(btn, "click", () => {
          prefDoc._mozaikaCtxPreviewFilter = btn.getAttribute("data-ctx-preview") || "always";
          this.renderContextMenuEditor(prefDoc);
        });
      }

      const demoMoreBtn = prefDoc.getElementById("mozaika-ctx-demo-more-btn");
      bindEvt(demoMoreBtn, "click", () => {
        prefDoc._mozaikaCtxDemoMoreOpen = !prefDoc._mozaikaCtxDemoMoreOpen;
        this.renderContextMenuEditor(prefDoc);
      });
      bindEvt(demoMoreBtn, "dragover", (e) => {
        const st = prefDoc._mozaikaCtxDragState;
        if (!st || st.kind !== "item") return;
        e.preventDefault?.();
        demoMoreBtn.classList?.add?.("drag-over-section");
      });
      bindEvt(demoMoreBtn, "dragleave", () => {
        demoMoreBtn.classList?.remove?.("drag-over-section");
      });
      bindEvt(demoMoreBtn, "drop", (e) => {
        const st = prefDoc._mozaikaCtxDragState;
        const draggedId = st?.kind === "item" ? st.itemId : e.dataTransfer?.getData?.("text/plain");
        demoMoreBtn.classList?.remove?.("drag-over-section");
        if (!draggedId || draggedId.startsWith("section:")) return;
        e.preventDefault?.();
        prefDoc._mozaikaCtxDragState = null;
        const ctxMgr = this.getContextMenuManager();
        if (!ctxMgr) return;
        const activeMenu = prefDoc._mozaikaCtxActiveMenu === "tab" ? "tab" : "page";
        const cfg = ctxMgr.getConfig();
        const firstExpSec = cfg[activeMenu]?.expanded?.[0];
        if (firstExpSec) {
          ctxMgr.moveItem(activeMenu, draggedId, "expanded", firstExpSec.id, 0);
          this.renderContextMenuEditor(prefDoc);
        }
      });

      const ctxFilterInput = prefDoc.getElementById("mozaika-ctx-filter");
      bindEvt(ctxFilterInput, "input", () => {
        this.renderContextMenuEditor(prefDoc);
      });
      bindEvt(ctxFilterInput, "search", () => {
        this.renderContextMenuEditor(prefDoc);
      });

      const ctxResetBtn = prefDoc.getElementById("mozaika-ctx-reset");
      bindEvt(ctxResetBtn, "click", () => {
        const ctxMgr = this.getContextMenuManager();
        if (!ctxMgr) return;
        const activeMenu = prefDoc._mozaikaCtxActiveMenu === "tab" ? "tab" : "page";
        ctxMgr.resetConfig(activeMenu);
        this.renderContextMenuEditor(prefDoc);
      });

      const ctxAddPrimarySec = prefDoc.getElementById("mozaika-ctx-add-primary-sec");
      bindEvt(ctxAddPrimarySec, "click", () => {
        const ctxMgr = this.getContextMenuManager();
        if (!ctxMgr) return;
        const activeMenu = prefDoc._mozaikaCtxActiveMenu === "tab" ? "tab" : "page";
        ctxMgr.addSection(activeMenu, "primary", "New section");
        this.renderContextMenuEditor(prefDoc);
      });

      const ctxAddExpandedSec = prefDoc.getElementById("mozaika-ctx-add-expanded-sec");
      bindEvt(ctxAddExpandedSec, "click", () => {
        const ctxMgr = this.getContextMenuManager();
        if (!ctxMgr) return;
        const activeMenu = prefDoc._mozaikaCtxActiveMenu === "tab" ? "tab" : "page";
        ctxMgr.addSection(activeMenu, "expanded", "New section");
        this.renderContextMenuEditor(prefDoc);
      });

      // Per-Space Theme Scope Selector & Toggle
      const selThemeSpace = prefDoc.getElementById("mozaika-pref-theme-space-select");
      bindEvt(selThemeSpace, "change", () => {
        prefDoc._mozaikaUserSelectedThemeWsId = selThemeSpace.value || "ws-default";
        this.syncPaneControls(prefDoc);
      });

      const chkSpaceThemeEnabled = prefDoc.getElementById("mozaika-pref-space-theme-enabled");
      bindEvt(chkSpaceThemeEnabled, "change", () => {
        const theme = this.getTheme();
        const wsId = this.getSelectedThemeWorkspaceId(prefDoc);
        if (wsId && wsId !== "ws-default") {
          if (chkSpaceThemeEnabled.checked) {
            theme?.enableWorkspaceCustomTheme?.(wsId);
          } else {
            theme?.clearWorkspaceThemeOverride?.(wsId);
          }
        }
        this.syncPaneControls(prefDoc);
      });

      const btnSpaceThemeReset = prefDoc.getElementById("mozaika-pref-space-theme-reset");
      bindEvt(btnSpaceThemeReset, "click", () => {
        const theme = this.getTheme();
        const wsId = this.getSelectedThemeWorkspaceId(prefDoc);
        if (wsId && wsId !== "ws-default") {
          theme?.clearWorkspaceThemeOverride?.(wsId);
        }
        this.syncPaneControls(prefDoc);
      });

      // Use Wallpaper Colors Toggle
      const chkUseWpColors = prefDoc.getElementById("mozaika-pref-use-wp-colors");
      bindEvt(chkUseWpColors, "change", () => {
        const theme = this.getTheme();
        const enabled = Boolean(chkUseWpColors.checked);
        const targetOpt = this._getThemeMutationTargetOpt(prefDoc, theme);
        if (typeof theme?.setUseWallpaperColors === "function") {
          targetOpt ? theme.setUseWallpaperColors(enabled, targetOpt) : theme.setUseWallpaperColors(enabled);
        } else if (typeof theme?.setThemeSource === "function") {
          targetOpt
            ? theme.setThemeSource(enabled ? "wallpaper" : "accent", targetOpt)
            : theme.setThemeSource(enabled ? "wallpaper" : "accent");
        }
        this.syncPaneControls(prefDoc);
      });

      // Use Firefox Native Theme Toggle
      const chkUseFxTheme = prefDoc.getElementById("mozaika-pref-use-fx-theme");
      bindEvt(chkUseFxTheme, "change", () => {
        const theme = this.getTheme();
        const targetOpt = this._getThemeMutationTargetOpt(prefDoc, theme);
        const modeVal = chkUseFxTheme.checked ? "firefox" : "materialYou";
        targetOpt ? theme?.setThemeMode(modeVal, targetOpt) : theme?.setThemeMode(modeVal);
        this.syncPaneControls(prefDoc);
      });

      // Hidden Color Details Inspector Toggle
      const btnTogglePaletteDetails = prefDoc.getElementById("mozaika-pref-toggle-palette-details");
      bindEvt(btnTogglePaletteDetails, "click", () => {
        const palSec = prefDoc.getElementById("mozaika-pref-active-palette-section");
        if (!palSec) return;
        const currentlyHidden = palSec.hidden || palSec.style?.display === "none";
        if (currentlyHidden) {
          palSec.hidden = false;
          palSec.removeAttribute?.("hidden");
          if (palSec.style) palSec.style.display = "flex";
          if (btnTogglePaletteDetails) btnTogglePaletteDetails.textContent = "Hide";
          this.renderActivePaletteContainer(prefDoc);
        } else {
          palSec.hidden = true;
          palSec.setAttribute?.("hidden", "true");
          if (palSec.style) palSec.style.display = "none";
          if (btnTogglePaletteDetails) btnTogglePaletteDetails.textContent = "Show";
        }
      });

      // Upload & Remove Custom Wallpaper
      const fileInput = prefDoc.getElementById("mozaika-pref-wp-file");
      bindEvt(prefDoc.getElementById("mozaika-pref-wp-upload"), "click", () => {
        fileInput?.click();
      });

      bindEvt(prefDoc.getElementById("mozaika-pref-wp-remove"), "click", () => {
        const theme = this.getTheme();
        const targetOpt = this._getThemeMutationTargetOpt(prefDoc, theme);
        if (typeof theme?.removeCustomWallpaper === "function") {
          targetOpt ? theme.removeCustomWallpaper(targetOpt) : theme.removeCustomWallpaper();
        } else {
          theme?.setWallpaper?.(theme?.isDark ? "solid-pure-black" : "solid-pure-white", {
            keepSource: true,
            ...(targetOpt || {}),
          });
        }
        this.syncPaneControls(prefDoc);
      });

      bindEvt(fileInput, "change", (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new this.win.FileReader();
        reader.onload = () => {
          const dataUrl = reader.result;
          const img = new this.win.Image();
          img.onload = () => {
            const theme = this.getTheme();
            const targetOpt = this._getThemeMutationTargetOpt(prefDoc, theme);
            const effState = this._getThemeViewState(prefDoc, theme);
            const keepSource = Boolean(effState && effState.source !== "wallpaper");
            try {
              const canvas = this.win.document.createElement("canvas");
              canvas.width = 128;
              canvas.height = 128;
              const ctx = canvas.getContext("2d");
              ctx.drawImage(img, 0, 0, 128, 128);
              const engine = theme?.getEngine();
              const extractedSeed = engine?.extractSeedFromCanvas(canvas) || "#818cf8";
              theme?.setCustomWallpaper(dataUrl, extractedSeed, {
                keepSource,
                fileName: file.name,
                ...(targetOpt || {}),
              });
              this.syncPaneControls(prefDoc);
            } catch (_) {
              theme?.setCustomWallpaper(dataUrl, "#818cf8", {
                keepSource,
                fileName: file.name,
                ...(targetOpt || {}),
              });
              this.syncPaneControls(prefDoc);
            }
          };
          img.src = dataUrl;
        };
        reader.readAsDataURL(file);
        try {
          fileInput.value = "";
        } catch (_) {}
      });

      // Live Wallpaper Effects (Mini Wallpaper Engine — strictly scoped per Space)
      const applyScopedWallpaperEffect = (patch) => {
        const theme = this.getTheme();
        const selectedWsId = this.getSelectedThemeWorkspaceId(prefDoc);
        if (typeof theme?.setWallpaperEffect === "function") {
          theme.setWallpaperEffect(patch, { targetWorkspaceId: selectedWsId });
        } else {
          try {
            if (patch.effect !== undefined) {
              Services.prefs.setStringPref("mozaika.wallpaper.effect", patch.effect);
            }
            if (patch.intensity !== undefined) {
              Services.prefs.setStringPref("mozaika.wallpaper.effectIntensity", patch.intensity);
            }
            if (patch.size !== undefined) {
              Services.prefs.setStringPref("mozaika.wallpaper.effectSize", patch.size);
            }
            if (patch.wind !== undefined) {
              Services.prefs.setStringPref("mozaika.wallpaper.effectWind", patch.wind);
            }
            Services.prefs?.savePrefFile?.(null);
          } catch (_) {}
        }
        this.syncPaneControls(prefDoc);
      };

      const wpEffectBtns = prefDoc.querySelectorAll
        ? prefDoc.querySelectorAll(".mozaika-pref-wp-effect-btn")
        : [];
      Array.from(wpEffectBtns).forEach((btn) => {
        bindEvt(btn, "click", () => {
          applyScopedWallpaperEffect({ effect: btn.dataset?.wpEffect || "none" });
        });
      });

      const wpIntensityBtns = prefDoc.querySelectorAll
        ? prefDoc.querySelectorAll(".mozaika-pref-wp-intensity-btn")
        : [];
      Array.from(wpIntensityBtns).forEach((btn) => {
        bindEvt(btn, "click", () => {
          applyScopedWallpaperEffect({ intensity: btn.dataset?.wpIntensity || "medium" });
        });
      });

      const wpSizeBtns = prefDoc.querySelectorAll
        ? prefDoc.querySelectorAll(".mozaika-pref-wp-size-btn")
        : [];
      Array.from(wpSizeBtns).forEach((btn) => {
        bindEvt(btn, "click", () => {
          applyScopedWallpaperEffect({ size: btn.dataset?.wpSize || "medium" });
        });
      });

      const wpWindBtns = prefDoc.querySelectorAll
        ? prefDoc.querySelectorAll(".mozaika-pref-wp-wind-btn")
        : [];
      Array.from(wpWindBtns).forEach((btn) => {
        bindEvt(btn, "click", () => {
          applyScopedWallpaperEffect({ wind: btn.dataset?.wpWind || "breeze" });
        });
      });

      // Appearance Mode Tabs
      const appBtns = prefDoc.querySelectorAll
        ? prefDoc.querySelectorAll(".mozaika-pref-appearance-btn")
        : (prefDoc.documentElement?.querySelectorAll?.(".mozaika-pref-appearance-btn") || []);
      Array.from(appBtns).forEach((btn) => {
        bindEvt(btn, "click", () => {
          const mode = btn.dataset?.mode || btn.dataset?.appmode;
          if (mode) {
            const theme = this.getTheme();
            const targetOpt = this._getThemeMutationTargetOpt(prefDoc, theme);
            targetOpt ? theme?.setAppearanceMode(mode, targetOpt) : theme?.setAppearanceMode(mode);
            this.syncPaneControls(prefDoc);
          }
        });
      });

      // Browser Icon Picker (Auto / Dark / Light)
      const iconPickerBtns = prefDoc.querySelectorAll
        ? prefDoc.querySelectorAll(".mozaika-icon-picker-card")
        : (prefDoc.documentElement?.querySelectorAll?.(".mozaika-icon-picker-card") || []);
      Array.from(iconPickerBtns).forEach((btn) => {
        bindEvt(btn, "click", () => {
          const mode = btn.getAttribute?.("data-icon-mode");
          if (mode) {
            this.setBrandIconMode(mode, prefDoc);
          }
        });
      });

      // Android 17 Color-Tinted Blurred UI Toggle & Intensity Tabs
      const chkBlurEnabled = prefDoc.getElementById("mozaika-pref-blur-enabled");
      bindEvt(chkBlurEnabled, "change", () => {
        const theme = this.getTheme();
        const targetOpt = this._getThemeMutationTargetOpt(prefDoc, theme);
        if (theme?.setBlurEnabled) {
          targetOpt
            ? theme.setBlurEnabled(Boolean(chkBlurEnabled.checked), targetOpt)
            : theme.setBlurEnabled(Boolean(chkBlurEnabled.checked));
        } else if (typeof Services !== "undefined" && Services.prefs) {
          Services.prefs.setBoolPref("mozaika.theme.blur", Boolean(chkBlurEnabled.checked));
        }
        this.syncPaneControls(prefDoc);
      });

      const rawBlurIntBtns = prefDoc.querySelectorAll
        ? prefDoc.querySelectorAll(".mozaika-pref-blur-intensity-btn")
        : (prefDoc.documentElement?.querySelectorAll?.(".mozaika-pref-blur-intensity-btn") || []);
      const blurIntBtns = Array.from(rawBlurIntBtns).filter(
        (btn) => Boolean(btn?.dataset?.intensity || btn?.getAttribute?.("data-intensity"))
      );
      blurIntBtns.forEach((btn) => {
        bindEvt(btn, "click", () => {
          const intensity = btn.dataset?.intensity;
          if (!intensity) return;
          const theme = this.getTheme();
          const effState = this._getThemeViewState(prefDoc, theme);
          // Never implicitly turn Translucent UI back ON when clicking intensity while blur is OFF.
          if (!this.isBlurEnabled(effState)) {
            this.syncPaneControls(prefDoc);
            return;
          }
          const targetOpt = this._getThemeMutationTargetOpt(prefDoc, theme);
          if (theme) {
            targetOpt
              ? theme.setBlurIntensity?.(intensity, null, targetOpt)
              : theme.setBlurIntensity?.(intensity);
          } else if (typeof Services !== "undefined" && Services.prefs) {
            Services.prefs.setStringPref("mozaika.theme.blurIntensity", intensity);
          }
          this.syncPaneControls(prefDoc);
        });
      });

      const prefBlurSlider = prefDoc.getElementById("mozaika-pref-blur-slider");
      const prefBlurBadge = prefDoc.getElementById("mozaika-pref-blur-pct-badge");
      bindEvt(prefBlurSlider, "input", (e) => {
        const theme = this.getTheme();
        const effState = this._getThemeViewState(prefDoc, theme);
        if (!this.isBlurEnabled(effState)) {
          this.syncPaneControls(prefDoc);
          return;
        }
        const val = parseInt(e.target.value, 10);
        if (prefBlurBadge) prefBlurBadge.textContent = `${val}%`;
        const targetOpt = this._getThemeMutationTargetOpt(prefDoc, theme);
        if (theme) {
          targetOpt
            ? theme.setBlurIntensity?.(val, null, targetOpt)
            : theme.setBlurIntensity?.(val);
        } else if (typeof Services !== "undefined" && Services.prefs) {
          Services.prefs.setIntPref("mozaika.theme.blurIntensityPercent", val);
        }
        this.syncPaneControls(prefDoc);
      });

      // Seed Color Pickers
      const seedColor = prefDoc.getElementById("mozaika-pref-seed-color");
      const seedInput = prefDoc.getElementById("mozaika-pref-seed-input");

      const applySeed = (val) => {
        if (/^#[0-9a-fA-F]{6}$/.test(val)) {
          const theme = this.getTheme();
          const targetOpt = this._getThemeMutationTargetOpt(prefDoc, theme);
          targetOpt ? theme?.setSeedColor(val, targetOpt) : theme?.setSeedColor(val);
          this.syncPaneControls(prefDoc);
        }
      };

      bindEvt(seedColor, "input", () => {
        if (seedInput) seedInput.value = seedColor.value.toUpperCase();
        applySeed(seedColor.value);
      });

      bindEvt(seedInput, "change", () => {
        let val = seedInput.value.trim();
        if (!val.startsWith("#")) val = "#" + val;
        applySeed(val);
      });

      // Firefox Native Theme Select
      const fxSelect = prefDoc.getElementById("mozaika-pref-fx-select");
      bindEvt(fxSelect, "change", () => {
        if (fxSelect.value) {
          this.getTheme()?.activateFirefoxTheme(fxSelect.value);
          this.syncPaneControls(prefDoc);
        }
      });

      // Mozaika Android Home Screen Controls
      const chkHomeEnabled = prefDoc.getElementById("mozaika-pref-home-enabled");
      bindEvt(chkHomeEnabled, "change", () => {
        this.setPrefBool("mozaika.home.enabled", Boolean(chkHomeEnabled.checked));
        this.syncHomeControls(prefDoc);
      });

      const selHomeGrid = prefDoc.getElementById("mozaika-pref-home-grid");
      bindEvt(selHomeGrid, "change", () => {
        const preset = ["4x4", "5x4", "6x4", "7x5", "9x7"].includes(selHomeGrid.value)
          ? selHomeGrid.value
          : "5x4";
        this.setPrefString("mozaika.home.gridPreset", preset);
        this.syncHomeControls(prefDoc);
      });

      const selHomeIconSize = prefDoc.getElementById("mozaika-pref-home-icon-size");
      bindEvt(selHomeIconSize, "change", () => {
        const size = ["small", "medium", "large"].includes(selHomeIconSize.value)
          ? selHomeIconSize.value
          : "medium";
        this.setPrefString("mozaika.home.iconSize", size);
        this.syncHomeControls(prefDoc);
      });

      const chkHomeAutoFocus = prefDoc.getElementById("mozaika-pref-home-autofocus-search");
      bindEvt(chkHomeAutoFocus, "change", () => {
        const nextVal = Boolean(chkHomeAutoFocus.checked);
        this.setPrefBool("mozaika.home.autoFocusSearch", nextVal);
        try {
          const cu =
            this.win?.ChromeUtils || (typeof ChromeUtils !== "undefined" ? ChromeUtils : null);
          if (typeof cu?.importESModule === "function") {
            const mod = cu.importESModule(
              "resource://mozaika/src/browser/components/newtab/MozaikaNewTabParent.sys.mjs"
            );
            mod?.MozaikaNewTabParent?.broadcast?.("AutoFocusSearchUpdated", {
              autoFocusSearch: nextVal,
            });
          }
        } catch (_) {}
        this.syncHomeControls(prefDoc);
      });

      const chkTaskbarMedia = prefDoc.getElementById("mozaika-pref-taskbar-media-controls");
      bindEvt(chkTaskbarMedia, "change", () => {
        this.setPrefBool("mozaika.taskbar.mediaControls", Boolean(chkTaskbarMedia.checked));
        this.syncHomeControls(prefDoc);
      });

      // Toolbar & Address Bar Controls
      const chkUrlbarCentered = prefDoc.getElementById("mozaika-pref-urlbar-centered");
      bindEvt(chkUrlbarCentered, "change", () => {
        const spatial = this.getSpatial();
        if (spatial?.setUrlbarCentered) {
          spatial.setUrlbarCentered(chkUrlbarCentered.checked);
        } else if (typeof Services !== "undefined" && Services.prefs) {
          Services.prefs.setBoolPref("mozaika.urlbar.centered", Boolean(chkUrlbarCentered.checked));
        }
        this.syncPaneControls(prefDoc);
      });

      const chkFullUrl = prefDoc.getElementById("mozaika-pref-urlbar-full-url");
      bindEvt(chkFullUrl, "change", () => {
        const spatial = this.getSpatial();
        if (spatial?.setShowFullUrl) {
          spatial.setShowFullUrl(chkFullUrl.checked);
        } else if (typeof Services !== "undefined" && Services.prefs) {
          Services.prefs.setBoolPref("browser.urlbar.trimURLs", !Boolean(chkFullUrl.checked));
        }
        this.syncPaneControls(prefDoc);
      });

      const btnNativeCustomize = prefDoc.getElementById("mozaika-pref-open-native-customize");
      bindEvt(btnNativeCustomize, "click", () => {
        try {
          if (typeof this.win.gCustomizeMode?.enter === "function") {
            this.win.gCustomizeMode.enter();
          }
        } catch (_) {}
      });

      const btnMakeDefault = prefDoc.getElementById("mozaika-pref-make-default-btn");
      bindEvt(btnMakeDefault, "click", () => {
        try {
          this.win.gMozaikaDefaultBrowser?.openSettings?.();
        } catch (_) {}
      });

      const btnOpenSetupWizard = prefDoc.getElementById("mozaika-pref-open-setup-wizard");
      bindEvt(btnOpenSetupWizard, "click", () => {
        try {
          if (this.win.gMozaikaSetup?.open) {
            this.win.gMozaikaSetup.open({ startStep: 0 });
          } else if (typeof this.win.MozaikaSetupWizard === "function") {
            this.win.gMozaikaSetup = new this.win.MozaikaSetupWizard(this.win);
            this.win.gMozaikaSetup.open({ startStep: 0 });
          }
        } catch (_) {}
      });

      const chkSidebar = prefDoc.getElementById("mozaika-pref-compact-sidebar");
      bindEvt(chkSidebar, "change", () => {
        const spatial = this.getSpatial();
        if (spatial && Boolean(chkSidebar.checked) !== Boolean(spatial.compactSidebar)) {
          spatial.toggleCompactSidebar();
        }
        this.syncPaneControls(prefDoc);
      });

      const dockPosIds = [
        ["mozaika-pref-dock-pos-left", "left"],
        ["mozaika-pref-dock-pos-right", "right"],
        ["mozaika-pref-dock-pos-top", "top"],
        ["mozaika-pref-dock-pos-bottom", "bottom"],
      ];
      dockPosIds.forEach(([id, pos]) => {
        const btn = prefDoc.getElementById(id);
        bindEvt(btn, "click", () => {
          const spatial = this.getSpatial();
          if (spatial?.setDockPosition) {
            spatial.setDockPosition(pos);
          } else if (pos === "left" || pos === "right") {
            this.setPrefBool("sidebar.position_start", pos === "left");
            this.setPrefBool("sidebar.verticalTabs", true);
          } else {
            this.setPrefString("mozaika.tabbar.position", pos);
            this.setPrefBool("sidebar.verticalTabs", false);
          }
          this.syncPaneControls(prefDoc);
        });
      });

      const sidebarModeIds = [
        ["mozaika-pref-sidebar-mode-expanded", "expanded"],
        ["mozaika-pref-sidebar-mode-rail", "rail"],
        ["mozaika-pref-sidebar-mode-hidden", "hidden"],
      ];
      sidebarModeIds.forEach(([id, mode]) => {
        const btn = prefDoc.getElementById(id);
        bindEvt(btn, "click", () => {
          const spatial = this.getSpatial();
          if (spatial?.setDockDisplayMode) {
            spatial.setDockDisplayMode(mode);
          } else if (spatial?.setSidebarDisplayMode) {
            spatial.setSidebarDisplayMode(mode);
          } else {
            this.setPrefBool("mozaika.compact.sidebar", mode === "hidden");
            this.setPrefBool("mozaika.sidebar.collapsedRail", mode === "rail");
          }
          this.syncPaneControls(prefDoc);
        });
      });

      const chkHorizAutohide = prefDoc.getElementById("mozaika-pref-horiz-autohide");
      bindEvt(chkHorizAutohide, "change", () => {
        const checked = Boolean(chkHorizAutohide.checked);
        const spatial = this.getSpatial();
        if (spatial?.setHorizontalTabbarAutoHide) {
          spatial.setHorizontalTabbarAutoHide(checked);
        } else {
          this.setPrefBool("mozaika.tabbar.horizontalAutoHide", checked);
          if (checked) {
            this.setPrefBool("mozaika.compact.topbar", true);
          }
        }
        this.syncPaneControls(prefDoc);
      });

      const chkRailHover = prefDoc.getElementById("mozaika-pref-sidebar-rail-hover");
      bindEvt(chkRailHover, "change", () => {
        const spatial = this.getSpatial();
        if (spatial?.setSidebarRailExpandOnHover) {
          spatial.setSidebarRailExpandOnHover(Boolean(chkRailHover.checked));
        } else {
          this.setPrefBool("mozaika.sidebar.railExpandOnHover", Boolean(chkRailHover.checked));
        }
        this.syncPaneControls(prefDoc);
      });
      const railBehaviorBtns = [
        [prefDoc.getElementById("mozaika-pref-sidebar-rail-static-btn"), false],
        [prefDoc.getElementById("mozaika-pref-sidebar-rail-hover-btn"), true],
      ];
      railBehaviorBtns.forEach(([btn, expandOnHover]) => {
        bindEvt(btn, "click", () => {
          if (chkRailHover) chkRailHover.checked = expandOnHover;
          const spatial = this.getSpatial();
          if (spatial?.setSidebarRailExpandOnHover) {
            spatial.setSidebarRailExpandOnHover(expandOnHover);
          } else {
            this.setPrefBool("mozaika.sidebar.railExpandOnHover", expandOnHover);
          }
          this.syncPaneControls(prefDoc);
        });
      });

      const tabbarScaleSlider = prefDoc.getElementById("mozaika-pref-tabbar-scale-slider");
      const tabbarScaleBadge = prefDoc.getElementById("mozaika-pref-tabbar-scale-badge");
      const applyTabbarScaleVal = (rawVal) => {
        const spatial = this.getSpatial();
        const isVert = spatial?.isVerticalTabsEnabled
          ? spatial.isVerticalTabsEnabled()
          : this.getPrefBool("sidebar.verticalTabs", true);
        const activeMode = spatial?.getDockDisplayMode
          ? spatial.getDockDisplayMode()
          : isVert
            ? this.getPrefBool("mozaika.compact.sidebar", false)
              ? "hidden"
              : this.getPrefBool("mozaika.sidebar.collapsedRail", false)
                ? "rail"
                : "expanded"
            : this.getPrefString("mozaika.tabbar.horizontalMode", "expanded") === "rail"
              ? "rail"
              : "expanded";
        const isRailMode = activeMode === "rail";
        const isVertExpanded = !isRailMode && isVert;
        const clamped = isRailMode
          ? spatial?.setRailScale
            ? spatial.setRailScale(rawVal)
            : Math.max(75, Math.min(135, Math.round(Number(rawVal) || 100)))
          : isVertExpanded
            ? spatial?.setVerticalTabbarScale
              ? spatial.setVerticalTabbarScale(rawVal)
              : Math.max(75, Math.min(130, Math.round(Number(rawVal) || 100)))
            : spatial?.setHorizontalTabbarScale
              ? spatial.setHorizontalTabbarScale(rawVal)
              : Math.max(75, Math.min(130, Math.round(Number(rawVal) || 100)));
        if (!spatial?.setRailScale && isRailMode) {
          this.setPrefInt("mozaika.tabbar.railScale", clamped);
        } else if (!spatial?.setVerticalTabbarScale && isVertExpanded) {
          this.setPrefInt("mozaika.tabbar.verticalScale", clamped);
        } else if (!spatial?.setHorizontalTabbarScale && !isRailMode && !isVertExpanded) {
          this.setPrefInt("mozaika.tabbar.horizontalScale", clamped);
        }
        if (tabbarScaleBadge) tabbarScaleBadge.textContent = `${clamped}%`;
        this.syncPaneControls(prefDoc);
      };
      bindEvt(tabbarScaleSlider, "input", (e) => {
        applyTabbarScaleVal(parseInt(e.target.value, 10));
      });
      prefDoc.querySelectorAll?.(".mozaika-pref-tabbar-scale-preset-btn")?.forEach((btn) => {
        bindEvt(btn, "click", () => {
          const preset = parseInt(btn.getAttribute("data-scale-preset"), 10);
          if (Number.isFinite(preset)) {
            applyTabbarScaleVal(preset);
          }
        });
      });

      const bezelSlider = prefDoc.getElementById("mozaika-pref-bezel-size-slider");
      const bezelBadge = prefDoc.getElementById("mozaika-pref-bezel-size-badge");
      const applyBezelSizeVal = (rawVal) => {
        const spatial = this.getSpatial();
        const clamped = spatial?.setContentBezelSize
          ? spatial.setContentBezelSize(rawVal)
          : Math.max(0, Math.min(12, Math.round(Number(rawVal) || 0)));
        if (!spatial?.setContentBezelSize) {
          this.setPrefInt("mozaika.tabbar.bezelSize", clamped);
        }
        if (bezelBadge) bezelBadge.textContent = `${clamped}px`;
        this.syncPaneControls(prefDoc);
      };
      bindEvt(bezelSlider, "input", (e) => {
        applyBezelSizeVal(parseInt(e.target.value, 10));
      });
      prefDoc.querySelectorAll?.(".mozaika-pref-bezel-preset-btn")?.forEach((btn) => {
        bindEvt(btn, "click", () => {
          const preset = parseInt(btn.getAttribute("data-bezel-preset"), 10);
          if (Number.isFinite(preset)) {
            applyBezelSizeVal(preset);
          }
        });
      });

      const radiusSlider = prefDoc.getElementById("mozaika-pref-corner-radius-slider");
      const radiusBadge = prefDoc.getElementById("mozaika-pref-corner-radius-badge");
      const applyCornerRadiusVal = (rawVal) => {
        const spatial = this.getSpatial();
        const clamped = spatial?.setContentCornerRadius
          ? spatial.setContentCornerRadius(rawVal)
          : Math.max(0, Math.min(14, Math.round(Number(rawVal) || 0)));
        if (!spatial?.setContentCornerRadius) {
          this.setPrefInt("mozaika.tabbar.cornerRadius", clamped);
        }
        if (radiusBadge) radiusBadge.textContent = `${clamped}px`;
        this.syncPaneControls(prefDoc);
      };
      bindEvt(radiusSlider, "input", (e) => {
        applyCornerRadiusVal(parseInt(e.target.value, 10));
      });
      prefDoc.querySelectorAll?.(".mozaika-pref-radius-preset-btn")?.forEach((btn) => {
        bindEvt(btn, "click", () => {
          const preset = parseInt(btn.getAttribute("data-radius-preset"), 10);
          if (Number.isFinite(preset)) {
            applyCornerRadiusVal(preset);
          }
        });
      });

      // Pinned Essential Apps & URL Lock Controls
      const setEssBool = (pref, val) => {
        const spatial = this.getSpatial();
        if (spatial?.setPrefBool) spatial.setPrefBool(pref, val);
        else this.setPrefBool(pref, val);
      };
      const setEssStr = (pref, val) => {
        const spatial = this.getSpatial();
        if (spatial?.setPrefString) spatial.setPrefString(pref, val);
        else this.setPrefString(pref, val);
      };

      const chkEssEnabled = prefDoc.getElementById("mozaika-pref-essentials-enabled");
      bindEvt(chkEssEnabled, "change", () => {
        const essentials = this.getEssentials();
        if (essentials?.setEnabled) {
          essentials.setEnabled(Boolean(chkEssEnabled.checked));
        } else {
          setEssBool("mozaika.essentials.enabled", Boolean(chkEssEnabled.checked));
        }
        this.syncPaneControls(prefDoc);
      });

      const selEssCols = prefDoc.getElementById("mozaika-pref-essentials-cols");
      bindEvt(selEssCols, "change", () => {
        const essentials = this.getEssentials();
        if (essentials?.setColumns) {
          essentials.setColumns(Number(selEssCols.value));
        } else {
          setEssStr("mozaika.essentials.columns", selEssCols.value);
        }
        this.syncPaneControls(prefDoc);
      });

      const selEssSize = prefDoc.getElementById("mozaika-pref-essentials-size");
      bindEvt(selEssSize, "change", () => {
        const essentials = this.getEssentials();
        if (essentials?.setTileSize) {
          essentials.setTileSize(selEssSize.value);
        } else {
          setEssStr("mozaika.essentials.tileSize", selEssSize.value);
        }
        this.syncPaneControls(prefDoc);
      });

      const chkEssShowLabels = prefDoc.getElementById("mozaika-pref-essentials-show-labels");
      bindEvt(chkEssShowLabels, "change", () => {
        const essentials = this.getEssentials();
        if (essentials?.setShowLabels) {
          essentials.setShowLabels(Boolean(chkEssShowLabels.checked));
        } else {
          setEssBool("mozaika.essentials.showLabels", Boolean(chkEssShowLabels.checked));
        }
        this.syncPaneControls(prefDoc);
      });

      const selEssMax = prefDoc.getElementById("mozaika-pref-essentials-max");
      bindEvt(selEssMax, "change", () => {
        const essentials = this.getEssentials();
        if (essentials?.setMaxVisible) {
          essentials.setMaxVisible(Number(selEssMax.value));
        } else {
          setEssStr("mozaika.essentials.maxVisible", selEssMax.value);
        }
        this.syncPaneControls(prefDoc);
      });

      const selEssDormant = prefDoc.getElementById("mozaika-pref-essentials-dormant");
      bindEvt(selEssDormant, "change", () => {
        const essentials = this.getEssentials();
        if (essentials?.setDormantStyle) {
          essentials.setDormantStyle(selEssDormant.value);
        } else {
          setEssStr("mozaika.essentials.dormantStyle", selEssDormant.value);
        }
        this.syncPaneControls(prefDoc);
      });

      const selEssLock = prefDoc.getElementById("mozaika-pref-essentials-lock");
      bindEvt(selEssLock, "change", () => {
        const essentials = this.getEssentials();
        if (essentials?.setUrlLockMode) {
          essentials.setUrlLockMode(selEssLock.value);
        } else {
          setEssStr("mozaika.essentials.urlLockMode", selEssLock.value);
        }
        this.syncPaneControls(prefDoc);
      });

      const selEssExtTarget = prefDoc.getElementById("mozaika-pref-essentials-ext-target");
      bindEvt(selEssExtTarget, "change", () => {
        const essentials = this.getEssentials();
        if (essentials?.setExternalLinkTarget) {
          essentials.setExternalLinkTarget(selEssExtTarget.value);
        } else {
          setEssStr("mozaika.essentials.externalLinkTarget", selEssExtTarget.value);
        }
        this.syncPaneControls(prefDoc);
      });

      const selEssRightClick = prefDoc.getElementById("mozaika-pref-essentials-right-click");
      bindEvt(selEssRightClick, "change", () => {
        const essentials = this.getEssentials();
        if (essentials?.setRightClickMode) {
          essentials.setRightClickMode(selEssRightClick.value);
        } else {
          setEssStr("mozaika.essentials.rightClickMode", selEssRightClick.value);
        }
        this.syncPaneControls(prefDoc);
      });

      const chkTopbar = prefDoc.getElementById("mozaika-pref-compact-topbar");
      bindEvt(chkTopbar, "change", () => {
        const spatial = this.getSpatial();
        if (spatial && Boolean(chkTopbar.checked) !== Boolean(spatial.compactTopbar)) {
          spatial.toggleCompactTopbar();
        }
        this.syncPaneControls(prefDoc);
      });

      const topbarStyleBtns = prefDoc.querySelectorAll
        ? prefDoc.querySelectorAll(".mozaika-pref-topbar-style-btn")
        : (prefDoc.documentElement?.querySelectorAll?.(".mozaika-pref-topbar-style-btn") || []);
      Array.from(topbarStyleBtns).forEach((btn) => {
        bindEvt(btn, "click", () => {
          const style = btn.dataset?.style;
          if (!style) return;
          const spatial = this.getSpatial();
          if (typeof spatial?.setCompactTopbarStyle === "function") {
            spatial.setCompactTopbarStyle(style);
          } else if (typeof Services !== "undefined" && Services.prefs) {
            Services.prefs.setStringPref("mozaika.compact.topbarStyle", style === "floating" ? "floating" : "pushdown");
          }
          this.syncPaneControls(prefDoc);
        });
      });

      const chkRight = prefDoc.getElementById("mozaika-pref-sidebar-right");
      bindEvt(chkRight, "change", () => {
        const spatial = this.getSpatial();
        const onRight = Boolean(chkRight.checked);
        if (spatial?.setSidebarOnRight) {
          spatial.setSidebarOnRight(onRight);
        } else {
          this.setPrefBool("sidebar.position_start", !onRight);
        }
        this.syncPaneControls(prefDoc);
      });

      const chkSidebarMediaCompact = prefDoc.getElementById("mozaika-pref-sidebar-media-compact");
      bindEvt(chkSidebarMediaCompact, "change", () => {
        const on = Boolean(chkSidebarMediaCompact.checked);
        this.setPrefBool("mozaika.media.sidebarCompact", on);
        this.syncPaneControls(prefDoc);
      });

      const chkDownloadBadge = prefDoc.getElementById("mozaika-pref-sidebar-download-badge");
      bindEvt(chkDownloadBadge, "change", () => {
        const on = Boolean(chkDownloadBadge.checked);
        const spatial = this.getSpatial();
        if (spatial?.setPrefBool) {
          spatial.setPrefBool("mozaika.sidebar.downloadBadge", on);
          spatial.renderSidebarDownloadBadge?.();
        } else {
          this.setPrefBool("mozaika.sidebar.downloadBadge", on);
        }
        this.syncPaneControls(prefDoc);
      });

      const activeGlowBtns = prefDoc.querySelectorAll
        ? prefDoc.querySelectorAll(".mozaika-pref-active-glow-btn")
        : (prefDoc.documentElement?.querySelectorAll?.(".mozaika-pref-active-glow-btn") || []);
      Array.from(activeGlowBtns).forEach((btn) => {
        const style = btn.dataset?.glowStyle;
        if (!style) return;
        bindEvt(btn, "click", () => {
          const clean =
            style === "accent" || style === "neutral" || style === "off" ? style : "favicon";
          const spatial = this.getSpatial();
          if (spatial?.setActiveTabGlowStyle) {
            spatial.setActiveTabGlowStyle(clean);
          } else if (typeof Services !== "undefined" && Services.prefs?.setStringPref) {
            Services.prefs.setStringPref("mozaika.tabbar.activeGlow", clean);
            spatial?.win?.document?.documentElement?.setAttribute?.("mozaika-active-tab-glow", clean);
          }
          this.syncPaneControls(prefDoc);
        });
      });

      const chkOpenBeforeUnloaded = prefDoc.getElementById("mozaika-pref-open-before-unloaded");
      bindEvt(chkOpenBeforeUnloaded, "change", () => {
        const on = Boolean(chkOpenBeforeUnloaded.checked);
        const spatial = this.getSpatial();
        if (spatial?.setOpenNewTabsBeforeUnloaded) {
          spatial.setOpenNewTabsBeforeUnloaded(on);
        } else {
          this.setPrefBool("mozaika.tabs.openBeforeUnloaded", on);
        }
        this.syncPaneControls(prefDoc);
      });

      const chkWsEnabled = prefDoc.getElementById("mozaika-pref-workspaces-enabled");
      bindEvt(chkWsEnabled, "change", () => {
        const on = Boolean(chkWsEnabled.checked);
        const spatial = this.getSpatial();
        if (spatial?.setPrefBool) {
          spatial.setPrefBool("mozaika.workspaces.enabled", on);
          spatial.applyWorkspaceTabVisibility?.();
          spatial.renderWorkspacesBar?.();
        } else if (typeof Services !== "undefined" && Services.prefs?.setBoolPref) {
          Services.prefs.setBoolPref("mozaika.workspaces.enabled", on);
        }
        this.syncPaneControls(prefDoc);
      });

      const chkWsWheel = prefDoc.getElementById("mozaika-pref-workspaces-wheel");
      bindEvt(chkWsWheel, "change", () => {
        const on = Boolean(chkWsWheel.checked);
        const spatial = this.getSpatial();
        if (spatial?.setPrefBool) {
          spatial.setPrefBool("mozaika.workspaces.scrollWheel", on);
        } else if (typeof Services !== "undefined" && Services.prefs?.setBoolPref) {
          Services.prefs.setBoolPref("mozaika.workspaces.scrollWheel", on);
        }
        this.syncPaneControls(prefDoc);
      });

      const selNewTabAction = prefDoc.getElementById("mozaika-pref-newtab-action");
      bindEvt(selNewTabAction, "change", () => {
        const val =
          selNewTabAction.value === "floating_search" ? "floating_search" : "new_tab";
        const spatial = this.getSpatial();
        if (spatial?.setNewTabButtonAction) {
          spatial.setNewTabButtonAction(val, { silent: true });
        } else {
          this.setPrefString("mozaika.newtab.action", val);
        }
        this.syncSegmentedSelectButtons(prefDoc);
      });

      const chkFloatCtrlT = prefDoc.getElementById("mozaika-pref-floating-search-ctrl-t");
      bindEvt(chkFloatCtrlT, "change", () => {
        this.getSpatial()?.setPrefBool("mozaika.floating_search.ctrl_t", Boolean(chkFloatCtrlT.checked));
      });

      const chkFloatSug = prefDoc.getElementById("mozaika-pref-floating-search-suggestions");
      bindEvt(chkFloatSug, "change", () => {
        this.getSpatial()?.setPrefBool("mozaika.floating_search.suggestions", Boolean(chkFloatSug.checked));
      });

      const badgeModeBtns = prefDoc.querySelectorAll
        ? prefDoc.querySelectorAll(".mozaika-pref-mode-tab[data-split-badge-mode]")
        : (prefDoc.documentElement?.querySelectorAll?.(".mozaika-pref-mode-tab[data-split-badge-mode]") || []);
      Array.from(badgeModeBtns).forEach((btn) => {
        const mode = btn.dataset?.splitBadgeMode;
        if (!mode) return;
        bindEvt(btn, "click", () => {
          const cleanMode = mode === "compact" || mode === "off" ? mode : "on";
          const spatial = this.getSpatial();
          if (spatial?.setSplitBadgeMode) {
            spatial.setSplitBadgeMode(cleanMode);
          } else if (typeof Services !== "undefined" && Services.prefs) {
            Services.prefs.setStringPref("mozaika.splitView.badgeMode", cleanMode);
          }
          this.syncPaneControls(prefDoc);
        });
      });

      bindEvt(prefDoc.getElementById("mozaika-pref-split-vscreen-default"), "change", (e) => {
        const enabled = Boolean(e.target?.checked);
        const spatial = this.getSpatial();
        if (spatial?.setVirtualScreenDefaultEnabled) {
          spatial.setVirtualScreenDefaultEnabled(enabled, { silent: true });
        } else if (typeof Services !== "undefined" && Services.prefs) {
          Services.prefs.setBoolPref("mozaika.splitView.virtualScreenDefault", enabled);
        }
        this.syncPaneControls(prefDoc);
      });

      bindEvt(prefDoc.getElementById("mozaika-pref-action-split"), "click", () => {
        this.getSpatial()?.addTabToSplitOrCreate();
      });

      bindEvt(prefDoc.getElementById("mozaika-pref-action-cycle"), "click", () => {
        this.getSpatial()?.cycleTopology();
      });

      bindEvt(prefDoc.getElementById("mozaika-pref-action-balance"), "click", () => {
        const spatial = this.getSpatial();
        const s = spatial?.getActiveSession();
        if (s) {
          if (typeof spatial.equalizeSession === "function") {
            spatial.equalizeSession(s);
          } else {
            s.colSplit = 50;
            s.rowSplit = 50;
            s.isEqualized = true;
            spatial.applySessionLayout(s, { animate: true });
          }
        }
      });

      const chkScrollMsd = prefDoc.getElementById("mozaika-pref-scroll-msd");
      bindEvt(chkScrollMsd, "change", () => {
        const spatial = this.getSpatial();
        const profile = chkScrollMsd.checked ? "msd-120hz" : "stock";
        if (spatial?.setScrollingProfile) {
          spatial.setScrollingProfile(profile);
        } else if (typeof Services !== "undefined" && Services.prefs) {
          Services.prefs.setStringPref("mozaika.scrolling.profile", profile);
          Services.prefs.setBoolPref("general.smoothScroll.msdPhysics.enabled", Boolean(chkScrollMsd.checked));
        }
        this.syncPaneControls(prefDoc);
      });

      const chkInstantFs = prefDoc.getElementById("mozaika-pref-instant-fullscreen");
      bindEvt(chkInstantFs, "change", () => {
        const spatial = this.getSpatial();
        const on = Boolean(chkInstantFs.checked);
        if (spatial?.setInstantFullscreenEnabled) {
          spatial.setInstantFullscreenEnabled(on);
        } else if (typeof Services !== "undefined" && Services.prefs) {
          Services.prefs.setBoolPref("mozaika.performance.instantFullscreen", on);
          Services.prefs.setStringPref("full-screen-api.transition-duration.enter", on ? "0 0" : "200 200");
          Services.prefs.setStringPref("full-screen-api.transition-duration.leave", on ? "0 0" : "200 200");
          Services.prefs.setIntPref("full-screen-api.warning.timeout", on ? 0 : 3000);
        }
        this.syncPaneControls(prefDoc);
      });

      const chkDisableEcoQos = prefDoc.getElementById("mozaika-pref-disable-ecoqos");
      bindEvt(chkDisableEcoQos, "change", () => {
        const spatial = this.getSpatial();
        const disabled = Boolean(chkDisableEcoQos.checked);
        if (spatial?.setBackgroundEcoQoSDisabled) {
          spatial.setBackgroundEcoQoSDisabled(disabled);
        } else if (typeof Services !== "undefined" && Services.prefs) {
          Services.prefs.setBoolPref("dom.ipc.processPriorityManager.backgroundUsesEcoQoS", !disabled);
        }
        this.syncPaneControls(prefDoc);
      });

      const chkDebloat = prefDoc.getElementById("mozaika-pref-debloat-enabled");
      bindEvt(chkDebloat, "change", () => {
        this.getDebloat()?.setDebloatEnabled(Boolean(chkDebloat.checked));
        this.syncPaneControls(prefDoc);
      });

      // Farbling Protection Events (Segmented pills + hidden select sync)
      const selFarblingMode = prefDoc.getElementById("mozaika-pref-farbling-mode");
      const applyFarblingMode = (nextMode) => {
        const cleanMode = ["balanced", "strict", "disabled"].includes(nextMode)
          ? nextMode
          : "balanced";
        if (selFarblingMode) selFarblingMode.value = cleanMode;
        const spatial = this.getSpatial();
        if (spatial?.setFarblingMode) {
          spatial.setFarblingMode(cleanMode);
        } else if (typeof Services !== "undefined" && Services.prefs) {
          Services.prefs.setStringPref("mozaika.farbling.mode", cleanMode);
        }
        this.syncPaneControls(prefDoc);
      };
      bindEvt(selFarblingMode, "change", () => applyFarblingMode(selFarblingMode.value));
      const farblingModeBtns = prefDoc.querySelectorAll
        ? prefDoc.querySelectorAll(".mozaika-privacy-mode-btn[data-farbling-mode]")
        : (prefDoc.documentElement?.querySelectorAll?.(".mozaika-privacy-mode-btn[data-farbling-mode]") || []);
      Array.from(farblingModeBtns).forEach((btn) => {
        if (!btn.dataset?.farblingMode) return;
        bindEvt(btn, "click", () => applyFarblingMode(btn.dataset.farblingMode));
      });

      const btnToggleDiag = prefDoc.getElementById("mozaika-pref-toggle-farbling-diag");
      const diagBox = prefDoc.getElementById("mozaika-farbling-test-box");
      if (diagBox) {
        diagBox.hidden = true;
        diagBox.setAttribute?.("hidden", "true");
        if (diagBox.style) diagBox.style.display = "none";
      }
      if (btnToggleDiag) btnToggleDiag.textContent = "Show";
      bindEvt(btnToggleDiag, "click", () => {
        if (!diagBox) return;
        const nextHidden = !diagBox.hidden;
        diagBox.hidden = nextHidden;
        if (nextHidden) {
          diagBox.setAttribute?.("hidden", "true");
          if (diagBox.style) diagBox.style.display = "none";
        } else {
          diagBox.removeAttribute?.("hidden");
          if (diagBox.style) diagBox.style.display = "flex";
        }
        if (btnToggleDiag) btnToggleDiag.textContent = nextHidden ? "Show" : "Hide";
      });

      const btnOpenFxPrivacy = prefDoc.getElementById("mozaika-pref-open-fx-privacy");
      bindEvt(btnOpenFxPrivacy, "click", () => {
        try {
          const prefWin = prefDoc.defaultView;
          if (typeof prefWin?.gotoPref === "function") {
            prefWin.gotoPref("panePrivacy");
          } else if (typeof this.win?.openPreferences === "function") {
            this.win.openPreferences("panePrivacy");
          }
        } catch (_) {}
      });

      const farblingToggles = [
        { id: "mozaika-pref-farbling-canvas", pref: "mozaika.farbling.canvas.enabled", method: "setFarblingCanvasEnabled" },
        { id: "mozaika-pref-farbling-audio", pref: "mozaika.farbling.audio.enabled", method: "setFarblingAudioEnabled" },
        { id: "mozaika-pref-farbling-webgl", pref: "mozaika.farbling.webgl.enabled", method: "setFarblingWebGLEnabled" },
        { id: "mozaika-pref-farbling-clientrects", pref: "mozaika.farbling.clientrects.enabled", method: "setFarblingClientRectsEnabled" },
        { id: "mozaika-pref-farbling-hardware", pref: "mozaika.farbling.hardware.enabled", method: "setFarblingHardwareEnabled" },
      ];

      for (const toggle of farblingToggles) {
        const el = prefDoc.getElementById(toggle.id);
        bindEvt(el, "change", () => {
          const spatial = this.getSpatial();
          if (spatial && typeof spatial[toggle.method] === "function") {
            spatial[toggle.method](Boolean(el.checked));
          } else if (typeof Services !== "undefined" && Services.prefs) {
            Services.prefs.setBoolPref(toggle.pref, Boolean(el.checked));
          }
          this.syncPaneControls(prefDoc);
        });
      }

      const txtWhitelist = prefDoc.getElementById("mozaika-pref-farbling-whitelist");
      const onWhitelistChange = () => {
        const spatial = this.getSpatial();
        if (spatial?.setFarblingWhitelist) {
          spatial.setFarblingWhitelist(txtWhitelist.value);
        } else if (typeof Services !== "undefined" && Services.prefs) {
          Services.prefs.setStringPref("mozaika.farbling.whitelist", txtWhitelist.value);
        }
      };
      bindEvt(txtWhitelist, "input", onWhitelistChange);
      bindEvt(txtWhitelist, "change", onWhitelistChange);

      let simOriginIdx = 0;
      const simOrigins = [
        "https://example.com",
        "https://github.com",
        "https://nytimes.com",
        "https://wikipedia.org",
        "https://duckduckgo.com",
      ];
      const btnRotate = prefDoc.getElementById("mozaika-farbling-test-rotate-btn");
      bindEvt(btnRotate, "click", () => {
        simOriginIdx = (simOriginIdx + 1) % simOrigins.length;
        this.updateFarblingTestBox(prefDoc, simOrigins[simOriginIdx]);
      });

      const selPeekActivation = prefDoc.getElementById("mozaika-pref-peek-activation");
      bindEvt(selPeekActivation, "change", () => {
        const val = selPeekActivation.value || "alt";
        if (typeof Services !== "undefined" && Services.prefs?.setStringPref) {
          Services.prefs.setStringPref("mozaika.peek.activationMethod", val);
        }
        this.syncPaneControls(prefDoc);
      });

      const selSplitArrows = prefDoc.getElementById("mozaika-pref-split-arrows-mod");
      bindEvt(selSplitArrows, "change", () => {
        const val = selSplitArrows.value || "both";
        if (this.win.MozaikaShortcuts?.setSplitArrowsMode) {
          this.win.MozaikaShortcuts.setSplitArrowsMode(val);
        } else if (typeof Services !== "undefined" && Services.prefs?.setStringPref) {
          Services.prefs.setStringPref("mozaika.shortcuts.splitArrows", val);
        }
        this.syncPaneControls(prefDoc);
      });

      const SHORTCUT_IDS = [
        "glanceOpen",
        "glanceExpand",
        "splitToggle",
        "splitFullscreen",
        "splitCycle",
        "splitJuggle",
        "splitEqualize",
        "splitExit",
        "birdseye",
        "compactSidebar",
        "compactTopbar",
        "lockPinned",
        "workspacePrev",
        "workspaceNext",
      ];
      let recordingId = null;

      const cancelShortcutRecording = () => {
        if (!recordingId) return;
        const oldBtn = prefDoc.getElementById(`mozaika-pref-shortcut-${recordingId}`);
        oldBtn?.classList?.remove?.("recording");
        recordingId = null;
        this.win.__mozaikaRecordingShortcut = false;
        this.syncPaneControls(prefDoc);
      };

      const toCombo = (ev) => {
        if (this.win.MozaikaShortcuts?.eventToShortcutString) {
          return this.win.MozaikaShortcuts.eventToShortcutString(ev);
        }
        const k = String(ev?.key || "");
        if (k === "Escape" && !ev.ctrlKey && !ev.altKey && !ev.shiftKey && !ev.metaKey) {
          return "__CANCEL__";
        }
        if (["Control", "Alt", "Shift", "Meta", "OS", "AltGraph", ""].includes(k)) return null;
        const mods = [];
        if (ev.ctrlKey) mods.push("Ctrl");
        if (ev.altKey) mods.push("Alt");
        if (ev.shiftKey) mods.push("Shift");
        if (ev.metaKey) mods.push("Meta");
        if (!mods.length) return null;
        const evCode = String(ev.code || "");
        let keyLabel = k;
        if (evCode.startsWith("Key") && evCode.length === 4) keyLabel = evCode.slice(3).toUpperCase();
        else if (k === "Enter" || evCode === "Enter") keyLabel = "Enter";
        else if (k === " " || evCode === "Space") keyLabel = "Space";
        else if (k.length === 1) keyLabel = k.toUpperCase();
        return [...mods, keyLabel].join("+");
      };

      const applyRecordedShortcut = (ev) => {
        if (!recordingId || this._destroyed) return false;
        const scId = recordingId;
        const combo = toCombo(ev);
        if (combo === null) return false;
        ev.preventDefault?.();
        ev.stopPropagation?.();
        if (combo === "__CANCEL__") {
          cancelShortcutRecording();
          return true;
        }
        if (this.win.MozaikaShortcuts?.setShortcut) {
          this.win.MozaikaShortcuts.setShortcut(scId, combo);
        } else if (typeof Services !== "undefined" && Services.prefs?.setStringPref) {
          Services.prefs.setStringPref(`mozaika.shortcuts.${scId}`, combo);
        }
        cancelShortcutRecording();
        return true;
      };

      for (const scId of SHORTCUT_IDS) {
        const btn = prefDoc.getElementById(`mozaika-pref-shortcut-${scId}`);
        bindEvt(btn, "click", () => {
          if (recordingId === scId) {
            cancelShortcutRecording();
            return;
          }
          if (recordingId) {
            const prevBtn = prefDoc.getElementById(`mozaika-pref-shortcut-${recordingId}`);
            prevBtn?.classList?.remove?.("recording");
          }
          recordingId = scId;
          this.win.__mozaikaRecordingShortcut = true;
          btn.classList?.add?.("recording");
          btn.textContent = "Press keys… (Esc)";
        });

        bindEvt(btn, "keydown", (ev) => {
          if (recordingId !== scId) return;
          applyRecordedShortcut(ev);
        });
      }

      if (prefDoc?.addEventListener) {
        if (listenerOpts) {
          prefDoc.addEventListener("keydown", applyRecordedShortcut, { ...listenerOpts, capture: true });
        } else {
          prefDoc.addEventListener("keydown", applyRecordedShortcut, true);
        }
      }

      const btnResetShortcuts = prefDoc.getElementById("mozaika-pref-shortcuts-reset");
      bindEvt(btnResetShortcuts, "click", () => {
        recordingId = null;
        this.win.__mozaikaRecordingShortcut = false;
        if (this.win.MozaikaShortcuts?.resetAll) {
          this.win.MozaikaShortcuts.resetAll();
        }
        if (typeof Services !== "undefined" && Services.prefs?.setStringPref) {
          Services.prefs.setStringPref("mozaika.peek.activationMethod", "alt");
        }
        this.syncPaneControls(prefDoc);
      });

      // Synced Segmented Pill Tabs -> Hidden <select> Controls
      const segSyncBtns = prefDoc.querySelectorAll
        ? prefDoc.querySelectorAll(".mozaika-sync-select-btn")
        : (prefDoc.documentElement?.querySelectorAll?.(".mozaika-sync-select-btn") || []);
      Array.from(segSyncBtns).forEach((btn) => {
        bindEvt(btn, "click", () => {
          const selectId = btn.dataset?.syncSelect;
          const nextVal = btn.dataset?.syncValue;
          if (!selectId || nextVal === undefined) return;
          const selEl = prefDoc.getElementById(selectId);
          if (selEl) {
            selEl.value = nextVal;
            const winRef = prefDoc.defaultView || this.win;
            const EvtCtor = winRef?.Event || (typeof Event === "function" ? Event : null);
            const ev = EvtCtor ? new EvtCtor("change", { bubbles: true }) : { type: "change" };
            selEl.dispatchEvent?.(ev);
          }
          this.syncSegmentedSelectButtons(prefDoc);
        });
      });
    }

    syncSegmentedSelectButtons(prefDoc) {
      if (this._destroyed || !prefDoc?.querySelectorAll) return;
      const segSyncBtns = prefDoc.querySelectorAll(".mozaika-sync-select-btn") || [];
      for (const btn of Array.from(segSyncBtns)) {
        const selectId = btn.dataset?.syncSelect;
        const targetVal = btn.dataset?.syncValue;
        if (!selectId || targetVal === undefined) continue;
        const selEl = prefDoc.getElementById(selectId);
        const isActive = Boolean(selEl && String(selEl.value) === String(targetVal));
        btn.classList?.toggle?.("active", isActive);
        btn.setAttribute?.("aria-pressed", isActive ? "true" : "false");
      }
    }

    getSelectedThemeWorkspaceId(prefDoc) {
      const spatial = this.getSpatial();
      const wsList = Array.isArray(spatial?.getWorkspaces?.()) ? spatial.getWorkspaces() : [];
      const activeWsId = spatial?.getActiveWorkspaceId?.() || "ws-default";
      const stored = prefDoc?._mozaikaUserSelectedThemeWsId;
      if (stored && (stored === "ws-default" || wsList.some((w) => w && w.id === stored))) {
        return stored;
      }
      return activeWsId || "ws-default";
    }

    _getThemeMutationTargetOpt(prefDoc, theme) {
      if (!theme || typeof theme.setWorkspaceThemeOverride !== "function") {
        return null;
      }
      const wsId = this.getSelectedThemeWorkspaceId(prefDoc);
      if (wsId && wsId !== "ws-default") {
        return { targetWorkspaceId: wsId };
      }
      const activeWsId =
        typeof theme.getActiveWorkspaceId === "function" ? theme.getActiveWorkspaceId() : "ws-default";
      if (activeWsId !== "ws-default" && theme.hasWorkspaceThemeOverride?.(activeWsId)) {
        return { targetWorkspaceId: "ws-default" };
      }
      return null;
    }

    _getThemeViewState(prefDoc, theme) {
      if (!theme) return null;
      const wsId = this.getSelectedThemeWorkspaceId(prefDoc);
      if (typeof theme.computeThemePresentationForWorkspace === "function") {
        return theme.computeThemePresentationForWorkspace(wsId);
      }
      return theme;
    }

    syncDefaultBrowserControls(prefDoc) {
      if (!prefDoc) return;
      const status = this.win.gMozaikaDefaultBrowser?.getStatus?.() || {
        supported: false,
        registered: false,
        isDefault: false,
      };
      const row = prefDoc.getElementById("mozaika-pref-default-browser-row");
      const descEl = prefDoc.getElementById("mozaika-pref-default-browser-desc");
      const btnEl = prefDoc.getElementById("mozaika-pref-make-default-btn");
      if (row && status.supported === false && typeof this.win.gMozaikaDefaultBrowser?.getStatus === "function") {
        row.style.display = "none";
      } else if (row) {
        row.style.display = "";
      }
      if (descEl) {
        descEl.textContent = status.isDefault
          ? "Mozaika Browser is set as your default browser"
          : "Make Mozaika your default for web links, HTML files, and PDFs";
      }
      if (btnEl) {
        btnEl.textContent = status.isDefault ? "Default ✓" : "Make default";
        btnEl.classList?.toggle?.("primary", !status.isDefault);
        btnEl.setAttribute?.("aria-pressed", status.isDefault ? "true" : "false");
      }

      if (status.supported) {
        const isDefPane = prefDoc.getElementById("isDefaultPane");
        const isNotDefPane = prefDoc.getElementById("isNotDefaultPane");
        if (isDefPane) {
          isDefPane.hidden = !status.isDefault;
        }
        if (isNotDefPane) {
          isNotDefPane.hidden = Boolean(status.isDefault);
        }
      }
    }

    syncPaneControls(prefDoc) {
      if (this._destroyed || !prefDoc) return;
      this.applyThemeToPreferencesDocument(prefDoc);
      const spatial = this.getSpatial();
      const theme = this.getTheme();
      const debloat = this.getDebloat();

      if (theme) {
        const selectedWsId = this.getSelectedThemeWorkspaceId(prefDoc);
        const wsList = Array.isArray(spatial?.getWorkspaces?.()) ? spatial.getWorkspaces() : [];
        const selThemeSpace = prefDoc.getElementById("mozaika-pref-theme-space-select");
        if (selThemeSpace) {
          const prevVal = selectedWsId;
          selThemeSpace.replaceChildren();
          const defaultOpt = prefDoc.createElement("option");
          defaultOpt.value = "ws-default";
          const personalWs = wsList.find((w) => w && w.id === "ws-default");
          defaultOpt.textContent = `Default (${personalWs?.name || "Personal"} & inherited)`;
          selThemeSpace.appendChild(defaultOpt);
          for (const ws of wsList) {
            if (!ws || !ws.id || ws.id === "ws-default") continue;
            const opt = prefDoc.createElement("option");
            opt.value = ws.id;
            const hasOverride = Boolean(theme.hasWorkspaceThemeOverride?.(ws.id));
            opt.textContent = hasOverride ? `${ws.name} (Custom theme)` : `${ws.name} (Inheriting)`;
            selThemeSpace.appendChild(opt);
          }
          selThemeSpace.value = prevVal;
        }

        const spaceSection = prefDoc.getElementById("mozaika-pref-space-theme-section");
        if (spaceSection?.style) {
          spaceSection.style.display = wsList.length > 1 || selectedWsId !== "ws-default" ? "" : "none";
        }
        const customSpaceRow = prefDoc.getElementById("mozaika-pref-space-theme-custom-row");
        const chkSpaceThemeEnabled = prefDoc.getElementById("mozaika-pref-space-theme-enabled");
        const btnSpaceThemeReset = prefDoc.getElementById("mozaika-pref-space-theme-reset");
        const customSpaceTitle = prefDoc.getElementById("mozaika-pref-space-theme-custom-title");
        const customSpaceSub = prefDoc.getElementById("mozaika-pref-space-theme-custom-subtitle");
        const selectedWsObj = wsList.find((w) => w && w.id === selectedWsId) || null;
        const selectedWsName = selectedWsObj?.name || (selectedWsId === "ws-default" ? "Personal" : "Space");
        const hasSelectedSpaceOverride = Boolean(
          selectedWsId !== "ws-default" && theme.hasWorkspaceThemeOverride?.(selectedWsId)
        );
        if (customSpaceRow?.style) {
          customSpaceRow.style.display = selectedWsId !== "ws-default" ? "flex" : "none";
        }
        if (customSpaceTitle) {
          customSpaceTitle.textContent = `Custom theme for ${selectedWsName}`;
        }
        if (customSpaceSub) {
          customSpaceSub.textContent = hasSelectedSpaceOverride
            ? `Editing ${selectedWsName}'s independent colors, wallpaper & mode`
            : `Inheriting Default theme — enable or pick any option below to style ${selectedWsName}`;
        }
        if (chkSpaceThemeEnabled) {
          chkSpaceThemeEnabled.checked = hasSelectedSpaceOverride;
        }
        if (btnSpaceThemeReset?.style) {
          btnSpaceThemeReset.style.display = hasSelectedSpaceOverride ? "inline-flex" : "none";
        }

        const viewTheme = this._getThemeViewState(prefDoc, theme) || theme;
        const isFx = viewTheme.mode === "firefox";
        const isWp = !isFx && viewTheme.source === "wallpaper";
        const isAcc = !isFx && viewTheme.source !== "wallpaper";

        // Toggles: Use wallpaper colors & Use Firefox theme
        const chkUseWpColors = prefDoc.getElementById("mozaika-pref-use-wp-colors");
        if (chkUseWpColors) {
          chkUseWpColors.checked = isWp;
          chkUseWpColors.disabled = isFx;
        }
        const chkUseFx = prefDoc.getElementById("mozaika-pref-use-fx-theme");
        if (chkUseFx) {
          chkUseFx.checked = isFx;
        }

        // Dim Material You sections gently when Firefox native theme is active
        for (const secId of [
          "mozaika-pref-palette-section",
          "mozaika-pref-wallpaper-section",
          "mozaika-pref-blur-section",
        ]) {
          const secEl = prefDoc.getElementById(secId);
          if (secEl?.style) {
            secEl.style.opacity = isFx ? "0.48" : "1";
          }
        }

        // Appearance Mode buttons (calm tonal active state — zero neon inline fills)
        const currentAppearance = viewTheme.appearanceMode || "system";
        const syncAppBtns = prefDoc.querySelectorAll
          ? prefDoc.querySelectorAll(".mozaika-pref-appearance-btn")
          : (prefDoc.documentElement?.querySelectorAll?.(".mozaika-pref-appearance-btn") || []);
        Array.from(syncAppBtns).forEach((btn) => {
          const isActive = btn.dataset?.mode === currentAppearance || btn.dataset?.appmode === currentAppearance;
          btn.classList?.toggle?.("active", isActive);
          btn.setAttribute?.("aria-pressed", isActive ? "true" : "false");
          if (btn.style) {
            btn.style.background = "";
            btn.style.color = "";
          }
        });
        this.syncBrandIconPickers(prefDoc);

        // Translucent UI Toggle, Presets & Continuous Slider
        const isBlurOn = this.isBlurEnabled(viewTheme);
        const canAdjustBlur = isBlurOn && !isFx;
        const currentBlurInt = viewTheme.blurIntensity || "balanced";
        const currentBlurPct =
          viewTheme.blurIntensityPercent ||
          (currentBlurInt === "subtle" ? 30 : currentBlurInt === "deep" ? 90 : 60);

        const chkBlur = prefDoc.getElementById("mozaika-pref-blur-enabled");
        if (chkBlur) {
          chkBlur.checked = isBlurOn;
        }
        const blurStrengthRow = prefDoc.getElementById("mozaika-pref-blur-strength-row");
        if (blurStrengthRow) {
          if (blurStrengthRow.style) {
            blurStrengthRow.style.opacity = isBlurOn ? "1" : "0.45";
            blurStrengthRow.style.pointerEvents = canAdjustBlur ? "" : "none";
          }
          blurStrengthRow.setAttribute?.("aria-disabled", canAdjustBlur ? "false" : "true");
        }
        const blurIntTabsWrap = prefDoc.getElementById("mozaika-pref-blur-intensity-tabs");
        if (blurIntTabsWrap?.style) {
          blurIntTabsWrap.style.opacity = isBlurOn ? "1" : "0.45";
        }
        const rawSyncBlurBtns = prefDoc.querySelectorAll
          ? prefDoc.querySelectorAll(".mozaika-pref-blur-intensity-btn")
          : (prefDoc.documentElement?.querySelectorAll?.(".mozaika-pref-blur-intensity-btn") || []);
        Array.from(rawSyncBlurBtns).forEach((btn) => {
          const btnIntensity = btn?.dataset?.intensity || btn?.getAttribute?.("data-intensity");
          if (!btnIntensity) return;
          const isActive = btnIntensity === currentBlurInt;
          btn.disabled = !canAdjustBlur;
          btn.classList?.toggle?.("active", isActive);
          btn.setAttribute?.("aria-pressed", isActive ? "true" : "false");
          if (btn.style) {
            btn.style.background = "";
            btn.style.color = "";
          }
        });
        this.syncBrandIconPickers(prefDoc);

        const prefBlurSlider = prefDoc.getElementById("mozaika-pref-blur-slider");
        if (prefBlurSlider) {
          prefBlurSlider.disabled = !canAdjustBlur;
          prefBlurSlider.value = String(currentBlurPct);
        }
        const prefBlurBadge = prefDoc.getElementById("mozaika-pref-blur-pct-badge");
        if (prefBlurBadge) {
          prefBlurBadge.textContent = `${currentBlurPct}%`;
        }

        // Firefox theme selector visibility
        const fxBlock = prefDoc.getElementById("mozaika-pref-fx-block");
        if (fxBlock) fxBlock.style.display = isFx ? "flex" : "none";

        this.syncDefaultBrowserControls(prefDoc);

        // Active Seed & Android 3-Segment Circular Color Palette Picker
        const currentSeed = String(
          viewTheme.effectiveSeed || viewTheme.seedHex || theme.getEffectiveSeed?.() || "#818cf8"
        ).toLowerCase();
        const palettes = Array.isArray(theme.COLOR_PALETTES) && theme.COLOR_PALETTES.length
          ? theme.COLOR_PALETTES
          : [
              { id: "pure-black", name: "Pure Black", seed: "#000000", group: "default" },
              { id: "pure-white", name: "Pure White", seed: "#ffffff", group: "default" },
              { id: "ocean-blue", name: "Ocean Blue", seed: "#3b82f6", group: "palette" },
              { id: "indigo", name: "Indigo", seed: "#6366f1", group: "palette" },
              { id: "lavender", name: "Lavender", seed: "#a855f7", group: "palette" },
              { id: "rose", name: "Rose", seed: "#e11d48", group: "palette" },
              { id: "coral", name: "Coral", seed: "#f97316", group: "palette" },
              { id: "amber", name: "Amber", seed: "#d97706", group: "palette" },
              { id: "sage", name: "Sage", seed: "#10b981", group: "palette" },
              { id: "teal", name: "Teal", seed: "#0d9488", group: "palette" },
            ];
        const matchedPalette = palettes.find((p) => p.seed.toLowerCase() === currentSeed) || null;
        const isCustomActive = isAcc && !matchedPalette;

        const paletteSub = prefDoc.getElementById("mozaika-pref-palette-subtitle");
        if (paletteSub) {
          paletteSub.textContent = isWp
            ? "Using colors from your wallpaper — tap any circle to pick a manual palette"
            : matchedPalette
              ? `${matchedPalette.name} selected`
              : `Custom color (${currentSeed.toUpperCase()})`;
        }

        const customHexWrap = prefDoc.getElementById("mozaika-pref-custom-hex-wrap");
        if (customHexWrap) {
          customHexWrap.style.display = isCustomActive ? "inline-flex" : "none";
        }

        const paletteGrid = prefDoc.getElementById("mozaika-pref-palette-grid");
        if (paletteGrid) {
          paletteGrid.replaceChildren();
          const defaults = palettes.filter((p) => p.group === "default");
          const chromatic = palettes.filter((p) => p.group !== "default");
          const viewDark = Boolean(viewTheme.isDark);

          const appendWheel = (p) => {
            const btn = this.createHTML(prefDoc, "button");
            const selected = isAcc && matchedPalette?.id === p.id;
            btn.type = "button";
            btn.className = `mozaika-theme-wheel-btn${selected ? " active" : ""}`;
            btn.dataset.paletteId = p.id;
            btn.dataset.seed = p.seed;
            btn.title = p.name;
            btn.setAttribute("aria-label", p.name);
            btn.setAttribute("aria-pressed", selected ? "true" : "false");
            const wheelColors =
              typeof theme.getPaletteWheelColors === "function"
                ? theme.getPaletteWheelColors(p.seed, viewDark)
                : { top: p.seed, bottomLeft: viewDark ? "#121215" : "#ffffff", bottomRight: p.seed };
            this.setHTML(prefDoc, btn, this.buildPaletteWheelSvg(wheelColors, selected, viewDark));
            btn.addEventListener("click", () => {
              if (this._destroyed) return;
              const liveTheme = this.getTheme();
              const targetOpt = this._getThemeMutationTargetOpt(prefDoc, liveTheme);
              targetOpt ? liveTheme?.setSeedColor(p.seed, targetOpt) : liveTheme?.setSeedColor(p.seed);
              this.syncPaneControls(prefDoc);
            });
            paletteGrid.appendChild(btn);
          };

          defaults.forEach(appendWheel);

          if (defaults.length > 0 && chromatic.length > 0) {
            const divider = this.createHTML(prefDoc, "span");
            divider.className = "mozaika-theme-wheel-divider";
            divider.setAttribute("aria-hidden", "true");
            paletteGrid.appendChild(divider);
          }

          chromatic.forEach(appendWheel);

          // Custom Color Picker Circle
          const customBtn = this.createHTML(prefDoc, "button");
          customBtn.type = "button";
          customBtn.id = "mozaika-pref-custom-color-btn";
          customBtn.className = `mozaika-theme-wheel-btn mozaika-theme-custom-btn${isCustomActive ? " active" : ""}`;
          customBtn.dataset.paletteId = "custom";
          customBtn.title = isCustomActive ? `Custom (${currentSeed.toUpperCase()})` : "Choose custom color";
          customBtn.setAttribute("aria-label", "Choose custom color");
          customBtn.setAttribute("aria-pressed", isCustomActive ? "true" : "false");
          if (isCustomActive) {
            const customWheel =
              typeof theme.getPaletteWheelColors === "function"
                ? theme.getPaletteWheelColors(currentSeed, viewDark)
                : { top: currentSeed, bottomLeft: viewDark ? "#121215" : "#ffffff", bottomRight: currentSeed };
            this.setHTML(prefDoc, customBtn, this.buildPaletteWheelSvg(customWheel, true, viewDark));
          } else {
            this.setHTML(
              prefDoc,
              customBtn,
              `<span class="mozaika-theme-custom-circle" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span>`
            );
          }
          customBtn.addEventListener("click", () => {
            if (this._destroyed) return;
            const colorInput = prefDoc.getElementById("mozaika-pref-seed-color");
            colorInput?.click?.();
          });
          paletteGrid.appendChild(customBtn);
        }

        // Render Quiet Palette Style Chips (Zero Neon, Zero Raw Hex Grid)
        const varRow = prefDoc.getElementById("mozaika-pref-variants-row");
        if (varRow && Array.isArray(theme.VARIANTS)) {
          varRow.replaceChildren();
          const styleLabels = {
            tonalSpot: "Tonal",
            vibrant: "Vibrant",
            expressive: "Expressive",
            neutral: "Neutral",
            lighter: "Lighter",
          };
          for (const v of theme.VARIANTS) {
            const active = viewTheme.variant === v.id;
            const chip = this.createHTML(prefDoc, "button");
            chip.type = "button";
            chip.className = `mozaika-theme-style-chip${active ? " active" : ""}`;
            chip.dataset.varid = v.id;
            chip.title = v.desc || v.name;
            chip.setAttribute("aria-pressed", active ? "true" : "false");
            const checkSvg = active
              ? `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 8.4L6.4 11.6L12.8 4.8"/></svg>`
              : "";
            this.setHTML(
              prefDoc,
              chip,
              `${checkSvg}<span>${this.escapeHtml(styleLabels[v.id] || v.name)}</span>`
            );
            chip.addEventListener("click", () => {
              if (this._destroyed) return;
              const liveTheme = this.getTheme();
              const targetOpt = this._getThemeMutationTargetOpt(prefDoc, liveTheme);
              targetOpt ? liveTheme?.setVariant(v.id, targetOpt) : liveTheme?.setVariant(v.id);
              this.syncPaneControls(prefDoc);
            });
            varRow.appendChild(chip);
          }
        }

        // Custom Wallpaper Strip (shown when user uploaded an image)
        const customStrip = prefDoc.getElementById("mozaika-pref-custom-wp-strip");
        const customThumb = prefDoc.getElementById("mozaika-pref-custom-wp-thumb");
        const customNameEl = prefDoc.getElementById("mozaika-pref-custom-wp-name");
        const hasCustomWp = viewTheme.wallpaperId === "custom" && Boolean(viewTheme.customWallpaperData);
        if (customStrip) {
          customStrip.style.display = hasCustomWp ? "flex" : "none";
        }
        if (customNameEl && hasCustomWp) {
          customNameEl.textContent =
            viewTheme.customWallpaperName ||
            (typeof theme.getCustomWallpaperLabel === "function"
              ? theme.getCustomWallpaperLabel()
              : "Custom wallpaper");
        }
        if (customThumb && hasCustomWp) {
          const isSameAsActive =
            !theme.getActiveWorkspaceId || selectedWsId === theme.getActiveWorkspaceId();
          const renderUrl =
            isSameAsActive && typeof theme.getCustomWallpaperPreviewUrl === "function"
              ? theme.getCustomWallpaperPreviewUrl((resolved) => {
                  if (this._destroyed || !resolved) return;
                  const thumbNow = prefDoc.getElementById("mozaika-pref-custom-wp-thumb");
                  if (thumbNow) {
                    thumbNow.src = resolved;
                    thumbNow.style.display = "block";
                  }
                  this.updateThemePreview(prefDoc, this.getTheme());
                })
              : viewTheme.customWallpaperData;
          if (renderUrl) {
            customThumb.src = renderUrl;
            customThumb.style.display = "block";
          } else {
            customThumb.removeAttribute?.("src");
            customThumb.style.display = "none";
          }
        }

        // Render Solid Color Wallpapers (Clean Circular Swatches — Zero AI Wallpapers)
        const wpGrid = prefDoc.getElementById("mozaika-pref-wp-grid");
        const solidWallpapers =
          Array.isArray(theme.SOLID_WALLPAPERS) && theme.SOLID_WALLPAPERS.length
            ? theme.SOLID_WALLPAPERS
            : [
                { id: "solid-pure-black", name: "Pure Black", color: "#000000", seed: "#000000" },
                { id: "solid-pure-white", name: "Pure White", color: "#ffffff", seed: "#ffffff" },
                { id: "solid-charcoal", name: "Charcoal", color: "#18181b", seed: "#000000" },
                { id: "solid-slate", name: "Slate", color: "#1e293b", seed: "#3b82f6" },
                { id: "solid-forest", name: "Deep Pine", color: "#14332a", seed: "#10b981" },
                { id: "solid-sand", name: "Warm Sand", color: "#ebe3d5", seed: "#d97706" },
              ];
        if (wpGrid) {
          wpGrid.replaceChildren();
          const isDarkBg = Boolean(viewTheme.isDark);
          for (const w of solidWallpapers) {
            const selected = !isFx && viewTheme.wallpaperId === w.id;
            const sw = this.createHTML(prefDoc, "button");
            sw.type = "button";
            sw.className = `mozaika-theme-solid-btn${selected ? " active" : ""}`;
            sw.dataset.wpid = w.id;
            sw.dataset.color = w.color;
            sw.title = w.name;
            sw.setAttribute("aria-label", w.name);
            sw.setAttribute("aria-pressed", selected ? "true" : "false");
            sw.style.backgroundColor = w.color;
            if (selected) {
              const checkColor = this.getContrastTextColor(w.color, isDarkBg);
              this.setHTML(
                prefDoc,
                sw,
                `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="${checkColor}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 8.4L6.4 11.6L12.8 4.8"/></svg>`
              );
            }
            sw.addEventListener("click", () => {
              if (this._destroyed) return;
              const activeTheme = this.getTheme();
              const effState = this._getThemeViewState(prefDoc, activeTheme);
              const keepSource = Boolean(effState && effState.source !== "wallpaper");
              const targetOpt = this._getThemeMutationTargetOpt(prefDoc, activeTheme);
              activeTheme?.setWallpaper(w.id, { keepSource, ...(targetOpt || {}) });
              this.syncPaneControls(prefDoc);
            });
            wpGrid.appendChild(sw);
          }
        }

        // Sync Live Wallpaper Effects controls (scoped per Space & always enabled independent of Translucent UI)
        const scopedEffect =
          typeof theme?.getWallpaperEffectForWorkspace === "function"
            ? theme.getWallpaperEffectForWorkspace(selectedWsId)
            : null;
        let wpEffect = scopedEffect?.effect || "none";
        let wpIntensity = scopedEffect?.intensity || "medium";
        let wpSize = scopedEffect?.size || "medium";
        let wpWind = scopedEffect?.wind || "breeze";
        if (!scopedEffect) {
          try {
            wpEffect = Services.prefs.getStringPref("mozaika.wallpaper.effect", "none").trim().toLowerCase();
            wpIntensity = Services.prefs.getStringPref("mozaika.wallpaper.effectIntensity", "medium").trim().toLowerCase();
            wpSize = Services.prefs.getStringPref("mozaika.wallpaper.effectSize", "medium").trim().toLowerCase();
            wpWind = Services.prefs.getStringPref("mozaika.wallpaper.effectWind", "breeze").trim().toLowerCase();
          } catch (_) {}
        }
        if (!["none", "snowfall"].includes(wpEffect)) wpEffect = "none";
        if (!["light", "medium", "heavy", "storm"].includes(wpIntensity)) wpIntensity = "medium";
        if (!["small", "medium", "large"].includes(wpSize)) wpSize = "medium";
        if (!["calm", "breeze", "gust", "storm"].includes(wpWind)) wpWind = "breeze";

        Array.from(prefDoc.querySelectorAll?.(".mozaika-pref-wp-effect-btn") || []).forEach((btn) => {
          const isAct = btn.dataset?.wpEffect === wpEffect;
          btn.disabled = false;
          btn.classList.toggle("active", isAct);
          btn.setAttribute("aria-pressed", isAct ? "true" : "false");
        });
        const wpTuningRow = prefDoc.getElementById("mozaika-pref-wp-effect-tuning-row");
        if (wpTuningRow) {
          wpTuningRow.hidden = wpEffect === "none";
        }
        Array.from(prefDoc.querySelectorAll?.(".mozaika-pref-wp-intensity-btn") || []).forEach((btn) => {
          const isAct = btn.dataset?.wpIntensity === wpIntensity;
          btn.disabled = false;
          btn.classList.toggle("active", isAct);
          btn.setAttribute("aria-pressed", isAct ? "true" : "false");
        });
        Array.from(prefDoc.querySelectorAll?.(".mozaika-pref-wp-size-btn") || []).forEach((btn) => {
          const isAct = btn.dataset?.wpSize === wpSize;
          btn.disabled = false;
          btn.classList.toggle("active", isAct);
          btn.setAttribute("aria-pressed", isAct ? "true" : "false");
        });
        Array.from(prefDoc.querySelectorAll?.(".mozaika-pref-wp-wind-btn") || []).forEach((btn) => {
          const isAct = btn.dataset?.wpWind === wpWind;
          btn.disabled = false;
          btn.classList.toggle("active", isAct);
          btn.setAttribute("aria-pressed", isAct ? "true" : "false");
        });

        // Update Seed Inputs
        const seedInput = prefDoc.getElementById("mozaika-pref-seed-input");
        const seedColor = prefDoc.getElementById("mozaika-pref-seed-color");
        if (seedInput && currentSeed.startsWith("#")) seedInput.value = currentSeed.toUpperCase();
        if (seedColor && currentSeed.startsWith("#")) seedColor.value = currentSeed;

        // Populate Firefox themes if in firefox mode
        const fxSelect = prefDoc.getElementById("mozaika-pref-fx-select");
        if (fxSelect && isFx && (!fxSelect.options || fxSelect.options.length <= 1)) {
          theme.getInstalledFirefoxThemes?.()?.then?.((addons) => {
            if (!addons || addons.length === 0) return;
            fxSelect.replaceChildren();
            for (const a of addons) {
              const opt = prefDoc.createElement("option");
              opt.value = a.id;
              opt.textContent = a.name + (a.isActive ? " (Active)" : "");
              if (a.isActive) opt.selected = true;
              fxSelect.appendChild(opt);
            }
          });
        }

        // Refresh Live Browser Preview
        this.updateThemePreview(prefDoc, theme);

        // Refresh Inspector if currently visible
        const palSec = prefDoc.getElementById("mozaika-pref-active-palette-section");
        if (palSec && !palSec.hidden && palSec.style?.display !== "none") {
          this.renderActivePaletteContainer(prefDoc);
        }
      }

      const chkUrlbarCentered = prefDoc.getElementById("mozaika-pref-urlbar-centered");
      if (chkUrlbarCentered) {
        if (spatial?.isUrlbarCentered) {
          chkUrlbarCentered.checked = Boolean(spatial.isUrlbarCentered());
        } else if (typeof Services !== "undefined" && Services.prefs) {
          chkUrlbarCentered.checked = Services.prefs.getBoolPref("mozaika.urlbar.centered", true);
        }
      }

      const chkFullUrl = prefDoc.getElementById("mozaika-pref-urlbar-full-url");
      if (chkFullUrl) {
        if (spatial?.isShowFullUrl) {
          chkFullUrl.checked = Boolean(spatial.isShowFullUrl());
        } else if (typeof Services !== "undefined" && Services.prefs) {
          chkFullUrl.checked = !Services.prefs.getBoolPref("browser.urlbar.trimURLs", true);
        }
      }

      const chkSidebar = prefDoc.getElementById("mozaika-pref-compact-sidebar");
      if (chkSidebar && spatial) {
        chkSidebar.checked = Boolean(spatial.compactSidebar);
      }

      const activeDockPos = spatial?.getDockPosition
        ? spatial.getDockPosition()
        : this.getPrefBool("sidebar.verticalTabs", true)
          ? this.getPrefBool("sidebar.position_start", true)
            ? "left"
            : "right"
          : this.getPrefString("mozaika.tabbar.position", "top") === "bottom"
            ? "bottom"
            : "top";
      [
        ["mozaika-pref-dock-pos-left", "left"],
        ["mozaika-pref-dock-pos-right", "right"],
        ["mozaika-pref-dock-pos-top", "top"],
        ["mozaika-pref-dock-pos-bottom", "bottom"],
      ].forEach(([id, posVal]) => {
        const btn = prefDoc.getElementById(id);
        if (!btn) return;
        const isActive = posVal === activeDockPos;
        btn.classList?.toggle?.("active", isActive);
        btn.setAttribute?.("aria-pressed", isActive ? "true" : "false");
      });

      const isVerticalAxis = spatial?.isVerticalTabsEnabled
        ? spatial.isVerticalTabsEnabled()
        : this.getPrefBool("sidebar.verticalTabs", true);
      const activeSidebarMode = spatial?.getDockDisplayMode
        ? spatial.getDockDisplayMode()
        : isVerticalAxis
          ? this.getPrefBool("mozaika.compact.sidebar", false)
            ? "hidden"
            : this.getPrefBool("mozaika.sidebar.collapsedRail", false)
              ? "rail"
              : "expanded"
          : this.getPrefString("mozaika.tabbar.horizontalMode", "expanded") === "rail"
            ? "rail"
            : "expanded";
      const sidebarModeSyncIds = [
        ["mozaika-pref-sidebar-mode-expanded", "expanded"],
        ["mozaika-pref-sidebar-mode-rail", "rail"],
        ["mozaika-pref-sidebar-mode-hidden", "hidden"],
      ];
      sidebarModeSyncIds.forEach(([id, modeVal]) => {
        const btn = prefDoc.getElementById(id);
        if (!btn) return;
        if (modeVal === "hidden") {
          btn.hidden = !isVerticalAxis;
          if (btn.style) btn.style.display = isVerticalAxis ? "" : "none";
        }
        const isActive = modeVal === activeSidebarMode;
        btn.classList?.toggle?.("active", isActive);
        btn.setAttribute?.("aria-pressed", isActive ? "true" : "false");
      });
      const modeSubtitleEl = prefDoc.getElementById("mozaika-pref-sidebar-mode-subtitle");
      if (modeSubtitleEl) {
        modeSubtitleEl.textContent = isVerticalAxis
          ? "Keep full tabs visible, collapse to an icon rail, or auto-hide on hover"
          : "Choose between a full horizontal tab strip or a compact icon rail";
      }

      const horizAutohideEnabled = spatial?.isHorizontalTabbarAutoHide
        ? spatial.isHorizontalTabbarAutoHide()
        : this.getPrefBool(
            "mozaika.tabbar.horizontalAutoHide",
            this.getPrefString("mozaika.tabbar.horizontalMode", "expanded") === "hidden"
          );
      const horizAutohideRow = prefDoc.getElementById("mozaika-pref-horiz-autohide-row");
      if (horizAutohideRow) {
        horizAutohideRow.hidden = isVerticalAxis;
        if (horizAutohideRow.style) {
          horizAutohideRow.style.display = isVerticalAxis ? "none" : "";
        }
      }
      const chkHorizAutohide = prefDoc.getElementById("mozaika-pref-horiz-autohide");
      if (chkHorizAutohide) {
        chkHorizAutohide.checked = Boolean(horizAutohideEnabled);
      }

      const railHoverRow = prefDoc.getElementById("mozaika-pref-sidebar-rail-hover-row");
      if (railHoverRow) {
        railHoverRow.hidden = activeSidebarMode !== "rail";
        if (railHoverRow.style) {
          railHoverRow.style.display = activeSidebarMode === "rail" ? "" : "none";
        }
      }
      const chkRailHover = prefDoc.getElementById("mozaika-pref-sidebar-rail-hover");
      const railHoverEnabled = spatial
        ? Boolean(spatial.sidebarRailExpandOnHover)
        : this.getPrefBool("mozaika.sidebar.railExpandOnHover", true);
      if (chkRailHover) {
        chkRailHover.checked = railHoverEnabled;
      }
      const railStaticBtn = prefDoc.getElementById("mozaika-pref-sidebar-rail-static-btn");
      const railHoverBtn = prefDoc.getElementById("mozaika-pref-sidebar-rail-hover-btn");
      if (railStaticBtn) {
        railStaticBtn.classList?.toggle?.("active", !railHoverEnabled);
        railStaticBtn.setAttribute?.("aria-pressed", !railHoverEnabled ? "true" : "false");
      }
      if (railHoverBtn) {
        railHoverBtn.classList?.toggle?.("active", railHoverEnabled);
        railHoverBtn.setAttribute?.("aria-pressed", railHoverEnabled ? "true" : "false");
      }

      const scaleRow = prefDoc.getElementById("mozaika-pref-tabbar-scale-row");
      const showScaleRow = true;
      if (scaleRow) {
        scaleRow.hidden = !showScaleRow;
        if (scaleRow.style) {
          scaleRow.style.display = showScaleRow ? "" : "none";
        }
      }
      if (showScaleRow) {
        const isRailScale = activeSidebarMode === "rail";
        const isVertExpandedScale = !isRailScale && isVerticalAxis;
        const maxScale = isRailScale ? 135 : 130;
        const curScale = isRailScale
          ? spatial?.getRailScale
            ? spatial.getRailScale()
            : Math.max(75, Math.min(135, Math.round(this.getPrefInt("mozaika.tabbar.railScale", 100))))
          : isVertExpandedScale
            ? spatial?.getVerticalTabbarScale
              ? spatial.getVerticalTabbarScale()
              : Math.max(75, Math.min(130, Math.round(this.getPrefInt("mozaika.tabbar.verticalScale", 100))))
            : spatial?.getHorizontalTabbarScale
              ? spatial.getHorizontalTabbarScale()
              : Math.max(75, Math.min(130, Math.round(this.getPrefInt("mozaika.tabbar.horizontalScale", 100))));
        const scaleTitle = prefDoc.getElementById("mozaika-pref-tabbar-scale-title");
        const scaleSub = prefDoc.getElementById("mozaika-pref-tabbar-scale-subtitle");
        const scaleSlider = prefDoc.getElementById("mozaika-pref-tabbar-scale-slider");
        const scaleBadge = prefDoc.getElementById("mozaika-pref-tabbar-scale-badge");
        if (scaleTitle) {
          scaleTitle.textContent = isRailScale
            ? "Icon rail scale"
            : isVertExpandedScale
              ? "Tab size"
              : "Tab bar scale";
        }
        if (scaleSub) {
          scaleSub.textContent = isRailScale
            ? isVerticalAxis
              ? "Scale rail width, icon tiles, pinned apps, folders, and badges (75%–135%)"
              : "Scale rail icons, hover wave tabs, pinned apps, and bar height (75%–135%)"
            : isVertExpandedScale
              ? "Scale vertical tab height, favicons, folders, and Home/New Tab rows (75%–130%)"
              : "Scale tab height, favicons, labels, pinned apps, and controls (75%–130%)";
        }
        if (scaleSlider) {
          scaleSlider.min = "75";
          scaleSlider.max = String(maxScale);
          scaleSlider.step = "5";
          scaleSlider.value = String(curScale);
        }
        if (scaleBadge) {
          scaleBadge.textContent = `${curScale}%`;
        }
        prefDoc.querySelectorAll?.(".mozaika-pref-tabbar-scale-preset-btn")?.forEach((btn) => {
          const p = parseInt(btn.getAttribute("data-scale-preset"), 10);
          const isAct = p === curScale;
          btn.classList?.toggle?.("active", isAct);
          btn.setAttribute?.("aria-pressed", isAct ? "true" : "false");
        });
      }

      // Sync Bezel size & Corner radius sliders
      const curBezel = spatial?.getContentBezelSize
        ? spatial.getContentBezelSize()
        : Math.max(0, Math.min(12, Math.round(this.getPrefInt("mozaika.tabbar.bezelSize", 6))));
      const bezelSlider = prefDoc.getElementById("mozaika-pref-bezel-size-slider");
      const bezelBadge = prefDoc.getElementById("mozaika-pref-bezel-size-badge");
      if (bezelSlider) bezelSlider.value = String(curBezel);
      if (bezelBadge) bezelBadge.textContent = `${curBezel}px`;
      prefDoc.querySelectorAll?.(".mozaika-pref-bezel-preset-btn")?.forEach((btn) => {
        const p = parseInt(btn.getAttribute("data-bezel-preset"), 10);
        const isAct = p === curBezel;
        btn.classList?.toggle?.("active", isAct);
        btn.setAttribute?.("aria-pressed", isAct ? "true" : "false");
      });

      const curRadius = spatial?.getContentCornerRadius
        ? spatial.getContentCornerRadius()
        : Math.max(0, Math.min(14, Math.round(this.getPrefInt("mozaika.tabbar.cornerRadius", 6))));
      const radiusSlider = prefDoc.getElementById("mozaika-pref-corner-radius-slider");
      const radiusBadge = prefDoc.getElementById("mozaika-pref-corner-radius-badge");
      if (radiusSlider) radiusSlider.value = String(curRadius);
      if (radiusBadge) radiusBadge.textContent = `${curRadius}px`;
      prefDoc.querySelectorAll?.(".mozaika-pref-radius-preset-btn")?.forEach((btn) => {
        const p = parseInt(btn.getAttribute("data-radius-preset"), 10);
        const isAct = p === curRadius;
        btn.classList?.toggle?.("active", isAct);
        btn.setAttribute?.("aria-pressed", isAct ? "true" : "false");
      });

      // Sync Pinned Essential Apps & URL Lock state
      const essentials = this.win.gMozaikaEssentials || this.win.gMozaikaPinPeek;
      const getEssBool = (k, d) => (spatial?.getPrefBool ? spatial.getPrefBool(k, d) : this.getPrefBool(k, d));
      const getEssStr = (k, d) => (spatial?.getPrefString ? spatial.getPrefString(k, d) : this.getPrefString(k, d)) || d;
      const chkEssEnabled = prefDoc.getElementById("mozaika-pref-essentials-enabled");
      if (chkEssEnabled) {
        chkEssEnabled.checked = essentials
          ? Boolean(essentials.enabled)
          : getEssBool("mozaika.essentials.enabled", true);
      }
      const selEssCols = prefDoc.getElementById("mozaika-pref-essentials-cols");
      if (selEssCols) {
        selEssCols.value = String(
          essentials ? essentials.columns : getEssStr("mozaika.essentials.columns", "4")
        );
      }
      const selEssSize = prefDoc.getElementById("mozaika-pref-essentials-size");
      if (selEssSize) {
        selEssSize.value = essentials
          ? essentials.tileSize
          : getEssStr("mozaika.essentials.tileSize", "balanced");
      }
      const chkEssShowLabels = prefDoc.getElementById("mozaika-pref-essentials-show-labels");
      if (chkEssShowLabels) {
        chkEssShowLabels.checked = essentials
          ? Boolean(essentials.showLabels)
          : getEssBool("mozaika.essentials.showLabels", true);
      }
      const selEssMax = prefDoc.getElementById("mozaika-pref-essentials-max");
      if (selEssMax) {
        selEssMax.value = String(
          essentials ? essentials.maxVisible : getEssStr("mozaika.essentials.maxVisible", "8")
        );
      }
      const selEssDormant = prefDoc.getElementById("mozaika-pref-essentials-dormant");
      if (selEssDormant) {
        selEssDormant.value = essentials
          ? essentials.dormantStyle
          : getEssStr("mozaika.essentials.dormantStyle", "monochrome");
      }
      const selEssLock = prefDoc.getElementById("mozaika-pref-essentials-lock");
      if (selEssLock) {
        selEssLock.value = essentials
          ? essentials.urlLockMode
          : getEssStr("mozaika.essentials.urlLockMode", "domain");
      }
      const selEssExtTarget = prefDoc.getElementById("mozaika-pref-essentials-ext-target");
      if (selEssExtTarget) {
        selEssExtTarget.value = essentials
          ? essentials.externalLinkTarget
          : getEssStr("mozaika.essentials.externalLinkTarget", "peek");
      }

      const selEssRightClick = prefDoc.getElementById("mozaika-pref-essentials-right-click");
      if (selEssRightClick) {
        selEssRightClick.value = essentials
          ? essentials.rightClickMode
          : getEssStr("mozaika.essentials.rightClickMode", "quick");
      }

      const dockPicker = prefDoc.getElementById("mozaika-pref-essentials-dock-picker");
      const dockCountEl = prefDoc.getElementById("mozaika-pref-essentials-dock-count");
      if (dockPicker && dockPicker.replaceChildren) {
        let appsList = essentials?.apps;
        if (!Array.isArray(appsList)) {
          try {
            appsList = JSON.parse(getEssStr("mozaika.essentials.apps", "[]"));
          } catch (_) {
            appsList = [];
          }
        }
        const maxVis = essentials ? essentials.maxVisible : parseInt(getEssStr("mozaika.essentials.maxVisible", "8"), 10) || 8;
        let visibleIds = new Set();
        if (essentials?.getDockPartition) {
          visibleIds = new Set(essentials.getDockPartition().visibleApps.map((a) => a.id));
        } else {
          for (const a of appsList) {
            if (a && a.inDock !== false && visibleIds.size < maxVis) {
              visibleIds.add(a.id);
            }
          }
        }
        if (dockCountEl) {
          dockCountEl.textContent = `${visibleIds.size} / ${maxVis} slots`;
        }
        dockPicker.replaceChildren();
        for (const app of appsList) {
          if (!app?.id) continue;
          const isShown = visibleIds.has(app.id);
          const chip = this.createHTML(prefDoc, "button");
          chip.type = "button";
          chip.className = `mozaika-pref-dock-chip${isShown ? " active" : ""}`;
          chip.setAttribute("data-app-id", String(app.id));
          chip.setAttribute("aria-pressed", isShown ? "true" : "false");

          const icStr = String(app.icon || "").trim();
          if (icStr && (icStr.startsWith("http://") || icStr.startsWith("https://") || icStr.startsWith("chrome://") || icStr.startsWith("resource://") || icStr.startsWith("data:"))) {
            const img = this.createHTML(prefDoc, "img");
            img.className = "mozaika-pref-dock-chip-ico";
            img.src = icStr;
            img.alt = "";
            chip.appendChild(img);
          } else if (icStr) {
            const em = this.createHTML(prefDoc, "span");
            em.className = "mozaika-pref-dock-chip-emoji";
            em.textContent = icStr;
            chip.appendChild(em);
          }

          const lbl = this.createHTML(prefDoc, "span");
          lbl.textContent = String(app.title || app.url || "App");
          chip.appendChild(lbl);

          const mark = this.createHTML(prefDoc, "span");
          mark.className = "mozaika-pref-dock-chip-check";
          mark.textContent = isShown ? "✓" : "+";
          chip.appendChild(mark);

          chip.addEventListener("click", () => {
            const liveEss = this.getEssentials();
            if (liveEss?.setAppInDock) {
              liveEss.setAppInDock(app.id, !isShown);
            }
            this.syncPaneControls(prefDoc);
          });
          dockPicker.appendChild(chip);
        }
      }

      const chkTopbar = prefDoc.getElementById("mozaika-pref-compact-topbar");
      if (chkTopbar && spatial) {
        chkTopbar.checked = Boolean(spatial.compactTopbar);
      }

      const chkSidebarMediaCompact = prefDoc.getElementById("mozaika-pref-sidebar-media-compact");
      if (chkSidebarMediaCompact) {
        chkSidebarMediaCompact.checked = this.getPrefBool("mozaika.media.sidebarCompact", true);
      }

      const chkDownloadBadge = prefDoc.getElementById("mozaika-pref-sidebar-download-badge");
      if (chkDownloadBadge) {
        chkDownloadBadge.checked = this.getPrefBool("mozaika.sidebar.downloadBadge", true);
      }

      const activeGlowStyle = spatial?.getActiveTabGlowStyle
        ? spatial.getActiveTabGlowStyle()
        : this.getPrefString("mozaika.tabbar.activeGlow", "favicon");
      const activeGlowBtns = prefDoc.querySelectorAll
        ? prefDoc.querySelectorAll(".mozaika-pref-active-glow-btn")
        : (prefDoc.documentElement?.querySelectorAll?.(".mozaika-pref-active-glow-btn") || []);
      Array.from(activeGlowBtns).forEach((btn) => {
        const isActive = btn.dataset?.glowStyle === activeGlowStyle;
        btn.classList?.toggle?.("active", isActive);
        btn.setAttribute?.("aria-pressed", isActive ? "true" : "false");
      });

      const chkOpenBeforeUnloaded = prefDoc.getElementById("mozaika-pref-open-before-unloaded");
      if (chkOpenBeforeUnloaded) {
        chkOpenBeforeUnloaded.checked = spatial?.isOpenNewTabsBeforeUnloadedEnabled
          ? spatial.isOpenNewTabsBeforeUnloadedEnabled()
          : this.getPrefBool("mozaika.tabs.openBeforeUnloaded", false);
      }

      const activeTopbarStyle = spatial?.getCompactTopbarStyle
        ? spatial.getCompactTopbarStyle()
        : (typeof Services !== "undefined" && Services.prefs
            ? Services.prefs.getStringPref("mozaika.compact.topbarStyle", "pushdown")
            : "pushdown");
      const topbarStyleWrap = prefDoc.getElementById("mozaika-pref-compact-topbar-style-tabs");
      if (topbarStyleWrap && topbarStyleWrap.style) {
        const horizHiddenOn = Boolean(!isVerticalAxis && horizAutohideEnabled);
        topbarStyleWrap.style.opacity = spatial?.compactTopbar || horizHiddenOn ? "1" : "0.65";
      }
      const syncTopbarStyleBtns = prefDoc.querySelectorAll
        ? prefDoc.querySelectorAll(".mozaika-pref-topbar-style-btn")
        : (prefDoc.documentElement?.querySelectorAll?.(".mozaika-pref-topbar-style-btn") || []);
      Array.from(syncTopbarStyleBtns).forEach((btn) => {
        const isActive = btn.dataset?.style === activeTopbarStyle;
        btn.classList?.toggle?.("active", isActive);
        btn.setAttribute?.("aria-pressed", isActive ? "true" : "false");
        if (btn.style) {
          btn.style.background = "";
          btn.style.color = "";
        }
      });

      const chkRight = prefDoc.getElementById("mozaika-pref-sidebar-right");
      if (chkRight && spatial) {
        chkRight.checked = Boolean(spatial.isSidebarOnRight());
      }

      const chkWsEnabled = prefDoc.getElementById("mozaika-pref-workspaces-enabled");
      if (chkWsEnabled) {
        chkWsEnabled.checked = spatial?.isWorkspacesEnabled
          ? spatial.isWorkspacesEnabled()
          : (typeof Services !== "undefined" && Services.prefs
              ? Services.prefs.getBoolPref("mozaika.workspaces.enabled", true)
              : true);
      }

      const chkWsWheel = prefDoc.getElementById("mozaika-pref-workspaces-wheel");
      if (chkWsWheel) {
        chkWsWheel.checked = spatial?.isScrollWheelWorkspaceSwitchEnabled
          ? spatial.isScrollWheelWorkspaceSwitchEnabled()
          : (typeof Services !== "undefined" && Services.prefs
              ? Services.prefs.getBoolPref("mozaika.workspaces.scrollWheel", true)
              : true);
      }

      this.renderVerticalMenuToolsPrefsList(prefDoc, spatial);

      const selNewTabAction = prefDoc.getElementById("mozaika-pref-newtab-action");
      if (selNewTabAction) {
        const curAct = spatial?.getNewTabButtonAction
          ? spatial.getNewTabButtonAction()
          : this.getPrefString("mozaika.newtab.action", "new_tab");
        selNewTabAction.value = curAct === "floating_search" ? "floating_search" : "new_tab";
        this.syncSegmentedSelectButtons(prefDoc);
      }

      const chkFloatCtrlT = prefDoc.getElementById("mozaika-pref-floating-search-ctrl-t");
      if (chkFloatCtrlT && spatial) {
        chkFloatCtrlT.checked = spatial.getPrefBool("mozaika.floating_search.ctrl_t", true);
      }

      const chkFloatSug = prefDoc.getElementById("mozaika-pref-floating-search-suggestions");
      if (chkFloatSug && spatial) {
        chkFloatSug.checked = spatial.getPrefBool("mozaika.floating_search.suggestions", true);
      }

      const curBadgeMode = spatial?.getSplitBadgeMode
        ? spatial.getSplitBadgeMode()
        : (typeof Services !== "undefined" && Services.prefs
            ? Services.prefs.getStringPref("mozaika.splitView.badgeMode", "on")
            : "on");
      const badgeModeBtns = prefDoc.querySelectorAll
        ? prefDoc.querySelectorAll(".mozaika-pref-mode-tab[data-split-badge-mode]")
        : (prefDoc.documentElement?.querySelectorAll?.(".mozaika-pref-mode-tab[data-split-badge-mode]") || []);
      Array.from(badgeModeBtns).forEach((btn) => {
        const mode = btn.dataset?.splitBadgeMode;
        if (!mode) return;
        const active = mode === curBadgeMode;
        btn.classList?.toggle?.("active", active);
        btn.setAttribute?.("aria-pressed", active ? "true" : "false");
      });

      const chkVScreenDefault = prefDoc.getElementById("mozaika-pref-split-vscreen-default");
      if (chkVScreenDefault) {
        const vsDefault = spatial?.isVirtualScreenDefaultEnabled
          ? spatial.isVirtualScreenDefaultEnabled()
          : (typeof Services !== "undefined" && Services.prefs
              ? Services.prefs.getBoolPref("mozaika.splitView.virtualScreenDefault", false)
              : false);
        chkVScreenDefault.checked = Boolean(vsDefault);
      }

      const chkDebloat = prefDoc.getElementById("mozaika-pref-debloat-enabled");
      if (chkDebloat && debloat) {
        chkDebloat.checked = Boolean(debloat.enabled);
      }

      const chkScrollMsd = prefDoc.getElementById("mozaika-pref-scroll-msd");
      if (chkScrollMsd) {
        const profile = spatial?.getScrollingProfile
          ? spatial.getScrollingProfile()
          : (typeof Services !== "undefined" && Services.prefs
              ? Services.prefs.getStringPref("mozaika.scrolling.profile", "msd-120hz")
              : "msd-120hz");
        chkScrollMsd.checked = profile !== "stock";
      }

      const chkInstantFs = prefDoc.getElementById("mozaika-pref-instant-fullscreen");
      if (chkInstantFs) {
        chkInstantFs.checked = spatial?.isInstantFullscreenEnabled
          ? spatial.isInstantFullscreenEnabled()
          : (typeof Services !== "undefined" && Services.prefs
              ? Services.prefs.getBoolPref("mozaika.performance.instantFullscreen", true)
              : true);
      }

      const chkDisableEcoQos = prefDoc.getElementById("mozaika-pref-disable-ecoqos");
      if (chkDisableEcoQos) {
        chkDisableEcoQos.checked = spatial?.isBackgroundEcoQoSDisabled
          ? spatial.isBackgroundEcoQoSDisabled()
          : false;
      }

      // Sync Farbling Shield state
      const curFarblingMode = spatial?.getFarblingMode
        ? spatial.getFarblingMode()
        : (typeof Services !== "undefined" && Services.prefs ? Services.prefs.getStringPref("mozaika.farbling.mode", "balanced") : "balanced");
      const selFarblingMode = prefDoc.getElementById("mozaika-pref-farbling-mode");
      if (selFarblingMode) {
        selFarblingMode.value = curFarblingMode;
      }
      const modeBtns = prefDoc.querySelectorAll
        ? prefDoc.querySelectorAll(".mozaika-privacy-mode-btn[data-farbling-mode]")
        : (prefDoc.documentElement?.querySelectorAll?.(".mozaika-privacy-mode-btn[data-farbling-mode]") || []);
      Array.from(modeBtns).forEach((btn) => {
        if (!btn.dataset?.farblingMode) return;
        const active = btn.dataset.farblingMode === curFarblingMode;
        btn.classList?.toggle?.("active", active);
        btn.setAttribute?.("aria-pressed", active ? "true" : "false");
      });
      const modeSummary = prefDoc.getElementById("mozaika-pref-farbling-mode-summary");
      if (modeSummary) {
        modeSummary.textContent =
          curFarblingMode === "strict"
            ? "Strict RFP + font & DOM noise active"
            : curFarblingMode === "disabled"
              ? "Paused — websites see your stock browser fingerprint"
              : "Randomized per-site fingerprint with zero site breakage";
      }
      const vectorRows = prefDoc.querySelectorAll
        ? prefDoc.querySelectorAll(".mozaika-farbling-vector-row")
        : [];
      Array.from(vectorRows).forEach((row) => {
        const isHidden = curFarblingMode === "disabled";
        row.hidden = isHidden;
        if (row.style) row.style.display = isHidden ? "none" : "";
      });

      // Live Telemetry & ETP Status Audit
      const svcPrefs = this.win?.Services?.prefs || (typeof Services !== "undefined" ? Services.prefs : null);
      const getPrefB = (k, d) => {
        try { return svcPrefs ? Boolean(svcPrefs.getBoolPref(k, d)) : d; } catch (_) { return d; }
      };
      const getPrefS = (k, d) => {
        try { return svcPrefs ? (svcPrefs.getStringPref(k, d) || d) : d; } catch (_) { return d; }
      };
      const telCoreEl = prefDoc.getElementById("mozaika-pref-telemetry-core-status");
      if (telCoreEl) {
        const coreOff =
          !getPrefB("datareporting.policy.dataSubmissionEnabled", false) &&
          !getPrefB("datareporting.healthreport.uploadEnabled", false) &&
          !getPrefB("datareporting.usage.uploadEnabled", false) &&
          !getPrefB("toolkit.telemetry.unified", false);
        telCoreEl.textContent = coreOff ? "Blocked" : "Partial";
      }
      const telAdsEl = prefDoc.getElementById("mozaika-pref-telemetry-ads-status");
      if (telAdsEl) {
        const adsOff =
          !getPrefB("dom.private-attribution.submission.enabled", false) &&
          !getPrefB("browser.urlbar.quicksuggest.dataCollection.enabled", false);
        telAdsEl.textContent = adsOff ? "Blocked" : "Partial";
      }
      const etpEl = prefDoc.getElementById("mozaika-pref-etp-status");
      if (etpEl) {
        const cat = getPrefS("browser.contentblocking.category", "strict");
        etpEl.textContent = cat.charAt(0).toUpperCase() + cat.slice(1);
      }

      const farblingCheckers = [
        { id: "mozaika-pref-farbling-canvas", pref: "mozaika.farbling.canvas.enabled", method: "isFarblingCanvasEnabled" },
        { id: "mozaika-pref-farbling-audio", pref: "mozaika.farbling.audio.enabled", method: "isFarblingAudioEnabled" },
        { id: "mozaika-pref-farbling-webgl", pref: "mozaika.farbling.webgl.enabled", method: "isFarblingWebGLEnabled" },
        { id: "mozaika-pref-farbling-clientrects", pref: "mozaika.farbling.clientrects.enabled", method: "isFarblingClientRectsEnabled" },
        { id: "mozaika-pref-farbling-hardware", pref: "mozaika.farbling.hardware.enabled", method: "isFarblingHardwareEnabled" },
      ];

      for (const item of farblingCheckers) {
        const el = prefDoc.getElementById(item.id);
        if (el) {
          const val = spatial && typeof spatial[item.method] === "function"
            ? spatial[item.method]()
            : (typeof Services !== "undefined" && Services.prefs ? Services.prefs.getBoolPref(item.pref, true) : true);
          el.checked = Boolean(val);
        }
      }

      const txtWhitelist = prefDoc.getElementById("mozaika-pref-farbling-whitelist");
      const isFocused =
        txtWhitelist?.ownerDocument?.activeElement === txtWhitelist ||
        (typeof txtWhitelist?.matches === "function" && txtWhitelist.matches(":focus"));
      if (txtWhitelist && !isFocused) {
        const wl = spatial?.getFarblingWhitelist
          ? spatial.getFarblingWhitelist()
          : (typeof Services !== "undefined" && Services.prefs ? Services.prefs.getStringPref("mozaika.farbling.whitelist", "figma.com,canva.com,photopea.com") : "figma.com,canva.com,photopea.com");
        txtWhitelist.value = wl;
      }

      const selPeekAct = prefDoc.getElementById("mozaika-pref-peek-activation");
      if (selPeekAct) {
        const prefs = typeof Services !== "undefined" ? Services.prefs : null;
        const ptStr = prefs?.PREF_STRING || 32;
        let act = "alt";
        if (prefs && (typeof prefs.getPrefType !== "function" || prefs.getPrefType("mozaika.peek.activationMethod") === ptStr)) {
          act = prefs.getStringPref?.("mozaika.peek.activationMethod", "alt") || "alt";
        }
        selPeekAct.value = ["alt", "ctrl+alt", "shift+alt", "off"].includes(act) ? act : "alt";
      }

      const selSplitArr = prefDoc.getElementById("mozaika-pref-split-arrows-mod");
      if (selSplitArr) {
        const mode = this.win.MozaikaShortcuts?.getSplitArrowsMode
          ? this.win.MozaikaShortcuts.getSplitArrowsMode()
          : this.getPrefString("mozaika.shortcuts.splitArrows", "both") || "both";
        selSplitArr.value = ["both", "alt", "ctrl", "off"].includes(mode) ? mode : "both";
      }

      const scDefaults = this.win.MozaikaShortcuts?.DEFAULTS || {
        glanceOpen: "Alt+P",
        glanceExpand: "Alt+Enter",
        splitToggle: "Alt+V",
        splitFullscreen: "Alt+F",
        splitCycle: "Alt+S",
        splitJuggle: "Alt+J",
        splitEqualize: "Alt+E",
        splitExit: "Alt+U",
        birdseye: "Alt+W",
        compactSidebar: "Alt+C",
        compactTopbar: "Alt+T",
        lockPinned: "Alt+R",
        workspacePrev: "Alt+[",
        workspaceNext: "Alt+]",
      };
      for (const [scId, defVal] of Object.entries(scDefaults)) {
        const scBtn = prefDoc.getElementById(`mozaika-pref-shortcut-${scId}`);
        if (scBtn && !scBtn.classList?.contains?.("recording")) {
          const val = this.win.MozaikaShortcuts?.getShortcut
            ? this.win.MozaikaShortcuts.getShortcut(scId)
            : defVal;
          scBtn.textContent = val || defVal;
        }
      }

      this.syncHomeControls(prefDoc);
      this.syncSegmentedSelectButtons(prefDoc);

      if (this.activeSubpage === "theme") {
        this.renderActivePaletteContainer(prefDoc);
      }
      if (this.activeSubpage === "contextmenu") {
        this.renderContextMenuEditor(prefDoc);
      }
      this.updateFarblingTestBox(prefDoc);
    }

    renderContextMenuEditor(prefDoc) {
      if (!prefDoc) return;
      const primaryWrap = prefDoc.getElementById("mozaika-ctx-primary-sections");
      const expandedWrap = prefDoc.getElementById("mozaika-ctx-expanded-sections");
      if (!primaryWrap || !expandedWrap) return;

      const ctxMgr = this.getContextMenuManager();
      if (!ctxMgr || typeof ctxMgr.getConfig !== "function") {
        primaryWrap.textContent = "Context menu manager unavailable in this window.";
        expandedWrap.textContent = "";
        return;
      }

      const activeMenu = prefDoc._mozaikaCtxActiveMenu === "tab" ? "tab" : "page";
      const cfg = ctxMgr.getConfig();
      const menuCfg = cfg[activeMenu];
      const catalogMap = ctxMgr.getCatalogMap(activeMenu);
      const filterRaw = String(prefDoc.getElementById("mozaika-ctx-filter")?.value || "").trim().toLowerCase();
      if (!prefDoc._mozaikaCtxPreviewFilter) {
        prefDoc._mozaikaCtxPreviewFilter = "always";
      }
      const previewFilter =
        activeMenu === "tab" || filterRaw
          ? "all"
          : prefDoc._mozaikaCtxPreviewFilter || "always";

      const contextBar = prefDoc.getElementById("mozaika-ctx-context-bar");
      if (contextBar) {
        contextBar.style.display = activeMenu === "page" ? "flex" : "none";
      }
      for (const pillId of [
        "mozaika-ctx-preview-always",
        "mozaika-ctx-preview-link",
        "mozaika-ctx-preview-text",
        "mozaika-ctx-preview-media",
        "mozaika-ctx-preview-all",
      ]) {
        const pill = prefDoc.getElementById(pillId);
        pill?.classList?.toggle?.("active", pill.getAttribute("data-ctx-preview") === previewFilter);
      }

      const matchesPreviewContext = (def) => {
        if (!def) return false;
        if (activeMenu === "tab" || previewFilter === "all") return true;
        const targets = Array.isArray(def.targets) ? def.targets : ["always"];
        if (previewFilter === "always") return targets.includes("always");
        return targets.includes("always") || targets.includes(previewFilter);
      };

      const countMatchingItems = (sections) => {
        let count = 0;
        for (const sec of sections) {
          for (const id of sec.items) {
            const def = catalogMap.get(id);
            if (def && matchesPreviewContext(def)) count++;
          }
        }
        return count;
      };

      const totalPrimary = menuCfg.primary.reduce((sum, s) => sum + s.items.length, 0);
      const totalExpanded = menuCfg.expanded.reduce((sum, s) => sum + s.items.length, 0);
      const previewPrimaryCount = countMatchingItems(menuCfg.primary);
      const previewExpandedCount = countMatchingItems(menuCfg.expanded);

      const primaryCountEl = prefDoc.getElementById("mozaika-ctx-primary-count");
      const expandedCountEl = prefDoc.getElementById("mozaika-ctx-expanded-count");
      if (primaryCountEl) {
        primaryCountEl.textContent =
          activeMenu === "page" && previewFilter !== "all"
            ? `${previewPrimaryCount} shown (${totalPrimary} total)`
            : `${totalPrimary} ${totalPrimary === 1 ? "option" : "options"}`;
      }
      if (expandedCountEl) {
        expandedCountEl.textContent =
          activeMenu === "page" && previewFilter !== "all"
            ? `${previewExpandedCount} here (${totalExpanded} total)`
            : `${totalExpanded} ${totalExpanded === 1 ? "option" : "options"}`;
      }

      const primarySub = prefDoc.getElementById("mozaika-ctx-primary-subtitle");
      if (primarySub) {
        primarySub.textContent =
          activeMenu === "tab"
            ? "Shown when right-clicking a tab. Drag rows or click ▾ Hide to tuck into More options."
            : previewFilter === "always"
              ? "Default items always shown on a webpage right-click. Switch pills above to preview Link, Text, or Image menus."
              : previewFilter === "all"
                ? "Showing all sections across every target. Drag items or click ▾ Hide."
                : "Previewing how the popup looks here. Drag items to reorder or click ▾ Hide.";
      }

      const ctxTabPage = prefDoc.getElementById("mozaika-ctx-tab-page");
      const ctxTabTab = prefDoc.getElementById("mozaika-ctx-tab-tab");
      ctxTabPage?.classList?.toggle?.("active", activeMenu === "page");
      ctxTabTab?.classList?.toggle?.("active", activeMenu === "tab");

      if (!prefDoc._mozaikaCtxDragState) {
        prefDoc._mozaikaCtxDragState = null;
      }
      const clearDropIndicators = () => {
        for (const el of prefDoc.querySelectorAll?.(".drop-before, .drop-after, .drag-over-section") || []) {
          el.classList?.remove?.("drop-before", "drop-after", "drag-over-section");
        }
      };

      const renderZone = (zoneName, sections, container) => {
        if (typeof container.replaceChildren === "function") {
          container.replaceChildren();
        } else {
          container.textContent = "";
        }

        sections.forEach((sec, secIdx) => {
          const allSecItems = sec.items
            .map((itemId) => ({ itemId, def: catalogMap.get(itemId) }))
            .filter(({ def }) => Boolean(def));

          const visibleSecItems = allSecItems.filter(({ def }) => {
            if (filterRaw) {
              return (
                def.label.toLowerCase().includes(filterRaw) ||
                def.context.toLowerCase().includes(filterRaw) ||
                def.id.toLowerCase().includes(filterRaw)
              );
            }
            return matchesPreviewContext(def);
          });

          const sectionHiddenByFilter = Boolean(filterRaw && visibleSecItems.length === 0);
          if (sectionHiddenByFilter) return;

          const sectionHiddenByPreview = Boolean(!filterRaw && visibleSecItems.length === 0 && allSecItems.length > 0);

          const card = this.createHTML(prefDoc, "div");
          card.className = sectionHiddenByPreview
            ? "mozaika-ctx-section-card mozaika-ctx-context-hidden"
            : "mozaika-ctx-section-card";
          card.setAttribute("data-ctx-zone", zoneName);
          card.setAttribute("data-ctx-section-id", sec.id);

          // Section Header (inline rename + reorder + safe merge-remove)
          const header = this.createHTML(prefDoc, "div");
          header.className = "mozaika-ctx-section-header";
          header.setAttribute("draggable", "true");

          const secGrip = this.createHTML(prefDoc, "span");
          secGrip.className = "mozaika-ctx-grip";
          secGrip.textContent = "⋮⋮";
          header.appendChild(secGrip);

          const titleInput = this.createHTML(prefDoc, "input");
          titleInput.type = "text";
          titleInput.className = "mozaika-ctx-section-title-input";
          titleInput.value = sec.title;
          titleInput.setAttribute("aria-label", "Section name");
          const commitRename = () => {
            const nextTitle = String(titleInput.value || "").trim();
            if (nextTitle && nextTitle !== sec.title) {
              ctxMgr.renameSection(activeMenu, zoneName, sec.id, nextTitle);
              sec.title = nextTitle;
            } else {
              titleInput.value = sec.title;
            }
          };
          titleInput.addEventListener("blur", commitRename);
          titleInput.addEventListener("keydown", (ev) => {
            if (ev.key === "Enter") {
              commitRename();
              titleInput.blur?.();
            }
          });
          titleInput.addEventListener("mousedown", (ev) => ev.stopPropagation?.());
          header.appendChild(titleInput);

          const actions = this.createHTML(prefDoc, "div");
          actions.className = "mozaika-ctx-section-actions";

          const makeSecBtn = (label, title, disabled, onClick) => {
            const b = this.createHTML(prefDoc, "button");
            b.type = "button";
            b.className = "mozaika-ctx-sec-btn";
            b.textContent = label;
            b.title = title;
            b.setAttribute("aria-label", title);
            b.disabled = Boolean(disabled);
            b.addEventListener("click", (ev) => {
              ev.preventDefault?.();
              ev.stopPropagation?.();
              onClick();
            });
            return b;
          };

          actions.appendChild(
            makeSecBtn("↑", "Move section up", secIdx === 0, () => {
              ctxMgr.moveSection(activeMenu, zoneName, sec.id, secIdx - 1);
              this.renderContextMenuEditor(prefDoc);
            })
          );
          actions.appendChild(
            makeSecBtn("↓", "Move section down", secIdx === sections.length - 1, () => {
              ctxMgr.moveSection(activeMenu, zoneName, sec.id, secIdx + 1);
              this.renderContextMenuEditor(prefDoc);
            })
          );
          if (sections.length > 1) {
            actions.appendChild(
              makeSecBtn(
                "×",
                "Remove section (keeps all options by merging into adjacent section)",
                false,
                () => {
                  ctxMgr.removeSectionAndMerge(activeMenu, zoneName, sec.id);
                  this.renderContextMenuEditor(prefDoc);
                }
              )
            );
          }

          header.appendChild(actions);
          card.appendChild(header);

          // Drag section header to reorder sections within the same zone
          header.addEventListener("dragstart", (e) => {
            const targetTag = (e.target?.localName || e.target?.tagName || "").toLowerCase();
            if (targetTag === "input" || targetTag === "button") {
              e.preventDefault?.();
              return;
            }
            prefDoc._mozaikaCtxDragState = {
              kind: "section",
              zone: zoneName,
              sectionId: sec.id,
            };
            try { e.dataTransfer?.setData?.("text/plain", `section:${sec.id}`); } catch (_) {}
            card.style.opacity = "0.55";
          });
          header.addEventListener("dragend", () => {
            prefDoc._mozaikaCtxDragState = null;
            card.style.opacity = "";
            clearDropIndicators();
          });

          // Items list inside this section
          const itemsWrap = this.createHTML(prefDoc, "div");
          itemsWrap.className = "mozaika-ctx-section-items";

          if (allSecItems.length === 0) {
            const emptyHint = this.createHTML(prefDoc, "div");
            emptyHint.className = "mozaika-ctx-empty-drop";
            emptyHint.textContent = "Drop options here";
            itemsWrap.appendChild(emptyHint);
          }

          allSecItems.forEach(({ itemId, def }) => {
            const realIdx = sec.items.indexOf(itemId);
            const matchesFilterOrPreview = filterRaw
              ? def.label.toLowerCase().includes(filterRaw) ||
                def.context.toLowerCase().includes(filterRaw) ||
                def.id.toLowerCase().includes(filterRaw)
              : matchesPreviewContext(def);

            const row = this.createHTML(prefDoc, "div");
            row.className = matchesFilterOrPreview
              ? "mozaika-ctx-item-row"
              : "mozaika-ctx-item-row mozaika-ctx-context-hidden";
            row.setAttribute("draggable", "true");
            row.setAttribute("data-ctx-item-id", itemId);
            row.setAttribute("data-ctx-zone", zoneName);
            row.setAttribute("data-ctx-section-id", sec.id);

            const grip = this.createHTML(prefDoc, "span");
            grip.className = "mozaika-ctx-grip";
            grip.textContent = "⋮⋮";
            row.appendChild(grip);

            if (zoneName === "primary" && def.isNavStrip) {
              const strip = this.createHTML(prefDoc, "div");
              strip.className = "mozaika-ctx-nav-strip-demo";
              strip.title = def.label;
              for (const glyph of ["←", "→", "↻", "☆"]) {
                const cell = this.createHTML(prefDoc, "span");
                cell.className = "mozaika-ctx-nav-demo-cell";
                cell.textContent = glyph;
                strip.appendChild(cell);
              }
              row.appendChild(strip);
            } else {
              const lbl = this.createHTML(prefDoc, "span");
              lbl.className = "mozaika-ctx-item-label";
              lbl.textContent = def.label;
              row.appendChild(lbl);
            }

            if (
              activeMenu === "page" &&
              !def.isNavStrip &&
              (zoneName === "expanded" || previewFilter === "all")
            ) {
              const tag = this.createHTML(prefDoc, "span");
              tag.className = "mozaika-ctx-item-tag";
              tag.textContent = def.context;
              row.appendChild(tag);
            }

            const controls = this.createHTML(prefDoc, "span");
            controls.className = "mozaika-ctx-row-controls";

            const makeRowNudge = (label, title, targetIdx, disabled) => {
              const nb = this.createHTML(prefDoc, "button");
              nb.type = "button";
              nb.className = "mozaika-ctx-sec-btn mozaika-ctx-row-nudge";
              nb.textContent = label;
              nb.title = title;
              nb.disabled = Boolean(disabled);
              nb.addEventListener("click", (ev) => {
                ev.preventDefault?.();
                ev.stopPropagation?.();
                ctxMgr.moveItem(activeMenu, itemId, zoneName, sec.id, targetIdx);
                this.renderContextMenuEditor(prefDoc);
              });
              return nb;
            };

            const visIdx = visibleSecItems.findIndex((x) => x.itemId === itemId);
            const prevVis = visIdx > 0 ? visibleSecItems[visIdx - 1] : null;
            const nextVis =
              visIdx >= 0 && visIdx < visibleSecItems.length - 1
                ? visibleSecItems[visIdx + 1]
                : null;
            const prevIdx = prevVis ? sec.items.indexOf(prevVis.itemId) : realIdx - 1;
            const nextIdx = nextVis ? sec.items.indexOf(nextVis.itemId) + 1 : realIdx + 2;

            controls.appendChild(makeRowNudge("↑", "Move option up", Math.max(0, prevIdx), visIdx <= 0));
            controls.appendChild(
              makeRowNudge("↓", "Move option down", nextIdx, visIdx < 0 || visIdx >= visibleSecItems.length - 1)
            );

            const moveBtn = this.createHTML(prefDoc, "button");
            moveBtn.type = "button";
            moveBtn.className = "mozaika-ctx-move-btn";
            moveBtn.textContent = zoneName === "primary" ? "▾ Hide" : "← Show";
            moveBtn.title =
              zoneName === "primary"
                ? "Hide in expandable More options menu"
                : "Show directly in main right-click menu";
            moveBtn.addEventListener("click", (ev) => {
              ev.preventDefault?.();
              ev.stopPropagation?.();
              ctxMgr.toggleItemZone(activeMenu, itemId);
              this.renderContextMenuEditor(prefDoc);
            });
            controls.appendChild(moveBtn);
            row.appendChild(controls);

            row.addEventListener("dragstart", (e) => {
              e.stopPropagation?.();
              prefDoc._mozaikaCtxDragState = {
                kind: "item",
                itemId,
                zone: zoneName,
                sectionId: sec.id,
              };
              try { e.dataTransfer?.setData?.("text/plain", itemId); } catch (_) {}
              row.classList?.add?.("dragging");
            });

            row.addEventListener("dragend", () => {
              prefDoc._mozaikaCtxDragState = null;
              row.classList?.remove?.("dragging");
              clearDropIndicators();
            });

            row.addEventListener("dragover", (e) => {
              const st = prefDoc._mozaikaCtxDragState;
              if (!st || st.kind !== "item" || st.itemId === itemId) return;
              e.preventDefault?.();
              e.stopPropagation?.();
              clearDropIndicators();
              const rect = row.getBoundingClientRect?.();
              const after = rect && typeof e.clientY === "number" ? e.clientY > rect.top + rect.height / 2 : false;
              row.classList?.add?.(after ? "drop-after" : "drop-before");
              card.classList?.add?.("drag-over-section");
            });

            row.addEventListener("drop", (e) => {
              const st = prefDoc._mozaikaCtxDragState;
              const draggedId = st?.kind === "item" ? st.itemId : e.dataTransfer?.getData?.("text/plain");
              if (!draggedId || draggedId === itemId || draggedId.startsWith("section:")) return;
              e.preventDefault?.();
              e.stopPropagation?.();
              const rect = row.getBoundingClientRect?.();
              const after = rect && typeof e.clientY === "number" ? e.clientY > rect.top + rect.height / 2 : false;
              const targetIdx = after ? realIdx + 1 : realIdx;
              clearDropIndicators();
              prefDoc._mozaikaCtxDragState = null;
              ctxMgr.moveItem(activeMenu, draggedId, zoneName, sec.id, targetIdx);
              this.renderContextMenuEditor(prefDoc);
            });

            itemsWrap.appendChild(row);
          });

          card.appendChild(itemsWrap);

          // Card-level drop (empty section, drop below last item, or section reorder)
          card.addEventListener("dragover", (e) => {
            const st = prefDoc._mozaikaCtxDragState;
            if (!st) return;
            if (st.kind === "section" && (st.zone !== zoneName || st.sectionId === sec.id)) return;
            e.preventDefault?.();
            clearDropIndicators();
            card.classList?.add?.("drag-over-section");
          });

          card.addEventListener("dragleave", (e) => {
            if (!card.contains?.(e.relatedTarget)) {
              card.classList?.remove?.("drag-over-section");
            }
          });

          card.addEventListener("drop", (e) => {
            const st = prefDoc._mozaikaCtxDragState;
            e.preventDefault?.();
            clearDropIndicators();
            prefDoc._mozaikaCtxDragState = null;
            if (st?.kind === "section" && st.zone === zoneName && st.sectionId !== sec.id) {
              ctxMgr.moveSection(activeMenu, zoneName, st.sectionId, secIdx);
              this.renderContextMenuEditor(prefDoc);
              return;
            }
            const draggedId = st?.kind === "item" ? st.itemId : e.dataTransfer?.getData?.("text/plain");
            if (draggedId && !draggedId.startsWith("section:")) {
              ctxMgr.moveItem(activeMenu, draggedId, zoneName, sec.id, sec.items.length);
              this.renderContextMenuEditor(prefDoc);
            }
          });

          container.appendChild(card);
        });
      };

      renderZone("primary", menuCfg.primary, primaryWrap);
      renderZone("expanded", menuCfg.expanded, expandedWrap);

      // Update live Demo Popup footer "More options (N)" + inline expanded preview drawer
      const demoMoreBtn = prefDoc.getElementById("mozaika-ctx-demo-more-btn");
      const demoMoreLabel = prefDoc.getElementById("mozaika-ctx-demo-more-label");
      const demoMoreArrow = prefDoc.getElementById("mozaika-ctx-demo-more-arrow");
      const demoMoreDrawer = prefDoc.getElementById("mozaika-ctx-demo-more-drawer");
      const isDemoMoreOpen = Boolean(prefDoc._mozaikaCtxDemoMoreOpen);

      if (demoMoreLabel) {
        demoMoreLabel.textContent = isDemoMoreOpen
          ? "Show less"
          : `More options (${previewExpandedCount})`;
      }
      if (demoMoreArrow) {
        demoMoreArrow.textContent = isDemoMoreOpen ? "▴" : "▾";
      }
      if (demoMoreBtn) {
        demoMoreBtn.setAttribute("aria-expanded", isDemoMoreOpen ? "true" : "false");
      }
      if (demoMoreDrawer) {
        if (typeof demoMoreDrawer.replaceChildren === "function") {
          demoMoreDrawer.replaceChildren();
        } else {
          demoMoreDrawer.textContent = "";
        }
        demoMoreDrawer.style.display = isDemoMoreOpen ? "flex" : "none";
        if (isDemoMoreOpen) {
          for (const sec of menuCfg.expanded) {
            for (const id of sec.items) {
              const def = catalogMap.get(id);
              if (!def || !matchesPreviewContext(def)) continue;
              const dRow = this.createHTML(prefDoc, "div");
              dRow.className = "mozaika-ctx-demo-more-item";
              const dLbl = this.createHTML(prefDoc, "span");
              dLbl.className = "mozaika-ctx-item-label";
              dLbl.textContent = def.label;
              dRow.appendChild(dLbl);

              const promoteBtn = this.createHTML(prefDoc, "button");
              promoteBtn.type = "button";
              promoteBtn.className = "mozaika-ctx-move-btn";
              promoteBtn.textContent = "↑ Main";
              promoteBtn.title = "Promote to main right-click menu";
              promoteBtn.addEventListener("click", (ev) => {
                ev.preventDefault?.();
                ev.stopPropagation?.();
                ctxMgr.toggleItemZone(activeMenu, id);
                this.renderContextMenuEditor(prefDoc);
              });
              dRow.appendChild(promoteBtn);
              demoMoreDrawer.appendChild(dRow);
            }
          }
        }
      }
    }

    renderVerticalMenuToolsPrefsList(prefDoc, spatial) {
      if (!prefDoc) return;
      const listEl = prefDoc.getElementById("mozaika-pref-vertical-tools-list");
      if (!listEl || !spatial?.getVerticalMenuToolsCatalog) return;

      const catalog = spatial.getVerticalMenuToolsCatalog();
      const primaryTool = spatial.getPrimaryVerticalMenuTool?.(catalog.filter((t) => t.enabled)) || null;
      if (typeof listEl.replaceChildren === "function") {
        listEl.replaceChildren();
      } else {
        listEl.textContent = "";
      }
      let draggedKey = null;

      catalog.forEach((tool, idx) => {
        const isPrimary = Boolean(primaryTool && primaryTool.key === tool.key);
        const row = prefDoc.createElement("div");
        row.className = "mozaika-pref-segmented-item mozaika-pref-vtool-row";
        row.setAttribute("data-tool-key", tool.key);
        row.setAttribute("draggable", "true");
        row.style.cssText = "gap: 10px; cursor: grab;";

        const lead = prefDoc.createElement("div");
        lead.style.cssText = "display:flex; align-items:center; gap:8px; flex-shrink:0;";

        const grip = prefDoc.createElement("span");
        grip.textContent = "⋮⋮";
        grip.style.cssText = "opacity:0.45; font-size:12px; letter-spacing:-1px; user-select:none;";
        lead.appendChild(grip);

        const iconWrap = prefDoc.createElement("span");
        iconWrap.style.cssText =
          "display:inline-flex; align-items:center; justify-content:center; width:24px; height:24px; border-radius:7px; background:color-mix(in srgb, var(--md-sys-color-primary, #818cf8) 14%, transparent); color:var(--md-sys-color-primary, #818cf8); flex-shrink:0;";
        if (tool.isExtension && tool.iconUrl) {
          const img = prefDoc.createElement("img");
          img.src = tool.iconUrl;
          img.alt = "";
          img.width = 16;
          img.height = 16;
          img.style.cssText = "display:block; width:16px; height:16px; object-fit:contain;";
          iconWrap.appendChild(img);
        } else {
          const svgStr = spatial.getVerticalMenuToolIconSVG?.(tool.key) || "";
          if (svgStr && prefDoc.createRange) {
            try {
              iconWrap.appendChild(prefDoc.createRange().createContextualFragment(svgStr));
            } catch (_) {
              iconWrap.innerHTML = svgStr;
            }
          } else {
            iconWrap.innerHTML = svgStr;
          }
        }
        lead.appendChild(iconWrap);
        row.appendChild(lead);

        const center = prefDoc.createElement("div");
        center.className = "mozaika-pref-item-center";
        const title = prefDoc.createElement("div");
        title.className = "mozaika-pref-item-title";
        title.textContent = tool.label;
        center.appendChild(title);
        row.appendChild(center);

        const trailing = prefDoc.createElement("div");
        trailing.className = "mozaika-pref-item-trailing";
        trailing.style.cssText = "display:flex; align-items:center; gap:6px;";

        const btnPrimary = prefDoc.createElement("button");
        btnPrimary.type = "button";
        btnPrimary.className = "mozaika-pref-vtool-primary";
        btnPrimary.setAttribute("data-tool-key", tool.key);
        btnPrimary.setAttribute("data-primary", isPrimary ? "true" : "false");
        btnPrimary.textContent = isPrimary ? "★" : "☆";
        btnPrimary.title = isPrimary ? "Active Bottom Quick Button" : "Set as Bottom Quick Button";
        btnPrimary.style.cssText =
          "width:26px; height:26px; padding:0; border-radius:8px; border:1px solid " +
          (isPrimary
            ? "color-mix(in srgb, var(--md-sys-color-primary, #818cf8) 55%, transparent)"
            : "var(--md-sys-color-outline-variant, rgba(255,255,255,0.16))") +
          "; background:" +
          (isPrimary
            ? "color-mix(in srgb, var(--md-sys-color-primary, #818cf8) 18%, transparent)"
            : "transparent") +
          "; color:" +
          (isPrimary ? "var(--md-sys-color-primary, #818cf8)" : "inherit") +
          "; cursor:pointer; font-size:13px; opacity:" +
          (isPrimary ? "1" : "0.75") +
          ";";
        btnPrimary.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          spatial.setPrimaryVerticalMenuTool?.(tool.key);
          this.renderVerticalMenuToolsPrefsList(prefDoc, spatial);
        });
        trailing.appendChild(btnPrimary);

        const makeArrowBtn = (label, dir, disabled) => {
          const b = prefDoc.createElement("button");
          b.type = "button";
          b.className = dir < 0 ? "mozaika-pref-vtool-up" : "mozaika-pref-vtool-down";
          b.setAttribute("data-tool-key", tool.key);
          b.textContent = label;
          b.title = dir < 0 ? "Move Up" : "Move Down";
          b.disabled = disabled;
          b.style.cssText =
            "width:26px; height:26px; padding:0; border-radius:8px; border:1px solid var(--md-sys-color-outline-variant, rgba(255,255,255,0.16)); background:transparent; color:inherit; cursor:pointer; font-size:12px; opacity:" +
            (disabled ? "0.35" : "0.9") +
            ";";
          b.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            spatial.moveVerticalMenuTool(tool.key, dir);
            this.renderVerticalMenuToolsPrefsList(prefDoc, spatial);
          });
          return b;
        };

        trailing.appendChild(makeArrowBtn("↑", -1, idx === 0));
        trailing.appendChild(makeArrowBtn("↓", 1, idx === catalog.length - 1));

        const switchLabel = prefDoc.createElement("label");
        switchLabel.className = "mozaika-m3-switch";
        const cb = prefDoc.createElement("input");
        cb.type = "checkbox";
        cb.className = "mozaika-pref-vtool-toggle";
        cb.setAttribute("data-tool-key", tool.key);
        cb.checked = Boolean(tool.enabled);
        cb.addEventListener("change", () => {
          spatial.setVerticalMenuToolEnabled(tool.key, cb.checked);
          this.renderVerticalMenuToolsPrefsList(prefDoc, spatial);
        });
        const track = prefDoc.createElement("span");
        track.className = "mozaika-m3-switch-track";
        const thumb = prefDoc.createElement("span");
        thumb.className = "mozaika-m3-switch-thumb";
        track.appendChild(thumb);
        switchLabel.appendChild(cb);
        switchLabel.appendChild(track);
        trailing.appendChild(switchLabel);

        row.appendChild(trailing);

        row.addEventListener("dragstart", (e) => {
          draggedKey = tool.key;
          try {
            e.dataTransfer?.setData?.("text/plain", tool.key);
          } catch (_) {}
          row.style.opacity = "0.55";
        });
        row.addEventListener("dragend", () => {
          draggedKey = null;
          row.style.opacity = "";
        });
        row.addEventListener("dragover", (e) => {
          e.preventDefault();
        });
        row.addEventListener("drop", (e) => {
          e.preventDefault();
          const srcKey = draggedKey || e.dataTransfer?.getData?.("text/plain");
          if (!srcKey || srcKey === tool.key) return;
          const keys = spatial.getVerticalMenuToolsCatalog().map((t) => t.key);
          const from = keys.indexOf(srcKey);
          const to = keys.indexOf(tool.key);
          if (from === -1 || to === -1) return;
          keys.splice(from, 1);
          keys.splice(to, 0, srcKey);
          spatial.reorderVerticalMenuTools(keys);
          this.renderVerticalMenuToolsPrefsList(prefDoc, spatial);
        });

        listEl.appendChild(row);
      });
    }

    syncHomeControls(prefDoc) {
      if (this._destroyed || !prefDoc) return;
      const enabled = this.getPrefBool("mozaika.home.enabled", true);
      const rawGrid = this.getPrefString("mozaika.home.gridPreset", "5x4");
      const gridPreset = ["4x4", "5x4", "6x4", "7x5", "9x7"].includes(rawGrid) ? rawGrid : "5x4";
      const rawIconSize = this.getPrefString("mozaika.home.iconSize", "medium");
      const iconSize = ["small", "medium", "large"].includes(rawIconSize) ? rawIconSize : "medium";

      const chkHomeEnabled = prefDoc.getElementById("mozaika-pref-home-enabled");
      if (chkHomeEnabled) {
        chkHomeEnabled.checked = Boolean(enabled);
      }

      const selHomeGrid = prefDoc.getElementById("mozaika-pref-home-grid");
      if (selHomeGrid) {
        selHomeGrid.value = gridPreset;
      }

      const selHomeIconSize = prefDoc.getElementById("mozaika-pref-home-icon-size");
      if (selHomeIconSize) {
        selHomeIconSize.value = iconSize;
      }

      const chkHomeAutoFocus = prefDoc.getElementById("mozaika-pref-home-autofocus-search");
      if (chkHomeAutoFocus) {
        chkHomeAutoFocus.checked = this.getPrefBool("mozaika.home.autoFocusSearch", true);
      }

      const chkTaskbarMedia = prefDoc.getElementById("mozaika-pref-taskbar-media-controls");
      if (chkTaskbarMedia) {
        const isWin =
          typeof Services === "undefined" ||
          String(Services?.appinfo?.OS || "WINNT").toUpperCase() === "WINNT";
        const row = chkTaskbarMedia.closest?.(".mozaika-pref-segmented-item");
        if (row) row.style.display = isWin ? "" : "none";
        chkTaskbarMedia.checked = this.getPrefBool("mozaika.taskbar.mediaControls", true);
      }

      this.syncSegmentedSelectButtons(prefDoc);
    }

    escapeHtml(val) {
      return String(val ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    parseRgbHex(cssColor) {
      const s = String(cssColor || "").trim();
      if (!s) return null;
      if (s.startsWith("#")) {
        let hex = s.slice(1);
        if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
        if (hex.length === 6 || hex.length === 8) {
          const r = parseInt(hex.slice(0, 2), 16);
          const g = parseInt(hex.slice(2, 4), 16);
          const b = parseInt(hex.slice(4, 6), 16);
          const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
          if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
            return { r, g, b, a, hex: `#${hex.slice(0, 6).toUpperCase()}` };
          }
        }
      }
      const m = s.match(/^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/i);
      if (m) {
        const r = Math.max(0, Math.min(255, Math.round(Number(m[1]))));
        const g = Math.max(0, Math.min(255, Math.round(Number(m[2]))));
        const b = Math.max(0, Math.min(255, Math.round(Number(m[3]))));
        const a = m[4] !== undefined ? Math.max(0, Math.min(1, Number(m[4]))) : 1;
        const toHex = (n) => n.toString(16).padStart(2, "0").toUpperCase();
        return { r, g, b, a, hex: `#${toHex(r)}${toHex(g)}${toHex(b)}` };
      }
      return null;
    }

    getContrastTextColor(cssColor, fallbackIsDark = true) {
      const parsed = this.parseRgbHex(cssColor);
      if (!parsed || parsed.a < 0.45) {
        return fallbackIsDark ? "#ffffff" : "#15141a";
      }
      const lum = (0.2126 * parsed.r + 0.7152 * parsed.g + 0.0722 * parsed.b) / 255;
      return lum > 0.54 ? "#15141a" : "#ffffff";
    }

    mixSrgbHex(hexA, weightA, hexB = null, alpha = 1) {
      const a = this.parseRgbHex(hexA);
      if (!a) return "";
      const b = hexB ? this.parseRgbHex(hexB) : null;
      const wA = Math.max(0, Math.min(1, Number(weightA)));
      const wB = b ? 1 - wA : 0;
      const ch = (cA, cB) =>
        Math.max(0, Math.min(255, Math.round(cA * wA + cB * wB)))
          .toString(16)
          .padStart(2, "0")
          .toUpperCase();
      const base = `#${ch(a.r, b?.r ?? 0)}${ch(a.g, b?.g ?? 0)}${ch(a.b, b?.b ?? 0)}`;
      if (alpha < 0.999) {
        const aa = Math.max(0, Math.min(255, Math.round(alpha * 255)))
          .toString(16)
          .padStart(2, "0")
          .toUpperCase();
        return `${base}${aa}`;
      }
      return base;
    }

    formatParsedHexLabel(parsed) {
      if (!parsed) return "";
      if (parsed.a === 0) return "transparent";
      return parsed.a < 0.99
        ? `${parsed.hex} (${Math.round(parsed.a * 100)}%)`
        : parsed.hex;
    }

    resolveBatchCssColors(prefDoc, items, fallbackIsDark = true) {
      const results = new Array(items.length);
      const pending = [];
      const cache = (this._colorProbeCache = this._colorProbeCache || new Map());
      const theme = this.win.gMozaikaTheme || this.win.gMozaikaSpatial?.theme;
      const attrDark = prefDoc?.documentElement?.getAttribute?.("mozaika-theme-dark");
      const epoch = `${theme?.mode || ""}|${theme?.variant || ""}|${theme?.seedHex || ""}|${attrDark || fallbackIsDark}`;
      if (this._colorProbeEpoch !== epoch) {
        cache.clear();
        this._colorProbeEpoch = epoch;
      }

      // Pass 1: resolve direct hex/rgb and cache hits without any DOM touch
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const expr = String(item?.cssExpr || "").trim();
        const fallbackColor = item?.fallbackHex || "";
        const parsedDirect = this.parseRgbHex(expr);
        if (parsedDirect) {
          results[i] = {
            swatchCss: expr,
            hexLabel: this.formatParsedHexLabel(parsedDirect),
            textColor: this.getContrastTextColor(expr, fallbackIsDark),
          };
          continue;
        }
        const cached = expr ? cache.get(expr) : null;
        if (cached) {
          results[i] = cached;
          continue;
        }
        pending.push({ index: i, expr, fallbackColor });
      }

      // Pass 2 & 3: batch all unresolved expressions into one offscreen write pass,
      // then perform a single getComputedStyle read pass (1 style flush total, not N).
      const prefWin = prefDoc?.defaultView;
      const hostParent = prefDoc?.body || prefDoc?.documentElement;
      if (pending.length > 0 && prefWin && typeof prefWin.getComputedStyle === "function" && hostParent) {
        try {
          let pool = prefDoc.getElementById("mozaika-palette-color-probe");
          if (!pool) {
            pool = this.createHTML(prefDoc, "div");
            pool.id = "mozaika-palette-color-probe";
            pool.style.cssText =
              "position:fixed; left:-9999px; top:-9999px; width:1px; height:1px; visibility:hidden; pointer-events:none; contain:strict;";
            hostParent.appendChild(pool);
          }
          const nodes = [];
          for (let j = 0; j < pending.length; j++) {
            let span = pool.children?.[j];
            if (!span) {
              span = this.createHTML(prefDoc, "span");
              pool.appendChild(span);
            }
            span.style.backgroundColor = "transparent";
            if (pending[j].expr) {
              span.style.backgroundColor = pending[j].expr;
            }
            nodes.push(span);
          }
          for (let j = 0; j < pending.length; j++) {
            const p = pending[j];
            const computed = prefWin.getComputedStyle(nodes[j]).backgroundColor;
            const parsedComp = this.parseRgbHex(computed);
            if (parsedComp) {
              const res = {
                swatchCss: p.expr,
                hexLabel: this.formatParsedHexLabel(parsedComp),
                textColor: this.getContrastTextColor(computed, fallbackIsDark),
              };
              cache.set(p.expr, res);
              results[p.index] = res;
            }
          }
        } catch (_) {}
      }

      for (const p of pending) {
        if (!results[p.index]) {
          const fbParsed = this.parseRgbHex(p.fallbackColor);
          results[p.index] = {
            swatchCss: p.expr || p.fallbackColor || "transparent",
            hexLabel: fbParsed ? this.formatParsedHexLabel(fbParsed) : (p.fallbackColor || "runtime-resolved"),
            textColor: this.getContrastTextColor(p.fallbackColor, fallbackIsDark),
          };
        }
      }
      return results;
    }

    renderSwatchGridHTML(prefDoc, items, fallbackIsDark) {
      const resolvedList = this.resolveBatchCssColors(prefDoc, items, fallbackIsDark);
      return items
        .map((item, idx) => {
          const resolved = resolvedList[idx];
          const backdropLayer = item.backdrop || "var(--background-color-canvas, transparent)";
          return `
            <div class="mozaika-palette-swatch-card" data-copy-token="${this.escapeHtml(item.codeName)}" title="Click to copy ${this.escapeHtml(item.codeName)}">
              <div class="mozaika-palette-swatch-box" style="background:${this.escapeHtml(backdropLayer)};">
                <div style="position:absolute; inset:0; border-radius:7px; background:${this.escapeHtml(resolved.swatchCss)}; pointer-events:none;"></div>
                <div style="position:relative; z-index:1; display:flex; flex-direction:column; gap:2px; min-width:0; color:${resolved.textColor}; text-shadow:0 1px 2px rgba(0,0,0,0.22);">
                  <span class="mozaika-palette-swatch-code">${this.escapeHtml(item.codeName)}</span>
                  <span class="mozaika-palette-swatch-hex">${this.escapeHtml(resolved.hexLabel)}</span>
                </div>
              </div>
              <div class="mozaika-palette-swatch-meta">
                <div class="mozaika-palette-swatch-title">${this.escapeHtml(item.label)}</div>
                <div class="mozaika-palette-swatch-source"><strong>Obtained from:</strong> ${this.escapeHtml(item.obtainedFrom)}</div>
                ${item.usedIn ? `<div class="mozaika-palette-swatch-source"><strong>Used in:</strong> ${this.escapeHtml(item.usedIn)}</div>` : ""}
                ${item.badge ? `<span class="mozaika-palette-source-badge">${this.escapeHtml(item.badge)}</span>` : ""}
              </div>
            </div>
          `;
        })
        .join("");
    }

    bindPaletteCardCopyHandlers(prefDoc, container) {
      if (!container?.querySelectorAll) return;
      const cards = container.querySelectorAll(".mozaika-palette-swatch-card");
      Array.from(cards).forEach((card) => {
        card.addEventListener("click", () => {
          const token = card.dataset?.copyToken;
          if (!token) return;
          try {
            const clip = prefDoc.defaultView?.navigator?.clipboard || this.win.navigator?.clipboard;
            clip?.writeText?.(token)?.catch?.(() => {});
          } catch (_) {}
          const badge = card.querySelector(".mozaika-palette-source-badge");
          if (badge) {
            const prev = badge.textContent;
            badge.textContent = `✓ Copied ${token}`;
            this.win.setTimeout?.(() => {
              try {
                badge.textContent = prev;
              } catch (_) {}
            }, 1400);
          }
        });
      });
    }

    buildPaletteWheelSvg(wheelColors, isSelected = false, isDark = true) {
      const top = this.escapeHtml(wheelColors?.top || "#818cf8");
      const bl = this.escapeHtml(wheelColors?.bottomLeft || (isDark ? "#121215" : "#ffffff"));
      const br = this.escapeHtml(wheelColors?.bottomRight || "#6366f1");
      const ringStroke = isDark ? "rgba(255, 255, 255, 0.2)" : "rgba(0, 0, 0, 0.14)";
      const badgeFill = isDark ? "#f4f4f6" : "#ffffff";
      const checkStroke = "#18181b";
      const checkBadge = isSelected
        ? `<circle cx="24" cy="24" r="9.5" fill="${badgeFill}" stroke="rgba(0,0,0,0.08)" stroke-width="0.75" /><path d="M19.8 24.2 L22.6 27 L28.4 21.2" fill="none" stroke="${checkStroke}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" />`
        : "";
      return `
        <svg class="mozaika-theme-wheel-svg" viewBox="0 0 48 48" aria-hidden="true">
          <g transform="rotate(18 24 24)">
            <path d="M 1.5 24 A 22.5 22.5 0 0 1 46.5 24 Z" fill="${top}" />
            <path d="M 24 24 L 24 46.5 A 22.5 22.5 0 0 1 1.5 24 Z" fill="${bl}" />
            <path d="M 24 24 L 46.5 24 A 22.5 22.5 0 0 1 24 46.5 Z" fill="${br}" />
          </g>
          <circle cx="24" cy="24" r="22.5" fill="none" stroke="${ringStroke}" stroke-width="1" />
          ${checkBadge}
        </svg>
      `;
    }

    updateThemePreview(prefDoc, theme) {
      if (!prefDoc || !prefDoc.getElementById("mozaika-preview-window")) return;
      const tokens = this.getThemeTokens(prefDoc);
      const viewTheme = this._getThemeViewState(prefDoc, theme) || theme;
      const isDark = viewTheme ? Boolean(viewTheme.isDark) : Boolean(tokens.isDark);
      const isFx = viewTheme?.mode === "firefox";
      const variant = viewTheme?.variant || "tonalSpot";
      const scheme =
        (!isFx && viewTheme?.scheme) ||
        (!isFx && theme?.activeSchemes?.[variant]) ||
        (!isFx && theme?.activeSchemes?.tonalSpot) ||
        tokens.scheme ||
        tokens;

      const engine = theme?.getEngine?.();
      const oklab =
        engine && typeof engine.computeOklabActivePillTokens === "function"
          ? engine.computeOklabActivePillTokens(scheme, isDark)
          : {
              pillBg: scheme.primaryContainer || tokens.primaryContainer,
              pillFg: scheme.onPrimaryContainer || tokens.onPrimaryContainer,
            };

      const isBlurOn = !isFx && this.isBlurEnabled(viewTheme);
      const blurPct = Number(viewTheme?.blurIntensityPercent) || 60;
      const surfaceMix = Math.round(92 - blurPct * 0.32);

      let previewInfo;
      if (viewTheme && viewTheme !== theme) {
        const solidMatch = theme?.getSolidWallpaperById?.(viewTheme.wallpaperId);
        if (viewTheme.wallpaperId === "custom" && viewTheme.customWallpaperData) {
          const isSameAsActive =
            !theme.getActiveWorkspaceId ||
            viewTheme.workspaceId === theme.getActiveWorkspaceId();
          const renderableValue =
            isSameAsActive && typeof theme.getCustomWallpaperPreviewUrl === "function"
              ? theme.getCustomWallpaperPreviewUrl()
              : viewTheme.customWallpaperData;
          previewInfo = {
            type: "image",
            value: renderableValue || viewTheme.customWallpaperData,
            renderableValue,
            label: viewTheme.customWallpaperName || "Custom wallpaper",
          };
        } else if (solidMatch) {
          previewInfo = { type: "solid", value: solidMatch.color, label: solidMatch.name };
        } else {
          previewInfo = {
            type: "surface",
            value: scheme.surface || tokens.surface,
            label: "Theme surface",
          };
        }
      } else {
        previewInfo =
          typeof theme?.getActiveWallpaperPreview === "function"
            ? theme.getActiveWallpaperPreview()
            : { type: "surface", value: scheme.surface || tokens.surface, label: "Theme surface" };
      }
      const hasBackdrop =
        !isFx && (previewInfo.type === "image" || previewInfo.type === "solid");

      const backdropEl = prefDoc.getElementById("mozaika-preview-backdrop");
      const shellEl = prefDoc.getElementById("mozaika-preview-shell");
      const urlbarEl = prefDoc.getElementById("mozaika-preview-urlbar");
      const viewportEl = prefDoc.getElementById("mozaika-preview-viewport");
      const activeTabEl = prefDoc.getElementById("mozaika-preview-tab-active");
      const pageSearchEl = prefDoc.getElementById("mozaika-preview-page-search");
      const ctaEl = prefDoc.getElementById("mozaika-preview-cta");
      const chipEl = prefDoc.getElementById("mozaika-preview-chip");
      const winEl = prefDoc.getElementById("mozaika-preview-window");

      const surface = scheme.surface || tokens.surface;
      const surfaceContainer = scheme.surfaceContainer || tokens.surfaceContainer;
      const surfaceHigh = scheme.surfaceContainerHigh || tokens.surfaceContainerHigh;
      const surfaceHighest = scheme.surfaceContainerHighest || tokens.surfaceContainerHighest;
      const onSurface = scheme.onSurface || tokens.onSurface;
      const onSurfaceVariant = scheme.onSurfaceVariant || tokens.onSurfaceVariant;
      const outlineVariant = scheme.outlineVariant || tokens.outlineVariant;
      const primary = scheme.primary || tokens.primary;
      const onPrimary = scheme.onPrimary || tokens.onPrimary;
      const primaryContainer = scheme.primaryContainer || tokens.primaryContainer;
      const onPrimaryContainer = scheme.onPrimaryContainer || tokens.onPrimaryContainer;
      const secondaryContainer = scheme.secondaryContainer || tokens.secondaryContainer;
      const onSecondaryContainer = scheme.onSecondaryContainer || tokens.onSecondaryContainer;
      const tertiaryContainer = scheme.tertiaryContainer || tokens.tertiaryContainer;
      const onTertiaryContainer = scheme.onTertiaryContainer || tokens.onTertiaryContainer;

      if (winEl?.style) {
        winEl.style.backgroundColor = surface;
        winEl.style.borderColor = outlineVariant;
      }

      if (backdropEl?.style) {
        const previewImgUrl =
          previewInfo.renderableValue !== undefined
            ? previewInfo.renderableValue
            : previewInfo.value;
        if (previewInfo.type === "image" && previewImgUrl) {
          backdropEl.style.backgroundColor = surface;
          backdropEl.style.backgroundImage = `url("${previewImgUrl}")`;
        } else if (previewInfo.type === "solid" && previewInfo.value) {
          backdropEl.style.backgroundImage = "none";
          backdropEl.style.backgroundColor = previewInfo.value;
        } else {
          backdropEl.style.backgroundImage = "none";
          backdropEl.style.backgroundColor = surface;
        }
      }

      if (shellEl?.style) {
        if (isBlurOn && hasBackdrop) {
          shellEl.style.backgroundColor = `color-mix(in srgb, ${surfaceContainer} ${surfaceMix}%, transparent)`;
        } else {
          shellEl.style.backgroundColor = surfaceContainer;
        }
        shellEl.style.color = onSurface;
      }

      for (const id of ["mozaika-preview-nav-1", "mozaika-preview-nav-2", "mozaika-preview-nav-3", "mozaika-preview-win-1", "mozaika-preview-win-2", "mozaika-preview-win-3"]) {
        const dot = prefDoc.getElementById(id);
        if (dot?.style) dot.style.backgroundColor = onSurfaceVariant;
      }

      if (urlbarEl?.style) {
        urlbarEl.style.backgroundColor = surfaceHighest;
        urlbarEl.style.color = onSurfaceVariant;
      }

      // Bento Pinned Tiles
      const bento1 = prefDoc.getElementById("mozaika-preview-bento-1");
      const bentoDot1 = prefDoc.getElementById("mozaika-preview-bento-dot-1");
      if (bento1?.style) bento1.style.backgroundColor = secondaryContainer;
      if (bentoDot1?.style) bentoDot1.style.backgroundColor = onSecondaryContainer;
      for (const idx of [2, 3, 4]) {
        const tile = prefDoc.getElementById(`mozaika-preview-bento-${idx}`);
        const dot = prefDoc.getElementById(`mozaika-preview-bento-dot-${idx}`);
        if (tile?.style) tile.style.backgroundColor = surfaceHighest;
        if (dot?.style) dot.style.backgroundColor = onSurfaceVariant;
      }

      // Active & Idle Tabs
      if (activeTabEl?.style) {
        activeTabEl.style.backgroundColor = oklab.pillBg || primaryContainer;
        activeTabEl.style.color = oklab.pillFg || onPrimaryContainer;
      }
      for (const idx of [1, 2]) {
        const idle = prefDoc.getElementById(`mozaika-preview-tab-idle-${idx}`);
        const line = prefDoc.getElementById(`mozaika-preview-line-${idx}`);
        if (idle?.style) idle.style.color = onSurfaceVariant;
        if (line?.style) line.style.backgroundColor = onSurfaceVariant;
      }

      // Inner Content Viewport
      if (viewportEl?.style) {
        if (hasBackdrop) {
          viewportEl.style.backgroundColor = isBlurOn
            ? `color-mix(in srgb, ${surface} 24%, transparent)`
            : "transparent";
        } else {
          viewportEl.style.backgroundColor = surface;
        }
        viewportEl.style.border = `1px solid color-mix(in srgb, ${outlineVariant} 65%, transparent)`;
      }

      if (pageSearchEl?.style) {
        pageSearchEl.style.backgroundColor = surfaceHigh;
        pageSearchEl.style.color = onSurfaceVariant;
        pageSearchEl.style.border = `1px solid color-mix(in srgb, ${outlineVariant} 55%, transparent)`;
      }

      const appColors = [
        [primaryContainer, onPrimaryContainer],
        [secondaryContainer, onSecondaryContainer],
        [tertiaryContainer, onTertiaryContainer],
        [surfaceHigh, onSurfaceVariant],
      ];
      appColors.forEach(([bg, fg], i) => {
        const appTile = prefDoc.getElementById(`mozaika-preview-app-${i + 1}`);
        const glyph = prefDoc.getElementById(`mozaika-preview-glyph-${i + 1}`);
        if (appTile?.style) appTile.style.backgroundColor = bg;
        if (glyph?.style) glyph.style.backgroundColor = fg;
      });

      if (ctaEl?.style) {
        ctaEl.style.backgroundColor = primary;
        ctaEl.style.color = onPrimary;
      }
      if (chipEl?.style) {
        chipEl.style.backgroundColor = secondaryContainer;
        chipEl.style.color = onSecondaryContainer;
      }

      // Caption text
      const capLeft = prefDoc.getElementById("mozaika-preview-caption-left");
      const capRight = prefDoc.getElementById("mozaika-preview-caption-right");
      const selectedWsId = this.getSelectedThemeWorkspaceId(prefDoc);
      const wsList = Array.isArray(this.getSpatial()?.getWorkspaces?.())
        ? this.getSpatial().getWorkspaces()
        : [];
      const wsObj = wsList.find((w) => w && w.id === selectedWsId);
      const wsPrefix =
        selectedWsId && selectedWsId !== "ws-default" && wsObj?.name
          ? `${wsObj.name} · `
          : "";
      const currentSeed = String(
        viewTheme?.effectiveSeed || viewTheme?.seedHex || theme?.getEffectiveSeed?.() || "#818cf8"
      ).toLowerCase();
      const matchedPal = theme?.COLOR_PALETTES?.find?.((p) => p.seed.toLowerCase() === currentSeed);
      const modeLabel = isDark ? "Dark" : "Light";
      const palLabel = isFx
        ? "Firefox theme"
        : viewTheme?.source === "wallpaper"
          ? `${matchedPal?.name || previewInfo.label} · From wallpaper`
          : matchedPal?.name || `Custom ${currentSeed.toUpperCase()}`;
      if (capLeft) capLeft.textContent = `${wsPrefix}${modeLabel} · ${palLabel}`;
      if (capRight) {
        capRight.textContent = isFx
          ? "Native chrome"
          : isBlurOn
            ? `Translucent UI · ${blurPct}%`
            : "Solid UI";
      }
    }

    renderActivePaletteContainer(prefDoc) {
      if (!prefDoc) return;
      const theme = this.win.gMozaikaTheme || this.win.gMozaikaSpatial?.theme;
      const rootEl = this.win.document?.documentElement;
      const prefRoot = prefDoc.documentElement;
      const chromeComputed =
        typeof this.win.getComputedStyle === "function" && rootEl
          ? this.win.getComputedStyle(rootEl)
          : null;

      const prefTokens = this.getThemeTokens(prefDoc);
      const attrDark = prefRoot?.getAttribute?.("mozaika-theme-dark");
      const isPrefDark =
        attrDark === "true"
          ? true
          : attrDark === "false"
            ? false
            : Boolean(prefTokens ? prefTokens.isDark : theme?.isDark);
      const chromeDark = theme ? Boolean(theme.isDark) : isPrefDark;
      const mode = theme?.mode || "materialYou";
      const source = theme?.source || "wallpaper";
      const variant = theme?.variant || "tonalSpot";
      const seed = theme?.getEffectiveSeed?.() || "#818cf8";
      const wpName =
        theme?.SOLID_WALLPAPERS?.find((w) => w.id === theme?.wallpaperId)?.name ||
        theme?.WALLPAPERS?.find((w) => w.id === theme?.wallpaperId)?.name ||
        (theme?.wallpaperId === "custom" ? "Custom image" : theme?.wallpaperId || "Custom");
      const scheme =
        (mode !== "firefox" && theme?.activeSchemes?.[variant]) ||
        (mode !== "firefox" && theme?.activeSchemes?.tonalSpot) ||
        prefTokens.scheme ||
        theme?.generateFallbackSchemes?.(seed, chromeDark)?.variants?.[variant] ||
        {};

      const m3VarToCamel = [
        ["primary", "Main Accent (buttons, switches, sliders, active ring)"],
        ["onPrimary", "Text/Icon over Primary"],
        ["primaryContainer", "Tinted Primary Container (active tab, dock pills, drop card)"],
        ["onPrimaryContainer", "Text/Icon over Primary Container"],
        ["secondary", "Secondary Muted Accent (--mozaika-accent-secondary)"],
        ["onSecondary", "Text/Icon over Secondary"],
        ["secondaryContainer", "Darker Muted Accent Fill (Active Pinned App Tiles, Settings Hover)"],
        ["onSecondaryContainer", "Text/Icon over Secondary Container (Hover Text)"],
        ["tertiary", "Tertiary Hue-Shifted Accent (New Tab swatch 3)"],
        ["onTertiary", "Text/Icon over Tertiary"],
        ["tertiaryContainer", "Tertiary Gradient Accent Anchor (Ambient blur gradient)"],
        ["onTertiaryContainer", "Text/Icon over Tertiary Container"],
        ["surfaceContainerLowest", "Deepest Background Level (Peek body, recessed well)"],
        ["surface", "Main Canvas Surface (Single-tab bg, about:opentabs, Settings bg)"],
        ["surfaceDim", "Dimmest Canvas Surface (Light mode depth)"],
        ["surfaceContainerLow", "Low Container Surface (Sidebar LWT, Bird's-Eye cards)"],
        ["surfaceContainer", "Standard Shell & Card Container (Top bar, Sidebar, Segmented cards)"],
        ["surfaceContainerHigh", "Elevated Popup Container (Pins Drawer, Buttons resting, Customize popover)"],
        ["surfaceContainerHighest", "Highest Neutral Interactive Fill (URL bar field, inputs, switch tracks)"],
        ["surfaceBright", "Brightest Surface Level (Dark mode depth)"],
        ["surfaceVariant", "Distinct Neutral Surface Variant"],
        ["onSurface", "Primary Text & Icons (--mozaika-text-primary, --text-color)"],
        ["onSurfaceVariant", "Muted Secondary Text & Inactive Tabs (--text-color-deemphasized)"],
        ["outline", "Strong Divider / Hover Outline / Off Switch Border"],
        ["outlineVariant", "Hairline 1px Borders (Cards, Popovers, Split Frame)"],
        ["inverseSurface", "Inverted Snackbar / Toast Background"],
        ["inverseOnSurface", "Text on Inverse Surface"],
        ["inversePrimary", "Primary Accent on Inverse Surface"],
        ["shadow", "Drop Shadow Base"],
        ["scrim", "Modal Backdrop Base"],
      ];

      const syncedInPrefRoot = new Set(M3_TOKEN_SPECS.map(([camel]) => camel));

      // 1. Pipeline Summary Item
      const summaryEl = prefDoc.getElementById("mozaika-pref-palette-summary");
      if (summaryEl) {
        const blurInfo = this.isBlurEnabled(theme) ? `On (${theme?.blurIntensityPercent || 60}%)` : "Off";
        const seedSourceDesc = mode === "firefox"
          ? "Firefox Native / AMO Theme (Neutral M3 Settings Fallback)"
          : source === "wallpaper"
            ? `Wallpaper "${wpName}" -> Seed ${seed.toUpperCase()}`
            : `Manual Seed -> ${seed.toUpperCase()}`;
        this.setHTML(
          prefDoc,
          summaryEl,
          `
          <div class="mozaika-pref-item-center">
            <div class="mozaika-pref-item-title">Active Color Pipeline Summary</div>
            <div class="mozaika-pref-item-subtitle">Click any swatch below to copy its exact CSS code name. All 30 Material You M3 tokens and Settings UI/hover tokens are synchronized into about:preferences with zero Firefox Acorn pink fallbacks.</div>
            <div class="mozaika-palette-summary-pills">
              <span class="mozaika-palette-source-badge">Mode: ${this.escapeHtml(mode)}</span>
              <span class="mozaika-palette-source-badge">Appearance Pref: ${this.escapeHtml(theme?.appearanceMode || "system")} (${chromeDark ? "Dark" : "Light"} Chrome / ${isPrefDark ? "Dark" : "Light"} Settings)</span>
              <span class="mozaika-palette-source-badge">Variant: ${this.escapeHtml(variant)}</span>
              <span class="mozaika-palette-source-badge">Seed: ${this.escapeHtml(seedSourceDesc)}</span>
              <span class="mozaika-palette-source-badge">Android 17 Blur: ${this.escapeHtml(blurInfo)}</span>
            </div>
          </div>
        `
        );
      }

      // 2. Settings Page UI & Hover Colors Currently Live in about:preferences
      const uiLiveEl = prefDoc.getElementById("mozaika-pref-palette-ui-live");
      if (uiLiveEl) {
        const uiItems = [
          {
            label: "Segmented Card Hover & Button Hover",
            codeName: "--button-background-color-hover",
            cssExpr: "var(--button-background-color-hover)",
            fallbackHex: prefTokens.secondaryContainer,
            backdrop: "var(--background-color-box, transparent)",
            obtainedFrom: `Mozaika M3 secondaryContainer (${variant}, ${seed.toUpperCase()}, ${isPrefDark ? "dark" : "light"})`,
            usedIn: ".mozaika-pref-segmented-item.clickable:hover, #mainPrefPane button:hover, .mozaika-pref-select:hover",
            badge: "Synced M3 Secondary Container",
          },
          {
            label: "Left Sidebar Category Hover Fill & Text",
            codeName: "--page-nav-button-background-color-hover",
            cssExpr: "var(--page-nav-button-background-color-hover)",
            fallbackHex: prefTokens.secondaryContainer,
            backdrop: "var(--background-color-canvas, transparent)",
            obtainedFrom: "MozaikaPreferences.js (:root -> --md-sys-color-secondary-container + --md-sys-color-on-secondary-container text)",
            usedIn: "#categories moz-page-nav-button:hover",
            badge: "Synced M3 (No White Text)",
          },
          {
            label: "Segmented Card Resting Background",
            codeName: "--background-color-box",
            cssExpr: "var(--background-color-box)",
            fallbackHex: prefTokens.surfaceContainer,
            obtainedFrom: `Mozaika M3 surfaceContainer (${variant}, ${isPrefDark ? "dark" : "light"})`,
            usedIn: ".mozaika-pref-segmented-item, .mozaika-pref-hub-card resting",
            badge: "Synced M3 Surface Container",
          },
          {
            label: "Settings Page Background Canvas",
            codeName: "--background-color-canvas",
            cssExpr: "var(--background-color-canvas)",
            fallbackHex: prefTokens.surface,
            obtainedFrom: `Mozaika M3 surface (${variant}, ${isPrefDark ? "dark" : "light"})`,
            usedIn: "body, #mainPrefPane, 2px cutout gaps between rectangles",
            badge: "Synced M3 Surface",
          },
          {
            label: "Button & Segmented Item Pressed",
            codeName: "--button-background-color-active",
            cssExpr: "var(--button-background-color-active)",
            fallbackHex: prefTokens.primaryContainer,
            backdrop: "var(--background-color-box, transparent)",
            obtainedFrom: "MozaikaPreferences.js (:root -> --md-sys-color-primary-container)",
            usedIn: ".mozaika-pref-segmented-item:active, button:active",
            badge: "Synced M3 Primary Container",
          },
          {
            label: "Selected Sidebar Category & Switches",
            codeName: "--md-sys-color-primary",
            cssExpr: "var(--md-sys-color-primary)",
            fallbackHex: prefTokens.primary,
            obtainedFrom: `MozaikaPreferences.js -> MaterialYouEngine (${variant}, ${seed.toUpperCase()})`,
            usedIn: "#category-mozaika[selected], switches, sliders, links",
            badge: "Synced M3 Primary",
          },
          {
            label: "Settings Main & Category Hover Text",
            codeName: "--text-color",
            cssExpr: "var(--text-color)",
            fallbackHex: prefTokens.onSurface,
            obtainedFrom: `Mozaika M3 onSurface + onSecondaryContainer (${isPrefDark ? "dark" : "light"})`,
            usedIn: "Titles, sidebar category labels, dropdowns",
            badge: "Synced M3 Text",
          },
          {
            label: "Settings Secondary & Header Text",
            codeName: "--text-color-deemphasized",
            cssExpr: "var(--text-color-deemphasized)",
            fallbackHex: prefTokens.onSurfaceVariant,
            obtainedFrom: `Mozaika M3 onSurfaceVariant (${isPrefDark ? "dark" : "light"})`,
            usedIn: ".mozaika-pref-section-title, .mozaika-pref-item-subtitle",
            badge: "Synced M3 Text Variant",
          },
        ];
        this.setHTML(
          prefDoc,
          uiLiveEl,
          `
          <div class="mozaika-pref-item-center">
            <div class="mozaika-pref-item-title">Settings Page &amp; Hover Colors Currently Active</div>
            <div class="mozaika-pref-item-subtitle">Exact colors currently rendered by this Settings page and where each one came from.</div>
          </div>
          <div class="mozaika-palette-token-grid">${this.renderSwatchGridHTML(prefDoc, uiItems, isPrefDark)}</div>
        `
        );
        this.bindPaletteCardCopyHandlers(prefDoc, uiLiveEl);
      }

      // 3. Full 30 M3 Palette Colors from MaterialYouEngine
      const m3AllEl = prefDoc.getElementById("mozaika-pref-palette-m3-all");
      if (m3AllEl) {
        const getSchemeHex = (camel) => {
          if (scheme && scheme[camel]) return scheme[camel];
          const kebab = camel.replace(/([a-z0-9]|(?=[A-Z]))([A-Z])/g, "$1-$2").toLowerCase();
          return chromeComputed?.getPropertyValue?.(`--md-sys-color-${kebab}`)?.trim() || "";
        };

        const groups = [
          {
            title: "Surface Tones (Darker / Lighter Neutrals — Zero Pink)",
            keys: [
              "surfaceContainerLowest",
              "surface",
              "surfaceDim",
              "surfaceContainerLow",
              "surfaceContainer",
              "surfaceContainerHigh",
              "surfaceContainerHighest",
              "surfaceBright",
              "surfaceVariant",
            ],
          },
          {
            title: "Secondary Accents (Muted / Darker Complementary Tones)",
            keys: ["secondary", "onSecondary", "secondaryContainer", "onSecondaryContainer"],
          },
          {
            title: "Primary Accents",
            keys: ["primary", "onPrimary", "primaryContainer", "onPrimaryContainer"],
          },
          {
            title: "Tertiary Accents (Hue-Shifted Accent)",
            keys: ["tertiary", "onTertiary", "tertiaryContainer", "onTertiaryContainer"],
          },
          {
            title: "Foreground Text, Outlines & Inverse",
            keys: [
              "onSurface",
              "onSurfaceVariant",
              "outline",
              "outlineVariant",
              "inverseSurface",
              "inverseOnSurface",
              "inversePrimary",
              "shadow",
              "scrim",
            ],
          },
        ];

        const descMap = new Map(m3VarToCamel);
        const groupsHTML = groups
          .map((grp) => {
            const items = grp.keys.map((camel) => {
              const kebab = camel.replace(/([a-z0-9]|(?=[A-Z]))([A-Z])/g, "$1-$2").toLowerCase();
              const cssVarName = `--md-sys-color-${kebab}`;
              const colorVal = getSchemeHex(camel) || "#000000";
              const isSynced = syncedInPrefRoot.has(camel);
              return {
                label: camel,
                codeName: cssVarName,
                cssExpr: colorVal,
                fallbackHex: colorVal,
                obtainedFrom: mode === "firefox"
                  ? "MaterialYouEngine fallback (Firefox Native active)"
                  : `MaterialYouEngine.sys.mjs (${variant}, seed ${seed.toUpperCase()}, ${chromeDark ? "dark" : "light"})`,
                usedIn: descMap.get(camel) || "",
                badge: isSynced ? "Chrome + Settings :root" : "Chrome :root only",
              };
            });
            return `
              <div class="mozaika-palette-group-label">${this.escapeHtml(grp.title)}</div>
              <div class="mozaika-palette-token-grid">${this.renderSwatchGridHTML(prefDoc, items, chromeDark)}</div>
            `;
          })
          .join("");

        this.setHTML(
          prefDoc,
          m3AllEl,
          `
          <div class="mozaika-pref-item-center">
            <div class="mozaika-pref-item-title">All 30 Material You Colors Generated by Mozaika (${this.escapeHtml(variant)}, ${chromeDark ? "Dark" : "Light"} Chrome)</div>
            <div class="mozaika-pref-item-subtitle">Every token name below can be assigned directly to Settings buttons, segmented rectangles, or sidebar hover. Click any swatch to copy its code name.</div>
          </div>
          ${groupsHTML}
        `
        );
        this.bindPaletteCardCopyHandlers(prefDoc, m3AllEl);
      }

      // 4. Semantic Mixes, Pinned Dock, Split View, LWT & Blur Tokens
      const mixesEl = prefDoc.getElementById("mozaika-pref-palette-mixes");
      if (mixesEl) {
        const surf = scheme.surface || "#131318";
        const sCont = scheme.surfaceContainer || "#1f1f25";
        const sHigh = scheme.surfaceContainerHigh || "#29292f";
        const sHighest = scheme.surfaceContainerHighest || "#34343a";
        const prim = scheme.primary || "#818cf8";
        const secCont = scheme.secondaryContainer || "#444559";
        const onSurf = scheme.onSurface || "#e4e1e9";

        const mixItems = [
          {
            label: "Normal Tab Hover & Ghost Hover",
            codeName: "--mozaika-hover-bg",
            cssExpr: `color-mix(in srgb, ${onSurf} 8%, transparent)`,
            fallbackHex: this.mixSrgbHex(onSurf, 1, null, 0.08),
            backdrop: sCont,
            obtainedFrom: "mozaika.css:50 & toFirefoxLwtPayload().button_background_hover",
            usedIn: "Vertical/Horizontal tabs hover, toolbar ghost buttons",
            badge: "Mozaika Alias",
          },
          {
            label: "Pinned Tile Resting (68%)",
            codeName: "Pinned Tile Resting",
            cssExpr: `color-mix(in srgb, ${sHighest} 68%, transparent)`,
            fallbackHex: this.mixSrgbHex(sHighest, 1, null, 0.68),
            backdrop: sCont,
            obtainedFrom: "mozaika.css:3667 (--md-sys-color-surface-container-highest 68%)",
            usedIn: "Essential Bento Dock resting tiles",
            badge: "mozaika.css",
          },
          {
            label: "Pinned Tile Hover",
            codeName: "Pinned Tile Hover",
            cssExpr: `color-mix(in srgb, ${onSurf} 13%, ${sHighest})`,
            fallbackHex: this.mixSrgbHex(onSurf, 0.13, sHighest),
            obtainedFrom: "mozaika.css:3696 (13% onSurface + surfaceContainerHighest)",
            usedIn: "Essential Bento Dock hovered tiles",
            badge: "mozaika.css",
          },
          {
            label: "Pinned Tile Active",
            codeName: "--md-sys-color-secondary-container",
            cssExpr: secCont,
            fallbackHex: secCont,
            obtainedFrom: "mozaika.css:3746 & MaterialYouEngine (secondaryContainer)",
            usedIn: "Active/Focused Pinned Essential App tiles",
            badge: "Chrome :root",
          },
          {
            label: "Split Tab Resting Segment",
            codeName: "Split Tab Resting",
            cssExpr: `color-mix(in srgb, ${prim} 8%, ${sHigh})`,
            fallbackHex: this.mixSrgbHex(prim, 0.08, sHigh),
            obtainedFrom: "mozaika.css:279 (8% primary + surfaceContainerHigh)",
            usedIn: "Tabs inside tab-split-view-wrapper",
            badge: "mozaika.css",
          },
          {
            label: "Split Tab Hover Segment",
            codeName: "Split Tab Hover",
            cssExpr: `color-mix(in srgb, ${prim} 15%, ${sHighest})`,
            fallbackHex: this.mixSrgbHex(prim, 0.15, sHighest),
            obtainedFrom: "mozaika.css:289 (15% primary + surfaceContainerHighest)",
            usedIn: "Hovered tabs inside split view",
            badge: "mozaika.css",
          },
          {
            label: "Android 17 Blur Shell Tint",
            codeName: "--mozaika-blur-tint-base",
            cssExpr: `color-mix(in srgb, ${sCont} 86%, ${prim} 14%)`,
            fallbackHex: this.mixSrgbHex(sCont, 0.86, prim),
            obtainedFrom: "mozaika.css:4726 & SpatialTableManager blur engine",
            usedIn: "#mozaika-window-blur-layer & Split View glass",
            badge: `Blur ${this.isBlurEnabled(theme) ? "On" : "Off"}`,
          },
          {
            label: "Firefox LWT Toolbar & Frame Fill",
            codeName: "--toolbar-bgcolor",
            cssExpr: sCont,
            fallbackHex: sCont,
            obtainedFrom: "MaterialYouEngine.toFirefoxLwtPayload().toolbarColor",
            usedIn: "Top bar, Sidebar container, Split View SVG frame",
            badge: "LWT Payload",
          },
        ];

        this.setHTML(
          prefDoc,
          mixesEl,
          `
          <div class="mozaika-pref-item-center">
            <div class="mozaika-pref-item-title">Mozaika UI Mixes, Pinned Dock, Split View &amp; Blur Tokens</div>
            <div class="mozaika-pref-item-subtitle">Composite color-mix() recipes and LWT bindings used across Mozaika chrome features.</div>
          </div>
          <div class="mozaika-palette-token-grid">${this.renderSwatchGridHTML(prefDoc, mixItems, chromeDark)}</div>
        `
        );
        this.bindPaletteCardCopyHandlers(prefDoc, mixesEl);
      }
    }

    updateFarblingTestBox(prefDoc, origin = "https://example.com") {
      if (!prefDoc) return;
      const elOrigin = prefDoc.getElementById("mozaika-farbling-test-origin");
      const elSeed = prefDoc.getElementById("mozaika-farbling-test-seed");
      const elCanvas = prefDoc.getElementById("mozaika-farbling-test-canvas");
      const elAudio = prefDoc.getElementById("mozaika-farbling-test-audio");
      const elBadge = prefDoc.getElementById("mozaika-farbling-status-badge");

      const modeEl = prefDoc.getElementById("mozaika-pref-farbling-mode");
      const isOff = modeEl?.value === "disabled";

      if (elOrigin) elOrigin.textContent = origin;

      // Deterministic PRNG simulation
      let h = 0x811c9dc5;
      const key = `mozaika_session::${origin}`;
      for (let i = 0; i < key.length; i++) {
        h ^= key.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
      }
      h = h >>> 0;

      if (elSeed) elSeed.textContent = isOff ? "0x00000000 (No Seed)" : `0x${h.toString(16).toUpperCase()}`;
      if (elCanvas) {
        const canvasHash = isOff ? "e3b0c442 (Static)" : ((h ^ 0xa89f72b1) >>> 0).toString(16);
        elCanvas.textContent = canvasHash;
      }
      if (elAudio) {
        const audioHash = isOff ? "d41d8cd9 (Static)" : ((h ^ 0x3e721a9c) >>> 0).toString(16);
        elAudio.textContent = audioHash;
      }
      if (elBadge) {
        const isDark = prefDoc.documentElement?.getAttribute?.("mozaika-theme-dark") !== "false";
        if (isOff) {
          elBadge.textContent = "✕ Disabled";
          elBadge.style.background = isDark ? "rgba(239, 68, 68, 0.2)" : "rgba(220, 38, 38, 0.12)";
          elBadge.style.color = isDark ? "#f87171" : "#b91c1c";
          elBadge.style.borderColor = isDark ? "rgba(239, 68, 68, 0.35)" : "rgba(220, 38, 38, 0.28)";
        } else {
          elBadge.textContent = "✓ Protected";
          elBadge.style.background = isDark ? "rgba(16, 185, 129, 0.2)" : "rgba(5, 150, 105, 0.12)";
          elBadge.style.color = isDark ? "#34d399" : "#047857";
          elBadge.style.borderColor = isDark ? "rgba(16, 185, 129, 0.35)" : "rgba(5, 150, 105, 0.28)";
        }
      }
    }

    activateMozaikaPane(prefDoc, prefWin) {
      if (!prefDoc) return;

      const categories = prefDoc.getElementById("categories");
      const catItem = prefDoc.getElementById("category-mozaika");
      const mozPane = prefDoc.getElementById("mozaika-preferences-pane");

      if (prefWin && typeof prefWin.gotoPref === "function") {
        this._mozaikaInActivate = true;
        try {
          prefWin.gotoPref("paneMozaika");
        } catch (_) {
        } finally {
          this._mozaikaInActivate = false;
        }
      }

      // Mark mozaika-active-pane on root to cleanly hide native sections via CSS
      prefDoc.documentElement?.setAttribute?.("mozaika-active-pane", "paneMozaika");

      const generalSec = prefDoc.getElementById("generalCategory");
      if (generalSec) {
        generalSec.hidden = true;
        generalSec.setAttribute?.("hidden", "true");
      }

      if (mozPane) {
        mozPane.hidden = false;
        mozPane.removeAttribute("hidden");
      }

      if (categories && catItem) {
        for (const c of categories.children || []) {
          if (c === catItem) {
            c.setAttribute?.("selected", "true");
            c.selected = true;
          } else {
            c.removeAttribute?.("selected");
            c.selected = false;
          }
        }
        try {
          categories.selectedItem = catItem;
        } catch (_) {}
        try {
          categories.currentView = "paneMozaika";
        } catch (_) {}
      }

      this.syncPaneControls(prefDoc);
      this.rebrandPreferencesDocument(prefDoc);

      if (this._pendingScrollSectionId) {
        const targetId = this._pendingScrollSectionId;
        this._pendingScrollSectionId = null;
        const subpage = this.getSubpageForSection(targetId);
        this.setSubpage(prefDoc, subpage, targetId);
      } else {
        this.setSubpage(prefDoc, this.activeSubpage || "overview");
      }
      this.updateUniversalBackButton(prefDoc);
    }
  }

  win.gMozaikaPreferences = new MozaikaPreferencesManager(win);
})();
