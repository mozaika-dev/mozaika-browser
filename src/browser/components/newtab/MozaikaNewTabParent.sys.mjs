/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * MozaikaNewTabParent.sys.mjs
 *
 * Parent JSWindowActor for `about:newtab` and `about:home`.
 * Handles all privileged queries from Mozaika's Android Home Screen:
 *  - Theme / CSS variable introspection & live ThemeCustomize + ThemeUpdated push
 *  - Essential Apps integration & EssentialsUpdated push
 *  - Real SearchService / SearchSuggestionController / FormHistory / PlacesUtils queries
 *  - Home layout JSON persistence in ProfD/mozaika-home-state.json + HomeStateUpdated push
 *  - Weather (Open-Meteo + opt-in ipwho.is) & Community Widget Host proxy
 */

const lazy = {};

if (typeof ChromeUtils !== "undefined" && typeof ChromeUtils.defineESModuleGetters === "function") {
  ChromeUtils.defineESModuleGetters(lazy, {
    DEFAULT_FORM_HISTORY_PARAM:
      "moz-src:///toolkit/components/search/SearchSuggestionController.sys.mjs",
    FormHistory: "resource://gre/modules/FormHistory.sys.mjs",
    MozaikaHomeWidgetHost:
      "resource://mozaika/src/browser/components/newtab/MozaikaHomeWidgetHost.sys.mjs",
    MozaikaMediaManager:
      "resource://mozaika/src/browser/components/media/MozaikaMediaManager.sys.mjs",
    PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
    PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
    SearchService: "moz-src:///toolkit/components/search/SearchService.sys.mjs",
    SearchSuggestionController:
      "moz-src:///toolkit/components/search/SearchSuggestionController.sys.mjs",
  });
}

const ActorParentBase = globalThis.JSWindowActorParent || class {};

const VALID_GRID_PRESETS = new Set(["4x4", "5x4", "6x4", "7x5", "9x7"]);
const VALID_ICON_SIZES = new Set(["small", "medium", "large"]);
const VALID_SEARCH_POSITIONS = new Set(["top", "bottom"]);
const HOME_STATE_FILE = "mozaika-home-state.json";
const HOME_STATE_BACKUP_FILE = "mozaika-home-state.backup.json";
const HOME_STATE_PREV_FILE = "mozaika-home-state.prev.json";
const HOME_STATE_CORRUPT_FILE = "mozaika-home-state.corrupt.json";
const HOME_STATE_PREF_BACKUP = "mozaika.home.stateJson";
const MAX_PREF_BACKUP_BYTES = 32768;

const KNOWN_THEME_CSS_VARS = [
  "--md-sys-color-primary",
  "--md-sys-color-on-primary",
  "--md-sys-color-primary-container",
  "--md-sys-color-on-primary-container",
  "--md-sys-color-secondary",
  "--md-sys-color-on-secondary",
  "--md-sys-color-secondary-container",
  "--md-sys-color-on-secondary-container",
  "--md-sys-color-tertiary",
  "--md-sys-color-on-tertiary",
  "--md-sys-color-tertiary-container",
  "--md-sys-color-on-tertiary-container",
  "--md-sys-color-surface",
  "--md-sys-color-on-surface",
  "--md-sys-color-surface-variant",
  "--md-sys-color-on-surface-variant",
  "--md-sys-color-surface-dim",
  "--md-sys-color-surface-bright",
  "--md-sys-color-surface-container-lowest",
  "--md-sys-color-surface-container-low",
  "--md-sys-color-surface-container",
  "--md-sys-color-surface-container-high",
  "--md-sys-color-surface-container-highest",
  "--md-sys-color-outline",
  "--md-sys-color-outline-variant",
  "--md-sys-color-shadow",
  "--md-sys-color-scrim",
  "--md-sys-color-inverse-surface",
  "--md-sys-color-inverse-on-surface",
  "--md-sys-color-inverse-primary",
  "--md-sys-color-surface-tint",
  "--md-sys-color-background",
  "--md-sys-color-on-background",
  "--mozaika-primary-color",
  "--mozaika-surface-color",
  "--mozaika-surface-container",
  "--mozaika-outline-color",
  "--mozaika-bg-deep",
  "--mozaika-surface",
  "--mozaika-surface-elevated",
  "--mozaika-accent",
  "--mozaika-accent-glow",
  "--mozaika-accent-secondary",
  "--mozaika-border-subtle",
  "--mozaika-text-primary",
  "--mozaika-text-muted",
  "--mozaika-hover-bg",
  "--mozaika-active-bg",
  "--mozaika-recessed-surface",
  "--mozaika-recessed-surface-hover",
  "--mozaika-recessed-surface-open",
  "--mozaika-recessed-border",
  "--mozaika-blur-radius",
  "--mozaika-blur-saturate",
  "--mozaika-blur-surface-mix",
  "--mozaika-blur-floating-mix",
  "--mozaika-blur-pill-mix",
  "--mozaika-blur-recessed-mix",
  "--mozaika-blur-intensity-pct",
  "--mozaika-blur-tint-base",
  "--mozaika-blur-shell-bg",
  "--mozaika-blur-floating-bg",
  "--mozaika-blur-pill-bg",
  "--mozaika-blur-recessed-bg",
  "--mozaika-blur-recessed-hover-bg",
  "--mozaika-blur-recessed-open-bg",
  "--mozaika-wallpaper-url",
  "--mozaika-window-backdrop",
];

const gActiveParents = new Set();
const gIconCache = new Map();
const gWallpaperDataUriCache = new Map();
const gSearchEnginesCache = { normal: null, private: null };
let gCachedHomeStore = { path: "", data: null, source: "", stat: null };
let gGlobalObserversInit = false;
let gThemeBroadcastTimer = null;
let gEssentialsBroadcastTimer = null;
let gEnginesBroadcastTimer = null;
let gHomeStoreLock = Promise.resolve();
let gHomeWriteSeq = 0;
let gSuppressLayoutPrefBroadcast = false;

function cloneStoreData(data) {
  if (!data || typeof data !== "object") return data;
  try {
    return typeof structuredClone === "function"
      ? structuredClone(data)
      : JSON.parse(JSON.stringify(data));
  } catch (_) {
    return JSON.parse(JSON.stringify(data));
  }
}

export function clearHomeStoreCache() {
  gCachedHomeStore = { path: "", data: null, source: "", stat: null };
}

export async function prewarmHomeStore() {
  try {
    await readRawHomeStoreDetailed();
    return Boolean(gCachedHomeStore.data);
  } catch (_) {
    return false;
  }
}

function raceWithDeadline(promise, ms) {
  let timer = null;
  const timeout = new Promise((resolve) => {
    const done = () => resolve({ settled: false });
    if (typeof setTimeout === "function") {
      timer = setTimeout(done, ms);
    } else {
      Promise.resolve().then(done);
    }
  });
  return Promise.race([
    Promise.resolve(promise).then(
      (value) => {
        if (timer !== null && typeof clearTimeout === "function") clearTimeout(timer);
        return { settled: true, value };
      },
      (error) => {
        if (timer !== null && typeof clearTimeout === "function") clearTimeout(timer);
        return { settled: true, error };
      }
    ),
    timeout,
  ]);
}

function withHomeStoreLock(fn) {
  const run = gHomeStoreLock.then(() => fn());
  gHomeStoreLock = run.catch(() => {});
  return run;
}

function bytesToBase64(bytes) {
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
}

function detectImageMimeFromBytes(bytes, fileUrl = "") {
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
}

function fileUrlToLocalPath(fileUrl) {
  try {
    if (typeof Services !== "undefined" && Services.io?.newURI) {
      const uri = Services.io.newURI(fileUrl);
      if (typeof Ci !== "undefined" && Ci.nsIFileURL) {
        try {
          return uri.QueryInterface(Ci.nsIFileURL).file.path;
        } catch (_) {}
      }
      if (uri?.file?.path) return uri.file.path;
    }
  } catch (_) {}

  try {
    const parsed = new URL(fileUrl);
    if (parsed.protocol === "file:") {
      return decodeURIComponent(parsed.pathname).replace(/^\/([A-Za-z]:)/, "$1");
    }
  } catch (_) {}
  return "";
}

async function resolveContentWallpaperUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string" || !rawUrl.startsWith("file://")) {
    return rawUrl;
  }
  if (gWallpaperDataUriCache.has(rawUrl)) {
    return gWallpaperDataUriCache.get(rawUrl);
  }
  try {
    const sharedUri = globalThis.MozaikaBrowserManager?.getCachedWallpaperDataUri?.(rawUrl);
    if (sharedUri) {
      gWallpaperDataUriCache.set(rawUrl, sharedUri);
      return sharedUri;
    }
  } catch (_) {}
  const filePath = fileUrlToLocalPath(rawUrl);
  if (!filePath || typeof IOUtils === "undefined" || typeof IOUtils.read !== "function") {
    return rawUrl;
  }
  try {
    const bytes = await IOUtils.read(filePath);
    if (!bytes || !bytes.length) return rawUrl;
    const mime = detectImageMimeFromBytes(bytes, rawUrl);
    const dataUri = `data:${mime};base64,${bytesToBase64(bytes)}`;
    if (gWallpaperDataUriCache.size >= 12) {
      const oldestKey = gWallpaperDataUriCache.keys().next().value;
      if (oldestKey !== undefined) gWallpaperDataUriCache.delete(oldestKey);
    }
    gWallpaperDataUriCache.set(rawUrl, dataUri);
    return dataUri;
  } catch (_) {
    return rawUrl;
  }
}

function applyContentWallpaperToThemePayload(theme, contentUrl) {
  const persistent = Boolean(
    theme &&
      (theme.source !== "accent" ||
        String(theme.wallpaperId || "").startsWith("solid-") ||
        theme.wallpaperId === "custom")
  );
  if (!theme || !contentUrl || !persistent) {
    return theme;
  }
  const nextCssVars = { ...(theme.cssVars || {}) };
  const cssUrl = contentUrl.startsWith("url(") ? contentUrl : `url("${contentUrl}")`;
  if (nextCssVars["--mozaika-wallpaper-url"] || theme.wallpaperUrl) {
    nextCssVars["--mozaika-wallpaper-url"] = cssUrl;
  }
  if (
    typeof nextCssVars["--mozaika-window-backdrop"] === "string" &&
    (nextCssVars["--mozaika-window-backdrop"].includes("file://") || contentUrl !== theme.wallpaperUrl)
  ) {
    nextCssVars["--mozaika-window-backdrop"] = cssUrl;
  }
  return {
    ...theme,
    wallpaperUrl: contentUrl,
    cssVars: nextCssVars,
  };
}

function getPrefBool(name, fallback) {
  try {
    return typeof Services !== "undefined" && Services.prefs
      ? Services.prefs.getBoolPref(name, fallback)
      : fallback;
  } catch (_) {
    return fallback;
  }
}

function getPrefString(name, fallback) {
  try {
    return typeof Services !== "undefined" && Services.prefs
      ? Services.prefs.getStringPref(name, fallback)
      : fallback;
  } catch (_) {
    return fallback;
  }
}

function getPrefInt(name, fallback) {
  try {
    return typeof Services !== "undefined" && Services.prefs
      ? Services.prefs.getIntPref(name, fallback)
      : fallback;
  } catch (_) {
    return fallback;
  }
}

function getGridPreset() {
  const raw = getPrefString("mozaika.home.gridPreset", "5x4");
  return VALID_GRID_PRESETS.has(raw) ? raw : "5x4";
}

function getIconSize() {
  const raw = getPrefString("mozaika.home.iconSize", "medium");
  return VALID_ICON_SIZES.has(raw) ? raw : "medium";
}

function getSearchPosition() {
  const raw = getPrefString("mozaika.home.searchPosition", "top");
  return VALID_SEARCH_POSITIONS.has(raw) ? raw : "top";
}

function getAutoFocusSearch() {
  return getPrefBool("mozaika.home.autoFocusSearch", true);
}

function collectQuickAccessSuggestions(win, query, placesList = [], activeWsId = "ws-default", currentBrowser = null) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return [];
  const matches = (title, url) =>
    String(title || "").toLowerCase().includes(q) || String(url || "").toLowerCase().includes(q);

  const out = [];
  const gBrowser = win?.gBrowser || null;
  const spatial = win?.gMozaikaSpatial || null;

  // 1. Open Tabs (active workspace first, skipping current Home/NewTab itself)
  if (gBrowser?.tabs) {
    const tabCandidates = [];
    const tabs = Array.from(gBrowser.tabs || []);
    for (let i = 0; i < tabs.length; i++) {
      const tab = tabs[i];
      if (!tab || tab.closing) continue;
      const linked = tab.linkedBrowser;
      if (currentBrowser && linked === currentBrowser) continue;
      const spec = String(linked?.currentURI?.spec || "").trim();
      if (!spec || /^about:(blank|newtab|home)/i.test(spec)) continue;
      const title = String(tab.label || spec).trim();
      if (!matches(title, spec)) continue;
      const tabWs = spatial?.getTabWorkspaceId?.(tab) || "ws-default";
      const icon = String(tab.image || tab.getAttribute?.("image") || "");
      tabCandidates.push({
        kind: "tab",
        title,
        url: spec,
        icon,
        tabId: tab.linkedPanel || `tab-idx-${i}`,
        tabIndex: i,
        workspaceId: tabWs,
        pinned: Boolean(tab.pinned),
        sameWs: tabWs === activeWsId,
      });
    }
    tabCandidates.sort((a, b) => Number(b.sameWs) - Number(a.sameWs));
    for (const tc of tabCandidates.slice(0, 6)) {
      out.push(tc);
    }
  }

  // 2. Pinned Essentials
  try {
    const essentials = collectEssentialsPayload(win);
    const apps = Array.isArray(essentials?.apps) ? essentials.apps : Array.isArray(essentials) ? essentials : [];
    for (const app of apps) {
      if (!app || !app.url) continue;
      const title = String(app.title || app.url).trim();
      if (!matches(title, app.url)) continue;
      out.push({
        kind: "pinned",
        title,
        url: String(app.url),
        icon: String(app.icon || ""),
        essentialId: String(app.id || ""),
      });
    }
  } catch (_) {}

  // 3. Matching Bookmarks from Places
  if (Array.isArray(placesList)) {
    for (const place of placesList) {
      if (!place || !place.url || !place.isBookmark) continue;
      out.push({
        kind: "bookmark",
        title: String(place.title || place.url),
        url: String(place.url),
        icon: String(place.iconDataUri || place.icon || ""),
      });
    }
  }

  return out;
}

