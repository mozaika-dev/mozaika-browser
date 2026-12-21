/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { mountSearchBar } from "./mozaika-search.mjs";
import { createWidgetManager } from "./mozaika-widgets.mjs";
import {
  createWallpaperEngine,
  WALLPAPER_EFFECTS,
  WALLPAPER_EFFECT_INTENSITIES,
  WALLPAPER_EFFECT_SIZES,
  WALLPAPER_EFFECT_WINDS,
  normalizeWallpaperEffectConfig,
} from "./mozaika-wallpaper-engine.mjs";

export const GRID_PRESETS = Object.freeze({
  "4x4": { id: "4x4", cols: 4, rows: 4, label: "4×4 Large" },
  "5x4": { id: "5x4", cols: 5, rows: 4, label: "5×4 Balanced" },
  "6x4": { id: "6x4", cols: 6, rows: 4, label: "6×4 Compact" },
  "7x5": { id: "7x5", cols: 7, rows: 5, label: "7×5 Dense" },
  "9x7": { id: "9x7", cols: 9, rows: 7, label: "9×7 Centered" },
});

const PRESET_DENSITY_PROFILES = Object.freeze({
  "4x4": {
    targetCellW: 196,
    targetCellH: 170,
    minCellW: 112,
    minCellH: 102,
    minCols: 2,
    maxCols: 12,
    minRows: 2,
    maxRows: 6,
  },
  "5x4": {
    targetCellW: 152,
    targetCellH: 146,
    minCellW: 96,
    minCellH: 94,
    minCols: 2,
    maxCols: 14,
    minRows: 2,
    maxRows: 7,
  },
  "6x4": {
    targetCellW: 132,
    targetCellH: 128,
    minCellW: 86,
    minCellH: 88,
    minCols: 2,
    maxCols: 16,
    minRows: 2,
    maxRows: 8,
  },
  "7x5": {
    targetCellW: 114,
    targetCellH: 112,
    minCellW: 78,
    minCellH: 80,
    minCols: 2,
    maxCols: 18,
    minRows: 2,
    maxRows: 9,
  },
  "9x7": {
    targetCellW: 96,
    targetCellH: 82,
    minCellW: 66,
    minCellH: 64,
    minCols: 3,
    maxCols: 21,
    minRows: 3,
    maxRows: 11,
    forceOddCols: true,
    forceOddRows: true,
  },
});

export const ICON_SIZES = Object.freeze(["small", "medium", "large"]);
export const SEARCH_POSITIONS = Object.freeze(["top", "bottom"]);

export const FALLBACK_APP_ICON =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#818cf8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><line x1="3.6" y1="9" x2="20.4" y2="9"/><line x1="3.6" y1="15" x2="20.4" y2="15"/><path d="M11.5 3a17 17 0 0 0 0 18"/><path d="M12.5 3a17 17 0 0 1 0 18"/></svg>`
  );

const DEFAULT_COLOR_PALETTES = [
  { id: "pure-black", name: "Pure Black", seed: "#000000", group: "default" },
  { id: "pure-white", name: "Pure White", seed: "#ffffff", group: "default" },
  { id: "ocean-blue", name: "Ocean Blue", seed: "#3b82f6", group: "color" },
  { id: "indigo", name: "Indigo", seed: "#6366f1", group: "color" },
  { id: "lavender", name: "Lavender", seed: "#a855f7", group: "color" },
  { id: "rose", name: "Rose", seed: "#f43f5e", group: "color" },
  { id: "coral", name: "Coral", seed: "#ef4444", group: "color" },
  { id: "amber", name: "Amber", seed: "#f59e0b", group: "color" },
  { id: "sage", name: "Sage", seed: "#10b981", group: "color" },
  { id: "teal", name: "Teal", seed: "#14b8a6", group: "color" },
];

