/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { mountSearchBar } from "./mozaika-search.mjs";

const SVG_NS = "http://www.w3.org/2000/svg";
const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000;
const WIDGET_FETCH_TIMEOUT_MS = 20000;
const ALL_GRID_SIZES = ["2x1", "2x2", "4x1", "4x2"];

export const BUILTIN_WIDGETS = Object.freeze([
  {
    id: "builtin:clock",
    name: "Digital Clock",
    author: "Mozaika",
    version: "1.0.0",
    description: "Material You adaptive clock with transparent, minimal, expressive, and stacked layouts.",
    defaultSize: "2x1",
    supportedSizes: ["2x1", "4x1", "2x2", "4x2"],
    permissions: [],
    allowedDomains: [],
    builtin: true,
    settingsSchema: [
      {
        key: "format24h",
        type: "boolean",
        label: "24-hour format",
        default: false,
      },
      {
        key: "showSeconds",
        type: "boolean",
        label: "Show seconds",
        default: false,
      },
      {
        key: "showDate",
        type: "boolean",
        label: "Show date",
        default: true,
      },
      {
        key: "transparentBackground",
        type: "boolean",
        label: "No container background",
        description: "Show centered clock numbers directly over your wallpaper.",
        default: false,
      },
      {
        key: "clockScale",
        type: "range",
        label: "Clock size",
        description: "Adjust clock numbers and date size.",
        min: 60,
        max: 220,
        step: 5,
        unit: "%",
        default: 100,
      },
      {
        key: "clockStyle",
        type: "select",
        label: "Clock style",
        default: "expressive",
        options: [
          { value: "expressive", label: "Expressive" },
          { value: "minimal", label: "Minimal" },
          { value: "stacked", label: "Stacked" },
          { value: "editorial", label: "Editorial" },
          { value: "outline", label: "Outline" },
          { value: "flip", label: "Split Flip" },
          { value: "analog", label: "Analog" },
        ],
      },
      {
        key: "clockFont",
        type: "select",
        label: "Number font",
        default: "system",
        options: [
          { value: "system", label: "Clean Sans" },
          { value: "geometric", label: "Geometric" },
          { value: "rounded", label: "Soft Rounded" },
          { value: "editorial", label: "Editorial Serif" },
          { value: "display", label: "Bold Poster" },
          { value: "mono", label: "Tech Mono" },
          { value: "classic", label: "Classic Roman" },
        ],
      },
    ],
  },
  {
    id: "builtin:weather",
    name: "Weather",
    author: "Mozaika",
    version: "1.0.0",
    description: "Privacy-first local forecast powered by Open-Meteo.",
    defaultSize: "2x1",
    supportedSizes: ["2x1", "2x2", "4x1", "4x2"],
    permissions: ["network"],
    allowedDomains: ["geocoding-api.open-meteo.com", "api.open-meteo.com"],
    builtin: true,
    settingsSchema: [
      {
        key: "location",
        type: "city-picker",
        label: "Location",
        description: "Search a city manually or auto-detect on demand.",
        default: null,
      },
      {
        key: "unit",
        type: "select",
        label: "Temperature unit",
        default: "c",
        options: [
          { value: "c", label: "Celsius (°C)" },
          { value: "f", label: "Fahrenheit (°F)" },
        ],
      },
    ],
  },
  {
    id: "builtin:media",
    name: "Media Player",
    author: "Mozaika",
    version: "1.0.0",
    description: "Material You media controller for playing and paused browser tabs.",
    defaultSize: "4x1",
    supportedSizes: ["2x1", "2x2", "3x1", "4x1", "4x2"],
    permissions: [],
    allowedDomains: [],
    builtin: true,
    settingsSchema: [
      {
        key: "skipMode",
        type: "select",
        label: "Previous / Next Action",
        default: "auto",
        options: [
          { value: "auto", label: "Smart (Track if supported, else Seek)" },
          { value: "track-only", label: "Track Skip Only" },
          { value: "seek", label: "Seek Backward / Forward" },
        ],
      },
      {
        key: "seekStepSeconds",
        type: "range",
        label: "Seek Step",
        min: 5,
        max: 30,
        step: 5,
        unit: "s",
        default: 10,
      },
      {
        key: "showProgress",
        type: "toggle",
        label: "Show playback progress & scrubber",
        default: true,
      },
      {
        key: "artworkBackdrop",
        type: "toggle",
        label: "Blurred album artwork backdrop",
        default: true,
      },
      {
        key: "idleBehavior",
        type: "select",
        label: "When no media is playing",
        default: "card",
        options: [
          { value: "card", label: "Show Ready state" },
          { value: "compact-dim", label: "Subtle dimmed card" },
        ],
      },
    ],
  },
  {
    id: "builtin:note",
    name: "Quick Note",
    author: "Mozaika",
    version: "1.0.0",
    description: "Sticky Material You note pad for quick thoughts, lists, and reminders.",
    defaultSize: "2x2",
    supportedSizes: ["1x1", "2x1", "2x2", "3x2", "4x1", "4x2"],
    permissions: [],
    allowedDomains: [],
    builtin: true,
    settingsSchema: [
      {
        key: "title",
        type: "text",
        label: "Note title",
        placeholder: "Quick Note",
        default: "Quick Note",
      },
      {
        key: "fontSize",
        type: "select",
        label: "Text size",
        default: "medium",
        options: [
          { value: "small", label: "Compact" },
          { value: "medium", label: "Balanced" },
          { value: "large", label: "Large" },
        ],
      },
      {
        key: "tone",
        type: "select",
        label: "Card tint",
        default: "surface",
        options: [
          { value: "surface", label: "Default Glass" },
          { value: "primary", label: "Primary Tint" },
          { value: "secondary", label: "Secondary Tint" },
          { value: "tertiary", label: "Warm Accent" },
        ],
      },
    ],
  },
  {
    id: "builtin:tasks",
    name: "Tasks",
    author: "Mozaika",
    version: "1.0.0",
    description: "Interactive Material You checklist for daily tasks, groceries, and to-dos.",
    defaultSize: "2x2",
    supportedSizes: ["1x1", "2x1", "2x2", "3x2", "4x1", "4x2"],
    permissions: [],
    allowedDomains: [],
    builtin: true,
    settingsSchema: [
      {
        key: "title",
        type: "text",
        label: "List title",
        placeholder: "Tasks",
        default: "Tasks",
      },
      {
        key: "hideCompleted",
        type: "toggle",
        label: "Hide completed tasks",
        default: false,
      },
      {
        key: "tone",
        type: "select",
        label: "Card tint",
        default: "surface",
        options: [
          { value: "surface", label: "Default Glass" },
          { value: "primary", label: "Primary Tint" },
          { value: "secondary", label: "Secondary Tint" },
          { value: "tertiary", label: "Warm Accent" },
        ],
      },
    ],
  },
  {
    id: "builtin:search",
    name: "Search Bar",
    author: "Mozaika",
    version: "1.0.0",
    description:
      "Movable Material You search bar with live suggestions, pinned apps, bookmarks, and open tabs.",
    defaultSize: "4x1",
    supportedSizes: ["2x1", "3x1", "4x1", "5x1", "6x1", "3x2", "4x2", "5x2"],
    permissions: [],
    allowedDomains: [],
    builtin: true,
    settingsSchema: [
      {
        key: "showQuickStrip",
        type: "boolean",
        label: "Show pinned, tabs & bookmarks strip",
        description: "Show matching pinned apps, open tabs, bookmarks, and Home shortcuts below search suggestions.",
        default: true,
      },
      {
        key: "transparentContainer",
        type: "boolean",
        label: "Floating pill (no card box)",
        description: "Display the search pill cleanly over your wallpaper without an outer widget card.",
        default: true,
      },
    ],
  },
]);

export function parseSizeString(sizeStr, fallbackCol = 2, fallbackRow = 1) {
  if (typeof sizeStr === "string") {
    const m = sizeStr.trim().match(/^(\d+)\s*x\s*(\d+)$/i);
    if (m) {
      return {
        colSpan: Math.max(1, parseInt(m[1], 10)),
        rowSpan: Math.max(1, parseInt(m[2], 10)),
      };
    }
  }
  return { colSpan: fallbackCol, rowSpan: fallbackRow };
}

export function formatSizeString(colSpan, rowSpan) {
  const c = Math.max(1, Number(colSpan) || 2);
  const r = Math.max(1, Number(rowSpan) || 1);
  return `${c}x${r}`;
}

export function resolveClockLayout(colSpan, rowSpan) {
  const c = Math.max(1, Number(colSpan) || 1);
  const r = Math.max(1, Number(rowSpan) || 1);
  if (c === 1 && r === 1) return "tiny";
  if (c === 1 && r >= 2) return "narrow-tall";
  if (r === 1 && c >= 3) return "wide";
  if (r >= 2) return "tall";
  return "compact";
}

export function resolveWeatherLayout(colSpan, rowSpan) {
  const c = Math.max(1, Number(colSpan) || 1);
  const r = Math.max(1, Number(rowSpan) || 1);
  if (c === 1 && r === 1) return "micro";
  if (c === 1 && r >= 2) return "narrow-tall";
  if (r === 1 && c >= 3) return "wide";
  if (r >= 2 && c >= 2) return "expanded";
  return "compact";
}

export function resolveMediaLayout(colSpan, rowSpan) {
  const c = Math.max(1, Number(colSpan) || 1);
  const r = Math.max(1, Number(rowSpan) || 1);
  if (c === 1 && r === 1) return "micro";
  if (c === 1 && r >= 2) return "narrow-tall";
  if (r === 1 && c >= 4) return "wide";
  if (r >= 2 && c >= 2) return "expanded";
  return "compact";
}

const CLOCK_VALID_STYLES = [
  "expressive",
  "minimal",
  "stacked",
  "editorial",
  "outline",
  "flip",
  "analog",
];

const CLOCK_VALID_FONTS = [
  "system",
  "geometric",
  "rounded",
  "editorial",
  "display",
  "mono",
  "classic",
];

function createSvgEl(doc, tag, attrs = {}, children = []) {
  const el =
    typeof doc.createElementNS === "function"
      ? doc.createElementNS("http://www.w3.org/2000/svg", tag)
      : doc.createElement(tag);
  for (const [key, val] of Object.entries(attrs)) {
    if (val === undefined || val === null) continue;
    el.setAttribute(key, String(val));
  }
  for (const child of children) {
    if (child !== null && child !== undefined) {
      el.appendChild(child);
    }
  }
  return el;
}

function createEl(doc, tag, props = {}, children = []) {
  const el = doc.createElement(tag);
  for (const [key, val] of Object.entries(props)) {
    if (val === undefined || val === null) continue;
    if (key === "className") {
      el.className = val;
    } else if (key === "textContent") {
      el.textContent = String(val);
    } else if (key === "hidden") {
      el.hidden = Boolean(val);
    } else if (key === "disabled") {
      el.disabled = Boolean(val);
    } else if (key === "value") {
      el.value = String(val);
    } else if (key === "dataset" && typeof val === "object") {
      for (const [dk, dv] of Object.entries(val)) {
        if (dv !== undefined && dv !== null) {
          el.dataset[dk] = String(dv);
        }
      }
    } else {
      el.setAttribute(key, String(val));
    }
  }
  for (const child of children) {
    if (child !== null && child !== undefined) {
      el.appendChild(typeof child === "string" ? doc.createTextNode(child) : child);
    }
  }
  return el;
}

function createSvg(doc, className, viewBox, shapes, extraAttrs = {}) {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  if (className) svg.setAttribute("class", className);
  svg.setAttribute("fill", extraAttrs.fill || "none");
  svg.setAttribute("stroke", extraAttrs.stroke || "currentColor");
  svg.setAttribute("stroke-width", extraAttrs.strokeWidth || "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  for (const shape of shapes) {
    const node = doc.createElementNS(SVG_NS, shape.tag);
    for (const [k, v] of Object.entries(shape)) {
      if (k !== "tag") node.setAttribute(k, String(v));
    }
    svg.appendChild(node);
  }
  return svg;
}

function normalizeSchemaEntries(schema) {
  if (!schema) return [];
  if (Array.isArray(schema)) {
    return schema
      .filter((f) => f && typeof f === "object" && f.key)
      .map((f) => ({
        key: String(f.key),
        type: String(f.type || "text").toLowerCase(),
        label: String(f.label || f.title || f.key),
        description: f.description ? String(f.description) : "",
        default: f.default,
        min: f.min,
        max: f.max,
        step: f.step,
        unit: f.unit ? String(f.unit) : "",
        placeholder: f.placeholder ? String(f.placeholder) : "",
        options: Array.isArray(f.options)
          ? f.options.map((opt) =>
              typeof opt === "object"
                ? { value: String(opt.value), label: String(opt.label ?? opt.value) }
                : { value: String(opt), label: String(opt) }
            )
          : [],
      }));
  }
  if (typeof schema === "object") {
    return Object.entries(schema).map(([key, f]) => {
      const spec = f && typeof f === "object" ? f : { default: f };
      return {
        key: String(key),
        type: String(spec.type || (typeof spec.default === "boolean" ? "boolean" : typeof spec.default === "number" ? "number" : "text")).toLowerCase(),
        label: String(spec.label || spec.title || key),
        description: spec.description ? String(spec.description) : "",
        default: spec.default,
        min: spec.min,
        max: spec.max,
        step: spec.step,
        unit: spec.unit ? String(spec.unit) : "",
        placeholder: spec.placeholder ? String(spec.placeholder) : "",
        options: Array.isArray(spec.options)
          ? spec.options.map((opt) =>
              typeof opt === "object"
                ? { value: String(opt.value), label: String(opt.label ?? opt.value) }
                : { value: String(opt), label: String(opt) }
            )
          : [],
      };
    });
  }
  return [];
}

function buildDefaultsFromSchema(schema) {
  const out = {};
  for (const field of normalizeSchemaEntries(schema)) {
    if (field.default !== undefined) {
      out[field.key] =
        field.default && typeof field.default === "object"
          ? JSON.parse(JSON.stringify(field.default))
          : field.default;
    } else if (field.type === "boolean" || field.type === "toggle") {
      out[field.key] = false;
    } else if (field.type === "number" || field.type === "integer" || field.type === "range") {
      out[field.key] = field.min !== undefined ? Number(field.min) : 0;
    } else if (field.type === "color") {
      out[field.key] = "#818cf8";
    } else if (field.type === "select" || field.type === "enum") {
      out[field.key] = field.options[0]?.value ?? "";
    } else if (field.type === "city-picker" || field.type === "location") {
      out[field.key] = null;
    } else {
      out[field.key] = "";
    }
  }
  return out;
}

function normalizeWidgetDefinition(raw) {
  if (!raw || typeof raw !== "object") return null;
  const manifest = raw.manifest && typeof raw.manifest === "object" ? raw.manifest : raw;
  const id = String(raw.id || manifest.id || "").trim();
  if (!id) return null;

  const supportedSizesRaw = Array.isArray(manifest.supportedSizes) && manifest.supportedSizes.length
    ? manifest.supportedSizes
    : [manifest.defaultSize || "2x2"];
  const supportedSizes = supportedSizesRaw
    .map((s) => String(s).trim())
    .filter((s) => /^\d+x\d+$/i.test(s));
  if (!supportedSizes.length) supportedSizes.push("2x2");

  const defaultSize = supportedSizes.includes(String(manifest.defaultSize || ""))
    ? String(manifest.defaultSize)
    : supportedSizes[0];

  const files = raw.files && typeof raw.files === "object" ? raw.files : {};
  const entryName = String(manifest.entry || "index.html");
  const html = String(
    raw.html ?? raw.entryHtml ?? files[entryName] ?? files["index.html"] ?? ""
  );

  return {
    id,
    name: String(manifest.name || raw.name || id),
    author: String(manifest.author || raw.author || "Community"),
    version: String(manifest.version || raw.version || "1.0.0"),
    description: String(manifest.description || raw.description || ""),
    defaultSize,
    supportedSizes,
    permissions: Array.isArray(manifest.permissions) ? manifest.permissions.map(String) : [],
    allowedDomains: Array.isArray(manifest.allowedDomains) ? manifest.allowedDomains.map(String) : [],
    settingsSchema: manifest.settingsSchema || raw.settingsSchema || [],
    builtin: Boolean(raw.builtin),
    html,
    files,
    entry: entryName,
  };
}

function normalizeInstance(raw, def) {
  const defaultSize = parseSizeString(def?.defaultSize || "2x1", 2, 1);
  const parsedSize = raw?.size ? parseSizeString(raw.size, defaultSize.colSpan, defaultSize.rowSpan) : defaultSize;
  const colSpan = Number(raw?.colSpan) || parsedSize.colSpan;
  const rowSpan = Number(raw?.rowSpan) || parsedSize.rowSpan;
  const defaults = buildDefaultsFromSchema(def?.settingsSchema);
  const settings = {
    ...defaults,
    ...(raw?.settings && typeof raw.settings === "object" ? raw.settings : {}),
  };
  return {
    id: String(raw?.id || `${def?.id || "widget"}-${Date.now()}`),
    widgetId: String(raw?.widgetId || def?.id || ""),
    colSpan,
    rowSpan,
    size: formatSizeString(colSpan, rowSpan),
    settings,
  };
}

function normalizeThemePayload(theme, doc) {
  const root = doc?.documentElement;
  const vars = {};
  const sourceVars =
    (theme && typeof theme === "object" && (theme.cssVars || theme.vars || theme.variables)) || null;
  if (sourceVars && typeof sourceVars === "object") {
    for (const [k, v] of Object.entries(sourceVars)) {
      if (k.startsWith("--") && typeof v === "string" && v) {
        vars[k] = v;
      }
    }
  }
  if (theme && typeof theme === "object") {
    for (const [k, v] of Object.entries(theme)) {
      if (k.startsWith("--") && typeof v === "string" && v) {
        vars[k] = v;
      }
    }
  }

  // Fill any missing Material You or blur tokens directly from root inline/computed styles
  if (root) {
    const style = root.style;
    if (style && style.length) {
      for (let i = 0; i < style.length; i++) {
        const prop = style.item(i);
        if (prop && (prop.startsWith("--md-sys-color-") || prop.startsWith("--mozaika-"))) {
          if (!vars[prop]) {
            const val = style.getPropertyValue(prop)?.trim();
            if (val) vars[prop] = val;
          }
        }
      }
    }
    try {
      const cs = doc.defaultView?.getComputedStyle(root);
      if (cs) {
        const essentialTokens = [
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
          "--md-sys-color-surface-dim",
          "--md-sys-color-surface-bright",
          "--md-sys-color-surface-container-lowest",
          "--md-sys-color-surface-container-low",
          "--md-sys-color-surface-container",
          "--md-sys-color-surface-container-high",
          "--md-sys-color-surface-container-highest",
          "--md-sys-color-on-surface",
          "--md-sys-color-on-surface-variant",
          "--md-sys-color-outline",
          "--md-sys-color-outline-variant",
          "--mozaika-primary-color",
          "--mozaika-blur-radius",
          "--mozaika-blur-saturate",
          "--mozaika-blur-surface-mix",
          "--mozaika-blur-floating-mix",
          "--mozaika-blur-pill-mix",
          "--mozaika-blur-recessed-mix",
          "--mozaika-blur-intensity-pct",
          "--mozaika-blur-floating-bg",
          "--mozaika-blur-recessed-bg",
        ];
        for (const prop of essentialTokens) {
          if (!vars[prop]) {
            const val = cs.getPropertyValue(prop)?.trim();
            if (val) vars[prop] = val;
          }
        }
      }
    } catch (_) {}
  }

  const isDark =
    theme?.isDark !== undefined
      ? Boolean(theme.isDark)
      : root?.getAttribute("mozaika-theme-dark") !== "false";
  const blurEnabled =
    theme?.blurEnabled !== undefined
      ? Boolean(theme.blurEnabled)
      : root?.getAttribute("mozaika-blur-ui") === "true";
  const blurIntensity = String(
    theme?.blurIntensity || root?.getAttribute("mozaika-blur-intensity") || "balanced"
  );
  const blurPct = Number(
    theme?.blurPct ?? root?.getAttribute("mozaika-blur-pct") ?? 60
  );

  return {
    isDark,
    blurEnabled,
    blurIntensity,
    blurPct,
    vars,
  };
}