function getPrimaryBrowserWindow() {
  for (const actor of gActiveParents) {
    try {
      const win = actor.browsingContext?.top?.embedderElement?.ownerGlobal;
      if (win && !win.closed) return win;
    } catch (_) {}
  }
  try {
    return Services?.wm?.getMostRecentWindow?.("navigator:browser") || null;
  } catch (_) {
    return null;
  }
}

export function collectThemePayload(win, wsId = null) {
  const themeMgr = win?.gMozaikaTheme || null;
  const root = win?.document?.documentElement || null;
  const effectiveWsId = String(
    wsId ||
      win?.gMozaikaSpatial?.getActiveWorkspaceId?.() ||
      getPrefString("mozaika.workspaces.active", "ws-default") ||
      "ws-default"
  );
  const wsList = win?.gMozaikaSpatial?.getWorkspaces?.() || [];
  const wsMeta = Array.isArray(wsList) ? wsList.find((w) => w && w.id === effectiveWsId) : null;
  const workspaceName =
    wsMeta?.name || (effectiveWsId === "ws-default" ? "Personal" : "Space");

  const activeWsId =
    typeof themeMgr?.getActiveWorkspaceId === "function"
      ? themeMgr.getActiveWorkspaceId()
      : String(
          win?.gMozaikaSpatial?.getActiveWorkspaceId?.() ||
            getPrefString("mozaika.workspaces.active", "ws-default") ||
            "ws-default"
        );
  const wsPres =
    typeof themeMgr?.computeThemePresentationForWorkspace === "function"
      ? themeMgr.computeThemePresentationForWorkspace(effectiveWsId)
      : null;

  const cssVars = {};

  if (wsPres?.cssVars) {
    Object.assign(cssVars, wsPres.cssVars);
  }

  if (root && win && (!wsPres || effectiveWsId === activeWsId)) {
    let cs = null;
    try {
      cs = win.getComputedStyle(root);
    } catch (_) {}

    const names = new Set(KNOWN_THEME_CSS_VARS);
    try {
      if (root.style && typeof root.style.length === "number") {
        for (let i = 0; i < root.style.length; i++) {
          const prop = root.style[i];
          if (prop && (prop.startsWith("--md-sys-color-") || prop.startsWith("--mozaika-"))) {
            names.add(prop);
          }
        }
      }
    } catch (_) {}

    for (const key of names) {
      let val = "";
      try {
        val = cs?.getPropertyValue?.(key)?.trim() || "";
      } catch (_) {}
      if (!val) {
        try {
          val = root.style?.getPropertyValue?.(key)?.trim() || "";
        } catch (_) {}
      }
      if (val) {
        cssVars[key] = val;
      }
    }
  }

  const isDark =
    wsPres && typeof wsPres.isDark === "boolean"
      ? wsPres.isDark
      : typeof themeMgr?.isDark === "boolean"
        ? themeMgr.isDark
        : root?.getAttribute?.("mozaika-theme-dark") !== "false";
  const mode = wsPres?.mode || themeMgr?.mode || getPrefString("mozaika.theme.mode", "materialYou");
  const source =
    wsPres?.source || themeMgr?.source || getPrefString("mozaika.theme.source", "wallpaper");
  const variant =
    wsPres?.variant || themeMgr?.variant || getPrefString("mozaika.theme.variant", "tonalSpot");
  const seedHex =
    wsPres?.effectiveSeed ||
    wsPres?.seedHex ||
    themeMgr?.getEffectiveSeed?.() ||
    themeMgr?.seedHex ||
    getPrefString("mozaika.theme.seedHex", "#818cf8");
  const appearanceMode =
    wsPres?.appearanceMode ||
    themeMgr?.appearanceMode ||
    getPrefString("mozaika.theme.appearance", "system");
  const blurEnabled =
    wsPres && typeof wsPres.blurEnabled === "boolean"
      ? wsPres.blurEnabled
      : typeof themeMgr?.blurEnabled === "boolean"
        ? themeMgr.blurEnabled
        : getPrefBool("mozaika.theme.blur", true);
  const blurIntensity =
    wsPres?.blurIntensity ||
    themeMgr?.blurIntensity ||
    getPrefString("mozaika.theme.blurIntensity", "balanced");
  const blurPct = Number(
    wsPres?.blurIntensityPercent ??
      themeMgr?.blurIntensityPercent ??
      getPrefInt(
        "mozaika.theme.blurIntensityPercent",
        blurIntensity === "subtle" ? 30 : blurIntensity === "deep" ? 90 : 60
      )
  );
  const wallpaperId =
    wsPres?.wallpaperId ||
    themeMgr?.wallpaperId ||
    getPrefString("mozaika.theme.wallpaperId", "nebula");
  const hasPersistentBackdrop =
    wsPres && typeof wsPres.hasPersistentBackdrop === "boolean"
      ? wsPres.hasPersistentBackdrop
      : typeof themeMgr?.hasPersistentWallpaperBackdrop === "function"
        ? themeMgr.hasPersistentWallpaperBackdrop()
        : source === "wallpaper" ||
          String(wallpaperId).startsWith("solid-") ||
          wallpaperId === "custom";
  const rawWallpaperUrl = hasPersistentBackdrop
    ? wsPres?.wallpaperUrl ||
      themeMgr?.getWallpaperUrl?.() ||
      getPrefString("mozaika.theme.wallpaperData", "") ||
      `resource://mozaika/src/browser/themes/wallpapers/${wallpaperId}.svg`
    : "";

  const activeScheme =
    wsPres?.scheme || themeMgr?.activeSchemes?.[variant] || themeMgr?.activeSchemes?.tonalSpot;
  const ambientGradient =
    wsPres?.ambientGradient ||
    themeMgr?.buildAmbientGradient?.(activeScheme) ||
    "radial-gradient(circle at 16% 18%, #3c4279 0%, transparent 56%), linear-gradient(135deg, #3c4279 0%, #131318 52%, #5f3b53 100%)";

  const wallpapers = Array.isArray(themeMgr?.WALLPAPERS)
    ? themeMgr.WALLPAPERS.map((w) => ({
        id: w.id,
        name: w.name,
        seed: w.seed,
        file: w.file,
      }))
    : [];

  const colorPalettes = Array.isArray(themeMgr?.COLOR_PALETTES)
    ? themeMgr.COLOR_PALETTES.map((p) => ({
        id: p.id,
        name: p.name,
        seed: p.seed,
        group: p.group || "color",
        wheel:
          typeof themeMgr?.getPaletteWheelColors === "function"
            ? themeMgr.getPaletteWheelColors(p.seed, isDark)
            : null,
      }))
    : null;

  const solidWallpapers = Array.isArray(themeMgr?.SOLID_WALLPAPERS)
    ? themeMgr.SOLID_WALLPAPERS.map((w) => ({
        id: w.id,
        name: w.name,
        color: w.color,
        seed: w.seed,
      }))
    : null;

  const variants = Array.isArray(themeMgr?.VARIANTS)
    ? themeMgr.VARIANTS.map((v) => ({
        id: v.id,
        name: v.name,
        desc: v.desc || "",
      }))
    : null;

  const useWallpaperColors = wsPres
    ? wsPres.source === "wallpaper"
    : typeof themeMgr?.useWallpaperColors === "boolean"
      ? themeMgr.useWallpaperColors
      : source === "wallpaper";
  const rawCustomWp =
    wsPres && Object.prototype.hasOwnProperty.call(wsPres, "customWallpaperData")
      ? wsPres.customWallpaperData
      : getPrefString("mozaika.theme.wallpaperData", "");
  const customWallpaperData =
    (effectiveWsId === activeWsId && typeof themeMgr?.getCustomWallpaperPreviewUrl === "function"
      ? themeMgr.getCustomWallpaperPreviewUrl()
      : "") ||
    (rawCustomWp && gWallpaperDataUriCache.get(rawCustomWp)) ||
    rawCustomWp;
  const customWallpaperName =
    (wsPres?.customWallpaperName && String(wsPres.customWallpaperName).trim()) ||
    (effectiveWsId === activeWsId && typeof themeMgr?.getCustomWallpaperLabel === "function"
      ? themeMgr.getCustomWallpaperLabel()
      : "") ||
    themeMgr?.customWallpaperName ||
    getPrefString("mozaika.theme.wallpaperName", "");
  const hasCustomSpaceTheme =
    wsPres && typeof wsPres.hasCustomSpaceTheme === "boolean"
      ? wsPres.hasCustomSpaceTheme
      : Boolean(
          effectiveWsId !== "ws-default" &&
            (getPrefString(`mozaika.workspaces.theme.${effectiveWsId}`, "") ||
              getPrefString(`mozaika.workspaces.wallpaper.${effectiveWsId}`, ""))
        );

  const homeBlurCustom = getPrefBool("mozaika.home.blurCustom", false);
  const rawHomeBlurPct = getPrefInt("mozaika.home.blurIntensityPercent", blurPct);
  const homeBlurPct = Math.max(
    10,
    Math.min(100, Number.isFinite(rawHomeBlurPct) ? rawHomeBlurPct : blurPct)
  );
  const homeBlurIntensity =
    homeBlurPct <= 45 ? "subtle" : homeBlurPct >= 75 ? "deep" : "balanced";
  const rawHomeTintPct = getPrefInt("mozaika.home.blurTintPercent", 14);
  const homeBlurTintPct = Math.max(
    0,
    Math.min(45, Number.isFinite(rawHomeTintPct) ? rawHomeTintPct : 14)
  );
  const homeBlurEnabled = getPrefBool("mozaika.home.blurEnabled", blurEnabled);
  const homeBlur = {
    custom: homeBlurCustom,
    blurEnabled: homeBlurCustom ? homeBlurEnabled : blurEnabled,
    blurIntensity: homeBlurCustom ? homeBlurIntensity : blurIntensity,
    blurPct: homeBlurCustom ? homeBlurPct : blurPct,
    tintPct: homeBlurCustom ? homeBlurTintPct : 14,
  };

  // Resolve Live Wallpaper Effects strictly per Space (never leaking Snowfall across Spaces)
  let resolvedWsEffect = null;
  if (typeof themeMgr?.getWallpaperEffectForWorkspace === "function") {
    resolvedWsEffect = themeMgr.getWallpaperEffectForWorkspace(wsId || "ws-default");
  } else {
    const cleanEffectWs = String(wsId || "ws-default").trim() || "ws-default";
    let effectsMap = {};
    try {
      const rawMap = getPrefString("mozaika.wallpaper.effectsByWorkspace", "");
      if (rawMap) {
        const parsed = JSON.parse(rawMap);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) effectsMap = parsed;
      }
    } catch (_) {}
    if (Object.prototype.hasOwnProperty.call(effectsMap, cleanEffectWs) && effectsMap[cleanEffectWs]) {
      resolvedWsEffect = effectsMap[cleanEffectWs];
    } else if (cleanEffectWs === "ws-default") {
      resolvedWsEffect = {
        effect: getPrefString("mozaika.wallpaper.effect", "none"),
        intensity: getPrefString("mozaika.wallpaper.effectIntensity", "medium"),
        size: getPrefString("mozaika.wallpaper.effectSize", "medium"),
        wind: getPrefString("mozaika.wallpaper.effectWind", "breeze"),
      };
    } else {
      resolvedWsEffect = { effect: "none", intensity: "medium", size: "medium", wind: "breeze" };
    }
  }
  const rawWallpaperEffect = String(resolvedWsEffect?.effect || "none").trim().toLowerCase();
  const wallpaperEffect = ["none", "snowfall"].includes(rawWallpaperEffect)
    ? rawWallpaperEffect
    : "none";
  const rawWallpaperEffectIntensity = String(resolvedWsEffect?.intensity || "medium")
    .trim()
    .toLowerCase();
  const wallpaperEffectIntensity = ["light", "medium", "heavy", "storm"].includes(
    rawWallpaperEffectIntensity
  )
    ? rawWallpaperEffectIntensity
    : "medium";
  const rawWallpaperEffectSize = String(resolvedWsEffect?.size || "medium")
    .trim()
    .toLowerCase();
  const wallpaperEffectSize = ["small", "medium", "large"].includes(rawWallpaperEffectSize)
    ? rawWallpaperEffectSize
    : "medium";
  const rawWallpaperEffectWind = String(resolvedWsEffect?.wind || "breeze")
    .trim()
    .toLowerCase();
  const wallpaperEffectWind = ["calm", "breeze", "gust", "storm"].includes(rawWallpaperEffectWind)
    ? rawWallpaperEffectWind
    : "breeze";

  let effectiveWallpaperId = wallpaperId;
  let effectiveWallpaperUrl = rawWallpaperUrl;
  if (wsId && wsId !== "ws-default") {
    try {
      const wsWpRaw = getPrefString(`mozaika.workspaces.wallpaper.${wsId}`, "");
      if (wsWpRaw) {
        const wsWp = JSON.parse(wsWpRaw);
        if (wsWp && typeof wsWp === "object") {
          if (wsWp.wallpaperId) {
            effectiveWallpaperId = String(wsWp.wallpaperId);
          }
          if (wsWp.wallpaperUrl) {
            effectiveWallpaperUrl = String(wsWp.wallpaperUrl);
          } else if (wsWp.wallpaperId && wsWp.wallpaperId !== "custom") {
            const solidMatch = themeMgr?.getSolidWallpaperById?.(effectiveWallpaperId);
            effectiveWallpaperUrl =
              solidMatch && typeof themeMgr?.makeSolidWallpaperDataUri === "function"
                ? themeMgr.makeSolidWallpaperDataUri(solidMatch.color)
                : `resource://mozaika/src/browser/themes/wallpapers/${effectiveWallpaperId}.svg`;
          }
        }
      }
    } catch (_) {}
  }

  let payload = {
    workspaceId: effectiveWsId,
    workspaceName,
    hasCustomSpaceTheme,
    mode,
    isDark,
    blurEnabled,
    blurIntensity,
    blurPct,
    homeBlur,
    wallpaperId: effectiveWallpaperId,
    wallpaperUrl: effectiveWallpaperUrl,
    wallpaperEffect,
    wallpaperEffectIntensity,
    wallpaperEffectSize,
    wallpaperEffectWind,
    ambientGradient,
    wallpapers,
    colorPalettes,
    solidWallpapers,
    variants,
    useWallpaperColors,
    customWallpaperData,
    customWallpaperName,
    variant,
    source,
    seedHex,
    appearanceMode,
    cssVars,
  };

  if (effectiveWallpaperUrl && effectiveWallpaperUrl !== rawWallpaperUrl) {
    payload = applyContentWallpaperToThemePayload(payload, effectiveWallpaperUrl);
  }
  if (
    hasPersistentBackdrop &&
    effectiveWallpaperUrl &&
    gWallpaperDataUriCache.has(effectiveWallpaperUrl)
  ) {
    return applyContentWallpaperToThemePayload(
      payload,
      gWallpaperDataUriCache.get(effectiveWallpaperUrl)
    );
  }
  return payload;
}

