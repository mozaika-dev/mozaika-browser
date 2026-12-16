/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * MozaikaSetupWizard.sys.mjs
 *
 * Dedicated Full-Screen Multi-Step First-Run Setup Experience for Mozaika Browser.
 * - Matches Mozaika Settings (`about:preferences#mozaika`) 1:1: connected Material You
 *   Bento containers (24px outer / 4px inner corners, 2px gaps), Android 3-segment color
 *   wheels, quiet tonal segmented pills, zero neon borders/glows, and centered short bold copy.
 * - Opens automatically after fresh installation when `!mozaika.setup.completed && !mozaika.welcome.shown`.
 */

const SETUP_STEPS = [
  { id: "welcome", label: "Welcome" },
  { id: "theme", label: "Theme" },
  { id: "layout", label: "Layout" },
  { id: "features", label: "Features" },
  { id: "done", label: "Ready" },
];

// Curated Material You 3-segment color wheels (matching Settings Theme & Style)
const ACCENT_PRESETS = [
  { id: "cobalt", name: "Cobalt", seed: "#5b8def", top: "#adc6ff", left: "#2b4678", right: "#3f5a91" },
  { id: "indigo", name: "Indigo", seed: "#6366f1", top: "#c0c1ff", left: "#373a82", right: "#4e4f99" },
  { id: "sage", name: "Sage", seed: "#10b981", top: "#82dbb2", left: "#1c523b", right: "#2d6b51" },
  { id: "teal", name: "Teal", seed: "#14b8a6", top: "#7bd8cc", left: "#174f49", right: "#286962" },
  { id: "lavender", name: "Lavender", seed: "#a855f7", top: "#dcb8ff", left: "#552f7a", right: "#6e4694" },
  { id: "rose", name: "Rose", seed: "#f43f5e", top: "#ffb2bc", left: "#7a293a", right: "#943e50" },
  { id: "amber", name: "Amber", seed: "#f59e0b", top: "#f7c26b", left: "#694816", right: "#845d24" },
  { id: "graphite", name: "Graphite", seed: "#18181b", top: "#c7c6cc", left: "#34343a", right: "#4a4a52" },
];

const BACKDROP_PRESETS = [
  { id: "solid-slate", name: "Slate", color: "#1e293b", light: false },
  { id: "solid-charcoal", name: "Charcoal", color: "#18181b", light: false },
  { id: "solid-navy", name: "Midnight", color: "#172554", light: false },
  { id: "solid-forest", name: "Deep Pine", color: "#14332a", light: false },
  { id: "solid-plum", name: "Muted Plum", color: "#2e1f3d", light: false },
  { id: "solid-mist", name: "Soft Mist", color: "#e4e4e7", light: true },
];

const THEME_VARIANTS = [
  { id: "tonalSpot", label: "Tonal" },
  { id: "vibrant", label: "Vibrant" },
  { id: "expressive", label: "Expressive" },
  { id: "neutral", label: "Neutral" },
  { id: "lighter", label: "Lighter" },
];

const LAYOUT_POSITIONS = [
  { id: "left", label: "Left" },
  { id: "right", label: "Right" },
  { id: "top", label: "Top" },
  { id: "bottom", label: "Bottom" },
];

const LAYOUT_MODES = [
  { id: "expanded", label: "Expanded" },
  { id: "rail", label: "Icon Rail" },
  { id: "hidden", label: "Auto-Hide" },
];

const FEATURE_ITEMS = [
  {
    id: "spaces",
    title: "Spaces",
    desc: "Separate work & personal tabs",
    pref: "mozaika.workspaces.enabled",
    type: "bool",
    defaultVal: true,
  },
  {
    id: "glance",
    title: "Glance",
    desc: "Alt+Click links to peek",
    pref: "mozaika.peek.enabled",
    type: "bool",
    defaultVal: true,
  },
  {
    id: "home",
    title: "Mozaika Home",
    desc: "Clean new tab dashboard",
    pref: "mozaika.home.enabled",
    type: "bool",
    defaultVal: true,
  },
  {
    id: "privacy",
    title: "Farbling Shield",
    desc: "Block browser fingerprinting",
    pref: "mozaika.farbling.mode",
    type: "farbling",
    defaultVal: true,
  },
];

const CHECK_SVG =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 8.4 6.5 11.6 13 4.8"/></svg>';

const ARROW_RIGHT_SVG =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" y1="8" x2="12.5" y2="8"/><path d="M8.5 4 12.8 8 8.5 12"/></svg>';

const ARROW_LEFT_SVG =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="13" y1="8" x2="3.5" y2="8"/><path d="M7.5 4 3.2 8 7.5 12"/></svg>';

const SPLIT_ICON_SVG =
  '<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="3.5" width="15" height="13" rx="3"/><line x1="10" y1="3.5" x2="10" y2="16.5"/></svg>';

const SPACES_ICON_SVG =
  '<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="3.5" width="6.2" height="13" rx="2"/><rect x="11.3" y="3.5" width="6.2" height="5.6" rx="2"/><rect x="11.3" y="11.1" width="6.2" height="5.4" rx="2"/></svg>';

const SHIELD_ICON_SVG =
  '<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 2.5 16.5 5v4.6c0 4.2-2.7 7.1-6.5 8.2-3.8-1.1-6.5-4-6.5-8.2V5L10 2.5Z"/><path d="M7.2 10.2 9.2 12.1 13 8.2"/></svg>';

