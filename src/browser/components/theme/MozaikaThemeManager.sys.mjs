/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * MozaikaThemeManager.sys.mjs
 *
 * Modular Material You (M3 / HCT) Dynamic Theming & Acorn Token Engine.
 * Extracted from SpatialTableManager.js into a cached native Gecko ES module.
 */

export const MOZAIKA_LEGACY_WALLPAPERS = [
  { id: "nebula", name: "Deep Space Nebula", seed: "#818cf8", file: "resource://mozaika/src/browser/themes/wallpapers/nebula.svg" },
  { id: "forest", name: "Misty Evergreen Forest", seed: "#10b981", file: "resource://mozaika/src/browser/themes/wallpapers/forest.svg" },
  { id: "cyberpunk", name: "Cyber Twilight", seed: "#f43f5e", file: "resource://mozaika/src/browser/themes/wallpapers/cyberpunk.svg" },
  { id: "sunset", name: "Sunset Horizon", seed: "#f59e0b", file: "resource://mozaika/src/browser/themes/wallpapers/sunset.svg" },
  { id: "minimal", name: "Nordic Minimalist", seed: "#38bdf8", file: "resource://mozaika/src/browser/themes/wallpapers/minimal.svg" },
  { id: "obsidian", name: "Obsidian Stealth", seed: "#312e81", file: "resource://mozaika/src/browser/themes/wallpapers/obsidian.svg" },
];

export const MOZAIKA_SOLID_WALLPAPERS = [
  { id: "solid-pure-black", name: "Pure Black", color: "#000000", seed: "#000000" },
  { id: "solid-pure-white", name: "Pure White", color: "#ffffff", seed: "#ffffff" },
  { id: "solid-charcoal", name: "Charcoal", color: "#18181b", seed: "#000000" },
  { id: "solid-slate", name: "Slate", color: "#1e293b", seed: "#3b82f6" },
  { id: "solid-navy", name: "Midnight Blue", color: "#172554", seed: "#4f46e5" },
  { id: "solid-forest", name: "Deep Pine", color: "#14332a", seed: "#10b981" },
  { id: "solid-teal", name: "Deep Teal", color: "#134e4a", seed: "#0d9488" },
  { id: "solid-plum", name: "Muted Plum", color: "#2e1f3d", seed: "#a855f7" },
  { id: "solid-burgundy", name: "Burgundy", color: "#3b1724", seed: "#e11d48" },
  { id: "solid-espresso", name: "Espresso", color: "#2d2118", seed: "#d97706" },
  { id: "solid-mist", name: "Soft Mist", color: "#e4e4e7", seed: "#ffffff" },
  { id: "solid-sand", name: "Warm Sand", color: "#ebe3d5", seed: "#d97706" },
];

export function makeSolidWallpaperDataUri(hex) {
  const clean = /^#[0-9a-fA-F]{6}$/.test(String(hex || "").trim())
    ? String(hex).trim()
    : "#131318";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="${clean}"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function buildAmbientGradient(scheme) {
  const pCont = scheme?.primaryContainer || "#3c4279";
  const tCont = scheme?.tertiaryContainer || scheme?.primary || "#5f3b53";
  const sCont = scheme?.secondaryContainer || scheme?.primaryContainer || "#444559";
  const surf = scheme?.surface || "#131318";
  return `radial-gradient(circle at 16% 18%, ${pCont} 0%, transparent 56%), radial-gradient(circle at 84% 82%, ${tCont} 0%, transparent 58%), radial-gradient(circle at 75% 15%, ${sCont} 0%, transparent 48%), linear-gradient(135deg, ${pCont} 0%, ${surf} 52%, ${tCont} 100%)`;
}

// ============================================================================
// Dark / Light Brand Logo Switcher (In-Browser UI + Live Win32 Taskbar Icon)
// ============================================================================

export const MOZAIKA_ICON_MODE_PREF = "mozaika.theme.iconMode";
export const MOZAIKA_PRIVATE_SEED_HEX = "#9b5de5";

export function isPrivateBrowserWindow(win) {
  if (!win) return false;
  try {
    if (win.document?.documentElement?.getAttribute?.("privatebrowsingmode") === "temporary") {
      return true;
    }
    if (win.PrivateBrowsingUtils?.isWindowPrivate?.(win)) {
      return true;
    }
  } catch (_) {}
  return false;
}

export function buildPrivateWindowThemeSnapshot({ engine = null, prefs = null, win = null } = {}) {
  const prefSvc = prefs || (typeof Services !== "undefined" ? Services.prefs : null);
  const getBool = (k, d = false) => {
    try {
      return prefSvc ? Boolean(prefSvc.getBoolPref(k, d)) : d;
    } catch (_) {
      return d;
    }
  };
  const getStr = (k, d = "") => {
    try {
      return prefSvc ? prefSvc.getStringPref(k, d) || d : d;
    } catch (_) {
      return d;
    }
  };
  const getInt = (k, d = 0) => {
    try {
      return prefSvc ? Number(prefSvc.getIntPref(k, d)) : d;
    } catch (_) {
      return d;
    }
  };

  const blurEnabled = getBool("mozaika.theme.blur", true);
  const rawBlurInt = getStr("mozaika.theme.blurIntensity", "balanced");
  const blurIntensity = ["subtle", "balanced", "deep"].includes(rawBlurInt)
    ? rawBlurInt
    : "balanced";
  const defaultBlurPct =
    blurIntensity === "subtle" ? 30 : blurIntensity === "deep" ? 90 : 60;
  const rawBlurPct = Number(getInt("mozaika.theme.blurIntensityPercent", defaultBlurPct)) || defaultBlurPct;
  const blurPct = Math.max(10, Math.min(100, rawBlurPct));

  const m3 =
    engine && typeof engine.generateM3Schemes === "function"
      ? engine.generateM3Schemes(MOZAIKA_PRIVATE_SEED_HEX, true)
      : null;
  const baseScheme = m3?.variants?.tonalSpot || {};
  const scheme = {
    ...baseScheme,
    primary: "#d8b4fe",
    onPrimary: "#3b1764",
    primaryContainer: "#4c2378",
    onPrimaryContainer: "#f3e8ff",
    secondary: "#c9b6e4",
    onSecondary: "#2e1f47",
    secondaryContainer: "#35264f",
    onSecondaryContainer: "#ede9fe",
    tertiary: "#f0abfc",
    onTertiary: "#4a154b",
    tertiaryContainer: "#5b2166",
    onTertiaryContainer: "#fae8ff",
    surface: "#121018",
    surfaceDim: "#0e0c14",
    surfaceBright: "#2e2740",
    surfaceContainerLowest: "#0c0a11",
    surfaceContainerLow: "#181422",
    surfaceContainer: "#1d1829",
    surfaceContainerHigh: "#262036",
    surfaceContainerHighest: "#312945",
    onSurface: "#efeaf7",
    onSurfaceVariant: "#c4bad4",
    outline: "#8e7ea8",
    outlineVariant: "rgba(216, 180, 254, 0.16)",
    background: "#121018",
    onBackground: "#efeaf7",
  };

  const cssVars = {
    ...(engine && typeof engine.toCSSVariables === "function"
      ? engine.toCSSVariables(scheme)
      : {}),
    "--md-sys-color-primary": scheme.primary,
    "--md-sys-color-on-primary": scheme.onPrimary,
    "--md-sys-color-primary-container": scheme.primaryContainer,
    "--md-sys-color-on-primary-container": scheme.onPrimaryContainer,
    "--md-sys-color-secondary": scheme.secondary,
    "--md-sys-color-on-secondary": scheme.onSecondary,
    "--md-sys-color-secondary-container": scheme.secondaryContainer,
    "--md-sys-color-on-secondary-container": scheme.onSecondaryContainer,
    "--md-sys-color-tertiary": scheme.tertiary,
    "--md-sys-color-on-tertiary": scheme.onTertiary,
    "--md-sys-color-tertiary-container": scheme.tertiaryContainer,
    "--md-sys-color-on-tertiary-container": scheme.onTertiaryContainer,
    "--md-sys-color-surface": scheme.surface,
    "--md-sys-color-surface-dim": scheme.surfaceDim,
    "--md-sys-color-surface-bright": scheme.surfaceBright,
    "--md-sys-color-surface-container-lowest": scheme.surfaceContainerLowest,
    "--md-sys-color-surface-container-low": scheme.surfaceContainerLow,
    "--md-sys-color-surface-container": scheme.surfaceContainer,
    "--md-sys-color-surface-container-high": scheme.surfaceContainerHigh,
    "--md-sys-color-surface-container-highest": scheme.surfaceContainerHighest,
    "--md-sys-color-on-surface": scheme.onSurface,
    "--md-sys-color-on-surface-variant": scheme.onSurfaceVariant,
    "--md-sys-color-outline": scheme.outline,
    "--md-sys-color-outline-variant": scheme.outlineVariant,
    "--md-sys-color-background": scheme.background,
    "--md-sys-color-on-background": scheme.onBackground,
    "--mozaika-primary-color": scheme.primary,
    "--mozaika-surface-color": scheme.surface,
    "--mozaika-surface-container": scheme.surfaceContainer,
    "--mozaika-outline-color": scheme.outlineVariant,
    "--mozaika-accent": scheme.primary,
    "--mozaika-accent-secondary": scheme.tertiary,
    "--mozaika-accent-glow": "rgba(192, 132, 252, 0.36)",
    "--mozaika-text-primary": scheme.onSurface,
    "--mozaika-text-muted": scheme.onSurfaceVariant,
    ...computeDormantIconTintVars(scheme.primary, true, "tonalSpot"),
  };

  const oklabTokens =
    engine && typeof engine.computeOklabActivePillTokens === "function"
      ? engine.computeOklabActivePillTokens(scheme, true)
      : null;
  const oklabVars = oklabTokens
    ? {
        "--mozaika-oklab-tint-base": oklabTokens.tintBase,
        "--mozaika-oklab-floating-base": oklabTokens.floatingBase,
        "--mozaika-oklab-pill-bg": oklabTokens.pillBg,
        "--mozaika-oklab-pill-bg-hover": oklabTokens.pillBgHover,
        "--mozaika-oklab-pill-border": oklabTokens.pillBorder,
        "--mozaika-oklab-pill-fg": oklabTokens.pillFg,
      }
    : {
        "--mozaika-oklab-tint-base": "#1d1829",
        "--mozaika-oklab-floating-base": "#262036",
        "--mozaika-oklab-pill-bg": "#4c2378",
        "--mozaika-oklab-pill-bg-hover": "#5c2b91",
        "--mozaika-oklab-pill-border": "rgba(216, 180, 254, 0.28)",
        "--mozaika-oklab-pill-fg": "#f3e8ff",
      };

  const blurRadius = Math.round(40 - blurPct * 0.22);
  const blurSaturate = Math.round(115 + blurPct * 0.75);
  const surfaceMix = Math.round(92 - blurPct * 0.32);
  const floatingMix = Math.round(94 - blurPct * 0.24);
  const pillMix = Math.round(76 - blurPct * 0.35);
  const recessedMix = Math.round(93 - blurPct * 0.1);
  const blurVars = {
    "--mozaika-blur-radius": `${blurRadius}px`,
    "--mozaika-blur-saturate": `${blurSaturate}%`,
    "--mozaika-blur-surface-mix": `${surfaceMix}%`,
    "--mozaika-blur-floating-mix": `${floatingMix}%`,
    "--mozaika-blur-pill-mix": `${pillMix}%`,
    "--mozaika-blur-recessed-mix": `${recessedMix}%`,
    "--mozaika-blur-intensity-pct": `${blurPct}%`,
  };

  const ambientGradient =
    "radial-gradient(circle at 18% 16%, #4c2378 0%, transparent 56%), " +
    "radial-gradient(circle at 82% 84%, #5b2166 0%, transparent 58%), " +
    "radial-gradient(circle at 74% 14%, #35264f 0%, transparent 48%), " +
    "linear-gradient(135deg, #211536 0%, #121018 54%, #26163a 100%)";

  const lwt =
    engine && typeof engine.toFirefoxLwtPayload === "function"
      ? engine.toFirefoxLwtPayload(scheme, true)
      : null;

  return {
    workspaceId: "ws-private",
    hasCustomSpaceTheme: false,
    isPrivate: true,
    mode: "materialYou",
    isDark: true,
    source: "color",
    variant: "tonalSpot",
    seedHex: MOZAIKA_PRIVATE_SEED_HEX,
    wallpaperId: "",
    wallpaperUrl: "",
    solidColor: "",
    hasPersistentBackdrop: false,
    blurEnabled,
    blurIntensity,
    blurPct,
    blurVars,
    cssVars,
    oklabVars,
    ambientGradient,
    iconMode: "dark",
    surface: scheme.surface,
    scheme,
    lwt,
    home: null,
  };
}

export function normalizeBrandIconMode(mode) {
  const clean = String(mode || "").trim().toLowerCase();
  return clean === "dark" || clean === "light" || clean === "auto" ? clean : "auto";
}

export function resolveBrandIconVariant(isDark = true, iconMode = "auto") {
  const mode = normalizeBrandIconMode(iconMode);
  if (mode === "dark") return "dark";
  if (mode === "light") return "light";
  return isDark ? "dark" : "light";
}

export function getBrandIconModePref(winOrPrefs = null) {
  try {
    const prefs =
      winOrPrefs?.getStringPref
        ? winOrPrefs
        : winOrPrefs?.Services?.prefs ||
          winOrPrefs?.gMozaikaSpatial?.getServices?.()?.prefs ||
          (typeof Services !== "undefined" ? Services.prefs : null);
    if (prefs?.getStringPref) {
      return normalizeBrandIconMode(prefs.getStringPref(MOZAIKA_ICON_MODE_PREF, "auto"));
    }
  } catch (_) {}
  return "auto";
}

export function getBrandLogoUriForTheme(isDark = true, size = 64, iconMode = "auto", { isPrivate = false } = {}) {
  const variant = isPrivate ? "private" : resolveBrandIconVariant(isDark, iconMode);
  const allowed = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256, 512];
  const sz = allowed.includes(Number(size)) ? Number(size) : 64;
  return `resource://mozaika/branding/mozaika-${variant}-${sz}.png`;
}

let _winUser32Cache = null;
let _winShell32Cache = null;
let _lastPersistedVariant = "";
const _winIconState = new WeakMap();

function _getWin32IconApi() {
  if (_winUser32Cache !== null) return _winUser32Cache || null;
  try {
    const svc = typeof Services !== "undefined" ? Services : null;
    if (svc?.appinfo?.OS !== "WINNT" || typeof ChromeUtils?.importESModule !== "function") {
      _winUser32Cache = false;
      return null;
    }
    const { ctypes } = ChromeUtils.importESModule("resource://gre/modules/ctypes.sys.mjs");
    if (!ctypes) {
      _winUser32Cache = false;
      return null;
    }
    const user32 = ctypes.open("user32.dll");
    const CreateIconFromResourceEx = user32.declare(
      "CreateIconFromResourceEx",
      ctypes.winapi_abi,
      ctypes.voidptr_t,
      ctypes.uint8_t.ptr,
      ctypes.uint32_t,
      ctypes.int32_t,
      ctypes.uint32_t,
      ctypes.int32_t,
      ctypes.int32_t,
      ctypes.uint32_t
    );
    const SendMessageW = user32.declare(
      "SendMessageW",
      ctypes.winapi_abi,
      ctypes.intptr_t,
      ctypes.voidptr_t,
      ctypes.uint32_t,
      ctypes.uintptr_t,
      ctypes.intptr_t
    );
    const DestroyIcon = user32.declare(
      "DestroyIcon",
      ctypes.winapi_abi,
      ctypes.int32_t,
      ctypes.voidptr_t
    );
    _winUser32Cache = { ctypes, user32, CreateIconFromResourceEx, SendMessageW, DestroyIcon };
    return _winUser32Cache;
  } catch (_) {
    _winUser32Cache = false;
    return null;
  }
}

function _getWin32ShellNotifyApi() {
  if (_winShell32Cache !== null) return _winShell32Cache || null;
  try {
    const api = _getWin32IconApi();
    if (!api?.ctypes) {
      _winShell32Cache = false;
      return null;
    }
    const { ctypes } = api;
    const shell32 = ctypes.open("shell32.dll");
    const SHChangeNotify = shell32.declare(
      "SHChangeNotify",
      ctypes.winapi_abi,
      ctypes.void_t,
      ctypes.long,
      ctypes.uint32_t,
      ctypes.voidptr_t,
      ctypes.voidptr_t
    );
    _winShell32Cache = { ctypes, shell32, SHChangeNotify };
    return _winShell32Cache;
  } catch (_) {
    _winShell32Cache = false;
    return null;
  }
}

function _resolveMozaikaRootDirPath() {
  try {
    const svc = typeof Services !== "undefined" ? Services : null;
    const xulCi = typeof Ci !== "undefined" ? Ci : null;
    if (!svc?.io || !xulCi?.nsIResProtocolHandler || !xulCi?.nsIFileURL) return "";
    const resProto = svc.io.getProtocolHandler("resource").QueryInterface(xulCi.nsIResProtocolHandler);
    if (!resProto?.hasSubstitution?.("mozaika")) return "";
    const subUri = resProto.getSubstitution("mozaika");
    const fileUrl = subUri?.QueryInterface?.(xulCi.nsIFileURL);
    return fileUrl?.file?.path || "";
  } catch (_) {
    return "";
  }
}

export function cleanupDynamicWindowIcons(win) {
  if (!win) return;
  const st = _winIconState.get(win);
  if (!st) return;
  if (st.timer) {
    try { win.clearTimeout?.(st.timer); } catch (_) {}
    st.timer = null;
  }
  const api = _getWin32IconApi();
  if (api) {
    for (const key of ["big", "small"]) {
      const h = st[key];
      if (h && !h.isNull?.()) {
        try { api.DestroyIcon(h); } catch (_) {}
      }
      st[key] = null;
    }
  }
  _winIconState.delete(win);
}

