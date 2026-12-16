/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * MozaikaFarblingChild.sys.mjs
 *
 * Gecko JSWindowActorChild for Mozaika's Brave-style Farbling Protection.
 * Catches early DOM lifecycle (`DOMWindowCreated`, `DOMContentLoaded`, `pageshow`)
 * and synchronously injects the Farbling core hooks in the content global before page scripts execute.
 */

const ActorChildBase = globalThis.JSWindowActorChild || class {};

function findAnchorFromEvent(event) {
  if (!event) return null;
  const isLinkEl = (node) => {
    if (!node || (node.nodeType && node.nodeType !== 1)) return false;
    const tag = String(node.localName || node.tagName || "").toLowerCase();
    if (tag !== "a" && tag !== "area") return false;
    return Boolean(
      node.hasAttribute?.("href") ||
      node.hasAttribute?.("xlink:href") ||
      node.href?.baseVal ||
      node.href
    );
  };

  if (typeof event.composedPath === "function") {
    try {
      const path = event.composedPath();
      if (Array.isArray(path)) {
        for (const node of path) {
          if (isLinkEl(node)) return node;
          if (node?.nodeType === 3 && isLinkEl(node.parentElement)) {
            return node.parentElement;
          }
        }
      }
    } catch (_) {}
  }

  const starts = [event.originalTarget, event.target].filter(Boolean);
  for (const start of starts) {
    let cur = start.nodeType === 3 ? (start.parentElement || start.parentNode) : start;
    let steps = 0;
    while (cur && steps < 64) {
      steps++;
      if (isLinkEl(cur)) return cur;
      const closest = cur.closest?.("a[href]") || cur.closest?.("area[href]");
      if (closest) return closest;
      cur = cur.parentElement || cur.parentNode || cur.getRootNode?.()?.host || null;
    }
  }
  return null;
}

function getConfigSync() {
  const prefs = typeof Services !== "undefined" ? Services.prefs : null;
  const mode = prefs?.getStringPref?.("mozaika.farbling.mode", "balanced") || "balanced";
  const canvas = prefs?.getBoolPref?.("mozaika.farbling.canvas.enabled", true) ?? true;
  const audio = prefs?.getBoolPref?.("mozaika.farbling.audio.enabled", true) ?? true;
  const webgl = prefs?.getBoolPref?.("mozaika.farbling.webgl.enabled", true) ?? true;
  const clientrects = prefs?.getBoolPref?.("mozaika.farbling.clientrects.enabled", true) ?? true;
  const hardware = prefs?.getBoolPref?.("mozaika.farbling.hardware.enabled", true) ?? true;
  const whitelist =
    prefs?.getStringPref?.(
      "mozaika.farbling.whitelist",
      "figma.com,canva.com,photopea.com"
    ) || "figma.com,canva.com,photopea.com";

  let sessionSecret = prefs?.getStringPref?.("mozaika.farbling.sessionSecret", "") || "";
  if (!sessionSecret) {
    sessionSecret = "mozaika_default_session";
  }

  return {
    sessionSecret,
    mode,
    canvas,
    audio,
    webgl,
    clientrects,
    hardware,
    whitelist,
  };
}

function logToRuntime() {}

export class MozaikaFarblingChild extends ActorChildBase {
  handleEvent(event) {
    const t = event.type;
    if (t === "DOMWindowCreated" || t === "DOMContentLoaded" || t === "pageshow") {
      this.injectFarblingSync();
    } else if (t === "pagehide") {
      this._reportEditable(false);
    } else if (t === "focusin") {
      const doc = this.document || this.contentWindow?.document || null;
      let el = null;
      try { el = event.composedPath?.()?.[0] || null; } catch (_) {}
      this._reportEditable(this._isEditableEl(el || event.originalTarget || event.target, doc));
    } else if (t === "focusout") {
      const doc = this.document || this.contentWindow?.document || null;
      this._reportEditable(Boolean(event.relatedTarget && this._isEditableEl(event.relatedTarget, doc)));
    } else if (t === "blur") {
      if (event.target === this.contentWindow || event.target === this.document) this._reportEditable(false);
    } else if (t === "click") {
      this.handleContentClick(event);
    } else if (t === "keydown") {
      this.handleContentKeyDown(event);
    }
  }

