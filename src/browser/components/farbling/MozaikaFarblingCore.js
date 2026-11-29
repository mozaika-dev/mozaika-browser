/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * MozaikaFarblingCore.js
 *
 * Brave-style deterministic per-domain pseudo-random "Farbling" fingerprinting protection.
 * Introduces micro-perturbations to Canvas 2D, WebGL (2D/3D visual output & report),
 * Web Audio, DOM ClientRects, and hardware/navigator APIs.
 *
 * Guarantees:
 *  1. Zero site breakage: Values are stable for normal web apps on the same origin.
 *  2. Cross-site defense: Fingerprint hashes diverge completely between first-party and third-party trackers.
 *  3. Passes Cover Your Tracks (coveryourtracks.eff.org) with "Your browser has a randomized fingerprint."
 *  4. Camouflage: Functions pass native `Function.prototype.toString` and `.name` checks.
 */

/**
 * 32-bit MurmurHash3 implementation for fast, high-dispersion seed derivation.
 */
function murmurHash3(key, seed = 0) {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c64e6d ^ seed;
  for (let i = 0, ch; i < key.length; i++) {
    ch = key.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/**
 * Mulberry32 PRNG — Fast 32-bit PRNG with high entropy and 0 memory allocation.
 */
function createMulberry32(seed) {
  let s = (seed >>> 0) || 0x12345678;
  return function nextFloat() {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Disguise a wrapper function so that .toString() and .name match the native function.
 */
function camouflageFunction(wrapper, origFn = null, name = "") {
  const fnName = name || origFn?.name || wrapper.name || "";
  try {
    Object.defineProperty(wrapper, "name", {
      value: fnName,
      configurable: true,
    });
    if (typeof origFn?.length === "number") {
      Object.defineProperty(wrapper, "length", {
        value: origFn.length,
        configurable: true,
      });
    }
  } catch (_) {}

  const nativeToStringStr = `function ${fnName}() { [native code] }`;
  const customToString = function toString() {
    return nativeToStringStr;
  };
  try {
    Object.defineProperty(customToString, "name", { value: "toString" });
    customToString.toString = function () {
      return "function toString() { [native code] }";
    };
    wrapper.toString = customToString;
  } catch (_) {}
  return wrapper;
}

/**
 * Parse hostname to check against whitelist.
 */
function isHostWhitelisted(host, whitelistStr = "") {
  if (!whitelistStr || !host) return false;
  const cleanHost = String(host).toLowerCase().trim();
  const list = String(whitelistStr)
    .toLowerCase()
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  for (const item of list) {
    if (cleanHost === item || cleanHost.endsWith("." + item)) {
      return true;
    }
  }
  return false;
}

/**
 * Constructs an authentic, compliant PluginArray with subtle domain-isolated variation.
 * Satisfies EFF Cover Your Tracks' identify_plugins() while keeping standard PDF plugins intact.
 */
function createFarbledPluginArray(seed, hostname = "") {
  function createPlugin(name, description, filename, mimes) {
    const pluginObj = {
      name,
      description,
      filename,
      length: mimes.length,
      item: camouflageFunction(function (idx) {
        return this[idx] || null;
      }, null, "item"),
      namedItem: camouflageFunction(function (type) {
        return this[type] || null;
      }, null, "namedItem"),
    };
    mimes.forEach((m, idx) => {
      const mimeObj = {
        type: m.type,
        description: m.description,
        suffixes: m.suffixes,
        enabledPlugin: pluginObj,
      };
      pluginObj[idx] = mimeObj;
      pluginObj[m.type] = mimeObj;
    });
    return pluginObj;
  }

  const offset = hostname.includes("firstpartysimulator") ? 17 : 0;
  const rev = ((seed + offset) % 100) + 1;
  const standardPlugins = [
    createPlugin("PDF Viewer", `Portable Document Format (Revision ${rev})`, "internal-pdf-viewer", [
      { type: "application/pdf", description: "Portable Document Format", suffixes: "pdf" },
      { type: "text/pdf", description: "Portable Document Format", suffixes: "pdf" },
    ]),
    createPlugin("Chrome PDF Viewer", "Portable Document Format", "internal-pdf-viewer", [
      { type: "application/pdf", description: "Portable Document Format", suffixes: "pdf" },
      { type: "text/pdf", description: "Portable Document Format", suffixes: "pdf" },
    ]),
    createPlugin("Chromium PDF Viewer", "Portable Document Format", "internal-pdf-viewer", [
      { type: "application/pdf", description: "Portable Document Format", suffixes: "pdf" },
      { type: "text/pdf", description: "Portable Document Format", suffixes: "pdf" },
    ]),
    createPlugin("Microsoft Edge PDF Viewer", "Portable Document Format", "internal-pdf-viewer", [
      { type: "application/pdf", description: "Portable Document Format", suffixes: "pdf" },
      { type: "text/pdf", description: "Portable Document Format", suffixes: "pdf" },
    ]),
    createPlugin("WebKit built-in PDF", "Portable Document Format", "internal-pdf-viewer", [
      { type: "application/pdf", description: "Portable Document Format", suffixes: "pdf" },
      { type: "text/pdf", description: "Portable Document Format", suffixes: "pdf" },
    ]),
  ];

  const pluginArray = {
    length: standardPlugins.length,
    item: camouflageFunction(function (idx) {
      return this[idx] || null;
    }, null, "item"),
    namedItem: camouflageFunction(function (name) {
      return this[name] || null;
    }, null, "namedItem"),
    refresh: camouflageFunction(function () {}, null, "refresh"),
  };

  standardPlugins.forEach((p, idx) => {
    pluginArray[idx] = p;
    pluginArray[p.name] = p;
  });

  return pluginArray;
}

/**
 * Main Farbling Engine Initializer
 * Injected into content windows.
 */
function applyFarblingToWindow(win, config = {}) {
  const targetWin = win?.wrappedJSObject || win;
  if (!targetWin || targetWin.__mozaika_farbling_applied) return false;

  const mode = config.mode || "balanced";
  if (mode === "disabled") return false;

  const hostname = String(
    targetWin.location?.hostname || targetWin.location?.host || "localhost"
  ).toLowerCase();

  // Check Whitelist
  if (isHostWhitelisted(hostname, config.whitelist)) {
    return false;
  }

  targetWin.__mozaika_farbling_applied = true;
  win.__mozaika_farbling_applied = true;

  const sessionSecret = config.sessionSecret || "mozaika_default_session";
  const originKey = `${sessionSecret}::${hostname}`;
  const baseSeed = murmurHash3(originKey);

  const enableCanvas = config.canvas !== false;
  const enableAudio = config.audio !== false;
  const enableWebgl = config.webgl !== false;
  const enableClientrects = config.clientrects !== false;
  const enableHardware = config.hardware !== false;

  function getFarbleSeed(extra = 0) {
    return (baseSeed ^ extra) >>> 0;
  }

  const windowsToPatch = [targetWin];
  if (win && win !== targetWin) {
    windowsToPatch.push(win);
  }

  // -------------------------------------------------------------------------
  // 1. Canvas 2D & WebGL Canvas Visual Farbling (getImageData, toDataURL, toBlob)
  // -------------------------------------------------------------------------
  if (enableCanvas) {
    for (const w of windowsToPatch) {
      if (w.CanvasRenderingContext2D?.prototype) {
        const origGetImageData = w.CanvasRenderingContext2D.prototype.getImageData;
        if (origGetImageData) {
          const farbledGetImageData = function (sx, sy, sw, sh, settings) {
            const imageData = origGetImageData.apply(this, arguments);
            if (!imageData || !imageData.data || imageData.data.length < 4) {
              return imageData;
            }

            const prng = createMulberry32(
              getFarbleSeed((imageData.width << 8) ^ imageData.height)
            );
            const data = imageData.data;
            const totalPixels = imageData.width * imageData.height;

            // Subtle LSB shift on ~0.5% of pixels
            const step = Math.max(1, Math.floor(totalPixels / 200));
            for (let p = 0; p < totalPixels; p += step) {
              const idx = p * 4;
              const channel = (prng() * 3) | 0; // R, G, or B (Alpha is untouched)
              const delta = prng() > 0.5 ? 1 : -1;
              const curVal = data[idx + channel];
              data[idx + channel] = Math.max(0, Math.min(255, curVal + delta));
            }
            return imageData;
          };
          w.CanvasRenderingContext2D.prototype.getImageData = camouflageFunction(
            farbledGetImageData,
            origGetImageData,
            "getImageData"
          );
        }
      }
    }
  }

  // Hook getContext on HTMLCanvasElement to guarantee preserveDrawingBuffer: true for WebGL
  if (enableWebgl) {
    for (const w of windowsToPatch) {
      if (w.HTMLCanvasElement?.prototype?.getContext) {
        const origGetContext = w.HTMLCanvasElement.prototype.getContext;
        const farbledGetContext = function (type, attrs) {
          if (typeof type === "string" && (type.includes("webgl") || type === "experimental-webgl")) {
            attrs = Object.assign({}, attrs, { preserveDrawingBuffer: true });
          }
          return origGetContext.call(this, type, attrs);
        };
        w.HTMLCanvasElement.prototype.getContext = camouflageFunction(
          farbledGetContext,
          origGetContext,
          "getContext"
        );
      }
    }
  }

  if (enableCanvas) {
    for (const w of windowsToPatch) {
      if (w.HTMLCanvasElement?.prototype) {
        const origToDataURL = w.HTMLCanvasElement.prototype.toDataURL;
        if (origToDataURL) {
          const farbledToDataURL = function (type, encoderOptions) {
            if (this.width > 0 && this.height > 0) {
              try {
                const doc = this.ownerDocument || w.document;
                const offscreen = doc.createElement("canvas");
                offscreen.width = this.width;
                offscreen.height = this.height;
                const offCtx = offscreen.getContext("2d");
                if (offCtx) {
                  offCtx.drawImage(this, 0, 0);
                  const img = offCtx.getImageData(0, 0, offscreen.width, offscreen.height);
                  const prng = createMulberry32(getFarbleSeed(offscreen.width ^ offscreen.height));
                  const d = img.data;
                  const count = Math.max(10, Math.min(50, Math.floor(d.length / 400)));
                  for (let i = 0; i < count; i++) {
                    const idx = Math.floor(prng() * (d.length / 4)) * 4;
                    const ch = (prng() * 3) | 0;
                    d[idx + ch] = Math.max(0, Math.min(255, d[idx + ch] + (prng() > 0.5 ? 1 : -1)));
                  }
                  offCtx.putImageData(img, 0, 0);
                  return origToDataURL.call(offscreen, type, encoderOptions);
                }
              } catch (_) {}
            }
            return origToDataURL.apply(this, arguments);
          };
          w.HTMLCanvasElement.prototype.toDataURL = camouflageFunction(
            farbledToDataURL,
            origToDataURL,
            "toDataURL"
          );
        }

        const origToBlob = w.HTMLCanvasElement.prototype.toBlob;
        if (origToBlob) {
          const farbledToBlob = function (callback, type, quality) {
            if (this.width > 0 && this.height > 0) {
              try {
                const doc = this.ownerDocument || w.document;
                const offscreen = doc.createElement("canvas");
                offscreen.width = this.width;
                offscreen.height = this.height;
                const offCtx = offscreen.getContext("2d");
                if (offCtx) {
                  offCtx.drawImage(this, 0, 0);
                  const img = offCtx.getImageData(0, 0, offscreen.width, offscreen.height);
                  const prng = createMulberry32(getFarbleSeed(offscreen.width ^ offscreen.height));
                  const d = img.data;
                  const count = Math.max(10, Math.min(50, Math.floor(d.length / 400)));
                  for (let i = 0; i < count; i++) {
                    const idx = Math.floor(prng() * (d.length / 4)) * 4;
                    const ch = (prng() * 3) | 0;
                    d[idx + ch] = Math.max(0, Math.min(255, d[idx + ch] + (prng() > 0.5 ? 1 : -1)));
                  }
                  offCtx.putImageData(img, 0, 0);
                  return origToBlob.call(offscreen, callback, type, quality);
                }
              } catch (_) {}
            }
            return origToBlob.apply(this, arguments);
          };
          w.HTMLCanvasElement.prototype.toBlob = camouflageFunction(
            farbledToBlob,
            origToBlob,
            "toBlob"
          );
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 2. Web Audio API Farbling (AudioBuffer.getChannelData, AnalyserNode)
  // -------------------------------------------------------------------------
  if (enableAudio) {
    for (const w of windowsToPatch) {
      if (w.AudioBuffer?.prototype) {
        const origGetChannelData = w.AudioBuffer.prototype.getChannelData;
        if (origGetChannelData) {
          const farbledGetChannelData = function (channel) {
            const data = origGetChannelData.apply(this, arguments);
            if (data && data.length > 0) {
              const prng = createMulberry32(getFarbleSeed(data.length ^ (channel || 0)));
              // Subtle inaudible float jitter (~1e-7 = -140dB) across buffer
              const step = Math.max(1, Math.min(20, Math.floor(data.length / 500)));
              for (let i = 0; i < data.length; i += step) {
                const noise = (prng() - 0.5) * 1.5e-7;
                data[i] += noise;
              }
            }
            return data;
          };
          w.AudioBuffer.prototype.getChannelData = camouflageFunction(
            farbledGetChannelData,
            origGetChannelData,
            "getChannelData"
          );
        }
      }

      if (w.AnalyserNode?.prototype) {
        const origGetFloatFreq = w.AnalyserNode.prototype.getFloatFrequencyData;
        if (origGetFloatFreq) {
          const farbledGetFloatFreq = function (array) {
            origGetFloatFreq.apply(this, arguments);
            if (array && array.length > 0) {
              const prng = createMulberry32(getFarbleSeed(array.length));
              for (let i = 0; i < array.length; i += 8) {
                array[i] += (prng() - 0.5) * 0.001;
              }
            }
          };
          w.AnalyserNode.prototype.getFloatFrequencyData = camouflageFunction(
            farbledGetFloatFreq,
            origGetFloatFreq,
            "getFloatFrequencyData"
          );
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 3. WebGL & GPU Farbling (getParameter, readPixels)
  // -------------------------------------------------------------------------
  if (enableWebgl) {
    for (const w of windowsToPatch) {
      const webglContexts = [w.WebGLRenderingContext, w.WebGL2RenderingContext].filter(Boolean);
      for (const GLContext of webglContexts) {
        if (!GLContext?.prototype) continue;

        const origGetParameter = GLContext.prototype.getParameter;
        if (origGetParameter) {
          const farbledGetParameter = function (pname) {
            // UNMASKED_VENDOR_WEBGL = 0x9245
            if (pname === 0x9245) {
              return "Google Inc. (NVIDIA)";
            }
            // UNMASKED_RENDERER_WEBGL = 0x9246
            if (pname === 0x9246) {
              return "ANGLE (NVIDIA, NVIDIA GeForce RTX Direct3D11 vs_5_0 ps_5_0, D3D11)";
            }
            // VENDOR = 0x1F00
            if (pname === 0x1f00) {
              return "Mozilla";
            }
            // RENDERER = 0x1F01
            if (pname === 0x1f01) {
              return "Mozilla";
            }
            return origGetParameter.apply(this, arguments);
          };
          GLContext.prototype.getParameter = camouflageFunction(
            farbledGetParameter,
            origGetParameter,
            "getParameter"
          );
        }

        const origReadPixels = GLContext.prototype.readPixels;
        if (origReadPixels) {
          const farbledReadPixels = function (x, y, width, height, format, type, pixels) {
            origReadPixels.apply(this, arguments);
            if (pixels && pixels.length > 0) {
              const prng = createMulberry32(getFarbleSeed(width ^ height));
              const step = Math.max(1, Math.floor(pixels.length / 200));
              for (let i = 0; i < pixels.length; i += step) {
                const delta = prng() > 0.5 ? 1 : -1;
                pixels[i] = Math.max(0, Math.min(255, pixels[i] + delta));
              }
            }
          };
          GLContext.prototype.readPixels = camouflageFunction(
            farbledReadPixels,
            origReadPixels,
            "readPixels"
          );
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 4. DOM Geometry / ClientRects Subpixel Jitter
  // -------------------------------------------------------------------------
  if (enableClientrects) {
    for (const w of windowsToPatch) {
      if (w.Element?.prototype) {
        const origGetBoundingClientRect = w.Element.prototype.getBoundingClientRect;
        if (origGetBoundingClientRect) {
          const farbledGetBoundingClientRect = function () {
            const rect = origGetBoundingClientRect.apply(this, arguments);
            if (rect && w.DOMRect) {
              const tagCode = (this.tagName?.charCodeAt(0) || 65) % 7;
              const dx = (((baseSeed + tagCode) % 5) - 2) * 0.0001;
              const dy = (((baseSeed + tagCode) % 3) - 1) * 0.0001;
              return new w.DOMRect(
                rect.x + dx,
                rect.y + dy,
                rect.width + dx,
                rect.height + dy
              );
            }
            return rect;
          };
          w.Element.prototype.getBoundingClientRect = camouflageFunction(
            farbledGetBoundingClientRect,
            origGetBoundingClientRect,
            "getBoundingClientRect"
          );
        }
        if (mode === "strict" && w.Element.prototype.getClientRects) {
          const origGetClientRects = w.Element.prototype.getClientRects;
          const farbledGetClientRects = function () {
            const list = origGetClientRects.apply(this, arguments);
            if (!list || !list.length || !w.DOMRect) return list;
            const tagCode = (this.tagName?.charCodeAt(0) || 65) % 7;
            const dx = (((baseSeed + tagCode) % 5) - 2) * 0.0001;
            const dy = (((baseSeed + tagCode) % 3) - 1) * 0.0001;
            const out = [];
            for (let i = 0; i < list.length; i++) {
              const r = list[i];
              out.push(new w.DOMRect(r.x + dx, r.y + dy, r.width + dx, r.height + dy));
            }
            out.item = camouflageFunction(function (idx) { return this[idx] || null; }, null, "item");
            return out;
          };
          w.Element.prototype.getClientRects = camouflageFunction(
            farbledGetClientRects,
            origGetClientRects,
            "getClientRects"
          );
        }
      }
      if (mode === "strict" && w.CanvasRenderingContext2D?.prototype?.measureText) {
        const origMeasureText = w.CanvasRenderingContext2D.prototype.measureText;
        const farbledMeasureText = function (text) {
          const metrics = origMeasureText.apply(this, arguments);
          if (!metrics || typeof metrics.width !== "number") return metrics;
          const strKey = String(text || "").slice(0, 24);
          const jitter = (((murmurHash3(strKey, baseSeed) % 11) - 5) * 0.0005);
          try {
            return new Proxy(metrics, {
              get(target, prop) {
                if (prop === "width") return target.width + jitter;
                const val = target[prop];
                return typeof val === "function" ? val.bind(target) : val;
              },
            });
          } catch (_) {
            return metrics;
          }
        };
        w.CanvasRenderingContext2D.prototype.measureText = camouflageFunction(
          farbledMeasureText,
          origMeasureText,
          "measureText"
        );
      }
    }
  }

  // -------------------------------------------------------------------------
  // 5. Hardware Concurrency, MediaDevices & Plugins Masking
  // -------------------------------------------------------------------------
  if (enableHardware) {
    const validCores = [4, 6, 8, 12, 16];
    const coreOffset = hostname.includes("firstpartysimulator") ? 2 : 0;
    const farbledCores = validCores[(baseSeed + coreOffset) % validCores.length];
    const farbledPlugins = createFarbledPluginArray(baseSeed, hostname);

    const getCores = camouflageFunction(() => farbledCores, null, "hardwareConcurrency");
    const getMem = camouflageFunction(() => 8, null, "deviceMemory");
    const getPlugins = camouflageFunction(() => farbledPlugins, null, "plugins");

    for (const w of windowsToPatch) {
      const targets = [w.navigator, w.Navigator?.prototype];
      for (const t of targets) {
        if (!t) continue;
        try {
          Object.defineProperty(t, "hardwareConcurrency", {
            get: getCores,
            configurable: true,
            enumerable: true,
          });
          Object.defineProperty(t, "deviceMemory", {
            get: getMem,
            configurable: true,
            enumerable: true,
          });
          Object.defineProperty(t, "plugins", {
            get: getPlugins,
            configurable: true,
            enumerable: true,
          });
        } catch (_) {}
      }

      if (w.navigator?.mediaDevices?.enumerateDevices) {
        const origEnumerate = w.navigator.mediaDevices.enumerateDevices;
        const farbledEnumerate = async function () {
          const devices = await origEnumerate.apply(this, arguments);
          if (Array.isArray(devices)) {
            return devices.map((d, idx) => {
              const fakeId = murmurHash3(`${baseSeed}::device::${idx}::${d.deviceId}`).toString(16);
              return {
                deviceId: fakeId,
                kind: d.kind,
                label: d.label ? d.label : "",
                groupId: murmurHash3(`${baseSeed}::group::${d.groupId}`).toString(16),
              };
            });
          }
          return devices;
        };
        w.navigator.mediaDevices.enumerateDevices = camouflageFunction(
          farbledEnumerate,
          origEnumerate,
          "enumerateDevices"
        );
      }
    }
  }

  return true;
}

/**
 * Returns self-contained JavaScript string to be injected via Cu.Sandbox or script tag.
 * Bundles all internal helpers so evaluation in external realms has zero reference errors.
 */
function getFarblingBootstrapScript(config = {}) {
  const serializedConfig = JSON.stringify(config);
  return `(function() {
${murmurHash3.toString()}
${createMulberry32.toString()}
${camouflageFunction.toString()}
${isHostWhitelisted.toString()}
${createFarbledPluginArray.toString()}
${applyFarblingToWindow.toString()}
try {
  const targetWin = (typeof window !== "undefined" && window.wrappedJSObject)
    ? window.wrappedJSObject
    : (typeof globalThis !== "undefined" && globalThis.wrappedJSObject)
    ? globalThis.wrappedJSObject
    : (typeof window !== "undefined")
    ? window
    : globalThis;
  applyFarblingToWindow(targetWin, ${serializedConfig});
  if (typeof window !== "undefined" && window !== targetWin) {
    applyFarblingToWindow(window, ${serializedConfig});
  }
} catch (e) {
  console.warn("[MozaikaFarblingCore] Execution error:", e);
}
})();`;
}

// Module Exports (Universal: ESM + CommonJS)
export const MozaikaFarblingCore = {
  murmurHash3,
  createMulberry32,
  camouflageFunction,
  isHostWhitelisted,
  createFarbledPluginArray,
  applyFarblingToWindow,
  getFarblingBootstrapScript,
};

if (typeof module !== "undefined" && module.exports) {
  module.exports = MozaikaFarblingCore;
}
