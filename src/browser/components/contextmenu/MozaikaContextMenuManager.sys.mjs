/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * MozaikaContextMenuManager.sys.mjs
 *
 * Editable, section-based right-click context menu manager with a Windows 11-style
 * expandable "More options" tray at the bottom of both:
 *  - Page right-click menu (`#contentAreaContextMenu`, key: "page")
 *  - Tab right-click menu  (`#tabContextMenu`, key: "tab")
 *
 * Design principles:
 *  1. Options can never be deleted — every option lives in either `primary`
 *     (shown immediately on right-click) or `expanded` (hidden under "More options").
 *  2. Users can reorder options freely across sections and between `primary` & `expanded`,
 *     as well as reorder, add, rename, or merge sections.
 *  3. Respects Firefox's per-target `hidden` visibility, dynamic spellcheck suggestions,
 *     and third-party WebExtension items without ever breaking native command handlers.
 */

export const CONTEXT_MENU_PREF = "mozaika.contextMenu.config";

export const CONTEXT_MENU_CATALOG = {
  page: [
    // Primary defaults — Navigation & Mozaika
    { id: "context-navigation", label: "Back, Forward, Reload & Bookmark", context: "Always", targets: ["always"], isNavStrip: true, domIds: ["context-navigation"] },
    { id: "mozaika-contentctx-split-link", label: "Open Link in Split View", context: "Link", targets: ["link"], domIds: ["mozaika-contentctx-split-link"] },
    { id: "mozaika-contentctx-peek-link", label: "Glance Link in Floating Preview", context: "Link", targets: ["link"], domIds: ["mozaika-contentctx-peek-link"] },

    // Primary defaults — Links
    { id: "context-openlinkintab", label: "Open Link in New Tab", context: "Link", targets: ["link"], domIds: ["context-openlinkintab", "context-openlinkincurrent"] },
    { id: "context-copylink", label: "Copy Link", context: "Link", targets: ["link"], domIds: ["context-copylink"] },
    { id: "context-stripOnShareLink", label: "Copy Clean Link", context: "Link", targets: ["link"], domIds: ["context-stripOnShareLink"] },

    // Primary defaults — Edit & Selection
    { id: "edit-cut", label: "Cut", context: "Input", targets: ["text"], domIds: ["context-cut", "context-pdfjs-cut"] },
    { id: "edit-copy", label: "Copy", context: "Selection", targets: ["text"], domIds: ["context-copy", "context-pdfjs-copy"] },
    { id: "edit-paste", label: "Paste", context: "Input", targets: ["text"], domIds: ["context-paste", "context-pdfjs-paste"] },
    { id: "context-searchselect", label: "Search Web for Selection", context: "Selection", targets: ["text"], domIds: ["context-searchselect"] },
    { id: "context-translate-selection", label: "Translate Selection", context: "Selection", targets: ["text"], domIds: ["context-translate-selection"] },

    // Primary defaults — Media & Images
    { id: "context-viewimage", label: "Open Image in New Tab", context: "Image", targets: ["media"], domIds: ["context-viewimage"] },
    { id: "context-copyimage-contents", label: "Copy Image", context: "Image", targets: ["media"], domIds: ["context-copyimage-contents"] },
    { id: "context-copyimage", label: "Copy Image Link", context: "Image", targets: ["media"], domIds: ["context-copyimage"] },
    { id: "context-saveimage", label: "Save Image As…", context: "Image", targets: ["media"], domIds: ["context-saveimage"] },
    { id: "context-video-pictureinpicture", label: "Picture-in-Picture", context: "Media", targets: ["media"], domIds: ["context-video-pictureinpicture"] },
    { id: "media-play-pause", label: "Play / Pause", context: "Media", targets: ["media"], domIds: ["context-media-play", "context-media-pause"] },
    { id: "media-mute", label: "Mute / Unmute", context: "Media", targets: ["media"], domIds: ["context-media-mute", "context-media-unmute"] },

    // Primary defaults — Page & DevTools
    { id: "context-take-screenshot", label: "Take Screenshot", context: "Always", targets: ["always"], domIds: ["context-take-screenshot"] },
    { id: "context-inspect", label: "Inspect", context: "Always", targets: ["always"], domIds: ["context-inspect"] },

    // Expanded defaults — More Links
    { id: "context-openlink", label: "Open Link in New Window", context: "Link", targets: ["link"], domIds: ["context-openlink"] },
    { id: "context-openlinkprivate", label: "Open Link in Private Window", context: "Link", targets: ["link"], domIds: ["context-openlinkprivate"] },
    { id: "context-openlinkinusercontext-menu", label: "Open Link in Container Tab", context: "Link", targets: ["link"], domIds: ["context-openlinkinusercontext-menu", "context-openlinkincontainertab"] },
    { id: "context-bookmarklink", label: "Bookmark Link…", context: "Link", targets: ["link"], domIds: ["context-bookmarklink"] },
    { id: "context-savelink", label: "Save Link As…", context: "Link", targets: ["link"], domIds: ["context-savelink"] },
    { id: "context-copyemail", label: "Copy Email / Phone", context: "Link", targets: ["link"], domIds: ["context-copyemail", "context-copyphone"] },
    { id: "context-sendlinktodevice", label: "Send Link to Device", context: "Link", targets: ["link"], domIds: ["context-sendlinktodevice"] },

    // Expanded defaults — More Edit & Passwords
    { id: "edit-undo", label: "Undo", context: "Input", targets: ["text"], domIds: ["context-undo", "context-pdfjs-undo"] },
    { id: "edit-redo", label: "Redo", context: "Input", targets: ["text"], domIds: ["context-redo", "context-pdfjs-redo"] },
    { id: "context-paste-no-formatting", label: "Paste Without Formatting", context: "Input", targets: ["text"], domIds: ["context-paste-no-formatting"] },
    { id: "edit-delete", label: "Delete", context: "Input", targets: ["text"], domIds: ["context-delete", "context-pdfjs-delete"] },
    { id: "edit-selectall", label: "Select All", context: "Always", targets: ["always", "text"], domIds: ["context-selectall", "context-pdfjs-select-all"] },
    { id: "context-copy-link-to-highlight", label: "Copy Link to Highlight", context: "Selection", targets: ["text"], domIds: ["context-copy-link-to-highlight", "context-copy-clean-link-to-highlight", "context-remove-highlight"] },
    { id: "context-searchselect-private", label: "Search in Private Window", context: "Selection", targets: ["text"], domIds: ["context-searchselect-private"] },
    { id: "context-print-selection", label: "Print Selection…", context: "Selection", targets: ["text"], domIds: ["context-print-selection"] },
    { id: "pdfjs-annotations", label: "PDF Selection & Page Tools", context: "PDF", targets: ["text"], domIds: ["context-pdfjs-comment-selection", "context-pdfjs-highlight-selection", "context-pdfjs-copy-page", "context-pdfjs-cut-page", "context-pdfjs-delete-page", "context-pdfjs-save-page"] },
    { id: "passwords-fill", label: "Passwords & Autofill", context: "Input", targets: ["text"], domIds: ["fill-login", "fill-login-generated-password", "use-relay-mask", "manage-saved-logins", "context-reveal-password"] },
    { id: "spell-options", label: "Spelling & Languages", context: "Input", targets: ["text"], domIds: ["spell-check-enabled", "spell-add-dictionaries-main", "spell-dictionaries", "spell-add-to-dictionary", "spell-undo-add-to-dictionary"] },

    // Expanded defaults — More Media & Images
    { id: "context-reloadimage", label: "Reload Image", context: "Image", targets: ["media"], domIds: ["context-reloadimage"] },
    { id: "context-imagetext", label: "Copy Text From Image", context: "Image", targets: ["media"], domIds: ["context-imagetext"] },
    { id: "context-viewimageinfo", label: "View Image Info", context: "Image", targets: ["media"], domIds: ["context-viewimageinfo", "context-viewimagedesc"] },
    { id: "context-setDesktopBackground", label: "Set as Desktop Background…", context: "Image", targets: ["media"], domIds: ["context-setDesktopBackground"] },
    { id: "context-visual-search", label: "Visual Search", context: "Image", targets: ["media"], domIds: ["context-visual-search"] },
    { id: "media-controls", label: "Video Speed, Loop & Controls", context: "Media", targets: ["media"], domIds: ["context-media-playbackrate", "context-media-loop", "context-video-fullscreen", "context-leave-dom-fullscreen", "context-media-hidecontrols", "context-media-showcontrols"] },
    { id: "media-save", label: "Save / Copy Video & Audio", context: "Media", targets: ["media"], domIds: ["context-viewvideo", "context-savevideo", "context-saveaudio", "context-video-saveimage", "context-copyvideourl", "context-copyaudiourl"] },
    { id: "media-send", label: "Email Image / Media…", context: "Media", targets: ["media"], domIds: ["context-sendimage", "context-sendvideo", "context-sendaudio"] },

    // Expanded defaults — Page, Frames & Developer
    { id: "context-savepage", label: "Save Page As…", context: "Always", targets: ["always"], domIds: ["context-savepage"] },
    { id: "context-sendpagetodevice", label: "Send Page to Device", context: "Always", targets: ["always"], domIds: ["context-sendpagetodevice"] },
    { id: "context-viewsource", label: "View Page / Selection Source", context: "Always", targets: ["always", "text"], domIds: ["context-viewsource", "context-viewpartialsource-selection", "context-viewsource-goToLine", "context-viewsource-wrapLongLines", "context-viewsource-highlightSyntax"] },
    { id: "context-inspect-a11y", label: "Inspect Accessibility", context: "Always", targets: ["always"], domIds: ["context-inspect-a11y"] },
    { id: "frame", label: "This Frame", context: "Iframe", targets: ["always"], domIds: ["frame"] },
    { id: "context-bidi", label: "Switch Text / Page Direction", context: "Page", targets: ["always", "text"], domIds: ["context-bidi-text-direction-toggle", "context-bidi-page-direction-toggle"] },
    { id: "context-add-engine", label: "Add Search Engine", context: "Input", targets: ["text"], domIds: ["context-add-engine"] },
    { id: "context-media-eme-learnmore", label: "DRM Information", context: "Media", targets: ["media"], domIds: ["context-media-eme-learnmore"] },
  ],

  tab: [
    // Primary defaults — Mozaika Workspace
    { id: "mozaika-tabctx-split", label: "Split with Active Tab", context: "Mozaika", domIds: ["mozaika-tabctx-split"] },
    { id: "mozaika-tabctx-add-split", label: "Add Tab to Split View…", context: "Mozaika", domIds: ["mozaika-tabctx-add-split"] },
    { id: "mozaika-tabctx-peek", label: "Glance Tab Preview", context: "Mozaika", domIds: ["mozaika-tabctx-peek"] },
    { id: "mozaika-tabctx-essential", label: "Pin as Essential App", context: "Mozaika", domIds: ["mozaika-tabctx-essential"] },
    { id: "mozaika-context-move-to-folder", label: "Move to Folder", context: "Mozaika", domIds: ["mozaika-context-move-to-folder"] },
    { id: "mozaika-context-move-to-workspace", label: "Move to Workspace", context: "Mozaika", domIds: ["mozaika-context-move-to-workspace"] },

    // Primary defaults — Tab Actions
    { id: "tab-reload", label: "Reload Tab", context: "Tab", domIds: ["context_reloadTab", "context_reloadSelectedTabs"] },
    { id: "tab-mute", label: "Mute / Unmute Tab", context: "Tab", domIds: ["context_toggleMuteTab", "context_toggleMuteSelectedTabs", "context_playTab", "context_playSelectedTabs"] },
    { id: "tab-pin", label: "Pin / Unpin Tab", context: "Tab", domIds: ["context_pinTab", "context_unpinTab", "context_pinSelectedTabs", "context_unpinSelectedTabs"] },
    { id: "tab-duplicate", label: "Duplicate Tab", context: "Tab", domIds: ["context_duplicateTab", "context_duplicateTabs"] },
    { id: "context_unloadTab", label: "Unload Tab", context: "Tab", domIds: ["context_unloadTab"] },

    // Primary defaults — Close Tabs
    { id: "context_closeTab", label: "Close Tab", context: "Tab", domIds: ["context_closeTab"] },
    { id: "context_undoCloseTab", label: "Reopen Closed Tab", context: "Tab", domIds: ["context_undoCloseTab"] },

    // Expanded defaults — Organize & Groups
    { id: "context_openANewTab", label: "New Tab", context: "Tab", domIds: ["context_openANewTab"] },
    { id: "mozaika-tabctx-lock", label: "Lock Pinned Tab Home URL", context: "Mozaika", domIds: ["mozaika-tabctx-lock"] },
    { id: "tab-groups", label: "Tab Groups", context: "Tab", domIds: ["context_moveTabToNewGroup", "context_moveSplitViewToNewGroup", "context_moveTabToGroup", "context_addTabToGroup", "context_ungroupTab", "context_ungroupSplitView"] },
    { id: "tab-split-native", label: "Split View Layout Controls", context: "Tab", domIds: ["context_moveTabToSplitView", "context_separateSplitView", "context_reverseSplitView"] },
    { id: "context_moveTabOptions", label: "Move Tab…", context: "Tab", domIds: ["context_moveTabOptions"] },
    { id: "context_reopenInContainer", label: "Open in Container Tab", context: "Tab", domIds: ["context_reopenInContainer"] },

    // Expanded defaults — Bookmarks & More
    { id: "tab-bookmark", label: "Bookmark Tab…", context: "Tab", domIds: ["context_bookmarkTab", "context_bookmarkSelectedTabs"] },
    { id: "context_selectAllTabs", label: "Select All Tabs", context: "Tab", domIds: ["context_selectAllTabs"] },
    { id: "context_sendTabToDevice", label: "Send / Share Tab", context: "Tab", domIds: ["context_sendTabToDevice", "context_shareSelectedTabs"] },
    { id: "context_closeDuplicateTabs", label: "Close Duplicate Tabs", context: "Tab", domIds: ["context_closeDuplicateTabs"] },
    { id: "context_closeTabOptions", label: "Close Multiple Tabs…", context: "Tab", domIds: ["context_closeTabOptions"] },
    { id: "tab-fullscreen", label: "Fullscreen Controls", context: "Tab", domIds: ["context_fullscreenAutohide", "context_fullscreenExit"] },
  ],
};