  matchesGlanceActivation(event) {
    if (!event) return false;
    const prefs = typeof Services !== "undefined" ? Services.prefs : null;
    if (prefs?.getPrefType?.("mozaika.peek.enabled") === (prefs.PREF_BOOL || 128)) {
      if (prefs.getBoolPref("mozaika.peek.enabled", true) === false) {
        return false;
      }
    }
    let method = "alt";
    if (prefs?.getPrefType?.("mozaika.peek.activationMethod") === (prefs.PREF_STRING || 32)) {
      method = prefs.getStringPref("mozaika.peek.activationMethod", "alt") || "alt";
    }
    if (method === "off") return false;
    if (method === "ctrl+alt") {
      return Boolean(event.altKey && event.ctrlKey && !event.shiftKey && !event.metaKey);
    }
    if (method === "shift+alt") {
      return Boolean(event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey);
    }
    return Boolean(event.altKey && !event.ctrlKey && !event.shiftKey && !event.metaKey);
  }

  isParentClickForMinimizedGlance() {
    try {
      const pip = Services?.cpmm?.sharedData?.get?.("mozaika:glancePiP");
      if (!pip || !pip.active) return false;
      const bcId = String(
        this.browsingContext?.browserId ?? this.browsingContext?.top?.id ?? ""
      );
      if (!bcId) return false;
      if (Array.isArray(pip.peekBrowserIds) && pip.peekBrowserIds.includes(bcId)) {
        return false;
      }
      if (Array.isArray(pip.parentBrowserIds) && pip.parentBrowserIds.length > 0) {
        return pip.parentBrowserIds.includes(bcId);
      }
    } catch (_) {}
    return false;
  }

  getPinnedTabGlanceInfo() {
    try {
      const pinnedData = Services?.cpmm?.sharedData?.get?.("mozaika:pinnedGlance");
      if (!pinnedData || !pinnedData.enabled || !pinnedData.tabs) return null;
      const bcId = String(
        this.browsingContext?.browserId ?? this.browsingContext?.top?.id ?? ""
      );
      if (!bcId) return null;
      if (
        Array.isArray(pinnedData.peekBrowserIds) &&
        pinnedData.peekBrowserIds.includes(bcId)
      ) {
        return null;
      }
      return pinnedData.tabs[bcId] || null;
    } catch (_) {
      return null;
    }
  }