export class MozaikaSetupWizard {
  constructor(targetWin) {
    this.win = targetWin;
    this.doc = targetWin.document;
    this._isOpen = false;
    this._stepIndex = 0;
    this._boundKeyDown = this._onKeyDown.bind(this);
    this._boundSizeModeChange = this._syncWindowMaxButton.bind(this);
  }

  get isOpen() {
    return this._isOpen;
  }

  get currentStepId() {
    return SETUP_STEPS[this._stepIndex]?.id || "welcome";
  }

  getServices() {
    return this.win.Services || (typeof Services !== "undefined" ? Services : null);
  }

  getSpatial() {
    return this.win.gMozaikaSpatial || null;
  }

  getTheme() {
    return this.win.gMozaikaTheme || this.win.gMozaikaSpatial?.theme || null;
  }

  getPrefBool(name, fallback = false) {
    try {
      const svc = this.getServices();
      if (svc?.prefs?.getPrefType(name) === svc.prefs.PREF_BOOL) {
        return svc.prefs.getBoolPref(name);
      }
    } catch (_) {}
    return fallback;
  }

  setPrefBool(name, val) {
    try {
      this.getServices()?.prefs?.setBoolPref(name, Boolean(val));
    } catch (_) {}
  }

  getPrefString(name, fallback = "") {
    try {
      const svc = this.getServices();
      if (svc?.prefs?.getPrefType(name) === svc.prefs.PREF_STRING) {
        const v = svc.prefs.getStringPref(name);
        if (v !== undefined && v !== null && v !== "") return v;
      }
    } catch (_) {}
    return fallback;
  }

  setPrefString(name, val) {
    try {
      this.getServices()?.prefs?.setStringPref(name, String(val));
    } catch (_) {}
  }

