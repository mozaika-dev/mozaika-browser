/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const SVG_NS = "http://www.w3.org/2000/svg";
const SUGGESTION_DEBOUNCE_MS = 90;

const SAFE_ICON_PREFIXES = [
  "data:image/",
  "https:",
  "http:",
  "chrome:",
  "resource:",
  "moz-icon:",
  "page-icon:",
  "moz-extension:",
];

function isSafeIconUrl(url) {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  return SAFE_ICON_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

function createEl(doc, tag, props = {}, children = []) {
  const el = doc.createElement(tag);
  for (const [key, val] of Object.entries(props)) {
    if (val === undefined || val === null) continue;
    if (key === "className") {
      el.className = val;
    } else if (key === "textContent") {
      el.textContent = String(val);
    } else if (key === "hidden") {
      el.hidden = Boolean(val);
    } else if (key === "dataset" && typeof val === "object") {
      for (const [dk, dv] of Object.entries(val)) {
        if (dv !== undefined && dv !== null) {
          el.dataset[dk] = String(dv);
        }
      }
    } else if (key.startsWith("aria-") || key === "role" || key === "id" || key === "type" || key === "title" || key === "placeholder" || key === "autocomplete" || key === "spellcheck" || key === "alt" || key === "src" || key === "tabIndex") {
      if (key === "tabIndex") {
        el.tabIndex = Number(val);
      } else {
        el.setAttribute(key, String(val));
      }
    } else {
      el.setAttribute(key, String(val));
    }
  }
  for (const child of children) {
    if (child !== null && child !== undefined) {
      el.appendChild(typeof child === "string" ? doc.createTextNode(child) : child);
    }
  }
  return el;
}

function createSvgIcon(doc, className, viewBox, shapes) {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  if (className) svg.setAttribute("class", className);
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.9");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");

  for (const shape of shapes) {
    const node = doc.createElementNS(SVG_NS, shape.tag);
    for (const [k, v] of Object.entries(shape)) {
      if (k !== "tag") {
        node.setAttribute(k, String(v));
      }
    }
    svg.appendChild(node);
  }
  return svg;
}

function makeSearchSvg(doc, className) {
  return createSvgIcon(doc, className, "0 0 24 24", [
    { tag: "circle", cx: 11, cy: 11, r: 7 },
    { tag: "line", x1: 20, y1: 20, x2: 16.65, y2: 16.65 },
  ]);
}

function makeChevronSvg(doc, className) {
  return createSvgIcon(doc, className, "0 0 24 24", [
    { tag: "polyline", points: "6 9 12 15 18 9" },
  ]);
}

function makeClearSvg(doc, className) {
  return createSvgIcon(doc, className, "0 0 24 24", [
    { tag: "line", x1: 18, y1: 6, x2: 6, y2: 18 },
    { tag: "line", x1: 6, y1: 6, x2: 18, y2: 18 },
  ]);
}

function makeGlobeSvg(doc, className) {
  return createSvgIcon(doc, className, "0 0 24 24", [
    { tag: "circle", cx: 12, cy: 12, r: 9 },
    { tag: "line", x1: 3.6, y1: 9, x2: 20.4, y2: 9 },
    { tag: "line", x1: 3.6, y1: 15, x2: 20.4, y2: 15 },
    { tag: "path", d: "M12 3a14 14 0 0 0 0 18" },
    { tag: "path", d: "M12 3a14 14 0 0 1 0 18" },
  ]);
}

function makeHistorySvg(doc, className) {
  return createSvgIcon(doc, className, "0 0 24 24", [
    { tag: "circle", cx: 12, cy: 12, r: 9 },
    { tag: "polyline", points: "12 7 12 12 15.5 14" },
  ]);
}

function makeBookmarkSvg(doc, className) {
  return createSvgIcon(doc, className, "0 0 24 24", [
    { tag: "path", d: "M6 4h12a1 1 0 0 1 1 1v16l-7-4.5L5 21V5a1 1 0 0 1 1-1z" },
  ]);
}

function makeCheckSvg(doc, className) {
  return createSvgIcon(doc, className, "0 0 24 24", [
    { tag: "polyline", points: "20 6 9 17 4 12" },
  ]);
}

function makePinSvg(doc, className) {
  return createSvgIcon(doc, className, "0 0 24 24", [
    { tag: "path", d: "M12 17v5" },
    { tag: "path", d: "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1h.5a.5.5 0 0 0 .5-.5V4H7v1.5a.5.5 0 0 0 .5.5H8a1 1 0 0 1 1 1z" },
  ]);
}

function makeTabSvg(doc, className) {
  return createSvgIcon(doc, className, "0 0 24 24", [
    { tag: "rect", x: 3, y: 4, width: 18, height: 16, rx: 3 },
    { tag: "line", x1: 3, y1: 10, x2: 21, y2: 10 },
  ]);
}

function makeHomeMiniSvg(doc, className) {
  return createSvgIcon(doc, className, "0 0 24 24", [
    { tag: "path", d: "M3 10.5L12 3l9 7.5" },
    { tag: "path", d: "M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" },
  ]);
}

function resolveDirectUrl(rawQuery) {
  const q = String(rawQuery || "").trim();
  if (!q || /\s/.test(q)) return "";
  if (/^(https?:\/\/|about:)/i.test(q)) return q;
  if (/^localhost(:\d+)?(\/.*)?$/i.test(q) || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(q)) {
    return `http://${q}`;
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(:[0-9]{1,5})?(\/.*)?$/i.test(q)) {
    const tld = q.split(/[/:]/)[0].split(".").pop() || "";
    if (tld.length >= 2 && tld.length <= 16 && /^[a-z]+$/i.test(tld)) {
      return `https://${q}`;
    }
  }
  return "";
}

