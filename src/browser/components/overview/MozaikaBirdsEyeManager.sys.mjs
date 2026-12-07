/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * MozaikaBirdsEyeManager.sys.mjs
 *
 * Modular Bird's-Eye Workspace Overview (Win+Tab style multi-column containers & lazy-safe capture).
 * Extracted from SpatialTableManager.js into a cached native Gecko ES module.
 */

export class MozaikaBirdsEyeManager {
  constructor(spatialManager) {
    this.spatial = spatialManager;
    this.win = spatialManager.win;
    this.doc = spatialManager.doc;

    this._isOpen = false;
    this._selectedIndex = 0;
    this._flatCards = [];
    this._filterQuery = "";
    this._thumbCache = new WeakMap();
    this._scratchCanvas = null;
    this._captureQueue = [];
    this._captureTimer = null;
  }

  get isOpen() {
    return this._isOpen;
  }

  get searchQuery() {
    return this._filterQuery;
  }

  set searchQuery(val) {
    this._filterQuery = String(val || "");
  }

  destroy() {
    if (this._captureTimer) {
      this.win.clearTimeout(this._captureTimer);
      this._captureTimer = null;
    }
    this.doc.getElementById("mozaika-birdseye-overlay")?.remove();
    this._isOpen = false;
  }

  getTabUrl(tab) {
    if (tab && !tab.linkedPanel && typeof this.win.SessionStore?.getLazyTabValue === "function") {
      try {
        const lazyUrl = this.win.SessionStore.getLazyTabValue(tab, "url");
        if (lazyUrl) return lazyUrl;
      } catch (_) {}
    }
    return tab?.linkedBrowser?.currentURI?.spec || "about:blank";
  }

  getTabTitle(tab) {
    return tab?.getAttribute?.("label") || tab?.label || "Untitled Page";
  }

  getTabHostname(url) {
    try {
      if (!url || url.startsWith("about:")) return url || "about:blank";
      return new URL(url).hostname.replace(/^www\./, "");
    } catch (_) {
      return url || "page";
    }
  }

  getContainerName(tab) {
    const ctxId = Number(tab?.getAttribute?.("usercontextid") || tab?.userContextId || 0);
    const activeWsCtx = Number(this.spatial?.getActiveWorkspace?.()?.userContextId || 0);
    if (!ctxId || (activeWsCtx > 0 && ctxId === activeWsCtx)) return "Open Workspace Tabs";
    try {
      if (this.win.ContextualIdentityService?.getPublicIdentityFromId) {
        const idObj = this.win.ContextualIdentityService.getPublicIdentityFromId(ctxId);
        if (idObj) {
          return (
            this.win.ContextualIdentityService.getUserContextLabel?.(ctxId) ||
            idObj.name ||
            `Container ${ctxId}`
          );
        }
      }
    } catch (_) {}
    const defaults = {
      1: "Personal Container",
      2: "Work Container",
      3: "Banking Container",
      4: "Shopping Container",
    };
    return defaults[ctxId] || `Container ${ctxId}`;
  }

  ensureScratchCanvas() {
    if (!this._scratchCanvas && typeof this.doc.createElementNS === "function") {
      try {
        const c = this.spatial.createHTML("canvas");
        c.width = 320;
        c.height = 200;
        this._scratchCanvas = c;
      } catch (_) {}
    }
    return this._scratchCanvas;
  }

