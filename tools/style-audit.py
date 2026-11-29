#!/usr/bin/env python3
"""
Mozaika Browser — Live Style, Material You Theme & Blur Tint Audit
-----------------------------------------------------------------
Launches Mozaika in an isolated temporary profile via Marionette, opens native
toolbar popups, search bar suggestions, bookmark card, translations panel,
downloads, extensions, site trust/identity, context menus, and Mozaika popovers
across Blur ON (Dark & Light) and Blur OFF modes, inspects computed surfaces,
shadow DOM parts, inner controls, Material You token adherence, foreign Photon
accent leaks, horizontal clipping, WCAG text contrast, and blur-setting gating,
and writes a structured JSON audit report + screenshots.
"""

import argparse
import base64
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time

DEFAULT_EXE = r"E:\B Projects\mozaika\mozaika.exe"
DEFAULT_DEV_PROFILE = r"E:\B Projects\mozaika\.dev-profile"
PORT = 2828


def send_msg(sock, obj):
    payload = json.dumps(obj).encode("utf-8")
    sock.sendall(f"{len(payload)}:".encode("ascii") + payload)


def recv_msg(sock):
    buf = b""
    while b":" not in buf:
        chunk = sock.recv(4096)
        if not chunk:
            raise EOFError("Marionette connection closed")
        buf += chunk
    colon = buf.index(b":")
    length = int(buf[:colon].decode("ascii"))
    rest = buf[colon + 1 :]
    while len(rest) < length:
        chunk = sock.recv(65536)
        if not chunk:
            raise EOFError("Marionette truncated message")
        rest += chunk
    return json.loads(rest[:length].decode("utf-8"))


def call(sock, msgid, cmd, params=None):
    send_msg(sock, [0, msgid, cmd, params or {}])
    while True:
        msg = recv_msg(sock)
        if msg[0] == 1 and msg[1] == msgid:
            if msg[2] is not None:
                raise RuntimeError(f"{cmd} failed: {msg[2]}")
            return msg[3]