// =============================================================================
// Weather WMO Helpers & SVG Icons
// =============================================================================

const WMO_DESCRIPTIONS = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Rime fog",
  51: "Light drizzle",
  53: "Drizzle",
  55: "Dense drizzle",
  56: "Freezing drizzle",
  57: "Freezing drizzle",
  61: "Light rain",
  63: "Rain",
  65: "Heavy rain",
  66: "Freezing rain",
  67: "Heavy freezing rain",
  71: "Light snow",
  73: "Snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Rain showers",
  81: "Showers",
  82: "Heavy showers",
  85: "Snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm & hail",
  99: "Severe storm",
};

function describeWmoCode(code) {
  const n = Number(code);
  if (Number.isFinite(n) && WMO_DESCRIPTIONS[n]) {
    return WMO_DESCRIPTIONS[n];
  }
  if (n >= 51 && n <= 67) return "Rain";
  if (n >= 71 && n <= 77) return "Snow";
  if (n >= 80 && n <= 82) return "Showers";
  if (n >= 95) return "Thunderstorm";
  return "Cloudy";
}

function createWeatherSvg(doc, code, isDay = true, className = "mozaika-weather-svg") {
  const n = Number(code);
  // Clear sky
  if (n === 0 || n === 1) {
    if (!isDay) {
      return createSvg(doc, `${className} is-moon`, "0 0 24 24", [
        { tag: "path", d: "M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" },
      ]);
    }
    return createSvg(doc, `${className} is-sun`, "0 0 24 24", [
      { tag: "circle", cx: 12, cy: 12, r: 4.5 },
      { tag: "line", x1: 12, y1: 2, x2: 12, y2: 4.2 },
      { tag: "line", x1: 12, y1: 19.8, x2: 12, y2: 22 },
      { tag: "line", x1: 4.93, y1: 4.93, x2: 6.49, y2: 6.49 },
      { tag: "line", x1: 17.51, y1: 17.51, x2: 19.07, y2: 19.07 },
      { tag: "line", x1: 2, y1: 12, x2: 4.2, y2: 12 },
      { tag: "line", x1: 19.8, y1: 12, x2: 22, y2: 12 },
      { tag: "line", x1: 4.93, y1: 19.07, x2: 6.49, y2: 17.51 },
      { tag: "line", x1: 17.51, y1: 6.49, x2: 19.07, y2: 4.93 },
    ]);
  }
  // Partly cloudy
  if (n === 2) {
    return createSvg(doc, `${className} is-partly`, "0 0 24 24", [
      { tag: "circle", cx: 8.5, cy: 8.5, r: 3.2 },
      { tag: "path", d: "M8.5 2.5v1.3M3.5 8.5H2.2M5 5l.9.9M12 5l-.9.9" },
      { tag: "path", d: "M17.5 19H9a4 4 0 0 1-.4-7.98A5 5 0 0 1 18.2 12a3.5 3.5 0 0 1-.7 7z" },
    ]);
  }
  // Thunderstorm
  if (n >= 95) {
    return createSvg(doc, `${className} is-storm`, "0 0 24 24", [
      { tag: "path", d: "M17.5 16H7a4 4 0 0 1-.3-7.99A5.5 5.5 0 0 1 17.3 9.2 3.5 3.5 0 0 1 17.5 16z" },
      { tag: "polyline", points: "13 15 10.5 19 13.5 19 11.5 22.5" },
    ]);
  }
  // Snow
  if ((n >= 71 && n <= 77) || n === 85 || n === 86) {
    return createSvg(doc, `${className} is-snow`, "0 0 24 24", [
      { tag: "path", d: "M17.5 16H7a4 4 0 0 1-.3-7.99A5.5 5.5 0 0 1 17.3 9.2 3.5 3.5 0 0 1 17.5 16z" },
      { tag: "line", x1: 9, y1: 19.5, x2: 9, y2: 19.51 },
      { tag: "line", x1: 12.5, y1: 21, x2: 12.5, y2: 21.01 },
      { tag: "line", x1: 16, y1: 19.5, x2: 16, y2: 19.51 },
    ]);
  }
  // Rain / drizzle / showers
  if ((n >= 51 && n <= 67) || (n >= 80 && n <= 82)) {
    return createSvg(doc, `${className} is-rain`, "0 0 24 24", [
      { tag: "path", d: "M17.5 15.5H7a4 4 0 0 1-.3-7.99A5.5 5.5 0 0 1 17.3 8.7 3.5 3.5 0 0 1 17.5 15.5z" },
      { tag: "line", x1: 8.5, y1: 18.2, x2: 7.5, y2: 21.2 },
      { tag: "line", x1: 12.5, y1: 18.2, x2: 11.5, y2: 21.2 },
      { tag: "line", x1: 16.5, y1: 18.2, x2: 15.5, y2: 21.2 },
    ]);
  }
  // Fog
  if (n === 45 || n === 48) {
    return createSvg(doc, `${className} is-fog`, "0 0 24 24", [
      { tag: "path", d: "M17.5 13H7a3.8 3.8 0 0 1-.3-7.58A5.2 5.2 0 0 1 17 6.8 3.3 3.3 0 0 1 17.5 13z" },
      { tag: "line", x1: 5, y1: 16.5, x2: 19, y2: 16.5 },
      { tag: "line", x1: 7, y1: 20, x2: 17, y2: 20 },
    ]);
  }
  // Overcast cloud
  return createSvg(doc, `${className} is-cloud`, "0 0 24 24", [
    { tag: "path", d: "M17.5 18H7a4.2 4.2 0 0 1-.3-8.38A5.6 5.6 0 0 1 17.3 10.7 3.6 3.6 0 0 1 17.5 18z" },
  ]);
}

function extractWeatherLocation(settings) {
  if (!settings || typeof settings !== "object") return null;
  const loc = settings.location && typeof settings.location === "object" ? settings.location : null;
  const lat = Number(loc?.latitude ?? loc?.lat ?? settings.lat ?? settings.latitude);
  const lon = Number(loc?.longitude ?? loc?.lon ?? settings.lon ?? settings.longitude);
  const name = String(loc?.name || loc?.city || settings.cityName || settings.name || "").trim();
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return {
    name: name || `${lat.toFixed(2)}, ${lon.toFixed(2)}`,
    admin1: String(loc?.admin1 || ""),
    country: String(loc?.country || ""),
    lat,
    lon,
  };
}

function normalizeCityResult(raw) {
  if (!raw || typeof raw !== "object") return null;
  const lat = Number(raw.latitude ?? raw.lat);
  const lon = Number(raw.longitude ?? raw.lon);
  const name = String(raw.name || raw.city || "").trim();
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return {
    name,
    admin1: String(raw.admin1 || raw.region || ""),
    country: String(raw.country || raw.country_code || ""),
    lat,
    lon,
    latitude: lat,
    longitude: lon,
  };
}

function normalizeForecastPayload(raw, unit) {
  if (!raw || typeof raw !== "object") return null;
  const c = raw.current || raw.current_weather || {};
  const tempVal = Number(c.temp ?? c.temperature ?? c.temperature_2m);
  const weatherCode = Number(c.weatherCode ?? c.weather_code ?? c.weathercode ?? 0);
  const isDay = c.isDay !== undefined ? Boolean(c.isDay) : c.is_day !== undefined ? Boolean(c.is_day) : true;
  const condition = String(c.condition || describeWmoCode(weatherCode));

  let daily = [];
  if (Array.isArray(raw.daily)) {
    daily = raw.daily.map((d) => ({
      date: String(d.date || d.time || ""),
      maxTemp: Number(d.maxTemp ?? d.tempMax ?? d.temperature_2m_max ?? d.high),
      minTemp: Number(d.minTemp ?? d.tempMin ?? d.temperature_2m_min ?? d.low),
      weatherCode: Number(d.weatherCode ?? d.weather_code ?? weatherCode),
    }));
  } else if (raw.daily && Array.isArray(raw.daily.time)) {
    const times = raw.daily.time;
    const maxs = raw.daily.temperature_2m_max || [];
    const mins = raw.daily.temperature_2m_min || [];
    const codes = raw.daily.weather_code || raw.daily.weathercode || [];
    daily = times.map((t, idx) => ({
      date: String(t),
      maxTemp: Number(maxs[idx]),
      minTemp: Number(mins[idx]),
      weatherCode: Number(codes[idx] ?? weatherCode),
    }));
  }

  let hourly = [];
  if (Array.isArray(raw.hourly)) {
    hourly = raw.hourly.map((h) => ({
      time: String(h.time || ""),
      temp: Number(h.temp ?? h.temperature ?? h.temperature_2m),
      weatherCode: Number(h.weatherCode ?? h.weather_code ?? weatherCode),
    }));
  } else if (raw.hourly && Array.isArray(raw.hourly.time)) {
    const times = raw.hourly.time;
    const temps = raw.hourly.temperature_2m || [];
    const codes = raw.hourly.weather_code || raw.hourly.weathercode || [];
    const nowIso = new Date().toISOString().slice(0, 13);
    let startIdx = times.findIndex((t) => String(t) >= nowIso);
    if (startIdx < 0) startIdx = 0;
    hourly = times.slice(startIdx, startIdx + 8).map((t, offset) => {
      const i = startIdx + offset;
      return {
        time: String(t),
        temp: Number(temps[i]),
        weatherCode: Number(codes[i] ?? weatherCode),
      };
    });
  }

  const high = Number.isFinite(Number(c.high)) ? Number(c.high) : daily[0]?.maxTemp;
  const low = Number.isFinite(Number(c.low)) ? Number(c.low) : daily[0]?.minTemp;

  return {
    unit: unit === "f" ? "f" : "c",
    current: {
      temp: Number.isFinite(tempVal) ? Math.round(tempVal) : null,
      apparentTemp: Number.isFinite(Number(c.apparentTemp ?? c.apparent_temperature))
        ? Math.round(Number(c.apparentTemp ?? c.apparent_temperature))
        : null,
      humidity: Number.isFinite(Number(c.humidity ?? c.relative_humidity_2m))
        ? Math.round(Number(c.humidity ?? c.relative_humidity_2m))
        : null,
      windSpeed: Number.isFinite(Number(c.windSpeed ?? c.wind_speed_10m ?? c.windspeed))
        ? Math.round(Number(c.windSpeed ?? c.wind_speed_10m ?? c.windspeed))
        : null,
      weatherCode,
      isDay,
      condition,
      high: Number.isFinite(high) ? Math.round(high) : null,
      low: Number.isFinite(low) ? Math.round(low) : null,
    },
    daily,
    hourly,
  };
}

// =============================================================================
// Sandboxed Community Widget HTML & SDK v1 Assembler
// =============================================================================

function escapeScriptJson(value) {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function resolvePackageRelativePath(baseFiles, rawRef) {
  if (!baseFiles || typeof rawRef !== "string") return null;
  const clean = rawRef.split("?")[0].split("#")[0].replace(/^\.\//, "").replace(/^\/+/, "");
  if (!clean || clean.includes("..")) return null;
  return Object.prototype.hasOwnProperty.call(baseFiles, clean) ? clean : null;
}

function buildSdkBootstrapScript(token, initialTheme, initialConfig) {
  return `(function(){
  "use strict";
  var TOKEN = ${escapeScriptJson(token)};
  var state = {
    theme: ${escapeScriptJson(initialTheme)},
    config: ${escapeScriptJson(initialConfig)}
  };
  var themeListeners = new Set();
  var configListeners = new Set();
  var pendingFetches = new Map();
  var fetchSeq = 0;

  function cloneVal(v) {
    try { return JSON.parse(JSON.stringify(v)); } catch (_) { return v; }
  }

  function applyTheme(t) {
    if (!t || typeof t !== "object") return;
    state.theme = t;
    var root = document.documentElement;
    if (root) {
      root.setAttribute("data-mozaika-dark", t.isDark ? "true" : "false");
      root.setAttribute("data-mozaika-blur", t.blurEnabled ? "true" : "false");
      if (t.blurIntensity) root.setAttribute("data-mozaika-blur-intensity", String(t.blurIntensity));
      root.style.colorScheme = t.isDark ? "dark" : "light";
      var vars = t.vars || {};
      var keys = Object.keys(vars);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (k.indexOf("--") === 0 && typeof vars[k] === "string") {
          root.style.setProperty(k, vars[k]);
        }
      }
    }
  }

  applyTheme(state.theme);

  window.addEventListener("message", function(ev) {
    if (ev.source !== window.parent) return;
    var msg = ev.data;
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "mozaika:theme") {
      applyTheme(msg.theme);
      themeListeners.forEach(function(fn) {
        try { fn(cloneVal(state.theme)); } catch (_) {}
      });
    } else if (msg.type === "mozaika:config") {
      state.config = msg.config || state.config;
      configListeners.forEach(function(fn) {
        try { fn(cloneVal(state.config)); } catch (_) {}
      });
    } else if (msg.type === "mozaika:fetchResult") {
      var pending = pendingFetches.get(msg.requestId);
      if (pending) {
        pendingFetches.delete(msg.requestId);
        clearTimeout(pending.timer);
        if (msg.error) {
          pending.reject(new Error(String(msg.error)));
        } else {
          pending.resolve(msg.result);
        }
      }
    }
  });

  window.MozaikaWidget = Object.freeze({
    getTheme: function() { return cloneVal(state.theme); },
    getConfig: function() { return cloneVal(state.config); },
    onThemeChange: function(cb) {
      if (typeof cb !== "function") return function() {};
      themeListeners.add(cb);
      return function() { themeListeners.delete(cb); };
    },
    onConfigChange: function(cb) {
      if (typeof cb !== "function") return function() {};
      configListeners.add(cb);
      return function() { configListeners.delete(cb); };
    },
    updateSettings: function(partial) {
      if (!partial || typeof partial !== "object") return;
      window.parent.postMessage({ type: "mozaika:updateSettings", token: TOKEN, settings: cloneVal(partial) }, "*");
    },
    requestFetch: function(url, options) {
      return new Promise(function(resolve, reject) {
        var requestId = "mf-" + (++fetchSeq) + "-" + Date.now();
        var timer = setTimeout(function() {
          if (pendingFetches.has(requestId)) {
            pendingFetches.delete(requestId);
            reject(new Error("Widget fetch timed out"));
          }
        }, ${WIDGET_FETCH_TIMEOUT_MS});
        pendingFetches.set(requestId, { resolve: resolve, reject: reject, timer: timer });
        var opts = options && typeof options === "object" ? options : {};
        window.parent.postMessage({
          type: "mozaika:fetch",
          token: TOKEN,
          requestId: requestId,
          url: String(url || ""),
          method: String(opts.method || "GET"),
          headers: opts.headers && typeof opts.headers === "object" ? cloneVal(opts.headers) : {}
        }, "*");
      });
    },
    openUrl: function(url) {
      window.parent.postMessage({ type: "mozaika:openUrl", token: TOKEN, url: String(url || "") }, "*");
    }
  });

  function notifyReady() {
    try {
      window.parent.postMessage({ type: "mozaika:ready", token: TOKEN }, "*");
    } catch (_) {}
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", notifyReady, { once: true });
  } else {
    notifyReady();
  }
  window.addEventListener("error", function(ev) {
    try {
      window.parent.postMessage({ type: "mozaika:error", token: TOKEN, message: String(ev.message || "Widget runtime error") }, "*");
    } catch (_) {}
  });
})();`;
}

function isExecutableScriptType(typeAttr) {
  if (!typeAttr) return true;
  const mime = String(typeAttr).split(";")[0].trim().toLowerCase();
  return (
    mime === "" ||
    mime === "module" ||
    mime === "text/javascript" ||
    mime === "application/javascript" ||
    mime === "application/ecmascript" ||
    mime === "text/ecmascript"
  );
}

function uint8ToBase64(bytes) {
  const chunkSize = 0x4000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, slice);
  }
  return btoa(binary);
}

function stringToUtf8Base64(text) {
  const str = String(text || "");
  if (typeof TextEncoder !== "undefined") {
    return uint8ToBase64(new TextEncoder().encode(str));
  }
  return btoa(unescape(encodeURIComponent(str)));
}

function makeDataScriptTag(parsedDoc, code, originalAttrs = null) {
  const s = parsedDoc.createElement("script");
  if (originalAttrs) {
    for (const attr of Array.from(originalAttrs)) {
      const name = attr.name.toLowerCase();
      if (name === "src" || name === "integrity" || name === "nonce") continue;
      s.setAttribute(attr.name, attr.value);
    }
  }
  s.setAttribute("src", `data:text/javascript;charset=utf-8;base64,${stringToUtf8Base64(code)}`);
  return s;
}

function assembleSandboxedWidgetHtml(doc, def, token, initialTheme, initialConfig) {
  const rawHtml = String(def?.html || "<!DOCTYPE html><html><head></head><body></body></html>");
  const parser = new doc.defaultView.DOMParser();
  const parsed = parser.parseFromString(rawHtml, "text/html");

  if (!parsed.head) {
    const head = parsed.createElement("head");
    parsed.documentElement.insertBefore(head, parsed.body || null);
  }
  if (!parsed.body) {
    const body = parsed.createElement("body");
    parsed.documentElement.appendChild(body);
  }

  // Inline packaged CSS files and block unapproved external stylesheets
  const files = def?.files && typeof def.files === "object" ? def.files : null;
  for (const link of Array.from(parsed.querySelectorAll('link[rel="stylesheet"][href]'))) {
    const key = files ? resolvePackageRelativePath(files, link.getAttribute("href")) : null;
    if (key && typeof files[key] === "string") {
      const styleEl = parsed.createElement("style");
      styleEl.textContent = files[key];
      link.replaceWith(styleEl);
    } else {
      link.remove();
    }
  }

  // Convert executable <script> tags (local src or inline) into data: URLs so
  // strict parent CSP (`script-src resource: chrome: blob: data:` without
  // 'unsafe-inline') still permits sandboxed widget execution cleanly.
  for (const scr of Array.from(parsed.querySelectorAll("script"))) {
    const srcAttr = scr.getAttribute("src");
    if (srcAttr !== null) {
      const key = files ? resolvePackageRelativePath(files, srcAttr) : null;
      if (key && typeof files[key] === "string") {
        scr.replaceWith(makeDataScriptTag(parsed, files[key], scr.attributes));
      } else {
        scr.remove();
      }
      continue;
    }
    if (isExecutableScriptType(scr.getAttribute("type"))) {
      scr.replaceWith(makeDataScriptTag(parsed, scr.textContent || "", scr.attributes));
    }
  }

  const baseStyle = parsed.createElement("style");
  baseStyle.textContent =
    "*,*::before,*::after{box-sizing:border-box;}html,body{margin:0;padding:0;width:100%;height:100%;background:transparent;overflow:hidden;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:var(--md-sys-color-on-surface,#e4e1e9);}";

  const sdkScript = makeDataScriptTag(
    parsed,
    buildSdkBootstrapScript(token, initialTheme, initialConfig)
  );

  parsed.head.insertBefore(sdkScript, parsed.head.firstChild);
  parsed.head.insertBefore(baseStyle, parsed.head.firstChild);

  return `<!DOCTYPE html>\n${parsed.documentElement.outerHTML}`;
}