function normalizeUrlDedupeKey(rawUrl) {
  const clean = String(rawUrl || "").trim().toLowerCase();
  return clean.replace(/\/+$/, "");
}

function buildQuickAccessStripItems(query, remoteQuickAccess = [], homeItems = []) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return [];
  const matchesQuery = (title, url) => {
    const t = String(title || "").toLowerCase();
    const u = String(url || "").toLowerCase();
    return t.includes(q) || u.includes(q);
  };

  const priority = { tab: 4, pinned: 3, home: 2, bookmark: 1 };
  const byKey = new Map();

  const addCandidate = (raw, defaultKind) => {
    if (!raw || typeof raw !== "object") return;
    const url = String(raw.url || "").trim();
    const title = String(raw.title || url).trim();
    if (!url || !matchesQuery(title, url)) return;
    const kind = String(raw.kind || defaultKind || "bookmark");
    const key = kind === "tab" && raw.tabId ? `tab:${raw.tabId}` : normalizeUrlDedupeKey(url);
    const existing = byKey.get(key);
    const icon = String(raw.icon || raw.iconDataUri || raw.favicon || "");
    const item = {
      kind: "quick",
      quickKind: kind,
      title,
      url,
      query: url,
      icon: isSafeIconUrl(icon) ? icon : "",
      tabId: raw.tabId ?? null,
      workspaceId: raw.workspaceId || "",
      essentialId: raw.essentialId || "",
      sourceType: kind,
    };
    if (!existing || (priority[kind] || 0) > (priority[existing.quickKind] || 0)) {
      byKey.set(key, item);
    }
  };

  if (Array.isArray(remoteQuickAccess)) {
    for (const entry of remoteQuickAccess) {
      addCandidate(entry, entry?.kind || "bookmark");
    }
  }
  if (Array.isArray(homeItems)) {
    for (const entry of homeItems) {
      addCandidate(entry, "home");
    }
  }

  return Array.from(byKey.values())
    .sort((a, b) => (priority[b.quickKind] || 0) - (priority[a.quickKind] || 0))
    .slice(0, 10);
}

function normalizeEngine(raw) {
  if (!raw) return null;
  if (typeof raw === "string") {
    return { id: raw, name: raw, iconDataUri: "" };
  }
  const id = String(raw.id || raw.identifier || raw.name || "");
  const name = String(raw.name || raw.id || raw.identifier || "Search");
  const iconDataUri = String(raw.iconDataUri || raw.iconURL || raw.icon || raw.favIconUrl || "");
  return {
    id,
    name,
    iconDataUri: isSafeIconUrl(iconDataUri) ? iconDataUri : "",
    isDefault: Boolean(raw.isDefault || raw.default || raw.selected),
  };
}

function normalizeEnginesList(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const eng = normalizeEngine(item);
    if (!eng || !eng.name) continue;
    const key = eng.id || eng.name;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(eng);
  }
  return out;
}

function resolveCurrentEngine(engines, currentRaw) {
  const cur = normalizeEngine(currentRaw);
  if (cur) {
    const matched = engines.find(
      (e) => (cur.id && e.id === cur.id) || (cur.name && e.name === cur.name)
    );
    return matched || cur;
  }
  return engines.find((e) => e.isDefault) || engines[0] || { id: "", name: "Default Search", iconDataUri: "" };
}

function extractSuggestionText(item) {
  if (typeof item === "string") return item.trim();
  if (item && typeof item === "object") {
    return String(item.text || item.value || item.title || item.label || "").trim();
  }
  return "";
}

function normalizeSuggestionsPayload(payload) {
  const groups = [];
  const remoteRaw = Array.isArray(payload?.remote) ? payload.remote : [];
  const localRaw = Array.isArray(payload?.local) ? payload.local : [];
  const placesRaw = Array.isArray(payload?.places) ? payload.places : [];

  const seenRemote = new Set();
  const remoteItems = [];
  for (const entry of remoteRaw) {
    const text = extractSuggestionText(entry);
    if (!text) continue;
    const lower = text.toLowerCase();
    if (seenRemote.has(lower)) continue;
    seenRemote.add(lower);
    remoteItems.push({
      kind: "suggestion",
      title: text,
      query: text,
      url: "",
      icon: "",
      sourceType: "suggestion",
    });
  }

  const seenLocal = new Set();
  const localItems = [];
  for (const entry of localRaw) {
    const text = extractSuggestionText(entry);
    if (!text) continue;
    const lower = text.toLowerCase();
    if (seenLocal.has(lower)) continue;
    seenLocal.add(lower);
    localItems.push({
      kind: "history",
      title: text,
      query: text,
      url: "",
      icon: "",
      sourceType: "form-history",
    });
  }

  const seenPlaces = new Set();
  const placesItems = [];
  for (const entry of placesRaw) {
    if (!entry || typeof entry !== "object") continue;
    const url = String(entry.url || "").trim();
    const title = String(entry.title || url).trim();
    if (!url && !title) continue;
    const dedupeKey = url || title.toLowerCase();
    if (seenPlaces.has(dedupeKey)) continue;
    seenPlaces.add(dedupeKey);
    const icon = String(entry.icon || entry.iconDataUri || entry.favicon || "");
    placesItems.push({
      kind: "places",
      title,
      query: url || title,
      url,
      icon: isSafeIconUrl(icon) ? icon : "",
      sourceType: String(entry.type || (entry.isBookmark ? "bookmark" : "history")),
    });
  }

  if (remoteItems.length) {
    groups.push({ label: "Search Suggestions", kind: "suggestion", items: remoteItems.slice(0, 5) });
  }
  if (localItems.length) {
    groups.push({ label: "Form History", kind: "history", items: localItems });
  }
  if (placesItems.length) {
    groups.push({ label: "Bookmarks & History", kind: "places", items: placesItems });
  }
  return groups;
}