export async function collectContentThemePayload(win, wsId = null) {
  let theme = collectThemePayload(win, wsId);
  const hasPersistent =
    theme.source === "wallpaper" ||
    String(theme.wallpaperId || "").startsWith("solid-") ||
    theme.wallpaperId === "custom";
  if (hasPersistent && theme.wallpaperUrl?.startsWith("file://")) {
    const resolved = await resolveContentWallpaperUrl(theme.wallpaperUrl);
    if (resolved && resolved !== theme.wallpaperUrl) {
      theme = applyContentWallpaperToThemePayload(theme, resolved);
    }
  }
  if (theme.customWallpaperData?.startsWith("file://")) {
    const resolvedCustom = await resolveContentWallpaperUrl(theme.customWallpaperData);
    if (resolvedCustom && resolvedCustom !== theme.customWallpaperData) {
      theme = { ...theme, customWallpaperData: resolvedCustom };
    }
  }
  return theme;
}

export function collectEssentialsPayload(win) {
  const ess = win?.gMozaikaEssentials || win?.gMozaikaPinPeek || null;
  if (!ess) {
    let rawApps = [];
    try {
      const json = getPrefString("mozaika.essentials.apps", "");
      if (json) rawApps = JSON.parse(json);
    } catch (_) {}
    return {
      enabled: getPrefBool("mozaika.essentials.enabled", true),
      apps: Array.isArray(rawApps)
        ? rawApps.map((a) => ({
            id: String(a.id || ""),
            title: String(a.title || ""),
            url: String(a.url || ""),
            icon: String(a.icon || ""),
            userContextId: Number(a.userContextId || 0),
            urlLockMode: String(a.urlLockMode || "inherit"),
            state: "dormant",
          }))
        : [],
    };
  }

  return {
    enabled: Boolean(ess.enabled),
    apps: (ess.apps || []).map((app) => {
      let state = "dormant";
      try {
        state = ess.getAppState ? ess.getAppState(app) : "dormant";
      } catch (_) {}
      return {
        id: String(app.id || ""),
        title: String(app.title || ""),
        url: String(app.url || ""),
        icon: String(app.icon || ""),
        userContextId: Number(app.userContextId || 0),
        urlLockMode: String(app.urlLockMode || "inherit"),
        state,
      };
    }),
  };
}

async function resolveIconToDataUri(iconUrl) {
  if (!iconUrl) return "";
  if (iconUrl.startsWith("data:")) return iconUrl;
  if (gIconCache.has(iconUrl)) {
    return gIconCache.get(iconUrl);
  }
  try {
    if (typeof fetch === "function") {
      const res = await fetch(iconUrl);
      if (res.ok) {
        const mime = res.headers?.get?.("content-type") || "image/png";
        const buf = new Uint8Array(await res.arrayBuffer());
        const dataUri = `data:${mime};base64,${bytesToBase64(buf)}`;
        if (gIconCache.size > 128) gIconCache.clear();
        gIconCache.set(iconUrl, dataUri);
        return dataUri;
      }
    }
  } catch (_) {}
  if (iconUrl.startsWith("chrome://") || iconUrl.startsWith("resource://")) {
    return iconUrl;
  }
  return "";
}

async function getSearchEnginesPayload(isPrivate = false, searchService = lazy.SearchService) {
  const cacheKey = isPrivate ? "private" : "normal";
  const canCache = Boolean(searchService && searchService === lazy.SearchService);
  if (canCache && gSearchEnginesCache[cacheKey]) {
    return gSearchEnginesCache[cacheKey];
  }
  try {
    if (!searchService) return { engines: [], currentEngine: null };
    await searchService.init();
    const visible = await searchService.getVisibleEngines();
    const defEngine = isPrivate
      ? await searchService.getDefaultPrivate()
      : await searchService.getDefault();

    const engines = await Promise.all(
      (visible || []).map(async (engine) => {
        let rawIcon = "";
        try {
          rawIcon = (await engine.getIconURL(32)) || (await engine.getIconURL()) || "";
        } catch (_) {}
        const iconDataUri = await resolveIconToDataUri(rawIcon);
        return {
          id: String(engine.id || engine.name || ""),
          name: String(engine.name || ""),
          iconDataUri,
          isDefault: Boolean(defEngine && engine.id === defEngine.id),
        };
      })
    );

    const currentEngine =
      engines.find((e) => e.isDefault) ||
      (defEngine
        ? {
            id: String(defEngine.id || defEngine.name || ""),
            name: String(defEngine.name || ""),
            iconDataUri: await resolveIconToDataUri(
              (await defEngine.getIconURL?.(32)) || (await defEngine.getIconURL?.()) || ""
            ),
            isDefault: true,
          }
        : engines[0] || null);

    const payload = { engines, currentEngine };
    if (canCache) {
      gSearchEnginesCache[cacheKey] = payload;
    }
    return payload;
  } catch (err) {
    console.warn("[MozaikaNewTabParent] getSearchEnginesPayload failed:", err);
    return { engines: [], currentEngine: null };
  }
}

async function queryPlacesSuggestions(query, limit = 4, placesUtils = lazy.PlacesUtils) {
  const q = String(query || "").trim();
  if (!q || !placesUtils?.promiseDBConnection) return [];
  try {
    const db = await placesUtils.promiseDBConnection();
    const escaped = q.replace(/[/%_]/g, "/$&");
    const likePattern = `%${escaped}%`;
    const sql = `
      SELECT h.url AS url,
             h.title AS title,
             h.frecency AS frecency,
             EXISTS(SELECT 1 FROM moz_bookmarks b WHERE b.fk = h.id AND b.type = 1) AS isBookmark,
             (SELECT b.title FROM moz_bookmarks b
              WHERE b.fk = h.id AND b.type = 1 AND b.title NOTNULL
              ORDER BY b.lastModified DESC LIMIT 1) AS btitle
      FROM moz_places h
      WHERE (
          h.title LIKE :q ESCAPE '/'
          OR h.url LIKE :q ESCAPE '/'
          OR EXISTS(
            SELECT 1 FROM moz_bookmarks b
            WHERE b.fk = h.id AND b.type = 1 AND b.title LIKE :q ESCAPE '/'
          )
        )
        AND h.url NOT LIKE :placePrefix
        AND h.url NOT LIKE :aboutPrefix
        AND (
          (h.hidden = 0 AND h.frecency <> 0)
          OR EXISTS(SELECT 1 FROM moz_bookmarks b WHERE b.fk = h.id AND b.type = 1)
        )
      ORDER BY isBookmark DESC, h.frecency DESC, h.last_visit_date DESC
      LIMIT :limit
    `;
    const rows = await db.executeCached(sql, {
      q: likePattern,
      placePrefix: "place:%",
      aboutPrefix: "about:%",
      limit,
    });
    const results = await Promise.all(
      rows.map(async (row) => {
        const url = String(row.getResultByName("url") || "");
        const btitle = row.getResultByName("btitle");
        const title = String(btitle || row.getResultByName("title") || url);
        const isBookmark = Boolean(row.getResultByName("isBookmark"));
        let iconDataUri = "";
        try {
          if (placesUtils.favicons?.getFaviconForPage && typeof Services !== "undefined") {
            const fav = await placesUtils.favicons.getFaviconForPage(
              Services.io.newURI(url),
              32
            );
            if (fav?.rawData?.length) {
              const mime = fav.mimeType || "image/png";
              iconDataUri = `data:${mime};base64,${bytesToBase64(fav.rawData)}`;
            }
          }
        } catch (_) {}
        return {
          title,
          url,
          isBookmark,
          kind: isBookmark ? "bookmark" : "history",
          iconDataUri,
        };
      })
    );
    return results;
  } catch (err) {
    console.warn("[MozaikaNewTabParent] queryPlacesSuggestions failed:", err);
    return [];
  }
}

function getHomeStatePath() {
  if (typeof PathUtils === "undefined" || !PathUtils.profileDir) return "";
  return PathUtils.join(PathUtils.profileDir, HOME_STATE_FILE);
}

function getHomeStateBackupPath() {
  if (typeof PathUtils === "undefined" || !PathUtils.profileDir) return "";
  return PathUtils.join(PathUtils.profileDir, HOME_STATE_BACKUP_FILE);
}

function getHomeStatePrevPath() {
  if (typeof PathUtils === "undefined" || !PathUtils.profileDir) return "";
  return PathUtils.join(PathUtils.profileDir, HOME_STATE_PREV_FILE);
}

function getHomeStateCorruptPath() {
  if (typeof PathUtils === "undefined" || !PathUtils.profileDir) return "";
  return PathUtils.join(PathUtils.profileDir, HOME_STATE_CORRUPT_FILE);
}

export function resolveWorkspaceIdForBrowser(browser, win) {
  try {
    const gBrowser = win?.gBrowser;
    const tab =
      (browser && typeof gBrowser?.getTabForBrowser === "function"
        ? gBrowser.getTabForBrowser(browser)
        : null) ||
      (browser && Array.isArray(gBrowser?.tabs)
        ? gBrowser.tabs.find((t) => t?.linkedBrowser === browser)
        : null) ||
      null;
    const fromTab =
      tab?.getAttribute?.("mozaika-ws") ||
      tab?._mozaikaWorkspaceId ||
      win?.gMozaikaSpatial?.getTabWorkspaceId?.(tab, { preferSessionStore: true }) ||
      win?.gMozaikaSpatial?.inferWorkspaceIdFromTab?.(tab) ||
      "";
    if (fromTab) return String(fromTab);

    const fromSpatial = win?.gMozaikaSpatial?.getActiveWorkspaceId?.() || "";
    if (fromSpatial) return String(fromSpatial);

    const fromRoot = win?.document?.documentElement?.getAttribute?.("mozaika-active-workspace") || "";
    if (fromRoot) return String(fromRoot);

    const fromPref = getPrefString("mozaika.workspaces.active", "");
    if (fromPref) return String(fromPref);
  } catch (_) {}
  return "ws-default";
}

function isValidHomeStoreObject(obj) {
  return Boolean(obj && typeof obj === "object" && !Array.isArray(obj) && Object.keys(obj).length > 0);
}

function stripLargeDataUrisInPage(page) {
  if (!page || typeof page !== "object") return page;
  const items = Array.isArray(page.items) ? page.items : [];
  return {
    ...page,
    items: items.map((item) => {
      if (!item || typeof item !== "object") return item;
      const cloned = { ...item };
      if (cloned.app && typeof cloned.app === "object") {
        const icon = String(cloned.app.icon || "");
        if (icon.startsWith("data:") && icon.length > 1024) {
          cloned.app = { ...cloned.app, icon: "" };
        }
      }
      if (Array.isArray(cloned.apps)) {
        cloned.apps = cloned.apps.map((app) => {
          if (!app || typeof app !== "object") return app;
          const icon = String(app.icon || "");
          if (icon.startsWith("data:") && icon.length > 1024) {
            return { ...app, icon: "" };
          }
          return app;
        });
      }
      return cloned;
    }),
  };
}

function createSlimPrefBackupJson(fullStore) {
  try {
    const raw = JSON.stringify(fullStore);
    if (raw.length <= MAX_PREF_BACKUP_BYTES) {
      return raw;
    }
    const slimmed = { ...fullStore };
    if (Array.isArray(slimmed.pages)) {
      slimmed.pages = slimmed.pages.map(stripLargeDataUrisInPage);
    }
    if (slimmed.workspaces && typeof slimmed.workspaces === "object") {
      const nextWs = {};
      for (const [k, wsVal] of Object.entries(slimmed.workspaces)) {
        if (!wsVal || typeof wsVal !== "object") {
          nextWs[k] = wsVal;
          continue;
        }
        nextWs[k] = Array.isArray(wsVal.pages)
          ? { ...wsVal, pages: wsVal.pages.map(stripLargeDataUrisInPage) }
          : { ...wsVal };
      }
      slimmed.workspaces = nextWs;
    }
    const slimJson = JSON.stringify(slimmed);
    return slimJson.length <= MAX_PREF_BACKUP_BYTES ? slimJson : null;
  } catch (_) {
    return null;
  }
}

async function safeWriteJsonFile(filePath, jsonText) {
  if (!filePath || typeof IOUtils === "undefined" || typeof IOUtils.writeUTF8 !== "function") {
    return;
  }
  const tmpPath = `${filePath}.${++gHomeWriteSeq}.${Date.now()}.tmp`;
  await IOUtils.writeUTF8(filePath, jsonText, { tmpPath });
}

async function readJsonFileWithRetry(filePath, attempts = 3) {
  if (!filePath || typeof IOUtils === "undefined") {
    return { status: "missing" };
  }
  let exists = false;
  try {
    exists = Boolean(await IOUtils.exists(filePath));
  } catch (err) {
    return { status: "error", error: err };
  }
  if (!exists) {
    return { status: "missing" };
  }
  let lastError = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const text = await IOUtils.readUTF8(filePath);
      if (!text || !text.trim()) {
        return { status: "corrupt", rawText: text || "" };
      }
      try {
        const parsed = JSON.parse(text);
        if (isValidHomeStoreObject(parsed)) {
          return { status: "ok", data: parsed, jsonText: text };
        }
        return { status: "corrupt", rawText: text };
      } catch (_) {
        return { status: "corrupt", rawText: text };
      }
    } catch (err) {
      lastError = err;
      if (i + 1 < attempts && typeof setTimeout === "function") {
        await new Promise((r) => setTimeout(r, 25 * (i + 1)));
      }
    }
  }
  return { status: "error", error: lastError };
}

async function statHomeStoreFile(filePath) {
  if (!filePath || typeof IOUtils === "undefined" || typeof IOUtils.stat !== "function") {
    return null;
  }
  try {
    const info = await IOUtils.stat(filePath);
    if (!info) return null;
    return {
      size: Number(info.size ?? -1),
      lastModified: Number(info.lastModified ?? -1),
    };
  } catch (_) {
    return null;
  }
}

