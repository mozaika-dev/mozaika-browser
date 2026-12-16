/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * MozaikaFarblingParent.sys.mjs
 *
 * Gecko JSWindowActorParent for Mozaika's Brave-style Farbling Protection.
 * Generates and maintains a per-session secret, synchronizes farbling preferences,
 * and handles whitelist queries from content child actors.
 */

const ActorParentBase = globalThis.JSWindowActorParent || class {};

let gSessionSecret = "";
function initSessionSecret() {
  if (!gSessionSecret) {
    if (typeof Services !== "undefined" && Services.uuid?.generateUUID) {
      gSessionSecret = Services.uuid.generateUUID().toString().replace(/[{}-]/g, "");
    } else {
      gSessionSecret =
        Math.random().toString(36).slice(2) +
        Math.random().toString(36).slice(2) +
        Date.now().toString(36);
    }
    if (typeof Services !== "undefined" && Services.prefs) {
      try {
        Services.prefs.setStringPref("mozaika.farbling.sessionSecret", gSessionSecret);
      } catch (_) {}
    }
  }
  return gSessionSecret;
}

export class MozaikaFarblingParent extends ActorParentBase {
  receiveMessage(message) {
    if (message.name === "MozaikaFarbling:Injected") {
      return null;
    }
    if (
      message.name === "MozaikaGlance:OpenLink" ||
      message.name === "MozaikaGlance:UpdateMinimizedLink"
    ) {
      const data = message.data || {};
      const browser = this.browsingContext?.top?.embedderElement || null;
      const chromeWin = browser?.ownerGlobal || this.browsingContext?.topChromeWindow || null;
      let originRect = data.originRect || null;
      if (originRect && browser?.getBoundingClientRect) {
        try {
          const bRect = browser.getBoundingClientRect();
          originRect = {
            left: (Number(originRect.left) || 0) + (Number(bRect.left) || 0),
            top: (Number(originRect.top) || 0) + (Number(bRect.top) || 0),
            width: Number(originRect.width) || 0,
            height: Number(originRect.height) || 0,
          };
        } catch (_) {}
      }
      const sourceTab =
        (browser && chromeWin?.gBrowser?.getTabForBrowser?.(browser)) ||
        chromeWin?.gBrowser?.selectedTab ||
        null;
      if (message.name === "MozaikaGlance:UpdateMinimizedLink") {
        chromeWin?.gMozaikaPinPeek?.updateMinimizedPeek?.(data.url, {
          title: data.title || "",
          originRect,
          trigger: data.trigger || "minimized-parent-click",
          sourceTab,
        });
      } else {
        chromeWin?.gMozaikaPinPeek?.openPeek?.(data.url, {
          title: data.title || "",
          originRect,
          trigger: data.trigger || "alt-click",
          sourceTab,
        });
      }
      return null;
    }
    if (message.name === "MozaikaGlance:EscapeKey") {
      const browser = this.browsingContext?.top?.embedderElement || null;
      const chromeWin = browser?.ownerGlobal || this.browsingContext?.topChromeWindow || null;
      const overlay = chromeWin?.document?.getElementById?.("mozaika-peek-overlay");
      const peekMgr = chromeWin?.gMozaikaPinPeek;
      if (
        overlay?.classList?.contains?.("open") &&
        (!overlay.classList.contains("minimized") || (peekMgr?.peekBrowser && peekMgr.peekBrowser === browser))
      ) {
        peekMgr?.closePeek?.();
      }
      return null;
    }
    if (message.name === "MozaikaFocus:EditableState") {
      const data = message.data || {};
      const browser = this.browsingContext?.top?.embedderElement || null;
      const chromeWin = browser?.ownerGlobal || this.browsingContext?.topChromeWindow || null;
      if (chromeWin && browser) {
        if (!chromeWin._mozaikaContentEditableMap) {
          chromeWin._mozaikaContentEditableMap = new WeakMap();
        }
        const frameId = String(data.frameId ?? this.browsingContext?.id ?? "");
        const isEditable = Boolean(data.isEditable);
        const prev = chromeWin._mozaikaContentEditableMap.get(browser);
        if (isEditable) {
          chromeWin._mozaikaContentEditableMap.set(browser, {
            frameId,
            isEditable: true,
            ts: Date.now(),
          });
        } else if (!prev || !frameId || prev.frameId === frameId) {
          chromeWin._mozaikaContentEditableMap.set(browser, {
            frameId,
            isEditable: false,
            ts: Date.now(),
          });
        }
      }
      return null;
    }
    if (message.name === "MozaikaFarbling:GetConfig") {
      return this.getConfig();
    }
    return null;
  }

  getConfig() {
    const prefs = typeof Services !== "undefined" ? Services.prefs : null;
    const mode = prefs?.getStringPref?.("mozaika.farbling.mode", "balanced") || "balanced";
    const canvas = prefs?.getBoolPref?.("mozaika.farbling.canvas.enabled", true) ?? true;
    const audio = prefs?.getBoolPref?.("mozaika.farbling.audio.enabled", true) ?? true;
    const webgl = prefs?.getBoolPref?.("mozaika.farbling.webgl.enabled", true) ?? true;
    const clientrects = prefs?.getBoolPref?.("mozaika.farbling.clientrects.enabled", true) ?? true;
    const hardware = prefs?.getBoolPref?.("mozaika.farbling.hardware.enabled", true) ?? true;
    let whitelist = "figma.com,canva.com,photopea.com";
    try {
      if (prefs?.getStringPref) {
        whitelist = prefs.getStringPref(
          "mozaika.farbling.whitelist",
          "figma.com,canva.com,photopea.com"
        );
      }
    } catch (_) {}

    return {
      sessionSecret: initSessionSecret(),
      mode,
      canvas,
      audio,
      webgl,
      clientrects,
      hardware,
      whitelist,
    };
  }
}

// Automatically ensure sessionSecret is in Services.prefs as soon as module is loaded
initSessionSecret();