  async captureTabThumbnail(tab) {
    if (!tab || tab.closing) return null;
    const url = this.getTabUrl(tab);
    const cached = this._thumbCache.get(tab);
    if (cached && cached.url === url && Date.now() - cached.ts < 25000) {
      return cached.dataUrl;
    }

    if (!this.spatial?.isLazyTab?.(tab)) {
      try {
        const wg = tab.linkedBrowser?.browsingContext?.currentWindowGlobal;
        if (wg && typeof wg.drawSnapshot === "function") {
          const bitmap = await wg.drawSnapshot(null, 0.25, "rgb(18, 18, 22)");
          if (bitmap) {
            const canvas = this.ensureScratchCanvas();
            const ctx = canvas?.getContext?.("2d");
            if (ctx) {
              ctx.clearRect(0, 0, canvas.width, canvas.height);
              ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
              bitmap.close?.();
              const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
              this._thumbCache.set(tab, { url, dataUrl, ts: Date.now() });
              return dataUrl;
            }
            bitmap.close?.();
          }
        }
      } catch (_) {}
    }

    try {
      if (this.win.PageThumbs?.getThumbnailURL && url.startsWith("http")) {
        const thumbUrl = this.win.PageThumbs.getThumbnailURL(url);
        if (thumbUrl) {
          this._thumbCache.set(tab, { url, dataUrl: thumbUrl, ts: Date.now() });
          return thumbUrl;
        }
      }
    } catch (_) {}

    return cached?.dataUrl || null;
  }

  scheduleThumbnailCaptures(tabsAndImgElements) {
    if (this._captureTimer) {
      this.win.clearTimeout(this._captureTimer);
      this._captureTimer = null;
    }
    this._captureQueue = [...tabsAndImgElements];

    const processNextBatch = async () => {
      if (!this._isOpen || this._captureQueue.length === 0) return;
      const batch = this._captureQueue.splice(0, 2);
      for (const { tab, imgEl, previewEl } of batch) {
        if (!this._isOpen) return;
        const dataUrl = await this.captureTabThumbnail(tab);
        if (dataUrl && imgEl && previewEl) {
          imgEl.src = dataUrl;
          previewEl.classList.add("has-thumb");
        }
      }
      if (this._isOpen && this._captureQueue.length > 0) {
        this._captureTimer = this.win.setTimeout(processNextBatch, 24);
      }
    };

    this._captureTimer = this.win.setTimeout(processNextBatch, 16);
  }

  ensureOverviewDOM() {
    let overlay = this.doc.getElementById("mozaika-birdseye-overlay");
    if (overlay) return overlay;

    const host = this.doc.getElementById("main-window") || this.doc.documentElement;
    overlay = this.spatial.createHTML("div");
    overlay.id = "mozaika-birdseye-overlay";

    this.spatial.setHTML(
      overlay,
      `
      <div class="mozaika-birdseye-backdrop"></div>
      <button class="mozaika-birdseye-close-btn" id="mozaika-birdseye-close" title="Close Overview (Esc)" aria-label="Close Overview">
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
          <line x1="3.5" y1="3.5" x2="12.5" y2="12.5"></line>
          <line x1="12.5" y1="3.5" x2="3.5" y2="12.5"></line>
        </svg>
      </button>
      <div class="mozaika-birdseye-shell" role="dialog" aria-modal="true" aria-label="Bird's-Eye Workspace Overview">
        <div class="mozaika-birdseye-scroll" id="mozaika-birdseye-scroll"></div>
      </div>
      <div class="mozaika-birdseye-bottom-dock">
        <div class="mozaika-birdseye-search-wrap">
          <svg class="mozaika-birdseye-search-icon" viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.5"/><line x1="10.4" y1="10.4" x2="14" y2="14"/></svg>
          <input id="mozaika-birdseye-search" class="mozaika-birdseye-search" type="text" placeholder="Search open pages…" autocomplete="off" />
        </div>
        <button class="mozaika-birdseye-newtab-btn" id="mozaika-birdseye-newtab" title="New Page" aria-label="New Page">
          <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
            <line x1="8" y1="3" x2="8" y2="13"></line>
            <line x1="3" y1="8" x2="13" y2="8"></line>
          </svg>
        </button>
      </div>
      `
    );

    host.appendChild(overlay);

    overlay.addEventListener("mousedown", (e) => {
      if (
        e.target === overlay ||
        e.target.classList.contains("mozaika-birdseye-backdrop") ||
        e.target.classList.contains("mozaika-birdseye-shell") ||
        e.target.classList.contains("mozaika-birdseye-scroll") ||
        e.target.classList.contains("mozaika-birdseye-container") ||
        e.target.classList.contains("mozaika-birdseye-grid")
      ) {
        this.closeOverview();
      }
    });

    this.doc.getElementById("mozaika-birdseye-close")?.addEventListener("click", () => {
      this.closeOverview();
    });

    this.doc.getElementById("mozaika-birdseye-newtab")?.addEventListener("click", () => {
      this.closeOverview();
      if (typeof this.win.gBrowser?.addTrustedTab === "function") {
        const t = this.win.gBrowser.addTrustedTab("about:newtab");
        this.win.gBrowser.selectedTab = t;
      } else if (typeof this.win.gBrowser?.addTab === "function") {
        const t = this.win.gBrowser.addTab("about:newtab");
        this.win.gBrowser.selectedTab = t;
      }
    });

    const searchInput = this.doc.getElementById("mozaika-birdseye-search");
    searchInput?.addEventListener("input", () => {
      this._filterQuery = searchInput.value || "";
      this._selectedIndex = 0;
      this.renderContainers();
    });

    return overlay;
  }