async function readRawHomeStoreDetailed() {
  const filePath = getHomeStatePath();
  const backupPath = getHomeStateBackupPath();
  const prevPath = getHomeStatePrevPath();

  const currentStat = await statHomeStoreFile(filePath);
  if (
    filePath &&
    currentStat &&
    gCachedHomeStore.path === filePath &&
    gCachedHomeStore.data &&
    gCachedHomeStore.stat &&
    gCachedHomeStore.stat.size === currentStat.size &&
    gCachedHomeStore.stat.lastModified === currentStat.lastModified
  ) {
    return {
      status: "ok",
      data: cloneStoreData(gCachedHomeStore.data),
      source: gCachedHomeStore.source || "cache",
      recovered: false,
      readError: false,
    };
  }

  const primary = await readJsonFileWithRetry(filePath, 3);
  if (primary.status === "ok") {
    const postStat = currentStat || (await statHomeStoreFile(filePath));
    gCachedHomeStore = {
      path: filePath || "",
      data: cloneStoreData(primary.data),
      source: "primary",
      stat: postStat,
    };
    return { status: "ok", data: primary.data, source: "primary", recovered: false, readError: false };
  }

  let sawDiskError = primary.status === "error" || primary.status === "corrupt";
  let recovered = null;
  let source = "none";

  for (const [candName, candPath] of [
    ["backup", backupPath],
    ["prev", prevPath],
  ]) {
    if (!candPath) continue;
    const res = await readJsonFileWithRetry(candPath, 2);
    if (res.status === "ok") {
      recovered = res.data;
      source = candName;
      break;
    }
    if (res.status === "error" || res.status === "corrupt") {
      sawDiskError = true;
    }
  }

  if (!recovered) {
    try {
      const prefJson = getPrefString(HOME_STATE_PREF_BACKUP, "");
      if (prefJson && prefJson.trim()) {
        const parsed = JSON.parse(prefJson);
        if (isValidHomeStoreObject(parsed)) {
          recovered = parsed;
          source = "pref";
        }
      }
    } catch (_) {}
  }

  if (recovered) {
    if (primary.status === "corrupt" && typeof primary.rawText === "string") {
      try {
        const corruptPath = getHomeStateCorruptPath();
        if (corruptPath) {
          await safeWriteJsonFile(corruptPath, primary.rawText);
        }
      } catch (_) {}
    }
    try {
      if (filePath) {
        await safeWriteJsonFile(filePath, JSON.stringify(recovered));
      }
    } catch (_) {}
    const healedStat = await statHomeStoreFile(filePath);
    gCachedHomeStore = {
      path: filePath || "",
      data: cloneStoreData(recovered),
      source,
      stat: healedStat,
    };
    return { status: "ok", data: recovered, source, recovered: true, readError: false };
  }

  clearHomeStoreCache();
  if (sawDiskError) {
    return { status: "error", data: null, source: "none", recovered: false, readError: true };
  }
  return { status: "missing", data: null, source: "none", recovered: false, readError: false };
}

async function readRawHomeStore() {
  const res = await readRawHomeStoreDetailed();
  return res.status === "ok" ? res.data : null;
}

function extractWorkspaceHomeState(raw, wsId = "ws-default") {
  if (!raw || typeof raw !== "object") return null;
  const targetWs = String(wsId || "ws-default").trim() || "ws-default";
  if (
    raw.workspaces &&
    typeof raw.workspaces === "object" &&
    raw.workspaces[targetWs] &&
    typeof raw.workspaces[targetWs] === "object"
  ) {
    return { ...raw.workspaces[targetWs] };
  }
  if (targetWs === "ws-default") {
    const rootClone = { ...raw };
    delete rootClone.workspaces;
    delete rootClone.workspaceWallpapers;
    return Object.keys(rootClone).length > 0 ? rootClone : null;
  }
  return null;
}

export async function readPersistedHomeStateDetailed(wsId = "ws-default") {
  return withHomeStoreLock(async () => {
    const detailed = await readRawHomeStoreDetailed();
    if (detailed.status !== "ok" || !detailed.data) {
      return {
        homeState: null,
        readError: Boolean(detailed.readError),
        source: detailed.source || "none",
        recovered: false,
      };
    }
    return {
      homeState: extractWorkspaceHomeState(detailed.data, wsId),
      readError: false,
      source: detailed.source,
      recovered: Boolean(detailed.recovered),
    };
  });
}

export async function readPersistedHomeState(wsId = "ws-default") {
  const res = await readPersistedHomeStateDetailed(wsId);
  return res.homeState;
}

async function rotateHomeStateBackupsBeforeWrite(previousData) {
  const backupPath = getHomeStateBackupPath();
  const prevPath = getHomeStatePrevPath();
  try {
    if (backupPath && prevPath && typeof IOUtils !== "undefined" && (await IOUtils.exists(backupPath))) {
      const prevRes = await readJsonFileWithRetry(backupPath, 1);
      if (prevRes.status === "ok" && prevRes.jsonText) {
        await safeWriteJsonFile(prevPath, prevRes.jsonText);
      }
    }
  } catch (_) {}
  try {
    if (backupPath && isValidHomeStoreObject(previousData)) {
      await safeWriteJsonFile(backupPath, JSON.stringify(previousData));
    }
  } catch (_) {}
}

export async function writePersistedHomeState(homeState, wsId = "ws-default", options = {}) {
  return withHomeStoreLock(async () => {
    const targetWs = String(wsId || "ws-default").trim() || "ws-default";
    const existing = await readRawHomeStoreDetailed();
    if (existing.status === "error") {
      console.warn(
        "[MozaikaNewTabParent] Refusing to overwrite mozaika-home-state.json after disk read error."
      );
      return { ok: false, blocked: "read-error", homeState: null, workspaceId: targetWs };
    }

    const existingRaw = existing.status === "ok" && existing.data ? existing.data : {};
    const workspacesMap =
      existingRaw.workspaces && typeof existingRaw.workspaces === "object"
        ? { ...existingRaw.workspaces }
        : {};

    if (!workspacesMap["ws-default"]) {
      const legacyRoot = { ...existingRaw };
      delete legacyRoot.workspaces;
      delete legacyRoot.workspaceWallpapers;
      if (Object.keys(legacyRoot).length > 0) {
        workspacesMap["ws-default"] = legacyRoot;
      }
    }

    const existingWsState = workspacesMap[targetWs];
    if (
      options?.isAutoSeed === true &&
      existingWsState &&
      typeof existingWsState === "object" &&
      ((Array.isArray(existingWsState.pages) && existingWsState.pages.length > 0) ||
        Object.keys(existingWsState).length > 0)
    ) {
      return {
        ok: true,
        preservedExisting: true,
        homeState: { ...existingWsState },
        workspaceId: targetWs,
      };
    }

    const prevRev = Number(existingWsState?.rev) || 0;
    const cleanState = { ...homeState };
    delete cleanState.workspaces;
    delete cleanState.workspaceWallpapers;
    cleanState.rev = Math.max(Number(cleanState.rev) || 0, prevRev + 1);
    workspacesMap[targetWs] = cleanState;

    const defaultRoot =
      targetWs === "ws-default" ? cleanState : workspacesMap["ws-default"] || {};
    const fullStore = {
      ...defaultRoot,
      workspaces: workspacesMap,
    };
    if (existingRaw.workspaceWallpapers && typeof existingRaw.workspaceWallpapers === "object") {
      fullStore.workspaceWallpapers = existingRaw.workspaceWallpapers;
    }

    const json = JSON.stringify(fullStore);
    const filePath = getHomeStatePath();
    if (existing.status === "ok" && isValidHomeStoreObject(existingRaw)) {
      await rotateHomeStateBackupsBeforeWrite(existingRaw);
    }
    if (filePath && typeof IOUtils !== "undefined") {
      await safeWriteJsonFile(filePath, json);
      const writtenStat = await statHomeStoreFile(filePath);
      gCachedHomeStore = {
        path: filePath,
        data: cloneStoreData(fullStore),
        source: "primary",
        stat: writtenStat,
      };
    }
    try {
      const backupPath = getHomeStateBackupPath();
      if (
        backupPath &&
        typeof IOUtils !== "undefined" &&
        typeof IOUtils.exists === "function" &&
        !(await IOUtils.exists(backupPath))
      ) {
        await safeWriteJsonFile(backupPath, json);
      }
    } catch (_) {}

    try {
      if (typeof Services !== "undefined" && Services.prefs) {
        const slimPref = createSlimPrefBackupJson(fullStore);
        if (slimPref) {
          Services.prefs.setStringPref(HOME_STATE_PREF_BACKUP, slimPref);
        }
        if (targetWs === "ws-default" && cleanState && typeof cleanState === "object") {
          gSuppressLayoutPrefBroadcast = true;
          try {
            if (VALID_GRID_PRESETS.has(cleanState.gridPreset)) {
              Services.prefs.setStringPref("mozaika.home.gridPreset", cleanState.gridPreset);
            }
            if (VALID_ICON_SIZES.has(cleanState.iconSize)) {
              Services.prefs.setStringPref("mozaika.home.iconSize", cleanState.iconSize);
            }
            if (VALID_SEARCH_POSITIONS.has(cleanState.searchPosition)) {
              Services.prefs.setStringPref("mozaika.home.searchPosition", cleanState.searchPosition);
            }
          } finally {
            gSuppressLayoutPrefBroadcast = false;
          }
        }
      }
    } catch (_) {}

    return { ok: true, homeState: cleanState, workspaceId: targetWs };
  });
}

export async function prunePersistedWorkspaceHomeStates(validWorkspaceIds = []) {
  return withHomeStoreLock(async () => {
    const valid = new Set(
      (Array.isArray(validWorkspaceIds) ? validWorkspaceIds : [])
        .map((id) => String(id || "").trim())
        .filter(Boolean)
    );
    valid.add("ws-default");

    const existing = await readRawHomeStoreDetailed();
    if (existing.status !== "ok" || !existing.data) return false;
    const existingRaw = existing.data;

    let changed = false;
    const workspacesMap =
      existingRaw.workspaces && typeof existingRaw.workspaces === "object"
        ? { ...existingRaw.workspaces }
        : {};
    if (!workspacesMap["ws-default"]) {
      const legacyRoot = { ...existingRaw };
      delete legacyRoot.workspaces;
      delete legacyRoot.workspaceWallpapers;
      if (Object.keys(legacyRoot).length > 0) {
        workspacesMap["ws-default"] = legacyRoot;
      }
    }

    for (const key of Object.keys(workspacesMap)) {
      if (!valid.has(key)) {
        delete workspacesMap[key];
        changed = true;
      }
    }

    let nextWpMap = existingRaw.workspaceWallpapers;
    if (nextWpMap && typeof nextWpMap === "object") {
      nextWpMap = { ...nextWpMap };
      for (const key of Object.keys(nextWpMap)) {
        if (!valid.has(key)) {
          delete nextWpMap[key];
          changed = true;
        }
      }
    }

    if (!changed) return false;

    const defaultRoot = workspacesMap["ws-default"] || {};
    const fullStore = {
      ...defaultRoot,
      workspaces: workspacesMap,
    };
    if (nextWpMap && Object.keys(nextWpMap).length > 0) {
      fullStore.workspaceWallpapers = nextWpMap;
    }

    const json = JSON.stringify(fullStore);
    const filePath = getHomeStatePath();
    await rotateHomeStateBackupsBeforeWrite(existingRaw);
    if (filePath && typeof IOUtils !== "undefined") {
      await safeWriteJsonFile(filePath, json);
      const writtenStat = await statHomeStoreFile(filePath);
      gCachedHomeStore = {
        path: filePath,
        data: cloneStoreData(fullStore),
        source: "primary",
        stat: writtenStat,
      };
    }
    try {
      if (typeof Services !== "undefined" && Services.prefs) {
        const slimPref = createSlimPrefBackupJson(fullStore);
        if (slimPref) {
          Services.prefs.setStringPref(HOME_STATE_PREF_BACKUP, slimPref);
        }
      }
    } catch (_) {}
    return true;
  });
}

function isSafeNavigationUrl(urlStr, { allowAbout = true } = {}) {
  try {
    const u = new URL(String(urlStr || "").trim());
    if (u.protocol === "http:" || u.protocol === "https:") return true;
    if (allowAbout && u.protocol === "about:" && u.href !== "about:crashcontent") return true;
    return false;
  } catch (_) {
    return false;
  }
}

function computeThemePayloadSignature(payload) {
  if (!payload || typeof payload !== "object") return "";
  const wpUrl = String(payload.wallpaperUrl || "");
  const wpHash =
    wpUrl.length > 160
      ? `${wpUrl.length}:${wpUrl.slice(0, 64)}:${wpUrl.slice(-48)}`
      : wpUrl;
  const hb = payload.homeBlur || {};
  return [
    payload.workspaceId || "ws-default",
    payload.mode || "",
    payload.isDark ? "1" : "0",
    payload.source || "",
    payload.variant || "",
    payload.seedHex || "",
    payload.appearanceMode || "",
    payload.wallpaperId || "",
    wpHash,
    payload.blurEnabled ? "1" : "0",
    payload.blurIntensity || "",
    payload.blurPct ?? "",
    hb.custom ? "1" : "0",
    hb.blurEnabled ? "1" : "0",
    hb.blurPct ?? "",
    hb.tintPct ?? "",
    payload.wallpaperEffect || "none",
    payload.wallpaperEffectIntensity || "",
    payload.wallpaperEffectSize || "",
    payload.wallpaperEffectWind || "",
    payload.gridPreset || "",
    payload.iconSize || "",
    payload.searchPosition || "",
  ].join("|");
}

export async function broadcastThemeForWorkspace(win, wsId = null, { force = false, explicitLayoutChange = false } = {}) {
  if (gActiveParents.size === 0) return;
  const gridPreset = getGridPreset();
  const iconSize = getIconSize();
  const searchPosition = getSearchPosition();
  const targetWsFilter = wsId ? String(wsId) : null;

  const actorsByWs = new Map();
  for (const actor of gActiveParents) {
    try {
      if (actor.browsingContext?.isDiscarded) continue;
      const { browser: actBrowser, win: actWin } = actor._getBrowserAndWindow();
      const actWsId = String(resolveWorkspaceIdForBrowser(actBrowser, actWin || win) || "ws-default");
      if (targetWsFilter && actWsId !== targetWsFilter) continue;
      if (!actorsByWs.has(actWsId)) actorsByWs.set(actWsId, { win: actWin || win, actors: [] });
      actorsByWs.get(actWsId).actors.push(actor);
    } catch (_) {}
  }

  for (const [actWsId, group] of actorsByWs.entries()) {
    try {
      const theme = await collectContentThemePayload(group.win, actWsId);
      const payload = {
        ...theme,
        gridPreset,
        iconSize,
        searchPosition,
        ...(explicitLayoutChange ? { explicitLayoutChange: true } : {}),
      };
      const sig = computeThemePayloadSignature(payload);
      for (const actor of group.actors) {
        try {
          if (actor.browsingContext?.isDiscarded) continue;
          if (!force && !explicitLayoutChange && actor._lastThemeSignature === sig) {
            continue;
          }
          actor._lastThemeSignature = sig;
          actor.sendAsyncMessage("ThemeUpdated", payload);
        } catch (_) {}
      }
    } catch (_) {}
  }
}