export function createDefaultContextMenuConfig() {
  return {
    version: 1,
    page: {
      primary: [
        {
          id: "page-nav",
          title: "Navigation & Mozaika",
          items: [
            "context-navigation",
            "mozaika-contentctx-split-link",
            "mozaika-contentctx-peek-link",
          ],
        },
        {
          id: "page-links",
          title: "Links",
          items: [
            "context-openlinkintab",
            "context-copylink",
            "context-stripOnShareLink",
          ],
        },
        {
          id: "page-edit",
          title: "Edit & selection",
          items: [
            "edit-cut",
            "edit-copy",
            "edit-paste",
            "context-searchselect",
            "context-translate-selection",
          ],
        },
        {
          id: "page-media",
          title: "Images & media",
          items: [
            "context-viewimage",
            "context-copyimage-contents",
            "context-copyimage",
            "context-saveimage",
            "context-video-pictureinpicture",
            "media-play-pause",
            "media-mute",
          ],
        },
        {
          id: "page-tools",
          title: "Page & developer",
          items: ["context-take-screenshot", "context-inspect"],
        },
      ],
      expanded: [
        {
          id: "more-links",
          title: "More link actions",
          items: [
            "context-openlink",
            "context-openlinkprivate",
            "context-openlinkinusercontext-menu",
            "context-bookmarklink",
            "context-savelink",
            "context-copyemail",
            "context-sendlinktodevice",
          ],
        },
        {
          id: "more-edit",
          title: "More editing & autofill",
          items: [
            "edit-undo",
            "edit-redo",
            "context-paste-no-formatting",
            "edit-delete",
            "edit-selectall",
            "context-copy-link-to-highlight",
            "context-searchselect-private",
            "context-print-selection",
            "pdfjs-annotations",
            "passwords-fill",
            "spell-options",
          ],
        },
        {
          id: "more-media",
          title: "More media & images",
          items: [
            "context-reloadimage",
            "context-imagetext",
            "context-viewimageinfo",
            "context-setDesktopBackground",
            "context-visual-search",
            "media-controls",
            "media-save",
            "media-send",
          ],
        },
        {
          id: "more-page",
          title: "Page, frames & tools",
          items: [
            "context-savepage",
            "context-sendpagetodevice",
            "context-viewsource",
            "context-inspect-a11y",
            "frame",
            "context-bidi",
            "context-add-engine",
            "context-media-eme-learnmore",
          ],
        },
      ],
    },
    tab: {
      primary: [
        {
          id: "tab-mozaika",
          title: "Mozaika workspace",
          items: [
            "mozaika-tabctx-split",
            "mozaika-tabctx-add-split",
            "mozaika-tabctx-peek",
            "mozaika-tabctx-essential",
            "mozaika-context-move-to-folder",
            "mozaika-context-move-to-workspace",
          ],
        },
        {
          id: "tab-actions",
          title: "Tab actions",
          items: [
            "tab-reload",
            "tab-mute",
            "tab-pin",
            "tab-duplicate",
            "context_unloadTab",
          ],
        },
        {
          id: "tab-close",
          title: "Close & reopen",
          items: ["context_closeTab", "context_undoCloseTab"],
        },
      ],
      expanded: [
        {
          id: "tab-more-org",
          title: "Organize & groups",
          items: [
            "context_openANewTab",
            "mozaika-tabctx-lock",
            "tab-groups",
            "tab-split-native",
            "context_moveTabOptions",
            "context_reopenInContainer",
          ],
        },
        {
          id: "tab-more-tools",
          title: "Bookmarks & bulk actions",
          items: [
            "tab-bookmark",
            "context_selectAllTabs",
            "context_sendTabToDevice",
            "context_closeDuplicateTabs",
            "context_closeTabOptions",
            "tab-fullscreen",
          ],
        },
      ],
    },
  };
}

