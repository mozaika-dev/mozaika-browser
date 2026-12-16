/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * MozaikaBirdsEyeManager.sys.mjs
 *
 * Mozaika Space Overview (Alt+W) — Full-Screen Win+Tab Task View Canvas.
 * - Edge-to-edge full-screen translucent Material You canvas with minimal top bar (Search, Sleeping, +, Close).
 * - Windows 11 Win+Tab style bottom Virtual Desktops strip showing miniature live-preview Space cards.
 * - Clean, simplified chrome with zero tab count clutter.
 * - Hides inactive/unloaded Essential tabs completely; displays loaded Essentials + loaded normal tabs in
 *   tinted Bento Group/Folder trays and unified side-by-side Split View cards.
 * - Sleeping tabs belonging to active <tab-group>s live inside their group's container behind a per-group toggle;
 *   standalone & folder sleeping tabs live in the collapsible Sleeping drawer (auto-revealed on search).
 * - Supports one-click Sleep/Unload, one-click Split, and drag-card-onto-card Split View.
 */

const SEARCH_SVG =
  '<svg class="mozaika-birdseye-search-icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><line x1="10.4" y1="10.4" x2="14" y2="14"/></svg>';

const CLOSE_SVG =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" aria-hidden="true"><line x1="3.5" y1="3.5" x2="12.5" y2="12.5"/><line x1="12.5" y1="3.5" x2="3.5" y2="12.5"/></svg>';

const PLUS_SVG =
  '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><line x1="8" y1="3" x2="8" y2="13"/><line x1="3" y1="8" x2="13" y2="8"/></svg>';

const MOON_SVG =
  '<svg class="mozaika-birdseye-moon-icon" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.2 9.9A5.4 5.4 0 0 1 6.1 2.8a5.6 5.6 0 1 0 7.1 7.1Z"/></svg>';

const CHEVRON_SVG =
  '<svg class="mozaika-birdseye-chevron" viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.25 6 7.75l3.5-3.5"/></svg>';

const SPLIT_SVG =
  '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="2.2"/><line x1="8" y1="2.5" x2="8" y2="13.5"/></svg>';

const REORDER_SVG =
  '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 5.5h9.5l-2.2-2.2M13.5 10.5H4l2.2 2.2"/></svg>';

const GROUP_ICON_SVG =
  '<svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true"><rect x="1.5" y="2" width="13" height="3.4" rx="1.5"/><rect x="1.5" y="6.8" width="5.6" height="7.2" rx="1.6"/><rect x="8.6" y="6.8" width="5.9" height="7.2" rx="1.6"/></svg>';

const FOLDER_ICON_SVG =
  '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4.5a1.5 1.5 0 0 1 1.5-1.5h3l1.4 1.6h4.6A1.5 1.5 0 0 1 14 6.1v5.4a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5V4.5Z"/></svg>';

