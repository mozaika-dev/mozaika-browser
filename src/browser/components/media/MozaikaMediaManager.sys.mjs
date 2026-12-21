/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * MozaikaMediaManager.sys.mjs
 *
 * Shared privileged media aggregation and control engine for Mozaika Browser.
 * Collects live playback state, MediaSession metadata, cached artwork data URIs,
 * position/seek state, and supported actions across all browser windows & tabs
 * via `browser.browsingContext.mediaController`.
 *
 * Consumed by:
 *  - `MozaikaNewTabParent.sys.mjs` (`builtin:media` home widget)
 *  - `MozaikaMediaTaskbar.sys.mjs` (Windows taskbar thumbnail toolbar controls)
 */

const CONTROLLER_EVENTS = Object.freeze([
  "activated",
  "deactivated",
  "audiblechange",
  "metadatachange",
  "playbackstatechange",
  "positionstatechange",
  "supportedkeyschange",
]);

const DEFAULT_SEEK_STEP = 10;
const MAX_SEEK_STEP = 300;
const MAX_ARTWORK_CACHE = 64;
const NEGATIVE_ARTWORK_TTL_MS = 60_000;
const MAX_DATA_URI_CHARS = 512 * 1024;
const BASE_BROADCAST_DEBOUNCE_MS = 32;
export const SIDEBAR_MEDIA_REVEAL_DELAY_MS = 500;
export const PREF_SIDEBAR_MEDIA_COMPACT = "mozaika.media.sidebarCompact";
const SIDEBAR_MEDIA_CARD_ID = "mozaika-sidebar-media-card";
const TOOLBAR_MEDIA_BTN_ID = "mozaika-media-toolbar-btn";
const TOOLBAR_MEDIA_PANEL_ID = "mozaika-toolbar-media-panel";
const TOOLBAR_VOLUME_BTN_ID = "mozaika-volume-mixer-toolbar-btn";
const VOLUME_MIXER_PANEL_ID = "mozaika-volume-mixer-panel";
const RAIL_MEDIA_POPOVER_ID = "mozaika-rail-media-popover";
const SIDEBAR_PROGRESS_TICK_MS = 250;
const HTML_NS = "http://www.w3.org/1999/xhtml";
const SVG_NS = "http://www.w3.org/2000/svg";
const XUL_NS = "http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul";

const TOOLBAR_MEDIA_ICON_URI =
  "resource://mozaika/src/browser/themes/shared/icons/media-player.svg";
const TOOLBAR_VOLUME_ICON_URI =
  "resource://mozaika/src/browser/themes/shared/icons/volume-mixer.svg";

const SIDEBAR_MEDIA_SVG_PATHS = Object.freeze({
  play: "M8 5.14v14l11-7-11-7z",
  pause: "M7 5h4v14H7V5zm6 0h4v14h-4V5z",
  prev: "M6 6h2v12H6V6zm3.5 6l8.5 6V6l-8.5 6z",
  next: "M16 6h2v12h-2V6zM6 18l8.5-6L6 6v12z",
  muteOn:
    "M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.8 8.8 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z",
  muteOff:
    "M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z",
  pip: "M19 7h-8v6h8V7zm2-4H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H3V5h18v14z",
  focusTab:
    "M14 3h7v7h-2V6.41l-9.29 9.3-1.42-1.42L17.59 5H14V3zM5 5h6v2H7v10h10v-4h2v6H5V5z",
  music:
    "M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z",
  mixer:
    "M4 4h2v5H4V4zm0 9h2v7H4v-7zm-1.5-4h5v3h-5V9zM11 4h2v9h-2V4zm0 13h2v3h-2v-3zm-1.5-4h5v3h-5v-3zM18 4h2v3h-2V4zm0 7h2v9h-2v-9zm-1.5-4h5v3h-5V7z",
  reset:
    "M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z",
});

function clampVolumeRatio(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.max(0, Math.min(1, n));
}

const gArtworkCache = new Map();
const gPendingArtworkFetches = new Set();

function setArtworkCacheEntry(key, value) {
  if (gArtworkCache.has(key)) {
    gArtworkCache.delete(key);
  }
  while (gArtworkCache.size >= MAX_ARTWORK_CACHE) {
    const oldestKey = gArtworkCache.keys().next().value;
    if (oldestKey === undefined) break;
    gArtworkCache.delete(oldestKey);
  }
  gArtworkCache.set(key, value);
}

function getCachedArtworkValue(key) {
  const entry = gArtworkCache.get(key);
  if (!entry) return { hit: false, value: "" };
  if (entry.negative && Date.now() > entry.expiresAt) {
    gArtworkCache.delete(key);
    return { hit: false, value: "" };
  }
  return { hit: true, value: entry.value || "" };
}

function bytesToBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  if (typeof btoa === "function") {
    return btoa(binary);
  }
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  return "";
}

function getServices(testDeps) {
  if (testDeps?.Services) return testDeps.Services;
  return typeof Services !== "undefined" ? Services : null;
}

function extractDomainLabel(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "about:" || parsed.protocol === "moz-extension:") {
      return parsed.protocol.replace(/:$/, "");
    }
    return (parsed.hostname || "").replace(/^www\./i, "");
  } catch (_) {
    return "";
  }
}

function isTabLoaded(tab) {
  if (!tab || tab.closing || tab._mozaikaIsMirrorTab) return false;
  const browser = tab.linkedBrowser;
  if (!browser) return false;
  if (tab.linkedPanel === null) return false;
  if (browser.isConnected === false) return false;
  if (browser.__SS_lazyData) return false;
  if (browser.getAttribute?.("pending") === "true" || browser.hasAttribute?.("pending")) {
    return false;
  }
  if (
    tab.hasAttribute?.("discarded") ||
    tab.getAttribute?.("discarded") === "true" ||
    tab.hasAttribute?.("pending") ||
    tab.getAttribute?.("pending") === "true"
  ) {
    return false;
  }
  return true;
}

export function pickBestArtworkUrl(artworkList) {
  if (!Array.isArray(artworkList) || !artworkList.length) return "";
  let bestUrl = "";
  let bestScore = -1;

  for (const item of artworkList) {
    const src = typeof item?.src === "string" ? item.src.trim() : "";
    if (!src) continue;
    let score = 100;
    const sizesStr = typeof item?.sizes === "string" ? item.sizes.trim() : "";
    const match = sizesStr.match(/(\d+)\s*x\s*(\d+)/i);
    if (match) {
      const width = Number(match[1]) || 0;
      const height = Number(match[2]) || 0;
      const dim = Math.max(width, height);
      if (dim > 0) {
        // Prefer sharp medium-large square artwork around 128..512px without downloading huge 1024px+ assets
        score = dim <= 512 ? dim : Math.max(96, 512 - (dim - 512) * 0.65);
        if (width === height) score += 24;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestUrl = src;
    }
  }
  return bestUrl;
}

function normalizeArtworkUrlSync(rawUrl, scheduleRefreshFn, testDeps) {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("data:image/")) {
    return trimmed.length <= MAX_DATA_URI_CHARS ? trimmed : "";
  }
  if (trimmed.startsWith("chrome://") || trimmed.startsWith("resource://")) {
    return trimmed;
  }
  const cached = getCachedArtworkValue(trimmed);
  if (cached.hit) {
    return cached.value;
  }

  // Trigger asynchronous privileged fetch so about:newtab receives a CSP-safe data: URI
  if (
    !gPendingArtworkFetches.has(trimmed) &&
    (trimmed.startsWith("https://") ||
      trimmed.startsWith("http://") ||
      trimmed.startsWith("blob:") ||
      trimmed.startsWith("page-icon:"))
  ) {
    gPendingArtworkFetches.add(trimmed);
    resolveArtworkToDataUri(trimmed, testDeps)
      .then((resolved) => {
        if (resolved && typeof scheduleRefreshFn === "function") {
          scheduleRefreshFn();
        }
      })
      .finally(() => {
        gPendingArtworkFetches.delete(trimmed);
      });
  }
  return "";
}

async function resolveArtworkToDataUri(rawUrl, testDeps) {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("data:image/")) {
    return trimmed.length <= MAX_DATA_URI_CHARS ? trimmed : "";
  }
  const cached = getCachedArtworkValue(trimmed);
  if (cached.hit) {
    return cached.value;
  }

  const fetchImpl = testDeps?.fetch || (typeof fetch === "function" ? fetch : null);
  if (!fetchImpl) return "";

  try {
    const res = await fetchImpl(trimmed);
    if (!res?.ok) {
      setArtworkCacheEntry(trimmed, {
        value: "",
        negative: true,
        expiresAt: Date.now() + NEGATIVE_ARTWORK_TTL_MS,
      });
      return "";
    }
    const contentType = String(res.headers?.get?.("content-type") || "image/png")
      .split(";")[0]
      .trim()
      .toLowerCase();
    if (contentType && !contentType.startsWith("image/") && contentType !== "application/octet-stream") {
      setArtworkCacheEntry(trimmed, {
        value: "",
        negative: true,
        expiresAt: Date.now() + NEGATIVE_ARTWORK_TTL_MS,
      });
      return "";
    }
    const buf = new Uint8Array(await res.arrayBuffer());
    if (!buf.byteLength || buf.byteLength > 384 * 1024) {
      setArtworkCacheEntry(trimmed, {
        value: "",
        negative: true,
        expiresAt: Date.now() + NEGATIVE_ARTWORK_TTL_MS,
      });
      return "";
    }
    const mime = contentType.startsWith("image/") ? contentType : "image/png";
    const dataUri = `data:${mime};base64,${bytesToBase64(buf)}`;
    if (dataUri.length > MAX_DATA_URI_CHARS) {
      setArtworkCacheEntry(trimmed, {
        value: "",
        negative: true,
        expiresAt: Date.now() + NEGATIVE_ARTWORK_TTL_MS,
      });
      return "";
    }
    setArtworkCacheEntry(trimmed, { value: dataUri, negative: false, expiresAt: 0 });
    return dataUri;
  } catch (_) {
    return "";
  }
}

function getSupportedKeys(ctrl) {
  try {
    const keys = ctrl?.supportedKeys;
    if (!keys) return [];
    return Array.from(keys, (k) => String(k));
  } catch (_) {
    return [];
  }
}

function clampPosition(pos, duration) {
  const numeric = Number(pos);
  if (!Number.isFinite(numeric) || numeric < 0) return 0;
  if (Number.isFinite(duration) && duration > 0) {
    return Math.min(duration, Math.max(0, numeric));
  }
  return numeric;
}

export function computeLivePosition(positionState, isPlaying, nowMs = Date.now()) {
  const duration = Number(positionState?.duration) || 0;
  const rawPos = Number(positionState?.position) || 0;
  const rate = isPlaying ? Math.max(0.1, Number(positionState?.playbackRate) || 1) : 0;
  const updatedAt = Number(positionState?.updatedAt) || nowMs;
  if (!isPlaying || rate <= 0) {
    return clampPosition(rawPos, duration);
  }
  const elapsedSec = Math.max(0, (nowMs - updatedAt) / 1000);
  return clampPosition(rawPos + elapsedSec * rate, duration);
}

function formatPlaybackState(ctrl) {
  const raw = String(ctrl?.playbackState || "").toLowerCase();
  if (raw === "playing" || ctrl?.isPlaying) return "playing";
  if (raw === "paused") return "paused";
  return ctrl?.isActive ? "paused" : "none";
}

function isControllerControllable(ctrl) {
  if (!ctrl) return false;
  if (ctrl.isPlaying || ctrl.isActive || ctrl.isAnyMediaBeingControlled) {
    return true;
  }
  const state = String(ctrl.playbackState || "").toLowerCase();
  return state === "playing" || state === "paused";
}