  getSplitGroupForTab(tab) {
    if (!tab) return null;
    const session = this.spatial.getSessionForTab(tab);
    if (session && session.tabs && session.tabs.length >= 2) {
      const validTabs = session.tabs.filter((t) => !t.closing && !t.hidden);
      if (validTabs.length >= 2) {
        return {
          key: session,
          session,
          topology:
            session.topology ||
            (validTabs.length === 2 ? "2-cols" : validTabs.length === 3 ? "3-grid-bottom" : "2x2"),
          tabs: validTabs,
        };
      }
    }
    const wrapper =
      tab.splitview ||
      (tab.parentElement?.localName === "tab-split-view-wrapper" ? tab.parentElement : null);
    if (wrapper) {
      const rawTabs = Array.from(wrapper.tabs || wrapper.querySelectorAll?.("tab") || []).filter(
        (t) => !t.closing && !t.hidden
      );
      if (rawTabs.length >= 2) {
        return {
          key: wrapper,
          session: this.spatial.getSessionForTab(rawTabs[0]),
          topology:
            rawTabs.length === 2 ? "2-cols" : rawTabs.length === 3 ? "3-grid-bottom" : "2x2",
          tabs: rawTabs,
        };
      }
    }
    return null;
  }

  buildOverviewItems(query = this._filterQuery) {
    const q = String(query || "").trim().toLowerCase();
    const allTabs = this.spatial.getOperableTabs();

    const matches = (tab) => {
      if (!q) return true;
      const title = this.getTabTitle(tab).toLowerCase();
      const url = this.getTabUrl(tab).toLowerCase();
      return title.includes(q) || url.includes(q);
    };

    const items = [];
    const seenTabs = new Set();
    const seenSplitKeys = new Set();

    for (const tab of allTabs) {
      if (seenTabs.has(tab)) continue;

      const splitGroup = this.getSplitGroupForTab(tab);
      if (splitGroup && !seenSplitKeys.has(splitGroup.key)) {
        seenSplitKeys.add(splitGroup.key);
        for (const st of splitGroup.tabs) {
          seenTabs.add(st);
        }
        const matchingSplitTabs = splitGroup.tabs.filter(matches);
        if (matchingSplitTabs.length > 0) {
          items.push({
            type: "split",
            session: splitGroup.session,
            splitKey: splitGroup.key,
            topology: splitGroup.topology,
            allSplitTabs: splitGroup.tabs,
            tabs: q ? matchingSplitTabs : splitGroup.tabs,
          });
        }
        continue;
      }

      seenTabs.add(tab);
      if (matches(tab)) {
        items.push({
          type: "tab",
          tab,
        });
      }
    }

    return items;
  }