const DEFAULT_SOLID_WALLPAPERS = [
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

const VARIANTS = [
  { id: "tonalSpot", name: "Tonal" },
  { id: "vibrant", name: "Vibrant" },
  { id: "expressive", name: "Expressive" },
  { id: "neutral", name: "Neutral" },
  { id: "lighter", name: "Lighter" },
];

// ============================================================================
// Bridge Contract (MozaikaHome:Request / Response / Event)
// ============================================================================

let _nextRequestId = 1;
const _pendingRequests = new Map();
const _subscribers = new Set();
let _bridgeBound = false;

function ensureBridgeListeners() {
  if (_bridgeBound || typeof window === "undefined") return;
  _bridgeBound = true;

  window.addEventListener("MozaikaHome:Response", (event) => {
    const detail = event?.detail;
    if (!detail || !detail.id) return;
    const pending = _pendingRequests.get(detail.id);
    if (!pending) return;
    _pendingRequests.delete(detail.id);
    clearTimeout(pending.timer);
    if (detail.ok) {
      pending.resolve(detail.data);
    } else {
      pending.reject(new Error(detail.error || `Request "${pending.action}" failed`));
    }
  });

  window.addEventListener("MozaikaHome:Event", (event) => {
    const detail = event?.detail;
    if (!detail || !detail.type) return;
    const payload = { type: detail.type, data: detail.data };
    for (const fn of _subscribers) {
      try {
        fn(payload);
      } catch (err) {
        console.warn("[MozaikaHome] Subscriber error:", err);
      }
    }
  });
}

/**
 * Sends a structured RPC request to MozaikaNewTabParent via MozaikaNewTabChild.
 */
export function request(action, data = {}, timeoutOrOpts = 15000) {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("MozaikaHome bridge requires a window context"));
  }
  ensureBridgeListeners();

  const timeoutMs =
    typeof timeoutOrOpts === "number"
      ? timeoutOrOpts
      : Number(timeoutOrOpts?.timeoutMs || 15000);

  const id = `mh-${_nextRequestId++}-${Date.now().toString(36)}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      _pendingRequests.delete(id);
      reject(new Error(`MozaikaHome request "${action}" timed out`));
    }, timeoutMs);

    _pendingRequests.set(id, { resolve, reject, timer, action });
    window.dispatchEvent(
      new CustomEvent("MozaikaHome:Request", {
        detail: { id, action, data: data ?? {} },
      })
    );
  });
}

/**
 * Subscribes to live push events ("ThemeUpdated", "EssentialsUpdated",
 * "HomeStateUpdated", "EnginesUpdated", "WidgetsUpdated") from Parent.
 */
export function subscribe(fn) {
  if (typeof fn !== "function") {
    return () => {};
  }
  ensureBridgeListeners();
  _subscribers.add(fn);
  return () => {
    _subscribers.delete(fn);
  };
}

export const bridge = Object.freeze({ request, subscribe });

if (typeof window !== "undefined") {
  ensureBridgeListeners();
}

// ============================================================================
// Pure Grid, Collision, Reflow & Folder Data Model Helpers
// ============================================================================

export function makeId(prefix = "item") {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function getGridDimensions(preset = "5x4") {
  const def = GRID_PRESETS[preset] || GRID_PRESETS["5x4"];
  return { cols: def.cols, rows: def.rows };
}

function snapToOddGridCount(rawIdeal, minBound, maxBound) {
  const hi = Math.max(1, maxBound);
  if (hi < 3) return hi;
  const maxOdd = hi % 2 === 1 ? hi : hi - 1;
  const minEvenSafe = Math.max(3, minBound);
  const minOdd = Math.min(maxOdd, minEvenSafe % 2 === 1 ? minEvenSafe : minEvenSafe + 1);
  const nearestOdd = 2 * Math.round((rawIdeal - 1) / 2) + 1;
  return Math.max(minOdd, Math.min(maxOdd, nearestOdd));
}

export function computeResponsiveGridDimensions(
  preset = "5x4",
  viewportWidth = 0,
  viewportHeight = 0,
  iconSize = "medium"
) {
  const validPreset = GRID_PRESETS[preset] ? preset : "5x4";
  const base = getGridDimensions(validPreset);
  const profile = PRESET_DENSITY_PROFILES[validPreset] || PRESET_DENSITY_PROFILES["5x4"];

  const w = Number(viewportWidth) || 0;
  const h = Number(viewportHeight) || 0;
  if (w <= 0 || h <= 0) {
    return {
      cols: base.cols,
      rows: base.rows,
      cellWidth: validPreset === "9x7" ? 96 : 148,
      cellHeight: validPreset === "9x7" ? 84 : 140,
      gapX: validPreset === "9x7" ? 10 : 14,
      gapY: validPreset === "9x7" ? 10 : 12,
      minRowHeight: validPreset === "9x7" ? 64 : 92,
    };
  }

  const iconDelta = iconSize === "large" ? 14 : iconSize === "small" ? -8 : 0;
  const effTargetW = Math.max(80, profile.targetCellW + iconDelta);
  const effTargetH = Math.max(76, profile.targetCellH + iconDelta);
  const effMinW = Math.max(64, profile.minCellW + Math.max(0, iconDelta));
  const effMinH = Math.max(62, profile.minCellH + Math.max(0, iconDelta));

  const padX = Math.max(8, Math.min(18, Math.round(w * 0.012)));
  const padY = Math.max(6, Math.min(14, Math.round(h * 0.011)));
  const innerW = Math.max(160, w - padX * 2);
  const innerH = Math.max(160, h - padY * 2);

  const gapX = Math.max(8, Math.min(18, Math.round(w * 0.012)));
  const gapY = Math.max(8, Math.min(16, Math.round(h * 0.013)));

  const maxSafeCols = Math.max(2, Math.floor((innerW + gapX) / (effMinW + gapX)));
  const rawIdealCols = (innerW + gapX) / (effTargetW + gapX);
  let cols;
  if (profile.forceOddCols) {
    cols = snapToOddGridCount(
      rawIdealCols,
      profile.minCols,
      Math.min(maxSafeCols, profile.maxCols)
    );
  } else {
    const idealCols = Math.max(
      profile.minCols,
      Math.min(profile.maxCols, Math.round(rawIdealCols))
    );
    cols = Math.max(2, Math.min(maxSafeCols, idealCols));
  }

  const maxSafeRows = Math.max(2, Math.floor((innerH + gapY) / (effMinH + gapY)));
  const rawIdealRows = (innerH + gapY) / (effTargetH + gapY);
  let rows;
  if (profile.forceOddRows) {
    rows = snapToOddGridCount(
      rawIdealRows,
      profile.minRows,
      Math.min(maxSafeRows, profile.maxRows)
    );
  } else {
    const idealRows = Math.max(
      profile.minRows,
      Math.min(profile.maxRows, Math.round(rawIdealRows))
    );
    rows = Math.max(2, Math.min(maxSafeRows, idealRows));
  }

  const cellWidth = Math.max(56, Math.floor((innerW - gapX * Math.max(0, cols - 1)) / cols));
  const cellHeight = Math.max(58, Math.floor((innerH - gapY * Math.max(0, rows - 1)) / rows));
  const minRowHeight = profile.forceOddRows
    ? Math.max(60, Math.min(92, effMinH - 4))
    : Math.max(76, Math.min(104, effMinH - 6));

  return {
    cols,
    rows,
    cellWidth,
    cellHeight,
    gapX,
    gapY,
    minRowHeight,
  };
}

export function projectPageItemsForViewport(items = [], activeCols = 5, activeRows = 4) {
  const cols = Math.max(2, Number(activeCols) || 5);
  const rows = Math.max(2, Number(activeRows) || 4);
  const placed = [];
  const deferred = [];

  for (const rawItem of Array.isArray(items) ? items : []) {
    if (!rawItem) continue;
    const origSpanC = Math.max(1, Number(rawItem.colSpan) || 1);
    const spanC = Math.min(origSpanC, cols);
    const spanR = Math.max(1, Number(rawItem.rowSpan) || 1);
    const col = Math.max(0, Number(rawItem.col) || 0);
    const row = Math.max(0, Number(rawItem.row) || 0);
    const candidate = { ...rawItem, col, row, colSpan: spanC, rowSpan: spanR };

    if (
      col + spanC <= cols &&
      !placed.some((existing) => itemsOverlap(candidate, existing))
    ) {
      placed.push(candidate);
    } else {
      deferred.push(candidate);
    }
  }

  for (const item of deferred) {
    const maxPlacedRow = placed.reduce((m, it) => Math.max(m, it.row + (it.rowSpan || 1)), 0);
    const searchRows = Math.max(rows, item.row + item.rowSpan, maxPlacedRow + item.rowSpan + 12);
    const slot = findNearestFreeSlot(
      placed,
      cols,
      searchRows,
      Math.min(item.col, cols - item.colSpan),
      item.row,
      item.colSpan,
      item.rowSpan
    );
    if (slot) {
      placed.push({ ...item, col: slot.col, row: slot.row, colSpan: slot.colSpan, rowSpan: slot.rowSpan });
    } else {
      placed.push({ ...item, col: 0, row: maxPlacedRow });
    }
  }

  const maxRowEnd = placed.reduce((m, it) => Math.max(m, it.row + (it.rowSpan || 1)), 0);
  return {
    displayItems: placed,
    displayCols: cols,
    displayRows: Math.max(rows, maxRowEnd),
  };
}

export function parseSizeStr(sizeStr, fallbackCol = 2, fallbackRow = 1) {
  const m = String(sizeStr || "").match(/^(\d+)x(\d+)$/i);
  if (!m) return { colSpan: fallbackCol, rowSpan: fallbackRow };
  return {
    colSpan: Math.max(1, parseInt(m[1], 10)),
    rowSpan: Math.max(1, parseInt(m[2], 10)),
  };
}

export function itemsOverlap(a, b) {
  const aColSpan = Math.max(1, Number(a.colSpan || 1));
  const aRowSpan = Math.max(1, Number(a.rowSpan || 1));
  const bColSpan = Math.max(1, Number(b.colSpan || 1));
  const bRowSpan = Math.max(1, Number(b.rowSpan || 1));
  return (
    a.col < b.col + bColSpan &&
    a.col + aColSpan > b.col &&
    a.row < b.row + bRowSpan &&
    a.row + aRowSpan > b.row
  );
}

export function canPlaceItem(items, candidate, cols, rows, ignoreId = null) {
  const colSpan = Math.max(1, Number(candidate.colSpan || 1));
  const rowSpan = Math.max(1, Number(candidate.rowSpan || 1));
  if (
    candidate.col < 0 ||
    candidate.row < 0 ||
    candidate.col + colSpan > cols ||
    candidate.row + rowSpan > rows
  ) {
    return false;
  }
  for (const existing of items) {
    if (ignoreId && existing.id === ignoreId) continue;
    if (itemsOverlap(candidate, existing)) return false;
  }
  return true;
}

export function findNearestFreeSlot(
  items,
  cols,
  rows,
  prefCol = 0,
  prefRow = 0,
  colSpan = 1,
  rowSpan = 1,
  ignoreId = null
) {
  const spanC = Math.min(Math.max(1, colSpan), cols);
  const spanR = Math.min(Math.max(1, rowSpan), rows);
  const clampedPrefC = Math.max(0, Math.min(cols - spanC, Number(prefCol) || 0));
  const clampedPrefR = Math.max(0, Math.min(rows - spanR, Number(prefRow) || 0));

  const candidates = [];
  for (let r = 0; r <= rows - spanR; r++) {
    for (let c = 0; c <= cols - spanC; c++) {
      const dist = Math.abs(c - clampedPrefC) * 1.01 + Math.abs(r - clampedPrefR);
      candidates.push({ col: c, row: r, dist });
    }
  }
  candidates.sort((a, b) => a.dist - b.dist || a.row - b.row || a.col - b.col);

  for (const cand of candidates) {
    if (
      canPlaceItem(
        items,
        { col: cand.col, row: cand.row, colSpan: spanC, rowSpan: spanR },
        cols,
        rows,
        ignoreId
      )
    ) {
      return { col: cand.col, row: cand.row, colSpan: spanC, rowSpan: spanR };
    }
  }
  return null;
}

export function computeResizedGridBounds({
  origCol = 0,
  origRow = 0,
  origColSpan = 1,
  origRowSpan = 1,
  handle = "se",
  targetEdgeCol = null,
  targetEdgeRow = null,
  cols = 5,
  rows = 4,
  items = [],
  ignoreId = null,
} = {}) {
  const maxC = Math.max(2, Number(cols) || 5);
  const maxR = Math.max(2, Number(rows) || 4);
  const oLeft = Math.max(0, Math.min(maxC - 1, Math.round(Number(origCol) || 0)));
  const oTop = Math.max(0, Math.min(maxR - 1, Math.round(Number(origRow) || 0)));
  const oRight = Math.max(oLeft + 1, Math.min(maxC, oLeft + Math.max(1, Math.round(Number(origColSpan) || 1))));
  const oBottom = Math.max(oTop + 1, Math.min(maxR, oTop + Math.max(1, Math.round(Number(origRowSpan) || 1))));

  const dir = String(handle || "se").toLowerCase();
  const hasW = dir.includes("w");
  const hasE = dir.includes("e");
  const hasN = dir.includes("n");
  const hasS = dir.includes("s");

  const dLeft = hasW
    ? Math.max(0, Math.min(oRight - 1, Math.round(Number(targetEdgeCol ?? oLeft))))
    : oLeft;
  const dRight = hasE
    ? Math.min(maxC, Math.max(oLeft + 1, Math.round(Number(targetEdgeCol ?? oRight))))
    : oRight;
  const dTop = hasN
    ? Math.max(0, Math.min(oBottom - 1, Math.round(Number(targetEdgeRow ?? oTop))))
    : oTop;
  const dBottom = hasS
    ? Math.min(maxR, Math.max(oTop + 1, Math.round(Number(targetEdgeRow ?? oBottom))))
    : oBottom;

  const desired = {
    col: dLeft,
    row: dTop,
    colSpan: Math.max(1, dRight - dLeft),
    rowSpan: Math.max(1, dBottom - dTop),
  };

  if (canPlaceItem(items, desired, maxC, maxR, ignoreId)) {
    return { ...desired, blocked: false };
  }

  const buildRange = (fromVal, toVal) => {
    const out = [toVal];
    if (fromVal === toVal) return out;
    const step = fromVal > toVal ? 1 : -1;
    for (let v = toVal + step; step > 0 ? v <= fromVal : v >= fromVal; v += step) {
      out.push(v);
    }
    return out;
  };

  const leftCands = hasW ? buildRange(oLeft, dLeft) : [oLeft];
  const rightCands = hasE ? buildRange(oRight, dRight) : [oRight];
  const topCands = hasN ? buildRange(oTop, dTop) : [oTop];
  const bottomCands = hasS ? buildRange(oBottom, dBottom) : [oBottom];

  let best = null;
  let bestScore = Infinity;
  let bestArea = -1;

  for (const cT of topCands) {
    for (const cB of bottomCands) {
      if (cB <= cT) continue;
      for (const cL of leftCands) {
        for (const cR of rightCands) {
          if (cR <= cL) continue;
          const cand = { col: cL, row: cT, colSpan: cR - cL, rowSpan: cB - cT };
          if (!canPlaceItem(items, cand, maxC, maxR, ignoreId)) continue;
          const dist =
            Math.abs(cL - dLeft) +
            Math.abs(cR - dRight) +
            Math.abs(cT - dTop) +
            Math.abs(cB - dBottom);
          const area = cand.colSpan * cand.rowSpan;
          if (dist < bestScore || (dist === bestScore && area > bestArea)) {
            best = cand;
            bestScore = dist;
            bestArea = area;
          }
        }
      }
    }
  }

  if (best) {
    return { ...best, blocked: true };
  }
  return {
    col: oLeft,
    row: oTop,
    colSpan: oRight - oLeft,
    rowSpan: oBottom - oTop,
    blocked: true,
  };
}

export function normalizeHttpUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch (_) {}
  return "";
}

export function deriveTitleFromUrl(urlStr) {
  try {
    const host = new URL(urlStr).hostname.replace(/^www\./, "");
    const seg = host.split(".")[0] || host;
    return seg.charAt(0).toUpperCase() + seg.slice(1);
  } catch (_) {
    return "Web App";
  }
}

export function deriveFaviconFromUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    if (u.protocol === "http:" || u.protocol === "https:") {
      return `${u.origin}/favicon.ico`;
    }
  } catch (_) {}
  return FALLBACK_APP_ICON;
}

function sanitizeAppRecord(app) {
  if (!app || typeof app !== "object") return null;
  const url = String(app.url || "").trim();
  if (!url) return null;
  return {
    id: String(app.id || makeId("app")),
    essentialId: app.essentialId ? String(app.essentialId) : null,
    title: String(app.title || deriveTitleFromUrl(url)),
    url,
    icon: String(app.icon || deriveFaviconFromUrl(url)),
  };
}

function cloneItem(item) {
  if (!item || typeof item !== "object") return null;
  const base = {
    id: String(item.id || makeId(item.type || "item")),
    type: item.type,
    col: Math.max(0, Number(item.col) || 0),
    row: Math.max(0, Number(item.row) || 0),
    colSpan: Math.max(1, Number(item.colSpan) || 1),
    rowSpan: Math.max(1, Number(item.rowSpan) || 1),
  };
  if (item.type === "widget") {
    return {
      ...base,
      widgetId: String(item.widgetId || "builtin:clock"),
      settings: item.settings && typeof item.settings === "object" ? { ...item.settings } : {},
    };
  }
  if (item.type === "folder") {
    const apps = Array.isArray(item.apps)
      ? item.apps.map(sanitizeAppRecord).filter(Boolean)
      : [];
    return {
      ...base,
      colSpan: 1,
      rowSpan: 1,
      name: String(item.name || "Folder").slice(0, 32),
      apps,
    };
  }
  if (item.type === "app") {
    const app = sanitizeAppRecord(item.app || item);
    if (!app) return null;
    return {
      ...base,
      colSpan: 1,
      rowSpan: 1,
      app,
    };
  }
  return null;
}

/**
 * Seeds a clean default Android-style Page 1 layout:
 * Clock (2x1 at 0,0), Weather (2x1 at 2,0), and shared Essential Apps below.
 */
export function createDefaultHomeState({
  gridPreset = "5x4",
  iconSize = "medium",
  searchPosition = "top",
  essentials = [],
} = {}) {
  const validPreset = GRID_PRESETS[gridPreset] ? gridPreset : "5x4";
  const validIconSize = ICON_SIZES.includes(iconSize) ? iconSize : "medium";
  const validSearchPosition = SEARCH_POSITIONS.includes(searchPosition) ? searchPosition : "top";
  const { cols, rows } = getGridDimensions(validPreset);

  const pages = [{ id: "page-1", items: [] }];

  const placeOnAvailablePage = (item, prefCol, prefRow) => {
    for (let p = 0; p < pages.length; p++) {
      const slot = findNearestFreeSlot(
        pages[p].items,
        cols,
        rows,
        p === 0 ? prefCol : 0,
        p === 0 ? prefRow : 0,
        item.colSpan,
        item.rowSpan
      );
      if (slot) {
        pages[p].items.push({ ...item, ...slot });
        return;
      }
    }
    const newPage = { id: `page-${pages.length + 1}`, items: [] };
    newPage.items.push({ ...item, col: 0, row: 0 });
    pages.push(newPage);
  };

  pages[0].items.push({
    id: "widget-search-default",
    type: "widget",
    widgetId: "builtin:search",
    col: 0,
    row: 0,
    colSpan: Math.min(4, cols),
    rowSpan: 1,
    settings: {
      showQuickStrip: true,
      transparentContainer: true,
    },
  });

  pages[0].items.push({
    id: "widget-clock-default",
    type: "widget",
    widgetId: "builtin:clock",
    col: 0,
    row: 1,
    colSpan: 2,
    rowSpan: 1,
    settings: {
      format24h: false,
      showSeconds: false,
      showDate: true,
      clockStyle: "expressive",
    },
  });

  pages[0].items.push({
    id: "widget-weather-default",
    type: "widget",
    widgetId: "builtin:weather",
    col: 2,
    row: 1,
    colSpan: 2,
    rowSpan: 1,
    settings: {
      unit: "c",
      lat: null,
      lon: null,
      cityName: "",
    },
  });

  const seenUrls = new Set();
  const appList = Array.isArray(essentials) ? essentials : [];
  let nextCol = 0;
  let nextRow = 2;
  for (const ess of appList) {
    if (!ess || !ess.url || seenUrls.has(ess.url)) continue;
    seenUrls.add(ess.url);
    const tile = {
      id: `tile-${ess.id || makeId("ess")}`,
      type: "app",
      col: nextCol,
      row: nextRow,
      colSpan: 1,
      rowSpan: 1,
      app: {
        id: String(ess.id || makeId("app")),
        essentialId: String(ess.id || ""),
        title: String(ess.title || deriveTitleFromUrl(ess.url)),
        url: String(ess.url),
        icon: String(ess.icon || deriveFaviconFromUrl(ess.url)),
      },
    };
    placeOnAvailablePage(tile, nextCol, nextRow);
    nextCol++;
    if (nextCol >= cols) {
      nextCol = 0;
      nextRow++;
    }
  }

  return {
    version: 1,
    gridPreset: validPreset,
    iconSize: validIconSize,
    searchPosition: validSearchPosition,
    searchWidgetMigrated: true,
    activePage: 0,
    rev: 0,
    pages,
  };
}

function deduplicatePageItemsPreservingPositions(items, minCols, minRows) {
  const maxColEnd = items.reduce(
    (m, it) => Math.max(m, (Number(it.col) || 0) + (Number(it.colSpan) || 1)),
    minCols
  );
  const maxRowEnd = items.reduce(
    (m, it) => Math.max(m, (Number(it.row) || 0) + (Number(it.rowSpan) || 1)),
    minRows
  );
  const boundsCols = Math.max(minCols, maxColEnd);
  const boundsRows = Math.max(minRows, maxRowEnd) + 4;
  const placed = [];

  for (const rawItem of items) {
    const item = cloneItem(rawItem);
    if (!item) continue;
    if (canPlaceItem(placed, item, boundsCols, boundsRows)) {
      placed.push(item);
      continue;
    }
    const fallback = findNearestFreeSlot(
      placed,
      boundsCols,
      boundsRows + 8,
      item.col,
      item.row,
      item.colSpan,
      item.rowSpan
    );
    if (fallback) {
      placed.push({ ...item, ...fallback });
    }
  }
  return placed;
}

export function normalizeHomeState(
  rawState,
  fallbackPreset = "5x4",
  fallbackIconSize = "medium",
  essentials = [],
  fallbackSearchPosition = "top"
) {
  if (
    !rawState ||
    typeof rawState !== "object" ||
    !Array.isArray(rawState.pages) ||
    rawState.pages.length === 0
  ) {
    return createDefaultHomeState({
      gridPreset: fallbackPreset,
      iconSize: fallbackIconSize,
      searchPosition: fallbackSearchPosition,
      essentials,
    });
  }

  const gridPreset = GRID_PRESETS[rawState.gridPreset]
    ? rawState.gridPreset
    : GRID_PRESETS[fallbackPreset]
      ? fallbackPreset
      : "5x4";
  const iconSize = ICON_SIZES.includes(rawState.iconSize)
    ? rawState.iconSize
    : ICON_SIZES.includes(fallbackIconSize)
      ? fallbackIconSize
      : "medium";
  const searchPosition = SEARCH_POSITIONS.includes(rawState.searchPosition)
    ? rawState.searchPosition
    : SEARCH_POSITIONS.includes(fallbackSearchPosition)
      ? fallbackSearchPosition
      : "top";

  const { cols: minCols, rows: minRows } = getGridDimensions(gridPreset);
  const pages = rawState.pages.map((page, idx) => {
    const rawItems = Array.isArray(page?.items) ? page.items.map(cloneItem).filter(Boolean) : [];
    return {
      id: String(page?.id || `page-${idx + 1}`),
      items: deduplicatePageItemsPreservingPositions(rawItems, minCols, minRows),
    };
  });

  return {
    version: 1,
    gridPreset,
    iconSize,
    searchPosition,
    searchWidgetMigrated: Boolean(rawState.searchWidgetMigrated),
    activePage: Math.max(0, Math.min(pages.length - 1, Number(rawState.activePage) || 0)),
    rev: Number(rawState.rev) || 0,
    pages,
  };
}

/**
 * Reflows items cleanly onto the target grid dimensions without overlaps or clipping,
 * preserving positions of items that already fit and spilling overflow onto next pages.
 */
export function reflowStateForGridPreset(state, newPreset, customDimensions = null) {
  const validPreset = GRID_PRESETS[newPreset] ? newPreset : "5x4";
  const dims =
    customDimensions && customDimensions.cols >= 2 && customDimensions.rows >= 2
      ? { cols: customDimensions.cols, rows: customDimensions.rows }
      : getGridDimensions(validPreset);
  const { cols, rows } = dims;
  const newPages = state.pages.map((p) => ({ id: p.id, items: [] }));

  for (let pIdx = 0; pIdx < state.pages.length; pIdx++) {
    const sourceItems = state.pages[pIdx].items || [];
    for (const rawItem of sourceItems) {
      const item = cloneItem(rawItem);
      if (!item) continue;
      item.colSpan = Math.min(item.colSpan, cols);
      item.rowSpan = Math.min(item.rowSpan, rows);

      const targetPage = newPages[pIdx];
      if (canPlaceItem(targetPage.items, item, cols, rows)) {
        targetPage.items.push(item);
        continue;
      }

      const samePageSlot = findNearestFreeSlot(
        targetPage.items,
        cols,
        rows,
        item.col,
        item.row,
        item.colSpan,
        item.rowSpan
      );
      if (samePageSlot) {
        targetPage.items.push({ ...item, ...samePageSlot });
        continue;
      }

      // Spill onto subsequent page if current page is full
      let placed = false;
      for (let nextIdx = pIdx + 1; nextIdx < newPages.length; nextIdx++) {
        const nextSlot = findNearestFreeSlot(
          newPages[nextIdx].items,
          cols,
          rows,
          0,
          0,
          item.colSpan,
          item.rowSpan
        );
        if (nextSlot) {
          newPages[nextIdx].items.push({ ...item, ...nextSlot });
          placed = true;
          break;
        }
      }
      if (!placed) {
        newPages.push({
          id: `page-${newPages.length + 1}`,
          items: [{ ...item, col: 0, row: 0 }],
        });
      }
    }
  }

  return {
    ...state,
    gridPreset: validPreset,
    pages: newPages.length ? newPages : [{ id: "page-1", items: [] }],
    activePage: Math.max(0, Math.min(newPages.length - 1, state.activePage || 0)),
  };
}

export function trimTrailingBlankPages(state, keepBlankPageId = null) {
  const pages = state.pages.slice();
  while (pages.length > 1) {
    const last = pages[pages.length - 1];
    if (last.items.length === 0 && last.id !== keepBlankPageId) {
      pages.pop();
    } else {
      break;
    }
  }
  return {
    ...state,
    pages,
    activePage: Math.max(0, Math.min(pages.length - 1, state.activePage || 0)),
  };
}

export function createFolderFromApps(targetAppItem, sourceAppData, name = "Folder") {
  const baseApp = sanitizeAppRecord(targetAppItem.app || targetAppItem);
  const addedApp = sanitizeAppRecord(sourceAppData);
  const apps = [baseApp, addedApp].filter(Boolean);
  return {
    id: makeId("folder"),
    type: "folder",
    name: String(name || "Folder").slice(0, 32),
    col: targetAppItem.col,
    row: targetAppItem.row,
    colSpan: 1,
    rowSpan: 1,
    apps,
  };
}

export function addAppToFolder(folderItem, appData) {
  const sanitized = sanitizeAppRecord(appData);
  if (!sanitized) return folderItem;
  return {
    ...folderItem,
    apps: [...(folderItem.apps || []), sanitized],
  };
}

// ============================================================================
// DOM & SVG Helpers (Zero innerHTML)
// ============================================================================

const SVG_NS = "http://www.w3.org/2000/svg";

function createEl(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs)) {
    if (val === null || val === undefined || val === false) continue;
    if (key === "className") {
      node.className = val;
    } else if (key === "textContent") {
      node.textContent = val;
    } else if (key === "dataset" && typeof val === "object") {
      for (const [dk, dv] of Object.entries(val)) {
        if (dv !== undefined && dv !== null) node.dataset[dk] = String(dv);
      }
    } else if (key === "style" && typeof val === "object") {
      Object.assign(node.style, val);
    } else if (key === "hidden") {
      node.hidden = Boolean(val);
    } else {
      node.setAttribute(key, val === true ? "" : String(val));
    }
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === "string" || typeof child === "number") {
      node.appendChild(document.createTextNode(String(child)));
    } else {
      node.appendChild(child);
    }
  }
  return node;
}

function createSvgIcon(viewBox, paths, size = 16) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const spec of paths) {
    const shape = document.createElementNS(SVG_NS, spec.tag || "path");
    for (const [k, v] of Object.entries(spec)) {
      if (k !== "tag") shape.setAttribute(k, String(v));
    }
    svg.appendChild(shape);
  }
  return svg;
}

function createFaviconImg(src, className) {
  const img = createEl("img", {
    className,
    src: src || FALLBACK_APP_ICON,
    alt: "",
    loading: "lazy",
    draggable: "false",
  });
  img.addEventListener("error", () => {
    if (img.src !== FALLBACK_APP_ICON) {
      img.src = FALLBACK_APP_ICON;
    }
  });
  return img;
}

function setModalOpen(el, isOpen) {
  if (!el) return;
  el.hidden = !isOpen;
  el.classList.toggle("open", Boolean(isOpen));
}

// ============================================================================
// Runtime Controller
// ============================================================================

const state = {
  homeState: createDefaultHomeState(),
  workspaceId: null,
  hydratedFromParent: false,
  homeStateReadError: false,
  pendingSaveDirty: false,
  theme: null,
  essentials: { enabled: true, apps: [] },
  engines: [],
  currentEngine: null,
  installedWidgets: [],
  autoFocusSearch: true,
  editMode: false,
  resizingWidgetId: null,
  openFolderId: null,
  drawerOpen: false,
  drawerTab: "library",
  keepBlankPageId: null,
  addWidgetMenuOpen: false,
  lastLocalSaveRev: 0,
};

let searchController = null;
let widgetManager = null;
let wallpaperEngine = null;
let saveDebounceTimer = null;
let backgroundHydrateTimer = null;
let toastTimer = null;
let folderCloseTimer = null;
let launchHandoffTimer = null;
let launchResetTimer = null;
let wheelCooldownUntil = 0;
let dragContext = null;
let activeWidgetResize = null;
let edgeFlipTimer = null;
let edgeFlipDir = 0;
let resizeRafId = null;
let lastResponsiveGridSig = "";
let lastResponsiveGridShapeSig = "";
const mountedWidgetEls = new Map(); // instanceId -> { el, pageIdx, signature }
const drawerPreviewIds = new Set();
const pageElsById = new Map(); // pageId -> HTMLElement
let widgetResizeObserver = null;

function ensureWidgetResizeObserver() {
  if (widgetResizeObserver || typeof ResizeObserver !== "function") {
    return widgetResizeObserver;
  }
  widgetResizeObserver = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const target = entry?.target;
      if (!target?.style) continue;
      const box = entry.borderBoxSize?.[0];
      const w = box ? box.inlineSize : entry.contentRect?.width || 0;
      const h = box ? box.blockSize : entry.contentRect?.height || 0;
      if (w > 10 && h > 10) {
        target.style.setProperty("--mozaika-widget-w", `${Math.round(w)}px`);
        target.style.setProperty("--mozaika-widget-h", `${Math.round(h)}px`);
      }
    }
  });
  return widgetResizeObserver;
}

const dom = {};

function cacheDom() {
  const ids = {
    backdrop: "mozaika-home-backdrop",
    backdropImg: "mozaika-home-backdrop-img",
    wallpaperEngineCanvas: "mozaika-wallpaper-engine-canvas",
    shell: "mozaika-home-shell",
    topbar: "mozaika-home-topbar",
    editBanner: "mozaika-home-edit-banner",
    newFolderBtn: "mozaika-home-new-folder-btn",
    addPageBtn: "mozaika-home-add-page-btn",
    doneEditBtn: "mozaika-home-done-edit-btn",
    searchMount: "mozaika-search-mount",
    topbarActions: "mozaika-home-topbar-actions",
    editBtn: "mozaika-home-edit-btn",
    addBtn: "mozaika-home-add-btn",
    customizeBtn: "mozaika-home-customize-btn",
    prevPageBtn: "mozaika-home-prev-page-btn",
    nextPageBtn: "mozaika-home-next-page-btn",
    viewport: "mozaika-home-pages-viewport",
    track: "mozaika-home-pages-track",
    footer: "mozaika-home-footer",
    pageDots: "mozaika-home-page-dots",
    searchBottomSlot: "mozaika-search-bottom-slot",
    folderBackdrop: "mozaika-folder-backdrop",
    folderModal: "mozaika-folder-modal",
    folderTitleInput: "mozaika-folder-title-input",
    folderUngroupBtn: "mozaika-folder-ungroup-btn",
    folderCloseBtn: "mozaika-folder-close-btn",
    folderGrid: "mozaika-folder-grid",
    customizeBackdrop: "mozaika-customize-backdrop",
    customizeDrawer: "mozaika-customize-drawer",
    drawerCloseBtn: "mozaika-drawer-close-btn",
    drawerTabs: "mozaika-drawer-tabs",
    drawerPanelLibrary: "mozaika-drawer-panel-library",
    drawerPanelAppearance: "mozaika-drawer-panel-appearance",
    widgetSettingsBackdrop: "mozaika-widget-settings-backdrop",
    widgetSettingsModal: "mozaika-widget-settings-modal",
    contextMenu: "mozaika-home-context-menu",
    toast: "mozaika-home-toast",
  };
  for (const [prop, id] of Object.entries(ids)) {
    dom[prop] = document.getElementById(id);
  }
}

function showToast(message) {
  if (!dom.toast || !message) return;
  dom.toast.textContent = String(message);
  setModalOpen(dom.toast, true);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    setModalOpen(dom.toast, false);
  }, 2400);
}

// ============================================================================
// Theme & Root Attribute Sync
// ============================================================================

const appliedCssVarKeys = new Set();

export function resolveHomeBlurConfig(theme) {
  const hb = theme?.homeBlur && typeof theme.homeBlur === "object" ? theme.homeBlur : null;
  const isCustom = Boolean(hb?.custom);
  const blurEnabled = isCustom ? Boolean(hb.blurEnabled) : Boolean(theme?.blurEnabled);
  const rawIntensity = isCustom ? hb.blurIntensity : theme?.blurIntensity;
  const fallbackPct =
    rawIntensity === "subtle" ? 30 : rawIntensity === "deep" ? 90 : 60;
  const rawPct = isCustom ? hb.blurPct : theme?.blurPct;
  const blurPct = Number.isFinite(Number(rawPct))
    ? Math.max(10, Math.min(100, Math.round(Number(rawPct))))
    : fallbackPct;
  const blurIntensity = blurPct <= 45 ? "subtle" : blurPct >= 75 ? "deep" : "balanced";
  const tintPct = isCustom
    ? Math.max(0, Math.min(45, Math.round(Number(hb?.tintPct ?? 14))))
    : 14;

  const blurRadius = Math.round(40 - blurPct * 0.22);
  const blurSaturate = Math.round(110 + blurPct * 0.7);
  const surfaceMix = Math.round(92 - blurPct * 0.32);
  const floatingMix = Math.round(94 - blurPct * 0.24);
  const pillMix = Math.round(76 - blurPct * 0.35);

  return {
    custom: isCustom,
    blurEnabled,
    blurIntensity,
    blurPct,
    tintPct,
    blurRadius,
    blurSaturate,
    surfaceMix,
    floatingMix,
    pillMix,
  };
}

function applyTheme(theme) {
  if (!theme || typeof theme !== "object") return;
  state.theme = theme;
  const root = document.documentElement;
  if (!root) return;
  try {
    document.getElementById("mozaika-startup-theme")?.remove();
  } catch (_) {}

  const isDark = theme.isDark !== false;
  const homeBlurResolved = resolveHomeBlurConfig(theme);

  // Apply all CSS custom properties provided by Parent
  const varMap = theme.cssVars || theme.vars || theme.tokens || {};
  const nextKeys = new Set();
  for (const [k, v] of Object.entries(varMap)) {
    if (k.startsWith("--") && v !== undefined && v !== null && v !== "") {
      root.style.setProperty(k, String(v));
      nextKeys.add(k);
    }
  }
  for (const [k, v] of Object.entries(theme)) {
    if (k.startsWith("--") && v !== undefined && v !== null && v !== "") {
      root.style.setProperty(k, String(v));
      nextKeys.add(k);
    }
  }
  for (const oldKey of appliedCssVarKeys) {
    if (!nextKeys.has(oldKey)) {
      root.style.removeProperty(oldKey);
    }
  }
  appliedCssVarKeys.clear();
  for (const k of nextKeys) appliedCssVarKeys.add(k);

  root.setAttribute("mozaika-theme-mode", theme.mode || "materialYou");
  root.setAttribute("mozaika-theme-dark", isDark ? "true" : "false");
  root.style.colorScheme = isDark ? "dark" : "light";

  if (homeBlurResolved.blurEnabled) {
    root.setAttribute("mozaika-blur-ui", "true");
    root.setAttribute("mozaika-blur-intensity", homeBlurResolved.blurIntensity);
    root.setAttribute("mozaika-blur-pct", String(homeBlurResolved.blurPct));
    root.style.setProperty("--mozaika-home-blur-radius", `${homeBlurResolved.blurRadius}px`);
    root.style.setProperty("--mozaika-home-blur-saturate", `${homeBlurResolved.blurSaturate}%`);
    root.style.setProperty("--mozaika-home-surface-mix", `${homeBlurResolved.surfaceMix}%`);
    root.style.setProperty("--mozaika-home-floating-mix", `${homeBlurResolved.floatingMix}%`);
    root.style.setProperty("--mozaika-home-tint-pct", `${homeBlurResolved.tintPct}%`);

    if (homeBlurResolved.custom || !nextKeys.has("--mozaika-blur-radius")) {
      root.style.setProperty("--mozaika-blur-radius", `${homeBlurResolved.blurRadius}px`);
    }
    if (homeBlurResolved.custom || !nextKeys.has("--mozaika-blur-saturate")) {
      root.style.setProperty("--mozaika-blur-saturate", `${homeBlurResolved.blurSaturate}%`);
    }
    if (homeBlurResolved.custom) {
      root.style.setProperty("--mozaika-blur-surface-mix", `${homeBlurResolved.surfaceMix}%`);
      root.style.setProperty("--mozaika-blur-floating-mix", `${homeBlurResolved.floatingMix}%`);
      root.style.setProperty("--mozaika-blur-pill-mix", `${homeBlurResolved.pillMix}%`);
    }
  } else {
    root.removeAttribute("mozaika-blur-ui");
    root.removeAttribute("mozaika-blur-intensity");
    root.removeAttribute("mozaika-blur-pct");
    root.style.removeProperty("--mozaika-home-blur-radius");
    root.style.removeProperty("--mozaika-home-blur-saturate");
    root.style.removeProperty("--mozaika-home-surface-mix");
    root.style.removeProperty("--mozaika-home-floating-mix");
    root.style.removeProperty("--mozaika-home-tint-pct");
  }

  const rawWallpaper = String(theme.wallpaperUrl || "").trim();
  const isPersistentWallpaper =
    theme.source !== "accent" ||
    String(theme.wallpaperId || "").startsWith("solid-") ||
    theme.wallpaperId === "custom";
  const hasWallpaper = Boolean(rawWallpaper && isPersistentWallpaper);
  root.setAttribute("mozaika-wallpaper", hasWallpaper ? "true" : "false");

  const unwrapCssUrl = (raw) => {
    const m = raw.match(/^url\(\s*(['"]?)(.*)\1\s*\)$/i);
    return m ? m[2] : raw;
  };
  let backdropImg = dom.backdropImg || document.getElementById("mozaika-home-backdrop-img");
  if (!backdropImg && hasWallpaper) {
    const backdropHost = dom.backdrop || document.getElementById("mozaika-home-backdrop");
    if (backdropHost) {
      backdropImg = document.createElement("img");
      backdropImg.id = "mozaika-home-backdrop-img";
      backdropImg.alt = "";
      backdropImg.decoding = "async";
      backdropImg.loading = "eager";
      backdropHost.appendChild(backdropImg);
      dom.backdropImg = backdropImg;
    }
  }

  if (hasWallpaper) {
    const cssUrl = rawWallpaper.startsWith("url(") ? rawWallpaper : `url("${rawWallpaper}")`;
    const plainUrl = unwrapCssUrl(rawWallpaper);
    if (root.style.getPropertyValue("--mozaika-wallpaper-url") !== cssUrl) {
      root.style.setProperty("--mozaika-wallpaper-url", cssUrl);
    }
    if (root.style.getPropertyValue("--mozaika-window-backdrop") !== cssUrl) {
      root.style.setProperty("--mozaika-window-backdrop", cssUrl);
    }
    if (backdropImg && plainUrl) {
      if (backdropImg.getAttribute("src") !== plainUrl) {
        backdropImg.src = plainUrl;
      }
      backdropImg.hidden = false;
    }
  } else {
    root.style.removeProperty("--mozaika-wallpaper-url");
    if (backdropImg) {
      backdropImg.hidden = true;
      backdropImg.removeAttribute("src");
    }
    if (theme.ambientGradient) {
      if (root.style.getPropertyValue("--mozaika-window-backdrop") !== theme.ambientGradient) {
        root.style.setProperty("--mozaika-window-backdrop", theme.ambientGradient);
      }
    } else if (!nextKeys.has("--mozaika-window-backdrop")) {
      root.style.removeProperty("--mozaika-window-backdrop");
    }
  }

  const wpEffectCfg = normalizeWallpaperEffectConfig({
    effect: theme.wallpaperEffect,
    intensity: theme.wallpaperEffectIntensity,
    size: theme.wallpaperEffectSize,
    wind: theme.wallpaperEffectWind,
  });
  wallpaperEngine?.setConfig?.({
    ...wpEffectCfg,
    isDark,
  });

  widgetManager?.syncTheme?.({
    ...theme,
    blurEnabled: homeBlurResolved.blurEnabled,
    blurIntensity: homeBlurResolved.blurIntensity,
    blurPct: homeBlurResolved.blurPct,
    tintPct: homeBlurResolved.tintPct,
  });
  if (state.drawerOpen && state.drawerTab === "appearance") {
    const activeEl = document.activeElement;
    const draggingDrawerSlider = Boolean(
      activeEl &&
        activeEl.tagName === "INPUT" &&
        activeEl.type === "range" &&
        dom.drawerPanelAppearance?.contains(activeEl)
    );
    if (!draggingDrawerSlider) {
      renderCustomizeAppearancePanel();
    }
  }
}

function buildFallbackTheme() {
  return {
    mode: "materialYou",
    isDark: true,
    blurEnabled: true,
    blurIntensity: "balanced",
    blurPct: 60,
    source: "accent",
    useWallpaperColors: false,
    seedHex: "#000000",
    wallpaperId: "solid-pure-black",
    wallpaperUrl: "",
    wallpaperEffect: "none",
    wallpaperEffectIntensity: "medium",
    wallpaperEffectSize: "medium",
    wallpaperEffectWind: "breeze",
    variant: "tonalSpot",
    appearanceMode: "dark",
    colorPalettes: DEFAULT_COLOR_PALETTES,
    solidWallpapers: DEFAULT_SOLID_WALLPAPERS,
    variants: VARIANTS,
    cssVars: {
      "--md-sys-color-primary": "#bdc2ff",
      "--md-sys-color-on-primary": "#262b61",
      "--md-sys-color-primary-container": "#3c4279",
      "--md-sys-color-on-primary-container": "#e0e0ff",
      "--md-sys-color-secondary": "#c4c4dd",
      "--md-sys-color-on-secondary": "#2d2f42",
      "--md-sys-color-secondary-container": "#444559",
      "--md-sys-color-on-secondary-container": "#e1e0f9",
      "--md-sys-color-tertiary": "#e7b9d6",
      "--md-sys-color-on-tertiary": "#45263c",
      "--md-sys-color-tertiary-container": "#5e3c53",
      "--md-sys-color-on-tertiary-container": "#ffd7ef",
      "--md-sys-color-surface": "#131318",
      "--md-sys-color-surface-container-lowest": "#0d0e13",
      "--md-sys-color-surface-container-low": "#1b1b21",
      "--md-sys-color-surface-container": "#1f1f25",
      "--md-sys-color-surface-container-high": "#29292f",
      "--md-sys-color-surface-container-highest": "#34343a",
      "--md-sys-color-on-surface": "#e4e1e9",
      "--md-sys-color-on-surface-variant": "#c7c5d0",
      "--md-sys-color-outline": "#91909a",
      "--md-sys-color-outline-variant": "#46464f",
    },
  };
}

function measureViewportBox() {
  if (typeof window === "undefined") {
    return { width: 0, height: 0 };
  }
  const rect = dom.viewport?.getBoundingClientRect?.();
  if (rect && rect.width > 60 && rect.height > 60) {
    return { width: rect.width, height: rect.height };
  }
  const w = Math.max(0, (window.innerWidth || 0) - 48);
  const h = Math.max(0, (window.innerHeight || 0) - 44);
  return { width: w, height: h };
}

function getActiveGridDimensions(
  preset = state.homeState.gridPreset,
  iconSize = state.homeState.iconSize
) {
  const { width, height } = measureViewportBox();
  return computeResponsiveGridDimensions(preset, width, height, iconSize);
}

function syncGridRootAttributes() {
  const root = document.documentElement;
  if (!root) return;
  const preset = state.homeState.gridPreset || "5x4";
  const iconSize = state.homeState.iconSize || "medium";
  const searchPosition = state.homeState.searchPosition === "bottom" ? "bottom" : "top";
  if (root.getAttribute("data-grid-preset") !== preset) root.setAttribute("data-grid-preset", preset);
  if (root.getAttribute("data-icon-size") !== iconSize) root.setAttribute("data-icon-size", iconSize);
  syncSearchPositionDom(searchPosition);

  const dims = getActiveGridDimensions(preset, iconSize);
  lastResponsiveGridSig = `${dims.cols}x${dims.rows}:${dims.cellWidth}x${dims.cellHeight}`;
  lastResponsiveGridShapeSig = `${dims.cols}x${dims.rows}`;
  const setVarIfChanged = (name, value) => {
    if (root.style.getPropertyValue(name) !== value) {
      root.style.setProperty(name, value);
    }
  };
  setVarIfChanged("--home-cols", String(dims.cols));
  setVarIfChanged("--home-rows", String(dims.rows));
  setVarIfChanged("--mozaika-grid-cols", String(dims.cols));
  setVarIfChanged("--mozaika-grid-rows", String(dims.rows));
  setVarIfChanged("--home-cell-w", `${dims.cellWidth}px`);
  setVarIfChanged("--home-cell-h", `${dims.cellHeight}px`);
  setVarIfChanged("--home-grid-gap-x", `${dims.gapX}px`);
  setVarIfChanged("--home-grid-gap-y", `${dims.gapY}px`);
  setVarIfChanged("--home-min-row-height", `${dims.minRowHeight}px`);
  if (dims.cols % 2 === 1 && dims.rows % 2 === 1) {
    root.setAttribute("data-grid-centered", "true");
  } else {
    root.removeAttribute("data-grid-centered");
  }

  const baseIconSize =
    iconSize === "small"
      ? preset === "9x7"
        ? 40
        : 46
      : iconSize === "large"
        ? preset === "9x7"
          ? 48
          : preset === "7x5"
            ? 56
            : 66
        : preset === "9x7"
          ? 46
          : 56;
  const maxIconByCell = Math.max(
    30,
    Math.floor(Math.min(dims.cellWidth - 18, dims.cellHeight - 38))
  );
  const effectiveIconSize = Math.min(baseIconSize, maxIconByCell);
  const effectiveRadius = Math.max(10, Math.round(effectiveIconSize * 0.32));
  const effectiveFontSize =
    effectiveIconSize <= 38 ? 10.5 : effectiveIconSize <= 48 ? 11.5 : iconSize === "large" ? 12.5 : 12;

  setVarIfChanged("--home-effective-icon-size", `${effectiveIconSize}px`);
  setVarIfChanged("--home-effective-icon-radius", `${effectiveRadius}px`);
  setVarIfChanged("--home-effective-font-size", `${effectiveFontSize}px`);

  if (state.editMode) {
    root.setAttribute("data-edit-mode", "true");
  } else {
    root.removeAttribute("data-edit-mode");
  }
  dom.shell?.classList.toggle("mozaika-editing", state.editMode);
  if (dom.editBtn) {
    dom.editBtn.setAttribute("aria-pressed", state.editMode ? "true" : "false");
    dom.editBtn.classList.toggle("active", state.editMode);
  }
  if (dom.editBanner) {
    setModalOpen(dom.editBanner, state.editMode);
  }
}

// ============================================================================
// Persistence & State Mutation
// ============================================================================

function persistHomeState({ immediate = true, isAutoSeed = false } = {}) {
  if (!state.hydratedFromParent || state.homeStateReadError) {
    console.warn("[MozaikaHome] Skipping SaveHomeState until hydrated without read errors.");
    return;
  }
  const nextRev = (state.lastLocalSaveRev || 0) + 1;
  state.lastLocalSaveRev = nextRev;
  state.homeState.rev = nextRev;

  const sendSave = () => {
    state.pendingSaveDirty = false;
    request("SaveHomeState", {
      homeState: state.homeState,
      workspaceId: state.workspaceId || undefined,
      isAutoSeed: Boolean(isAutoSeed),
    })
      .then((res) => {
        if (res?.preservedExisting && res.homeState) {
          state.homeState = normalizeHomeState(
            res.homeState,
            state.homeState.gridPreset,
            state.homeState.iconSize,
            state.essentials?.apps,
            state.homeState.searchPosition
          );
          state.lastLocalSaveRev = Math.max(
            state.lastLocalSaveRev || 0,
            Number(state.homeState.rev) || 0
          );
          renderGridAndFooter();
        }
      })
      .catch((err) => {
        console.warn("[MozaikaHome] SaveHomeState warning:", err);
      });
  };

  clearTimeout(saveDebounceTimer);
  saveDebounceTimer = null;
  if (immediate) {
    sendSave();
  } else {
    state.pendingSaveDirty = true;
    saveDebounceTimer = setTimeout(() => {
      saveDebounceTimer = null;
      sendSave();
    }, 180);
  }
}

function flushPendingHomeStateSave() {
  try {
    widgetManager?.flushPendingSaves?.();
  } catch (_) {}
  if (saveDebounceTimer !== null || state.pendingSaveDirty) {
    clearTimeout(saveDebounceTimer);
    saveDebounceTimer = null;
    persistHomeState({ immediate: true });
  }
}

function getEssentialLiveApp(app) {
  const apps = state.essentials?.apps || [];
  if (!apps.length || !app) return null;
  return (
    (app.essentialId && apps.find((a) => a.id === app.essentialId)) ||
    apps.find((a) => a.id === app.id || a.url === app.url) ||
    null
  );
}

export function computeLaunchPortalTransform(
  anchorRect,
  viewportWidth,
  viewportHeight,
  borderRadius = 18
) {
  const vw = Math.max(200, Number(viewportWidth) || 1280);
  const vh = Math.max(200, Number(viewportHeight) || 720);
  const hasRect =
    anchorRect &&
    Number.isFinite(anchorRect.left) &&
    Number.isFinite(anchorRect.top) &&
    (anchorRect.width > 0 || anchorRect.height > 0);
  const w = hasRect ? Math.max(24, Number(anchorRect.width) || 56) : 56;
  const h = hasRect ? Math.max(24, Number(anchorRect.height) || 56) : 56;
  const left = hasRect ? Number(anchorRect.left) : (vw - w) / 2;
  const top = hasRect ? Number(anchorRect.top) : (vh - h) / 2;
  const cx = left + w / 2;
  const cy = top + h / 2;
  const dx = Math.round(cx - vw / 2);
  const dy = Math.round(cy - vh / 2);
  const radius = Math.max(0, Number(borderRadius) || 18);

  const fromScale = Number(
    Math.max(0.22, Math.min(0.65, Math.max(w / vw, h / vh) * 1.4)).toFixed(4)
  );
  const unscaledW = Math.min(vw, w / fromScale);
  const unscaledH = Math.min(vh, h / fromScale);
  const clipX = Number(Math.max(0, (vw - unscaledW) / 2).toFixed(1));
  const clipY = Number(Math.max(0, (vh - unscaledH) / 2).toFixed(1));
  const clipRadius = Number((radius / fromScale).toFixed(1));
  const targetScale = Number(
    Math.max(8, Math.min(26, Math.hypot(vw, vh) / Math.max(w, h, 36))).toFixed(2)
  );
  const insetTop = Math.max(0, Math.round(top));
  const insetRight = Math.max(0, Math.round(vw - (left + w)));
  const insetBottom = Math.max(0, Math.round(vh - (top + h)));
  const insetLeft = Math.max(0, Math.round(left));
  const startClipPath = `inset(${insetTop}px ${insetRight}px ${insetBottom}px ${insetLeft}px round ${radius}px)`;
  const endClipPath = "inset(0px 0px 0px 0px round 0px)";

  return {
    left: Math.round(left),
    top: Math.round(top),
    width: Math.round(w),
    height: Math.round(h),
    borderRadius: radius,
    viewportWidth: vw,
    viewportHeight: vh,
    cx: Math.round(cx),
    cy: Math.round(cy),
    dx,
    dy,
    tx: -dx,
    ty: -dy,
    fromScale,
    targetScale,
    clipX,
    clipY,
    clipRadius,
    insetTop,
    insetRight,
    insetBottom,
    insetLeft,
    startClipPath,
    endClipPath,
  };
}

function ensureLaunchWindowEl() {
  if (typeof document === "undefined" || !document.body) return null;
  let winEl = document.getElementById("mozaika-home-launch-window");
  if (!winEl) {
    const progBar = createEl("div", { className: "mozaika-launch-progress-bar" });
    const progTrack = createEl("div", { className: "mozaika-launch-progress-track" }, [progBar]);
    const icon = createEl("img", { className: "mozaika-launch-window-icon", alt: "" });
    icon.addEventListener?.("error", () => {
      icon.hidden = true;
    });
    const title = createEl("span", { className: "mozaika-launch-window-title" });
    const content = createEl("div", { className: "mozaika-launch-window-content" }, [icon, title]);
    winEl = createEl(
      "div",
      { id: "mozaika-home-launch-window", hidden: true, "aria-hidden": "true" },
      [progTrack, content]
    );
    document.body.appendChild(winEl);
  }
  return winEl;
}

function resetHomeLaunchTransition() {
  if (launchHandoffTimer !== null) {
    clearTimeout(launchHandoffTimer);
    launchHandoffTimer = null;
  }
  if (launchResetTimer !== null) {
    clearTimeout(launchResetTimer);
    launchResetTimer = null;
  }
  if (typeof document !== "undefined") {
    if (document.documentElement) {
      delete document.documentElement.dataset.launchingTab;
    }
    document.querySelectorAll?.(".is-launching-source")?.forEach?.((el) => {
      el.classList?.remove?.("is-launching-source");
    });
    const winEl = document.getElementById("mozaika-home-launch-window");
    if (winEl) {
      winEl.hidden = true;
    }
  }
}

function triggerSearchLaunchTransition(pillEl = null) {
  const vw =
    (typeof window !== "undefined" && window.innerWidth) ||
    document?.documentElement?.clientWidth ||
    1280;
  const vh =
    (typeof window !== "undefined" && window.innerHeight) ||
    document?.documentElement?.clientHeight ||
    720;
  const targetEl = pillEl || dom.searchMount?.querySelector?.(".mozaika-home-search-pill") || dom.searchMount;
  const rect = targetEl?.getBoundingClientRect?.() || null;
  const geom = computeLaunchPortalTransform(rect, vw, vh, 26);
  const launchOrigin = {
    kind: "search",
    ...geom,
    iconUrl: "",
  };

  const reducedMotion =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reducedMotion && typeof document !== "undefined" && document.documentElement && dom.shell) {
    resetHomeLaunchTransition();
    const root = document.documentElement;
    root.style.setProperty("--launch-origin-x", `${geom.cx}px`);
    root.style.setProperty("--launch-origin-y", `${geom.cy}px`);
    root.style.setProperty("--launch-clip-start", geom.startClipPath);
    root.style.setProperty("--launch-icon-dx", `${geom.dx}px`);
    root.style.setProperty("--launch-icon-dy", `${geom.dy}px`);
    const winEl = ensureLaunchWindowEl();
    if (winEl) {
      const iconEl = winEl.querySelector(".mozaika-launch-window-icon");
      const titleEl = winEl.querySelector(".mozaika-launch-window-title");
      if (iconEl) iconEl.hidden = true;
      if (titleEl) titleEl.textContent = "";
      winEl.hidden = false;
      void winEl.offsetWidth;
    }
    root.dataset.launchingTab = "search";
    launchResetTimer = setTimeout(resetHomeLaunchTransition, 10000);
    launchResetTimer?.unref?.();
  }
  return Promise.resolve(launchOrigin);
}

function launchAppUrl(app, opts = {}) {
  if (!app?.url) return;
  const live = getEssentialLiveApp(app);
  const essentialId = opts.newTab ? null : (app.essentialId || live?.id || null);

  const vw =
    (typeof window !== "undefined" && window.innerWidth) ||
    document?.documentElement?.clientWidth ||
    1280;
  const vh =
    (typeof window !== "undefined" && window.innerHeight) ||
    document?.documentElement?.clientHeight ||
    720;
  const sourceEl = opts.sourceEl || null;
  const iconWrap =
    sourceEl?.querySelector?.(".mozaika-home-tile-icon-wrap, .mozaika-folder-app-icon") || sourceEl;
  const rect = opts.anchorRect || iconWrap?.getBoundingClientRect?.() || null;
  const geom = computeLaunchPortalTransform(rect, vw, vh, 18);
  const iconUrl = live?.icon || app.icon || deriveFaviconFromUrl(app.url);
  const launchOrigin = {
    kind: "app",
    ...geom,
    iconUrl,
    title: app.title || "",
  };

  const reducedMotion =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (
    !reducedMotion &&
    !opts.immediate &&
    typeof document !== "undefined" &&
    document.documentElement &&
    dom.shell
  ) {
    resetHomeLaunchTransition();
    sourceEl?.classList?.add?.("is-launching-source");
    const root = document.documentElement;
    root.style.setProperty("--launch-origin-x", `${geom.cx}px`);
    root.style.setProperty("--launch-origin-y", `${geom.cy}px`);
    root.style.setProperty("--launch-clip-start", geom.startClipPath);
    root.style.setProperty("--launch-icon-dx", `${geom.dx}px`);
    root.style.setProperty("--launch-icon-dy", `${geom.dy}px`);

    const winEl = ensureLaunchWindowEl();
    if (winEl) {
      const iconEl = winEl.querySelector(".mozaika-launch-window-icon");
      const titleEl = winEl.querySelector(".mozaika-launch-window-title");
      if (iconEl) {
        if (iconUrl) {
          iconEl.setAttribute("src", iconUrl);
          iconEl.hidden = false;
        } else {
          iconEl.hidden = true;
        }
      }
      if (titleEl) {
        titleEl.textContent = app.title || "";
      }
      winEl.hidden = false;
      void winEl.offsetWidth;
    }

    root.dataset.launchingTab = "app";
    launchResetTimer = setTimeout(resetHomeLaunchTransition, 10000);
    launchResetTimer?.unref?.();
  }

  request("OpenAppUrl", {
    url: app.url,
    essentialId,
    newTab: Boolean(opts.newTab),
    openInSplit: Boolean(opts.openInSplit),
    launchOrigin,
  }).catch((err) => {
    console.warn("[MozaikaHome] OpenAppUrl failed:", err);
  });
}

function findItemLocation(itemId) {
  for (let p = 0; p < state.homeState.pages.length; p++) {
    const items = state.homeState.pages[p].items;
    const idx = items.findIndex((it) => it.id === itemId);
    if (idx !== -1) {
      return { pageIndex: p, index: idx, item: items[idx] };
    }
  }
  return null;
}

function findFirstFreeSlotAcrossPages(colSpan = 1, rowSpan = 1, preferredPage = state.homeState.activePage) {
  const { cols, rows } = getActiveGridDimensions();
  const pages = state.homeState.pages;
  const start = Math.max(0, Math.min(pages.length - 1, preferredPage));

  const order = [start];
  for (let i = 0; i < pages.length; i++) {
    if (i !== start) order.push(i);
  }

  for (const pIdx of order) {
    const slot = findNearestFreeSlot(pages[pIdx].items, cols, rows, 0, 0, colSpan, rowSpan);
    if (slot) return { pageIndex: pIdx, ...slot };
  }

  const newPage = { id: makeId("page"), items: [] };
  pages.push(newPage);
  return {
    pageIndex: pages.length - 1,
    col: 0,
    row: 0,
    colSpan: Math.min(colSpan, cols),
    rowSpan: Math.min(rowSpan, rows),
  };
}

function addAppTileToHome(appInput, { targetPage = state.homeState.activePage } = {}) {
  const app = sanitizeAppRecord(appInput);
  if (!app) return null;
  const placement = findFirstFreeSlotAcrossPages(1, 1, targetPage);
  const tile = {
    id: makeId("tile"),
    type: "app",
    col: placement.col,
    row: placement.row,
    colSpan: 1,
    rowSpan: 1,
    app,
  };
  state.homeState.pages[placement.pageIndex].items.push(tile);
  state.homeState.activePage = placement.pageIndex;
  persistHomeState();
  renderGridAndFooter();
  showToast(`Added ${app.title}`);
  return tile;
}

function addWidgetToHome(widgetId, sizeStr = null) {
  const def = widgetManager?.getWidgetDefinition?.(widgetId);
  const defaultSize = sizeStr || def?.defaultSize || "2x1";
  const { colSpan, rowSpan } = parseSizeStr(defaultSize, 2, 1);
  const settings = widgetManager?.getDefaultSettings?.(widgetId) || {};
  const placement = findFirstFreeSlotAcrossPages(colSpan, rowSpan, state.homeState.activePage);

  const widgetItem = {
    id: makeId("widget"),
    type: "widget",
    widgetId,
    col: placement.col,
    row: placement.row,
    colSpan: placement.colSpan,
    rowSpan: placement.rowSpan,
    settings,
  };

  state.homeState.pages[placement.pageIndex].items.push(widgetItem);
  state.homeState.activePage = placement.pageIndex;
  persistHomeState();
  renderGridAndFooter();
  if (state.drawerOpen && state.drawerTab === "library") {
    renderCustomizeLibraryPanel();
  }
  showToast(`Added ${def?.name || "Widget"}`);
  return widgetItem;
}

function removeGridItem(itemId) {
  const loc = findItemLocation(itemId);
  if (!loc) return false;
  if (loc.item.type === "widget") {
    const cached = mountedWidgetEls.get(itemId);
    if (cached?.el) widgetResizeObserver?.unobserve?.(cached.el);
    widgetManager?.unmountWidget?.(itemId);
    mountedWidgetEls.delete(itemId);
  }
  state.homeState.pages[loc.pageIndex].items.splice(loc.index, 1);
  if (state.openFolderId === itemId) {
    closeFolderModal({ immediate: true });
  }
  if (!state.editMode) {
    state.homeState = trimTrailingBlankPages(state.homeState, state.keepBlankPageId);
  }
  persistHomeState();
  renderGridAndFooter();
  if (state.drawerOpen && state.drawerTab === "library") {
    renderCustomizeLibraryPanel();
  }
  return true;
}

function createNewFolderOnCurrentPage(prefCol = 0, prefRow = 0) {
  const { cols, rows } = getActiveGridDimensions();
  const pageIdx = state.homeState.activePage;
  const page = state.homeState.pages[pageIdx];
  let slot = findNearestFreeSlot(page.items, cols, rows, prefCol, prefRow, 1, 1);
  let targetPageIdx = pageIdx;
  if (!slot) {
    const placed = findFirstFreeSlotAcrossPages(1, 1, pageIdx);
    targetPageIdx = placed.pageIndex;
    slot = placed;
  }
  const folder = {
    id: makeId("folder"),
    type: "folder",
    name: "New Folder",
    col: slot.col,
    row: slot.row,
    colSpan: 1,
    rowSpan: 1,
    apps: [],
  };
  state.homeState.pages[targetPageIdx].items.push(folder);
  state.homeState.activePage = targetPageIdx;
  persistHomeState();
  renderGridAndFooter();
  openFolderModal(folder.id, { focusTitle: true });
  return folder;
}

function setResizingWidget(widgetId) {
  const nextId = widgetId || null;
  state.resizingWidgetId = nextId;
  if (dom.viewport) {
    if (nextId) dom.viewport.setAttribute("data-resizing", "true");
    else dom.viewport.removeAttribute("data-resizing");
  }
  for (const [id, entry] of mountedWidgetEls) {
    if (id === nextId) {
      entry.el.dataset.resizing = "true";
    } else {
      delete entry.el.dataset.resizing;
    }
  }
}

function setEditMode(enabled) {
  const next = Boolean(enabled);
  if (state.editMode === next) return;
  if (next) searchController?.closeDropdown?.();
  if (!next) setResizingWidget(null);
  state.editMode = next;
  if (!next) {
    state.keepBlankPageId = null;
    state.homeState = trimTrailingBlankPages(state.homeState);
    persistHomeState();
  }
  syncGridRootAttributes();
  renderGridAndFooter();
}

function goToPage(pageIdx) {
  const maxPage = Math.max(0, state.homeState.pages.length - 1);
  const clamped = Math.max(0, Math.min(maxPage, Number(pageIdx) || 0));
  if (clamped === state.homeState.activePage) return;

  const prevPage = state.homeState.pages[state.homeState.activePage];
  if (prevPage && prevPage.id === state.keepBlankPageId && prevPage.items.length === 0) {
    state.keepBlankPageId = null;
    if (!state.editMode) {
      state.homeState = trimTrailingBlankPages(state.homeState);
    }
  }
  state.homeState.activePage = Math.min(clamped, state.homeState.pages.length - 1);
  updateCarouselTransform();
  renderPageDots();
  updateEdgeNavState();
}

function addNewPage({ switchTo = true } = {}) {
  const page = { id: makeId("page"), items: [] };
  state.homeState.pages.push(page);
  state.keepBlankPageId = page.id;
  if (switchTo) {
    state.homeState.activePage = state.homeState.pages.length - 1;
  }
  renderGridAndFooter();
  return page;
}

function setGridPreset(preset) {
  if (!GRID_PRESETS[preset]) return;
  state.homeState = reflowStateForGridPreset(
    state.homeState,
    preset,
    getActiveGridDimensions(preset)
  );
  syncGridRootAttributes();
  persistHomeState();
  renderGridAndFooter();
  request("ThemeCustomize", {
    op: "setGridPreset",
    gridPreset: preset,
    workspaceId: state.workspaceId || undefined,
  }).catch(() => {});
  if (state.drawerOpen && state.drawerTab === "appearance") {
    renderCustomizeAppearancePanel();
  }
}

function syncSearchPositionDom(position) {
  const pos = position === "bottom" ? "bottom" : "top";
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.setAttribute("data-search-position", pos);
  }
  if (!dom.searchMount) return;
  if (pos === "bottom") {
    if (dom.searchBottomSlot && dom.searchMount.parentElement !== dom.searchBottomSlot) {
      dom.searchBottomSlot.appendChild(dom.searchMount);
    }
  } else if (dom.topbar && dom.searchMount.parentElement !== dom.topbar) {
    if (dom.topbarActions && dom.topbarActions.parentElement === dom.topbar) {
      dom.topbar.insertBefore(dom.searchMount, dom.topbarActions);
    } else {
      dom.topbar.appendChild(dom.searchMount);
    }
  }
}

function setSearchPosition(position) {
  const pos = position === "bottom" ? "bottom" : "top";
  if (state.homeState.searchPosition === pos) return;
  searchController?.closeDropdown?.();
  state.homeState.searchPosition = pos;
  syncGridRootAttributes();
  persistHomeState();
  renderGridPages();
  request("ThemeCustomize", {
    op: "setSearchPosition",
    searchPosition: pos,
    workspaceId: state.workspaceId || undefined,
  }).catch(() => {});
  if (state.drawerOpen && state.drawerTab === "appearance") {
    renderCustomizeAppearancePanel();
  }
}

function setIconSize(size) {
  if (!ICON_SIZES.includes(size)) return;
  state.homeState.iconSize = size;
  syncGridRootAttributes();
  persistHomeState();
  request("ThemeCustomize", {
    op: "setIconSize",
    iconSize: size,
    workspaceId: state.workspaceId || undefined,
  }).catch(() => {});
  if (state.drawerOpen && state.drawerTab === "appearance") {
    renderCustomizeAppearancePanel();
  }
}

// ============================================================================
// Widget Manager Callbacks
// ============================================================================

function handleUpdateWidgetSettings(instanceId, newSettings, options = {}) {
  const loc = findItemLocation(instanceId);
  if (!loc || loc.item.type !== "widget") return;
  loc.item.settings = { ...(loc.item.settings || {}), ...(newSettings || {}) };
  if (!options?.skipRemount) {
    widgetManager?.updateWidget?.(instanceId, loc.item);
  }
  persistHomeState({ immediate: options?.immediate !== false });
  if (!options?.skipRemount && state.drawerOpen && state.drawerTab === "library") {
    renderCustomizeLibraryPanel();
  }
}

function handleResizeWidget(instanceId, sizeArg) {
  const loc = findItemLocation(instanceId);
  if (!loc || loc.item.type !== "widget") return false;
  const page = state.homeState.pages[loc.pageIndex];
  const { cols, rows } = getActiveGridDimensions();

  let requestedColSpan;
  let requestedRowSpan;
  let hasExplicitOrigin = false;
  let requestedCol = loc.item.col;
  let requestedRow = loc.item.row;

  if (sizeArg && typeof sizeArg === "object") {
    if (Number.isFinite(Number(sizeArg.col)) && Number.isFinite(Number(sizeArg.row))) {
      hasExplicitOrigin = true;
      requestedCol = Math.max(0, Math.round(Number(sizeArg.col)));
      requestedRow = Math.max(0, Math.round(Number(sizeArg.row)));
    }
    if (sizeArg.colSpan && sizeArg.rowSpan) {
      requestedColSpan = Math.max(1, Math.round(Number(sizeArg.colSpan)));
      requestedRowSpan = Math.max(1, Math.round(Number(sizeArg.rowSpan)));
    } else {
      ({ colSpan: requestedColSpan, rowSpan: requestedRowSpan } = parseSizeStr(
        sizeArg.size,
        loc.item.colSpan,
        loc.item.rowSpan
      ));
    }
  } else {
    ({ colSpan: requestedColSpan, rowSpan: requestedRowSpan } = parseSizeStr(
      sizeArg,
      loc.item.colSpan,
      loc.item.rowSpan
    ));
  }

  const maxExistingRowEnd = page.items.reduce(
    (m, it) => (it.id === instanceId ? m : Math.max(m, (Number(it.row) || 0) + (Number(it.rowSpan) || 1))),
    0
  );
  const effectiveRows = Math.max(rows, maxExistingRowEnd, requestedRow + requestedRowSpan);
  const spanC = Math.min(requestedColSpan, cols);
  const spanR = Math.min(requestedRowSpan, effectiveRows);

  const clampedCol = Math.max(0, Math.min(requestedCol, cols - spanC));
  const clampedRow = Math.max(0, Math.min(requestedRow, effectiveRows - spanR));

  let targetSlot = null;
  if (
    canPlaceItem(
      page.items,
      { col: clampedCol, row: clampedRow, colSpan: spanC, rowSpan: spanR },
      cols,
      effectiveRows,
      instanceId
    )
  ) {
    targetSlot = { col: clampedCol, row: clampedRow, colSpan: spanC, rowSpan: spanR };
  } else if (!hasExplicitOrigin) {
    targetSlot = findNearestFreeSlot(
      page.items,
      cols,
      effectiveRows,
      loc.item.col,
      loc.item.row,
      spanC,
      spanR,
      instanceId
    );
  }

  if (!targetSlot) {
    showToast("Not enough free space on this page to resize widget");
    widgetManager?.updateWidget?.(instanceId, loc.item);
    return false;
  }

  loc.item.col = targetSlot.col;
  loc.item.row = targetSlot.row;
  loc.item.colSpan = targetSlot.colSpan;
  loc.item.rowSpan = targetSlot.rowSpan;
  delete loc.item.size;

  const cached = mountedWidgetEls.get(instanceId);
  if (cached) {
    cached.signature = JSON.stringify({
      widgetId: loc.item.widgetId,
      colSpan: loc.item.colSpan,
      rowSpan: loc.item.rowSpan,
      settings: loc.item.settings || {},
    });
  }

  widgetManager?.updateWidget?.(instanceId, loc.item);
  persistHomeState();
  renderGridAndFooter();
  return {
    ok: true,
    col: targetSlot.col,
    row: targetSlot.row,
    colSpan: targetSlot.colSpan,
    rowSpan: targetSlot.rowSpan,
  };
}

function handleRemoveWidget(instanceId) {
  removeGridItem(instanceId);
}

// ============================================================================
// Grid Rendering
// ============================================================================

function buildAppTileElement(item, pageIndex) {
  const app = item.app;
  const live = getEssentialLiveApp(app);
  const appState = live?.state || "dormant";

  const tile = createEl("div", {
    className: "mozaika-home-item mozaika-home-tile",
    draggable: "true",
    tabIndex: "0",
    role: "button",
    "aria-label": app.title,
    dataset: {
      itemId: item.id,
      itemType: "app",
      pageIndex,
      colspan: 1,
      rowspan: 1,
      state: appState,
    },
    style: {
      gridColumn: `${item.col + 1} / span 1`,
      gridRow: `${item.row + 1} / span 1`,
    },
  });
  tile.style.setProperty("--item-col", String(item.col));
  tile.style.setProperty("--item-row", String(item.row));
  tile.style.setProperty("--item-colspan", "1");
  tile.style.setProperty("--item-rowspan", "1");

  const iconWrap = createEl("div", { className: "mozaika-home-tile-icon-wrap" }, [
    createFaviconImg(live?.icon || app.icon, "mozaika-home-tile-icon"),
    live
      ? createEl("span", {
          className: "mozaika-home-tile-status",
          dataset: { state: appState },
          title: appState === "active" ? "Active App" : appState === "open" ? "Open App" : "Essential App",
        })
      : null,
  ]);

  const removeBtn = createEl(
    "button",
    {
      type: "button",
      className: "mozaika-home-item-remove",
      "aria-label": `Remove ${app.title}`,
      title: "Remove",
    },
    "×"
  );
  removeBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    removeGridItem(item.id);
  });

  const label = createEl("span", {
    className: "mozaika-home-tile-label",
    textContent: app.title,
  });

  tile.appendChild(iconWrap);
  tile.appendChild(label);
  tile.appendChild(removeBtn);

  tile.addEventListener("click", (e) => {
    if (state.editMode) return;
    e.preventDefault();
    launchAppUrl(app, {
      newTab: Boolean(e.ctrlKey || e.metaKey || e.shiftKey),
      openInSplit: Boolean(e.altKey),
      sourceEl: tile,
    });
  });

  tile.addEventListener("auxclick", (e) => {
    if (e.button === 1) {
      e.preventDefault();
      launchAppUrl(app, { newTab: true, sourceEl: tile });
    }
  });

  tile.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (!state.editMode) launchAppUrl(app, { sourceEl: tile });
    }
  });

  tile.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    e.stopPropagation();
    openContextMenu(e.clientX, e.clientY, { kind: "app", item, pageIndex });
  });

  attachGridItemDragHandlers(tile, item, pageIndex);
  return tile;
}

function buildFolderTileElement(item, pageIndex) {
  const apps = Array.isArray(item.apps) ? item.apps : [];
  const previewIcons = apps.slice(0, 4).map((a) => {
    const live = getEssentialLiveApp(a);
    return createFaviconImg(live?.icon || a.icon, "mozaika-folder-mini-icon");
  });

  const tile = createEl("div", {
    className: "mozaika-home-item mozaika-home-folder-tile",
    draggable: "true",
    tabIndex: "0",
    role: "button",
    "aria-label": `${item.name || "Folder"} folder (${apps.length} apps)`,
    dataset: {
      itemId: item.id,
      itemType: "folder",
      pageIndex,
      colspan: 1,
      rowspan: 1,
    },
    style: {
      gridColumn: `${item.col + 1} / span 1`,
      gridRow: `${item.row + 1} / span 1`,
    },
  });
  tile.style.setProperty("--item-col", String(item.col));
  tile.style.setProperty("--item-row", String(item.row));
  tile.style.setProperty("--item-colspan", "1");
  tile.style.setProperty("--item-rowspan", "1");

  const previewGrid = createEl(
    "div",
    { className: "mozaika-folder-preview-grid mozaika-folder-squircle" },
    previewIcons
  );

  const removeBtn = createEl(
    "button",
    {
      type: "button",
      className: "mozaika-home-item-remove",
      "aria-label": `Remove folder ${item.name}`,
      title: "Remove folder",
    },
    "×"
  );
  removeBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    removeGridItem(item.id);
  });

  const label = createEl("span", {
    className: "mozaika-home-tile-label",
    textContent: item.name || "Folder",
  });

  tile.appendChild(previewGrid);
  tile.appendChild(label);
  tile.appendChild(removeBtn);

  tile.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    openFolderModal(item.id);
  });

  tile.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openFolderModal(item.id);
    }
  });

  tile.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    e.stopPropagation();
    openContextMenu(e.clientX, e.clientY, { kind: "folder", item, pageIndex });
  });

  attachGridItemDragHandlers(tile, item, pageIndex);
  return tile;
}

function getWidgetTypeClass(widgetId) {
  if (widgetId === "builtin:clock") return "mozaika-widget-clock";
  if (widgetId === "builtin:weather") return "mozaika-widget-weather";
  if (widgetId === "builtin:media") return "mozaika-widget-media";
  if (widgetId === "builtin:note") return "mozaika-widget-note";
  if (widgetId === "builtin:tasks") return "mozaika-widget-tasks";
  if (widgetId === "builtin:search") return "mozaika-widget-search";
  return "mozaika-widget-community";
}

function syncWidgetEstimatedPixelVars(el, colSpan, rowSpan) {
  if (!el?.style) return;
  const c = Math.max(1, Number(colSpan) || 1);
  const r = Math.max(1, Number(rowSpan) || 1);
  const dims = getActiveGridDimensions();
  const estW = Math.max(64, c * (dims.cellWidth || 120) + Math.max(0, c - 1) * (dims.gapX || 12));
  const estH = Math.max(64, r * (dims.cellHeight || 110) + Math.max(0, r - 1) * (dims.gapY || 12));
  el.style.setProperty("--mozaika-widget-w", `${Math.round(estW)}px`);
  el.style.setProperty("--mozaika-widget-h", `${Math.round(estH)}px`);
}

function applyWidgetElementGridPosition(el, item, pageIndex) {
  el.dataset.pageIndex = String(pageIndex);
  el.dataset.colspan = String(item.colSpan);
  el.dataset.rowspan = String(item.rowSpan);
  el.style.gridColumn = `${item.col + 1} / span ${item.colSpan}`;
  el.style.gridRow = `${item.row + 1} / span ${item.rowSpan}`;
  el.style.setProperty("--item-col", String(item.col));
  el.style.setProperty("--item-row", String(item.row));
  el.style.setProperty("--item-colspan", String(item.colSpan));
  el.style.setProperty("--item-rowspan", String(item.rowSpan));
  syncWidgetEstimatedPixelVars(el, item.colSpan, item.rowSpan);
  const resizeBadge = el.querySelector?.(".mozaika-widget-resize-badge");
  if (resizeBadge) {
    resizeBadge.textContent = `${item.colSpan} × ${item.rowSpan}`;
  }
}

const RESIZE_HANDLE_DIRECTIONS = Object.freeze(["n", "e", "s", "w", "nw", "ne", "sw", "se"]);

function computeGridMetricsForPage(pageEl, cols, gridRows) {
  const rect = pageEl.getBoundingClientRect();
  const cs = typeof getComputedStyle === "function" ? getComputedStyle(pageEl) : null;
  const padL = parseFloat(cs?.paddingLeft || "0") || 0;
  const padR = parseFloat(cs?.paddingRight || "0") || 0;
  const padT = parseFloat(cs?.paddingTop || "0") || 0;
  const padB = parseFloat(cs?.paddingBottom || "0") || 0;
  const dims = getActiveGridDimensions();
  const parsedGapX = parseFloat(cs?.columnGap || "");
  const parsedGapY = parseFloat(cs?.rowGap || "");
  const gapX = Number.isFinite(parsedGapX) ? parsedGapX : dims.gapX || 12;
  const gapY = Number.isFinite(parsedGapY) ? parsedGapY : dims.gapY || 12;

  const innerW = Math.max(cols * 40, rect.width - padL - padR);
  const totalH = Math.max(rect.height, pageEl.scrollHeight || rect.height);
  const innerH = Math.max(gridRows * 40, totalH - padT - padB);
  const colWidth = Math.max(24, (innerW - gapX * Math.max(0, cols - 1)) / cols);
  const rowHeight = Math.max(24, (innerH - gapY * Math.max(0, gridRows - 1)) / gridRows);

  return {
    rectLeft: rect.left,
    rectTop: rect.top,
    padL,
    padT,
    gapX,
    gapY,
    colStride: colWidth + gapX,
    rowStride: rowHeight + gapY,
  };
}

function attachWidgetResizeHandlers(card, resizeFrame, widgetId) {
  for (const handleEl of resizeFrame.querySelectorAll(".mozaika-widget-resize-handle")) {
    const dir = handleEl.dataset.resizeHandle || "se";
    handleEl.addEventListener("pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      const loc = findItemLocation(widgetId);
      const pageEl = card.closest(".mozaika-home-page");
      if (!loc || !pageEl) return;

      const page = state.homeState.pages[loc.pageIndex];
      const { cols, rows } = getActiveGridDimensions();
      const maxExistingRowEnd = page.items.reduce(
        (m, it) => Math.max(m, (Number(it.row) || 0) + (Number(it.rowSpan) || 1)),
        0
      );
      const maxGridRows = Math.max(rows, maxExistingRowEnd, Number(pageEl.dataset.displayRows) || rows);
      const metrics = computeGridMetricsForPage(pageEl, cols, maxGridRows);

      const origRect = {
        col: loc.item.col,
        row: loc.item.row,
        colSpan: loc.item.colSpan || 1,
        rowSpan: loc.item.rowSpan || 1,
      };
      let liveRect = { ...origRect, blocked: false };
      let settled = false;

      const wasDraggable = card.draggable;
      card.draggable = false;
      card.classList.add("is-resizing-active");
      setResizingWidget(widgetId);

      try {
        handleEl.setPointerCapture?.(e.pointerId);
      } catch (_) {}

      const applyLiveRect = (nextRect) => {
        showDropPreviewOnPage(pageEl, nextRect.col, nextRect.row, nextRect.colSpan, nextRect.rowSpan, {
          isResize: true,
          blocked: nextRect.blocked,
          label: `${nextRect.colSpan} × ${nextRect.rowSpan}`,
        });
        if (
          nextRect.col !== liveRect.col ||
          nextRect.row !== liveRect.row ||
          nextRect.colSpan !== liveRect.colSpan ||
          nextRect.rowSpan !== liveRect.rowSpan
        ) {
          liveRect = nextRect;
          applyWidgetElementGridPosition(card, nextRect, loc.pageIndex);
          widgetManager?.updateWidget?.(widgetId, {
            ...loc.item,
            col: nextRect.col,
            row: nextRect.row,
            colSpan: nextRect.colSpan,
            rowSpan: nextRect.rowSpan,
            size: `${nextRect.colSpan}x${nextRect.rowSpan}`,
          });
        } else {
          liveRect = nextRect;
        }
      };

      applyLiveRect(liveRect);

      const finishResize = (commit) => {
        if (settled) return;
        settled = true;
        activeWidgetResize = null;
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", onPointerCancel);
        try {
          handleEl.releasePointerCapture?.(e.pointerId);
        } catch (_) {}

        card.draggable = wasDraggable;
        card.classList.remove("is-resizing-active");
        document.querySelectorAll(".mozaika-home-drop-preview").forEach((n) => n.remove());

        if (commit) {
          const changed =
            liveRect.col !== origRect.col ||
            liveRect.row !== origRect.row ||
            liveRect.colSpan !== origRect.colSpan ||
            liveRect.rowSpan !== origRect.rowSpan;
          if (changed) {
            handleResizeWidget(widgetId, {
              col: liveRect.col,
              row: liveRect.row,
              colSpan: liveRect.colSpan,
              rowSpan: liveRect.rowSpan,
            });
          } else {
            applyWidgetElementGridPosition(card, origRect, loc.pageIndex);
          }
        } else {
          applyWidgetElementGridPosition(card, origRect, loc.pageIndex);
          widgetManager?.updateWidget?.(widgetId, loc.item);
        }
      };

      const onPointerMove = (ev) => {
        if (ev.pointerId !== undefined && e.pointerId !== undefined && ev.pointerId !== e.pointerId) {
          return;
        }
        const relX = ev.clientX - metrics.rectLeft - metrics.padL;
        const relY = ev.clientY - metrics.rectTop + (pageEl.scrollTop || 0) - metrics.padT;
        const targetEdgeCol = Math.round((relX + metrics.gapX * 0.5) / metrics.colStride);
        const targetEdgeRow = Math.round((relY + metrics.gapY * 0.5) / metrics.rowStride);

        const nextRect = computeResizedGridBounds({
          origCol: origRect.col,
          origRow: origRect.row,
          origColSpan: origRect.colSpan,
          origRowSpan: origRect.rowSpan,
          handle: dir,
          targetEdgeCol,
          targetEdgeRow,
          cols,
          rows: maxGridRows,
          items: page.items,
          ignoreId: widgetId,
        });
        applyLiveRect(nextRect);
      };

      const onPointerUp = (ev) => {
        if (ev.pointerId !== undefined && e.pointerId !== undefined && ev.pointerId !== e.pointerId) {
          return;
        }
        finishResize(true);
      };

      const onPointerCancel = () => {
        finishResize(false);
      };

      activeWidgetResize = {
        itemId: widgetId,
        cancel: () => finishResize(false),
      };

      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerCancel);
    });
  }
}

function getOrMountWidgetElement(item, pageIndex) {
  const signature = JSON.stringify({
    widgetId: item.widgetId,
    colSpan: item.colSpan,
    rowSpan: item.rowSpan,
    settings: item.settings || {},
  });
  const cached = mountedWidgetEls.get(item.id);

  if (cached && cached.pageIdx === pageIndex) {
    applyWidgetElementGridPosition(cached.el, item, pageIndex);
    if (state.resizingWidgetId === item.id) cached.el.dataset.resizing = "true";
    else delete cached.el.dataset.resizing;
    if (cached.signature !== signature) {
      cached.signature = signature;
      widgetManager?.updateWidget?.(item.id, item);
    }
    return cached.el;
  }

  if (cached) {
    // Page changed: unmount before remounting in new page so iframes initialize cleanly
    widgetManager?.unmountWidget?.(item.id);
    mountedWidgetEls.delete(item.id);
  }

  const card = createEl("div", {
    className: `mozaika-home-item mozaika-home-widget ${getWidgetTypeClass(item.widgetId)}`,
    draggable: "true",
    dataset: {
      itemId: item.id,
      itemType: "widget",
      widgetId: item.widgetId,
      pageIndex,
      colspan: item.colSpan,
      rowspan: item.rowSpan,
      ...(state.resizingWidgetId === item.id ? { resizing: "true" } : {}),
    },
  });
  applyWidgetElementGridPosition(card, item, pageIndex);

  const resizeBtn = createEl(
    "button",
    {
      type: "button",
      className: "mozaika-widget-ctrl-btn mozaika-widget-resize-btn",
      "aria-label": "Resize widget",
      title: "Resize widget",
    },
    createSvgIcon(
      "0 0 24 24",
      [
        { d: "M15 3h6v6" },
        { d: "M9 21H3v-6" },
        { d: "M21 3l-7 7" },
        { d: "M3 21l7-7" },
      ],
      13
    )
  );
  resizeBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    setResizingWidget(state.resizingWidgetId === item.id ? null : item.id);
  });

  const settingsBtn = createEl(
    "button",
    {
      type: "button",
      className: "mozaika-widget-ctrl-btn",
      "aria-label": "Widget settings",
      title: "Widget settings",
    },
    createSvgIcon(
      "0 0 24 24",
      [
        { tag: "circle", cx: 12, cy: 12, r: 3 },
        {
          d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z",
        },
      ],
      14
    )
  );
  settingsBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const current = findItemLocation(item.id)?.item || item;
    widgetManager?.openSettingsModal?.(current);
  });

  const removeBtn = createEl(
    "button",
    {
      type: "button",
      className: "mozaika-widget-ctrl-btn mozaika-home-item-remove",
      "aria-label": "Remove widget",
      title: "Remove widget",
    },
    "×"
  );
  removeBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    removeGridItem(item.id);
  });

  const controls = createEl("div", { className: "mozaika-home-widget-controls" }, [
    resizeBtn,
    settingsBtn,
    removeBtn,
  ]);
  card.appendChild(controls);

  const resizeBadge = createEl("span", {
    className: "mozaika-widget-resize-badge",
    textContent: `${item.colSpan} × ${item.rowSpan}`,
  });
  const resizeFrame = createEl(
    "div",
    {
      className: "mozaika-widget-resize-frame",
      dataset: { resizeFrame: "true" },
    },
    [
      resizeBadge,
      ...RESIZE_HANDLE_DIRECTIONS.map((dir) =>
        createEl("div", {
          className: `mozaika-widget-resize-handle handle-${dir}`,
          dataset: { resizeHandle: dir, itemId: item.id },
          title: "Drag to resize",
        })
      ),
    ]
  );
  card.appendChild(resizeFrame);
  attachWidgetResizeHandlers(card, resizeFrame, item.id);

  card.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const current = findItemLocation(item.id)?.item || item;
    openContextMenu(e.clientX, e.clientY, { kind: "widget", item: current, pageIndex });
  });

  attachGridItemDragHandlers(card, item, pageIndex, { guardControls: true });

  widgetManager?.mountWidget?.(card, item);
  ensureWidgetResizeObserver()?.observe?.(card);
  mountedWidgetEls.set(item.id, { el: card, pageIdx: pageIndex, signature });
  return card;
}

function createGuideLayer(cols, rows, baseRows = rows) {
  const guideLayer = createEl("div", {
    className: "mozaika-home-grid-guides",
    "aria-hidden": "true",
  });
  const centerCol = cols % 2 === 1 ? Math.floor(cols / 2) : -1;
  const centerRow = baseRows % 2 === 1 ? Math.floor(baseRows / 2) : -1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const dataset = {};
      if (c === centerCol) dataset.centerCol = "true";
      if (r === centerRow) dataset.centerRow = "true";
      if (c === centerCol && r === centerRow) dataset.centerCell = "true";
      guideLayer.appendChild(createEl("div", { className: "mozaika-home-cell-guide", dataset }));
    }
  }
  return guideLayer;
}

function getOrCreatePageElement(page, pageIndex, cols, rows, displayRows = rows) {
  let pageEl = pageElsById.get(page.id);
  const guideRows = Math.max(rows, displayRows);
  const sig = `${cols}x${guideRows}:${rows}`;
  if (!pageEl) {
    pageEl = createEl("section", {
      className: "mozaika-home-page",
      dataset: { pageIndex, gridSig: sig, displayRows: guideRows },
      "aria-label": `Home page ${pageIndex + 1}`,
    });
    pageEl.addEventListener("contextmenu", (e) => {
      if (e.target.closest(".mozaika-home-item")) return;
      e.preventDefault();
      const pIdx = Number(pageEl.dataset.pageIndex) || 0;
      const cell = computeCellFromPointer(pageEl, e.clientX, e.clientY);
      openContextMenu(e.clientX, e.clientY, {
        kind: "page",
        pageIndex: pIdx,
        col: cell.col,
        row: cell.row,
      });
    });
    attachPageDropHandlers(pageEl);
    pageEl.appendChild(createGuideLayer(cols, guideRows, rows));
    pageElsById.set(page.id, pageEl);
  } else {
    pageEl.dataset.pageIndex = String(pageIndex);
    pageEl.dataset.displayRows = String(guideRows);
    pageEl.setAttribute("aria-label", `Home page ${pageIndex + 1}`);
    if (pageEl.dataset.gridSig !== sig) {
      pageEl.dataset.gridSig = sig;
      const oldGuide = pageEl.querySelector(".mozaika-home-grid-guides");
      const newGuide = createGuideLayer(cols, guideRows, rows);
      if (oldGuide) oldGuide.replaceWith(newGuide);
      else pageEl.prepend(newGuide);
    }
  }
  pageEl.style.setProperty("--home-cols", String(cols));
  pageEl.style.setProperty("--home-rows", String(rows));
  pageEl.style.setProperty("--mozaika-grid-cols", String(cols));
  pageEl.style.setProperty("--mozaika-grid-rows", String(rows));
  pageEl.style.setProperty("--mozaika-display-rows", String(guideRows));
  return pageEl;
}

function renderGridPages({ preserveTiles = false } = {}) {
  if (!dom.track) return;
  const { cols, rows } = getActiveGridDimensions();

  // Unmount widgets that were deleted or moved to a different page
  const activeWidgetPages = new Map();
  state.homeState.pages.forEach((page, pageIndex) => {
    for (const item of page.items) {
      if (item.type === "widget") activeWidgetPages.set(item.id, pageIndex);
    }
  });
  for (const [wid, cached] of mountedWidgetEls) {
    const targetPageIdx = activeWidgetPages.get(wid);
    if (targetPageIdx === undefined || targetPageIdx !== cached.pageIdx) {
      widgetResizeObserver?.unobserve?.(cached.el);
      widgetManager?.unmountWidget?.(wid);
      cached.el.remove();
      mountedWidgetEls.delete(wid);
    }
  }

  // Remove stale page elements
  const activePageIds = new Set(state.homeState.pages.map((p) => p.id));
  for (const [pid, pEl] of pageElsById) {
    if (!activePageIds.has(pid)) {
      pEl.remove();
      pageElsById.delete(pid);
    }
  }

  // Reconcile page elements in order without detaching existing pages/iframes
  state.homeState.pages.forEach((page, pageIndex) => {
    const { displayItems, displayRows } = projectPageItemsForViewport(page.items, cols, rows);
    const pageEl = getOrCreatePageElement(page, pageIndex, cols, rows, displayRows);

    // Keep stationary widgets mounted in-place; optionally reuse app/folder tiles on pure responsive reflows
    const keepItemEls = new Set();
    const existingTilesById = new Map();
    for (const item of displayItems) {
      if (item.type === "widget" && mountedWidgetEls.get(item.id)?.pageIdx === pageIndex) {
        keepItemEls.add(mountedWidgetEls.get(item.id).el);
      }
    }
    if (preserveTiles) {
      for (const child of pageEl.children) {
        const cid = child.dataset?.itemId;
        const ctype = child.dataset?.itemType;
        if (cid && (ctype === "app" || ctype === "folder")) {
          existingTilesById.set(cid, child);
        }
      }
      for (const item of displayItems) {
        if ((item.type === "app" || item.type === "folder") && existingTilesById.has(item.id)) {
          keepItemEls.add(existingTilesById.get(item.id));
        }
      }
    }

    Array.from(pageEl.children).forEach((child) => {
      if (child.classList.contains("mozaika-home-grid-guides")) return;
      if (child.classList.contains("mozaika-home-drop-preview")) return;
      if (keepItemEls.has(child)) return;
      child.remove();
    });

    for (const item of displayItems) {
      if (item.type === "app" || item.type === "folder") {
        const existingTile = preserveTiles ? existingTilesById.get(item.id) : null;
        if (existingTile) {
          existingTile.dataset.pageIndex = String(pageIndex);
          existingTile.style.gridColumn = `${item.col + 1} / span 1`;
          existingTile.style.gridRow = `${item.row + 1} / span 1`;
          existingTile.style.setProperty("--item-col", String(item.col));
          existingTile.style.setProperty("--item-row", String(item.row));
          existingTile.style.setProperty("--item-colspan", "1");
          existingTile.style.setProperty("--item-rowspan", "1");
        } else {
          pageEl.appendChild(
            item.type === "app"
              ? buildAppTileElement(item, pageIndex)
              : buildFolderTileElement(item, pageIndex)
          );
        }
      } else if (item.type === "widget") {
        const wEl = getOrMountWidgetElement(item, pageIndex);
        if (wEl.parentElement !== pageEl) {
          pageEl.appendChild(wEl);
        }
      }
    }

    const expectedAtIdx = dom.track.children[pageIndex];
    if (expectedAtIdx !== pageEl) {
      dom.track.insertBefore(pageEl, expectedAtIdx || null);
    }
  });

  updateCarouselTransform();
}

function updateCarouselTransform() {
  if (!dom.track) return;
  const idx = state.homeState.activePage || 0;
  dom.track.style.transform = `translate3d(${-idx * 100}%, 0, 0)`;
}

function updateEdgeNavState() {
  const idx = state.homeState.activePage || 0;
  const lastIdx = Math.max(0, state.homeState.pages.length - 1);
  if (dom.prevPageBtn) {
    dom.prevPageBtn.disabled = idx <= 0;
  }
  if (dom.nextPageBtn) {
    dom.nextPageBtn.disabled = idx >= lastIdx && !state.editMode && !dragContext;
  }
}

function renderPageDots() {
  if (!dom.pageDots) return;
  const frag = document.createDocumentFragment();
  const activeIdx = state.homeState.activePage || 0;

  state.homeState.pages.forEach((page, idx) => {
    const isActive = idx === activeIdx;
    const dot = createEl("button", {
      type: "button",
      className: `mozaika-home-page-dot${isActive ? " active" : ""}`,
      "aria-label": `Page ${idx + 1}`,
      title: `Page ${idx + 1}`,
      dataset: { pageIndex: idx },
    });
    if (isActive) dot.setAttribute("aria-current", "page");

    dot.addEventListener("click", () => goToPage(idx));
    dot.addEventListener("dragover", (e) => {
      if (!dragContext) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      dot.classList.add("is-drop-target");
    });
    dot.addEventListener("dragleave", () => dot.classList.remove("is-drop-target"));
    dot.addEventListener("drop", (e) => {
      dot.classList.remove("is-drop-target");
      if (!dragContext) return;
      e.preventDefault();
      e.stopPropagation();
      dropDraggedItemOntoPage(idx);
    });
    frag.appendChild(dot);
  });

  dom.pageDots.replaceChildren(frag);
}

function renderGridAndFooter() {
  syncGridRootAttributes();
  renderGridPages();
  renderPageDots();
  updateEdgeNavState();
  if (state.openFolderId) {
    renderOpenFolderContents();
  }
}

// ============================================================================
// Drag & Drop (Grid Cells, Folder Merge, Cross-Page Edge/Dot Drop, Folder Eject)
// ============================================================================

function computeCellFromPointer(pageEl, clientX, clientY) {
  const { cols, rows } = getActiveGridDimensions();
  const displayRows = Math.max(rows, Number(pageEl.dataset.displayRows) || rows);
  const rect = pageEl.getBoundingClientRect();
  if (!rect.width || !rect.height) return { col: 0, row: 0 };

  const cs = typeof getComputedStyle === "function" ? getComputedStyle(pageEl) : null;
  const padL = parseFloat(cs?.paddingLeft || "0") || 0;
  const padR = parseFloat(cs?.paddingRight || "0") || 0;
  const padT = parseFloat(cs?.paddingTop || "0") || 0;
  const padB = parseFloat(cs?.paddingBottom || "0") || 0;

  const innerW = Math.max(1, rect.width - padL - padR);
  const totalH = Math.max(rect.height, pageEl.scrollHeight || rect.height);
  const innerH = Math.max(1, totalH - padT - padB);

  const relX = Math.max(0, Math.min(innerW - 1, clientX - rect.left - padL));
  const relY = Math.max(0, Math.min(innerH - 1, clientY - rect.top + (pageEl.scrollTop || 0) - padT));
  return {
    col: Math.max(0, Math.min(cols - 1, Math.floor((relX / innerW) * cols))),
    row: Math.max(0, Math.min(displayRows - 1, Math.floor((relY / innerH) * displayRows))),
  };
}

function clearDragVisuals() {
  document.querySelectorAll(".is-dragging").forEach((n) => n.classList.remove("is-dragging"));
  document.querySelectorAll(".is-folder-target").forEach((n) => n.classList.remove("is-folder-target"));
  document.querySelectorAll(".is-drop-target").forEach((n) => n.classList.remove("is-drop-target"));
  document.querySelectorAll(".mozaika-home-drop-preview").forEach((n) => n.remove());
  dom.viewport?.removeAttribute("data-dragging");
  if (dom.folderBackdrop) {
    dom.folderBackdrop.classList.remove("is-dragging-out");
    dom.folderBackdrop.style.pointerEvents = "";
  }
  clearEdgeFlipTimer();
}

function clearEdgeFlipTimer() {
  clearTimeout(edgeFlipTimer);
  edgeFlipTimer = null;
  edgeFlipDir = 0;
}

function scheduleEdgeFlip(dir) {
  if (!dragContext || dir === 0) {
    clearEdgeFlipTimer();
    return;
  }
  if (edgeFlipDir === dir && edgeFlipTimer) return;
  clearEdgeFlipTimer();
  edgeFlipDir = dir;
  edgeFlipTimer = setTimeout(() => {
    edgeFlipTimer = null;
    if (!dragContext) return;
    const cur = state.homeState.activePage;
    if (dir < 0 && cur > 0) {
      goToPage(cur - 1);
    } else if (dir > 0) {
      if (cur < state.homeState.pages.length - 1) {
        goToPage(cur + 1);
      } else {
        addNewPage({ switchTo: true });
      }
    }
  }, 450);
}

function showDropPreviewOnPage(pageEl, col, row, colSpan, rowSpan, opts = {}) {
  document.querySelectorAll(".mozaika-home-drop-preview").forEach((n) => {
    if (n.parentElement !== pageEl) n.remove();
  });
  let preview = pageEl.querySelector(".mozaika-home-drop-preview");
  if (!preview) {
    preview = createEl("div", {
      className: "mozaika-home-drop-preview",
      "aria-hidden": "true",
    });
    pageEl.appendChild(preview);
  }
  preview.classList.toggle("is-resize-preview", Boolean(opts.isResize));
  if (opts.blocked) preview.dataset.blocked = "true";
  else delete preview.dataset.blocked;
  preview.dataset.colspan = String(colSpan);
  preview.dataset.rowspan = String(rowSpan);
  preview.style.gridColumn = `${col + 1} / span ${colSpan}`;
  preview.style.gridRow = `${row + 1} / span ${rowSpan}`;
  preview.style.setProperty("--item-col", String(col + 1));
  preview.style.setProperty("--item-row", String(row + 1));
  preview.style.setProperty("--item-colspan", String(colSpan));
  preview.style.setProperty("--item-rowspan", String(rowSpan));

  let badge = preview.querySelector(".mozaika-drop-preview-badge");
  const showBadge = Boolean(opts.label || opts.isResize || colSpan > 1 || rowSpan > 1);
  if (showBadge) {
    if (!badge) {
      badge = createEl("span", { className: "mozaika-drop-preview-badge" });
      preview.appendChild(badge);
    }
    badge.textContent = opts.label || `${colSpan} × ${rowSpan}`;
  } else if (badge) {
    badge.remove();
  }
}

export function resolveLiveDragItemState(el, fallbackItem, fallbackPageIndex = 0) {
  const itemId = el?.dataset?.itemId || fallbackItem?.id;
  const liveLoc = itemId ? findItemLocation(itemId) : null;
  const liveItem = liveLoc?.item || null;
  const livePageIndex = liveLoc ? liveLoc.pageIndex : Number(el?.dataset?.pageIndex) || fallbackPageIndex;
  const datasetCols = Number(el?.dataset?.colspan) || 0;
  const datasetRows = Number(el?.dataset?.rowspan) || 0;
  const colSpan = Math.max(
    1,
    Number(liveItem?.colSpan) || datasetCols || Number(fallbackItem?.colSpan) || 1
  );
  const rowSpan = Math.max(
    1,
    Number(liveItem?.rowSpan) || datasetRows || Number(fallbackItem?.rowSpan) || 1
  );
  const resolvedItem = liveItem || fallbackItem;
  return {
    itemId,
    item: resolvedItem,
    pageIndex: livePageIndex,
    kind: resolvedItem?.type || "app",
    colSpan,
    rowSpan,
    appData: resolvedItem?.type === "app" ? resolvedItem?.app || null : null,
  };
}

function attachGridItemDragHandlers(el, item, pageIndex, { guardControls = false } = {}) {
  let lastPointerOffset = { x: 0, y: 0, hasPoint: false };

  el.addEventListener("pointerdown", (e) => {
    const rect = el.getBoundingClientRect?.();
    if (rect && rect.width > 0 && rect.height > 0 && Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
      lastPointerOffset = {
        x: Math.max(0, Math.min(0.9999, (e.clientX - rect.left) / rect.width)),
        y: Math.max(0, Math.min(0.9999, (e.clientY - rect.top) / rect.height)),
        hasPoint: true,
      };
    } else {
      lastPointerOffset = { x: 0, y: 0, hasPoint: false };
    }
  });

  el.addEventListener("dragstart", (e) => {
    const itemId = el.dataset?.itemId || item.id;
    if (
      activeWidgetResize?.itemId === itemId ||
      e.target.closest?.(".mozaika-widget-resize-handle, .mozaika-widget-resize-frame")
    ) {
      e.preventDefault();
      return;
    }
    if (guardControls && e.target.closest?.("input, button, select, textarea, a")) {
      e.preventDefault();
      return;
    }

    if (state.resizingWidgetId) {
      setResizingWidget(null);
    }

    const resolved = resolveLiveDragItemState(el, item, pageIndex);
    const { cols } = getActiveGridDimensions();
    const effectiveSpanC = Math.min(resolved.colSpan, cols);
    const effectiveSpanR = resolved.rowSpan;

    let grabOffsetCol = 0;
    let grabOffsetRow = 0;
    const rect = el.getBoundingClientRect?.();
    if (rect && rect.width > 0 && rect.height > 0 && ((e.clientX || 0) > 0 || (e.clientY || 0) > 0)) {
      const fx = Math.max(0, Math.min(0.9999, (e.clientX - rect.left) / rect.width));
      const fy = Math.max(0, Math.min(0.9999, (e.clientY - rect.top) / rect.height));
      grabOffsetCol = Math.max(0, Math.min(effectiveSpanC - 1, Math.floor(fx * effectiveSpanC)));
      grabOffsetRow = Math.max(0, Math.min(effectiveSpanR - 1, Math.floor(fy * effectiveSpanR)));
    } else if (lastPointerOffset.hasPoint) {
      grabOffsetCol = Math.max(0, Math.min(effectiveSpanC - 1, Math.floor(lastPointerOffset.x * effectiveSpanC)));
      grabOffsetRow = Math.max(0, Math.min(effectiveSpanR - 1, Math.floor(lastPointerOffset.y * effectiveSpanR)));
    }

    dragContext = {
      source: "grid",
      itemId: resolved.itemId,
      kind: resolved.kind,
      pageIndex: resolved.pageIndex,
      colSpan: resolved.colSpan,
      rowSpan: resolved.rowSpan,
      grabOffsetCol,
      grabOffsetRow,
      appData: resolved.appData,
    };
    el.classList.add("is-dragging");
    dom.viewport?.setAttribute("data-dragging", "true");
    updateEdgeNavState();

    const srcPageEl = el.closest?.(".mozaika-home-page");
    if (srcPageEl && resolved.item) {
      const initCol = Math.max(0, Math.min(cols - effectiveSpanC, Number(resolved.item.col) || 0));
      const initRow = Math.max(0, Number(resolved.item.row) || 0);
      showDropPreviewOnPage(srcPageEl, initCol, initRow, effectiveSpanC, effectiveSpanR);
    }

    try {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", resolved.itemId);
    } catch (_) {}
  });

  el.addEventListener("dragend", () => {
    dragContext = null;
    clearDragVisuals();
    updateEdgeNavState();
  });
}

function detachDraggedSource() {
  if (!dragContext) return null;
  if (dragContext.source === "grid") {
    const loc = findItemLocation(dragContext.itemId);
    if (!loc) return null;
    const [removed] = state.homeState.pages[loc.pageIndex].items.splice(loc.index, 1);
    return { item: removed, fromPage: loc.pageIndex };
  }
  if (dragContext.source === "folder") {
    const folderLoc = findItemLocation(dragContext.folderId);
    if (!folderLoc || folderLoc.item.type !== "folder") return null;
    const apps = folderLoc.item.apps || [];
    const idx = apps.findIndex((a, i) =>
      dragContext.appIndex !== undefined ? i === dragContext.appIndex : a.id === dragContext.appData?.id
    );
    if (idx === -1) return null;
    const [appData] = apps.splice(idx, 1);
    return {
      item: {
        id: makeId("tile"),
        type: "app",
        col: 0,
        row: 0,
        colSpan: 1,
        rowSpan: 1,
        app: appData,
      },
      fromPage: folderLoc.pageIndex,
    };
  }
  return null;
}

function finalizeDropLayout(targetPageIndex) {
  dragContext = null;
  clearDragVisuals();
  closeFolderModal({ immediate: true });
  state.homeState.activePage = Math.max(
    0,
    Math.min(state.homeState.pages.length - 1, targetPageIndex)
  );
  if (state.homeState.pages[targetPageIndex]?.id === state.keepBlankPageId) {
    state.keepBlankPageId = null;
  }
  if (!state.editMode) {
    state.homeState = trimTrailingBlankPages(state.homeState, state.keepBlankPageId);
  }
  persistHomeState();
  renderGridAndFooter();
}

function dropDraggedItemOntoPage(targetPageIndex, prefCol = 0, prefRow = 0) {
  if (!dragContext) return false;
  const { cols, rows } = getActiveGridDimensions();
  const targetPage = state.homeState.pages[targetPageIndex];
  if (!targetPage) return false;

  const detached = detachDraggedSource();
  if (!detached?.item) return false;

  const item = detached.item;
  const ignoreId = item.id;
  const spanC = Math.min(item.colSpan || 1, cols);
  const spanR = Math.max(1, item.rowSpan || 1);
  const maxItemRow = targetPage.items.reduce(
    (m, it) => Math.max(m, (Number(it.row) || 0) + (Number(it.rowSpan) || 1)),
    0
  );
  const searchRows = Math.max(rows, (prefRow || 0) + spanR, maxItemRow + spanR + 4);
  const slot = findNearestFreeSlot(
    targetPage.items,
    cols,
    searchRows,
    prefCol,
    prefRow,
    spanC,
    spanR,
    ignoreId,
    rows - 1
  );

  if (!slot) {
    // Restore back if target page has zero space
    state.homeState.pages[detached.fromPage]?.items.push(item);
    showToast("Target page is full");
    dragContext = null;
    clearDragVisuals();
    renderGridAndFooter();
    return false;
  }

  item.col = slot.col;
  item.row = slot.row;
  targetPage.items.push(item);
  finalizeDropLayout(targetPageIndex);
  return true;
}

function attachPageDropHandlers(pageEl) {
  pageEl.addEventListener("dragover", (e) => {
    if (!dragContext) return;
    const pageIndex = Number(pageEl.dataset.pageIndex) || 0;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";

    // Edge auto-scroll check
    if (dom.viewport) {
      const vpRect = dom.viewport.getBoundingClientRect();
      if (e.clientX - vpRect.left < 28 && state.homeState.activePage > 0) {
        scheduleEdgeFlip(-1);
      } else if (vpRect.right - e.clientX < 28) {
        scheduleEdgeFlip(1);
      } else {
        clearEdgeFlipTimer();
      }
    }

    document.querySelectorAll(".is-folder-target").forEach((n) => n.classList.remove("is-folder-target"));

    const hoveredItemEl = e.target.closest?.(".mozaika-home-item");
    const hoveredId = hoveredItemEl?.dataset?.itemId;
    if (
      dragContext.kind === "app" &&
      hoveredItemEl &&
      hoveredId !== dragContext.itemId &&
      !(dragContext.source === "folder" && hoveredId === dragContext.folderId) &&
      (hoveredItemEl.dataset.itemType === "app" || hoveredItemEl.dataset.itemType === "folder")
    ) {
      hoveredItemEl.classList.add("is-folder-target");
      pageEl.querySelectorAll(".mozaika-home-drop-preview").forEach((n) => n.remove());
      return;
    }

    const { cols, rows } = getActiveGridDimensions();
    const cell = computeCellFromPointer(pageEl, e.clientX, e.clientY);
    const liveItem = dragContext.source === "grid" ? findItemLocation(dragContext.itemId)?.item : null;
    const rawSpanC = Math.max(1, Number(liveItem?.colSpan) || Number(dragContext.colSpan) || 1);
    const rawSpanR = Math.max(1, Number(liveItem?.rowSpan) || Number(dragContext.rowSpan) || 1);
    dragContext.colSpan = rawSpanC;
    dragContext.rowSpan = rawSpanR;
    const spanC = Math.min(rawSpanC, cols);
    const spanR = rawSpanR;
    const pageItems = state.homeState.pages[pageIndex]?.items || [];
    const { displayItems, displayRows } = projectPageItemsForViewport(pageItems, cols, rows);
    const prefCol = Math.max(0, Math.min(cols - spanC, cell.col - (dragContext.grabOffsetCol || 0)));
    const searchRows = Math.max(displayRows, cell.row + spanR, rows);
    const prefRow = Math.max(0, Math.min(searchRows - spanR, cell.row - (dragContext.grabOffsetRow || 0)));
    const slot = findNearestFreeSlot(
      displayItems,
      cols,
      searchRows,
      prefCol,
      prefRow,
      spanC,
      spanR,
      dragContext.itemId,
      rows - 1
    );
    if (slot) {
      showDropPreviewOnPage(pageEl, slot.col, slot.row, slot.colSpan, slot.rowSpan);
    }
  });

  pageEl.addEventListener("dragleave", (e) => {
    if (!pageEl.contains(e.relatedTarget)) {
      pageEl.querySelectorAll(".mozaika-home-drop-preview").forEach((n) => n.remove());
      pageEl.querySelectorAll(".is-folder-target").forEach((n) => n.classList.remove("is-folder-target"));
    }
  });

  pageEl.addEventListener("drop", (e) => {
    if (!dragContext) return;
    const pageIndex = Number(pageEl.dataset.pageIndex) || 0;
    e.preventDefault();
    e.stopPropagation();

    const hoveredItemEl = e.target.closest?.(".mozaika-home-item");
    const targetId = hoveredItemEl?.dataset?.itemId;
    if (
      dragContext.kind === "app" &&
      hoveredItemEl &&
      targetId !== dragContext.itemId &&
      !(dragContext.source === "folder" && targetId === dragContext.folderId)
    ) {
      const preTargetLoc = findItemLocation(targetId);
      if (preTargetLoc && (preTargetLoc.item.type === "app" || preTargetLoc.item.type === "folder")) {
        const detached = detachDraggedSource();
        if (detached?.item?.app) {
          const freshTargetLoc = findItemLocation(targetId);
          if (!freshTargetLoc) {
            state.homeState.pages[detached.fromPage]?.items.push(detached.item);
            finalizeDropLayout(detached.fromPage);
            return;
          }
          if (freshTargetLoc.item.type === "app") {
            const folder = createFolderFromApps(freshTargetLoc.item, detached.item.app, "Folder");
            state.homeState.pages[freshTargetLoc.pageIndex].items[freshTargetLoc.index] = folder;
          } else {
            state.homeState.pages[freshTargetLoc.pageIndex].items[freshTargetLoc.index] =
              addAppToFolder(freshTargetLoc.item, detached.item.app);
          }
          finalizeDropLayout(freshTargetLoc.pageIndex);
          return;
        }
      }
    }

    const { cols, rows } = getActiveGridDimensions();
    const cell = computeCellFromPointer(pageEl, e.clientX, e.clientY);
    const liveItem = dragContext.source === "grid" ? findItemLocation(dragContext.itemId)?.item : null;
    const spanC = Math.min(Math.max(1, Number(liveItem?.colSpan) || Number(dragContext.colSpan) || 1), cols);
    const spanR = Math.max(1, Number(liveItem?.rowSpan) || Number(dragContext.rowSpan) || 1);
    const prefCol = Math.max(0, Math.min(cols - spanC, cell.col - (dragContext.grabOffsetCol || 0)));
    const displayRows = Math.max(rows, Number(pageEl.dataset.displayRows) || rows, cell.row + spanR);
    const prefRow = Math.max(0, Math.min(displayRows - spanR, cell.row - (dragContext.grabOffsetRow || 0)));
    dropDraggedItemOntoPage(pageIndex, prefCol, prefRow);
  });
}

// ============================================================================
// Android 17 Anchored Folder Pop-up
// ============================================================================

export function computeAnchoredPopoverLayout(
  anchorRect,
  modalWidth,
  modalHeight,
  viewportWidth,
  viewportHeight,
  margin = 14
) {
  const vw = Math.max(200, Number(viewportWidth) || 1280);
  const vh = Math.max(200, Number(viewportHeight) || 720);
  const mw = Math.max(120, Math.min(vw - margin * 2, Number(modalWidth) || 356));
  const mh = Math.max(100, Math.min(vh - margin * 2, Number(modalHeight) || 260));

  const hasAnchor =
    anchorRect &&
    Number.isFinite(anchorRect.left) &&
    Number.isFinite(anchorRect.top) &&
    (anchorRect.width > 0 || anchorRect.height > 0);
  const anchorCx = hasAnchor ? anchorRect.left + anchorRect.width / 2 : vw / 2;
  const anchorCy = hasAnchor ? anchorRect.top + anchorRect.height / 2 : vh / 2;

  const left = Math.round(
    Math.max(margin, Math.min(vw - mw - margin, anchorCx - mw / 2))
  );
  const top = Math.round(
    Math.max(margin, Math.min(vh - mh - margin, anchorCy - mh / 2))
  );

  const originX = Math.max(0, Math.min(mw, anchorCx - left));
  const originY = Math.max(0, Math.min(mh, anchorCy - top));
  const iconSpan = hasAnchor ? Math.max(anchorRect.width || 56, anchorRect.height || 56) : 56;
  const fromScale = Math.max(0.18, Math.min(0.45, iconSpan / Math.max(mw, 1)));

  return {
    left,
    top,
    originX: Number(originX.toFixed(1)),
    originY: Number(originY.toFixed(1)),
    fromScale: Number(fromScale.toFixed(3)),
  };
}

function getFolderAnchorRect(folderId) {
  if (!folderId || !dom.track?.querySelector) return null;
  let tileEl = null;
  try {
    tileEl = dom.track.querySelector(`.mozaika-home-folder-tile[data-item-id="${CSS.escape(folderId)}"]`);
  } catch (_) {
    tileEl = dom.track.querySelector(`.mozaika-home-folder-tile[data-item-id="${folderId}"]`);
  }
  if (!tileEl) return null;
  const iconEl = tileEl.querySelector?.(".mozaika-folder-preview-grid") || tileEl;
  const rect = iconEl.getBoundingClientRect?.();
  if (!rect || (rect.width <= 0 && rect.height <= 0)) return null;
  return rect;
}

function positionFolderModalOnIcon(folderId) {
  const modal = dom.folderModal;
  if (!modal) return;
  const anchorRect = getFolderAnchorRect(folderId);
  const mw = modal.offsetWidth || modal.getBoundingClientRect?.().width || 356;
  const mh = modal.offsetHeight || modal.getBoundingClientRect?.().height || 260;
  const vw = window.innerWidth || document.documentElement?.clientWidth || 1280;
  const vh = window.innerHeight || document.documentElement?.clientHeight || 720;
  const layout = computeAnchoredPopoverLayout(anchorRect, mw, mh, vw, vh);

  modal.style.setProperty("--folder-left", `${layout.left}px`);
  modal.style.setProperty("--folder-top", `${layout.top}px`);
  modal.style.setProperty("--folder-origin-x", `${layout.originX}px`);
  modal.style.setProperty("--folder-origin-y", `${layout.originY}px`);
  modal.style.setProperty("--folder-from-scale", String(layout.fromScale));
  modal.style.left = `${layout.left}px`;
  modal.style.top = `${layout.top}px`;
}

function openFolderModal(folderId, { focusTitle = false } = {}) {
  const loc = findItemLocation(folderId);
  if (!loc || loc.item.type !== "folder") return;
  searchController?.closeDropdown?.();
  if (folderCloseTimer !== null) {
    clearTimeout(folderCloseTimer);
    folderCloseTimer = null;
  }
  state.openFolderId = folderId;
  renderOpenFolderContents();
  if (dom.folderBackdrop) {
    dom.folderBackdrop.classList.remove("is-dragging-out", "is-closing");
    dom.folderBackdrop.style.pointerEvents = "";
  }
  setModalOpen(dom.folderBackdrop, true);
  if (dom.folderModal) {
    dom.folderModal.classList.remove("is-open", "is-closing");
    positionFolderModalOnIcon(folderId);
    // Restart spring animation cleanly even when switching folders rapidly
    void dom.folderModal.offsetWidth;
    dom.folderModal.classList.add("is-open");
  }
  if (focusTitle) {
    setTimeout(() => {
      dom.folderTitleInput?.focus();
      dom.folderTitleInput?.select();
    }, 50);
  }
}

function closeFolderModal({ immediate = false } = {}) {
  state.openFolderId = null;
  if (folderCloseTimer !== null) {
    clearTimeout(folderCloseTimer);
    folderCloseTimer = null;
  }
  const backdrop = dom.folderBackdrop;
  const modal = dom.folderModal;
  if (!backdrop) return;
  backdrop.classList.remove("is-dragging-out");

  const reducedMotion =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (immediate || reducedMotion || backdrop.hidden || !modal) {
    backdrop.classList.remove("is-closing");
    backdrop.style.pointerEvents = "";
    modal?.classList.remove("is-open", "is-closing");
    setModalOpen(backdrop, false);
    return;
  }

  backdrop.classList.add("is-closing");
  backdrop.style.pointerEvents = "none";
  modal.classList.remove("is-open");
  void modal.offsetWidth;
  modal.classList.add("is-closing");
  folderCloseTimer = setTimeout(() => {
    folderCloseTimer = null;
    backdrop.classList.remove("is-closing");
    backdrop.style.pointerEvents = "";
    modal.classList.remove("is-closing");
    setModalOpen(backdrop, false);
  }, 155);
}

function renderOpenFolderContents() {
  if (!state.openFolderId || !dom.folderGrid) return;
  const loc = findItemLocation(state.openFolderId);
  if (!loc || loc.item.type !== "folder") {
    closeFolderModal();
    return;
  }
  const folder = loc.item;
  if (dom.folderTitleInput && document.activeElement !== dom.folderTitleInput) {
    dom.folderTitleInput.value = folder.name || "Folder";
  }

  const frag = document.createDocumentFragment();
  if (!folder.apps || folder.apps.length === 0) {
    frag.appendChild(
      createEl("div", {
        className: "mozaika-folder-empty-hint",
        textContent: "Drag apps onto this folder or add from the app library.",
      })
    );
  } else {
    folder.apps.forEach((app, idx) => {
      const live = getEssentialLiveApp(app);
      const tile = createEl("div", {
        className: "mozaika-folder-app-tile",
        draggable: "true",
        tabIndex: "0",
        role: "button",
        "aria-label": app.title,
        dataset: { appId: app.id, appIndex: idx },
        style: { "--app-idx": String(Math.min(idx, 11)) },
      });

      const iconEl = createFaviconImg(live?.icon || app.icon, "mozaika-folder-app-icon");
      const label = createEl("span", {
        className: "mozaika-folder-app-label",
        textContent: app.title,
      });
      const ejectBtn = createEl(
        "button",
        {
          type: "button",
          className: "mozaika-folder-app-eject",
          title: "Move back to desktop",
          "aria-label": `Move ${app.title} to desktop`,
        },
        "↗"
      );
      ejectBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        ejectAppFromFolder(folder.id, idx, loc.pageIndex);
      });

      tile.appendChild(iconEl);
      tile.appendChild(label);
      tile.appendChild(ejectBtn);

      tile.addEventListener("click", (e) => {
        e.preventDefault();
        const anchorRect = (iconEl || tile).getBoundingClientRect?.() || null;
        closeFolderModal({ immediate: true });
        launchAppUrl(app, {
          newTab: Boolean(e.ctrlKey || e.metaKey || e.shiftKey),
          anchorRect,
          sourceEl: tile,
        });
      });

      tile.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          const anchorRect = (iconEl || tile).getBoundingClientRect?.() || null;
          closeFolderModal({ immediate: true });
          launchAppUrl(app, { anchorRect, sourceEl: tile });
        }
      });

      tile.addEventListener("dragstart", (e) => {
        dragContext = {
          source: "folder",
          folderId: folder.id,
          appIndex: idx,
          kind: "app",
          colSpan: 1,
          rowSpan: 1,
          appData: app,
        };
        tile.classList.add("is-dragging");
        dom.viewport?.setAttribute("data-dragging", "true");
        try {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", app.id);
        } catch (_) {}
      });

      tile.addEventListener("dragend", () => {
        dragContext = null;
        clearDragVisuals();
      });

      tile.addEventListener("dragover", (e) => {
        if (!dragContext || dragContext.source !== "folder" || dragContext.folderId !== folder.id) return;
        if (dragContext.appIndex === idx) return;
        e.preventDefault();
        tile.classList.add("is-drop-target");
      });

      tile.addEventListener("dragleave", () => {
        tile.classList.remove("is-drop-target");
      });

      tile.addEventListener("drop", (e) => {
        tile.classList.remove("is-drop-target");
        if (!dragContext || dragContext.source !== "folder" || dragContext.folderId !== folder.id) return;
        if (dragContext.appIndex === idx || dragContext.appIndex === undefined) return;
        e.preventDefault();
        e.stopPropagation();
        const [moved] = folder.apps.splice(dragContext.appIndex, 1);
        folder.apps.splice(idx, 0, moved);
        dragContext = null;
        clearDragVisuals();
        persistHomeState();
        renderGridAndFooter();
      });

      frag.appendChild(tile);
    });
  }

  dom.folderGrid.replaceChildren(frag);
}

function ejectAppFromFolder(folderId, appIndex, pageIndex) {
  const loc = findItemLocation(folderId);
  if (!loc || loc.item.type !== "folder") return;
  const apps = loc.item.apps || [];
  if (appIndex < 0 || appIndex >= apps.length) return;
  const [appData] = apps.splice(appIndex, 1);
  addAppTileToHome(appData, { targetPage: pageIndex });
  renderOpenFolderContents();
}

function ungroupFolder(folderId) {
  const loc = findItemLocation(folderId);
  if (!loc || loc.item.type !== "folder") return;
  const apps = (loc.item.apps || []).slice();
  state.homeState.pages[loc.pageIndex].items.splice(loc.index, 1);
  if (state.openFolderId === folderId) closeFolderModal({ immediate: true });
  for (const app of apps) {
    const slot = findFirstFreeSlotAcrossPages(1, 1, loc.pageIndex);
    state.homeState.pages[slot.pageIndex].items.push({
      id: makeId("tile"),
      type: "app",
      col: slot.col,
      row: slot.row,
      colSpan: 1,
      rowSpan: 1,
      app,
    });
  }
  persistHomeState();
  renderGridAndFooter();
  showToast("Ungrouped folder");
}

// ============================================================================
// Customize Drawer (Widgets & Apps Library + Layout & Theme)
// ============================================================================

function openCustomizeDrawer(tab = "library", opts = {}) {
  searchController?.closeDropdown?.();
  state.drawerOpen = true;
  state.drawerTab = tab === "appearance" ? "appearance" : "library";
  state.addWidgetMenuOpen = state.drawerTab === "library" && Boolean(opts?.openAddWidgetMenu);
  setModalOpen(dom.customizeBackdrop, true);
  setModalOpen(dom.customizeDrawer, true);
  renderCustomizeDrawer();
}

function unmountDrawerPreviews() {
  for (const pid of drawerPreviewIds) {
    widgetManager?.unmountWidget?.(pid);
  }
  drawerPreviewIds.clear();
}

function closeCustomizeDrawer() {
  state.drawerOpen = false;
  state.addWidgetMenuOpen = false;
  unmountDrawerPreviews();
  setModalOpen(dom.customizeDrawer, false);
  setModalOpen(dom.customizeBackdrop, false);
}

function renderCustomizeDrawer() {
  const tabBtns = dom.drawerTabs?.querySelectorAll(".mozaika-drawer-tab-btn") || [];
  tabBtns.forEach((btn) => {
    const active = btn.dataset.drawerTab === state.drawerTab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });

  if (dom.drawerPanelLibrary) dom.drawerPanelLibrary.hidden = state.drawerTab !== "library";
  if (dom.drawerPanelAppearance) dom.drawerPanelAppearance.hidden = state.drawerTab !== "appearance";

  if (state.drawerTab === "library") {
    renderCustomizeLibraryPanel();
  } else {
    unmountDrawerPreviews();
    renderCustomizeAppearancePanel();
  }
}

async function handleImportWidgetFiles(fileList) {
  const file = fileList?.[0];
  if (!file) return;
  try {
    showToast(`Importing ${file.name}...`);
    const result = await widgetManager?.importWidgetFile?.(file);
    const imported = result?.widget || result;
    if (imported?.id) {
      addWidgetToHome(imported.id, imported.defaultSize || "2x2");
      showToast(`Imported ${imported.name || file.name}`);
    } else {
      showToast(`Imported ${file.name}`);
    }
    renderCustomizeLibraryPanel();
  } catch (err) {
    showToast(`Import failed: ${err?.message || "Invalid widget"}`);
  }
}

function buildWidgetPreviewStage(rawInstance, { isCatalog = false } = {}) {
  const fallbackCol = Math.max(1, Number(rawInstance.colSpan) || 2);
  const fallbackRow = Math.max(1, Number(rawInstance.rowSpan) || 1);
  const sizeStr = rawInstance.size || `${fallbackCol}x${fallbackRow}`;
  const parsed = parseSizeStr(sizeStr, fallbackCol, fallbackRow);
  const previewId = `__preview__:${isCatalog ? `cat:${rawInstance.widgetId}` : rawInstance.id}`;
  const previewInstance = {
    id: previewId,
    widgetId: rawInstance.widgetId,
    size: sizeStr,
    colSpan: parsed.colSpan,
    rowSpan: parsed.rowSpan,
    settings: rawInstance.settings ? { ...rawInstance.settings } : undefined,
  };

  const stage = createEl("div", {
    className: "mozaika-widget-preview-stage",
    dataset: {
      widgetId: rawInstance.widgetId,
      colspan: String(parsed.colSpan),
      rowspan: String(parsed.rowSpan),
      tall: parsed.rowSpan >= 2 ? "true" : "false",
    },
  });

  const innerHost = createEl("div", { className: "mozaika-widget-inner" });
  const previewCard = createEl(
    "div",
    {
      className: `mozaika-home-widget mozaika-widget-preview-card ${getWidgetTypeClass(rawInstance.widgetId)}`,
      dataset: {
        widgetId: rawInstance.widgetId,
        colspan: String(parsed.colSpan),
        rowspan: String(parsed.rowSpan),
      },
    },
    [innerHost]
  );

  stage.appendChild(previewCard);
  if (typeof widgetManager?.mountWidget === "function") {
    drawerPreviewIds.add(previewId);
    widgetManager.mountWidget(previewCard, previewInstance, { preview: true });
  }
  return stage;
}

function renderCustomizeLibraryPanel() {
  if (!dom.drawerPanelLibrary) return;
  unmountDrawerPreviews();
  const frag = document.createDocumentFragment();

  // 1. Available Widgets Menu (Built-in + Community) & Active Home Widgets
  const available = widgetManager?.getAvailableWidgets?.() || [
    {
      id: "builtin:clock",
      name: "Digital Clock",
      description: "Expressive M3 clock with 24h & stacked styles.",
      builtin: true,
      defaultSize: "2x1",
    },
    {
      id: "builtin:weather",
      name: "Weather Forecast",
      description: "Privacy-first Open-Meteo weather with unit toggle.",
      builtin: true,
      defaultSize: "2x1",
    },
    {
      id: "builtin:media",
      name: "Media Player",
      description: "Material You media controller for playing & paused tabs.",
      builtin: true,
      defaultSize: "4x1",
    },
    {
      id: "builtin:note",
      name: "Quick Note",
      description: "Sticky Material You note pad for quick thoughts, lists, and reminders.",
      builtin: true,
      defaultSize: "2x2",
    },
    {
      id: "builtin:tasks",
      name: "Tasks",
      description: "Interactive Material You checklist for daily tasks, groceries, and to-dos.",
      builtin: true,
      defaultSize: "2x2",
    },
    {
      id: "builtin:search",
      name: "Search Bar",
      description: "Movable search bar with live suggestions, pinned apps, bookmarks, and open tabs.",
      builtin: true,
      defaultSize: "4x1",
    },
  ];
  const defsById = new Map(available.map((w) => [w.id, w]));

  const addWidgetBtn = createEl(
    "button",
    {
      type: "button",
      id: "mozaika-add-widget-menu-btn",
      className: `mozaika-add-widget-menu-btn${state.addWidgetMenuOpen ? " active" : ""}`,
      "aria-expanded": state.addWidgetMenuOpen ? "true" : "false",
      "aria-haspopup": "menu",
      "aria-controls": "mozaika-available-widgets-menu",
    },
    state.addWidgetMenuOpen ? "Close Menu" : "+ Add Widget"
  );
  addWidgetBtn.addEventListener("click", () => {
    state.addWidgetMenuOpen = !state.addWidgetMenuOpen;
    renderCustomizeLibraryPanel();
  });

  const widgetsHeader = createEl("div", { className: "mozaika-drawer-section-head" }, [
    createEl("h3", { className: "mozaika-drawer-section-title", textContent: "Widgets" }),
    addWidgetBtn,
  ]);

  let availableMenuEl = null;
  if (state.addWidgetMenuOpen) {
    const menuItems = available.map((w) => {
      const defSize = w.defaultSize || "2x1";
      const parsedDef = parseSizeStr(defSize, 2, 1);
      const previewEl = buildWidgetPreviewStage(
        {
          widgetId: w.id,
          size: defSize,
          colSpan: parsedDef.colSpan,
          rowSpan: parsedDef.rowSpan,
        },
        { isCatalog: true }
      );
      const addRowBtn = createEl(
        "button",
        {
          type: "button",
          role: "menuitem",
          className: "mozaika-available-widget-item",
          dataset: { widgetId: w.id },
        },
        [
          previewEl,
          createEl("div", { className: "mozaika-available-widget-footer" }, [
            createEl("div", { className: "mozaika-available-widget-meta" }, [
              createEl("span", {
                className: "mozaika-available-widget-title",
                textContent: w.name || w.id,
              }),
              createEl("span", {
                className: "mozaika-available-widget-desc",
                textContent: `${parsedDef.colSpan}×${parsedDef.rowSpan} · ${w.description || (w.author ? `by ${w.author}` : "Widget")}`,
              }),
            ]),
            createEl("span", { className: "mozaika-available-widget-add-cue", textContent: "+ Add" }),
          ]),
        ]
      );
      addRowBtn.addEventListener("click", () => {
        state.addWidgetMenuOpen = false;
        addWidgetToHome(w.id, w.defaultSize || null);
      });

      const isBuiltin = Boolean(
        w.builtin || w.kind === "builtin" || String(w.id || "").startsWith("builtin:")
      );
      if (!isBuiltin) {
        const uninstallPkgBtn = createEl(
          "button",
          {
            type: "button",
            className: "mozaika-available-widget-uninstall",
            "aria-label": `Uninstall ${w.name || w.id}`,
            title: `Uninstall ${w.name || w.id}`,
          },
          "×"
        );
        uninstallPkgBtn.addEventListener("click", async (e) => {
          e.preventDefault();
          e.stopPropagation();
          try {
            await widgetManager?.uninstallWidget?.(w.id);
            for (const page of state.homeState.pages) {
              const toRemove = page.items.filter((it) => it.type === "widget" && it.widgetId === w.id);
              toRemove.forEach((it) => removeGridItem(it.id));
            }
            renderCustomizeLibraryPanel();
            showToast(`Uninstalled ${w.name || w.id}`);
          } catch (err) {
            showToast(err?.message || "Uninstall failed");
          }
        });
        return createEl("div", { className: "mozaika-available-widget-row" }, [
          addRowBtn,
          uninstallPkgBtn,
        ]);
      }

      return createEl("div", { className: "mozaika-available-widget-row" }, [addRowBtn]);
    });

    availableMenuEl = createEl(
      "div",
      {
        id: "mozaika-available-widgets-menu",
        className: "mozaika-available-widgets-menu",
        role: "menu",
        "aria-label": "Available widgets",
      },
      menuItems
    );
  }

  // Active widgets placed on the home screen (live rendered preview + Settings + Remove)
  const placedWidgets = [];
  state.homeState.pages.forEach((page, pIdx) => {
    for (const item of page.items || []) {
      if (item?.type === "widget") {
        placedWidgets.push({ pageIndex: pIdx, item });
      }
    }
  });

  const widgetCards = placedWidgets.map(({ pageIndex, item }) => {
    const def = defsById.get(item.widgetId) || widgetManager?.getWidgetDefinition?.(item.widgetId);
    const title = def?.name || item.widgetId || "Widget";
    const metaParts = [`Page ${pageIndex + 1}`, `${item.colSpan || 1}×${item.rowSpan || 1}`];
    if (item.widgetId === "builtin:weather" && item.settings?.location?.name) {
      metaParts.push(item.settings.location.name);
    }

    const previewEl = buildWidgetPreviewStage(item, { isCatalog: false });

    const settingsBtn = createEl(
      "button",
      {
        type: "button",
        className: "mozaika-library-settings-btn",
        title: `${title} settings`,
      },
      "Settings"
    );
    settingsBtn.addEventListener("click", () => {
      const current = findItemLocation(item.id)?.item || item;
      widgetManager?.openSettingsModal?.(current);
    });

    const removeBtn = createEl(
      "button",
      {
        type: "button",
        className: "mozaika-library-remove-btn mozaika-library-uninstall-btn",
        title: `Remove ${title} from Home`,
      },
      "Remove"
    );
    removeBtn.addEventListener("click", () => {
      removeGridItem(item.id);
      showToast(`Removed ${title}`);
    });

    return createEl(
      "div",
      {
        className: "mozaika-library-widget-card",
        dataset: { itemId: item.id, widgetId: item.widgetId },
      },
      [
        previewEl,
        createEl("div", { className: "mozaika-library-widget-footer" }, [
          createEl("div", { className: "mozaika-library-widget-meta" }, [
            createEl("div", { className: "mozaika-library-widget-title", textContent: title }),
            createEl("div", {
              className: "mozaika-library-widget-desc",
              textContent: metaParts.join(" · "),
            }),
          ]),
          createEl("div", { className: "mozaika-library-widget-actions" }, [
            settingsBtn,
            removeBtn,
          ]),
        ]),
      ]
    );
  });

  // Dropzone for .mzwidget / .zip / .html
  const fileInput = createEl("input", {
    id: "mozaika-widget-file-input",
    type: "file",
    accept: ".mzwidget,.zip,.html,.htm",
    hidden: true,
  });
  fileInput.addEventListener("change", () => {
    if (fileInput.files?.length) handleImportWidgetFiles(fileInput.files);
    fileInput.value = "";
  });

  const importBtn = createEl(
    "button",
    { type: "button", id: "mozaika-widget-import-btn", className: "mozaika-drawer-primary-btn" },
    "Import .mzwidget / .zip / .html"
  );
  importBtn.addEventListener("click", () => fileInput.click());

  const dropzone = createEl(
    "div",
    { id: "mozaika-widget-import-dropzone", className: "mozaika-import-dropzone" },
    [
      createEl("span", {
        className: "mozaika-import-dropzone-text",
        textContent: "Drop a community widget bundle here or choose a file",
      }),
      importBtn,
      fileInput,
    ]
  );
  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("is-drop-target");
  });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("is-drop-target"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("is-drop-target");
    if (e.dataTransfer?.files?.length) {
      handleImportWidgetFiles(e.dataTransfer.files);
    }
  });

  frag.appendChild(
    createEl("section", { className: "mozaika-drawer-section" }, [
      widgetsHeader,
      availableMenuEl,
      widgetCards.length
        ? createEl("div", { className: "mozaika-library-widget-list" }, widgetCards)
        : createEl("p", {
            className: "mozaika-drawer-empty-note",
            textContent: "No widgets on Home yet. Click + Add Widget above to add one.",
          }),
      dropzone,
    ])
  );

  // 2. Shared Essential / Pinned Apps Library
  const essApps = state.essentials?.apps || [];
  const essRows = essApps.map((ess) => {
    const addBtn = createEl(
      "button",
      { type: "button", className: "mozaika-library-add-btn" },
      "+ Home"
    );
    addBtn.addEventListener("click", () => {
      addAppTileToHome({
        id: ess.id,
        essentialId: ess.id,
        title: ess.title,
        url: ess.url,
        icon: ess.icon,
      });
    });

    return createEl("div", { className: "mozaika-library-app-row" }, [
      createFaviconImg(ess.icon, "mozaika-library-app-icon"),
      createEl("div", { className: "mozaika-library-app-info" }, [
        createEl("div", { className: "mozaika-library-app-title", textContent: ess.title }),
        createEl("div", { className: "mozaika-library-app-url", textContent: ess.url }),
      ]),
      createEl("span", {
        className: "mozaika-library-app-state",
        dataset: { state: ess.state || "dormant" },
        textContent: ess.state || "dormant",
      }),
      addBtn,
    ]);
  });

  frag.appendChild(
    createEl("section", { className: "mozaika-drawer-section" }, [
      createEl("h3", {
        className: "mozaika-drawer-section-title",
        textContent: "Shared Essential Apps",
      }),
      essRows.length
        ? createEl("div", { className: "mozaika-library-app-list" }, essRows)
        : createEl("p", {
            className: "mozaika-drawer-empty-note",
            textContent: "No Essential Apps pinned yet.",
          }),
    ])
  );

  // 3. Add Custom Shortcut Form
  const titleInput = createEl("input", {
    id: "mozaika-shortcut-title",
    className: "mozaika-drawer-input",
    type: "text",
    placeholder: "App title (optional)",
    maxlength: "40",
  });
  const urlInput = createEl("input", {
    id: "mozaika-shortcut-url",
    className: "mozaika-drawer-input",
    type: "text",
    placeholder: "https://example.com",
    required: true,
  });
  const pinCheckbox = createEl("input", {
    id: "mozaika-shortcut-pin-essential",
    type: "checkbox",
  });
  const submitBtn = createEl(
    "button",
    { type: "submit", id: "mozaika-shortcut-submit-btn", className: "mozaika-drawer-primary-btn" },
    "Add Shortcut"
  );

  const form = createEl("form", { id: "mozaika-add-shortcut-form" }, [
    urlInput,
    titleInput,
    createEl("label", { className: "mozaika-drawer-checkbox-row" }, [
      pinCheckbox,
      createEl("span", { textContent: "Also pin to Sidebar Essentials" }),
    ]),
    submitBtn,
  ]);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const url = normalizeHttpUrl(urlInput.value);
    if (!url) {
      showToast("Enter a valid http(s) URL");
      urlInput.focus();
      return;
    }
    const title = titleInput.value.trim() || deriveTitleFromUrl(url);
    const icon = deriveFaviconFromUrl(url);
    let essentialId = null;

    if (pinCheckbox.checked) {
      try {
        const res = await request("PinUnpinToEssentials", {
          op: "pin",
          title,
          url,
          icon,
        });
        if (res?.app?.id) essentialId = res.app.id;
      } catch (err) {
        console.warn("[MozaikaHome] PinUnpinToEssentials failed:", err);
      }
    }

    addAppTileToHome({ id: makeId("app"), essentialId, title, url, icon });
    urlInput.value = "";
    titleInput.value = "";
    pinCheckbox.checked = false;
  });

  frag.appendChild(
    createEl("section", { className: "mozaika-drawer-section" }, [
      createEl("h3", {
        className: "mozaika-drawer-section-title",
        textContent: "Custom URL Shortcut",
      }),
      form,
    ])
  );

  dom.drawerPanelLibrary.replaceChildren(frag);
}

const HOME_SVG_NS = "http://www.w3.org/2000/svg";

function normalizeHomeHex(hex) {
  if (typeof hex !== "string") return "";
  const raw = hex.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(raw)) return raw;
  if (/^[0-9a-f]{6}$/.test(raw)) return `#${raw}`;
  if (/^#[0-9a-f]{3}$/.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`;
  }
  return "";
}