  escapeHTML(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  createHTML(tag) {
    if (typeof this.doc.createElementNS === "function") {
      return this.doc.createElementNS("http://www.w3.org/1999/xhtml", tag);
    }
    return this.doc.createElement(tag);
  }

  setHTML(el, html) {
    if (!el) return;
    if (this.win.MozaikaDOM?.setHTML) {
      this.win.MozaikaDOM.setHTML(el, html);
      return;
    }
    if (this.getSpatial()?.setHTML) {
      this.getSpatial().setHTML(el, html);
      return;
    }
    el.innerHTML = html;
  }

  shouldOpenOnFirstRun() {
    if (this.getPrefBool("mozaika.setup.completed", false)) return false;
    if (this.getPrefBool("mozaika.welcome.shown", false)) return false;
    return true;
  }

  maybeOpenFirstRun() {
    if (!this.shouldOpenOnFirstRun()) return false;
    this.open({ startStep: 0 });
    return true;
  }

  destroy() {
    try {
      this.win.removeEventListener("keydown", this._boundKeyDown, true);
      this.win.removeEventListener("sizemodechange", this._boundSizeModeChange);
    } catch (_) {}
    this.doc.getElementById?.("mozaika-setup-overlay")?.remove?.();
    this._isOpen = false;
  }

  _syncWindowMaxButton() {
    const maxBtn = this.doc.getElementById?.("mozaika-setup-win-max");
    if (!maxBtn) return;
    const isMax = this.win.windowState === this.win.STATE_MAXIMIZED;
    maxBtn.setAttribute("aria-label", isMax ? "Restore" : "Maximize");
    maxBtn.title = isMax ? "Restore" : "Maximize";
    this.setHTML(
      maxBtn,
      isMax
        ? '<svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><rect x="2" y="3.5" width="6.5" height="6.5" rx="0.6"/><path d="M3.8 3.5V2.2c0-.33.27-.6.6-.6h5.4c.33 0 .6.27.6.6v5.4c0 .33-.27.6-.6.6H8.5"/></svg>'
        : '<svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><rect x="1.8" y="1.8" width="8.4" height="8.4" rx="0.8"/></svg>'
    );
  }

  _getBrandLogoUri() {
    const iconMode = String(this.getPrefString("mozaika.theme.iconMode", "auto")).trim().toLowerCase();
    const isDark = this.doc.documentElement?.getAttribute?.("mozaika-theme-dark") !== "false";
    const variant = iconMode === "dark" ? "dark" : iconMode === "light" ? "light" : (isDark ? "dark" : "light");
    return `resource://mozaika/branding/mozaika-${variant}-128.png`;
  }

  _getCurrentPosition() {
    const vertical = this.getPrefBool("sidebar.verticalTabs", true);
    if (vertical) {
      return this.getPrefBool("sidebar.position_start", true) ? "left" : "right";
    }
    return this.getPrefString("mozaika.tabbar.position", "top") === "bottom" ? "bottom" : "top";
  }

  _getCurrentDisplayMode() {
    const vertical = this.getPrefBool("sidebar.verticalTabs", true);
    if (vertical) {
      if (this.getPrefBool("mozaika.compact.sidebar", false)) return "hidden";
      if (this.getPrefBool("mozaika.sidebar.collapsedRail", false)) return "rail";
      return "expanded";
    }
    if (this.getPrefBool("mozaika.tabbar.horizontalAutoHide", false)) return "hidden";
    if (this.getPrefString("mozaika.tabbar.horizontalMode", "expanded") === "rail") return "rail";
    return "expanded";
  }

  _getFeatureEnabled(feat) {
    if (feat.type === "farbling") {
      return this.getPrefString(feat.pref, "balanced") !== "off";
    }
    return this.getPrefBool(feat.pref, feat.defaultVal);
  }

  _applyThemeAppearance(mode) {
    const theme = this.getTheme();
    if (theme?.setAppearanceMode) {
      theme.setAppearanceMode(mode);
    } else {
      this.setPrefString("mozaika.theme.appearance", mode);
    }
  }

  _applyThemeAccent(seedHex) {
    const theme = this.getTheme();
    if (theme?.setSeedColor) {
      theme.setSeedColor(seedHex);
    } else {
      this.setPrefString("mozaika.theme.source", "color");
      this.setPrefString("mozaika.theme.seedHex", seedHex);
    }
  }

  _applyThemeVariant(variantId) {
    const theme = this.getTheme();
    if (theme?.setVariant) {
      theme.setVariant(variantId);
    } else {
      this.setPrefString("mozaika.theme.variant", variantId);
    }
  }

  _applyThemeBackdrop(wallpaperId) {
    const theme = this.getTheme();
    if (theme?.setWallpaper) {
      theme.setWallpaper(wallpaperId, { keepSource: true });
    } else {
      this.setPrefString("mozaika.theme.wallpaperId", wallpaperId);
    }
  }

  _applyBlurEnabled(enabled) {
    const theme = this.getTheme();
    if (theme?.setBlurEnabled) {
      theme.setBlurEnabled(Boolean(enabled));
    } else {
      this.setPrefBool("mozaika.theme.blur", Boolean(enabled));
    }
  }

  _applyLayoutPosition(pos) {
    const spatial = this.getSpatial();
    if (spatial?.setDockPosition) {
      spatial.setDockPosition(pos);
      return;
    }
    if (pos === "left" || pos === "right") {
      this.setPrefBool("sidebar.position_start", pos === "left");
      this.setPrefBool("sidebar.verticalTabs", true);
    } else {
      this.setPrefString("mozaika.tabbar.position", pos);
      this.setPrefBool("sidebar.verticalTabs", false);
    }
  }

  _applyLayoutMode(mode) {
    const spatial = this.getSpatial();
    const pos = this._getCurrentPosition();
    if (pos === "left" || pos === "right") {
      if (spatial?.setDockDisplayMode) {
        spatial.setDockDisplayMode(mode);
      } else {
        this.setPrefBool("mozaika.compact.sidebar", mode === "hidden");
        this.setPrefBool("mozaika.sidebar.collapsedRail", mode === "rail");
      }
      return;
    }
    if (spatial?.setHorizontalTabbarMode) {
      spatial.setHorizontalTabbarMode(mode === "rail" ? "rail" : "expanded", { silent: true });
    } else {
      this.setPrefString("mozaika.tabbar.horizontalMode", mode === "rail" ? "rail" : "expanded");
    }
    if (spatial?.setHorizontalTabbarAutoHide) {
      spatial.setHorizontalTabbarAutoHide(mode === "hidden");
    } else {
      this.setPrefBool("mozaika.tabbar.horizontalAutoHide", mode === "hidden");
    }
  }

  _applyFeatureToggle(feat, enabled) {
    if (feat.type === "farbling") {
      this.setPrefString(feat.pref, enabled ? "balanced" : "off");
      return;
    }
    this.setPrefBool(feat.pref, Boolean(enabled));
    if (feat.id === "spaces") {
      this.getSpatial()?.syncWorkspacesUI?.();
    }
  }

  _buildColorWheelSVG(preset, active) {
    const check = active
      ? `<circle cx="20" cy="20" r="8.5" fill="var(--md-sys-color-surface, #131318)"/><path d="M16.5 20.2l2.3 2.3 4.8-4.9" fill="none" stroke="var(--md-sys-color-on-surface, #e4e1e9)" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>`
      : "";
    return `
      <svg class="mozaika-setup-wheel-svg" viewBox="0 0 40 40" width="38" height="38" aria-hidden="true">
        <path d="M20,2 A18,18 0 0,1 38,20 L2,20 A18,18 0 0,1 20,2 Z" fill="${preset.top}"/>
        <path d="M2,20 L20,20 L20,38 A18,18 0 0,1 2,20 Z" fill="${preset.left}"/>
        <path d="M20,20 L38,20 A18,18 0 0,1 20,38 Z" fill="${preset.right}"/>
        ${check}
      </svg>
    `;
  }

  ensureDOM() {
    let overlay = this.doc.getElementById("mozaika-setup-overlay");
    if (overlay) return overlay;

    const host = this.doc.getElementById("main-window") || this.doc.documentElement;
    overlay = this.createHTML("div");
    overlay.id = "mozaika-setup-overlay";
    overlay.setAttribute("data-open", "false");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Mozaika Setup");

    this.setHTML(
      overlay,
      `
      <div class="mozaika-setup-windowbar" id="mozaika-setup-windowbar">
        <div class="mozaika-setup-window-drag" aria-hidden="true"></div>
        <div class="mozaika-setup-window-controls" role="group" aria-label="Window controls">
          <button type="button" class="mozaika-setup-win-btn" id="mozaika-setup-win-min" title="Minimize" aria-label="Minimize">
            <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><line x1="1.5" y1="6" x2="10.5" y2="6"/></svg>
          </button>
          <button type="button" class="mozaika-setup-win-btn" id="mozaika-setup-win-max" title="Maximize" aria-label="Maximize">
            <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><rect x="1.8" y="1.8" width="8.4" height="8.4" rx="0.8"/></svg>
          </button>
          <button type="button" class="mozaika-setup-win-btn mozaika-setup-win-close" id="mozaika-setup-win-close" title="Close" aria-label="Close">
            <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true"><path d="M2.2 2.2 9.8 9.8M9.8 2.2 2.2 9.8"/></svg>
          </button>
        </div>
      </div>
      <div class="mozaika-setup-frame">
        <header class="mozaika-setup-header">
          <div class="mozaika-setup-brand">
            <img class="mozaika-setup-brand-logo" id="mozaika-setup-brand-logo" alt="" />
            <span class="mozaika-setup-brand-name">Mozaika</span>
          </div>
          <nav class="mozaika-setup-stepper" id="mozaika-setup-stepper" aria-label="Setup steps"></nav>
          <div class="mozaika-setup-header-end">
            <button type="button" class="mozaika-setup-tonal-pill" id="mozaika-setup-skip">Skip</button>
          </div>
        </header>
        <main class="mozaika-setup-body" id="mozaika-setup-body"></main>
        <footer class="mozaika-setup-footer" id="mozaika-setup-footer">
          <button type="button" class="mozaika-setup-btn mozaika-setup-btn-tonal" id="mozaika-setup-back">
            ${ARROW_LEFT_SVG}<span>Back</span>
          </button>
          <button type="button" class="mozaika-setup-btn mozaika-setup-btn-primary" id="mozaika-setup-next">
            <span>Continue</span>${ARROW_RIGHT_SVG}
          </button>
        </footer>
      </div>
      `
    );

    host.appendChild(overlay);

    this.doc.getElementById("mozaika-setup-win-min")?.addEventListener("click", () => {
      try { this.win.minimize?.(); } catch (_) {}
    });
    this.doc.getElementById("mozaika-setup-win-max")?.addEventListener("click", () => {
      try {
        if (this.win.windowState === this.win.STATE_MAXIMIZED) {
          this.win.restore?.();
        } else {
          this.win.maximize?.();
        }
        this._syncWindowMaxButton();
      } catch (_) {}
    });
    this.doc.getElementById("mozaika-setup-win-close")?.addEventListener("click", () => {
      try {
        if (typeof this.win.BrowserCommands?.tryToCloseWindow === "function") {
          this.win.BrowserCommands.tryToCloseWindow();
        } else {
          this.win.close?.();
        }
      } catch (_) {}
    });
    try {
      this.win.addEventListener("sizemodechange", this._boundSizeModeChange);
    } catch (_) {}
    this._syncWindowMaxButton();

    this.doc.getElementById("mozaika-setup-skip")?.addEventListener("click", () => {
      this.finish();
    });
    this.doc.getElementById("mozaika-setup-back")?.addEventListener("click", () => {
      this.prevStep();
    });
    this.doc.getElementById("mozaika-setup-next")?.addEventListener("click", () => {
      if (this._stepIndex >= SETUP_STEPS.length - 1) {
        this.finish();
      } else {
        this.nextStep();
      }
    });

    return overlay;
  }

  _renderStepper() {
    const nav = this.doc.getElementById("mozaika-setup-stepper");
    if (!nav) return;
    this.setHTML(
      nav,
      SETUP_STEPS.map((st, idx) => {
        const state = idx === this._stepIndex ? "active" : idx < this._stepIndex ? "done" : "todo";
        return `
          <button type="button" class="mozaika-setup-step-pill" data-step-index="${idx}" data-state="${state}" aria-current="${idx === this._stepIndex ? "step" : "false"}">
            ${this.escapeHTML(st.label)}
          </button>
        `;
      }).join("")
    );

    for (const btn of Array.from(nav.querySelectorAll(".mozaika-setup-step-pill"))) {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-step-index"));
        if (!Number.isNaN(idx)) this.goToStep(idx);
      });
    }
  }

  _buildThemeDemoHTML() {
    const backdropId = this.getPrefString("mozaika.theme.wallpaperId", "solid-slate");
    const backdropObj = BACKDROP_PRESETS.find((b) => b.id === backdropId) || BACKDROP_PRESETS[0];
    const blurOn = this.getPrefBool("mozaika.theme.blur", true);
    return `
      <div class="mozaika-setup-bento-demo" data-demo-blur="${blurOn ? "true" : "false"}">
        <div class="mozaika-setup-demo-browser">
          <div class="mozaika-setup-demo-topbar">
            <div class="mozaika-setup-demo-dots"><span></span><span></span><span></span></div>
            <div class="mozaika-setup-demo-urlbar">mozaika.app</div>
          </div>
          <div class="mozaika-setup-demo-workspace">
            <div class="mozaika-setup-demo-sidebar">
              <div class="mozaika-setup-demo-tab active"><span class="dot"></span><span>Home</span></div>
              <div class="mozaika-setup-demo-group">
                <div class="mozaika-setup-demo-group-label">Docs</div>
                <div class="mozaika-setup-demo-tab"><span class="dot"></span><span>Design</span></div>
                <div class="mozaika-setup-demo-tab"><span class="dot"></span><span>Notes</span></div>
              </div>
              <div class="mozaika-setup-demo-tab"><span class="dot"></span><span>Inbox</span></div>
            </div>
            <div class="mozaika-setup-demo-canvas" style="--demo-backdrop: ${this.escapeHTML(backdropObj.color)};">
              <div class="mozaika-setup-demo-search-mock">Search</div>
              <div class="mozaika-setup-demo-tiles">
                <div class="mozaika-setup-demo-tile accent"></div>
                <div class="mozaika-setup-demo-tile"></div>
                <div class="mozaika-setup-demo-tile"></div>
                <div class="mozaika-setup-demo-tile"></div>
              </div>
            </div>
          </div>
        </div>
        <div class="mozaika-setup-demo-caption">Live Preview</div>
      </div>
    `;
  }

  _buildLayoutDemoHTML(pos, mode) {
    const posTitle = pos.charAt(0).toUpperCase() + pos.slice(1);
    const modeTitle = mode === "rail" ? "Icon Rail" : mode === "hidden" ? "Auto-Hide" : "Expanded";
    return `
      <div class="mozaika-setup-bento-demo">
        <div class="mozaika-setup-demo-browser mozaika-setup-layout-demo" data-demo-pos="${this.escapeHTML(pos)}" data-demo-mode="${this.escapeHTML(mode)}">
          <div class="mozaika-setup-demo-topbar">
            <div class="mozaika-setup-demo-dots"><span></span><span></span><span></span></div>
            <div class="mozaika-setup-demo-urlbar">mozaika.app</div>
          </div>
          <div class="mozaika-setup-layout-stage">
            <div class="mozaika-setup-layout-strip">
              <div class="mozaika-setup-layout-pill active"><span></span></div>
              <div class="mozaika-setup-layout-pill"><span></span></div>
              <div class="mozaika-setup-layout-pill"><span></span></div>
              <div class="mozaika-setup-layout-pill"><span></span></div>
            </div>
            <div class="mozaika-setup-layout-page">
              <div class="mozaika-setup-layout-hero"></div>
              <div class="mozaika-setup-layout-lines">
                <span></span><span></span><span></span>
              </div>
              ${
                mode === "hidden"
                  ? '<div class="mozaika-setup-layout-edge-hint">Hover edge to show</div>'
                  : ""
              }
            </div>
          </div>
        </div>
        <div class="mozaika-setup-demo-caption">${this.escapeHTML(posTitle)} · ${this.escapeHTML(modeTitle)}</div>
      </div>
    `;
  }

  renderCurrentStep() {
    const overlay = this.doc.getElementById("mozaika-setup-overlay");
    const body = this.doc.getElementById("mozaika-setup-body");
    const footer = this.doc.getElementById("mozaika-setup-footer");
    const backBtn = this.doc.getElementById("mozaika-setup-back");
    const nextBtn = this.doc.getElementById("mozaika-setup-next");
    const skipBtn = this.doc.getElementById("mozaika-setup-skip");
    const brandLogo = this.doc.getElementById("mozaika-setup-brand-logo");
    if (!overlay || !body) return;

    const logoUri = this._getBrandLogoUri();
    if (brandLogo) brandLogo.src = logoUri;

    const stepId = this.currentStepId;
    overlay.setAttribute("data-step", stepId);
    this._renderStepper();

    const isFirst = this._stepIndex === 0;
    const isLast = this._stepIndex === SETUP_STEPS.length - 1;

    if (footer) footer.hidden = isFirst;
    if (backBtn) backBtn.hidden = isFirst;
    if (skipBtn) skipBtn.hidden = isLast;
    if (nextBtn) {
      this.setHTML(
        nextBtn,
        isLast ? `<span>Start Browsing</span>${CHECK_SVG}` : `<span>Continue</span>${ARROW_RIGHT_SVG}`
      );
    }

    if (stepId === "welcome") {
      this.setHTML(
        body,
        `
        <section class="mozaika-setup-centered">
          <div class="mozaika-setup-hero-icon">
            <img src="${this.escapeHTML(logoUri)}" alt="Mozaika" />
          </div>
          <h1 class="mozaika-setup-title">Welcome to Mozaika</h1>
          <p class="mozaika-setup-sub">Spatial browsing. Pure Material You.</p>

          <div class="mozaika-setup-bento-row3">
            <div class="mozaika-setup-bento-pillar">
              <div class="mozaika-setup-pillar-icon">${SPLIT_ICON_SVG}</div>
              <strong>Split View</strong>
              <span>Tile tabs side by side</span>
            </div>
            <div class="mozaika-setup-bento-pillar">
              <div class="mozaika-setup-pillar-icon">${SPACES_ICON_SVG}</div>
              <strong>Spaces</strong>
              <span>Keep contexts separate</span>
            </div>
            <div class="mozaika-setup-bento-pillar">
              <div class="mozaika-setup-pillar-icon">${SHIELD_ICON_SVG}</div>
              <strong>Private Core</strong>
              <span>Zero telemetry &amp; Farbling</span>
            </div>
          </div>

          <div class="mozaika-setup-cta-wrap">
            <button type="button" class="mozaika-setup-btn mozaika-setup-btn-primary mozaika-setup-btn-lg" id="mozaika-setup-start-btn">
              <span>Get Started</span>${ARROW_RIGHT_SVG}
            </button>
          </div>
        </section>
        `
      );
      body.querySelector("#mozaika-setup-start-btn")?.addEventListener("click", () => {
        this.nextStep();
      });
      return;
    }

    if (stepId === "theme") {
      const appearance = this.getPrefString("mozaika.theme.appearance", "dark");
      const seedHex = this.getPrefString("mozaika.theme.seedHex", "#5b8def").toLowerCase();
      const variant = this.getPrefString("mozaika.theme.variant", "tonalSpot");
      const backdropId = this.getPrefString("mozaika.theme.wallpaperId", "solid-slate");
      const blurOn = this.getPrefBool("mozaika.theme.blur", true);

      this.setHTML(
        body,
        `
        <section class="mozaika-setup-page">
          <div class="mozaika-setup-page-head">
            <h1 class="mozaika-setup-title-sm">Theme</h1>
            <p class="mozaika-setup-sub">Material You colors update live</p>
          </div>

          <div class="mozaika-setup-two-col">
            <div class="mozaika-setup-bento-stack">
              <div class="mozaika-setup-bento-item mozaika-setup-row">
                <span class="mozaika-setup-item-title">Appearance</span>
                <div class="mozaika-setup-seg-track" role="radiogroup" aria-label="Appearance">
                  ${["dark", "system", "light"]
                    .map(
                      (m) => `
                    <button type="button" class="mozaika-setup-seg-btn${appearance === m ? " active" : ""}" data-appearance="${m}">
                      ${m.charAt(0).toUpperCase() + m.slice(1)}
                    </button>`
                    )
                    .join("")}
                </div>
              </div>

              <div class="mozaika-setup-bento-item mozaika-setup-col">
                <div class="mozaika-setup-row-head">
                  <span class="mozaika-setup-item-title">Palette</span>
                  <div class="mozaika-setup-chips-row">
                    ${THEME_VARIANTS.map(
                      (v) => `
                      <button type="button" class="mozaika-setup-style-chip${variant === v.id ? " active" : ""}" data-variant="${v.id}">${this.escapeHTML(v.label)}</button>`
                    ).join("")}
                  </div>
                </div>
                <div class="mozaika-setup-wheels-row">
                  ${ACCENT_PRESETS.map((p) => {
                    const isAct = seedHex === p.seed.toLowerCase();
                    return `
                      <button type="button" class="mozaika-setup-wheel-btn${isAct ? " active" : ""}" data-seed="${p.seed}" title="${this.escapeHTML(p.name)}" aria-label="${this.escapeHTML(p.name)}">
                        ${this._buildColorWheelSVG(p, isAct)}
                      </button>
                    `;
                  }).join("")}
                </div>
              </div>

              <div class="mozaika-setup-bento-item mozaika-setup-row">
                <span class="mozaika-setup-item-title">Backdrop</span>
                <div class="mozaika-setup-solids-row">
                  ${BACKDROP_PRESETS.map((b) => {
                    const isAct = backdropId === b.id;
                    return `
                      <button type="button" class="mozaika-setup-solid-btn${isAct ? " active" : ""}" data-backdrop="${b.id}" data-light="${b.light ? "true" : "false"}" title="${this.escapeHTML(b.name)}" aria-label="${this.escapeHTML(b.name)}" style="background-color: ${b.color};">
                        ${isAct ? CHECK_SVG : ""}
                      </button>
                    `;
                  }).join("")}
                </div>
              </div>

              <label class="mozaika-setup-bento-item mozaika-setup-row clickable" for="mozaika-setup-blur-toggle">
                <div class="mozaika-setup-item-copy">
                  <span class="mozaika-setup-item-title">Frosted Glass</span>
                  <span class="mozaika-setup-item-sub">Blurred chrome &amp; overlays</span>
                </div>
                <input type="checkbox" id="mozaika-setup-blur-toggle" class="mozaika-setup-switch" ${blurOn ? "checked" : ""} />
              </label>
            </div>

            ${this._buildThemeDemoHTML()}
          </div>
        </section>
        `
      );

      for (const btn of Array.from(body.querySelectorAll("[data-appearance]"))) {
        btn.addEventListener("click", () => {
          this._applyThemeAppearance(btn.getAttribute("data-appearance"));
          this.renderCurrentStep();
        });
      }
      for (const btn of Array.from(body.querySelectorAll("[data-seed]"))) {
        btn.addEventListener("click", () => {
          this._applyThemeAccent(btn.getAttribute("data-seed"));
          this.renderCurrentStep();
        });
      }
      for (const btn of Array.from(body.querySelectorAll("[data-variant]"))) {
        btn.addEventListener("click", () => {
          this._applyThemeVariant(btn.getAttribute("data-variant"));
          this.renderCurrentStep();
        });
      }
      for (const btn of Array.from(body.querySelectorAll("[data-backdrop]"))) {
        btn.addEventListener("click", () => {
          this._applyThemeBackdrop(btn.getAttribute("data-backdrop"));
          this.renderCurrentStep();
        });
      }
      body.querySelector("#mozaika-setup-blur-toggle")?.addEventListener("change", (e) => {
        this._applyBlurEnabled(Boolean(e.target?.checked));
        this.renderCurrentStep();
      });
      return;
    }

    if (stepId === "layout") {
      const pos = this._getCurrentPosition();
      const mode = this._getCurrentDisplayMode();

      this.setHTML(
        body,
        `
        <section class="mozaika-setup-page">
          <div class="mozaika-setup-page-head">
            <h1 class="mozaika-setup-title-sm">Layout</h1>
            <p class="mozaika-setup-sub">Place your tab bar anywhere</p>
          </div>

          <div class="mozaika-setup-two-col">
            <div class="mozaika-setup-bento-stack">
              <div class="mozaika-setup-bento-item mozaika-setup-col">
                <span class="mozaika-setup-item-title">Position</span>
                <div class="mozaika-setup-pos-grid">
                  ${LAYOUT_POSITIONS.map(
                    (p) => `
                    <button type="button" class="mozaika-setup-pos-tile${pos === p.id ? " active" : ""}" data-layout-pos="${p.id}">
                      <div class="mozaika-setup-pos-glyph" data-pos="${p.id}"><span></span></div>
                      <span class="mozaika-setup-pos-label">${this.escapeHTML(p.label)}</span>
                    </button>`
                  ).join("")}
                </div>
              </div>

              <div class="mozaika-setup-bento-item mozaika-setup-row">
                <span class="mozaika-setup-item-title">Display</span>
                <div class="mozaika-setup-seg-track" role="radiogroup" aria-label="Tab bar display style">
                  ${LAYOUT_MODES.map(
                    (m) => `
                    <button type="button" class="mozaika-setup-seg-btn${mode === m.id ? " active" : ""}" data-layout-mode="${m.id}">
                      ${this.escapeHTML(m.label)}
                    </button>`
                  ).join("")}
                </div>
              </div>
            </div>

            ${this._buildLayoutDemoHTML(pos, mode)}
          </div>
        </section>
        `
      );

      for (const btn of Array.from(body.querySelectorAll("[data-layout-pos]"))) {
        btn.addEventListener("click", () => {
          this._applyLayoutPosition(btn.getAttribute("data-layout-pos"));
          this.renderCurrentStep();
        });
      }
      for (const btn of Array.from(body.querySelectorAll("[data-layout-mode]"))) {
        btn.addEventListener("click", () => {
          this._applyLayoutMode(btn.getAttribute("data-layout-mode"));
          this.renderCurrentStep();
        });
      }
      return;
    }

    if (stepId === "features") {
      const fMap = Object.fromEntries(FEATURE_ITEMS.map((f) => [f.id, this._getFeatureEnabled(f)]));
      this.setHTML(
        body,
        `
        <section class="mozaika-setup-page">
          <div class="mozaika-setup-page-head">
            <h1 class="mozaika-setup-title-sm">Built for Flow</h1>
            <p class="mozaika-setup-sub">Mozaika’s core tools, ready to toggle</p>
          </div>

          <div class="mozaika-setup-cap-grid">
            <!-- 1. 2D Split View -->
            <div class="mozaika-setup-cap-tile" data-cap="split">
              <div class="mozaika-setup-cap-visual visual-split">
                <div class="v-pane active"><span></span><span></span></div>
                <div class="v-divider"></div>
                <div class="v-pane"><span></span><span></span></div>
              </div>
              <div class="mozaika-setup-cap-foot">
                <div class="mozaika-setup-cap-copy">
                  <strong>Split View</strong>
                  <span>Tile up to 4 tabs</span>
                </div>
                <span class="mozaika-setup-cap-badge">Alt+V</span>
              </div>
            </div>

            <!-- 2. Spaces & Win+Tab Overview -->
            <label class="mozaika-setup-cap-tile clickable" data-cap="spaces" for="mozaika-cap-spaces">
              <div class="mozaika-setup-cap-visual visual-spaces">
                <div class="v-desk-row">
                  <div class="v-desk active"></div>
                  <div class="v-desk"></div>
                  <div class="v-desk"></div>
                </div>
              </div>
              <div class="mozaika-setup-cap-foot">
                <div class="mozaika-setup-cap-copy">
                  <strong>Spaces</strong>
                  <span>Separate contexts</span>
                </div>
                <input type="checkbox" id="mozaika-cap-spaces" class="mozaika-setup-switch" data-feature-toggle="spaces" ${fMap.spaces ? "checked" : ""} />
              </div>
            </label>

            <!-- 3. Glance Link Preview -->
            <label class="mozaika-setup-cap-tile clickable" data-cap="glance" for="mozaika-cap-glance">
              <div class="mozaika-setup-cap-visual visual-glance">
                <div class="v-bg-lines"><span></span><span></span></div>
                <div class="v-peek-card"><span></span><span></span></div>
              </div>
              <div class="mozaika-setup-cap-foot">
                <div class="mozaika-setup-cap-copy">
                  <strong>Glance</strong>
                  <span>Alt+Click to peek</span>
                </div>
                <input type="checkbox" id="mozaika-cap-glance" class="mozaika-setup-switch" data-feature-toggle="glance" ${fMap.glance ? "checked" : ""} />
              </div>
            </label>

            <!-- 4. Tab Groups & Folders -->
            <div class="mozaika-setup-cap-tile" data-cap="groups">
              <div class="mozaika-setup-cap-visual visual-groups">
                <div class="v-tray">
                  <div class="v-tray-head"></div>
                  <div class="v-tray-cards"><span></span><span></span></div>
                </div>
              </div>
              <div class="mozaika-setup-cap-foot">
                <div class="mozaika-setup-cap-copy">
                  <strong>Groups &amp; Folders</strong>
                  <span>Nested bento trays</span>
                </div>
                <span class="mozaika-setup-cap-badge">Alt+W</span>
              </div>
            </div>

            <!-- 5. Mozaika Home -->
            <label class="mozaika-setup-cap-tile clickable" data-cap="home" for="mozaika-cap-home">
              <div class="mozaika-setup-cap-visual visual-home">
                <div class="v-search-pill"></div>
                <div class="v-home-dots"><span></span><span></span><span></span><span></span></div>
              </div>
              <div class="mozaika-setup-cap-foot">
                <div class="mozaika-setup-cap-copy">
                  <strong>Mozaika Home</strong>
                  <span>Clean new tab page</span>
                </div>
                <input type="checkbox" id="mozaika-cap-home" class="mozaika-setup-switch" data-feature-toggle="home" ${fMap.home ? "checked" : ""} />
              </div>
            </label>

            <!-- 6. Farbling Privacy Shield -->
            <label class="mozaika-setup-cap-tile clickable" data-cap="privacy" for="mozaika-cap-privacy">
              <div class="mozaika-setup-cap-visual visual-privacy">
                <div class="v-shield-circle">${SHIELD_ICON_SVG}</div>
              </div>
              <div class="mozaika-setup-cap-foot">
                <div class="mozaika-setup-cap-copy">
                  <strong>Farbling Shield</strong>
                  <span>Anti-fingerprinting</span>
                </div>
                <input type="checkbox" id="mozaika-cap-privacy" class="mozaika-setup-switch" data-feature-toggle="privacy" ${fMap.privacy ? "checked" : ""} />
              </div>
            </label>
          </div>
        </section>
        `
      );

      for (const chk of Array.from(body.querySelectorAll("[data-feature-toggle]"))) {
        const fid = chk.getAttribute("data-feature-toggle");
        const feat = FEATURE_ITEMS.find((x) => x.id === fid);
        if (!feat) continue;
        chk.addEventListener("change", () => {
          this._applyFeatureToggle(feat, Boolean(chk.checked));
          this.renderCurrentStep();
        });
      }
      return;
    }

    // Step 5: Ready
    const appearance = this.getPrefString("mozaika.theme.appearance", "dark");
    const seedHex = this.getPrefString("mozaika.theme.seedHex", "#5b8def").toLowerCase();
    const accentName = ACCENT_PRESETS.find((p) => p.seed.toLowerCase() === seedHex)?.name || "Custom";
    const pos = this._getCurrentPosition();
    const mode = this._getCurrentDisplayMode();
    const enabledCount = FEATURE_ITEMS.filter((f) => this._getFeatureEnabled(f)).length;

    this.setHTML(
      body,
      `
      <section class="mozaika-setup-centered">
        <div class="mozaika-setup-done-badge">${CHECK_SVG}</div>
        <h1 class="mozaika-setup-title">All Set</h1>
        <p class="mozaika-setup-sub">Adjust anything anytime in Settings</p>

        <div class="mozaika-setup-bento-row3">
          <div class="mozaika-setup-bento-pillar">
            <span class="mozaika-setup-meta-k">Theme</span>
            <strong>${this.escapeHTML(appearance.charAt(0).toUpperCase() + appearance.slice(1))} · ${this.escapeHTML(accentName)}</strong>
          </div>
          <div class="mozaika-setup-bento-pillar">
            <span class="mozaika-setup-meta-k">Layout</span>
            <strong>${this.escapeHTML(pos.charAt(0).toUpperCase() + pos.slice(1))} · ${this.escapeHTML(
              mode === "rail" ? "Icon Rail" : mode === "hidden" ? "Auto-Hide" : "Expanded"
            )}</strong>
          </div>
          <div class="mozaika-setup-bento-pillar">
            <span class="mozaika-setup-meta-k">Privacy &amp; Flow</span>
            <strong>${enabledCount === FEATURE_ITEMS.length ? "All Enabled" : "Customized"}</strong>
          </div>
        </div>

        <div class="mozaika-setup-kbd-strip">
          <span class="mozaika-setup-kbd-pill"><kbd>Alt+V</kbd> Split</span>
          <span class="mozaika-setup-kbd-pill"><kbd>Alt+W</kbd> Overview</span>
          <span class="mozaika-setup-kbd-pill"><kbd>Ctrl+Tab</kbd> Switch</span>
        </div>
      </section>
      `
    );
  }

  goToStep(index) {
    const clamped = Math.max(0, Math.min(SETUP_STEPS.length - 1, Number(index) || 0));
    this._stepIndex = clamped;
    this.renderCurrentStep();
  }

  nextStep() {
    if (this._stepIndex < SETUP_STEPS.length - 1) {
      this._stepIndex += 1;
      this.renderCurrentStep();
    }
  }

  prevStep() {
    if (this._stepIndex > 0) {
      this._stepIndex -= 1;
      this.renderCurrentStep();
    }
  }

  _onKeyDown(event) {
    if (!this._isOpen) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.finish();
    } else if (event.key === "Enter" && (this.currentStepId === "welcome" || this.currentStepId === "done")) {
      event.preventDefault();
      event.stopPropagation();
      if (this.currentStepId === "done") this.finish();
      else this.nextStep();
    }
  }

  open({ startStep = 0 } = {}) {
    const overlay = this.ensureDOM();
    if (!overlay) return;
    this._stepIndex = Math.max(0, Math.min(SETUP_STEPS.length - 1, Number(startStep) || 0));
    this._isOpen = true;
    this.renderCurrentStep();
    overlay.classList.add("open");
    overlay.setAttribute("data-open", "true");
    try {
      this.win.addEventListener("keydown", this._boundKeyDown, true);
    } catch (_) {}
  }

  close() {
    const overlay = this.doc.getElementById("mozaika-setup-overlay");
    if (overlay) {
      overlay.classList.remove("open");
      overlay.setAttribute("data-open", "false");
    }
    this._isOpen = false;
    try {
      this.win.removeEventListener("keydown", this._boundKeyDown, true);
    } catch (_) {}
  }

  finish() {
    this.setPrefBool("mozaika.setup.completed", true);
    this.setPrefBool("mozaika.welcome.shown", true);
    this.close();
  }
}