function renderFaviconOrFallback(doc, iconUrl, iconClass, makeFallback) {
  const wrap = createEl(doc, "span", { className: `${iconClass}-wrap` });
  const fallback = makeFallback(doc, `${iconClass}-fallback`);
  if (isSafeIconUrl(iconUrl)) {
    const img = createEl(doc, "img", {
      className: iconClass,
      src: iconUrl,
      alt: "",
    });
    fallback.hidden = true;
    img.addEventListener("error", () => {
      img.hidden = true;
      fallback.hidden = false;
    });
    wrap.appendChild(img);
  }
  wrap.appendChild(fallback);
  return wrap;
}

/**
 * Mounts the standalone Mozaika Home search pill + live suggestions dropdown.
 *
 * @param {HTMLElement} containerEl Target mount element (#mozaika-search-mount)
 * @param {{ request: Function, subscribe: Function }} bridge Host IPC bridge
 * @param {{ engines?: Array, currentEngine?: Object|string }} [initialData]
 */
export function mountSearchBar(containerEl, bridge, initialData = {}) {
  if (!containerEl) {
    throw new Error("mountSearchBar requires a valid containerEl");
  }

  const doc = containerEl.ownerDocument || document;
  const win = doc.defaultView || window;

  let destroyed = false;
  let engines = normalizeEnginesList(initialData?.engines);
  let currentEngine = resolveCurrentEngine(engines, initialData?.currentEngine);
  const onBeforeNavigate =
    typeof initialData?.onBeforeNavigate === "function" ? initialData.onBeforeNavigate : null;
  const onDropdownToggle =
    typeof initialData?.onDropdownToggle === "function" ? initialData.onDropdownToggle : null;
  const getHomeItems =
    typeof initialData?.getHomeItems === "function" ? initialData.getHomeItems : null;
  const isWidget = Boolean(initialData?.isWidget);
  let showQuickStrip = initialData?.showQuickStrip !== false;

  let dropdownOpen = false;
  let engineMenuOpen = false;
  let flatItems = [];
  let rowElements = [];
  let activeIndex = -1;
  let typedQueryBeforeArrow = "";
  let debounceTimer = null;
  let latestQuerySeq = 0;
  let lastRenderedQuery = "";
  let cachedGroups = [];
  let cachedQuickStrip = [];

  containerEl.replaceChildren();

  // Engine selector button & menu
  const engineIconHost = createEl(doc, "span", { className: "mozaika-search-engine-icon-host" });
  const engineChevron = makeChevronSvg(doc, "mozaika-search-engine-chevron");
  const engineBtn = createEl(
    doc,
    "button",
    {
      id: "mozaika-search-engine-btn",
      className: "mozaika-search-engine-btn",
      type: "button",
      "aria-haspopup": "listbox",
      "aria-expanded": "false",
      "aria-controls": "mozaika-search-engine-menu",
      "aria-label": `Search engine: ${currentEngine.name}`,
      title: `Search with ${currentEngine.name}`,
    },
    [engineIconHost, engineChevron]
  );

  const engineMenu = createEl(doc, "div", {
    id: "mozaika-search-engine-menu",
    className: "mozaika-search-engine-menu",
    role: "listbox",
    "aria-label": "Search engines",
    hidden: true,
  });

  const engineWrap = createEl(
    doc,
    "div",
    { className: "mozaika-search-engine-wrap" },
    [engineBtn, engineMenu]
  );

  // Search input (type="text" + inputmode="search" avoids Gecko's duplicate native clear button)
  const input = createEl(doc, "input", {
    id: "mozaika-search-input",
    className: "mozaika-search-input",
    type: "text",
    inputmode: "search",
    placeholder: "Search the web or history...",
    autocomplete: "off",
    spellcheck: "false",
    role: "combobox",
    "aria-autocomplete": "list",
    "aria-expanded": "false",
    "aria-controls": "mozaika-search-dropdown",
    "aria-label": "Search the web or history",
  });

  const clearBtn = createEl(
    doc,
    "button",
    {
      id: "mozaika-search-clear-btn",
      className: "mozaika-search-clear-btn",
      type: "button",
      "aria-label": "Clear search",
      title: "Clear search",
      hidden: true,
    },
    [makeClearSvg(doc, "mozaika-search-btn-icon")]
  );

  const submitBtn = createEl(
    doc,
    "button",
    {
      id: "mozaika-search-submit-btn",
      className: "mozaika-search-submit-btn",
      type: "button",
      "aria-label": "Search",
      title: "Search",
    },
    [makeSearchSvg(doc, "mozaika-search-btn-icon")]
  );

  const pill = createEl(
    doc,
    "div",
    { className: "mozaika-home-search-pill" },
    [engineWrap, input, clearBtn, submitBtn]
  );

  const dropdown = createEl(doc, "div", {
    id: "mozaika-search-dropdown",
    className: "mozaika-search-dropdown",
    role: "listbox",
    "aria-label": "Search suggestions",
    hidden: true,
  });

  const searchStack = createEl(
    doc,
    "div",
    { className: "mozaika-search-stack" },
    [pill, dropdown]
  );

  containerEl.appendChild(searchStack);

  function renderEngineButton() {
    engineIconHost.replaceChildren(
      renderFaviconOrFallback(doc, currentEngine.iconDataUri, "mozaika-search-engine-icon", makeSearchSvg)
    );
    engineBtn.setAttribute("aria-label", `Search engine: ${currentEngine.name}`);
    engineBtn.setAttribute("title", `Search with ${currentEngine.name}`);
    input.setAttribute("placeholder", currentEngine?.name && currentEngine.id
      ? `Search with ${currentEngine.name} or type URL...`
      : "Search the web or history...");
  }

  function renderEngineMenu() {
    engineMenu.replaceChildren();
    if (!engines.length) {
      const empty = createEl(doc, "div", {
        className: "mozaika-search-engine-empty",
        textContent: "No search engines available",
      });
      engineMenu.appendChild(empty);
      return;
    }

    for (const eng of engines) {
      const isSelected =
        (currentEngine.id && eng.id === currentEngine.id) ||
        (currentEngine.name && eng.name === currentEngine.name);
      const option = createEl(
        doc,
        "button",
        {
          type: "button",
          className: `mozaika-search-engine-option${isSelected ? " active" : ""}`,
          role: "option",
          "aria-selected": isSelected ? "true" : "false",
          dataset: {
            engineId: eng.id,
            engineName: eng.name,
          },
        },
        [
          renderFaviconOrFallback(
            doc,
            eng.iconDataUri,
            "mozaika-search-engine-option-icon",
            makeSearchSvg
          ),
          createEl(doc, "span", {
            className: "mozaika-search-engine-option-name",
            textContent: eng.name,
          }),
          isSelected
            ? makeCheckSvg(doc, "mozaika-search-engine-check")
            : null,
        ]
      );

      option.addEventListener("mousedown", (e) => e.preventDefault());
      option.addEventListener("click", () => {
        selectEngine(eng);
      });
      engineMenu.appendChild(option);
    }
  }

  function syncWidgetDropdownDirection() {
    if (!isWidget || !containerEl.dataset) return;
    try {
      const rect = typeof pill.getBoundingClientRect === "function" ? pill.getBoundingClientRect() : null;
      const vh = win.innerHeight || 900;
      if (!rect || rect.height <= 0) {
        containerEl.dataset.dropdownDirection = "down";
        dropdown.style?.removeProperty?.("--mozaika-search-dd-max-h");
        return;
      }
      const pageEl = containerEl.closest?.(".mozaika-home-page");
      const pageRect = typeof pageEl?.getBoundingClientRect === "function" ? pageEl.getBoundingClientRect() : null;
      const topBound =
        pageRect && pageRect.height > 0 ? Math.max(8, pageRect.top + 6) : 12;
      const bottomBound =
        pageRect && pageRect.height > 0 ? Math.min(vh - 8, pageRect.bottom - 6) : vh - 12;

      const spaceAbove = Math.max(0, rect.top - topBound);
      const spaceBelow = Math.max(0, bottomBound - rect.bottom);

      // Top and middle positions ALWAYS open downward below the pill; low positions open upward above the pill.
      const openUp = spaceBelow < 260 && spaceAbove > spaceBelow;
      containerEl.dataset.dropdownDirection = openUp ? "up" : "down";

      const available = (openUp ? spaceAbove : spaceBelow) - 10;
      const maxH = Math.max(120, Math.min(420, Math.floor(available)));
      dropdown.style?.setProperty?.("--mozaika-search-dd-max-h", `${maxH}px`);
    } catch (_) {
      containerEl.dataset.dropdownDirection = "down";
      dropdown.style?.removeProperty?.("--mozaika-search-dd-max-h");
    }
  }

  function setEngineMenuOpen(open) {
    engineMenuOpen = Boolean(open);
    engineMenu.hidden = !engineMenuOpen;
    engineMenu.classList.toggle("open", engineMenuOpen);
    engineBtn.setAttribute("aria-expanded", engineMenuOpen ? "true" : "false");
    if (engineMenuOpen) {
      closeDropdown();
      syncWidgetDropdownDirection();
      renderEngineMenu();
    }
    onDropdownToggle?.(dropdownOpen || engineMenuOpen);
  }

  async function selectEngine(eng) {
    if (!eng || destroyed) return;
    currentEngine = eng;
    renderEngineButton();
    setEngineMenuOpen(false);
    input.focus();

    if (typeof bridge?.request === "function") {
      try {
        const res = await bridge.request("SetSearchEngine", {
          engineId: eng.id,
          engineName: eng.name,
          id: eng.id,
          name: eng.name,
        });
        if (!destroyed && res) {
          updateEngines({
            engines: res.engines || engines,
            currentEngine: res.currentEngine || eng,
          });
        }
      } catch (err) {
        console.warn("[MozaikaSearch] SetSearchEngine failed:", err);
      }
    }

    const q = input.value.trim();
    if (q) {
      lastRenderedQuery = "";
      fetchSuggestions(q);
    }
  }

  function updateEngines(payload) {
    if (destroyed || !payload) return;
    const nextList = normalizeEnginesList(payload.engines ?? payload);
    if (nextList.length) {
      engines = nextList;
    }
    if (payload.currentEngine !== undefined || nextList.length) {
      currentEngine = resolveCurrentEngine(engines, payload.currentEngine ?? currentEngine);
    }
    renderEngineButton();
    if (engineMenuOpen) {
      renderEngineMenu();
    }
  }

  function updateActiveRow(nextIndex, { syncInput = false } = {}) {
    activeIndex = nextIndex;
    for (let i = 0; i < rowElements.length; i++) {
      const row = rowElements[i];
      const active = i === activeIndex;
      row.classList.toggle("active", active);
      row.setAttribute("aria-selected", active ? "true" : "false");
    }
    if (activeIndex >= 0 && rowElements[activeIndex]) {
      const activeRow = rowElements[activeIndex];
      input.setAttribute("aria-activedescendant", activeRow.id);
      activeRow.scrollIntoView({ block: "nearest" });
    } else {
      input.removeAttribute("aria-activedescendant");
    }
    if (syncInput) {
      if (activeIndex >= 0 && flatItems[activeIndex]) {
        const nextVal =
          flatItems[activeIndex].url ||
          flatItems[activeIndex].query ||
          flatItems[activeIndex].title ||
          typedQueryBeforeArrow;
        input.value = nextVal;
        clearBtn.hidden = !nextVal.length;
        try {
          input.setSelectionRange?.(nextVal.length, nextVal.length);
        } catch (_) {}
      } else {
        input.value = typedQueryBeforeArrow;
        clearBtn.hidden = !typedQueryBeforeArrow.length;
        try {
          input.setSelectionRange?.(typedQueryBeforeArrow.length, typedQueryBeforeArrow.length);
        } catch (_) {}
      }
    }
  }

  function runBottomLiftFlip(updateFn) {
    const isBottom =
      !isWidget && doc.documentElement?.getAttribute?.("data-search-position") === "bottom";
    const reduced =
      typeof win.matchMedia === "function" &&
      win.matchMedia("(prefers-reduced-motion: reduce)")?.matches;
    const canMeasure = isBottom && !reduced && typeof pill.getBoundingClientRect === "function";
    const beforeTop = canMeasure ? pill.getBoundingClientRect().top : 0;
    const wasHidden = dropdown.hidden;

    updateFn();

    if (!canMeasure || !containerEl.isConnected) return;
    const afterTop = pill.getBoundingClientRect().top;
    const dy = beforeTop - afterTop;
    if (Math.abs(dy) > 1 && typeof pill.animate === "function") {
      try {
        pill.animate(
          [{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }],
          { duration: 220, easing: "cubic-bezier(0.2, 0.85, 0.32, 1)" }
        );
      } catch (_) {}
    }
    if (wasHidden && !dropdown.hidden && typeof dropdown.animate === "function") {
      try {
        dropdown.animate(
          [
            { opacity: 0, transform: "translateY(14px)" },
            { opacity: 1, transform: "translateY(0)" },
          ],
          { duration: 190, easing: "cubic-bezier(0.2, 0.85, 0.32, 1)" }
        );
      } catch (_) {}
    }
  }

  function closeDropdown() {
    if (!dropdownOpen && dropdown.hidden) {
      updateActiveRow(-1);
      onDropdownToggle?.(engineMenuOpen);
      return;
    }
    runBottomLiftFlip(() => {
      dropdownOpen = false;
      dropdown.hidden = true;
      dropdown.classList.remove("open");
      input.setAttribute("aria-expanded", "false");
      if (containerEl.dataset) {
        delete containerEl.dataset.dropdownOpen;
      }
      doc.documentElement?.removeAttribute?.("data-search-suggestions-open");
      updateActiveRow(-1);
    });
    onDropdownToggle?.(engineMenuOpen);
  }

  function openDropdown() {
    if (!flatItems.length || !input.value.trim()) {
      closeDropdown();
      return;
    }
    syncWidgetDropdownDirection();
    runBottomLiftFlip(() => {
      dropdownOpen = true;
      dropdown.hidden = false;
      dropdown.classList.add("open");
      input.setAttribute("aria-expanded", "true");
      if (containerEl.dataset) {
        containerEl.dataset.dropdownOpen = "true";
      }
      doc.documentElement?.setAttribute?.("data-search-suggestions-open", "true");
    });
    onDropdownToggle?.(true);
  }

  function createSuggestionRowIcon(item) {
    if (item.kind === "direct") {
      return makeGlobeSvg(doc, "mozaika-search-suggestion-glyph");
    }
    if (item.kind === "places") {
      const makeFallback = item.sourceType === "bookmark" ? makeBookmarkSvg : makeGlobeSvg;
      return renderFaviconOrFallback(doc, item.icon, "mozaika-search-suggestion-favicon", makeFallback);
    }
    if (item.kind === "history") {
      return makeHistorySvg(doc, "mozaika-search-suggestion-glyph");
    }
    return makeSearchSvg(doc, "mozaika-search-suggestion-glyph");
  }

  function createQuickChipIcon(item) {
    const fallbackFn =
      item.quickKind === "tab"
        ? makeTabSvg
        : item.quickKind === "pinned"
          ? makePinSvg
          : item.quickKind === "home"
            ? makeHomeMiniSvg
            : makeBookmarkSvg;
    return renderFaviconOrFallback(doc, item.icon, "mozaika-search-quick-favicon", fallbackFn);
  }

  function renderDropdown(groups, quickItems = []) {
    const hasGroups = Array.isArray(groups) && groups.some((g) => g?.items?.length);
    const hasQuick = showQuickStrip && Array.isArray(quickItems) && quickItems.length > 0;
    if ((!hasGroups && !hasQuick) || !input.value.trim()) {
      dropdown.replaceChildren();
      flatItems = [];
      rowElements = [];
      activeIndex = -1;
      input.removeAttribute("aria-activedescendant");
      closeDropdown();
      return;
    }

    syncWidgetDropdownDirection();
    runBottomLiftFlip(() => {
      dropdown.replaceChildren();
      flatItems = [];
      rowElements = [];
      activeIndex = -1;
      input.removeAttribute("aria-activedescendant");

      let optIdx = 0;
      for (const group of groups || []) {
        if (!group.items?.length) continue;
        const groupEl = createEl(doc, "div", {
          className: "mozaika-search-group",
          dataset: { kind: group.kind },
        });
        groupEl.appendChild(
          createEl(doc, "div", {
            className: "mozaika-search-group-label",
            textContent: group.label,
          })
        );

        for (const item of group.items) {
          const idx = optIdx++;
          const rowId = `mozaika-search-opt-${idx}`;
          const bodyChildren = [
            createEl(doc, "span", {
              className: "mozaika-search-suggestion-title",
              textContent: item.title,
            }),
          ];
          if (item.url) {
            bodyChildren.push(
              createEl(doc, "span", {
                className: "mozaika-search-suggestion-url",
                textContent: item.url,
              })
            );
          }

          const kindBadge =
            item.kind === "direct"
              ? "Visit"
              : item.kind === "places"
                ? item.sourceType === "bookmark"
                  ? "Bookmark"
                  : "History"
                : item.kind === "history"
                  ? "Recent"
                  : "";

          const row = createEl(
            doc,
            "div",
            {
              id: rowId,
              className: "mozaika-search-suggestion",
              role: "option",
              "aria-selected": "false",
              dataset: {
                kind: item.kind,
                index: idx,
              },
            },
            [
              createEl(doc, "span", { className: "mozaika-search-suggestion-icon" }, [
                createSuggestionRowIcon(item),
              ]),
              createEl(doc, "span", { className: "mozaika-search-suggestion-body" }, bodyChildren),
              kindBadge
                ? createEl(doc, "span", {
                    className: "mozaika-search-suggestion-kind",
                    textContent: kindBadge,
                  })
                : null,
            ]
          );

          row.addEventListener("mouseenter", () => {
            updateActiveRow(idx);
          });
          row.addEventListener("mousedown", (e) => {
            e.preventDefault();
          });
          row.addEventListener("click", (e) => {
            const disposition = e.ctrlKey || e.metaKey || e.shiftKey ? "tab" : "current";
            activateItem(item, disposition);
          });
          row.addEventListener("auxclick", (e) => {
            if (e.button === 1) {
              e.preventDefault();
              activateItem(item, "tab");
            }
          });

          flatItems.push(item);
          rowElements.push(row);
          groupEl.appendChild(row);
        }
        dropdown.appendChild(groupEl);
      }

      // Horizontal Quick-Access Strip RIGHT BELOW search suggestions (Pinned, Open Tabs, Bookmarks & Home)
      if (hasQuick) {
        const stripSection = createEl(doc, "div", {
          className: "mozaika-search-quick-section",
          dataset: { kind: "quick-strip" },
        });
        stripSection.appendChild(
          createEl(doc, "div", {
            className: "mozaika-search-group-label",
            textContent: "Pinned, Tabs, Bookmarks & Home",
          })
        );
        const stripRow = createEl(doc, "div", {
          className: "mozaika-search-quick-strip",
          role: "group",
          "aria-label": "Pinned, tabs, bookmarks and Home shortcuts",
        });

        const badgeLabels = {
          tab: "Tab",
          pinned: "Pinned",
          home: "Home",
          bookmark: "Bookmark",
        };

        for (const qItem of quickItems) {
          const idx = optIdx++;
          const chipId = `mozaika-search-opt-${idx}`;
          const chip = createEl(
            doc,
            "button",
            {
              id: chipId,
              type: "button",
              className: "mozaika-search-quick-chip",
              role: "option",
              "aria-selected": "false",
              title: qItem.url ? `${qItem.title} — ${qItem.url}` : qItem.title,
              dataset: {
                kind: "quick",
                quickKind: qItem.quickKind,
                index: idx,
              },
            },
            [
              createEl(doc, "span", { className: "mozaika-search-quick-icon" }, [
                createQuickChipIcon(qItem),
              ]),
              createEl(doc, "span", {
                className: "mozaika-search-quick-title",
                textContent: qItem.title,
              }),
              createEl(doc, "span", {
                className: `mozaika-search-quick-badge kind-${qItem.quickKind}`,
                textContent: badgeLabels[qItem.quickKind] || "Saved",
              }),
            ]
          );

          chip.addEventListener("mouseenter", () => {
            updateActiveRow(idx);
          });
          chip.addEventListener("mousedown", (e) => {
            e.preventDefault();
          });
          chip.addEventListener("click", (e) => {
            const disposition = e.ctrlKey || e.metaKey || e.shiftKey ? "tab" : "current";
            activateItem(qItem, disposition);
          });
          chip.addEventListener("auxclick", (e) => {
            if (e.button === 1) {
              e.preventDefault();
              activateItem(qItem, "tab");
            }
          });

          flatItems.push(qItem);
          rowElements.push(chip);
          stripRow.appendChild(chip);
        }

        stripSection.appendChild(stripRow);
        dropdown.appendChild(stripSection);
      }

      if (flatItems.length) {
        dropdownOpen = true;
        dropdown.hidden = false;
        dropdown.classList.add("open");
        input.setAttribute("aria-expanded", "true");
        if (containerEl.dataset) {
          containerEl.dataset.dropdownOpen = "true";
        }
        doc.documentElement?.setAttribute?.("data-search-suggestions-open", "true");
      }
    });
    if (flatItems.length) {
      onDropdownToggle?.(true);
    }
  }

  async function fetchSuggestions(query) {
    if (destroyed) return;
    const trimmed = String(query || "").trim();
    if (!trimmed) {
      cachedGroups = [];
      cachedQuickStrip = [];
      lastRenderedQuery = "";
      renderDropdown([], []);
      return;
    }

    if (typeof bridge?.request !== "function") {
      const localQuick = buildQuickAccessStripItems(trimmed, [], getHomeItems?.() || []);
      cachedGroups = [];
      cachedQuickStrip = localQuick;
      renderDropdown([], localQuick);
      return;
    }

    const seq = ++latestQuerySeq;
    try {
      const res = await bridge.request("GetSearchSuggestions", {
        searchString: trimmed,
        engineName: currentEngine?.name || "",
        engineId: currentEngine?.id || "",
      });

      if (destroyed || seq !== latestQuerySeq) return;
      if (input.value.trim() !== trimmed) return;
      if (doc.activeElement !== input) return;

      const groups = normalizeSuggestionsPayload(res);
      const directUrl = resolveDirectUrl(trimmed);
      if (directUrl) {
        groups.unshift({
          label: "Go to Site",
          kind: "direct",
          items: [
            {
              kind: "direct",
              title: trimmed,
              query: directUrl,
              url: directUrl,
              icon: "",
              sourceType: "direct",
            },
          ],
        });
      }
      const quickItems = buildQuickAccessStripItems(
        trimmed,
        Array.isArray(res?.quickAccess) ? res.quickAccess : [],
        getHomeItems?.() || []
      );
      cachedGroups = groups;
      cachedQuickStrip = quickItems;
      lastRenderedQuery = `${currentEngine?.id || currentEngine?.name || ""}:${trimmed}`;
      renderDropdown(groups, quickItems);
    } catch (err) {
      if (!destroyed && seq === latestQuerySeq) {
        console.warn("[MozaikaSearch] GetSearchSuggestions error:", err);
        const fallbackQuick = buildQuickAccessStripItems(trimmed, [], getHomeItems?.() || []);
        cachedGroups = [];
        cachedQuickStrip = fallbackQuick;
        renderDropdown([], fallbackQuick);
      }
    }
  }

  async function submitQuery(queryText, disposition = "current") {
    const trimmed = String(queryText || "").trim();
    if (!trimmed || destroyed) return;
    closeDropdown();
    setEngineMenuOpen(false);
    const directUrl = resolveDirectUrl(trimmed);
    let launchOrigin = null;
    if (onBeforeNavigate) {
      try {
        launchOrigin = (await onBeforeNavigate({ disposition, pillEl: pill })) || null;
      } catch (_) {}
      if (destroyed) return;
    }
    if (typeof bridge?.request === "function") {
      try {
        await bridge.request("PerformSearch", {
          ...(directUrl ? { url: directUrl } : {}),
          query: trimmed,
          engineName: currentEngine?.name || "",
          engineId: currentEngine?.id || "",
          disposition,
          launchOrigin,
        });
      } catch (err) {
        console.warn("[MozaikaSearch] PerformSearch error:", err);
      }
    }
  }

  async function activateItem(item, disposition = "current") {
    if (!item || destroyed) return;
    closeDropdown();
    setEngineMenuOpen(false);

    // Clicking an Open Tab quick-access chip switches directly to that tab!
    if (item.kind === "quick" && item.quickKind === "tab" && typeof bridge?.request === "function") {
      try {
        await bridge.request("SwitchToTab", {
          tabId: item.tabId,
          url: item.url,
          workspaceId: item.workspaceId || "",
        });
        return;
      } catch (err) {
        console.warn("[MozaikaSearch] SwitchToTab fallback to URL:", err);
      }
    }

    if (item.url) {
      input.value = item.url;
      clearBtn.hidden = false;
      let launchOrigin = null;
      if (onBeforeNavigate) {
        try {
          launchOrigin = (await onBeforeNavigate({ disposition, pillEl: pill })) || null;
        } catch (_) {}
        if (destroyed) return;
      }
      if (typeof bridge?.request === "function") {
        try {
          await bridge.request("PerformSearch", {
            url: item.url,
            query: item.url,
            engineName: currentEngine?.name || "",
            engineId: currentEngine?.id || "",
            disposition,
            launchOrigin,
          });
        } catch (err) {
          console.warn("[MozaikaSearch] PerformSearch (URL) error:", err);
        }
      }
      return;
    }

    const q = item.query || item.title;
    input.value = q;
    clearBtn.hidden = !q;
    await submitQuery(q, disposition);
  }

  function clearSearch() {
    if (debounceTimer) {
      win.clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    latestQuerySeq++;
    input.value = "";
    typedQueryBeforeArrow = "";
    clearBtn.hidden = true;
    cachedGroups = [];
    lastRenderedQuery = "";
    closeDropdown();
    input.focus();
  }

  // Event handlers
  const onInput = () => {
    const val = input.value;
    typedQueryBeforeArrow = val;
    clearBtn.hidden = !val.length;
    updateActiveRow(-1);
    if (debounceTimer) {
      win.clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    const trimmed = val.trim();
    if (!trimmed) {
      latestQuerySeq++;
      cachedGroups = [];
      lastRenderedQuery = "";
      closeDropdown();
      return;
    }
    debounceTimer = win.setTimeout(() => {
      debounceTimer = null;
      fetchSuggestions(trimmed);
    }, SUGGESTION_DEBOUNCE_MS);
  };

  const onInputFocus = () => {
    if (engineMenuOpen) setEngineMenuOpen(false);
    const trimmed = input.value.trim();
    if (!trimmed) return;
    const cacheKey = `${currentEngine?.id || currentEngine?.name || ""}:${trimmed}`;
    if (lastRenderedQuery === cacheKey && (cachedGroups.length || cachedQuickStrip.length)) {
      renderDropdown(cachedGroups, cachedQuickStrip);
    } else {
      fetchSuggestions(trimmed);
    }
  };

  const onInputKeyDown = (e) => {
    if (e.key === "Tab" && dropdownOpen && flatItems.length && !e.shiftKey) {
      const candidate = activeIndex >= 0 ? flatItems[activeIndex] : flatItems[0];
      const completion = candidate?.query || candidate?.title || "";
      if (completion && completion.toLowerCase() !== input.value.trim().toLowerCase()) {
        e.preventDefault();
        input.value = completion;
        typedQueryBeforeArrow = completion;
        clearBtn.hidden = !completion.length;
        try {
          input.setSelectionRange?.(completion.length, completion.length);
        } catch (_) {}
        fetchSuggestions(completion);
        return;
      }
    }

    if (e.key === "ArrowDown") {
      if (!dropdownOpen) {
        const trimmed = input.value.trim();
        if (trimmed) {
          e.preventDefault();
          fetchSuggestions(trimmed);
        }
        return;
      }
      if (flatItems.length) {
        e.preventDefault();
        const next = activeIndex < flatItems.length - 1 ? activeIndex + 1 : -1;
        updateActiveRow(next, { syncInput: true });
      }
      return;
    }

    if (e.key === "ArrowUp") {
      if (dropdownOpen && flatItems.length) {
        e.preventDefault();
        const prev =
          activeIndex > 0 ? activeIndex - 1 : activeIndex === 0 ? -1 : flatItems.length - 1;
        updateActiveRow(prev, { syncInput: true });
      }
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      const disposition = e.ctrlKey || e.metaKey || e.shiftKey ? "tab" : "current";
      if (dropdownOpen && activeIndex >= 0 && flatItems[activeIndex]) {
        activateItem(flatItems[activeIndex], disposition);
      } else {
        submitQuery(input.value, disposition);
      }
      return;
    }

    if (e.key === "Escape") {
      if (engineMenuOpen) {
        e.preventDefault();
        setEngineMenuOpen(false);
      } else if (dropdownOpen) {
        e.preventDefault();
        closeDropdown();
      } else if (input.value) {
        e.preventDefault();
        clearSearch();
      } else {
        e.preventDefault();
        input.blur?.();
      }
    }
  };

  const onEngineBtnClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setEngineMenuOpen(!engineMenuOpen);
  };

  const onEngineBtnKeyDown = (e) => {
    if (e.key === "Escape" && engineMenuOpen) {
      e.preventDefault();
      setEngineMenuOpen(false);
      engineBtn.focus();
    } else if (e.key === "ArrowDown" && !engineMenuOpen) {
      e.preventDefault();
      setEngineMenuOpen(true);
      engineMenu.querySelector(".mozaika-search-engine-option")?.focus();
    }
  };

  const onEngineMenuKeyDown = (e) => {
    const opts = Array.from(engineMenu.querySelectorAll(".mozaika-search-engine-option"));
    if (!opts.length) return;
    const idx = opts.indexOf(doc.activeElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      opts[(idx + 1) % opts.length].focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      opts[(idx - 1 + opts.length) % opts.length].focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      setEngineMenuOpen(false);
      engineBtn.focus();
    }
  };

  const onClearClick = (e) => {
    e.preventDefault();
    clearSearch();
  };

  const onSubmitClick = (e) => {
    e.preventDefault();
    const disposition = e.ctrlKey || e.metaKey || e.shiftKey ? "tab" : "current";
    submitQuery(input.value, disposition);
  };

  let focusOutTimer = null;

  const onDocMouseDown = (e) => {
    if (!containerEl.contains(e.target)) {
      closeDropdown();
      setEngineMenuOpen(false);
    }
  };

  const onContainerFocusOut = (e) => {
    if (e.relatedTarget) {
      if (!containerEl.contains(e.relatedTarget)) {
        closeDropdown();
        setEngineMenuOpen(false);
      }
      return;
    }
    if (focusOutTimer) {
      win.clearTimeout(focusOutTimer);
    }
    focusOutTimer = win.setTimeout(() => {
      focusOutTimer = null;
      if (!destroyed && !containerEl.contains(doc.activeElement)) {
        closeDropdown();
        setEngineMenuOpen(false);
      }
    }, 0);
  };

  input.addEventListener("input", onInput);
  input.addEventListener("focus", onInputFocus);
  input.addEventListener("keydown", onInputKeyDown);
  engineBtn.addEventListener("click", onEngineBtnClick);
  engineBtn.addEventListener("keydown", onEngineBtnKeyDown);
  engineMenu.addEventListener("keydown", onEngineMenuKeyDown);
  clearBtn.addEventListener("click", onClearClick);
  submitBtn.addEventListener("click", onSubmitClick);
  containerEl.addEventListener("focusout", onContainerFocusOut);
  doc.addEventListener("mousedown", onDocMouseDown);

  let unsubBridge = null;
  if (typeof bridge?.subscribe === "function") {
    unsubBridge = bridge.subscribe((evOrType, maybeData) => {
      const type = typeof evOrType === "string" ? evOrType : evOrType?.type;
      const data = typeof evOrType === "string" ? maybeData : evOrType?.data;
      if (type === "EnginesUpdated" && data) {
        updateEngines(data);
      }
    });
  }

  renderEngineButton();

  return {
    focus() {
      input.focus();
    },
    closeDropdown() {
      closeDropdown();
      setEngineMenuOpen(false);
    },
    updateEngines(payload) {
      updateEngines(payload);
    },
    setEngines(nextEngines, nextCurrentEngine) {
      updateEngines({ engines: nextEngines, currentEngine: nextCurrentEngine });
    },
    setShowQuickStrip(enabled) {
      showQuickStrip = Boolean(enabled);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (debounceTimer) {
        win.clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      if (focusOutTimer) {
        win.clearTimeout(focusOutTimer);
        focusOutTimer = null;
      }
      input.removeEventListener("input", onInput);
      input.removeEventListener("focus", onInputFocus);
      input.removeEventListener("keydown", onInputKeyDown);
      engineBtn.removeEventListener("click", onEngineBtnClick);
      engineBtn.removeEventListener("keydown", onEngineBtnKeyDown);
      engineMenu.removeEventListener("keydown", onEngineMenuKeyDown);
      clearBtn.removeEventListener("click", onClearClick);
      submitBtn.removeEventListener("click", onSubmitClick);
      containerEl.removeEventListener("focusout", onContainerFocusOut);
      doc.removeEventListener("mousedown", onDocMouseDown);
      if (typeof unsubBridge === "function") {
        try {
          unsubBridge();
        } catch (_) {}
      }
      if (containerEl.dataset) {
        delete containerEl.dataset.dropdownOpen;
      }
      doc.documentElement?.removeAttribute?.("data-search-suggestions-open");
      containerEl.replaceChildren();
    },
  };
}
