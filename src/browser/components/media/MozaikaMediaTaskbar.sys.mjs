/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * MozaikaMediaTaskbar.sys.mjs
 *
 * Bridges `MozaikaMediaManager` to Windows 10/11 taskbar thumbnail toolbar
 * controls via Gecko's native `nsIWinTaskbar` / `nsITaskbarWindowPreview` API.
 *
 * Adds 3 native thumbnail toolbar buttons onto each `navigator:browser` window's
 * taskbar preview when media is active or paused:
 *   [0] Previous / Seek Backward
 *   [1] Play / Pause (dynamically swaps icon & tooltip)
 *   [2] Next / Seek Forward
 *
 * Automatically yields to Firefox's legacy AeroPeek per-tab previews if
 * `browser.taskbar.previews.enable` is `true`, and honors pref
 * `mozaika.taskbar.mediaControls` (default `true`).
 */

const lazy = {};

if (typeof ChromeUtils !== "undefined" && typeof ChromeUtils.defineESModuleGetters === "function") {
  ChromeUtils.defineESModuleGetters(lazy, {
    MozaikaMediaManager:
      "resource://mozaika/src/browser/components/media/MozaikaMediaManager.sys.mjs",
  });
}

const PREF_MEDIA_CONTROLS = "mozaika.taskbar.mediaControls";
const PREF_AEROPK_TAB_PREVIEWS = "browser.taskbar.previews.enable";

export const TASKBAR_BUTTON_INDEX = Object.freeze({
  PREV: 0,
  PLAY_PAUSE: 1,
  NEXT: 2,
});

function getServices(testDeps) {
  if (testDeps?.Services) return testDeps.Services;
  return typeof Services !== "undefined" ? Services : null;
}

function getCc(testDeps) {
  if (testDeps?.Cc) return testDeps.Cc;
  return typeof Cc !== "undefined" ? Cc : null;
}

function getCi(testDeps) {
  if (testDeps?.Ci) return testDeps.Ci;
  return typeof Ci !== "undefined" ? Ci : null;
}

function getPrefBool(srv, name, fallback) {
  try {
    return srv?.prefs?.getBoolPref?.(name, fallback) ?? fallback;
  } catch (_) {
    return fallback;
  }
}

function truncateTooltip(text, maxLen = 64) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
}