  buildContainerGroups(query = this._filterQuery) {
    const q = String(query || "").trim().toLowerCase();
    const allTabs = this.spatial.getOperableTabs();
    const activeSession = this.spatial.getActiveSession();
    const splitTabsSet = new Set(activeSession?.tabs || []);

    const matches = (tab) => {
      if (!q) return true;
      const title = this.getTabTitle(tab).toLowerCase();
      const url = this.getTabUrl(tab).toLowerCase();
      return title.includes(q) || url.includes(q);
    };

    const groups = [];

    if (activeSession && activeSession.tabs.length >= 2) {
      const splitMatching = activeSession.tabs.filter((t) => !t.closing && matches(t));
      if (splitMatching.length > 0) {
        groups.push({
          id: "split-view",
          title: "Active Split View",
          badge: `${splitMatching.length} Split`,
          isSplitContainer: true,
          tabs: splitMatching,
        });
      }
    }

    const pinnedTabs = allTabs.filter((t) => t.pinned && !splitTabsSet.has(t) && matches(t));
    if (pinnedTabs.length > 0) {
      groups.push({
        id: "pinned",
        title: "Pinned Essentials",
        badge: `${pinnedTabs.length}`,
        tabs: pinnedTabs,
      });
    }

    const byContainer = new Map();
    for (const tab of allTabs) {
      if (
        tab.pinned ||
        tab.hasAttribute?.("mozaika-home-tab") ||
        splitTabsSet.has(tab) ||
        !matches(tab)
      ) {
        continue;
      }
      const cName = this.getContainerName(tab);
      if (!byContainer.has(cName)) {
        byContainer.set(cName, []);
      }
      byContainer.get(cName).push(tab);
    }

    for (const [cName, cTabs] of byContainer.entries()) {
      if (cTabs.length > 0) {
        groups.push({
          id: `container-${cName.toLowerCase().replace(/\s+/g, "-")}`,
          title: cName,
          badge: `${cTabs.length} ${cTabs.length === 1 ? "Tab" : "Tabs"}`,
          tabs: cTabs,
        });
      }
    }

    return groups;
  }