function arrayBufferToBase64(buffer) {
  return uint8ToBase64(new Uint8Array(buffer));
}

// =============================================================================
// WidgetManager
// =============================================================================

export function WidgetManager(bridgeOrOptions, maybeCallbacks = {}) {
  if (!new.target) {
    return new WidgetManager(bridgeOrOptions, maybeCallbacks);
  }

  const isOptionsObj =
    bridgeOrOptions &&
    typeof bridgeOrOptions === "object" &&
    typeof bridgeOrOptions.request !== "function" &&
    ("bridge" in bridgeOrOptions || "onUpdateWidgetSettings" in bridgeOrOptions);

  const opts = isOptionsObj ? bridgeOrOptions : maybeCallbacks || {};
  this.bridge = isOptionsObj ? bridgeOrOptions.bridge : bridgeOrOptions;
  this.callbacks = {
    onUpdateWidgetSettings: opts.onUpdateWidgetSettings || null,
    onResizeWidget: opts.onResizeWidget || null,
    onRemoveWidget: opts.onRemoveWidget || null,
    onOpenSettingsModal: opts.onOpenSettingsModal || null,
    onOpenUrl: opts.onOpenUrl || null,
    onWidgetsChanged: opts.onWidgetsChanged || null,
  };
  this._searchContext = opts.searchContext || null;

  this._settingsBackdropEl = opts.settingsBackdropEl || null;
  this._settingsModalEl = opts.settingsModalEl || null;
  this._ownsSettingsModal = false;

  this._installedWidgets = new Map();
  this._mounted = new Map(); // instanceId -> mounted record
  this._weatherCache = new Map(); // "lat,lon,unit" -> { fetchedAt, data }
  this._mediaState = null;
  this._theme = normalizeThemePayload(opts.theme || null, typeof document !== "undefined" ? document : null);
  this._modalInstance = null;
  this._destroyed = false;

  this._boundOnWindowMessage = this._onWindowMessage.bind(this);
  this._boundOnModalKeyDown = this._onModalKeyDown.bind(this);

  if (typeof window !== "undefined") {
    window.addEventListener("message", this._boundOnWindowMessage);
  }

  this._unsubBridge = null;
  if (typeof this.bridge?.subscribe === "function") {
    this._unsubBridge = this.bridge.subscribe((evOrType, maybeData) => {
      const type = typeof evOrType === "string" ? evOrType : evOrType?.type;
      const data = typeof evOrType === "string" ? maybeData : evOrType?.data;
      if (type === "ThemeUpdated" && data) {
        this.setTheme(data);
      } else if (type === "WidgetsUpdated" && Array.isArray(data?.widgets || data)) {
        this.setInstalledWidgets(data?.widgets || data);
      } else if (type === "MediaStateUpdated" && data) {
        this._mediaState = data;
        for (const entry of this._mounted.values()) {
          if (entry.kind === "media" && typeof entry.onMediaState === "function") {
            try {
              entry.onMediaState(data);
            } catch (_) {}
          }
        }
      }
    });
  }
}

WidgetManager.prototype.setInstalledWidgets = function (widgetsList) {
  this._installedWidgets.clear();
  if (Array.isArray(widgetsList)) {
    for (const raw of widgetsList) {
      const def = normalizeWidgetDefinition(raw);
      if (def && !def.builtin) {
        this._installedWidgets.set(def.id, def);
      }
    }
  }
  if (typeof this.callbacks.onWidgetsChanged === "function") {
    try {
      this.callbacks.onWidgetsChanged(this.getAvailableWidgets());
    } catch (_) {}
  }
};

WidgetManager.prototype.getAvailableWidgets = function () {
  return [...BUILTIN_WIDGETS, ...Array.from(this._installedWidgets.values())];
};

WidgetManager.prototype.getWidgetDefinition = function (widgetId) {
  const builtin = BUILTIN_WIDGETS.find((w) => w.id === widgetId);
  if (builtin) return builtin;
  return this._installedWidgets.get(widgetId) || null;
};

WidgetManager.prototype.getDefaultSettings = function (widgetId) {
  const def = this.getWidgetDefinition(widgetId);
  return buildDefaultsFromSchema(def?.settingsSchema);
};

WidgetManager.prototype.setTheme = function (themePayload) {
  const doc = typeof document !== "undefined" ? document : null;
  this._theme = normalizeThemePayload(themePayload, doc);
  for (const entry of this._mounted.values()) {
    if (entry.kind === "sandbox" && entry.iframe?.contentWindow) {
      try {
        entry.iframe.contentWindow.postMessage(
          { type: "mozaika:theme", theme: this._theme },
          "*"
        );
      } catch (_) {}
    }
  }
};

WidgetManager.prototype.syncTheme = function (themePayload) {
  this.setTheme(themePayload);
};

WidgetManager.prototype._resolveMountHost = function (containerEl) {
  const doc = containerEl.ownerDocument || document;
  const card = containerEl.closest?.(".mozaika-home-widget") || containerEl;
  let bodyHost = containerEl;
  if (containerEl.classList?.contains("mozaika-home-widget")) {
    const existingBody = containerEl.querySelector(".mozaika-home-widget-body");
    if (existingBody) {
      bodyHost = existingBody;
    } else {
      let inner = containerEl.querySelector(":scope > .mozaika-widget-inner");
      if (!inner) {
        inner = createEl(doc, "div", { className: "mozaika-widget-inner" });
        containerEl.appendChild(inner);
      }
      bodyHost = inner;
    }
  }
  return { doc, card, bodyHost };
};

WidgetManager.prototype.mountWidget = function (containerEl, rawInstance, options = {}) {
  if (this._destroyed || !containerEl || !rawInstance) return null;
  if (options.theme) {
    this._theme = normalizeThemePayload(options.theme, containerEl.ownerDocument);
  }

  const def = this.getWidgetDefinition(rawInstance.widgetId);
  const instance = normalizeInstance(rawInstance, def);

  // Clean up previous mount on same instanceId
  if (this._mounted.has(instance.id)) {
    this.unmountWidget(instance.id);
  }

  const { doc, card, bodyHost } = this._resolveMountHost(containerEl);
  card.classList?.remove(
    "mozaika-widget-clock",
    "mozaika-widget-weather",
    "mozaika-widget-media",
    "mozaika-widget-note",
    "mozaika-widget-tasks",
    "mozaika-widget-search",
    "mozaika-widget-community"
  );
  if (card.dataset) {
    delete card.dataset.noContainer;
    delete card.dataset.searchOpen;
    delete card.dataset.showDate;
    delete card.dataset.clockStyle;
    delete card.dataset.clockFont;
    delete card.dataset.clockLayout;
    delete card.dataset.weatherLayout;
    delete card.dataset.mediaLayout;
    delete card.dataset.mediaState;
    delete card.dataset.noteFontSize;
    delete card.dataset.noteTone;
    delete card.dataset.tasksTone;
    delete card.dataset.hideCompleted;
    card.dataset.size = instance.size;
    card.dataset.colspan = String(instance.colSpan);
    card.dataset.rowspan = String(instance.rowSpan);
  }
  card.style?.removeProperty?.("--mozaika-clock-scale");
  card.style?.removeProperty?.("--mozaika-clock-cqi");
  card.style?.removeProperty?.("--mozaika-clock-h-fit");

  if (instance.widgetId === "builtin:clock") {
    card.classList?.add("mozaika-widget-clock");
    return this._mountClockWidget(doc, card, bodyHost, instance, options);
  }
  if (instance.widgetId === "builtin:weather") {
    card.classList?.add("mozaika-widget-weather");
    return this._mountWeatherWidget(doc, card, bodyHost, instance, options);
  }
  if (instance.widgetId === "builtin:media") {
    card.classList?.add("mozaika-widget-media");
    return this._mountMediaWidget(doc, card, bodyHost, instance, options);
  }
  if (instance.widgetId === "builtin:note") {
    card.classList?.add("mozaika-widget-note");
    return this._mountNoteWidget(doc, card, bodyHost, instance, options);
  }
  if (instance.widgetId === "builtin:tasks") {
    card.classList?.add("mozaika-widget-tasks");
    return this._mountTasksWidget(doc, card, bodyHost, instance, options);
  }
  if (instance.widgetId === "builtin:search") {
    card.classList?.add("mozaika-widget-search");
    return this._mountSearchWidget(doc, card, bodyHost, instance, options);
  }
  card.classList?.add("mozaika-widget-community");
  return this._mountCommunityWidget(doc, card, bodyHost, def, instance);
};

WidgetManager.prototype.renderWidget = function (containerEl, rawInstance, options = {}) {
  return this.mountWidget(containerEl, rawInstance, options);
};

WidgetManager.prototype.updateWidget = function (instanceOrId, maybeNextInstance) {
  const nextRaw =
    typeof instanceOrId === "string"
      ? { ...(maybeNextInstance || {}), id: instanceOrId }
      : instanceOrId;
  if (!nextRaw || !nextRaw.id) return;

  const entry = this._mounted.get(nextRaw.id);
  if (!entry) return;

  const def = this.getWidgetDefinition(nextRaw.widgetId || entry.instance.widgetId);
  const nextInstance = normalizeInstance(
    { ...entry.instance, ...nextRaw },
    def
  );

  // Fast-path sandbox config push without reloading iframe unless widgetId changed
  if (entry.kind === "sandbox" && nextInstance.widgetId === entry.instance.widgetId && entry.iframe?.contentWindow) {
    entry.instance = nextInstance;
    if (entry.containerEl?.dataset) {
      entry.containerEl.dataset.size = nextInstance.size;
      entry.containerEl.dataset.colspan = String(nextInstance.colSpan);
      entry.containerEl.dataset.rowspan = String(nextInstance.rowSpan);
    }
    try {
      entry.iframe.contentWindow.postMessage(
        {
          type: "mozaika:config",
          config: {
            instanceId: nextInstance.id,
            widgetId: nextInstance.widgetId,
            size: { colSpan: nextInstance.colSpan, rowSpan: nextInstance.rowSpan },
            settings: nextInstance.settings,
          },
        },
        "*"
      );
    } catch (_) {}
    if (this._modalInstance?.id === nextInstance.id) {
      this._modalInstance = nextInstance;
    }
    return;
  }

  // Re-render built-in widget cleanly in place
  const containerEl = entry.containerEl;
  this.mountWidget(containerEl, nextInstance);
  if (this._modalInstance?.id === nextInstance.id) {
    this._modalInstance = nextInstance;
  }
};

WidgetManager.prototype.unmountWidget = function (instanceId) {
  const entry = this._mounted.get(instanceId);
  if (!entry) return;
  this._mounted.delete(instanceId);

  if (typeof entry.cleanup === "function") {
    try {
      entry.cleanup();
    } catch (_) {}
  }
  if (entry.blobUrl) {
    try {
      URL.revokeObjectURL(entry.blobUrl);
    } catch (_) {}
  }
  if (entry.bodyHost) {
    entry.bodyHost.replaceChildren();
  }
};

WidgetManager.prototype.flushPendingSaves = function () {
  for (const entry of this._mounted.values()) {
    try {
      entry?.flush?.();
    } catch (_) {}
  }
};

WidgetManager.prototype.unmountAll = function () {
  this.flushPendingSaves();
  for (const id of Array.from(this._mounted.keys())) {
    this.unmountWidget(id);
  }
};

// =============================================================================
// Built-in Widget 1: Digital Clock ("builtin:clock")
// =============================================================================

WidgetManager.prototype._mountClockWidget = function (doc, card, bodyHost, instance) {
  const win = doc.defaultView || window;
  const s = instance.settings || {};
  const format24h = Boolean(s.format24h);
  const showSeconds = Boolean(s.showSeconds);
  const showDate = s.showDate !== false;
  const noContainer = Boolean(s.transparentBackground);
  const clockScale = Math.max(60, Math.min(220, Math.round(Number(s.clockScale ?? 100) || 100)));
  const clockStyle = CLOCK_VALID_STYLES.includes(s.clockStyle)
    ? s.clockStyle
    : "expressive";
  const clockFont = CLOCK_VALID_FONTS.includes(s.clockFont)
    ? s.clockFont
    : "system";
  const colSpan = Math.max(1, Number(instance.colSpan) || 2);
  const rowSpan = Math.max(1, Number(instance.rowSpan) || 1);
  const size = instance.size;
  const clockLayout = resolveClockLayout(colSpan, rowSpan);

  const root = createEl(doc, "div", {
    className: "mozaika-widget-clock-root",
    dataset: {
      size,
      colspan: String(colSpan),
      rowspan: String(rowSpan),
      clockLayout,
      clockStyle,
      clockFont,
      showDate: showDate ? "true" : "false",
      noContainer: noContainer ? "true" : "false",
    },
  });
  let clockCharCqi =
    showSeconds && !format24h ? 17.5 : showSeconds ? 21 : !format24h ? 22.5 : 27;
  if (clockStyle === "stacked") {
    clockCharCqi = !format24h || showSeconds ? 26 : 32;
  } else if (clockStyle === "flip") {
    clockCharCqi = Math.round(clockCharCqi * 0.82 * 10) / 10;
  } else if (clockFont === "mono" || clockFont === "display") {
    clockCharCqi = Math.round(clockCharCqi * 0.92 * 10) / 10;
  }
  let clockHFit =
    !showDate || noContainer
      ? 62
      : clockLayout === "wide"
        ? 50
        : clockLayout === "tall"
          ? 44
          : 38;
  if (clockStyle === "stacked") {
    clockHFit =
      !showDate || noContainer
        ? 40
        : clockLayout === "tall"
          ? 34
          : 28;
  } else if (clockStyle === "flip") {
    clockHFit = Math.round(clockHFit * 0.86);
  }

  root.style?.setProperty?.("--mozaika-clock-scale", String(clockScale / 100));
  root.style?.setProperty?.("--mozaika-clock-cqi", String(clockCharCqi));
  root.style?.setProperty?.("--mozaika-clock-h-fit", `${clockHFit}cqh`);
  if (card) {
    card.dataset.size = size;
    card.dataset.colspan = String(colSpan);
    card.dataset.rowspan = String(rowSpan);
    card.dataset.clockLayout = clockLayout;
    card.dataset.clockStyle = clockStyle;
    card.dataset.clockFont = clockFont;
    card.dataset.showDate = showDate ? "true" : "false";
    card.dataset.noContainer = noContainer ? "true" : "false";
    card.style?.setProperty?.("--mozaika-clock-scale", String(clockScale / 100));
    card.style?.setProperty?.("--mozaika-clock-cqi", String(clockCharCqi));
    card.style?.setProperty?.("--mozaika-clock-h-fit", `${clockHFit}cqh`);
  }

  let hoursEl = null;
  let colonEl = null;
  let minutesEl = null;
  let secondsEl = null;
  let ampmEl = null;
  let analogHourHand = null;
  let analogMinuteHand = null;
  let analogSecondHand = null;
  let mainEl = null;

  if (clockStyle === "analog") {
    const svgChildren = [
      createSvgEl(doc, "circle", {
        class: "mozaika-clock-dial-bg",
        cx: "60",
        cy: "60",
        r: "54",
      }),
      createSvgEl(doc, "circle", {
        class: "mozaika-clock-dial-ring",
        cx: "60",
        cy: "60",
        r: "54",
      }),
    ];
    for (let i = 0; i < 12; i++) {
      const isCardinal = i % 3 === 0;
      const angle = i * 30;
      svgChildren.push(
        createSvgEl(doc, "line", {
          class: isCardinal
            ? "mozaika-clock-dial-tick mozaika-clock-dial-tick-major"
            : "mozaika-clock-dial-tick",
          x1: "60",
          y1: isCardinal ? "11" : "13",
          x2: "60",
          y2: isCardinal ? "19" : "17",
          transform: `rotate(${angle} 60 60)`,
        })
      );
    }
    const cardinalLabels = [
      { label: "12", x: "60", y: "28" },
      { label: "3", x: "94", y: "63.5" },
      { label: "6", x: "60", y: "98" },
      { label: "9", x: "26", y: "63.5" },
    ];
    for (const item of cardinalLabels) {
      const t = createSvgEl(doc, "text", {
        class: "mozaika-clock-dial-numeral",
        x: item.x,
        y: item.y,
        "text-anchor": "middle",
      });
      t.textContent = item.label;
      svgChildren.push(t);
    }

    analogHourHand = createSvgEl(doc, "line", {
      class: "mozaika-clock-hand mozaika-clock-hand-hour",
      x1: "60",
      y1: "64",
      x2: "60",
      y2: "34",
      "stroke-linecap": "round",
    });
    analogMinuteHand = createSvgEl(doc, "line", {
      class: "mozaika-clock-hand mozaika-clock-hand-minute",
      x1: "60",
      y1: "65",
      x2: "60",
      y2: "22",
      "stroke-linecap": "round",
    });
    svgChildren.push(analogHourHand, analogMinuteHand);

    if (showSeconds) {
      analogSecondHand = createSvgEl(doc, "line", {
        class: "mozaika-clock-hand mozaika-clock-hand-second",
        x1: "60",
        y1: "71",
        x2: "60",
        y2: "18",
        "stroke-linecap": "round",
      });
      svgChildren.push(analogSecondHand);
    }

    svgChildren.push(
      createSvgEl(doc, "circle", {
        class: "mozaika-clock-dial-hub",
        cx: "60",
        cy: "60",
        r: "3.4",
      })
    );

    const dialSvg = createSvgEl(
      doc,
      "svg",
      {
        class: "mozaika-clock-analog-svg",
        viewBox: "0 0 120 120",
        role: "img",
        "aria-label": "Analog clock",
      },
      svgChildren
    );
    const dialWrap = createEl(doc, "div", { className: "mozaika-clock-analog" }, [dialSvg]);
    mainEl = createEl(doc, "div", { className: "mozaika-clock-main mozaika-clock-main-analog" }, [
      dialWrap,
    ]);
  } else {
    hoursEl = createEl(doc, "span", { className: "mozaika-clock-hours" });
    colonEl = createEl(doc, "span", { className: "mozaika-clock-colon", textContent: ":" });
    minutesEl = createEl(doc, "span", { className: "mozaika-clock-minutes" });
    secondsEl = showSeconds
      ? createEl(doc, "span", { className: "mozaika-clock-seconds" })
      : null;
    ampmEl = !format24h
      ? createEl(doc, "span", { className: "mozaika-clock-ampm" })
      : null;

    const timeEl = createEl(
      doc,
      "div",
      { className: "mozaika-clock-time" },
      [hoursEl, colonEl, minutesEl, secondsEl, ampmEl]
    );
    mainEl = createEl(doc, "div", { className: "mozaika-clock-main" }, [timeEl]);
  }

  const dateEl = showDate ? createEl(doc, "span", { className: "mozaika-clock-date" }) : null;
  const dayBadgeEl =
    showDate && colSpan >= 2 && (clockLayout === "wide" || clockLayout === "tall")
      ? createEl(doc, "span", { className: "mozaika-clock-day-badge" })
      : null;

  const metaEl = showDate
    ? createEl(doc, "div", { className: "mozaika-clock-meta" }, [dateEl, dayBadgeEl])
    : null;

  root.appendChild(mainEl);
  if (metaEl) root.appendChild(metaEl);

  bodyHost.replaceChildren(root);

  let timerId = null;
  let disposed = false;

  const renderNow = () => {
    if (disposed) return;
    const now = new Date();
    const rawHours = now.getHours();
    const rawMinutes = now.getMinutes();
    const rawSeconds = now.getSeconds();
    const mins = String(rawMinutes).padStart(2, "0");
    const secs = String(rawSeconds).padStart(2, "0");

    if (clockStyle === "analog") {
      const hourAngle = ((rawHours % 12) + rawMinutes / 60) * 30;
      const minAngle = (rawMinutes + rawSeconds / 60) * 6;
      const secAngle = rawSeconds * 6;
      analogHourHand?.setAttribute("transform", `rotate(${hourAngle.toFixed(2)} 60 60)`);
      analogMinuteHand?.setAttribute("transform", `rotate(${minAngle.toFixed(2)} 60 60)`);
      analogSecondHand?.setAttribute("transform", `rotate(${secAngle.toFixed(2)} 60 60)`);
    } else {
      let displayHours;
      let period = "";
      if (format24h) {
        displayHours = String(rawHours).padStart(2, "0");
      } else {
        period = rawHours >= 12 ? "PM" : "AM";
        const h12 = rawHours % 12 || 12;
        displayHours =
          clockStyle === "stacked" || clockStyle === "flip" || rowSpan >= 2
            ? String(h12).padStart(2, "0")
            : String(h12);
      }

      hoursEl.textContent = displayHours;
      minutesEl.textContent = mins;
      if (secondsEl) secondsEl.textContent = clockStyle === "stacked" ? secs : `:${secs}`;
      if (ampmEl) ampmEl.textContent = period;
    }

    if (dateEl) {
      if (clockLayout === "wide") {
        dateEl.textContent = now.toLocaleDateString(undefined, {
          month: "long",
          day: "numeric",
        });
      } else if (clockLayout === "tiny" || clockLayout === "narrow-tall") {
        dateEl.textContent = now.toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
        });
      } else {
        dateEl.textContent = now.toLocaleDateString(undefined, {
          weekday: "short",
          month: "short",
          day: "numeric",
        });
      }
    }
    if (dayBadgeEl) {
      dayBadgeEl.textContent = now.toLocaleDateString(undefined, { weekday: "long" });
    }
  };

  const scheduleNextTick = () => {
    if (disposed) return;
    if (timerId !== null) {
      win.clearTimeout(timerId);
      timerId = null;
    }
    const now = new Date();
    const delay = showSeconds
      ? Math.max(50, 1000 - now.getMilliseconds() + 20)
      : clockStyle === "analog"
        ? Math.max(200, (15 - (now.getSeconds() % 15)) * 1000 - now.getMilliseconds() + 50)
        : Math.max(200, (60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 50);

    timerId = win.setTimeout(() => {
      renderNow();
      scheduleNextTick();
    }, delay);
    timerId?.unref?.();
  };

  const onVisibilityChange = () => {
    if (!doc.hidden && !disposed) {
      renderNow();
      scheduleNextTick();
    }
  };

  doc.addEventListener("visibilitychange", onVisibilityChange);
  renderNow();
  scheduleNextTick();

  const entry = {
    kind: "clock",
    instance,
    containerEl: card,
    bodyHost,
    cleanup() {
      disposed = true;
      if (timerId !== null) {
        win.clearTimeout(timerId);
        timerId = null;
      }
      doc.removeEventListener("visibilitychange", onVisibilityChange);
    },
  };
  this._mounted.set(instance.id, entry);
  return entry;
};

