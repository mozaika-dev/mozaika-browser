/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * MozaikaHomeWidgetHost.sys.mjs
 *
 * Host service for Mozaika Android Home Screen built-in Weather (Open-Meteo +
 * explicit opt-in ipwho.is) and Sandboxed Community Widgets (.mzwidget/.zip/html).
 *
 * Handles:
 *  - Zip/HTML widget import into ProfD/mozaika-widgets/<id>/ via Ci.nsIZipReader
 *  - Manifest validation, domain allowlisting, and HTTPS-only WidgetFetch proxy
 *  - Privacy-first Open-Meteo city search, 15-min cached forecasts, and opt-in geolocation
 */

const lazyTimer = {};
if (typeof setTimeout !== "function" && typeof ChromeUtils !== "undefined" && ChromeUtils.defineESModuleGetters) {
  try {
    ChromeUtils.defineESModuleGetters(lazyTimer, {
      setTimeout: "resource://gre/modules/Timer.sys.mjs",
      clearTimeout: "resource://gre/modules/Timer.sys.mjs",
    });
  } catch (_) {}
}

function hostSetTimeout(fn, ms) {
  const st = typeof setTimeout === "function" ? setTimeout : lazyTimer.setTimeout;
  return typeof st === "function" ? st(fn, ms) : null;
}

function hostClearTimeout(id) {
  if (id == null) return;
  const ct = typeof clearTimeout === "function" ? clearTimeout : lazyTimer.clearTimeout;
  if (typeof ct === "function") ct(id);
}

const MAX_WIDGET_GRID_COLS = 16;
const MAX_WIDGET_GRID_ROWS = 12;

export function isValidWidgetSize(sizeStr) {
  const m = String(sizeStr || "")
    .trim()
    .match(/^(\d+)x(\d+)$/i);
  if (!m) return false;
  const cols = parseInt(m[1], 10);
  const rows = parseInt(m[2], 10);
  return (
    cols >= 1 &&
    cols <= MAX_WIDGET_GRID_COLS &&
    rows >= 1 &&
    rows <= MAX_WIDGET_GRID_ROWS
  );
}

const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 15 * 1024 * 1024;
const MAX_SINGLE_FILE_BYTES = 4 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 200;
const MAX_FETCH_RESPONSE_BYTES = 2 * 1024 * 1024;
const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10000;

const TEXT_EXTENSIONS = new Set([
  ".html",
  ".htm",
  ".js",
  ".mjs",
  ".css",
  ".json",
  ".svg",
  ".txt",
  ".md",
]);

const MIME_BY_EXT = {
  ".html": "text/html",
  ".htm": "text/html",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
};