let gThemeBroadcastExplicitLayout = false;
function scheduleBroadcastThemeUpdated({ explicitLayoutChange = false } = {}) {
  if (explicitLayoutChange) {
    gThemeBroadcastExplicitLayout = true;
  }
  if (gThemeBroadcastTimer || typeof Services === "undefined") return;
  const run = async () => {
    gThemeBroadcastTimer = null;
    const hadExplicitLayout = gThemeBroadcastExplicitLayout;
    gThemeBroadcastExplicitLayout = false;
    if (gActiveParents.size === 0) return;
    const win = getPrimaryBrowserWindow();
    await broadcastThemeForWorkspace(win, null, {
      force: false,
      explicitLayoutChange: hadExplicitLayout,
    });
  };
  if (typeof setTimeout === "function") {
    gThemeBroadcastTimer = setTimeout(run, 16);
  } else {
    Services.tm.dispatchToMainThread(run);
  }
}

function scheduleBroadcastEssentialsUpdated() {
  if (gEssentialsBroadcastTimer || typeof Services === "undefined") return;
  const run = () => {
    gEssentialsBroadcastTimer = null;
    if (gActiveParents.size === 0) return;
    const win = getPrimaryBrowserWindow();
    const payload = collectEssentialsPayload(win);
    MozaikaNewTabParent.broadcast("EssentialsUpdated", payload);
  };
  if (typeof setTimeout === "function") {
    gEssentialsBroadcastTimer = setTimeout(run, 16);
  } else {
    Services.tm.dispatchToMainThread(run);
  }
}

function scheduleBroadcastEnginesUpdated() {
  gSearchEnginesCache.normal = null;
  gSearchEnginesCache.private = null;
  if (gEnginesBroadcastTimer || typeof Services === "undefined") return;
  const run = async () => {
    gEnginesBroadcastTimer = null;
    if (gActiveParents.size === 0) return;
    const payload = await getSearchEnginesPayload(false);
    MozaikaNewTabParent.broadcast("EnginesUpdated", payload);
  };
  if (typeof setTimeout === "function") {
    gEnginesBroadcastTimer = setTimeout(run, 16);
  } else {
    Services.tm.dispatchToMainThread(run);
  }
}

const gGlobalObserver = {
  observe(subject, topic, data) {
    if (topic === "lightweight-theme-styling-update") {
      scheduleBroadcastThemeUpdated();
      return;
    }
    if (topic === "browser-search-engine-modified") {
      gSearchEnginesCache.normal = null;
      gSearchEnginesCache.private = null;
      scheduleBroadcastEnginesUpdated();
      return;
    }
    if (topic === "nsPref:changed" && typeof data === "string") {
      const isLayoutPref =
        data.startsWith("mozaika.home.gridPreset") ||
        data.startsWith("mozaika.home.iconSize") ||
        data.startsWith("mozaika.home.searchPosition");
      if (isLayoutPref && gSuppressLayoutPrefBroadcast) {
        return;
      }
      if (
        data.startsWith("mozaika.theme.") ||
        isLayoutPref ||
        data.startsWith("mozaika.home.blur") ||
        data.startsWith("mozaika.wallpaper.") ||
        data === "browser.theme.toolbar-theme" ||
        data === "layout.css.prefers-color-scheme.content-override" ||
        data === "extensions.activeThemeID"
      ) {
        scheduleBroadcastThemeUpdated({ explicitLayoutChange: isLayoutPref });
      } else if (data.startsWith("mozaika.essentials.")) {
        scheduleBroadcastEssentialsUpdated();
      }
    }
  },
};

function ensureGlobalObservers() {
  if (gGlobalObserversInit || typeof Services === "undefined") return;
  gGlobalObserversInit = true;
  try {
    Services.obs?.addObserver?.(gGlobalObserver, "lightweight-theme-styling-update");
    Services.obs?.addObserver?.(gGlobalObserver, "browser-search-engine-modified");
    Services.prefs?.addObserver?.("mozaika.theme.", gGlobalObserver);
    Services.prefs?.addObserver?.("mozaika.home.", gGlobalObserver);
    Services.prefs?.addObserver?.("mozaika.wallpaper.", gGlobalObserver);
    Services.prefs?.addObserver?.("mozaika.essentials.", gGlobalObserver);
    Services.prefs?.addObserver?.("browser.theme.toolbar-theme", gGlobalObserver);
    Services.prefs?.addObserver?.(
      "layout.css.prefers-color-scheme.content-override",
      gGlobalObserver
    );
    Services.prefs?.addObserver?.("extensions.activeThemeID", gGlobalObserver);
    const mediaMgr = MozaikaNewTabParent._testDeps?.MediaManager || lazy.MozaikaMediaManager;
    if (typeof mediaMgr?.subscribe === "function" && !gGlobalObserver._mediaUnsub) {
      gGlobalObserver._mediaUnsub = mediaMgr.subscribe((snapshot) => {
        if (gActiveParents.size > 0) {
          MozaikaNewTabParent.broadcast("MediaStateUpdated", snapshot);
        }
      });
    }
  } catch (_) {}
}

export class MozaikaNewTabParent extends ActorParentBase {
  static _testDeps = null;

  static broadcast(name, data, { exclude = null, workspaceId = null } = {}) {
    for (const actor of gActiveParents) {
      if (actor === exclude) continue;
      try {
        if (actor.browsingContext?.isDiscarded) continue;
        if (workspaceId) {
          const { browser: actBrowser, win: actWin } = actor._getBrowserAndWindow();
          const actWsId = resolveWorkspaceIdForBrowser(actBrowser, actWin);
          if (actWsId !== workspaceId) continue;
        }
        actor.sendAsyncMessage(name, data);
      } catch (_) {}
    }
  }

  constructor() {
    super();
    this._suggestionController = null;
    gActiveParents.add(this);
    ensureGlobalObservers();
  }

  didDestroy() {
    gActiveParents.delete(this);
    try {
      this._suggestionController?.stop?.();
    } catch (_) {}
    this._suggestionController = null;
  }

  _getBrowserAndWindow() {
    const browser = this.browsingContext?.top?.embedderElement || null;
    const win = browser?.ownerGlobal || getPrimaryBrowserWindow();
    return { browser, win };
  }

  _getDeps() {
    const overrides = MozaikaNewTabParent._testDeps || {};
    return {
      SearchService: overrides.SearchService || lazy.SearchService,
      SearchSuggestionController:
        overrides.SearchSuggestionController || lazy.SearchSuggestionController,
      FormHistory: overrides.FormHistory || lazy.FormHistory,
      DEFAULT_FORM_HISTORY_PARAM:
        overrides.DEFAULT_FORM_HISTORY_PARAM ||
        lazy.DEFAULT_FORM_HISTORY_PARAM ||
        "searchbar-history",
      PlacesUtils: overrides.PlacesUtils || lazy.PlacesUtils,
      PrivateBrowsingUtils: overrides.PrivateBrowsingUtils || lazy.PrivateBrowsingUtils,
      WidgetHost: overrides.WidgetHost || lazy.MozaikaHomeWidgetHost,
      MediaManager: overrides.MediaManager || lazy.MozaikaMediaManager,
    };
  }

  async receiveMessage(message) {
    const { browser, win } = this._getBrowserAndWindow();
    const name = message?.name || "";
    const data = message?.data || {};

    // Backward-compatible legacy fire-and-forget messages for stock customize menu
    if (name === "SetVariant") {
      const variant = data?.variant;
      if (variant && win?.gMozaikaTheme) {
        win.gMozaikaTheme.setVariant(variant);
      }
      return null;
    }
    if (name === "RequestThemeSync") {
      if (win?.gMozaikaTheme) {
        win.gMozaikaTheme.syncWithNewTabWallpaper();
      }
      return null;
    }

    if (!name.startsWith("MozaikaHome:")) {
      return null;
    }

    const action = name.slice("MozaikaHome:".length);
    return this.handleHomeAction(action, data, { browser, win });
  }