// =============================================================================
// Built-in Widget 2: Weather ("builtin:weather")
// =============================================================================

WidgetManager.prototype._mountWeatherWidget = function (doc, card, bodyHost, instance, options = {}) {
  const win = doc.defaultView || window;
  const s = instance.settings || {};
  const unit = s.unit === "f" ? "f" : "c";
  const rawLoc = extractWeatherLocation(s);
  const loc = rawLoc || (options.preview ? { name: "Sofia", lat: 42.697, lon: 23.321 } : null);
  const colSpan = Math.max(1, Number(instance.colSpan) || 2);
  const rowSpan = Math.max(1, Number(instance.rowSpan) || 1);
  const size = instance.size;
  const weatherLayout = resolveWeatherLayout(colSpan, rowSpan);

  const root = createEl(doc, "div", {
    className: "mozaika-widget-weather-root",
    dataset: {
      size,
      colspan: String(colSpan),
      rowspan: String(rowSpan),
      weatherLayout,
      state: loc ? "loading" : "unconfigured",
    },
  });
  if (card) {
    card.dataset.size = size;
    card.dataset.colspan = String(colSpan);
    card.dataset.rowspan = String(rowSpan);
    card.dataset.weatherLayout = weatherLayout;
  }
  bodyHost.replaceChildren(root);

  let disposed = false;
  let refreshTimer = null;

  const setStateAttr = (state) => {
    root.dataset.state = state;
    if (card !== bodyHost) card.dataset.state = state;
  };

  const renderUnconfigured = () => {
    setStateAttr("unconfigured");
    const setupBtn = createEl(doc, "button", {
      type: "button",
      className: "mozaika-weather-setup-btn",
      textContent: "Set location",
    });
    setupBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.openSettingsModal(instance, { focusCitySearch: true });
    });

    const emptyBox = createEl(doc, "div", { className: "mozaika-weather-empty" }, [
      createEl(doc, "span", { className: "mozaika-weather-empty-icon" }, [
        createWeatherSvg(doc, 2, true),
      ]),
      createEl(doc, "div", { className: "mozaika-weather-empty-text" }, [
        createEl(doc, "strong", { textContent: "Weather" }),
        createEl(doc, "span", { textContent: "Choose a city to view forecast" }),
      ]),
      setupBtn,
    ]);
    root.replaceChildren(emptyBox);
  };

  const renderError = (msg) => {
    setStateAttr("error");
    const retryBtn = createEl(doc, "button", {
      type: "button",
      className: "mozaika-weather-retry-btn",
      textContent: "Retry",
    });
    retryBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      loadForecast(true);
    });

    root.replaceChildren(
      createEl(doc, "div", { className: "mozaika-weather-error" }, [
        createEl(doc, "span", {
          className: "mozaika-weather-error-text",
          textContent: msg || "Unable to fetch forecast",
        }),
        retryBtn,
      ])
    );
  };

  const parseForecastDate = (rawDate) => {
    const m = String(rawDate || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
      return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    }
    const dt = new Date(rawDate);
    return Number.isNaN(dt.getTime()) ? null : dt;
  };

  const renderForecast = (forecast) => {
    setStateAttr("ready");
    const cur = forecast.current;
    const unitSymbol = forecast.unit === "f" ? "°F" : "°C";
    const tempStr = cur.temp !== null ? `${cur.temp}°` : `--°`;

    if (weatherLayout === "micro") {
      root.replaceChildren(
        createEl(doc, "div", { className: "mozaika-weather-micro" }, [
          createEl(doc, "div", { className: "mozaika-weather-icon-wrap" }, [
            createWeatherSvg(doc, cur.weatherCode, cur.isDay),
          ]),
          createEl(doc, "div", { className: "mozaika-weather-temp", textContent: tempStr }),
          createEl(doc, "div", { className: "mozaika-weather-city", textContent: loc.name }),
        ])
      );
      return;
    }

    const showTopStats = weatherLayout === "expanded";

    const primaryChildren = [
      createEl(doc, "div", { className: "mozaika-weather-temp", textContent: tempStr }),
      createEl(doc, "div", { className: "mozaika-weather-condition", textContent: cur.condition }),
    ];
    if (showTopStats && cur.apparentTemp !== null) {
      primaryChildren.push(
        createEl(doc, "div", {
          className: "mozaika-weather-submeta",
          textContent: `Feels ${cur.apparentTemp}${unitSymbol}`,
        })
      );
    }

    const cityChildren = [
      createEl(doc, "div", { className: "mozaika-weather-city", textContent: loc.name }),
    ];
    if (cur.high !== null && cur.low !== null) {
      cityChildren.push(
        createEl(doc, "div", {
          className: "mozaika-weather-hilo",
          textContent: `H: ${cur.high}°  L: ${cur.low}°`,
        })
      );
    }
    if (showTopStats) {
      const rightStats = [];
      if (cur.humidity !== null) {
        rightStats.push(`Humidity ${cur.humidity}%`);
      }
      if (colSpan >= 3 && cur.windSpeed !== null) {
        rightStats.push(`Wind ${cur.windSpeed} ${forecast.unit === "f" ? "mph" : "km/h"}`);
      }
      if (rightStats.length) {
        cityChildren.push(
          createEl(doc, "div", {
            className: "mozaika-weather-submeta",
            textContent: rightStats.join(" · "),
          })
        );
      }
    }

    const topRow = createEl(doc, "div", { className: "mozaika-weather-top" }, [
      createEl(doc, "div", { className: "mozaika-weather-icon-wrap" }, [
        createWeatherSvg(doc, cur.weatherCode, cur.isDay),
      ]),
      createEl(doc, "div", { className: "mozaika-weather-primary" }, primaryChildren),
      createEl(doc, "div", { className: "mozaika-weather-city-block" }, cityChildren),
    ]);

    const children = [topRow];

    // Show multi-day/date forecast on expanded, wide, and narrow-tall layouts;
    // omit it on the compact 2x1 and micro 1x1 cards.
    if (weatherLayout !== "compact") {
      let maxDays = 4;
      if (weatherLayout === "wide") {
        maxDays = Math.max(2, Math.min(7, colSpan));
      } else if (weatherLayout === "narrow-tall") {
        maxDays = Math.max(2, Math.min(4, rowSpan));
      } else if (weatherLayout === "expanded") {
        maxDays = colSpan === 2 ? 4 : colSpan === 3 ? 5 : colSpan === 4 ? 6 : 7;
      }
      const items =
        forecast.daily && forecast.daily.length
          ? forecast.daily.slice(0, maxDays).map((d, idx) => {
              const dt = parseForecastDate(d.date);
              let label;
              if (idx === 0) {
                label = "Today";
              } else if (dt) {
                const weekday = dt.toLocaleDateString(undefined, { weekday: "short" });
                label = `${weekday} ${dt.getDate()}`;
              } else {
                label = String(d.date).slice(5, 10);
              }
              return {
                label,
                code: d.weatherCode,
                temp: Number.isFinite(d.maxTemp) ? `${Math.round(d.maxTemp)}°` : "--",
                lowTemp: Number.isFinite(d.minTemp) ? `${Math.round(d.minTemp)}°` : "",
              };
            })
          : (forecast.hourly || []).slice(0, maxDays).map((h) => {
              const tMatch = String(h.time).match(/T(\d{2}:\d{2})/);
              const label = tMatch ? tMatch[1] : String(h.time).slice(0, 5);
              return {
                label,
                code: h.weatherCode,
                temp: Number.isFinite(h.temp) ? `${Math.round(h.temp)}°` : "--",
                lowTemp: "",
              };
            });

      if (items.length) {
        const strip = createEl(
          doc,
          "div",
          { className: "mozaika-weather-forecast" },
          items.map((fc) =>
            createEl(doc, "div", { className: "mozaika-weather-forecast-item" }, [
              createEl(doc, "span", { className: "mozaika-weather-fc-label", textContent: fc.label }),
              createEl(doc, "span", { className: "mozaika-weather-fc-icon" }, [
                createWeatherSvg(doc, fc.code, true, "mozaika-weather-fc-svg"),
              ]),
              createEl(doc, "div", { className: "mozaika-weather-fc-temps" }, [
                createEl(doc, "span", { className: "mozaika-weather-fc-temp", textContent: fc.temp }),
                fc.lowTemp
                  ? createEl(doc, "span", { className: "mozaika-weather-fc-low", textContent: fc.lowTemp })
                  : null,
              ]),
            ])
          )
        );
        children.push(strip);
      }
    }

    root.replaceChildren(...children);
  };

  const loadForecast = async (forceRefresh = false) => {
    if (disposed || !loc) return;
    const cacheKey = `${loc.lat.toFixed(3)},${loc.lon.toFixed(3)},${unit}`;
    const cached = this._weatherCache.get(cacheKey);
    if (!forceRefresh && cached && Date.now() - cached.fetchedAt < WEATHER_CACHE_TTL_MS) {
      renderForecast(cached.data);
      return;
    }

    setStateAttr("loading");
    root.replaceChildren(
      createEl(doc, "div", { className: "mozaika-weather-loading" }, [
        createEl(doc, "span", { textContent: `Loading ${loc.name}...` }),
      ])
    );

    if (typeof this.bridge?.request !== "function") {
      renderError("Weather bridge unavailable");
      return;
    }

    try {
      const raw = await this.bridge.request("WeatherGetForecast", {
        lat: loc.lat,
        lon: loc.lon,
        unit,
      });
      if (disposed) return;
      const normalized = normalizeForecastPayload(raw, unit);
      if (!normalized || normalized.current.temp === null) {
        renderError("Forecast data unavailable");
        return;
      }
      this._weatherCache.set(cacheKey, { fetchedAt: Date.now(), data: normalized });
      renderForecast(normalized);
    } catch (err) {
      if (!disposed) {
        renderError(err?.message || "Failed to load weather");
      }
    }
  };

  if (!loc) {
    renderUnconfigured();
  } else if (options.preview && !rawLoc) {
    const firstCached = this._weatherCache.values().next().value?.data;
    renderForecast(
      firstCached || {
        unit,
        current: {
          temp: unit === "f" ? 70 : 21,
          apparentTemp: unit === "f" ? 69 : 20,
          humidity: 54,
          windSpeed: 10,
          weatherCode: 2,
          condition: "Partly cloudy",
          isDay: 1,
          high: unit === "f" ? 74 : 23,
          low: unit === "f" ? 57 : 14,
        },
        daily: [],
      }
    );
  } else {
    loadForecast(false);
    if (!options.preview) {
      refreshTimer = win.setInterval(() => {
        if (!disposed) loadForecast(true);
      }, WEATHER_CACHE_TTL_MS);
    }
  }

  const entry = {
    kind: "weather",
    instance,
    containerEl: card,
    bodyHost,
    cleanup() {
      disposed = true;
      if (refreshTimer !== null) {
        win.clearInterval(refreshTimer);
        refreshTimer = null;
      }
    },
  };
  this._mounted.set(instance.id, entry);
  return entry;
};

// =============================================================================
// Community Widget Sandbox Runner
// =============================================================================

WidgetManager.prototype._mountCommunityWidget = function (doc, card, bodyHost, def, instance) {
  if (!def) {
    const errBox = createEl(doc, "div", { className: "mozaika-widget-sandbox-error" }, [
      createEl(doc, "strong", { textContent: "Widget not found" }),
      createEl(doc, "span", { textContent: instance.widgetId }),
    ]);
    bodyHost.replaceChildren(errBox);
    const missingEntry = {
      kind: "sandbox",
      instance,
      containerEl: card,
      bodyHost,
      cleanup() {},
    };
    this._mounted.set(instance.id, missingEntry);
    return missingEntry;
  }

  const token =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  const initialConfig = {
    instanceId: instance.id,
    widgetId: instance.widgetId,
    size: { colSpan: instance.colSpan, rowSpan: instance.rowSpan },
    settings: instance.settings,
  };

  let blobUrl = "";
  let iframe = null;
  let errorBadge = null;

  const showErrorBadge = (msg, badgeLabel = "Sandbox Error") => {
    if (!errorBadge) {
      errorBadge = createEl(doc, "div", { className: "mozaika-widget-sandbox-error" });
      bodyHost.appendChild(errorBadge);
    }
    errorBadge.replaceChildren(
      createEl(doc, "span", { className: "mozaika-widget-sandbox-badge", textContent: badgeLabel }),
      createEl(doc, "span", { textContent: msg })
    );
    errorBadge.hidden = false;
  };

  try {
    const html = assembleSandboxedWidgetHtml(doc, def, token, this._theme, initialConfig);
    const blob = new Blob([html], { type: "text/html" });
    blobUrl = URL.createObjectURL(blob);

    iframe = createEl(doc, "iframe", {
      className: "mozaika-widget-sandbox-frame",
      sandbox: "allow-scripts",
      title: def.name,
      src: blobUrl,
    });

    iframe.addEventListener("error", () => {
      showErrorBadge(`${def.name}: Sandbox failed to load`, "Load Failed");
    });

    bodyHost.replaceChildren(iframe);
  } catch (err) {
    bodyHost.replaceChildren();
    showErrorBadge(err?.message || "Failed to initialize sandboxed widget", "Sandbox Error");
  }

  const entry = {
    kind: "sandbox",
    def,
    instance,
    containerEl: card,
    bodyHost,
    iframe,
    blobUrl,
    token,
    showErrorBadge,
    cleanup() {},
  };
  this._mounted.set(instance.id, entry);
  return entry;
};

