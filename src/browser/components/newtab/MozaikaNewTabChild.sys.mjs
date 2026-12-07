/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const Base = globalThis.JSWindowActorChild || class {};
const PUSH = new Set([
  "ThemeUpdated",
  "EssentialsUpdated",
  "HomeStateUpdated",
  "EnginesUpdated",
  "WidgetsUpdated",
  "MediaStateUpdated",
  "FocusSearch",
  "AutoFocusSearchUpdated",
]);

function sendWin(win, name, payload) {
  if (!win?.dispatchEvent || !win.CustomEvent) return;
  let detail = payload;
  if (typeof Cu !== "undefined" && Cu.cloneInto) {
    try { detail = Cu.cloneInto(payload, win); } catch (_) {}
  }
  win.dispatchEvent(new win.CustomEvent(name, { detail }));
}

export class MozaikaNewTabChild extends Base {
  constructor() {
    super();
    this._obs = null;
    this._inContentObs = null;
    this._dead = false;
    this._bWin = null;
    this._onReq = this.onHomeRequest.bind(this);
  }
  actorCreated() {
    const doc = this.document || this.contentWindow?.document;
    if (!globalThis.__mozaikaNewTabSupport?.isInContentManagedDoc?.(doc)) {
      this.ensureHomeBridge();
    }
  }
  didDestroy() {
    this._dead = true;
    try { this._obs?.disconnect(); } catch (_) {}
    try { this._inContentObs?.disconnect(); } catch (_) {}
    try { this._bWin?.removeEventListener("MozaikaHome:Request", this._onReq, true); } catch (_) {}
    this._obs = null;
    this._inContentObs = null;
    this._bWin = null;
  }
  handleEvent(ev) {
    if (this._dead) return;
    const doc = this.document || this.contentWindow?.document;
    if (globalThis.__mozaikaNewTabSupport?.handleInContentEvent?.(this, ev, doc)) {
      return;
    }
    this.ensureHomeBridge();
    if (ev.type === "DOMContentLoaded" || ev.type === "pageshow") {
      globalThis.__mozaikaNewTabSupport?.handleDocReady?.(this, doc);
    }
  }
  ensureHomeBridge() {
    let win = null;
    try { win = this.contentWindow; } catch (_) {}
    if (this._dead || !win || this._bWin === win) return;
    try { this._bWin?.removeEventListener("MozaikaHome:Request", this._onReq, true); } catch (_) {}
    this._bWin = win;
    try { win.addEventListener("MozaikaHome:Request", this._onReq, true); } catch (_) {}
  }
  async onHomeRequest(ev) {
    const win = !this._dead && this.contentWindow;
    if (!win) return;
    let d;
    try {
      const san = globalThis.__mozaikaNewTabSupport?.sanitizeXray;
      d = san ? san(ev?.detail) : structuredClone(ev?.detail ?? null);
    } catch (_) { return; }
    const id = d?.id != null ? String(d.id) : "";
    const action = typeof d?.action === "string" ? d.action.trim() : "";
    if (!action || !/^[A-Za-z0-9_.:-]+$/.test(action)) {
      if (id) sendWin(win, "MozaikaHome:Response", { id, ok: false, data: null, error: "Invalid action" });
      return;
    }
    try {
      const res = await this.sendQuery(`MozaikaHome:${action}`, d?.data ?? {});
      if (!this._dead && this.contentWindow === win) sendWin(win, "MozaikaHome:Response", { id, ok: true, data: res ?? null, error: null });
    } catch (err) {
      if (!this._dead && this.contentWindow === win) sendWin(win, "MozaikaHome:Response", { id, ok: false, data: null, error: String(err?.message || err || "Failed") });
    }
  }
  checkForCustomizeMenu(doc) {
    if (globalThis.__mozaikaNewTabSupport?.checkLegacyCustomizeMenu) {
      return globalThis.__mozaikaNewTabSupport.checkLegacyCustomizeMenu(doc, this);
    }
    const host = doc?.querySelector?.("dialog.customize-menu")?.querySelector?.(".customize-menu-content .home-section");
    if (!host || doc.getElementById?.("mozaika-newtab-theme-section")) return;
    const sec = doc.createElement("div");
    sec.id = "mozaika-newtab-theme-section";
    sec.className = "section mozaika-material-you-section";
    const ap = host.querySelector?.(".appearance-section");
    if (ap?.nextSibling) host.insertBefore(sec, ap.nextSibling);
    else if (ap) host.appendChild(sec);
    else host.prepend(sec);
  }
  receiveMessage(msg) {
    if (this._dead || !msg?.name) return;
    const doc = this.document || this.contentWindow?.document;
    if (globalThis.__mozaikaNewTabSupport?.isInContentManagedDoc?.(doc)) {
      if (msg.name === "ThemeUpdated") {
        globalThis.__mozaikaNewTabSupport.applyInContentThemeAndBranding(this, doc, msg.data);
      }
      return;
    }
    if (msg.name === "ThemeUpdated") globalThis.__mozaikaNewTabSupport?.handleLegacyThemePush?.(this, msg.data);
    if (PUSH.has(msg.name) && this.contentWindow) sendWin(this.contentWindow, "MozaikaHome:Event", { type: msg.name, data: msg.data ?? null });
  }
}