function base64ToUint8Array(b64) {
  const bin = typeof atob === "function" ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function drawGlyph(ctx, kind) {
  ctx.clearRect(0, 0, 32, 32);

  // Subtle dark circular backdrop guarantees crisp white glyph contrast on
  // both Windows 11 Dark and Light taskbar flyout panels.
  ctx.save();
  ctx.fillStyle = "rgba(18, 20, 26, 0.56)";
  ctx.beginPath();
  ctx.arc(16, 16, 14, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#ffffff";
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  if (kind === "play") {
    ctx.beginPath();
    ctx.moveTo(12, 9);
    ctx.lineTo(23.5, 16);
    ctx.lineTo(12, 23);
    ctx.closePath();
    ctx.fill();
  } else if (kind === "pause") {
    ctx.fillRect(10.5, 9.5, 4, 13);
    ctx.fillRect(17.5, 9.5, 4, 13);
  } else if (kind === "prev") {
    ctx.fillRect(8.5, 10, 2.6, 12);
    ctx.beginPath();
    ctx.moveTo(22.5, 10);
    ctx.lineTo(12.5, 16);
    ctx.lineTo(22.5, 22);
    ctx.closePath();
    ctx.fill();
  } else if (kind === "next") {
    ctx.fillRect(20.9, 10, 2.6, 12);
    ctx.beginPath();
    ctx.moveTo(9.5, 10);
    ctx.lineTo(19.5, 16);
    ctx.lineTo(9.5, 22);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export const MozaikaMediaTaskbar = {
  _initialized: false,
  _destroyed: false,
  _testDeps: null,
  _taskbar: null,
  _imgTools: null,
  _icons: new Map(),
  _windowStates: new Map(),
  _unsubMedia: null,
  _prefObsRegistered: false,
  _obsRegistered: false,
  _lastSnapshot: null,

  _isSupportedEnv() {
    const srv = getServices(this._testDeps);
    const os = String(srv?.appinfo?.OS || "").toUpperCase();
    if (this._testDeps?.winTaskbar) return true;
    return os === "WINNT";
  },

  _getWinTaskbar() {
    if (this._testDeps?.winTaskbar) return this._testDeps.winTaskbar;
    if (this._taskbar) return this._taskbar;
    const cc = getCc(this._testDeps);
    const ci = getCi(this._testDeps);
    if (!cc || !ci?.nsIWinTaskbar) return null;
    try {
      const tb = cc["@mozilla.org/windows-taskbar;1"]?.getService?.(ci.nsIWinTaskbar);
      if (tb?.available) {
        this._taskbar = tb;
        return tb;
      }
    } catch (_) {}
    return null;
  },

  _getImgTools() {
    if (this._testDeps?.imgTools) return this._testDeps.imgTools;
    if (this._imgTools) return this._imgTools;
    const cc = getCc(this._testDeps);
    const ci = getCi(this._testDeps);
    if (!cc || !ci?.imgITools) return null;
    try {
      this._imgTools = cc["@mozilla.org/image/tools;1"]?.getService?.(ci.imgITools) || null;
      return this._imgTools;
    } catch (_) {
      return null;
    }
  },

  _isFeatureEnabled() {
    const srv = getServices(this._testDeps);
    const mediaControlsOn = getPrefBool(srv, PREF_MEDIA_CONTROLS, true);
    const tabPreviewsOn = getPrefBool(srv, PREF_AEROPK_TAB_PREVIEWS, false);
    return mediaControlsOn && !tabPreviewsOn;
  },

  _getIcon(win, kind) {
    if (this._icons.has(kind)) {
      return this._icons.get(kind);
    }
    const imgTools = this._getImgTools();
    const doc = win?.document;
    if (!imgTools || !doc?.createElementNS) return null;

    try {
      const canvas = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
      canvas.width = 32;
      canvas.height = 32;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      drawGlyph(ctx, kind);
      const dataUrl = canvas.toDataURL("image/png");
      const b64 = dataUrl.split(",")[1] || "";
      if (!b64) return null;
      const bytes = base64ToUint8Array(b64);
      const container = imgTools.decodeImageFromArrayBuffer(bytes.buffer, "image/png");
      if (container) {
        this._icons.set(kind, container);
        return container;
      }
    } catch (err) {
      console.warn(`[MozaikaMediaTaskbar] Failed to build taskbar icon "${kind}":`, err);
    }
    return null;
  },

  init() {
    if (this._initialized && !this._destroyed) return this;
    this._initialized = true;
    this._destroyed = false;

    if (!this._isSupportedEnv()) {
      return this;
    }

    const srv = getServices(this._testDeps);
    const mediaMgr = this._testDeps?.mediaManager || lazy.MozaikaMediaManager;
    mediaMgr?.init?.();

    if (srv?.prefs && !this._prefObsRegistered) {
      try {
        srv.prefs.addObserver(PREF_MEDIA_CONTROLS, this);
        srv.prefs.addObserver(PREF_AEROPK_TAB_PREVIEWS, this);
        this._prefObsRegistered = true;
      } catch (_) {}
    }

    if (srv?.obs && !this._obsRegistered) {
      try {
        srv.obs.addObserver(this, "domwindowopened");
        srv.obs.addObserver(this, "domwindowclosed");
        this._obsRegistered = true;
      } catch (_) {}
    }

    this._unsubMedia = mediaMgr?.subscribe?.((snapshot) => {
      this._lastSnapshot = snapshot;
      this.syncAllWindows(snapshot);
    }) || null;

    const initial = mediaMgr?.getStateSnapshot?.() || null;
    this._lastSnapshot = initial;
    this.syncAllWindows(initial);
    return this;
  },

  destroy() {
    this._destroyed = true;
    this._initialized = false;

    if (typeof this._unsubMedia === "function") {
      try {
        this._unsubMedia();
      } catch (_) {}
      this._unsubMedia = null;
    }

    const srv = getServices(this._testDeps);
    if (srv?.prefs && this._prefObsRegistered) {
      try {
        srv.prefs.removeObserver(PREF_MEDIA_CONTROLS, this);
        srv.prefs.removeObserver(PREF_AEROPK_TAB_PREVIEWS, this);
      } catch (_) {}
      this._prefObsRegistered = false;
    }
    if (srv?.obs && this._obsRegistered) {
      try {
        srv.obs.removeObserver(this, "domwindowopened");
        srv.obs.removeObserver(this, "domwindowclosed");
      } catch (_) {}
      this._obsRegistered = false;
    }

    for (const [win, entry] of this._windowStates.entries()) {
      this._detachWindowEntry(win, entry);
    }
    this._windowStates.clear();
    this._icons.clear();
    this._taskbar = null;
    this._imgTools = null;
    this._lastSnapshot = null;
  },

  _detachWindowEntry(win, entry) {
    if (!entry) return;
    for (const btn of entry.buttons || []) {
      if (!btn) continue;
      try {
        btn.visible = false;
        btn.disabled = true;
        btn.image = null;
      } catch (_) {}
    }
    try {
      if (entry.preview && entry.preview.controller === entry.controller) {
        entry.preview.controller = entry.prevController || null;
      }
    } catch (_) {}
    try {
      if (win?.removeEventListener && entry.onUnload) {
        win.removeEventListener("unload", entry.onUnload);
      }
    } catch (_) {}
  },

  observe(subject, topic, data) {
    if (this._destroyed) return;
    if (topic === "nsPref:changed" && (data === PREF_MEDIA_CONTROLS || data === PREF_AEROPK_TAB_PREVIEWS)) {
      this.syncAllWindows(this._lastSnapshot);
      return;
    }
    if (topic === "domwindowopened") {
      try {
        const ci = getCi(this._testDeps);
        const win = ci?.nsIDOMWindow ? subject?.QueryInterface?.(ci.nsIDOMWindow) || subject : subject;
        if (win?.gBrowser) {
          this.syncWindow(win, this._lastSnapshot);
        } else if (win?.addEventListener) {
          win.addEventListener(
            "load",
            () => {
              if (!this._destroyed && win.gBrowser) {
                this.syncWindow(win, this._lastSnapshot);
              }
            },
            { once: true }
          );
        }
      } catch (_) {}
      return;
    }
    if (topic === "domwindowclosed") {
      try {
        const ci = getCi(this._testDeps);
        const win = ci?.nsIDOMWindow ? subject?.QueryInterface?.(ci.nsIDOMWindow) || subject : subject;
        const entry = this._windowStates.get(win);
        if (entry) {
          this._detachWindowEntry(win, entry);
          this._windowStates.delete(win);
        }
      } catch (_) {}
    }
  },

  _ensureWindowPreview(win) {
    if (this._windowStates.has(win)) {
      return this._windowStates.get(win);
    }
    if (!this._isSupportedEnv() || !win || win.closed || !win.docShell) {
      return null;
    }

    const taskbar = this._getWinTaskbar();
    if (!taskbar) return null;

    let preview = null;
    try {
      preview = taskbar.getTaskbarWindowPreview(win.docShell);
    } catch (err) {
      console.warn("[MozaikaMediaTaskbar] getTaskbarWindowPreview failed:", err);
      return null;
    }
    if (!preview) return null;

    const prevBtn = preview.getButton(TASKBAR_BUTTON_INDEX.PREV);
    const playPauseBtn = preview.getButton(TASKBAR_BUTTON_INDEX.PLAY_PAUSE);
    const nextBtn = preview.getButton(TASKBAR_BUTTON_INDEX.NEXT);
    const buttons = [prevBtn, playPauseBtn, nextBtn];

    for (const btn of buttons) {
      if (!btn) continue;
      btn.dismissOnClick = false;
      btn.hasBorder = true;
      btn.visible = false;
      btn.disabled = true;
    }

    const mediaMgr = this._testDeps?.mediaManager || lazy.MozaikaMediaManager;
    const ci = getCi(this._testDeps);
    const prevController = preview.controller || null;

    const controller = {
      QueryInterface:
        typeof ChromeUtils !== "undefined" && ci?.nsITaskbarPreviewController
          ? ChromeUtils.generateQI(["nsITaskbarPreviewController"])
          : () => controller,
      get width() {
        return prevController?.width ?? 1;
      },
      get height() {
        return prevController?.height ?? 1;
      },
      get thumbnailAspectRatio() {
        return prevController?.thumbnailAspectRatio ?? 1;
      },
      requestPreview(aCallback) {
        if (prevController?.requestPreview) {
          prevController.requestPreview(aCallback);
        }
      },
      requestThumbnail(aCallback, width, height) {
        if (prevController?.requestThumbnail) {
          prevController.requestThumbnail(aCallback, width, height);
        }
      },
      onClose() {
        prevController?.onClose?.();
      },
      onActivate() {
        return prevController?.onActivate ? prevController.onActivate() : true;
      },
      onClick(clickedButton) {
        if (clickedButton === prevBtn) {
          mediaMgr.executeCommand({ action: "prev" });
        } else if (clickedButton === playPauseBtn) {
          mediaMgr.executeCommand({ action: "playPause" });
        } else if (clickedButton === nextBtn) {
          mediaMgr.executeCommand({ action: "next" });
        } else {
          prevController?.onClick?.(clickedButton);
        }
      },
    };

    try {
      if (!prevController && preview.enableCustomDrawing) {
        preview.enableCustomDrawing = false;
      }
      preview.controller = controller;
      preview.visible = true;
    } catch (err) {
      console.warn("[MozaikaMediaTaskbar] Failed to attach preview controller:", err);
    }

    const onUnload = () => {
      const current = this._windowStates.get(win);
      if (current) {
        this._detachWindowEntry(win, current);
        this._windowStates.delete(win);
      }
    };
    try {
      win.addEventListener?.("unload", onUnload, { once: true });
    } catch (_) {}

    const entry = {
      preview,
      controller,
      prevController,
      buttons,
      lastState: [null, null, null],
      onUnload,
    };
    this._windowStates.set(win, entry);
    return entry;
  },

  _applyButtonState(btn, entry, idx, nextState, imgContainer) {
    if (!btn) return;
    const prev = entry.lastState[idx];
    if (
      prev &&
      prev.visible === nextState.visible &&
      prev.disabled === nextState.disabled &&
      prev.tooltip === nextState.tooltip &&
      prev.iconKey === nextState.iconKey
    ) {
      return;
    }
    if ((!prev || prev.iconKey !== nextState.iconKey) && imgContainer) {
      btn.image = imgContainer;
    }
    if (!prev || prev.tooltip !== nextState.tooltip) {
      btn.tooltip = nextState.tooltip;
    }
    if (!prev || prev.disabled !== nextState.disabled) {
      btn.disabled = nextState.disabled;
    }
    if (!prev || prev.visible !== nextState.visible) {
      btn.visible = nextState.visible;
    }
    entry.lastState[idx] = nextState;
  },

  syncWindow(win, snapshot = null) {
    if (this._destroyed || !win || win.closed || !win.gBrowser) return null;
    if (!this._isSupportedEnv()) return null;

    const enabled = this._isFeatureEnabled();
    if (!enabled) {
      const existing = this._windowStates.get(win);
      if (existing) {
        for (let i = 0; i < existing.buttons.length; i++) {
          this._applyButtonState(
            existing.buttons[i],
            existing,
            i,
            { visible: false, disabled: true, tooltip: "", iconKey: "" },
            null
          );
        }
      }
      return existing || null;
    }

    const entry = this._ensureWindowPreview(win);
    if (!entry) return null;

    const mediaMgr = this._testDeps?.mediaManager || lazy.MozaikaMediaManager;
    const state = snapshot || mediaMgr.getStateSnapshot();
    const active = state?.activeSource || null;
    const hasMedia = Boolean(state?.hasMedia && active);
    const [prevBtn, playPauseBtn, nextBtn] = entry.buttons;

    if (!hasMedia) {
      for (let i = 0; i < entry.buttons.length; i++) {
        this._applyButtonState(
          entry.buttons[i],
          entry,
          i,
          { visible: false, disabled: true, tooltip: "", iconKey: "" },
          null
        );
      }
      return entry;
    }

    const keys = new Set(active.supportedKeys || []);
    const isPlaying = Boolean(active.isPlaying);
    const trackLabel = truncateTooltip(active.title || "Media", 48);
    const ppKey = isPlaying ? "pause" : "play";

    this._applyButtonState(
      prevBtn,
      entry,
      0,
      {
        visible: true,
        disabled: false,
        tooltip: keys.has("previoustrack") ? "Previous Track" : "Rewind 10s",
        iconKey: "prev",
      },
      this._getIcon(win, "prev")
    );
    this._applyButtonState(
      playPauseBtn,
      entry,
      1,
      {
        visible: true,
        disabled: false,
        tooltip: `${isPlaying ? "Pause" : "Play"}${trackLabel ? ` — ${trackLabel}` : ""}`,
        iconKey: ppKey,
      },
      this._getIcon(win, ppKey)
    );
    this._applyButtonState(
      nextBtn,
      entry,
      2,
      {
        visible: true,
        disabled: false,
        tooltip: keys.has("nexttrack") ? "Next Track" : "Forward 10s",
        iconKey: "next",
      },
      this._getIcon(win, "next")
    );

    return entry;
  },

  syncAllWindows(snapshot = null) {
    if (this._destroyed) return;
    if (!this._isSupportedEnv()) return;

    const srv = getServices(this._testDeps);
    try {
      const en = srv?.wm?.getEnumerator?.("navigator:browser");
      if (!en) return;
      while (en.hasMoreElements()) {
        const win = en.getNext();
        if (win && !win.closed && win.gBrowser) {
          this.syncWindow(win, snapshot);
        }
      }
    } catch (_) {}
  },

  getStatus() {
    const srv = getServices(this._testDeps);
    return {
      supported: this._isSupportedEnv(),
      enabled: this._isFeatureEnabled(),
      windowCount: this._windowStates.size,
      aeroPeekTabPreviewsEnabled: getPrefBool(srv, PREF_AEROPK_TAB_PREVIEWS, false),
    };
  },
};