WidgetManager.prototype._onWindowMessage = async function (ev) {
  if (this._destroyed || !ev?.data || typeof ev.data !== "object") return;
  const msg = ev.data;
  if (!msg.type || !String(msg.type).startsWith("mozaika:")) return;

  let matchedEntry = null;
  for (const entry of this._mounted.values()) {
    if (entry.kind === "sandbox" && entry.iframe?.contentWindow === ev.source) {
      matchedEntry = entry;
      break;
    }
  }
  if (!matchedEntry || msg.token !== matchedEntry.token) return;

  const { instance, def, iframe } = matchedEntry;

  switch (msg.type) {
    case "mozaika:ready": {
      try {
        iframe.contentWindow.postMessage({ type: "mozaika:theme", theme: this._theme }, "*");
        iframe.contentWindow.postMessage(
          {
            type: "mozaika:config",
            config: {
              instanceId: instance.id,
              widgetId: instance.widgetId,
              size: { colSpan: instance.colSpan, rowSpan: instance.rowSpan },
              settings: instance.settings,
            },
          },
          "*"
        );
      } catch (_) {}
      break;
    }

    case "mozaika:updateSettings": {
      if (msg.settings && typeof msg.settings === "object") {
        const nextSettings = { ...instance.settings, ...msg.settings };
        instance.settings = nextSettings;
        if (typeof this.callbacks.onUpdateWidgetSettings === "function") {
          try {
            this.callbacks.onUpdateWidgetSettings(instance.id, nextSettings);
          } catch (_) {}
        }
      }
      break;
    }

    case "mozaika:fetch": {
      const requestId = msg.requestId;
      const url = String(msg.url || "");
      const method = String(msg.method || "GET").toUpperCase();
      const headers = msg.headers && typeof msg.headers === "object" ? msg.headers : {};

      const replyFetch = (payload) => {
        try {
          iframe.contentWindow?.postMessage(
            { type: "mozaika:fetchResult", requestId, ...payload },
            "*"
          );
        } catch (_) {}
      };

      if (!/^https:\/\//i.test(url)) {
        replyFetch({ error: "Only https:// URLs are permitted in sandboxed widgets" });
        return;
      }

      if (typeof this.bridge?.request !== "function") {
        replyFetch({ error: "Host bridge unavailable" });
        return;
      }

      try {
        const rawRes = await this.bridge.request("WidgetFetch", {
          widgetId: def.id,
          url,
          method,
          headers,
        });
        const bodyText = String(rawRes?.bodyText ?? rawRes?.body ?? "");
        const contentType = String(rawRes?.contentType || "");
        let parsedJson = rawRes?.json;
        if (parsedJson === undefined && contentType.toLowerCase().includes("json") && bodyText) {
          try {
            parsedJson = JSON.parse(bodyText);
          } catch (_) {}
        }
        replyFetch({
          result: {
            ok: Boolean(rawRes?.ok),
            status: Number(rawRes?.status ?? 0),
            statusText: String(rawRes?.statusText || ""),
            contentType,
            bodyText,
            body: bodyText,
            ...(parsedJson !== undefined ? { json: parsedJson } : {}),
          },
        });
      } catch (err) {
        const message = err?.message || "WidgetFetch denied or failed";
        if (message.toLowerCase().includes("domain") || message.toLowerCase().includes("allow")) {
          matchedEntry.showErrorBadge?.(`Blocked domain: ${url}`);
        }
        replyFetch({ error: message });
      }
      break;
    }

    case "mozaika:openUrl": {
      const url = String(msg.url || "").trim();
      if (!/^https?:\/\//i.test(url)) return;
      if (typeof this.callbacks.onOpenUrl === "function") {
        this.callbacks.onOpenUrl(url);
      } else if (typeof this.bridge?.request === "function") {
        try {
          await this.bridge.request("OpenAppUrl", { url });
        } catch (_) {}
      }
      break;
    }

    case "mozaika:error": {
      matchedEntry.showErrorBadge?.(String(msg.message || "Widget error"));
      break;
    }
  }
};

// =============================================================================
// Community Widget Import / Uninstall
// =============================================================================

WidgetManager.prototype.importWidgetFile = async function (file) {
  if (!file) throw new Error("No widget file selected");
  const filename = String(file.name || "widget.html");
  if (!/\.(mzwidget|zip|html|htm)$/i.test(filename)) {
    throw new Error("Unsupported widget format. Use .mzwidget, .zip, or .html.");
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("Widget file exceeds 10 MB size limit.");
  }
  if (typeof this.bridge?.request !== "function") {
    throw new Error("Widget import bridge unavailable");
  }

  const buffer = await file.arrayBuffer();
  const bytesBase64 = arrayBufferToBase64(buffer);

  const res = await this.bridge.request("WidgetImport", {
    filename,
    mimeType: String(file.type || ""),
    bytesBase64,
  });

  const rawWidget = res?.widget || res;
  const def = normalizeWidgetDefinition(rawWidget);
  if (!def) {
    throw new Error("Invalid widget package manifest");
  }

  this._installedWidgets.set(def.id, def);
  if (typeof this.callbacks.onWidgetsChanged === "function") {
    try {
      this.callbacks.onWidgetsChanged(this.getAvailableWidgets());
    } catch (_) {}
  }
  return def;
};

WidgetManager.prototype.uninstallWidget = async function (widgetId) {
  if (!widgetId || widgetId.startsWith("builtin:")) return false;
  if (typeof this.bridge?.request === "function") {
    await this.bridge.request("WidgetUninstall", { widgetId });
  }
  this._installedWidgets.delete(widgetId);
  for (const [instId, entry] of Array.from(this._mounted.entries())) {
    if (entry.instance.widgetId === widgetId) {
      this.unmountWidget(instId);
    }
  }
  if (typeof this.callbacks.onWidgetsChanged === "function") {
    try {
      this.callbacks.onWidgetsChanged(this.getAvailableWidgets());
    } catch (_) {}
  }
  return true;
};

// =============================================================================
// Built-in Widget 3: Media Player ("builtin:media")
// =============================================================================

const MEDIA_SVG_PATHS = Object.freeze({
  play: "M8 5.14v14l11-7-11-7z",
  pause: "M7 5h4v14H7V5zm6 0h4v14h-4V5z",
  prev: "M6 6h2v12H6V6zm3.5 6l8.5 6V6l-8.5 6z",
  next: "M16 6h2v12h-2V6zM6 18l8.5-6L6 6v12z",
  seekBack: "M11.5 8V4L5 9.5 11.5 15v-4c3.3 0 6 2.7 6 6 0 1.2-.35 2.32-.95 3.26l1.48 1.48A7.96 7.96 0 0 0 19.5 17c0-4.42-3.58-8-8-8z",
  seekFwd: "M12.5 8V4L19 9.5 12.5 15v-4c-3.3 0-6 2.7-6 6 0 1.2.35 2.32.95 3.26l-1.48 1.48A7.96 7.96 0 0 1 4.5 17c0-4.42 3.58-8 8-8z",
  muteOn: "M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.8 8.8 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z",
  muteOff: "M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z",
  music: "M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z",
  focusTab: "M14 3h7v7h-2V6.41l-9.29 9.3-1.42-1.42L17.59 5H14V3zM5 5h6v2H7v10h10v-4h2v6H5V5z",
});

function createMediaIconSvg(doc, iconKey, className = "mozaika-media-svg") {
  const ns = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", className);
  const path = doc.createElementNS(ns, "path");
  path.setAttribute("fill", "currentColor");
  path.setAttribute("d", MEDIA_SVG_PATHS[iconKey] || MEDIA_SVG_PATHS.music);
  svg.appendChild(path);
  return { svg, path };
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

function interpolateMediaPos(posState, isPlaying, nowMs = Date.now()) {
  if (!posState || !Number(posState.duration)) return { pos: 0, duration: 0 };
  const duration = Math.max(0, Number(posState.duration) || 0);
  const basePos = Math.max(0, Number(posState.position) || 0);
  const rate = isPlaying ? Math.max(0.1, Number(posState.playbackRate) || 1) : 0;
  const updatedAt = Number(posState.updatedAt) || nowMs;
  const elapsed = isPlaying && rate > 0 ? Math.max(0, (nowMs - updatedAt) / 1000) : 0;
  return {
    pos: Math.min(duration, Math.max(0, basePos + elapsed * rate)),
    duration,
  };
}

WidgetManager.prototype._mountMediaWidget = function (doc, card, bodyHost, instance) {
  const win = doc.defaultView || window;
  const s = instance.settings || {};
  const skipMode = ["auto", "track-only", "seek"].includes(s.skipMode) ? s.skipMode : "auto";
  const seekStep = Math.max(5, Math.min(30, Math.round(Number(s.seekStepSeconds ?? 10) || 10)));
  const showProgress = s.showProgress !== false;
  const artworkBackdrop = s.artworkBackdrop !== false;
  const idleBehavior = s.idleBehavior === "compact-dim" ? "compact-dim" : "card";

  const colSpan = Math.max(1, Number(instance.colSpan) || 4);
  const rowSpan = Math.max(1, Number(instance.rowSpan) || 1);
  const size = instance.size;
  const mediaLayout = resolveMediaLayout(colSpan, rowSpan);

  const root = createEl(doc, "div", {
    className: "mozaika-widget-media-root",
    dataset: {
      size,
      colspan: String(colSpan),
      rowspan: String(rowSpan),
      mediaLayout,
      mediaState: "idle",
      artworkBackdrop: artworkBackdrop ? "true" : "false",
      showProgress: showProgress ? "true" : "false",
      idleBehavior,
    },
  });

  if (card) {
    card.dataset.size = size;
    card.dataset.colspan = String(colSpan);
    card.dataset.rowspan = String(rowSpan);
    card.dataset.mediaLayout = mediaLayout;
    card.dataset.mediaState = "idle";
  }

  const backdropEl = createEl(doc, "div", { className: "mozaika-media-backdrop", "aria-hidden": "true" });
  const backdropClip = createEl(
    doc,
    "div",
    { className: "mozaika-media-backdrop-clip", "aria-hidden": "true" },
    [backdropEl]
  );

  // Top utility bar (source switcher + mute + focus tab)
  const sourceDot = createEl(doc, "span", { className: "mozaika-media-source-dot" });
  const sourceTextEl = createEl(doc, "span", { className: "mozaika-media-source-text", textContent: "Ready" });
  const sourceBtn = createEl(
    doc,
    "button",
    {
      type: "button",
      className: "mozaika-media-source-btn",
      title: "Switch active media tab",
    },
    [sourceDot, sourceTextEl]
  );

  const muteIcon = createMediaIconSvg(doc, "muteOff");
  const muteBtn = createEl(
    doc,
    "button",
    {
      type: "button",
      className: "mozaika-media-icon-btn mozaika-media-mute-btn",
      "aria-label": "Mute tab audio",
      title: "Mute / Unmute · Hover for volume",
    },
    [muteIcon.svg]
  );

  const volSliderEl = createEl(doc, "input", {
    type: "range",
    className: "mozaika-media-volume-slider",
    min: "0",
    max: "100",
    step: "1",
    value: "100",
    "aria-label": "Tab volume",
    title: "Adjust tab volume",
  });
  const volTrackWrap = createEl(doc, "div", { className: "mozaika-media-vol-track-wrap" }, [
    volSliderEl,
  ]);
  const volValEl = createEl(doc, "button", {
    type: "button",
    className: "mozaika-media-volume-val",
    textContent: "100%",
    title: "Click to reset volume to 100%",
  });
  const volPopout = createEl(
    doc,
    "div",
    {
      className: "mozaika-media-vol-popout",
      role: "group",
      "aria-label": "Tab volume",
    },
    [volValEl, volTrackWrap]
  );
  const volAnchor = createEl(
    doc,
    "div",
    {
      className: "mozaika-media-vol-anchor",
      "data-vol-open": "false",
    },
    [volPopout, muteBtn]
  );

  const focusIcon = createMediaIconSvg(doc, "focusTab");
  const focusBtn = createEl(
    doc,
    "button",
    {
      type: "button",
      className: "mozaika-media-icon-btn mozaika-media-focus-btn",
      "aria-label": "Jump to playing tab",
      title: "Go to tab",
    },
    [focusIcon.svg]
  );

  const topActions = createEl(doc, "div", { className: "mozaika-media-top-actions" }, [
    volAnchor,
    focusBtn,
  ]);
  const topRow = createEl(doc, "div", { className: "mozaika-media-top-row" }, [
    sourceBtn,
    topActions,
  ]);

  // Artwork & Track Metadata Hero
  const artImg = createEl(doc, "img", {
    className: "mozaika-media-art-img",
    alt: "",
    hidden: true,
    draggable: false,
  });
  const noteIcon = createMediaIconSvg(doc, "music", "mozaika-media-art-note");
  const artPlaceholder = createEl(doc, "div", { className: "mozaika-media-art-placeholder" }, [
    noteIcon.svg,
  ]);
  const artBtn = createEl(
    doc,
    "button",
    {
      type: "button",
      className: "mozaika-media-art-btn",
      "aria-label": "Open playing tab",
      title: "Jump to playing tab",
    },
    [artImg, artPlaceholder]
  );

  const titleEl = createEl(doc, "div", {
    className: "mozaika-media-title",
    textContent: "Nothing playing",
  });
  const subtitleEl = createEl(doc, "div", {
    className: "mozaika-media-subtitle",
    textContent: "Play audio or video in any tab",
  });
  const infoCol = createEl(doc, "div", { className: "mozaika-media-info" }, [
    titleEl,
    subtitleEl,
  ]);

  const heroRow = createEl(doc, "div", { className: "mozaika-media-hero" }, [artBtn, infoCol]);

  // Transport controls
  const prevIcon = createMediaIconSvg(doc, "prev");
  const prevBtn = createEl(
    doc,
    "button",
    {
      type: "button",
      className: "mozaika-media-btn mozaika-media-btn-prev",
      "aria-label": "Previous track",
      title: "Previous",
    },
    [prevIcon.svg]
  );

  const seekBackIcon = createMediaIconSvg(doc, "seekBack");
  const seekBackBtn = createEl(
    doc,
    "button",
    {
      type: "button",
      className: "mozaika-media-btn mozaika-media-btn-seek mozaika-media-btn-seek-back",
      "aria-label": `Seek back ${seekStep} seconds`,
      title: `-${seekStep}s`,
    },
    [seekBackIcon.svg]
  );

  const playIcon = createMediaIconSvg(doc, "play", "mozaika-media-svg mozaika-media-svg-play");
  const playPauseBtn = createEl(
    doc,
    "button",
    {
      type: "button",
      className: "mozaika-media-btn mozaika-media-btn-play",
      "aria-label": "Play",
      title: "Play",
    },
    [playIcon.svg]
  );

  const seekFwdIcon = createMediaIconSvg(doc, "seekFwd");
  const seekFwdBtn = createEl(
    doc,
    "button",
    {
      type: "button",
      className: "mozaika-media-btn mozaika-media-btn-seek mozaika-media-btn-seek-fwd",
      "aria-label": `Seek forward ${seekStep} seconds`,
      title: `+${seekStep}s`,
    },
    [seekFwdIcon.svg]
  );

  const nextIcon = createMediaIconSvg(doc, "next");
  const nextBtn = createEl(
    doc,
    "button",
    {
      type: "button",
      className: "mozaika-media-btn mozaika-media-btn-next",
      "aria-label": "Next track",
      title: "Next",
    },
    [nextIcon.svg]
  );

  const controlsRow = createEl(doc, "div", { className: "mozaika-media-controls" }, [
    prevBtn,
    seekBackBtn,
    playPauseBtn,
    seekFwdBtn,
    nextBtn,
  ]);

  // Scrubber & time display
  const scrubberEl = createEl(doc, "input", {
    type: "range",
    className: "mozaika-media-scrubber",
    min: "0",
    max: "1000",
    step: "1",
    value: "0",
    "aria-label": "Seek playback position",
  });
  const elapsedEl = createEl(doc, "span", {
    className: "mozaika-media-time mozaika-media-time-elapsed",
    textContent: "0:00",
  });
  const durationEl = createEl(doc, "span", {
    className: "mozaika-media-time mozaika-media-time-duration",
    textContent: "0:00",
  });
  const timesRow = createEl(doc, "div", { className: "mozaika-media-times" }, [
    elapsedEl,
    durationEl,
  ]);
  const progressWrap = createEl(
    doc,
    "div",
    { className: "mozaika-media-progress", hidden: true },
    [scrubberEl, timesRow]
  );

  const mainRow = createEl(doc, "div", { className: "mozaika-media-main" }, [
    heroRow,
    controlsRow,
  ]);

  const contentEl = createEl(doc, "div", { className: "mozaika-media-content" }, [
    topRow,
    mainRow,
    progressWrap,
  ]);

  root.replaceChildren(backdropClip, contentEl);
  bodyHost.replaceChildren(root);

  let disposed = false;
  let progressTimer = null;
  let isScrubbing = false;
  let currentSnapshot = this._mediaState || null;

  const stopInteractiveBubble = (el) => {
    el.addEventListener("pointerdown", (e) => e.stopPropagation());
    el.addEventListener("mousedown", (e) => e.stopPropagation());
  };

  for (const interactive of [
    sourceBtn,
    muteBtn,
    focusBtn,
    artBtn,
    prevBtn,
    seekBackBtn,
    playPauseBtn,
    seekFwdBtn,
    nextBtn,
    scrubberEl,
    volPopout,
    volSliderEl,
    volValEl,
  ]) {
    stopInteractiveBubble(interactive);
  }

  const sendCommand = async (action, extra = {}) => {
    if (disposed || typeof this.bridge?.request !== "function") return null;
    const activeId = currentSnapshot?.activeSourceId || currentSnapshot?.activeSource?.id || null;
    try {
      const res = await this.bridge.request("MediaCommand", {
        action,
        id: extra.id ?? activeId,
        skipMode,
        seekStep,
        ...extra,
      });
      if (!disposed && res?.state) {
        applyState(res.state);
      }
      return res;
    } catch (_) {
      return null;
    }
  };

  const stopProgressTimer = () => {
    if (progressTimer !== null) {
      win.clearInterval(progressTimer);
      progressTimer = null;
    }
  };

  const renderProgressFrame = () => {
    if (disposed || isScrubbing) return;
    const active = currentSnapshot?.activeSource || null;
    const posState = active?.positionState || null;
    const duration = Number(posState?.duration) || 0;
    const hasProgress = showProgress && Boolean(active) && duration > 0;

    progressWrap.hidden = !hasProgress;
    if (!hasProgress) {
      scrubberEl.style.setProperty("--mozaika-media-progress", "0%");
      return;
    }
    const { pos } = interpolateMediaPos(posState, Boolean(active?.isPlaying), Date.now());
    const ratio = duration > 0 ? Math.min(1, Math.max(0, pos / duration)) : 0;
    const sliderVal = Math.round(ratio * 1000);
    scrubberEl.value = String(sliderVal);
    scrubberEl.style.setProperty("--mozaika-media-progress", `${(ratio * 100).toFixed(2)}%`);
    elapsedEl.textContent = formatMediaTimestamp(pos);
    durationEl.textContent = formatMediaTimestamp(duration);
  };

  const syncProgressTimer = () => {
    const active = currentSnapshot?.activeSource || null;
    const duration = Number(active?.positionState?.duration) || 0;
    const shouldTick =
      !disposed &&
      !doc.hidden &&
      showProgress &&
      Boolean(active?.isPlaying) &&
      duration > 0;

    if (shouldTick && progressTimer === null) {
      progressTimer = win.setInterval(() => {
        renderProgressFrame();
      }, 500);
    } else if (!shouldTick) {
      stopProgressTimer();
    }
  };

  const applyState = (snapshot) => {
    if (disposed) return;
    currentSnapshot = snapshot || {
      hasMedia: false,
      sourceCount: 0,
      activeSourceId: null,
      activeSource: null,
      sources: [],
    };
    this._mediaState = currentSnapshot;

    const active = currentSnapshot.hasMedia ? currentSnapshot.activeSource : null;
    const isPlaying = Boolean(active?.isPlaying);
    const mediaStateAttr = !active ? "idle" : isPlaying ? "playing" : "paused";

    root.dataset.mediaState = mediaStateAttr;
    if (card?.dataset) {
      card.dataset.mediaState = mediaStateAttr;
    }

    if (!active) {
      titleEl.textContent = "Nothing playing";
      subtitleEl.textContent = "Play audio or video in any tab";
      sourceTextEl.textContent = "Media ready";
      sourceBtn.disabled = true;
      muteBtn.disabled = true;
      focusBtn.disabled = true;
      artBtn.disabled = true;
      prevBtn.disabled = true;
      seekBackBtn.disabled = true;
      playPauseBtn.disabled = true;
      seekFwdBtn.disabled = true;
      nextBtn.disabled = true;
      scrubberEl.disabled = true;
      volSliderEl.disabled = true;
      volValEl.disabled = true;
      volSliderEl.value = "100";
      volSliderEl.style.setProperty("--mozaika-media-vol", "100%");
      volValEl.textContent = "100%";
      volAnchor.dataset.disabled = "true";
      volAnchor.setAttribute("data-vol-open", "false");
      playIcon.path.setAttribute("d", MEDIA_SVG_PATHS.play);
      playPauseBtn.setAttribute("aria-label", "Play");
      playPauseBtn.title = "Play";
      muteIcon.path.setAttribute("d", MEDIA_SVG_PATHS.muteOff);
      artImg.hidden = true;
      artImg.removeAttribute("src");
      artPlaceholder.hidden = false;
      root.style.removeProperty("--mozaika-media-art-url");
      root.dataset.hasArt = "false";
      renderProgressFrame();
      syncProgressTimer();
      return;
    }

    titleEl.textContent = active.title || active.tabTitle || "Playing Media";
    const subParts = [];
    if (active.artist) subParts.push(active.artist);
    if (active.album && active.album !== active.artist && mediaLayout === "expanded") {
      subParts.push(active.album);
    }
    subtitleEl.textContent = subParts.join(" · ") || active.originHost || "Browser Tab";

    const sources = Array.isArray(currentSnapshot.sources) ? currentSnapshot.sources : [];
    const activeIdx = Math.max(
      0,
      sources.findIndex((item) => item.id === active.id)
    );
    const hostLabel = active.originHost || "Tab";
    sourceTextEl.textContent =
      sources.length > 1
        ? `${hostLabel} · ${activeIdx + 1}/${sources.length}`
        : hostLabel;
    sourceBtn.disabled = sources.length <= 1;
    sourceBtn.title =
      sources.length > 1
        ? `Switch media source (${activeIdx + 1} of ${sources.length})`
        : hostLabel;

    muteBtn.disabled = false;
    focusBtn.disabled = false;
    artBtn.disabled = false;
    prevBtn.disabled = false;
    seekBackBtn.disabled = false;
    playPauseBtn.disabled = false;
    seekFwdBtn.disabled = false;
    nextBtn.disabled = false;
    scrubberEl.disabled = !active.positionState?.duration;
    volSliderEl.disabled = false;
    volValEl.disabled = false;
    volAnchor.dataset.disabled = "false";

    const volRatio = Math.max(0, Math.min(1, Number(active.volume ?? 1)));
    const displayVolPct = active.isMuted ? 0 : Math.round(volRatio * 100);
    volSliderEl.value = String(displayVolPct);
    volSliderEl.style.setProperty("--mozaika-media-vol", `${displayVolPct}%`);
    volValEl.textContent = `${displayVolPct}%`;

    playIcon.path.setAttribute(
      "d",
      isPlaying ? MEDIA_SVG_PATHS.pause : MEDIA_SVG_PATHS.play
    );
    playPauseBtn.setAttribute("aria-label", isPlaying ? "Pause" : "Play");
    playPauseBtn.title = isPlaying ? "Pause" : "Play";

    const effectiveMuted = Boolean(active.isMuted || displayVolPct === 0);
    muteIcon.path.setAttribute(
      "d",
      effectiveMuted ? MEDIA_SVG_PATHS.muteOn : MEDIA_SVG_PATHS.muteOff
    );
    muteBtn.setAttribute("aria-label", effectiveMuted ? "Unmute tab" : "Mute tab");
    muteBtn.title = effectiveMuted ? "Unmute · Hover for volume" : `Mute (${displayVolPct}%) · Hover for volume`;
    muteBtn.classList.toggle("active", effectiveMuted);

    const keys = new Set(active.supportedKeys || []);
    prevBtn.title =
      skipMode === "seek" || (skipMode !== "track-only" && !keys.has("previoustrack"))
        ? `Rewind ${seekStep}s`
        : "Previous track";
    nextBtn.title =
      skipMode === "seek" || (skipMode !== "track-only" && !keys.has("nexttrack"))
        ? `Forward ${seekStep}s`
        : "Next track";

    const artUri = String(active.artworkDataUri || "").trim();
    if (artUri) {
      if (artImg.getAttribute("src") !== artUri) {
        artImg.setAttribute("src", artUri);
      }
      artImg.hidden = false;
      artPlaceholder.hidden = true;
      root.dataset.hasArt = "true";
      if (artworkBackdrop) {
        const escaped = artUri.replace(/[\\\r\n"]/g, (ch) =>
          ch === "\\" ? "\\\\" : ch === '"' ? '\\"' : ""
        );
        root.style.setProperty("--mozaika-media-art-url", `url("${escaped}")`);
      } else {
        root.style.removeProperty("--mozaika-media-art-url");
      }
    } else {
      artImg.hidden = true;
      artImg.removeAttribute("src");
      artPlaceholder.hidden = false;
      root.dataset.hasArt = "false";
      root.style.removeProperty("--mozaika-media-art-url");
    }

    renderProgressFrame();
    syncProgressTimer();
  };

  prevBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    sendCommand("prev");
  });
  seekBackBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    sendCommand("seekBackward", { offset: seekStep });
  });
  playPauseBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    sendCommand("playPause");
  });
  seekFwdBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    sendCommand("seekForward", { offset: seekStep });
  });
  nextBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    sendCommand("next");
  });
  muteBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    muteBtn.blur?.();
    sendCommand("toggleMute");
  });
  muteBtn.addEventListener("dblclick", (e) => {
    e.stopPropagation();
    muteBtn.blur?.();
    sendCommand("resetVolume");
  });
  focusBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    sendCommand("focusTab");
  });
  artBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (currentSnapshot?.hasMedia) {
      sendCommand("focusTab");
    }
  });
  sourceBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const sources = Array.isArray(currentSnapshot?.sources) ? currentSnapshot.sources : [];
    if (sources.length <= 1) return;
    const currIdx = Math.max(
      0,
      sources.findIndex((item) => item.id === currentSnapshot?.activeSourceId)
    );
    const nextItem = sources[(currIdx + 1) % sources.length];
    if (nextItem?.id) {
      sendCommand("selectSource", { id: nextItem.id });
    }
  });

  const commitScrub = () => {
    const active = currentSnapshot?.activeSource;
    const duration = Number(active?.positionState?.duration) || 0;
    const ratio = Math.min(1, Math.max(0, (Number(scrubberEl.value) || 0) / 1000));
    isScrubbing = false;
    if (duration > 0) {
      sendCommand("seekTo", { position: ratio * duration, fastSeek: false });
    }
  };

  scrubberEl.addEventListener("input", (e) => {
    e.stopPropagation();
    isScrubbing = true;
    const duration = Number(currentSnapshot?.activeSource?.positionState?.duration) || 0;
    const ratio = Math.min(1, Math.max(0, (Number(scrubberEl.value) || 0) / 1000));
    scrubberEl.style.setProperty("--mozaika-media-progress", `${(ratio * 100).toFixed(2)}%`);
    if (duration > 0) {
      elapsedEl.textContent = formatMediaTimestamp(ratio * duration);
    }
  });
  scrubberEl.addEventListener("change", (e) => {
    e.stopPropagation();
    commitScrub();
  });
  const endVolDrag = () => {
    volAnchor.setAttribute("data-vol-open", "false");
    volSliderEl.blur?.();
  };
  volSliderEl.addEventListener("pointerdown", () => {
    volAnchor.setAttribute("data-vol-open", "true");
  });
  volSliderEl.addEventListener("mousedown", () => {
    volAnchor.setAttribute("data-vol-open", "true");
  });
  volSliderEl.addEventListener("input", (e) => {
    e.stopPropagation();
    volAnchor.setAttribute("data-vol-open", "true");
    const val = Math.max(0, Math.min(100, Math.round(Number(volSliderEl.value) || 0)));
    volSliderEl.style.setProperty("--mozaika-media-vol", `${val}%`);
    volValEl.textContent = `${val}%`;
    sendCommand("setVolume", { volume: val / 100 });
  });
  volSliderEl.addEventListener("change", endVolDrag);
  volSliderEl.addEventListener("pointerup", endVolDrag);
  volSliderEl.addEventListener("mouseup", endVolDrag);
  volValEl.addEventListener("click", (e) => {
    e.stopPropagation();
    volValEl.blur?.();
    sendCommand("resetVolume");
  });
  volAnchor.addEventListener("wheel", (e) => {
    if (volSliderEl.disabled) return;
    e.preventDefault();
    e.stopPropagation();
    const curPct = Math.max(0, Math.min(100, Math.round(Number(volSliderEl.value) || 0)));
    const delta = (Number(e.deltaY) || 0) < 0 ? 5 : -5;
    const nextPct = Math.max(0, Math.min(100, curPct + delta));
    volSliderEl.value = String(nextPct);
    volSliderEl.style.setProperty("--mozaika-media-vol", `${nextPct}%`);
    volValEl.textContent = `${nextPct}%`;
    sendCommand("setVolume", { volume: nextPct / 100 });
  }, { passive: false });

  const onVisibilityChange = () => {
    if (disposed) return;
    renderProgressFrame();
    syncProgressTimer();
  };
  doc.addEventListener("visibilitychange", onVisibilityChange);

  if (currentSnapshot) {
    applyState(currentSnapshot);
  } else {
    applyState(null);
  }

  let receivedPushUpdate = false;
  if (typeof this.bridge?.request === "function") {
    Promise.resolve(this.bridge.request("MediaGetState", {}))
      .then((snap) => {
        if (disposed || !snap || receivedPushUpdate) return;
        const currTs = Number(currentSnapshot?.timestamp) || 0;
        const nextTs = Number(snap.timestamp) || 0;
        if (!currentSnapshot || nextTs >= currTs) {
          applyState(snap);
        }
      })
      .catch(() => {});
  }

  const entry = {
    kind: "media",
    instance,
    containerEl: card,
    bodyHost,
    onMediaState(snapshot) {
      receivedPushUpdate = true;
      applyState(snapshot);
    },
    cleanup() {
      disposed = true;
      stopProgressTimer();
      doc.removeEventListener("visibilitychange", onVisibilityChange);
    },
  };
  this._mounted.set(instance.id, entry);
  return entry;
};