async function _applyWin32ModeIconNow(win, variant, token) {
  if (!win || win.closed) return false;
  const st = _winIconState.get(win);
  if (!st || st.token !== token) return false;

  const rootPath = _resolveMozaikaRootDirPath();
  if (!rootPath || typeof IOUtils?.read !== "function" || typeof PathUtils?.join !== "function") {
    return false;
  }

  // 1. Update running window HWND icons (Taskbar Hover Preview + Alt+Tab + unpinned Taskbar)
  const api = _getWin32IconApi();
  if (api) {
    const xulCi = win.Ci || (typeof Ci !== "undefined" ? Ci : null);
    let nativeHandle = "";
    try {
      nativeHandle =
        win.docShell?.treeOwner?.QueryInterface?.(xulCi?.nsIBaseWindow)?.nativeHandle || "";
    } catch (_) {}
    if (nativeHandle && !/^0x0+$/i.test(String(nativeHandle).trim())) {
      try {
        const [pngBig, pngSmall] = await Promise.all([
          IOUtils.read(PathUtils.join(rootPath, "branding", `mozaika-${variant}-256.png`)),
          IOUtils.read(PathUtils.join(rootPath, "branding", `mozaika-${variant}-32.png`)),
        ]);
        const latest = _winIconState.get(win);
        if (latest && latest.token === token && !win.closed && pngBig?.length && pngSmall?.length) {
          const { ctypes, CreateIconFromResourceEx, SendMessageW, DestroyIcon } = api;
          const hwnd = ctypes.voidptr_t(ctypes.UInt64(nativeHandle));
          const bufBig = ctypes.uint8_t.array(pngBig.length)(pngBig);
          const bufSmall = ctypes.uint8_t.array(pngSmall.length)(pngSmall);
          const hBig = CreateIconFromResourceEx(bufBig, pngBig.length, 1, 0x00030000, 256, 256, 0);
          const hSmall = CreateIconFromResourceEx(bufSmall, pngSmall.length, 1, 0x00030000, 32, 32, 0);
          if (hBig && !hBig.isNull()) {
            SendMessageW(hwnd, 0x0080, 1, ctypes.cast(hBig, ctypes.intptr_t));
            if (latest.big && !latest.big.isNull()) {
              try { DestroyIcon(latest.big); } catch (_) {}
            }
            latest.big = hBig;
          }
          if (hSmall && !hSmall.isNull()) {
            SendMessageW(hwnd, 0x0080, 0, ctypes.cast(hSmall, ctypes.intptr_t));
            if (latest.small && !latest.small.isNull()) {
              try { DestroyIcon(latest.small); } catch (_) {}
            }
            latest.small = hSmall;
          }
        }
      } catch (_) {}
    }
  }

  // 2. Sync static .ico files for pinned taskbar shortcut & future windows when Dark/Light changes
  // NEVER overwrite global normal-window icons when applying the Private Window icon.
  if (variant !== "private" && _lastPersistedVariant !== variant && typeof IOUtils?.write === "function") {
    try {
      const icoBytes = await IOUtils.read(
        PathUtils.join(rootPath, "branding", `mozaika-${variant}.ico`)
      );
      if (icoBytes?.length) {
        const writeTargets = [
          PathUtils.join(rootPath, "branding", "mozaika.ico"),
          PathUtils.join(rootPath, "branding", "firefox.ico"),
          PathUtils.join(rootPath, "mozaika-core", "browser", "chrome", "icons", "default", "main-window.ico"),
          PathUtils.join(rootPath, "mozaika-core", "browser", "chrome", "icons", "default", "default.ico"),
          PathUtils.join(rootPath, "mozaika-core", "chrome", "icons", "default", "main-window.ico"),
          PathUtils.join(rootPath, "mozaika-core", "chrome", "icons", "default", "default.ico"),
          PathUtils.join(rootPath, ".runtime", "firefox-dev", "browser", "chrome", "icons", "default", "main-window.ico"),
          PathUtils.join(rootPath, ".runtime", "firefox-dev", "browser", "chrome", "icons", "default", "default.ico"),
          PathUtils.join(rootPath, ".runtime", "firefox-dev", "chrome", "icons", "default", "main-window.ico"),
          PathUtils.join(rootPath, ".runtime", "firefox-dev", "chrome", "icons", "default", "default.ico"),
        ];
        let wroteAny = false;
        for (const dest of writeTargets) {
          try {
            const parent = PathUtils.parent(dest);
            if (parent && (await IOUtils.exists(parent))) {
              await IOUtils.write(dest, icoBytes);
              wroteAny = true;
            }
          } catch (_) {}
        }
        if (wroteAny) {
          _lastPersistedVariant = variant;
          try {
            const sh = _getWin32ShellNotifyApi();
            if (sh?.SHChangeNotify) {
              sh.SHChangeNotify(0x08000000, 0x0000, sh.ctypes.voidptr_t(0), sh.ctypes.voidptr_t(0));
            }
          } catch (_) {}
        }
      }
    } catch (_) {}
  }
  return true;
}

export function syncDynamicWindowIcon(win, isDark = true, { immediate = false, iconMode = null, isPrivate = false } = {}) {
  if (!win || win.closed) return null;
  const dark = Boolean(isDark);
  const privateWin = Boolean(isPrivate) || isPrivateBrowserWindow(win);
  const resolvedMode = normalizeBrandIconMode(iconMode || getBrandIconModePref(win));
  const variant = privateWin ? "private" : resolveBrandIconVariant(dark, resolvedMode);
  const logoUri = getBrandLogoUriForTheme(dark, 64, resolvedMode, { isPrivate: privateWin });
  win.__mozaikaDynamicTabIconUri = logoUri;
  win.__mozaikaBrandIconVariant = variant;
  win.__mozaikaBrandIconMode = resolvedMode;
  try {
    win.document?.documentElement?.setAttribute?.("mozaika-brand-icon", variant);
    win.document?.documentElement?.setAttribute?.("mozaika-brand-icon-mode", resolvedMode);
    if (privateWin) {
      win.document?.documentElement?.setAttribute?.("mozaika-private-window", "true");
    }
    win.document?.documentElement?.style?.setProperty?.(
      "--mozaika-brand-logo-url",
      `url("${logoUri}")`
    );
  } catch (_) {}

  let st = _winIconState.get(win);
  if (!st) {
    st = { token: 0, timer: null, big: null, small: null, lastVariant: "" };
    _winIconState.set(win, st);
    try {
      win.addEventListener?.("unload", () => cleanupDynamicWindowIcons(win), { once: true });
    } catch (_) {}
  }

  if (
    st.lastVariant === variant &&
    (st.big || st.small) &&
    (variant === "private" || _lastPersistedVariant === variant)
  ) {
    return logoUri;
  }
  st.lastVariant = variant;
  st.token += 1;
  const token = st.token;

  if (st.timer) {
    try { win.clearTimeout?.(st.timer); } catch (_) {}
    st.timer = null;
  }

  if (immediate || typeof win.setTimeout !== "function") {
    void _applyWin32ModeIconNow(win, variant, token);
  } else {
    st.timer = win.setTimeout(() => {
      st.timer = null;
      void _applyWin32ModeIconNow(win, variant, token);
    }, 60);
  }
  return logoUri;
}

export const MOZAIKA_DEFAULT_WORKSPACE_ID = "ws-default";
export const MOZAIKA_WORKSPACE_THEME_PREF_PREFIX = "mozaika.workspaces.theme.";
export const MOZAIKA_WORKSPACE_WALLPAPER_PREF_PREFIX = "mozaika.workspaces.wallpaper.";

const WORKSPACE_THEME_ALLOWED_KEYS = [
  "mode",
  "source",
  "variant",
  "seedHex",
  "wallpaperSeedHex",
  "wallpaperId",
  "customWallpaperData",
  "customWallpaperName",
  "appearanceMode",
  "blurEnabled",
  "blurIntensity",
  "blurIntensityPercent",
];

function _normalizeWorkspaceId(wsId) {
  const clean = typeof wsId === "string" ? wsId.trim() : "";
  return clean || MOZAIKA_DEFAULT_WORKSPACE_ID;
}

function _safeWorkspaceFileToken(wsId) {
  return String(wsId || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 64);
}

export function normalizeThemeSource(val, fallback = "color") {
  const clean = typeof val === "string" ? val.trim().toLowerCase() : "";
  if (clean === "wallpaper") return "wallpaper";
  if (clean === "accent") return "accent";
  if (clean === "color") return "color";
  if (fallback === "wallpaper") return "wallpaper";
  if (fallback === "accent") return "accent";
  return "color";
}

function wrapLwtPayloadForWindow(lwt, win = null) {
  if (!lwt || typeof lwt !== "object") return null;
  const wrapped = { ...lwt };
  try {
    const outerId = win?.docShell?.outerWindowID;
    if (typeof outerId === "number" && Number.isFinite(outerId) && outerId > 0) {
      wrapped.window = outerId;
    }
  } catch (_) {}
  wrapped.wrappedJSObject = wrapped;
  return wrapped;
}

