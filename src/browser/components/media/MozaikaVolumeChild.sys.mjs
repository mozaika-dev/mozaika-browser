/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * MozaikaVolumeChild.sys.mjs
 *
 * Gecko JSWindowActorChild for Mozaika's Per-Tab Volume Mixer.
 * Runs in every frame (`allFrames: true`) and scales both:
 *  1. HTMLMediaElement (<audio>, <video>, detached `new Audio()`, Shadow DOM, and DRM/EME)
 *     by intercepting `HTMLMediaElement.prototype.volume` cleanly without CORS/EME tainting.
 *  2. Web Audio API (`AudioContext` / `webkitAudioContext`) by transparently routing
 *     connections to `ctx.destination` through a per-context master `GainNode`.
 */

const ActorChildBase = globalThis.JSWindowActorChild || class {};

function clampVolume(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.max(0, Math.min(1, n));
}

/**
 * Generates the content-zone bootstrap script that installs transparent
 * HTMLMediaElement + Web Audio volume multiplier hooks and exposes a
 * non-enumerable controller `window.__mozaikaVolumeController`.
 */
export function buildVolumeBootstrapScript(initialVolume = 1) {
  const safeInit = clampVolume(initialVolume);
  return `(function(initialMult) {
  try {
    var win = window;
    if (!win || win.__mozaikaVolumeController) {
      if (win && win.__mozaikaVolumeController) {
        win.__mozaikaVolumeController.setMultiplier(initialMult);
      }
      return;
    }

    var clamp01 = function(v) {
      var n = Number(v);
      if (!isFinite(n)) return 1;
      return n < 0 ? 0 : (n > 1 ? 1 : n);
    };

    var tabMultiplier = clamp01(initialMult);
    var siteVolumes = new WeakMap();
    var trackedMedia = new Set();
    var trackedContexts = new Set();
    var contextMasterGains = new WeakMap();
    var originalDestinations = new WeakMap();

    var mediaProto = win.HTMLMediaElement && win.HTMLMediaElement.prototype;
    var volDesc = mediaProto ? Object.getOwnPropertyDescriptor(mediaProto, "volume") : null;
    var origVolGet = volDesc && typeof volDesc.get === "function" ? volDesc.get : null;
    var origVolSet = volDesc && typeof volDesc.set === "function" ? volDesc.set : null;

    var trackMediaEl = function(el) {
      if (!el || typeof el !== "object") return;
      if (!siteVolumes.has(el) && origVolGet) {
        try {
          var nativeV = clamp01(origVolGet.call(el));
          siteVolumes.set(el, nativeV);
        } catch (_) {
          siteVolumes.set(el, 1);
        }
      }
      if (typeof WeakRef === "function") {
        var found = false;
        trackedMedia.forEach(function(ref) {
          var deref = ref.deref();
          if (!deref) {
            trackedMedia.delete(ref);
          } else if (deref === el) {
            found = true;
          }
        });
        if (!found) {
          trackedMedia.add(new WeakRef(el));
        }
      }
    };

    var applyToMediaEl = function(el) {
      if (!el || !origVolSet) return;
      trackMediaEl(el);
      var logical = siteVolumes.has(el) ? siteVolumes.get(el) : 1;
      var eff = clamp01(logical * tabMultiplier);
      try {
        origVolSet.call(el, eff);
      } catch (_) {}
    };

    if (mediaProto && origVolGet && origVolSet && volDesc.configurable !== false) {
      try {
        Object.defineProperty(mediaProto, "volume", {
          configurable: true,
          enumerable: Boolean(volDesc.enumerable),
          get: function() {
            trackMediaEl(this);
            if (siteVolumes.has(this)) {
              return siteVolumes.get(this);
            }
            return origVolGet.call(this);
          },
          set: function(nextVal) {
            var num = Number(nextVal);
            if (!isFinite(num) || num < 0 || num > 1) {
              origVolSet.call(this, nextVal);
              return;
            }
            siteVolumes.set(this, num);
            trackMediaEl(this);
            origVolSet.call(this, clamp01(num * tabMultiplier));
          }
        });
      } catch (_) {}
    }

    if (mediaProto && typeof mediaProto.play === "function") {
      var origPlay = mediaProto.play;
      try {
        mediaProto.play = function() {
          applyToMediaEl(this);
          return origPlay.apply(this, arguments);
        };
      } catch (_) {}
    }

    var walkMediaNodes = function(root) {
      if (!root) return;
      try {
        if (typeof root.querySelectorAll === "function") {
          var list = root.querySelectorAll("audio, video");
          for (var i = 0; i < list.length; i++) {
            applyToMediaEl(list[i]);
          }
          var all = root.querySelectorAll("*");
          for (var j = 0; j < all.length; j++) {
            var sr = all[j].shadowRoot;
            if (sr) walkMediaNodes(sr);
          }
        }
      } catch (_) {}
    };

    var AudioNodeProto = win.AudioNode && win.AudioNode.prototype;
    var origConnect = AudioNodeProto && typeof AudioNodeProto.connect === "function"
      ? AudioNodeProto.connect
      : null;
    var origDisconnect = AudioNodeProto && typeof AudioNodeProto.disconnect === "function"
      ? AudioNodeProto.disconnect
      : null;

    var getOrCreateMasterGain = function(ctx) {
      if (!ctx || typeof ctx.createGain !== "function") return null;
      var existing = contextMasterGains.get(ctx);
      if (existing) return existing;
      try {
        var dest = originalDestinations.get(ctx) || ctx.destination;
        if (!dest) return null;
        originalDestinations.set(ctx, dest);
        var gain = ctx.createGain();
        try {
          gain.gain.value = tabMultiplier;
        } catch (_) {}
        origConnect.call(gain, dest);
        contextMasterGains.set(ctx, gain);
        if (typeof WeakRef === "function") {
          trackedContexts.add(new WeakRef(ctx));
        }
        return gain;
      } catch (_) {
        return null;
      }
    };

    if (AudioNodeProto && origConnect) {
      try {
        AudioNodeProto.connect = function(dest) {
          try {
            var ctx = this && this.context;
            var isDest = Boolean(
              ctx &&
              dest &&
              dest === (originalDestinations.get(ctx) || ctx.destination) &&
              this !== contextMasterGains.get(ctx)
            );
            if (isDest) {
              var masterGain = getOrCreateMasterGain(ctx);
              if (masterGain) {
                var args = Array.prototype.slice.call(arguments);
                args[0] = masterGain;
                return origConnect.apply(this, args);
              }
            }
          } catch (_) {}
          return origConnect.apply(this, arguments);
        };
      } catch (_) {}
    }

    if (AudioNodeProto && origDisconnect) {
      try {
        AudioNodeProto.disconnect = function(dest) {
          try {
            var ctx = this && this.context;
            var masterGain = ctx && contextMasterGains.get(ctx);
            if (
              masterGain &&
              dest &&
              dest === (originalDestinations.get(ctx) || ctx.destination) &&
              this !== masterGain
            ) {
              var args = Array.prototype.slice.call(arguments);
              args[0] = masterGain;
              return origDisconnect.apply(this, args);
            }
          } catch (_) {}
          return origDisconnect.apply(this, arguments);
        };
      } catch (_) {}
    }

    var applyMultiplierAll = function(nextMult) {
      tabMultiplier = clamp01(nextMult);
      trackedMedia.forEach(function(ref) {
        var el = ref.deref();
        if (!el) {
          trackedMedia.delete(ref);
        } else {
          applyToMediaEl(el);
        }
      });
      if (win.document) {
        walkMediaNodes(win.document);
      }
      trackedContexts.forEach(function(ref) {
        var ctx = ref.deref();
        if (!ctx) {
          trackedContexts.delete(ref);
          return;
        }
        var gain = contextMasterGains.get(ctx);
        if (gain && gain.gain) {
          try {
            gain.gain.value = tabMultiplier;
          } catch (_) {}
        }
      });
    };

    if (win.document && typeof win.document.addEventListener === "function") {
      var onMediaPlayEvent = function(ev) {
        var target = ev && ev.target;
        if (target && (target.tagName === "AUDIO" || target.tagName === "VIDEO")) {
          applyToMediaEl(target);
        }
      };
      win.document.addEventListener("play", onMediaPlayEvent, true);
      win.document.addEventListener("playing", onMediaPlayEvent, true);
      win.document.addEventListener("loadedmetadata", onMediaPlayEvent, true);
    }

    Object.defineProperty(win, "__mozaikaVolumeController", {
      configurable: false,
      enumerable: false,
      writable: false,
      value: {
        getMultiplier: function() { return tabMultiplier; },
        setMultiplier: function(v) { applyMultiplierAll(v); }
      }
    });

    if (tabMultiplier !== 1 && win.document) {
      walkMediaNodes(win.document);
    }
  } catch (_) {}
})(${safeInit});`;
}