// =============================================================================
// Built-in Widget 4: Quick Note ("builtin:note")
// =============================================================================

WidgetManager.prototype._mountNoteWidget = function (doc, card, bodyHost, instance, options = {}) {
  const win = doc.defaultView || window;
  const s = instance.settings || {};
  const isPreview = Boolean(options.preview);
  const titleText = s.title !== undefined ? String(s.title) : "Quick Note";
  const bodyText =
    isPreview && !s.content
      ? "• Pick up coffee\n• Finish design polish\n• Call Alex at 5pm"
      : String(s.content || "");
  const fontSize = ["small", "medium", "large"].includes(s.fontSize) ? s.fontSize : "medium";
  const tone = ["surface", "primary", "secondary", "tertiary"].includes(s.tone)
    ? s.tone
    : "surface";
  const colSpan = Math.max(1, Number(instance.colSpan) || 2);
  const rowSpan = Math.max(1, Number(instance.rowSpan) || 2);

  const root = createEl(doc, "div", {
    className: "mozaika-widget-note-root",
    dataset: {
      size: instance.size,
      colspan: String(colSpan),
      rowspan: String(rowSpan),
      noteFontSize: fontSize,
      noteTone: tone,
    },
  });
  if (card) {
    card.dataset.size = instance.size;
    card.dataset.colspan = String(colSpan);
    card.dataset.rowspan = String(rowSpan);
    card.dataset.noteFontSize = fontSize;
    card.dataset.noteTone = tone;
  }

  const accentDot = createEl(doc, "span", {
    className: "mozaika-note-accent-dot",
    "aria-hidden": "true",
  });
  const titleInput = createEl(doc, "input", {
    type: "text",
    className: "mozaika-note-title-input",
    value: titleText,
    placeholder: "Quick Note",
    maxLength: 60,
    "aria-label": "Note title",
  });
  const textarea = createEl(doc, "textarea", {
    className: "mozaika-note-textarea",
    value: bodyText,
    placeholder: "Write a note...",
    spellcheck: true,
    "aria-label": "Note content",
  });
  textarea.value = bodyText;

  if (isPreview) {
    titleInput.readOnly = true;
    titleInput.tabIndex = -1;
    textarea.readOnly = true;
    textarea.tabIndex = -1;
  }

  const header = createEl(doc, "div", { className: "mozaika-note-header" }, [
    accentDot,
    titleInput,
  ]);

  root.appendChild(header);
  root.appendChild(textarea);
  bodyHost.replaceChildren(root);

  let saveTimer = null;
  let dirty = false;
  let disposed = false;
  let cardDraggableWas = null;

  const commitInline = (immediate = false) => {
    if (isPreview || disposed) return;
    if (saveTimer !== null) {
      win.clearTimeout(saveTimer);
      saveTimer = null;
    }
    dirty = false;
    const nextPatch = {
      title: String(titleInput.value ?? ""),
      content: String(textarea.value ?? ""),
    };
    instance.settings = { ...(instance.settings || {}), ...nextPatch };
    if (typeof this.callbacks.onUpdateWidgetSettings === "function") {
      try {
        this.callbacks.onUpdateWidgetSettings(instance.id, nextPatch, {
          skipRemount: true,
          immediate,
        });
      } catch (_) {}
    }
  };

  const pauseCardDrag = () => {
    if (!card || card === bodyHost) return;
    if (cardDraggableWas === null && typeof card.getAttribute === "function") {
      cardDraggableWas = card.getAttribute("draggable");
    }
    card.draggable = false;
    card.setAttribute?.("draggable", "false");
  };

  const restoreCardDrag = () => {
    if (!card || card === bodyHost) return;
    const restoreVal = cardDraggableWas ?? "true";
    cardDraggableWas = null;
    card.draggable = restoreVal !== "false";
    card.setAttribute?.("draggable", restoreVal);
  };

  const onEditableFocus = () => pauseCardDrag();
  const onEditableBlur = () => {
    restoreCardDrag();
    commitInline(true);
  };
  const onEditableInput = () => {
    if (isPreview || disposed) return;
    dirty = true;
    if (saveTimer !== null) {
      win.clearTimeout(saveTimer);
    }
    saveTimer = win.setTimeout(() => {
      saveTimer = null;
      commitInline(true);
    }, 220);
  };
  const stopDragPropagation = (e) => {
    pauseCardDrag();
    e.stopPropagation();
  };
  const blockDragStart = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  if (!isPreview) {
    for (const el of [titleInput, textarea]) {
      el.addEventListener("pointerdown", stopDragPropagation);
      el.addEventListener("mousedown", stopDragPropagation);
      el.addEventListener("dragstart", blockDragStart);
      el.addEventListener("focus", onEditableFocus);
      el.addEventListener("blur", onEditableBlur);
      el.addEventListener("input", onEditableInput);
    }
  }

  const entry = {
    kind: "note",
    instance,
    containerEl: card,
    bodyHost,
    flush() {
      if (!isPreview && !disposed && (dirty || saveTimer !== null)) {
        commitInline(true);
      }
    },
    cleanup() {
      this.flush();
      disposed = true;
      if (saveTimer !== null) {
        win.clearTimeout(saveTimer);
        saveTimer = null;
      }
      restoreCardDrag();
    },
  };
  this._mounted.set(instance.id, entry);
  return entry;
};

// =============================================================================
// Built-in Widget 5: Tasks / Checklist ("builtin:tasks")
// =============================================================================

function normalizeTaskItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  const out = [];
  for (let i = 0; i < rawItems.length; i++) {
    const entry = rawItems[i];
    if (!entry || typeof entry !== "object") continue;
    const text = String(entry.text ?? "").trim();
    if (!text) continue;
    const id = String(entry.id || `task-${i}-${Date.now().toString(36)}`);
    out.push({ id, text: text.slice(0, 140), done: Boolean(entry.done) });
  }
  return out;
}

const TASKS_PREVIEW_SAMPLES = Object.freeze([
  { id: "sample-1", text: "Review sprint goals", done: true },
  { id: "sample-2", text: "Pick up groceries", done: false },
  { id: "sample-3", text: "Reply to emails", done: false },
]);

