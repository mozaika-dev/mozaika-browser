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

const VALID_GRID_PRESETS = new Set(["4x4", "5x4", "6x4", "7x5"]);
const VALID_ICON_SIZES = new Set(["small", "medium", "large"]);
const VALID_SEARCH_POSITIONS = new Set(["top", "bottom"]);
const HOME_STATE_FILE = "mozaika-home-state.json";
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
let gGlobalObserversInit = false;
let gThemeBroadcastTimer = null;
let gEssentialsBroadcastTimer = null;
let gEnginesBroadcastTimer = null;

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
  const filePath = fileUrlToLocalPath(rawUrl);
  if (!filePath || typeof IOUtils === "undefined" || typeof IOUtils.read !== "function") {
    return rawUrl;
  }
  try {
    const bytes = await IOUtils.read(filePath);
    if (!bytes || !bytes.length) return rawUrl;
    const mime = detectImageMimeFromBytes(bytes, rawUrl);
    const dataUri = `data:${mime};base64,${bytesToBase64(bytes)}`;
    if (gWallpaperDataUriCache.size >= 6) {
      gWallpaperDataUriCache.clear();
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
  const cssVars = {};

  if (root && win) {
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
    typeof themeMgr?.isDark === "boolean"
      ? themeMgr.isDark
      : root?.getAttribute?.("mozaika-theme-dark") !== "false";
  const mode = themeMgr?.mode || getPrefString("mozaika.theme.mode", "materialYou");
  const source = themeMgr?.source || getPrefString("mozaika.theme.source", "wallpaper");
  const variant = themeMgr?.variant || getPrefString("mozaika.theme.variant", "tonalSpot");
  const seedHex =
    themeMgr?.getEffectiveSeed?.() ||
    themeMgr?.seedHex ||
    getPrefString("mozaika.theme.seedHex", "#818cf8");
  const appearanceMode =
    themeMgr?.appearanceMode || getPrefString("mozaika.theme.appearance", "system");
  const blurEnabled =
    typeof themeMgr?.blurEnabled === "boolean"
      ? themeMgr.blurEnabled
      : getPrefBool("mozaika.theme.blur", true);
  const blurIntensity =
    themeMgr?.blurIntensity || getPrefString("mozaika.theme.blurIntensity", "balanced");
  const blurPct = Number(
    themeMgr?.blurIntensityPercent ??
      getPrefInt(
        "mozaika.theme.blurIntensityPercent",
        blurIntensity === "subtle" ? 30 : blurIntensity === "deep" ? 90 : 60
      )
  );
  const wallpaperId =
    themeMgr?.wallpaperId || getPrefString("mozaika.theme.wallpaperId", "nebula");
  const hasPersistentBackdrop =
    typeof themeMgr?.hasPersistentWallpaperBackdrop === "function"
      ? themeMgr.hasPersistentWallpaperBackdrop()
      : source === "wallpaper" ||
        String(wallpaperId).startsWith("solid-") ||
        wallpaperId === "custom";
  const rawWallpaperUrl = hasPersistentBackdrop
    ? themeMgr?.getWallpaperUrl?.() ||
      getPrefString("mozaika.theme.wallpaperData", "") ||
      `resource://mozaika/src/browser/themes/wallpapers/${wallpaperId}.svg`
    : "";

  const activeScheme = themeMgr?.activeSchemes?.[variant] || themeMgr?.activeSchemes?.tonalSpot;
  const ambientGradient =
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

  const useWallpaperColors =
    typeof themeMgr?.useWallpaperColors === "boolean"
      ? themeMgr.useWallpaperColors
      : source === "wallpaper";
  const rawCustomWp = getPrefString("mozaika.theme.wallpaperData", "");
  const customWallpaperData =
    (typeof themeMgr?.getCustomWallpaperPreviewUrl === "function"
      ? themeMgr.getCustomWallpaperPreviewUrl()
      : "") ||
    (rawCustomWp && gWallpaperDataUriCache.get(rawCustomWp)) ||
    rawCustomWp;
  const customWallpaperName =
    typeof themeMgr?.getCustomWallpaperLabel === "function"
      ? themeMgr.getCustomWallpaperLabel()
      : themeMgr?.customWallpaperName || getPrefString("mozaika.theme.wallpaperName", "");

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
    mode,
    isDark,
    blurEnabled,
    blurIntensity,
    blurPct,
    homeBlur,
    wallpaperId: effectiveWallpaperId,
    wallpaperUrl: effectiveWallpaperUrl,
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

    return { engines, currentEngine };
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
      win?.gMozaikaSpatial?.getTabWorkspaceId?.(tab) ||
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

async function readRawHomeStore() {
  const filePath = getHomeStatePath();
  if (filePath && typeof IOUtils !== "undefined") {
    try {
      if (await IOUtils.exists(filePath)) {
        const text = await IOUtils.readUTF8(filePath);
        if (text && text.trim()) {
          return JSON.parse(text);
        }
      }
    } catch (err) {
      console.warn("[MozaikaNewTabParent] Failed reading mozaika-home-state.json:", err);
    }
  }
  try {
    const backup = getPrefString(HOME_STATE_PREF_BACKUP, "");
    if (backup) {
      return JSON.parse(backup);
    }
  } catch (_) {}
  return null;
}

export async function readPersistedHomeState(wsId = "ws-default") {
  const raw = await readRawHomeStore();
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

export async function writePersistedHomeState(homeState, wsId = "ws-default") {
  const targetWs = String(wsId || "ws-default").trim() || "ws-default";
  const existingRaw = (await readRawHomeStore()) || {};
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

  const cleanState = { ...homeState };
  delete cleanState.workspaces;
  delete cleanState.workspaceWallpapers;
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

  const json = JSON.stringify(fullStore, null, 2);
  const filePath = getHomeStatePath();
  if (filePath && typeof IOUtils !== "undefined") {
    await IOUtils.writeUTF8(filePath, json, {
      tmpPath: `${filePath}.tmp`,
    });
  }
  try {
    if (typeof Services !== "undefined" && Services.prefs) {
      const compact = JSON.stringify(fullStore);
      if (compact.length <= MAX_PREF_BACKUP_BYTES) {
        Services.prefs.setStringPref(HOME_STATE_PREF_BACKUP, compact);
      } else {
        Services.prefs.clearUserPref(HOME_STATE_PREF_BACKUP);
      }
      if (cleanState && typeof cleanState === "object") {
        if (VALID_GRID_PRESETS.has(cleanState.gridPreset)) {
          Services.prefs.setStringPref("mozaika.home.gridPreset", cleanState.gridPreset);
        }
        if (VALID_ICON_SIZES.has(cleanState.iconSize)) {
          Services.prefs.setStringPref("mozaika.home.iconSize", cleanState.iconSize);
        }
        if (VALID_SEARCH_POSITIONS.has(cleanState.searchPosition)) {
          Services.prefs.setStringPref("mozaika.home.searchPosition", cleanState.searchPosition);
        }
      }
    }
  } catch (_) {}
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

function scheduleBroadcastThemeUpdated() {
  if (gThemeBroadcastTimer || typeof Services === "undefined") return;
  const run = async () => {
    gThemeBroadcastTimer = null;
    if (gActiveParents.size === 0) return;
    const win = getPrimaryBrowserWindow();
    const theme = await collectContentThemePayload(win);
    const payload = {
      ...theme,
      gridPreset: getGridPreset(),
      iconSize: getIconSize(),
      searchPosition: getSearchPosition(),
    };
    MozaikaNewTabParent.broadcast("ThemeUpdated", payload);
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
      scheduleBroadcastEnginesUpdated();
      return;
    }
    if (topic === "nsPref:changed" && typeof data === "string") {
      if (
        data.startsWith("mozaika.theme.") ||
        data.startsWith("mozaika.home.gridPreset") ||
        data.startsWith("mozaika.home.iconSize") ||
        data.startsWith("mozaika.home.searchPosition") ||
        data.startsWith("mozaika.home.blur") ||
        data === "browser.theme.toolbar-theme" ||
        data === "layout.css.prefers-color-scheme.content-override" ||
        data === "extensions.activeThemeID"
      ) {
        scheduleBroadcastThemeUpdated();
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
        const [{ engines, currentEngine }, homeState, widgets] = await Promise.all([
          getSearchEnginesPayload(isPrivate, deps.SearchService),
          readPersistedHomeState(wsId),
          deps.WidgetHost?.listWidgets?.().catch(() => []) || [],
        ]);
        const theme = await collectContentThemePayload(win, wsId);
        const essentials = collectEssentialsPayload(win);
        return {
          homeEnabled: getPrefBool("mozaika.home.enabled", true),
          workspaceId: wsId,
          gridPreset: getGridPreset(),
          iconSize: getIconSize(),
          searchPosition: getSearchPosition(),
          theme,
          essentials,
          engines,
          currentEngine,
          homeState,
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
        await writePersistedHomeState(homeState, wsId);
        MozaikaNewTabParent.broadcast(
          "HomeStateUpdated",
          { homeState, workspaceId: wsId },
          { exclude: this, workspaceId: wsId }
        );
        return { ok: true, homeState, workspaceId: wsId };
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

        const placesPromise = queryPlacesSuggestions(trimmed, 4, deps.PlacesUtils);

        const [sugRes, places] = await Promise.all([suggestionPromise, placesPromise]);
        return {
          engineName: engine?.name || String(data?.engineName || ""),
          remote: sugRes.remote,
          local: sugRes.local,
          places,
        };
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
        switch (op) {
          case "setWallpaper": {
            const wpId = String(data?.wallpaperId ?? data?.value ?? "nebula");
            gWallpaperDataUriCache.clear();
            if (wsId && wsId !== "ws-default") {
              try {
                const solidMatch = themeMgr?.getSolidWallpaperById?.(wpId);
                const wpUrl =
                  solidMatch && typeof themeMgr?.makeSolidWallpaperDataUri === "function"
                    ? themeMgr.makeSolidWallpaperDataUri(solidMatch.color)
                    : `resource://mozaika/src/browser/themes/wallpapers/${wpId}.svg`;
                Services.prefs?.setStringPref?.(
                  `mozaika.workspaces.wallpaper.${wsId}`,
                  JSON.stringify({
                    wallpaperId: wpId,
                    wallpaperUrl: wpUrl,
                  })
                );
              } catch (_) {}
            } else if (typeof data?.keepSource === "boolean") {
              themeMgr?.setWallpaper?.(wpId, { keepSource: data.keepSource });
            } else {
              themeMgr?.setWallpaper?.(wpId);
            }
            break;
          }
          case "setVariant":
            themeMgr?.setVariant?.(String(data?.variant ?? data?.variantId ?? data?.value ?? "tonalSpot"));
            break;
          case "setAppearance":
            themeMgr?.setAppearanceMode?.(
              String(data?.appearance ?? data?.appearanceMode ?? data?.mode ?? data?.value ?? "system")
            );
            break;
          case "setBlur":
            themeMgr?.setBlurEnabled?.(Boolean(data?.enabled ?? data?.blurEnabled ?? data?.value));
            break;
          case "setBlurIntensity":
            themeMgr?.setBlurIntensity?.(
              data?.intensity ?? data?.blurIntensity ?? data?.percent ?? data?.value,
              data?.percent
            );
            break;
          case "setCustomWallpaper":
            if (data?.dataUrl) {
              const rawDataUrl = String(data.dataUrl);
              gWallpaperDataUriCache.clear();
              if (wsId && wsId !== "ws-default") {
                try {
                  Services.prefs?.setStringPref?.(
                    `mozaika.workspaces.wallpaper.${wsId}`,
                    JSON.stringify({
                      wallpaperId: "custom",
                      wallpaperUrl: rawDataUrl,
                      seedHex: data?.seedHex || null,
                    })
                  );
                } catch (_) {}
              } else {
                const fileName = data?.fileName ? String(data.fileName) : "";
                if (typeof data?.keepSource === "boolean" || fileName) {
                  themeMgr?.setCustomWallpaper?.(rawDataUrl, data?.seedHex || null, {
                    ...(typeof data?.keepSource === "boolean" ? { keepSource: data.keepSource } : {}),
                    ...(fileName ? { fileName } : {}),
                  });
                } else {
                  themeMgr?.setCustomWallpaper?.(rawDataUrl, data?.seedHex || null);
                }
                if (
                  rawDataUrl.startsWith("data:") &&
                  themeMgr?.customWallpaperData?.startsWith("file://")
                ) {
                  gWallpaperDataUriCache.set(themeMgr.customWallpaperData, rawDataUrl);
                }
              }
            }
            break;
          case "removeCustomWallpaper":
            gWallpaperDataUriCache.clear();
            themeMgr?.removeCustomWallpaper?.();
            break;
          case "setUseWallpaperColors":
            themeMgr?.setUseWallpaperColors?.(Boolean(data?.enabled ?? data?.value));
            break;
          case "setSeedColor":
            if (data?.seedHex || data?.value) {
              themeMgr?.setSeedColor?.(String(data.seedHex || data.value));
            }
            break;
          case "setThemeMode":
            themeMgr?.setThemeMode?.(String(data?.mode ?? data?.value ?? "materialYou"));
            break;
          case "setGridPreset": {
            const preset = String(data?.gridPreset ?? data?.preset ?? data?.value ?? "5x4");
            if (!VALID_GRID_PRESETS.has(preset)) {
              throw new Error(`Invalid gridPreset: ${preset}`);
            }
            Services.prefs.setStringPref("mozaika.home.gridPreset", preset);
            Services.prefs?.savePrefFile?.(null);
            break;
          }
          case "setIconSize": {
            const size = String(data?.iconSize ?? data?.size ?? data?.value ?? "medium");
            if (!VALID_ICON_SIZES.has(size)) {
              throw new Error(`Invalid iconSize: ${size}`);
            }
            Services.prefs.setStringPref("mozaika.home.iconSize", size);
            Services.prefs?.savePrefFile?.(null);
            break;
          }
          case "setSearchPosition": {
            const pos = String(data?.searchPosition ?? data?.position ?? data?.value ?? "top");
            if (!VALID_SEARCH_POSITIONS.has(pos)) {
              throw new Error(`Invalid searchPosition: ${pos}`);
            }
            Services.prefs.setStringPref("mozaika.home.searchPosition", pos);
            Services.prefs?.savePrefFile?.(null);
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
          default:
            throw new Error(`Unknown ThemeCustomize op: ${op}`);
        }

        const theme = await collectContentThemePayload(win, wsId);
        const gridPreset = getGridPreset();
        const iconSize = getIconSize();
        const searchPosition = getSearchPosition();
        const payload = { ...theme, gridPreset, iconSize, searchPosition, workspaceId: wsId };
        const isWsScopedWallpaper =
          (op === "setWallpaper" || op === "setCustomWallpaper") && wsId && wsId !== "ws-default";
        MozaikaNewTabParent.broadcast("ThemeUpdated", payload, {
          workspaceId: isWsScopedWallpaper ? wsId : null,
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
}