  buildFullSizeTabCard(tab, selectedTab, toCapture, { inSplit = false } = {}) {
    const cardIdx = this._flatCards.length;
    const isCurrent = tab === selectedTab;
    const url = this.getTabUrl(tab);
    const title = this.getTabTitle(tab);
    const host = this.getTabHostname(url);
    const cached = this._thumbCache.get(tab);
    const cachedUrl = cached && cached.url === url ? cached.dataUrl : "";
    const favicon = tab.getAttribute?.("image") || tab.image || "";

    const card = this.spatial.createHTML("div");
    card.className = "mozaika-birdseye-card";
    if (isCurrent) card.classList.add("active-tab");
    if (inSplit) card.classList.add("in-split-tab");
    if (cardIdx === this._selectedIndex) card.classList.add("selected");
    card.setAttribute("data-card-index", String(cardIdx));

    this.spatial.setHTML(
      card,
      `
      <div class="mozaika-birdseye-card-top">
        <div class="mozaika-birdseye-card-meta">
          ${
            favicon
              ? `<img class="mozaika-birdseye-favicon" src="${this.spatial.escapeHTML(favicon)}" alt="" />`
              : `<span class="mozaika-birdseye-favicon-fallback"></span>`
          }
          <span class="mozaika-birdseye-card-title">${this.spatial.escapeHTML(title)}</span>
        </div>
        <div class="mozaika-birdseye-card-actions">
          ${
            !inSplit
              ? `<button class="mozaika-birdseye-card-btn mozaika-birdseye-card-split" title="Split with Active Tab">
                   <svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" rx="2"/><line x1="8" y1="2.5" x2="8" y2="13.5"/></svg>
                 </button>`
              : ""
          }
          <button class="mozaika-birdseye-card-btn mozaika-birdseye-card-close" title="Close Tab">✕</button>
        </div>
      </div>
      <div class="mozaika-birdseye-preview ${cachedUrl ? "has-thumb" : ""}">
        <img class="mozaika-birdseye-thumb" ${cachedUrl ? `src="${this.spatial.escapeHTML(cachedUrl)}"` : ""} alt="" loading="lazy" />
        <div class="mozaika-birdseye-preview-placeholder">
          <span class="mozaika-birdseye-host-watermark">${this.spatial.escapeHTML(host)}</span>
        </div>
        <span class="mozaika-birdseye-host-pill">${this.spatial.escapeHTML(host)}</span>
      </div>
      `
    );

    card.addEventListener("mouseenter", () => {
      this._selectedIndex = cardIdx;
      this.updateSelectionHighlight();
    });

    card.addEventListener("click", (e) => {
      if (e.target?.closest?.(".mozaika-birdseye-card-btn")) return;
      this.activateTabFromOverview(tab);
    });

    card.addEventListener("auxclick", (e) => {
      if (e.button === 1) {
        e.preventDefault();
        e.stopPropagation();
        this.closeTabFromOverview(tab);
      }
    });

    card.querySelector(".mozaika-birdseye-card-split")?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.closeOverview();
      if (tab !== this.win.gBrowser?.selectedTab) {
        this.spatial.splitWithTab(tab, "right");
      } else {
        this.spatial.addTabToSplitOrCreate();
      }
    });

    card.querySelector(".mozaika-birdseye-card-close")?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.closeTabFromOverview(tab);
    });

    const imgEl = card.querySelector(".mozaika-birdseye-thumb");
    const previewEl = card.querySelector(".mozaika-birdseye-preview");
    if (!cachedUrl) {
      toCapture.push({ tab, imgEl, previewEl });
    }

    this._flatCards.push({ card, tab, isSplit: inSplit });
    return card;
  }

  renderContainers() {
    const scrollEl = this.doc.getElementById("mozaika-birdseye-scroll");
    const countEl = this.doc.getElementById("mozaika-birdseye-total-count");
    if (!scrollEl) return;

    const allTabs = this.spatial.getOperableTabs();
    if (countEl) {
      countEl.textContent = `${allTabs.length} ${allTabs.length === 1 ? "Page" : "Pages"}`;
    }

    const items = this.buildOverviewItems(this._filterQuery);
    this.spatial.setHTML(scrollEl, "");
    this._flatCards = [];
    const toCapture = [];

    const selectedTab = this.win.gBrowser?.selectedTab;

    const section = this.spatial.createHTML("section");
    section.className = "mozaika-birdseye-container";
    section.setAttribute("data-container-id", "unified-workspace");

    const grid = this.spatial.createHTML("div");
    grid.className = "mozaika-birdseye-grid";

    for (const item of items) {
      if (item.type === "split") {
        const splitTabs = item.tabs;
        const splitBox = this.spatial.createHTML("div");
        splitBox.className = "mozaika-birdseye-split-group-box";
        splitBox.setAttribute("data-split-count", String(splitTabs.length));

        const unsplitBtn = this.spatial.createHTML("button");
        unsplitBtn.className = "mozaika-birdseye-split-group-unsplit";
        unsplitBtn.title = "Exit Split View (Alt+U)";
        unsplitBtn.textContent = "Unsplit";
        unsplitBtn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (this.spatial.getActiveSession() && item.allSplitTabs.includes(selectedTab)) {
            this.spatial.unsplitCurrentSession();
          } else {
            const prevTab = this.win.gBrowser?.selectedTab;
            if (this.win.gBrowser && item.allSplitTabs[0]) {
              this.win.gBrowser.selectedTab = item.allSplitTabs[0];
              this.spatial.unsplitCurrentSession();
              if (prevTab && !prevTab.closing) {
                this.win.gBrowser.selectedTab = prevTab;
              }
            }
          }
          this.renderContainers();
        });
        splitBox.appendChild(unsplitBtn);

        for (const splitTab of splitTabs) {
          const fullCard = this.buildFullSizeTabCard(splitTab, selectedTab, toCapture, {
            inSplit: true,
          });
          splitBox.appendChild(fullCard);
        }

        grid.appendChild(splitBox);
        continue;
      }

      const fullCard = this.buildFullSizeTabCard(item.tab, selectedTab, toCapture, {
        inSplit: false,
      });
      grid.appendChild(fullCard);
    }

    section.appendChild(grid);
    scrollEl.appendChild(section);

    if (toCapture.length > 0) {
      this.scheduleThumbnailCaptures(toCapture);
    }
  }

  updateSelectionHighlight() {
    this._flatCards.forEach((entry, idx) => {
      const active = idx === this._selectedIndex;
      entry.card.classList.toggle("selected", active);
      if (active) {
        entry.card.scrollIntoView?.({ block: "nearest" });
      }
    });
  }

  activateTabFromOverview(tab) {
    this.closeOverview();
    if (!tab || !this.win.gBrowser) return;
    const session = this.spatial.getActiveSession();
    if (session && session.tabs.includes(tab)) {
      this.spatial.focusTabInSession(session, tab, { animate: true });
    } else {
      this.win.gBrowser.selectedTab = tab;
    }
  }

  closeTabFromOverview(tab) {
    if (!tab || !this.win.gBrowser) return;
    const session = this.spatial.getActiveSession();
    if (session && session.tabs.includes(tab)) {
      this.spatial.closeSplitTab(tab);
    } else {
      this.win.gBrowser.removeTab?.(tab);
    }
    if (this._selectedIndex >= this._flatCards.length - 1) {
      this._selectedIndex = Math.max(0, this._flatCards.length - 2);
    }
    this.renderContainers();
  }

  handleKeyDown(event) {
    if (!this._isOpen || this._flatCards.length === 0) return false;
    const len = this._flatCards.length;

    if (event.key === "ArrowRight") {
      this._selectedIndex = (this._selectedIndex + 1) % len;
      this.updateSelectionHighlight();
      return true;
    }
    if (event.key === "ArrowLeft") {
      this._selectedIndex = (this._selectedIndex - 1 + len) % len;
      this.updateSelectionHighlight();
      return true;
    }
    if (event.key === "ArrowDown") {
      this._selectedIndex = Math.min(len - 1, this._selectedIndex + 3);
      this.updateSelectionHighlight();
      return true;
    }
    if (event.key === "ArrowUp") {
      this._selectedIndex = Math.max(0, this._selectedIndex - 3);
      this.updateSelectionHighlight();
      return true;
    }
    if (event.key === "Enter") {
      const chosen = this._flatCards[this._selectedIndex];
      if (chosen?.tab) {
        this.activateTabFromOverview(chosen.tab);
        return true;
      }
    }
    return false;
  }

  openOverview() {
    const overlay = this.ensureOverviewDOM();
    if (!overlay) return;

    const activeTab = this.win.gBrowser?.selectedTab;
    if (activeTab) {
      this.captureTabThumbnail(activeTab);
    }

    this._isOpen = true;
    this._filterQuery = "";
    const searchInput = this.doc.getElementById("mozaika-birdseye-search");
    if (searchInput) searchInput.value = "";

    const allTabs = this.spatial.getOperableTabs();
    const curIdx = activeTab ? allTabs.indexOf(activeTab) : 0;
    this._selectedIndex = Math.max(0, curIdx);

    this.renderContainers();
    overlay.classList.add("open");
    overlay.setAttribute("data-open", "true");
    this.doc.getElementById("mozaika-toolbar-overview-btn")?.setAttribute("data-active", "true");
    searchInput?.focus?.();
  }

  closeOverview() {
    if (this._captureTimer) {
      this.win.clearTimeout(this._captureTimer);
      this._captureTimer = null;
    }
    const overlay = this.doc.getElementById("mozaika-birdseye-overlay");
    if (overlay) {
      overlay.classList.remove("open");
      overlay.setAttribute("data-open", "false");
    }
    this.doc.getElementById("mozaika-toolbar-overview-btn")?.setAttribute("data-active", "false");
    this._isOpen = false;
  }

  toggleOverview() {
    if (this._isOpen) this.closeOverview();
    else this.openOverview();
  }
}