function isLightHomeHex(hex) {
  const clean = normalizeHomeHex(hex);
  if (!clean) return false;
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 >= 165;
}

function mixHex(a, b, t) {
  const c1 = normalizeHomeHex(a) || "#6366f1";
  const c2 = normalizeHomeHex(b) || "#121215";
  const ratio = Math.max(0, Math.min(1, t));
  const lerp = (i) =>
    Math.round(parseInt(c1.slice(i, i + 2), 16) * (1 - ratio) + parseInt(c2.slice(i, i + 2), 16) * ratio)
      .toString(16)
      .padStart(2, "0");
  return `#${lerp(1)}${lerp(3)}${lerp(5)}`;
}

function computeFallbackWheelColors(seedHex, isDark = true) {
  const norm = normalizeHomeHex(seedHex) || "#6366f1";
  if (norm === "#000000") {
    return isDark
      ? { top: "#000000", bottomLeft: "#0a0a0c", bottomRight: "#26262a" }
      : { top: "#111113", bottomLeft: "#f4f4f6", bottomRight: "#4a4a52" };
  }
  if (norm === "#ffffff") {
    return isDark
      ? { top: "#ffffff", bottomLeft: "#141418", bottomRight: "#a1a1aa" }
      : { top: "#ffffff", bottomLeft: "#f0f0f3", bottomRight: "#8e8e98" };
  }
  return isDark
    ? { top: mixHex(norm, "#ffffff", 0.35), bottomLeft: mixHex(norm, "#0d0e13", 0.72), bottomRight: norm }
    : { top: norm, bottomLeft: mixHex(norm, "#ffffff", 0.82), bottomRight: mixHex(norm, "#000000", 0.25) };
}