function formatMediaTimestamp(rawSeconds) {
  const sec = Math.max(0, Math.floor(Number(rawSeconds) || 0));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  const ss = String(rem).padStart(2, "0");
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${ss}`;
  }
  return `${mins}:${ss}`;
}

function getTimerFns(win, testDeps) {
  const setTimeoutFn =
    testDeps?.setTimeout || win?.setTimeout?.bind(win) || globalThis.setTimeout;
  const clearTimeoutFn =
    testDeps?.clearTimeout || win?.clearTimeout?.bind(win) || globalThis.clearTimeout;
  const setIntervalFn =
    testDeps?.setInterval || win?.setInterval?.bind(win) || globalThis.setInterval;
  const clearIntervalFn =
    testDeps?.clearInterval || win?.clearInterval?.bind(win) || globalThis.clearInterval;
  return {
    setTimeout: setTimeoutFn,
    clearTimeout: clearTimeoutFn,
    setInterval: setIntervalFn,
    clearInterval: clearIntervalFn,
  };
}

function createHtmlEl(doc, tag, props = {}, children = []) {
  const el =
    typeof doc.createElementNS === "function"
      ? doc.createElementNS(HTML_NS, tag)
      : doc.createElement?.(tag);
  if (!el) return null;
  for (const [k, v] of Object.entries(props)) {
    if (k === "id") {
      el.id = String(v);
      el.setAttribute?.("id", String(v));
    } else if (k === "className") {
      el.className = v;
    } else if (k === "textContent") {
      el.textContent = v;
    } else if (k === "hidden") {
      el.hidden = Boolean(v);
    } else if (k.startsWith("data-")) {
      el.setAttribute?.(k, String(v));
    } else if (k === "value") {
      el.value = String(v);
      el.setAttribute?.("value", String(v));
    } else {
      el.setAttribute?.(k, String(v));
    }
  }
  for (const child of children) {
    if (child) el.appendChild?.(child);
  }
  return el;
}

function createXulEl(doc, tag, attrs = {}, children = []) {
  const el =
    typeof doc.createXULElement === "function"
      ? doc.createXULElement(tag)
      : typeof doc.createElementNS === "function"
        ? doc.createElementNS(XUL_NS, tag)
        : doc.createElement?.(tag);
  if (!el) return null;
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "id") {
      el.id = String(v);
      el.setAttribute?.("id", String(v));
    } else if (k === "className") {
      el.className = String(v);
    } else {
      el.setAttribute?.(k, v === true ? "true" : String(v));
    }
  }
  for (const child of children) {
    if (child) el.appendChild?.(child);
  }
  return el;
}

function getCustomizableUI(win, testDeps) {
  if (testDeps?.CustomizableUI) return testDeps.CustomizableUI;
  if (win?.CustomizableUI) return win.CustomizableUI;
  if (typeof globalThis.CustomizableUI !== "undefined") return globalThis.CustomizableUI;
  try {
    if (typeof ChromeUtils !== "undefined" && typeof ChromeUtils.importESModule === "function") {
      return (
        ChromeUtils.importESModule("resource:///modules/CustomizableUI.sys.mjs")?.CustomizableUI ||
        null
      );
    }
  } catch (_) {}
  return null;
}

function createMediaSvg(doc, iconKey, className = "mozaika-smc-svg") {
  const svg =
    typeof doc.createElementNS === "function"
      ? doc.createElementNS(SVG_NS, "svg")
      : doc.createElement?.("svg");
  if (!svg) return { svg: null, path: null };
  svg.setAttribute?.("viewBox", "0 0 24 24");
  svg.setAttribute?.("aria-hidden", "true");
  svg.setAttribute?.("class", className);
  const path =
    typeof doc.createElementNS === "function"
      ? doc.createElementNS(SVG_NS, "path")
      : doc.createElement?.("path");
  if (path) {
    path.setAttribute?.("fill", "currentColor");
    path.setAttribute?.("d", SIDEBAR_MEDIA_SVG_PATHS[iconKey] || SIDEBAR_MEDIA_SVG_PATHS.music);
    svg.appendChild?.(path);
  }
  return { svg, path };
}

function getPictureInPictureModule(testDeps) {
  if (testDeps?.PictureInPicture) return testDeps.PictureInPicture;
  try {
    if (typeof ChromeUtils !== "undefined" && typeof ChromeUtils.importESModule === "function") {
      return (
        ChromeUtils.importESModule("resource://gre/modules/PictureInPicture.sys.mjs")
          ?.PictureInPicture || null
      );
    }
  } catch (_) {}
  return null;
}

function isBrowserInPip(tab, pipMod) {
  const browser = tab?.linkedBrowser;
  if (tab?.hasAttribute?.("pictureinpicture")) return true;
  if (!browser || !pipMod) return false;
  try {
    if (typeof pipMod.isOriginatingBrowser === "function" && pipMod.isOriginatingBrowser(browser)) {
      return true;
    }
    if (pipMod.browserWeakMap?.get?.(browser)) return true;
  } catch (_) {}
  return false;
}

function getEligiblePipCountForBrowser(browser, pipMod) {
  if (!browser || !pipMod || typeof pipMod.getEligiblePipVideoCount !== "function") {
    return 0;
  }
  try {
    return Number(pipMod.getEligiblePipVideoCount(browser)?.totalPipCount) || 0;
  } catch (_) {
    return 0;
  }
}

function togglePictureInPictureForTab(win, tab, pipMod, srv) {
  const browser = tab?.linkedBrowser;
  if (!browser) return false;
  const active = isBrowserInPip(tab, pipMod);

  if (active) {
    let closed = false;
    try {
      const en = srv?.wm?.getEnumerator?.("Toolkit:PictureInPicture");
      if (en) {
        while (en.hasMoreElements()) {
          const pipWin = en.getNext();
          if (pipWin && !pipWin.closed && pipMod?.weakWinToBrowser?.get?.(pipWin) === browser) {
            if (typeof pipMod?.closePipWindow === "function") {
              pipMod.closePipWindow(pipWin);
            } else {
              pipWin.close?.();
            }
            closed = true;
          }
        }
      }
    } catch (_) {}
    if (closed) return true;
  }

  // Open (or toggle) via Firefox's PictureInPictureToggle / PictureInPictureLauncher actors
  if (pipMod && typeof pipMod.windowGlobalPipCountGenerator === "function") {
    try {
      for (const { windowGlobal, pipCount } of pipMod.windowGlobalPipCountGenerator(browser)) {
        if (windowGlobal && pipCount > 0) {
          const actor = windowGlobal.getActor?.("PictureInPictureToggle");
          if (actor && typeof actor.sendAsyncMessage === "function") {
            actor.sendAsyncMessage("PictureInPicture:UrlbarToggle", {});
            return true;
          }
        }
      }
    } catch (_) {}
  }

  // Fallback across browsingContexts via PictureInPictureLauncher KeyToggle
  try {
    const queue = browser.browsingContext ? [browser.browsingContext] : [];
    while (queue.length) {
      const bc = queue.shift();
      const wg = bc?.currentWindowGlobal;
      const actor = wg?.getActor?.("PictureInPictureLauncher");
      if (actor && typeof actor.sendAsyncMessage === "function") {
        actor.sendAsyncMessage("PictureInPicture:KeyToggle");
        return true;
      }
      if (Array.isArray(bc?.children)) {
        queue.push(...bc.children);
      }
    }
  } catch (_) {}

  return false;
}

function collectBrowserWindows(srv) {
  const out = [];
  try {
    const en = srv?.wm?.getEnumerator?.("navigator:browser");
    if (!en) return out;
    while (en.hasMoreElements()) {
      const win = en.getNext();
      if (win && !win.closed && win.gBrowser) {
        out.push(win);
      }
    }
  } catch (_) {}
  return out;
}

export const MozaikaMediaManager = {
  _initialized: false,
  _destroyed: false,
  _testDeps: null,
  _subscribers: new Set(),
  _observedWindows: new WeakSet(),
  _windowCleanupMap: new Map(),
  _observedControllers: new WeakSet(),
  _controllerCleanups: new Set(),
  _controllerRecords: new WeakMap(),
  _positionStates: new WeakMap(),
  _fallbackTabIds: new WeakMap(),
  _sourceLookup: new Map(),
  _sidebarCardStates: new WeakMap(),
  _toolbarPanelStates: new WeakMap(),
  _railMediaPopoverStates: new WeakMap(),
  _volumeMixerPanelStates: new WeakMap(),
  _tabVolumes: new Map(),
  _lastNonZeroVolumes: new Map(),
  _trackedWindows: new Set(),
  _cuiWidgetRegistered: false,
  _volumeCuiWidgetRegistered: false,
  _selectedSourceId: null,
  _lastActiveId: null,
  _lastSnapshotKey: "",
  _lastSnapshot: null,
  _refreshTimer: null,
  _nextSeqId: 1,
  _obsRegistered: false,
  _prefObsRegistered: false,

  _isSidebarCompactMode() {
    const srv = getServices(this._testDeps);
    try {
      if (srv?.prefs && typeof srv.prefs.getBoolPref === "function") {
        return Boolean(srv.prefs.getBoolPref(PREF_SIDEBAR_MEDIA_COMPACT, true));
      }
    } catch (_) {}
    return true;
  },

  _syncSidebarCompactMode() {
    const compactAttr = this._isSidebarCompactMode() ? "true" : "false";
    for (const win of this._trackedWindows) {
      const cardState = this._sidebarCardStates.get(win);
      cardState?.cardEl?.setAttribute?.("data-compact-mode", compactAttr);
    }
  },

  init() {
    if (this._initialized && !this._destroyed) return this;
    this._initialized = true;
    this._destroyed = false;

    const srv = getServices(this._testDeps);
    if (srv?.obs && !this._obsRegistered) {
      for (const topic of [
        "domwindowopened",
        "domwindowclosed",
        "browser-delayed-startup-finished",
        "audio-playback",
      ]) {
        try {
          srv.obs.addObserver(this, topic);
        } catch (_) {}
      }
      this._obsRegistered = true;
    }
    if (srv?.prefs && !this._prefObsRegistered && typeof srv.prefs.addObserver === "function") {
      try {
        srv.prefs.addObserver("mozaika.media.", this);
        this._prefObsRegistered = true;
      } catch (_) {}
    }

    for (const win of collectBrowserWindows(srv)) {
      this.attachToWindow(win);
    }

    this.refreshNow({ forceBroadcast: false });
    return this;
  },

  destroy() {
    this._destroyed = true;
    this._initialized = false;
    const srv = getServices(this._testDeps);
    if (this._refreshTimer) {
      try {
        (srv?.tm || globalThis)?.clearTimeout?.(this._refreshTimer);
      } catch (_) {}
      this._refreshTimer = null;
    }
    if (srv?.obs && this._obsRegistered) {
      for (const topic of [
        "domwindowopened",
        "domwindowclosed",
        "browser-delayed-startup-finished",
        "audio-playback",
      ]) {
        try {
          srv.obs.removeObserver(this, topic);
        } catch (_) {}
      }
      this._obsRegistered = false;
    }
    if (srv?.prefs && this._prefObsRegistered && typeof srv.prefs.removeObserver === "function") {
      try {
        srv.prefs.removeObserver("mozaika.media.", this);
      } catch (_) {}
      this._prefObsRegistered = false;
    }
    this._destroyAllSidebarCards();
    this._destroyAllToolbarPanels();
    for (const cleanup of this._windowCleanupMap.values()) {
      try {
        cleanup();
      } catch (_) {}
    }
    this._windowCleanupMap.clear();
    this._trackedWindows.clear();
    for (const cleanupCtrl of this._controllerCleanups) {
      try {
        cleanupCtrl();
      } catch (_) {}
    }
    this._controllerCleanups.clear();
    this._observedWindows = new WeakSet();
    this._observedControllers = new WeakSet();
    this._sidebarCardStates = new WeakMap();
    this._sourceLookup.clear();
    this._tabVolumes.clear();
    this._lastNonZeroVolumes.clear();
    this._syncSharedTabVolumes();
    this._subscribers.clear();
    this._lastSnapshot = null;
    this._lastSnapshotKey = "";
  },

  subscribe(listener) {
    if (typeof listener !== "function") return () => {};
    this.init();
    this._subscribers.add(listener);
    return () => {
      this._subscribers.delete(listener);
    };
  },

  observe(subject, topic) {
    if (this._destroyed) return;
    const ci = this._testDeps?.Ci || (typeof Ci !== "undefined" ? Ci : null);
    if (topic === "domwindowopened" || topic === "browser-delayed-startup-finished") {
      try {
        const win = ci?.nsIDOMWindow ? subject?.QueryInterface?.(ci.nsIDOMWindow) || subject : subject;
        if (win?.addEventListener) {
          const tryAttach = () => {
            if (!this._destroyed && win.gBrowser?.tabContainer) {
              this.attachToWindow(win);
              this.scheduleRefresh();
              return true;
            }
            return false;
          };
          if (!tryAttach() && topic === "domwindowopened") {
            const onReady = () => {
              win.removeEventListener("load", onReady);
              tryAttach();
            };
            win.addEventListener("load", onReady, { once: true });
          }
        }
      } catch (_) {}
      return;
    }
    if (topic === "domwindowclosed") {
      try {
        const win = ci?.nsIDOMWindow ? subject?.QueryInterface?.(ci.nsIDOMWindow) || subject : subject;
        const cleanup = this._windowCleanupMap.get(win);
        if (cleanup) {
          cleanup();
          this._windowCleanupMap.delete(win);
        }
      } catch (_) {}
      this.scheduleRefresh();
      return;
    }
    if (topic === "audio-playback") {
      this.scheduleRefresh();
      return;
    }
    if (topic === "nsPref:changed") {
      this._syncSidebarCompactMode();
    }
  },

  attachToWindow(win) {
    if (!win || !win.gBrowser || this._observedWindows.has(win)) return;
    this._observedWindows.add(win);
    this._trackedWindows.add(win);

    const onWindowActivity = (event) => {
      if (this._destroyed) return;
      if (event?.type === "TabClose" && event.target) {
        const key = this._getTabVolumeKey(event.target);
        if (key) {
          this._tabVolumes.delete(key);
          this._lastNonZeroVolumes.delete(key);
          this._syncSharedTabVolumes();
        }
      }
      if (event?.type === "TabSelect") {
        this.refreshNow({ forceBroadcast: true });
        return;
      }
      this.scheduleRefresh();
    };
    const onUnload = () => {
      const cleanup = this._windowCleanupMap.get(win);
      if (cleanup) {
        cleanup();
        this._windowCleanupMap.delete(win);
      }
      if (!this._destroyed) {
        this.scheduleRefresh();
      }
    };

    const tabContainer = win.gBrowser.tabContainer;
    const tabEvents = [
      "TabOpen",
      "TabClose",
      "TabSelect",
      "TabAttrModified",
      "TabBrowserDiscarded",
      "TabBrowserInserted",
    ];
    const winEvents = ["DOMAudioPlaybackStarted", "DOMAudioPlaybackStopped", "activate"];

    for (const ev of tabEvents) {
      try {
        tabContainer?.addEventListener?.(ev, onWindowActivity);
      } catch (_) {}
    }
    for (const ev of winEvents) {
      try {
        win.addEventListener(ev, onWindowActivity, true);
      } catch (_) {}
    }
    try {
      win.addEventListener("unload", onUnload, { once: true });
    } catch (_) {}

    try {
      win.gMozaikaMedia = this;
    } catch (_) {}

    const cleanup = () => {
      this._destroySidebarCard(win);
      this._destroyToolbarPanel(win);
      this._destroyRailMediaPopover(win);
      try {
        if (win.gMozaikaMedia === this) delete win.gMozaikaMedia;
      } catch (_) {}
      this._trackedWindows.delete(win);
      for (const ev of tabEvents) {
        try {
          tabContainer?.removeEventListener?.(ev, onWindowActivity);
        } catch (_) {}
      }
      for (const ev of winEvents) {
        try {
          win.removeEventListener(ev, onWindowActivity, true);
        } catch (_) {}
      }
      try {
        win.removeEventListener("unload", onUnload);
      } catch (_) {}
      this._observedWindows.delete(win);
    };
    this._windowCleanupMap.set(win, cleanup);
    this._ensureSidebarCard(win);
    this._ensureToolbarMediaButton(win);
    this._ensureToolbarVolumeMixerButton(win);
  },

  _getTabVolumeKey(tab) {
    if (!tab) return "";
    const browserId = tab?.linkedBrowser?.browserId;
    if (browserId !== undefined && browserId !== null && String(browserId) !== "") {
      return `browser-${browserId}`;
    }
    return this._getTabStableId(null, tab, null);
  },

  _getSharedDataMap() {
    const mapObj = {};
    for (const win of this._trackedWindows) {
      const tabs = Array.from(win.gBrowser?.tabs || []);
      for (const tab of tabs) {
        const vol = this.getTabVolume(tab);
        if (vol >= 0.995) continue;
        const bId = tab?.linkedBrowser?.browserId;
        if (bId !== undefined && bId !== null) {
          mapObj[String(bId)] = vol;
        }
        const key = this._getTabVolumeKey(tab);
        if (key) {
          mapObj[key] = vol;
        }
      }
    }
    return mapObj;
  },

  _syncSharedTabVolumes() {
    const srv = getServices(this._testDeps);
    const shared = srv?.ppmm?.sharedData;
    if (!shared || typeof shared.set !== "function") return;
    try {
      shared.set("mozaika:tabVolumes", this._getSharedDataMap());
      if (typeof shared.flush === "function") {
        shared.flush();
      }
    } catch (_) {}
  },

  _broadcastVolumeToTab(tab, volumeRatio) {
    const ratio = clampVolumeRatio(volumeRatio);
    const browser = tab?.linkedBrowser;
    if (!browser) return;

    const visitBc = (bc) => {
      if (!bc) return;
      try {
        const wg = bc.currentWindowGlobal;
        const actor = wg?.getActor?.("MozaikaVolume");
        actor?.sendAsyncMessage?.("MozaikaVolume:Set", { volume: ratio });
      } catch (_) {}
      try {
        const cWin = bc.window || bc.currentWindowGlobal?.window;
        cWin?.__mozaikaVolumeController?.setMultiplier?.(ratio);
      } catch (_) {}
      let children = [];
      try {
        children =
          (typeof bc.getChildren === "function" ? bc.getChildren() : bc.children) || [];
      } catch (_) {
        children = [];
      }
      for (const child of children) {
        visitBc(child);
      }
    };

    if (browser.browsingContext) {
      visitBc(browser.browsingContext);
    }
    try {
      const directWin = browser.contentWindow;
      directWin?.__mozaikaVolumeController?.setMultiplier?.(ratio);
    } catch (_) {}
  },

  getTabVolume(tab) {
    const key = this._getTabVolumeKey(tab);
    if (!key) return 1;
    return this._tabVolumes.has(key) ? clampVolumeRatio(this._tabVolumes.get(key)) : 1;
  },

  _applyMuteStateToTab(tab, shouldMute) {
    if (!tab) return;
    const browser = tab.linkedBrowser;
    const ctrl = browser?.browsingContext?.mediaController || null;
    const isMuted = Boolean(ctrl?.isMuted || tab.muted || browser?.audioMuted);
    if (isMuted === Boolean(shouldMute)) return;

    if (typeof tab.toggleMuteAudio === "function") {
      const curBrowserMuted = Boolean(browser?.audioMuted);
      if (curBrowserMuted === isMuted) {
        tab.toggleMuteAudio();
        return;
      }
    }
    if (shouldMute) {
      ctrl?.mute?.();
      tab.setAttribute?.("muted", "true");
      if (tab && "muted" in tab && !tab.toggleMuteAudio) tab.muted = true;
    } else {
      ctrl?.unmute?.();
      tab.removeAttribute?.("muted");
      if (tab && "muted" in tab && !tab.toggleMuteAudio) tab.muted = false;
    }
  },

  setTabVolume(tab, volumeRatio, { syncMute = true, refresh = true } = {}) {
    if (!tab) return 1;
    const key = this._getTabVolumeKey(tab);
    const ratio = clampVolumeRatio(volumeRatio);
    if (key) {
      if (ratio >= 0.995) {
        this._tabVolumes.delete(key);
        this._lastNonZeroVolumes.set(key, 1);
      } else {
        this._tabVolumes.set(key, ratio);
        if (ratio > 0.005) {
          this._lastNonZeroVolumes.set(key, ratio);
        }
      }
    }
    if (syncMute) {
      if (ratio <= 0.005) {
        this._applyMuteStateToTab(tab, true);
      } else {
        this._applyMuteStateToTab(tab, false);
      }
    }
    this._syncSharedTabVolumes();
    this._broadcastVolumeToTab(tab, ratio);
    if (refresh) {
      this.refreshNow({ forceBroadcast: true });
    }
    return ratio;
  },

  toggleTabMute(tab, { refresh = true } = {}) {
    if (!tab) return false;
    const browser = tab.linkedBrowser;
    const ctrl = browser?.browsingContext?.mediaController || null;
    const wasMuted = Boolean(ctrl?.isMuted || tab.muted || browser?.audioMuted);
    this._applyMuteStateToTab(tab, !wasMuted);
    const key = this._getTabVolumeKey(tab);
    if (wasMuted && this.getTabVolume(tab) <= 0.005) {
      const restoreVol = Math.max(0.25, this._lastNonZeroVolumes.get(key) || 1);
      this.setTabVolume(tab, restoreVol, { syncMute: false, refresh: false });
    }
    if (refresh) {
      this.refreshNow({ forceBroadcast: true });
    }
    return !wasMuted;
  },

  resetTabVolume(tab, { refresh = true } = {}) {
    return this.setTabVolume(tab, 1, { syncMute: true, refresh });
  },

  resetAllTabVolumes(win = null) {
    const wins = win ? [win] : Array.from(this._trackedWindows);
    for (const w of wins) {
      const tabs = Array.from(w.gBrowser?.tabs || []);
      for (const tab of tabs) {
        if (!tab || tab.closing || tab._mozaikaIsMirrorTab) continue;
        this.setTabVolume(tab, 1, { syncMute: true, refresh: false });
      }
    }
    this.refreshNow({ forceBroadcast: true });
  },

  _getTabStableId(win, tab, ctrl) {
    const ctrlId = ctrl?.id !== undefined && ctrl?.id !== null ? String(ctrl.id) : "";
    const browserId = tab?.linkedBrowser?.browserId;
    if (browserId !== undefined && browserId !== null) {
      return `browser-${browserId}`;
    }
    if (ctrlId && ctrlId !== "0") {
      return `mc-${ctrlId}`;
    }
    if (!this._fallbackTabIds.has(tab)) {
      this._fallbackTabIds.set(tab, `tab-${this._nextSeqId++}`);
    }
    return this._fallbackTabIds.get(tab);
  },

  _attachController(ctrl) {
    if (!ctrl || typeof ctrl.addEventListener !== "function") return;
    if (this._observedControllers.has(ctrl)) return;
    this._observedControllers.add(ctrl);

    const record = this._controllerRecords.get(ctrl) || {
      activatedAt: Date.now(),
      lastState: formatPlaybackState(ctrl),
    };
    this._controllerRecords.set(ctrl, record);

    const onEvent = (event) => {
      if (this._destroyed) return;
      const now = Date.now();
      const rec = this._controllerRecords.get(ctrl) || { activatedAt: now, lastState: "none" };
      const type = String(event?.type || "");

      if (type === "positionstatechange") {
        const prev = this._positionStates.get(ctrl);
        const pos = Number(event?.position) || 0;
        const duration = Number(event?.duration) || 0;
        const rate = Number(event?.playbackRate) || 1;
        this._positionStates.set(ctrl, {
          position: clampPosition(pos, duration),
          duration: duration > 0 ? duration : 0,
          playbackRate: rate > 0 ? rate : 1,
          updatedAt: now,
          rev: (prev?.rev || 0) + 1,
        });
      } else if (type === "playbackstatechange" || type === "activated" || type === "deactivated") {
        const nextState = formatPlaybackState(ctrl);
        const existingPos = this._positionStates.get(ctrl);
        if (existingPos) {
          const prevWasPlaying = rec.lastState === "playing";
          const capturedPos = prevWasPlaying
            ? computeLivePosition(existingPos, true, now)
            : existingPos.position;
          this._positionStates.set(ctrl, {
            ...existingPos,
            position: capturedPos,
            updatedAt: now,
            rev: (existingPos.rev || 0) + 1,
          });
        }
        if (nextState === "playing" || type === "activated") {
          rec.activatedAt = now;
        }
        rec.lastState = nextState;
        this._controllerRecords.set(ctrl, rec);
      }

      this.scheduleRefresh();
    };

    for (const ev of CONTROLLER_EVENTS) {
      try {
        ctrl.addEventListener(ev, onEvent);
      } catch (_) {}
    }
    if (typeof ctrl.removeEventListener === "function") {
      const weakCtrl = typeof WeakRef === "function" ? new WeakRef(ctrl) : null;
      this._controllerCleanups.add(() => {
        const target = weakCtrl ? weakCtrl.deref() : ctrl;
        if (!target) return;
        for (const ev of CONTROLLER_EVENTS) {
          try {
            target.removeEventListener(ev, onEvent);
          } catch (_) {}
        }
      });
    }
  },

  scheduleRefresh(delayMs = BASE_BROADCAST_DEBOUNCE_MS) {
    if (this._destroyed) return;
    const setTimer = typeof setTimeout === "function" ? setTimeout : null;
    if (!setTimer) {
      this.refreshNow();
      return;
    }
    if (this._refreshTimer) return;
    this._refreshTimer = setTimer(() => {
      this._refreshTimer = null;
      if (!this._destroyed) {
        this.refreshNow();
      }
    }, Math.max(0, Number(delayMs) || 0));
  },

  _buildSourceRecord(win, tab, ctrl, activeWin, activeTab) {
    this._attachController(ctrl);
    const id = this._getTabStableId(win, tab, ctrl);
    const browser = tab?.linkedBrowser;
    const tabTitle = String(tab?.label || browser?.contentTitle || "").trim();
    const uriSpec = String(browser?.currentURI?.spec || "").trim();
    const originHost = extractDomainLabel(uriSpec);

    let meta = null;
    try {
      meta = ctrl.getMetadata?.() || null;
    } catch (_) {
      meta = null;
    }

    const playbackState = formatPlaybackState(ctrl);
    const isPlaying = playbackState === "playing";
    const isMuted = Boolean(ctrl.isMuted || tab?.muted || browser?.audioMuted);
    const isSelectedTab = Boolean(win === activeWin && tab === activeTab);
    const supportedKeys = getSupportedKeys(ctrl);
    const pipMod = getPictureInPictureModule(this._testDeps);
    const isPipActive = isBrowserInPip(tab, pipMod);
    const eligiblePipCount = getEligiblePipCountForBrowser(browser, pipMod);
    const canPip = Boolean(
      isPipActive || eligiblePipCount > 0 || browser?.browsingContext?.currentWindowGlobal
    );

    const rawTitle = String(meta?.title || "").trim();
    const rawArtist = String(meta?.artist || "").trim();
    const rawAlbum = String(meta?.album || "").trim();
    const title = rawTitle || tabTitle || originHost || "Playing Media";
    const artist = rawArtist || originHost || "Browser Tab";

    const rawArtwork = pickBestArtworkUrl(meta?.artwork);
    const artworkDataUri = rawArtwork
      ? normalizeArtworkUrlSync(rawArtwork, () => this.scheduleRefresh(40), this._testDeps)
      : "";

    let rawFavicon = "";
    try {
      rawFavicon = String(tab?.image || win?.gBrowser?.getIcon?.(tab) || "").trim();
    } catch (_) {}
    const faviconDataUri = rawFavicon
      ? normalizeArtworkUrlSync(rawFavicon, () => this.scheduleRefresh(40), this._testDeps)
      : "";

    const rawPos = this._positionStates.get(ctrl) || null;
    const rec = this._controllerRecords.get(ctrl);
    const activatedAt = Number(rec?.activatedAt) || 0;
    const now = Date.now();
    const livePos = rawPos ? computeLivePosition(rawPos, isPlaying, now) : 0;

    return {
      sourceEntry: {
        id,
        title,
        artist,
        album: rawAlbum,
        originHost,
        tabTitle,
        coverArtDataUri: artworkDataUri || "",
        artworkDataUri: artworkDataUri || faviconDataUri || "",
        faviconDataUri,
        playbackState,
        isPlaying,
        isAudible: Boolean(ctrl.isAudible),
        isMuted,
        volume: this.getTabVolume(tab),
        isPipActive,
        canPip,
        isSelectedTab,
        supportedKeys,
        positionState: rawPos
          ? {
              position: livePos,
              duration: Number(rawPos.duration) || 0,
              playbackRate: isPlaying ? Math.max(0.1, Number(rawPos.playbackRate) || 1) : 0,
              updatedAt: now,
            }
          : null,
        _activatedAt: activatedAt,
        _posRev: Number(rawPos?.rev) || 0,
      },
      ref: { id, win, tab, ctrl },
    };
  },

  _pickPrimarySource(sources, activeTabSourceId = null) {
    if (!sources.length) return null;

    if (this._selectedSourceId) {
      const explicit = sources.find((s) => s.id === this._selectedSourceId);
      if (explicit) {
        const anotherActivelyPlaying = sources.some(
          (s) => s.id !== explicit.id && s.isPlaying
        );
        if (explicit.isPlaying || !anotherActivelyPlaying) {
          return explicit;
        }
      }
    }

    const sorted = [...sources].sort((a, b) => {
      if (a.isPlaying !== b.isPlaying) return a.isPlaying ? -1 : 1;
      if (a._activatedAt !== b._activatedAt) return b._activatedAt - a._activatedAt;
      if (a.isSelectedTab !== b.isSelectedTab) return a.isSelectedTab ? -1 : 1;
      if (activeTabSourceId && a.id !== b.id) {
        if (a.id === activeTabSourceId) return -1;
        if (b.id === activeTabSourceId) return 1;
      }
      return 0;
    });

    if (this._lastActiveId) {
      const top = sorted[0];
      const prev = sorted.find((s) => s.id === this._lastActiveId);
      if (prev && !top.isPlaying && prev.playbackState === top.playbackState) {
        return prev;
      }
    }

    return sorted[0] || null;
  },

  getStateSnapshot() {
    const srv = getServices(this._testDeps);
    const activeWin =
      srv?.wm?.getMostRecentWindow?.("navigator:browser") || null;
    const activeTab = activeWin?.gBrowser?.selectedTab || null;

    const windows = collectBrowserWindows(srv);
    const nextLookup = new Map();
    const collected = [];
    let activeTabSourceId = null;

    for (const win of windows) {
      this.attachToWindow(win);
      const tabs = Array.from(win.gBrowser?.tabs || []);
      for (const tab of tabs) {
        const ctrl = tab?.linkedBrowser?.browsingContext?.mediaController || null;
        if (!ctrl) continue;
        // Attach listeners proactively so subsequent media activation fires events
        this._attachController(ctrl);
        if (!isControllerControllable(ctrl)) continue;

        const { sourceEntry, ref } = this._buildSourceRecord(
          win,
          tab,
          ctrl,
          activeWin,
          activeTab
        );
        if (sourceEntry.isSelectedTab) {
          activeTabSourceId = sourceEntry.id;
        }
        nextLookup.set(sourceEntry.id, ref);
        collected.push(sourceEntry);
      }
    }

    this._sourceLookup = nextLookup;
    const primary = this._pickPrimarySource(collected, activeTabSourceId);
    if (primary) {
      this._lastActiveId = primary.id;
    } else if (!collected.length) {
      this._selectedSourceId = null;
      this._lastActiveId = null;
    }

    const stripInternal = (entry) => {
      if (!entry) return null;
      const { _activatedAt, _posRev, ...pub } = entry;
      return pub;
    };

    const sources = collected.map(stripInternal);
    const activeSource = stripInternal(primary);

    return {
      hasMedia: sources.length > 0,
      sourceCount: sources.length,
      activeSourceId: activeSource?.id || null,
      activeSource,
      sources,
      _posRevs: collected.map((c) => `${c.id}:${c._posRev || 0}`),
      timestamp: Date.now(),
    };
  },

  refreshNow({ forceBroadcast = true } = {}) {
    const rawSnapshot = this.getStateSnapshot();
    const { _posRevs, ...snapshot } = rawSnapshot;
    const sig = JSON.stringify({
      activeSourceId: snapshot.activeSourceId,
      posRevs: _posRevs,
      sources: snapshot.sources.map((s) => ({
        id: s.id,
        title: s.title,
        artist: s.artist,
        album: s.album,
        originHost: s.originHost,
        tabTitle: s.tabTitle,
        playbackState: s.playbackState,
        isPlaying: s.isPlaying,
        isAudible: s.isAudible,
        isMuted: s.isMuted,
        volume: Math.round((s.volume ?? 1) * 100),
        isPipActive: Boolean(s.isPipActive),
        isSelectedTab: s.isSelectedTab,
        artworkLen: s.artworkDataUri?.length || 0,
        keys: s.supportedKeys,
        duration: s.positionState?.duration || 0,
        rate: s.positionState?.playbackRate || 0,
      })),
    });

    const changed = sig !== this._lastSnapshotKey;
    this._lastSnapshotKey = sig;
    this._lastSnapshot = snapshot;
    this._syncAllSidebarCards(snapshot);

    if (changed && forceBroadcast) {
      for (const listener of Array.from(this._subscribers)) {
        try {
          listener(snapshot);
        } catch (err) {
          console.warn("[MozaikaMediaManager] Subscriber callback error:", err);
        }
      }
    }
    return snapshot;
  },

  executeCommand(command = {}) {
    this.init();
    if (!this._sourceLookup.size) {
      this.getStateSnapshot();
    }

    const action = String(command?.action || "").trim();
    if (!action) {
      return { ok: false, error: "Missing media action", state: this.getStateSnapshot() };
    }

    let targetId = command?.id || this._lastSnapshot?.activeSourceId || null;
    if (action === "selectSource") {
      if (command?.id && this._sourceLookup.has(command.id)) {
        this._selectedSourceId = command.id;
        for (const win of this._trackedWindows) {
          const cs = this._sidebarCardStates.get(win);
          if (cs) cs.selectedSourceId = command.id;
          const ps = this._toolbarPanelStates.get(win);
          if (ps) ps.selectedSourceId = command.id;
          const rp = this._railMediaPopoverStates.get(win);
          if (rp) rp.selectedSourceId = command.id;
        }
        const state = this.refreshNow({ forceBroadcast: true });
        return { ok: true, state };
      }
      return { ok: false, error: "Media source not found", state: this.getStateSnapshot() };
    }

    let ref = (targetId && this._sourceLookup.get(targetId)) || null;
    if (!ref && this._sourceLookup.size) {
      ref = this._sourceLookup.values().next().value || null;
    }
    if (!ref || !ref.ctrl) {
      return { ok: false, error: "No active media session", state: this.getStateSnapshot() };
    }

    const { ctrl, win, tab } = ref;
    const keys = new Set(getSupportedKeys(ctrl));
    const seekStep = Math.max(1, Math.min(60, Number(command?.seekStep) || DEFAULT_SEEK_STEP));
    const skipMode = String(command?.skipMode || "auto");
    const playing = Boolean(ctrl.isPlaying || formatPlaybackState(ctrl) === "playing");
    const now = Date.now();

    try {
      switch (action) {
        case "playPause":
        case "toggle": {
          if (playing) {
            ctrl.pause?.("user");
          } else {
            ctrl.play?.();
          }
          break;
        }
        case "play": {
          ctrl.play?.();
          break;
        }
        case "pause": {
          ctrl.pause?.("user");
          break;
        }
        case "stop": {
          ctrl.stop?.();
          break;
        }
        case "prev":
        case "previous": {
          const preferTrack =
            skipMode === "track-only" || (skipMode !== "seek" && keys.has("previoustrack"));
          if (preferTrack && typeof ctrl.prevTrack === "function") {
            ctrl.prevTrack();
          } else if (typeof ctrl.seekBackward === "function") {
            ctrl.seekBackward(seekStep);
          } else if (typeof ctrl.prevTrack === "function") {
            ctrl.prevTrack();
          }
          break;
        }
        case "next": {
          const preferTrack =
            skipMode === "track-only" || (skipMode !== "seek" && keys.has("nexttrack"));
          if (preferTrack && typeof ctrl.nextTrack === "function") {
            ctrl.nextTrack();
          } else if (typeof ctrl.seekForward === "function") {
            ctrl.seekForward(seekStep);
          } else if (typeof ctrl.nextTrack === "function") {
            ctrl.nextTrack();
          }
          break;
        }
        case "seekBackward": {
          const offset = Math.max(1, Math.min(MAX_SEEK_STEP, Number(command?.offset) || seekStep));
          ctrl.seekBackward?.(offset);
          const pos = this._positionStates.get(ctrl);
          if (pos) {
            const nextPos = clampPosition(
              computeLivePosition(pos, playing, now) - offset,
              pos.duration
            );
            this._positionStates.set(ctrl, {
              ...pos,
              position: nextPos,
              updatedAt: now,
              rev: (pos.rev || 0) + 1,
            });
          }
          break;
        }
        case "seekForward": {
          const offset = Math.max(1, Math.min(MAX_SEEK_STEP, Number(command?.offset) || seekStep));
          ctrl.seekForward?.(offset);
          const pos = this._positionStates.get(ctrl);
          if (pos) {
            const nextPos = clampPosition(
              computeLivePosition(pos, playing, now) + offset,
              pos.duration
            );
            this._positionStates.set(ctrl, {
              ...pos,
              position: nextPos,
              updatedAt: now,
              rev: (pos.rev || 0) + 1,
            });
          }
          break;
        }
        case "seekTo": {
          const pos = this._positionStates.get(ctrl);
          const duration = Number(pos?.duration) || 0;
          const targetSec = clampPosition(Number(command?.position) || 0, duration);
          ctrl.seekTo?.(targetSec, Boolean(command?.fastSeek));
          if (pos) {
            this._positionStates.set(ctrl, {
              ...pos,
              position: targetSec,
              updatedAt: now,
              rev: (pos.rev || 0) + 1,
            });
          }
          break;
        }
        case "toggleMute": {
          this.toggleTabMute(tab, { refresh: false });
          break;
        }
        case "setVolume": {
          this.setTabVolume(tab, Number(command?.volume), { syncMute: true, refresh: false });
          break;
        }
        case "resetVolume": {
          this.resetTabVolume(tab, { refresh: false });
          break;
        }
        case "togglePip": {
          const srv = getServices(this._testDeps);
          const pipMod = getPictureInPictureModule(this._testDeps);
          togglePictureInPictureForTab(win, tab, pipMod, srv);
          break;
        }
        case "focusTab": {
          if (win?.gBrowser && tab) {
            try {
              const spatial = win.gMozaikaSpatial;
              if (
                spatial &&
                typeof spatial.getTabWorkspaceId === "function" &&
                typeof spatial.getActiveWorkspaceId === "function" &&
                typeof spatial.switchWorkspace === "function"
              ) {
                const tabWsId = spatial.getTabWorkspaceId(tab);
                if (tabWsId && tabWsId !== spatial.getActiveWorkspaceId()) {
                  spatial.switchWorkspace(tabWsId, { selectedTabOverride: tab });
                }
              }
              if (win.gBrowser.selectedTab !== tab) {
                win.gBrowser.selectedTab = tab;
              }
              win.focus?.();
            } catch (_) {}
          }
          try {
            ctrl.focus?.();
          } catch (_) {}
          break;
        }
        default:
          return {
            ok: false,
            error: `Unknown media command: ${action}`,
            state: this.getStateSnapshot(),
          };
      }
    } catch (err) {
      return {
        ok: false,
        error: err?.message || String(err),
        state: this.refreshNow({ forceBroadcast: true }),
      };
    }

    const state = this.refreshNow({ forceBroadcast: true });
    return { ok: true, state };
  },

  _getSidebarCardMountHost(win) {
    const doc = win?.document;
    if (!doc || typeof doc.getElementById !== "function") return null;
    if (doc.documentElement?.getAttribute?.("mozaika-tabbar-axis") === "horizontal") {
      return (
        doc.getElementById("TabsToolbar-customization-target") ||
        doc.getElementById("TabsToolbar") ||
        null
      );
    }
    return (
      doc.getElementById("vertical-tabs") ||
      doc.querySelector?.("#vertical-tabs") ||
      doc.getElementById("sidebar-box") ||
      null
    );
  },

  _createSidebarDeckCard(win, cardState) {
    const doc = win.document;
    const artImg = createHtmlEl(doc, "img", {
      className: "mozaika-smc-art",
      alt: "",
      hidden: true,
      draggable: "false",
    });
    const scrimEl = createHtmlEl(doc, "div", { className: "mozaika-smc-scrim" });
    const backdropEl = createHtmlEl(
      doc,
      "div",
      { className: "mozaika-smc-backdrop", "aria-hidden": "true" },
      [artImg, scrimEl]
    );

    const faviconImg = createHtmlEl(doc, "img", {
      className: "mozaika-smc-favicon",
      alt: "",
      hidden: true,
      draggable: "false",
    });
    const noteIcon = createMediaSvg(doc, "music", "mozaika-smc-art-note");
    const artPlaceholder = createHtmlEl(
      doc,
      "div",
      { className: "mozaika-smc-art-placeholder" },
      [noteIcon.svg]
    );
    const appBadgeBtn = createHtmlEl(
      doc,
      "button",
      {
        type: "button",
        className: "mozaika-smc-app-badge",
        "aria-label": "Jump to playing tab",
        title: "Focus playing tab",
      },
      [faviconImg, artPlaceholder]
    );

    const focusIcon = createMediaSvg(doc, "focusTab");
    const focusBtn = createHtmlEl(
      doc,
      "button",
      {
        type: "button",
        className: "mozaika-smc-btn mozaika-smc-focus-btn",
        "aria-label": "Focus playing tab",
        title: "Focus playing tab",
      },
      [focusIcon.svg]
    );

    const topRow = createHtmlEl(doc, "div", { className: "mozaika-smc-top-row" }, [
      appBadgeBtn,
      focusBtn,
    ]);

    const titleEl = createHtmlEl(doc, "span", {
      className: "mozaika-smc-title",
      textContent: "Playing Media",
    });
    const marqueeEl = createHtmlEl(
      doc,
      "div",
      { className: "mozaika-smc-marquee", "data-marquee": "false" },
      [titleEl]
    );
    const subtitleEl = createHtmlEl(doc, "div", {
      className: "mozaika-smc-subtitle",
      textContent: "Browser Tab",
    });
    const metaCol = createHtmlEl(doc, "div", { className: "mozaika-smc-meta" }, [
      marqueeEl,
      subtitleEl,
    ]);

    const focusTargetBtn = createHtmlEl(
      doc,
      "button",
      {
        type: "button",
        className: "mozaika-smc-focus-target",
        "aria-label": "Jump to playing tab",
        title: "Focus playing tab",
      },
      [metaCol]
    );

    const playIcon = createMediaSvg(doc, "play");
    const playPauseBtn = createHtmlEl(
      doc,
      "button",
      {
        type: "button",
        className: "mozaika-smc-btn mozaika-smc-play-btn",
        "aria-label": "Play",
        title: "Play / Pause",
      },
      [playIcon.svg]
    );

    const compactNextIcon = createMediaSvg(doc, "next");
    const compactNextBtn = createHtmlEl(
      doc,
      "button",
      {
        type: "button",
        className: "mozaika-smc-btn mozaika-smc-compact-next-btn",
        "aria-label": "Next",
        title: "Next / Seek Forward",
      },
      [compactNextIcon.svg]
    );

    const middleRow = createHtmlEl(doc, "div", { className: "mozaika-smc-middle-row" }, [
      focusTargetBtn,
      playPauseBtn,
      compactNextBtn,
    ]);

    const scrubEl = createHtmlEl(doc, "input", {
      type: "range",
      className: "mozaika-smc-scrub",
      min: "0",
      max: "1000",
      step: "1",
      value: "0",
      "aria-label": "Seek media position",
    });
    const curTimeEl = createHtmlEl(doc, "span", {
      className: "mozaika-smc-time-cur",
      textContent: "0:00",
    });
    const durTimeEl = createHtmlEl(doc, "span", {
      className: "mozaika-smc-time-dur",
      textContent: "0:00",
    });
    const timesRow = createHtmlEl(doc, "div", { className: "mozaika-smc-times" }, [
      curTimeEl,
      durTimeEl,
    ]);
    const scrubRow = createHtmlEl(
      doc,
      "div",
      { className: "mozaika-smc-scrub-row", hidden: true },
      [scrubEl, timesRow]
    );
    const scrubSlot = createHtmlEl(doc, "div", { className: "mozaika-smc-scrub-slot" }, [
      scrubRow,
    ]);

    const prevIcon = createMediaSvg(doc, "prev");
    const prevBtn = createHtmlEl(
      doc,
      "button",
      {
        type: "button",
        className: "mozaika-smc-btn mozaika-smc-prev-btn",
        "aria-label": "Previous",
        title: "Previous / Seek Back",
      },
      [prevIcon.svg]
    );

    const nextIcon = createMediaSvg(doc, "next");
    const nextBtn = createHtmlEl(
      doc,
      "button",
      {
        type: "button",
        className: "mozaika-smc-btn mozaika-smc-next-btn",
        "aria-label": "Next",
        title: "Next / Seek Forward",
      },
      [nextIcon.svg]
    );

    const muteIcon = createMediaSvg(doc, "muteOff");
    const muteBtn = createHtmlEl(
      doc,
      "button",
      {
        type: "button",
        className: "mozaika-smc-btn mozaika-smc-mute-btn",
        "aria-label": "Mute tab",
        title: "Mute / Unmute · Hover for volume",
      },
      [muteIcon.svg]
    );

    const volSliderEl = createHtmlEl(doc, "input", {
      type: "range",
      className: "mozaika-smc-vol-slider",
      min: "0",
      max: "100",
      step: "1",
      value: "100",
      "aria-label": "Tab volume",
    });
    const volTrackWrap = createHtmlEl(doc, "div", { className: "mozaika-smc-vol-track-wrap" }, [
      volSliderEl,
    ]);
    const volValEl = createHtmlEl(doc, "button", {
      type: "button",
      className: "mozaika-smc-vol-val",
      textContent: "100%",
      title: "Click to reset volume to 100%",
    });
    const volPopout = createHtmlEl(
      doc,
      "div",
      {
        className: "mozaika-smc-vol-popout",
        role: "group",
        "aria-label": "Tab volume",
      },
      [volValEl, volTrackWrap]
    );
    const volAnchor = createHtmlEl(
      doc,
      "div",
      {
        className: "mozaika-smc-vol-anchor",
        "data-vol-open": "false",
      },
      [volPopout, muteBtn]
    );

    const pipIcon = createMediaSvg(doc, "pip");
    const pipBtn = createHtmlEl(
      doc,
      "button",
      {
        type: "button",
        className: "mozaika-smc-btn mozaika-smc-pip-btn",
        "aria-label": "Picture-in-Picture",
        title: "Picture-in-Picture",
      },
      [pipIcon.svg]
    );

    const bottomRow = createHtmlEl(doc, "div", { className: "mozaika-smc-controls" }, [
      prevBtn,
      scrubSlot,
      nextBtn,
      volAnchor,
      pipBtn,
    ]);

    const fgEl = createHtmlEl(doc, "div", { className: "mozaika-smc-foreground" }, [
      topRow,
      middleRow,
      bottomRow,
    ]);
    const surfaceEl = createHtmlEl(
      doc,
      "div",
      {
        className: "mozaika-smc-card mozaika-smc-surface",
        "data-active": "false",
        "data-playing": "false",
        "data-muted": "false",
        "data-pip-active": "false",
        "data-has-art": "false",
      },
      [backdropEl, fgEl]
    );

    const item = {
      el: surfaceEl,
      sourceId: null,
      currentSource: null,
      els: {
        artImg,
        faviconImg,
        artPlaceholder,
        appBadgeBtn,
        marqueeEl,
        titleEl,
        subtitleEl,
        focusTargetBtn,
        focusBtn,
        scrubRow,
        scrubEl,
        curTimeEl,
        durTimeEl,
        prevBtn,
        playPauseBtn,
        compactNextBtn,
        playIcon,
        nextBtn,
        muteBtn,
        muteIcon,
        pipBtn,
        volAnchor,
        volPopout,
        volSliderEl,
        volValEl,
      },
    };

    const stopBubble = (el, isRange = false) => {
      el?.addEventListener?.("mousedown", (e) => {
        e?.stopPropagation?.();
        if (!isRange) {
          // Prevent mouse clicks on chrome buttons from trapping focus inside the card
          e?.preventDefault?.();
        }
      });
      el?.addEventListener?.("pointerdown", (e) => e?.stopPropagation?.());
    };
    const buttonControls = [
      appBadgeBtn,
      focusTargetBtn,
      focusBtn,
      prevBtn,
      playPauseBtn,
      compactNextBtn,
      nextBtn,
      muteBtn,
      pipBtn,
      volValEl,
    ];
    for (const interactive of buttonControls) {
      stopBubble(interactive, false);
      interactive?.addEventListener?.("click", () => {
        interactive.blur?.();
      });
    }
    stopBubble(volPopout, false);
    stopBubble(scrubEl, true);
    stopBubble(volSliderEl, true);

    // Clicking/pressing a collapsed sliver expands that media source smoothly in the Pixel stack
    const activateCollapsedCard = (e) => {
      if (surfaceEl.getAttribute?.("data-active") === "true" || !item.sourceId) return false;
      e?.preventDefault?.();
      e?.stopPropagation?.();
      surfaceEl.blur?.();
      cardState.selectedSourceId = item.sourceId;
      this.executeCommand({ id: item.sourceId, action: "selectSource" });
      return true;
    };
    surfaceEl?.addEventListener?.("pointerdown", (e) => {
      if (surfaceEl.getAttribute?.("data-active") === "true") return;
      e?.stopPropagation?.();
    });
    surfaceEl?.addEventListener?.("mousedown", (e) => {
      if (surfaceEl.getAttribute?.("data-active") === "true" || !item.sourceId) return;
      if (typeof e?.button === "number" && e.button !== 0) return;
      item._activatedOnMouseDownAt = Date.now();
      activateCollapsedCard(e);
    });
    surfaceEl?.addEventListener?.("click", (e) => {
      if (surfaceEl.getAttribute?.("data-active") === "true" || !item.sourceId) return;
      if (item._activatedOnMouseDownAt && Date.now() - item._activatedOnMouseDownAt < 400) {
        item._activatedOnMouseDownAt = 0;
        e?.preventDefault?.();
        e?.stopPropagation?.();
        return;
      }
      activateCollapsedCard(e);
    });
    surfaceEl?.addEventListener?.("keydown", (e) => {
      if (surfaceEl.getAttribute?.("data-active") === "true" || !item.sourceId) return;
      if (e?.key === "Enter" || e?.key === " ") {
        activateCollapsedCard(e);
      }
    });

    appBadgeBtn?.addEventListener?.("click", () => {
      if (!item.sourceId) return;
      this.executeCommand({ id: item.sourceId, action: "focusTab" });
      if (cardState?.isToolbarPanel) cardState.panelEl?.hidePopup?.();
    });
    focusTargetBtn?.addEventListener?.("click", () => {
      if (!item.sourceId) return;
      this.executeCommand({ id: item.sourceId, action: "focusTab" });
      if (cardState?.isToolbarPanel) cardState.panelEl?.hidePopup?.();
    });
    focusBtn?.addEventListener?.("click", () => {
      if (!item.sourceId) return;
      this.executeCommand({ id: item.sourceId, action: "focusTab" });
      if (cardState?.isToolbarPanel) cardState.panelEl?.hidePopup?.();
    });
    prevBtn?.addEventListener?.("click", () => {
      if (!item.sourceId) return;
      this.executeCommand({ id: item.sourceId, action: "prev" });
    });
    nextBtn?.addEventListener?.("click", () => {
      if (!item.sourceId) return;
      this.executeCommand({ id: item.sourceId, action: "next" });
    });
    compactNextBtn?.addEventListener?.("click", () => {
      if (!item.sourceId) return;
      this.executeCommand({ id: item.sourceId, action: "next" });
    });
    playPauseBtn?.addEventListener?.("click", () => {
      if (!item.sourceId) return;
      cardState.selectedSourceId = item.sourceId;
      this.executeCommand({ id: item.sourceId, action: "playPause" });
    });
    muteBtn?.addEventListener?.("click", () => {
      if (!item.sourceId) return;
      this.executeCommand({ id: item.sourceId, action: "toggleMute" });
    });
    muteBtn?.addEventListener?.("dblclick", () => {
      if (!item.sourceId) return;
      this.executeCommand({ id: item.sourceId, action: "resetVolume" });
    });
    pipBtn?.addEventListener?.("click", () => {
      if (!item.sourceId) return;
      this.executeCommand({ id: item.sourceId, action: "togglePip" });
    });
    volValEl?.addEventListener?.("click", () => {
      if (!item.sourceId) return;
      this.executeCommand({ id: item.sourceId, action: "resetVolume" });
    });

    const endVolDrag = () => {
      item.isVolDragging = false;
      volAnchor?.setAttribute?.("data-vol-open", "false");
      cardState.isScrubbing = false;
      cardState.cardEl?.setAttribute?.("data-scrubbing", "false");
      win?.gMozaikaSpatial?.setSidebarMediaScrubbing?.(false);
      volSliderEl?.blur?.();
    };
    volSliderEl?.addEventListener?.("pointerdown", () => {
      item.isVolDragging = true;
      volAnchor?.setAttribute?.("data-vol-open", "true");
      cardState.isScrubbing = true;
      cardState.cardEl?.setAttribute?.("data-scrubbing", "true");
      win?.gMozaikaSpatial?.setSidebarMediaScrubbing?.(true);
    });
    volSliderEl?.addEventListener?.("mousedown", () => {
      item.isVolDragging = true;
      volAnchor?.setAttribute?.("data-vol-open", "true");
      cardState.isScrubbing = true;
      cardState.cardEl?.setAttribute?.("data-scrubbing", "true");
      win?.gMozaikaSpatial?.setSidebarMediaScrubbing?.(true);
    });
    volSliderEl?.addEventListener?.("input", () => {
      item.isVolDragging = true;
      cardState.isScrubbing = true;
      cardState.cardEl?.setAttribute?.("data-scrubbing", "true");
      win?.gMozaikaSpatial?.setSidebarMediaScrubbing?.(true);
      const val = Math.max(0, Math.min(100, Math.round(Number(volSliderEl.value) || 0)));
      volSliderEl.style?.setProperty?.("--mozaika-smc-vol-pct", `${val}%`);
      if (volValEl) volValEl.textContent = `${val}%`;
      if (item.sourceId) {
        this.executeCommand({ id: item.sourceId, action: "setVolume", volume: val / 100 });
      }
    });
    volSliderEl?.addEventListener?.("change", endVolDrag);
    volSliderEl?.addEventListener?.("pointerup", endVolDrag);
    volSliderEl?.addEventListener?.("mouseup", endVolDrag);
    volAnchor?.addEventListener?.("wheel", (e) => {
      if (!item.sourceId) return;
      e?.preventDefault?.();
      e?.stopPropagation?.();
      const curPct = Math.max(0, Math.min(100, Math.round(Number(volSliderEl?.value) || 0)));
      const delta = (Number(e?.deltaY) || 0) < 0 ? 5 : -5;
      const nextPct = Math.max(0, Math.min(100, curPct + delta));
      if (volSliderEl) {
        volSliderEl.value = String(nextPct);
        volSliderEl.style?.setProperty?.("--mozaika-smc-vol-pct", `${nextPct}%`);
      }
      if (volValEl) volValEl.textContent = `${nextPct}%`;
      this.executeCommand({ id: item.sourceId, action: "setVolume", volume: nextPct / 100 });
    }, { passive: false });

    const computeSeekSecondsFromSlider = () => {
      const dur = Number(item.currentSource?.positionState?.duration) || 0;
      const sliderVal = Math.max(0, Math.min(1000, Number(scrubEl?.value) || 0));
      return clampPosition((sliderVal / 1000) * dur, dur);
    };

    const endScrubbing = () => {
      cardState.isScrubbing = false;
      cardState.cardEl?.setAttribute?.("data-scrubbing", "false");
      win?.gMozaikaSpatial?.setSidebarMediaScrubbing?.(false);
      scrubEl?.blur?.();
    };

    scrubEl?.addEventListener?.("pointerdown", () => {
      cardState.isScrubbing = true;
      cardState.cardEl?.setAttribute?.("data-scrubbing", "true");
      win?.gMozaikaSpatial?.setSidebarMediaScrubbing?.(true);
    });
    scrubEl?.addEventListener?.("mousedown", () => {
      cardState.isScrubbing = true;
      cardState.cardEl?.setAttribute?.("data-scrubbing", "true");
      win?.gMozaikaSpatial?.setSidebarMediaScrubbing?.(true);
    });
    scrubEl?.addEventListener?.("input", () => {
      cardState.isScrubbing = true;
      cardState.cardEl?.setAttribute?.("data-scrubbing", "true");
      win?.gMozaikaSpatial?.setSidebarMediaScrubbing?.(true);
      const dur = Number(item.currentSource?.positionState?.duration) || 0;
      const sliderVal = Math.max(0, Math.min(1000, Number(scrubEl.value) || 0));
      const pct = `${(sliderVal / 10).toFixed(1)}%`;
      scrubEl.style?.setProperty?.("--mozaika-smc-progress", pct);
      if (dur > 0 && curTimeEl) {
        const curStr = formatMediaTimestamp((sliderVal / 1000) * dur);
        curTimeEl.textContent = curStr;
        scrubEl.setAttribute?.("title", `${curStr} / ${formatMediaTimestamp(dur)}`);
      }
    });
    scrubEl?.addEventListener?.("change", () => {
      endScrubbing();
      if (!item.sourceId) return;
      const dur = Number(item.currentSource?.positionState?.duration) || 0;
      if (dur <= 0) return;
      const pos = computeSeekSecondsFromSlider();
      this.executeCommand({ id: item.sourceId, action: "seekTo", position: pos, fastSeek: false });
    });
    scrubEl?.addEventListener?.("pointerup", endScrubbing);
    scrubEl?.addEventListener?.("mouseup", endScrubbing);

    return item;
  },

  _ensureSidebarCard(win) {
    if (!win || this._destroyed) return null;
    const host = this._getSidebarCardMountHost(win);
    if (!host) return null;
    const doc = win.document;
    if (!doc) return null;

    let cardState = this._sidebarCardStates.get(win);
    const isHoriz = doc.documentElement?.getAttribute?.("mozaika-tabbar-axis") === "horizontal";
    if (cardState?.cardEl) {
      cardState.cardEl.setAttribute?.("data-axis", isHoriz ? "horizontal" : "vertical");
      const parent = cardState.cardEl.parentElement || cardState.cardEl.parentNode;
      const dlBadge = doc.getElementById?.("mozaika-sidebar-download-badge");
      const toolsDock = doc.getElementById?.("mozaika-tools-dock");
      const wsBar = doc.getElementById?.("mozaika-workspaces-bar");
      const targetBefore =
        (dlBadge && (dlBadge.parentElement || dlBadge.parentNode) === host ? dlBadge : null) ||
        (wsBar && (wsBar.parentElement || wsBar.parentNode) === host ? wsBar : null) ||
        (isHoriz && toolsDock && (toolsDock.parentElement || toolsDock.parentNode) === host
          ? toolsDock
          : null);
      if (parent !== host) {
        if (targetBefore) {
          host.insertBefore?.(cardState.cardEl, targetBefore);
        } else {
          host.appendChild?.(cardState.cardEl);
        }
      }
      return cardState;
    }

    const existingDom = doc.getElementById?.(SIDEBAR_MEDIA_CARD_ID);
    existingDom?.remove?.();

    const deckEl = createHtmlEl(doc, "div", { className: "mozaika-smc-deck" }, []);
    const innerEl = createHtmlEl(doc, "div", { className: "mozaika-smc-inner" }, [deckEl]);
    const cardEl = createHtmlEl(
      doc,
      "div",
      {
        id: SIDEBAR_MEDIA_CARD_ID,
        className: "mozaika-sidebar-media-card",
        "data-axis": isHoriz ? "horizontal" : "vertical",
        "data-visible": "false",
        "data-compact-mode": this._isSidebarCompactMode() ? "true" : "false",
        "data-playing": "false",
        "data-muted": "false",
        "data-pip-active": "false",
        "data-has-art": "false",
        "data-source-count": "0",
        "aria-hidden": "true",
      },
      [innerEl]
    );

    const dlBadge = doc.getElementById?.("mozaika-sidebar-download-badge");
    const toolsDock = doc.getElementById?.("mozaika-tools-dock");
    const wsBar = doc.getElementById?.("mozaika-workspaces-bar");
    const targetBefore =
      (dlBadge && (dlBadge.parentElement || dlBadge.parentNode) === host ? dlBadge : null) ||
      (wsBar && (wsBar.parentElement || wsBar.parentNode) === host ? wsBar : null) ||
      (isHoriz && toolsDock && (toolsDock.parentElement || toolsDock.parentNode) === host
        ? toolsDock
        : null);
    if (targetBefore) {
      host.insertBefore?.(cardEl, targetBefore);
    } else {
      host.appendChild?.(cardEl);
    }

    cardState = {
      win,
      cardEl,
      deckEl,
      itemsBySourceId: new Map(),
      orderedIds: [],
      revealTimer: null,
      progressTimer: null,
      visible: false,
      sourceId: null,
      selectedSourceId: null,
      currentSource: null,
      isScrubbing: false,
      morphGen: 0,
      morphAnims: [],
      revealAnim: null,
    };
    this._sidebarCardStates.set(win, cardState);

    const shouldUseMediaPopover = () =>
      Boolean(
        win.gMozaikaSpatial?.isAnyAxisStaticRailCollapsed?.() ||
          win.gMozaikaSpatial?.isVerticalTabsEnabled?.() === false
      );

    // Ensure leaving the card resets transient drag state & clears any chrome focus trapped inside
    const onPointerLeaveCard = () => {
      cardState.isScrubbing = false;
      cardEl.setAttribute?.("data-scrubbing", "false");
      const activeEl = doc.activeElement;
      if (activeEl && cardEl.contains?.(activeEl)) {
        activeEl.blur?.();
      }
      if (shouldUseMediaPopover()) {
        this._scheduleRailMediaPopoverClose(win, 240);
      }
    };
    cardEl.addEventListener?.("mouseleave", onPointerLeaveCard);
    cardEl.addEventListener?.("mouseenter", () => {
      if (cardState.visible && shouldUseMediaPopover()) {
        this._scheduleRailMediaPopoverOpen(win, 140);
      }
    });
    cardEl.addEventListener?.("click", (e) => {
      if (!cardState.visible || !shouldUseMediaPopover()) return;
      if (e?.target?.closest?.(".mozaika-smc-play-btn")) return;
      e.preventDefault?.();
      e.stopPropagation?.();
      this.toggleRailMediaPopover(win);
    });
    cardEl.addEventListener?.("contextmenu", (e) => {
      if (!cardState.visible || !shouldUseMediaPopover()) return;
      e.preventDefault?.();
      e.stopPropagation?.();
      this.toggleRailMediaPopover(win);
    });

    // Wheel scrolling across the multi-card deck cycles between active media cards
    deckEl?.addEventListener?.(
      "wheel",
      (e) => {
        if (!cardState.visible || cardState.orderedIds.length < 2) return;
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (!delta) return;
        e.preventDefault?.();
        e.stopPropagation?.();
        const curIdx = Math.max(0, cardState.orderedIds.indexOf(cardState.selectedSourceId));
        const nextIdx =
          (curIdx + (delta > 0 ? 1 : -1) + cardState.orderedIds.length) %
          cardState.orderedIds.length;
        const nextId = cardState.orderedIds[nextIdx];
        if (nextId && nextId !== cardState.selectedSourceId) {
          cardState.selectedSourceId = nextId;
          this.executeCommand({ id: nextId, action: "selectSource" });
        }
      },
      { passive: false }
    );

    return cardState;
  },

  _resolveSidebarCardDeck(win, snapshot) {
    if (!win || !snapshot?.hasMedia || !Array.isArray(snapshot.sources)) {
      return { sources: [], activeSource: null };
    }
    const cardState = this._sidebarCardStates.get(win);
    const winSelectedTab = win.gBrowser?.selectedTab || null;
    const isSourceOnSelectedTabOfWin = (src) => {
      if (!src) return false;
      const ref = this._sourceLookup.get(src.id);
      if (ref) {
        return ref.win === win && ref.tab === winSelectedTab;
      }
      return Boolean(src.isSelectedTab);
    };

    // Auto-hide when no other (background) tab has active media; whenever another tab has
    // playing/paused media, keep its controller accessible even if the current tab also plays media.
    const bgSources = snapshot.sources.filter(
      (s) =>
        s &&
        !isSourceOnSelectedTabOfWin(s) &&
        (s.playbackState === "playing" || s.playbackState === "paused")
    );
    if (!bgSources.length) {
      return { sources: [], activeSource: null };
    }

    // Cap visible carousel slivers cleanly at 4 cards so width stays ergonomic inside sidebar
    let deckSources = bgSources;
    if (deckSources.length > 4) {
      const keepIds = new Set();
      if (cardState?.selectedSourceId) keepIds.add(cardState.selectedSourceId);
      if (snapshot.activeSource?.id) keepIds.add(snapshot.activeSource.id);
      for (const s of deckSources) {
        if (keepIds.size >= 4) break;
        if (s.isPlaying) keepIds.add(s.id);
      }
      for (const s of deckSources) {
        if (keepIds.size >= 4) break;
        keepIds.add(s.id);
      }
      deckSources = deckSources.filter((s) => keepIds.has(s.id));
    }

    let activeCardSource =
      (cardState?.selectedSourceId &&
        deckSources.find((s) => s.id === cardState.selectedSourceId)) ||
      (snapshot.activeSource && deckSources.find((s) => s.id === snapshot.activeSource.id)) ||
      deckSources.find((s) => s.isPlaying) ||
      deckSources[0] ||
      null;

    return { sources: deckSources, activeSource: activeCardSource };
  },

  _updateSidebarCardProgress(cardState) {
    if (!cardState || !cardState.visible || cardState.isScrubbing) return;
    const src = cardState.currentSource;
    const activeItem = src ? cardState.itemsBySourceId.get(src.id) : null;
    if (!activeItem) return;
    const { scrubRow, scrubEl, curTimeEl, durTimeEl } = activeItem.els;
    const posState = src?.positionState || null;
    const duration = Number(posState?.duration) || 0;
    const hasDuration = Boolean(src) && duration > 0;

    if (scrubRow) scrubRow.hidden = !hasDuration;
    if (!hasDuration) {
      scrubEl?.style?.setProperty?.("--mozaika-smc-progress", "0%");
      return;
    }

    const pos = computeLivePosition(posState, Boolean(src?.isPlaying), Date.now());
    const ratio = duration > 0 ? Math.min(1, Math.max(0, pos / duration)) : 0;
    const val = Math.round(ratio * 1000);
    const curStr = formatMediaTimestamp(pos);
    const durStr = formatMediaTimestamp(duration);
    if (scrubEl) {
      scrubEl.value = String(val);
      scrubEl.style?.setProperty?.("--mozaika-smc-progress", `${(ratio * 100).toFixed(1)}%`);
      scrubEl.setAttribute?.("title", `${curStr} / ${durStr}`);
    }
    if (curTimeEl) curTimeEl.textContent = curStr;
    if (durTimeEl) durTimeEl.textContent = durStr;
  },

  _stopSidebarProgressTimer(cardState) {
    if (!cardState || cardState.progressTimer === null) return;
    const { clearInterval } = getTimerFns(cardState.win, this._testDeps);
    try {
      clearInterval(cardState.progressTimer);
    } catch (_) {}
    cardState.progressTimer = null;
  },

  _startSidebarProgressTimer(cardState) {
    if (!cardState || cardState.progressTimer !== null) return;
    if (!cardState.visible || !cardState.currentSource?.isPlaying) return;
    const dur = Number(cardState.currentSource?.positionState?.duration) || 0;
    if (dur <= 0) return;
    const { setInterval } = getTimerFns(cardState.win, this._testDeps);
    cardState.progressTimer = setInterval(() => {
      if (this._destroyed || !cardState.visible || !cardState.currentSource?.isPlaying) {
        this._stopSidebarProgressTimer(cardState);
        return;
      }
      this._updateSidebarCardProgress(cardState);
    }, SIDEBAR_PROGRESS_TICK_MS);
  },

  _renderDeckCardItem(item, source, isActive) {
    if (!item || !source) return;
    const { el, els } = item;
    item.sourceId = source.id;
    item.currentSource = source;

    const titleText = source.title || "Playing Media";
    const subText = source.artist || source.originHost || "Browser Tab";
    const coverUri =
      source.coverArtDataUri ||
      (source.artworkDataUri && source.artworkDataUri !== source.faviconDataUri
        ? source.artworkDataUri
        : "");
    const playing = Boolean(source.isPlaying);
    const muted = Boolean(source.isMuted);
    const pipActive = Boolean(source.isPipActive);

    el.setAttribute?.("data-source-id", source.id);
    el.setAttribute?.("data-active", isActive ? "true" : "false");
    el.setAttribute?.("data-playing", playing ? "true" : "false");
    el.setAttribute?.("data-muted", muted ? "true" : "false");
    el.setAttribute?.("data-pip-active", pipActive ? "true" : "false");
    el.setAttribute?.("data-has-art", coverUri ? "true" : "false");
    el.setAttribute?.("title", isActive ? "" : `${titleText} — ${subText}`);
    if (isActive) {
      el.removeAttribute?.("role");
      el.removeAttribute?.("tabindex");
    } else {
      el.setAttribute?.("role", "button");
      el.setAttribute?.("tabindex", "0");
    }

    if (els.artImg) {
      if (coverUri) {
        if (els.artImg.getAttribute?.("src") !== coverUri && els.artImg.src !== coverUri) {
          els.artImg.src = coverUri;
          els.artImg.setAttribute?.("src", coverUri);
        }
        els.artImg.hidden = false;
      } else {
        els.artImg.hidden = true;
      }
    }

    if (!isActive) return;

    if (els.titleEl && els.titleEl.textContent !== titleText) {
      els.titleEl.textContent = titleText;
    }
    if (els.subtitleEl && els.subtitleEl.textContent !== subText) {
      els.subtitleEl.textContent = subText;
    }

    if (els.marqueeEl && els.titleEl) {
      const boxW = Number(els.marqueeEl.clientWidth) || 0;
      const textW = Number(els.titleEl.scrollWidth) || 0;
      const isOverflowing = boxW > 0 ? textW > boxW + 2 : titleText.length > 18;
      els.marqueeEl.setAttribute?.("data-marquee", isOverflowing ? "true" : "false");
      if (isOverflowing) {
        const overflowPx = Math.max(20, boxW > 0 ? textW - boxW + 14 : (titleText.length - 15) * 7);
        const durSec = Math.max(5, Math.min(18, Math.round(overflowPx / 18) + 4));
        els.marqueeEl.style?.setProperty?.("--mozaika-smc-marquee-shift", `-${overflowPx}px`);
        els.marqueeEl.style?.setProperty?.("--mozaika-smc-marquee-duration", `${durSec}s`);
      } else {
        els.marqueeEl.style?.removeProperty?.("--mozaika-smc-marquee-shift");
        els.marqueeEl.style?.removeProperty?.("--mozaika-smc-marquee-duration");
      }
    }

    const favUri = source.faviconDataUri || "";
    if (els.faviconImg && els.artPlaceholder) {
      if (favUri) {
        if (els.faviconImg.getAttribute?.("src") !== favUri && els.faviconImg.src !== favUri) {
          els.faviconImg.src = favUri;
          els.faviconImg.setAttribute?.("src", favUri);
        }
        els.faviconImg.hidden = false;
        els.artPlaceholder.hidden = true;
      } else {
        els.faviconImg.hidden = true;
        els.artPlaceholder.hidden = false;
      }
    }

    const prevPlaying = els.playIcon?._mozaikaLastPlaying;
    const playingChanged = prevPlaying !== undefined && prevPlaying !== playing;
    if (els.playIcon) els.playIcon._mozaikaLastPlaying = playing;

    const prevMuted = els.muteIcon?._mozaikaLastMuted;
    const mutedChanged = prevMuted !== undefined && prevMuted !== muted;
    if (els.muteIcon) els.muteIcon._mozaikaLastMuted = muted;

    if (els.playIcon?.path) {
      els.playIcon.path.setAttribute?.(
        "d",
        playing ? SIDEBAR_MEDIA_SVG_PATHS.pause : SIDEBAR_MEDIA_SVG_PATHS.play
      );
      if (playingChanged && typeof els.playIcon.svg?.animate === "function") {
        try {
          for (const anim of els.playIcon.svg.getAnimations?.() || []) anim.cancel();
          els.playIcon.svg.animate(
            [
              { opacity: 0.35, filter: "blur(2.5px)", transform: "scale(0.76)" },
              { opacity: 1, filter: "blur(0px)", transform: "scale(1)" },
            ],
            { duration: 180, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
          );
        } catch (_) {}
      }
    }
    if (els.playPauseBtn) {
      els.playPauseBtn.setAttribute?.("aria-label", playing ? "Pause" : "Play");
      els.playPauseBtn.setAttribute?.("title", playing ? "Pause" : "Play");
    }
    const volRatio = clampVolumeRatio(source.volume ?? 1);
    const displayVolPct = muted ? 0 : Math.round(volRatio * 100);
    if (els.muteIcon?.path) {
      els.muteIcon.path.setAttribute?.(
        "d",
        muted || displayVolPct === 0 ? SIDEBAR_MEDIA_SVG_PATHS.muteOn : SIDEBAR_MEDIA_SVG_PATHS.muteOff
      );
      if (mutedChanged && typeof els.muteIcon.svg?.animate === "function") {
        try {
          for (const anim of els.muteIcon.svg.getAnimations?.() || []) anim.cancel();
          els.muteIcon.svg.animate(
            [
              { opacity: 0.35, filter: "blur(2px)", transform: "scale(0.78)" },
              { opacity: 1, filter: "blur(0px)", transform: "scale(1)" },
            ],
            { duration: 165, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
          );
        } catch (_) {}
      }
    }
    if (els.muteBtn) {
      const effectiveMuted = muted || displayVolPct === 0;
      els.muteBtn.setAttribute?.("data-muted", effectiveMuted ? "true" : "false");
      els.muteBtn.setAttribute?.("aria-label", effectiveMuted ? "Unmute tab" : "Mute tab");
      els.muteBtn.setAttribute?.(
        "title",
        effectiveMuted ? "Unmute · Hover for volume" : `Mute (${displayVolPct}%) · Hover for volume`
      );
    }
    if (els.pipBtn) {
      els.pipBtn.setAttribute?.("data-pip-active", pipActive ? "true" : "false");
      els.pipBtn.disabled = source.canPip === false;
      els.pipBtn.setAttribute?.(
        "title",
        pipActive ? "Close Picture-in-Picture" : "Open Picture-in-Picture"
      );
    }

    if (els.volSliderEl && !item.isVolDragging) {
      els.volSliderEl.value = String(displayVolPct);
      els.volSliderEl.style?.setProperty?.("--mozaika-smc-vol-pct", `${displayVolPct}%`);
      els.volSliderEl.setAttribute?.("title", `Tab volume: ${displayVolPct}%`);
    }
    if (els.volValEl && !item.isVolDragging) {
      els.volValEl.textContent = `${displayVolPct}%`;
    }
    if (els.volAnchor) {
      els.volAnchor.setAttribute?.("data-muted", muted || displayVolPct === 0 ? "true" : "false");
    }
  },

  _cancelDeckMorphAnimations(cardState) {
    if (!cardState) return;
    cardState.morphGen = (cardState.morphGen || 0) + 1;
    if (Array.isArray(cardState.morphAnims)) {
      for (const anim of cardState.morphAnims) {
        try {
          anim?.cancel?.();
        } catch (_) {}
      }
      cardState.morphAnims = [];
    }
    cardState.deckEl?.removeAttribute?.("data-morphing");
    for (const item of cardState.itemsBySourceId?.values?.() || []) {
      try {
        item.el?.style?.removeProperty?.("width");
      } catch (_) {}
    }
  },

  _animateDeckSwitch(cardState, prevWidths, nextWidths) {
    const deckEl = cardState?.deckEl;
    if (!deckEl || !prevWidths?.size || !nextWidths?.size) return;

    const morphItems = [];
    for (const [id, item] of cardState.itemsBySourceId.entries()) {
      const fromW = prevWidths.get(id);
      const toW = nextWidths.get(id);
      if (typeof fromW === "number" && typeof toW === "number" && fromW > 0 && toW > 0) {
        morphItems.push({ id, item, fromW, toW });
      }
    }
    if (morphItems.length < 2) return;
    if (!morphItems.some((m) => Math.abs(m.toW - m.fromW) > 1.5)) return;

    const myGen = ++cardState.morphGen;
    deckEl.setAttribute?.("data-morphing", "true");
    const anims = [];

    for (const { item, fromW, toW } of morphItems) {
      const delta = toW - fromW;
      if (Math.abs(delta) <= 1.5) {
        try {
          item.el.style?.setProperty?.("width", `${toW.toFixed(2)}px`);
        } catch (_) {}
        continue;
      }

      const expanding = delta > 0;
      const fromR = expanding ? 48 : 20;
      const toR = expanding ? 20 : 48;
      // Gently underdamped M3 spring curve (zeta ≈ 0.78):
      // Fluid mid-air container-to-container morph with a subtle +1.6% settle instead of heavy bounce.
      const springSamples = [
        [0.0, 0.0],
        [0.12, 0.28],
        [0.24, 0.62],
        [0.36, 0.87],
        [0.5, 0.995],
        [0.64, 1.016],
        [0.78, 1.003],
        [0.9, 0.997],
        [1.0, 1.0],
      ];

      if (typeof item.el?.animate === "function") {
        try {
          const widthFrames = springSamples.map(([offset, p]) => {
            const w = Math.max(10, fromW + delta * p);
            const r = Math.max(14, Math.min(56, fromR + (toR - fromR) * p));
            const frame = {
              width: `${w.toFixed(2)}px`,
              borderRadius: `${r.toFixed(1)}px`,
            };
            if (offset > 0 && offset < 1) frame.offset = offset;
            return frame;
          });
          const anim = item.el.animate(widthFrames, {
            duration: 360,
            easing: "linear",
            fill: "none",
          });
          anims.push(anim);
        } catch (_) {}
      }

      // Smoothly reveal/hide foreground inside the morphing containers
      const fg = item.el?.querySelector?.(".mozaika-smc-foreground");
      if (fg && typeof fg.animate === "function") {
        try {
          const fgAnim = expanding
            ? fg.animate(
                [
                  { opacity: 0, transform: "scale(0.92) translateX(8px)" },
                  { opacity: 0, transform: "scale(0.95) translateX(4px)", offset: 0.24 },
                  { opacity: 0.9, transform: "scale(1.005) translateX(-0.5px)", offset: 0.6 },
                  { opacity: 1, transform: "scale(1) translateX(0)" },
                ],
                { duration: 340, easing: "linear", fill: "none" }
              )
            : fg.animate(
                [
                  { opacity: 1, transform: "scale(1)" },
                  { opacity: 0, transform: "scale(0.9)" },
                ],
                { duration: 100, easing: "ease-out", fill: "none" }
              );
          anims.push(fgAnim);
        } catch (_) {}
      }
    }

    cardState.morphAnims = anims;
    const primaryAnim = anims[0];
    if (primaryAnim?.finished) {
      primaryAnim.finished
        .catch(() => {})
        .finally(() => {
          if (cardState.morphGen !== myGen) return;
          this._cancelDeckMorphAnimations(cardState);
        });
    } else {
      this._cancelDeckMorphAnimations(cardState);
    }
  },

  _animatePopupEntrance(cardState) {
    if (!cardState?.deckEl || typeof cardState.deckEl.animate !== "function") return;
    try {
      cardState.revealAnim?.cancel?.();
    } catch (_) {}
    try {
      // Crisp M3 damped spring entrance (quick lift + subtle settle without wobble)
      cardState.revealAnim = cardState.deckEl.animate(
        [
          { opacity: 0, transform: "translateY(14px) scale(0.93)" },
          { opacity: 0.7, transform: "translateY(7px) scale(0.965)", offset: 0.16 },
          { opacity: 1, transform: "translateY(-1.5px) scale(1.01)", offset: 0.42 },
          { opacity: 1, transform: "translateY(-2.5px) scale(1.014)", offset: 0.56 },
          { opacity: 1, transform: "translateY(0.5px) scale(0.997)", offset: 0.8 },
          { opacity: 1, transform: "translateY(0) scale(1)" },
        ],
        {
          duration: 320,
          easing: "linear",
          fill: "none",
        }
      );
    } catch (_) {}
  },

  _renderSidebarCardDeck(cardState, sources, activeSource) {
    if (!cardState || !sources?.length || !activeSource) return;
    const { cardEl, deckEl, itemsBySourceId } = cardState;
    const prevActiveId = cardState.sourceId;
    const shouldCheckMorph = Boolean(
      cardState.visible &&
        prevActiveId &&
        prevActiveId !== activeSource.id &&
        deckEl &&
        itemsBySourceId.has(prevActiveId) &&
        itemsBySourceId.has(activeSource.id)
    );

    let prevWidths = null;
    if (shouldCheckMorph) {
      this._cancelDeckMorphAnimations(cardState);
      prevWidths = new Map();
      for (const [id, item] of itemsBySourceId.entries()) {
        const w = Number(item.el?.getBoundingClientRect?.()?.width) || 0;
        if (w > 0) prevWidths.set(id, w);
      }
    }

    cardState.sourceId = activeSource.id;
    cardState.selectedSourceId = activeSource.id;
    cardState.currentSource = activeSource;
    cardState.orderedIds = sources.map((s) => s.id);

    const activeIds = new Set(cardState.orderedIds);
    for (const [oldId, oldItem] of Array.from(itemsBySourceId.entries())) {
      if (!activeIds.has(oldId)) {
        oldItem.el?.remove?.();
        itemsBySourceId.delete(oldId);
      }
    }

    if (deckEl) {
      for (let i = 0; i < sources.length; i++) {
        const src = sources[i];
        let item = itemsBySourceId.get(src.id);
        if (!item) {
          item = this._createSidebarDeckCard(cardState.win, cardState);
          itemsBySourceId.set(src.id, item);
        }
        const currentChild = deckEl.children?.[i] || null;
        if (currentChild !== item.el) {
          deckEl.insertBefore?.(item.el, currentChild);
        }
        this._renderDeckCardItem(item, src, src.id === activeSource.id);
      }
    }

    const coverUri =
      activeSource.coverArtDataUri ||
      (activeSource.artworkDataUri && activeSource.artworkDataUri !== activeSource.faviconDataUri
        ? activeSource.artworkDataUri
        : "");
    cardEl.setAttribute?.(
      "data-compact-mode",
      this._isSidebarCompactMode() ? "true" : "false"
    );
    cardEl.setAttribute?.("data-playing", activeSource.isPlaying ? "true" : "false");
    cardEl.setAttribute?.("data-muted", activeSource.isMuted ? "true" : "false");
    cardEl.setAttribute?.("data-pip-active", activeSource.isPipActive ? "true" : "false");
    cardEl.setAttribute?.("data-has-art", coverUri ? "true" : "false");
    cardEl.setAttribute?.("data-source-count", String(sources.length));

    this._updateSidebarCardProgress(cardState);
    if (cardState.visible && activeSource.isPlaying) {
      this._startSidebarProgressTimer(cardState);
    } else {
      this._stopSidebarProgressTimer(cardState);
    }

    if (shouldCheckMorph && prevWidths?.size >= 2) {
      const nextWidths = new Map();
      for (const [id, item] of itemsBySourceId.entries()) {
        const w = Number(item.el?.getBoundingClientRect?.()?.width) || 0;
        if (w > 0) nextWidths.set(id, w);
      }
      this._animateDeckSwitch(cardState, prevWidths, nextWidths);
    }
  },

  _clearRevealTimer(cardState) {
    if (!cardState || cardState.revealTimer === null) return;
    const { clearTimeout } = getTimerFns(cardState.win, this._testDeps);
    try {
      clearTimeout(cardState.revealTimer);
    } catch (_) {}
    cardState.revealTimer = null;
  },

  _hideSidebarCard(cardState) {
    if (!cardState) return;
    this._clearRevealTimer(cardState);
    this._stopSidebarProgressTimer(cardState);
    this._cancelDeckMorphAnimations(cardState);
    try {
      cardState.revealAnim?.cancel?.();
    } catch (_) {}
    cardState.revealAnim = null;
    cardState.visible = false;
    cardState.currentSource = null;
    cardState.sourceId = null;
    cardState.isScrubbing = false;
    cardState.cardEl?.setAttribute?.("data-visible", "false");
    cardState.cardEl?.setAttribute?.("data-source-count", "0");
    cardState.cardEl?.setAttribute?.("aria-hidden", "true");
  },

  _showSidebarCardNow(cardState, sources, activeSource) {
    if (!cardState || !sources?.length || !activeSource) return;
    const wasVisible = cardState.visible;
    this._clearRevealTimer(cardState);
    cardState.visible = true;
    cardState.cardEl?.setAttribute?.("data-visible", "true");
    cardState.cardEl?.setAttribute?.("aria-hidden", "false");
    this._renderSidebarCardDeck(cardState, sources, activeSource);
    if (!wasVisible) {
      this._animatePopupEntrance(cardState);
    }
  },

  _syncSidebarCard(win, snapshot) {
    if (!win || win.closed || this._destroyed) return;
    const cardState = this._ensureSidebarCard(win);
    if (!cardState) return;

    const { sources, activeSource } = this._resolveSidebarCardDeck(win, snapshot);
    if (!sources.length || !activeSource) {
      this._hideSidebarCard(cardState);
      return;
    }

    if (cardState.visible) {
      this._renderSidebarCardDeck(cardState, sources, activeSource);
      return;
    }

    // Hidden -> reveal smoothly 500ms after switching away from an active media tab
    if (cardState.revealTimer === null) {
      const { setTimeout } = getTimerFns(win, this._testDeps);
      cardState.revealTimer = setTimeout(() => {
        cardState.revealTimer = null;
        if (this._destroyed || win.closed) return;
        const latest = this._lastSnapshot || this.getStateSnapshot();
        const latestDeck = this._resolveSidebarCardDeck(win, latest);
        if (latestDeck.sources.length && latestDeck.activeSource) {
          this._showSidebarCardNow(cardState, latestDeck.sources, latestDeck.activeSource);
        } else {
          this._hideSidebarCard(cardState);
        }
      }, SIDEBAR_MEDIA_REVEAL_DELAY_MS);
    }
  },

  _syncAllSidebarCards(snapshot) {
    for (const win of this._trackedWindows) {
      this._syncSidebarCard(win, snapshot);
      this._syncToolbarMediaControls(win, snapshot);
    }
  },

  _destroySidebarCard(win) {
    const cardState = this._sidebarCardStates.get(win);
    if (!cardState) return;
    this._clearRevealTimer(cardState);
    this._stopSidebarProgressTimer(cardState);
    cardState.itemsBySourceId?.clear?.();
    try {
      cardState.cardEl?.remove?.();
    } catch (_) {}
    this._sidebarCardStates.delete(win);
  },

  _destroyAllSidebarCards() {
    for (const win of Array.from(this._trackedWindows)) {
      this._destroySidebarCard(win);
    }
  },

  _buildToolbarMediaButtonNode(doc, fallbackWin) {
    if (!doc) return null;
    const isXulDoc = typeof doc.createXULElement === "function";
    const btn = isXulDoc
      ? createXulEl(doc, "toolbarbutton", {
          id: TOOLBAR_MEDIA_BTN_ID,
          className: "toolbarbutton-1 chromeclass-toolbar-additional mozaika-native-toolbar-btn",
          label: "Media Player",
          tooltiptext: "Media Player Controls",
          removable: "true",
          overflows: "true",
          "data-has-media": "false",
          "data-playing": "false",
        })
      : createHtmlEl(doc, "button", {
          id: TOOLBAR_MEDIA_BTN_ID,
          type: "button",
          className: "toolbarbutton-1 chromeclass-toolbar-additional mozaika-native-toolbar-btn",
          title: "Media Player Controls",
          "aria-label": "Media Player",
          "data-has-media": "false",
          "data-playing": "false",
        });
    if (!btn) return null;

    if (!isXulDoc) {
      const svg = createMediaSvg(doc, "music", "mozaika-native-toolbar-svg");
      const iconWrap = createHtmlEl(doc, "span", { className: "mozaika-native-toolbar-icon" }, [
        svg.svg,
      ]);
      btn.appendChild?.(iconWrap);
    } else if (btn.style) {
      btn.style.setProperty("list-style-image", `url("${TOOLBAR_MEDIA_ICON_URI}")`);
    }

    let lastToggleAt = 0;
    const onActivate = (e) => {
      if (e?.type === "click" && typeof e.button === "number" && e.button !== 0) return;
      const ownerWin = doc?.defaultView || fallbackWin;
      if (ownerWin?.document?.documentElement?.hasAttribute?.("customizing")) return;
      const now = Date.now();
      if (now - lastToggleAt < 180) return;
      lastToggleAt = now;
      e?.stopPropagation?.();
      this.toggleToolbarMediaPanel(ownerWin, btn);
      btn.blur?.();
    };
    btn.addEventListener?.("click", onActivate);
    btn.addEventListener?.("command", onActivate);
    return btn;
  },

  _ensureToolbarMediaButton(win) {
    if (!win || this._destroyed || !win.document) return null;
    const doc = win.document;
    const cui = getCustomizableUI(win, this._testDeps);

    if (cui && typeof cui.createWidget === "function") {
      try {
        const existingWidget = cui.getWidget?.(TOOLBAR_MEDIA_BTN_ID);
        const isApiWidget =
          existingWidget &&
          (cui.PROVIDER_API
            ? existingWidget.provider === cui.PROVIDER_API
            : existingWidget.type === "custom" || typeof existingWidget.onBuild === "function");
        if (!isApiWidget) {
          cui.createWidget({
            id: TOOLBAR_MEDIA_BTN_ID,
            type: "custom",
            removable: true,
            label: "Media Player",
            tooltiptext: "Media Player Controls",
            onBuild: (targetDoc) => this._buildToolbarMediaButtonNode(targetDoc, targetDoc?.defaultView || win),
          });
          this._cuiWidgetRegistered = true;
        }
        const srv = getServices(this._testDeps);
        if (!srv?.prefs?.getBoolPref?.("mozaika.toolbar.mediaWidgetPlaced", false)) {
          try {
            srv?.prefs?.setBoolPref?.("mozaika.toolbar.mediaWidgetPlaced", true);
          } catch (_) {}
        }
        const existing = doc.getElementById?.(TOOLBAR_MEDIA_BTN_ID);
        win.gMozaikaSpatial?.normalizeToolbarLayout?.();
        return existing || null;
      } catch (e) {
        console.warn("[MozaikaMediaManager] CustomizableUI createWidget fallback:", e);
      }
    }

    let btn = doc.getElementById?.(TOOLBAR_MEDIA_BTN_ID);
    if (!btn) {
      const navTarget =
        doc.getElementById?.("nav-bar-customization-target") ||
        doc.getElementById?.("nav-bar") ||
        doc.getElementById?.("navigator-toolbox");
      if (!navTarget) return null;
      btn = this._buildToolbarMediaButtonNode(doc, win);
      if (btn) {
        navTarget.appendChild?.(btn);
        win.gMozaikaSpatial?.normalizeToolbarLayout?.();
      }
    }
    return btn;
  },

  _resolveToolbarMediaDeck(win, snapshot) {
    if (!snapshot?.hasMedia || !Array.isArray(snapshot.sources)) {
      return { sources: [], activeSource: null };
    }
    const panelState = this._toolbarPanelStates.get(win);
    const activeSources = snapshot.sources.filter(
      (s) => s && (s.playbackState === "playing" || s.playbackState === "paused")
    );
    if (!activeSources.length) {
      return { sources: [], activeSource: null };
    }

    let deckSources = activeSources;
    if (deckSources.length > 4) {
      const keepIds = new Set();
      if (panelState?.selectedSourceId) keepIds.add(panelState.selectedSourceId);
      if (snapshot.activeSource?.id) keepIds.add(snapshot.activeSource.id);
      for (const s of deckSources) {
        if (keepIds.size >= 4) break;
        if (s.isPlaying) keepIds.add(s.id);
      }
      for (const s of deckSources) {
        if (keepIds.size >= 4) break;
        keepIds.add(s.id);
      }
      deckSources = deckSources.filter((s) => keepIds.has(s.id));
    }

    const activeCardSource =
      (panelState?.selectedSourceId &&
        deckSources.find((s) => s.id === panelState.selectedSourceId)) ||
      (snapshot.activeSource && deckSources.find((s) => s.id === snapshot.activeSource.id)) ||
      deckSources.find((s) => s.isPlaying) ||
      deckSources[0] ||
      null;

    return { sources: deckSources, activeSource: activeCardSource };
  },

  _ensureToolbarMediaPanel(win) {
    if (!win || this._destroyed || !win.document) return null;
    const doc = win.document;
    let panelState = this._toolbarPanelStates.get(win);
    if (panelState?.panelEl) {
      return panelState;
    }

    doc.getElementById?.(TOOLBAR_MEDIA_PANEL_ID)?.remove?.();

    const headingEl = createHtmlEl(doc, "span", {
      className: "mozaika-toolbar-media-heading",
      textContent: "Media Player",
    });
    const mixerBtnIcon = createMediaSvg(doc, "mixer", "mozaika-toolbar-media-mixer-svg");
    const mixerBtnLabel = createHtmlEl(doc, "span", { textContent: "Mixer" });
    const openMixerBtn = createHtmlEl(
      doc,
      "button",
      {
        id: "mozaika-media-open-mixer-btn",
        type: "button",
        className: "mozaika-toolbar-media-mixer-btn",
        title: "Open Per-Tab Volume Mixer",
        "aria-label": "Open Per-Tab Volume Mixer",
      },
      [mixerBtnIcon.svg, mixerBtnLabel]
    );
    const countEl = createHtmlEl(doc, "span", {
      className: "mozaika-toolbar-media-count",
      textContent: "Idle",
    });
    const headerRightEl = createHtmlEl(
      doc,
      "div",
      { className: "mozaika-toolbar-media-header-right" },
      [countEl, openMixerBtn]
    );
    const headerEl = createHtmlEl(doc, "div", { className: "mozaika-toolbar-media-header" }, [
      headingEl,
      headerRightEl,
    ]);

    const deckEl = createHtmlEl(
      doc,
      "div",
      { className: "mozaika-smc-deck mozaika-toolbar-media-deck" },
      []
    );
    const emptyIcon = createMediaSvg(doc, "music", "mozaika-toolbar-media-empty-svg");
    const emptyTitle = createHtmlEl(doc, "div", {
      className: "mozaika-toolbar-media-empty-title",
      textContent: "No active media tabs",
    });
    const emptySub = createHtmlEl(doc, "div", {
      className: "mozaika-toolbar-media-empty-sub",
      textContent: "Play audio or video in any tab to control it here.",
    });
    const emptyEl = createHtmlEl(doc, "div", { className: "mozaika-toolbar-media-empty" }, [
      emptyIcon.svg,
      emptyTitle,
      emptySub,
    ]);

    const shellEl = createHtmlEl(doc, "div", { className: "mozaika-toolbar-media-shell" }, [
      headerEl,
      deckEl,
      emptyEl,
    ]);

    const panelEl = createXulEl(
      doc,
      "panel",
      {
        id: TOOLBAR_MEDIA_PANEL_ID,
        type: "arrow",
        flip: "both",
        noautofocus: "true",
        consumeoutsideclicks: "true",
        className: "panel-no-padding mozaika-toolbar-media-panel",
      },
      [shellEl]
    );
    if (!panelEl) return null;

    const host = doc.getElementById?.("mainPopupSet") || doc.documentElement;
    host?.appendChild?.(panelEl);

    panelState = {
      win,
      isToolbarPanel: true,
      panelEl,
      cardEl: shellEl,
      deckEl,
      emptyEl,
      countEl,
      itemsBySourceId: new Map(),
      orderedIds: [],
      progressTimer: null,
      visible: false,
      sourceId: null,
      selectedSourceId: null,
      currentSource: null,
      isScrubbing: false,
      morphGen: 0,
      morphAnims: [],
    };
    this._toolbarPanelStates.set(win, panelState);

    panelEl.addEventListener?.("popupshown", () => {
      panelState.visible = true;
      this._renderToolbarMediaPanel(win, this._lastSnapshot || this.getStateSnapshot());
      if (panelState.currentSource?.isPlaying) {
        this._startSidebarProgressTimer(panelState);
      }
    });
    panelEl.addEventListener?.("popuphidden", () => {
      panelState.visible = false;
      this._stopSidebarProgressTimer(panelState);
      this._cancelDeckMorphAnimations(panelState);
    });

    openMixerBtn?.addEventListener?.("click", (e) => {
      e?.preventDefault?.();
      e?.stopPropagation?.();
      panelEl.hidePopup?.();
      const anchor =
        doc.getElementById?.(TOOLBAR_VOLUME_BTN_ID) ||
        doc.getElementById?.(TOOLBAR_MEDIA_BTN_ID) ||
        doc.getElementById?.("nav-bar");
      this.openVolumeMixerPanel(win, anchor);
    });

    deckEl?.addEventListener?.(
      "wheel",
      (e) => {
        if (!panelState.visible || panelState.orderedIds.length < 2) return;
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (!delta) return;
        e.preventDefault?.();
        e.stopPropagation?.();
        const curIdx = Math.max(0, panelState.orderedIds.indexOf(panelState.selectedSourceId));
        const nextIdx =
          (curIdx + (delta > 0 ? 1 : -1) + panelState.orderedIds.length) %
          panelState.orderedIds.length;
        const nextId = panelState.orderedIds[nextIdx];
        if (nextId && nextId !== panelState.selectedSourceId) {
          panelState.selectedSourceId = nextId;
          this.executeCommand({ id: nextId, action: "selectSource" });
        }
      },
      { passive: false }
    );

    return panelState;
  },

  _renderToolbarMediaPanel(win, snapshot) {
    const panelState = this._toolbarPanelStates.get(win);
    if (!panelState) return;
    const { sources, activeSource } = this._resolveToolbarMediaDeck(win, snapshot);
    const hasSources = Boolean(sources.length && activeSource);
    panelState.cardEl?.setAttribute?.("data-has-media", hasSources ? "true" : "false");
    if (panelState.emptyEl) panelState.emptyEl.hidden = hasSources;
    if (panelState.deckEl) panelState.deckEl.hidden = !hasSources;
    if (panelState.countEl) {
      if (!hasSources) {
        panelState.countEl.textContent = "Idle";
      } else {
        const playingCount = sources.filter((s) => s.isPlaying).length;
        panelState.countEl.textContent =
          playingCount > 0 ? `${sources.length} active · Playing` : `${sources.length} paused`;
      }
    }

    if (hasSources) {
      this._renderSidebarCardDeck(panelState, sources, activeSource);
    } else {
      this._stopSidebarProgressTimer(panelState);
      panelState.currentSource = null;
      panelState.sourceId = null;
      panelState.orderedIds = [];
      for (const item of panelState.itemsBySourceId.values()) {
        item.el?.remove?.();
      }
      panelState.itemsBySourceId.clear();
    }
  },

  _syncToolbarMediaControls(win, snapshot) {
    if (!win || win.closed || this._destroyed) return;
    const doc = win.document;
    const btn = doc?.getElementById?.(TOOLBAR_MEDIA_BTN_ID);
    const sources = Array.isArray(snapshot?.sources) ? snapshot.sources : [];
    const activeSources = sources.filter(
      (s) => s && (s.playbackState === "playing" || s.playbackState === "paused")
    );
    const isPlaying = activeSources.some((s) => Boolean(s.isPlaying));
    if (btn) {
      btn.setAttribute?.("data-has-media", activeSources.length > 0 ? "true" : "false");
      btn.setAttribute?.("data-playing", isPlaying ? "true" : "false");
      if (activeSources.length > 0 && snapshot?.activeSource?.title) {
        const prefix = isPlaying ? "Playing: " : "Paused: ";
        btn.setAttribute?.("tooltiptext", `${prefix}${snapshot.activeSource.title}`);
      } else {
        btn.setAttribute?.("tooltiptext", "Media Player Controls");
      }
    }
    const panelState = this._toolbarPanelStates.get(win);
    if (
      panelState &&
      (panelState.visible ||
        panelState.panelEl?.state === "open" ||
        panelState.panelEl?.state === "showing")
    ) {
      this._renderToolbarMediaPanel(win, snapshot);
    }
    const railPopState = this._railMediaPopoverStates.get(win);
    if (railPopState && railPopState.visible) {
      this._renderRailMediaPopover(win, snapshot);
    }
    this._syncVolumeMixerControls(win, snapshot);
  },

  _ensureRailMediaPopover(win) {
    if (!win || this._destroyed || !win.document) return null;
    const doc = win.document;
    let popState = this._railMediaPopoverStates.get(win);
    if (popState?.popEl) {
      return popState;
    }

    doc.getElementById?.(RAIL_MEDIA_POPOVER_ID)?.remove?.();

    const headingEl = createHtmlEl(doc, "span", {
      className: "mozaika-toolbar-media-heading",
      textContent: "Media Player",
    });
    const railMixerIcon = createMediaSvg(doc, "mixer", "mozaika-toolbar-media-mixer-svg");
    const railMixerLabel = createHtmlEl(doc, "span", { textContent: "Mixer" });
    const railMixerBtn = createHtmlEl(
      doc,
      "button",
      {
        type: "button",
        className: "mozaika-toolbar-media-mixer-btn mozaika-rail-media-open-mixer-btn",
        title: "Open Per-Tab Volume Mixer",
        "aria-label": "Open Per-Tab Volume Mixer",
      },
      [railMixerIcon.svg, railMixerLabel]
    );
    const countEl = createHtmlEl(doc, "span", {
      className: "mozaika-toolbar-media-count",
      textContent: "Idle",
    });
    const headerRightEl = createHtmlEl(
      doc,
      "div",
      { className: "mozaika-toolbar-media-header-right" },
      [countEl, railMixerBtn]
    );
    const headerEl = createHtmlEl(doc, "div", { className: "mozaika-toolbar-media-header" }, [
      headingEl,
      headerRightEl,
    ]);

    const deckEl = createHtmlEl(
      doc,
      "div",
      { className: "mozaika-smc-deck mozaika-toolbar-media-deck" },
      []
    );
    const emptyIcon = createMediaSvg(doc, "music", "mozaika-toolbar-media-empty-svg");
    const emptyTitle = createHtmlEl(doc, "div", {
      className: "mozaika-toolbar-media-empty-title",
      textContent: "No active media tabs",
    });
    const emptySub = createHtmlEl(doc, "div", {
      className: "mozaika-toolbar-media-empty-sub",
      textContent: "Play audio or video in any tab to control it here.",
    });
    const emptyEl = createHtmlEl(doc, "div", { className: "mozaika-toolbar-media-empty" }, [
      emptyIcon.svg,
      emptyTitle,
      emptySub,
    ]);

    const shellEl = createHtmlEl(doc, "div", { className: "mozaika-toolbar-media-shell" }, [
      headerEl,
      deckEl,
      emptyEl,
    ]);

    const popEl = createHtmlEl(
      doc,
      "div",
      {
        id: RAIL_MEDIA_POPOVER_ID,
        className: "mozaika-rail-floating-popover mozaika-rail-media-popover",
        hidden: "true",
      },
      [shellEl]
    );
    if (!popEl) return null;
    popEl.hidden = true;

    const host = doc.getElementById?.("main-window") || doc.documentElement;
    host?.appendChild?.(popEl);

    popState = {
      win,
      isToolbarPanel: true,
      isRailPopover: true,
      popEl,
      cardEl: shellEl,
      deckEl,
      emptyEl,
      countEl,
      itemsBySourceId: new Map(),
      orderedIds: [],
      progressTimer: null,
      openTimer: null,
      closeTimer: null,
      visible: false,
      pinned: false,
      hovered: false,
      sourceId: null,
      selectedSourceId: null,
      currentSource: null,
      isScrubbing: false,
      morphGen: 0,
      morphAnims: [],
      onDocMouseDown: null,
      onWinKeyDown: null,
    };
    this._railMediaPopoverStates.set(win, popState);

    popEl.addEventListener?.("mouseenter", () => {
      popState.hovered = true;
      if (popState.closeTimer) {
        win.clearTimeout?.(popState.closeTimer);
        popState.closeTimer = null;
      }
    });
    popEl.addEventListener?.("mouseleave", () => {
      popState.hovered = false;
      popState.isScrubbing = false;
      if (!popState.pinned) {
        this._scheduleRailMediaPopoverClose(win, 220);
      }
    });
    railMixerBtn?.addEventListener?.("click", (e) => {
      e?.preventDefault?.();
      e?.stopPropagation?.();
      const anchor =
        doc.getElementById?.("mozaika-tool-btn-mozaika-volume-mixer") ||
        doc.getElementById?.("mozaika-tools-trigger-btn") ||
        doc.getElementById?.(SIDEBAR_MEDIA_CARD_ID);
      this.closeRailMediaPopover(win, { force: true });
      this.openVolumeMixerPanel(win, anchor);
    });

    deckEl?.addEventListener?.(
      "wheel",
      (e) => {
        if (!popState.visible || popState.orderedIds.length < 2) return;
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (!delta) return;
        e.preventDefault?.();
        e.stopPropagation?.();
        const curIdx = Math.max(0, popState.orderedIds.indexOf(popState.selectedSourceId));
        const nextIdx =
          (curIdx + (delta > 0 ? 1 : -1) + popState.orderedIds.length) %
          popState.orderedIds.length;
        const nextId = popState.orderedIds[nextIdx];
        if (nextId && nextId !== popState.selectedSourceId) {
          popState.selectedSourceId = nextId;
          this.executeCommand({ id: nextId, action: "selectSource" });
        }
      },
      { passive: false }
    );

    popState.onDocMouseDown = (e) => {
      if (!popState.visible) return;
      const target = e?.target;
      const sidebarCard = doc.getElementById?.(SIDEBAR_MEDIA_CARD_ID);
      if (
        (popEl && popEl.contains?.(target)) ||
        (sidebarCard && sidebarCard.contains?.(target))
      ) {
        return;
      }
      this.closeRailMediaPopover(win, { force: true });
    };
    popState.onWinKeyDown = (e) => {
      if (e?.key === "Escape" && popState.visible) {
        this.closeRailMediaPopover(win, { force: true });
      }
    };
    doc.addEventListener?.("mousedown", popState.onDocMouseDown, true);
    win.addEventListener?.("keydown", popState.onWinKeyDown, true);

    return popState;
  },

  _renderRailMediaPopover(win, snapshot) {
    const popState = this._railMediaPopoverStates.get(win);
    if (!popState) return;
    const { sources, activeSource } = this._resolveToolbarMediaDeck(win, snapshot);
    const hasSources = Boolean(sources.length && activeSource);
    popState.cardEl?.setAttribute?.("data-has-media", hasSources ? "true" : "false");
    if (popState.emptyEl) popState.emptyEl.hidden = hasSources;
    if (popState.deckEl) popState.deckEl.hidden = !hasSources;
    if (popState.countEl) {
      if (!hasSources) {
        popState.countEl.textContent = "Idle";
      } else {
        const playingCount = sources.filter((s) => s.isPlaying).length;
        popState.countEl.textContent =
          playingCount > 0 ? `${sources.length} active · Playing` : `${sources.length} paused`;
      }
    }

    if (hasSources) {
      this._renderSidebarCardDeck(popState, sources, activeSource);
      if (popState.visible && popState.currentSource?.isPlaying) {
        this._startSidebarProgressTimer(popState);
      }
    } else {
      this._stopSidebarProgressTimer(popState);
      popState.currentSource = null;
      popState.sourceId = null;
      popState.orderedIds = [];
      for (const item of popState.itemsBySourceId.values()) {
        item.el?.remove?.();
      }
      popState.itemsBySourceId.clear();
      if (popState.visible && !popState.pinned) {
        this.closeRailMediaPopover(win, { force: true });
      }
    }
  },

  openRailMediaPopover(win, { pinned = false } = {}) {
    if (!win || this._destroyed) return false;
    const popState = this._ensureRailMediaPopover(win);
    if (!popState?.popEl) return false;

    if (popState.openTimer) {
      win.clearTimeout?.(popState.openTimer);
      popState.openTimer = null;
    }
    if (popState.closeTimer) {
      win.clearTimeout?.(popState.closeTimer);
      popState.closeTimer = null;
    }

    win.gMozaikaSpatial?.closeRailFolderPopover?.();
    win.gMozaikaSpatial?.closeRailSpacesPopover?.();
    win.gMozaikaSpatial?.hideRailAppPreview?.({ immediate: true });
    win.gMozaikaEssentials?.closeDrawerPopover?.();
    win.gMozaikaSpatial?.updateSidebarLiveWidthCSS?.();

    const latest = this._lastSnapshot || this.getStateSnapshot();
    popState.visible = true;
    if (pinned) popState.pinned = true;
    this._renderRailMediaPopover(win, latest);

    // Align with bottom media tile (vertical) or anchored top/bottom bar (horizontal)
    const sidebarCard = win.document?.getElementById?.(SIDEBAR_MEDIA_CARD_ID);
    const isHoriz =
      win.document?.documentElement?.getAttribute?.("mozaika-tabbar-axis") === "horizontal";
    if (isHoriz && win.gMozaikaSpatial?.positionFloatingPopoverToAnchor) {
      win.gMozaikaSpatial.positionFloatingPopoverToAnchor(popState.popEl, sidebarCard, {
        preferWidth: 312,
      });
    } else {
      popState.popEl.style.left = "";
      popState.popEl.style.right = "";
      popState.popEl.style.top = "";
      const cardRect = sidebarCard?.getBoundingClientRect?.();
      const winH = win.innerHeight || 900;
      if (cardRect && cardRect.bottom > 0 && winH > 0) {
        const bottomOffset = Math.max(12, Math.round(winH - cardRect.bottom));
        popState.popEl.style.bottom = `${bottomOffset}px`;
      }
    }

    popState.popEl.hidden = false;
    popState.popEl.removeAttribute?.("hidden");
    popState.popEl.setAttribute?.("open", "true");
    win.gMozaikaSpatial?.syncHorizontalPopupLock?.();
    return true;
  },

  closeRailMediaPopover(win, { force = false } = {}) {
    if (!win) return false;
    const popState = this._railMediaPopoverStates.get(win);
    if (!popState) return false;
    if (popState.openTimer) {
      win.clearTimeout?.(popState.openTimer);
      popState.openTimer = null;
    }
    if (popState.closeTimer) {
      win.clearTimeout?.(popState.closeTimer);
      popState.closeTimer = null;
    }
    if (!force && (popState.pinned || popState.hovered || popState.isScrubbing)) {
      return false;
    }
    popState.visible = false;
    popState.pinned = false;
    popState.hovered = false;
    popState.isScrubbing = false;
    this._stopSidebarProgressTimer(popState);
    this._cancelDeckMorphAnimations(popState);
    if (popState.popEl) {
      popState.popEl.hidden = true;
      popState.popEl.setAttribute?.("hidden", "true");
      popState.popEl.removeAttribute?.("open");
    }
    win.gMozaikaSpatial?.syncHorizontalPopupLock?.();
    return true;
  },

  toggleRailMediaPopover(win) {
    if (!win || this._destroyed) return false;
    const popState = this._railMediaPopoverStates.get(win);
    if (popState?.visible && popState.pinned) {
      this.closeRailMediaPopover(win, { force: true });
      return false;
    }
    return this.openRailMediaPopover(win, { pinned: true });
  },

  _scheduleRailMediaPopoverOpen(win, delayMs = 140) {
    if (!win || this._destroyed) return;
    const popState = this._ensureRailMediaPopover(win);
    if (!popState) return;
    if (popState.closeTimer) {
      win.clearTimeout?.(popState.closeTimer);
      popState.closeTimer = null;
    }
    if (popState.visible) return;
    if (popState.openTimer) return;
    popState.openTimer = win.setTimeout?.(() => {
      popState.openTimer = null;
      if (
        win.gMozaikaSpatial?.isAnyAxisStaticRailCollapsed?.() ||
        win.gMozaikaSpatial?.isVerticalTabsEnabled?.() === false
      ) {
        this.openRailMediaPopover(win, { pinned: false });
      }
    }, delayMs);
  },

  _scheduleRailMediaPopoverClose(win, delayMs = 240) {
    if (!win) return;
    const popState = this._railMediaPopoverStates.get(win);
    if (!popState) return;
    if (popState.openTimer) {
      win.clearTimeout?.(popState.openTimer);
      popState.openTimer = null;
    }
    if (!popState.visible || popState.pinned) return;
    if (popState.closeTimer) {
      win.clearTimeout?.(popState.closeTimer);
    }
    popState.closeTimer = win.setTimeout?.(() => {
      popState.closeTimer = null;
      this.closeRailMediaPopover(win, { force: false });
    }, delayMs);
  },

  _destroyRailMediaPopover(win) {
    const popState = this._railMediaPopoverStates.get(win);
    if (!popState) return;
    if (popState.openTimer) win.clearTimeout?.(popState.openTimer);
    if (popState.closeTimer) win.clearTimeout?.(popState.closeTimer);
    this._stopSidebarProgressTimer(popState);
    this._cancelDeckMorphAnimations(popState);
    if (popState.onDocMouseDown) {
      win.document?.removeEventListener?.("mousedown", popState.onDocMouseDown, true);
    }
    if (popState.onWinKeyDown) {
      win.removeEventListener?.("keydown", popState.onWinKeyDown, true);
    }
    popState.itemsBySourceId?.clear?.();
    try {
      popState.popEl?.remove?.();
    } catch (_) {}
    this._railMediaPopoverStates.delete(win);
  },

  toggleToolbarMediaPanel(win, anchorBtn = null) {
    if (!win || this._destroyed) return false;
    const panelState = this._ensureToolbarMediaPanel(win);
    if (!panelState?.panelEl) return false;
    const panel = panelState.panelEl;
    const isOpen =
      panel.state === "open" ||
      panel.state === "showing" ||
      panel.getAttribute?.("panelopen") === "true";

    if (isOpen) {
      panel.hidePopup?.();
      return false;
    }

    const latest = this._lastSnapshot || this.getStateSnapshot();
    panelState.visible = true;
    this._renderToolbarMediaPanel(win, latest);
    const anchor =
      anchorBtn ||
      win.document?.getElementById?.(TOOLBAR_MEDIA_BTN_ID) ||
      win.document?.getElementById?.("nav-bar");
    panel.openPopup?.(anchor, "bottomright topright", 0, 4, false, false);
    if (panelState.currentSource?.isPlaying) {
      this._startSidebarProgressTimer(panelState);
    }
    return true;
  },

  _destroyToolbarPanel(win) {
    this._destroyVolumeMixerPanel(win);
    const panelState = this._toolbarPanelStates.get(win);
    if (panelState) {
      this._stopSidebarProgressTimer(panelState);
      this._cancelDeckMorphAnimations(panelState);
      panelState.itemsBySourceId?.clear?.();
      try {
        panelState.panelEl?.remove?.();
      } catch (_) {}
      this._toolbarPanelStates.delete(win);
    }
    try {
      const cui = getCustomizableUI(win, this._testDeps);
      if (!cui) {
        win?.document?.getElementById?.(TOOLBAR_MEDIA_BTN_ID)?.remove?.();
      }
    } catch (_) {}
  },

  _destroyAllToolbarPanels() {
    for (const win of Array.from(this._trackedWindows)) {
      this._destroyToolbarPanel(win);
      this._destroyRailMediaPopover(win);
    }
    try {
      if (this._cuiWidgetRegistered || this._volumeCuiWidgetRegistered) {
        const srv = getServices(this._testDeps);
        const anyWin = collectBrowserWindows(srv)[0] || null;
        const cui = getCustomizableUI(anyWin, this._testDeps);
        if (this._cuiWidgetRegistered) {
          cui?.destroyWidget?.(TOOLBAR_MEDIA_BTN_ID);
          this._cuiWidgetRegistered = false;
        }
        if (this._volumeCuiWidgetRegistered) {
          cui?.destroyWidget?.(TOOLBAR_VOLUME_BTN_ID);
          this._volumeCuiWidgetRegistered = false;
        }
      }
    } catch (_) {}
  },

  /* ==========================================================================
   * Dedicated Per-Tab Volume Mixer Tool Button & Floating Menu Panel
   * ========================================================================== */

  _buildToolbarVolumeMixerButtonNode(doc, fallbackWin) {
    if (!doc) return null;
    const isXulDoc = typeof doc.createXULElement === "function";
    const btn = isXulDoc
      ? createXulEl(doc, "toolbarbutton", {
          id: TOOLBAR_VOLUME_BTN_ID,
          className: "toolbarbutton-1 chromeclass-toolbar-additional mozaika-native-toolbar-btn",
          label: "Volume Mixer",
          tooltiptext: "Per-Tab Volume Mixer",
          removable: "true",
          overflows: "true",
          "data-has-custom-volume": "false",
          "data-playing": "false",
        })
      : createHtmlEl(doc, "button", {
          id: TOOLBAR_VOLUME_BTN_ID,
          type: "button",
          className: "toolbarbutton-1 chromeclass-toolbar-additional mozaika-native-toolbar-btn",
          title: "Per-Tab Volume Mixer",
          "aria-label": "Volume Mixer",
          "data-has-custom-volume": "false",
          "data-playing": "false",
        });
    if (!btn) return null;

    if (!isXulDoc) {
      const svg = createMediaSvg(doc, "mixer", "mozaika-native-toolbar-svg");
      const iconWrap = createHtmlEl(doc, "span", { className: "mozaika-native-toolbar-icon" }, [
        svg.svg,
      ]);
      btn.appendChild?.(iconWrap);
    } else if (btn.style) {
      btn.style.setProperty("list-style-image", `url("${TOOLBAR_VOLUME_ICON_URI}")`);
    }

    let lastToggleAt = 0;
    const onActivate = (e) => {
      if (e?.type === "click" && typeof e.button === "number" && e.button !== 0) return;
      const ownerWin = doc?.defaultView || fallbackWin;
      if (ownerWin?.document?.documentElement?.hasAttribute?.("customizing")) return;
      const now = Date.now();
      if (now - lastToggleAt < 180) return;
      lastToggleAt = now;
      e?.stopPropagation?.();
      this.toggleVolumeMixerPanel(ownerWin, btn);
      btn.blur?.();
    };
    btn.addEventListener?.("click", onActivate);
    btn.addEventListener?.("command", onActivate);
    return btn;
  },

  _ensureToolbarVolumeMixerButton(win) {
    if (!win || this._destroyed || !win.document) return null;
    const doc = win.document;
    const cui = getCustomizableUI(win, this._testDeps);

    if (cui && typeof cui.createWidget === "function") {
      try {
        const existingWidget = cui.getWidget?.(TOOLBAR_VOLUME_BTN_ID);
        const isApiWidget =
          existingWidget &&
          (cui.PROVIDER_API
            ? existingWidget.provider === cui.PROVIDER_API
            : existingWidget.type === "custom" || typeof existingWidget.onBuild === "function");
        if (!isApiWidget) {
          cui.createWidget({
            id: TOOLBAR_VOLUME_BTN_ID,
            type: "custom",
            removable: true,
            label: "Volume Mixer",
            tooltiptext: "Per-Tab Volume Mixer",
            onBuild: (targetDoc) =>
              this._buildToolbarVolumeMixerButtonNode(targetDoc, targetDoc?.defaultView || win),
          });
          this._volumeCuiWidgetRegistered = true;
        }
        const existing = doc.getElementById?.(TOOLBAR_VOLUME_BTN_ID);
        win.gMozaikaSpatial?.normalizeToolbarLayout?.();
        return existing || null;
      } catch (e) {
        console.warn("[MozaikaMediaManager] VolumeMixer CustomizableUI fallback:", e);
      }
    }

    let btn = doc.getElementById?.(TOOLBAR_VOLUME_BTN_ID);
    if (!btn) {
      const navTarget =
        doc.getElementById?.("nav-bar-customization-target") ||
        doc.getElementById?.("nav-bar") ||
        doc.getElementById?.("navigator-toolbox");
      if (!navTarget) return null;
      btn = this._buildToolbarVolumeMixerButtonNode(doc, win);
      if (btn) {
        navTarget.appendChild?.(btn);
        win.gMozaikaSpatial?.normalizeToolbarLayout?.();
      }
    }
    return btn;
  },

  getVolumeMixerTabs(win) {
    if (!win?.gBrowser?.tabs) return [];
    const activeTab = win.gBrowser.selectedTab || null;
    const rawTabs = Array.from(win.gBrowser.tabs);
    const items = [];

    rawTabs.forEach((tab, index) => {
      if (!isTabLoaded(tab)) return;
      const browser = tab.linkedBrowser;
      const ctrl = browser?.browsingContext?.mediaController || null;
      const isActiveMedia = isControllerControllable(ctrl);
      const playbackState = ctrl ? formatPlaybackState(ctrl) : "none";
      const isPlaying = playbackState === "playing" || Boolean(ctrl?.isPlaying);
      const isAudible = Boolean(
        isPlaying ||
          ctrl?.isAudible ||
          tab.soundPlaying ||
          tab.hasAttribute?.("soundplaying") ||
          browser?.audioPlaying
      );
      const isMuted = Boolean(
        ctrl?.isMuted || tab.muted || tab.hasAttribute?.("muted") || browser?.audioMuted
      );
      const volume = this.getTabVolume(tab);
      const uriSpec = String(browser?.currentURI?.spec || "").trim();
      const host = extractDomainLabel(uriSpec) || "";
      const title = String(
        tab.getAttribute?.("label") || tab.label || browser?.contentTitle || host || "New Tab"
      ).trim();

      let rawFavicon = "";
      try {
        rawFavicon = String(tab.image || tab.getAttribute?.("image") || win.gBrowser?.getIcon?.(tab) || "").trim();
      } catch (_) {}
      const faviconDataUri = rawFavicon
        ? normalizeArtworkUrlSync(rawFavicon, () => this.scheduleRefresh(40), this._testDeps)
        : "";

      const isCustomVolume = volume < 0.995 || isMuted;
      const priority = isPlaying || isAudible ? 0 : isActiveMedia || isCustomVolume ? 1 : 2;
      items.push({
        key: this._getTabVolumeKey(tab),
        index,
        priority,
        tab,
        title,
        host,
        faviconDataUri,
        volume,
        volumePct: isMuted ? 0 : Math.round(volume * 100),
        isMuted,
        isPlaying,
        isAudible,
        hasMedia: isActiveMedia,
        isSelected: tab === activeTab,
        isCustomVolume,
      });
    });

    items.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      if (a.isSelected !== b.isSelected && a.priority === 2 && b.priority === 2) {
        return a.isSelected ? -1 : 1;
      }
      return a.index - b.index;
    });
    return items;
  },

  _ensureVolumeMixerPanel(win) {
    if (!win || this._destroyed || !win.document) return null;
    const doc = win.document;
    let state = this._volumeMixerPanelStates.get(win);
    if (state?.panelEl) {
      return state;
    }

    doc.getElementById?.(VOLUME_MIXER_PANEL_ID)?.remove?.();

    const headingEl = createHtmlEl(doc, "span", {
      className: "mozaika-vmx-heading",
      textContent: "Volume Mixer",
    });
    const summaryEl = createHtmlEl(doc, "span", {
      className: "mozaika-vmx-summary",
      textContent: "All tabs",
    });
    const titleGroup = createHtmlEl(doc, "div", { className: "mozaika-vmx-title-group" }, [
      headingEl,
      summaryEl,
    ]);
    const resetIcon = createMediaSvg(doc, "reset", "mozaika-vmx-reset-svg");
    const resetText = createHtmlEl(doc, "span", { textContent: "Reset all" });
    const resetAllBtn = createHtmlEl(
      doc,
      "button",
      {
        type: "button",
        className: "mozaika-vmx-reset-all",
        title: "Reset every tab to 100% and unmute",
      },
      [resetIcon.svg, resetText]
    );
    const headerEl = createHtmlEl(doc, "div", { className: "mozaika-vmx-header" }, [
      titleGroup,
      resetAllBtn,
    ]);

    const listEl = createHtmlEl(doc, "div", { className: "mozaika-vmx-list" }, []);
    const emptyEl = createHtmlEl(
      doc,
      "div",
      { className: "mozaika-vmx-empty", hidden: true },
      [
        createHtmlEl(doc, "div", {
          className: "mozaika-vmx-empty-title",
          textContent: "No loaded tabs",
        }),
      ]
    );

    const shellEl = createHtmlEl(doc, "div", { className: "mozaika-vmx-shell" }, [
      headerEl,
      listEl,
      emptyEl,
    ]);

    const panelEl = createXulEl(
      doc,
      "panel",
      {
        id: VOLUME_MIXER_PANEL_ID,
        type: "arrow",
        flip: "both",
        noautofocus: "true",
        consumeoutsideclicks: "true",
        className: "panel-no-padding mozaika-volume-mixer-panel",
      },
      [shellEl]
    );
    if (!panelEl) return null;

    const host = doc.getElementById?.("mainPopupSet") || doc.documentElement;
    host?.appendChild?.(panelEl);

    state = {
      win,
      panelEl,
      shellEl,
      summaryEl,
      resetAllBtn,
      listEl,
      emptyEl,
      rowMap: new Map(),
      visible: false,
      draggingKey: null,
    };
    this._volumeMixerPanelStates.set(win, state);

    resetAllBtn.addEventListener?.("click", (e) => {
      e?.preventDefault?.();
      e?.stopPropagation?.();
      this.resetAllTabVolumes(win);
      this._renderVolumeMixerPanel(win);
    });

    panelEl.addEventListener?.("popupshown", () => {
      state.visible = true;
      this._renderVolumeMixerPanel(win);
    });
    panelEl.addEventListener?.("popuphidden", () => {
      state.visible = false;
      state.draggingKey = null;
    });

    return state;
  },

  _renderVolumeMixerPanel(win) {
    const state = this._volumeMixerPanelStates.get(win);
    if (!state) return;
    const doc = win.document;
    const tabs = this.getVolumeMixerTabs(win);

    const playingCount = tabs.filter((t) => t.isPlaying || t.isAudible).length;
    const customCount = tabs.filter((t) => t.isCustomVolume).length;
    if (state.summaryEl) {
      state.summaryEl.textContent =
        playingCount > 0
          ? `${playingCount} playing · ${tabs.length} ${tabs.length === 1 ? "tab" : "tabs"}`
          : `${tabs.length} ${tabs.length === 1 ? "tab" : "tabs"}`;
    }
    if (state.resetAllBtn) {
      state.resetAllBtn.disabled = customCount === 0;
    }

    if (state.emptyEl) state.emptyEl.hidden = tabs.length > 0;
    if (state.listEl) state.listEl.hidden = tabs.length === 0;

    if (state.draggingKey) {
      for (const item of tabs) {
        const entry = state.rowMap.get(item.key);
        if (!entry || item.key === state.draggingKey) continue;
        entry.sliderEl.value = String(item.volumePct);
        entry.sliderEl.style?.setProperty?.("--mozaika-vmx-pct", `${item.volumePct}%`);
        entry.pctBtn.textContent = item.isMuted ? "Muted" : `${item.volumePct}%`;
        entry.muteBtn.setAttribute?.("data-muted", item.isMuted ? "true" : "false");
      }
      return;
    }

    state.rowMap.clear();
    if (state.listEl) {
      if (typeof state.listEl.replaceChildren === "function") {
        state.listEl.replaceChildren();
      } else {
        state.listEl.textContent = "";
      }
    }

    for (const item of tabs) {
      const row = createHtmlEl(doc, "div", {
        className: "mozaika-vmx-row",
        "data-tab-key": item.key,
        "data-playing": item.isPlaying || item.isAudible ? "true" : "false",
        "data-muted": item.isMuted ? "true" : "false",
        "data-selected": item.isSelected ? "true" : "false",
      });

      const faviconEl = item.faviconDataUri
        ? createHtmlEl(doc, "img", {
            className: "mozaika-vmx-favicon",
            src: item.faviconDataUri,
            alt: "",
            draggable: "false",
          })
        : createHtmlEl(doc, "span", { className: "mozaika-vmx-favicon-fallback" });

      const titleSpan = createHtmlEl(doc, "span", {
        className: "mozaika-vmx-title",
        textContent: item.title,
      });
      const textMetaChildren = [titleSpan];
      if (item.host) {
        textMetaChildren.push(
          createHtmlEl(doc, "span", {
            className: "mozaika-vmx-host",
            textContent: item.host,
          })
        );
      }
      const tabTextCol = createHtmlEl(
        doc,
        "span",
        { className: "mozaika-vmx-tab-meta" },
        textMetaChildren
      );

      const tabBtn = createHtmlEl(
        doc,
        "button",
        {
          type: "button",
          className: "mozaika-vmx-tab-btn",
          title: `Switch to ${item.title}`,
        },
        [faviconEl, tabTextCol]
      );

      const rowTopChildren = [tabBtn];
      if (item.isPlaying || item.isAudible) {
        rowTopChildren.push(
          createHtmlEl(doc, "span", {
            className: "mozaika-vmx-badge",
            textContent: "Playing",
          })
        );
      } else if (item.hasMedia) {
        rowTopChildren.push(
          createHtmlEl(doc, "span", {
            className: "mozaika-vmx-badge is-paused",
            textContent: "Paused",
          })
        );
      }

      const pctBtn = createHtmlEl(doc, "button", {
        type: "button",
        className: "mozaika-vmx-pct",
        textContent: item.isMuted ? "Muted" : `${item.volumePct}%`,
        title: "Click to reset volume to 100%",
      });
      rowTopChildren.push(pctBtn);

      const topRow = createHtmlEl(doc, "div", { className: "mozaika-vmx-row-top" }, rowTopChildren);

      const muteIcon = createMediaSvg(
        doc,
        item.isMuted || item.volumePct === 0 ? "muteOn" : "muteOff",
        "mozaika-vmx-mute-svg"
      );
      const muteBtn = createHtmlEl(
        doc,
        "button",
        {
          type: "button",
          className: "mozaika-vmx-mute-btn",
          "data-muted": item.isMuted ? "true" : "false",
          "aria-label": item.isMuted ? "Unmute tab" : "Mute tab",
          title: item.isMuted ? "Unmute tab" : "Mute tab",
        },
        [muteIcon.svg]
      );

      const sliderEl = createHtmlEl(doc, "input", {
        type: "range",
        className: "mozaika-vmx-slider",
        min: "0",
        max: "100",
        step: "1",
        value: String(item.volumePct),
        "aria-label": `Volume for ${item.title}`,
      });
      sliderEl.style?.setProperty?.("--mozaika-vmx-pct", `${item.volumePct}%`);

      const controlsRow = createHtmlEl(doc, "div", { className: "mozaika-vmx-row-controls" }, [
        muteBtn,
        sliderEl,
      ]);

      row.appendChild?.(topRow);
      row.appendChild?.(controlsRow);
      state.listEl?.appendChild?.(row);
      state.rowMap.set(item.key, { row, sliderEl, pctBtn, muteBtn, muteIcon });

      tabBtn.addEventListener?.("click", (e) => {
        e?.preventDefault?.();
        e?.stopPropagation?.();
        try {
          const spatial = win.gMozaikaSpatial;
          if (
            spatial &&
            typeof spatial.getTabWorkspaceId === "function" &&
            typeof spatial.getActiveWorkspaceId === "function" &&
            typeof spatial.switchWorkspace === "function"
          ) {
            const tabWsId = spatial.getTabWorkspaceId(item.tab);
            if (tabWsId && tabWsId !== spatial.getActiveWorkspaceId()) {
              spatial.switchWorkspace(tabWsId, { selectedTabOverride: item.tab });
            }
          }
          if (win.gBrowser && win.gBrowser.selectedTab !== item.tab) {
            win.gBrowser.selectedTab = item.tab;
          }
          win.focus?.();
        } catch (_) {}
      });

      muteBtn.addEventListener?.("click", (e) => {
        e?.preventDefault?.();
        e?.stopPropagation?.();
        this.toggleTabMute(item.tab);
      });

      pctBtn.addEventListener?.("click", (e) => {
        e?.preventDefault?.();
        e?.stopPropagation?.();
        this.resetTabVolume(item.tab);
      });

      const endRowDrag = () => {
        if (state.draggingKey === item.key) {
          state.draggingKey = null;
          this._renderVolumeMixerPanel(win);
        }
        sliderEl.blur?.();
      };
      sliderEl.addEventListener?.("pointerdown", (e) => {
        e?.stopPropagation?.();
        state.draggingKey = item.key;
      });
      sliderEl.addEventListener?.("mousedown", (e) => {
        e?.stopPropagation?.();
        state.draggingKey = item.key;
      });
      sliderEl.addEventListener?.("input", () => {
        state.draggingKey = item.key;
        const val = Math.max(0, Math.min(100, Math.round(Number(sliderEl.value) || 0)));
        sliderEl.style?.setProperty?.("--mozaika-vmx-pct", `${val}%`);
        pctBtn.textContent = val === 0 ? "Muted" : `${val}%`;
        row.setAttribute?.("data-muted", val === 0 ? "true" : "false");
        muteBtn.setAttribute?.("data-muted", val === 0 ? "true" : "false");
        muteIcon.path?.setAttribute?.(
          "d",
          val === 0 ? SIDEBAR_MEDIA_SVG_PATHS.muteOn : SIDEBAR_MEDIA_SVG_PATHS.muteOff
        );
        this.setTabVolume(item.tab, val / 100, { syncMute: true, refresh: true });
      });
      sliderEl.addEventListener?.("change", endRowDrag);
      sliderEl.addEventListener?.("pointerup", endRowDrag);
      sliderEl.addEventListener?.("mouseup", endRowDrag);
    }
  },

  _syncVolumeMixerControls(win, snapshot) {
    if (!win || win.closed || this._destroyed) return;
    const doc = win.document;
    const btn = doc?.getElementById?.(TOOLBAR_VOLUME_BTN_ID);
    const tabs = Array.from(win.gBrowser?.tabs || []);
    const hasCustom = tabs.some(
      (t) =>
        isTabLoaded(t) &&
        (this.getTabVolume(t) < 0.995 || Boolean(t.muted || t.linkedBrowser?.audioMuted))
    );
    const isPlaying = Boolean(snapshot?.sources?.some?.((s) => s?.isPlaying));
    if (btn) {
      btn.setAttribute?.("data-has-custom-volume", hasCustom ? "true" : "false");
      btn.setAttribute?.("data-playing", isPlaying ? "true" : "false");
    }

    const toolTrayBtn = doc?.getElementById?.("mozaika-tool-btn-mozaika-volume-mixer");
    if (toolTrayBtn) {
      toolTrayBtn.setAttribute?.("data-has-custom-volume", hasCustom ? "true" : "false");
    }

    const panelState = this._volumeMixerPanelStates.get(win);
    if (
      panelState &&
      (panelState.visible ||
        panelState.panelEl?.state === "open" ||
        panelState.panelEl?.state === "showing")
    ) {
      this._renderVolumeMixerPanel(win);
    }
  },

  openVolumeMixerPanel(win, anchorBtn = null) {
    if (!win || this._destroyed) return false;
    const state = this._ensureVolumeMixerPanel(win);
    if (!state?.panelEl) return false;

    const anchor =
      anchorBtn ||
      win.document?.getElementById?.(TOOLBAR_VOLUME_BTN_ID) ||
      win.document?.getElementById?.("mozaika-tools-trigger-btn") ||
      win.document?.getElementById?.(TOOLBAR_MEDIA_BTN_ID) ||
      win.document?.getElementById?.("nav-bar");

    state.visible = true;
    this._renderVolumeMixerPanel(win);

    const isInSidebar = Boolean(
      anchor?.closest?.("#sidebar-main, #sidebar-container, #vertical-tabs") ||
        anchor?.id === "mozaika-tools-trigger-btn" ||
        anchor?.id === "mozaika-tool-btn-mozaika-volume-mixer"
    );
    const position = isInSidebar
      ? win.document?.documentElement?.getAttribute?.("mozaika-sidebar-right") === "true"
        ? "topleft topright"
        : "topright topleft"
      : "bottomright topright";
    state.panelEl.openPopup?.(anchor, position, 0, isInSidebar ? 0 : 4, false, false);
    return true;
  },

  closeVolumeMixerPanel(win) {
    if (!win) return false;
    const state = this._volumeMixerPanelStates.get(win);
    if (!state?.panelEl) return false;
    state.visible = false;
    state.draggingKey = null;
    state.panelEl.hidePopup?.();
    return true;
  },

  toggleVolumeMixerPanel(win, anchorBtn = null) {
    if (!win || this._destroyed) return false;
    const state = this._ensureVolumeMixerPanel(win);
    if (!state?.panelEl) return false;
    const panel = state.panelEl;
    const isOpen =
      panel.state === "open" ||
      panel.state === "showing" ||
      panel.getAttribute?.("panelopen") === "true" ||
      state.visible;
    if (isOpen) {
      this.closeVolumeMixerPanel(win);
      return false;
    }
    return this.openVolumeMixerPanel(win, anchorBtn);
  },

  _destroyVolumeMixerPanel(win) {
    const state = this._volumeMixerPanelStates.get(win);
    if (state) {
      state.visible = false;
      state.draggingKey = null;
      state.rowMap?.clear?.();
      try {
        state.panelEl?.remove?.();
      } catch (_) {}
      this._volumeMixerPanelStates.delete(win);
    }
    try {
      const cui = getCustomizableUI(win, this._testDeps);
      if (!cui) {
        win?.document?.getElementById?.(TOOLBAR_VOLUME_BTN_ID)?.remove?.();
      }
    } catch (_) {}
  },
};