export class MozaikaBirdsEyeManager {
  constructor(spatialManager) {
    this.spatial = spatialManager;
    this.win = spatialManager.win;
    this.doc = spatialManager.doc;

    this._isOpen = false;
    this._selectedIndex = 0;
    this._flatCards = [];
    this._filterQuery = "";
    this._previewWorkspaceId = null;
    this._sleepingExpanded = false;
    this._expandedGroupSleeping = new Set();
    this._dragSourceTab = null;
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

  get previewWorkspaceId() {
    return this._previewWorkspaceId || this.spatial?.getActiveWorkspaceId?.() || "ws-default";
  }

  get sleepingExpanded() {
    return this._sleepingExpanded;
  }

  destroy() {
    if (this._captureTimer) {
      this.win.clearTimeout?.(this._captureTimer);
      this._captureTimer = null;
    }
    this.doc.getElementById?.("mozaika-birdseye-overlay")?.remove?.();
    this._isOpen = false;
    this._dragSourceTab = null;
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

  getTabFavicon(tab) {
    return (
      tab?.image ||
      tab?.getAttribute?.("image") ||
      "chrome://global/skin/icons/defaultFavicon.svg"
    );
  }

  isEssentialTab(tab) {
    if (!tab) return false;
    return Boolean(
      tab.pinned ||
        tab.getAttribute?.("pinned") === "true" ||
        tab.getAttribute?.("mozaika-essential") === "true" ||
        tab.hasAttribute?.("mozaika-essential-id")
    );
  }

  isTabSleeping(tab) {
    if (!tab) return true;
    if (typeof this.spatial?.isTabUnloaded === "function") {
      return Boolean(this.spatial.isTabUnloaded(tab));
    }
    return Boolean(
      tab.linkedPanel === null ||
        tab.linkedPanel === "" ||
        tab.hasAttribute?.("pending") ||
        tab.hasAttribute?.("discarded")
    );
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

    if (!this.spatial?.isLazyTab?.(tab) && !this.isTabSleeping(tab)) {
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
      this.win.clearTimeout?.(this._captureTimer);
      this._captureTimer = null;
    }
    this._captureQueue = [...tabsAndImgElements];

    const processNextBatch = async () => {
      if (!this._isOpen || this._captureQueue.length === 0) return;
      const batch = this._captureQueue.splice(0, 3);
      for (const { tab, imgEl, previewEl } of batch) {
        if (!this._isOpen) return;
        if (previewEl?.getAttribute?.("data-ready") === "true") continue;
        const dataUrl = await this.captureTabThumbnail(tab);
        if (dataUrl && imgEl && previewEl) {
          imgEl.src = dataUrl;
          previewEl.classList.add("has-thumb");
          previewEl.setAttribute?.("data-ready", "true");
        }
      }
      if (this._isOpen && this._captureQueue.length > 0) {
        this._captureTimer = this.win.setTimeout?.(processNextBatch, 20);
      }
    };

    this._captureTimer = this.win.setTimeout?.(processNextBatch, 16);
  }

  ensureOverviewDOM() {
    let overlay = this.doc.getElementById("mozaika-birdseye-overlay");
    if (overlay) return overlay;

    const host = this.doc.getElementById("main-window") || this.doc.documentElement;
    overlay = this.spatial.createHTML("div");
    overlay.id = "mozaika-birdseye-overlay";
    overlay.setAttribute("data-open", "false");

    this.spatial.setHTML(
      overlay,
      `
      <div class="mozaika-birdseye-backdrop"></div>
      <div class="mozaika-birdseye-shell" role="dialog" aria-modal="true" aria-label="Mozaika Space Overview">
        <div class="mozaika-birdseye-topbar">
          <div class="mozaika-birdseye-topbar-spacer"></div>
          <div class="mozaika-birdseye-search-wrap">
            ${SEARCH_SVG}
            <input id="mozaika-birdseye-search" class="mozaika-birdseye-search" type="text" placeholder="Search tabs…" autocomplete="off" />
            <kbd class="mozaika-birdseye-search-kbd">Esc</kbd>
          </div>
          <div class="mozaika-birdseye-topbar-actions">
            <button type="button" class="mozaika-birdseye-sleeping-toggle" id="mozaika-birdseye-sleeping-toggle" aria-expanded="false" hidden>
              ${MOON_SVG}
              <span class="mozaika-birdseye-sleeping-toggle-label">Sleeping</span>
              ${CHEVRON_SVG}
            </button>
            <button type="button" class="mozaika-birdseye-newtab-btn" id="mozaika-birdseye-newtab" title="New Page" aria-label="New Page">
              ${PLUS_SVG}
            </button>
            <button type="button" class="mozaika-birdseye-close-btn" id="mozaika-birdseye-close" title="Close Overview (Esc)" aria-label="Close Overview">
              ${CLOSE_SVG}
            </button>
          </div>
        </div>
        <div class="mozaika-birdseye-scroll" id="mozaika-birdseye-scroll"></div>
        <div class="mozaika-birdseye-desktops-bar" id="mozaika-birdseye-desktops-bar">
          <div class="mozaika-birdseye-spaces" id="mozaika-birdseye-spaces" role="tablist" aria-label="Spaces"></div>
        </div>
      </div>
      `
    );

    host.appendChild(overlay);

    overlay.addEventListener("mousedown", (e) => {
      if (
        e.target === overlay ||
        e.target.classList?.contains?.("mozaika-birdseye-backdrop") ||
        e.target.classList?.contains?.("mozaika-birdseye-scroll") ||
        e.target.classList?.contains?.("mozaika-birdseye-container") ||
        e.target.classList?.contains?.("mozaika-birdseye-grid")
      ) {
        this.closeOverview();
      }
    });

    this.doc.getElementById("mozaika-birdseye-close")?.addEventListener("click", () => {
      this.closeOverview();
    });

    this.doc.getElementById("mozaika-birdseye-sleeping-toggle")?.addEventListener("click", () => {
      this._sleepingExpanded = !this._sleepingExpanded;
      this.renderContainers();
      if (this._sleepingExpanded) {
        const sleepSec = this.doc.getElementById("mozaika-birdseye-sleeping-section");
        sleepSec?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
      }
    });

    this.doc.getElementById("mozaika-birdseye-newtab")?.addEventListener("click", () => {
      const targetWs = this.previewWorkspaceId;
      const activeWs = this.spatial?.getActiveWorkspaceId?.();
      this.closeOverview();
      if (this.spatial?.isWorkspacesEnabled?.() && targetWs && activeWs && targetWs !== activeWs) {
        if (typeof this.spatial.switchWorkspaceAnimated === "function") {
          this.spatial.switchWorkspaceAnimated(targetWs, { silent: true });
        } else {
          this.spatial.switchWorkspace?.(targetWs, { silent: true });
        }
      }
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
    const session = this.spatial.getSessionForTab?.(tab);
    if (session && session.tabs && session.tabs.length >= 2) {
      const validTabs = session.tabs.filter((t) => t && !t.closing && !t.hidden);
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
        (t) => t && !t.closing && !t.hidden
      );
      if (rawTabs.length >= 2) {
        return {
          key: wrapper,
          session: this.spatial.getSessionForTab?.(rawTabs[0]),
          topology:
            rawTabs.length === 2 ? "2-cols" : rawTabs.length === 3 ? "3-grid-bottom" : "2x2",
          tabs: rawTabs,
        };
      }
    }
    return null;
  }

  getTabGroupOrFolderMeta(tab) {
    if (!tab) return null;
    const folder = this.spatial?.getTabFolder?.(tab) || null;
    if (folder) {
      return {
        key: `folder:${folder.id}`,
        kind: "folder",
        id: folder.id,
        title: folder.name || "Folder",
        color: folder.color || "blue",
      };
    }
    const grp =
      tab.group ||
      (tab.parentElement?.localName === "tab-group"
        ? tab.parentElement
        : tab.parentElement?.parentElement?.localName === "tab-group"
          ? tab.parentElement.parentElement
          : null);
    if (grp) {
      const gid = grp.id || grp.getAttribute?.("id") || grp.label || "group";
      return {
        key: `group:${gid}`,
        kind: "tab-group",
        id: gid,
        groupEl: grp,
        title: grp.label || grp.getAttribute?.("label") || "Tab Group",
        color: grp.color || grp.getAttribute?.("color") || "blue",
      };
    }
    return null;
  }

  /**
   * Partitions tabs for `wsId` into:
   * - `activeTabs`: loaded normal tabs in `wsId` + loaded/active Essentials (never inactive/unloaded Essentials)
   * - `sleepingTabs`: unloaded/sleeping normal tabs (including unloaded folder tabs) in `wsId`
   */
  getSpaceTabsPartition(wsId = this.previewWorkspaceId) {
    const gBrowser = this.win.gBrowser;
    if (!gBrowser?.tabs) {
      return { activeTabs: [], sleepingTabs: [] };
    }
    const workspacesEnabled = Boolean(this.spatial?.isWorkspacesEnabled?.());
    const activeWsId = this.spatial?.getActiveWorkspaceId?.() || "ws-default";
    const targetWsId = wsId || activeWsId;
    const viewingActiveWs = !workspacesEnabled || targetWsId === activeWsId;
    const selectedTab = gBrowser.selectedTab || null;

    const activeTabs = [];
    const sleepingTabs = [];
    const seen = new Set();

    for (const rawTab of Array.from(gBrowser.tabs)) {
      if (!rawTab || rawTab.closing || rawTab.hidden) continue;
      if (rawTab.hasAttribute?.("zen-empty-tab")) continue;
      if (rawTab.getAttribute?.("mozaika-split-mirror") === "true" || rawTab._mozaikaPinnedTab) {
        continue;
      }
      if (this.spatial?.isHomeTab?.(rawTab)) continue;
      if (seen.has(rawTab)) continue;
      seen.add(rawTab);

      const isEssential = this.isEssentialTab(rawTab);
      const isSelected = Boolean(rawTab === selectedTab || rawTab.selected);
      const isSleeping = !isSelected && this.isTabSleeping(rawTab);

      if (isEssential) {
        // Hide inactive / unloaded Essentials completely; only show loaded Essentials in active view
        if (isSleeping) continue;
        if (!viewingActiveWs && !this.spatial?.getSessionForTab?.(rawTab)) continue;
        activeTabs.push(rawTab);
        continue;
      }

      if (workspacesEnabled) {
        const belongsToSpace =
          typeof this.spatial?.isTabVisibleInActiveWorkspace === "function"
            ? this.spatial.isTabVisibleInActiveWorkspace(rawTab, targetWsId)
            : true;
        if (!belongsToSpace) continue;
      }

      if (isSleeping) {
        sleepingTabs.push(rawTab);
      } else {
        activeTabs.push(rawTab);
      }
    }

    return { activeTabs, sleepingTabs };
  }

  _matchesQuery(tab, q, meta = null) {
    if (!q) return true;
    const title = this.getTabTitle(tab).toLowerCase();
    const url = this.getTabUrl(tab).toLowerCase();
    if (title.includes(q) || url.includes(q)) return true;
    if (meta?.title && meta.title.toLowerCase().includes(q)) return true;
    return false;
  }

  buildOverviewItems(query = this._filterQuery, wsId = this.previewWorkspaceId) {
    const q = String(query || "").trim().toLowerCase();
    const { activeTabs } = this.getSpaceTabsPartition(wsId);

    const items = [];
    const seenTabs = new Set();
    const seenSplitKeys = new Set();

    for (const tab of activeTabs) {
      if (seenTabs.has(tab)) continue;

      const splitGroup = this.getSplitGroupForTab(tab);
      if (splitGroup && !seenSplitKeys.has(splitGroup.key)) {
        seenSplitKeys.add(splitGroup.key);
        const splitMembers = splitGroup.tabs.map((st) => st._mozaikaPinnedTab || st).filter(Boolean);
        for (const st of splitGroup.tabs) seenTabs.add(st);
        for (const st of splitMembers) seenTabs.add(st);

        const groupMeta = this.getTabGroupOrFolderMeta(splitMembers[0]);
        const matchingSplitTabs = splitMembers.filter((st) => this._matchesQuery(st, q, groupMeta));
        if (matchingSplitTabs.length > 0) {
          items.push({
            type: "split",
            session: splitGroup.session,
            splitKey: splitGroup.key,
            topology: splitGroup.topology,
            allSplitTabs: splitMembers,
            tabs: q ? matchingSplitTabs : splitMembers,
            groupMeta,
          });
        }
        continue;
      }

      seenTabs.add(tab);
      const groupMeta = this.getTabGroupOrFolderMeta(tab);
      if (this._matchesQuery(tab, q, groupMeta)) {
        items.push({
          type: "tab",
          tab,
          isEssential: this.isEssentialTab(tab),
          groupMeta,
        });
      }
    }

    return items;
  }

  /**
   * Builds the full structured Bento model for `wsId`:
   * - `canvasEntries`: ordered mix of standalone items (`tab` / `split`) and tinted Bento Group/Folder trays.
   *   Active <tab-group> trays also own their sleeping member tabs (`tray.allSleepingTabs` / `tray.sleepingTabs`)
   *   so they stay inside the same container behind a toggle (tab groups only; folders keep sleeping tabs separate).
   * - `sleepingTabs`: filtered standalone/folder sleeping tabs (excluding those owned by an active <tab-group>).
   * - `totalActiveCount`, `totalSleepingCount` (standalone sleeping count).
   */
  buildSpaceOverviewModel(query = this._filterQuery, wsId = this.previewWorkspaceId) {
    const q = String(query || "").trim().toLowerCase();
    const { activeTabs, sleepingTabs } = this.getSpaceTabsPartition(wsId);
    const activeItems = this.buildOverviewItems(q, wsId);

    // Track which <tab-group> keys actually have active tabs in this Space (independent of search query)
    const activeTabGroupMetaByKey = new Map();
    for (const aTab of activeTabs) {
      const meta = this.getTabGroupOrFolderMeta(aTab);
      if (meta && meta.kind === "tab-group" && !activeTabGroupMetaByKey.has(meta.key)) {
        activeTabGroupMetaByKey.set(meta.key, meta);
      }
    }

    const canvasEntries = [];
    const trayMap = new Map();

    const ensureTray = (meta) => {
      let tray = trayMap.get(meta.key);
      if (!tray) {
        tray = {
          type: "tray",
          key: meta.key,
          id: meta.id,
          kind: meta.kind,
          title: meta.title,
          color: meta.color,
          items: [],
          allSleepingTabs: [],
          sleepingTabs: [],
        };
        trayMap.set(meta.key, tray);
        canvasEntries.push(tray);
      }
      return tray;
    };

    for (const item of activeItems) {
      if (item.groupMeta) {
        ensureTray(item.groupMeta).items.push(item);
      } else {
        canvasEntries.push(item);
      }
    }

    const standaloneSleepingAll = [];
    const standaloneSleepingFiltered = [];

    for (const sTab of sleepingTabs) {
      const meta = this.getTabGroupOrFolderMeta(sTab);
      const matches = this._matchesQuery(sTab, q, meta);

      // Tab-group sleeping tabs live inside their active <tab-group>'s container behind a per-group toggle.
      // Folders and standalone tabs remain in the standalone Sleeping section.
      if (meta && meta.kind === "tab-group" && activeTabGroupMetaByKey.has(meta.key)) {
        let tray = trayMap.get(meta.key);
        if (!tray && q && matches) {
          tray = ensureTray(activeTabGroupMetaByKey.get(meta.key));
        }
        if (tray) {
          tray.allSleepingTabs.push(sTab);
          if (matches) {
            tray.sleepingTabs.push(sTab);
          }
        }
        continue;
      }

      standaloneSleepingAll.push(sTab);
      if (matches) {
        standaloneSleepingFiltered.push(sTab);
      }
    }

    return {
      query: q,
      wsId: wsId || this.previewWorkspaceId,
      canvasEntries,
      sleepingTabs: standaloneSleepingFiltered,
      totalActiveCount: activeTabs.length,
      totalSleepingCount: standaloneSleepingAll.length,
    };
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

    const pinnedTabs = allTabs.filter(
      (t) => t.pinned && !this.isTabSleeping(t) && !splitTabsSet.has(t) && matches(t)
    );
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

  renderSpaceSwitcherHeader() {
    const host = this.doc.getElementById("mozaika-birdseye-spaces");
    if (!host) return;
    const workspacesEnabled = Boolean(this.spatial?.isWorkspacesEnabled?.());
    const workspaces = workspacesEnabled
      ? this.spatial?.getWorkspaces?.() || []
      : [{ id: "ws-default", name: "Workspace", icon: "globe", color: "theme" }];
    const activeWsId = this.spatial?.getActiveWorkspaceId?.() || workspaces[0]?.id || "ws-default";
    const previewWsId = this.previewWorkspaceId;

    this.spatial.setHTML(host, "");
    for (const ws of workspaces) {
      const isViewing = ws.id === previewWsId;
      const isCurrentSpace = ws.id === activeWsId;
      const { activeTabs } = this.getSpaceTabsPartition(ws.id);
      const previewTabs = activeTabs.slice(0, 3);
      const iconId = this.spatial?.resolveWorkspaceIconId?.(ws.icon) || "globe";
      const colorId = this.spatial?.resolveWorkspaceColorId?.(ws.color) || "theme";
      const iconColor =
        this.spatial?.getWorkspaceIconColorCSS?.(colorId, { isActive: isViewing }) ||
        "currentColor";
      const backdrop = this.spatial?.getWorkspaceBackdropPresentation?.(ws) || {
        hasWallpaper: false,
        hasImageWallpaper: false,
        wallpaperUrl: "",
        solidColor: "",
        accentColor: iconColor,
      };
      const wallpaperKind = backdrop.hasImageWallpaper
        ? "image"
        : backdrop.solidColor
          ? "solid"
          : "color";
      const iconSvg =
        this.spatial?.renderWorkspaceIconSVG?.(iconId) ||
        '<svg class="mozaika-ws-svg" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="8" r="5.5"/></svg>';

      const tile = this.spatial.createHTML("button");
      tile.type = "button";
      tile.className = `mozaika-birdseye-space-desktop mozaika-birdseye-space-pill${isViewing ? " active" : ""}${isCurrentSpace ? " current-space" : ""}`;
      tile.setAttribute("role", "tab");
      tile.setAttribute("aria-selected", isViewing ? "true" : "false");
      tile.setAttribute("data-ws-id", ws.id);
      tile.setAttribute("data-ws-color", colorId);
      tile.setAttribute("data-has-wallpaper", backdrop.hasWallpaper ? "true" : "false");
      tile.setAttribute("data-wallpaper-kind", wallpaperKind);
      tile.style?.setProperty?.("--ws-icon-color", iconColor);
      tile.style?.setProperty?.("--ws-preview-color", backdrop.accentColor || iconColor);

      const miniWindowsHtml =
        previewTabs.length > 0
          ? `<div class="mozaika-birdseye-space-mini-grid" data-mini-count="${previewTabs.length}">
              ${previewTabs
                .map(
                  (_, idx) =>
                    `<div class="mozaika-birdseye-space-mini-win" data-mini-idx="${idx}"><canvas class="mozaika-birdseye-space-mini-canvas"></canvas></div>`
                )
                .join("")}
            </div>`
          : `<div class="mozaika-birdseye-space-thumb-empty">${iconSvg}</div>`;

      this.spatial.setHTML(
        tile,
        `
        <div class="mozaika-birdseye-space-label">
          <span class="mozaika-birdseye-space-icon">${iconSvg}</span>
          <span class="mozaika-birdseye-space-name">${this.spatial.escapeHTML(ws.name || "Space")}</span>
        </div>
        <div class="mozaika-birdseye-space-thumb" data-has-wallpaper="${backdrop.hasWallpaper ? "true" : "false"}" data-wallpaper-kind="${wallpaperKind}">
          <div class="mozaika-birdseye-space-thumb-scrim" aria-hidden="true"></div>
          ${miniWindowsHtml}
        </div>
        `
      );

      const thumbEl = tile.querySelector?.(".mozaika-birdseye-space-thumb");
      if (thumbEl?.style) {
        if (backdrop.hasImageWallpaper && backdrop.wallpaperUrl) {
          const safeUrl = String(backdrop.wallpaperUrl).replace(/["\\]/g, "\\$&");
          thumbEl.style.setProperty("--ws-thumb-wallpaper", `url("${safeUrl}")`);
          thumbEl.style.backgroundImage = `url("${safeUrl}")`;
          thumbEl.style.backgroundSize = "cover";
          thumbEl.style.backgroundPosition = "center";
        } else if (backdrop.solidColor) {
          thumbEl.style.setProperty("--ws-thumb-solid", backdrop.solidColor);
          thumbEl.style.backgroundColor = backdrop.solidColor;
        }
      }

      if (previewTabs.length > 0 && typeof this.spatial?._populateCtrlTabPreviewCanvas === "function") {
        const miniWins = Array.from(tile.querySelectorAll?.(".mozaika-birdseye-space-mini-win") || []);
        previewTabs.forEach((pTab, idx) => {
          const winBox = miniWins[idx];
          const canvas = winBox?.querySelector?.(".mozaika-birdseye-space-mini-canvas");
          if (winBox && canvas) {
            this.spatial._populateCtrlTabPreviewCanvas(pTab, canvas, winBox, {
              width: 140,
              height: 88,
            });
          }
        });
      }

      tile.addEventListener("click", () => {
        if (this._previewWorkspaceId === ws.id) return;
        this._previewWorkspaceId = ws.id;
        this._selectedIndex = 0;
        this.renderContainers();
      });
      tile.addEventListener("dblclick", () => {
        this.closeOverview();
        if (workspacesEnabled && ws.id !== activeWsId) {
          if (typeof this.spatial.switchWorkspaceAnimated === "function") {
            this.spatial.switchWorkspaceAnimated(ws.id, { silent: true });
          } else {
            this.spatial.switchWorkspace?.(ws.id, { silent: true });
          }
        }
      });
      host.appendChild(tile);
    }
  }

  _isSameSplitGroup(tabA, tabB) {
    if (!tabA || !tabB || tabA === tabB) return null;
    const ga = this.getSplitGroupForTab(tabA);
    const gb = this.getSplitGroupForTab(tabB);
    if (!ga || !gb) return null;
    if (ga.key === gb.key || (ga.session && ga.session === gb.session)) {
      return ga;
    }
    return null;
  }

  _bindDragToSplit(card, tab) {
    if (!card || !tab) return;
    card.setAttribute("draggable", "true");
    const clearTargetClasses = (targetCard) => {
      targetCard.classList.remove(
        "drag-split-target",
        "drag-reorder-target",
        "drag-reorder-before",
        "drag-reorder-after"
      );
    };
    card.addEventListener("dragstart", (e) => {
      this._dragSourceTab = tab;
      card.classList.add("dragging-source");
      try {
        e.dataTransfer?.setData?.("text/plain", "mozaika-overview-tab");
        if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
      } catch (_) {}
    });
    card.addEventListener("dragend", () => {
      this._dragSourceTab = null;
      card.classList.remove("dragging-source");
      const scrollEl = this.doc.getElementById("mozaika-birdseye-scroll");
      for (const el of Array.from(
        scrollEl?.querySelectorAll?.(
          ".drag-split-target, .drag-reorder-target, .drag-reorder-before, .drag-reorder-after"
        ) || []
      )) {
        clearTargetClasses(el);
      }
    });
    card.addEventListener("dragover", (e) => {
      if (!this._dragSourceTab || this._dragSourceTab === tab) return;
      e.preventDefault?.();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      const sameSplit = this._isSameSplitGroup(this._dragSourceTab, tab);
      if (sameSplit) {
        card.classList.remove("drag-split-target");
        card.classList.add("drag-reorder-target");
        const r = card.getBoundingClientRect?.();
        const isVert = sameSplit.topology === "2-rows" || sameSplit.topology === "rows";
        const after =
          r && r.width > 0 && r.height > 0 && Number.isFinite(e?.clientX) && Number.isFinite(e?.clientY)
            ? isVert
              ? e.clientY > r.top + r.height / 2
              : e.clientX > r.left + r.width / 2
            : null;
        card.classList.toggle("drag-reorder-before", after === false);
        card.classList.toggle("drag-reorder-after", after === true);
      } else {
        card.classList.remove("drag-reorder-target", "drag-reorder-before", "drag-reorder-after");
        card.classList.add("drag-split-target");
      }
    });
    card.addEventListener("dragleave", (e) => {
      if (e.relatedTarget && card.contains?.(e.relatedTarget)) return;
      clearTargetClasses(card);
    });
    card.addEventListener("drop", (e) => {
      e.preventDefault?.();
      e.stopPropagation?.();
      clearTargetClasses(card);
      const src = this._dragSourceTab;
      this._dragSourceTab = null;
      if (!src || src === tab) return;
      const sameSplit = this._isSameSplitGroup(src, tab);
      if (sameSplit) {
        const r = card.getBoundingClientRect?.();
        const isVert = sameSplit.topology === "2-rows" || sameSplit.topology === "rows";
        const insertAfter =
          r && r.width > 0 && r.height > 0 && Number.isFinite(e?.clientX) && Number.isFinite(e?.clientY)
            ? isVert
              ? e.clientY > r.top + r.height / 2
              : e.clientX > r.left + r.width / 2
            : null;
        this.reorderSplitTabsFromOverview(src, tab, sameSplit, insertAfter);
        return;
      }
      this.splitTwoTabsFromOverview(src, tab);
    });
  }

  reorderSplitTabsFromOverview(sourceTab, targetTab, splitGroup = null, insertAfter = null) {
    if (!sourceTab || !targetTab || sourceTab === targetTab) return false;
    const resolvedGroup = splitGroup || this._isSameSplitGroup(sourceTab, targetTab);
    const session =
      resolvedGroup?.session ||
      this.spatial?.getSessionForTab?.(sourceTab) ||
      this.spatial?.getActiveSession?.();
    if (!session || !Array.isArray(session.tabs) || session.tabs.length < 2) return false;

    const findIdx = (needle) =>
      session.tabs.findIndex(
        (t) =>
          t === needle ||
          t._mozaikaPinnedTab === needle ||
          t._mozaikaMirrorTab === needle
      );
    const srcIdx = findIdx(sourceTab);
    const tgtIdx = findIdx(targetTab);
    if (srcIdx === -1 || tgtIdx === -1 || srcIdx === tgtIdx) return false;

    const effSrc = session.tabs[srcIdx];
    let nextIdx = tgtIdx;
    if (typeof insertAfter === "boolean") {
      nextIdx = insertAfter
        ? srcIdx < tgtIdx
          ? tgtIdx
          : tgtIdx + 1
        : srcIdx < tgtIdx
          ? tgtIdx - 1
          : tgtIdx;
      nextIdx = Math.max(0, Math.min(session.tabs.length - 1, nextIdx));
      if (nextIdx === srcIdx) nextIdx = tgtIdx;
    }

    const ok = this.spatial?.reorderTabInSplitSession?.(session, effSrc, nextIdx, {
      animate: true,
    });
    if (this._isOpen) {
      this.renderContainers();
    }
    return Boolean(ok);
  }

  splitTwoTabsFromOverview(sourceTab, targetTab) {
    if (!sourceTab || !targetTab || sourceTab === targetTab || !this.win.gBrowser) return;
    const previewWs = this.previewWorkspaceId;
    const activeWs = this.spatial?.getActiveWorkspaceId?.();
    this.closeOverview();
    if (this.spatial?.isWorkspacesEnabled?.() && previewWs && activeWs && previewWs !== activeWs) {
      this.spatial.switchWorkspace?.(previewWs, { selectedTabOverride: targetTab, silent: true });
    }
    try {
      this.win.gBrowser.selectedTab = targetTab;
    } catch (_) {}
    this.spatial._preDragSession = null;
    this.spatial._preDragActiveTab = targetTab;
    const targetSplit = this.getSplitGroupForTab(targetTab);
    this.spatial.splitWithTab?.(sourceTab, targetSplit ? "auto" : "right");
  }

  async sleepTabFromOverview(tab) {
    if (!tab || tab.closing || !this.win.gBrowser) return;
    const grpOrFolder =
      this.spatial?.getTabFolderId?.(tab) ||
      tab.group ||
      (tab.parentElement?.localName === "tab-group" ? tab.parentElement : null);
    try {
      if (typeof this.spatial?.unloadTabsInternal === "function") {
        await this.spatial.unloadTabsInternal([tab], grpOrFolder, { silent: true });
      } else if (typeof this.win.gBrowser?.discardBrowser === "function") {
        this.win.gBrowser.discardBrowser(tab);
      } else {
        tab.setAttribute?.("pending", "true");
        tab.setAttribute?.("discarded", "true");
      }
    } catch (_) {}
    if (this._isOpen) {
      this.renderContainers();
    }
  }

  buildFullSizeTabCard(tab, selectedTab, toCapture, { inSplit = false, accentColor = "" } = {}) {
    const cardIdx = this._flatCards.length;
    const isCurrent = tab === selectedTab;
    const isEssential = this.isEssentialTab(tab);
    const url = this.getTabUrl(tab);
    const title = this.getTabTitle(tab);
    const host = this.getTabHostname(url);
    const cached = this._thumbCache.get(tab);
    const cachedUrl = cached && cached.url === url ? cached.dataUrl : "";
    const favicon = this.getTabFavicon(tab);

    const card = this.spatial.createHTML("div");
    card.className = "mozaika-birdseye-card";
    if (isCurrent) card.classList.add("active-tab");
    if (inSplit) card.classList.add("in-split-tab");
    if (isEssential) card.classList.add("essential-tab");
    if (cardIdx === this._selectedIndex) card.classList.add("selected");
    card.setAttribute("data-card-index", String(cardIdx));
    card.setAttribute("data-selected", cardIdx === this._selectedIndex ? "true" : "false");
    if (accentColor) {
      card.style?.setProperty?.(
        "--mozaika-be-card-accent",
        `var(--tab-group-${accentColor}, var(--md-sys-color-primary, #9ec0ff))`
      );
    }

    const canSleep = !isEssential && !inSplit;

    this.spatial.setHTML(
      card,
      `
      <div class="mozaika-birdseye-preview ${cachedUrl ? "has-thumb" : ""}" ${cachedUrl ? 'data-ready="true"' : ""}>
        <canvas class="mozaika-birdseye-preview-canvas"></canvas>
        <img class="mozaika-birdseye-thumb" ${cachedUrl ? `src="${this.spatial.escapeHTML(cachedUrl)}"` : ""} alt="" loading="lazy" />
        <div class="mozaika-birdseye-preview-placeholder">
          <img class="mozaika-birdseye-preview-fallback-icon" src="${this.spatial.escapeHTML(favicon)}" alt="" />
          <span class="mozaika-birdseye-host-watermark">${this.spatial.escapeHTML(host)}</span>
        </div>
        ${host ? `<span class="mozaika-birdseye-host-pill">${this.spatial.escapeHTML(host)}</span>` : ""}
        <div class="mozaika-birdseye-drop-hint">${SPLIT_SVG}<span>Drop to Split View</span></div>
        <div class="mozaika-birdseye-reorder-hint">${REORDER_SVG}<span>Drop to Reorder</span></div>
        <div class="mozaika-birdseye-card-actions">
          ${
            !inSplit
              ? `<button type="button" class="mozaika-birdseye-card-btn mozaika-birdseye-card-split" title="Split with Active Tab">${SPLIT_SVG}</button>`
              : ""
          }
          ${
            canSleep
              ? `<button type="button" class="mozaika-birdseye-card-btn mozaika-birdseye-card-sleep" title="Sleep Tab (Free RAM)">${MOON_SVG}</button>`
              : ""
          }
          <button type="button" class="mozaika-birdseye-card-btn mozaika-birdseye-card-close" title="Close Tab">✕</button>
        </div>
      </div>
      <div class="mozaika-birdseye-card-top">
        <div class="mozaika-birdseye-card-meta">
          <img class="mozaika-birdseye-favicon" src="${this.spatial.escapeHTML(favicon)}" alt="" />
          <span class="mozaika-birdseye-card-title">${this.spatial.escapeHTML(title)}</span>
          ${isEssential ? '<span class="mozaika-birdseye-essential-dot" title="Loaded Essential App"></span>' : ""}
        </div>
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

    card.querySelector(".mozaika-birdseye-card-sleep")?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.sleepTabFromOverview(tab);
    });

    card.querySelector(".mozaika-birdseye-card-close")?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.closeTabFromOverview(tab);
    });

    this._bindDragToSplit(card, tab);

    const previewEl = card.querySelector(".mozaika-birdseye-preview");
    const canvasEl = card.querySelector(".mozaika-birdseye-preview-canvas");
    const imgEl = card.querySelector(".mozaika-birdseye-thumb");
    if (canvasEl && typeof this.spatial?._populateCtrlTabPreviewCanvas === "function") {
      this.spatial._populateCtrlTabPreviewCanvas(tab, canvasEl, previewEl, {
        width: inSplit ? 240 : 480,
        height: 296,
      });
    }
    if (!cachedUrl && previewEl?.getAttribute?.("data-ready") !== "true") {
      toCapture.push({ tab, imgEl, previewEl });
    }

    this._flatCards.push({ card, tab, isSplit: inSplit, isSleeping: false });
    return card;
  }

  buildSleepingTabCard(tab, { hideGroupChip = false } = {}) {
    const cardIdx = this._flatCards.length;
    const url = this.getTabUrl(tab);
    const title = this.getTabTitle(tab);
    const host = this.getTabHostname(url);
    const favicon = this.getTabFavicon(tab);
    const meta = hideGroupChip ? null : this.getTabGroupOrFolderMeta(tab);

    const card = this.spatial.createHTML("div");
    card.className = "mozaika-birdseye-sleeping-card";
    if (cardIdx === this._selectedIndex) card.classList.add("selected");
    card.setAttribute("data-card-index", String(cardIdx));
    card.setAttribute("data-selected", cardIdx === this._selectedIndex ? "true" : "false");

    const badgeHtml = meta
      ? `<span class="mozaika-birdseye-sleeping-group-chip" style="--mozaika-be-chip-accent: var(--tab-group-${this.spatial.escapeHTML(meta.color)}, var(--md-sys-color-primary, #9ec0ff));"><span class="mozaika-birdseye-sleeping-group-dot"></span>${this.spatial.escapeHTML(meta.title)}</span>`
      : "";

    this.spatial.setHTML(
      card,
      `
      <div class="mozaika-birdseye-sleeping-icon-wrap">
        <img class="mozaika-birdseye-favicon" src="${this.spatial.escapeHTML(favicon)}" alt="" />
        <span class="mozaika-birdseye-sleeping-badge-moon" aria-hidden="true">${MOON_SVG}</span>
      </div>
      <div class="mozaika-birdseye-sleeping-text">
        <span class="mozaika-birdseye-sleeping-title">${this.spatial.escapeHTML(title)}</span>
        <div class="mozaika-birdseye-sleeping-sub">
          <span class="mozaika-birdseye-sleeping-host">${this.spatial.escapeHTML(host || "Click to wake")}</span>
          ${badgeHtml}
        </div>
      </div>
      <button type="button" class="mozaika-birdseye-card-btn mozaika-birdseye-card-close mozaika-birdseye-sleeping-close" title="Close Sleeping Tab">✕</button>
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
    card.querySelector(".mozaika-birdseye-card-close")?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.closeTabFromOverview(tab);
    });

    this._flatCards.push({ card, tab, isSplit: false, isSleeping: true });
    return card;
  }

  _buildSplitCardBox(item, selectedTab, toCapture, accentColor = "") {
    const splitTabs = item.tabs;
    const splitBox = this.spatial.createHTML("div");
    splitBox.className = "mozaika-birdseye-split-group-box";
    splitBox.setAttribute("data-split-count", String(splitTabs.length));
    if (accentColor) {
      splitBox.style?.setProperty?.(
        "--mozaika-be-card-accent",
        `var(--tab-group-${accentColor}, var(--md-sys-color-primary, #9ec0ff))`
      );
    }

    const splitHeader = this.spatial.createHTML("div");
    splitHeader.className = "mozaika-birdseye-split-header";

    const splitBadge = this.spatial.createHTML("span");
    splitBadge.className = "mozaika-birdseye-split-badge";
    this.spatial.setHTML(splitBadge, `${SPLIT_SVG}<span>Split</span>`);
    splitHeader.appendChild(splitBadge);

    const unsplitBtn = this.spatial.createHTML("button");
    unsplitBtn.type = "button";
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
    splitHeader.appendChild(unsplitBtn);
    splitBox.appendChild(splitHeader);

    const panesRow = this.spatial.createHTML("div");
    panesRow.className = "mozaika-birdseye-split-panes";
    for (const splitTab of splitTabs) {
      const fullCard = this.buildFullSizeTabCard(splitTab, selectedTab, toCapture, {
        inSplit: true,
        accentColor,
      });
      panesRow.appendChild(fullCard);
    }
    splitBox.appendChild(panesRow);
    return splitBox;
  }

  _buildBentoTray(tray, selectedTab, toCapture, { hasQuery = false } = {}) {
    const trayEl = this.spatial.createHTML("div");
    trayEl.className = `mozaika-birdseye-tray mozaika-birdseye-tray-${tray.kind}`;
    trayEl.setAttribute("data-tray-kind", tray.kind);
    trayEl.setAttribute("data-tray-key", tray.key);
    trayEl.setAttribute("data-tray-color", tray.color);
    trayEl.style?.setProperty?.(
      "--mozaika-be-tray-accent",
      `var(--tab-group-${tray.color}, var(--md-sys-color-primary, #9ec0ff))`
    );

    const isTabGroup = tray.kind === "tab-group";
    const groupSleepingAll = isTabGroup ? tray.allSleepingTabs || [] : [];
    const groupSleepingFiltered = isTabGroup ? tray.sleepingTabs || [] : [];
    const hasGroupSleeping = groupSleepingAll.length > 0;
    const autoRevealGroupSleeping = hasQuery && groupSleepingFiltered.length > 0;
    const isGroupSleepingExpanded =
      hasGroupSleeping && (this._expandedGroupSleeping.has(tray.key) || autoRevealGroupSleeping);

    const header = this.spatial.createHTML("div");
    header.className = "mozaika-birdseye-tray-header";
    this.spatial.setHTML(
      header,
      `
      <div class="mozaika-birdseye-tray-title-wrap">
        <span class="mozaika-birdseye-tray-icon">${tray.kind === "folder" ? FOLDER_ICON_SVG : GROUP_ICON_SVG}</span>
        <span class="mozaika-birdseye-tray-title">${this.spatial.escapeHTML(tray.title)}</span>
      </div>
      ${
        hasGroupSleeping
          ? `<button type="button" class="mozaika-birdseye-tray-sleep-toggle${isGroupSleepingExpanded ? " active" : ""}" aria-expanded="${isGroupSleepingExpanded ? "true" : "false"}" title="Toggle sleeping tabs in this group">${MOON_SVG}<span>Sleeping</span>${CHEVRON_SVG}</button>`
          : ""
      }
      `
    );
    if (hasGroupSleeping) {
      header
        .querySelector(".mozaika-birdseye-tray-sleep-toggle")
        ?.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (this._expandedGroupSleeping.has(tray.key)) {
            this._expandedGroupSleeping.delete(tray.key);
          } else {
            this._expandedGroupSleeping.add(tray.key);
          }
          this.renderContainers();
        });
    }
    trayEl.appendChild(header);

    if (tray.items.length > 0) {
      const body = this.spatial.createHTML("div");
      body.className = "mozaika-birdseye-tray-grid";
      for (const item of tray.items) {
        if (item.type === "split") {
          body.appendChild(this._buildSplitCardBox(item, selectedTab, toCapture, tray.color));
        } else {
          body.appendChild(
            this.buildFullSizeTabCard(item.tab, selectedTab, toCapture, {
              inSplit: false,
              accentColor: tray.color,
            })
          );
        }
      }
      trayEl.appendChild(body);
    }

    if (isGroupSleepingExpanded && groupSleepingFiltered.length > 0) {
      const traySleepWrap = this.spatial.createHTML("div");
      traySleepWrap.className = "mozaika-birdseye-tray-sleeping";
      if (autoRevealGroupSleeping) {
        traySleepWrap.setAttribute("data-auto-revealed", "true");
      }
      const traySleepGrid = this.spatial.createHTML("div");
      traySleepGrid.className = "mozaika-birdseye-tray-sleeping-grid";
      for (const sTab of groupSleepingFiltered) {
        traySleepGrid.appendChild(this.buildSleepingTabCard(sTab, { hideGroupChip: true }));
      }
      traySleepWrap.appendChild(traySleepGrid);
      trayEl.appendChild(traySleepWrap);
    }

    return trayEl;
  }

  renderContainers() {
    const scrollEl = this.doc.getElementById("mozaika-birdseye-scroll");
    const sleepingBtn = this.doc.getElementById("mozaika-birdseye-sleeping-toggle");
    if (!scrollEl) return;

    this.renderSpaceSwitcherHeader();

    const model = this.buildSpaceOverviewModel(this._filterQuery, this.previewWorkspaceId);
    const hasQuery = model.query.length > 0;
    const autoRevealSleeping = hasQuery && model.sleepingTabs.length > 0;
    const showSleepingBody =
      model.sleepingTabs.length > 0 && (this._sleepingExpanded || autoRevealSleeping);

    if (sleepingBtn) {
      const hasAnySleeping = model.totalSleepingCount > 0;
      sleepingBtn.hidden = !hasAnySleeping;
      sleepingBtn.classList.toggle("active", showSleepingBody);
      sleepingBtn.setAttribute("aria-expanded", showSleepingBody ? "true" : "false");
    }

    this.spatial.setHTML(scrollEl, "");
    this._flatCards = [];
    const toCapture = [];
    const selectedTab = this.win.gBrowser?.selectedTab;

    const section = this.spatial.createHTML("section");
    section.className = "mozaika-birdseye-container";
    section.setAttribute("data-container-id", "unified-workspace");

    if (model.canvasEntries.length > 0) {
      const grid = this.spatial.createHTML("div");
      grid.className = "mozaika-birdseye-grid";

      for (const entry of model.canvasEntries) {
        if (entry.type === "tray") {
          grid.appendChild(this._buildBentoTray(entry, selectedTab, toCapture, { hasQuery }));
          continue;
        }
        if (entry.type === "split") {
          grid.appendChild(this._buildSplitCardBox(entry, selectedTab, toCapture));
          continue;
        }
        grid.appendChild(
          this.buildFullSizeTabCard(entry.tab, selectedTab, toCapture, { inSplit: false })
        );
      }

      section.appendChild(grid);
    } else if (!showSleepingBody) {
      const empty = this.spatial.createHTML("div");
      empty.className = "mozaika-birdseye-empty";
      this.spatial.setHTML(
        empty,
        hasQuery
          ? `<span class="mozaika-birdseye-empty-title">No tabs match “${this.spatial.escapeHTML(this._filterQuery)}”</span>`
          : model.totalSleepingCount > 0
            ? `<span class="mozaika-birdseye-empty-title">All tabs in this Space are sleeping</span><span class="mozaika-birdseye-empty-sub">Toggle Sleeping above to wake one</span>`
            : `<span class="mozaika-birdseye-empty-title">No open pages in this Space</span>`
      );
      section.appendChild(empty);
    }

    scrollEl.appendChild(section);

    // Collapsible Standalone / Folder Sleeping Tabs section
    if (showSleepingBody) {
      const sleepSec = this.spatial.createHTML("section");
      sleepSec.id = "mozaika-birdseye-sleeping-section";
      sleepSec.className = "mozaika-birdseye-sleeping-section";
      if (autoRevealSleeping) sleepSec.setAttribute("data-auto-revealed", "true");

      const sleepHeader = this.spatial.createHTML("div");
      sleepHeader.className = "mozaika-birdseye-sleeping-header";
      this.spatial.setHTML(
        sleepHeader,
        `
        <div class="mozaika-birdseye-sleeping-title-row">
          ${MOON_SVG}
          <span>${autoRevealSleeping ? "Matches in Sleeping" : "Sleeping"}</span>
        </div>
        ${
          !autoRevealSleeping
            ? `<button type="button" class="mozaika-birdseye-sleeping-collapse-btn" title="Hide Sleeping Tabs">Hide</button>`
            : ""
        }
        `
      );
      sleepHeader
        .querySelector(".mozaika-birdseye-sleeping-collapse-btn")
        ?.addEventListener("click", () => {
          this._sleepingExpanded = false;
          this.renderContainers();
        });
      sleepSec.appendChild(sleepHeader);

      const sleepGrid = this.spatial.createHTML("div");
      sleepGrid.className = "mozaika-birdseye-sleeping-grid";
      for (const sTab of model.sleepingTabs) {
        sleepGrid.appendChild(this.buildSleepingTabCard(sTab));
      }
      sleepSec.appendChild(sleepGrid);
      scrollEl.appendChild(sleepSec);
    }

    if (this._selectedIndex >= this._flatCards.length) {
      this._selectedIndex = Math.max(0, this._flatCards.length - 1);
    }
    this.updateSelectionHighlight();

    if (toCapture.length > 0) {
      this.scheduleThumbnailCaptures(toCapture);
    }
  }

  updateSelectionHighlight() {
    this._flatCards.forEach((entry, idx) => {
      const active = idx === this._selectedIndex;
      entry.card.classList.toggle("selected", active);
      entry.card.setAttribute?.("data-selected", active ? "true" : "false");
      if (active) {
        entry.card.scrollIntoView?.({ block: "nearest" });
      }
    });
  }

  activateTabFromOverview(tab) {
    const targetWs = this.previewWorkspaceId;
    const activeWs = this.spatial?.getActiveWorkspaceId?.();
    this.closeOverview();
    if (!tab || !this.win.gBrowser) return;

    if (
      this.spatial?.isWorkspacesEnabled?.() &&
      !this.isEssentialTab(tab) &&
      targetWs &&
      activeWs &&
      targetWs !== activeWs
    ) {
      this.spatial.switchWorkspace?.(targetWs, { selectedTabOverride: tab, silent: true });
      return;
    }

    const session = this.spatial.getActiveSession?.();
    if (session && session.tabs.includes(tab)) {
      this.spatial.focusTabInSession(session, tab, { animate: true });
    } else {
      this.win.gBrowser.selectedTab = tab;
    }
  }

  closeTabFromOverview(tab) {
    if (!tab || !this.win.gBrowser) return;
    const session = this.spatial.getActiveSession?.();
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
    if (!this._isOpen) return false;
    if (this._flatCards.length === 0) return false;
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

  openOverview({ fromKeyboard = false } = {}) {
    const overlay = this.ensureOverviewDOM();
    if (!overlay) return;

    const activeTab = this.win.gBrowser?.selectedTab;

    this._isOpen = true;
    this._filterQuery = "";
    this._sleepingExpanded = false;
    this._expandedGroupSleeping.clear();
    this._previewWorkspaceId = this.spatial?.getActiveWorkspaceId?.() || "ws-default";

    const searchInput = this.doc.getElementById("mozaika-birdseye-search");
    if (searchInput) searchInput.value = "";

    const { activeTabs } = this.getSpaceTabsPartition(this._previewWorkspaceId);
    const curIdx = activeTab ? activeTabs.indexOf(activeTab) : 0;
    this._selectedIndex = Math.max(0, curIdx);

    overlay.setAttribute("data-open-source", fromKeyboard ? "keyboard" : "pointer");
    this.renderContainers();
    overlay.classList.add("open");
    overlay.setAttribute("data-open", "true");
    this.doc.getElementById("mozaika-toolbar-overview-btn")?.setAttribute("data-active", "true");
    searchInput?.focus?.();

    if (activeTab) {
      if (typeof this.win?.requestAnimationFrame === "function") {
        this.win.requestAnimationFrame(() => {
          if (this._isOpen) {
            this.captureTabThumbnail(activeTab);
          }
        });
      } else {
        this.captureTabThumbnail(activeTab);
      }
    }
  }

  closeOverview() {
    if (this._captureTimer) {
      this.win.clearTimeout?.(this._captureTimer);
      this._captureTimer = null;
    }
    this._dragSourceTab = null;
    const overlay = this.doc.getElementById("mozaika-birdseye-overlay");
    if (overlay) {
      overlay.classList.remove("open");
      overlay.setAttribute("data-open", "false");
    }
    this.doc.getElementById("mozaika-toolbar-overview-btn")?.setAttribute("data-active", "false");
    this._isOpen = false;
  }

  toggleOverview({ fromKeyboard = false } = {}) {
    if (this._isOpen) this.closeOverview();
    else this.openOverview({ fromKeyboard });
  }
}