function createHomeSvgEl(tag, attrs = {}) {
  const node = document.createElementNS(HOME_SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v != null) node.setAttribute(k, String(v));
  }
  return node;
}

function createHomeCheckSvg(strokeColor = "currentColor", size = 14) {
  const svg = createHomeSvgEl("svg", {
    viewBox: "0 0 16 16",
    width: size,
    height: size,
    "aria-hidden": "true",
    class: "mozaika-theme-check-icon",
  });
  svg.appendChild(
    createHomeSvgEl("path", {
      d: "M3.2 8.2 L6.6 11.4 L13 4.8",
      fill: "none",
      stroke: strokeColor,
      "stroke-width": "2.1",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    })
  );
  return svg;
}

function createHomePaletteWheelSvg(wheelColors, isSelected = false, isDark = true) {
  const svg = createHomeSvgEl("svg", {
    class: "mozaika-theme-wheel-svg",
    viewBox: "0 0 48 48",
    "aria-hidden": "true",
  });
  const top = wheelColors?.top || "#818cf8";
  const bl = wheelColors?.bottomLeft || (isDark ? "#121215" : "#ffffff");
  const br = wheelColors?.bottomRight || "#6366f1";
  const ringStroke = isDark ? "rgba(255, 255, 255, 0.2)" : "rgba(0, 0, 0, 0.14)";

  const g = createHomeSvgEl("g", { transform: "rotate(18 24 24)" });
  g.appendChild(createHomeSvgEl("path", { d: "M 1.5 24 A 22.5 22.5 0 0 1 46.5 24 Z", fill: top }));
  g.appendChild(createHomeSvgEl("path", { d: "M 24 24 L 24 46.5 A 22.5 22.5 0 0 1 1.5 24 Z", fill: bl }));
  g.appendChild(createHomeSvgEl("path", { d: "M 24 24 L 46.5 24 A 22.5 22.5 0 0 1 24 46.5 Z", fill: br }));
  svg.appendChild(g);

  svg.appendChild(
    createHomeSvgEl("circle", {
      cx: "24",
      cy: "24",
      r: "22.5",
      fill: "none",
      stroke: ringStroke,
      "stroke-width": "1",
    })
  );

  if (isSelected) {
    const badgeFill = isDark ? "#f4f4f6" : "#ffffff";
    svg.appendChild(
      createHomeSvgEl("circle", {
        cx: "24",
        cy: "24",
        r: "9.5",
        fill: badgeFill,
        stroke: "rgba(0,0,0,0.08)",
        "stroke-width": "0.75",
      })
    );
    svg.appendChild(
      createHomeSvgEl("path", {
        d: "M19.8 24.2 L22.6 27 L28.4 21.2",
        fill: "none",
        stroke: "#18181b",
        "stroke-width": "2.1",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      })
    );
  }
  return svg;
}