export class MozaikaVolumeChild extends ActorChildBase {
  _getInitialVolumeFromSharedData() {
    try {
      const shared = Services?.cpmm?.sharedData?.get?.("mozaika:tabVolumes");
      if (!shared || typeof shared !== "object") return 1;
      const browserId = String(
        this.browsingContext?.browserId ??
          this.browsingContext?.top?.browserId ??
          ""
      );
      if (browserId && typeof shared[browserId] === "number") {
        return clampVolume(shared[browserId]);
      }
    } catch (_) {}
    return 1;
  }

  _injectOrUpdateVolume(volumeOverride = null) {
    const win = this.contentWindow;
    if (!win) return;
    const href = String(win.location?.href || "");
    if (
      href &&
      !href.startsWith("http://") &&
      !href.startsWith("https://") &&
      !href.startsWith("file://") &&
      !href.startsWith("blob:")
    ) {
      return;
    }

    const mult =
      typeof volumeOverride === "number"
        ? clampVolume(volumeOverride)
        : this._getInitialVolumeFromSharedData();

    const targetWin = win.wrappedJSObject || win;
    try {
      if (targetWin.__mozaikaVolumeController?.setMultiplier) {
        targetWin.__mozaikaVolumeController.setMultiplier(mult);
        return;
      }
    } catch (_) {}

    const code = buildVolumeBootstrapScript(mult);
    if (typeof Cu !== "undefined" && Cu.Sandbox && Cu.evalInSandbox) {
      try {
        const sandbox = new Cu.Sandbox(win, {
          sandboxPrototype: targetWin,
          sameZoneAs: win,
          wantXrays: false,
          isWebExtensionContentScript: false,
        });
        Cu.evalInSandbox(code, sandbox);
        return;
      } catch (_) {}
    }

    try {
      const fn = new Function("window", code);
      fn(targetWin);
    } catch (_) {}
  }

  handleEvent(event) {
    const t = event?.type || "";
    if (t === "DOMWindowCreated" || t === "DOMContentLoaded" || t === "pageshow") {
      this._injectOrUpdateVolume();
    }
  }

  receiveMessage(message) {
    if (message?.name === "MozaikaVolume:Set") {
      const vol = clampVolume(message?.data?.volume);
      this._injectOrUpdateVolume(vol);
      return { ok: true, volume: vol };
    }
    return null;
  }
}