const FORBIDDEN_HEADER_PREFIXES = ["proxy-", "sec-"];
const FORBIDDEN_HEADERS = new Set([
  "cookie",
  "cookie2",
  "host",
  "origin",
  "referer",
  "connection",
  "content-length",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

export function sanitizeWidgetId(rawId) {
  const cleaned = String(rawId || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[._-]+|[._-]+$/g, "");
  if (!cleaned || cleaned.length < 2 || cleaned.length > 64) {
    return "";
  }
  if (cleaned.includes("..") || cleaned.startsWith("builtin")) {
    return "";
  }
  return cleaned;
}

export function sanitizeRelativeEntryPath(entryPath) {
  const norm = String(entryPath || "").replace(/\\/g, "/").trim();
  if (!norm || norm.startsWith("/") || norm.includes("\0") || norm.includes(":")) {
    return "";
  }
  const parts = norm.split("/").filter(Boolean);
  if (parts.length === 0) return "";
  for (const part of parts) {
    if (part === "." || part === "..") {
      return "";
    }
  }
  return parts.join("/");
}

function getFileExt(filePath) {
  const idx = filePath.lastIndexOf(".");
  return idx >= 0 ? filePath.slice(idx).toLowerCase() : "";
}

export function normalizeAllowedDomain(entry) {
  let host = String(entry || "").trim().toLowerCase();
  if (!host) return "";
  if (host.includes("://") || host.includes("/") || host.includes("?") || host.includes("#") || host.includes("@")) {
    return "";
  }
  // Reject ports and bare wildcards
  if (host.includes(":") || host === "*" || host === "*.") {
    return "";
  }
  const isWildcard = host.startsWith("*.");
  const bare = isWildcard ? host.slice(2) : host;
  if (!bare || bare.includes("*") || !bare.includes(".") || bare.startsWith(".") || bare.endsWith(".")) {
    return "";
  }
  if (!/^[a-z0-9.-]+$/.test(bare)) {
    return "";
  }
  if (isPrivateOrLocalHostname(bare)) {
    return "";
  }
  return isWildcard ? `*.${bare}` : bare;
}

export function isPrivateOrLocalHostname(hostname) {
  const host = String(hostname || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (
    host === "localhost" ||
    host === "localhost.localdomain" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "0.0.0.0" ||
    host === "::" ||
    host === "::1"
  ) {
    return true;
  }

  // IPv4 private / loopback / link-local / CGNAT / multicast checks
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }

  // Numeric/hex IPv4 obfuscation (e.g. 2130706433 or 0x7f000001)
  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) {
    return true;
  }

  // IPv6 unique-local / link-local / mapped v4
  if (host.includes(":")) {
    if (
      host.startsWith("fc") ||
      host.startsWith("fd") ||
      host.startsWith("fe80") ||
      host.startsWith("::ffff:")
    ) {
      return true;
    }
  }

  return false;
}

export function isDomainMatch(hostname, allowedDomains) {
  const host = String(hostname || "").trim().toLowerCase();
  if (!host || !Array.isArray(allowedDomains) || allowedDomains.length === 0) {
    return false;
  }
  for (const rawRule of allowedDomains) {
    const rule = normalizeAllowedDomain(rawRule);
    if (!rule) continue;
    if (rule.startsWith("*.")) {
      const suffix = rule.slice(1); // ".example.com"
      if (host.endsWith(suffix) && host.length > suffix.length) {
        return true;
      }
    } else if (host === rule) {
      return true;
    }
  }
  return false;
}

export function isFetchUrlAllowed(urlStr, allowedDomains) {
  let parsed;
  try {
    parsed = new URL(String(urlStr || ""));
  } catch (_) {
    return { allowed: false, reason: "Invalid URL" };
  }

  if (parsed.protocol !== "https:") {
    return { allowed: false, reason: `Only https:// URLs are allowed (got ${parsed.protocol})` };
  }
  if (parsed.username || parsed.password) {
    return { allowed: false, reason: "Credentials in URL are not allowed" };
  }
  const hostname = parsed.hostname.toLowerCase();
  if (isPrivateOrLocalHostname(hostname)) {
    return { allowed: false, reason: `Private or local host ${hostname} is blocked` };
  }
  if (!isDomainMatch(hostname, allowedDomains)) {
    return { allowed: false, reason: `Domain ${hostname} is not in widget allowedDomains` };
  }
  return { allowed: true, url: parsed };
}

export function extractManifestFromHtml(htmlText, filename = "custom-widget.html") {
  const text = String(htmlText || "");
  let parsed = null;

  const scriptMatch = text.match(
    /<script[^>]*\bid\s*=\s*["']mozaika-widget-manifest["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (scriptMatch) {
    try {
      parsed = JSON.parse(scriptMatch[1].trim());
    } catch (_) {}
  }

  if (!parsed) {
    const metaMatch = text.match(
      /<meta[^>]*\bname\s*=\s*["']mozaika-widget["'][^>]*\bcontent\s*=\s*(["'])([\s\S]*?)\1/i
    );
    if (metaMatch) {
      try {
        const decoded = metaMatch[2]
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">");
        parsed = JSON.parse(decoded);
      } catch (_) {}
    }
  }

  if (!parsed) {
    const commentMatch = text.match(/<!--\s*mozaika-widget:\s*(\{[\s\S]*?\})\s*-->/i);
    if (commentMatch) {
      try {
        parsed = JSON.parse(commentMatch[1]);
      } catch (_) {}
    }
  }

  const baseName = String(filename || "widget")
    .replace(/\.(html?|mzwidget|zip)$/i, "")
    .trim();
  const titleMatch = text.match(/<title[^>]*>([^<]{1,80})<\/title>/i);
  const derivedName = titleMatch ? titleMatch[1].trim() : baseName || "Custom Widget";
  const slug = sanitizeWidgetId(`html-${baseName}`) || `html-widget-${Date.now().toString(36)}`;

  return parseAndValidateManifest(parsed || {}, {
    id: slug,
    name: derivedName,
    author: "Local HTML",
    version: "1.0.0",
    defaultSize: "2x2",
    supportedSizes: ["2x1", "2x2", "4x1", "4x2"],
    entry: "index.html",
  });
}

export function parseAndValidateManifest(rawManifest, fallbackMeta = {}) {
  const src = rawManifest && typeof rawManifest === "object" ? rawManifest : {};

  const id = sanitizeWidgetId(src.id || fallbackMeta.id);
  if (!id) {
    throw new Error("Invalid or missing widget manifest id");
  }

  const name = String(src.name || fallbackMeta.name || id).trim().slice(0, 80);
  if (!name) {
    throw new Error("Widget manifest name is required");
  }

  const author = String(src.author || fallbackMeta.author || "Community").trim().slice(0, 80);
  const version = String(src.version || fallbackMeta.version || "1.0.0").trim().slice(0, 32);
  const description = String(src.description || "").trim().slice(0, 240);

  const rawDefaultSize = String(src.defaultSize || fallbackMeta.defaultSize || "2x2")
    .trim()
    .toLowerCase();
  const defaultSize = isValidWidgetSize(rawDefaultSize) ? rawDefaultSize : "2x2";

  const rawSupported = Array.isArray(src.supportedSizes)
    ? src.supportedSizes
    : Array.isArray(fallbackMeta.supportedSizes)
      ? fallbackMeta.supportedSizes
      : [defaultSize];
  const supportedSet = new Set(
    rawSupported
      .map((s) => String(s || "").trim().toLowerCase())
      .filter((s) => isValidWidgetSize(s))
  );
  supportedSet.add(defaultSize);
  const supportedSizes = Array.from(supportedSet);

  const permissions = Array.isArray(src.permissions)
    ? Array.from(new Set(src.permissions.map((p) => String(p || "").trim()).filter(Boolean)))
    : [];

  const rawDomains = Array.isArray(src.allowedDomains) ? src.allowedDomains : [];
  const allowedDomains = Array.from(
    new Set(rawDomains.map((d) => normalizeAllowedDomain(d)).filter(Boolean))
  );

  let settingsSchema = [];
  if (Array.isArray(src.settingsSchema)) {
    settingsSchema = src.settingsSchema
      .filter((f) => f && typeof f === "object" && f.key)
      .map((f) => ({
        key: String(f.key).trim(),
        type: String(f.type || "text").trim(),
        label: String(f.label || f.key).trim(),
        description: f.description ? String(f.description) : undefined,
        default: f.default,
        min: typeof f.min === "number" ? f.min : undefined,
        max: typeof f.max === "number" ? f.max : undefined,
        step: typeof f.step === "number" ? f.step : undefined,
        options: Array.isArray(f.options) ? f.options : undefined,
      }));
  } else if (src.settingsSchema && typeof src.settingsSchema === "object") {
    settingsSchema = Object.entries(src.settingsSchema).map(([key, def]) => ({
      key,
      type: String(def?.type || "text"),
      label: String(def?.label || key),
      default: def?.default,
      min: typeof def?.min === "number" ? def.min : undefined,
      max: typeof def?.max === "number" ? def.max : undefined,
      options: Array.isArray(def?.options) ? def.options : undefined,
    }));
  }

  const rawEntry = String(src.entry || fallbackMeta.entry || "index.html").trim();
  const entry = sanitizeRelativeEntryPath(rawEntry) || "index.html";

  return {
    id,
    name,
    author,
    version,
    description,
    defaultSize,
    supportedSizes,
    permissions,
    allowedDomains,
    settingsSchema,
    entry,
  };
}

export function mapWmoCodeToCondition(code) {
  const c = Number(code);
  if (c === 0) return "Clear sky";
  if (c === 1) return "Mainly clear";
  if (c === 2) return "Partly cloudy";
  if (c === 3) return "Overcast";
  if (c === 45 || c === 48) return "Foggy";
  if (c >= 51 && c <= 57) return "Drizzle";
  if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return "Rain";
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return "Snow";
  if (c >= 95 && c <= 99) return "Thunderstorm";
  return "Fair";
}

function decodeBase64ToBytes(bytesBase64) {
  let clean = String(bytesBase64 || "").trim();
  const commaIdx = clean.indexOf(",");
  if (clean.startsWith("data:") && commaIdx !== -1) {
    clean = clean.slice(commaIdx + 1);
  }
  clean = clean.replace(/\s+/g, "");
  if (!clean) {
    throw new Error("Empty widget payload");
  }
  if (clean.length > Math.ceil((MAX_IMPORT_BYTES * 4) / 3) + 16) {
    throw new Error("Widget archive exceeds maximum 10 MB size");
  }
  if (typeof Buffer !== "undefined") {
    const buf = Buffer.from(clean, "base64");
    if (buf.length > MAX_IMPORT_BYTES) {
      throw new Error("Widget archive exceeds maximum 10 MB size");
    }
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const bin = atob(clean);
  if (bin.length > MAX_IMPORT_BYTES) {
    throw new Error("Widget archive exceeds maximum 10 MB size");
  }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function bytesToBase64(bytes) {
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

function createGeckoStorageAdapter() {
  return {
    getRootDir() {
      return PathUtils.join(PathUtils.profileDir, "mozaika-widgets");
    },
    joinPath(...parts) {
      return PathUtils.join(...parts);
    },
    async ensureDir(dirPath) {
      await IOUtils.makeDirectory(dirPath, { createAncestors: true, ignoreExisting: true });
    },
    async removeDir(dirPath) {
      await IOUtils.remove(dirPath, { recursive: true, ignoreAbsent: true });
    },
    async exists(filePath) {
      return IOUtils.exists(filePath);
    },
    async listSubdirs(dirPath) {
      if (!(await IOUtils.exists(dirPath))) return [];
      const children = await IOUtils.getChildren(dirPath);
      const dirs = [];
      for (const childPath of children) {
        try {
          const stat = await IOUtils.stat(childPath);
          if (stat.type === "directory") {
            dirs.push(PathUtils.filename(childPath));
          }
        } catch (_) {}
      }
      return dirs;
    },
    async listFilesRecursive(dirPath, basePrefix = "") {
      const out = [];
      if (!(await IOUtils.exists(dirPath))) return out;
      const children = await IOUtils.getChildren(dirPath);
      for (const childPath of children) {
        const name = PathUtils.filename(childPath);
        const rel = basePrefix ? `${basePrefix}/${name}` : name;
        const stat = await IOUtils.stat(childPath);
        if (stat.type === "directory") {
          out.push(...(await this.listFilesRecursive(childPath, rel)));
        } else {
          out.push(rel);
        }
      }
      return out;
    },
    async readBytes(filePath) {
      return IOUtils.read(filePath);
    },
    async readUTF8(filePath) {
      return IOUtils.readUTF8(filePath);
    },
    async writeBytes(filePath, bytes) {
      await IOUtils.write(filePath, bytes);
    },
    async writeUTF8(filePath, text) {
      await IOUtils.writeUTF8(filePath, text);
    },
    async readZipArchive(bytes) {
      const tmpPath = PathUtils.join(
        PathUtils.tempDir,
        `mozaika-import-${Date.now()}-${Math.random().toString(36).slice(2)}.zip`
      );
      await IOUtils.write(tmpPath, bytes);

      const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
      file.initWithPath(tmpPath);
      const zipReader = Cc["@mozilla.org/libjar/zip-reader;1"].createInstance(Ci.nsIZipReader);
      try {
        zipReader.open(file);
        const filesMap = new Map();
        const entries = zipReader.findEntries(null);
        let count = 0;
        let totalBytes = 0;
        while (entries.hasMore()) {
          const rawName = entries.getNext();
          if (!rawName || rawName.endsWith("/")) continue;
          const cleanName = sanitizeRelativeEntryPath(rawName);
          if (!cleanName) {
            throw new Error(`Unsafe zip entry path: ${rawName}`);
          }
          if (cleanName.startsWith("__MACOSX/") || cleanName.endsWith("/.DS_Store") || cleanName === ".DS_Store") {
            continue;
          }
          count++;
          if (count > MAX_ZIP_ENTRIES) {
            throw new Error(`Widget archive exceeds maximum ${MAX_ZIP_ENTRIES} files`);
          }
          const entry = zipReader.getEntry(rawName);
          const realSize = entry?.realSize ?? 0;
          if (realSize > MAX_SINGLE_FILE_BYTES) {
            throw new Error(`Archive entry ${cleanName} exceeds size limit`);
          }
          totalBytes += realSize;
          if (totalBytes > MAX_UNCOMPRESSED_BYTES) {
            throw new Error("Widget archive exceeds maximum uncompressed size");
          }

          const stream = zipReader.getInputStream(rawName);
          const bis = Cc["@mozilla.org/binaryinputstream;1"].createInstance(Ci.nsIBinaryInputStream);
          bis.setInputStream(stream);
          try {
            const chunks = [];
            let readTotal = 0;
            while (true) {
              const avail = bis.available();
              if (avail <= 0) break;
              const arr = bis.readByteArray(Math.min(avail, 65536));
              if (!arr || arr.length === 0) break;
              readTotal += arr.length;
              if (readTotal > MAX_SINGLE_FILE_BYTES) {
                throw new Error(`Archive entry ${cleanName} exceeds size limit`);
              }
              chunks.push(Uint8Array.from(arr));
            }
            const buf = new Uint8Array(readTotal);
            let offset = 0;
            for (const c of chunks) {
              buf.set(c, offset);
              offset += c.length;
            }
            filesMap.set(cleanName, buf);
          } finally {
            try { bis.close(); } catch (_) {}
            try { stream.close(); } catch (_) {}
          }
        }
        return filesMap;
      } finally {
        try { zipReader.close(); } catch (_) {}
        try {
          await IOUtils.remove(tmpPath, { ignoreAbsent: true });
        } catch (_) {}
      }
    },
  };
}

function unwrapSingleTopDirectory(filesMap) {
  if (filesMap.has("manifest.json")) {
    return filesMap;
  }
  const paths = Array.from(filesMap.keys());
  if (paths.length === 0) return filesMap;
  const firstSlash = paths[0].indexOf("/");
  if (firstSlash <= 0) return filesMap;
  const prefix = paths[0].slice(0, firstSlash + 1);
  if (!paths.every((p) => p.startsWith(prefix))) {
    return filesMap;
  }
  const stripped = new Map();
  for (const [p, data] of filesMap.entries()) {
    const rel = p.slice(prefix.length);
    if (rel) stripped.set(rel, data);
  }
  return stripped;
}

export function createWidgetHost({ storage = null, fetchFn = null } = {}) {
  const store = storage || createGeckoStorageAdapter();
  const doFetch = fetchFn || ((...args) => globalThis.fetch(...args));
  const weatherCache = new Map();
  const textDecoder = new TextDecoder("utf-8");
  const textEncoder = new TextEncoder();

  async function hydrateWidgetFromDir(widgetId) {
    const rootDir = store.getRootDir();
    const widgetDir = store.joinPath(rootDir, widgetId);
    const manifestPath = store.joinPath(widgetDir, "manifest.json");
    if (!(await store.exists(manifestPath))) {
      return null;
    }
    const rawManifest = JSON.parse(await store.readUTF8(manifestPath));
    const manifest = parseAndValidateManifest(rawManifest, { id: widgetId });

    const relFiles = await store.listFilesRecursive(widgetDir);
    const files = {};
    let html = "";
    for (const rel of relFiles) {
      if (rel === "manifest.json") continue;
      const abs = store.joinPath(widgetDir, ...rel.split("/"));
      const ext = getFileExt(rel);
      if (TEXT_EXTENSIONS.has(ext)) {
        const content = await store.readUTF8(abs);
        files[rel] = content;
        if (rel === manifest.entry) {
          html = content;
        }
      } else {
        const bytes = await store.readBytes(abs);
        const mime = MIME_BY_EXT[ext] || "application/octet-stream";
        files[rel] = `data:${mime};base64,${bytesToBase64(bytes)}`;
      }
    }

    if (!html && files["index.html"]) {
      html = files["index.html"];
    }
    if (!html) {
      return null;
    }

    return {
      ...manifest,
      html,
      files,
    };
  }

  async function listWidgets() {
    const rootDir = store.getRootDir();
    const dirs = await store.listSubdirs(rootDir);
    const widgets = [];
    for (const dirName of dirs) {
      const id = sanitizeWidgetId(dirName);
      if (!id) continue;
      try {
        const widget = await hydrateWidgetFromDir(id);
        if (widget) widgets.push(widget);
      } catch (err) {
        console.warn(`[MozaikaHomeWidgetHost] Failed reading widget ${dirName}:`, err);
      }
    }
    return widgets.sort((a, b) => a.name.localeCompare(b.name));
  }

  async function importWidget({ filename = "", mimeType = "", bytesBase64 = "" } = {}) {
    const bytes = decodeBase64ToBytes(bytesBase64);
    const lowerName = String(filename || "").toLowerCase();
    const isZipMagic =
      bytes.length >= 4 &&
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      bytes[2] === 0x03 &&
      bytes[3] === 0x04;
    const expectsZip = lowerName.endsWith(".mzwidget") || lowerName.endsWith(".zip");
    const expectsHtml =
      lowerName.endsWith(".html") || lowerName.endsWith(".htm") || mimeType === "text/html";

    let manifest;
    let extractedFiles;

    if (isZipMagic || expectsZip) {
      if (!isZipMagic) {
        throw new Error("Invalid .mzwidget / .zip archive header");
      }
      const rawMap = await store.readZipArchive(bytes);
      extractedFiles = unwrapSingleTopDirectory(rawMap);
      const manifestBytes = extractedFiles.get("manifest.json");
      if (!manifestBytes) {
        throw new Error("Widget archive is missing manifest.json");
      }
      let rawManifest;
      try {
        rawManifest = JSON.parse(textDecoder.decode(manifestBytes));
      } catch (e) {
        throw new Error("Invalid JSON in manifest.json: " + (e?.message || e));
      }
      manifest = parseAndValidateManifest(rawManifest);
      if (!extractedFiles.has(manifest.entry)) {
        throw new Error(`Widget archive is missing entry file: ${manifest.entry}`);
      }
    } else if (expectsHtml || !expectsZip) {
      const htmlText = textDecoder.decode(bytes);
      if (!/<[a-z!]/i.test(htmlText)) {
        throw new Error("Unsupported widget file format (expected .mzwidget, .zip, or .html)");
      }
      manifest = extractManifestFromHtml(htmlText, filename || "custom-widget.html");
      extractedFiles = new Map([["index.html", textEncoder.encode(htmlText)]]);
    } else {
      throw new Error("Unsupported widget file format");
    }

    const rootDir = store.getRootDir();
    const widgetDir = store.joinPath(rootDir, manifest.id);
    await store.ensureDir(rootDir);
    await store.removeDir(widgetDir);
    await store.ensureDir(widgetDir);

    for (const [relPath, fileBytes] of extractedFiles.entries()) {
      if (relPath === "manifest.json") continue;
      const safeRel = sanitizeRelativeEntryPath(relPath);
      if (!safeRel) continue;
      const parts = safeRel.split("/");
      if (parts.length > 1) {
        await store.ensureDir(store.joinPath(widgetDir, ...parts.slice(0, -1)));
      }
      await store.writeBytes(store.joinPath(widgetDir, ...parts), fileBytes);
    }

    await store.writeUTF8(
      store.joinPath(widgetDir, "manifest.json"),
      JSON.stringify(manifest, null, 2)
    );

    const widget = await hydrateWidgetFromDir(manifest.id);
    return { widget };
  }

  async function uninstallWidget({ widgetId } = {}) {
    const id = sanitizeWidgetId(widgetId);
    if (!id) {
      throw new Error("Invalid widgetId");
    }
    const widgetDir = store.joinPath(store.getRootDir(), id);
    await store.removeDir(widgetDir);
    return { ok: true, widgetId: id };
  }

  function sanitizeRequestHeaders(rawHeaders) {
    const clean = {};
    if (!rawHeaders || typeof rawHeaders !== "object") return clean;
    for (const [k, v] of Object.entries(rawHeaders)) {
      const key = String(k || "").trim();
      const lower = key.toLowerCase();
      if (!key || FORBIDDEN_HEADERS.has(lower)) continue;
      if (FORBIDDEN_HEADER_PREFIXES.some((p) => lower.startsWith(p))) continue;
      if (typeof v === "string" || typeof v === "number") {
        clean[key] = String(v).slice(0, 1024);
      }
    }
    return clean;
  }

  async function readLimitedText(response, maxBytes = MAX_FETCH_RESPONSE_BYTES) {
    const text = await response.text();
    if (text.length > maxBytes) {
      throw new Error("Widget fetch response exceeds maximum allowed size");
    }
    return text;
  }

  async function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? hostSetTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      return await doFetch(url, {
        ...options,
        credentials: "omit",
        signal: controller?.signal,
      });
    } finally {
      if (timer != null) hostClearTimeout(timer);
    }
  }

  async function widgetFetch({ widgetId, url, method = "GET", headers = {}, body = undefined } = {}) {
    const id = sanitizeWidgetId(widgetId);
    if (!id) {
      throw new Error("WidgetFetch blocked: invalid widgetId");
    }
    const manifestPath = store.joinPath(store.getRootDir(), id, "manifest.json");
    if (!(await store.exists(manifestPath))) {
      throw new Error(`WidgetFetch blocked: widget ${id} is not installed`);
    }
    const rawManifest = JSON.parse(await store.readUTF8(manifestPath));
    const manifest = parseAndValidateManifest(rawManifest, { id });

    const check = isFetchUrlAllowed(url, manifest.allowedDomains);
    if (!check.allowed) {
      throw new Error(`WidgetFetch blocked: ${check.reason}`);
    }

    const upperMethod = String(method || "GET").toUpperCase();
    if (!["GET", "HEAD", "POST"].includes(upperMethod)) {
      throw new Error(`WidgetFetch blocked: unsupported method ${upperMethod}`);
    }

    const cleanHeaders = sanitizeRequestHeaders(headers);
    let currentUrl = check.url.href;
    let res = null;
    for (let hop = 0; hop <= 3; hop++) {
      res = await fetchWithTimeout(currentUrl, {
        method: upperMethod,
        headers: cleanHeaders,
        body: upperMethod === "POST" && typeof body === "string" ? body : undefined,
        redirect: "manual",
      });
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers?.get?.("location");
        if (!location || hop === 3) {
          throw new Error("WidgetFetch blocked: unsafe or excessive redirect");
        }
        const nextUrl = new URL(location, currentUrl).href;
        const hopCheck = isFetchUrlAllowed(nextUrl, manifest.allowedDomains);
        if (!hopCheck.allowed) {
          throw new Error(`WidgetFetch redirect blocked: ${hopCheck.reason}`);
        }
        currentUrl = hopCheck.url.href;
        continue;
      }
      break;
    }

    const contentType = res.headers?.get?.("content-type") || "text/plain";
    const bodyText = upperMethod === "HEAD" ? "" : await readLimitedText(res);
    return {
      ok: Boolean(res.ok),
      status: res.status,
      statusText: res.statusText || "",
      contentType,
      bodyText,
    };
  }

  async function weatherSearchCity({ query } = {}) {
    const q = String(query || "").trim();
    if (!q) {
      return { results: [] };
    }
    const endpoint = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      q
    )}&count=8&language=en&format=json`;
    const res = await fetchWithTimeout(endpoint, { method: "GET" });
    if (!res.ok) {
      throw new Error(`Open-Meteo geocoding error: HTTP ${res.status}`);
    }
    const payload = await res.json();
    const raw = Array.isArray(payload?.results) ? payload.results : [];
    return {
      results: raw.map((r) => ({
        name: String(r.name || ""),
        admin1: String(r.admin1 || ""),
        country: String(r.country || ""),
        countryCode: String(r.country_code || ""),
        latitude: Number(r.latitude),
        longitude: Number(r.longitude),
        timezone: String(r.timezone || ""),
      })),
    };
  }

  async function weatherAutoDetect() {
    const res = await fetchWithTimeout("https://ipwho.is/", { method: "GET" });
    if (!res.ok) {
      throw new Error(`Location auto-detect error: HTTP ${res.status}`);
    }
    const data = await res.json();
    if (data?.success === false || !Number.isFinite(Number(data?.latitude)) || !Number.isFinite(Number(data?.longitude))) {
      throw new Error(data?.message || "Could not auto-detect location");
    }
    return {
      name: String(data.city || data.region || data.country || "Current Location"),
      admin1: String(data.region || ""),
      country: String(data.country || ""),
      latitude: Number(data.latitude),
      longitude: Number(data.longitude),
    };
  }

  async function weatherGetForecast({ lat, lon, unit = "c" } = {}) {
    const numLat = Number(lat);
    const numLon = Number(lon);
    if (
      !Number.isFinite(numLat) ||
      !Number.isFinite(numLon) ||
      numLat < -90 ||
      numLat > 90 ||
      numLon < -180 ||
      numLon > 180
    ) {
      throw new Error("Invalid coordinates for weather forecast");
    }
    const normUnit = String(unit || "").toLowerCase() === "f" ? "f" : "c";
    const tempUnit = normUnit === "f" ? "fahrenheit" : "celsius";
    const cacheKey = `${numLat.toFixed(2)},${numLon.toFixed(2)},${normUnit}`;
    const cached = weatherCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < WEATHER_CACHE_TTL_MS) {
      return cached.data;
    }

    const endpoint =
      `https://api.open-meteo.com/v1/forecast?latitude=${numLat}&longitude=${numLon}` +
      `&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,relative_humidity_2m` +
      `&hourly=temperature_2m,weather_code,is_day` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min` +
      `&temperature_unit=${tempUnit}&timezone=auto&forecast_days=5`;

    const res = await fetchWithTimeout(endpoint, { method: "GET" });
    if (!res.ok) {
      throw new Error(`Open-Meteo forecast error: HTTP ${res.status}`);
    }
    const raw = await res.json();
    const cur = raw?.current || {};
    const weatherCode = Number(cur.weather_code ?? 0);

    const dailyTimes = raw?.daily?.time || [];
    const dailyCodes = raw?.daily?.weather_code || [];
    const dailyMax = raw?.daily?.temperature_2m_max || [];
    const dailyMin = raw?.daily?.temperature_2m_min || [];
    const daily = dailyTimes.map((date, idx) => ({
      date,
      weatherCode: Number(dailyCodes[idx] ?? 0),
      condition: mapWmoCodeToCondition(dailyCodes[idx] ?? 0),
      tempMax: Math.round(Number(dailyMax[idx] ?? 0)),
      tempMin: Math.round(Number(dailyMin[idx] ?? 0)),
    }));

    const hourlyTimes = raw?.hourly?.time || [];
    const hourlyTemps = raw?.hourly?.temperature_2m || [];
    const hourlyCodes = raw?.hourly?.weather_code || [];
    const hourlyIsDay = raw?.hourly?.is_day || [];
    const curTimePrefix = String(cur.time || "").slice(0, 13);
    let startIdx = curTimePrefix
      ? hourlyTimes.findIndex((t) => String(t).slice(0, 13) >= curTimePrefix)
      : 0;
    if (startIdx < 0) startIdx = 0;

    const hourly = [];
    for (let i = startIdx; i < Math.min(hourlyTimes.length, startIdx + 12); i++) {
      hourly.push({
        time: hourlyTimes[i],
        temp: Math.round(Number(hourlyTemps[i] ?? 0)),
        weatherCode: Number(hourlyCodes[i] ?? 0),
        isDay: Number(hourlyIsDay[i] ?? 1) === 1,
        condition: mapWmoCodeToCondition(hourlyCodes[i] ?? 0),
      });
    }

    const result = {
      unit: normUnit,
      fetchedAt: Date.now(),
      timezone: String(raw?.timezone || ""),
      current: {
        temp: Math.round(Number(cur.temperature_2m ?? 0)),
        apparentTemp: Math.round(Number(cur.apparent_temperature ?? cur.temperature_2m ?? 0)),
        weatherCode,
        isDay: Number(cur.is_day ?? 1) === 1,
        windSpeed: Math.round(Number(cur.wind_speed_10m ?? 0)),
        humidity: Math.round(Number(cur.relative_humidity_2m ?? 0)),
        condition: mapWmoCodeToCondition(weatherCode),
      },
      daily,
      hourly,
    };

    weatherCache.set(cacheKey, { ts: Date.now(), data: result });
    return result;
  }

  return {
    listWidgets,
    importWidget,
    uninstallWidget,
    widgetFetch,
    weatherSearchCity,
    weatherAutoDetect,
    weatherGetForecast,
  };
}

export const MozaikaHomeWidgetHost = createWidgetHost();