function createHomeSwitch({ id, checked, ariaLabel, onChange }) {
  const input = createEl("input", {
    type: "checkbox",
    id,
    checked: Boolean(checked),
    "aria-label": ariaLabel,
  });
  input.addEventListener("change", () => onChange?.(Boolean(input.checked)));
  return createEl("label", { className: "mozaika-m3-switch", for: id }, [
    input,
    createEl("span", { className: "mozaika-m3-switch-track" }, [
      createEl("span", { className: "mozaika-m3-switch-thumb" }),
    ]),
  ]);
}

function extractImageSeedHex(dataUrl) {
  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = 24;
          canvas.height = 24;
          const ctx = canvas.getContext("2d");
          if (!ctx) return resolve(null);
          ctx.drawImage(img, 0, 0, 24, 24);
          const { data } = ctx.getImageData(0, 0, 24, 24);
          let bestScore = -1;
          let bestRgb = [99, 102, 241];
          let sumR = 0;
          let sumG = 0;
          let sumB = 0;
          let count = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] < 128) continue;
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            sumR += r;
            sumG += g;
            sumB += b;
            count++;
            const max = Math.max(r, g, b);
            const min = Math.min(r, g, b);
            const sat = max === 0 ? 0 : (max - min) / max;
            const lum = (max + min) / 510;
            const score = sat * 2.2 + (1 - Math.abs(lum - 0.5) * 1.4);
            if (score > bestScore && sat > 0.14) {
              bestScore = score;
              bestRgb = [r, g, b];
            }
          }
          if (bestScore < 0 && count > 0) {
            bestRgb = [Math.round(sumR / count), Math.round(sumG / count), Math.round(sumB / count)];
          }
          const hex =
            "#" +
            bestRgb.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("");
          resolve(hex);
        } catch (_) {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    } catch (_) {
      resolve(null);
    }
  });
}