WidgetManager.prototype._mountTasksWidget = function (doc, card, bodyHost, instance, options = {}) {
  const win = doc.defaultView || window;
  const s = instance.settings || {};
  const isPreview = Boolean(options.preview);
  const titleText = s.title !== undefined ? String(s.title) : "Tasks";
  const hideCompleted = Boolean(s.hideCompleted);
  const tone = ["surface", "primary", "secondary", "tertiary"].includes(s.tone)
    ? s.tone
    : "surface";
  const colSpan = Math.max(1, Number(instance.colSpan) || 2);
  const rowSpan = Math.max(1, Number(instance.rowSpan) || 2);

  let items = normalizeTaskItems(s.items);
  if (isPreview && items.length === 0) {
    items = TASKS_PREVIEW_SAMPLES.map((it) => ({ ...it }));
  }

  const root = createEl(doc, "div", {
    className: "mozaika-widget-tasks-root",
    dataset: {
      size: instance.size,
      colspan: String(colSpan),
      rowspan: String(rowSpan),
      tasksTone: tone,
      hideCompleted: hideCompleted ? "true" : "false",
    },
  });
  if (card) {
    card.dataset.size = instance.size;
    card.dataset.colspan = String(colSpan);
    card.dataset.rowspan = String(rowSpan);
    card.dataset.tasksTone = tone;
    card.dataset.hideCompleted = hideCompleted ? "true" : "false";
  }

  const accentDot = createEl(doc, "span", {
    className: "mozaika-tasks-accent-dot",
    "aria-hidden": "true",
  });
  const titleInput = createEl(doc, "input", {
    type: "text",
    className: "mozaika-tasks-title-input",
    value: titleText,
    placeholder: "Tasks",
    maxLength: 50,
    "aria-label": "Task list title",
  });
  if (isPreview) {
    titleInput.readOnly = true;
    titleInput.tabIndex = -1;
  }

  const countBadge = createEl(doc, "span", {
    className: "mozaika-tasks-count",
    hidden: true,
  });
  const clearDoneBtn = !isPreview
    ? createEl(doc, "button", {
        type: "button",
        className: "mozaika-tasks-clear-btn",
        textContent: "Clear",
        title: "Remove completed tasks",
        hidden: true,
      })
    : null;

  const header = createEl(
    doc,
    "div",
    { className: "mozaika-tasks-header" },
    [accentDot, titleInput, countBadge, clearDoneBtn].filter(Boolean)
  );

  const listEl = createEl(doc, "div", {
    className: "mozaika-tasks-list",
    role: "list",
  });

  let saveTimer = null;
  let disposed = false;
  let cardDraggableWas = null;

  const pauseCardDrag = () => {
    if (!card || card === bodyHost) return;
    if (cardDraggableWas === null && typeof card.getAttribute === "function") {
      cardDraggableWas = card.getAttribute("draggable");
    }
    card.draggable = false;
    card.setAttribute?.("draggable", "false");
  };

  const restoreCardDrag = () => {
    if (!card || card === bodyHost) return;
    const restoreVal = cardDraggableWas ?? "true";
    cardDraggableWas = null;
    card.draggable = restoreVal !== "false";
    card.setAttribute?.("draggable", restoreVal);
  };

  const guardEditableEl = (el) => {
    el.addEventListener("pointerdown", (e) => {
      pauseCardDrag();
      e.stopPropagation();
    });
    el.addEventListener("mousedown", (e) => {
      pauseCardDrag();
      e.stopPropagation();
    });
    el.addEventListener("dragstart", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    el.addEventListener("focus", pauseCardDrag);
    el.addEventListener("blur", restoreCardDrag);
  };

  const commitTasks = (immediate = false) => {
    if (isPreview || disposed) return;
    if (saveTimer !== null) {
      win.clearTimeout(saveTimer);
      saveTimer = null;
    }
    dirty = false;
    const nextPatch = {
      title: String(titleInput.value ?? ""),
      items: items.map((it) => ({ id: it.id, text: it.text, done: Boolean(it.done) })),
    };
    instance.settings = { ...(instance.settings || {}), ...nextPatch };
    if (typeof this.callbacks.onUpdateWidgetSettings === "function") {
      try {
        this.callbacks.onUpdateWidgetSettings(instance.id, nextPatch, {
          skipRemount: true,
          immediate,
        });
      } catch (_) {}
    }
  };

  let dirty = false;
  const scheduleCommit = () => {
    if (isPreview || disposed) return;
    dirty = true;
    if (saveTimer !== null) {
      win.clearTimeout(saveTimer);
    }
    saveTimer = win.setTimeout(() => {
      saveTimer = null;
      commitTasks(true);
    }, 220);
  };

  const syncHeaderStats = () => {
    const total = items.length;
    const doneCount = items.filter((it) => it.done).length;
    countBadge.textContent = `${doneCount}/${total}`;
    countBadge.hidden = total === 0;
    if (clearDoneBtn) {
      clearDoneBtn.hidden = doneCount === 0;
    }
  };

  const renderTaskList = () => {
    const visible = hideCompleted ? items.filter((it) => !it.done) : items;
    syncHeaderStats();

    if (visible.length === 0) {
      const emptyMsg =
        items.length > 0 && hideCompleted ? "All tasks completed" : "No tasks yet";
      listEl.replaceChildren(
        createEl(doc, "div", { className: "mozaika-tasks-empty", textContent: emptyMsg })
      );
      return;
    }

    const rowEls = visible.map((task) => {
      const checkSvg = createSvg(
        doc,
        "mozaika-task-check-svg",
        "0 0 16 16",
        [{ tag: "polyline", points: "3.5 8.5 6.5 11.5 12.5 4.8" }],
        { strokeWidth: "2.2" }
      );
      const checkBtn = createEl(
        doc,
        "button",
        {
          type: "button",
          role: "checkbox",
          className: "mozaika-task-check",
          "aria-checked": task.done ? "true" : "false",
          "aria-label": task.done ? `Mark "${task.text}" incomplete` : `Complete "${task.text}"`,
          tabIndex: isPreview ? -1 : 0,
        },
        [checkSvg]
      );

      const textInput = createEl(doc, "input", {
        type: "text",
        className: "mozaika-task-text-input",
        value: task.text,
        maxLength: 140,
        "aria-label": "Task text",
      });
      if (isPreview) {
        textInput.readOnly = true;
        textInput.tabIndex = -1;
      }

      const rowChildren = [checkBtn, textInput];
      let deleteBtn = null;
      if (!isPreview) {
        deleteBtn = createEl(doc, "button", {
          type: "button",
          className: "mozaika-task-delete-btn",
          textContent: "×",
          "aria-label": `Remove "${task.text}"`,
          title: "Remove task",
        });
        rowChildren.push(deleteBtn);
      }

      const row = createEl(
        doc,
        "div",
        {
          className: "mozaika-task-row",
          role: "listitem",
          dataset: { taskId: task.id, done: task.done ? "true" : "false" },
        },
        rowChildren
      );

      if (!isPreview) {
        guardEditableEl(checkBtn);
        guardEditableEl(textInput);
        if (deleteBtn) guardEditableEl(deleteBtn);

        checkBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          task.done = !task.done;
          if (hideCompleted && task.done) {
            renderTaskList();
          } else {
            row.dataset.done = task.done ? "true" : "false";
            checkBtn.setAttribute("aria-checked", task.done ? "true" : "false");
            syncHeaderStats();
          }
          commitTasks(true);
        });

        textInput.addEventListener("input", () => {
          const val = String(textInput.value ?? "").trim();
          if (val) {
            task.text = val.slice(0, 140);
            scheduleCommit();
          }
        });

        textInput.addEventListener("blur", () => {
          const val = String(textInput.value ?? "").trim();
          if (!val) {
            items = items.filter((it) => it.id !== task.id);
            renderTaskList();
          } else {
            task.text = val.slice(0, 140);
          }
          commitTasks(true);
        });

        textInput.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            textInput.blur();
          }
        });

        deleteBtn?.addEventListener("click", (e) => {
          e.stopPropagation();
          items = items.filter((it) => it.id !== task.id);
          renderTaskList();
          commitTasks(true);
        });
      }

      return row;
    });

    listEl.replaceChildren(...rowEls);
  };

  if (!isPreview) {
    guardEditableEl(titleInput);
    titleInput.addEventListener("input", scheduleCommit);
    titleInput.addEventListener("blur", () => commitTasks(true));

    if (clearDoneBtn) {
      guardEditableEl(clearDoneBtn);
      clearDoneBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        items = items.filter((it) => !it.done);
        renderTaskList();
        commitTasks(true);
      });
    }
  }

  root.appendChild(header);
  root.appendChild(listEl);

  if (!isPreview) {
    const addInput = createEl(doc, "input", {
      type: "text",
      className: "mozaika-tasks-add-input",
      placeholder: "Add a task...",
      maxLength: 140,
      "aria-label": "Add a new task",
    });
    const addBtn = createEl(doc, "button", {
      type: "button",
      className: "mozaika-tasks-add-btn",
      textContent: "+",
      "aria-label": "Add task",
      title: "Add task",
    });

    const addTaskFromInput = () => {
      const text = String(addInput.value ?? "").trim();
      if (!text) return;
      const newTask = {
        id: `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        text: text.slice(0, 140),
        done: false,
      };
      items = [...items, newTask];
      addInput.value = "";
      renderTaskList();
      commitTasks(true);
    };

    guardEditableEl(addInput);
    guardEditableEl(addBtn);
    addInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        addTaskFromInput();
      }
    });
    addBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      addTaskFromInput();
    });

    const addRow = createEl(doc, "div", { className: "mozaika-tasks-add-row" }, [
      addInput,
      addBtn,
    ]);
    root.appendChild(addRow);
  }

  renderTaskList();
  bodyHost.replaceChildren(root);

  const entry = {
    kind: "tasks",
    instance,
    containerEl: card,
    bodyHost,
    flush() {
      if (!isPreview && !disposed && (dirty || saveTimer !== null)) {
        commitTasks(true);
      }
    },
    cleanup() {
      this.flush();
      disposed = true;
      if (saveTimer !== null) {
        win.clearTimeout(saveTimer);
        saveTimer = null;
      }
      restoreCardDrag();
    },
  };
  this._mounted.set(instance.id, entry);
  return entry;
};

// =============================================================================
// Dynamic Material You Widget Settings Modal (#mozaika-widget-settings-modal)
// =============================================================================

WidgetManager.prototype._ensureSettingsModalElements = function (doc) {
  if (!this._settingsBackdropEl) {
    this._settingsBackdropEl = doc.getElementById("mozaika-widget-settings-backdrop");
  }
  if (!this._settingsModalEl) {
    this._settingsModalEl = doc.getElementById("mozaika-widget-settings-modal");
  }

  if (!this._settingsBackdropEl) {
    this._settingsBackdropEl = createEl(doc, "div", {
      id: "mozaika-widget-settings-backdrop",
      className: "mozaika-modal-backdrop",
      hidden: true,
    });
    doc.body.appendChild(this._settingsBackdropEl);
    this._ownsSettingsModal = true;
  }

  if (!this._settingsModalEl) {
    this._settingsModalEl = createEl(doc, "div", {
      id: "mozaika-widget-settings-modal",
      className: "mozaika-widget-settings-modal",
      role: "dialog",
      "aria-modal": "true",
    });
    this._settingsBackdropEl.appendChild(this._settingsModalEl);
  }

  if (!this._settingsBackdropEl._mozaikaBoundBackdrop) {
    this._settingsBackdropEl._mozaikaBoundBackdrop = true;
    this._settingsBackdropEl.addEventListener("mousedown", (e) => {
      if (e.target === this._settingsBackdropEl) {
        this.closeSettingsModal();
      }
    });
  }

  return {
    backdrop: this._settingsBackdropEl,
    modal: this._settingsModalEl,
  };
};

WidgetManager.prototype._onModalKeyDown = function (e) {
  if (e.key === "Escape" && this._modalInstance) {
    e.preventDefault();
    this.closeSettingsModal();
  }
};

WidgetManager.prototype.closeSettingsModal = function () {
  const doc = this._settingsBackdropEl?.ownerDocument || (typeof document !== "undefined" ? document : null);
  if (doc) {
    doc.removeEventListener("keydown", this._boundOnModalKeyDown);
  }
  if (this._settingsBackdropEl) {
    this._settingsBackdropEl.hidden = true;
    this._settingsBackdropEl.classList.remove("open");
  }
  if (this._settingsModalEl) {
    this._settingsModalEl.hidden = true;
    this._settingsModalEl.classList.remove("open");
  }
  this._modalInstance = null;
};

WidgetManager.prototype.openSettingsModal = function (rawInstance, options = {}) {
  if (this._destroyed || !rawInstance) return;
  const doc = this._settingsBackdropEl?.ownerDocument || document;
  const mountedEntry = rawInstance.id ? this._mounted.get(rawInstance.id) : null;
  const mergedRaw = mountedEntry?.instance
    ? {
        ...mountedEntry.instance,
        ...rawInstance,
        settings: rawInstance.settings ?? mountedEntry.instance.settings,
      }
    : rawInstance;
  const def = this.getWidgetDefinition(mergedRaw.widgetId);
  const instance = normalizeInstance(mergedRaw, def);
  this._modalInstance = instance;

  if (typeof this.callbacks.onOpenSettingsModal === "function") {
    try {
      this.callbacks.onOpenSettingsModal(instance);
    } catch (_) {}
  }

  const { backdrop, modal } = this._ensureSettingsModalElements(doc);
  modal.replaceChildren();

  const closeBtn = createEl(doc, "button", {
    id: "mozaika-widget-settings-close",
    type: "button",
    className: "mozaika-modal-close-btn",
    "aria-label": "Close settings",
    textContent: "✕",
  });
  closeBtn.addEventListener("click", () => this.closeSettingsModal());

  const header = createEl(doc, "div", { className: "mozaika-modal-header" }, [
    createEl(doc, "div", { className: "mozaika-modal-title-group" }, [
      createEl(doc, "h2", {
        className: "mozaika-modal-title",
        textContent: def?.name || "Widget Settings",
      }),
      createEl(doc, "span", {
        className: "mozaika-modal-subtitle",
        textContent: def?.builtin ? "Built-in Widget" : `v${def?.version || "1.0.0"} · ${def?.author || "Community"}`,
      }),
    ]),
    closeBtn,
  ]);

  const body = createEl(doc, "div", { className: "mozaika-modal-body" });

  const commitSettings = (patch) => {
    instance.settings = { ...instance.settings, ...patch };
    this.updateWidget(instance);
    if (typeof this.callbacks.onUpdateWidgetSettings === "function") {
      try {
        this.callbacks.onUpdateWidgetSettings(instance.id, { ...instance.settings });
      } catch (_) {}
    }
  };

  // 1. Size Selector (Preset chips + arbitrary Columns × Rows custom steppers)
  const rawSupported = def?.supportedSizes?.length ? def.supportedSizes : ALL_GRID_SIZES;
  const supported = Array.from(new Set(rawSupported));
  const sizeRow = createEl(doc, "div", { className: "mozaika-size-selector" });
  const sizeBtns = [];

  const colValueEl = createEl(doc, "span", {
    className: "mozaika-size-step-val",
    textContent: String(instance.colSpan || 2),
  });
  const rowValueEl = createEl(doc, "span", {
    className: "mozaika-size-step-val",
    textContent: String(instance.rowSpan || 1),
  });
  const currentSizeBadge = createEl(doc, "span", {
    className: "mozaika-settings-range-value",
    textContent: instance.size,
  });

  const syncSizeUi = () => {
    const curSize = formatSizeString(instance.colSpan, instance.rowSpan);
    instance.size = curSize;
    colValueEl.textContent = String(instance.colSpan);
    rowValueEl.textContent = String(instance.rowSpan);
    currentSizeBadge.textContent = curSize;
    for (const b of sizeBtns) {
      const active = b.dataset?.size === curSize;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", active ? "true" : "false");
    }
  };

  const requestWidgetResize = (nextColSpan, nextRowSpan) => {
    const targetC = Math.max(1, Math.min(16, Math.round(Number(nextColSpan) || 1)));
    const targetR = Math.max(1, Math.min(12, Math.round(Number(nextRowSpan) || 1)));
    const nextSizeStr = formatSizeString(targetC, targetR);
    if (targetC === instance.colSpan && targetR === instance.rowSpan) return;

    const applyAcceptedResize = (committed) => {
      const finalC = Math.max(1, Number(committed?.colSpan) || targetC);
      const finalR = Math.max(1, Number(committed?.rowSpan) || targetR);
      instance.colSpan = finalC;
      instance.rowSpan = finalR;
      instance.size = formatSizeString(finalC, finalR);
      syncSizeUi();
      this.updateWidget(instance);
    };

    if (typeof this.callbacks.onResizeWidget === "function") {
      let res;
      try {
        res = this.callbacks.onResizeWidget(instance.id, {
          colSpan: targetC,
          rowSpan: targetR,
          size: nextSizeStr,
        });
      } catch (_) {
        return;
      }
      if (res && typeof res.then === "function") {
        res
          .then((resolved) => {
            if (resolved !== false) applyAcceptedResize(resolved);
          })
          .catch(() => {});
        return;
      }
      if (res === false) {
        return;
      }
      applyAcceptedResize(res);
      return;
    }

    applyAcceptedResize();
  };

  for (const sz of supported) {
    const isSelected = sz === instance.size;
    const btn = createEl(doc, "button", {
      type: "button",
      className: `mozaika-size-chip${isSelected ? " active" : ""}`,
      "aria-pressed": isSelected ? "true" : "false",
      dataset: { size: sz },
      textContent: sz,
    });
    btn.addEventListener("click", () => {
      const parsed = parseSizeString(sz, instance.colSpan, instance.rowSpan);
      requestWidgetResize(parsed.colSpan, parsed.rowSpan);
    });
    sizeBtns.push(btn);
    sizeRow.appendChild(btn);
  }

  const makeSpanStepper = (labelText, getVal, deltaApply) => {
    const minusBtn = createEl(doc, "button", {
      type: "button",
      className: "mozaika-size-step-btn",
      "aria-label": `Decrease ${labelText}`,
      textContent: "−",
    });
    const plusBtn = createEl(doc, "button", {
      type: "button",
      className: "mozaika-size-step-btn",
      "aria-label": `Increase ${labelText}`,
      textContent: "+",
    });
    minusBtn.addEventListener("click", () => deltaApply(-1));
    plusBtn.addEventListener("click", () => deltaApply(1));
    return createEl(doc, "div", { className: "mozaika-size-stepper" }, [
      createEl(doc, "span", { className: "mozaika-size-step-label", textContent: labelText }),
      createEl(doc, "div", { className: "mozaika-size-step-controls" }, [
        minusBtn,
        getVal,
        plusBtn,
      ]),
    ]);
  };

  const customSizeRow = createEl(doc, "div", { className: "mozaika-size-custom-row" }, [
    makeSpanStepper("Cols", colValueEl, (d) =>
      requestWidgetResize((instance.colSpan || 1) + d, instance.rowSpan || 1)
    ),
    createEl(doc, "span", { className: "mozaika-size-custom-x", textContent: "×" }),
    makeSpanStepper("Rows", rowValueEl, (d) =>
      requestWidgetResize(instance.colSpan || 1, (instance.rowSpan || 1) + d)
    ),
  ]);

  body.appendChild(
    createEl(doc, "div", { className: "mozaika-settings-field" }, [
      createEl(doc, "div", { className: "mozaika-settings-range-head" }, [
        createEl(doc, "div", { className: "mozaika-settings-label", textContent: "Widget Size" }),
        currentSizeBadge,
      ]),
      sizeRow,
      customSizeRow,
    ])
  );

  // 2. Dynamic Settings Schema Controls
  let focusTargetEl = null;
  const schemaEntries = normalizeSchemaEntries(def?.settingsSchema);
  for (const field of schemaEntries) {
    const fieldEl = createEl(doc, "div", {
      className: "mozaika-settings-field",
      dataset: { key: field.key, type: field.type },
    });

    if (field.type === "boolean" || field.type === "toggle" || field.type === "checkbox") {
      let checked = Boolean(instance.settings[field.key]);
      const switchBtn = createEl(
        doc,
        "button",
        {
          type: "button",
          role: "switch",
          className: `mozaika-m3-switch${checked ? " checked" : ""}`,
          "aria-checked": checked ? "true" : "false",
          "aria-label": field.label,
        },
        [createEl(doc, "span", { className: "mozaika-m3-switch-thumb" })]
      );
      switchBtn.addEventListener("click", () => {
        checked = !checked;
        switchBtn.classList.toggle("checked", checked);
        switchBtn.setAttribute("aria-checked", checked ? "true" : "false");
        commitSettings({ [field.key]: checked });
      });

      const row = createEl(doc, "div", { className: "mozaika-settings-toggle-row" }, [
        createEl(doc, "div", { className: "mozaika-settings-label-col" }, [
          createEl(doc, "span", { className: "mozaika-settings-label", textContent: field.label }),
          field.description
            ? createEl(doc, "span", { className: "mozaika-settings-desc", textContent: field.description })
            : null,
        ]),
        switchBtn,
      ]);
      fieldEl.appendChild(row);
    } else if (field.type === "city-picker" || field.type === "location") {
      fieldEl.appendChild(
        createEl(doc, "div", { className: "mozaika-settings-label", textContent: field.label })
      );
      if (field.description) {
        fieldEl.appendChild(
          createEl(doc, "div", { className: "mozaika-settings-desc", textContent: field.description })
        );
      }

      const currentLoc = extractWeatherLocation(instance.settings);
      const currentLocPill = createEl(doc, "div", {
        className: "mozaika-weather-current-loc",
        textContent: currentLoc
          ? `Selected: ${currentLoc.name}${currentLoc.admin1 ? ", " + currentLoc.admin1 : ""}${currentLoc.country ? " · " + currentLoc.country : ""}`
          : "No location configured",
      });

      const cityInput = createEl(doc, "input", {
        id: "mozaika-weather-city-input",
        type: "text",
        className: "mozaika-m3-input",
        placeholder: "Search city (e.g. Sofia, Tokyo, Berlin)...",
        autocomplete: "off",
      });
      focusTargetEl = cityInput;

      const searchBtn = createEl(doc, "button", {
        type: "button",
        className: "mozaika-weather-search-btn",
        textContent: "Search",
      });

      const autoDetectBtn = createEl(doc, "button", {
        type: "button",
        className: "mozaika-weather-autodetect-btn",
        textContent: "Auto-Detect Location",
      });

      const resultsBox = createEl(doc, "div", {
        className: "mozaika-weather-city-results",
        hidden: true,
      });

      const applyLocation = (city) => {
        const cleanLoc = {
          name: city.name,
          admin1: city.admin1 || "",
          country: city.country || "",
          lat: city.lat,
          lon: city.lon,
        };
        currentLocPill.textContent = `Selected: ${cleanLoc.name}${cleanLoc.admin1 ? ", " + cleanLoc.admin1 : ""}${cleanLoc.country ? " · " + cleanLoc.country : ""}`;
        resultsBox.hidden = true;
        resultsBox.replaceChildren();
        commitSettings({
          [field.key]: cleanLoc,
          cityName: cleanLoc.name,
          lat: cleanLoc.lat,
          lon: cleanLoc.lon,
        });
      };

      const runCitySearch = async () => {
        const q = cityInput.value.trim();
        if (!q || typeof this.bridge?.request !== "function") return;
        searchBtn.disabled = true;
        resultsBox.hidden = false;
        resultsBox.replaceChildren(
          createEl(doc, "div", { className: "mozaika-weather-city-status", textContent: "Searching..." })
        );
        try {
          const res = await this.bridge.request("WeatherSearchCity", { query: q });
          const rawList = Array.isArray(res) ? res : res?.results || [];
          const cities = rawList.map(normalizeCityResult).filter(Boolean);
          resultsBox.replaceChildren();
          if (!cities.length) {
            resultsBox.appendChild(
              createEl(doc, "div", { className: "mozaika-weather-city-status", textContent: "No cities found" })
            );
            return;
          }
          for (const c of cities.slice(0, 6)) {
            const label = [c.name, c.admin1, c.country].filter(Boolean).join(", ");
            const itemBtn = createEl(doc, "button", {
              type: "button",
              className: "mozaika-weather-city-item",
              textContent: label,
            });
            itemBtn.addEventListener("click", () => applyLocation(c));
            resultsBox.appendChild(itemBtn);
          }
        } catch (err) {
          resultsBox.replaceChildren(
            createEl(doc, "div", {
              className: "mozaika-weather-city-status",
              textContent: err?.message || "City search failed",
            })
          );
        } finally {
          searchBtn.disabled = false;
        }
      };

      searchBtn.addEventListener("click", runCitySearch);
      cityInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          runCitySearch();
        }
      });

      autoDetectBtn.addEventListener("click", async () => {
        if (typeof this.bridge?.request !== "function") return;
        autoDetectBtn.disabled = true;
        autoDetectBtn.textContent = "Detecting...";
        try {
          const res = await this.bridge.request("WeatherAutoDetect", {});
          const city = normalizeCityResult(res?.location || res);
          if (city) {
            applyLocation(city);
          } else {
            currentLocPill.textContent = "Could not detect location";
          }
        } catch (err) {
          currentLocPill.textContent = err?.message || "Auto-detect failed";
        } finally {
          autoDetectBtn.disabled = false;
          autoDetectBtn.textContent = "Auto-Detect Location";
        }
      });

      const picker = createEl(doc, "div", { className: "mozaika-weather-picker" }, [
        currentLocPill,
        createEl(doc, "div", { className: "mozaika-weather-search-row" }, [cityInput, searchBtn]),
        autoDetectBtn,
        resultsBox,
      ]);
      fieldEl.appendChild(picker);
    } else if (field.type === "select" || field.type === "enum") {
      fieldEl.appendChild(
        createEl(doc, "label", { className: "mozaika-settings-label", textContent: field.label })
      );
      const curVal = String(instance.settings[field.key] ?? field.options[0]?.value ?? "");

      if (field.key === "clockStyle" || field.key === "clockFont") {
        const grid = createEl(doc, "div", {
          className: `mozaika-clock-option-grid mozaika-clock-option-grid-${field.key === "clockStyle" ? "style" : "font"}`,
        });
        const cardBtns = [];
        for (const opt of field.options) {
          const active = opt.value === curVal;
          let previewEl;
          if (field.key === "clockStyle" && opt.value === "analog") {
            previewEl = createEl(doc, "span", {
              className: "mozaika-clock-option-preview",
              dataset: { clockStyle: "analog" },
            }, [
              createSvgEl(doc, "svg", {
                class: "mozaika-clock-option-analog-svg",
                viewBox: "0 0 36 36",
                "aria-hidden": "true",
              }, [
                createSvgEl(doc, "circle", { cx: "18", cy: "18", r: "14", fill: "none", stroke: "currentColor", "stroke-width": "1.6", opacity: "0.75" }),
                createSvgEl(doc, "line", { x1: "18", y1: "18", x2: "18", y2: "10", stroke: "currentColor", "stroke-width": "2.2", "stroke-linecap": "round" }),
                createSvgEl(doc, "line", { x1: "18", y1: "18", x2: "25", y2: "18", stroke: "var(--mozaika-home-accent-text, currentColor)", "stroke-width": "1.8", "stroke-linecap": "round" }),
                createSvgEl(doc, "circle", { cx: "18", cy: "18", r: "1.8", fill: "currentColor" }),
              ]),
            ]);
          } else if (field.key === "clockStyle" && opt.value === "stacked") {
            previewEl = createEl(doc, "span", {
              className: "mozaika-clock-option-preview",
              dataset: { clockStyle: "stacked" },
            }, [
              createEl(doc, "span", { className: "mozaika-clock-opt-h", textContent: "12" }),
              createEl(doc, "span", { className: "mozaika-clock-opt-m", textContent: "45" }),
            ]);
          } else if (field.key === "clockStyle" && opt.value === "flip") {
            previewEl = createEl(doc, "span", {
              className: "mozaika-clock-option-preview",
              dataset: { clockStyle: "flip" },
            }, [
              createEl(doc, "span", { className: "mozaika-clock-opt-tile", textContent: "12" }),
              createEl(doc, "span", { className: "mozaika-clock-opt-tile", textContent: "45" }),
            ]);
          } else {
            previewEl = createEl(doc, "span", {
              className: "mozaika-clock-option-preview",
              dataset:
                field.key === "clockStyle"
                  ? { clockStyle: opt.value }
                  : { clockFont: opt.value },
            }, [
              createEl(doc, "span", { className: "mozaika-clock-opt-h", textContent: "12" }),
              createEl(doc, "span", { className: "mozaika-clock-opt-c", textContent: ":" }),
              createEl(doc, "span", { className: "mozaika-clock-opt-m", textContent: "45" }),
            ]);
          }

          const b = createEl(
            doc,
            "button",
            {
              type: "button",
              className: `mozaika-clock-option-card${active ? " active" : ""}`,
              "aria-pressed": active ? "true" : "false",
              dataset: { value: opt.value },
            },
            [
              previewEl,
              createEl(doc, "span", {
                className: "mozaika-clock-option-label",
                textContent: opt.label,
              }),
            ]
          );
          b.addEventListener("click", () => {
            for (const other of cardBtns) {
              const isAct = other === b;
              other.classList.toggle("active", isAct);
              other.setAttribute("aria-pressed", isAct ? "true" : "false");
            }
            commitSettings({ [field.key]: opt.value });
          });
          cardBtns.push(b);
          grid.appendChild(b);
        }
        fieldEl.appendChild(grid);
      } else if (field.options.length > 0 && field.options.length <= 4) {
        const seg = createEl(doc, "div", { className: "mozaika-m3-segmented" });
        const segBtns = [];
        for (const opt of field.options) {
          const active = opt.value === curVal;
          const b = createEl(doc, "button", {
            type: "button",
            className: `mozaika-m3-seg-btn${active ? " active" : ""}`,
            "aria-pressed": active ? "true" : "false",
            textContent: opt.label,
          });
          b.addEventListener("click", () => {
            for (const other of segBtns) {
              const isAct = other === b;
              other.classList.toggle("active", isAct);
              other.setAttribute("aria-pressed", isAct ? "true" : "false");
            }
            commitSettings({ [field.key]: opt.value });
          });
          segBtns.push(b);
          seg.appendChild(b);
        }
        fieldEl.appendChild(seg);
      } else {
        const sel = createEl(
          doc,
          "select",
          { className: "mozaika-m3-select" },
          field.options.map((opt) =>
            createEl(doc, "option", {
              value: opt.value,
              textContent: opt.label,
            })
          )
        );
        sel.value = curVal;
        sel.addEventListener("change", () => {
          commitSettings({ [field.key]: sel.value });
        });
        fieldEl.appendChild(sel);
      }
    } else if (field.type === "range") {
      const minVal = field.min !== undefined ? Number(field.min) : 0;
      const maxVal = field.max !== undefined ? Number(field.max) : 100;
      const stepVal = field.step !== undefined ? Number(field.step) : 1;
      const initVal = Number.isFinite(Number(instance.settings[field.key]))
        ? Number(instance.settings[field.key])
        : Number(field.default ?? minVal);
      const unitStr = field.unit || "";

      const valBadge = createEl(doc, "span", {
        className: "mozaika-drawer-slider-badge",
        textContent: `${initVal}${unitStr}`,
      });
      const rangeInput = createEl(doc, "input", {
        type: "range",
        className: "mozaika-drawer-slider",
        value: String(initVal),
        min: String(minVal),
        max: String(maxVal),
        step: String(stepVal),
        "aria-label": field.label,
      });
      rangeInput.addEventListener("input", () => {
        const num = Math.max(minVal, Math.min(maxVal, Number(rangeInput.value) || minVal));
        valBadge.textContent = `${num}${unitStr}`;
        if (field.key === "clockScale") {
          const mounted = this._mounted.get(instance.id);
          mounted?.containerEl?.style?.setProperty?.("--mozaika-clock-scale", String(num / 100));
          const innerRoot = mounted?.bodyHost?.querySelector?.(".mozaika-widget-clock-root");
          innerRoot?.style?.setProperty?.("--mozaika-clock-scale", String(num / 100));
        }
      });
      rangeInput.addEventListener("change", () => {
        const num = Math.max(minVal, Math.min(maxVal, Number(rangeInput.value) || minVal));
        valBadge.textContent = `${num}${unitStr}`;
        commitSettings({ [field.key]: num });
      });

      const sliderCard = createEl(doc, "div", { className: "mozaika-drawer-slider-card" }, [
        createEl(doc, "div", { className: "mozaika-drawer-slider-header" }, [
          createEl(doc, "span", { textContent: field.label }),
          valBadge,
        ]),
        rangeInput,
      ]);
      if (field.description) {
        sliderCard.appendChild(
          createEl(doc, "span", { className: "mozaika-settings-desc", textContent: field.description })
        );
      }
      fieldEl.appendChild(sliderCard);
    } else if (field.type === "number" || field.type === "integer") {
      fieldEl.appendChild(
        createEl(doc, "label", { className: "mozaika-settings-label", textContent: field.label })
      );
      const numInput = createEl(doc, "input", {
        type: "number",
        className: "mozaika-m3-input",
        value: instance.settings[field.key] ?? field.default ?? 0,
        min: field.min,
        max: field.max,
        step: field.step ?? 1,
      });
      numInput.addEventListener("change", () => {
        let num = Number(numInput.value);
        if (!Number.isFinite(num)) return;
        if (field.min !== undefined) num = Math.max(Number(field.min), num);
        if (field.max !== undefined) num = Math.min(Number(field.max), num);
        numInput.value = String(num);
        commitSettings({ [field.key]: num });
      });
      fieldEl.appendChild(numInput);
    } else if (field.type === "color") {
      fieldEl.appendChild(
        createEl(doc, "label", { className: "mozaika-settings-label", textContent: field.label })
      );
      const initColor = String(instance.settings[field.key] || "#818cf8");
      const colorVal = createEl(doc, "span", {
        className: "mozaika-color-value",
        textContent: initColor,
      });
      const colorInput = createEl(doc, "input", {
        type: "color",
        className: "mozaika-m3-color",
        value: initColor,
      });
      colorInput.addEventListener("input", () => {
        colorVal.textContent = colorInput.value;
        commitSettings({ [field.key]: colorInput.value });
      });
      fieldEl.appendChild(
        createEl(doc, "div", { className: "mozaika-m3-color-row" }, [colorInput, colorVal])
      );
    } else {
      // text / string
      fieldEl.appendChild(
        createEl(doc, "label", { className: "mozaika-settings-label", textContent: field.label })
      );
      const textInput = createEl(doc, "input", {
        type: "text",
        className: "mozaika-m3-input",
        value: instance.settings[field.key] ?? "",
        placeholder: field.placeholder || "",
      });
      textInput.addEventListener("input", () => {
        commitSettings({ [field.key]: textInput.value });
      });
      fieldEl.appendChild(textInput);
    }

    body.appendChild(fieldEl);
  }

  // 3. Community widget permissions summary
  if (def && !def.builtin) {
    const permsChildren = [
      createEl(doc, "div", { className: "mozaika-settings-label", textContent: "Sandbox Permissions" }),
    ];
    if (def.allowedDomains?.length) {
      permsChildren.push(
        createEl(
          doc,
          "div",
          { className: "mozaika-widget-permissions-box" },
          def.allowedDomains.map((dom) =>
            createEl(doc, "span", { className: "mozaika-widget-perm-chip", textContent: dom })
          )
        )
      );
    } else {
      permsChildren.push(
        createEl(doc, "div", {
          className: "mozaika-settings-desc",
          textContent: "Isolated offline sandbox (no external network access).",
        })
      );
    }
    body.appendChild(createEl(doc, "div", { className: "mozaika-settings-field" }, permsChildren));
  }

  // Footer
  const removeBtn = createEl(doc, "button", {
    type: "button",
    className: "mozaika-settings-remove-btn",
    textContent: "Remove Widget",
  });
  removeBtn.addEventListener("click", () => {
    const targetId = instance.id;
    this.closeSettingsModal();
    this.unmountWidget(targetId);
    if (typeof this.callbacks.onRemoveWidget === "function") {
      try {
        this.callbacks.onRemoveWidget(targetId);
      } catch (_) {}
    }
  });

  const doneBtn = createEl(doc, "button", {
    type: "button",
    className: "mozaika-settings-done-btn",
    textContent: "Done",
  });
  doneBtn.addEventListener("click", () => this.closeSettingsModal());

  const footer = createEl(doc, "div", { className: "mozaika-modal-footer" }, [removeBtn, doneBtn]);

  modal.appendChild(header);
  modal.appendChild(body);
  modal.appendChild(footer);

  backdrop.hidden = false;
  backdrop.classList.add("open");
  modal.hidden = false;
  modal.classList.add("open");

  doc.addEventListener("keydown", this._boundOnModalKeyDown);

  if (options.focusCitySearch && focusTargetEl) {
    focusTargetEl.focus();
  } else {
    closeBtn.focus();
  }
};

// =============================================================================
// Built-in Widget 6: Search Bar ("builtin:search")
// =============================================================================

WidgetManager.prototype._mountSearchWidget = function (doc, card, bodyHost, instance, options = {}) {
  const settings = instance.settings || {};
  const isPreview = Boolean(options.preview);
  const transparent = settings.transparentContainer !== false;
  const showQuickStrip = settings.showQuickStrip !== false;

  if (card.dataset) {
    card.dataset.noContainer = transparent ? "true" : "false";
    delete card.dataset.searchOpen;
  }

  bodyHost.replaceChildren();

  if (isPreview) {
    const previewWrap = createEl(doc, "div", { className: "mozaika-search-widget-preview" }, [
      createEl(doc, "div", { className: "mozaika-search-widget-preview-pill" }, [
        createEl(doc, "span", { className: "mozaika-search-widget-preview-dot" }),
        createEl(doc, "span", {
          className: "mozaika-search-widget-preview-text",
          textContent: "Search web, tabs & bookmarks…",
        }),
        createEl(doc, "span", { className: "mozaika-search-widget-preview-btn" }),
      ]),
    ]);
    bodyHost.appendChild(previewWrap);
    const entry = {
      id: instance.id,
      kind: "search",
      instance,
      containerEl: card,
      bodyHost,
      controller: null,
      cleanup: () => {
        bodyHost.replaceChildren();
      },
    };
    this._mounted.set(instance.id, entry);
    return entry;
  }

  const mountEl = createEl(doc, "div", {
    className: "mozaika-search-widget-mount",
    dataset: { instanceId: instance.id },
  });
  bodyHost.appendChild(mountEl);

  const ctx = this._searchContext || {};
  const engines = typeof ctx.getEngines === "function" ? ctx.getEngines() : [];
  const currentEngine = typeof ctx.getCurrentEngine === "function" ? ctx.getCurrentEngine() : null;

  const controller = mountSearchBar(mountEl, this.bridge, {
    engines,
    currentEngine,
    isWidget: true,
    showQuickStrip,
    onBeforeNavigate: ctx.onBeforeNavigate || null,
    getHomeItems: ctx.getHomeItems || null,
    onDropdownToggle: (isOpen) => {
      if (card.dataset) {
        if (isOpen) card.dataset.searchOpen = "true";
        else delete card.dataset.searchOpen;
      }
      const pageEl = card.closest?.(".mozaika-home-page");
      if (pageEl?.dataset) {
        if (isOpen) pageEl.dataset.searchOpen = "true";
        else delete pageEl.dataset.searchOpen;
      }
      if (typeof ctx.onDropdownToggle === "function") {
        ctx.onDropdownToggle(isOpen, instance.id);
      }
    },
  });

  const entry = {
    id: instance.id,
    kind: "search",
    instance,
    containerEl: card,
    bodyHost,
    controller,
    cleanup: () => {
      if (card.dataset) delete card.dataset.searchOpen;
      const pageEl = card.closest?.(".mozaika-home-page");
      if (pageEl?.dataset) delete pageEl.dataset.searchOpen;
      try {
        controller?.destroy?.();
      } catch (_) {}
      bodyHost.replaceChildren();
    },
  };
  this._mounted.set(instance.id, entry);
  return entry;
};

WidgetManager.prototype.focusSearchWidget = function (preferredPageIndex = null) {
  let fallbackEntry = null;
  for (const entry of this._mounted.values()) {
    if (entry.kind !== "search" || !entry.controller) continue;
    if (!fallbackEntry) fallbackEntry = entry;
    const pIdx = Number(entry.containerEl?.dataset?.pageIndex);
    if (preferredPageIndex === null || pIdx === preferredPageIndex) {
      entry.controller.focus();
      return true;
    }
  }
  if (fallbackEntry?.controller) {
    fallbackEntry.controller.focus();
    return true;
  }
  return false;
};

WidgetManager.prototype.closeSearchDropdowns = function () {
  for (const entry of this._mounted.values()) {
    if (entry.kind === "search" && entry.controller) {
      try {
        entry.controller.closeDropdown();
      } catch (_) {}
    }
  }
};

WidgetManager.prototype.updateSearchEngines = function (payload) {
  for (const entry of this._mounted.values()) {
    if (entry.kind === "search" && entry.controller) {
      try {
        entry.controller.updateEngines(payload);
      } catch (_) {}
    }
  }
};

WidgetManager.prototype.destroy = function () {
  if (this._destroyed) return;
  this._destroyed = true;
  this.closeSettingsModal();
  this.unmountAll();
  this._weatherCache.clear();
  if (typeof window !== "undefined") {
    window.removeEventListener("message", this._boundOnWindowMessage);
  }
  if (typeof this._unsubBridge === "function") {
    try {
      this._unsubBridge();
    } catch (_) {}
    this._unsubBridge = null;
  }
  if (this._ownsSettingsModal && this._settingsBackdropEl) {
    this._settingsBackdropEl.remove();
  }
};

export function createWidgetManager(bridgeOrOptions, maybeCallbacks) {
  return new WidgetManager(bridgeOrOptions, maybeCallbacks);
}