export const DEFAULT_CONTEXT_MENU_CONFIG = createDefaultContextMenuConfig();

const MENU_POPUP_IDS = {
  page: "contentAreaContextMenu",
  tab: "tabContextMenu",
};

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export class MozaikaContextMenuManager {
  constructor(spatialManagerOrWindow) {
    if (spatialManagerOrWindow && spatialManagerOrWindow.win) {
      this.spatial = spatialManagerOrWindow;
      this.win = spatialManagerOrWindow.win;
      this.doc = spatialManagerOrWindow.doc || spatialManagerOrWindow.win.document;
    } else {
      this.spatial = null;
      this.win = spatialManagerOrWindow;
      this.doc = spatialManagerOrWindow?.document;
    }

    this._destroyed = false;
    this._expanded = { page: false, tab: false };
    this._listeners = [];
    this._prefObserver = null;
    this._config = this.loadConfig();

    this.init();
  }

  getPrefs() {
    if (this.win?.Services?.prefs) return this.win.Services.prefs;
    if (typeof Services !== "undefined" && Services?.prefs) return Services.prefs;
    return null;
  }

  getCatalog(menuKey = "page") {
    const key = menuKey === "tab" ? "tab" : "page";
    return CONTEXT_MENU_CATALOG[key];
  }

  getCatalogMap(menuKey = "page") {
    const map = new Map();
    for (const item of this.getCatalog(menuKey)) {
      map.set(item.id, item);
    }
    return map;
  }

  normalizeMenuConfig(menuKey, rawMenu) {
    const key = menuKey === "tab" ? "tab" : "page";
    const defaults = createDefaultContextMenuConfig()[key];
    const catalog = this.getCatalog(key);
    const validIds = new Set(catalog.map((c) => c.id));
    const seen = new Set();

    const sanitizeZone = (zoneList, fallbackList, zonePrefix) => {
      const src = Array.isArray(zoneList) && zoneList.length > 0 ? zoneList : fallbackList;
      const out = [];
      const usedSectionIds = new Set();
      src.forEach((sec, idx) => {
        if (!sec || typeof sec !== "object") return;
        let secId = String(sec.id || `${zonePrefix}-${idx + 1}`).trim();
        if (!secId || usedSectionIds.has(secId)) {
          secId = `${zonePrefix}-${idx + 1}-${usedSectionIds.size}`;
        }
        usedSectionIds.add(secId);
        const title = String(sec.title || `Section ${idx + 1}`).trim() || `Section ${idx + 1}`;
        const items = [];
        for (const itemId of Array.isArray(sec.items) ? sec.items : []) {
          const cleanId = String(itemId || "");
          if (validIds.has(cleanId) && !seen.has(cleanId)) {
            seen.add(cleanId);
            items.push(cleanId);
          }
        }
        out.push({ id: secId, title, items });
      });
      if (out.length === 0) {
        out.push({
          id: `${zonePrefix}-default`,
          title: zonePrefix === "primary" ? "Main actions" : "More actions",
          items: [],
        });
      }
      return out;
    };

    const primary = sanitizeZone(rawMenu?.primary, defaults.primary, `${key}-primary`);
    const expanded = sanitizeZone(rawMenu?.expanded, defaults.expanded, `${key}-expanded`);

    // Guarantee ZERO deleted options: any catalog item missing from primary + expanded is restored
    // into its default zone/section.
    const defaultZoneOf = new Map();
    for (const zone of ["primary", "expanded"]) {
      for (const sec of defaults[zone]) {
        for (const itemId of sec.items) {
          defaultZoneOf.set(itemId, { zone, secId: sec.id });
        }
      }
    }

    for (const catItem of catalog) {
      if (seen.has(catItem.id)) continue;
      seen.add(catItem.id);
      const defLoc = defaultZoneOf.get(catItem.id) || { zone: "expanded", secId: null };
      const targetList = defLoc.zone === "primary" ? primary : expanded;
      const targetSec =
        targetList.find((s) => s.id === defLoc.secId) || targetList[targetList.length - 1];
      targetSec.items.push(catItem.id);
    }

    return { primary, expanded };
  }

  normalizeConfig(raw) {
    return {
      version: 1,
      page: this.normalizeMenuConfig("page", raw?.page),
      tab: this.normalizeMenuConfig("tab", raw?.tab),
    };
  }

  loadConfig() {
    const prefs = this.getPrefs();
    let parsed = null;
    try {
      if (prefs) {
        const ptStr = prefs.PREF_STRING || 32;
        if (typeof prefs.getPrefType !== "function" || prefs.getPrefType(CONTEXT_MENU_PREF) === ptStr) {
          const raw = prefs.getStringPref(CONTEXT_MENU_PREF, "");
          if (raw && raw.trim().startsWith("{")) {
            parsed = JSON.parse(raw);
          }
        }
      }
    } catch (_) {}
    return this.normalizeConfig(parsed);
  }

  getConfig() {
    return deepClone(this._config);
  }

  saveConfig(nextConfig) {
    this._config = this.normalizeConfig(nextConfig);
    const prefs = this.getPrefs();
    try {
      prefs?.setStringPref?.(CONTEXT_MENU_PREF, JSON.stringify(this._config));
    } catch (_) {}
    return this.getConfig();
  }

  resetConfig(menuKey = null) {
    const defaults = createDefaultContextMenuConfig();
    if (menuKey === "page" || menuKey === "tab") {
      const next = this.getConfig();
      next[menuKey] = defaults[menuKey];
      return this.saveConfig(next);
    }
    return this.saveConfig(defaults);
  }

  /**
   * Move an item anywhere: within a section, across sections, or between `primary` and `expanded`.
   * Options can never be removed — only relocated.
   */
  moveItem(menuKey, itemId, targetZone, targetSectionId, targetIndex = -1) {
    const key = menuKey === "tab" ? "tab" : "page";
    const zone = targetZone === "expanded" ? "expanded" : "primary";
    const cfg = this.getConfig();
    const menu = cfg[key];
    const validIds = new Set(this.getCatalog(key).map((c) => c.id));
    if (!validIds.has(itemId)) return cfg;

    // Locate and remove from current section
    let sourceZone = null;
    let sourceSectionId = null;
    let sourceIdx = -1;
    for (const z of ["primary", "expanded"]) {
      for (const sec of menu[z]) {
        const i = sec.items.indexOf(itemId);
        if (i !== -1) {
          sourceZone = z;
          sourceSectionId = sec.id;
          sourceIdx = i;
          sec.items.splice(i, 1);
          break;
        }
      }
      if (sourceZone) break;
    }

    const targetList = menu[zone];
    const destSec =
      targetList.find((s) => s.id === targetSectionId) ||
      targetList[targetList.length - 1];
    if (!destSec) return cfg;

    let insertAt = Number.isInteger(targetIndex) ? targetIndex : destSec.items.length;
    if (sourceZone === zone && sourceSectionId === destSec.id && sourceIdx !== -1 && insertAt > sourceIdx) {
      insertAt -= 1;
    }
    if (insertAt < 0 || insertAt > destSec.items.length) {
      insertAt = destSec.items.length;
    }
    destSec.items.splice(insertAt, 0, itemId);
    return this.saveConfig(cfg);
  }

  /**
   * One-click helper to toggle an item between Main menu (`primary`) and More options (`expanded`).
   */
  toggleItemZone(menuKey, itemId) {
    const key = menuKey === "tab" ? "tab" : "page";
    const cfg = this.getConfig();
    const inPrimary = cfg[key].primary.some((s) => s.items.includes(itemId));
    const destZone = inPrimary ? "expanded" : "primary";
    const destList = cfg[key][destZone];
    const destSec = destList[destList.length - 1];
    return this.moveItem(key, itemId, destZone, destSec?.id, destSec?.items?.length ?? 0);
  }

  addSection(menuKey, zone, title = "New section") {
    const key = menuKey === "tab" ? "tab" : "page";
    const z = zone === "expanded" ? "expanded" : "primary";
    const cfg = this.getConfig();
    const list = cfg[key][z];
    const cleanTitle = String(title || "").trim() || `Section ${list.length + 1}`;
    const newId = `${key}-${z}-sec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    list.push({ id: newId, title: cleanTitle, items: [] });
    return this.saveConfig(cfg);
  }

  renameSection(menuKey, zone, sectionId, nextTitle) {
    const key = menuKey === "tab" ? "tab" : "page";
    const z = zone === "expanded" ? "expanded" : "primary";
    const cfg = this.getConfig();
    const sec = cfg[key][z].find((s) => s.id === sectionId);
    if (!sec) return cfg;
    const clean = String(nextTitle || "").trim();
    if (clean) sec.title = clean;
    return this.saveConfig(cfg);
  }

  moveSection(menuKey, zone, sectionId, targetIndex) {
    const key = menuKey === "tab" ? "tab" : "page";
    const z = zone === "expanded" ? "expanded" : "primary";
    const cfg = this.getConfig();
    const list = cfg[key][z];
    const from = list.findIndex((s) => s.id === sectionId);
    if (from === -1) return cfg;
    const bounded = Math.max(0, Math.min(list.length - 1, targetIndex));
    if (bounded === from) return cfg;
    const [sec] = list.splice(from, 1);
    list.splice(bounded, 0, sec);
    return this.saveConfig(cfg);
  }

  /**
   * Remove a section by merging its items into an adjacent section in the same zone so
   * zero options can ever be lost or deleted. Refuses if it is the last section in the zone.
   */
  removeSectionAndMerge(menuKey, zone, sectionId) {
    const key = menuKey === "tab" ? "tab" : "page";
    const z = zone === "expanded" ? "expanded" : "primary";
    const cfg = this.getConfig();
    const list = cfg[key][z];
    if (list.length <= 1) return cfg;
    const idx = list.findIndex((s) => s.id === sectionId);
    if (idx === -1) return cfg;
    const [removed] = list.splice(idx, 1);
    const receiver = list[Math.max(0, idx - 1)] || list[0];
    if (receiver && removed.items.length > 0) {
      receiver.items.push(...removed.items);
    }
    return this.saveConfig(cfg);
  }

  init() {
    if (!this.doc) return;
    this.attachToMenu("page");
    this.attachToMenu("tab");
    this.initPrefObserver();
  }

  initPrefObserver() {
    const prefs = this.getPrefs();
    if (!prefs || typeof prefs.addObserver !== "function" || this._prefObserver) return;
    this._prefObserver = {
      observe: (_subject, topic, data) => {
        if (this._destroyed) return;
        if (topic === "nsPref:changed" && data === CONTEXT_MENU_PREF) {
          this._config = this.loadConfig();
        }
      },
    };
    try {
      prefs.addObserver(CONTEXT_MENU_PREF, this._prefObserver);
    } catch (_) {}
  }

  createXULEl(tag) {
    if (typeof this.doc?.createXULElement === "function") {
      return this.doc.createXULElement(tag);
    }
    return this.doc.createElement(tag);
  }

  attachToMenu(menuKey) {
    const popupId = MENU_POPUP_IDS[menuKey];
    const popup = this.doc?.getElementById?.(popupId);
    if (!popup || typeof popup.addEventListener !== "function") return;

    const onShowing = (e) => {
      if (this._destroyed) return;
      if (e?.target && e.target !== popup) return;
      if (menuKey === "page") {
        this.spatial?.debloat?.onContentContextMenuShowing?.(e);
      }
      this._expanded[menuKey] = false;
      this.applyMenuLayout(menuKey, popup, false);
    };

    const onHidden = (e) => {
      if (this._destroyed) return;
      if (e?.target && e.target !== popup) return;
      this._expanded[menuKey] = false;
      this.clearFoldAttributes(popup);
    };

    popup.addEventListener("popupshowing", onShowing);
    popup.addEventListener("popuphidden", onHidden);
    this._listeners.push(
      { target: popup, type: "popupshowing", fn: onShowing },
      { target: popup, type: "popuphidden", fn: onHidden }
    );
  }

  ensureManagedFooterElements(menuKey, popup) {
    const moreBtnId = `mozaika-ctx-more-btn-${menuKey}`;
    const moreSepId = `mozaika-ctx-more-sep-${menuKey}`;
    const custBtnId = `mozaika-ctx-customize-btn-${menuKey}`;

    let moreSep = this.doc.getElementById(moreSepId);
    if (!moreSep) {
      moreSep = this.createXULEl("menuseparator");
      moreSep.id = moreSepId;
      moreSep.className = "mozaika-ctx-more-sep";
      moreSep.setAttribute("data-mozaika-ctx-managed", "true");
    }

    let moreBtn = this.doc.getElementById(moreBtnId);
    if (!moreBtn) {
      moreBtn = this.createXULEl("menuitem");
      moreBtn.id = moreBtnId;
      moreBtn.className = "mozaika-ctx-more-btn";
      moreBtn.setAttribute("closemenu", "none");
      moreBtn.setAttribute("label", "More options");
      moreBtn.setAttribute("data-mozaika-ctx-managed", "true");
      moreBtn.setAttribute("data-expanded", "false");
      const onToggle = (e) => {
        if (this._destroyed) return;
        e?.stopPropagation?.();
        const nextExpanded = !this._expanded[menuKey];
        this._expanded[menuKey] = nextExpanded;
        this.applyMenuLayout(menuKey, popup, nextExpanded);
      };
      moreBtn.addEventListener("command", onToggle);
      this._listeners.push({ target: moreBtn, type: "command", fn: onToggle });
    }

    let custBtn = this.doc.getElementById(custBtnId);
    if (!custBtn) {
      custBtn = this.createXULEl("menuitem");
      custBtn.id = custBtnId;
      custBtn.className = "mozaika-ctx-customize-btn";
      custBtn.setAttribute("label", "Customize context menu…");
      custBtn.setAttribute("data-mozaika-ctx-managed", "true");
      const onCustomize = () => {
        if (this._destroyed) return;
        try {
          if (this.win?.gMozaikaPreferences?.openPreferencesPane) {
            this.win.gMozaikaPreferences.openPreferencesPane("mozaika-pref-contextmenu-group");
          } else if (typeof this.win?.openPreferences === "function") {
            this.win.openPreferences("paneMozaika");
          }
        } catch (_) {}
      };
      custBtn.addEventListener("command", onCustomize);
      this._listeners.push({ target: custBtn, type: "command", fn: onCustomize });
    }

    return { moreSep, moreBtn, custBtn };
  }

  clearFoldAttributes(popup) {
    if (!popup) return;
    for (const child of Array.from(popup.children || [])) {
      child.removeAttribute?.("mozaika-ctx-folded");
      child.removeAttribute?.("mozaika-ctx-expanded-item");
    }
    popup.removeAttribute?.("mozaika-ctx-expanded");
  }

  isNodeVisibleForTarget(el) {
    if (!el) return false;
    const tag = (el.localName || el.tagName || "").toLowerCase();
    if (tag === "script" || tag === "menuseparator" || tag === "template") return false;
    if (el.hidden === true || el.getAttribute?.("hidden") === "true") return false;
    if (el.style?.display === "none") return false;
    return true;
  }

  /**
   * Reorder real DOM nodes in `<menupopup>` to match the user's sections + fold `expanded`
   * items behind the bottom "More options" toggle without breaking Firefox's native visibility.
   */
  applyMenuLayout(menuKey, popup, isExpanded = false) {
    if (!popup || !this.doc) return;
    const key = menuKey === "tab" ? "tab" : "page";
    const menuCfg = this._config[key];
    const catalogMap = this.getCatalogMap(key);
    const { moreSep, moreBtn, custBtn } = this.ensureManagedFooterElements(key, popup);

    // 1. Snapshot current children + reuse pooled dynamic separators instead of recreating them
    const rawChildren = Array.from(popup.children || []);
    const reusableSeps = [];
    const byId = new Map();
    const allDomChildren = [];
    for (const child of rawChildren) {
      if (child.getAttribute?.("data-mozaika-ctx-sep") === "true") {
        reusableSeps.push(child);
        continue;
      }
      child.removeAttribute?.("mozaika-ctx-folded");
      child.removeAttribute?.("mozaika-ctx-expanded-item");
      const tag = (child.localName || child.tagName || "").toLowerCase();
      if (tag === "menuseparator" && child.getAttribute?.("data-mozaika-ctx-managed") !== "true") {
        child.setAttribute?.("mozaika-ctx-native-sep", "true");
      }
      allDomChildren.push(child);
      if (child.id) byId.set(child.id, child);
    }

    // Track all known DOM ids belonging to catalog entries
    const ownedDomNodes = new Set([moreSep, moreBtn, custBtn]);
    const collectSectionNodes = (sections) => {
      const resolved = [];
      for (const sec of sections) {
        const nodes = [];
        for (const itemId of sec.items) {
          const def = catalogMap.get(itemId);
          if (!def) continue;
          for (const domId of def.domIds) {
            const el = byId.get(domId);
            if (el && !ownedDomNodes.has(el)) {
              ownedDomNodes.add(el);
              nodes.push(el);
            }
          }
        }
        resolved.push({ section: sec, nodes });
      }
      return resolved;
    };

    const primaryGroups = collectSectionNodes(menuCfg.primary);
    const expandedGroups = collectSectionNodes(menuCfg.expanded);

    // Collect unmapped dynamic items (spellcheck suggestions & third-party WebExtensions)
    const spellSuggestionNodes = [];
    const extensionNodes = [];
    for (const child of allDomChildren) {
      if (ownedDomNodes.has(child)) continue;
      const tag = (child.localName || child.tagName || "").toLowerCase();
      if (tag === "script" || tag === "menuseparator" || tag === "template") continue;
      if (
        child.classList?.contains?.("spell-suggestion") ||
        child.id === "spell-no-suggestions"
      ) {
        spellSuggestionNodes.push(child);
      } else {
        extensionNodes.push(child);
      }
    }

    // Count visible items in Primary vs Expanded for this specific right-click target
    const countVisible = (nodes) => nodes.filter((n) => this.isNodeVisibleForTarget(n)).length;
    let primaryVisibleCount =
      countVisible(spellSuggestionNodes) + countVisible(extensionNodes);
    for (const g of primaryGroups) primaryVisibleCount += countVisible(g.nodes);

    let expandedVisibleCount = 0;
    for (const g of expandedGroups) expandedVisibleCount += countVisible(g.nodes);

    // If literally zero primary items apply to this click target, auto-expand so the menu is never empty
    const effectiveExpanded = Boolean(
      isExpanded || (primaryVisibleCount === 0 && expandedVisibleCount > 0)
    );
    this._expanded[key] = effectiveExpanded;

    let sepPoolIdx = 0;
    const takeSectionSep = () => {
      if (sepPoolIdx < reusableSeps.length) {
        return reusableSeps[sepPoolIdx++];
      }
      const sep = this.createXULEl("menuseparator");
      sep.className = "mozaika-ctx-section-sep";
      sep.setAttribute("data-mozaika-ctx-sep", "true");
      return sep;
    };

    // 2. Build ordered target list in memory first (zero live DOM moves during assembly)
    const orderedNodes = [];
    const placedNodes = new Set();
    let hasVisibleBefore = false;

    const queueGroup = (nodes, foldNodes = false, markExpanded = false) => {
      if (!nodes || nodes.length === 0) return;
      const visibleCount = countVisible(nodes);
      if (visibleCount > 0 && hasVisibleBefore && !foldNodes) {
        const sep = takeSectionSep();
        orderedNodes.push(sep);
        placedNodes.add(sep);
      }
      for (const el of nodes) {
        if (markExpanded) {
          el.setAttribute?.("mozaika-ctx-expanded-item", "true");
        }
        if (foldNodes) {
          el.setAttribute?.("mozaika-ctx-folded", "true");
        } else {
          el.removeAttribute?.("mozaika-ctx-folded");
        }
        orderedNodes.push(el);
        placedNodes.add(el);
      }
      if (visibleCount > 0 && !foldNodes) {
        hasVisibleBefore = true;
      }
    };

    if (spellSuggestionNodes.length > 0) {
      queueGroup(spellSuggestionNodes, false, false);
    }

    for (const g of primaryGroups) {
      queueGroup(g.nodes, false, false);
    }

    if (extensionNodes.length > 0) {
      queueGroup(extensionNodes, false, false);
    }

    // 3. Queue Expanded sections (folded while collapsed; revealed with clean section separators when expanded)
    const shouldShowMoreToggle = expandedVisibleCount > 0;

    if (effectiveExpanded) {
      for (const g of expandedGroups) {
        queueGroup(g.nodes, false, true);
      }
    } else {
      for (const g of expandedGroups) {
        queueGroup(g.nodes, true, false);
      }
    }

    // 4. Footer: separator + Customize menu… (visible when expanded) + More options / Show less toggle
    if (shouldShowMoreToggle) {
      if (hasVisibleBefore) {
        moreSep.hidden = false;
        moreSep.removeAttribute?.("hidden");
        moreSep.removeAttribute?.("mozaika-ctx-folded");
      } else {
        moreSep.hidden = true;
        moreSep.setAttribute?.("hidden", "true");
      }

      if (effectiveExpanded) {
        custBtn.hidden = false;
        custBtn.removeAttribute?.("hidden");
        custBtn.removeAttribute?.("mozaika-ctx-folded");
      } else {
        custBtn.hidden = true;
        custBtn.setAttribute?.("hidden", "true");
        custBtn.setAttribute?.("mozaika-ctx-folded", "true");
      }

      moreBtn.hidden = false;
      moreBtn.removeAttribute?.("hidden");
      moreBtn.removeAttribute?.("mozaika-ctx-folded");
      moreBtn.setAttribute("data-expanded", effectiveExpanded ? "true" : "false");
      moreBtn.setAttribute(
        "label",
        effectiveExpanded ? "Show less" : `More options (${expandedVisibleCount})`
      );
      orderedNodes.push(moreSep, custBtn, moreBtn);
      placedNodes.add(moreSep);
      placedNodes.add(custBtn);
      placedNodes.add(moreBtn);
    } else {
      moreSep.hidden = true;
      moreSep.setAttribute?.("hidden", "true");
      custBtn.hidden = true;
      custBtn.setAttribute?.("hidden", "true");
      moreBtn.hidden = true;
      moreBtn.setAttribute?.("hidden", "true");
      orderedNodes.push(moreSep, custBtn, moreBtn);
      placedNodes.add(moreSep);
      placedNodes.add(custBtn);
      placedNodes.add(moreBtn);
    }

    // Remove unused old section separators
    for (let i = sepPoolIdx; i < reusableSeps.length; i++) {
      reusableSeps[i].remove?.();
    }

    // Keep any unmanaged native elements (like untouched menuseparators) in place unless reordered
    const currentAfterSepCleanup = Array.from(popup.children || []);
    const tailOrder = orderedNodes.filter((el) => el != null);
    let alreadyInOrder = currentAfterSepCleanup.length >= tailOrder.length;
    if (alreadyInOrder) {
      const offset = currentAfterSepCleanup.length - tailOrder.length;
      for (let i = 0; i < tailOrder.length; i++) {
        if (currentAfterSepCleanup[offset + i] !== tailOrder[i]) {
          alreadyInOrder = false;
          break;
        }
      }
      // Also ensure no managed element precedes the trailing ordered block
      if (alreadyInOrder) {
        for (let i = 0; i < offset; i++) {
          if (placedNodes.has(currentAfterSepCleanup[i])) {
            alreadyInOrder = false;
            break;
          }
        }
      }
    }

    if (!alreadyInOrder) {
      const frag = typeof this.doc.createDocumentFragment === "function" ? this.doc.createDocumentFragment() : null;
      if (frag && typeof frag.appendChild === "function") {
        for (const el of tailOrder) {
          frag.appendChild(el);
        }
        popup.appendChild(frag);
      } else {
        for (const el of tailOrder) {
          popup.appendChild(el);
        }
      }
    }

    if (effectiveExpanded) {
      popup.setAttribute?.("mozaika-ctx-expanded", "true");
    } else {
      popup.removeAttribute?.("mozaika-ctx-expanded");
    }
  }

  destroy() {
    this._destroyed = true;
    const prefs = this.getPrefs();
    if (this._prefObserver && prefs && typeof prefs.removeObserver === "function") {
      try {
        prefs.removeObserver(CONTEXT_MENU_PREF, this._prefObserver);
      } catch (_) {}
      this._prefObserver = null;
    }

    for (const { target, type, fn } of this._listeners) {
      try {
        target.removeEventListener(type, fn);
      } catch (_) {}
    }
    this._listeners = [];

    for (const key of ["page", "tab"]) {
      const popup = this.doc?.getElementById?.(MENU_POPUP_IDS[key]);
      if (popup) {
        this.clearFoldAttributes(popup);
        for (const child of Array.from(popup.children || [])) {
          if (child.getAttribute?.("data-mozaika-ctx-sep") === "true") {
            child.remove?.();
          } else {
            child.removeAttribute?.("mozaika-ctx-native-sep");
          }
        }
      }
      this.doc?.getElementById?.(`mozaika-ctx-more-sep-${key}`)?.remove?.();
      this.doc?.getElementById?.(`mozaika-ctx-more-btn-${key}`)?.remove?.();
      this.doc?.getElementById?.(`mozaika-ctx-customize-btn-${key}`)?.remove?.();
    }
  }
}