function renderCustomizeAppearancePanel() {
  if (!dom.drawerPanelAppearance) return;
  const frag = document.createDocumentFragment();
  const theme = state.theme || {};
  const isDark = theme.isDark !== false;

  // 1. Layout (Grid Size, Icon Size, Search Bar Position)
  const gridChips = Object.values(GRID_PRESETS).map((preset) => {
    const active = state.homeState.gridPreset === preset.id;
    const btn = createEl(
      "button",
      {
        type: "button",
        className: `mozaika-drawer-chip${active ? " active" : ""}`,
        dataset: { gridPreset: preset.id },
        "aria-pressed": active ? "true" : "false",
      },
      preset.label
    );
    btn.addEventListener("click", () => setGridPreset(preset.id));
    return btn;
  });

  const iconChips = ICON_SIZES.map((sz) => {
    const active = state.homeState.iconSize === sz;
    const label = sz.charAt(0).toUpperCase() + sz.slice(1);
    const btn = createEl(
      "button",
      {
        type: "button",
        className: `mozaika-drawer-chip mozaika-drawer-seg-option${active ? " active" : ""}`,
        dataset: { iconSize: sz },
        "aria-pressed": active ? "true" : "false",
      },
      label
    );
    btn.addEventListener("click", () => setIconSize(sz));
    return btn;
  });

  const curSearchPos = state.homeState.searchPosition === "bottom" ? "bottom" : "top";
  const searchPosChips = [
    { id: "top", label: "Top" },
    { id: "bottom", label: "Bottom" },
  ].map((opt) => {
    const active = curSearchPos === opt.id;
    const btn = createEl(
      "button",
      {
        type: "button",
        className: `mozaika-drawer-chip mozaika-drawer-seg-option${active ? " active" : ""}`,
        dataset: { searchPosition: opt.id },
        "aria-pressed": active ? "true" : "false",
      },
      opt.label
    );
    btn.addEventListener("click", () => setSearchPosition(opt.id));
    return btn;
  });

  const autoFocusSwitch = createHomeSwitch({
    id: "mozaika-drawer-autofocus-search",
    checked: Boolean(state.autoFocusSearch),
    ariaLabel: "Auto-focus search when opening Home",
    onChange: (enabled) => {
      state.autoFocusSearch = Boolean(enabled);
      request("ThemeCustomize", { op: "setAutoFocusSearch", enabled: state.autoFocusSearch }).catch(
        () => {}
      );
    },
  });

  frag.appendChild(
    createEl("section", { className: "mozaika-drawer-section" }, [
      createEl("h3", { className: "mozaika-drawer-section-title", textContent: "Home layout" }),
      createEl("div", { className: "mozaika-drawer-group" }, [
        createEl("div", { className: "mozaika-drawer-group-item mozaika-drawer-stack" }, [
          createEl("div", { className: "mozaika-drawer-item-title", textContent: "Grid size" }),
          createEl("div", { className: "mozaika-drawer-chip-grid" }, gridChips),
        ]),
        createEl("div", { className: "mozaika-drawer-group-item mozaika-drawer-row" }, [
          createEl("div", { className: "mozaika-drawer-item-title", textContent: "Icon size" }),
          createEl("div", { className: "mozaika-drawer-segmented-pill" }, iconChips),
        ]),
        createEl("div", { className: "mozaika-drawer-group-item mozaika-drawer-row" }, [
          createEl("div", { className: "mozaika-drawer-item-meta" }, [
            createEl("div", {
              className: "mozaika-drawer-item-title",
              textContent: "Auto-focus search on Home",
            }),
            createEl("div", {
              className: "mozaika-drawer-item-subtitle",
              textContent: "Start typing immediately when loading into Home",
            }),
          ]),
          autoFocusSwitch,
        ]),
      ]),
    ])
  );

  // 1b. Per-Space Theme Scope (shown when viewing any non-default Space)
  const activeWsId = theme.workspaceId || "";
  if (activeWsId && activeWsId !== "ws-default") {
    const wsName = theme.workspaceName || "this space";
    const hasCustomSpaceTheme = Boolean(theme.hasCustomSpaceTheme);
    const spaceThemeSwitch = createHomeSwitch({
      id: "mozaika-drawer-space-theme-toggle",
      checked: hasCustomSpaceTheme,
      ariaLabel: `Custom theme for ${wsName}`,
      onChange: (enabled) => {
        runThemeCustomize({ op: "setWorkspaceThemeEnabled", workspaceId: activeWsId, enabled });
      },
    });
    const spaceGroupItems = [
      createEl("div", { className: "mozaika-drawer-group-item mozaika-drawer-row" }, [
        createEl("div", { className: "mozaika-drawer-item-meta" }, [
          createEl("div", {
            className: "mozaika-drawer-item-title",
            textContent: `Custom theme for ${wsName}`,
          }),
          createEl("div", {
            className: "mozaika-drawer-item-subtitle",
            textContent: hasCustomSpaceTheme
              ? `Changes below apply only to ${wsName}`
              : `Inheriting Default theme — enable to style ${wsName} independently`,
          }),
        ]),
        spaceThemeSwitch,
      ]),
    ];
    if (hasCustomSpaceTheme) {
      const resetSpaceBtn = createEl(
        "button",
        {
          type: "button",
          id: "mozaika-drawer-space-theme-reset",
          className: "mozaika-drawer-chip",
          textContent: "Reset to default theme",
        }
      );
      resetSpaceBtn.addEventListener("click", () => {
        runThemeCustomize({
          op: "setWorkspaceThemeEnabled",
          workspaceId: activeWsId,
          enabled: false,
        });
      });
      spaceGroupItems.push(
        createEl("div", { className: "mozaika-drawer-group-item mozaika-drawer-row" }, [
          createEl("div", {
            className: "mozaika-drawer-item-subtitle",
            textContent: "Revert this space to follow your default theme",
          }),
          resetSpaceBtn,
        ])
      );
    }
    frag.appendChild(
      createEl("section", { className: "mozaika-drawer-section", dataset: { section: "space-theme" } }, [
        createEl("h3", { className: "mozaika-drawer-section-title", textContent: `Space theme · ${wsName}` }),
        createEl("div", { className: "mozaika-drawer-group" }, spaceGroupItems),
      ])
    );
  }

  // 2. Appearance Mode (System | Light | Dark)
  const curAppearance = theme.appearanceMode || (theme.isDark === false ? "light" : "dark");
  const appChips = [
    { id: "system", label: "System" },
    { id: "light", label: "Light" },
    { id: "dark", label: "Dark" },
  ].map((opt) => {
    const active = curAppearance === opt.id;
    const btn = createEl(
      "button",
      {
        type: "button",
        className: `mozaika-drawer-chip mozaika-drawer-seg-option${active ? " active" : ""}`,
        dataset: { appearance: opt.id },
        "aria-pressed": active ? "true" : "false",
      },
      opt.label
    );
    btn.addEventListener("click", () => {
      runThemeCustomize({ op: "setAppearance", appearanceMode: opt.id, mode: opt.id });
    });
    return btn;
  });

  frag.appendChild(
    createEl("section", { className: "mozaika-drawer-section" }, [
      createEl("h3", { className: "mozaika-drawer-section-title", textContent: "Appearance" }),
      createEl("div", { className: "mozaika-drawer-group" }, [
        createEl("div", { className: "mozaika-drawer-group-item mozaika-drawer-row" }, [
          createEl("div", { className: "mozaika-drawer-item-meta" }, [
            createEl("div", { className: "mozaika-drawer-item-title", textContent: "Theme mode" }),
            createEl("div", {
              className: "mozaika-drawer-item-subtitle",
              textContent: "Adapt to system or lock Light / Dark",
            }),
          ]),
          createEl("div", { className: "mozaika-drawer-segmented-pill" }, appChips),
        ]),
      ]),
    ])
  );

  // 3. Color palette (Use wallpaper colors switch + 3-segment circular wheels + Custom + Style)
  const useWallpaperColors =
    typeof theme.useWallpaperColors === "boolean"
      ? theme.useWallpaperColors
      : theme.source === "wallpaper";

  const useWpSwitch = createHomeSwitch({
    id: "mozaika-drawer-use-wallpaper-colors",
    checked: useWallpaperColors,
    ariaLabel: "Use wallpaper colors",
    onChange: (enabled) => {
      runThemeCustomize({ op: "setUseWallpaperColors", enabled });
    },
  });

  const palettes =
    Array.isArray(theme.colorPalettes) && theme.colorPalettes.length
      ? theme.colorPalettes
      : DEFAULT_COLOR_PALETTES;
  const activeSeedHex = normalizeHomeHex(theme.seedHex);
  const matchesPreset = !useWallpaperColors && palettes.some((p) => normalizeHomeHex(p.seed) === activeSeedHex);
  const isCustomWheelActive = !useWallpaperColors && Boolean(activeSeedHex) && !matchesPreset;

  const wheelNodes = [];
  const defaultPalettes = palettes.filter((p) => p.group === "default");
  const colorPalettes = palettes.filter((p) => p.group !== "default");

  const makeWheelButton = (p) => {
    const selected = !useWallpaperColors && normalizeHomeHex(p.seed) === activeSeedHex;
    const wheel = p.wheel || computeFallbackWheelColors(p.seed, isDark);
    const btn = createEl(
      "button",
      {
        type: "button",
        className: `mozaika-theme-wheel-btn${selected ? " active" : ""}`,
        dataset: { paletteId: p.id, seedHex: p.seed },
        title: p.name,
        "aria-label": p.name,
        "aria-pressed": selected ? "true" : "false",
      },
      [createHomePaletteWheelSvg(wheel, selected, isDark)]
    );
    btn.addEventListener("click", () => {
      runThemeCustomize({ op: "setSeedColor", seedHex: p.seed });
    });
    return btn;
  };

  for (const p of defaultPalettes) wheelNodes.push(makeWheelButton(p));
  if (defaultPalettes.length && colorPalettes.length) {
    wheelNodes.push(
      createEl("span", { className: "mozaika-theme-wheel-divider", "aria-hidden": "true" })
    );
  }
  for (const p of colorPalettes) wheelNodes.push(makeWheelButton(p));

  const customColorInput = createEl("input", {
    type: "color",
    id: "mozaika-drawer-seed-color",
    value: activeSeedHex || "#6366f1",
    "aria-label": "Choose custom theme color",
  });
  customColorInput.addEventListener("change", () => {
    const chosen = normalizeHomeHex(customColorInput.value);
    if (chosen) runThemeCustomize({ op: "setSeedColor", seedHex: chosen });
  });

  const customWheelContent = isCustomWheelActive
    ? createHomePaletteWheelSvg(computeFallbackWheelColors(activeSeedHex, isDark), true, isDark)
    : createEl("span", { className: "mozaika-theme-custom-circle" }, [
        createEl("span", { className: "mozaika-theme-custom-plus", textContent: "+" }),
      ]);

  const customWheelBtn = createEl(
    "button",
    {
      type: "button",
      id: "mozaika-drawer-custom-wheel-btn",
      className: `mozaika-theme-wheel-btn${isCustomWheelActive ? " active" : ""}`,
      title: "Custom color",
      "aria-label": "Custom color",
      "aria-pressed": isCustomWheelActive ? "true" : "false",
    },
    [customWheelContent]
  );
  customWheelBtn.addEventListener("click", () => customColorInput.click());
  wheelNodes.push(customWheelBtn);
  wheelNodes.push(customColorInput);

  const hexInput = createEl("input", {
    type: "text",
    id: "mozaika-drawer-seed-input",
    className: "mozaika-drawer-hex-input",
    value: (activeSeedHex || "#6366f1").toUpperCase(),
    maxlength: "7",
    spellcheck: "false",
    "aria-label": "Custom seed hex color",
  });
  hexInput.addEventListener("change", () => {
    const clean = normalizeHomeHex(hexInput.value);
    if (clean) runThemeCustomize({ op: "setSeedColor", seedHex: clean });
  });

  const customHexRow = createEl(
    "div",
    {
      id: "mozaika-drawer-custom-hex-row",
      className: "mozaika-theme-custom-hex-row",
      hidden: !isCustomWheelActive,
    },
    [
      createEl("span", { className: "mozaika-drawer-item-subtitle", textContent: "Custom hex:" }),
      hexInput,
    ]
  );

  const variantsList =
    Array.isArray(theme.variants) && theme.variants.length
      ? theme.variants.map((v) => ({
          id: v.id,
          name: v.id === "tonalSpot" ? "Tonal" : v.name,
        }))
      : VARIANTS;
  const varChips = variantsList.map((v) => {
    const active = (theme.variant || "tonalSpot") === v.id;
    const kids = active ? [createHomeCheckSvg("currentColor", 12), v.name] : [v.name];
    const btn = createEl(
      "button",
      {
        type: "button",
        className: `mozaika-theme-style-chip${active ? " active" : ""}`,
        dataset: { variant: v.id },
        "aria-pressed": active ? "true" : "false",
      },
      kids
    );
    btn.addEventListener("click", () => {
      runThemeCustomize({ op: "setVariant", variant: v.id, variantId: v.id });
    });
    return btn;
  });

  frag.appendChild(
    createEl("section", { className: "mozaika-drawer-section" }, [
      createEl("h3", { className: "mozaika-drawer-section-title", textContent: "Color palette" }),
      createEl("div", { className: "mozaika-drawer-group" }, [
        createEl("div", { className: "mozaika-drawer-group-item mozaika-drawer-row" }, [
          createEl("div", { className: "mozaika-drawer-item-meta" }, [
            createEl("div", { className: "mozaika-drawer-item-title", textContent: "Use wallpaper colors" }),
            createEl("div", {
              className: "mozaika-drawer-item-subtitle",
              textContent: useWallpaperColors
                ? "Adapting browser colors from wallpaper"
                : "Using selected palette below",
            }),
          ]),
          useWpSwitch,
        ]),
        createEl("div", { className: "mozaika-drawer-group-item mozaika-drawer-stack" }, [
          createEl("div", { className: "mozaika-drawer-item-title", textContent: "Palette colors" }),
          createEl("div", { className: "mozaika-theme-wheel-row", id: "mozaika-drawer-wheel-row" }, wheelNodes),
          customHexRow,
        ]),
        createEl("div", { className: "mozaika-drawer-group-item mozaika-drawer-stack" }, [
          createEl("div", { className: "mozaika-drawer-item-title", textContent: "Palette style" }),
          createEl("div", { className: "mozaika-drawer-variants-row" }, varChips),
        ]),
      ]),
    ])
  );

  // 4. Wallpaper (Solid color circles + Custom wallpaper upload & Remove)
  const solidWallpapers =
    Array.isArray(theme.solidWallpapers) && theme.solidWallpapers.length
      ? theme.solidWallpapers
      : DEFAULT_SOLID_WALLPAPERS;

  const solidBtns = solidWallpapers.map((wp) => {
    const active = theme.wallpaperId === wp.id;
    const checkColor = isLightHomeHex(wp.color) ? "#18181b" : "#ffffff";
    const btn = createEl(
      "button",
      {
        type: "button",
        className: `mozaika-theme-solid-btn${active ? " active" : ""}`,
        dataset: { wallpaperId: wp.id },
        title: wp.name,
        "aria-label": wp.name,
        "aria-pressed": active ? "true" : "false",
        style: { backgroundColor: wp.color },
      },
      active ? [createHomeCheckSvg(checkColor, 15)] : []
    );
    btn.addEventListener("click", () => {
      runThemeCustomize({
        op: "setWallpaper",
        wallpaperId: wp.id,
        id: wp.id,
        keepSource: theme.source === "accent",
      });
    });
    return btn;
  });

  const customWpInput = createEl("input", {
    id: "mozaika-custom-wallpaper-input",
    type: "file",
    accept: "image/*",
    hidden: true,
  });
  customWpInput.addEventListener("change", () => {
    const file = customWpInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || "");
      if (!dataUrl) return;
      const seedHex = await extractImageSeedHex(dataUrl);
      await runThemeCustomize({
        op: "setCustomWallpaper",
        dataUrl,
        seedHex,
        fileName: file.name || "",
        keepSource: theme.source === "accent",
      });
    };
    reader.readAsDataURL(file);
    customWpInput.value = "";
  });

  const customWpBtn = createEl(
    "button",
    {
      type: "button",
      id: "mozaika-custom-wallpaper-btn",
      className: "mozaika-theme-action-pill",
    },
    "Add wallpaper"
  );
  customWpBtn.addEventListener("click", () => customWpInput.click());

  const customWpChildren = [];
  const rawPreviewSrc =
    theme.customWallpaperData || (theme.wallpaperId === "custom" ? theme.wallpaperUrl : "");
  const customPreviewSrc =
    rawPreviewSrc && !String(rawPreviewSrc).startsWith("file://") ? rawPreviewSrc : "";
  if (customPreviewSrc || theme.wallpaperId === "custom") {
    const isCustomActive = theme.wallpaperId === "custom";
    const thumb = createEl("img", {
      className: "mozaika-theme-custom-wp-thumb",
      src: customPreviewSrc || "",
      alt: "",
      hidden: !customPreviewSrc,
    });
    const wpLabel = theme.customWallpaperName || "Custom wallpaper";
    const thumbBtn = createEl(
      "button",
      {
        type: "button",
        className: `mozaika-theme-custom-wp-select${isCustomActive ? " active" : ""}`,
        "aria-pressed": isCustomActive ? "true" : "false",
      },
      [
        thumb,
        createEl("div", { className: "mozaika-drawer-item-meta" }, [
          createEl("div", { className: "mozaika-drawer-item-title", textContent: wpLabel }),
          createEl("div", {
            className: "mozaika-drawer-item-subtitle",
            textContent: isCustomActive ? "Active wallpaper" : "Tap to apply",
          }),
        ]),
      ]
    );
    thumbBtn.addEventListener("click", () => {
      runThemeCustomize({
        op: "setWallpaper",
        wallpaperId: "custom",
        id: "custom",
        keepSource: theme.source === "accent",
      });
    });

    const removeBtn = createEl(
      "button",
      {
        type: "button",
        id: "mozaika-drawer-remove-wallpaper-btn",
        className: "mozaika-theme-action-pill",
      },
      "Remove"
    );
    removeBtn.addEventListener("click", () => {
      runThemeCustomize({ op: "removeCustomWallpaper" });
    });

    customWpChildren.push(
      createEl("div", { className: "mozaika-theme-custom-wp-strip" }, [thumbBtn, removeBtn])
    );
  }

  frag.appendChild(
    createEl("section", { className: "mozaika-drawer-section" }, [
      createEl("h3", { className: "mozaika-drawer-section-title", textContent: "Wallpaper" }),
      createEl("div", { className: "mozaika-drawer-group" }, [
        createEl("div", { className: "mozaika-drawer-group-item mozaika-drawer-stack" }, [
          createEl("div", { className: "mozaika-drawer-row" }, [
            createEl("div", { className: "mozaika-drawer-item-meta" }, [
              createEl("div", { className: "mozaika-drawer-item-title", textContent: "Solid colors" }),
              createEl("div", {
                className: "mozaika-drawer-item-subtitle",
                textContent: "Clean solid backdrop or add your own photo",
              }),
            ]),
            customWpBtn,
            customWpInput,
          ]),
          createEl("div", { className: "mozaika-drawer-solid-row", id: "mozaika-drawer-solid-row" }, solidBtns),
          ...customWpChildren,
        ]),
      ]),
    ])
  );

  // 4b. Mini Wallpaper Engine — Live Wallpaper Effects (Snowfall, etc.)
  const wpFx = normalizeWallpaperEffectConfig({
    effect: theme.wallpaperEffect,
    intensity: theme.wallpaperEffectIntensity,
    size: theme.wallpaperEffectSize,
    wind: theme.wallpaperEffectWind,
  });
  const applyOptimisticWallpaperEffect = (patch) => {
    const curFx = normalizeWallpaperEffectConfig({
      effect: state.theme?.wallpaperEffect ?? wpFx.effect,
      intensity: state.theme?.wallpaperEffectIntensity ?? wpFx.intensity,
      size: state.theme?.wallpaperEffectSize ?? wpFx.size,
      wind: state.theme?.wallpaperEffectWind ?? wpFx.wind,
    });
    const nextFx = normalizeWallpaperEffectConfig({ ...curFx, ...patch });
    state.theme = {
      ...(state.theme || {}),
      wallpaperEffect: nextFx.effect,
      wallpaperEffectIntensity: nextFx.intensity,
      wallpaperEffectSize: nextFx.size,
      wallpaperEffectWind: nextFx.wind,
    };
    wallpaperEngine?.setConfig?.({
      ...nextFx,
      isDark: state.theme?.isDark !== false,
    });
    runThemeCustomize({
      op: "setWallpaperEffect",
      ...patch,
    });
  };

  const wpEffectChips = WALLPAPER_EFFECTS.map((opt) => {
    const active = wpFx.effect === opt.id;
    const btn = createEl(
      "button",
      {
        type: "button",
        id: `mozaika-drawer-wp-effect-${opt.id}`,
        className: `mozaika-drawer-chip mozaika-drawer-seg-option${active ? " active" : ""}`,
        dataset: { wallpaperEffect: opt.id },
        "aria-pressed": active ? "true" : "false",
      },
      opt.label
    );
    btn.addEventListener("click", () => {
      applyOptimisticWallpaperEffect({ effect: opt.id });
    });
    return btn;
  });

  const wpIntensityChips = WALLPAPER_EFFECT_INTENSITIES.map((opt) => {
    const active = wpFx.intensity === opt.id;
    const btn = createEl(
      "button",
      {
        type: "button",
        className: `mozaika-drawer-chip mozaika-drawer-seg-option${active ? " active" : ""}`,
        dataset: { wallpaperIntensity: opt.id },
        "aria-pressed": active ? "true" : "false",
      },
      opt.label
    );
    btn.addEventListener("click", () => {
      applyOptimisticWallpaperEffect({ intensity: opt.id });
    });
    return btn;
  });

  const wpSizeChips = WALLPAPER_EFFECT_SIZES.map((opt) => {
    const active = wpFx.size === opt.id;
    const btn = createEl(
      "button",
      {
        type: "button",
        className: `mozaika-drawer-chip mozaika-drawer-seg-option${active ? " active" : ""}`,
        dataset: { wallpaperSize: opt.id },
        "aria-pressed": active ? "true" : "false",
      },
      opt.label
    );
    btn.addEventListener("click", () => {
      applyOptimisticWallpaperEffect({ size: opt.id });
    });
    return btn;
  });

  const wpWindChips = WALLPAPER_EFFECT_WINDS.map((opt) => {
    const active = wpFx.wind === opt.id;
    const btn = createEl(
      "button",
      {
        type: "button",
        className: `mozaika-drawer-chip mozaika-drawer-seg-option${active ? " active" : ""}`,
        dataset: { wallpaperWind: opt.id },
        "aria-pressed": active ? "true" : "false",
      },
      opt.label
    );
    btn.addEventListener("click", () => {
      applyOptimisticWallpaperEffect({ wind: opt.id });
    });
    return btn;
  });

  const wpEffectItems = [
    createEl("div", { className: "mozaika-drawer-group-item mozaika-drawer-stack" }, [
      createEl("div", { className: "mozaika-drawer-item-meta" }, [
        createEl("div", { className: "mozaika-drawer-item-title", textContent: "Ambient motion" }),
        createEl("div", {
          className: "mozaika-drawer-item-subtitle",
          textContent:
            wpFx.effect === "snowfall"
              ? "Layered winter snow drifting over your wallpaper"
              : "Subtle live atmosphere over your Home wallpaper",
        }),
      ]),
      createEl(
        "div",
        {
          id: "mozaika-drawer-wp-effect-pills",
          className: "mozaika-drawer-segmented-pill mozaika-drawer-segmented-full",
        },
        wpEffectChips
      ),
    ]),
  ];

  if (wpFx.effect !== "none") {
    wpEffectItems.push(
      createEl(
        "div",
        {
          id: "mozaika-drawer-wp-effect-tuning",
          className: "mozaika-drawer-group-item mozaika-drawer-stack",
        },
        [
          createEl("div", { className: "mozaika-drawer-slider-header" }, [
            createEl("span", { textContent: "Snowfall density" }),
          ]),
          createEl(
            "div",
            { className: "mozaika-drawer-segmented-pill mozaika-drawer-segmented-full" },
            wpIntensityChips
          ),
          createEl("div", { className: "mozaika-drawer-slider-header" }, [
            createEl("span", { textContent: "Snowflake size" }),
          ]),
          createEl(
            "div",
            { className: "mozaika-drawer-segmented-pill mozaika-drawer-segmented-full" },
            wpSizeChips
          ),
          createEl("div", { className: "mozaika-drawer-slider-header" }, [
            createEl("span", { textContent: "Wind" }),
          ]),
          createEl(
            "div",
            { className: "mozaika-drawer-segmented-pill mozaika-drawer-segmented-full" },
            wpWindChips
          ),
        ]
      )
    );
  }

  frag.appendChild(
    createEl("section", { className: "mozaika-drawer-section", id: "mozaika-drawer-live-effects-section" }, [
      createEl("h3", { className: "mozaika-drawer-section-title", textContent: "Live effects" }),
      createEl("div", { className: "mozaika-drawer-group" }, wpEffectItems),
    ])
  );

  // 5. Home Tinted Blur (Follows Browser Theme by default; independent Home overrides when adjusted)
  const hb = resolveHomeBlurConfig(theme);
  const matchThemeBtn = createEl(
    "button",
    {
      type: "button",
      id: "mozaika-home-blur-match-btn",
      className: `mozaika-drawer-chip mozaika-drawer-seg-option${!hb.custom ? " active" : ""}`,
      "aria-pressed": !hb.custom ? "true" : "false",
    },
    "Match Theme"
  );
  matchThemeBtn.addEventListener("click", () => {
    runThemeCustomize({ op: "setHomeBlur", custom: false, resetToTheme: true });
  });

  const customHomeBlurBtn = createEl(
    "button",
    {
      type: "button",
      id: "mozaika-home-blur-custom-btn",
      className: `mozaika-drawer-chip mozaika-drawer-seg-option${hb.custom ? " active" : ""}`,
      "aria-pressed": hb.custom ? "true" : "false",
    },
    "Custom Home"
  );
  customHomeBlurBtn.addEventListener("click", () => {
    runThemeCustomize({ op: "setHomeBlur", custom: true });
  });

  const blurToggle = createEl(
    "button",
    {
      type: "button",
      id: "mozaika-drawer-blur-toggle",
      className: `mozaika-drawer-toggle-btn${hb.blurEnabled ? " active" : ""}`,
      "aria-pressed": hb.blurEnabled ? "true" : "false",
    },
    hb.blurEnabled ? "On" : "Off"
  );
  blurToggle.addEventListener("click", () => {
    runThemeCustomize({
      op: "setHomeBlur",
      custom: true,
      blurEnabled: !hb.blurEnabled,
    });
  });

  const blurIntChips = [
    { id: "subtle", label: "Subtle" },
    { id: "balanced", label: "Balanced" },
    { id: "deep", label: "Deep" },
  ].map((opt) => {
    const active = hb.blurIntensity === opt.id;
    const btn = createEl(
      "button",
      {
        type: "button",
        className: `mozaika-drawer-chip mozaika-drawer-seg-option${active ? " active" : ""}`,
        dataset: { blurIntensity: opt.id },
        "aria-pressed": active ? "true" : "false",
      },
      opt.label
    );
    btn.addEventListener("click", () => {
      runThemeCustomize({
        op: "setHomeBlur",
        custom: true,
        blurEnabled: true,
        blurIntensity: opt.id,
        intensity: opt.id,
      });
    });
    return btn;
  });

  const blurPctBadge = createEl("span", {
    id: "mozaika-drawer-blur-pct-badge",
    className: "mozaika-drawer-slider-badge",
    textContent: `${hb.blurPct}%`,
  });
  const blurSlider = createEl("input", {
    type: "range",
    id: "mozaika-drawer-blur-slider",
    className: "mozaika-drawer-slider",
    min: "10",
    max: "100",
    step: "1",
    value: String(hb.blurPct),
    "aria-label": "Home blur intensity",
  });
  blurSlider.addEventListener("input", () => {
    const pct = Math.max(10, Math.min(100, Math.round(Number(blurSlider.value) || 60)));
    blurPctBadge.textContent = `${pct}%`;
    applyTheme({
      ...(state.theme || {}),
      homeBlur: {
        custom: true,
        blurEnabled: true,
        blurPct: pct,
        blurIntensity: pct <= 45 ? "subtle" : pct >= 75 ? "deep" : "balanced",
        tintPct: hb.tintPct,
      },
    });
  });
  blurSlider.addEventListener("change", () => {
    const pct = Math.max(10, Math.min(100, Math.round(Number(blurSlider.value) || 60)));
    runThemeCustomize({
      op: "setHomeBlur",
      custom: true,
      blurEnabled: true,
      blurPct: pct,
    });
  });

  const tintPctBadge = createEl("span", {
    id: "mozaika-drawer-tint-pct-badge",
    className: "mozaika-drawer-slider-badge",
    textContent: `${hb.tintPct}%`,
  });
  const tintSlider = createEl("input", {
    type: "range",
    id: "mozaika-drawer-tint-slider",
    className: "mozaika-drawer-slider",
    min: "0",
    max: "45",
    step: "1",
    value: String(hb.tintPct),
    "aria-label": "Home glass tint strength",
  });
  tintSlider.addEventListener("input", () => {
    const tintPct = Math.max(0, Math.min(45, Math.round(Number(tintSlider.value) || 0)));
    tintPctBadge.textContent = `${tintPct}%`;
    applyTheme({
      ...(state.theme || {}),
      homeBlur: {
        custom: true,
        blurEnabled: true,
        blurPct: hb.blurPct,
        blurIntensity: hb.blurIntensity,
        tintPct,
      },
    });
  });
  tintSlider.addEventListener("change", () => {
    const tintPct = Math.max(0, Math.min(45, Math.round(Number(tintSlider.value) || 0)));
    runThemeCustomize({
      op: "setHomeBlur",
      custom: true,
      blurEnabled: true,
      tintPct,
    });
  });

  frag.appendChild(
    createEl("section", { className: "mozaika-drawer-section" }, [
      createEl("h3", { className: "mozaika-drawer-section-title", textContent: "Home surface" }),
      createEl("div", { className: "mozaika-drawer-group" }, [
        createEl("div", { className: "mozaika-drawer-group-item mozaika-drawer-row" }, [
          createEl("div", { className: "mozaika-drawer-item-title", textContent: "Frosted surface blur" }),
          blurToggle,
        ]),
        createEl(
          "div",
          {
            id: "mozaika-drawer-blur-presets-row",
            className: "mozaika-drawer-group-item mozaika-drawer-stack",
            hidden: !hb.blurEnabled,
          },
          [
            createEl("div", { className: "mozaika-drawer-segmented-pill mozaika-drawer-segmented-full" }, [
              matchThemeBtn,
              customHomeBlurBtn,
            ]),
            createEl("div", { className: "mozaika-drawer-segmented-pill mozaika-drawer-segmented-full" }, blurIntChips),
          ]
        ),
        createEl(
          "div",
          {
            id: "mozaika-drawer-blur-sliders-row",
            className: "mozaika-drawer-group-item mozaika-drawer-stack",
            hidden: !hb.blurEnabled,
          },
          [
            createEl("div", { className: "mozaika-drawer-slider-header" }, [
              createEl("span", { textContent: "Blur intensity" }),
              blurPctBadge,
            ]),
            blurSlider,
            createEl("div", { className: "mozaika-drawer-slider-header" }, [
              createEl("span", { textContent: "Color tint strength" }),
              tintPctBadge,
            ]),
            tintSlider,
          ]
        ),
      ]),
    ])
  );

  dom.drawerPanelAppearance.replaceChildren(frag);
}

