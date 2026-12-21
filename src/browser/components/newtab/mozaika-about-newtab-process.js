/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * mozaika-about-newtab-process.js
 *
 * Process script + parent-process initializer that:
 *  1. Bridges `resource://mozaika/` in sandboxed child processes (`privilegedabout`,
 *     `web`, `prealloc`) via `WebExtensionPolicy` (`moz-extension://`) so Windows
 *     Content Sandbox Level 9 stays intact while local assets load seamlessly.
 *  2. Intercepts `@mozilla.org/network/protocol/about;1?what=newtab` and
 *     `@mozilla.org/network/protocol/about;1?what=home`, serving `mozaika-home.html`
 *     when `mozaika.home.enabled` is true (and delegating to stock Activity Stream /
 *     `blanktab.html` when false).
 *  3. Bundles relative ES modules (`mozaika-home.mjs` -> `./mozaika-search.mjs`,
 *     `./mozaika-widgets.mjs`) as same-origin `blob:` module scripts so Gecko's
 *     `moz-safe-about:newtab` CORS policy does not block `resource://` `<script type="module">`,
 *     and provides the fallback customize-menu helper for stock Activity Stream.
 */

(function () {
  "use strict";

  const _Cc = globalThis.Cc || Components.classes;
  const _Ci = globalThis.Ci || Components.interfaces;
  const _Cr = globalThis.Cr || Components.results;

  const MOZAIKA_HOME_PATH = "src/browser/components/newtab/mozaika-home.html";
  const MOZAIKA_HOME_URI = "resource://mozaika/" + MOZAIKA_HOME_PATH;
  const CONTRACT_NEWTAB = "@mozilla.org/network/protocol/about;1?what=newtab";
  const CONTRACT_HOME = "@mozilla.org/network/protocol/about;1?what=home";
  const CID_NEWTAB_STR = "{7c42d910-4a12-4b88-9e11-3a0e92b70001}";
  const CID_HOME_STR = "{7c42d910-4a12-4b88-9e11-3a0e92b70002}";
  const MOZAIKA_RESOURCE_MSG = "MozaikaResource:Read";
  const MOZAIKA_BASEURL_MSG = "MozaikaResource:BaseURL";
  const MOZAIKA_WALLPAPER_MSG = "MozaikaResource:ReadWallpaper";
  const MOZAIKA_HOME_BUNDLE_MSG = "MozaikaResource:ReadHomeBundle";
  const DEFAULT_EXT_ID = "mozaika-assets@mozaika.local";
  const DEFAULT_EXT_UUID = "7c42d910-4a12-4b88-9e11-3a0e92b70009";
  const gChildResourceTextCache = new Map();
  const gChildWallpaperCache = new Map();

  function isHotReloadEnabled() {
    try {
      return Boolean(Services?.prefs?.getBoolPref?.("mozaika.dev.hotReload", false));
    } catch (_) {
      return false;
    }
  }

  function cacheChildWallpaper(fileUrl, dataUri) {
    if (!fileUrl || !dataUri) return;
    if (gChildWallpaperCache.size >= 8) {
      const oldest = gChildWallpaperCache.keys().next().value;
      if (oldest !== undefined) gChildWallpaperCache.delete(oldest);
    }
    gChildWallpaperCache.set(fileUrl, dataUri);
  }

  function isParentProcess() {
    try {
      return Services.appinfo.processType === Services.appinfo.PROCESS_TYPE_DEFAULT;
    } catch (_) {
      return true;
    }
  }

  function isMozaikaHomeEnabled() {
    try {
      return Services.prefs.getBoolPref("mozaika.home.enabled", true);
    } catch (_) {
      return true;
    }
  }

  function disqualifyStartupCacheIfNeeded() {
    try {
      if (isParentProcess()) return;
      const { AboutHomeStartupCacheChild } = ChromeUtils.importESModule(
        "resource:///modules/AboutNewTabRedirector.sys.mjs"
      );
      AboutHomeStartupCacheChild?.disqualifyCache?.();
    } catch (_) {}
  }

  function registerChildResourceBridge() {
    if (isParentProcess()) return;
    try {
      let info = Services.cpmm?.sharedData?.get?.("mozaika:resourceExt") || null;
      if (!info || !info.baseURL) {
        const res = Services.cpmm?.sendSyncMessage?.(MOZAIKA_BASEURL_MSG, {});
        info = Array.isArray(res) ? res[0] : null;
      }
      const extId = info?.id || DEFAULT_EXT_ID;
      const uuid = info?.uuid || DEFAULT_EXT_UUID;
      const baseURL = info?.baseURL || "";

      if (baseURL && typeof WebExtensionPolicy === "function" && !WebExtensionPolicy.getByID(extId)) {
        const MatchPatternSetCtor = globalThis.MatchPatternSet;
        const policy = new WebExtensionPolicy({
          id: extId,
          mozExtensionHostname: uuid,
          baseURL,
          version: "1.0",
          isPrivileged: true,
          allowedOrigins: MatchPatternSetCtor ? new MatchPatternSetCtor([]) : null,
          localizeCallback(str) {
            return str;
          },
          readyPromise: Promise.resolve(),
        });
        policy.active = true;
      }

      const resProto = Services.io
        .getProtocolHandler("resource")
        .QueryInterface(_Ci.nsISubstitutingProtocolHandler || _Ci.nsIResProtocolHandler);
      const contentFlag = _Ci.nsISubstitutingProtocolHandler?.ALLOW_CONTENT_ACCESS || 1;
      const targetURI = Services.io.newURI(`moz-extension://${uuid}/`);
      if (typeof resProto.setSubstitutionWithFlags === "function") {
        resProto.setSubstitutionWithFlags("mozaika", targetURI, contentFlag);
      } else {
        resProto.setSubstitution("mozaika", targetURI);
      }
    } catch (err) {
      console.error("[MozaikaAboutNewTabProcess] Child resource bridge error:", err);
    }
  }

  function decodeUtf8(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    if (typeof TextDecoder === "function") {
      return new TextDecoder("utf-8").decode(u8);
    }
    const conv = _Cc["@mozilla.org/intl/scriptableunicodeconverter"].createInstance(
      _Ci.nsIScriptableUnicodeConverter
    );
    conv.charset = "UTF-8";
    return conv.convertFromByteArray(Array.from(u8), u8.length);
  }

  function readMozaikaResourceTextSync(relPath) {
    const clean = String(relPath || "").replace(/^resource:\/\/mozaika\//, "");
    const hotReload = isHotReloadEnabled();
    if (!hotReload && gChildResourceTextCache.has(clean)) {
      return gChildResourceTextCache.get(clean);
    }
    let decoded = "";
    if (!isParentProcess()) {
      const responses = Services.cpmm.sendSyncMessage(MOZAIKA_RESOURCE_MSG, { path: clean });
      const res = Array.isArray(responses) ? responses[0] : null;
      if (!res || !res.ok) {
        throw Components.Exception(
          res?.error || "Mozaika resource read failed: " + clean,
          _Cr.NS_ERROR_FILE_NOT_FOUND
        );
      }
      decoded = decodeUtf8(res.bytes);
    } else {
      const ch = Services.io.newChannelFromURI(
        Services.io.newURI("resource://mozaika/" + clean),
        null,
        Services.scriptSecurityManager.getSystemPrincipal(),
        null,
        _Ci.nsILoadInfo.SEC_ALLOW_CROSS_ORIGIN_SEC_CONTEXT_IS_NULL,
        _Ci.nsIContentPolicy.TYPE_OTHER
      );
      const stream = ch.open();
      const sis = _Cc["@mozilla.org/scriptableinputstream;1"].createInstance(
        _Ci.nsIScriptableInputStream
      );
      sis.init(stream);
      let raw = "";
      try {
        while (true) {
          const chunk = sis.read(65536);
          if (!chunk) break;
          raw += chunk;
        }
      } finally {
        sis.close();
        stream.close();
      }
      const conv = _Cc["@mozilla.org/intl/scriptableunicodeconverter"].createInstance(
        _Ci.nsIScriptableUnicodeConverter
      );
      conv.charset = "UTF-8";
      decoded = conv.ConvertToUnicode(raw);
    }
    if (!hotReload && decoded) {
      if (gChildResourceTextCache.size >= 64) {
        const oldest = gChildResourceTextCache.keys().next().value;
        if (oldest !== undefined) gChildResourceTextCache.delete(oldest);
      }
      gChildResourceTextCache.set(clean, decoded);
    }
    return decoded;
  }

  function resolveRelativePath(baseRelPath, specifier) {
    const baseParts = baseRelPath.split("/");
    baseParts.pop();
    for (const seg of specifier.split("/")) {
      if (!seg || seg === ".") continue;
      if (seg === "..") {
        if (baseParts.length) baseParts.pop();
      } else {
        baseParts.push(seg);
      }
    }
    return baseParts.join("/");
  }

  function bootHomeModules(win, doc) {
    try {
      if (!win || !doc || !doc.documentElement) return false;
      if (doc.documentElement.getAttribute("data-mozaika-modules-booted") === "1") {
        return true;
      }
      const meta = doc.querySelector('meta[name="mozaika-entry-module"]');
      const entrySpec = meta?.getAttribute("content");
      if (!entrySpec) return false;

      doc.documentElement.setAttribute("data-mozaika-modules-booted", "1");

      const entryRelPath = entrySpec.replace(/^resource:\/\/mozaika\//, "").split(/[?#]/)[0];
      const blobUrlsByPath = new Map();
      const createdUrls = [];
      const visiting = new Set();

      const importFromRe =
        /(^[ \t]*(?:import|export)\b[^;"'`]*?\bfrom[ \t]*)(["'])(\.[^"']+)\2/gm;
      const sideEffectImportRe = /(^[ \t]*import[ \t]*)(["'])(\.[^"']+)\2/gm;

      const buildBlobModule = (relPath) => {
        if (blobUrlsByPath.has(relPath)) {
          return blobUrlsByPath.get(relPath);
        }
        if (visiting.has(relPath)) {
          throw new Error("Circular relative module import detected: " + relPath);
        }
        visiting.add(relPath);

        let src = readMozaikaResourceTextSync(relPath);
        src = src.replace(importFromRe, (full, prefix, quote, relSpec) => {
          const childRel = resolveRelativePath(relPath, relSpec);
          const childUrl = buildBlobModule(childRel);
          return `${prefix}${quote}${childUrl}${quote}`;
        });
        src = src.replace(sideEffectImportRe, (full, prefix, quote, relSpec) => {
          const childRel = resolveRelativePath(relPath, relSpec);
          const childUrl = buildBlobModule(childRel);
          return `${prefix}${quote}${childUrl}${quote}`;
        });

        visiting.delete(relPath);
        const blob = new win.Blob([src], { type: "text/javascript" });
        const blobUrl = win.URL.createObjectURL(blob);
        blobUrlsByPath.set(relPath, blobUrl);
        createdUrls.push(blobUrl);
        return blobUrl;
      };

      const entryBlobUrl = buildBlobModule(entryRelPath);
      const script = doc.createElement("script");
      script.type = "module";
      script.src = entryBlobUrl;
      (doc.head || doc.documentElement).appendChild(script);

      win.addEventListener(
        "unload",
        () => {
          for (const url of createdUrls) {
            try {
              win.URL.revokeObjectURL(url);
            } catch (_) {}
          }
        },
        { once: true }
      );
      return true;
    } catch (err) {
      console.error("[MozaikaAboutNewTabProcess] bootHomeModules failed:", err);
      return false;
    }
  }

  function updateLegacySwatches(sec, win) {
    if (!sec || !win) return;
    try {
      const cs = win.getComputedStyle(win.document.documentElement);
      const pairs = [
        [".swatch-primary", "--md-sys-color-primary", "#818cf8"],
        [".swatch-secondary", "--md-sys-color-secondary", "#c4c4dd"],
        [".swatch-tertiary", "--md-sys-color-tertiary", "#e7b9d6"],
        [".swatch-surface", "--md-sys-color-surface-container", "#1f1f25"],
      ];
      for (const [sel, prop, fallback] of pairs) {
        const el = sec.querySelector(sel);
        if (el) el.style.backgroundColor = cs.getPropertyValue(prop) || fallback;
      }
    } catch (_) {}
  }

  function checkLegacyCustomizeMenu(doc, actor) {
    if (!doc) return;
    const dialog = doc.querySelector("dialog.customize-menu");
    if (!dialog) return;
    const host = dialog.querySelector(".customize-menu-content .home-section");
    if (!host) return;

    if (!doc.getElementById("mozaika-newtab-theme-section")) {
      const section = doc.createElement("div");
      section.id = "mozaika-newtab-theme-section";
      section.className = "section mozaika-material-you-section";

      let currentVariant = "tonalSpot";
      try {
        currentVariant = Services.prefs.getStringPref("mozaika.theme.variant", "tonalSpot");
      } catch (_) {}

      const VARIANTS = [
        { id: "tonalSpot", name: "Tonal Spot", desc: "Balanced M3" },
        { id: "vibrant", name: "Vibrant", desc: "Punchy & Saturated" },
        { id: "expressive", name: "Expressive", desc: "Hue Shift Accents" },
        { id: "neutral", name: "Neutral", desc: "Calm Minimalism" },
        { id: "lighter", name: "Lighter", desc: "Soft Pastel Tones" },
      ];

      const chipsHTML = VARIANTS.map(
        (v) => `
          <button type="button" class="mozaika-variant-chip ${v.id === currentVariant ? "active" : ""}" data-variant="${v.id}" title="${v.desc}">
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

      section.innerHTML = `
        <div class="category-header">
          <h2 class="mozaika-section-title">Material You Theme</h2>
          <span class="mozaika-badge">M3 Adaptive</span>
        </div>
        <p class="mozaika-section-subtitle">
          Your browser chrome dynamically syncs with the wallpaper selected below.
        </p>
        <div class="mozaika-variant-label">Dynamic Variant</div>
        <div class="mozaika-variant-chips">${chipsHTML}</div>
        <div class="mozaika-palette-preview">
          <div class="mozaika-swatches">
            <div class="mozaika-swatch swatch-primary" title="Primary Accent"></div>
            <div class="mozaika-swatch swatch-secondary" title="Secondary Accent"></div>
            <div class="mozaika-swatch swatch-tertiary" title="Tertiary Accent"></div>
            <div class="mozaika-swatch swatch-surface" title="Surface Container"></div>
          </div>
          <span class="mozaika-sync-label">✓ Synced with Wallpaper</span>
        </div>
      `;

      const appearanceSection = host.querySelector(".appearance-section");
      if (appearanceSection && appearanceSection.nextSibling) {
        host.insertBefore(section, appearanceSection.nextSibling);
      } else if (appearanceSection) {
        host.appendChild(section);
      } else {
        host.prepend(section);
      }

      const chips = section.querySelectorAll(".mozaika-variant-chip");
      chips.forEach((chip) => {
        chip.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const variant = chip.getAttribute("data-variant");
          if (variant) {
            chips.forEach((c) => c.classList.remove("active"));
            chip.classList.add("active");
            try {
              Services.prefs.setStringPref("mozaika.theme.variant", variant);
            } catch (_) {}
            try {
              actor?.sendAsyncMessage?.("SetVariant", { variant });
            } catch (_) {}
          }
        });
      });

      const wallpaperSection = host.querySelector(".wallpapers-section");
      if (wallpaperSection && !wallpaperSection.hasAttribute("mozaika-observed")) {
        wallpaperSection.setAttribute("mozaika-observed", "true");
        wallpaperSection.addEventListener(
          "click",
          () => {
            try {
              actor?.contentWindow?.setTimeout?.(() => {
                try {
                  actor?.sendAsyncMessage?.("RequestThemeSync", {});
                } catch (_) {}
              }, 150);
            } catch (_) {}
          },
          true
        );
      }

      updateLegacySwatches(section, actor?.contentWindow);
    }
  }

  const BAD_XRAY_KEYS = new Set(["__proto__", "constructor", "prototype"]);

  function sanitizeXray(v, d = 0) {
    if (d > 24 || v == null) return null;
    const t = typeof v;
    if (t === "string" || t === "boolean") return v;
    if (t === "number") return Number.isFinite(v) ? v : null;
    if (t !== "object") return null;
    if (Array.isArray(v)) return v.map((x) => sanitizeXray(x, d + 1));
    if (typeof v.nodeType === "number" || typeof v.window === "object") return null;
    const out = {};
    for (const k of Object.keys(v)) {
      if (BAD_XRAY_KEYS.has(k)) continue;
      try {
        const p = v[k];
        if (typeof p !== "function" && p !== undefined) out[k] = sanitizeXray(p, d + 1);
      } catch (_) {}
    }
    return out;
  }

  function isMozaikaHomeDoc(doc) {
    return Boolean(
      doc?.getElementById?.("mozaika-home-backdrop") ||
        doc?.querySelector?.('meta[name="mozaika-entry-module"]')
    );
  }

  function handleDocReady(actor, doc) {
    if (!doc) return;
    const win = actor?.contentWindow || null;
    if (isMozaikaHomeDoc(doc)) {
      bootHomeModules(win, doc);
      if (actor?._obs) {
        try {
          actor._obs.disconnect();
        } catch (_) {}
        actor._obs = null;
      }
      return;
    }
    if (!doc.body) return;
    if (actor._obs) {
      try {
        actor._obs.disconnect();
      } catch (_) {}
    }
    const MO = win?.MutationObserver || globalThis.MutationObserver;
    if (MO && actor) {
      actor._obs = new MO(() => actor.document && actor.checkForCustomizeMenu(actor.document));
      actor._obs.observe(doc.body, { childList: true, subtree: true });
    }
    actor?.checkForCustomizeMenu?.(doc);
  }

  function handleLegacyThemePush(actor, data) {
    const doc = actor?.document || actor?.contentWindow?.document;
    const sec = doc?.getElementById("mozaika-newtab-theme-section");
    if (!sec) return;
    if (data?.variant) {
      sec.querySelectorAll(".mozaika-variant-chip").forEach((c) => {
        c.classList.toggle("active", c.getAttribute("data-variant") === data.variant);
      });
    }
    updateLegacySwatches(sec, actor?.contentWindow);
  }

  const MOZAIKA_INCONTENT_BRAND_ICON =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none"><rect width="24" height="24" rx="6" fill="#545a92"/><rect x="4" y="4" width="7" height="16" rx="2" fill="#ffffff" fill-opacity="0.95"/><rect x="13" y="4" width="7" height="7" rx="2" fill="#e0e0ff"/><rect x="13" y="13" width="7" height="7" rx="2" fill="#e7b9d6"/></svg>`
    );

  function getDocHrefLower(doc) {
    try {
      return String(doc?.location?.href || doc?.documentURI || "").toLowerCase();
    } catch (_) {
      return "";
    }
  }

  function isInContentManagedDoc(doc) {
    const href = getDocHrefLower(doc);
    return (
      href.startsWith("about:logins") ||
      href.startsWith("about:privatebrowsing") ||
      href.startsWith("about:protections")
    );
  }

  function isErrorPageDocURI(uri) {
    const u = String(uri || "").toLowerCase();
    return (
      u.startsWith("about:neterror") ||
      u.startsWith("about:certerror") ||
      u.startsWith("about:blocked") ||
      u.startsWith("about:httpsonlyerror") ||
      u.startsWith("about:tabcrashed") ||
      u.startsWith("about:restartrequired")
    );
  }

  function applyAdoptedSheetSafe(targetRoot, ownerWin, key, cssText) {
    if (!targetRoot) return false;
    try {
      const winRef = ownerWin || targetRoot.defaultView || targetRoot.ownerDocument?.defaultView;
      const SheetCtor = winRef?.CSSStyleSheet || globalThis.CSSStyleSheet;
      if (typeof SheetCtor === "function" && Array.isArray(targetRoot.adoptedStyleSheets)) {
        const cache = targetRoot.__mozaikaSheets || (targetRoot.__mozaikaSheets = new Map());
        let sheet = cache.get(key);
        if (!sheet) {
          sheet = new SheetCtor();
          cache.set(key, sheet);
        }
        sheet.replaceSync(cssText);
        if (!targetRoot.adoptedStyleSheets.includes(sheet)) {
          targetRoot.adoptedStyleSheets = [...targetRoot.adoptedStyleSheets, sheet];
        }
        return true;
      }
    } catch (_) {}
    try {
      const doc = targetRoot.ownerDocument || targetRoot;
      let st = targetRoot.getElementById?.(key) || targetRoot.querySelector?.(`#${key}`);
      if (!st) {
        st = doc.createElement("style");
        st.id = key;
        (targetRoot.head || targetRoot).appendChild(st);
      }
      if (st.textContent !== cssText) st.textContent = cssText;
      return true;
    } catch (_) {
      return false;
    }
  }

  function scrubFirefoxTextInNode(root) {
    if (!root) return;
    try {
      const doc = root.ownerDocument || root;
      const NodeFilterRef = doc?.defaultView?.NodeFilter || globalThis.NodeFilter;
      const showText = NodeFilterRef?.SHOW_TEXT || 4;
      if (typeof doc?.createTreeWalker !== "function") return;
      const walker = doc.createTreeWalker(root, showText);
      let node;
      while ((node = walker.nextNode())) {
        const val = node.nodeValue;
        if (val && /firefox/i.test(val)) {
          const parentEl = node.parentElement;
          if (parentEl?.hasAttribute?.("data-l10n-id")) {
            parentEl.removeAttribute("data-l10n-id");
          }
          node.nodeValue = val.replace(
            /(?:Mozilla\s+)?Firefox(?:\s+Developer\s+Edition|\s+Nightly)?/gi,
            "Mozaika"
          );
        }
      }
    } catch (_) {}
  }

  function buildInContentTokens(themePayload) {
    const snap =
      themePayload && typeof themePayload === "object" ? themePayload : readStartupThemeSnapshot();
    const isDark = snap?.isDark !== false;
    const vars = snap?.cssVars || {};
    const primary = vars["--md-sys-color-primary"] || (isDark ? "#bdc2ff" : "#545a92");
    const onPrimary = vars["--md-sys-color-on-primary"] || (isDark ? "#262b61" : "#ffffff");
    const primaryContainer = vars["--md-sys-color-primary-container"] || (isDark ? "#3c4279" : "#e0e0ff");
    const onPrimaryContainer = vars["--md-sys-color-on-primary-container"] || (isDark ? "#e0e0ff" : "#3c4279");
    const secondary = vars["--md-sys-color-secondary"] || (isDark ? "#c4c4dd" : "#5c5d72");
    const onSecondary = vars["--md-sys-color-on-secondary"] || (isDark ? "#2d2f42" : "#ffffff");
    const secondaryContainer = vars["--md-sys-color-secondary-container"] || (isDark ? "#444559" : "#e1e0f9");
    const onSecondaryContainer = vars["--md-sys-color-on-secondary-container"] || (isDark ? "#e1e0f9" : "#444559");
    const tertiary = vars["--md-sys-color-tertiary"] || (isDark ? "#e7b9d6" : "#78536b");
    const tertiaryContainer = vars["--md-sys-color-tertiary-container"] || (isDark ? "#5e3c53" : "#ffd7ef");
    const surface = vars["--md-sys-color-surface"] || (isDark ? "#131318" : "#fbf8ff");
    const surfaceLow = vars["--md-sys-color-surface-container-low"] || (isDark ? "#1b1b21" : "#f5f2fa");
    const surfaceCont = vars["--md-sys-color-surface-container"] || (isDark ? "#1f1f25" : "#efedf4");
    const surfaceHigh = vars["--md-sys-color-surface-container-high"] || (isDark ? "#29292f" : "#eae7ef");
    const surfaceHighest = vars["--md-sys-color-surface-container-highest"] || (isDark ? "#34343a" : "#e4e1e9");
    const onSurface = vars["--md-sys-color-on-surface"] || (isDark ? "#e4e1e9" : "#1b1b21");
    const onSurfaceVariant = vars["--md-sys-color-on-surface-variant"] || (isDark ? "#c8c5d0" : "#46464f");
    const outline = vars["--md-sys-color-outline"] || (isDark ? "#918f9a" : "#777680");
    const outlineVariant = vars["--md-sys-color-outline-variant"] || (isDark ? "#46464f" : "#c8c5d0");

    const tokenMap = {
      "--md-sys-color-primary": primary,
      "--md-sys-color-on-primary": onPrimary,
      "--md-sys-color-primary-container": primaryContainer,
      "--md-sys-color-on-primary-container": onPrimaryContainer,
      "--md-sys-color-secondary": secondary,
      "--md-sys-color-on-secondary": onSecondary,
      "--md-sys-color-secondary-container": secondaryContainer,
      "--md-sys-color-on-secondary-container": onSecondaryContainer,
      "--md-sys-color-tertiary": tertiary,
      "--md-sys-color-tertiary-container": tertiaryContainer,
      "--md-sys-color-surface": surface,
      "--md-sys-color-surface-container-low": surfaceLow,
      "--md-sys-color-surface-container": surfaceCont,
      "--md-sys-color-surface-container-high": surfaceHigh,
      "--md-sys-color-surface-container-highest": surfaceHighest,
      "--md-sys-color-on-surface": onSurface,
      "--md-sys-color-on-surface-variant": onSurfaceVariant,
      "--md-sys-color-outline": outline,
      "--md-sys-color-outline-variant": outlineVariant,
      "--background-color-canvas": surface,
      "--in-content-page-background": surface,
      "--background-color-box": surfaceCont,
      "--background-color-box-info": surfaceLow,
      "--in-content-box-background": surfaceCont,
      "--in-content-box-background-odd": surfaceLow,
      "--in-content-box-border-color": outlineVariant,
      "--border-color": outlineVariant,
      "--border-color-card": outlineVariant,
      "--border-color-deemphasized": outlineVariant,
      "--text-color": onSurface,
      "--in-content-page-color": onSurface,
      "--text-color-deemphasized": onSurfaceVariant,
      "--in-content-deemphasized-text": onSurfaceVariant,
      "--color-accent-primary": primary,
      "--in-content-accent-color": primary,
      "--in-content-primary-button-background": primary,
      "--in-content-primary-button-text-color": onPrimary,
      "--button-background-color": surfaceHigh,
      "--button-background-color-hover": secondaryContainer,
      "--button-background-color-active": primaryContainer,
      "--button-background-color-primary": primary,
      "--button-text-color-primary": onPrimary,
      "--button-text-color": onSurface,
      "--in-content-button-background": surfaceHigh,
      "--in-content-button-background-hover": secondaryContainer,
      "--in-content-button-text-color": onSurface,
      "--link-color": primary,
      "--focus-outline-color": primary,
      "--border-radius-small": "10px",
      "--border-radius-medium": "16px",
      "--border-radius-large": "22px",
      "--button-border-radius": "9999px",
    };

    const decls = Object.entries(tokenMap)
      .map(([k, v]) => `  ${k}: ${v} !important;`)
      .join("\n");
    return {
      isDark,
      tokenMap,
      css: `:root {\n  color-scheme: ${isDark ? "dark" : "light"} !important;\n${decls}\n}`,
    };
  }

  function polishAboutLoginsDoc(doc, win) {
    if (!doc?.body) return;
    try {
      const header = doc.querySelector("header");
      if (header && !header.querySelector(".mozaika-logins-brand")) {
        const brand = doc.createElement("div");
        brand.className = "mozaika-logins-brand";
        const icon = doc.createElement("img");
        icon.src = MOZAIKA_INCONTENT_BRAND_ICON;
        icon.alt = "";
        icon.className = "mozaika-logins-brand-icon";
        const title = doc.createElement("span");
        title.className = "mozaika-logins-brand-title";
        title.textContent = "Mozaika Passwords";
        brand.appendChild(icon);
        brand.appendChild(title);
        header.prepend(brand);
      }

      const loginList = doc.querySelector("login-list");
      if (loginList?.shadowRoot) {
        applyAdoptedSheetSafe(
          loginList.shadowRoot,
          win,
          "mozaika-logins-list-style",
          `
            :host {
              background: var(--md-sys-color-surface-container-low, #1b1b21) !important;
              border-inline-end: 1px solid var(--md-sys-color-outline-variant, rgba(255,255,255,0.1)) !important;
            }
            .listHeader, .meta {
              background: transparent !important;
              border-color: var(--md-sys-color-outline-variant, rgba(255,255,255,0.08)) !important;
            }
            .create-login-button-container button,
            .create-login-button {
              border-radius: 9999px !important;
              background: var(--md-sys-color-primary, #bdc2ff) !important;
              color: var(--md-sys-color-on-primary, #262b61) !important;
              border: none !important;
              font-weight: 600 !important;
            }
            ol { padding: 6px 8px !important; }
            .login-list-item {
              border-radius: 14px !important;
              margin-block: 2px !important;
              border: 1px solid transparent !important;
            }
            .login-list-item:hover {
              background: var(--md-sys-color-surface-container-high, #29292f) !important;
            }
            .login-list-item.selected {
              background: var(--md-sys-color-secondary-container, #444559) !important;
              color: var(--md-sys-color-on-secondary-container, #e1e0f9) !important;
              border-inline-start: none !important;
            }
            .sort-select {
              border-radius: 9999px !important;
              background: var(--md-sys-color-surface-container-high, #29292f) !important;
              color: var(--md-sys-color-on-surface, #e4e1e9) !important;
              border: 1px solid var(--md-sys-color-outline-variant, rgba(255,255,255,0.12)) !important;
              padding: 4px 10px !important;
            }
          `
        );
        scrubFirefoxTextInNode(loginList.shadowRoot);
        const filterEl = loginList.shadowRoot.querySelector("login-filter");
        if (filterEl?.shadowRoot) {
          applyAdoptedSheetSafe(
            filterEl.shadowRoot,
            win,
            "mozaika-logins-filter-style",
            `
              input.filter {
                border-radius: 9999px !important;
                background-color: var(--md-sys-color-surface-container-high, #29292f) !important;
                color: var(--md-sys-color-on-surface, #e4e1e9) !important;
                border: 1px solid var(--md-sys-color-outline-variant, rgba(255,255,255,0.12)) !important;
                padding-block: 8px !important;
              }
              input.filter:focus {
                border-color: var(--md-sys-color-primary, #bdc2ff) !important;
                outline: 2px solid color-mix(in srgb, var(--md-sys-color-primary, #bdc2ff) 28%, transparent) !important;
              }
            `
          );
        }
      }

      const loginItem = doc.querySelector("login-item");
      if (loginItem?.shadowRoot) {
        applyAdoptedSheetSafe(
          loginItem.shadowRoot,
          win,
          "mozaika-logins-item-style",
          `
            .container {
              background: var(--md-sys-color-surface-container, #1f1f25) !important;
              border: 1px solid var(--md-sys-color-outline-variant, rgba(255,255,255,0.1)) !important;
              border-radius: 24px !important;
              padding: 28px 32px !important;
              margin: 24px auto !important;
              max-width: 680px !important;
            }
            button { border-radius: 9999px !important; }
            input {
              border-radius: 12px !important;
              background: var(--md-sys-color-surface-container-low, #1b1b21) !important;
              border-color: var(--md-sys-color-outline-variant, rgba(255,255,255,0.14)) !important;
              color: var(--md-sys-color-on-surface, #e4e1e9) !important;
            }
            .save-changes-button {
              background: var(--md-sys-color-primary, #bdc2ff) !important;
              color: var(--md-sys-color-on-primary, #262b61) !important;
            }
          `
        );
        scrubFirefoxTextInNode(loginItem.shadowRoot);
      }

      const loginIntro = doc.querySelector("login-intro");
      if (loginIntro?.shadowRoot) {
        const sr = loginIntro.shadowRoot;
        applyAdoptedSheetSafe(
          sr,
          win,
          "mozaika-logins-intro-style",
          `
            :host {
              display: flex !important;
              flex-direction: column !important;
              align-items: center !important;
              justify-content: center !important;
              padding: 40px 32px !important;
            }
            section {
              background: var(--md-sys-color-surface-container, #1f1f25) !important;
              border: 1px solid var(--md-sys-color-outline-variant, rgba(255,255,255,0.1)) !important;
              border-radius: 24px !important;
              padding: 28px 32px !important;
              max-width: 560px !important;
              color: var(--md-sys-color-on-surface-variant, #c8c5d0) !important;
            }
            .heading {
              color: var(--md-sys-color-on-surface, #e4e1e9) !important;
              font-weight: 700 !important;
              letter-spacing: -0.02em !important;
              text-align: center !important;
            }
            .illustration,
            .intro-help-link,
            .intro-mobile-link,
            .sync-learn-more-link,
            a[href*="mozilla.org"],
            ul {
              display: none !important;
            }
            .mozaika-vault-emblem {
              width: 58px;
              height: 58px;
              border-radius: 18px;
              background: var(--md-sys-color-primary-container, #3c4279);
              display: flex;
              align-items: center;
              justify-content: center;
              margin: 0 auto 18px auto;
              border: 1px solid var(--md-sys-color-outline-variant, rgba(255,255,255,0.14));
            }
          `
        );
        const illus = sr.querySelector(".illustration");
        if (illus) {
          illus.hidden = true;
          illus.style.setProperty("display", "none", "important");
        }
        const heading = sr.querySelector(".heading");
        if (heading && !sr.querySelector(".mozaika-vault-emblem")) {
          const badge = doc.createElement("div");
          badge.className = "mozaika-vault-emblem";
          const keyImg = doc.createElement("img");
          keyImg.src =
            "data:image/svg+xml;utf8," +
            encodeURIComponent(
              `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#e0e0ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`
            );
          keyImg.width = 28;
          keyImg.height = 28;
          keyImg.alt = "";
          badge.appendChild(keyImg);
          heading.parentElement?.insertBefore(badge, heading);
        }
        scrubFirefoxTextInNode(sr);
      }
    } catch (_) {}
  }

  function buildPrivateInContentTokens() {
    const tokenMap = {
      "--md-sys-color-primary": "#d8b4fe",
      "--md-sys-color-on-primary": "#3b1764",
      "--md-sys-color-primary-container": "#4c2378",
      "--md-sys-color-on-primary-container": "#f3e8ff",
      "--md-sys-color-secondary": "#c9b6e4",
      "--md-sys-color-on-secondary": "#2e1f47",
      "--md-sys-color-secondary-container": "#35264f",
      "--md-sys-color-on-secondary-container": "#ede9fe",
      "--md-sys-color-tertiary": "#f0abfc",
      "--md-sys-color-tertiary-container": "#5b2166",
      "--md-sys-color-surface": "#121018",
      "--md-sys-color-surface-container-low": "#181422",
      "--md-sys-color-surface-container": "#1d1829",
      "--md-sys-color-surface-container-high": "#262036",
      "--md-sys-color-surface-container-highest": "#312945",
      "--md-sys-color-on-surface": "#efeaf7",
      "--md-sys-color-on-surface-variant": "#c4bad4",
      "--md-sys-color-outline": "#8e7ea8",
      "--md-sys-color-outline-variant": "rgba(216, 180, 254, 0.16)",
      "--background-color-canvas": "#121018",
      "--in-content-page-background": "#121018",
      "--background-color-box": "#1d1829",
      "--background-color-box-info": "#181422",
      "--in-content-box-background": "#1d1829",
      "--in-content-box-background-odd": "#181422",
      "--in-content-box-border-color": "rgba(216, 180, 254, 0.16)",
      "--border-color": "rgba(216, 180, 254, 0.16)",
      "--border-color-card": "rgba(216, 180, 254, 0.16)",
      "--border-color-deemphasized": "rgba(216, 180, 254, 0.14)",
      "--text-color": "#efeaf7",
      "--in-content-page-color": "#efeaf7",
      "--text-color-deemphasized": "#c4bad4",
      "--in-content-deemphasized-text": "#c4bad4",
      "--color-accent-primary": "#d8b4fe",
      "--in-content-accent-color": "#d8b4fe",
      "--in-content-primary-button-background": "#d8b4fe",
      "--in-content-primary-button-text-color": "#3b1764",
      "--button-background-color": "#262036",
      "--button-background-color-hover": "#35264f",
      "--button-background-color-active": "#4c2378",
      "--button-background-color-primary": "#d8b4fe",
      "--button-text-color-primary": "#3b1764",
      "--button-text-color": "#efeaf7",
      "--link-color": "#d8b4fe",
      "--focus-outline-color": "#d8b4fe",
      "--border-radius-small": "10px",
      "--border-radius-medium": "16px",
      "--border-radius-large": "22px",
      "--button-border-radius": "9999px",
    };
    const decls = Object.entries(tokenMap)
      .map(([k, v]) => `  ${k}: ${v} !important;`)
      .join("\n");
    return {
      isDark: true,
      tokenMap,
      css: `:root {\n  color-scheme: dark !important;\n${decls}\n}`,
    };
  }

  function polishAboutPrivateBrowsingDoc(doc, win) {
    if (!doc?.body) return;
    try {
      doc.documentElement?.setAttribute?.("mozaika-private-page", "true");
      scrubFirefoxTextInNode(doc.body);

      const promoSelectors = [
        ".promo",
        ".nova-promo-wrapper",
        "#nova-promo",
        "#search-banner",
        "private-browsing-mask-intro",
        "#about-private-browsing-mask-intro",
      ];
      for (const sel of promoSelectors) {
        for (const el of doc.querySelectorAll?.(sel) || []) {
          el.hidden = true;
          el.style?.setProperty?.("display", "none", "important");
        }
      }

      const logoEl = doc.getElementById("about-private-browsing-logo") || doc.querySelector(".logo-and-wordmark .logo");
      if (logoEl && !logoEl.querySelector?.(".mozaika-private-brand-logo")) {
        const img = doc.createElement("img");
        img.className = "mozaika-private-brand-logo";
        img.src = "resource://mozaika/branding/mozaika-private-128.png";
        img.alt = "Mozaika Private";
        img.width = 68;
        img.height = 68;
        if (typeof logoEl.replaceChildren === "function") {
          logoEl.replaceChildren(img);
        } else {
          logoEl.innerHTML = "";
          logoEl.appendChild(img);
        }
      }

      const wordmarkEl = doc.querySelector(".logo-and-wordmark .wordmark");
      if (wordmarkEl && !wordmarkEl.querySelector?.(".mozaika-private-wordmark-text")) {
        const wrap = doc.createElement("span");
        wrap.className = "mozaika-private-wordmark-wrap";
        const span = doc.createElement("span");
        span.className = "mozaika-private-wordmark-text";
        span.textContent = "Mozaika Private";
        const pill = doc.createElement("span");
        pill.className = "mozaika-private-session-pill";
        pill.textContent = "Private Session";
        wrap.appendChild(span);
        wrap.appendChild(pill);
        if (typeof wordmarkEl.replaceChildren === "function") {
          wordmarkEl.replaceChildren(wrap);
        } else {
          wordmarkEl.innerHTML = "";
          wordmarkEl.appendChild(wrap);
        }
      }

      const tagline = doc.querySelector(".nova-tagline");
      if (tagline) {
        tagline.removeAttribute?.("data-l10n-id");
        tagline.textContent = "Browse without leaving a trace";
      }
      const subheader = doc.querySelector(".nova-subheader");
      if (subheader) {
        subheader.removeAttribute?.("data-l10n-id");
        subheader.textContent =
          "History, cookies, and temporary site data clear automatically when all Mozaika Private windows close.";
      }

      const startBtn = doc.getElementById("startPrivateBrowsing");
      if (startBtn) {
        startBtn.removeAttribute?.("data-l10n-id");
        startBtn.textContent = "Open Mozaika Private Window";
      }

      const container = doc.querySelector(".showPrivate.container") || doc.querySelector(".showPrivate");
      if (container && !doc.getElementById("mozaika-private-features-grid")) {
        const grid = doc.createElement("div");
        grid.id = "mozaika-private-features-grid";
        grid.className = "mozaika-private-features-grid";
        const features = [
          {
            title: "Zero Trace",
            desc: "History, searches & cookies clear on close",
          },
          {
            title: "Farbling Shield",
            desc: "Deterministic fingerprint protection active",
          },
          {
            title: "Isolated Session",
            desc: "Separate from your Spaces & Essentials",
          },
        ];
        for (const feat of features) {
          const card = doc.createElement("div");
          card.className = "mozaika-private-feature-card";
          const h = doc.createElement("div");
          h.className = "mozaika-private-feature-title";
          h.textContent = feat.title;
          const d = doc.createElement("div");
          d.className = "mozaika-private-feature-desc";
          d.textContent = feat.desc;
          card.appendChild(h);
          card.appendChild(d);
          grid.appendChild(card);
        }
        const infoBorder = container.querySelector?.(".info-border");
        if (infoBorder && typeof container.insertBefore === "function") {
          container.insertBefore(grid, infoBorder);
        } else {
          container.appendChild(grid);
        }
      }

      const handoff = doc.querySelector("content-search-handoff-ui");
      if (handoff?.shadowRoot) {
        applyAdoptedSheetSafe(
          handoff.shadowRoot,
          win,
          "mozaika-private-search-style",
          `
            .search-handoff-button {
              border-radius: 9999px !important;
              background-color: color-mix(in srgb, var(--md-sys-color-surface-container-high, #262036) 82%, transparent) !important;
              border: 1px solid rgba(216, 180, 254, 0.22) !important;
              box-shadow: 0 14px 36px rgba(0, 0, 0, 0.34), 0 0 0 1px rgba(192, 132, 252, 0.08) !important;
              backdrop-filter: blur(20px) saturate(140%) !important;
              color: var(--md-sys-color-on-surface, #efeaf7) !important;
              min-height: 54px !important;
              transition: border-color 140ms ease, background-color 140ms ease, box-shadow 160ms ease !important;
            }
            .search-handoff-button:hover,
            .search-handoff-button:focus-visible {
              background-color: color-mix(in srgb, var(--md-sys-color-surface-container-highest, #312945) 90%, transparent) !important;
              border-color: var(--md-sys-color-primary, #d8b4fe) !important;
              box-shadow: 0 14px 38px rgba(0, 0, 0, 0.38), 0 0 0 3px rgba(192, 132, 252, 0.22) !important;
            }
            .fake-textbox {
              color: var(--md-sys-color-on-surface-variant, #c4bad4) !important;
              font-size: 15px !important;
            }
          `
        );
      }
    } catch (_) {}
  }

  function polishAboutProtectionsDoc(doc, win) {
    if (!doc?.body) return;
    try {
      // Hide Mozilla Monitor / VPN / Proxy / Mobile promotional cards
      const promoSelectors = [
        ".monitor-card",
        ".vpn-card",
        ".proxy-card",
        ".mobile-promo-card",
        "#mobile-hanger",
        ".sync-promo",
        ".etp-card .card-body a[href*='mozilla.org']",
      ];
      for (const sel of promoSelectors) {
        for (const el of doc.querySelectorAll(sel)) {
          el.hidden = true;
          el.style.setProperty("display", "none", "important");
        }
      }

      // Add sleek Mozaika shield badge next to #report-title
      const titleEl = doc.getElementById("report-title");
      if (titleEl && !titleEl.querySelector(".mozaika-protections-badge")) {
        const SVG_NS = "http://www.w3.org/2000/svg";
        const badge = doc.createElement("span");
        badge.className = "mozaika-protections-badge";
        const svg = doc.createElementNS(SVG_NS, "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("width", "22");
        svg.setAttribute("height", "22");
        svg.setAttribute("fill", "none");
        const p = doc.createElementNS(SVG_NS, "path");
        p.setAttribute("d", "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z");
        p.setAttribute("stroke", "currentColor");
        p.setAttribute("stroke-width", "2");
        p.setAttribute("stroke-linecap", "round");
        p.setAttribute("stroke-linejoin", "round");
        const check = doc.createElementNS(SVG_NS, "path");
        check.setAttribute("d", "m9 12 2 2 4-4");
        check.setAttribute("stroke", "currentColor");
        check.setAttribute("stroke-width", "2");
        check.setAttribute("stroke-linecap", "round");
        check.setAttribute("stroke-linejoin", "round");
        svg.append(p, check);
        badge.appendChild(svg);
        titleEl.prepend(badge);
      }

      // Polish <moz-card> shadow DOMs & scrub Firefox copy
      scrubFirefoxTextInNode(doc.body);
      for (const card of doc.querySelectorAll("moz-card")) {
        if (card.shadowRoot) {
          applyAdoptedSheetSafe(
            card.shadowRoot,
            win,
            "mozaika-protections-card-style",
            `
              .moz-card,
              article {
                background: var(--md-sys-color-surface-container, #1f1f25) !important;
                border: 1px solid var(--md-sys-color-outline-variant, rgba(255,255,255,0.12)) !important;
                border-radius: 22px !important;
                box-shadow: none !important;
              }
            `
          );
          scrubFirefoxTextInNode(card.shadowRoot);
        }
      }
    } catch (_) {}
  }

  function polishErrorPageDoc(doc, win) {
    if (!doc?.documentElement) return;
    try {
      const { isDark, tokenMap, css } = buildInContentTokens(null);
      doc.documentElement.setAttribute("mozaika-theme", isDark ? "dark" : "light");
      doc.documentElement.setAttribute("mozaika-error-themed", "true");
      try {
        for (const [k, v] of Object.entries(tokenMap)) {
          doc.documentElement.style.setProperty(k, v, "important");
        }
        doc.documentElement.style.setProperty("color-scheme", isDark ? "dark" : "light", "important");
      } catch (_) {}
      applyAdoptedSheetSafe(doc, win, "mozaika-error-theme", css);

      const applyCardPolish = () => {
        if (!doc.body) return;
        scrubFirefoxTextInNode(doc.body);
        const card = doc.querySelector("net-error-card");
        if (card?.shadowRoot) {
          applyAdoptedSheetSafe(
            card.shadowRoot,
            win,
            "mozaika-neterror-card-style",
            `
              :host {
                color: var(--md-sys-color-on-surface, #e4e1e9) !important;
              }
              .container,
              .error-container,
              moz-card,
              .card {
                background: var(--md-sys-color-surface-container, #1f1f25) !important;
                border: 1px solid var(--md-sys-color-outline-variant, rgba(255,255,255,0.12)) !important;
                border-radius: 24px !important;
                box-shadow: 0 18px 48px rgba(0, 0, 0, 0.24) !important;
                padding: 32px 36px !important;
              }
              .title-text, h1, h2 {
                color: var(--md-sys-color-on-surface, #e4e1e9) !important;
                letter-spacing: -0.02em !important;
              }
              p, li, .short-desc, .long-desc {
                color: var(--md-sys-color-on-surface-variant, #c8c5d0) !important;
              }
              button,
              moz-button {
                --button-border-radius: 9999px !important;
                border-radius: 9999px !important;
              }
              button.primary,
              #errorTryAgain {
                background: var(--md-sys-color-primary, #bdc2ff) !important;
                color: var(--md-sys-color-on-primary, #262b61) !important;
                border: none !important;
                font-weight: 600 !important;
              }
              #advancedPanelContainer,
              .advanced-panel {
                background: var(--md-sys-color-surface-container-low, #1b1b21) !important;
                border: 1px solid var(--md-sys-color-outline-variant, rgba(255,255,255,0.1)) !important;
                border-radius: 16px !important;
              }
              .illustrated-error-image,
              img.illustration,
              .illustration,
              .illustration-container,
              [class*="illustration"],
              img[src*="illustrations/"] {
                display: none !important;
              }
              .felt-privacy-container,
              .error-page-container,
              main {
                justify-content: center !important;
                grid-template-columns: minmax(0, 620px) !important;
              }
            `
          );
          for (const img of card.shadowRoot.querySelectorAll('img, [class*="illustration"]')) {
            const src = String(img.getAttribute?.("src") || "");
            if (src.includes("illustration") || img.className?.includes?.("illustration")) {
              img.hidden = true;
              img.style.setProperty("display", "none", "important");
            }
          }
          scrubFirefoxTextInNode(card.shadowRoot);
          for (const nested of card.shadowRoot.querySelectorAll("moz-card, moz-button, details")) {
            if (nested.shadowRoot) {
              scrubFirefoxTextInNode(nested.shadowRoot);
            }
          }
        }
      };

      applyCardPolish();
      const cardEl = doc.querySelector("net-error-card");
      if (cardEl) {
        try {
          cardEl.updateComplete?.then?.(applyCardPolish);
        } catch (_) {}
        if (cardEl.shadowRoot && !cardEl._mozaikaErrObs && win?.MutationObserver) {
          cardEl._mozaikaErrObs = new win.MutationObserver(applyCardPolish);
          cardEl._mozaikaErrObs.observe(cardEl.shadowRoot, { childList: true, subtree: true });
        }
      }
      try {
        doc.l10n?.ready?.then?.(applyCardPolish);
      } catch (_) {}
      win?.setTimeout?.(applyCardPolish, 220);
      win?.setTimeout?.(applyCardPolish, 600);
    } catch (_) {}
  }

  function registerErrorPageObserver() {
    if (isParentProcess() || globalThis.__mozaikaErrorPageObsRegistered) return;
    try {
      globalThis.__mozaikaErrorPageObsRegistered = true;
      const obs = {
        observe(subject) {
          try {
            const doc = subject;
            const docURI = String(doc?.documentURI || "");
            if (!docURI.startsWith("about:") || !isErrorPageDocURI(docURI)) return;
            const win = doc.defaultView;
            polishErrorPageDoc(doc, win);
            doc.addEventListener(
              "DOMContentLoaded",
              () => polishErrorPageDoc(doc, win),
              { once: true }
            );
          } catch (_) {}
        },
      };
      Services.obs.addObserver(obs, "document-element-inserted");
      globalThis.__mozaikaErrorPageObserver = obs;
    } catch (_) {}
  }

  function applyInContentThemeAndBranding(actor, doc, themePayload = null) {
    if (!doc?.documentElement || !isInContentManagedDoc(doc)) return false;
    const win = actor?.contentWindow || doc.defaultView;
    const href = getDocHrefLower(doc);
    const { isDark, tokenMap, css } = href.startsWith("about:privatebrowsing")
      ? buildPrivateInContentTokens()
      : buildInContentTokens(themePayload);
    doc.documentElement.setAttribute("mozaika-theme", isDark ? "dark" : "light");
    doc.documentElement.setAttribute("mozaika-incontent", "true");
    try {
      for (const [k, v] of Object.entries(tokenMap)) {
        doc.documentElement.style.setProperty(k, v, "important");
      }
      doc.documentElement.style.setProperty("color-scheme", isDark ? "dark" : "light", "important");
    } catch (_) {}
    applyAdoptedSheetSafe(doc, win, "mozaika-incontent-theme", css);
    if (href.startsWith("about:logins")) {
      polishAboutLoginsDoc(doc, win);
    } else if (href.startsWith("about:privatebrowsing")) {
      polishAboutPrivateBrowsingDoc(doc, win);
    } else if (href.startsWith("about:protections")) {
      polishAboutProtectionsDoc(doc, win);
    }
    return true;
  }

  function handleInContentEvent(actor, ev, doc) {
    if (!doc || !isInContentManagedDoc(doc)) return false;
    applyInContentThemeAndBranding(actor, doc);
    if ((ev?.type === "DOMContentLoaded" || ev?.type === "pageshow") && doc.body && !actor._inContentObs) {
      const win = actor?.contentWindow || doc.defaultView;
      const MO = win?.MutationObserver || globalThis.MutationObserver;
      if (MO) {
        actor._inContentObs = new MO(() => {
          if (!actor._dead) applyInContentThemeAndBranding(actor, doc);
        });
        actor._inContentObs.observe(doc.body, { childList: true, subtree: false });
      }
      try {
        doc.l10n?.ready?.then?.(() => {
          if (!actor._dead) applyInContentThemeAndBranding(actor, doc);
        });
      } catch (_) {}
      win?.setTimeout?.(() => {
        if (!actor._dead) applyInContentThemeAndBranding(actor, doc);
      }, 220);
      win?.setTimeout?.(() => {
        if (!actor._dead) applyInContentThemeAndBranding(actor, doc);
      }, 650);
    }
    return true;
  }

  globalThis.__mozaikaNewTabSupport = {
    bootHomeModules,
    checkLegacyCustomizeMenu,
    updateLegacySwatches,
    sanitizeXray,
    handleDocReady,
    handleLegacyThemePush,
    isInContentManagedDoc,
    applyInContentThemeAndBranding,
    handleInContentEvent,
  };

  registerChildResourceBridge();
  registerErrorPageObserver();

  if (globalThis.__mozaikaAboutNewTabProcessRegistered) {
    return;
  }

  function captureStockModule(registrar, contract) {
    try {
      if (!registrar.isContractIDRegistered(contract)) {
        return null;
      }
      const mod = _Cc[contract].getService(_Ci.nsIAboutModule);
      if (mod?.wrappedJSObject?._isMozaikaAboutWrapper) {
        return mod.wrappedJSObject._stockModule || null;
      }
      return mod;
    } catch (_) {
      return null;
    }
  }

  function createFallbackStockModule() {
    try {
      const { AboutNewTabRedirectorStub } = ChromeUtils.importESModule(
        "resource:///modules/AboutNewTabRedirector.sys.mjs"
      );
      return AboutNewTabRedirectorStub();
    } catch (_) {
      return null;
    }
  }

  function readStartupThemeSnapshot() {
    try {
      const fromChild = Services.cpmm?.sharedData?.get?.("mozaika:startupTheme");
      if (fromChild && typeof fromChild === "object") return fromChild;
    } catch (_) {}
    try {
      const fromParent = Services.ppmm?.sharedData?.get?.("mozaika:startupTheme");
      if (fromParent && typeof fromParent === "object") return fromParent;
    } catch (_) {}
    return null;
  }

  function sanitizeCssVal(v) {
    return String(v ?? "").replace(/[<>{};]/g, "").trim();
  }

  function resolveStartupWallpaperUrl(snap) {
    if (!snap || typeof snap !== "object") return "";
    if (snap.wallpaperUrl && !String(snap.wallpaperUrl).startsWith("file://")) {
      return String(snap.wallpaperUrl);
    }
    const fileUrl =
      snap.customWallpaperFileUrl && String(snap.customWallpaperFileUrl).startsWith("file://")
        ? String(snap.customWallpaperFileUrl)
        : "";
    if (!fileUrl) return "";
    if (!isHotReloadEnabled() && gChildWallpaperCache.has(fileUrl)) {
      return gChildWallpaperCache.get(fileUrl);
    }
    try {
      if (!isParentProcess()) {
        const responses = Services.cpmm?.sendSyncMessage?.(MOZAIKA_WALLPAPER_MSG, { url: fileUrl });
        const res = Array.isArray(responses) ? responses[0] : null;
        if (res?.ok && res.dataUri) {
          cacheChildWallpaper(fileUrl, res.dataUri);
          return res.dataUri;
        }
      } else if (globalThis.MozaikaBrowserManager?.readWallpaperDataUriSync) {
        const res = globalThis.MozaikaBrowserManager.readWallpaperDataUriSync(fileUrl);
        if (res?.ok && res.dataUri) {
          cacheChildWallpaper(fileUrl, res.dataUri);
          return res.dataUri;
        }
      }
    } catch (_) {}
    return "";
  }

  function buildStartupThemeInlineStyle(snap, resolvedWpUrl = "") {
    if (!snap || typeof snap !== "object") return "";
    const decls = [];
    const isDark = snap.isDark !== false;
    decls.push(`color-scheme:${isDark ? "dark" : "light"}`);
    for (const [k, v] of Object.entries(snap.cssVars || {})) {
      if (typeof k === "string" && k.startsWith("--") && v != null && v !== "") {
        decls.push(`${k}:${sanitizeCssVal(v)}`);
      }
    }
    const home = snap.home || {};
    if (home.blurEnabled) {
      if (Number.isFinite(home.blurRadius)) {
        decls.push(`--mozaika-home-blur-radius:${home.blurRadius}px`);
        decls.push(`--mozaika-blur-radius:${home.blurRadius}px`);
      }
      if (Number.isFinite(home.blurSaturate)) {
        decls.push(`--mozaika-home-blur-saturate:${home.blurSaturate}%`);
        decls.push(`--mozaika-blur-saturate:${home.blurSaturate}%`);
      }
      if (Number.isFinite(home.surfaceMix)) {
        decls.push(`--mozaika-home-surface-mix:${home.surfaceMix}%`);
        decls.push(`--mozaika-blur-surface-mix:${home.surfaceMix}%`);
      }
      if (Number.isFinite(home.floatingMix)) {
        decls.push(`--mozaika-home-floating-mix:${home.floatingMix}%`);
        decls.push(`--mozaika-blur-floating-mix:${home.floatingMix}%`);
      }
      if (Number.isFinite(home.tintPct)) {
        decls.push(`--mozaika-home-tint-pct:${home.tintPct}%`);
      }
    }
    const wpUrl =
      resolvedWpUrl ||
      (snap.wallpaperUrl && !String(snap.wallpaperUrl).startsWith("file://")
        ? String(snap.wallpaperUrl)
        : "");
    if (wpUrl) {
      const safeUrl = String(wpUrl).replace(/["<>]/g, "");
      decls.push(`--mozaika-wallpaper-url:url("${safeUrl}")`);
      decls.push(`--mozaika-window-backdrop:url("${safeUrl}")`);
    } else if (snap.solidColor && /^#[0-9a-fA-F]{6}$/.test(snap.solidColor)) {
      decls.push(`--mozaika-window-backdrop:${snap.solidColor}`);
    } else if (snap.ambientGradient) {
      decls.push(`--mozaika-window-backdrop:${sanitizeCssVal(snap.ambientGradient)}`);
    }
    const bgSurface = sanitizeCssVal(snap.solidColor || snap.surface || (isDark ? "#131318" : "#fbf8ff"));
    return `<style id="mozaika-startup-theme">:root{${decls.join(";")}}html,body{background-color:${bgSurface};}</style>`;
  }

  function rewriteHtmlForAboutPage(rawHtml, preloadedSnap = null) {
    let html = rawHtml.replace(
      /<script\b[^>]*\bsrc=["'](resource:\/\/mozaika\/[^"']*mozaika-home\.mjs(?:\?[^"']*)?)["'][^>]*>\s*<\/script>/i,
      '<meta name="mozaika-entry-module" content="$1" />'
    );
    const snap = preloadedSnap || readStartupThemeSnapshot();
    if (!snap) return html;

    const isDark = snap.isDark !== false;
    const mode = snap.mode === "firefox" ? "firefox" : "materialYou";
    const home = snap.home || {};
    const grid = ["4x4", "5x4", "6x4", "7x5", "9x7"].includes(home.gridPreset) ? home.gridPreset : "5x4";
    const iconSize = ["small", "medium", "large"].includes(home.iconSize) ? home.iconSize : "medium";
    const searchPos = home.searchPosition === "bottom" ? "bottom" : "top";
    const blurAttrs = home.blurEnabled
      ? ` mozaika-blur-ui="true" mozaika-blur-intensity="${sanitizeCssVal(home.blurIntensity || "balanced")}"`
      : "";
    const resolvedWpUrl = resolveStartupWallpaperUrl(snap);
    const wpAttr = resolvedWpUrl ? ' mozaika-wallpaper="true"' : "";

    html = html.replace(
      /<html\b[^>]*>/i,
      `<html lang="en" data-grid-preset="${grid}" data-icon-size="${iconSize}" data-search-position="${searchPos}" data-home-loading="true" mozaika-theme-mode="${mode}" mozaika-theme-dark="${isDark ? "true" : "false"}"${blurAttrs}${wpAttr}>`
    );

    if (resolvedWpUrl) {
      const safeAttrUrl = String(resolvedWpUrl).replace(/["<>]/g, "");
      html = html.replace(
        /<img\b[^>]*\bid=["']mozaika-home-backdrop-img["'][^>]*\/?>/i,
        `<img id="mozaika-home-backdrop-img" alt="" decoding="sync" loading="eager" src="${safeAttrUrl}" />`
      );
    }

    const startupStyle = buildStartupThemeInlineStyle(snap, resolvedWpUrl);
    if (startupStyle) {
      html = html.replace(/<\/head>/i, `${startupStyle}\n  </head>`);
    }
    return html;
  }

  class MozaikaAboutNewTabModule {
    constructor(stockModule, role) {
      this._stockModule = stockModule || null;
      this._role = role;
      this._isMozaikaAboutWrapper = true;
      this._addonInitialized = false;
      const { promise, resolve } = Promise.withResolvers();
      this._addonPromise = promise;
      this._addonResolve = resolve;
      this.wrappedJSObject = this;
    }

    _getStockModule() {
      if (!this._stockModule) {
        this._stockModule = createFallbackStockModule();
      }
      return this._stockModule;
    }

    notifyBuiltInAddonInitialized() {
      this._addonInitialized = true;
      try {
        this._addonResolve?.();
      } catch (_) {}
      try {
        this._getStockModule()?.wrappedJSObject?.notifyBuiltInAddonInitialized?.();
      } catch (_) {}
    }

    get promiseBuiltInAddonInitialized() {
      const stockPromise = this._getStockModule()?.wrappedJSObject?.promiseBuiltInAddonInitialized;
      return stockPromise || this._addonPromise;
    }

    getURIFlags(aURI) {
      if (!isMozaikaHomeEnabled()) {
        const stock = this._getStockModule();
        if (stock) {
          return stock.getURIFlags(aURI);
        }
      }
      return (
        _Ci.nsIAboutModule.ALLOW_SCRIPT |
        _Ci.nsIAboutModule.ENABLE_INDEXED_DB |
        _Ci.nsIAboutModule.URI_MUST_LOAD_IN_CHILD |
        _Ci.nsIAboutModule.URI_CAN_LOAD_IN_PRIVILEGEDABOUT_PROCESS |
        _Ci.nsIAboutModule.URI_SAFE_FOR_UNTRUSTED_CONTENT
      );
    }

    getChromeURI(aURI) {
      if (isMozaikaHomeEnabled()) {
        return Services.io.newURI(MOZAIKA_HOME_URI);
      }
      const stock = this._getStockModule();
      if (stock?.getChromeURI) {
        return stock.getChromeURI(aURI);
      }
      return Services.io.newURI("chrome://browser/content/blanktab.html");
    }

    newChannel(aURI, aLoadInfo) {
      if (!isMozaikaHomeEnabled()) {
        const stock = this._getStockModule();
        if (stock) {
          return stock.newChannel(aURI, aLoadInfo);
        }
        const blankURI = Services.io.newURI("chrome://browser/content/blanktab.html");
        const fallbackChannel = Services.io.newChannelFromURIWithLoadInfo(blankURI, aLoadInfo);
        fallbackChannel.originalURI = aURI;
        return fallbackChannel;
      }

      disqualifyStartupCacheIfNeeded();

      if (aURI?.spec?.startsWith("about:home") && aURI?.query === "jscache") {
        const stream = _Cc["@mozilla.org/io/string-input-stream;1"].createInstance(
          _Ci.nsIStringInputStream
        );
        stream.setUTF8Data("/* mozaika-home */");
        const channel = _Cc["@mozilla.org/network/input-stream-channel;1"].createInstance(
          _Ci.nsIInputStreamChannel
        );
        channel.QueryInterface(_Ci.nsIChannel);
        channel.setURI(aURI);
        channel.loadInfo = aLoadInfo;
        channel.contentStream = stream;
        channel.contentType = "application/javascript";
        return channel;
      }

      const snap = readStartupThemeSnapshot();
      let rawHtml = "";
      if (
        !isParentProcess() &&
        !isHotReloadEnabled() &&
        !gChildResourceTextCache.has(MOZAIKA_HOME_PATH)
      ) {
        try {
          const bundleRes = Services.cpmm?.sendSyncMessage?.(MOZAIKA_HOME_BUNDLE_MSG, {
            customWallpaperFileUrl: snap?.customWallpaperFileUrl || "",
          });
          const bundle = Array.isArray(bundleRes) ? bundleRes[0] : null;
          if (bundle?.ok && typeof bundle.html === "string") {
            rawHtml = bundle.html;
            gChildResourceTextCache.set(MOZAIKA_HOME_PATH, bundle.html);
            if (bundle.modules && typeof bundle.modules === "object") {
              for (const [modPath, modSrc] of Object.entries(bundle.modules)) {
                if (typeof modSrc === "string") {
                  gChildResourceTextCache.set(modPath, modSrc);
                }
              }
            }
            if (bundle.wallpaperDataUri && snap?.customWallpaperFileUrl) {
              cacheChildWallpaper(snap.customWallpaperFileUrl, bundle.wallpaperDataUri);
            }
          }
        } catch (_) {}
      }
      if (!rawHtml) {
        rawHtml = readMozaikaResourceTextSync(MOZAIKA_HOME_PATH);
      }
      const html = rewriteHtmlForAboutPage(rawHtml, snap);
      const stream = _Cc["@mozilla.org/io/string-input-stream;1"].createInstance(
        _Ci.nsIStringInputStream
      );
      stream.setUTF8Data(html);

      const channel = _Cc["@mozilla.org/network/input-stream-channel;1"].createInstance(
        _Ci.nsIInputStreamChannel
      );
      channel.QueryInterface(_Ci.nsIChannel);
      channel.setURI(Services.io.newURI(MOZAIKA_HOME_URI));
      channel.originalURI = aURI;
      channel.loadInfo = aLoadInfo;
      channel.contentStream = stream;
      channel.contentType = "text/html";
      channel.contentCharset = "UTF-8";
      return channel;
    }

    QueryInterface = ChromeUtils.generateQI(["nsIAboutModule"]);
  }

  try {
    const registrar = Components.manager.QueryInterface(_Ci.nsIComponentRegistrar);

    const existingNewTab = captureStockModule(registrar, CONTRACT_NEWTAB);
    const existingHome = captureStockModule(registrar, CONTRACT_HOME);

    if (
      existingNewTab?.wrappedJSObject?._isMozaikaAboutWrapper &&
      existingHome?.wrappedJSObject?._isMozaikaAboutWrapper
    ) {
      globalThis.__mozaikaAboutNewTabProcessRegistered = true;
      return;
    }

    const newTabSingleton = new MozaikaAboutNewTabModule(existingNewTab, "newtab");
    const homeSingleton = new MozaikaAboutNewTabModule(existingHome || existingNewTab, "home");

    const registerContract = (cidStr, contract, description, singleton) => {
      const cid = Components.ID(cidStr);
      const factory = {
        createInstance(iid) {
          return singleton.QueryInterface(iid);
        },
        QueryInterface: ChromeUtils.generateQI(["nsIFactory"]),
      };
      registrar.registerFactory(cid, description, contract, factory);
    };

    registerContract(
      CID_NEWTAB_STR,
      CONTRACT_NEWTAB,
      "Mozaika About NewTab Module (about:newtab)",
      newTabSingleton
    );
    registerContract(
      CID_HOME_STR,
      CONTRACT_HOME,
      "Mozaika About Home Module (about:home)",
      homeSingleton
    );

    globalThis.__mozaikaAboutNewTabProcessRegistered = true;
  } catch (err) {
    console.error("[MozaikaAboutNewTabProcess] Failed to register about:newtab/home:", err);
  }
})();