export function sanitizeWorkspaceThemeOverride(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = {};
  for (const key of WORKSPACE_THEME_ALLOWED_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    const val = raw[key];
    if (val === undefined || val === null) continue;
    if (key === "mode") {
      out.mode = val === "firefox" ? "firefox" : "materialYou";
    } else if (key === "source") {
      out.source = normalizeThemeSource(val, "color");
    } else if (key === "variant") {
      if (["tonalSpot", "vibrant", "expressive", "neutral", "lighter"].includes(String(val))) {
        out.variant = String(val);
      }
    } else if (key === "appearanceMode") {
      if (["system", "light", "dark"].includes(String(val))) {
        out.appearanceMode = String(val);
      }
    } else if (key === "blurEnabled") {
      out.blurEnabled = Boolean(val);
    } else if (key === "blurIntensity") {
      if (["subtle", "balanced", "deep"].includes(String(val))) {
        out.blurIntensity = String(val);
      }
    } else if (key === "blurIntensityPercent") {
      const n = Number(val);
      if (Number.isFinite(n)) {
        out.blurIntensityPercent = Math.max(10, Math.min(100, Math.round(n)));
      }
    } else {
      out[key] = String(val);
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

export function readWorkspaceThemeOverrideFromPrefs(prefSvc, wsId) {
  const cleanWsId = _normalizeWorkspaceId(wsId);
  if (!prefSvc || cleanWsId === MOZAIKA_DEFAULT_WORKSPACE_ID) return null;
  let parsedTheme = null;
  try {
    const raw = prefSvc.getStringPref(`${MOZAIKA_WORKSPACE_THEME_PREF_PREFIX}${cleanWsId}`, "");
    if (raw) {
      parsedTheme = sanitizeWorkspaceThemeOverride(JSON.parse(raw));
    }
  } catch (_) {
    parsedTheme = null;
  }

  // Transparently preserve legacy per-workspace wallpaper overrides if present
  try {
    const legacyRaw = prefSvc.getStringPref(`${MOZAIKA_WORKSPACE_WALLPAPER_PREF_PREFIX}${cleanWsId}`, "");
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      if (legacy && typeof legacy === "object") {
        const merged = parsedTheme ? { ...parsedTheme } : {};
        if (!merged.wallpaperId && legacy.wallpaperId) {
          merged.wallpaperId = String(legacy.wallpaperId);
        }
        if (
          !merged.customWallpaperData &&
          legacy.wallpaperId === "custom" &&
          legacy.wallpaperUrl
        ) {
          merged.customWallpaperData = String(legacy.wallpaperUrl);
        }
        if (!merged.wallpaperSeedHex && legacy.seedHex) {
          merged.wallpaperSeedHex = String(legacy.seedHex);
        }
        return sanitizeWorkspaceThemeOverride(merged);
      }
    }
  } catch (_) {}

  return parsedTheme;
}

export function computeDormantIconTintVars(primaryHex, isDark = true, variant = "tonalSpot") {
  const raw = String(primaryHex || "").trim().replace(/^#/, "");
  let r = 0;
  let g = 0;
  let b = 0;
  let valid = false;
  if (/^[0-9a-f]{3}$/i.test(raw)) {
    r = parseInt(raw[0] + raw[0], 16);
    g = parseInt(raw[1] + raw[1], 16);
    b = parseInt(raw[2] + raw[2], 16);
    valid = true;
  } else if (/^[0-9a-f]{6}$/i.test(raw)) {
    r = parseInt(raw.slice(0, 2), 16);
    g = parseInt(raw.slice(2, 4), 16);
    b = parseInt(raw.slice(4, 6), 16);
    valid = true;
  }
  const monoFilter = isDark
    ? "grayscale(100%) opacity(0.56) contrast(1.05)"
    : "grayscale(100%) opacity(0.62) contrast(1.06)";
  if (!valid) {
    return {
      "--mozaika-dormant-tint-hue": "0deg",
      "--mozaika-dormant-tint-filter": monoFilter,
    };
  }
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : l > 0.5 ? d / (2 - max - min) : d / (max + min);
  if (s < 0.08) {
    return {
      "--mozaika-dormant-tint-hue": "0deg",
      "--mozaika-dormant-tint-filter": monoFilter,
    };
  }
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  else if (max === gn) h = ((bn - rn) / d + 2) / 6;
  else h = ((rn - gn) / d + 4) / 6;
  const hDeg = h * 360;
  const rotDeg = Math.round(((hDeg - 38) % 360 + 360) % 360);
  const isNeutral = variant === "neutral";
  const sepiaPct = isNeutral ? 58 : 82;
  const satBase = isNeutral ? 115 : 150;
  const satPct = Math.round(satBase + Math.min(1, s) * (isNeutral ? 85 : 165));
  const brightPct = isDark ? 104 : 92;
  const opacity = isDark ? 0.74 : 0.78;
  return {
    "--mozaika-dormant-tint-hue": `${rotDeg}deg`,
    "--mozaika-dormant-tint-filter": `grayscale(100%) sepia(${sepiaPct}%) hue-rotate(${rotDeg}deg) saturate(${satPct}%) brightness(${brightPct}%) opacity(${opacity})`,
  };
}

export function buildStartupThemeSnapshot({ prefs = null, win = null, engine = null, workspaceId = null } = {}) {
  if (isPrivateBrowserWindow(win)) {
    return buildPrivateWindowThemeSnapshot({ engine, prefs, win });
  }
  const prefSvc = prefs || (typeof Services !== "undefined" ? Services.prefs : null);
  const getStr = (k, d = "") => {
    try {
      return prefSvc ? prefSvc.getStringPref(k, d) || d : d;
    } catch (_) {
      return d;
    }
  };
  const getBool = (k, d = false) => {
    try {
      return prefSvc ? Boolean(prefSvc.getBoolPref(k, d)) : d;
    } catch (_) {
      return d;
    }
  };
  const getInt = (k, d = 0) => {
    try {
      return prefSvc ? Number(prefSvc.getIntPref(k, d)) : d;
    } catch (_) {
      return d;
    }
  };

  const workspacesEnabled = getBool("mozaika.workspaces.enabled", true);
  const effectiveWorkspaceId = workspacesEnabled
    ? _normalizeWorkspaceId(workspaceId || getStr("mozaika.workspaces.active", MOZAIKA_DEFAULT_WORKSPACE_ID))
    : MOZAIKA_DEFAULT_WORKSPACE_ID;
  const wsOverride =
    effectiveWorkspaceId !== MOZAIKA_DEFAULT_WORKSPACE_ID
      ? readWorkspaceThemeOverrideFromPrefs(prefSvc, effectiveWorkspaceId)
      : null;

  const mode = wsOverride?.mode || getStr("mozaika.theme.mode", "materialYou");
  const source = normalizeThemeSource(
    wsOverride?.source || getStr("mozaika.theme.source", "color"),
    "color"
  );
  const variant = wsOverride?.variant || getStr("mozaika.theme.variant", "tonalSpot");
  const seedHex = wsOverride?.seedHex || getStr("mozaika.theme.seedHex", "#5b8def");
  const wallpaperSeedHex =
    wsOverride && Object.prototype.hasOwnProperty.call(wsOverride, "wallpaperSeedHex")
      ? wsOverride.wallpaperSeedHex
      : getStr("mozaika.theme.wallpaperSeedHex", "");
  const wallpaperId = wsOverride?.wallpaperId || getStr("mozaika.theme.wallpaperId", "solid-slate");
  const customWallpaperData =
    wsOverride && Object.prototype.hasOwnProperty.call(wsOverride, "customWallpaperData")
      ? wsOverride.customWallpaperData
      : getStr("mozaika.theme.wallpaperData", "");
  const appearanceMode = wsOverride?.appearanceMode || getStr("mozaika.theme.appearance", "dark");
  const iconMode = normalizeBrandIconMode(getStr(MOZAIKA_ICON_MODE_PREF, "auto"));
  const blurEnabled =
    wsOverride && typeof wsOverride.blurEnabled === "boolean"
      ? wsOverride.blurEnabled
      : getBool("mozaika.theme.blur", true);
  const rawBlurInt = wsOverride?.blurIntensity || getStr("mozaika.theme.blurIntensity", "balanced");
  const blurIntensity = ["subtle", "balanced", "deep"].includes(rawBlurInt)
    ? rawBlurInt
    : "balanced";
  const defaultBlurPct =
    blurIntensity === "subtle" ? 30 : blurIntensity === "deep" ? 90 : 60;
  const rawBlurPct =
    wsOverride && typeof wsOverride.blurIntensityPercent === "number"
      ? wsOverride.blurIntensityPercent
      : Number(getInt("mozaika.theme.blurIntensityPercent", defaultBlurPct)) || defaultBlurPct;
  const blurPct = Math.max(10, Math.min(100, rawBlurPct));

  let isDark = true;
  if (appearanceMode === "dark") {
    isDark = true;
  } else if (appearanceMode === "light") {
    isDark = false;
  } else {
    try {
      if (win?.matchMedia) {
        isDark = win.matchMedia("(prefers-color-scheme: dark)").matches;
      } else {
        isDark = getInt("ui.systemUsesDarkTheme", 1) !== 0;
      }
    } catch (_) {
      isDark = true;
    }
  }

  const solid = MOZAIKA_SOLID_WALLPAPERS.find((w) => w.id === wallpaperId) || null;
  const legacyWp = MOZAIKA_LEGACY_WALLPAPERS.find((w) => w.id === wallpaperId) || null;
  const hasPersistentBackdrop =
    mode !== "firefox" &&
    (source === "wallpaper" ||
      Boolean(solid) ||
      (wallpaperId === "custom" && Boolean(customWallpaperData)));

  let effectiveSeed = seedHex || "#818cf8";
  if (source === "wallpaper") {
    if (wallpaperId === "custom" && customWallpaperData) {
      effectiveSeed = wallpaperSeedHex || seedHex || "#818cf8";
    } else if (solid) {
      effectiveSeed = solid.seed || solid.color || "#818cf8";
    } else if (legacyWp?.seed) {
      effectiveSeed = legacyWp.seed;
    }
  }

  let wallpaperUrl = "";
  if (hasPersistentBackdrop) {
    if (wallpaperId === "custom" && customWallpaperData) {
      wallpaperUrl = customWallpaperData;
    } else if (solid) {
      wallpaperUrl = makeSolidWallpaperDataUri(solid.color);
    } else if (legacyWp?.file) {
      wallpaperUrl = legacyWp.file;
    }
  }

  const m3 =
    engine && typeof engine.generateM3Schemes === "function"
      ? engine.generateM3Schemes(
          effectiveSeed === "AccentColor" ? "#818cf8" : effectiveSeed,
          isDark
        )
      : null;
  const scheme = m3?.variants?.[variant] || m3?.variants?.tonalSpot || null;
  const cssVars = {
    ...(scheme && engine && typeof engine.toCSSVariables === "function"
      ? engine.toCSSVariables(scheme)
      : {}),
    ...computeDormantIconTintVars(scheme?.primary || effectiveSeed, isDark, variant),
  };
  const oklabTokens =
    scheme && engine && typeof engine.computeOklabActivePillTokens === "function"
      ? engine.computeOklabActivePillTokens(scheme, isDark)
      : null;
  const oklabVars = oklabTokens
    ? {
        "--mozaika-oklab-tint-base": oklabTokens.tintBase,
        "--mozaika-oklab-floating-base": oklabTokens.floatingBase,
        "--mozaika-oklab-pill-bg": oklabTokens.pillBg,
        "--mozaika-oklab-pill-bg-hover": oklabTokens.pillBgHover,
        "--mozaika-oklab-pill-border": oklabTokens.pillBorder,
        "--mozaika-oklab-pill-fg": oklabTokens.pillFg,
      }
    : {};
  const lwt =
    scheme && engine && typeof engine.toFirefoxLwtPayload === "function"
      ? engine.toFirefoxLwtPayload(scheme, isDark)
      : null;

  const blurRadius = Math.round(40 - blurPct * 0.22);
  const blurSaturate = Math.round(110 + blurPct * 0.7);
  const surfaceMix = Math.round(92 - blurPct * 0.32);
  const floatingMix = Math.round(94 - blurPct * 0.24);
  const pillMix = Math.round(76 - blurPct * 0.35);
  const recessedMix = isDark
    ? Math.round(93 - blurPct * 0.1)
    : Math.round(96 - blurPct * 0.08);
  const blurVars = {
    "--mozaika-blur-radius": `${blurRadius}px`,
    "--mozaika-blur-saturate": `${blurSaturate}%`,
    "--mozaika-blur-surface-mix": `${surfaceMix}%`,
    "--mozaika-blur-floating-mix": `${floatingMix}%`,
    "--mozaika-blur-pill-mix": `${pillMix}%`,
    "--mozaika-blur-recessed-mix": `${recessedMix}%`,
    "--mozaika-blur-intensity-pct": `${blurPct}%`,
  };

  const ambientGradient = buildAmbientGradient(scheme);

  const homeBlurCustom = getBool("mozaika.home.blurCustom", false);
  const homeBlurEnabled = homeBlurCustom
    ? getBool("mozaika.home.blurEnabled", blurEnabled)
    : blurEnabled;
  const homeBlurPct = homeBlurCustom
    ? Math.max(10, Math.min(100, getInt("mozaika.home.blurIntensityPercent", blurPct) || blurPct))
    : blurPct;
  const homeBlurTintPct = homeBlurCustom
    ? Math.max(0, Math.min(45, getInt("mozaika.home.blurTintPercent", 14)))
    : 14;
  const homeBlurIntensity =
    homeBlurPct <= 45 ? "subtle" : homeBlurPct >= 75 ? "deep" : "balanced";

  const homeGridPreset = getStr("mozaika.home.gridPreset", "5x4");
  const homeIconSize = getStr("mozaika.home.iconSize", "medium");
  const homeSearchPosition = getStr("mozaika.home.searchPosition", "top");

  return {
    workspaceId: effectiveWorkspaceId,
    hasCustomSpaceTheme: Boolean(wsOverride),
    mode,
    isDark,
    source,
    variant,
    seedHex: effectiveSeed,
    wallpaperId,
    wallpaperUrl,
    solidColor: solid?.color || "",
    hasPersistentBackdrop,
    blurEnabled,
    blurIntensity,
    blurPct,
    blurVars,
    cssVars,
    oklabVars,
    ambientGradient,
    iconMode,
    surface: scheme?.surface || (isDark ? "#131318" : "#fbf8ff"),
    lwt,
    home: {
      blurEnabled: homeBlurEnabled,
      blurIntensity: homeBlurIntensity,
      blurPct: homeBlurPct,
      blurRadius: Math.round(40 - homeBlurPct * 0.22),
      blurSaturate: Math.round(110 + homeBlurPct * 0.7),
      surfaceMix: Math.round(92 - homeBlurPct * 0.32),
      floatingMix: Math.round(94 - homeBlurPct * 0.24),
      tintPct: homeBlurTintPct,
      gridPreset: homeGridPreset,
      iconSize: homeIconSize,
      searchPosition: homeSearchPosition,
    },
  };
}

export function applyThemeSnapshotToWindow(win, snapshot) {
  if (!win?.document?.documentElement || !snapshot) return;
  const doc = win.document;
  const root = doc.documentElement;

  if (snapshot.mode === "firefox") {
    root.setAttribute("mozaika-theme-mode", "firefox");
    root.setAttribute("mozaika-theme-dark", snapshot.isDark ? "true" : "false");
    root.removeAttribute("mozaika-theme-variant");
    root.removeAttribute("mozaika-blur-ui");
    try {
      syncDynamicWindowIcon(win, Boolean(snapshot.isDark), {
        immediate: true,
        iconMode: snapshot.iconMode,
      });
    } catch (_) {}
    return;
  }

  root.setAttribute("mozaika-theme-mode", "materialYou");
  root.setAttribute("mozaika-theme-dark", snapshot.isDark ? "true" : "false");
  root.setAttribute("mozaika-theme-variant", snapshot.variant || "tonalSpot");
  if (snapshot.isPrivate) {
    root.setAttribute("mozaika-private-window", "true");
    root.setAttribute("mozaika-theme", "dark");
  }

  if (root.style?.setProperty) {
    for (const [k, v] of Object.entries(snapshot.cssVars || {})) {
      root.style.setProperty(k, v);
    }
    for (const [k, v] of Object.entries(snapshot.oklabVars || {})) {
      root.style.setProperty(k, v);
    }
  }

  const tabbox = doc.getElementById?.("tabbrowser-tabbox");
  if (snapshot.blurEnabled) {
    if (!doc.getElementById?.("mozaika-window-blur-layer") && typeof doc.createElement === "function") {
      try {
        const layer = doc.createElement("div");
        layer.id = "mozaika-window-blur-layer";
        layer.setAttribute("aria-hidden", "true");
        const host = doc.getElementById?.("main-window") || root || doc.body;
        if (host) {
          if (typeof host.prepend === "function") host.prepend(layer);
          else if (host.firstChild && typeof host.insertBefore === "function") {
            host.insertBefore(layer, host.firstChild);
          } else if (typeof host.appendChild === "function") {
            host.appendChild(layer);
          }
        }
      } catch (_) {}
    }
    root.setAttribute("mozaika-blur-ui", "true");
    root.setAttribute("mozaika-blur-intensity", snapshot.blurIntensity || "balanced");
    root.setAttribute("mozaika-blur-pct", String(snapshot.blurPct || 60));
    if (root.style?.setProperty) {
      for (const [k, v] of Object.entries(snapshot.blurVars || {})) {
        root.style.setProperty(k, v);
      }
      if (snapshot.hasPersistentBackdrop && snapshot.wallpaperUrl) {
        const cssUrl = `url("${snapshot.wallpaperUrl}")`;
        root.style.setProperty("--mozaika-wallpaper-url", cssUrl);
        root.style.setProperty("--mozaika-window-backdrop", cssUrl);
      } else if (snapshot.ambientGradient) {
        root.style.removeProperty("--mozaika-wallpaper-url");
        root.style.setProperty("--mozaika-window-backdrop", snapshot.ambientGradient);
      }
    }
  } else {
    root.removeAttribute("mozaika-blur-ui");
    root.removeAttribute("mozaika-blur-intensity");
    root.removeAttribute("mozaika-blur-pct");
  }

  if (tabbox) {
    if (snapshot.blurEnabled && snapshot.hasPersistentBackdrop && snapshot.wallpaperUrl) {
      tabbox.setAttribute("mozaika-wallpaper", "true");
      tabbox.style?.setProperty?.("--mozaika-wallpaper-url", `url("${snapshot.wallpaperUrl}")`);
    } else {
      tabbox.removeAttribute("mozaika-wallpaper");
      tabbox.style?.removeProperty?.("--mozaika-wallpaper-url");
    }
  }

  if (snapshot.lwt) {
    try {
      const svc = win.Services || (typeof Services !== "undefined" ? Services : null);
      const wrappedLwt = wrapLwtPayloadForWindow(snapshot.lwt, win);
      if (wrappedLwt) {
        svc?.obs?.notifyObservers?.(wrappedLwt, "lightweight-theme-styling-update");
      }
    } catch (_) {}
  }

  try {
    syncDynamicWindowIcon(win, Boolean(snapshot.isDark), {
      immediate: true,
      iconMode: snapshot.iconMode,
    });
  } catch (_) {}
}

export function publishStartupThemeSnapshot(snapshot) {
  if (!snapshot || snapshot.isPrivate === true) return;
  try {
    const ppmm = typeof Services !== "undefined" ? Services.ppmm : null;
    if (!ppmm?.sharedData?.set) return;
    // Strip non-cloneable LWT wrapper and avoid passing file:// URLs to content processes
    const contentWallpaperUrl =
      snapshot.hasPersistentBackdrop &&
      snapshot.wallpaperUrl &&
      !String(snapshot.wallpaperUrl).startsWith("file://")
        ? snapshot.wallpaperUrl
        : "";
    const customWallpaperFileUrl =
      snapshot.hasPersistentBackdrop &&
      snapshot.wallpaperUrl &&
      String(snapshot.wallpaperUrl).startsWith("file://")
        ? String(snapshot.wallpaperUrl)
        : "";
    ppmm.sharedData.set("mozaika:startupTheme", {
      mode: snapshot.mode,
      isDark: Boolean(snapshot.isDark),
      surface: snapshot.surface || (snapshot.isDark ? "#131318" : "#fbf8ff"),
      solidColor: snapshot.solidColor || "",
      wallpaperUrl: contentWallpaperUrl,
      customWallpaperFileUrl,
      ambientGradient: snapshot.ambientGradient || "",
      cssVars: snapshot.cssVars || {},
      blurVars: snapshot.blurVars || {},
      home: snapshot.home || null,
    });
    ppmm.sharedData.flush?.();
  } catch (_) {}
}

export class MozaikaThemeManager {
  constructor(spatialManager) {
    this.spatial = spatialManager;
    this.win = spatialManager.win;
    this.doc = spatialManager.doc;

    this.mode = this.spatial.getPrefString("mozaika.theme.mode", "materialYou");
    this.source = this.spatial.getPrefString("mozaika.theme.source", "color");
    this.variant = this.spatial.getPrefString("mozaika.theme.variant", "tonalSpot");
    this.seedHex = this.spatial.getPrefString("mozaika.theme.seedHex", "#5b8def");
    this.wallpaperSeedHex = this.spatial.getPrefString("mozaika.theme.wallpaperSeedHex", "");
    this.wallpaperId = this.spatial.getPrefString("mozaika.theme.wallpaperId", "solid-slate");
    this.customWallpaperData = this.spatial.getPrefString("mozaika.theme.wallpaperData", "");
    this.customWallpaperName = this.spatial.getPrefString("mozaika.theme.wallpaperName", "");
    this._customDataUriCache = { url: "", dataUri: "" };
    this._customDataUriCacheMap = new Map();
    this._customDataUriCallbacks = new Set();
    this._customDataUriPendingUrl = "";
    this.appearanceMode = this.spatial.getPrefString("mozaika.theme.appearance", "dark");
    this.iconMode = normalizeBrandIconMode(this.spatial.getPrefString(MOZAIKA_ICON_MODE_PREF, "auto"));
    this.blurEnabled = this.spatial.getPrefBool("mozaika.theme.blur", true);
    this.blurIntensity = this.spatial.getPrefString("mozaika.theme.blurIntensity", "balanced");
    const defaultBlurPct =
      this.blurIntensity === "subtle" ? 30 : this.blurIntensity === "deep" ? 90 : 60;
    this.blurIntensityPercent = this.spatial.getPrefInt(
      "mozaika.theme.blurIntensityPercent",
      defaultBlurPct
    );
    this.paletteId = this.wallpaperId;
    this.accent = this.seedHex;
    this.surface = "#131318";
    this.activeSchemes = null;

    this.WALLPAPERS = [
      { id: "nebula", name: "Deep Space Nebula", seed: "#818cf8", file: "resource://mozaika/src/browser/themes/wallpapers/nebula.svg" },
      { id: "forest", name: "Misty Evergreen Forest", seed: "#10b981", file: "resource://mozaika/src/browser/themes/wallpapers/forest.svg" },
      { id: "cyberpunk", name: "Cyber Twilight", seed: "#f43f5e", file: "resource://mozaika/src/browser/themes/wallpapers/cyberpunk.svg" },
      { id: "sunset", name: "Sunset Horizon", seed: "#f59e0b", file: "resource://mozaika/src/browser/themes/wallpapers/sunset.svg" },
      { id: "minimal", name: "Nordic Minimalist", seed: "#38bdf8", file: "resource://mozaika/src/browser/themes/wallpapers/minimal.svg" },
      { id: "obsidian", name: "Obsidian Stealth", seed: "#312e81", file: "resource://mozaika/src/browser/themes/wallpapers/obsidian.svg" },
    ];

    this.ACCENTS = [
      { id: "system", name: "System Accent", seed: "AccentColor" },
      { id: "arcViolet", name: "Arc Violet", seed: "#818cf8" },
      { id: "electricCyan", name: "Electric Cyan", seed: "#00cadb" },
      { id: "emerald", name: "Emerald Teal", seed: "#10b981" },
      { id: "sunsetCoral", name: "Sunset Coral", seed: "#f43f5e" },
      { id: "amberGold", name: "Amber Gold", seed: "#f59e0b" },
      { id: "rubyCrimson", name: "Ruby Crimson", seed: "#e11d48" },
    ];

    this.VARIANTS = [
      { id: "tonalSpot", name: "Tonal Spot", desc: "Default Android balance" },
      { id: "vibrant", name: "Vibrant", desc: "Punchy, saturated accents" },
      { id: "expressive", name: "Expressive", desc: "Artistic hue shifts" },
      { id: "neutral", name: "Neutral", desc: "Calm, muted minimalism" },
      { id: "lighter", name: "Lighter", desc: "Soft pastel accents & lighter surfaces" },
    ];

    this.COLOR_PALETTES = [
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

    this.SOLID_WALLPAPERS = [
      { id: "solid-pure-black", name: "Pure Black", color: "#000000", seed: "#000000" },
      { id: "solid-pure-white", name: "Pure White", color: "#ffffff", seed: "#ffffff" },
      { id: "solid-charcoal", name: "Charcoal", color: "#18181b", seed: "#000000" },
      { id: "solid-slate", name: "Slate", color: "#1e293b", seed: "#3b82f6" },
      { id: "solid-navy", name: "Midnight Blue", color: "#172554", seed: "#4f46e5" },
      { id: "solid-forest", name: "Deep Pine", color: "#14332a", seed: "#10b981" },
      { id: "solid-teal", name: "Deep Teal", color: "#134e4a", seed: "#0d9488" },
      { id: "solid-plum", name: "Muted Plum", color: "#2e1f3d", seed: "#a855f7" },
      { id: "solid-burgundy", name: "Burgundy", color: "#3b1724", seed: "#e11d48" },
      { id: "solid-espresso", name: "Espresso", color: "#2d2118", seed: "#d97706" },
      { id: "solid-mist", name: "Soft Mist", color: "#e4e4e7", seed: "#ffffff" },
      { id: "solid-sand", name: "Warm Sand", color: "#ebe3d5", seed: "#d97706" },
    ];

    this.SOLID_COLORS = {
      blue: "#1a73e8",
      "light-blue": "#38bdf8",
      "light-purple": "#c084fc",
      "light-green": "#4ade80",
      green: "#16a34a",
      beige: "#d4b896",
      yellow: "#facc15",
      orange: "#fb923c",
      pink: "#f472b6",
      "light-pink": "#fbcfe8",
      red: "#ef4444",
      "dark-blue": "#1e3a8a",
      "dark-purple": "#581c87",
      "dark-green": "#14532d",
      brown: "#78350f",
    };

    this.BUILTIN_WALLPAPERS = {
      "firefox-orange": { seed: "#ff7a00", file: "resource://mozaika/src/browser/themes/wallpapers/sunset.svg" },
      "firefox-desert-dark": { seed: "#e06c3a", file: "resource://mozaika/src/browser/themes/wallpapers/sunset.svg" },
      "dark-beach": { seed: "#1e3a5f", file: "resource://mozaika/src/browser/themes/wallpapers/minimal.svg" },
      "dark-mountain": { seed: "#2a324b", file: "resource://mozaika/src/browser/themes/wallpapers/obsidian.svg" },
      "dark-landscape": { seed: "#2f4858", file: "resource://mozaika/src/browser/themes/wallpapers/forest.svg" },
      "dark-panda": { seed: "#3b4252", file: "resource://mozaika/src/browser/themes/wallpapers/minimal.svg" },
      "dark-sky": { seed: "#182038", file: "resource://mozaika/src/browser/themes/wallpapers/nebula.svg" },
      "hot-air-balloons": { seed: "#e2583e", file: "resource://mozaika/src/browser/themes/wallpapers/sunset.svg" },
      "black-hole": { seed: "#483161", file: "resource://mozaika/src/browser/themes/wallpapers/obsidian.svg" },
      "starry-sky": { seed: "#233760", file: "resource://mozaika/src/browser/themes/wallpapers/nebula.svg" },
      "lunar-eclipse": { seed: "#8f2d56", file: "resource://mozaika/src/browser/themes/wallpapers/cyberpunk.svg" },
      "black-waves": { seed: "#2b2d42", file: "resource://mozaika/src/browser/themes/wallpapers/obsidian.svg" },
      "gradient-orange": { seed: "#f77f00", file: "resource://mozaika/src/browser/themes/wallpapers/sunset.svg" },
      "abstract-purple": { seed: "#7b2cbf", file: "resource://mozaika/src/browser/themes/wallpapers/cyberpunk.svg" },
      "abstract-blue": { seed: "#0077b6", file: "resource://mozaika/src/browser/themes/wallpapers/minimal.svg" },
      "abstract-green": { seed: "#2a9d8f", file: "resource://mozaika/src/browser/themes/wallpapers/forest.svg" },
    };

    this.PRESETS = {};
    for (const w of this.WALLPAPERS) {
      this.PRESETS[w.id] = { id: w.id, name: w.name, accent: w.seed, surface: "#131318" };
    }

    this._prefObserver = null;
    this._lwtObserver = null;
    this._lwtReassertTimer = null;
    this._lwtReassertTimestamps = [];
    this._isNotifyingLwt = false;
    this._boundMediaChange = null;
    this._destroyed = false;
    this._suppressPrefObserver = 0;
    this.init();
  }

  withSuppressedPrefObserver(fn) {
    this._suppressPrefObserver = (this._suppressPrefObserver || 0) + 1;
    try {
      return fn();
    } finally {
      this._suppressPrefObserver = Math.max(0, this._suppressPrefObserver - 1);
    }
  }

  getActiveWorkspaceId() {
    const enabled = this.spatial?.getPrefBool?.("mozaika.workspaces.enabled", true);
    if (enabled === false) return MOZAIKA_DEFAULT_WORKSPACE_ID;
    const raw =
      (typeof this.spatial?.getActiveWorkspaceId === "function"
        ? this.spatial.getActiveWorkspaceId()
        : null) ||
      this.spatial?._activeWorkspaceId ||
      this.spatial?.activeWorkspaceId ||
      this.spatial?.getPrefString?.("mozaika.workspaces.active", MOZAIKA_DEFAULT_WORKSPACE_ID) ||
      MOZAIKA_DEFAULT_WORKSPACE_ID;
    return _normalizeWorkspaceId(raw);
  }

  getWallpaperEffectsMap() {
    try {
      const raw = this.spatial?.getPrefString?.("mozaika.wallpaper.effectsByWorkspace", "") || "";
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  _normalizeWallpaperEffectConfig(raw = {}) {
    const eff = String(raw?.effect ?? raw?.wallpaperEffect ?? "none").trim().toLowerCase();
    const intensity = String(raw?.intensity ?? raw?.wallpaperEffectIntensity ?? "medium").trim().toLowerCase();
    const size = String(raw?.size ?? raw?.wallpaperEffectSize ?? "medium").trim().toLowerCase();
    const wind = String(raw?.wind ?? raw?.wallpaperEffectWind ?? "breeze").trim().toLowerCase();
    return {
      effect: ["none", "snowfall"].includes(eff) ? eff : "none",
      intensity: ["light", "medium", "heavy", "storm"].includes(intensity) ? intensity : "medium",
      size: ["small", "medium", "large"].includes(size) ? size : "medium",
      wind: ["calm", "breeze", "gust", "storm"].includes(wind) ? wind : "breeze",
    };
  }

  getWallpaperEffectForWorkspace(wsId = null) {
    const cleanWsId = _normalizeWorkspaceId(wsId || this.getActiveWorkspaceId());
    const map = this.getWallpaperEffectsMap();
    if (Object.prototype.hasOwnProperty.call(map, cleanWsId) && map[cleanWsId] && typeof map[cleanWsId] === "object") {
      return this._normalizeWallpaperEffectConfig(map[cleanWsId]);
    }
    // Legacy global prefs apply ONLY to the default space (or when workspaces are disabled),
    // never leaking Snowfall onto other Spaces that did not enable it.
    const wsEnabled = typeof this.spatial?.isWorkspacesEnabled === "function"
      ? this.spatial.isWorkspacesEnabled()
      : true;
    if (!wsEnabled || cleanWsId === MOZAIKA_DEFAULT_WORKSPACE_ID) {
      return this._normalizeWallpaperEffectConfig({
        effect: this.spatial?.getPrefString?.("mozaika.wallpaper.effect", "none") || "none",
        intensity: this.spatial?.getPrefString?.("mozaika.wallpaper.effectIntensity", "medium") || "medium",
        size: this.spatial?.getPrefString?.("mozaika.wallpaper.effectSize", "medium") || "medium",
        wind: this.spatial?.getPrefString?.("mozaika.wallpaper.effectWind", "breeze") || "breeze",
      });
    }
    return this._normalizeWallpaperEffectConfig({ effect: "none" });
  }

  setWallpaperEffect(patch = {}, { targetWorkspaceId = null, persist = true } = {}) {
    if (this._destroyed) return null;
    const cleanWsId = _normalizeWorkspaceId(targetWorkspaceId || this.getActiveWorkspaceId());
    const current = this.getWallpaperEffectForWorkspace(cleanWsId);
    const next = this._normalizeWallpaperEffectConfig({
      effect: patch?.effect ?? patch?.wallpaperEffect ?? current.effect,
      intensity: patch?.intensity ?? patch?.wallpaperEffectIntensity ?? current.intensity,
      size: patch?.size ?? patch?.wallpaperEffectSize ?? current.size,
      wind: patch?.wind ?? patch?.wallpaperEffectWind ?? current.wind,
    });
    const map = this.getWallpaperEffectsMap();
    map[cleanWsId] = next;
    this.withSuppressedPrefObserver(() => {
      this.spatial?.setPrefString?.("mozaika.wallpaper.effectsByWorkspace", JSON.stringify(map));
      if (cleanWsId === MOZAIKA_DEFAULT_WORKSPACE_ID) {
        this.spatial?.setPrefString?.("mozaika.wallpaper.effect", next.effect);
        this.spatial?.setPrefString?.("mozaika.wallpaper.effectIntensity", next.intensity);
        this.spatial?.setPrefString?.("mozaika.wallpaper.effectSize", next.size);
        this.spatial?.setPrefString?.("mozaika.wallpaper.effectWind", next.wind);
      }
    });
    if (persist) {
      this.persistPrefsImmediately();
    }
    this._notifyNewTabThemeUpdated(cleanWsId);
    try {
      this.win.gMozaikaPreferences?.syncThemeToOpenPreferences?.();
    } catch (_) {}
    return next;
  }

  getGlobalThemeState() {
    const blurIntensityRaw = this.spatial.getPrefString("mozaika.theme.blurIntensity", "balanced");
    const blurIntensity = ["subtle", "balanced", "deep"].includes(blurIntensityRaw)
      ? blurIntensityRaw
      : "balanced";
    const defaultBlurPct =
      blurIntensity === "subtle" ? 30 : blurIntensity === "deep" ? 90 : 60;
    const blurIntensityPercent = Math.max(
      10,
      Math.min(
        100,
        Number(this.spatial.getPrefInt("mozaika.theme.blurIntensityPercent", defaultBlurPct)) ||
          defaultBlurPct
      )
    );
    return {
      mode: this.spatial.getPrefString("mozaika.theme.mode", "materialYou"),
      source: normalizeThemeSource(this.spatial.getPrefString("mozaika.theme.source", "color"), "color"),
      variant: this.spatial.getPrefString("mozaika.theme.variant", "tonalSpot"),
      seedHex: this.spatial.getPrefString("mozaika.theme.seedHex", "#5b8def"),
      wallpaperSeedHex: this.spatial.getPrefString("mozaika.theme.wallpaperSeedHex", ""),
      wallpaperId: this.spatial.getPrefString("mozaika.theme.wallpaperId", "solid-slate"),
      customWallpaperData: this.spatial.getPrefString("mozaika.theme.wallpaperData", ""),
      customWallpaperName: this.spatial.getPrefString("mozaika.theme.wallpaperName", ""),
      appearanceMode: this.spatial.getPrefString("mozaika.theme.appearance", "dark"),
      blurEnabled: this.spatial.getPrefBool("mozaika.theme.blur", true),
      blurIntensity,
      blurIntensityPercent,
    };
  }

  getWorkspaceThemeOverride(wsId) {
    const cleanWsId = _normalizeWorkspaceId(wsId);
    if (cleanWsId === MOZAIKA_DEFAULT_WORKSPACE_ID) return null;
    const prefSvc = this.spatial?.getServices?.()?.prefs || null;
    if (prefSvc) {
      return readWorkspaceThemeOverrideFromPrefs(prefSvc, cleanWsId);
    }
    try {
      const raw = this.spatial.getPrefString(`${MOZAIKA_WORKSPACE_THEME_PREF_PREFIX}${cleanWsId}`, "");
      if (raw) {
        return sanitizeWorkspaceThemeOverride(JSON.parse(raw));
      }
    } catch (_) {}
    try {
      const legacyRaw = this.spatial.getPrefString(`${MOZAIKA_WORKSPACE_WALLPAPER_PREF_PREFIX}${cleanWsId}`, "");
      if (legacyRaw) {
        const legacy = JSON.parse(legacyRaw);
        if (legacy && typeof legacy === "object") {
          return sanitizeWorkspaceThemeOverride({
            ...(legacy.wallpaperId ? { wallpaperId: String(legacy.wallpaperId) } : {}),
            ...(legacy.wallpaperId === "custom" && legacy.wallpaperUrl
              ? { customWallpaperData: String(legacy.wallpaperUrl) }
              : {}),
            ...(legacy.seedHex ? { wallpaperSeedHex: String(legacy.seedHex) } : {}),
          });
        }
      }
    } catch (_) {}
    return null;
  }

  hasWorkspaceThemeOverride(wsId = null) {
    const cleanWsId = _normalizeWorkspaceId(wsId || this.getActiveWorkspaceId());
    if (cleanWsId === MOZAIKA_DEFAULT_WORKSPACE_ID) return false;
    return Boolean(this.getWorkspaceThemeOverride(cleanWsId));
  }

  getEffectiveThemeState(wsId = null) {
    const cleanWsId = _normalizeWorkspaceId(wsId || this.getActiveWorkspaceId());
    const base = this.getGlobalThemeState();
    const override =
      cleanWsId !== MOZAIKA_DEFAULT_WORKSPACE_ID
        ? this.getWorkspaceThemeOverride(cleanWsId)
        : null;
    const merged = override ? { ...base, ...override } : base;
    return {
      ...merged,
      workspaceId: cleanWsId,
      hasCustomSpaceTheme: Boolean(override),
    };
  }

  _resolveDarkForAppearanceMode(appearanceMode) {
    if (appearanceMode === "dark") return true;
    if (appearanceMode === "light") return false;
    try {
      const prefs = this.spatial?.getServices?.()?.prefs;
      if (prefs) {
        const contentOverride = prefs.getIntPref("layout.css.prefers-color-scheme.content-override", 2);
        if (contentOverride === 0) return true;
        if (contentOverride === 1) return false;
        const toolbarTheme = prefs.getIntPref("browser.theme.toolbar-theme", 2);
        if (toolbarTheme === 0) return true;
        if (toolbarTheme === 1) return false;
      }
      if (this.darkMediaQuery) return Boolean(this.darkMediaQuery.matches);
      if (this.win?.matchMedia) {
        return this.win.matchMedia("(prefers-color-scheme: dark)").matches;
      }
    } catch (_) {}
    return true;
  }

  computeThemePresentationForWorkspace(wsId = null) {
    const state = this.getEffectiveThemeState(wsId);
    const isDark = this._resolveDarkForAppearanceMode(state.appearanceMode);
    const solid = this.getSolidWallpaperById(state.wallpaperId);
    const builtin = this.BUILTIN_WALLPAPERS?.[state.wallpaperId] || null;
    const wp = this.WALLPAPERS.find((w) => w.id === state.wallpaperId) || this.WALLPAPERS[0];

    let effectiveSeed = state.seedHex || "#818cf8";
    if (state.source === "wallpaper") {
      if (state.wallpaperId === "custom" && state.customWallpaperData) {
        effectiveSeed = state.wallpaperSeedHex || state.seedHex || "#818cf8";
      } else if (solid) {
        effectiveSeed = solid.seed || solid.color || "#818cf8";
      } else if (state.customWallpaperData && state.seedHex) {
        effectiveSeed = state.seedHex;
      } else if (builtin?.seed) {
        effectiveSeed = builtin.seed;
      } else if (wp?.seed) {
        effectiveSeed = wp.seed;
      }
    }

    const hasPersistentBackdrop =
      state.mode !== "firefox" &&
      (state.source === "wallpaper" ||
        Boolean(solid) ||
        (state.wallpaperId === "custom" && Boolean(state.customWallpaperData)));

    let wallpaperUrl = "";
    if (state.customWallpaperData) {
      wallpaperUrl = state.customWallpaperData;
    } else if (solid) {
      wallpaperUrl = this.makeSolidWallpaperDataUri(solid.color);
    } else if (builtin?.file) {
      wallpaperUrl = builtin.file;
    } else if (wp?.file) {
      wallpaperUrl = wp.file;
    }

    const engine = this.getEngine();
    const m3 = engine
      ? engine.generateM3Schemes(effectiveSeed === "AccentColor" ? "#818cf8" : effectiveSeed, isDark)
      : this.generateFallbackSchemes(effectiveSeed, isDark);
    const scheme = m3?.variants?.[state.variant] || m3?.variants?.tonalSpot || {};
    const cssVars = {
      ...(engine && typeof engine.toCSSVariables === "function"
        ? engine.toCSSVariables(scheme)
        : {
            "--md-sys-color-primary": scheme.primary,
            "--md-sys-color-surface": scheme.surface,
            "--md-sys-color-surface-container": scheme.surfaceContainer,
            "--md-sys-color-outline-variant": scheme.outlineVariant,
            "--mozaika-primary-color": scheme.primary,
          }),
      ...computeDormantIconTintVars(scheme?.primary || effectiveSeed, isDark, state.variant),
    };

    const pct = Math.max(
      10,
      Math.min(
        100,
        Number(state.blurIntensityPercent) ||
          (state.blurIntensity === "subtle" ? 30 : state.blurIntensity === "deep" ? 90 : 60)
      )
    );
    const blurVars = {
      "--mozaika-blur-radius": `${Math.round(40 - pct * 0.22)}px`,
      "--mozaika-blur-saturate": `${Math.round(110 + pct * 0.7)}%`,
      "--mozaika-blur-surface-mix": `${Math.round(92 - pct * 0.32)}%`,
      "--mozaika-blur-floating-mix": `${Math.round(94 - pct * 0.24)}%`,
      "--mozaika-blur-pill-mix": `${Math.round(76 - pct * 0.35)}%`,
      "--mozaika-blur-recessed-mix": `${isDark ? Math.round(93 - pct * 0.1) : Math.round(96 - pct * 0.08)}%`,
      "--mozaika-blur-intensity-pct": `${pct}%`,
    };
    const ambientGradient = this.buildAmbientGradient(scheme);
    const wsEffect = this.getWallpaperEffectForWorkspace(state.workspaceId);

    return {
      ...state,
      isDark,
      effectiveSeed,
      hasPersistentBackdrop,
      wallpaperUrl,
      wallpaperEffect: wsEffect.effect,
      wallpaperEffectIntensity: wsEffect.intensity,
      wallpaperEffectSize: wsEffect.size,
      wallpaperEffectWind: wsEffect.wind,
      scheme,
      cssVars: {
        ...cssVars,
        ...(state.blurEnabled ? blurVars : {}),
        ...(state.blurEnabled && !hasPersistentBackdrop
          ? { "--mozaika-window-backdrop": ambientGradient }
          : {}),
      },
      ambientGradient,
    };
  }

  _writeWorkspaceThemeOverridePref(wsId, overrideObj, { persist = true } = {}) {
    const cleanWsId = _normalizeWorkspaceId(wsId);
    if (cleanWsId === MOZAIKA_DEFAULT_WORKSPACE_ID) return null;
    const sanitized = sanitizeWorkspaceThemeOverride(overrideObj);
    const prefKey = `${MOZAIKA_WORKSPACE_THEME_PREF_PREFIX}${cleanWsId}`;
    this.withSuppressedPrefObserver(() => {
      if (sanitized) {
        this.spatial.setPrefString(prefKey, JSON.stringify(sanitized));
      } else {
        try {
          const prefs = this.spatial?.getServices?.()?.prefs;
          if (prefs?.clearUserPref) {
            prefs.clearUserPref(prefKey);
          } else {
            this.spatial.setPrefString(prefKey, "");
          }
        } catch (_) {
          this.spatial.setPrefString(prefKey, "");
        }
      }
      // Clear legacy per-workspace wallpaper pref once unified theme pref owns it
      try {
        const prefs = this.spatial?.getServices?.()?.prefs;
        const legacyKey = `${MOZAIKA_WORKSPACE_WALLPAPER_PREF_PREFIX}${cleanWsId}`;
        if (prefs?.clearUserPref) {
          prefs.clearUserPref(legacyKey);
        } else if (this.spatial.getPrefString(legacyKey, "")) {
          this.spatial.setPrefString(legacyKey, "");
        }
      } catch (_) {}
    });
    if (persist) {
      this.persistPrefsImmediately();
    }
    return sanitized;
  }

  _resolveMutationWorkspaceId(explicitWorkspaceId = null) {
    if (explicitWorkspaceId !== null && explicitWorkspaceId !== undefined && explicitWorkspaceId !== "") {
      const clean = _normalizeWorkspaceId(explicitWorkspaceId);
      return clean === MOZAIKA_DEFAULT_WORKSPACE_ID ? null : clean;
    }
    const active = this.getActiveWorkspaceId();
    if (active !== MOZAIKA_DEFAULT_WORKSPACE_ID && this.hasWorkspaceThemeOverride(active)) {
      return active;
    }
    return null;
  }

  _syncAppearancePrefsForMode(appearanceMode) {
    const valid = ["system", "light", "dark"].includes(appearanceMode) ? appearanceMode : "system";
    const targetVal = valid === "light" ? 1 : valid === "dark" ? 0 : 2;
    this.withSuppressedPrefObserver(() => {
      const currentToolbar = this.spatial.getPrefInt("browser.theme.toolbar-theme", 2);
      const currentContent = this.spatial.getPrefInt("browser.theme.content-theme", 2);
      const currentOverride = this.spatial.getPrefInt(
        "layout.css.prefers-color-scheme.content-override",
        2
      );
      if (currentToolbar !== targetVal) {
        this.spatial.setPrefInt("browser.theme.toolbar-theme", targetVal);
      }
      if (currentContent !== targetVal) {
        this.spatial.setPrefInt("browser.theme.content-theme", targetVal);
      }
      if (currentOverride !== targetVal) {
        this.spatial.setPrefInt("layout.css.prefers-color-scheme.content-override", targetVal);
      }
    });
  }

  _notifyNewTabThemeUpdated(wsId = null) {
    try {
      const cu = this.getChromeUtils();
      if (!cu || typeof cu.importESModule !== "function") return;
      const mod = cu.importESModule("resource://mozaika/src/browser/components/newtab/MozaikaNewTabParent.sys.mjs");
      const targetWs = wsId ? _normalizeWorkspaceId(wsId) : null;
      if (typeof mod?.broadcastThemeForWorkspace === "function") {
        void mod.broadcastThemeForWorkspace(this.win, targetWs, { force: false });
      } else if (mod?.MozaikaNewTabParent && typeof mod.collectThemePayload === "function") {
        const resolvedWs = targetWs || this.getActiveWorkspaceId();
        const payload = mod.collectThemePayload(this.win, resolvedWs);
        mod.MozaikaNewTabParent.broadcast("ThemeUpdated", payload, { workspaceId: resolvedWs });
      }
    } catch (_) {}
  }

  enableWorkspaceCustomTheme(wsId, initialPatch = null, { apply = true, persist = true } = {}) {
    if (this._destroyed) return null;
    const cleanWsId = _normalizeWorkspaceId(wsId);
    if (cleanWsId === MOZAIKA_DEFAULT_WORKSPACE_ID) return null;
    const existing = this.getWorkspaceThemeOverride(cleanWsId);
    const seedState = existing
      ? { ...this.getEffectiveThemeState(cleanWsId), ...existing }
      : this.getGlobalThemeState();
    const next = {
      mode: seedState.mode,
      source: seedState.source,
      variant: seedState.variant,
      seedHex: seedState.seedHex,
      wallpaperSeedHex: seedState.wallpaperSeedHex,
      wallpaperId: seedState.wallpaperId,
      customWallpaperData: seedState.customWallpaperData,
      customWallpaperName: seedState.customWallpaperName,
      appearanceMode: seedState.appearanceMode,
      blurEnabled: seedState.blurEnabled,
      blurIntensity: seedState.blurIntensity,
      blurIntensityPercent: seedState.blurIntensityPercent,
      ...(initialPatch && typeof initialPatch === "object" ? initialPatch : {}),
    };
    const saved = this._writeWorkspaceThemeOverridePref(cleanWsId, next, { persist });
    if (apply && cleanWsId === this.getActiveWorkspaceId()) {
      this.syncFromPrefs(cleanWsId);
      this._syncAppearancePrefsForMode(this.appearanceMode);
      this.applyTheme();
      this._notifyNewTabThemeUpdated(cleanWsId);
    } else if (apply) {
      try {
        this.win.gMozaikaPreferences?.syncThemeToOpenPreferences?.();
      } catch (_) {}
    }
    return saved;
  }

  setWorkspaceThemeOverride(wsId, patch, { apply = true, persist = true } = {}) {
    if (this._destroyed) return null;
    const cleanWsId = _normalizeWorkspaceId(wsId);
    if (cleanWsId === MOZAIKA_DEFAULT_WORKSPACE_ID) return null;
    const current = this.getWorkspaceThemeOverride(cleanWsId) || this.getGlobalThemeState();
    const merged = {
      mode: current.mode,
      source: current.source,
      variant: current.variant,
      seedHex: current.seedHex,
      wallpaperSeedHex: current.wallpaperSeedHex,
      wallpaperId: current.wallpaperId,
      customWallpaperData: current.customWallpaperData,
      customWallpaperName: current.customWallpaperName,
      appearanceMode: current.appearanceMode,
      blurEnabled: current.blurEnabled,
      blurIntensity: current.blurIntensity,
      blurIntensityPercent: current.blurIntensityPercent,
      ...(patch && typeof patch === "object" ? patch : {}),
    };
    const saved = this._writeWorkspaceThemeOverridePref(cleanWsId, merged, { persist });
    if (apply && cleanWsId === this.getActiveWorkspaceId()) {
      this.syncFromPrefs(cleanWsId);
      if (patch && Object.prototype.hasOwnProperty.call(patch, "appearanceMode")) {
        this._syncAppearancePrefsForMode(this.appearanceMode);
      }
      this.applyTheme();
      this._notifyNewTabThemeUpdated(cleanWsId);
    } else if (apply) {
      try {
        this.win.gMozaikaPreferences?.syncThemeToOpenPreferences?.();
      } catch (_) {}
    }
    return saved;
  }

  clearWorkspaceThemeOverride(wsId, { apply = true, persist = true } = {}) {
    if (this._destroyed) return false;
    const cleanWsId = _normalizeWorkspaceId(wsId);
    if (cleanWsId === MOZAIKA_DEFAULT_WORKSPACE_ID) return false;
    this.clearStoredCustomWallpaperFiles({ spaceId: cleanWsId });
    this._writeWorkspaceThemeOverridePref(cleanWsId, null, { persist });
    if (apply && cleanWsId === this.getActiveWorkspaceId()) {
      this.syncFromPrefs(cleanWsId);
      this._syncAppearancePrefsForMode(this.appearanceMode);
      this.applyTheme();
      this._notifyNewTabThemeUpdated(cleanWsId);
    } else if (apply) {
      try {
        this.win.gMozaikaPreferences?.syncThemeToOpenPreferences?.();
      } catch (_) {}
    }
    return true;
  }

  getWorkspaceWallpaperPreview(wsId = null) {
    const cleanWsId = _normalizeWorkspaceId(wsId || this.getActiveWorkspaceId());
    const isDefault = cleanWsId === MOZAIKA_DEFAULT_WORKSPACE_ID;
    const override = !isDefault ? this.getWorkspaceThemeOverride(cleanWsId) : null;
    const state = this.getEffectiveThemeState(cleanWsId);

    // Check legacy per-space wallpaper pref as well as workspace theme override / inherited default theme
    let legacyWsWp = null;
    if (!isDefault) {
      try {
        const rawWsWp = this.spatial?.getPrefString?.(
          `${MOZAIKA_WORKSPACE_WALLPAPER_PREF_PREFIX}${cleanWsId}`,
          ""
        );
        if (rawWsWp) {
          const parsed = JSON.parse(rawWsWp);
          if (parsed && typeof parsed === "object") legacyWsWp = parsed;
        }
      } catch (_) {}
    }

    const resolveWallpaperFields = (wpId, customPhoto, srcMode, themeMode = state.mode) => {
      if (themeMode === "firefox") {
        return { hasWallpaper: false, wallpaperUrl: "", solidColor: "" };
      }
      const photo = String(customPhoto || "").trim();
      const solid = this.getSolidWallpaperById(wpId);
      const builtin = this.BUILTIN_WALLPAPERS?.[wpId] || null;
      const legacyWp = this.WALLPAPERS?.find?.((w) => w.id === wpId) || null;
      const imageFileUrl = builtin?.file || legacyWp?.file || "";
      if (photo && (wpId === "custom" || (!solid && srcMode === "wallpaper"))) {
        const cached = this._customDataUriCacheMap?.get?.(photo);
        return { hasWallpaper: true, wallpaperUrl: cached || photo, solidColor: "" };
      }
      if (imageFileUrl && srcMode === "wallpaper") {
        return { hasWallpaper: true, wallpaperUrl: imageFileUrl, solidColor: "" };
      }
      if (solid && (srcMode === "wallpaper" || String(wpId || "").startsWith("solid-"))) {
        return { hasWallpaper: true, wallpaperUrl: "", solidColor: solid.color };
      }
      return { hasWallpaper: false, wallpaperUrl: "", solidColor: "" };
    };

    let resolved = { hasWallpaper: false, wallpaperUrl: "", solidColor: "" };
    if (legacyWsWp && (legacyWsWp.wallpaperUrl || legacyWsWp.wallpaperId)) {
      resolved = resolveWallpaperFields(
        legacyWsWp.wallpaperId || state.wallpaperId,
        legacyWsWp.wallpaperUrl || "",
        "wallpaper",
        "materialYou"
      );
    } else if (override) {
      // Custom-themed space: show its wallpaper if it uses one; if accent/color-only with no custom photo, show space color
      const ownPhoto = Object.prototype.hasOwnProperty.call(override, "customWallpaperData")
        ? override.customWallpaperData
        : override.wallpaperId === "custom"
          ? state.customWallpaperData
          : "";
      const ownWpId = override.wallpaperId || (ownPhoto ? "custom" : "");
      if (ownPhoto || ownWpId) {
        resolved = resolveWallpaperFields(
          ownWpId,
          ownPhoto,
          override.source || state.source,
          override.mode || state.mode
        );
      }
    } else {
      // Default space OR space inheriting the default theme: show the effective/inherited wallpaper if one is set
      resolved = resolveWallpaperFields(state.wallpaperId, state.customWallpaperData, state.source, state.mode);
    }

    return {
      workspaceId: cleanWsId,
      hasWallpaper: resolved.hasWallpaper,
      wallpaperUrl: resolved.wallpaperUrl,
      solidColor: resolved.solidColor,
      seedHex: override?.seedHex || state.seedHex || "",
      hasCustomSpaceTheme: Boolean(override),
      isDark: this._resolveDarkForAppearanceMode(state.appearanceMode),
    };
  }

  onWorkspaceSwitched(wsId = null, { deferNonVisual = false } = {}) {
    if (this._destroyed) return;
    const cleanWsId = _normalizeWorkspaceId(wsId || this.getActiveWorkspaceId());
    this.syncFromPrefs(cleanWsId);
    this._syncAppearancePrefsForMode(this.appearanceMode);
    this.applyTheme({ deferNonVisual });
    if (deferNonVisual && typeof this.win?.setTimeout === "function") {
      if (this._deferredWsNotifyTimer) {
        try { this.win.clearTimeout(this._deferredWsNotifyTimer); } catch (_) {}
      }
      this._deferredWsNotifyTimer = this.win.setTimeout(() => {
        this._deferredWsNotifyTimer = null;
        if (!this._destroyed) {
          this._notifyNewTabThemeUpdated(cleanWsId);
        }
      }, 240);
    } else {
      this._notifyNewTabThemeUpdated(cleanWsId);
    }
  }

  syncFromPrefs(wsId = null) {
    if (this._destroyed) return;
    const effective = this.getEffectiveThemeState(wsId);
    this.activeWorkspaceId = effective.workspaceId;
    this.hasCustomSpaceTheme = effective.hasCustomSpaceTheme;
    this.mode = effective.mode;
    this.source = effective.source;
    this.variant = effective.variant;
    this.seedHex = effective.seedHex;
    this.wallpaperSeedHex = effective.wallpaperSeedHex;
    this.wallpaperId = effective.wallpaperId;
    this.customWallpaperData = effective.customWallpaperData;
    this.customWallpaperName = effective.customWallpaperName;
    if (this.customWallpaperData && this._customDataUriCacheMap?.has?.(this.customWallpaperData)) {
      this._customDataUriCache = {
        url: this.customWallpaperData,
        dataUri: this._customDataUriCacheMap.get(this.customWallpaperData),
      };
    } else if (!this.customWallpaperData || this._customDataUriCache?.url !== this.customWallpaperData) {
      this._customDataUriCache = { url: "", dataUri: "" };
    }
    this.paletteId = this.wallpaperId;
    this.appearanceMode = effective.appearanceMode;
    this.iconMode = normalizeBrandIconMode(this.spatial.getPrefString(MOZAIKA_ICON_MODE_PREF, "auto"));
    this.blurEnabled = effective.blurEnabled;
    this.blurIntensity = effective.blurIntensity;
    this.blurIntensityPercent = effective.blurIntensityPercent;
  }

  getChromeUtils() {
    return (
      this.win?.ChromeUtils ||
      (typeof ChromeUtils !== "undefined" ? ChromeUtils : null) ||
      globalThis.ChromeUtils ||
      null
    );
  }

  getXPCOM() {
    return {
      Cc: this.win?.Cc || (typeof Cc !== "undefined" ? Cc : null) || globalThis.Cc || null,
      Ci: this.win?.Ci || (typeof Ci !== "undefined" ? Ci : null) || globalThis.Ci || null,
    };
  }

  _notifyLwtSafely(lwt) {
    const svc = this.spatial?.getServices?.();
    if (!svc?.obs?.notifyObservers || !lwt) return;
    const wrapped = wrapLwtPayloadForWindow(lwt, this.win);
    if (!wrapped) return;
    this._isNotifyingLwt = true;
    try {
      svc.obs.notifyObservers(wrapped, "lightweight-theme-styling-update");
    } catch (_) {
    } finally {
      this._isNotifyingLwt = false;
    }
  }

  _reassertMaterialYouStyling() {
    if (this._destroyed || this.mode !== "materialYou") return;
    const root = this.doc?.documentElement;
    if (root) {
      root.setAttribute("mozaika-theme-mode", "materialYou");
      root.setAttribute("mozaika-theme-dark", this.isDark ? "true" : "false");
      root.setAttribute("mozaika-theme-variant", this.variant || "tonalSpot");
    }
    const engine = this.getEngine();
    const seed = this.getEffectiveSeed();
    const m3 = engine
      ? engine.generateM3Schemes(seed === "AccentColor" ? "#818cf8" : seed, this.isDark)
      : this.generateFallbackSchemes(seed, this.isDark);
    const scheme = m3?.variants?.[this.variant] || m3?.variants?.tonalSpot || {};
    if (engine && typeof engine.toFirefoxLwtPayload === "function") {
      const lwt = engine.toFirefoxLwtPayload(scheme, this.isDark);
      this.withSuppressedPrefObserver(() => {
        this._notifyLwtSafely(lwt);
      });
    }
    try {
      this.win.gMozaikaPreferences?.syncThemeToOpenPreferences?.();
    } catch (_) {}
  }

  init() {
    this.syncFromPrefs();
    if (this.hasCustomSpaceTheme) {
      this._syncAppearancePrefsForMode(this.appearanceMode);
    }

    try {
      this.darkMediaQuery =
        this.win.matchMedia?.("(-moz-system-dark-theme)") ||
        this.win.matchMedia?.("(prefers-color-scheme: dark)");
      this._boundMediaChange = () => {
        if (!this._destroyed) {
          this.applyTheme();
        }
      };
      this.darkMediaQuery?.addEventListener?.("change", this._boundMediaChange);
    } catch (_) {}

    this._prefObserver = {
      observe: (subject, topic, data) => {
        if (this._destroyed || this._suppressPrefObserver > 0) {
          return;
        }
        if (data && data.startsWith(MOZAIKA_WORKSPACE_THEME_PREF_PREFIX)) {
          const changedWsId = data.slice(MOZAIKA_WORKSPACE_THEME_PREF_PREFIX.length);
          if (changedWsId === this.getActiveWorkspaceId()) {
            this.syncFromPrefs(changedWsId);
            this._syncAppearancePrefsForMode(this.appearanceMode);
            this.applyTheme();
            this._notifyNewTabThemeUpdated(changedWsId);
          } else {
            try {
              this.win.gMozaikaPreferences?.syncThemeToOpenPreferences?.();
            } catch (_) {}
          }
        } else if (data && data.startsWith("browser.newtabpage.activity-stream.newtabWallpapers.")) {
          const homeEnabled = this.spatial.getPrefBool("mozaika.home.enabled", true);
          const isSelectionPref =
            data === "browser.newtabpage.activity-stream.newtabWallpapers.wallpaper" ||
            data === "browser.newtabpage.activity-stream.newtabWallpapers.customWallpaper.uuid" ||
            data === "browser.newtabpage.activity-stream.newtabWallpapers.user.enabled";
          if (!homeEnabled && isSelectionPref) {
            this.syncWithNewTabWallpaper();
          }
        } else if (
          data === "browser.theme.toolbar-theme" ||
          data === "browser.theme.content-theme" ||
          data === "layout.css.prefers-color-scheme.content-override"
        ) {
          // Explicit Dark/Light appearance is independent of Firefox website appearance prefs.
          this.syncFromPrefs();
          if (this.appearanceMode === "dark" || this.appearanceMode === "light") {
            return;
          }
          this.applyTheme();
        } else {
          this.syncFromPrefs();
          this.applyTheme();
        }
      },
    };

    this._lwtObserver = {
      observe: (subject, topic) => {
        if (
          topic !== "lightweight-theme-styling-update" ||
          this._destroyed ||
          this._isNotifyingLwt ||
          this.mode !== "materialYou"
        ) {
          return;
        }
        const payload = subject?.wrappedJSObject || subject;
        const themeId = payload?.theme?.id || payload?.id || "";
        if (themeId === "mozaika-material-you@mozilla.org") {
          return;
        }
        const targetWinId = payload?.window;
        if (typeof targetWinId === "number" && Number.isFinite(targetWinId) && targetWinId > 0) {
          try {
            const ownWinId = this.win?.docShell?.outerWindowID;
            if (typeof ownWinId === "number" && ownWinId > 0 && targetWinId !== ownWinId) {
              return;
            }
          } catch (_) {}
        }
        const now = Date.now();
        this._lwtReassertTimestamps = (this._lwtReassertTimestamps || []).filter(
          (t) => now - t < 2000
        );
        if (this._lwtReassertTimestamps.length >= 6) {
          return;
        }
        if (this._lwtReassertTimer) return;
        const scheduleFn =
          typeof this.win?.setTimeout === "function"
            ? this.win.setTimeout.bind(this.win)
            : (fn) => fn();
        const runReassert = () => {
          this._lwtReassertTimer = null;
          if (this._destroyed || this.mode !== "materialYou") return;
          this._lwtReassertTimestamps.push(Date.now());
          this._reassertMaterialYouStyling();
        };
        if (typeof this.win?.setTimeout === "function") {
          this._lwtReassertTimer = scheduleFn(runReassert, 16);
        } else {
          runReassert();
        }
      },
    };

    try {
      const svc = this.spatial.getServices();
      const prefs = svc?.prefs;
      if (prefs) {
        prefs.addObserver("browser.newtabpage.activity-stream.newtabWallpapers.", this._prefObserver);
        prefs.addObserver("browser.theme.toolbar-theme", this._prefObserver);
        prefs.addObserver("browser.theme.content-theme", this._prefObserver);
        prefs.addObserver("layout.css.prefers-color-scheme.content-override", this._prefObserver);
        prefs.addObserver("extensions.activeThemeID", this._prefObserver);
        prefs.addObserver("mozaika.theme.", this._prefObserver);
        prefs.addObserver(MOZAIKA_WORKSPACE_THEME_PREF_PREFIX, this._prefObserver);
      }
      if (svc?.obs?.addObserver) {
        svc.obs.addObserver(this._lwtObserver, "lightweight-theme-styling-update");
      }
    } catch (_) {}

    const homeEnabledAtBoot = this.spatial.getPrefBool("mozaika.home.enabled", true);
    let shouldSyncNewTabAtBoot = this.source === "wallpaper" && !homeEnabledAtBoot;
    if (shouldSyncNewTabAtBoot) {
      try {
        const origin = this.spatial.getPrefString("mozaika.theme.origin", "");
        const prefs = this.spatial.getServices()?.prefs;
        const hasCustomMozaikaWallpaper =
          origin === "mozaika" ||
          (origin !== "newtab" &&
            Boolean(prefs?.prefHasUserValue?.("mozaika.theme.wallpaperId")));
        if (hasCustomMozaikaWallpaper) {
          shouldSyncNewTabAtBoot = false;
        }
      } catch (_) {}
    }

    if (shouldSyncNewTabAtBoot) {
      this.syncWithNewTabWallpaper();
    }

    this.registerNewTabActor();
    this.applyTheme();
    if (this.win.MozaikaDOM?.log) {
      this.win.MozaikaDOM.log(
        `MozaikaThemeManager initialized. Mode=${this.mode} Appearance=${this.appearanceMode} Source=${this.source} Variant=${this.variant} Seed=${this.seedHex} Engine=${!!this.getEngine()}`
      );
    }
  }

  destroy() {
    this._destroyed = true;
    if (this._lwtReassertTimer) {
      try {
        this.win?.clearTimeout?.(this._lwtReassertTimer);
      } catch (_) {}
      this._lwtReassertTimer = null;
    }
    try {
      cleanupDynamicWindowIcons(this.win);
    } catch (_) {}
    try {
      if (this._boundMediaChange) {
        this.darkMediaQuery?.removeEventListener?.("change", this._boundMediaChange);
        this._boundMediaChange = null;
      }
    } catch (_) {}
    this.doc.getElementById("mozaika-window-blur-layer")?.remove();
    try {
      const svc = this.spatial.getServices();
      const prefs = svc?.prefs;
      if (prefs && this._prefObserver) {
        prefs.removeObserver("browser.newtabpage.activity-stream.newtabWallpapers.", this._prefObserver);
        prefs.removeObserver("browser.theme.toolbar-theme", this._prefObserver);
        prefs.removeObserver("browser.theme.content-theme", this._prefObserver);
        prefs.removeObserver("layout.css.prefers-color-scheme.content-override", this._prefObserver);
        prefs.removeObserver("extensions.activeThemeID", this._prefObserver);
        prefs.removeObserver("mozaika.theme.", this._prefObserver);
        prefs.removeObserver(MOZAIKA_WORKSPACE_THEME_PREF_PREFIX, this._prefObserver);
      }
      if (svc?.obs?.removeObserver && this._lwtObserver) {
        svc.obs.removeObserver(this._lwtObserver, "lightweight-theme-styling-update");
      }
    } catch (_) {}
  }

  registerNewTabActor() {
    // Managed natively by MozaikaBrowserManager.sys.mjs
  }

  syncWithNewTabWallpaper() {
    if (this._destroyed) return false;
    const svc = this.spatial.getServices();
    if (!svc || !svc.prefs) return false;
    const { Cc: xulCc, Ci: xulCi } = this.getXPCOM();

    try {
      const userEnabled = svc.prefs.getBoolPref(
        "browser.newtabpage.activity-stream.newtabWallpapers.user.enabled",
        true
      );
      if (!userEnabled) {
        this.clearWallpaper();
        return true;
      }

      const customUuid = svc.prefs.getStringPref(
        "browser.newtabpage.activity-stream.newtabWallpapers.customWallpaper.uuid",
        ""
      );
      const wallpaperId = svc.prefs.getStringPref(
        "browser.newtabpage.activity-stream.newtabWallpapers.wallpaper",
        ""
      );

      // 1. Custom Uploaded Image
      if (customUuid && (wallpaperId === "custom" || !wallpaperId || wallpaperId === customUuid)) {
        let customFile = null;
        try {
          if (svc.dirsvc && xulCc && xulCi) {
            const profD = svc.dirsvc.get("ProfD", xulCi.nsIFile).path;
            const f = xulCc["@mozilla.org/file/local;1"].createInstance(xulCi.nsIFile);
            f.initWithPath(`${profD}\\wallpaper\\library\\${customUuid}`);
            if (!f.exists()) {
              f.initWithPath(`${profD}\\wallpaper\\${customUuid}`);
            }
            if (f.exists()) customFile = f;
          }
        } catch (_) {}

        if (customFile && svc.io?.newFileURI) {
          const fileUri = svc.io.newFileURI(customFile).spec;
          this.setCustomWallpaper(fileUri, null, { origin: "newtab" });
          return true;
        }
      }

      // 2. Custom Solid Color Picker (#RRGGBB)
      if (wallpaperId && wallpaperId.startsWith("solid-color-picker-")) {
        const hex = wallpaperId.replace("solid-color-picker-", "");
        this.setSeedColor(hex, { origin: "newtab" });
        return true;
      }

      // 3. Named Solid Colors (blue, green, orange, etc.)
      if (wallpaperId && this.SOLID_COLORS[wallpaperId]) {
        this.setSeedColor(this.SOLID_COLORS[wallpaperId], { origin: "newtab" });
        return true;
      }

      // 4. Built-in Wallpapers
      if (wallpaperId && this.BUILTIN_WALLPAPERS[wallpaperId]) {
        const bp = this.BUILTIN_WALLPAPERS[wallpaperId];
        this.mode = "materialYou";
        this.source = "wallpaper";
        this.wallpaperId = wallpaperId;
        this.paletteId = wallpaperId;
        this.seedHex = bp.seed;
        this.customWallpaperData = bp.file || "";
        this.withSuppressedPrefObserver(() => {
          this.spatial.setPrefString("mozaika.theme.mode", this.mode);
          this.spatial.setPrefString("mozaika.theme.source", this.source);
          this.spatial.setPrefString("mozaika.theme.wallpaperId", this.wallpaperId);
          this.spatial.setPrefString("mozaika.theme.wallpaperData", this.customWallpaperData);
          this.spatial.setPrefString("mozaika.theme.seedHex", this.seedHex);
          this.spatial.setPrefString("mozaika.theme.origin", "newtab");
        });
        this.applyTheme();
        return true;
      }

      // 5. Curated Wallpapers (nebula, forest, cyberpunk, sunset, minimal, obsidian)
      const curated = this.WALLPAPERS.find((w) => w.id === wallpaperId);
      if (curated) {
        this.setWallpaper(wallpaperId, { origin: "newtab" });
        return true;
      }
    } catch (e) {
      if (this.win.MozaikaDOM?.log) {
        this.win.MozaikaDOM.log("syncWithNewTabWallpaper error: " + e);
      }
    }
    return false;
  }

  get isDark() {
    const appearance =
      this.appearanceMode ||
      this.getEffectiveThemeState?.()?.appearanceMode ||
      this.spatial.getPrefString("mozaika.theme.appearance", "system");
    if (appearance === "light") return false;
    if (appearance === "dark") return true;

    const toolbarTheme = this.spatial.getPrefInt("browser.theme.toolbar-theme", -1);
    if (toolbarTheme === 1) return false;
    if (toolbarTheme === 0) return true;

    const contentOverride = this.spatial.getPrefInt("layout.css.prefers-color-scheme.content-override", -1);
    if (contentOverride === 1) return false;
    if (contentOverride === 0) return true;

    const activeThemeID = this.spatial.getPrefString("extensions.activeThemeID", "");
    if (activeThemeID === "firefox-compact-light@mozilla.org") return false;
    if (activeThemeID === "firefox-compact-dark@mozilla.org") return true;

    if (this.darkMediaQuery && typeof this.darkMediaQuery.matches === "boolean") {
      return this.darkMediaQuery.matches;
    }
    return true;
  }

  getEngine() {
    try {
      const cu = this.getChromeUtils();
      if (cu && typeof cu.importESModule === "function") {
        const mod = cu.importESModule(
          "resource://mozaika/src/browser/components/theme/MaterialYouEngine.sys.mjs"
        );
        if (mod?.MaterialYouEngine) return mod.MaterialYouEngine;
      }
    } catch (_) {}

    if (this.win.MaterialYouEngine) return this.win.MaterialYouEngine;
    if (typeof globalThis !== "undefined" && globalThis.MaterialYouEngine) {
      return globalThis.MaterialYouEngine;
    }
    return null;
  }

  getSolidWallpaperById(id) {
    if (!id || !Array.isArray(this.SOLID_WALLPAPERS)) return null;
    return this.SOLID_WALLPAPERS.find((w) => w.id === id) || null;
  }

  makeSolidWallpaperDataUri(hex) {
    const clean = String(hex || "#18181b").trim();
    const enc = encodeURIComponent(clean);
    return `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4" fill="${enc}"/></svg>`;
  }

  get useWallpaperColors() {
    return this.source === "wallpaper";
  }

  setUseWallpaperColors(enabled, { targetWorkspaceId = null } = {}) {
    if (this._destroyed) return;
    this.setThemeSource(enabled ? "wallpaper" : "accent", { targetWorkspaceId });
  }

  hasPersistentWallpaperBackdrop() {
    if (this.mode === "firefox") return false;
    if (this.source === "wallpaper") return true;
    if (this.getSolidWallpaperById(this.wallpaperId)) return true;
    if (this.wallpaperId === "custom" && Boolean(this.customWallpaperData)) return true;
    return false;
  }

  getCustomWallpaperLabel() {
    if (this.customWallpaperName && String(this.customWallpaperName).trim()) {
      return String(this.customWallpaperName).trim();
    }
    const raw = String(this.customWallpaperData || "");
    if (raw.startsWith("file://")) {
      try {
        const leaf = decodeURIComponent(raw.split("/").pop()?.split("?")[0] || "");
        if (leaf && !leaf.startsWith("custom-wallpaper-")) {
          return leaf;
        }
      } catch (_) {}
    }
    return "Custom wallpaper";
  }

  getCustomWallpaperPreviewUrl(onResolved = null) {
    const raw = String(this.customWallpaperData || "");
    if (!raw) return "";
    if (!raw.startsWith("file://")) return raw;
    if (this._customDataUriCacheMap?.has?.(raw)) {
      const cached = this._customDataUriCacheMap.get(raw);
      this._customDataUriCache = { url: raw, dataUri: cached };
      return cached;
    }
    if (this._customDataUriCache?.url === raw && this._customDataUriCache.dataUri) {
      return this._customDataUriCache.dataUri;
    }
    if (typeof onResolved === "function") {
      this._customDataUriCallbacks.add(onResolved);
    }
    if (this._customDataUriPendingUrl !== raw) {
      this._customDataUriPendingUrl = raw;
      this._resolveCustomFileToDataUri(raw);
    }
    return "";
  }

  async _resolveCustomFileToDataUri(fileUrl) {
    try {
      const svc = this.spatial.getServices();
      const { Ci: xulCi } = this.getXPCOM();
      const ioutils = this.win?.IOUtils || globalThis.IOUtils;
      if (!fileUrl || !ioutils || typeof ioutils.read !== "function") return;

      let localPath = "";
      try {
        const uri = svc?.io?.newURI?.(fileUrl);
        if (uri) {
          if (xulCi?.nsIFileURL) {
            try {
              localPath = uri.QueryInterface(xulCi.nsIFileURL).file.path;
            } catch (_) {}
          }
          if (!localPath && uri?.file?.path) localPath = uri.file.path;
        }
      } catch (_) {}
      if (!localPath) {
        try {
          const parsed = new URL(fileUrl);
          if (parsed.protocol === "file:") {
            localPath = decodeURIComponent(parsed.pathname).replace(/^\/([A-Za-z]:)/, "$1");
          }
        } catch (_) {}
      }
      if (!localPath) return;

      const bytes = await ioutils.read(localPath);
      if (!bytes || !bytes.length) return;

      let mime = "image/png";
      if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
        mime = "image/jpeg";
      } else if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
        mime = "image/png";
      } else if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
        mime = "image/webp";
      } else if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
        mime = "image/gif";
      } else if (fileUrl.toLowerCase().endsWith(".svg")) {
        mime = "image/svg+xml";
      } else if (fileUrl.toLowerCase().endsWith(".avif")) {
        mime = "image/avif";
      }

      let binary = "";
      const CHUNK = 32768;
      for (let i = 0; i < bytes.length; i += CHUNK) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
      }
      const dataUri = `data:${mime};base64,${btoa(binary)}`;
      this._customDataUriCache = { url: fileUrl, dataUri };
      if (this._customDataUriCacheMap) {
        if (this._customDataUriCacheMap.size >= 12) {
          const oldest = this._customDataUriCacheMap.keys().next().value;
          if (oldest !== undefined) this._customDataUriCacheMap.delete(oldest);
        }
        this._customDataUriCacheMap.set(fileUrl, dataUri);
      }
      if (this._customDataUriPendingUrl === fileUrl) {
        this._customDataUriPendingUrl = "";
      }
      const cbs = Array.from(this._customDataUriCallbacks);
      this._customDataUriCallbacks.clear();
      for (const cb of cbs) {
        try {
          cb(dataUri, fileUrl);
        } catch (_) {}
      }
    } catch (_) {
      if (this._customDataUriPendingUrl === fileUrl) {
        this._customDataUriPendingUrl = "";
      }
    }
  }

  getActiveWallpaperPreview() {
    if (this.wallpaperId === "custom" && this.customWallpaperData) {
      const renderableValue = this.getCustomWallpaperPreviewUrl();
      return {
        type: "image",
        value: renderableValue || this.customWallpaperData,
        renderableValue,
        label: this.getCustomWallpaperLabel(),
      };
    }
    const solid = this.getSolidWallpaperById(this.wallpaperId);
    if (solid) {
      return { type: "solid", value: solid.color, label: solid.name };
    }
    return {
      type: "surface",
      value: this.surface || (this.isDark ? "#131318" : "#fbf8ff"),
      label: "Theme surface",
    };
  }

  getPaletteWheelColors(seedHex, isDark = this.isDark) {
    const clean = String(seedHex || "#818cf8").trim().toLowerCase();
    if (clean === "#000000") {
      return { top: "#18181b", bottomLeft: "#000000", bottomRight: "#52525b" };
    }
    if (clean === "#ffffff") {
      return { top: "#ffffff", bottomLeft: "#e4e4e7", bottomRight: "#a1a1aa" };
    }
    const engine = this.getEngine();
    const m3 = engine
      ? engine.generateM3Schemes(clean, Boolean(isDark))
      : this.generateFallbackSchemes(clean, Boolean(isDark));
    const scheme = m3?.variants?.[this.variant] || m3?.variants?.tonalSpot || {};
    if (isDark) {
      return {
        top: scheme.primary || clean,
        bottomLeft: scheme.surfaceContainerLowest || "#111216",
        bottomRight: clean,
      };
    }
    return {
      top: scheme.primary || clean,
      bottomLeft: scheme.surfaceContainerLowest || "#ffffff",
      bottomRight: scheme.primaryContainer || scheme.secondaryContainer || clean,
    };
  }

  getEffectiveSeed() {
    if (this.source === "wallpaper") {
      if (this.wallpaperId === "custom" && this.customWallpaperData) {
        return this.wallpaperSeedHex || this.seedHex || "#818cf8";
      }
      const solid = this.getSolidWallpaperById(this.wallpaperId);
      if (solid) {
        return solid.seed || solid.color || "#818cf8";
      }
      if (this.customWallpaperData && this.seedHex) {
        return this.seedHex;
      }
      const builtin = this.BUILTIN_WALLPAPERS?.[this.wallpaperId];
      if (builtin?.seed) {
        return builtin.seed;
      }
      const wp = this.WALLPAPERS.find((w) => w.id === this.wallpaperId) || this.WALLPAPERS[0];
      return wp.seed || "#818cf8";
    }
    return this.seedHex || "#818cf8";
  }

  getWallpaperUrl() {
    if (this.customWallpaperData) {
      return this.customWallpaperData;
    }
    const solid = this.getSolidWallpaperById(this.wallpaperId);
    if (solid) {
      return this.makeSolidWallpaperDataUri(solid.color);
    }
    const builtin = this.BUILTIN_WALLPAPERS?.[this.wallpaperId];
    if (builtin?.file) {
      return builtin.file;
    }
    const wp = this.WALLPAPERS.find((w) => w.id === this.wallpaperId) || this.WALLPAPERS[0];
    return wp.file || "";
  }

  generateFallbackSchemes(seedHex, isDark) {
    const isSystem = seedHex === "AccentColor";
    const primary = isSystem ? "AccentColor" : (seedHex || "#818cf8");
    const surface = isDark ? "#131318" : "#fbf8ff";
    const surfaceContainerLowest = isDark ? "#0d0e13" : "#ffffff";
    const surfaceContainerLow = isDark ? "#1b1b21" : "#f5f2fa";
    const surfaceContainer = isDark ? "#1f1f25" : "#efedf4";
    const surfaceContainerHigh = isDark ? "#29292f" : "#eae7ef";
    const surfaceContainerHighest = isDark ? "#34343a" : "#e4e1e9";
    const surfaceDim = isDark ? "#131318" : "#dbd9e0";
    const surfaceBright = isDark ? "#39393f" : "#fbf8ff";
    const surfaceVariant = isDark ? "#46464f" : "#e3e1ec";
    const onSurface = isDark ? "#e4e1e9" : "#1b1b21";
    const onSurfaceVariant = isDark ? "#c7c5d0" : "#46464f";
    const primaryContainer = isDark ? "#3c4279" : "#e0e0ff";
    const onPrimaryContainer = isDark ? "#e0e0ff" : "#3c4279";
    const secondary = isDark ? "#c4c4dd" : "#5c5d72";
    const onSecondary = isDark ? "#2d2f42" : "#ffffff";
    const secondaryContainer = isDark ? "#444559" : "#e1e0f9";
    const onSecondaryContainer = isDark ? "#e1e0f9" : "#444559";
    const tertiary = isDark ? "#e7b9d6" : "#78536b";
    const onTertiary = isDark ? "#45263c" : "#ffffff";
    const tertiaryContainer = isDark ? "#5e3c53" : "#ffd7ef";
    const onTertiaryContainer = isDark ? "#ffd7ef" : "#5e3c53";
    const outline = isDark ? "#91909a" : "#777680";
    const outlineVariant = isDark ? "#46464f" : "#c7c5d0";

    const base = {
      primary,
      onPrimary: isDark ? "#262b61" : "#ffffff",
      primaryContainer,
      onPrimaryContainer,
      secondary,
      onSecondary,
      secondaryContainer,
      onSecondaryContainer,
      tertiary,
      onTertiary,
      tertiaryContainer,
      onTertiaryContainer,
      surfaceContainerLowest,
      surface,
      surfaceDim,
      surfaceContainerLow,
      surfaceContainer,
      surfaceContainerHigh,
      surfaceContainerHighest,
      surfaceBright,
      surfaceVariant,
      onSurface,
      onSurfaceVariant,
      outline,
      outlineVariant,
      inverseSurface: isDark ? "#e4e1e9" : "#303036",
      inverseOnSurface: isDark ? "#303036" : "#f2eff7",
      inversePrimary: isDark ? "#545a92" : "#bdc2ff",
      shadow: "#000000",
      scrim: "#000000",
    };

    return {
      seedHex,
      isDark,
      variants: {
        tonalSpot: { ...base },
        vibrant: { ...base },
        expressive: { ...base },
        neutral: {
          ...base,
          surfaceContainer: isDark ? "#201f21" : "#f1edef",
          secondaryContainer: isDark ? "#46464f" : "#e3e1ec",
        },
        lighter: {
          ...base,
          primary: isDark ? "#d8e2ff" : "#4b6096",
          primaryContainer: isDark ? "#4e5d8c" : "#eef2ff",
          secondaryContainer: isDark ? "#535872" : "#edf0fa",
          surface: isDark ? "#22232c" : "#fcfcff",
          surfaceContainer: isDark ? "#30323f" : "#f3f4fb",
          surfaceContainerHigh: isDark ? "#3b3d4c" : "#eceef8",
          surfaceContainerHighest: isDark ? "#464959" : "#e5e8f4",
        },
      },
    };
  }

  ensureWindowBlurLayer() {
    let layer = this.doc.getElementById("mozaika-window-blur-layer");
    if (!layer) {
      layer = this.doc.createElement("div");
      layer.id = "mozaika-window-blur-layer";
      layer.setAttribute("aria-hidden", "true");
      const host = this.doc.getElementById("main-window") || this.doc.documentElement || this.doc.body;
      if (host) {
        if (typeof host.prepend === "function") {
          host.prepend(layer);
        } else if (host.firstChild && typeof host.insertBefore === "function") {
          host.insertBefore(layer, host.firstChild);
        } else if (typeof host.appendChild === "function") {
          host.appendChild(layer);
        }
      }
    }
    return layer;
  }

  buildAmbientGradient(scheme) {
    const pCont = scheme?.primaryContainer || "#3c4279";
    const tCont = scheme?.tertiaryContainer || scheme?.primary || "#5f3b53";
    const sCont = scheme?.secondaryContainer || scheme?.primaryContainer || "#444559";
    const surf = scheme?.surface || "#131318";
    return `radial-gradient(circle at 16% 18%, ${pCont} 0%, transparent 56%), radial-gradient(circle at 84% 82%, ${tCont} 0%, transparent 58%), radial-gradient(circle at 75% 15%, ${sCont} 0%, transparent 48%), linear-gradient(135deg, ${pCont} 0%, ${surf} 52%, ${tCont} 100%)`;
  }

  applyTheme({ deferNonVisual = false } = {}) {
    if (this._destroyed) return;
    const root = this.doc.documentElement;
    if (!root) return;

    // Dedicated Amethyst / Violet Material You theme for Private Windows
    if (isPrivateBrowserWindow(this.win)) {
      const engine = this.getEngine();
      const privSnap = buildPrivateWindowThemeSnapshot({
        engine,
        prefs: this.spatial?.getServices?.()?.prefs,
        win: this.win,
      });
      this.activeSchemes = this.activeSchemes || {};
      this.accent = privSnap.scheme.primary;
      this.surface = privSnap.surface;
      root.setAttribute("mozaika-private-window", "true");
      root.setAttribute("mozaika-theme-mode", "materialYou");
      root.setAttribute("mozaika-theme-dark", "true");
      root.setAttribute("mozaika-theme", "dark");
      root.setAttribute("mozaika-theme-variant", "tonalSpot");
      this._appliedCssVarKeys = [];
      for (const [k, v] of Object.entries(privSnap.cssVars)) {
        root.style?.setProperty?.(k, v);
        this._appliedCssVarKeys.push(k);
      }
      for (const [k, v] of Object.entries(privSnap.oklabVars)) {
        root.style?.setProperty?.(k, v);
        this._appliedCssVarKeys.push(k);
      }
      const tabbox = this.doc.getElementById?.("tabbrowser-tabbox");
      if (privSnap.blurEnabled) {
        this.ensureWindowBlurLayer();
        root.setAttribute("mozaika-blur-ui", "true");
        root.setAttribute("mozaika-blur-intensity", privSnap.blurIntensity);
        root.setAttribute("mozaika-blur-pct", String(privSnap.blurPct));
        for (const [k, v] of Object.entries(privSnap.blurVars)) {
          root.style?.setProperty?.(k, v);
        }
        root.style?.removeProperty?.("--mozaika-wallpaper-url");
        root.style?.setProperty?.("--mozaika-window-backdrop", privSnap.ambientGradient);
      } else {
        root.removeAttribute("mozaika-blur-ui");
        root.removeAttribute("mozaika-blur-intensity");
        root.removeAttribute("mozaika-blur-pct");
        root.style?.removeProperty?.("--mozaika-wallpaper-url");
        root.style?.removeProperty?.("--mozaika-window-backdrop");
      }
      if (tabbox) {
        tabbox.removeAttribute("mozaika-wallpaper");
        tabbox.style?.removeProperty?.("--mozaika-wallpaper-url");
      }
      if (privSnap.lwt) {
        this.withSuppressedPrefObserver(() => {
          this._notifyLwtSafely(privSnap.lwt);
        });
      }
      try {
        this.dynamicIconDataUri = syncDynamicWindowIcon(this.win, true, {
          isPrivate: true,
        });
        this.spatial?.syncAllInternalTabFavicons?.();
      } catch (_) {}
      return;
    }

    if (this.mode === "firefox") {
      root.setAttribute("mozaika-theme-mode", "firefox");
      root.setAttribute("mozaika-theme-dark", this.isDark ? "true" : "false");
      root.removeAttribute("mozaika-theme-variant");
      root.removeAttribute("mozaika-theme");
      root.removeAttribute("mozaika-blur-ui");
      root.removeAttribute("mozaika-blur-intensity");
      root.removeAttribute("mozaika-blur-pct");
      for (const cssKey of this._appliedCssVarKeys || []) {
        root.style?.removeProperty?.(cssKey);
      }
      this._appliedCssVarKeys = [];
      for (const okKey of [
        "--mozaika-oklab-tint-base",
        "--mozaika-oklab-floating-base",
        "--mozaika-oklab-pill-bg",
        "--mozaika-oklab-pill-bg-hover",
        "--mozaika-oklab-pill-border",
        "--mozaika-oklab-pill-fg",
      ]) {
        root.style?.removeProperty?.(okKey);
      }
      root.style?.removeProperty?.("--mozaika-blur-radius");
      root.style?.removeProperty?.("--mozaika-blur-saturate");
      root.style?.removeProperty?.("--mozaika-blur-surface-mix");
      root.style?.removeProperty?.("--mozaika-blur-floating-mix");
      root.style?.removeProperty?.("--mozaika-blur-pill-mix");
      root.style?.removeProperty?.("--mozaika-blur-recessed-mix");
      root.style?.removeProperty?.("--mozaika-blur-intensity-pct");
      root.style?.removeProperty?.("--mozaika-window-backdrop");
      this.clearWallpaper();
      try {
        this.dynamicIconDataUri = syncDynamicWindowIcon(this.win, this.isDark, {
          iconMode: this.iconMode,
        });
        this.spatial?.syncAllInternalTabFavicons?.();
      } catch (_) {}
      try {
        this.win.gMozaikaPreferences?.syncThemeToOpenPreferences?.();
      } catch (_) {}
      try {
        this.spatial?.syncOpenTabsPickerThemes?.();
      } catch (_) {}
      try {
        const snapshot = buildStartupThemeSnapshot({
          prefs: this.spatial?.getServices?.()?.prefs,
          win: this.win,
          engine: this.getEngine(),
          workspaceId: this.getActiveWorkspaceId(),
        });
        publishStartupThemeSnapshot(snapshot);
      } catch (_) {}
      return;
    }

    root.setAttribute("mozaika-theme-mode", "materialYou");
    root.setAttribute("mozaika-theme-dark", this.isDark ? "true" : "false");
    root.setAttribute("mozaika-theme-variant", this.variant || "tonalSpot");

    const engine = this.getEngine();
    const seed = this.getEffectiveSeed();
    const m3 = engine
      ? engine.generateM3Schemes(seed === "AccentColor" ? "#818cf8" : seed, this.isDark)
      : this.generateFallbackSchemes(seed, this.isDark);

    this.activeSchemes = m3.variants;
    const scheme = this.activeSchemes[this.variant] || this.activeSchemes.tonalSpot;
    this.accent = scheme.primary;
    this.surface = scheme.surface;

    this._appliedCssVarKeys = [];
    if (engine && typeof engine.toCSSVariables === "function") {
      const cssVars = engine.toCSSVariables(scheme);
      for (const [k, v] of Object.entries(cssVars)) {
        root.style.setProperty(k, v);
        this._appliedCssVarKeys.push(k);
      }
    } else {
      const fallbackVars = {
        "--md-sys-color-primary": scheme.primary,
        "--md-sys-color-surface": scheme.surface,
        "--md-sys-color-surface-container": scheme.surfaceContainer,
        "--md-sys-color-outline-variant": scheme.outlineVariant,
        "--mozaika-primary-color": scheme.primary,
      };
      for (const [k, v] of Object.entries(fallbackVars)) {
        root.style.setProperty(k, v);
        this._appliedCssVarKeys.push(k);
      }
    }

    const oklabTokens =
      engine && typeof engine.computeOklabActivePillTokens === "function"
        ? engine.computeOklabActivePillTokens(scheme, this.isDark)
        : {
            tintBase: scheme.surfaceContainer,
            floatingBase: scheme.surfaceContainerHigh,
            pillBg: scheme.primaryContainer,
            pillBgHover: scheme.primaryContainer,
            pillBorder: scheme.outlineVariant,
            pillFg: scheme.onSurface,
          };
    const oklabVars = {
      "--mozaika-oklab-tint-base": oklabTokens.tintBase,
      "--mozaika-oklab-floating-base": oklabTokens.floatingBase,
      "--mozaika-oklab-pill-bg": oklabTokens.pillBg,
      "--mozaika-oklab-pill-bg-hover": oklabTokens.pillBgHover,
      "--mozaika-oklab-pill-border": oklabTokens.pillBorder,
      "--mozaika-oklab-pill-fg": oklabTokens.pillFg,
    };
    for (const [k, v] of Object.entries(oklabVars)) {
      root.style.setProperty(k, v);
      this._appliedCssVarKeys.push(k);
    }
    const dormantTintVars = computeDormantIconTintVars(
      scheme?.primary || this.seedHex,
      this.isDark,
      this.variant
    );
    for (const [k, v] of Object.entries(dormantTintVars)) {
      root.style.setProperty(k, v);
      this._appliedCssVarKeys.push(k);
    }

    const tabbox = this.doc.getElementById("tabbrowser-tabbox");
    const showWallpaper = this.hasPersistentWallpaperBackdrop();
    const wpUrl = showWallpaper ? this.getWallpaperUrl() : "";

    if (this.blurEnabled) {
      this.ensureWindowBlurLayer();
      const validIntensity = ["subtle", "balanced", "deep"].includes(this.blurIntensity)
        ? this.blurIntensity
        : "balanced";
      root.setAttribute("mozaika-blur-ui", "true");
      root.setAttribute("mozaika-blur-intensity", validIntensity);

      const pct = Math.max(
        10,
        Math.min(
          100,
          Number(this.blurIntensityPercent) ||
            (validIntensity === "subtle" ? 30 : validIntensity === "deep" ? 90 : 60)
        )
      );
      this.blurIntensityPercent = pct;
      root.setAttribute("mozaika-blur-pct", String(pct));

      const blurRadius = Math.round(40 - pct * 0.22);
      const blurSaturate = Math.round(110 + pct * 0.7);
      const surfaceMix = Math.round(92 - pct * 0.32);
      const floatingMix = Math.round(94 - pct * 0.24);
      const pillMix = Math.round(76 - pct * 0.35);
      const recessedMix = this.isDark
        ? Math.round(93 - pct * 0.1)
        : Math.round(96 - pct * 0.08);

      root.style.setProperty("--mozaika-blur-radius", blurRadius + "px");
      root.style.setProperty("--mozaika-blur-saturate", blurSaturate + "%");
      root.style.setProperty("--mozaika-blur-surface-mix", surfaceMix + "%");
      root.style.setProperty("--mozaika-blur-floating-mix", floatingMix + "%");
      root.style.setProperty("--mozaika-blur-pill-mix", pillMix + "%");
      root.style.setProperty("--mozaika-blur-recessed-mix", recessedMix + "%");
      root.style.setProperty("--mozaika-blur-intensity-pct", pct + "%");

      if (showWallpaper && wpUrl) {
        const cssUrl = `url("${wpUrl}")`;
        root.style.setProperty("--mozaika-wallpaper-url", cssUrl);
        root.style.setProperty("--mozaika-window-backdrop", cssUrl);
      } else {
        const ambientGrad = this.buildAmbientGradient(scheme);
        root.style.removeProperty("--mozaika-wallpaper-url");
        root.style.setProperty("--mozaika-window-backdrop", ambientGrad);
      }
    } else {
      root.removeAttribute("mozaika-blur-ui");
      root.removeAttribute("mozaika-blur-intensity");
      root.removeAttribute("mozaika-blur-pct");
      root.style.removeProperty("--mozaika-blur-radius");
      root.style.removeProperty("--mozaika-blur-saturate");
      root.style.removeProperty("--mozaika-blur-surface-mix");
      root.style.removeProperty("--mozaika-blur-floating-mix");
      root.style.removeProperty("--mozaika-blur-pill-mix");
      root.style.removeProperty("--mozaika-blur-recessed-mix");
      root.style.removeProperty("--mozaika-blur-intensity-pct");
      root.style.removeProperty("--mozaika-wallpaper-url");
      root.style.removeProperty("--mozaika-window-backdrop");
    }

    if (tabbox) {
      if (this.blurEnabled && showWallpaper && wpUrl) {
        tabbox.setAttribute("mozaika-wallpaper", "true");
        tabbox.style.setProperty("--mozaika-wallpaper-url", `url("${wpUrl}")`);
      } else {
        tabbox.removeAttribute("mozaika-wallpaper");
        tabbox.style.removeProperty("--mozaika-wallpaper-url");
      }
    }

    const svc = this.spatial.getServices();
    if (engine && typeof engine.toFirefoxLwtPayload === "function") {
      const lwt = engine.toFirefoxLwtPayload(scheme, this.isDark);
      this.withSuppressedPrefObserver(() => {
        this._notifyLwtSafely(lwt);
      });
    }

    const runPostThemeSync = () => {
      if (this._destroyed) return;
      try {
        this.dynamicIconDataUri = syncDynamicWindowIcon(this.win, this.isDark, {
          iconMode: this.iconMode,
        });
        this.spatial?.syncAllInternalTabFavicons?.();
      } catch (_) {}

      try {
        this.win.gMozaikaPreferences?.syncThemeToOpenPreferences?.();
      } catch (_) {}

      try {
        this.spatial?.syncOpenTabsPickerThemes?.();
      } catch (_) {}

      try {
        const snapshot = buildStartupThemeSnapshot({
          prefs: svc?.prefs,
          win: this.win,
          engine,
          workspaceId: this.getActiveWorkspaceId(),
        });
        publishStartupThemeSnapshot(snapshot);
      } catch (_) {}
    };

    if (deferNonVisual && typeof this.win?.setTimeout === "function") {
      if (this._deferredPostThemeTimer) {
        try { this.win.clearTimeout(this._deferredPostThemeTimer); } catch (_) {}
      }
      this._deferredPostThemeTimer = this.win.setTimeout(() => {
        this._deferredPostThemeTimer = null;
        runPostThemeSync();
      }, 340);
    } else {
      runPostThemeSync();
    }
  }

  syncInContentPagesForTab(tab) {
    if (!tab?.linkedBrowser?.currentURI?.spec) return;
    const spec = tab.linkedBrowser.currentURI.spec;
    if (spec.startsWith("about:opentabs")) {
      this.spatial?.enhanceAboutOpenTabsForTab?.(tab);
    } else if (spec.startsWith("about:addons") && tab.linkedBrowser?.contentDocument) {
      this.win.gMozaikaPreferences?.applyThemeToAddonsDocument?.(tab.linkedBrowser.contentDocument);
    } else if (
      this.win.gMozaikaPreferences?.isSystemAboutUrl?.(spec) &&
      tab.linkedBrowser?.contentDocument
    ) {
      this.win.gMozaikaPreferences?.applyThemeToSystemAboutDocument?.(tab.linkedBrowser.contentDocument);
    }
  }

  clearWallpaper() {
    const root = this.doc.documentElement;
    if (root) {
      root.style?.removeProperty?.("--mozaika-wallpaper-url");
      root.style?.removeProperty?.("--mozaika-window-backdrop");
    }
    const tabbox = this.doc.getElementById("tabbrowser-tabbox");
    if (tabbox) {
      tabbox.removeAttribute("mozaika-wallpaper");
      tabbox.style.removeProperty("--mozaika-wallpaper-url");
    }
  }

  persistPrefsImmediately() {
    try {
      this.spatial.getServices()?.prefs?.savePrefFile?.(null);
    } catch (_) {}
  }

  clearStoredCustomWallpaperFiles({ spaceId = null } = {}) {
    try {
      const svc = this.spatial.getServices();
      const { Cc: xulCc, Ci: xulCi } = this.getXPCOM();
      if (!svc?.dirsvc || !xulCc?.["@mozilla.org/file/local;1"] || !xulCi?.nsIFile) {
        return;
      }
      const dir = svc.dirsvc.get("ProfD", xulCi.nsIFile).clone();
      dir.append("mozaika-wallpapers");
      if (!dir.exists() || !dir.isDirectory()) return;
      const cleanSpaceId =
        spaceId && _normalizeWorkspaceId(spaceId) !== MOZAIKA_DEFAULT_WORKSPACE_ID
          ? _safeWorkspaceFileToken(spaceId)
          : "";
      const prefix = cleanSpaceId ? `space-${cleanSpaceId}-` : "custom-wallpaper-";
      const entries = dir.directoryEntries;
      while (entries?.hasMoreElements?.()) {
        const entry = entries.getNext().QueryInterface(xulCi.nsIFile);
        if (entry.isFile() && entry.leafName.startsWith(prefix)) {
          try {
            entry.remove(false);
          } catch (_) {}
        }
      }
    } catch (_) {}
  }

  persistCustomWallpaperToFile(dataUrl, { spaceId = null } = {}) {
    if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:")) {
      return dataUrl;
    }
    const svc = this.spatial.getServices();
    const { Cc: xulCc, Ci: xulCi } = this.getXPCOM();
    if (
      !svc?.dirsvc ||
      !svc?.io?.newFileURI ||
      !xulCc?.["@mozilla.org/file/local;1"] ||
      !xulCc?.["@mozilla.org/network/file-output-stream;1"] ||
      !xulCc?.["@mozilla.org/binaryoutputstream;1"] ||
      !xulCi?.nsIFile ||
      !xulCi?.nsIFileOutputStream ||
      !xulCi?.nsIBinaryOutputStream
    ) {
      return dataUrl;
    }

    try {
      const match = /^data:([^;,]+)?(;base64)?,(.*)$/is.exec(dataUrl);
      if (!match) return dataUrl;
      const mime = (match[1] || "image/png").toLowerCase();
      const isBase64 = Boolean(match[2]);
      const payload = match[3] || "";

      let bytes = null;
      if (isBase64) {
        const bin = atob(payload.replace(/\s+/g, ""));
        bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
          bytes[i] = bin.charCodeAt(i);
        }
      } else {
        bytes = new TextEncoder().encode(decodeURIComponent(payload));
      }
      if (!bytes || !bytes.length) return dataUrl;

      const extMap = {
        "image/png": "png",
        "image/jpeg": "jpg",
        "image/jpg": "jpg",
        "image/webp": "webp",
        "image/gif": "gif",
        "image/svg+xml": "svg",
        "image/avif": "avif",
      };
      const ext = extMap[mime] || "bin";

      const dir = svc.dirsvc.get("ProfD", xulCi.nsIFile).clone();
      dir.append("mozaika-wallpapers");
      if (!dir.exists()) {
        dir.create(xulCi.nsIFile.DIRECTORY_TYPE, 0o755);
      }

      const cleanSpaceId =
        spaceId && _normalizeWorkspaceId(spaceId) !== MOZAIKA_DEFAULT_WORKSPACE_ID
          ? _safeWorkspaceFileToken(spaceId)
          : "";
      const filePrefix = cleanSpaceId ? `space-${cleanSpaceId}-` : "custom-wallpaper-";
      this.clearStoredCustomWallpaperFiles({ spaceId: cleanSpaceId || null });

      const file = dir.clone();
      file.append(`${filePrefix}${Date.now()}.${ext}`);
      const outStream = xulCc["@mozilla.org/network/file-output-stream;1"].createInstance(
        xulCi.nsIFileOutputStream
      );
      outStream.init(file, 0x02 | 0x08 | 0x20, 0o644, 0);
      const binStream = xulCc["@mozilla.org/binaryoutputstream;1"].createInstance(
        xulCi.nsIBinaryOutputStream
      );
      binStream.setOutputStream(outStream);
      try {
        const CHUNK = 65536;
        const useSingleArg = binStream.writeByteArray.length <= 1;
        for (let off = 0; off < bytes.length; off += CHUNK) {
          const slice = bytes.subarray(off, off + CHUNK);
          if (useSingleArg) {
            binStream.writeByteArray(slice);
          } else {
            binStream.writeByteArray(slice, slice.length);
          }
        }
      } finally {
        try {
          binStream.close();
        } catch (_) {}
        try {
          outStream.close();
        } catch (_) {}
      }

      return svc.io.newFileURI(file).spec;
    } catch (_) {
      return dataUrl;
    }
  }

  setBlurEnabled(enabled, { targetWorkspaceId = null } = {}) {
    if (this._destroyed) return;
    const nextEnabled = Boolean(enabled);
    const targetWs = this._resolveMutationWorkspaceId(targetWorkspaceId);
    if (targetWs) {
      this.setWorkspaceThemeOverride(targetWs, { blurEnabled: nextEnabled });
      return;
    }
    this.blurEnabled = nextEnabled;
    this.withSuppressedPrefObserver(() => {
      this.spatial.setPrefBool("mozaika.theme.blur", this.blurEnabled);
    });
    this.persistPrefsImmediately();
    this.syncFromPrefs();
    this.applyTheme();
    this._notifyNewTabThemeUpdated(this.getActiveWorkspaceId());
  }

  toggleBlur({ targetWorkspaceId = null } = {}) {
    if (this._destroyed) return;
    const targetWs = this._resolveMutationWorkspaceId(targetWorkspaceId);
    const current = targetWs
      ? this.getEffectiveThemeState(targetWs).blurEnabled
      : this.blurEnabled;
    this.setBlurEnabled(!current, { targetWorkspaceId });
  }

  setBlurIntensity(intensity, percent = null, { targetWorkspaceId = null } = {}) {
    if (this._destroyed) return;
    let nextIntensity = "balanced";
    let nextPercent = 60;
    if (
      typeof intensity === "number" ||
      (!isNaN(intensity) &&
        typeof intensity === "string" &&
        !["subtle", "balanced", "deep"].includes(intensity))
    ) {
      const num = Math.max(10, Math.min(100, Math.round(Number(intensity))));
      nextPercent = num;
      nextIntensity = num <= 45 ? "subtle" : num >= 75 ? "deep" : "balanced";
    } else {
      const valid = ["subtle", "balanced", "deep"].includes(intensity) ? intensity : "balanced";
      nextIntensity = valid;
      if (typeof percent === "number" && !isNaN(percent)) {
        nextPercent = Math.max(10, Math.min(100, Math.round(percent)));
      } else {
        nextPercent = valid === "subtle" ? 30 : valid === "deep" ? 90 : 60;
      }
    }
    const targetWs = this._resolveMutationWorkspaceId(targetWorkspaceId);
    if (targetWs) {
      this.setWorkspaceThemeOverride(targetWs, {
        blurIntensity: nextIntensity,
        blurIntensityPercent: nextPercent,
      });
      return;
    }
    this.blurIntensity = nextIntensity;
    this.blurIntensityPercent = nextPercent;
    this.withSuppressedPrefObserver(() => {
      this.spatial.setPrefString("mozaika.theme.blurIntensity", this.blurIntensity);
      this.spatial.setPrefInt("mozaika.theme.blurIntensityPercent", this.blurIntensityPercent);
    });
    this.persistPrefsImmediately();
    this.syncFromPrefs();
    this.applyTheme();
    this._notifyNewTabThemeUpdated(this.getActiveWorkspaceId());
  }

  setThemeMode(mode, { targetWorkspaceId = null } = {}) {
    if (this._destroyed) return;
    const nextMode = mode === "firefox" ? "firefox" : "materialYou";
    const targetWs = this._resolveMutationWorkspaceId(targetWorkspaceId);
    if (targetWs) {
      this.setWorkspaceThemeOverride(targetWs, { mode: nextMode });
      return;
    }
    this.mode = nextMode;
    this.withSuppressedPrefObserver(() => {
      this.spatial.setPrefString("mozaika.theme.mode", this.mode);
    });
    this.persistPrefsImmediately();
    this.syncFromPrefs();
    this.applyTheme();
    this._notifyNewTabThemeUpdated(this.getActiveWorkspaceId());
  }

  setThemeSource(source, { apply = true, origin = "mozaika", targetWorkspaceId = null } = {}) {
    if (this._destroyed) return;
    const nextSource = normalizeThemeSource(source, "wallpaper");
    const targetWs = this._resolveMutationWorkspaceId(targetWorkspaceId);
    if (targetWs) {
      this.setWorkspaceThemeOverride(
        targetWs,
        { mode: "materialYou", source: nextSource },
        { apply }
      );
      return;
    }
    this.mode = "materialYou";
    this.source = nextSource;
    this.withSuppressedPrefObserver(() => {
      this.spatial.setPrefString("mozaika.theme.mode", this.mode);
      this.spatial.setPrefString("mozaika.theme.source", this.source);
      this.spatial.setPrefString("mozaika.theme.origin", origin);
    });
    this.persistPrefsImmediately();
    if (apply) {
      this.syncFromPrefs();
      this.applyTheme();
    }
  }

  setAppearanceMode(mode, { targetWorkspaceId = null } = {}) {
    if (this._destroyed) return;
    const valid = ["system", "light", "dark"].includes(mode) ? mode : "system";
    const targetWs = this._resolveMutationWorkspaceId(targetWorkspaceId);
    if (targetWs) {
      this.setWorkspaceThemeOverride(targetWs, { appearanceMode: valid });
      return;
    }
    this.appearanceMode = valid;
    this.withSuppressedPrefObserver(() => {
      this.spatial.setPrefString("mozaika.theme.appearance", valid);
    });
    if (!this.hasWorkspaceThemeOverride(this.getActiveWorkspaceId())) {
      this._syncAppearancePrefsForMode(valid);
    }

    this.persistPrefsImmediately();
    this.syncFromPrefs();
    this.applyTheme();
    this._notifyNewTabThemeUpdated(this.getActiveWorkspaceId());
  }

  getIconMode() {
    this.iconMode = normalizeBrandIconMode(this.spatial.getPrefString(MOZAIKA_ICON_MODE_PREF, "auto"));
    return this.iconMode;
  }

  getEffectiveIconVariant() {
    return resolveBrandIconVariant(this.isDark, this.getIconMode());
  }

  setIconMode(mode) {
    if (this._destroyed) return;
    const valid = normalizeBrandIconMode(mode);
    this.iconMode = valid;
    this.withSuppressedPrefObserver(() => {
      this.spatial.setPrefString(MOZAIKA_ICON_MODE_PREF, valid);
    });
    this.persistPrefsImmediately();
    try {
      this.dynamicIconDataUri = syncDynamicWindowIcon(this.win, this.isDark, {
        immediate: true,
        iconMode: valid,
      });
      this.spatial?.syncAllInternalTabFavicons?.();
    } catch (_) {}
    try {
      this.win.gMozaikaPreferences?.syncThemeToOpenPreferences?.();
    } catch (_) {}
    try {
      const snapshot = buildStartupThemeSnapshot({
        prefs: this.spatial?.getServices?.()?.prefs,
        win: this.win,
        engine: this.getEngine(),
        workspaceId: this.getActiveWorkspaceId(),
      });
      publishStartupThemeSnapshot(snapshot);
    } catch (_) {}
    return valid;
  }

  setWallpaper(wallpaperId, { origin = "mozaika", keepSource = false, targetWorkspaceId = null } = {}) {
    if (this._destroyed) return;
    const targetWs = this._resolveMutationWorkspaceId(targetWorkspaceId);
    if (origin === "mozaika") {
      this.clearStoredCustomWallpaperFiles({ spaceId: targetWs });
    }
    const solid = this.getSolidWallpaperById(wallpaperId);
    const wp = this.WALLPAPERS.find((w) => w.id === wallpaperId);
    const wpSeed = solid?.seed || solid?.color || wp?.seed || null;
    if (targetWs) {
      const current = this.getEffectiveThemeState(targetWs);
      const nextSource = keepSource ? current.source : "wallpaper";
      const patch = {
        mode: "materialYou",
        source: nextSource,
        wallpaperId,
        customWallpaperData: "",
        customWallpaperName: "",
      };
      if (wpSeed) {
        patch.wallpaperSeedHex = wpSeed;
        if (!keepSource || nextSource === "wallpaper") {
          patch.seedHex = wpSeed;
        }
      }
      this.setWorkspaceThemeOverride(targetWs, patch);
      return;
    }

    this.mode = "materialYou";
    if (!keepSource) {
      this.source = "wallpaper";
    }
    this.wallpaperId = wallpaperId;
    this.customWallpaperData = "";
    this.paletteId = wallpaperId;
    if (wpSeed) {
      this.wallpaperSeedHex = wpSeed;
      if (!keepSource || this.source === "wallpaper") {
        this.seedHex = wpSeed;
      }
    }

    this.withSuppressedPrefObserver(() => {
      this.spatial.setPrefString("mozaika.theme.mode", this.mode);
      this.spatial.setPrefString("mozaika.theme.source", this.source);
      this.spatial.setPrefString("mozaika.theme.wallpaperId", this.wallpaperId);
      this.spatial.setPrefString("mozaika.theme.wallpaperData", "");
      this.spatial.setPrefString("mozaika.theme.seedHex", this.seedHex);
      if (this.wallpaperSeedHex) {
        this.spatial.setPrefString("mozaika.theme.wallpaperSeedHex", this.wallpaperSeedHex);
      }
      this.spatial.setPrefString("mozaika.theme.origin", origin);
    });
    this.persistPrefsImmediately();
    this.syncFromPrefs();
    this.applyTheme();
    this._notifyNewTabThemeUpdated(this.getActiveWorkspaceId());
  }

  setCustomWallpaper(
    dataUrl,
    seedHex = null,
    { origin = "mozaika", keepSource = false, fileName = "", targetWorkspaceId = null } = {}
  ) {
    if (this._destroyed) return;
    const targetWs = this._resolveMutationWorkspaceId(targetWorkspaceId);
    const persistedUrl = this.persistCustomWallpaperToFile(dataUrl, { spaceId: targetWs });
    if (typeof dataUrl === "string" && dataUrl.startsWith("data:")) {
      this._customDataUriCache = { url: persistedUrl, dataUri: dataUrl };
      this._customDataUriPendingUrl = "";
    }
    let resolvedName = "";
    const cleanName = String(fileName || "").trim();
    if (cleanName) {
      resolvedName = cleanName;
    } else if (typeof dataUrl === "string" && dataUrl.startsWith("file://")) {
      try {
        const leaf = decodeURIComponent(dataUrl.split("/").pop()?.split("?")[0] || "");
        if (leaf && !leaf.startsWith("custom-wallpaper-") && !leaf.startsWith("space-")) {
          resolvedName = leaf;
        }
      } catch (_) {}
    }

    if (targetWs) {
      const current = this.getEffectiveThemeState(targetWs);
      const nextSource = keepSource ? current.source : "wallpaper";
      const patch = {
        mode: "materialYou",
        source: nextSource,
        wallpaperId: "custom",
        customWallpaperData: persistedUrl,
        customWallpaperName: resolvedName || current.customWallpaperName || "",
      };
      if (seedHex) {
        patch.wallpaperSeedHex = seedHex;
        if (!keepSource || nextSource === "wallpaper") {
          patch.seedHex = seedHex;
        }
      }
      this.setWorkspaceThemeOverride(targetWs, patch);
      return;
    }

    this.mode = "materialYou";
    if (!keepSource) {
      this.source = "wallpaper";
    }
    if (resolvedName) {
      this.customWallpaperName = resolvedName;
    }
    this.customWallpaperData = persistedUrl;
    this.wallpaperId = "custom";
    this.paletteId = "custom";
    if (seedHex) {
      this.wallpaperSeedHex = seedHex;
      if (!keepSource || this.source === "wallpaper") {
        this.seedHex = seedHex;
      }
    }

    this.withSuppressedPrefObserver(() => {
      this.spatial.setPrefString("mozaika.theme.mode", this.mode);
      this.spatial.setPrefString("mozaika.theme.source", this.source);
      this.spatial.setPrefString("mozaika.theme.wallpaperId", "custom");
      this.spatial.setPrefString("mozaika.theme.wallpaperData", persistedUrl);
      this.spatial.setPrefString("mozaika.theme.wallpaperName", this.customWallpaperName || "");
      if (seedHex) {
        this.spatial.setPrefString("mozaika.theme.wallpaperSeedHex", this.wallpaperSeedHex);
        if (!keepSource || this.source === "wallpaper") {
          this.spatial.setPrefString("mozaika.theme.seedHex", this.seedHex);
        }
      }
      this.spatial.setPrefString("mozaika.theme.origin", origin);
    });

    this.persistPrefsImmediately();
    this.syncFromPrefs();
    this.applyTheme();
    this._notifyNewTabThemeUpdated(this.getActiveWorkspaceId());
  }

  removeCustomWallpaper({ targetWorkspaceId = null } = {}) {
    if (this._destroyed) return;
    const targetWs = this._resolveMutationWorkspaceId(targetWorkspaceId);
    this.clearStoredCustomWallpaperFiles({ spaceId: targetWs });
    this._customDataUriCache = { url: "", dataUri: "" };
    this._customDataUriPendingUrl = "";
    if (targetWs) {
      const state = this.getEffectiveThemeState(targetWs);
      const isDark = this._resolveDarkForAppearanceMode(state.appearanceMode);
      const fallbackId = isDark ? "solid-pure-black" : "solid-pure-white";
      this.setWallpaper(fallbackId, { keepSource: true, targetWorkspaceId: targetWs });
      return;
    }
    this.customWallpaperData = "";
    this.customWallpaperName = "";
    this.withSuppressedPrefObserver(() => {
      this.spatial.setPrefString("mozaika.theme.wallpaperData", "");
      this.spatial.setPrefString("mozaika.theme.wallpaperName", "");
    });
    const fallbackId = this.isDark ? "solid-pure-black" : "solid-pure-white";
    this.setWallpaper(fallbackId, { keepSource: true });
  }

  setVariant(variantId, { targetWorkspaceId = null } = {}) {
    if (this._destroyed) return;
    if (["tonalSpot", "vibrant", "expressive", "neutral", "lighter"].includes(variantId)) {
      const targetWs = this._resolveMutationWorkspaceId(targetWorkspaceId);
      if (targetWs) {
        this.setWorkspaceThemeOverride(targetWs, { variant: variantId });
        return;
      }
      this.variant = variantId;
      this.withSuppressedPrefObserver(() => {
        this.spatial.setPrefString("mozaika.theme.variant", this.variant);
      });
      this.persistPrefsImmediately();
      this.syncFromPrefs();
      this.applyTheme();
    }
  }

  setSeedColor(hex, { origin = "mozaika", targetWorkspaceId = null } = {}) {
    if (this._destroyed) return;
    const targetWs = this._resolveMutationWorkspaceId(targetWorkspaceId);
    if (targetWs) {
      this.setWorkspaceThemeOverride(targetWs, {
        mode: "materialYou",
        source: "accent",
        seedHex: hex,
      });
      return;
    }
    this.mode = "materialYou";
    this.source = "accent";
    this.seedHex = hex;
    this.withSuppressedPrefObserver(() => {
      this.spatial.setPrefString("mozaika.theme.mode", this.mode);
      this.spatial.setPrefString("mozaika.theme.source", this.source);
      this.spatial.setPrefString("mozaika.theme.seedHex", this.seedHex);
      this.spatial.setPrefString("mozaika.theme.origin", origin);
    });
    this.persistPrefsImmediately();
    this.syncFromPrefs();
    this.applyTheme();
    this._notifyNewTabThemeUpdated(this.getActiveWorkspaceId());
  }

  setPreset(id) {
    const wp = this.WALLPAPERS.find((w) => w.id === id);
    if (wp) {
      this.setWallpaper(id);
      return;
    }
    const acc = this.ACCENTS.find((a) => a.id === id);
    if (acc) {
      this.setSeedColor(acc.seed);
    }
  }

  setCustomColors(accentHex, surfaceHex) {
    this.setSeedColor(accentHex);
  }

  async getInstalledFirefoxThemes() {
    try {
      const cu = this.getChromeUtils();
      if (cu && typeof cu.importESModule === "function") {
        const { AddonManager } = cu.importESModule("resource://gre/modules/AddonManager.sys.mjs");
        const addons = await AddonManager.getAddonsByTypes(["theme"]);
        return addons.map((t) => ({ id: t.id, name: t.name, isActive: t.isActive }));
      }
    } catch (_) {}
    return [];
  }

  async activateFirefoxTheme(themeId) {
    try {
      const cu = this.getChromeUtils();
      if (cu && typeof cu.importESModule === "function") {
        const { AddonManager } = cu.importESModule("resource://gre/modules/AddonManager.sys.mjs");
        const addon = await AddonManager.getAddonByID(themeId);
        if (addon) {
          await addon.enable();
          this.setThemeMode("firefox");
        }
      }
    } catch (_) {}
  }
}