function applyThemeFromResponse(res) {
  const nextTheme =
    res?.theme ||
    (res && (res.cssVars || res.vars || res.tokens || res.isDark !== undefined) ? res : null);
  if (nextTheme) applyTheme(nextTheme);
}

async function runThemeCustomize(payload) {
  try {
    const reqPayload =
      payload && typeof payload === "object" && !payload.workspaceId && state.theme?.workspaceId
        ? { ...payload, workspaceId: state.theme.workspaceId }
        : payload;
    const res = await request("ThemeCustomize", reqPayload);
    applyThemeFromResponse(res);
  } catch (err) {
    console.warn(`[MozaikaHome] ThemeCustomize(${payload?.op}) failed:`, err);
  }
}

function closeContextMenu() {
  if (!dom.contextMenu) return;
  setModalOpen(dom.contextMenu, false);
  dom.contextMenu.replaceChildren();
}

function addContextMenuItem(menuFrag, label, action, { danger = false, onClick }) {
  const btn = createEl(
    "button",
    {
      type: "button",
      className: `mozaika-context-menu-item${danger ? " danger" : ""}`,
      role: "menuitem",
      dataset: { action },
    },
    label
  );
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    closeContextMenu();
    onClick?.();
  });
  menuFrag.appendChild(btn);
}