def wait_for_port(host, port, timeout=25.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with socket.create_connection((host, port), timeout=1.0):
                return True
        except OSError:
            time.sleep(0.25)
    return False


class MarionetteChrome:
    def __init__(self, sock):
        self.sock = sock
        self.msgid = 1
        recv_msg(sock)
        self.cmd("WebDriver:NewSession", {})
        self.cmd("Marionette:SetContext", {"value": "chrome"})

    def cmd(self, name, params=None):
        res = call(self.sock, self.msgid, name, params or {})
        self.msgid += 1
        return res

    def set_context(self, value):
        self.cmd("Marionette:SetContext", {"value": value})

    def js(self, script, args=None):
        res = self.cmd("WebDriver:ExecuteScript", {"script": script, "args": args or []})
        return res.get("value")

    def js_async(self, script, args=None):
        res = self.cmd("WebDriver:ExecuteAsyncScript", {"script": script, "args": args or []})
        return res.get("value")

    def screenshot(self, out_path):
        res = self.cmd("WebDriver:TakeScreenshot", {"full": False})
        with open(out_path, "wb") as f:
            f.write(base64.b64decode(res["value"]))
        return out_path


AUDIT_JS_HELPERS = r"""
  window.__mozaikaAuditHelpers = (() => {
    const parseColor = (str) => {
      if (!str || str === "transparent" || str === "none") return { r: 0, g: 0, b: 0, a: 0 };
      let m = String(str).match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)/i);
      if (m) {
        let a = m[4] !== undefined ? parseFloat(m[4]) : 1;
        if (String(m[4] || "").endsWith("%")) a /= 100;
        return { r: parseFloat(m[1]), g: parseFloat(m[2]), b: parseFloat(m[3]), a };
      }
      m = String(str).match(/color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)/i);
      if (m) {
        let a = m[4] !== undefined ? parseFloat(m[4]) : 1;
        if (String(m[4] || "").endsWith("%")) a /= 100;
        return { r: parseFloat(m[1]) * 255, g: parseFloat(m[2]) * 255, b: parseFloat(m[3]) * 255, a };
      }
      m = String(str).match(/^#([0-9a-f]{6})$/i);
      if (m) {
        return {
          r: parseInt(m[1].slice(0, 2), 16),
          g: parseInt(m[1].slice(2, 4), 16),
          b: parseInt(m[1].slice(4, 6), 16),
          a: 1,
        };
      }
      return null;
    };

    const luminance = ({ r, g, b }) => {
      const f = (c) => {
        const v = c / 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };

    const blendOver = (fg, bg) => {
      const a = Math.max(0, Math.min(1, fg.a ?? 1));
      return {
        r: fg.r * a + bg.r * (1 - a),
        g: fg.g * a + bg.g * (1 - a),
        b: fg.b * a + bg.b * (1 - a),
        a: 1,
      };
    };

    const contrastRatio = (c1, c2) => {
      const l1 = luminance(c1);
      const l2 = luminance(c2);
      const hi = Math.max(l1, l2);
      const lo = Math.min(l1, l2);
      return Number(((hi + 0.05) / (lo + 0.05)).toFixed(2));
    };

    const resolveCssColor = (val) => {
      if (!val || val === "transparent" || val === "none") return parseColor(val);
      const probe = document.createElement("div");
      probe.style.color = val;
      probe.style.display = "none";
      document.documentElement.appendChild(probe);
      const resolved = getComputedStyle(probe).color;
      probe.remove();
      return parseColor(resolved);
    };

    const colorDist = (a, b) => {
      if (!a || !b) return 999;
      return Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
    };

    const isOpaqueOrNeutral = (c) => {
      if (!c) return true;
      const max = Math.max(c.r, c.g, c.b);
      const min = Math.min(c.r, c.g, c.b);
      return (max - min) < 6;
    };

    // Stock Firefox Photon/Nova/system accents that clash with Material You palettes
    const STOCK_LEAK_HEXES = [
      { name: "Photon Blue", rgb: { r: 0, g: 96, b: 223 } },
      { name: "Photon Light Blue", rgb: { r: 0, g: 102, b: 204 } },
      { name: "Nova Selected Blue", rgb: { r: 0, g: 99, b: 235 } },
      { name: "Nova Trust Violet Light", rgb: { r: 234, g: 221, b: 255 } },
      { name: "Nova Trust Violet Dark", rgb: { r: 62, g: 49, b: 95 } },
      { name: "Photon Dark Cyan", rgb: { r: 0, g: 221, b: 255 } },
      { name: "Mozaika Hardcoded Cyan", rgb: { r: 0, g: 202, b: 219 } },
      { name: "Photon Purple", rgb: { r: 144, g: 89, b: 255 } },
    ];

    const collectLeafTextElements = (hostEl) => {
      if (!hostEl) return [];
      const results = [];
      const walk = (el) => {
        if (!el || el.nodeType !== 1) return;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") return;
        const tag = String(el.tagName || "").toLowerCase();
        const isControl = [
          "button",
          "input",
          "select",
          "textarea",
          "a",
          "label",
          "h1",
          "h2",
          "h3",
          "strong",
        ].includes(tag);
        const hasDirectText = Array.from(el.childNodes).some(
          (n) => n.nodeType === 3 && n.textContent.trim().length > 0
        );
        if (isControl || hasDirectText) {
          results.push(el);
        }
        for (const ch of el.children || []) {
          walk(ch);
        }
      };
      walk(hostEl);
      return results;
    };

    const inspectSurface = (name, hostEl, surfaceEl = null, sampleTextEls = []) => {
      const root = document.documentElement;
      const blurOn = root.getAttribute("mozaika-blur-ui") === "true";
      const isDark = root.getAttribute("mozaika-theme-dark") !== "false";
      const isHomeAudit = name.startsWith("home-") || name === "about-home";
      const rootSurface =
        resolveCssColor(getComputedStyle(root).getPropertyValue("--md-sys-color-surface")) ||
        (isDark ? { r: 19, g: 19, b: 24, a: 1 } : { r: 251, g: 248, b: 255, a: 1 });
      const primaryRgb = resolveCssColor(getComputedStyle(root).getPropertyValue("--md-sys-color-primary"));

      if (!hostEl) {
        return { name, present: false, issues: ["Container element not found in DOM"] };
      }

      const tagLower = String(hostEl.tagName || "").toLowerCase();
      const isMenuPopup = tagLower === "menupopup";
      const isPanel = tagLower === "panel";
      const partContent = !surfaceEl && hostEl.shadowRoot
        ? hostEl.shadowRoot.querySelector('[part="content"]')
        : null;
      const target = surfaceEl || partContent || hostEl;
      const csHost = getComputedStyle(hostEl);
      const csTarget = getComputedStyle(target);
      const rect = (partContent || target).getBoundingClientRect();

      let bgStr = csTarget.backgroundColor;
      let bgParsed = parseColor(bgStr);
      let resolvedViaVar = false;

      // UA shadow root on <menupopup>/<panel> paints --panel-background-color onto ::part(content)
      if ((!bgParsed || bgParsed.a === 0) && (isMenuPopup || isPanel)) {
        const panelBgVar = csHost.getPropertyValue("--panel-background-color")?.trim();
        if (panelBgVar) {
          const p = resolveCssColor(panelBgVar);
          if (p) {
            bgParsed = p;
            bgStr = `${panelBgVar} -> rgba(${Math.round(p.r)}, ${Math.round(p.g)}, ${Math.round(p.b)}, ${p.a.toFixed(2)})`;
            resolvedViaVar = true;
          }
        }
      }

      if ((!bgParsed || bgParsed.a === 0) && target !== hostEl) {
        const hostBg = parseColor(csHost.backgroundColor);
        if (hostBg && hostBg.a > 0) {
          bgParsed = hostBg;
          bgStr = csHost.backgroundColor;
        }
      }

      const bdColor = resolvedViaVar
        ? (csHost.getPropertyValue("--panel-border-color")?.trim() || csTarget.borderTopColor)
        : csTarget.borderTopColor;
      const bdWidth = csTarget.borderTopWidth;
      const radius = isMenuPopup
        ? (csHost.getPropertyValue("--panel-border-radius")?.trim() || csTarget.borderRadius)
        : csTarget.borderRadius;
      const backdrop = csTarget.backdropFilter && csTarget.backdropFilter !== "none"
        ? csTarget.backdropFilter
        : csHost.backdropFilter;
      const boxShadow = csTarget.boxShadow !== "none" ? csTarget.boxShadow : csHost.boxShadow;
      const effectiveBg = bgParsed && bgParsed.a > 0 ? blendOver(bgParsed, rootSurface) : rootSurface;
      const isMicaPopup =
        (isMenuPopup || isPanel) &&
        csHost.appearance === "auto" &&
        matchMedia("(-moz-windows-mica-popups)").matches;

      const textCandidates = sampleTextEls.length
        ? sampleTextEls
        : isHomeAudit
        ? collectLeafTextElements(hostEl)
        : Array.from(
            hostEl.querySelectorAll(
              "label, description, toolbarbutton, menuitem, menu, button, input, menulist, a, h1, h2, .urlbarView-title, .urlbarView-url, .urlbarView-action, .subviewbutton-text, .mozaika-pin-drawer-title"
            )
          );
      const seen = new Set();
      let minContrast = 99;
      let minNormalContrast = 99;
      let worstTextSample = null;
      let worstNormalSample = null;
      const leakFlags = new Set();
      let hasHorizontalClip = false;

      if (name !== "urlbar-suggestions" && target.scrollWidth && target.clientWidth && target.scrollWidth > target.clientWidth + 4) {
        hasHorizontalClip = true;
      }
      if (isHomeAudit && document.documentElement.scrollWidth > window.innerWidth + 2) {
        hasHorizontalClip = true;
      }

      const isMozaikaOwned =
        hostEl.id?.startsWith("mozaika-") ||
        String(hostEl.className || "").includes("mozaika-");
      const accentVar = resolveCssColor(csHost.getPropertyValue("--color-accent-primary"));
      const btnPrimVar = resolveCssColor(csHost.getPropertyValue("--button-background-color-primary"));
      const linkVar = resolveCssColor(csHost.getPropertyValue("--link-color"));
      if (primaryRgb && !isMozaikaOwned) {
        if (accentVar && colorDist(accentVar, primaryRgb) > 45) {
          leakFlags.add(`--color-accent-primary (${csHost.getPropertyValue("--color-accent-primary").trim()}) diverges from --md-sys-color-primary`);
        }
        if (btnPrimVar && colorDist(btnPrimVar, primaryRgb) > 45) {
          leakFlags.add(`--button-background-color-primary (${csHost.getPropertyValue("--button-background-color-primary").trim()}) diverges from --md-sys-color-primary`);
        }
        if (linkVar && colorDist(linkVar, primaryRgb) > 55) {
          leakFlags.add(`--link-color (${csHost.getPropertyValue("--link-color").trim()}) diverges from --md-sys-color-primary`);
        }
      }

      for (const node of textCandidates) {
        if (!node || seen.has(node)) continue;
        seen.add(node);
        const r = node.getBoundingClientRect?.();
        if (!r || r.width <= 0 || r.height <= 0) continue;
        const ncs = getComputedStyle(node);
        if (ncs.visibility === "hidden" || ncs.display === "none") continue;
        const fg = parseColor(ncs.color);
        const bgStack = [];
        let cur = node;
        while (cur && cur !== hostEl) {
          const b = parseColor(getComputedStyle(cur).backgroundColor);
          if (b && b.a > 0.05) bgStack.unshift(b);
          cur = cur.parentElement;
        }
        let localBg = surfaceEl && !surfaceEl.contains(node) ? rootSurface : effectiveBg;
        for (const layerBg of bgStack) {
          localBg = blendOver(layerBg, localBg);
        }
        const hasVisibleText = Boolean(
          (node.textContent || node.getAttribute?.("label") || node.value || node.placeholder || "").trim()
        );
        if (fg && fg.a > 0.1 && (!isHomeAudit || hasVisibleText)) {
          const blendedFg = fg.a < 1 ? blendOver(fg, localBg) : fg;
          const cr = contrastRatio(blendedFg, localBg);
          const fontPx = parseFloat(ncs.fontSize) || 14;
          const fontWt = parseInt(ncs.fontWeight, 10) || 400;
          const isLargeText = fontPx >= 18 || (fontPx >= 14 && fontWt >= 700);
          const sample = {
            tag: node.tagName,
            id: node.id || "",
            cls: String(node.className || "").slice(0, 48),
            text: (node.textContent || node.getAttribute?.("label") || node.value || node.placeholder || "").trim().slice(0, 32),
            contrast: cr,
            fontPx,
            fontWt,
            fg: ncs.color,
            bg: `rgba(${Math.round(localBg.r)}, ${Math.round(localBg.g)}, ${Math.round(localBg.b)}, ${localBg.a.toFixed(2)})`,
          };
          if (cr < minContrast) {
            minContrast = cr;
            worstTextSample = sample;
          }
          if (!isLargeText && cr < minNormalContrast) {
            minNormalContrast = cr;
            worstNormalSample = sample;
          }
        }
        for (const candColorStr of [ncs.color, ncs.backgroundColor, ncs.borderTopColor, ncs.fill, ncs.outlineColor]) {
          const pc = parseColor(candColorStr);
          if (!pc || pc.a < 0.35) continue;
          if (primaryRgb && colorDist(pc, primaryRgb) < 42) continue;
          for (const lk of STOCK_LEAK_HEXES) {
            if (colorDist(pc, lk.rgb) < 26) {
              leakFlags.add(`${lk.name} (${candColorStr}) on ${node.tagName}${node.id ? "#" + node.id : "." + String(node.className || "").split(" ")[0]}`);
            }
          }
        }
        // Check primary CTA buttons ([default] / .primary) whose background drifted from --md-sys-color-primary
        if (node.tagName.toLowerCase() === "button" && (node.hasAttribute("default") || node.classList.contains("primary"))) {
          const bbg = parseColor(ncs.backgroundColor);
          if (bbg && bbg.a > 0.5 && !isOpaqueOrNeutral(bbg) && primaryRgb && colorDist(bbg, primaryRgb) > 45) {
            leakFlags.add(`Primary CTA button (${node.id || node.textContent?.trim()}) uses non-theme color (${ncs.backgroundColor})`);
          }
        }
      }

      const issues = [];
      const alpha = bgParsed ? Number(bgParsed.a.toFixed(3)) : 0;
      const hasBlur = Boolean(backdrop && backdrop !== "none" && backdrop.includes("blur"));
      const radiusPx = parseFloat(radius) || 0;
      const isVisible = rect.width > 0 && rect.height > 0 && (hostEl.state === "open" || hostEl.state === "showing" || (!isPanel && !isMenuPopup) || hostEl.getAttribute?.("open") !== null);

      if (!isVisible && (isPanel || isMenuPopup)) {
        issues.push(`Popup was not open during inspection (state=${hostEl.state}, w=${Math.round(rect.width)})`);
      }
      if (isHomeAudit && (rect.width <= 0 || rect.height <= 0)) {
        issues.push(`Home surface has zero layout dimensions (${Math.round(rect.width)}x${Math.round(rect.height)})`);
      }

      if (blurOn) {
        if (alpha === 0 && !isMicaPopup) {
          issues.push("Surface background is completely transparent (alpha=0) — expected tinted glass");
        } else if (alpha >= 0.99) {
          issues.push(`Surface is opaque (alpha=${alpha}) when Blur UI is ON`);
        }
        if (!hasBlur && !isMicaPopup) {
          issues.push("Missing backdrop-filter blur(...) when Blur UI is ON");
        }
        if (isMenuPopup) {
          const panelBgRaw = csHost.getPropertyValue("--panel-background-color")?.trim() || "";
          if (!panelBgRaw || panelBgRaw === "Menu" || isOpaqueOrNeutral(bgParsed)) {
            issues.push(`MenuPopup uses untinted system surface (${panelBgRaw || bgStr}) instead of Material You blur tint`);
          }
        }
        // For Nova #urlbar, verify the lower joint .urlbarView-background half also gets blur tint!
        if (name === "urlbar-suggestions") {
          const vbg = hostEl.querySelector(".urlbarView-background");
          if (vbg) {
            const vcs = getComputedStyle(vbg);
            const vbgParsed = parseColor(vcs.backgroundColor);
            const vAlpha = vbgParsed ? Number(vbgParsed.a.toFixed(3)) : 0;
            const vHasBlur = Boolean(vcs.backdropFilter && vcs.backdropFilter !== "none" && vcs.backdropFilter.includes("blur"));
            if (vAlpha >= 0.99) {
              issues.push(`Urlbar view card (.urlbarView-background) is opaque (alpha=${vAlpha}) while top pill is blurred`);
            }
            if (!vHasBlur) {
              issues.push("Urlbar view card (.urlbarView-background) missing backdrop-filter blur(...) when Blur UI is ON");
            }
          }
        }
      } else {
        if (hasBlur) {
          issues.push(`backdrop-filter still active (${backdrop}) while Blur UI setting is OFF`);
        }
        if (isMicaPopup) {
          issues.push(`Native OS Mica/Acrylic popup backdrop still active (appearance=auto) while Blur UI setting is OFF`);
        }
        if (isHomeAudit && alpha < 0.98) {
          issues.push(`Home surface is transparent/translucent (alpha=${alpha}) while Blur UI is OFF — expected opaque M3 surface`);
        } else if (alpha > 0 && alpha < 0.98) {
          issues.push(`Surface still translucent (alpha=${alpha}) while Blur UI setting is OFF`);
        }
        if (name === "urlbar-suggestions") {
          const vbg = hostEl.querySelector(".urlbarView-background");
          if (vbg) {
            const vcs = getComputedStyle(vbg);
            const vHasBlur = Boolean(vcs.backdropFilter && vcs.backdropFilter !== "none" && vcs.backdropFilter.includes("blur"));
            if (vHasBlur) {
              issues.push(`.urlbarView-background backdrop-filter still active (${vcs.backdropFilter}) while Blur UI setting is OFF`);
            }
          }
        }
      }

      if (name === "urlbar-suggestions") {
        const vbg = hostEl.querySelector(".urlbarView-background");
        if (vbg) {
          const vrad = String(getComputedStyle(vbg).borderRadius).split(/\s+/).map(v => parseFloat(v) || 0);
          if (vrad.length >= 4 && (vrad[2] < 8 || vrad[3] < 8)) {
            issues.push(`Bottom corners of .urlbarView-background are sharp (${getComputedStyle(vbg).borderRadius})`);
          }
        }
        const resultsEl = hostEl.querySelector(".urlbarView-results");
        if (resultsEl && resultsEl.scrollWidth > resultsEl.clientWidth + 4) {
          hasHorizontalClip = true;
        }
      } else if (isHomeAudit && radiusPx < 12) {
        issues.push(`Sharp/small border radius (${radius}) — expected rounded M3 radius (>= 12px)`);
      } else if (!(isMicaPopup && blurOn) && radiusPx < 6) {
        issues.push(`Sharp/small border radius (${radius}) — expected rounded Mozaika M3 radius (>= 8px)`);
      }

      if (minContrast < 3.5 && worstTextSample) {
        issues.push(`Low text contrast (${minContrast}:1) on "${worstTextSample.text || worstTextSample.tag}" (${worstTextSample.fg})`);
      } else if (isHomeAudit && minNormalContrast < 4.5 && worstNormalSample) {
        issues.push(`Low normal text contrast (${minNormalContrast}:1 < 4.5:1) on "${worstNormalSample.text || worstNormalSample.tag}" (${worstNormalSample.fg} on ${worstNormalSample.bg})`);
      }
      if (hasHorizontalClip) {
        issues.push(`Horizontal overflow detected (${target.scrollWidth} > ${target.clientWidth})`);
      }
      for (const lf of Array.from(leakFlags).slice(0, 6)) {
        issues.push(`Theme mismatch: ${lf}`);
      }

      return {
        name,
        present: true,
        tag: hostEl.tagName,
        id: hostEl.id || "",
        inspectedPart: partContent ? "shadowRoot::part(content)" : (resolvedViaVar ? "part(content)[via --panel-background-color]" : (surfaceEl ? surfaceEl.tagName + "." + surfaceEl.className : "host")),
        state: hostEl.state || hostEl.getAttribute?.("open") || (rect.width > 0 ? "visible" : "closed"),
        rect: { w: Math.round(rect.width), h: Math.round(rect.height), x: Math.round(rect.x), y: Math.round(rect.y) },
        backgroundColor: bgStr,
        alpha,
        backdropFilter: backdrop || (isMicaPopup ? "dwm-acrylic(-moz-windows-mica-popups)" : "none"),
        borderTop: `${bdWidth} ${bdColor}`,
        borderRadius: radius,
        minContrast: minContrast < 99 ? minContrast : null,
        minNormalContrast: minNormalContrast < 99 ? minNormalContrast : null,
        worstTextSample,
        issues,
      };
    };

    return { inspectSurface, collectLeafTextElements };
  })();
"""


def build_profile(dev_profile):
    prof = tempfile.mkdtemp(prefix="mozaika-style-audit-")
    for d in ("chrome", "wallpaper"):
        s = os.path.join(dev_profile, d)
        if os.path.isdir(s):
            shutil.copytree(s, os.path.join(prof, d))
    for f in ("prefs.js", "xulstore.json", "user.js"):
        s = os.path.join(dev_profile, f)
        if os.path.exists(s):
            shutil.copy2(s, os.path.join(prof, f))

    pjs = os.path.join(prof, "prefs.js")
    if os.path.exists(pjs):
        with open(pjs, "r", encoding="utf-8", errors="replace") as f:
            lines = [
                ln
                for ln in f
                if "mozaika.theme." not in ln
                and "mozaika.compact." not in ln
                and "mozaika.home." not in ln
            ]
        with open(pjs, "w", encoding="utf-8") as f:
            f.writelines(lines)

    with open(os.path.join(prof, "user.js"), "a", encoding="utf-8") as u:
        u.write(
            '\nuser_pref("marionette.enabled", true);\n'
            'user_pref("marionette.port", 2828);\n'
            'user_pref("devtools.chrome.enabled", true);\n'
            'user_pref("mozaika.compact.sidebar", false);\n'
            'user_pref("mozaika.compact.topbar", false);\n'
            'user_pref("mozaika.home.enabled", true);\n'
            'user_pref("mozaika.home.gridPreset", "5x4");\n'
            'user_pref("mozaika.home.iconSize", "medium");\n'
            'user_pref("browser.download.autohideButton", false);\n'
            'user_pref("browser.toolbars.bookmarks.visibility", "always");\n'
            'user_pref("browser.translations.automaticallyPopup", false);\n'
        )
    return prof


def close_all_popups(mc):
    mc.js("""
      for (const el of document.querySelectorAll('panel[state="open"], menupopup[state="open"], panel[panelopen="true"], menupopup[open="true"]')) {
        try { el.hidePopup?.(); } catch (_) {}
      }
      if (window.gCustomizeMode && document.documentElement.hasAttribute('customizing')) {
        try { window.gCustomizeMode.exit(); } catch (_) {}
      }
      try { gURLBar?.handleRevert?.(); gURLBar?.blur?.(); } catch (_) {}
      try { window.gMozaikaEssentials?.closeDrawerPopover?.(); } catch (_) {}
    """)
    time.sleep(0.25)


def open_and_inspect(mc, target, out_dir, profile_tag):
    close_all_popups(mc)
    name = target["name"]
    mc.js(target["open_js"])
    time.sleep(target.get("wait", 0.55))

    result = mc.js(f"""
      {AUDIT_JS_HELPERS}
      return (() => {{
        {target["inspect_js"]}
      }})();
    """)

    if out_dir and result and result.get("present"):
        shot_name = f"audit_{profile_tag}_{name}.png"
        mc.screenshot(os.path.join(out_dir, shot_name))
        result["screenshot"] = shot_name

    close_all_popups(mc)
    return result


TARGETS = [
    {
        "name": "urlbar-suggestions",
        "open_js": """
          gURLBar.focus();
          gURLBar.value = 'example';
          gURLBar.startQuery();
        """,
        "wait": 0.55,
        "inspect_js": """
          const ub = document.getElementById('urlbar');
          const bgEl = ub?.querySelector(':scope > .urlbar-background, :scope > #urlbar-background');
          const rows = ub ? Array.from(ub.querySelectorAll('.urlbarView-row, .urlbarView-title, .urlbarView-url, .urlbarView-action, .searchbar-engine-one-off-item')) : [];
          return window.__mozaikaAuditHelpers.inspectSurface('urlbar-suggestions', ub, bgEl, rows);
        """,
    },
    {
        "name": "app-menu",
        "open_js": "PanelUI.show();",
        "wait": 0.55,
        "inspect_js": "return window.__mozaikaAuditHelpers.inspectSurface('app-menu', document.getElementById('appMenu-popup'));",
    },
    {
        "name": "bookmark-edit-panel",
        "open_js": """
          PlacesCommandHook.bookmarkPage();
        """,
        "wait": 0.75,
        "inspect_js": """
          const el = document.getElementById('editBookmarkPanel');
          return window.__mozaikaAuditHelpers.inspectSurface('bookmark-edit-panel', el);
        """,
    },
    {
        "name": "bookmarks-menu-popup",
        "open_js": """
          if (!CustomizableUI.getPlacementOfWidget('bookmarks-menu-button')) {
            CustomizableUI.addWidgetToArea('bookmarks-menu-button', CustomizableUI.AREA_NAVBAR);
          }
          const btn = document.getElementById('bookmarks-menu-button');
          const p = document.getElementById('BMB_bookmarksPopup') || document.getElementById('bookmarksMenuPopup');
          p?.openPopup(btn || document.getElementById('nav-bar'), 'bottomleft topleft', 0, 0, false, false);
        """,
        "wait": 0.6,
        "inspect_js": "return window.__mozaikaAuditHelpers.inspectSurface('bookmarks-menu-popup', document.getElementById('BMB_bookmarksPopup') || document.getElementById('bookmarksMenuPopup'));",
    },
    {
        "name": "downloads-panel",
        "open_js": """
          if (!CustomizableUI.getPlacementOfWidget('downloads-button')) {
            CustomizableUI.addWidgetToArea('downloads-button', CustomizableUI.AREA_NAVBAR);
          }
          const btn = document.getElementById('downloads-button');
          if (btn) { btn.hidden = false; btn.removeAttribute('hidden'); btn.click(); }
        """,
        "wait": 0.75,
        "inspect_js": "return window.__mozaikaAuditHelpers.inspectSurface('downloads-panel', document.getElementById('downloadsPanel'));",
    },
    {
        "name": "unified-extensions-panel",
        "open_js": """
          const btn = document.getElementById('unified-extensions-button');
          if (btn) gUnifiedExtensions.togglePanel();
        """,
        "wait": 0.75,
        "inspect_js": "return window.__mozaikaAuditHelpers.inspectSurface('unified-extensions-panel', document.getElementById('unified-extensions-panel'));",
    },
    {
        "name": "translations-panel",
        "open_js": """
          let tp = document.getElementById('full-page-translations-panel');
          if (!tp) {
            const tpl = document.getElementById('template-translations-panel');
            if (tpl?.content) {
              const frag = document.importNode(tpl.content, true);
              (document.getElementById('mainPopupSet') || document.documentElement).appendChild(frag);
              tp = document.getElementById('full-page-translations-panel');
            }
          }
          if (tp) {
            tp.hidden = false;
            tp.removeAttribute('hidden');
            const h1 = document.getElementById('full-page-translations-panel-header');
            if (h1 && !h1.textContent) h1.textContent = 'Translate this page';
            tp.openPopup(document.getElementById('urlbar'), 'bottomright topright', 0, 0, false, false);
          }
        """,
        "wait": 0.6,
        "inspect_js": "return window.__mozaikaAuditHelpers.inspectSurface('translations-panel', document.getElementById('full-page-translations-panel'));",
    },
    {
        "name": "identity-popup",
        "open_js": """
          const ib = document.getElementById('identity-box');
          if (window.gIdentityHandler?._initializePopup) gIdentityHandler._initializePopup();
          const ip = document.getElementById('identity-popup');
          if (ip) ip.openPopup(ib || document.getElementById('urlbar'), 'bottomleft topleft', 0, 0, false, false);
        """,
        "wait": 0.55,
        "inspect_js": "return window.__mozaikaAuditHelpers.inspectSurface('identity-popup', document.getElementById('identity-popup'));",
    },
    {
        "name": "trust-or-protections-popup",
        "open_js": """
          if (window.gTrustPanelHandler?.showPopup) {
            gTrustPanelHandler.showPopup();
          } else if (window.gProtectionsHandler?.showProtectionsPopup) {
            gProtectionsHandler.showProtectionsPopup();
          }
        """,
        "wait": 0.6,
        "inspect_js": """
          const el = document.getElementById('trustpanel-popup') || document.getElementById('protections-popup');
          return window.__mozaikaAuditHelpers.inspectSurface('trust-or-protections-popup', el);
        """,
    },
    {
        "name": "toolbar-context-menu",
        "open_js": """
          const m = document.getElementById('toolbar-context-menu');
          m?.openPopup(document.getElementById('nav-bar'), 'bottomleft topleft', 60, 0, true, false);
        """,
        "wait": 0.45,
        "inspect_js": "return window.__mozaikaAuditHelpers.inspectSurface('toolbar-context-menu', document.getElementById('toolbar-context-menu'));",
    },
    {
        "name": "tab-context-menu",
        "open_js": """
          const m = document.getElementById('tabContextMenu');
          window.TabContextMenu?.updateContextMenu?.(m);
          m?.openPopup(gBrowser.selectedTab, 'after_start', 0, 0, true, false);
        """,
        "wait": 0.45,
        "inspect_js": "return window.__mozaikaAuditHelpers.inspectSurface('tab-context-menu', document.getElementById('tabContextMenu'));",
    },
    {
        "name": "mozaika-pins-drawer",
        "open_js": "document.getElementById('mozaika-essentials-more-btn')?.click();",
        "wait": 0.45,
        "inspect_js": "return window.__mozaikaAuditHelpers.inspectSurface('mozaika-pins-drawer', document.getElementById('mozaika-essentials-drawer-popover'));",
    },
    {
        "name": "mozaika-toolbar-media-panel",
        "open_js": "document.getElementById('mozaika-media-toolbar-btn')?.click();",
        "wait": 0.45,
        "inspect_js": "return window.__mozaikaAuditHelpers.inspectSurface('mozaika-toolbar-media-panel', document.getElementById('mozaika-toolbar-media-panel'));",
    },
    {
        "name": "customize-toolbar-page",
        "open_js": "window.gCustomizeMode?.enter?.();",
        "wait": 0.9,
        "inspect_js": "return window.__mozaikaAuditHelpers.inspectSurface('customize-toolbar-page', document.getElementById('customization-container'));",
    },
]

HOME_TARGETS = [
    {
        "name": "home-search-pill",
        "open_js": "",
        "wait": 0.15,
        "inspect_js": "return window.__mozaikaAuditHelpers.inspectSurface('home-search-pill', document.querySelector('.mozaika-home-search-pill'));",
    },
    {
        "name": "home-search-dropdown",
        "open_js": """
          const inp = document.getElementById('mozaika-search-input');
          if (inp) {
            inp.focus();
            inp.value = 'example';
            inp.dispatchEvent(new Event('input', { bubbles: true }));
          }
        """,
        "wait_ready_js": """
          const dd = document.getElementById('mozaika-search-dropdown');
          return Boolean(dd && !dd.hidden && dd.querySelectorAll('.mozaika-search-suggestion').length > 0);
        """,
        "wait": 0.25,
        "inspect_js": "return window.__mozaikaAuditHelpers.inspectSurface('home-search-dropdown', document.getElementById('mozaika-search-dropdown'));",
    },
    {
        "name": "home-folder-tile",
        "open_js": "",
        "wait": 0.1,
        "inspect_js": """
          const tile = document.querySelector('.mozaika-home-folder-tile');
          const sq = tile?.querySelector('.mozaika-folder-squircle, .mozaika-folder-preview-grid') || null;
          return window.__mozaikaAuditHelpers.inspectSurface('home-folder-tile', tile, sq);
        """,
    },
    {
        "name": "home-folder-modal",
        "open_js": "document.querySelector('.mozaika-home-folder-tile')?.click();",
        "wait": 0.35,
        "inspect_js": "return window.__mozaikaAuditHelpers.inspectSurface('home-folder-modal', document.getElementById('mozaika-folder-modal'));",
    },
    {
        "name": "home-clock-widget",
        "open_js": "",
        "wait": 0.1,
        "inspect_js": "return window.__mozaikaAuditHelpers.inspectSurface('home-clock-widget', document.querySelector('.mozaika-widget-clock'));",
    },
    {
        "name": "home-weather-widget",
        "open_js": "",
        "wait": 0.1,
        "inspect_js": "return window.__mozaikaAuditHelpers.inspectSurface('home-weather-widget', document.querySelector('.mozaika-widget-weather'));",
    },
    {
        "name": "home-page-dots",
        "open_js": "",
        "wait": 0.1,
        "inspect_js": "return window.__mozaikaAuditHelpers.inspectSurface('home-page-dots', document.getElementById('mozaika-home-page-dots'));",
    },
    {
        "name": "home-customize-drawer",
        "open_js": "document.getElementById('mozaika-home-customize-btn')?.click();",
        "wait": 0.35,
        "inspect_js": "return window.__mozaikaAuditHelpers.inspectSurface('home-customize-drawer', document.getElementById('mozaika-customize-drawer'));",
    },
]


def seed_home_audit_prerequisites(mc):
    try:
        mc.js_async("""
          const resolve = arguments[arguments.length - 1];
          (async () => {
            try {
              const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
              const existing = await PlacesUtils.bookmarks.fetch({ url: "https://example.org/" });
              if (!existing) {
                await PlacesUtils.bookmarks.insert({
                  parentGuid: PlacesUtils.bookmarks.unfiledGuid,
                  title: "Example Domain",
                  url: "https://example.org/",
                });
              }
            } catch (_) {}
            try {
              const { FormHistory } = ChromeUtils.importESModule("resource://gre/modules/FormHistory.sys.mjs");
              await FormHistory.update({
                op: "bump",
                fieldname: "searchbar-history",
                value: "example search",
              });
            } catch (_) {}
            resolve(true);
          })();
        """)
    except Exception:
        pass


def close_home_overlays(mc):
    mc.js("""
      const closeIds = [
        'mozaika-folder-close-btn',
        'mozaika-drawer-close-btn',
        'mozaika-widget-settings-close',
      ];
      for (const id of closeIds) {
        const el = document.getElementById(id);
        if (el) {
          const backdrop = el.closest('.mozaika-home-modal-backdrop');
          if (!backdrop || !backdrop.hidden) {
            try { el.click(); } catch (_) {}
          }
        }
      }
      const inp = document.getElementById('mozaika-search-input');
      if (inp) {
        inp.value = '';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.blur();
      }
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    """)
    time.sleep(0.15)


def wait_for_home_ready(mc, blur_on, appearance, timeout=8.0):
    expected_dark = "false" if appearance == "light" else "true"
    deadline = time.time() + timeout
    while time.time() < deadline:
        ready = mc.js("""
          const [expBlur, expDark] = arguments;
          const root = document.documentElement;
          const shell = document.getElementById('mozaika-home-shell');
          const pill = document.querySelector('.mozaika-home-search-pill');
          const clock = document.querySelector('.mozaika-widget-clock');
          const weather = document.querySelector('.mozaika-widget-weather');
          const dots = document.getElementById('mozaika-home-page-dots');
          if (!shell || !pill || !clock || !weather || !dots) return false;
          const isBlur = root.getAttribute('mozaika-blur-ui') === 'true';
          const isDark = root.getAttribute('mozaika-theme-dark') || 'true';
          return isBlur === Boolean(expBlur) && isDark === expDark;
        """, [blur_on, expected_dark])
        if ready:
            return True
        time.sleep(0.15)
    return False


def ensure_audit_folder_on_home(mc):
    has_folder = mc.js("return Boolean(document.querySelector('.mozaika-home-folder-tile'));")
    if has_folder:
        return
    seeded = mc.js_async("""
      const resolve = arguments[arguments.length - 1];
      const req = (action, data = {}) =>
        new Promise((res, rej) => {
          const id = 'audit-' + action + '-' + Math.random().toString(36).slice(2);
          const onRes = (ev) => {
            if (ev?.detail?.id !== id) return;
            window.removeEventListener('MozaikaHome:Response', onRes);
            if (ev.detail.ok) res(ev.detail.data);
            else rej(new Error(ev.detail.error || 'failed'));
          };
          window.addEventListener('MozaikaHome:Response', onRes);
          window.dispatchEvent(new CustomEvent('MozaikaHome:Request', { detail: { id, action, data } }));
        });
      (async () => {
        try {
          const init = await req('GetInitialState', {});
          const hs = init?.homeState && Array.isArray(init.homeState.pages) && init.homeState.pages.length
            ? init.homeState
            : {
                version: 1,
                gridPreset: init?.gridPreset || '5x4',
                iconSize: init?.iconSize || 'medium',
                activePage: 0,
                rev: 1,
                pages: [{
                  id: 'page-1',
                  items: [
                    { id: 'widget-clock-default', type: 'widget', widgetId: 'builtin:clock', col: 0, row: 0, colSpan: 2, rowSpan: 1, settings: { format24h: false, showSeconds: false, showDate: true, clockStyle: 'expressive' } },
                    { id: 'widget-weather-default', type: 'widget', widgetId: 'builtin:weather', col: 2, row: 0, colSpan: 2, rowSpan: 1, settings: { unit: 'c', lat: null, lon: null, cityName: '' } },
                  ],
                }],
              };
          const p0 = hs.pages[0];
          const cols = hs.gridPreset === '4x4' ? 4 : hs.gridPreset === '6x4' ? 6 : hs.gridPreset === '7x5' ? 7 : 5;
          const rows = hs.gridPreset === '7x5' ? 5 : 4;
          const occupied = (c, r) => p0.items.some((it) => {
            const cs = it.colSpan || 1;
            const rs = it.rowSpan || 1;
            return c >= it.col && c < it.col + cs && r >= it.row && r < it.row + rs;
          });
          let fc = 0, fr = 1, found = false;
          for (let r = 0; r < rows && !found; r++) {
            for (let c = 0; c < cols && !found; c++) {
              if (!occupied(c, r)) { fc = c; fr = r; found = true; }
            }
          }
          if (!found) {
            p0.items = p0.items.slice(0, 2);
            fc = 0; fr = 1;
          }
          const folderSvg = "data:image/svg+xml;utf8," + encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/></svg>'
          );
          const apps = (init?.essentials?.apps || []).slice(0, 4).map((a, idx) => ({
            id: a.id || ('audit-app-' + idx),
            essentialId: a.id || null,
            title: a.title || ('App ' + (idx + 1)),
            url: a.url || 'https://example.org/',
            icon: a.icon || folderSvg,
          }));
          while (apps.length < 4) {
            const n = apps.length + 1;
            apps.push({
              id: 'audit-folder-app-' + n,
              essentialId: null,
              title: ['Docs', 'Notes', 'Mail', 'Calendar'][n - 1] || ('App ' + n),
              url: 'https://example.org/',
              icon: folderSvg,
            });
          }
          p0.items.push({
            id: 'folder-audit-1',
            type: 'folder',
            name: 'Productivity',
            col: fc,
            row: fr,
            colSpan: 1,
            rowSpan: 1,
            apps,
          });
          hs.rev = (Number(hs.rev) || 0) + 1;
          await req('SaveHomeState', { homeState: hs });
          resolve(true);
        } catch (e) {
          resolve(false);
        }
      })();
    """)
    if seeded:
        mc.js("location.reload();")
        time.sleep(0.6)


def run_home_audit(mc, mode_label, blur_on, appearance, out_dir):
    results = []
    home_tab_opened = False
    orig_handle = None
    unwrap = lambda r: r.get("value") if isinstance(r, dict) else r
    try:
        mc.set_context("content")
        orig_handle = unwrap(mc.cmd("WebDriver:GetWindowHandle"))
        before_handles = set(unwrap(mc.cmd("WebDriver:GetWindowHandles")) or [])

        mc.set_context("chrome")
        close_all_popups(mc)
        mc.js("""
          window.__auditHomeTab = gBrowser.selectedTab = gBrowser.addTrustedTab("about:newtab", {
            inBackground: false,
            skipAnimation: true,
          });
        """)
        home_tab_opened = True

        mc.set_context("content")
        home_handle = None
        deadline = time.time() + 5.0
        while time.time() < deadline:
            handles = unwrap(mc.cmd("WebDriver:GetWindowHandles")) or []
            new_handles = [h for h in handles if h not in before_handles]
            if new_handles:
                home_handle = new_handles[-1]
                break
            time.sleep(0.1)

        if not home_handle:
            results.append({
                "name": "about-newtab-boot",
                "present": False,
                "issues": ["Timed out waiting for about:newtab WebDriver window handle"],
            })
            return results

        mc.cmd("WebDriver:SwitchToWindow", {"handle": home_handle})
        time.sleep(0.4)

        ready = wait_for_home_ready(mc, blur_on, appearance, timeout=8.0)
        if not ready:
            diag = mc.js("""
              const root = document.documentElement;
              return {
                href: location.href,
                readyState: document.readyState,
                shell: Boolean(document.getElementById('mozaika-home-shell')),
                blurAttr: root?.getAttribute('mozaika-blur-ui'),
                darkAttr: root?.getAttribute('mozaika-theme-dark'),
              };
            """)
            results.append({
                "name": "about-newtab-boot",
                "present": False,
                "issues": [f"about:newtab did not converge to blur={blur_on}, appearance={appearance} ({diag})"],
            })
            return results

        ensure_audit_folder_on_home(mc)
        wait_for_home_ready(mc, blur_on, appearance, timeout=6.0)

        for target in HOME_TARGETS:
            name = target["name"]
            try:
                close_home_overlays(mc)
                if target.get("open_js"):
                    mc.js(target["open_js"])
                if target.get("wait_ready_js"):
                    deadline = time.time() + 2.2
                    while time.time() < deadline:
                        if mc.js(target["wait_ready_js"]):
                            break
                        time.sleep(0.1)
                time.sleep(target.get("wait", 0.2))

                res = mc.js(f"""
                  {AUDIT_JS_HELPERS}
                  return (() => {{
                    {target["inspect_js"]}
                  }})();
                """)

                if out_dir and res and res.get("present"):
                    shot_name = f"audit_{mode_label}_{name}.png"
                    mc.set_context("chrome")
                    mc.screenshot(os.path.join(out_dir, shot_name))
                    mc.set_context("content")
                    res["screenshot"] = shot_name

                results.append(res)
                close_home_overlays(mc)
            except Exception as exc:
                results.append({"name": name, "present": False, "issues": [f"Home audit exception: {exc}"]})
                try:
                    mc.set_context("content")
                    close_home_overlays(mc)
                except Exception:
                    pass

        # Verify about:home also loads Mozaika Home Screen cleanly in this mode
        try:
            mc.set_context("chrome")
            mc.js("""
              const browser = gBrowser.selectedBrowser;
              if (browser) {
                browser.loadURI(Services.io.newURI("about:home"), {
                  triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
                });
              }
            """)
            time.sleep(0.5)
            mc.set_context("content")
            home_ready = wait_for_home_ready(mc, blur_on, appearance, timeout=8.0)
            about_home_res = mc.js(f"""
              {AUDIT_JS_HELPERS}
              return (() => {{
                const res = window.__mozaikaAuditHelpers.inspectSurface(
                  'about-home',
                  document.querySelector('.mozaika-home-search-pill')
                );
                if (!res.present) return res;
                const missing = [];
                for (const [label, sel] of [
                  ['shell', '#mozaika-home-shell'],
                  ['clock', '.mozaika-widget-clock'],
                  ['weather', '.mozaika-widget-weather'],
                  ['dots', '#mozaika-home-page-dots'],
                  ['folder', '.mozaika-home-folder-tile'],
                ]) {{
                  const el = document.querySelector(sel);
                  const r = el?.getBoundingClientRect?.();
                  if (!el || !r || r.width <= 0 || r.height <= 0) missing.push(label);
                }}
                if (missing.length) {{
                  res.issues.push('about:home missing rendered Home Screen parts: ' + missing.join(', '));
                }}
                return res;
              }})();
            """)
            if not home_ready and about_home_res:
                about_home_res.setdefault("issues", []).append(
                    f"about:home failed mode sync check (blur={blur_on}, appearance={appearance})"
                )
            if out_dir and about_home_res and about_home_res.get("present"):
                shot_name = f"audit_{mode_label}_about-home.png"
                mc.set_context("chrome")
                mc.screenshot(os.path.join(out_dir, shot_name))
                mc.set_context("content")
                about_home_res["screenshot"] = shot_name
            results.append(about_home_res)
        except Exception as exc:
            results.append({"name": "about-home", "present": False, "issues": [f"about:home audit exception: {exc}"]})
    finally:
        try:
            if orig_handle:
                mc.set_context("content")
                mc.cmd("WebDriver:SwitchToWindow", {"handle": orig_handle})
        except Exception:
            pass
        try:
            mc.set_context("chrome")
            if home_tab_opened:
                mc.js("""
                  if (window.__auditHomeTab && window.gBrowser?.tabs?.includes(window.__auditHomeTab)) {
                    gBrowser.removeTab(window.__auditHomeTab);
                  }
                  window.__auditHomeTab = null;
                """)
        except Exception:
            pass
    return results


def run_mode_suite(mc, mode_label, blur_on, appearance, out_dir):
    mc.set_context("chrome")
    mc.js("""
      const [blurOn, app] = arguments;
      window.gMozaikaTheme.setWallpaper('forest');
      window.gMozaikaTheme.setAppearanceMode(app);
      window.gMozaikaTheme.setBlurEnabled(blurOn);
      if (blurOn) window.gMozaikaTheme.setBlurIntensity('balanced');
    """, [blur_on, appearance])
    time.sleep(0.5)

    results = []
    for t in TARGETS:
        try:
            res = open_and_inspect(mc, t, out_dir, mode_label)
            results.append(res)
        except Exception as exc:
            results.append({"name": t["name"], "present": False, "issues": [f"Audit exception: {exc}"]})
            close_all_popups(mc)

    results.extend(run_home_audit(mc, mode_label, blur_on, appearance, out_dir))
    return results


def main():
    parser = argparse.ArgumentParser(description="Mozaika Style & Blur Tint Audit")
    parser.add_argument("--exe", default=DEFAULT_EXE)
    parser.add_argument("--profile-src", default=DEFAULT_DEV_PROFILE)
    parser.add_argument("--out-dir", default="")
    parser.add_argument("--report-json", default="")
    args = parser.parse_args()

    out_dir = args.out_dir
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)

    prof = build_profile(args.profile_src)
    proc = None
    report = {}
    try:
        proc = subprocess.Popen(
            [args.exe, "--no-remote", "--marionette", "--profile", prof, "https://example.org"],
            cwd=os.path.dirname(args.exe),
        )
        assert wait_for_port("127.0.0.1", PORT, 25.0), "Timed out waiting for Marionette"
        time.sleep(3.5)

        with socket.create_connection(("127.0.0.1", PORT), timeout=25.0) as sock:
            mc = MarionetteChrome(sock)
            try:
                mc.js("""
                  if (window.SidebarController && !window.SidebarController._state?.launcherExpanded) {
                    window.SidebarController.handleToolbarButtonClick();
                  }
                """)
                time.sleep(0.5)
                seed_home_audit_prerequisites(mc)

                report["dark_blur_on"] = run_mode_suite(mc, "dark_blur_on", True, "dark", out_dir)
                report["light_blur_on"] = run_mode_suite(mc, "light_blur_on", True, "light", out_dir)
                report["dark_blur_off"] = run_mode_suite(mc, "dark_blur_off", False, "dark", out_dir)
                report["light_blur_off"] = run_mode_suite(mc, "light_blur_off", False, "light", out_dir)
            finally:
                try:
                    mc.set_context("chrome")
                    mc.js("Services.startup.quit(Ci.nsIAppStartup.eForceQuit);")
                except Exception:
                    pass

        if args.report_json:
            with open(args.report_json, "w", encoding="utf-8") as rf:
                json.dump(report, rf, indent=2)

        print(json.dumps(report, indent=2))

        total_issues = sum(len(item.get("issues", [])) for suite in report.values() for item in suite)
        print(f"\n=== AUDIT SUMMARY: {total_issues} issue(s) found across 4 mode suites ===")
        return 0 if total_issues == 0 else 2
    finally:
        if proc and proc.poll() is None:
            proc.kill()
        shutil.rmtree(prof, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