  _getBaseDomain(urlStr) {
    try {
      const host = new URL(urlStr).hostname.toLowerCase().replace(/^www\./, "");
      if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host) || host.includes(":")) {
        return host;
      }
      const parts = host.split(".").filter(Boolean);
      if (parts.length <= 2) return host;
      const lastTwo = parts.slice(-2).join(".");
      if (
        /^(co|com|org|net|gov|edu|ac)\.[a-z]{2}$/.test(lastTwo) &&
        parts.length >= 3
      ) {
        return parts.slice(-3).join(".");
      }
      return lastTwo;
    } catch (_) {
      return "";
    }
  }

  _normalizeComparableUrl(urlStr) {
    try {
      const u = new URL(urlStr);
      return `${u.origin}${u.pathname.replace(/\/+$/, "")}${u.search}`.toLowerCase();
    } catch (_) {
      return String(urlStr || "").trim().toLowerCase();
    }
  }

  _isLikelyAuthUrl(urlStr) {
    try {
      const u = new URL(urlStr);
      const host = u.hostname.toLowerCase();
      if (
        host === "accounts.google.com" ||
        host === "login.microsoftonline.com" ||
        host === "login.live.com" ||
        host === "appleid.apple.com" ||
        host === "id.atlassian.com" ||
        host.endsWith(".auth0.com") ||
        host.endsWith(".okta.com")
      ) {
        return true;
      }
    } catch (_) {}
    return false;
  }

  _shouldOpenPinnedClickInGlance(link, pinnedInfo) {
    if (!link || !pinnedInfo) return false;
    const url = String(link.resolvedUrl || "").trim();
    if (!/^https?:\/\//i.test(url)) return false;
    if (this._isSamePageHashLink(url)) return false;

    const anchorTarget = String(link.anchor?.getAttribute?.("target") || "")
      .trim()
      .toLowerCase();
    const opensNewContext = Boolean(
      anchorTarget &&
        anchorTarget !== "_self" &&
        anchorTarget !== "_top" &&
        anchorTarget !== "_parent" &&
        !this.contentWindow?.document?.querySelector?.(`iframe[name="${anchorTarget}"]`)
    );
    if (opensNewContext) {
      return true;
    }

    const mode = pinnedInfo.lockMode || "domain";
    if (mode === "off") return false;
    if (this._isLikelyAuthUrl(url)) return false;

    const refUrl = pinnedInfo.lockedUrl || this.contentWindow?.location?.href || "";
    if (!refUrl) return false;

    if (mode === "strict") {
      return this._normalizeComparableUrl(url) !== this._normalizeComparableUrl(refUrl);
    }
    if (mode === "domain") {
      const targetBase = this._getBaseDomain(url);
      const sourceBase = pinnedInfo.baseDomain || this._getBaseDomain(refUrl);
      return Boolean(targetBase && sourceBase && targetBase !== sourceBase);
    }
    return false;
  }

  _extractLinkFromClick(event) {
    const anchor = findAnchorFromEvent(event);
    if (!anchor) return null;
    if (anchor.hasAttribute?.("download")) return null;

    const rawHref = String(
      anchor.getAttribute?.("href") ||
        anchor.getAttribute?.("xlink:href") ||
        anchor.href?.baseVal ||
        anchor.href ||
        ""
    ).trim();
    if (
      !rawHref ||
      rawHref.startsWith("#") ||
      rawHref.startsWith("javascript:") ||
      rawHref.startsWith("mailto:") ||
      rawHref.startsWith("tel:")
    ) {
      return null;
    }

    let resolvedUrl = rawHref;
    try {
      const base =
        anchor.ownerDocument?.location?.href || this.contentWindow?.location?.href || "";
      resolvedUrl = base ? new URL(rawHref, base).href : rawHref;
    } catch (_) {}

    if (
      !resolvedUrl ||
      resolvedUrl.startsWith("javascript:") ||
      resolvedUrl.startsWith("mailto:") ||
      resolvedUrl.startsWith("tel:")
    ) {
      return null;
    }

    const rect = anchor.getBoundingClientRect?.() || {
      left: event.clientX || 0,
      top: event.clientY || 0,
      width: 0,
      height: 0,
    };
    const zoom = Number(this.browsingContext?.fullZoom) || 1;
    const originRect = {
      left: (Number(rect.left) || 0) * zoom,
      top: (Number(rect.top) || 0) * zoom,
      width: (Number(rect.width) || 0) * zoom,
      height: (Number(rect.height) || 0) * zoom,
    };

    return {
      anchor,
      resolvedUrl,
      title: String(anchor.textContent || "").trim().slice(0, 120),
      originRect,
    };
  }

  _isSamePageHashLink(resolvedUrl) {
    try {
      const curHref = this.contentWindow?.location?.href;
      if (!curHref || !resolvedUrl) return false;
      const target = new URL(resolvedUrl);
      const current = new URL(curHref);
      return (
        Boolean(target.hash) &&
        target.origin === current.origin &&
        target.pathname === current.pathname &&
        target.search === current.search
      );
    } catch (_) {
      return false;
    }
  }

  handleContentClick(event) {
    if (!event || event.defaultPrevented || event.button !== 0) return;

    const isGlanceMod = this.matchesGlanceActivation(event);
    const isPlainClick =
      !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    const isMinimizedParent = !isGlanceMod && isPlainClick && this.isParentClickForMinimizedGlance();
    const pinnedInfo =
      !isGlanceMod && !isMinimizedParent && isPlainClick
        ? this.getPinnedTabGlanceInfo()
        : null;
    if (!isGlanceMod && !isMinimizedParent && !pinnedInfo) return;

    const link = this._extractLinkFromClick(event);
    if (!link) return;
    if (isMinimizedParent && this._isSamePageHashLink(link.resolvedUrl)) {
      return;
    }
    if (pinnedInfo && !this._shouldOpenPinnedClickInGlance(link, pinnedInfo)) {
      return;
    }

    event.preventDefault?.();
    event.stopPropagation?.();
    event.stopImmediatePropagation?.();

    try {
      this.sendAsyncMessage(
        isMinimizedParent ? "MozaikaGlance:UpdateMinimizedLink" : "MozaikaGlance:OpenLink",
        {
          url: link.resolvedUrl,
          title: link.title,
          originRect: link.originRect,
          trigger: isMinimizedParent
            ? "minimized-parent-click"
            : pinnedInfo
            ? "pinned-redirect"
            : "alt-click",
        }
      );
    } catch (_) {}
  }

  _isEditableEl(el, doc) {
    if (doc?.designMode === "on") return true;
    let n = el || doc?.activeElement || null;
    for (let i = 0; n && i < 12; i++) {
      const sr = n.openOrClosedShadowRoot || n.shadowRoot;
      if (sr?.activeElement && sr.activeElement !== n) n = sr.activeElement;
      else break;
    }
    if (n?.nodeType === 3) n = n.parentElement || n.parentNode;
    if (!n) return false;
    if (n.ownerDocument?.designMode === "on" || n.isContentEditable) return true;
    const tag = String(n.localName || n.tagName || "").toLowerCase();
    if (tag === "textarea" || tag === "html:textarea") return !n.disabled;
    if (tag === "input" || tag === "html:input") {
      if (n.disabled) return false;
      const ty = String(n.type || "text").toLowerCase();
      return !/^(button|checkbox|radio|submit|reset|range|color|file|image|hidden)$/.test(ty);
    }
    try {
      if (n.closest?.('[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]')) return true;
    } catch (_) {}
    return /^(textbox|searchbox|combobox|spinbutton)$/.test(String(n.getAttribute?.("role") || "").toLowerCase());
  }

  _reportEditable(val) {
    const next = Boolean(val);
    if (!next && this._lastEditable === false) return;
    this._lastEditable = next;
    let frameId = "frame";
    try { frameId = String(this.browsingContext?.id ?? this.contentWindow?.location?.href ?? "frame"); } catch (_) {}
    try { this.sendAsyncMessage("MozaikaFocus:EditableState", { frameId, isEditable: next }); } catch (_) {}
  }

  handleContentKeyDown(event) {
    if (event?.key === "Escape") {
      try { this.sendAsyncMessage("MozaikaGlance:EscapeKey", {}); } catch (_) {}
    }
  }

  injectFarblingSync() {
    const win = this.contentWindow;
    if (!win) return;
    if (win.__mozaika_farbling_injected) return;

    // Skip internal and non-web/file schemes
    const href = String(win.location?.href || "");
    if (
      !href.startsWith("http://") &&
      !href.startsWith("https://") &&
      !href.startsWith("file://")
    ) {
      return;
    }

    win.__mozaika_farbling_injected = true;
    logToRuntime("Injecting farbling into: " + href);

    try {
      this.sendAsyncMessage("MozaikaFarbling:Injected", {
        url: href,
        hostname: String(win.location?.hostname || href),
      });
    } catch (_) {}

    try {
      const config = getConfigSync();
      if (!config || config.mode === "disabled") return;

      const targetWin = win.wrappedJSObject || win;
      const core = globalThis.MozaikaFarblingCore || null;
      let code = "";
      if (core) {
        core.applyFarblingToWindow(targetWin, config);
        if (win !== targetWin) {
          core.applyFarblingToWindow(win, config);
        }
        code = core.getFarblingBootstrapScript(config);
      } else {
        const template =
          Services?.cpmm?.initialProcessData?.mozaikaFarblingTemplate || "";
        if (template) {
          code = template.replace(
            '"__MOZAIKA_CFG_TOKEN__"',
            JSON.stringify(config)
          );
        }
      }

      if (code && typeof Cu !== "undefined" && Cu.Sandbox && Cu.evalInSandbox) {
        try {
          const sandbox = new Cu.Sandbox(win, {
            sandboxPrototype: targetWin,
            sameZoneAs: win,
            wantXrays: false,
            isWebExtensionContentScript: false,
          });
          Cu.evalInSandbox(code, sandbox);
        } catch (sbErr) {
          logToRuntime("Sandbox injection notice: " + sbErr);
        }
      }
      logToRuntime("Farbling successfully applied to " + href);
    } catch (e) {
      logToRuntime("Warning applying farbling: " + e);
      console.warn("[MozaikaFarblingChild] Warning applying farbling:", e);
    }
  }
}