  async handleHomeAction(action, data, { browser, win }) {
    const deps = this._getDeps();
    const isPrivate = Boolean(
      browser && deps.PrivateBrowsingUtils?.isBrowserPrivate?.(browser)
    );

    switch (action) {
      case "GetInitialState": {
        const wsId = String(data?.workspaceId || resolveWorkspaceIdForBrowser(browser, win));
        const homeStatePromise = readPersistedHomeStateDetailed(wsId);
        const themePromise = collectContentThemePayload(win, wsId);
        const enginesPromise = getSearchEnginesPayload(isPrivate, deps.SearchService);
        const widgetsPromise =
          deps.WidgetHost?.listWidgets?.().catch(() => []) || Promise.resolve([]);

        const [homeStateRes, theme, enginesRace, widgetsRace] = await Promise.all([
          homeStatePromise,
          themePromise,
          raceWithDeadline(enginesPromise, 120),
          raceWithDeadline(widgetsPromise, 120),
        ]);

        let engines = [];
        let currentEngine = null;
        if (enginesRace.settled && !enginesRace.error && enginesRace.value) {
          engines = enginesRace.value.engines || [];
          currentEngine = enginesRace.value.currentEngine ?? null;
        } else if (!enginesRace.settled) {
          enginesPromise
            .then((payload) => {
              if (gActiveParents.has(this) && payload) {
                try {
                  this.sendAsyncMessage("EnginesUpdated", payload);
                } catch (_) {}
              }
            })
            .catch(() => {});
        }

        let widgets = [];
        if (widgetsRace.settled && !widgetsRace.error && Array.isArray(widgetsRace.value)) {
          widgets = widgetsRace.value;
        } else if (!widgetsRace.settled) {
          widgetsPromise
            .then((list) => {
              if (gActiveParents.has(this) && Array.isArray(list)) {
                try {
                  this.sendAsyncMessage("WidgetsUpdated", { widgets: list });
                } catch (_) {}
              }
            })
            .catch(() => {});
        }

        const gridPreset = getGridPreset();
        const iconSize = getIconSize();
        const searchPosition = getSearchPosition();
        this._lastThemeSignature = computeThemePayloadSignature({
          ...theme,
          gridPreset,
          iconSize,
          searchPosition,
        });
        const essentials = collectEssentialsPayload(win);
        return {
          homeEnabled: getPrefBool("mozaika.home.enabled", true),
          autoFocusSearch: getAutoFocusSearch(),
          workspaceId: wsId,
          gridPreset,
          iconSize,
          searchPosition,
          theme,
          essentials,
          engines,
          currentEngine,
          homeState: homeStateRes?.homeState ?? null,
          homeStateReadError: Boolean(homeStateRes?.readError),
          widgets,
        };
      }

      case "SaveHomeState": {
        const homeState = data?.homeState !== undefined ? data.homeState : data;
        if (!homeState || typeof homeState !== "object") {
          throw new Error("SaveHomeState requires a valid homeState object");
        }
        const wsId = String(
          data?.workspaceId ||
            homeState?.workspaceId ||
            resolveWorkspaceIdForBrowser(browser, win)
        );
        const isAutoSeed = Boolean(data?.isAutoSeed);
        const writeRes = await writePersistedHomeState(homeState, wsId, { isAutoSeed });
        if (writeRes?.blocked === "read-error") {
          return { ok: false, blocked: "read-error", workspaceId: wsId };
        }
        if (writeRes?.preservedExisting) {
          return {
            ok: true,
            preservedExisting: true,
            homeState: writeRes.homeState,
            workspaceId: wsId,
          };
        }
        const savedState = writeRes?.homeState || homeState;
        MozaikaNewTabParent.broadcast(
          "HomeStateUpdated",
          { homeState: savedState, workspaceId: wsId },
          { exclude: this, workspaceId: wsId }
        );
        return { ok: true, homeState: savedState, workspaceId: wsId };
      }

      case "GetSearchSuggestions": {
        const searchString = String(data?.searchString || "");
        const trimmed = searchString.trim();
        if (!trimmed) {
          return {
            engineName: String(data?.engineName || ""),
            remote: [],
            local: [],
            places: [],
          };
        }

        const SearchService = deps.SearchService;
        const Controller = deps.SearchSuggestionController;
        await SearchService.init();

        let engine = null;
        if (data?.engineId && typeof SearchService.getEngineById === "function") {
          engine = SearchService.getEngineById(data.engineId);
        }
        if (!engine && data?.engineName) {
          engine = SearchService.getEngineByName(data.engineName);
        }
        if (!engine) {
          engine = isPrivate
            ? await SearchService.getDefaultPrivate()
            : await SearchService.getDefault();
        }

        if (!this._suggestionController && Controller) {
          this._suggestionController = new Controller();
        }

        const suggestionPromise = (async () => {
          if (!engine || !this._suggestionController) {
            return { local: [], remote: [] };
          }
          const offersSuggestions =
            typeof Controller.engineOffersSuggestions === "function"
              ? Controller.engineOffersSuggestions(engine, false)
              : true;
          try {
            const res = await this._suggestionController.fetch({
              searchString: trimmed,
              inPrivateBrowsing: isPrivate,
              engine,
              maxLocalResults: offersSuggestions ? 3 : 6,
              maxRemoteResults: offersSuggestions ? 6 : 0,
              dedupeRemoteAndLocal: true,
            });
            if (!res) return { local: [], remote: [] };
            const local = (res.local || []).map((e) => (typeof e === "string" ? e : e.value)).filter(Boolean);
            const remote = (res.remote || [])
              .filter((e) => typeof e === "string" || (!e.matchPrefix && !e.tail))
              .map((e) => (typeof e === "string" ? e : e.value))
              .filter(Boolean);
            return { local, remote };
          } catch (_) {
            return { local: [], remote: [] };
          }
        })();

        const placesPromise = queryPlacesSuggestions(trimmed, 6, deps.PlacesUtils);

        const [sugRes, places] = await Promise.all([suggestionPromise, placesPromise]);
        const activeWsId = String(data?.workspaceId || resolveWorkspaceIdForBrowser(browser, win));
        const quickAccess = collectQuickAccessSuggestions(win, trimmed, places, activeWsId, browser);
        return {
          engineName: engine?.name || String(data?.engineName || ""),
          remote: sugRes.remote,
          local: sugRes.local,
          places: places.slice(0, 4),
          quickAccess,
        };
      }

      case "SwitchToTab": {
        const gBrowser = win?.gBrowser || null;
        const targetTabId = String(data?.tabId || "");
        const targetUrl = String(data?.url || "").trim();
        const targetWs = String(data?.workspaceId || "");
        let matchedTab = null;
        if (gBrowser?.tabs) {
          const tabs = Array.from(gBrowser.tabs || []);
          if (targetTabId) {
            matchedTab = tabs.find(
              (t) => t && !t.closing && (t.linkedPanel === targetTabId)
            ) || null;
          }
          if (!matchedTab && targetUrl) {
            matchedTab = tabs.find(
              (t) => t && !t.closing && String(t.linkedBrowser?.currentURI?.spec || "") === targetUrl
            ) || null;
          }
        }
        if (matchedTab && gBrowser) {
          const spatial = win?.gMozaikaSpatial || null;
          const tabWs = targetWs || spatial?.getTabWorkspaceId?.(matchedTab) || "";
          if (
            tabWs &&
            !matchedTab.pinned &&
            spatial?.isWorkspacesEnabled?.() &&
            spatial.getActiveWorkspaceId?.() !== tabWs
          ) {
            spatial.switchWorkspace?.(tabWs, { selectedTabOverride: matchedTab });
          } else {
            gBrowser.selectedTab = matchedTab;
          }
          return { ok: true, switched: true };
        }
        if (targetUrl && isSafeNavigationUrl(targetUrl, { allowAbout: true })) {
          this._navigateBrowserOrTab(browser, win, targetUrl, null, "current", null);
          return { ok: true, switched: false, url: targetUrl };
        }
        return { ok: false };
      }

      case "PerformSearch": {
        const disposition = data?.disposition === "tab" || data?.newTab ? "tab" : "current";
        const launchOrigin = data?.launchOrigin || null;
        if (data?.url) {
          const targetUrl = String(data.url).trim();
          if (!isSafeNavigationUrl(targetUrl, { allowAbout: true })) {
            throw new Error("Unsafe URL rejected in PerformSearch");
          }
          this._navigateBrowserOrTab(browser, win, targetUrl, null, disposition, launchOrigin);
          return { ok: true, url: targetUrl };
        }

        const query = String(data?.query || "").trim();
        if (!query) {
          return { ok: false, error: "Empty search query" };
        }

        const SearchService = deps.SearchService;
        await SearchService.init();
        let engine = null;
        if (data?.engineId && typeof SearchService.getEngineById === "function") {
          engine = SearchService.getEngineById(data.engineId);
        }
        if (!engine && data?.engineName) {
          engine = SearchService.getEngineByName(data.engineName);
        }
        if (!engine) {
          engine = isPrivate
            ? await SearchService.getDefaultPrivate()
            : await SearchService.getDefault();
        }
        if (!engine) {
          throw new Error("No search engine available");
        }

        const submission = engine.getSubmission(query, null, "newtab");
        if (!submission?.uri) {
          throw new Error("Search engine failed to construct submission URI");
        }

        if (!isPrivate && query.length <= 255 && deps.FormHistory?.update) {
          deps.FormHistory.update({
            op: "bump",
            fieldname: deps.DEFAULT_FORM_HISTORY_PARAM,
            value: query,
            source: engine.name,
          }).catch(() => {});
        }

        this._navigateBrowserOrTab(
          browser,
          win,
          submission.uri.spec,
          submission.postData || null,
          disposition,
          launchOrigin
        );
        return { ok: true, url: submission.uri.spec };
      }

      case "SetSearchEngine": {
        const SearchService = deps.SearchService;
        await SearchService.init();
        let engine = null;
        if (data?.engineId && typeof SearchService.getEngineById === "function") {
          engine = SearchService.getEngineById(data.engineId);
        }
        if (!engine && data?.engineName) {
          engine = SearchService.getEngineByName(data.engineName);
        }
        if (!engine) {
          throw new Error("Search engine not found");
        }
        const reason = SearchService.CHANGE_REASON?.USER || "user";
        if (isPrivate && typeof SearchService.setDefaultPrivate === "function") {
          await SearchService.setDefaultPrivate(engine, reason);
        } else {
          await SearchService.setDefault(engine, reason);
        }
        const payload = await getSearchEnginesPayload(isPrivate, SearchService);
        MozaikaNewTabParent.broadcast("EnginesUpdated", payload);
        return payload;
      }

      case "OpenAppUrl": {
        const launchOrigin = data?.launchOrigin || null;
        const essentialId = data?.essentialId ? String(data.essentialId) : "";
        const ess = win?.gMozaikaEssentials || win?.gMozaikaPinPeek || null;
        if (essentialId && ess?.apps?.some((a) => a.id === essentialId)) {
          const activatedTab = ess.activateEssentialApp(essentialId, {
            openInSplit: Boolean(data?.openInSplit),
          });
          this._animateLaunchedBrowser(
            activatedTab?.linkedBrowser || win?.gBrowser?.selectedBrowser || browser,
            win,
            launchOrigin,
            browser
          );
          scheduleBroadcastEssentialsUpdated();
          return { ok: true, activatedEssential: essentialId };
        }

        const rawUrl = String(data?.url || "").trim();
        if (!isSafeNavigationUrl(rawUrl, { allowAbout: true })) {
          throw new Error("Unsafe or invalid app URL");
        }
        const disposition = data?.newTab ? "tab" : "current";
        this._navigateBrowserOrTab(browser, win, rawUrl, null, disposition, launchOrigin);
        return { ok: true, url: rawUrl };
      }

      case "PinUnpinToEssentials": {
        const ess = win?.gMozaikaEssentials || win?.gMozaikaPinPeek || null;
        if (!ess) {
          throw new Error("Mozaika Essentials manager unavailable");
        }
        const op = String(data?.op || "").toLowerCase();
        const appId = data?.appId || data?.id ? String(data.appId || data.id) : "";
        const url = data?.url ? String(data.url).trim() : "";
        let pinnedApp = null;

        if (op === "unpin" || (appId && op !== "pin")) {
          const targetId =
            appId ||
            ess.apps?.find((a) => a.url === url)?.id ||
            "";
          if (targetId) {
            ess.unpinEssentialApp(targetId);
          }
        } else {
          if (!url || !isSafeNavigationUrl(url, { allowAbout: false })) {
            throw new Error("Valid http/https URL required to pin to Essentials");
          }
          const existing = ess.apps?.find(
            (a) => ess.normalizeComparableUrl?.(a.url) === ess.normalizeComparableUrl?.(url)
          );
          if (existing) {
            pinnedApp = existing;
          } else {
            pinnedApp = ess.addCustomEssentialApp({
              title: data?.title || "",
              url,
              icon: data?.icon || "",
            });
          }
        }

        const essentials = collectEssentialsPayload(win);
        MozaikaNewTabParent.broadcast("EssentialsUpdated", essentials);
        return { ok: true, app: pinnedApp, essentials };
      }

      case "ThemeCustomize": {
        const op = String(data?.op || "").trim();
        const themeMgr = win?.gMozaikaTheme || null;
        const wsId = String(data?.workspaceId || resolveWorkspaceIdForBrowser(browser, win));
        const isSpaceThemeScoped = Boolean(
          wsId && wsId !== "ws-default" && themeMgr?.hasWorkspaceThemeOverride?.(wsId)
        );
        let explicitLayoutChange = false;
        const explicitLayoutValues = {};
        switch (op) {
          case "setWorkspaceThemeEnabled": {
            if (wsId && wsId !== "ws-default") {
              if (Boolean(data?.enabled)) {
                themeMgr?.enableWorkspaceCustomTheme?.(wsId);
              } else {
                themeMgr?.clearWorkspaceThemeOverride?.(wsId);
              }
            }
            break;
          }
          case "setWallpaper": {
            const wpId = String(data?.wallpaperId ?? data?.value ?? "nebula");
            gWallpaperDataUriCache.clear();
            if (isSpaceThemeScoped) {
              const opts = { targetWorkspaceId: wsId };
              if (typeof data?.keepSource === "boolean") {
                opts.keepSource = data.keepSource;
              }
              themeMgr?.setWallpaper?.(wpId, opts);
            } else if (typeof data?.keepSource === "boolean") {
              themeMgr?.setWallpaper?.(wpId, { keepSource: data.keepSource });
            } else {
              themeMgr?.setWallpaper?.(wpId);
            }
            break;
          }
          case "setVariant": {
            const val = String(data?.variant ?? data?.variantId ?? data?.value ?? "tonalSpot");
            if (isSpaceThemeScoped) {
              themeMgr?.setVariant?.(val, { targetWorkspaceId: wsId });
            } else {
              themeMgr?.setVariant?.(val);
            }
            break;
          }
          case "setAppearance": {
            const val = String(data?.appearance ?? data?.appearanceMode ?? data?.mode ?? data?.value ?? "system");
            if (isSpaceThemeScoped) {
              themeMgr?.setAppearanceMode?.(val, { targetWorkspaceId: wsId });
            } else {
              themeMgr?.setAppearanceMode?.(val);
            }
            break;
          }
          case "setBlur": {
            const val = Boolean(data?.enabled ?? data?.blurEnabled ?? data?.value);
            if (isSpaceThemeScoped) {
              themeMgr?.setBlurEnabled?.(val, { targetWorkspaceId: wsId });
            } else {
              themeMgr?.setBlurEnabled?.(val);
            }
            break;
          }
          case "setBlurIntensity": {
            const val = data?.intensity ?? data?.blurIntensity ?? data?.percent ?? data?.value;
            if (isSpaceThemeScoped) {
              themeMgr?.setBlurIntensity?.(val, data?.percent, { targetWorkspaceId: wsId });
            } else {
              themeMgr?.setBlurIntensity?.(val, data?.percent);
            }
            break;
          }
          case "setCustomWallpaper":
            if (data?.dataUrl) {
              const rawDataUrl = String(data.dataUrl);
              gWallpaperDataUriCache.clear();
              const fileName = data?.fileName ? String(data.fileName) : "";
              if (isSpaceThemeScoped) {
                themeMgr?.setCustomWallpaper?.(rawDataUrl, data?.seedHex || null, {
                  ...(typeof data?.keepSource === "boolean" ? { keepSource: data.keepSource } : {}),
                  ...(fileName ? { fileName } : {}),
                  targetWorkspaceId: wsId,
                });
              } else if (typeof data?.keepSource === "boolean" || fileName) {
                themeMgr?.setCustomWallpaper?.(rawDataUrl, data?.seedHex || null, {
                  ...(typeof data?.keepSource === "boolean" ? { keepSource: data.keepSource } : {}),
                  ...(fileName ? { fileName } : {}),
                });
              } else {
                themeMgr?.setCustomWallpaper?.(rawDataUrl, data?.seedHex || null);
              }
              const effectiveWp =
                isSpaceThemeScoped
                  ? themeMgr?.getEffectiveThemeState?.(wsId)?.customWallpaperData
                  : themeMgr?.customWallpaperData;
              if (rawDataUrl.startsWith("data:") && effectiveWp?.startsWith("file://")) {
                gWallpaperDataUriCache.set(effectiveWp, rawDataUrl);
              }
            }
            break;
          case "removeCustomWallpaper":
            gWallpaperDataUriCache.clear();
            if (isSpaceThemeScoped) {
              themeMgr?.removeCustomWallpaper?.({ targetWorkspaceId: wsId });
            } else {
              themeMgr?.removeCustomWallpaper?.();
            }
            break;
          case "setUseWallpaperColors": {
            const val = Boolean(data?.enabled ?? data?.value);
            if (isSpaceThemeScoped) {
              themeMgr?.setUseWallpaperColors?.(val, { targetWorkspaceId: wsId });
            } else {
              themeMgr?.setUseWallpaperColors?.(val);
            }
            break;
          }
          case "setSeedColor":
            if (data?.seedHex || data?.value) {
              const val = String(data.seedHex || data.value);
              if (isSpaceThemeScoped) {
                themeMgr?.setSeedColor?.(val, { targetWorkspaceId: wsId });
              } else {
                themeMgr?.setSeedColor?.(val);
              }
            }
            break;
          case "setThemeMode": {
            const val = String(data?.mode ?? data?.value ?? "materialYou");
            if (isSpaceThemeScoped) {
              themeMgr?.setThemeMode?.(val, { targetWorkspaceId: wsId });
            } else {
              themeMgr?.setThemeMode?.(val);
            }
            break;
          }
          case "setGridPreset": {
            const preset = String(data?.gridPreset ?? data?.preset ?? data?.value ?? "5x4");
            if (!VALID_GRID_PRESETS.has(preset)) {
              throw new Error(`Invalid gridPreset: ${preset}`);
            }
            explicitLayoutChange = true;
            explicitLayoutValues.gridPreset = preset;
            if (!wsId || wsId === "ws-default") {
              gSuppressLayoutPrefBroadcast = true;
              try {
                Services.prefs.setStringPref("mozaika.home.gridPreset", preset);
                Services.prefs?.savePrefFile?.(null);
              } finally {
                gSuppressLayoutPrefBroadcast = false;
              }
            }
            break;
          }
          case "setIconSize": {
            const size = String(data?.iconSize ?? data?.size ?? data?.value ?? "medium");
            if (!VALID_ICON_SIZES.has(size)) {
              throw new Error(`Invalid iconSize: ${size}`);
            }
            explicitLayoutChange = true;
            explicitLayoutValues.iconSize = size;
            if (!wsId || wsId === "ws-default") {
              gSuppressLayoutPrefBroadcast = true;
              try {
                Services.prefs.setStringPref("mozaika.home.iconSize", size);
                Services.prefs?.savePrefFile?.(null);
              } finally {
                gSuppressLayoutPrefBroadcast = false;
              }
            }
            break;
          }
          case "setSearchPosition": {
            const pos = String(data?.searchPosition ?? data?.position ?? data?.value ?? "top");
            if (!VALID_SEARCH_POSITIONS.has(pos)) {
              throw new Error(`Invalid searchPosition: ${pos}`);
            }
            explicitLayoutChange = true;
            explicitLayoutValues.searchPosition = pos;
            if (!wsId || wsId === "ws-default") {
              gSuppressLayoutPrefBroadcast = true;
              try {
                Services.prefs.setStringPref("mozaika.home.searchPosition", pos);
                Services.prefs?.savePrefFile?.(null);
              } finally {
                gSuppressLayoutPrefBroadcast = false;
              }
            }
            break;
          }
          case "setAutoFocusSearch": {
            const enabled = Boolean(data?.enabled ?? data?.autoFocusSearch ?? data?.value);
            Services.prefs.setBoolPref("mozaika.home.autoFocusSearch", enabled);
            Services.prefs?.savePrefFile?.(null);
            MozaikaNewTabParent.broadcast("AutoFocusSearchUpdated", { autoFocusSearch: enabled });
            break;
          }
          case "setHomeBlur": {
            const resetToTheme =
              data?.resetToTheme === true || data?.custom === false;
            if (resetToTheme) {
              Services.prefs.setBoolPref("mozaika.home.blurCustom", false);
              Services.prefs?.savePrefFile?.(null);
              break;
            }
            const wasCustom = getPrefBool("mozaika.home.blurCustom", false);
            Services.prefs.setBoolPref("mozaika.home.blurCustom", true);

            const hasExplicitEnabled =
              data?.blurEnabled !== undefined || data?.enabled !== undefined;
            if (hasExplicitEnabled) {
              Services.prefs.setBoolPref(
                "mozaika.home.blurEnabled",
                Boolean(data?.blurEnabled ?? data?.enabled)
              );
            } else if (!wasCustom) {
              Services.prefs.setBoolPref(
                "mozaika.home.blurEnabled",
                typeof themeMgr?.blurEnabled === "boolean"
                  ? themeMgr.blurEnabled
                  : getPrefBool("mozaika.theme.blur", true)
              );
            }

            const hasExplicitPct =
              data?.blurPct !== undefined || data?.percent !== undefined;
            const explicitIntensity = data?.blurIntensity ?? data?.intensity;
            if (hasExplicitPct) {
              const pct = Math.max(
                10,
                Math.min(100, Math.round(Number(data?.blurPct ?? data?.percent)))
              );
              if (Number.isFinite(pct)) {
                const bucket = pct <= 45 ? "subtle" : pct >= 75 ? "deep" : "balanced";
                Services.prefs.setIntPref("mozaika.home.blurIntensityPercent", pct);
                Services.prefs.setStringPref("mozaika.home.blurIntensity", bucket);
              }
            } else if (typeof explicitIntensity === "string") {
              const valid = ["subtle", "balanced", "deep"].includes(explicitIntensity)
                ? explicitIntensity
                : "balanced";
              const pct = valid === "subtle" ? 30 : valid === "deep" ? 90 : 60;
              Services.prefs.setStringPref("mozaika.home.blurIntensity", valid);
              Services.prefs.setIntPref("mozaika.home.blurIntensityPercent", pct);
            } else if (!wasCustom) {
              const themePct = Math.max(
                10,
                Math.min(
                  100,
                  Math.round(
                    Number(
                      themeMgr?.blurIntensityPercent ??
                        getPrefInt("mozaika.theme.blurIntensityPercent", 60)
                    )
                  )
                )
              );
              const bucket = themePct <= 45 ? "subtle" : themePct >= 75 ? "deep" : "balanced";
              Services.prefs.setIntPref("mozaika.home.blurIntensityPercent", themePct);
              Services.prefs.setStringPref("mozaika.home.blurIntensity", bucket);
            }

            if (data?.tintPct !== undefined) {
              const tintPct = Math.max(0, Math.min(45, Math.round(Number(data.tintPct))));
              if (Number.isFinite(tintPct)) {
                Services.prefs.setIntPref("mozaika.home.blurTintPercent", tintPct);
              }
            } else if (!wasCustom && !Services.prefs.prefHasUserValue?.("mozaika.home.blurTintPercent")) {
              Services.prefs.setIntPref("mozaika.home.blurTintPercent", 14);
            }

            Services.prefs?.savePrefFile?.(null);
            break;
          }
          case "setWallpaperEffect": {
            const effectPatch = {};
            const rawEffect = data?.effect ?? data?.wallpaperEffect;
            if (rawEffect !== undefined) {
              const eff = String(rawEffect).trim().toLowerCase();
              effectPatch.effect = ["none", "snowfall"].includes(eff) ? eff : "none";
            }
            const rawIntensity = data?.intensity ?? data?.wallpaperEffectIntensity;
            if (rawIntensity !== undefined) {
              const intVal = String(rawIntensity).trim().toLowerCase();
              effectPatch.intensity = ["light", "medium", "heavy", "storm"].includes(intVal)
                ? intVal
                : "medium";
            }
            const rawSize = data?.size ?? data?.wallpaperEffectSize;
            if (rawSize !== undefined) {
              const sizeVal = String(rawSize).trim().toLowerCase();
              effectPatch.size = ["small", "medium", "large"].includes(sizeVal)
                ? sizeVal
                : "medium";
            }
            const rawWind = data?.wind ?? data?.wallpaperEffectWind;
            if (rawWind !== undefined) {
              const windVal = String(rawWind).trim().toLowerCase();
              effectPatch.wind = ["calm", "breeze", "gust", "storm"].includes(windVal)
                ? windVal
                : "breeze";
            }
            const targetEffectWs = String(wsId || "ws-default").trim() || "ws-default";
            if (typeof themeMgr?.setWallpaperEffect === "function") {
              themeMgr.setWallpaperEffect(effectPatch, { targetWorkspaceId: targetEffectWs });
            } else {
              let effectsMap = {};
              try {
                const rawMap = getPrefString("mozaika.wallpaper.effectsByWorkspace", "");
                if (rawMap) {
                  const parsed = JSON.parse(rawMap);
                  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
                    effectsMap = parsed;
                  }
                }
              } catch (_) {}
              const prev = effectsMap[targetEffectWs] || {
                effect: targetEffectWs === "ws-default" ? getPrefString("mozaika.wallpaper.effect", "none") : "none",
                intensity: targetEffectWs === "ws-default" ? getPrefString("mozaika.wallpaper.effectIntensity", "medium") : "medium",
                size: targetEffectWs === "ws-default" ? getPrefString("mozaika.wallpaper.effectSize", "medium") : "medium",
                wind: targetEffectWs === "ws-default" ? getPrefString("mozaika.wallpaper.effectWind", "breeze") : "breeze",
              };
              const next = { ...prev, ...effectPatch };
              effectsMap[targetEffectWs] = next;
              Services.prefs.setStringPref("mozaika.wallpaper.effectsByWorkspace", JSON.stringify(effectsMap));
              if (targetEffectWs === "ws-default") {
                Services.prefs.setStringPref("mozaika.wallpaper.effect", next.effect);
                Services.prefs.setStringPref("mozaika.wallpaper.effectIntensity", next.intensity);
                Services.prefs.setStringPref("mozaika.wallpaper.effectSize", next.size);
                Services.prefs.setStringPref("mozaika.wallpaper.effectWind", next.wind);
              }
              Services.prefs?.savePrefFile?.(null);
            }
            break;
          }
          default:
            throw new Error(`Unknown ThemeCustomize op: ${op}`);
        }

        const theme = await collectContentThemePayload(win, wsId);
        const gridPreset = explicitLayoutValues.gridPreset ?? getGridPreset();
        const iconSize = explicitLayoutValues.iconSize ?? getIconSize();
        const searchPosition = explicitLayoutValues.searchPosition ?? getSearchPosition();
        const payload = {
          ...theme,
          gridPreset,
          iconSize,
          searchPosition,
          workspaceId: wsId,
          ...(explicitLayoutChange ? { explicitLayoutChange: true } : {}),
        };
        const isWsScopedTheme =
          (isSpaceThemeScoped || op === "setWorkspaceThemeEnabled") &&
          wsId &&
          wsId !== "ws-default";
        const isLayoutOp =
          op === "setGridPreset" || op === "setIconSize" || op === "setSearchPosition";
        MozaikaNewTabParent.broadcast("ThemeUpdated", payload, {
          workspaceId: isWsScopedTheme || isLayoutOp ? wsId : null,
        });
        return { theme, gridPreset, iconSize, searchPosition, workspaceId: wsId };
      }

      case "WidgetImport": {
        const res = await deps.WidgetHost.importWidget(data);
        const widgets = await deps.WidgetHost.listWidgets();
        MozaikaNewTabParent.broadcast("WidgetsUpdated", { widgets });
        return { ...res, widgets };
      }

      case "WidgetUninstall": {
        const res = await deps.WidgetHost.uninstallWidget(data);
        const widgets = await deps.WidgetHost.listWidgets();
        MozaikaNewTabParent.broadcast("WidgetsUpdated", { widgets });
        return { ...res, widgets };
      }

      case "WidgetFetch":
        return deps.WidgetHost.widgetFetch(data);

      case "WeatherSearchCity":
        return deps.WidgetHost.weatherSearchCity(data);

      case "WeatherGetForecast":
        return deps.WidgetHost.weatherGetForecast(data);

      case "WeatherAutoDetect":
        return deps.WidgetHost.weatherAutoDetect(data);

      case "MediaGetState": {
        deps.MediaManager?.init?.();
        return deps.MediaManager?.getStateSnapshot?.() || {
          hasMedia: false,
          sourceCount: 0,
          activeSourceId: null,
          activeSource: null,
          sources: [],
        };
      }

      case "MediaCommand":
        return (
          deps.MediaManager?.executeCommand?.(data || {}) || {
            ok: false,
            error: "MediaManager unavailable",
          }
        );

      default:
        throw new Error(`Unknown MozaikaHome action: ${action}`);
    }
  }

  _animateLaunchedBrowser(targetBrowser, win, launchOrigin = null, fromBrowser = null) {
    if (!targetBrowser?.setAttribute) return;

    const timerFn = typeof win?.setTimeout === "function" ? win.setTimeout.bind(win) : setTimeout;
    const clearFn = typeof win?.clearTimeout === "function" ? win.clearTimeout.bind(win) : clearTimeout;
    const intervalFn = typeof win?.setInterval === "function" ? win.setInterval.bind(win) : null;
    const clearIntFn =
      typeof win?.clearInterval === "function"
        ? win.clearInterval.bind(win)
        : typeof clearInterval === "function"
        ? clearInterval
        : () => {};

    const reducedMotion =
      typeof win?.matchMedia === "function" &&
      win.matchMedia("(prefers-reduced-motion: reduce)")?.matches;
    if (reducedMotion) return;

    this._lastLaunchAnimOriginRef = launchOrigin;

    // Cancel any previous in-flight launch morph cleanly
    try {
      win?._mozaikaActiveLaunchCleanup?.();
    } catch (_) {}

    const doc = win?.document || targetBrowser.ownerDocument || null;
    const panels = doc?.getElementById?.("tabbrowser-tabpanels") || null;
    const isSplitOpenCanvas = panels?.getAttribute?.("mozaika-opencanvas") === "true";
    const fromPanel = fromBrowser?.closest?.(".browserSidebarContainer") || null;
    const toPanel = targetBrowser?.closest?.(".browserSidebarContainer") || null;
    const dualPanelMorph = Boolean(
      launchOrigin &&
        !isSplitOpenCanvas &&
        panels &&
        fromPanel &&
        toPanel &&
        fromPanel !== toPanel
    );

    const hasMorphGeometry =
      launchOrigin &&
      Number.isFinite(Number(launchOrigin.cx)) &&
      Number.isFinite(Number(launchOrigin.cy));

    const easing = "cubic-bezier(0.16, 1, 0.3, 1)";
    const activeAnims = [];
    let splashEl = null;
    let progressBarEl = null;
    let morphTimer = null;
    let revealTimer = null;
    let paintSettleTimer = null;
    let safetyTimer = null;
    let creepTimer = null;
    let attachedProgress = false;
    let morphDone = false;
    let committed = false;
    let readyToReveal = false;
    let revealed = false;
    let cleaned = false;
    let progressPct = 16;

    const isHomeOrBlankSpec = (raw) => {
      const s = String(raw || "").trim();
      return !s || s === "about:blank" || s.startsWith("about:newtab") || s.startsWith("about:home");
    };

    const setProgressPct = (nextPct) => {
      progressPct = Math.max(0, Math.min(100, Math.round(nextPct)));
      if (progressBarEl?.style?.setProperty) {
        progressBarEl.style.setProperty("width", `${progressPct}%`);
      } else if (progressBarEl?.style) {
        progressBarEl.style.width = `${progressPct}%`;
      }
    };

    let progressListener = null;

    const detachProgressListener = () => {
      if (!attachedProgress || !progressListener) return;
      attachedProgress = false;
      try {
        if (typeof targetBrowser.removeProgressListener === "function") {
          targetBrowser.removeProgressListener(progressListener);
        } else {
          targetBrowser.webProgress?.removeProgressListener?.(progressListener);
        }
      } catch (_) {}
    };

    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      for (const id of [morphTimer, revealTimer, paintSettleTimer, safetyTimer]) {
        if (id !== null) clearFn(id);
      }
      morphTimer = revealTimer = paintSettleTimer = safetyTimer = null;
      if (creepTimer !== null) {
        clearIntFn(creepTimer);
        creepTimer = null;
      }
      detachProgressListener();
      for (const anim of activeAnims) {
        try {
          anim?.cancel?.();
        } catch (_) {}
      }
      activeAnims.length = 0;
      try {
        targetBrowser.removeAttribute?.("mozaika-tab-launching");
        panels?.removeAttribute?.("mozaika-app-launch-active");
        fromPanel?.removeAttribute?.("mozaika-launch-role");
        toPanel?.removeAttribute?.("mozaika-launch-role");
        splashEl?.remove?.();
      } catch (_) {}
      if (win && win._mozaikaActiveLaunchCleanup === cleanup) {
        win._mozaikaActiveLaunchCleanup = null;
      }
    };

    if (win) {
      win._mozaikaActiveLaunchCleanup = cleanup;
    }

    const beginReveal = () => {
      if (revealed || cleaned) return;
      revealed = true;
      if (creepTimer !== null) {
        clearIntFn(creepTimer);
        creepTimer = null;
      }
      if (paintSettleTimer !== null) {
        clearFn(paintSettleTimer);
        paintSettleTimer = null;
      }
      if (safetyTimer !== null) {
        clearFn(safetyTimer);
        safetyTimer = null;
      }
      detachProgressListener();
      setProgressPct(100);

      if (splashEl && typeof splashEl.animate === "function") {
        try {
          activeAnims.push(
            splashEl.animate(
              [
                { opacity: 1, transform: "scale(1)" },
                { opacity: 0, transform: "scale(1.015)" },
              ],
              { duration: 200, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" }
            )
          );
        } catch (_) {}
        revealTimer = timerFn(cleanup, 205);
        revealTimer?.unref?.();
      } else {
        cleanup();
      }
    };

    targetBrowser.setAttribute("mozaika-tab-launching", "true");

    if (!hasMorphGeometry || !panels || !doc) {
      morphTimer = timerFn(cleanup, 240);
      morphTimer?.unref?.();
      return;
    }

    const morphDurationMs = 260;
    const targetRect = toPanel?.getBoundingClientRect?.() || panels.getBoundingClientRect?.();
    const vw = Math.max(
      200,
      (targetRect && targetRect.width > 0 ? targetRect.width : 0) ||
        Number(launchOrigin.viewportWidth) ||
        1280
    );
    const vh = Math.max(
      200,
      (targetRect && targetRect.height > 0 ? targetRect.height : 0) ||
        Number(launchOrigin.viewportHeight) ||
        720
    );
    const w = Math.max(24, Number(launchOrigin.width) || 56);
    const h = Math.max(24, Number(launchOrigin.height) || 56);
    const radius = Math.max(0, Number(launchOrigin.borderRadius) || 18);
    const cx = Number(launchOrigin.cx);
    const cy = Number(launchOrigin.cy);
    const dx = Math.round(cx - vw / 2);
    const dy = Math.round(cy - vh / 2);
    const insetTop = Number.isFinite(Number(launchOrigin.insetTop))
      ? Number(launchOrigin.insetTop)
      : Math.max(0, Math.round(cy - h / 2));
    const insetRight = Number.isFinite(Number(launchOrigin.insetRight))
      ? Number(launchOrigin.insetRight)
      : Math.max(0, Math.round(vw - (cx + w / 2)));
    const insetBottom = Number.isFinite(Number(launchOrigin.insetBottom))
      ? Number(launchOrigin.insetBottom)
      : Math.max(0, Math.round(vh - (cy + h / 2)));
    const insetLeft = Number.isFinite(Number(launchOrigin.insetLeft))
      ? Number(launchOrigin.insetLeft)
      : Math.max(0, Math.round(cx - w / 2));
    const startClip =
      launchOrigin.startClipPath ||
      `inset(${insetTop}px ${insetRight}px ${insetBottom}px ${insetLeft}px round ${radius}px)`;
    const endClip = "inset(0px 0px 0px 0px round 8px)";

    if (!isSplitOpenCanvas) {
      panels.setAttribute("mozaika-app-launch-active", "true");
      toPanel?.setAttribute?.("mozaika-launch-role", "app");
      if (dualPanelMorph) {
        fromPanel.setAttribute("mozaika-launch-role", "home");
        if (typeof fromPanel.animate === "function") {
          try {
            activeAnims.push(
              fromPanel.animate(
                [
                  { transform: "scale(1)", filter: "brightness(1)", opacity: 1 },
                  { transform: "scale(0.92)", filter: "brightness(0.68)", opacity: 0.72 },
                ],
                { duration: morphDurationMs, easing, fill: "forwards" }
              )
            );
          } catch (_) {}
        }
        if (toPanel && typeof toPanel.animate === "function") {
          try {
            activeAnims.push(
              toPanel.animate(
                [
                  { clipPath: startClip, opacity: 0.96 },
                  { clipPath: endClip, opacity: 1 },
                ],
                { duration: morphDurationMs, easing, fill: "forwards" }
              )
            );
          } catch (_) {}
        }
      }
    }

    const XHTML_NS = "http://www.w3.org/1999/xhtml";
    const createXhtml = (tag) =>
      typeof doc.createElementNS === "function"
        ? doc.createElementNS(XHTML_NS, tag)
        : doc.createElement?.(tag);

    const splashHost = toPanel?.querySelector?.(".browserStack") || toPanel || panels;
    if (splashHost && typeof createXhtml === "function") {
      splashEl = createXhtml("div");
      if (splashEl) {
        splashEl.className = "mozaika-app-launch-splash";
        if (!dualPanelMorph) splashEl.dataset.launchMode = "same-tab";

        const progTrack = createXhtml("div");
        progressBarEl = createXhtml("div");
        if (progTrack && progressBarEl) {
          progTrack.className = "mozaika-app-launch-progress-track";
          progressBarEl.className = "mozaika-app-launch-progress-bar";
          setProgressPct(16);
          progTrack.appendChild(progressBarEl);
          splashEl.appendChild(progTrack);
        }

        const contentEl = createXhtml("div");
        if (contentEl) {
          contentEl.className = "mozaika-app-launch-splash-content";
          if (launchOrigin.iconUrl) {
            const img = createXhtml("img");
            if (img) {
              img.className = "mozaika-app-launch-splash-icon";
              img.setAttribute("src", String(launchOrigin.iconUrl));
              img.setAttribute("alt", "");
              contentEl.appendChild(img);
            }
          }
          if (launchOrigin.title) {
            const lbl = createXhtml("span");
            if (lbl) {
              lbl.className = "mozaika-app-launch-splash-title";
              lbl.textContent = String(launchOrigin.title);
              contentEl.appendChild(lbl);
            }
          }
          splashEl.appendChild(contentEl);
          if (typeof contentEl.animate === "function") {
            try {
              activeAnims.push(
                contentEl.animate(
                  [
                    { transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.62)`, opacity: 1 },
                    { transform: "translate3d(0px, 0px, 0) scale(1)", opacity: 1 },
                  ],
                  { duration: morphDurationMs, easing, fill: "forwards" }
                )
              );
            } catch (_) {}
          }
        }

        splashHost.appendChild(splashEl);
        if (!dualPanelMorph && typeof splashEl.animate === "function") {
          try {
            activeAnims.push(
              splashEl.animate(
                [
                  { clipPath: startClip, opacity: 0.96 },
                  { clipPath: endClip, opacity: 1 },
                ],
                { duration: morphDurationMs, easing, fill: "forwards" }
              )
            );
          } catch (_) {}
        }
      }
    }

    const targetTab = win?.gBrowser?.getTabForBrowser?.(targetBrowser) || null;
    const curSpec = String(targetBrowser.currentURI?.spec || "").trim();
    const hasProgressApi = Boolean(
      typeof targetBrowser.addProgressListener === "function" ||
        targetBrowser.webProgress?.addProgressListener
    );
    const isBusyLoading = Boolean(
      targetTab?.hasAttribute?.("busy") || targetBrowser.webProgress?.isLoadingDocument
    );
    const isAlreadyWarm =
      !hasProgressApi || (dualPanelMorph && !isBusyLoading && !isHomeOrBlankSpec(curSpec));

    if (!isAlreadyWarm) {
      const STATE_STOP =
        (typeof Ci !== "undefined" && Ci?.nsIWebProgressListener?.STATE_STOP) || 0x00000010;
      const NOTIFY_ALL =
        (typeof Ci !== "undefined" && Ci?.nsIWebProgress?.NOTIFY_ALL) || 0xffffffff;

      progressListener = {
        QueryInterface:
          typeof ChromeUtils !== "undefined" && ChromeUtils.generateQI
            ? ChromeUtils.generateQI(["nsIWebProgressListener", "nsISupportsWeakReference"])
            : () => progressListener,
        onStateChange(aWebProgress, _aRequest, aStateFlags) {
          if (cleaned || revealed) return;
          if (aWebProgress && aWebProgress.isTopLevel === false) return;
          if ((aStateFlags & STATE_STOP) !== 0) {
            const specNow = String(targetBrowser.currentURI?.spec || "").trim();
            if (committed || !isHomeOrBlankSpec(specNow)) {
              readyToReveal = true;
              if (morphDone) beginReveal();
            }
          }
        },
        onLocationChange(aWebProgress, _aRequest, aLocation) {
          if (cleaned || revealed) return;
          if (aWebProgress && aWebProgress.isTopLevel === false) return;
          const nextSpec = String(aLocation?.spec || "").trim();
          if (!isHomeOrBlankSpec(nextSpec)) {
            committed = true;
            setProgressPct(Math.max(progressPct, 86));
            if (paintSettleTimer !== null) clearFn(paintSettleTimer);
            paintSettleTimer = timerFn(() => {
              paintSettleTimer = null;
              readyToReveal = true;
              if (morphDone) beginReveal();
            }, 160);
            paintSettleTimer?.unref?.();
          }
        },
        onProgressChange(_wp, _req, _curSelf, _maxSelf, curTotal, maxTotal) {
          if (cleaned || revealed) return;
          if (maxTotal > 0) {
            const scaled = Math.min(92, Math.max(progressPct, Math.round((curTotal / maxTotal) * 90)));
            setProgressPct(scaled);
          }
        },
        onStatusChange() {},
        onSecurityChange() {},
        onContentBlockingEvent() {},
      };

      try {
        if (typeof targetBrowser.addProgressListener === "function") {
          targetBrowser.addProgressListener(progressListener, NOTIFY_ALL);
          attachedProgress = true;
        } else if (targetBrowser.webProgress?.addProgressListener) {
          targetBrowser.webProgress.addProgressListener(progressListener, NOTIFY_ALL);
          attachedProgress = true;
        }
      } catch (_) {}

      if (intervalFn) {
        creepTimer = intervalFn(() => {
          if (cleaned || revealed) return;
          if (progressPct < 82) {
            setProgressPct(progressPct + Math.max(2, Math.round((82 - progressPct) * 0.22)));
          }
        }, 180);
        creepTimer?.unref?.();
      }

      safetyTimer = timerFn(() => {
        safetyTimer = null;
        beginReveal();
      }, 6500);
      safetyTimer?.unref?.();
    }

    morphTimer = timerFn(() => {
      morphTimer = null;
      morphDone = true;
      if (dualPanelMorph) {
        try {
          fromPanel?.removeAttribute?.("mozaika-launch-role");
        } catch (_) {}
      }
      if (isAlreadyWarm || readyToReveal) {
        beginReveal();
      }
    }, morphDurationMs);
    morphTimer?.unref?.();
  }

  _navigateBrowserOrTab(browser, win, urlSpec, postData, disposition, launchOrigin = null) {
    const gBrowser = win?.gBrowser;
    const sourceTab = browser && gBrowser?.getTabForBrowser ? gBrowser.getTabForBrowser(browser) : null;
    const isPinnedOrEssential = Boolean(
      sourceTab &&
        (sourceTab.pinned ||
          sourceTab.getAttribute?.("pinned") === "true" ||
          sourceTab.getAttribute?.("mozaika-essential") === "true" ||
          sourceTab.getAttribute?.("mozaika-explicit-container") === "true")
    );
    const spatial = win?.gMozaikaSpatial;
    const activeWs =
      !isPinnedOrEssential && spatial?.isWorkspacesEnabled?.()
        ? spatial.getActiveWorkspace?.()
        : null;
    const wsCtx = Math.max(0, Number(activeWs?.userContextId) || 0);
    const attrCtx = Math.max(0, Number(browser?.getAttribute?.("usercontextid") || 0));
    const userContextId = wsCtx > 0 ? wsCtx : attrCtx;
    const rawBrowserOaCtx =
      browser?.browsingContext?.originAttributes?.userContextId ??
      browser?.contentPrincipal?.originAttributes?.userContextId ??
      null;
    const hasContainerMismatch =
      typeof rawBrowserOaCtx === "number" &&
      Number.isFinite(rawBrowserOaCtx) &&
      rawBrowserOaCtx !== userContextId;

    if ((disposition === "tab" || hasContainerMismatch) && win) {
      let launchedBrowser = null;
      if (typeof win.openTrustedLinkIn === "function") {
        win.openTrustedLinkIn(urlSpec, "tab", {
          postData: postData || null,
          inBackground: false,
          userContextId,
        });
        launchedBrowser = win.gBrowser?.selectedBrowser || null;
      } else if (win.gBrowser) {
        const tab =
          typeof win.gBrowser.addTrustedTab === "function"
            ? win.gBrowser.addTrustedTab(urlSpec, { inBackground: false, userContextId })
            : win.gBrowser.addTab(urlSpec, { inBackground: false, userContextId });
        if (tab) {
          win.gBrowser.selectedTab = tab;
          launchedBrowser = tab.linkedBrowser || win.gBrowser?.selectedBrowser || null;
        }
      }
      if (
        hasContainerMismatch &&
        disposition !== "tab" &&
        sourceTab &&
        !sourceTab.pinned &&
        !sourceTab.closing &&
        gBrowser?.tabs?.length > 1 &&
        gBrowser.selectedTab !== sourceTab
      ) {
        const srcUri = String(browser?.currentURI?.spec || "");
        if (!srcUri || /^(about:(blank|newtab|home))/i.test(srcUri)) {
          try {
            gBrowser.removeTab(sourceTab, { animate: false, skipSessionStore: true });
          } catch (_) {}
        }
      }
      this._animateLaunchedBrowser(launchedBrowser || win.gBrowser?.selectedBrowser, win, launchOrigin, browser);
      return;
    }

    if (browser && typeof browser.loadURI === "function") {
      const uri = Services.io.newURI(urlSpec);
      const triggeringPrincipal = uri.schemeIs("about")
        ? Services.scriptSecurityManager.getSystemPrincipal()
        : Services.scriptSecurityManager.createNullPrincipal({ userContextId });
      browser.loadURI(uri, {
        postData: postData || null,
        triggeringPrincipal,
      });
      this._animateLaunchedBrowser(browser, win, launchOrigin, browser);
      // Immediately promote Mozaika Home Tab so it transitions into a visible normal tab
      const tab = sourceTab || win?.gBrowser?.getTabForBrowser?.(browser);
      if (tab && win?.gMozaikaSpatial?.promoteHomeTabIfNavigated) {
        win.gMozaikaSpatial.promoteHomeTabIfNavigated(tab, urlSpec);
      }
    } else if (win?.openTrustedLinkIn) {
      win.openTrustedLinkIn(urlSpec, "current", {
        postData: postData || null,
        userContextId,
      });
      this._animateLaunchedBrowser(win.gBrowser?.selectedBrowser, win, launchOrigin, browser);
    }
  }

  notifyThemeUpdated(data) {
    try {
      this.sendAsyncMessage("ThemeUpdated", data);
    } catch (_) {}
  }

  static pruneWorkspaces(validWorkspaceIds = []) {
    return prunePersistedWorkspaceHomeStates(validWorkspaceIds).catch(() => false);
  }

  static focusSearchInBrowser(browser = null) {
    let sent = false;
    for (const actor of gActiveParents) {
      try {
        const actorBrowser = actor.browsingContext?.top?.embedderElement || null;
        if (!browser || actorBrowser === browser) {
          actor.sendAsyncMessage("FocusSearch", {});
          sent = true;
        }
      } catch (_) {}
    }
    return sent;
  }
}