function openContextMenu(x, y, target) {
  if (!dom.contextMenu) return;
  searchController?.closeDropdown?.();
  const frag = document.createDocumentFragment();

  if (target.kind === "app") {
    const { item, pageIndex } = target;
    const live = getEssentialLiveApp(item.app);
    addContextMenuItem(frag, "Open in New Tab", "open-tab", {
      onClick: () => launchAppUrl(item.app, { newTab: true }),
    });
    addContextMenuItem(
      frag,
      live ? "Unpin from Essentials" : "Pin to Essentials",
      "toggle-essential",
      {
        onClick: async () => {
          try {
            await request("PinUnpinToEssentials", {
              op: live ? "unpin" : "pin",
              id: live?.id || item.app.id,
              title: item.app.title,
              url: item.app.url,
              icon: item.app.icon,
            });
          } catch (err) {
            showToast(err?.message || "Essentials update failed");
          }
        },
      }
    );
    if (state.homeState.pages.length > 1) {
      const nextP = (pageIndex + 1) % state.homeState.pages.length;
      addContextMenuItem(frag, `Move to Page ${nextP + 1}`, "move-page", {
        onClick: () => {
          dragContext = {
            source: "grid",
            itemId: item.id,
            kind: "app",
            pageIndex,
            colSpan: 1,
            rowSpan: 1,
          };
          dropDraggedItemOntoPage(nextP);
        },
      });
    }
    addContextMenuItem(frag, "Edit Layout", "edit-layout", {
      onClick: () => setEditMode(!state.editMode),
    });
    frag.appendChild(createEl("div", { className: "mozaika-context-menu-sep" }));
    addContextMenuItem(frag, "Remove from Home", "remove", {
      danger: true,
      onClick: () => removeGridItem(item.id),
    });
  } else if (target.kind === "folder") {
    const { item } = target;
    addContextMenuItem(frag, "Rename Folder", "rename-folder", {
      onClick: () => openFolderModal(item.id, { focusTitle: true }),
    });
    addContextMenuItem(frag, "Ungroup Folder", "ungroup-folder", {
      onClick: () => ungroupFolder(item.id),
    });
    addContextMenuItem(frag, "Edit Layout", "edit-layout", {
      onClick: () => setEditMode(!state.editMode),
    });
    frag.appendChild(createEl("div", { className: "mozaika-context-menu-sep" }));
    addContextMenuItem(frag, "Remove Folder", "remove", {
      danger: true,
      onClick: () => removeGridItem(item.id),
    });
  } else if (target.kind === "widget") {
    const { item } = target;
    addContextMenuItem(frag, "Widget Settings", "widget-settings", {
      onClick: () => widgetManager?.openSettingsModal?.(item),
    });
    addContextMenuItem(
      frag,
      state.resizingWidgetId === item.id ? "Done Resizing" : "Resize Widget",
      "resize-widget",
      {
        onClick: () => setResizingWidget(state.resizingWidgetId === item.id ? null : item.id),
      }
    );
    const def = widgetManager?.getWidgetDefinition?.(item.widgetId);
    const sizes = def?.supportedSizes || [];
    for (const sz of sizes) {
      if (sz === `${item.colSpan}x${item.rowSpan}`) continue;
      addContextMenuItem(frag, `Resize to ${sz}`, `resize-${sz}`, {
        onClick: () => handleResizeWidget(item.id, sz),
      });
    }
    addContextMenuItem(frag, "Edit Layout", "edit-layout", {
      onClick: () => setEditMode(!state.editMode),
    });
    frag.appendChild(createEl("div", { className: "mozaika-context-menu-sep" }));
    addContextMenuItem(frag, "Remove Widget", "remove", {
      danger: true,
      onClick: () => removeGridItem(item.id),
    });
  } else if (target.kind === "page") {
    addContextMenuItem(frag, "Add Widget or App", "add-item", {
      onClick: () => openCustomizeDrawer("library", { openAddWidgetMenu: true }),
    });
    addContextMenuItem(frag, "New Folder Here", "new-folder", {
      onClick: () => createNewFolderOnCurrentPage(target.col, target.row),
    });
    addContextMenuItem(frag, state.editMode ? "Done Editing" : "Edit Layout", "edit-layout", {
      onClick: () => setEditMode(!state.editMode),
    });
    addContextMenuItem(frag, "Customize Home & Theme", "customize", {
      onClick: () => openCustomizeDrawer("appearance"),
    });
  }

  dom.contextMenu.replaceChildren(frag);
  setModalOpen(dom.contextMenu, true);

  // Position clamped within viewport
  const menuRect = dom.contextMenu.getBoundingClientRect();
  const clampedX = Math.max(8, Math.min(window.innerWidth - menuRect.width - 8, x));
  const clampedY = Math.max(8, Math.min(window.innerHeight - menuRect.height - 8, y));
  dom.contextMenu.style.left = `${clampedX}px`;
  dom.contextMenu.style.top = `${clampedY}px`;
}

// ============================================================================
// Global Event Bindings (Swipe, Wheel, Keyboard, Modals, Bridge Events)
// ============================================================================

function bindGlobalUIEvents() {
  dom.editBtn?.addEventListener("click", () => setEditMode(!state.editMode));
  dom.doneEditBtn?.addEventListener("click", () => setEditMode(false));
  dom.newFolderBtn?.addEventListener("click", () => createNewFolderOnCurrentPage());
  dom.addPageBtn?.addEventListener("click", () => addNewPage({ switchTo: true }));
  dom.addBtn?.addEventListener("click", () =>
    openCustomizeDrawer("library", { openAddWidgetMenu: true })
  );
  dom.customizeBtn?.addEventListener("click", () => openCustomizeDrawer("appearance"));

  dom.prevPageBtn?.addEventListener("click", () => goToPage(state.homeState.activePage - 1));
  dom.nextPageBtn?.addEventListener("click", () => goToPage(state.homeState.activePage + 1));

  // Drag hover over prev/next edge buttons
  [
    [dom.prevPageBtn, -1],
    [dom.nextPageBtn, 1],
  ].forEach(([btn, dir]) => {
    if (!btn) return;
    btn.addEventListener("dragover", (e) => {
      if (!dragContext) return;
      e.preventDefault();
      btn.classList.add("is-drop-target");
      scheduleEdgeFlip(dir);
    });
    btn.addEventListener("dragleave", () => {
      btn.classList.remove("is-drop-target");
      clearEdgeFlipTimer();
    });
  });

  // Horizontal wheel page switching
  dom.viewport?.addEventListener(
    "wheel",
    (e) => {
      if (state.openFolderId || state.drawerOpen) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 26) {
        const now = Date.now();
        if (now < wheelCooldownUntil) return;
        wheelCooldownUntil = now + 380;
        e.preventDefault();
        goToPage(state.homeState.activePage + (e.deltaX > 0 ? 1 : -1));
      }
    },
    { passive: false }
  );

  // Pointer swipe on empty page space
  let swipeStart = null;
  dom.viewport?.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    if (e.target.closest(".mozaika-home-item, button, input, iframe")) return;
    swipeStart = { x: e.clientX, y: e.clientY };
  });
  dom.viewport?.addEventListener("pointerup", (e) => {
    if (!swipeStart) return;
    const dx = e.clientX - swipeStart.x;
    const dy = e.clientY - swipeStart.y;
    swipeStart = null;
    if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      goToPage(state.homeState.activePage + (dx < 0 ? 1 : -1));
    }
  });

  // Folder Modal events
  dom.folderCloseBtn?.addEventListener("click", closeFolderModal);
  dom.folderUngroupBtn?.addEventListener("click", () => {
    if (state.openFolderId) ungroupFolder(state.openFolderId);
  });
  dom.folderBackdrop?.addEventListener("click", (e) => {
    if (e.target === dom.folderBackdrop) closeFolderModal();
  });
  dom.folderBackdrop?.addEventListener("dragover", (e) => {
    if (!dragContext || dragContext.source !== "folder") return;
    if (!e.target.closest("#mozaika-folder-modal")) {
      e.preventDefault();
      dom.folderBackdrop.classList.add("is-dragging-out");
      dom.folderBackdrop.style.pointerEvents = "none";
    }
  });
  dom.folderTitleInput?.addEventListener("input", () => {
    if (!state.openFolderId) return;
    const loc = findItemLocation(state.openFolderId);
    if (!loc || loc.item.type !== "folder") return;
    loc.item.name = dom.folderTitleInput.value.slice(0, 32) || "Folder";
    const tileLabel = dom.track?.querySelector(
      `.mozaika-home-folder-tile[data-item-id="${CSS.escape(state.openFolderId)}"] .mozaika-home-tile-label`
    );
    if (tileLabel) tileLabel.textContent = loc.item.name;
    persistHomeState({ immediate: false });
  });
  dom.folderTitleInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dom.folderTitleInput.blur();
      persistHomeState({ immediate: true });
    }
  });

  // Customize Drawer events
  dom.drawerCloseBtn?.addEventListener("click", closeCustomizeDrawer);
  dom.customizeBackdrop?.addEventListener("click", (e) => {
    if (e.target === dom.customizeBackdrop) closeCustomizeDrawer();
  });
  dom.drawerTabs?.querySelectorAll(".mozaika-drawer-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.drawerTab = btn.dataset.drawerTab || "library";
      renderCustomizeDrawer();
    });
  });

  const scheduleResponsiveGridUpdate = () => {
    if (resizeRafId !== null) return;
    const raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
    resizeRafId = raf(() => {
      resizeRafId = null;
      const dims = getActiveGridDimensions();
      const nextSig = `${dims.cols}x${dims.rows}:${dims.cellWidth}x${dims.cellHeight}`;
      const nextShapeSig = `${dims.cols}x${dims.rows}`;
      const shapeChanged = nextShapeSig !== lastResponsiveGridShapeSig;
      if (nextSig !== lastResponsiveGridSig) {
        syncGridRootAttributes();
        if (shapeChanged) {
          renderGridPages({ preserveTiles: true });
        }
      }
    });
  };
  if (typeof ResizeObserver === "function" && dom.viewport) {
    const ro = new ResizeObserver(scheduleResponsiveGridUpdate);
    ro.observe(dom.viewport);
  }
  window.addEventListener("resize", () => {
    scheduleResponsiveGridUpdate();
    if (state.openFolderId && dom.folderBackdrop && !dom.folderBackdrop.hidden) {
      positionFolderModalOnIcon(state.openFolderId);
    }
  });

  // Dismiss context menu, active resize selection & Escape hierarchy
  document.addEventListener("pointerdown", (e) => {
    if (
      state.resizingWidgetId &&
      !activeWidgetResize &&
      !e.target.closest('.mozaika-home-widget[data-resizing="true"], .mozaika-context-menu, #mozaika-widget-settings-modal')
    ) {
      setResizingWidget(null);
    }
  });

  document.addEventListener("mousedown", (e) => {
    if (dom.contextMenu && !dom.contextMenu.hidden && !dom.contextMenu.contains(e.target)) {
      closeContextMenu();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (document.documentElement?.dataset?.launchingTab) {
        resetHomeLaunchTransition();
      }
      if (activeWidgetResize) {
        activeWidgetResize.cancel();
        return;
      }
      if (state.resizingWidgetId) {
        setResizingWidget(null);
        return;
      }
      if (dom.contextMenu && !dom.contextMenu.hidden) {
        closeContextMenu();
        return;
      }
      if (dom.widgetSettingsBackdrop && !dom.widgetSettingsBackdrop.hidden) {
        widgetManager?.closeSettingsModal?.();
        return;
      }
      if (state.openFolderId) {
        closeFolderModal();
        return;
      }
      if (state.drawerOpen) {
        closeCustomizeDrawer();
        return;
      }
      if (state.editMode) {
        setEditMode(false);
      }
      return;
    }

    const activeEl = document.activeElement;
    const isTyping =
      activeEl &&
      (activeEl.tagName === "INPUT" ||
        activeEl.tagName === "TEXTAREA" ||
        activeEl.tagName === "SELECT" ||
        activeEl.isContentEditable);
    if (isTyping || state.openFolderId || state.drawerOpen) return;

    if (e.key === "ArrowLeft") {
      goToPage(state.homeState.activePage - 1);
    } else if (e.key === "ArrowRight") {
      goToPage(state.homeState.activePage + 1);
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      resetHomeLaunchTransition();
      flushPendingHomeStateSave();
    }
  });

  window.addEventListener("pageshow", () => {
    resetHomeLaunchTransition();
  });

  window.addEventListener("beforeunload", () => {
    flushPendingHomeStateSave();
  });

  window.addEventListener("pagehide", () => {
    flushPendingHomeStateSave();
    resetHomeLaunchTransition();
    widgetManager?.unmountAll?.();
    searchController?.destroy?.();
  });
}

function subscribeToBridgeUpdates() {
  subscribe(({ type, data }) => {
    if (type === "ThemeUpdated" && data) {
      applyThemeFromResponse(data);
      let layoutChanged = false;
      const matchesWs =
        !data.workspaceId || !state.workspaceId || data.workspaceId === state.workspaceId;
      if (data.explicitLayoutChange === true && matchesWs) {
        if (
          data.gridPreset &&
          GRID_PRESETS[data.gridPreset] &&
          data.gridPreset !== state.homeState.gridPreset
        ) {
          const hasVisibleViewport =
            typeof window !== "undefined" && !document.hidden && (window.innerWidth || 0) >= 200;
          state.homeState = reflowStateForGridPreset(
            state.homeState,
            data.gridPreset,
            hasVisibleViewport ? getActiveGridDimensions(data.gridPreset) : null
          );
          layoutChanged = true;
        }
        if (
          data.iconSize &&
          ICON_SIZES.includes(data.iconSize) &&
          data.iconSize !== state.homeState.iconSize
        ) {
          state.homeState.iconSize = data.iconSize;
          layoutChanged = true;
        }
        if (
          data.searchPosition &&
          SEARCH_POSITIONS.includes(data.searchPosition) &&
          data.searchPosition !== state.homeState.searchPosition
        ) {
          state.homeState.searchPosition = data.searchPosition;
          layoutChanged = true;
        }
      }
      if (layoutChanged) {
        syncGridRootAttributes();
        renderGridAndFooter();
        if (state.drawerOpen && state.drawerTab === "appearance") {
          renderCustomizeAppearancePanel();
        }
      }
    } else if (type === "EnginesUpdated" && data) {
      state.engines = Array.isArray(data.engines) ? data.engines : state.engines;
      state.currentEngine = data.currentEngine ?? state.currentEngine;
      searchController?.setEngines?.(state.engines, state.currentEngine);
      widgetManager?.updateSearchEngines?.({
        engines: state.engines,
        currentEngine: state.currentEngine,
      });
    } else if (type === "FocusSearch") {
      focusHomeSearch();
    } else if (type === "AutoFocusSearchUpdated" && data) {
      state.autoFocusSearch = Boolean(data.autoFocusSearch);
      if (state.drawerOpen && state.drawerTab === "appearance") {
        renderCustomizeAppearancePanel();
      }
    } else if (type === "EssentialsUpdated" && data) {
      state.essentials = Array.isArray(data)
        ? { enabled: true, apps: data }
        : { enabled: data.enabled !== false, apps: data.apps || [] };
      renderGridAndFooter();
      if (state.drawerOpen && state.drawerTab === "library") {
        renderCustomizeLibraryPanel();
      }
    } else if (type === "WidgetsUpdated" && data) {
      const list = Array.isArray(data) ? data : data.widgets || [];
      state.installedWidgets = list;
      widgetManager?.setInstalledWidgets?.(list);
      if (state.drawerOpen && state.drawerTab === "library") {
        renderCustomizeLibraryPanel();
      }
    } else if (type === "HomeStateUpdated" && data) {
      if (data.workspaceId && state.workspaceId && data.workspaceId !== state.workspaceId) {
        return;
      }
      const incoming = data.homeState || data;
      if (incoming?.rev && incoming.rev === state.lastLocalSaveRev) {
        return;
      }
      state.hydratedFromParent = true;
      state.homeStateReadError = false;
      state.homeState = normalizeHomeState(
        incoming,
        state.homeState.gridPreset,
        state.homeState.iconSize,
        state.essentials?.apps,
        state.homeState.searchPosition
      );
      state.lastLocalSaveRev = Math.max(
        state.lastLocalSaveRev || 0,
        Number(state.homeState.rev) || 0
      );
      if (!state.editMode) {
        state.homeState = trimTrailingBlankPages(state.homeState, state.keepBlankPageId);
      }
      renderGridAndFooter();
      if (state.drawerOpen && state.drawerTab === "appearance") {
        renderCustomizeAppearancePanel();
      }
    }
  });
}

// ============================================================================
// Bootstrap
// ============================================================================

async function fetchInitialStateWithRetry() {
  const waits = [60, 140, 260, 450, 0];
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await request("GetInitialState", {}, attempt === 0 ? 2000 : 4000);
      if (res) return res;
    } catch (_) {}
    if (waits[attempt] > 0) {
      await new Promise((r) => setTimeout(r, waits[attempt]));
    }
  }
  return null;
}

function collectHomeQuickAccessApps() {
  const out = [];
  const seen = new Set();
  for (const page of state.homeState?.pages || []) {
    for (const item of page?.items || []) {
      if (!item) continue;
      if (item.type === "app" && item.app?.url) {
        const key = String(item.app.url).trim().toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          out.push({
            kind: "home",
            title: String(item.app.title || item.app.url),
            url: String(item.app.url),
            icon: String(item.app.icon || ""),
          });
        }
      } else if (item.type === "folder" && Array.isArray(item.apps)) {
        for (const app of item.apps) {
          if (!app?.url) continue;
          const key = String(app.url).trim().toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            out.push({
              kind: "home",
              title: String(app.title || app.url),
              url: String(app.url),
              icon: String(app.icon || ""),
            });
          }
        }
      }
    }
  }
  return out;
}

function focusHomeSearch() {
  if (state.drawerOpen || state.openFolderId || state.editMode) return false;
  const focusedWidget = widgetManager?.focusSearchWidget?.(state.homeState?.activePage ?? 0);
  if (focusedWidget) return true;
  if (searchController) {
    searchController.focus();
    return true;
  }
  return false;
}

function migrateLegacySearchWidgetIfNeeded() {
  if (!state.homeState || state.homeState.searchWidgetMigrated) return false;
  const pages = state.homeState.pages || [];
  const alreadyHasSearch = pages.some((p) =>
    (p.items || []).some((it) => it && it.type === "widget" && it.widgetId === "builtin:search")
  );
  state.homeState.searchWidgetMigrated = true;
  if (alreadyHasSearch || pages.length === 0) return true;

  const { cols, rows } = getActiveGridDimensions(state.homeState.gridPreset);
  const p0 = pages[0];
  const colSpan = Math.min(4, cols);
  const searchWidget = {
    id: "widget-search-default",
    type: "widget",
    widgetId: "builtin:search",
    col: 0,
    row: 0,
    colSpan,
    rowSpan: 1,
    settings: { showQuickStrip: true, transparentContainer: true },
  };

  if (canPlaceItem(p0.items, searchWidget, cols, rows)) {
    p0.items.unshift(searchWidget);
    return true;
  }

  // Try shifting page-0 items down by 1 row if all items fit cleanly
  const maxRow = p0.items.reduce(
    (m, it) => Math.max(m, (Number(it.row) || 0) + (Number(it.rowSpan) || 1)),
    0
  );
  if (maxRow + 1 <= rows + 1) {
    for (const it of p0.items) {
      it.row = (Number(it.row) || 0) + 1;
    }
    p0.items.unshift(searchWidget);
    return true;
  }

  const slot = findNearestFreeSlot(p0.items, cols, rows + 2, 0, 0, colSpan, 1);
  if (slot) {
    p0.items.unshift({ ...searchWidget, ...slot });
  }
  return true;
}

async function bootHomeScreen() {
  cacheDom();
  const revealHomeShell = () => {
    clearTimeout(revealFailsafeTimer);
    document.documentElement?.removeAttribute?.("data-home-loading");
  };
  const revealFailsafeTimer = setTimeout(revealHomeShell, 1500);
  document.documentElement?.setAttribute?.("data-search-widget-mode", "true");
  wallpaperEngine = createWallpaperEngine({
    canvas: dom.wallpaperEngineCanvas,
    win: window,
    doc: document,
  });
  if (typeof window !== "undefined") {
    window.__mozaikaWallpaperEngine = wallpaperEngine;
    window.addEventListener("beforeunload", () => wallpaperEngine?.destroy?.(), { once: true });
  }
  bindGlobalUIEvents();
  subscribeToBridgeUpdates();

  widgetManager = createWidgetManager({
    bridge,
    settingsBackdropEl: dom.widgetSettingsBackdrop,
    settingsModalEl: dom.widgetSettingsModal,
    onUpdateWidgetSettings: handleUpdateWidgetSettings,
    onResizeWidget: handleResizeWidget,
    onRemoveWidget: handleRemoveWidget,
    onOpenSettingsModal: () => {
      searchController?.closeDropdown?.();
      widgetManager?.closeSearchDropdowns?.();
      closeContextMenu();
    },
    onWidgetsChanged: (widgets) => {
      state.installedWidgets = Array.isArray(widgets) ? widgets : [];
      if (state.drawerOpen && state.drawerTab === "library") {
        renderCustomizeLibraryPanel();
      }
    },
    onOpenUrl: (url) => launchAppUrl({ url }, { newTab: true }),
    searchContext: {
      getEngines: () => state.engines,
      getCurrentEngine: () => state.currentEngine,
      getHomeItems: () => collectHomeQuickAccessApps(),
      onBeforeNavigate: ({ pillEl }) => triggerSearchLaunchTransition(pillEl),
    },
  });

  const applyLoadedInitialData = (initData) => {
    state.workspaceId = String(initData.workspaceId || state.workspaceId || "ws-default");
    if (initData.theme) {
      applyTheme(initData.theme);
    } else {
      applyTheme(buildFallbackTheme());
    }
    state.autoFocusSearch =
      typeof initData.autoFocusSearch === "boolean" ? initData.autoFocusSearch : true;
    state.essentials = Array.isArray(initData.essentials)
      ? { enabled: true, apps: initData.essentials }
      : { enabled: initData.essentials?.enabled !== false, apps: initData.essentials?.apps || [] };
    state.engines = Array.isArray(initData.engines) ? initData.engines : [];
    state.currentEngine = initData.currentEngine ?? null;
    state.installedWidgets = Array.isArray(initData.widgets) ? initData.widgets : [];
    widgetManager?.setInstalledWidgets?.(state.installedWidgets);

    if (initData.homeStateReadError === true) {
      state.homeStateReadError = true;
      state.hydratedFromParent = false;
      state.homeState = createDefaultHomeState({
        gridPreset: initData.gridPreset || "5x4",
        iconSize: initData.iconSize || "medium",
        searchPosition: initData.searchPosition || "top",
        essentials: state.essentials.apps,
      });
      showToast("Home layout temporarily unreadable — retrying");
      return { needsAutoSeedSave: false, needsMigrationSave: false };
    }

    state.hydratedFromParent = true;
    state.homeStateReadError = false;
    const hadSaved = Boolean(initData.homeState?.pages?.length);
    const fallbackPreset = hadSaved
      ? initData.homeState.gridPreset || initData.gridPreset || "5x4"
      : initData.gridPreset || "5x4";
    const fallbackIcon = hadSaved
      ? initData.homeState.iconSize || initData.iconSize || "medium"
      : initData.iconSize || "medium";
    const fallbackSearchPos = hadSaved
      ? initData.homeState.searchPosition || initData.searchPosition || "top"
      : initData.searchPosition || "top";

    state.homeState = normalizeHomeState(
      initData.homeState,
      fallbackPreset,
      fallbackIcon,
      state.essentials.apps,
      fallbackSearchPos
    );
    state.lastLocalSaveRev = Number(state.homeState.rev) || 0;

    if (!hadSaved) {
      if (initData.gridPreset && GRID_PRESETS[initData.gridPreset] && state.homeState.gridPreset !== initData.gridPreset) {
        state.homeState = reflowStateForGridPreset(
          state.homeState,
          initData.gridPreset,
          getActiveGridDimensions(initData.gridPreset)
        );
      }
      if (initData.iconSize && ICON_SIZES.includes(initData.iconSize) && state.homeState.iconSize !== initData.iconSize) {
        state.homeState.iconSize = initData.iconSize;
      }
      if (
        initData.searchPosition &&
        SEARCH_POSITIONS.includes(initData.searchPosition) &&
        state.homeState.searchPosition !== initData.searchPosition
      ) {
        state.homeState.searchPosition = initData.searchPosition;
      }
    }

    const migrated = migrateLegacySearchWidgetIfNeeded();
    state.homeState = trimTrailingBlankPages(state.homeState);
    return {
      needsAutoSeedSave: !hadSaved,
      needsMigrationSave: hadSaved && migrated,
    };
  };

  const scheduleBackgroundHydrationRetry = (delayMs = 1500) => {
    clearTimeout(backgroundHydrateTimer);
    backgroundHydrateTimer = setTimeout(async () => {
      backgroundHydrateTimer = null;
      if (state.hydratedFromParent && !state.homeStateReadError) return;
      try {
        const retryData = await request("GetInitialState", {}, 3000);
        if (!retryData) {
          scheduleBackgroundHydrationRetry(2500);
          return;
        }
        const { needsAutoSeedSave, needsMigrationSave } = applyLoadedInitialData(retryData);
        renderGridAndFooter();
        revealHomeShell();
        if (needsAutoSeedSave) {
          persistHomeState({ immediate: true, isAutoSeed: true });
        } else if (needsMigrationSave) {
          persistHomeState({ immediate: true });
        } else if (state.homeStateReadError) {
          scheduleBackgroundHydrationRetry(2500);
        }
      } catch (_) {
        scheduleBackgroundHydrationRetry(2500);
      }
    }, delayMs);
  };

  const initData = await fetchInitialStateWithRetry();
  let needsAutoSeedSave = false;
  let needsMigrationSave = false;

  if (initData) {
    ({ needsAutoSeedSave, needsMigrationSave } = applyLoadedInitialData(initData));
    if (state.homeStateReadError) {
      scheduleBackgroundHydrationRetry(1500);
    }
  } else {
    state.hydratedFromParent = false;
    state.homeStateReadError = false;
    applyTheme(buildFallbackTheme());
    state.homeState = createDefaultHomeState();
    scheduleBackgroundHydrationRetry(1200);
  }

  renderGridAndFooter();
  revealHomeShell();

  if (needsAutoSeedSave) {
    persistHomeState({ immediate: true, isAutoSeed: true });
  } else if (needsMigrationSave) {
    persistHomeState({ immediate: true });
  }

  if (state.autoFocusSearch && !document.hidden) {
    requestAnimationFrame(() => {
      if (state.autoFocusSearch && !document.hidden) {
        focusHomeSearch();
      }
    });
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && state.autoFocusSearch) {
      requestAnimationFrame(() => {
        if (!document.hidden && state.autoFocusSearch) {
          focusHomeSearch();
        }
      });
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = String(e.target?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || e.target?.isContentEditable) return;
    if (focusHomeSearch()) {
      e.preventDefault();
    }
  });
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      bootHomeScreen().catch((err) => console.error("[MozaikaHome] Boot error:", err));
    });
  } else {
    bootHomeScreen().catch((err) => console.error("[MozaikaHome] Boot error:", err));
  }
}
