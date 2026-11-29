// =============================================================================
// Mozaika Browser — Zen-Style Material You Floating Search Bar & Google Lens
// Primary Search Bar, Live Suggestions, Google Lens Visual Search & Circle to Search
// =============================================================================

(function () {
  "use strict";

  const win = typeof window !== "undefined" ? window : globalThis;

  if (win.gMozaikaPalette && typeof win.gMozaikaPalette.destroy === "function") {
    try {
      win.gMozaikaPalette.destroy();
    } catch (e) {
      console.warn("[Mozaika Floating Search] Cleanup warning:", e);
    }
  }

  class MozaikaFloatingSearch {
    constructor(targetWin) {
      this.win = targetWin;
      this.doc = targetWin.document;
      this.isOpen = false;
      this.isLensOpen = false;
      this.selectedIndex = 0;
      this.filteredItems = [];
      this.activeLensImage = null;
      this._debounceTimer = null;
      this._lastQuery = "";
      this._userTypedQuery = "";
      this._isArrowPreviewing = false;
      this._cachedBookmarks = [];
      this._cachedRecentPlaces = [];
      this._placesHistoryMatches = [];
      this._placesQuerySeq = 0;

      this._boundKeyDown = this.onKeyDown.bind(this);
      this._boundPaste = this.onPaste.bind(this);
      this.init();
    }

    setHTML(el, html) {
      if (!el) return;
      if (this.win.MozaikaDOM?.setHTML) {
        this.win.MozaikaDOM.setHTML(el, html);
      } else if (typeof el.replaceChildren === "function" && !html) {
        el.replaceChildren();
      }
    }

    createHTML(tag) {
      return typeof this.doc.createElementNS === "function"
        ? this.doc.createElementNS("http://www.w3.org/1999/xhtml", tag)
        : this.doc.createElement(tag);
    }

    getPrefBool(key, fallback = true) {
      try {
        if (this.win.Services?.prefs?.getBoolPref) {
          return this.win.Services.prefs.getBoolPref(key);
        }
      } catch (e) {}
      return fallback;
    }

    init() {
      this.createDOM();
      this.win.addEventListener("keydown", this._boundKeyDown, true);
      this.win.addEventListener("paste", this._boundPaste, true);
    }

    destroy() {
      this.win.removeEventListener("keydown", this._boundKeyDown, true);
      this.win.removeEventListener("paste", this._boundPaste, true);
      this.doc.getElementById("mozaika-cmd-palette-overlay")?.remove();
      this.doc.getElementById("mozaika-circle-search-overlay")?.remove();
      this.doc.getElementById("mozaika-circle-search-sheet")?.remove();
      this.doc.getElementById("mozaika-sheet-backdrop")?.remove();
    }

    createDOM() {
      const mainWindow = this.doc.getElementById("main-window") || this.doc.documentElement;
      if (this.doc.getElementById("mozaika-cmd-palette-overlay")) return;

      const overlay = this.createHTML("div");
      overlay.id = "mozaika-cmd-palette-overlay";
      overlay.hidden = true;
      overlay.setAttribute("hidden", "true");
      this.setHTML(
        overlay,
        `
        <div class="mozaika-floating-search-modal">
          <!-- Slate-Blue Unified Outer Container (Expands when suggestions appear) -->
          <div class="mozaika-search-outer-pill" id="mozaika-search-card">
            <!-- Top Search Row -->
            <div class="mozaika-search-pill-row">
              <!-- Left Inset Dark Capsule for Search Input -->
              <div class="mozaika-search-pill mozaika-search-inner-capsule">
                <!-- Iridescent Google "G" Icon -->
                <span class="mozaika-search-logo" title="Google Search">
                  <svg class="mozaika-google-g" viewBox="0 0 24 24" width="24" height="24">
                    <defs>
                      <linearGradient id="mozaika-g-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stop-color="#ffffff"/>
                        <stop offset="35%" stop-color="#eeddfc"/>
                        <stop offset="70%" stop-color="#c4b5fd"/>
                        <stop offset="100%" stop-color="#93c5fd"/>
                      </linearGradient>
                    </defs>
                    <path fill="url(#mozaika-g-grad)" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="url(#mozaika-g-grad)" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="url(#mozaika-g-grad)" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                    <path fill="url(#mozaika-g-grad)" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                  </svg>
                </span>

                <!-- Center Text Input -->
                <input id="mozaika-palette-input" type="text"
                       placeholder="Search Google or type a URL, or '>' for commands…"
                       autocomplete="off" spellcheck="false" />

                <!-- Right Actions inside Dark Capsule: Clear, Mic & Google Lens -->
                <div class="mozaika-search-inner-actions">
                  <button type="button" class="mozaika-search-action-btn mozaika-search-clear-btn" id="mozaika-palette-clear-btn" title="Clear search" hidden="true" style="display: none;">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                      <line x1="18" y1="6" x2="6" y2="18"></line>
                      <line x1="6" y1="6" x2="18" y2="18"></line>
                    </svg>
                  </button>

                  <button type="button" class="mozaika-search-action-btn" id="mozaika-search-mic-btn" title="Search by voice">
                    <svg viewBox="0 0 24 24" width="22" height="22">
                      <path fill="currentColor" d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z"/>
                    </svg>
                  </button>

                  <!-- Lens Wrapper with Anchored Popover -->
                  <div class="mozaika-search-lens-wrapper">
                    <button type="button" class="mozaika-search-action-btn" id="mozaika-search-lens-btn" title="Google Lens & Visual Search">
                      <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
                        <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/>
                        <path d="M19 8h-1.26l-.7-1.42A2 2 0 0 0 15.25 5.5h-6.5a2 2 0 0 0-1.79 1.08L6.26 8H5a3 3 0 0 0-3 3v6a3 3 0 0 0 3 3h7v-2H5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h2a1 1 0 0 0 .89-.55L9.12 7.5h5.76l1.23 2.95a1 1 0 0 0 .89.55H19a1 1 0 0 1 1 1v2h2v-2a3 3 0 0 0-3-3Z"/>
                        <circle cx="18" cy="18" r="2"/>
                      </svg>
                    </button>

                    <!-- Anchored Google Lens Popover Menu -->
                    <div class="mozaika-lens-popover mozaika-lens-panel" id="mozaika-lens-popover" style="display: none;">
                      <div id="mozaika-lens-panel" style="display:none;"></div>
                      <button type="button" class="mozaika-lens-popover-item" id="mozaika-lens-capture-action">
                        <span class="mozaika-lens-item-icon">
                          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                            <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/>
                            <path d="M19 8h-1.26l-.7-1.42A2 2 0 0 0 15.25 5.5h-6.5a2 2 0 0 0-1.79 1.08L6.26 8H5a3 3 0 0 0-3 3v6a3 3 0 0 0 3 3h7v-2H5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h2a1 1 0 0 0 .89-.55L9.12 7.5h5.76l1.23 2.95a1 1 0 0 0 .89.55H19a1 1 0 0 1 1 1v2h2v-2a3 3 0 0 0-3-3Z"/>
                            <circle cx="18" cy="18" r="2"/>
                          </svg>
                        </span>
                        <div class="mozaika-lens-item-text">
                          <div class="mozaika-lens-item-title">Search Screen with Google Lens</div>
                          <div class="mozaika-lens-item-sub">Capture webpage and search any object or text</div>
                        </div>
                      </button>
                      <!-- Backward compatibility & test suite alias -->
                      <button type="button" class="mozaika-lens-popover-item" id="mozaika-lens-circle-action" style="display:none;"></button>

                      <button type="button" class="mozaika-lens-popover-item" id="mozaika-lens-upload-action">
                        <span class="mozaika-lens-item-icon">
                          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                            <polyline points="17 8 12 3 7 8"/>
                            <line x1="12" y1="3" x2="12" y2="15"/>
                          </svg>
                        </span>
                        <div class="mozaika-lens-item-text">
                          <div class="mozaika-lens-item-title">Upload Image File</div>
                          <div class="mozaika-lens-item-sub">Choose a photo from your computer</div>
                        </div>
                      </button>

                      <button type="button" class="mozaika-lens-popover-item" id="mozaika-lens-paste-action">
                        <span class="mozaika-lens-item-icon">
                          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8">
                            <rect x="8" y="2" width="8" height="4" rx="1" ry="1"/>
                            <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>
                          </svg>
                        </span>
                        <div class="mozaika-lens-item-text">
                          <div class="mozaika-lens-item-title">Paste from Clipboard</div>
                          <div class="mozaika-lens-item-sub">Search copied image or screenshot (Ctrl+V)</div>
                        </div>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Right Circular Action Button (Search / Google Lens Sparkle) -->
              <button type="button" class="mozaika-search-submit-btn mozaika-search-sparkle-btn" id="mozaika-search-submit-btn" title="Search with Google / Google Lens">
                <svg viewBox="0 0 24 24" class="mozaika-search-sparkle-icon" width="22" height="22">
                  <path fill="currentColor" d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/>
                  <path fill="currentColor" d="M18.5 2.5l.8 1.8 1.8.8-1.8.8-.8 1.8-.8-1.8-1.8-.8 1.8-.8z"/>
                </svg>
              </button>
            </div>

            <!-- Quick Hub (Recent Apps & Bookmarks shown when query is empty) -->
            <div class="mozaika-floating-quick-hub" id="mozaika-floating-quick-hub" hidden="true" style="display: none;"></div>

            <!-- Connected Suggestions List inside the same outer container! -->
            <div class="mozaika-palette-list" id="mozaika-palette-list" style="display: none;"></div>

            <!-- Keyboard Hints Footer -->
            <div class="mozaika-palette-footer" id="mozaika-palette-footer" hidden="true" style="display: none;">
              <span class="mozaika-palette-footer-hint"><kbd>↑↓</kbd> Navigate &amp; fill</span>
              <span class="mozaika-palette-footer-hint"><kbd>↵</kbd> Open</span>
              <span class="mozaika-palette-footer-hint"><kbd>Shift+↵</kbd> Peek</span>
              <span class="mozaika-palette-footer-hint"><kbd>&gt;</kbd> Commands</span>
              <span class="mozaika-palette-footer-hint"><kbd>Esc</kbd> Close</span>
            </div>
          </div>

          <!-- Hidden fallback file input -->
          <input type="file" id="mozaika-lens-file-input" accept="image/*" style="display:none;" />
        </div>
        `
      );
      mainWindow.appendChild(overlay);

      overlay.addEventListener("mousedown", (e) => {
        // If clicking outside the lens popover and lens button, dismiss the popover
        if (
          this.isLensOpen &&
          !e.target?.closest?.("#mozaika-lens-popover") &&
          !e.target?.closest?.("#mozaika-search-lens-btn")
        ) {
          this.closeLensPopover();
        }
        if (e.target === overlay) {
          this.close();
        }
      });

      const input = overlay.querySelector("#mozaika-palette-input");
      const clearBtn = overlay.querySelector("#mozaika-palette-clear-btn");
      clearBtn?.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this._userTypedQuery = "";
        this._isArrowPreviewing = false;
        this.selectedIndex = 0;
        if (input) {
          input.value = "";
          input.focus?.();
        }
        this.handleInputChange("");
      });

      input?.addEventListener("input", () => {
        this._userTypedQuery = input.value;
        this._isArrowPreviewing = false;
        this.selectedIndex = 0;
        this.handleInputChange(input.value);
      });

      input?.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          if (this.filteredItems.length > 0) {
            this._isArrowPreviewing = true;
            this.selectedIndex = (this.selectedIndex + 1) % this.filteredItems.length;
            this.updateSelectionHighlight({ syncInput: true });
          }
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          if (this.filteredItems.length > 0) {
            this._isArrowPreviewing = true;
            this.selectedIndex =
              (this.selectedIndex - 1 + this.filteredItems.length) % this.filteredItems.length;
            this.updateSelectionHighlight({ syncInput: true });
          }
        } else if (e.key === "Enter") {
          e.preventDefault();
          this.executeSelected(e.shiftKey, input.value);
        } else if (e.key === "Escape") {
          e.preventDefault();
          if (this.isLensOpen) {
            this.closeLensPopover();
          } else if (this._isArrowPreviewing && input && input.value !== this._userTypedQuery) {
            input.value = this._userTypedQuery;
            this._isArrowPreviewing = false;
            this.selectedIndex = 0;
            this.updateSelectionHighlight({ syncInput: false });
          } else {
            this.close();
          }
        }
      });

      // Submit Button Click (Search if query present, or 1-click Google Circle to Search if empty)
      const submitBtn = overlay.querySelector("#mozaika-search-submit-btn");
      submitBtn?.addEventListener("click", () => {
        const query = input?.value?.trim() || "";
        if (query) {
          this.executeSelected(false, query);
        } else {
          this.startCircleToSearch();
        }
      });

      // Voice Search Mic Button
      const micBtn = overlay.querySelector("#mozaika-search-mic-btn");
      micBtn?.addEventListener("click", () => this.startVoiceSearch());

      // Google Lens Toggle Button (Anchored Popover)
      const lensBtn = overlay.querySelector("#mozaika-search-lens-btn");
      lensBtn?.addEventListener("click", (e) => {
        e.stopPropagation();
        this.toggleLensPopover();
      });

      // Popover Action 1: Search Screen with Google Lens (Full Screenshot)
      const captureAction = overlay.querySelector("#mozaika-lens-capture-action");
      captureAction?.addEventListener("click", () => {
        this.closeLensPopover();
        this.captureScreenAndSearchLens();
      });

      const circleAction = overlay.querySelector("#mozaika-lens-circle-action");
      circleAction?.addEventListener("click", () => {
        this.closeLensPopover();
        this.startCircleToSearch();
      });

      // Popover Action 2: Upload Image File (Native File Picker)
      const uploadAction = overlay.querySelector("#mozaika-lens-upload-action");
      uploadAction?.addEventListener("click", () => {
        this.closeLensPopover();
        this.openNativeFilePicker();
      });

      // Popover Action 3: Paste from Clipboard
      const pasteAction = overlay.querySelector("#mozaika-lens-paste-action");
      pasteAction?.addEventListener("click", async () => {
        this.closeLensPopover();
        await this.readImageFromClipboardAndSubmit();
      });

      // Hidden File Input Change Fallback
      const fileInput = overlay.querySelector("#mozaika-lens-file-input");
      fileInput?.addEventListener("change", (e) => {
        const file = e.target?.files?.[0];
        if (file) {
          this.submitToGoogleLens(file);
        }
      });
    }

    /* ========================================================================
       Google Lens Popover & Native File Picker
       ======================================================================== */

    isLensPopoverOpen() {
      const popover = this.doc.getElementById("mozaika-lens-popover");
      return !!popover && (popover.classList.contains("open") || popover.style.display === "flex");
    }

    isLensPanelOpen() {
      return this.isLensPopoverOpen();
    }

    openLensPopover() {
      const popover = this.doc.getElementById("mozaika-lens-popover");
      if (popover) {
        popover.classList.add("open");
        popover.style.display = "flex";
        this.isLensOpen = true;
        const card = this.doc.getElementById("mozaika-search-card");
        card?.classList.add("lens-open");
      }
    }

    openLensPanel() {
      this.openLensPopover();
    }

    closeLensPopover() {
      const popover = this.doc.getElementById("mozaika-lens-popover");
      if (popover) {
        popover.classList.remove("open");
        popover.style.display = "none";
        this.isLensOpen = false;
        const card = this.doc.getElementById("mozaika-search-card");
        card?.classList.remove("lens-open");
      }
    }

    closeLensPanel() {
      this.closeLensPopover();
    }

    toggleLensPopover() {
      if (this.isLensPopoverOpen()) {
        this.closeLensPopover();
      } else {
        this.openLensPopover();
      }
    }

    handleLoadedImage(fileOrBlob) {
      this.activeLensImage = fileOrBlob;
      this.openLensPopover();
    }

    clearLoadedImage() {
      this.activeLensImage = null;
    }

    openNativeFilePicker() {
      // Method A: In Gecko privileged chrome window, use nsIFilePicker
      if (this.win.Cc && this.win.Ci) {
        try {
          const fp = this.win.Cc["@mozilla.org/filepicker;1"].createInstance(
            this.win.Ci.nsIFilePicker
          );
          fp.init(
            this.win.browsingContext || this.win,
            "Select Image for Google Lens",
            this.win.Ci.nsIFilePicker.modeOpen
          );
          fp.appendFilters(this.win.Ci.nsIFilePicker.filterImages);
          fp.open(async (result) => {
            if (
              result === this.win.Ci.nsIFilePicker.returnOK ||
              result === this.win.Ci.nsIFilePicker.returnReplace
            ) {
              const file = fp.file;
              if (this.win.File && typeof this.win.File.createFromNsIFile === "function") {
                const domFile = await this.win.File.createFromNsIFile(file);
                this.submitToGoogleLens(domFile);
              } else if (this.win.IOUtils?.read) {
                const bytes = await this.win.IOUtils.read(file.path);
                const domFile = new this.win.File([bytes], file.leafName, {
                  type: "image/png",
                });
                this.submitToGoogleLens(domFile);
              } else {
                this.submitToGoogleLens(file);
              }
            }
          });
          return;
        } catch (e) {
          console.warn("[Mozaika Lens] nsIFilePicker fallback:", e);
        }
      }

      // Method B: Standard file input fallback
      const fileInput = this.doc.getElementById("mozaika-lens-file-input");
      if (fileInput) {
        fileInput.value = "";
        fileInput.click();
      }
    }

    async readImageFromClipboardAndSubmit() {
      try {
        if (this.win.navigator?.clipboard?.read) {
          const items = await this.win.navigator.clipboard.read();
          for (const item of items) {
            for (const type of item.types) {
              if (type.startsWith("image/")) {
                const blob = await item.getType(type);
                if (blob) {
                  this.submitToGoogleLens(blob);
                  return;
                }
              }
            }
          }
        }
      } catch (e) {
        console.warn("[Mozaika Lens] Clipboard read error:", e);
      }

      const input = this.doc.getElementById("mozaika-palette-input");
      if (input) {
        input.placeholder = "No image found on clipboard. Press Ctrl+V with a copied image.";
        this.win.setTimeout(() => {
          input.placeholder = "Search Google or type a URL, or '>' for commands…";
        }, 2500);
      }
    }

    /* ========================================================================
       1-Click Screen Capture to Google Lens (Visual Search Engine)
       ======================================================================== */

    async captureScreenAndSearchLens() {
      this.close();
      this.showLensToast("📸 Capturing webpage for Google Lens…");

      // Give browser a frame to dismiss the palette overlay cleanly
      await new Promise((r) => this.win.setTimeout(r, 60));

      try {
        const snapshotBlob = await this.captureFullPageViewport();
        if (snapshotBlob) {
          this.showLensToast("🔍 Searching with Google Lens…");
          await this.submitToGoogleLens(snapshotBlob);
        } else {
          this.showLensToast("⚠️ Screen capture unavailable on this page", 2500);
        }
      } catch (err) {
        console.warn("[Mozaika Lens] captureScreenAndSearchLens error:", err);
        this.showLensToast("⚠️ Failed to capture screen: " + (err.message || err), 2500);
      } finally {
        this.win.setTimeout(() => this.hideLensToast(), 1500);
      }
    }

    /* ========================================================================
       Google Circle to Search (Interactive Gesture Lasso & Embedded Results)
       ======================================================================== */

    async startCircleToSearch() {
      this.close();
      this.showLensToast("✨ Circle or tap anything to search…");

      // Give browser a frame to dismiss the palette overlay cleanly
      await new Promise((r) => this.win.setTimeout(r, 60));

      let snap = null;
      try {
        snap = await this.captureFullPageSnapshot();
      } catch (e) {
        console.warn("[Mozaika Circle to Search] Snapshot error:", e);
      } finally {
        this.hideLensToast();
      }

      const mainWindow = this.doc.getElementById("main-window") || this.doc.documentElement;
      this.doc.getElementById("mozaika-circle-search-overlay")?.remove();

      const overlay = this.createHTML("div");
      overlay.id = "mozaika-circle-search-overlay";
      this.setHTML(
        overlay,
        `
        <div class="mozaika-circle-ambient-glow"></div>
        <canvas id="mozaika-circle-canvas"></canvas>
        <div class="mozaika-circle-guide-pill" id="mozaika-circle-guide-pill">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
            <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/>
            <path d="M19 8h-1.26l-.7-1.42A2 2 0 0 0 15.25 5.5h-6.5a2 2 0 0 0-1.79 1.08L6.26 8H5a3 3 0 0 0-3 3v6a3 3 0 0 0 3 3h7v-2H5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h2a1 1 0 0 0 .89-.55L9.12 7.5h5.76l1.23 2.95a1 1 0 0 0 .89.55H19a1 1 0 0 1 1 1v2h2v-2a3 3 0 0 0-3-3Z"/>
            <circle cx="18" cy="18" r="2"/>
          </svg>
          <span>Circle or tap anything to search</span>
          <button type="button" class="mozaika-circle-cancel-btn" id="mozaika-circle-cancel-btn" title="Cancel (Esc)">✕</button>
        </div>
        <div class="mozaika-selection-bounding-box" id="mozaika-selection-bounding-box" style="display: none;"></div>
        `
      );

      // Freeze-frame background image to hold video/webpage static during selection
      if (snap?.dataUrl || snap?.canvas) {
        const freezeImg = this.createHTML("img");
        freezeImg.className = "mozaika-circle-freeze-img";
        try {
          if (snap.dataUrl) {
            freezeImg.src = snap.dataUrl;
          } else if (snap.canvas?.toDataURL) {
            freezeImg.src = snap.canvas.toDataURL("image/jpeg", 0.92);
          }
          overlay.insertBefore(freezeImg, overlay.firstChild);
        } catch (_) {}
      }

      mainWindow.appendChild(overlay);

      const cancelBtn = overlay.querySelector("#mozaika-circle-cancel-btn");
      cancelBtn?.addEventListener("click", (e) => {
        e.stopPropagation();
        overlay.remove();
      });

      // Escape key cancels Circle to Search
      const onKeyDown = (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          this.win.removeEventListener("keydown", onKeyDown, true);
          overlay.remove();
        }
      };
      this.win.addEventListener("keydown", onKeyDown, true);

      // Canvas setup
      const canvas = overlay.querySelector("#mozaika-circle-canvas");
      const ctx = canvas?.getContext?.("2d");
      const vpW = Math.max(100, this.win.innerWidth || 1280);
      const vpH = Math.max(100, this.win.innerHeight || 720);
      if (canvas) {
        canvas.width = vpW;
        canvas.height = vpH;
      }

      const guidePill = overlay.querySelector("#mozaika-circle-guide-pill");
      const bBoxEl = overlay.querySelector("#mozaika-selection-bounding-box");

      let isDrawing = false;
      let points = [];

      const renderLasso = () => {
        if (!ctx || points.length < 2) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.shadowColor = "rgba(66, 133, 244, 0.75)";
        ctx.shadowBlur = 10;

        const p0 = points[0];
        const pLast = points[points.length - 1];
        const grad = ctx.createLinearGradient?.(p0.x, p0.y, pLast.x, pLast.y);
        if (grad && grad.addColorStop) {
          grad.addColorStop(0, "#4285F4");
          grad.addColorStop(0.33, "#a855f7");
          grad.addColorStop(0.66, "#EA4335");
          grad.addColorStop(1, "#FBBC05");
          ctx.strokeStyle = grad;
        } else {
          ctx.strokeStyle = "#4285F4";
        }

        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i++) {
          const xc = (points[i].x + points[i - 1].x) / 2;
          const yc = (points[i].y + points[i - 1].y) / 2;
          ctx.quadraticCurveTo?.(points[i - 1].x, points[i - 1].y, xc, yc);
        }
        ctx.stroke();
      };

      const onPointerDown = (e) => {
        if (e.target?.closest?.("#mozaika-circle-guide-pill")) return;
        isDrawing = true;
        points = [{ x: e.clientX, y: e.clientY }];
        if (guidePill) guidePill.style.opacity = "0";
      };

      const onPointerMove = (e) => {
        if (!isDrawing) return;
        points.push({ x: e.clientX, y: e.clientY });
        renderLasso();
      };

      const onPointerUp = async (e) => {
        if (!isDrawing) return;
        isDrawing = false;
        this.win.removeEventListener("keydown", onKeyDown, true);

        // Compute relative bounding box around what was circled/tapped
        const vpWidth = this.win.innerWidth || 1280;
        const vpHeight = this.win.innerHeight || 720;
        let minX, minY, maxX, maxY;

        const xs = points.map((p) => p.x);
        const ys = points.map((p) => p.y);
        const spanX = Math.max(...xs) - Math.min(...xs);
        const spanY = Math.max(...ys) - Math.min(...ys);

        if (points.length < 3 || (spanX < 15 && spanY < 15)) {
          // Tap-to-select: 130px relative box centered at tap
          const tapX = points[0]?.x ?? e.clientX;
          const tapY = points[0]?.y ?? e.clientY;
          const rad = 65;
          minX = Math.max(0, tapX - rad);
          minY = Math.max(0, tapY - rad);
          maxX = Math.min(vpWidth, tapX + rad);
          maxY = Math.min(vpHeight, tapY + rad);
        } else {
          // Circling lasso: rectangular bounding box encompassing circled points
          const pad = 12;
          minX = Math.max(0, Math.min(...xs) - pad);
          minY = Math.max(0, Math.min(...ys) - pad);
          maxX = Math.min(vpWidth, Math.max(...xs) + pad);
          maxY = Math.min(vpHeight, Math.max(...ys) + pad);
        }

        const boxW = Math.max(28, Math.round(maxX - minX));
        const boxH = Math.max(28, Math.round(maxY - minY));

        // Show animated glowing relative bounding box
        if (bBoxEl) {
          bBoxEl.style.left = `${minX}px`;
          bBoxEl.style.top = `${minY}px`;
          bBoxEl.style.width = `${boxW}px`;
          bBoxEl.style.height = `${boxH}px`;
          bBoxEl.style.display = "block";
        }

        // Crop relative rectangular box from the frozen page snapshot
        let croppedBlob = null;
        try {
          croppedBlob = await this.cropFromSnapshot(
            snap?.canvas,
            minX,
            minY,
            boxW,
            boxH,
            vpWidth,
            vpHeight
          );
        } catch (err) {
          console.warn("[Mozaika Circle to Search] Crop error:", err);
        }

        if (!croppedBlob && snap?.blob) {
          croppedBlob = snap.blob;
        }

        // Allow 200ms for tactile pulse animation of bounding box
        await new Promise((r) => this.win.setTimeout(r, 200));

        overlay.remove();

        // Submit to Google Lens inside the bottom sheet without throwing user to new page
        if (croppedBlob) {
          this.activeLensCroppedBlob = croppedBlob;
          await this.submitToGoogleLens(croppedBlob, { inBottomSheet: true });
        }
      };

      overlay.addEventListener("mousedown", onPointerDown);
      overlay.addEventListener("mousemove", onPointerMove);
      overlay.addEventListener("mouseup", onPointerUp);
    }

    async cropFromSnapshot(sourceCanvas, minX, minY, boxW, boxH, vpW, vpH) {
      if (sourceCanvas) {
        try {
          const sW = sourceCanvas.width || vpW;
          const sH = sourceCanvas.height || vpH;
          const scaleX = sW / (vpW || 1);
          const scaleY = sH / (vpH || 1);

          const cropCanvas = this.createHTML("canvas");
          cropCanvas.width = boxW;
          cropCanvas.height = boxH;
          const ctx = cropCanvas.getContext?.("2d");
          if (ctx) {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, boxW, boxH);
            ctx.drawImage(
              sourceCanvas,
              minX * scaleX,
              minY * scaleY,
              boxW * scaleX,
              boxH * scaleY,
              0,
              0,
              boxW,
              boxH
            );
            const blob = await this.canvasToBlob(cropCanvas);
            if (blob && blob.size > 50) return blob;
          }
        } catch (e) {
          console.warn("[Mozaika Circle to Search] cropFromSnapshot error:", e);
        }
      }
      return this.cropRegionFromScreen(minX, minY, boxW, boxH);
    }

    async captureFullPageSnapshot() {
      try {
        const browser =
          this.win.gBrowser?.selectedBrowser ||
          this.win.gBrowser?.selectedTab?.linkedBrowser;
        if (!browser) return null;

        const dpr = this.win.devicePixelRatio || 1;
        const width = Math.max(
          100,
          Math.round(browser.clientWidth || this.win.innerWidth || 1280)
        );
        const height = Math.max(
          100,
          Math.round(browser.clientHeight || this.win.innerHeight || 720)
        );

        // Engine 1: Firefox Native ScreenshotsUtils
        let screenshotsUtils = null;
        if (
          typeof this.win.ChromeUtils !== "undefined" &&
          typeof this.win.ChromeUtils.importESModule === "function"
        ) {
          for (const uri of [
            "moz-src:///browser/components/screenshots/ScreenshotsUtils.sys.mjs",
            "resource:///modules/ScreenshotsUtils.sys.mjs",
          ]) {
            try {
              const mod = this.win.ChromeUtils.importESModule(uri);
              if (mod?.ScreenshotsUtils) {
                screenshotsUtils = mod.ScreenshotsUtils;
                break;
              }
            } catch (_) {}
          }
        }

        if (screenshotsUtils && typeof screenshotsUtils.createCanvas === "function") {
          try {
            const region = {
              left: 0,
              top: 0,
              right: width,
              bottom: height,
              width,
              height,
              devicePixelRatio: dpr,
            };
            const sCanvas = await screenshotsUtils.createCanvas(region, browser);
            if (sCanvas) {
              const blob = await this.canvasToBlob(sCanvas);
              let dataUrl = "";
              try { dataUrl = sCanvas.toDataURL?.("image/jpeg", 0.92) || ""; } catch (_) {}
              return { canvas: sCanvas, blob, dataUrl, width, height };
            }
          } catch (eNative) {
            console.warn("[Mozaika Lens] ScreenshotsUtils error:", eNative);
          }
        }

        // Engine 2: Tiled drawSnapshot with solid opaque white background
        const browsingContext = browser.browsingContext;
        const wg = browsingContext?.currentWindowGlobal;
        if (wg && typeof wg.drawSnapshot === "function") {
          try {
            const canvasW = Math.round(width * dpr);
            const canvasH = Math.round(height * dpr);
            const canvas =
              typeof this.win.OffscreenCanvas === "function"
                ? new this.win.OffscreenCanvas(canvasW, canvasH)
                : this.createHTML("canvas");
            canvas.width = canvasW;
            canvas.height = canvasH;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.fillStyle = "#ffffff";
              ctx.fillRect(0, 0, canvasW, canvasH);

              const MAX_DIM = 1024;
              let drawnAny = false;
              for (let startLeft = 0; startLeft < width; startLeft += MAX_DIM) {
                for (let startTop = 0; startTop < height; startTop += MAX_DIM) {
                  const sliceW = Math.min(width - startLeft, MAX_DIM);
                  const sliceH = Math.min(height - startTop, MAX_DIM);
                  const rect = new this.win.DOMRect(startLeft, startTop, sliceW, sliceH);
                  try {
                    const snapshot = await wg.drawSnapshot(
                      rect,
                      dpr,
                      "rgb(255,255,255)"
                    );
                    if (snapshot) {
                      const dx = Math.round(startLeft * dpr);
                      const dy = Math.round(startTop * dpr);
                      const dw = Math.round(sliceW * dpr);
                      const dh = Math.round(sliceH * dpr);
                      ctx.drawImage(snapshot, dx, dy, dw, dh);
                      snapshot.close?.();
                      drawnAny = true;
                    }
                  } catch (eTile) {
                    console.warn("[Mozaika Lens] drawSnapshot tile error:", eTile);
                  }
                }
              }

              if (drawnAny) {
                const blob = await this.canvasToBlob(canvas);
                let dataUrl = "";
                try { dataUrl = canvas.toDataURL?.("image/jpeg", 0.92) || ""; } catch (_) {}
                return { canvas, blob, dataUrl, width, height };
              }
            }
          } catch (e2) {
            console.warn("[Mozaika Lens] Tiled drawSnapshot error:", e2);
          }
        }

        // Engine 3: Spatial Table Tab Thumbnail
        try {
          const tab = this.win.gBrowser?.selectedTab;
          const spatialManager = this.win.gSpatialTableManager || this.win.gMozaikaSpatialTable;
          if (tab && spatialManager?.captureTabThumbnail) {
            const dataUrl = await spatialManager.captureTabThumbnail(tab);
            if (dataUrl && dataUrl.startsWith("data:")) {
              const blob = this.dataUrlToBlob(dataUrl);
              return { canvas: null, blob, dataUrl, width, height };
            }
          }
        } catch (e3) {
          console.warn("[Mozaika Lens] captureTabThumbnail error:", e3);
        }

        // Engine 4: Content window drawWindow fallback
        if (browser.contentWindow) {
          try {
            const canvas = this.createHTML("canvas");
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext?.("2d");
            if (ctx && typeof ctx.drawWindow === "function") {
              ctx.fillStyle = "#ffffff";
              ctx.fillRect(0, 0, width, height);
              ctx.drawWindow(
                browser.contentWindow,
                0,
                0,
                width,
                height,
                "rgb(255,255,255)"
              );
              const blob = await this.canvasToBlob(canvas);
              let dataUrl = "";
              try { dataUrl = canvas.toDataURL?.("image/jpeg", 0.92) || ""; } catch (_) {}
              return { canvas, blob, dataUrl, width, height };
            }
          } catch (e4) {
            console.warn("[Mozaika Lens] contentWindow drawWindow error:", e4);
          }
        }
      } catch (err) {
        console.warn("[Mozaika Lens] captureFullPageSnapshot error:", err);
      }
      return null;
    }

    async captureFullPageViewport() {
      const snap = await this.captureFullPageSnapshot();
      return snap?.blob || null;
    }

    /* ========================================================================
       Overlapping Bottom Sheet Results Drawer (Google Lens In-Page Results)
       ======================================================================== */

    ensureBottomSheetDOM() {
      const mainWindow = this.doc.getElementById("main-window") || this.doc.documentElement;
      let sheet = this.doc.getElementById("mozaika-circle-search-sheet");
      let backdrop = this.doc.getElementById("mozaika-sheet-backdrop");

      if (!backdrop) {
        backdrop = this.createHTML("div");
        backdrop.id = "mozaika-sheet-backdrop";
        backdrop.className = "mozaika-sheet-backdrop";
        backdrop.addEventListener("click", () => this.closeLensBottomSheet());
        mainWindow.appendChild(backdrop);
      }

      if (!sheet) {
        sheet = this.createHTML("div");
        sheet.id = "mozaika-circle-search-sheet";
        sheet.className = "mozaika-circle-search-sheet";
        this.setHTML(
          sheet,
          `
          <div class="mozaika-sheet-drag-zone" id="mozaika-sheet-drag-zone">
            <div class="mozaika-sheet-pill-handle"></div>
          </div>
          <div class="mozaika-sheet-header">
            <div class="mozaika-sheet-header-left">
              <span class="mozaika-sheet-icon">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                  <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/>
                  <path d="M19 8h-1.26l-.7-1.42A2 2 0 0 0 15.25 5.5h-6.5a2 2 0 0 0-1.79 1.08L6.26 8H5a3 3 0 0 0-3 3v6a3 3 0 0 0 3 3h7v-2H5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h2a1 1 0 0 0 .89-.55L9.12 7.5h5.76l1.23 2.95a1 1 0 0 0 .89.55H19a1 1 0 0 1 1 1v2h2v-2a3 3 0 0 0-3-3Z"/>
                  <circle cx="18" cy="18" r="2"/>
                </svg>
              </span>
              <span class="mozaika-sheet-title">Google Lens Search</span>
            </div>
            <div class="mozaika-sheet-header-actions">
              <button type="button" class="mozaika-sheet-btn" id="mozaika-sheet-expand-btn" title="Expand / Collapse height">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="18 15 12 9 6 15"/>
                </svg>
              </button>
              <button type="button" class="mozaika-sheet-btn" id="mozaika-sheet-open-tab-btn" title="Open results in new tab">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                  <polyline points="15 3 21 3 21 9"/>
                  <line x1="10" y1="14" x2="21" y2="3"/>
                </svg>
              </button>
              <button type="button" class="mozaika-sheet-btn" id="mozaika-sheet-close-btn" title="Close">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="18" y1="6" x2="6" y2="18"/>
                  <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>
          </div>
          <div class="mozaika-sheet-loading-bar" id="mozaika-sheet-loading-bar">
            <div class="mozaika-sheet-shimmer-thumb"></div>
          </div>
          <div class="mozaika-sheet-body" id="mozaika-sheet-body"></div>
          `
        );
        mainWindow.appendChild(sheet);

        const closeBtn = sheet.querySelector("#mozaika-sheet-close-btn");
        closeBtn?.addEventListener("click", () => this.closeLensBottomSheet());

        const expandBtn = sheet.querySelector("#mozaika-sheet-expand-btn");
        expandBtn?.addEventListener("click", () => this.toggleSheetExpanded());

        const openTabBtn = sheet.querySelector("#mozaika-sheet-open-tab-btn");
        openTabBtn?.addEventListener("click", () => this.openActiveLensInNewTab());

        const dragZone = sheet.querySelector("#mozaika-sheet-drag-zone");
        if (dragZone) {
          let isDragging = false;
          let startY = 0;
          dragZone.addEventListener("pointerdown", (e) => {
            isDragging = true;
            startY = e.clientY;
            dragZone.setPointerCapture?.(e.pointerId);
          });
          dragZone.addEventListener("pointermove", (e) => {
            if (!isDragging) return;
            const dy = e.clientY - startY;
            if (dy > 80) {
              isDragging = false;
              this.closeLensBottomSheet();
            } else if (dy < -60) {
              isDragging = false;
              sheet.classList.add("expanded");
            }
          });
          const endDrag = () => {
            isDragging = false;
          };
          dragZone.addEventListener("pointerup", endDrag);
          dragZone.addEventListener("pointercancel", endDrag);
        }
      }

      return sheet;
    }

    openLensBottomSheet() {
      this.ensureBottomSheetDOM();
      const sheet = this.doc.getElementById("mozaika-circle-search-sheet");
      const backdrop = this.doc.getElementById("mozaika-sheet-backdrop");
      if (sheet) {
        sheet.classList.add("open");
        this.isBottomSheetOpen = true;
      }
      if (backdrop) {
        backdrop.classList.add("open");
      }
      const loadingBar = this.doc.getElementById("mozaika-sheet-loading-bar");
      loadingBar?.classList.remove("hidden");
    }

    closeLensBottomSheet() {
      const sheet = this.doc.getElementById("mozaika-circle-search-sheet");
      const backdrop = this.doc.getElementById("mozaika-sheet-backdrop");
      if (sheet) {
        sheet.classList.remove("open");
        sheet.classList.remove("expanded");
        this.isBottomSheetOpen = false;
      }
      if (backdrop) {
        backdrop.classList.remove("open");
      }
      this.activeLensUrl = null;
    }

    toggleSheetExpanded() {
      const sheet = this.doc.getElementById("mozaika-circle-search-sheet");
      if (!sheet) return;
      const isExp = sheet.classList.toggle("expanded");
      const expandBtn = sheet.querySelector("#mozaika-sheet-expand-btn");
      if (expandBtn) {
        this.setHTML(
          expandBtn,
          isExp
            ? `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>`
            : `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><polyline points="18 15 12 9 6 15"/></svg>`
        );
      }
    }

    openActiveLensInNewTab() {
      const searchUrl = this.activeLensSearchUrl;
      const blob = this.activeLensCroppedBlob || this.activeLensBlob;
      this.closeLensBottomSheet();

      // 1. If we captured the exact redirected Google Lens search URL (with ?p= or vsrid=)
      if (
        searchUrl &&
        (searchUrl.includes("/search?") || searchUrl.includes("vsrid=") || searchUrl.includes("lens.google.com/search"))
      ) {
        this.openInNewBrowserTab(searchUrl);
        return;
      }

      // 2. Otherwise submit the cropped image blob directly to Google Lens in a new tab via POST!
      // This preserves the exact same image and opens the full tab results page!
      if (blob) {
        this.submitToGoogleLens(blob, { inBottomSheet: false });
        return;
      }

      // 3. Fallback
      this.openInNewBrowserTab("https://lens.google.com/");
    }

    openInNewBrowserTab(url) {
      if (!url) return;
      const cleanUrl = this.normalizeUrl(url);
      const gBrowser = this.win.gBrowser;

      if (typeof this.win.openTrustedLinkIn === "function") {
        this.win.openTrustedLinkIn(cleanUrl, "tab", {
          allowThirdPartyFixup: true,
          inBackground: false,
          triggeringPrincipal: this.win.Services?.scriptSecurityManager?.getSystemPrincipal?.(),
        });
        return;
      }

      if (typeof gBrowser?.addTrustedTab === "function") {
        gBrowser.addTrustedTab(cleanUrl, { inBackground: false });
        return;
      }

      if (typeof gBrowser?.addTab === "function") {
        gBrowser.addTab(cleanUrl, { inBackground: false });
        return;
      }

      if (typeof this.win.open === "function") {
        this.win.open(cleanUrl, "_blank");
      }
    }

    async loadInBottomSheet(uploadUrl, postData, blobOrFile) {
      this.openLensBottomSheet();
      this.activeLensUrl = uploadUrl;
      this.activeLensBlob = blobOrFile;
      this.activeLensSearchUrl = null;

      const sheetBody = this.doc.getElementById("mozaika-sheet-body");
      if (!sheetBody) return;
      sheetBody.replaceChildren();

      const loadingBar = this.doc.getElementById("mozaika-sheet-loading-bar");
      loadingBar?.classList.remove("hidden");

      let browserEl = null;
      if (this.doc.createXULElement) {
        try {
          browserEl = this.doc.createXULElement("browser");
          browserEl.setAttribute("type", "content");
          browserEl.setAttribute("remote", "true");
          browserEl.setAttribute("flex", "1");
          browserEl.className = "mozaika-sheet-content-browser";
          browserEl.id = "mozaika-sheet-content-browser";
          sheetBody.appendChild(browserEl);
        } catch (_) {}
      }

      const markLoaded = () => {
        loadingBar?.classList.add("hidden");
      };

      const checkSearchUrl = () => {
        try {
          const current = browserEl?.currentURI?.spec || browserEl?.getAttribute?.("src");
          if (
            current &&
            (current.includes("/search?") || current.includes("vsrid=") || current.includes("lens.google.com/search"))
          ) {
            this.activeLensSearchUrl = current;
          }
        } catch (_) {}
      };

      // 1. Preferred Method: XPCOM postData stream directly in Gecko content browser
      if (browserEl && typeof browserEl.loadURI === "function" && postData) {
        try {
          const uri = this.win.Services?.io?.newURI
            ? this.win.Services.io.newURI(uploadUrl)
            : uploadUrl;
          const triggeringPrincipal =
            this.win.Services?.scriptSecurityManager?.getSystemPrincipal?.();
          browserEl.loadURI(uri, {
            triggeringPrincipal,
            postData,
          });
          browserEl.addEventListener?.("load", () => {
            markLoaded();
            checkSearchUrl();
          }, { once: true });
          browserEl.addEventListener?.("pageshow", checkSearchUrl);
          this.win.setTimeout(markLoaded, 2500);
          return;
        } catch (e) {
          console.warn("[Mozaika Lens Bottom Sheet] browser.loadURI error:", e);
        }
      }

      // 2. Iframe Form Submission Target Method
      try {
        const frame = this.doc.createElement("iframe");
        frame.id = "mozaika-lens-sheet-frame";
        frame.name = "mozaika-lens-sheet-frame";
        frame.className = "mozaika-sheet-content-frame";
        sheetBody.appendChild(frame);
        frame.addEventListener?.("load", () => {
          markLoaded();
          try {
            const frameUrl = frame.contentWindow?.location?.href;
            if (frameUrl && (frameUrl.includes("/search?") || frameUrl.includes("vsrid="))) {
              this.activeLensSearchUrl = frameUrl;
            }
          } catch (_) {}
        }, { once: true });
        this.win.setTimeout(markLoaded, 2500);

        if (blobOrFile && typeof this.win.DataTransfer === "function") {
          let fileObj = blobOrFile;
          const mimeType = blobOrFile.type || "image/jpeg";
          const filename = mimeType.includes("png") ? "screen-capture.png" : "screen-capture.jpg";
          if (!(blobOrFile instanceof (this.win.File || Object)) && typeof this.win.File === "function") {
            fileObj = new this.win.File([blobOrFile], filename, { type: mimeType });
          }

          const form = this.createHTML("form");
          form.action = uploadUrl;
          form.method = "POST";
          form.enctype = "multipart/form-data";
          form.target = "mozaika-lens-sheet-frame";
          form.style.display = "none";

          const fileInput = this.createHTML("input");
          fileInput.type = "file";
          fileInput.name = "encoded_image";

          const dt = new this.win.DataTransfer();
          dt.items.add(fileObj);
          fileInput.files = dt.files;
          form.appendChild(fileInput);

          const root = this.doc.getElementById("main-window") || this.doc.documentElement;
          root.appendChild(form);
          form.submit();
          this.win.setTimeout(() => {
            try {
              form.remove();
            } catch (_) {}
          }, 2000);
          return;
        }
      } catch (formErr) {
        console.warn("[Mozaika Lens Bottom Sheet] form submit error:", formErr);
      }

      // 3. Fallback: Direct URL Navigation inside sheet
      this.loadUrlInBottomSheet(uploadUrl);
    }

    loadUrlInBottomSheet(url) {
      this.openLensBottomSheet();
      this.activeLensUrl = url;
      if (url && (url.includes("/search?") || url.includes("vsrid="))) {
        this.activeLensSearchUrl = url;
      }
      const sheetBody = this.doc.getElementById("mozaika-sheet-body");
      if (!sheetBody) return;

      const loadingBar = this.doc.getElementById("mozaika-sheet-loading-bar");
      loadingBar?.classList.remove("hidden");
      const markLoaded = () => {
        loadingBar?.classList.add("hidden");
      };

      const browserEl =
        sheetBody.querySelector?.("browser") ||
        sheetBody.querySelector?.("#mozaika-sheet-content-browser");
      if (browserEl && typeof browserEl.loadURI === "function") {
        try {
          const uri = this.win.Services?.io?.newURI ? this.win.Services.io.newURI(url) : url;
          browserEl.loadURI(uri, {
            triggeringPrincipal: this.win.Services?.scriptSecurityManager?.getSystemPrincipal?.(),
          });
          browserEl.addEventListener?.("load", markLoaded, { once: true });
          this.win.setTimeout(markLoaded, 2500);
          return;
        } catch (_) {}
      }

      let frame = sheetBody.querySelector?.("iframe");
      if (!frame) {
        frame = this.doc.createElement("iframe");
        frame.id = "mozaika-lens-sheet-frame";
        frame.name = "mozaika-lens-sheet-frame";
        frame.className = "mozaika-sheet-content-frame";
        sheetBody.appendChild(frame);
      }
      frame.src = url;
      frame.addEventListener?.("load", markLoaded, { once: true });
      this.win.setTimeout(markLoaded, 2500);
    }

    showLensToast(message, autoHideMs = 0) {
      this.hideLensToast();
      const mainWindow = this.doc.getElementById("main-window") || this.doc.documentElement;
      const toast = this.createHTML("div");
      toast.id = "mozaika-lens-toast";
      toast.className = "mozaika-lens-toast";
      this.setHTML(
        toast,
        `
        <div class="mozaika-lens-toast-content">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
            <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/>
            <path fill-rule="evenodd" d="M9 4.5a2 2 0 0 0-1.8 1.1L6.5 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2.5l-.7-1.4A2 2 0 0 0 15 4.5H9Zm-5 4.5h3.2a1 1 0 0 0 .9-.55L8.8 6.5h6.4l.7 1.45a1 1 0 0 0 .9.55H20v9H4V9Zm15.5 1a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z" clip-rule="evenodd"/>
            <circle cx="17.5" cy="17.5" r="1.4"/>
          </svg>
          <span class="mozaika-lens-toast-text">${message}</span>
        </div>
        `
      );
      mainWindow.appendChild(toast);

      if (autoHideMs > 0) {
        this.win.setTimeout(() => this.hideLensToast(), autoHideMs);
      }
    }

    hideLensToast() {
      this.doc.getElementById("mozaika-lens-toast")?.remove();
    }

    async cropRegionFromScreen(x, y, w, h) {
      try {
        const cropW = Math.max(10, Math.round(w));
        const cropH = Math.max(10, Math.round(h));
        const roundX = Math.max(0, Math.round(x));
        const roundY = Math.max(0, Math.round(y));

        // Engine 1: Gecko WindowGlobal drawSnapshot (Native actor capturing out-of-process content)
        const browser = this.win.gBrowser?.selectedBrowser;
        if (browser?.browsingContext?.currentWindowGlobal) {
          try {
            const bRect = browser.getBoundingClientRect?.() || { left: 0, top: 0 };
            const relX = Math.max(0, roundX - (bRect.left || 0));
            const relY = Math.max(0, roundY - (bRect.top || 0));
            const domRect = new this.win.DOMRect(relX, relY, cropW, cropH);

            const bitmap = await browser.browsingContext.currentWindowGlobal.drawSnapshot(
              domRect,
              1.0,
              "rgb(255,255,255)"
            );

            if (bitmap) {
              const canvas = this.createHTML("canvas");
              canvas.width = cropW;
              canvas.height = cropH;
              const ctx = canvas.getContext?.("2d");
              if (ctx) {
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(0, 0, cropW, cropH);
                ctx.drawImage(bitmap, 0, 0, cropW, cropH);
                bitmap.close?.();
                const blob = await this.canvasToBlob(canvas);
                if (blob) return blob;
              }
            }
          } catch (e1) {
            console.warn("[Mozaika Circle to Search] drawSnapshot error, falling back:", e1);
          }
        }

        // Engine 2: Hardware-composited WebRender layer readback via drawWindow
        try {
          const canvas = this.createHTML("canvas");
          canvas.width = cropW;
          canvas.height = cropH;
          const ctx = canvas.getContext?.("2d");
          if (ctx && typeof ctx.drawWindow === "function") {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, cropW, cropH);
            const flags =
              (ctx.DRAWWINDOW_USE_WIDGET_LAYERS || 0x02) |
              (ctx.DRAWWINDOW_DRAW_VIEW || 0x04) |
              (ctx.DRAWWINDOW_DRAW_CARET || 0);
            ctx.drawWindow(
              this.win,
              roundX,
              roundY,
              cropW,
              cropH,
              "rgb(255,255,255)",
              flags
            );
            const blob = await this.canvasToBlob(canvas);
            if (blob) return blob;
          }
        } catch (e2) {
          console.warn("[Mozaika Circle to Search] drawWindow error, falling back:", e2);
        }

        // Engine 3: Full browser drawWindow cropped
        if (browser) {
          try {
            const rect = browser.getBoundingClientRect?.() || { left: 0, top: 0, width: 1280, height: 720 };
            const fullCanvas = this.createHTML("canvas");
            fullCanvas.width = rect.width || 1280;
            fullCanvas.height = rect.height || 720;
            const fCtx = fullCanvas.getContext?.("2d");
            if (fCtx && typeof fCtx.drawWindow === "function") {
              fCtx.fillStyle = "#ffffff";
              fCtx.fillRect(0, 0, fullCanvas.width, fullCanvas.height);
              fCtx.drawWindow(this.win, rect.left, rect.top, fullCanvas.width, fullCanvas.height, "rgb(255,255,255)");
              const cropCanvas = this.createHTML("canvas");
              cropCanvas.width = cropW;
              cropCanvas.height = cropH;
              const cCtx = cropCanvas.getContext?.("2d");
              if (cCtx) {
                cCtx.fillStyle = "#ffffff";
                cCtx.fillRect(0, 0, cropW, cropH);
                cCtx.drawImage(fullCanvas, roundX - rect.left, roundY - rect.top, cropW, cropH, 0, 0, cropW, cropH);
                const blob = await this.canvasToBlob(cropCanvas);
                if (blob) return blob;
              }
            }
          } catch (e3) {
            console.warn("[Mozaika Circle to Search] Fallback crop error:", e3);
          }
        }
      } catch (err) {
        console.warn("[Mozaika Lens] Crop execution error:", err);
      }
      return null;
    }

    async canvasToBlob(canvas) {
      if (!canvas) return null;

      // Method 1: OffscreenCanvas convertToBlob
      if (typeof canvas.convertToBlob === "function") {
        try {
          const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.95 });
          if (blob && blob.size > 0) return blob;
        } catch (_) {}
      }

      // Method 2: HTMLCanvasElement toBlob with explicit Promise
      if (typeof canvas.toBlob === "function") {
        try {
          const blob = await new Promise((resolve) => {
            canvas.toBlob((b) => resolve(b), "image/jpeg", 0.95);
          });
          if (blob && blob.size > 0) return blob;
        } catch (_) {}
      }

      // Method 3: toDataURL converted directly to binary Uint8Array / Blob (NO flaky fetch!)
      if (typeof canvas.toDataURL === "function") {
        try {
          const dataUrl = canvas.toDataURL("image/jpeg", 0.95);
          const blob = this.dataUrlToBlob(dataUrl);
          if (blob && blob.size > 0) return blob;
        } catch (_) {}
      }

      return null;
    }

    dataUrlToBlob(dataUrl) {
      if (!dataUrl || typeof dataUrl !== "string" || !dataUrl.startsWith("data:")) {
        return null;
      }
      try {
        const parts = dataUrl.split(",");
        const header = parts[0] || "";
        const base64Data = parts[1] || "";
        const mimeMatch = header.match(/:(.*?);/);
        const mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
        const atobFn =
          this.win.atob ||
          globalThis.atob ||
          ((b) => (typeof Buffer !== "undefined" ? Buffer.from(b, "base64").toString("binary") : ""));
        const binaryStr = atobFn(base64Data);
        const len = binaryStr.length;
        const Uint8ArrayCtor =
          this.win.Uint8Array ||
          (typeof globalThis !== "undefined" && globalThis.Uint8Array) ||
          (typeof Uint8Array !== "undefined" ? Uint8Array : Array);
        const BlobCtor =
          this.win.Blob ||
          (typeof globalThis !== "undefined" && globalThis.Blob) ||
          (typeof Blob !== "undefined" ? Blob : null) ||
          class MockBlob {
            constructor(parts, opts) {
              this.parts = parts;
              this.type = opts?.type || "";
              this.size = parts?.[0]?.length || 0;
            }
          };
        const u8arr = new Uint8ArrayCtor(len);
        for (let i = 0; i < len; i++) {
          u8arr[i] = binaryStr.charCodeAt(i);
        }
        return new BlobCtor([u8arr], { type: mime });
      } catch (err) {
        console.warn("[Mozaika Lens] dataUrlToBlob error:", err);
      }
      return null;
    }

    /* ========================================================================
       Direct Submission to Google Lens (Authentic Browser Tab Navigation)
       ======================================================================== */

    async submitToGoogleLens(blobOrFile, options = {}) {
      if (!blobOrFile) return;

      const inBottomSheet = options?.inBottomSheet ?? false;

      try {
        let binaryStr = "";
        let mimeType = "image/jpeg";
        let blob = blobOrFile;
        this.activeLensCroppedBlob = blob;

        // 1. Extract raw binary string from data URL, Blob, or Uint8Array
        if (typeof blobOrFile === "string" && blobOrFile.startsWith("data:")) {
          const parts = blobOrFile.split(",");
          const header = parts[0] || "";
          const base64Data = parts[1] || "";
          const mimeMatch = header.match(/:(.*?);/);
          if (mimeMatch) mimeType = mimeMatch[1];
          const atobFn =
            this.win.atob ||
            globalThis.atob ||
            ((b) => (typeof Buffer !== "undefined" ? Buffer.from(b, "base64").toString("binary") : ""));
          binaryStr = atobFn(base64Data);
          blob = this.dataUrlToBlob(blobOrFile);
        } else if (blobOrFile && typeof blobOrFile.arrayBuffer === "function") {
          mimeType = blobOrFile.type || "image/jpeg";
          const buffer = await blobOrFile.arrayBuffer();
          const u8arr = new (this.win.Uint8Array || globalThis.Uint8Array || Uint8Array)(buffer);
          const CHUNK_SIZE = 8192;
          for (let i = 0; i < u8arr.length; i += CHUNK_SIZE) {
            const chunk = u8arr.subarray(i, i + CHUNK_SIZE);
            binaryStr += String.fromCharCode.apply(null, chunk);
          }
        } else if (blobOrFile?.parts?.[0]) {
          mimeType = blobOrFile.type || "image/jpeg";
          const part = blobOrFile.parts[0];
          if (typeof part === "string") {
            binaryStr = part;
          } else if (part.length) {
            for (let i = 0; i < part.length; i++) binaryStr += String.fromCharCode(part[i]);
          }
        }

        const filename = mimeType.includes("png") ? "screen-capture.png" : "screen-capture.jpg";
        const uploadUrl = "https://lens.google.com/upload?ep=ccm";

        // 2. Preferred Method: XPCOM nsIMIMEInputStream via openTrustedLinkIn / addTab or in-page bottom sheet
        const Cc = this.win.Cc || (typeof globalThis !== "undefined" && globalThis.Cc);
        const Ci = this.win.Ci || (typeof globalThis !== "undefined" && globalThis.Ci);

        if (
          binaryStr &&
          Cc &&
          Ci &&
          Cc["@mozilla.org/io/string-input-stream;1"] &&
          Cc["@mozilla.org/network/mime-input-stream;1"]
        ) {
          try {
            const boundary = "---------------------------" + Date.now().toString(16) + Math.random().toString(16).slice(2);
            const header = `--${boundary}\r\nContent-Disposition: form-data; name="encoded_image"; filename="${filename}"\r\nContent-Type: ${mimeType}\r\n\r\n`;
            const footer = `\r\n--${boundary}--\r\n`;
            const fullBody = header + binaryStr + footer;

            const stringStream = Cc["@mozilla.org/io/string-input-stream;1"].createInstance(Ci.nsIStringInputStream);
            stringStream.setByteStringData(fullBody);

            const postData = Cc["@mozilla.org/network/mime-input-stream;1"].createInstance(Ci.nsIMIMEInputStream);
            postData.addHeader("Content-Type", `multipart/form-data; boundary=${boundary}`);
            postData.setData(stringStream);

            if (inBottomSheet) {
              this.close();
              await this.loadInBottomSheet(uploadUrl, postData, blob);
              return;
            }

            if (typeof this.win.openTrustedLinkIn === "function") {
              this.win.openTrustedLinkIn(uploadUrl, "tab", {
                postData,
                inBackground: false,
              });
              this.close();
              return;
            } else if (this.win.gBrowser?.addTab) {
              const triggeringPrincipal =
                this.win.Services?.scriptSecurityManager?.getSystemPrincipal?.();
              this.win.gBrowser.addTab(uploadUrl, {
                postData,
                inBackground: false,
                triggeringPrincipal,
              });
              this.close();
              return;
            }
          } catch (streamErr) {
            console.warn("[Mozaika Lens] XPCOM postData stream error:", streamErr);
          }
        }

        // 3. Fallback Method: Native HTML Form POST Navigation
        if (inBottomSheet) {
          this.close();
          await this.loadInBottomSheet(uploadUrl, null, blob);
          return;
        }

        if (typeof this.win.DataTransfer === "function") {
          try {
            let fileObj = blob;
            if (!(blob instanceof (this.win.File || Object)) && typeof this.win.File === "function") {
              fileObj = new this.win.File([blob], filename, { type: mimeType });
            }

            const form = this.createHTML("form");
            form.action = uploadUrl;
            form.method = "POST";
            form.enctype = "multipart/form-data";
            form.target = "_blank";
            form.style.display = "none";

            const fileInput = this.createHTML("input");
            fileInput.type = "file";
            fileInput.name = "encoded_image";

            const dt = new this.win.DataTransfer();
            dt.items.add(fileObj);
            fileInput.files = dt.files;
            form.appendChild(fileInput);

            const root = this.doc.getElementById("main-window") || this.doc.documentElement;
            root.appendChild(form);
            form.submit();
            setTimeout(() => {
              try { form.remove(); } catch (_) {}
            }, 2000);
            this.close();
            return;
          } catch (formErr) {
            console.warn("[Mozaika Lens] HTML Form submit failed:", formErr);
          }
        }

        // 4. Test Suite / Headless Environment Fallback: Fetch upload
        if (this.win.FormData && this.win.fetch) {
          const formData = new this.win.FormData();
          let fileObj = blob;
          try {
            if (!(blob instanceof (this.win.File || Object)) && typeof this.win.File === "function") {
              fileObj = new this.win.File([blob], filename, { type: mimeType });
            }
          } catch (_) {
            fileObj = blob;
          }
          formData.append("encoded_image", fileObj, filename);

          const res = await this.win.fetch(uploadUrl, {
            method: "POST",
            body: formData,
            redirect: "follow",
            credentials: "include",
          });

          let targetUrl = res?.url;
          if (!targetUrl || targetUrl.includes("/upload")) {
            const loc = res.headers?.get?.("location");
            if (loc) targetUrl = loc;
          }

          if (inBottomSheet) {
            this.close();
            this.loadUrlInBottomSheet(targetUrl || uploadUrl);
            return;
          }

          if (targetUrl && (targetUrl.includes("search?") || targetUrl.includes("vsrid="))) {
            if (this.win.gBrowser?.addTrustedTab) {
              this.win.gBrowser.addTrustedTab(targetUrl, { inBackground: false });
            } else {
              this.win.open(targetUrl, "_blank");
            }
            this.close();
            return;
          }
        }
      } catch (e) {
        console.warn("[Mozaika Lens] Upload failed:", e);
      }

      // 5. Ultimate Fallback: Open Google Lens portal
      const fallbackUrl = "https://lens.google.com/";
      if (inBottomSheet) {
        this.close();
        this.loadUrlInBottomSheet(fallbackUrl);
        return;
      }
      if (this.win.gBrowser?.addTrustedTab) {
        this.win.gBrowser.addTrustedTab(fallbackUrl, { inBackground: false });
      } else {
        this.win.open(fallbackUrl, "_blank");
      }
      this.close();
    }

    /* ========================================================================
       Voice Search Integration
       ======================================================================== */

    startVoiceSearch() {
      try {
        const micBtn = this.doc.getElementById("mozaika-search-mic-btn");
        if (micBtn) micBtn.classList.add("listening");

        const input = this.doc.getElementById("mozaika-palette-input");
        if (input) {
          input.placeholder = "Opening Google Voice Search…";
        }

        const voiceUrl = "https://www.google.com/search?q=&gs_ivs=1";

        this.win.setTimeout(() => {
          if (micBtn) micBtn.classList.remove("listening");
          this.navigateToUrl(voiceUrl);
        }, 320);
      } catch (err) {
        console.warn("[Mozaika Voice Search] Error:", err);
        try {
          if (this.win.gBrowser?.addTrustedTab) {
            this.win.gBrowser.addTrustedTab("https://www.google.com/search?q=&gs_ivs=1");
          }
        } catch (_) {}
        this.close();
      }
    }

    /* ========================================================================
       URL Detection & Navigation Engine
       ======================================================================== */

    isUrl(str) {
      if (!str) return false;
      const s = String(str).trim();
      if (!s) return false;

      // If it contains whitespace, it is a search query, not a URL
      if (/\s/.test(s)) return false;

      // 1. Explicit protocol scheme (http://, https://, ftp://, file://, chrome://, moz-extension://, about:, etc.)
      if (/^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/|about:)/i.test(s)) return true;

      // 2. Localhost or standard IPv4 addresses (with optional port & path)
      if (/^localhost(:\d+)?(\/.*)?$/i.test(s)) return true;
      if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?(\/.*)?$/.test(s)) return true;

      // 3. Domain with valid TLD structure and optional port/path/query (e.g. youtube.com, github.com/user, x.com?s=1)
      if (/^([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(:\d+)?(\/.*)?$/i.test(s)) return true;

      // 4. Starts with www.
      if (/^www\.[a-zA-Z0-9-]+\..+/i.test(s)) return true;

      return false;
    }

    normalizeUrl(raw) {
      if (!raw) return "";
      let s = String(raw).trim();
      if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/i.test(s)) {
        s = "https://" + s;
      }
      return s;
    }

    navigateToUrl(targetUrl, optionsOrShift = false) {
      this.close();
      if (!targetUrl) return;

      const url = this.normalizeUrl(targetUrl);
      const isShift = optionsOrShift === true || optionsOrShift?.shiftKey === true;
      const isPeek = isShift || optionsOrShift === "peek" || optionsOrShift?.peek === true;

      // Only open in At a Glance Peek if explicitly requested via Shift key or peek option!
      if (isPeek && this.win.gMozaikaPinPeek) {
        this.win.gMozaikaPinPeek.openPeek(url);
        return;
      }

      const gBrowser = this.win.gBrowser;
      if (!gBrowser) {
        if (typeof this.win.open === "function") {
          this.win.open(url, "_blank");
        }
        return;
      }

      let where = "tab";
      const currentTab = gBrowser.selectedTab;
      const isCurrentPinnedOrEssential = Boolean(
        currentTab &&
          (currentTab.pinned ||
            currentTab.getAttribute?.("pinned") === "true" ||
            currentTab.getAttribute?.("mozaika-essential") === "true" ||
            currentTab.getAttribute?.("mozaika-explicit-container") === "true")
      );
      if (typeof optionsOrShift === "string" && (optionsOrShift === "tab" || optionsOrShift === "current")) {
        where = optionsOrShift;
      } else {
        const currentURI = currentTab?.linkedBrowser?.currentURI?.spec || "";
        const isBlankTab =
          !isCurrentPinnedOrEssential &&
          (!currentURI ||
            currentURI === "about:blank" ||
            currentURI === "about:newtab" ||
            currentURI === "about:home" ||
            currentURI.includes("blanktab.html"));
        where = isBlankTab ? "current" : "tab";
      }

      const spatial = this.win.gMozaikaSpatial;
      const activeWs =
        spatial?.isWorkspacesEnabled?.() ? spatial.getActiveWorkspace?.() : null;
      const activeWsCtx = Math.max(0, Number(activeWs?.userContextId) || 0);
      const shouldApplyWsCtx =
        activeWsCtx > 0 && (where !== "current" || !isCurrentPinnedOrEssential);

      if (typeof this.win.openTrustedLinkIn === "function") {
        const linkParams = {
          allowThirdPartyFixup: true,
          inBackground: false,
          triggeringPrincipal: this.win.Services?.scriptSecurityManager?.getSystemPrincipal?.(),
        };
        if (shouldApplyWsCtx) {
          linkParams.userContextId = activeWsCtx;
        }
        this.win.openTrustedLinkIn(url, where, linkParams);
      } else if (where === "current" && currentTab?.linkedBrowser?.loadURI) {
        const browserOaCtx =
          currentTab.linkedBrowser?.browsingContext?.originAttributes?.userContextId ??
          currentTab.linkedBrowser?.contentPrincipal?.originAttributes?.userContextId ??
          null;
        const oaMismatch =
          shouldApplyWsCtx &&
          typeof browserOaCtx === "number" &&
          Number.isFinite(browserOaCtx) &&
          browserOaCtx !== activeWsCtx;
        try {
          if (oaMismatch) {
            throw new Error("Container mismatch on current tab");
          }
          const uriObj = this.win.Services?.io?.newURI ? this.win.Services.io.newURI(url) : url;
          currentTab.linkedBrowser.loadURI(uriObj, {
            triggeringPrincipal: this.win.Services?.scriptSecurityManager?.getSystemPrincipal?.(),
          });
        } catch (_) {
          const fallbackOpts = shouldApplyWsCtx
            ? { inBackground: false, userContextId: activeWsCtx }
            : { inBackground: false };
          if (typeof gBrowser.addTrustedTab === "function") {
            gBrowser.addTrustedTab(url, fallbackOpts);
          } else if (typeof gBrowser.addTab === "function") {
            gBrowser.addTab(url, fallbackOpts);
          }
        }
      } else if (typeof gBrowser.addTrustedTab === "function") {
        gBrowser.addTrustedTab(
          url,
          shouldApplyWsCtx ? { inBackground: false, userContextId: activeWsCtx } : { inBackground: false }
        );
      } else if (typeof gBrowser.addTab === "function") {
        gBrowser.addTab(
          url,
          shouldApplyWsCtx ? { inBackground: false, userContextId: activeWsCtx } : { inBackground: false }
        );
      } else if (typeof this.win.open === "function") {
        this.win.open(url, "_blank");
      }
    }

    /* ========================================================================
       Recent Apps, Bookmarks & Live Search Suggestions API
       ======================================================================== */

    extractHostname(rawUrl) {
      try {
        const u = new URL(String(rawUrl || ""));
        return u.hostname.replace(/^www\./i, "");
      } catch (_) {
        return "";
      }
    }

    _bytesToBase64(bytes) {
      if (!bytes || !bytes.length) return "";
      let bin = "";
      for (let i = 0; i < bytes.length; i++) {
        bin += String.fromCharCode(bytes[i]);
      }
      if (typeof this.win?.btoa === "function") {
        return this.win.btoa(bin);
      }
      if (typeof btoa === "function") {
        return btoa(bin);
      }
      return "";
    }

    async _getPlacesUtils() {
      if (this.win.PlacesUtils?.promiseDBConnection) {
        return this.win.PlacesUtils;
      }
      try {
        if (typeof ChromeUtils !== "undefined" && typeof ChromeUtils.importESModule === "function") {
          const mod = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
          return mod?.PlacesUtils || null;
        }
      } catch (_) {}
      return null;
    }

    async _resolveFavicon(placesUtils, url) {
      if (!placesUtils?.favicons?.getFaviconForPage || !url) return "";
      try {
        const svc = this.win.Services || (typeof Services !== "undefined" ? Services : null);
        if (!svc?.io?.newURI) return "";
        const fav = await placesUtils.favicons.getFaviconForPage(svc.io.newURI(url), 32);
        if (fav?.rawData?.length) {
          const mime = fav.mimeType || "image/png";
          const b64 = this._bytesToBase64(fav.rawData);
          if (b64) return `data:${mime};base64,${b64}`;
        }
      } catch (_) {}
      return "";
    }

    _getDefaultBookmarks() {
      return [
        { title: "GitHub", url: "https://github.com/" },
        { title: "YouTube", url: "https://www.youtube.com/" },
        { title: "Wikipedia", url: "https://www.wikipedia.org/" },
        { title: "MDN Web Docs", url: "https://developer.mozilla.org/" },
        { title: "Hacker News", url: "https://news.ycombinator.com/" },
        { title: "DuckDuckGo", url: "https://duckduckgo.com/" },
      ];
    }

    _getFallbackRecentApps() {
      return [
        { title: "GitHub", url: "https://github.com/" },
        { title: "YouTube", url: "https://www.youtube.com/" },
        { title: "Gmail", url: "https://mail.google.com/" },
        { title: "Wikipedia", url: "https://www.wikipedia.org/" },
        { title: "Reddit", url: "https://www.reddit.com/" },
        { title: "X", url: "https://x.com/" },
      ];
    }

    getRecentApps(limit = 6) {
      const results = [];
      const seen = new Set();
      const pinPeek = this.win.gMozaikaPinPeek || this.win.gMozaikaEssentials || null;
      let essentialApps = Array.isArray(pinPeek?.apps) ? pinPeek.apps : [];
      if (!essentialApps.length) {
        try {
          const json = this.win.Services?.prefs?.getStringPref?.("mozaika.essentials.apps", "");
          if (json) essentialApps = JSON.parse(json);
        } catch (_) {}
      }

      const pushEntry = (entry) => {
        if (!entry?.url || results.length >= limit) return;
        const url = String(entry.url).trim();
        if (!url || /^about:(blank|newtab|home)/i.test(url)) return;
        const host = this.extractHostname(url);
        const key = host || url.replace(/\/+$/, "").toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        results.push({
          id: entry.id || `app-${key}`,
          title: String(entry.title || host || url),
          url,
          hostname: host,
          icon: entry.icon || "",
          isOpen: Boolean(entry.isOpen),
          essentialId: entry.essentialId || "",
          tab: entry.tab || null,
        });
      };

      // 1. Open browser tabs first (prioritize active / recent non-blank tabs in active workspace)
      if (this.win.gBrowser?.tabs) {
        const spatial = this.win.gMozaikaSpatial;
        const pinPeek = this.win.gMozaikaPinPeek || this.win.gMozaikaEssentials;
        const wsEnabled = Boolean(spatial?.isWorkspacesEnabled?.());
        const rawTabs = Array.from(this.win.gBrowser.tabs).filter((t) => {
          if (!t || t.closing) return false;
          if (!wsEnabled) return true;
          if (t.pinned || t.getAttribute?.("pinned") === "true") {
            return true;
          }
          return spatial.isTabVisibleInActiveWorkspace(t);
        });
        const selected = this.win.gBrowser.selectedTab;
        const orderedTabs =
          selected && rawTabs.includes(selected)
            ? [selected, ...rawTabs.filter((t) => t !== selected)]
            : rawTabs;
        for (const tab of orderedTabs) {
          const url = tab.linkedBrowser?.currentURI?.spec || "";
          if (!url || /^about:(blank|newtab|home)/i.test(url)) continue;
          const host = this.extractHostname(url);
          const matchedEss = essentialApps.find(
            (a) => a?.url && (a.url === url || (host && this.extractHostname(a.url) === host))
          );
          pushEntry({
            id: matchedEss?.id || `tab-${host}`,
            title: matchedEss?.title || tab.getAttribute?.("label") || tab.label || host || url,
            url,
            icon: matchedEss?.icon || tab.getAttribute?.("image") || "",
            isOpen: true,
            essentialId: matchedEss?.id || "",
            tab,
          });
        }
      }

      // 2. Pinned Essential Apps
      for (const app of essentialApps) {
        pushEntry({
          id: app.id,
          title: app.title || this.extractHostname(app.url),
          url: app.url,
          icon: app.icon || "",
          essentialId: app.id || "",
          isOpen: false,
        });
      }

      // 3. Cached recent visited sites from Places
      for (const place of this._cachedRecentPlaces) {
        pushEntry(place);
      }

      // 4. Fallback defaults so new profiles & test environments always render a clean strip
      for (const def of this._getFallbackRecentApps()) {
        pushEntry(def);
      }

      return results;
    }

    getBookmarks(limit = 6) {
      if (Array.isArray(this._cachedBookmarks) && this._cachedBookmarks.length > 0) {
        return this._cachedBookmarks.slice(0, limit);
      }
      if (Array.isArray(this.win.gMozaikaBookmarks) && this.win.gMozaikaBookmarks.length > 0) {
        return this.win.gMozaikaBookmarks.slice(0, limit).map((b) => ({
          title: String(b.title || this.extractHostname(b.url) || b.url),
          url: String(b.url || ""),
          icon: b.icon || "",
        }));
      }
      return this._getDefaultBookmarks().slice(0, limit);
    }

    async refreshQuickHubData() {
      const placesUtils = await this._getPlacesUtils();
      if (!placesUtils?.promiseDBConnection) return;
      try {
        const db = await placesUtils.promiseDBConnection();
        const bmRows = await db.executeCached(
          `
          SELECT b.title AS btitle, h.title AS ptitle, h.url AS url
          FROM moz_bookmarks b
          JOIN moz_places h ON b.fk = h.id
          WHERE b.type = 1
            AND h.url NOT LIKE 'place:%'
            AND h.url NOT LIKE 'about:%'
          ORDER BY b.lastModified DESC, b.dateAdded DESC
          LIMIT 8
          `
        );
        if (Array.isArray(bmRows) && bmRows.length > 0) {
          this._cachedBookmarks = await Promise.all(
            bmRows.map(async (row) => {
              const url = String(row.getResultByName("url") || "");
              const title = String(
                row.getResultByName("btitle") ||
                  row.getResultByName("ptitle") ||
                  this.extractHostname(url) ||
                  url
              );
              const icon = await this._resolveFavicon(placesUtils, url);
              return { title, url, icon };
            })
          );
        }

        const recRows = await db.executeCached(
          `
          SELECT h.url AS url, h.title AS title
          FROM moz_places h
          WHERE h.hidden = 0
            AND h.frecency <> 0
            AND h.url NOT LIKE 'place:%'
            AND h.url NOT LIKE 'about:%'
          ORDER BY h.last_visit_date DESC, h.frecency DESC
          LIMIT 8
          `
        );
        if (Array.isArray(recRows) && recRows.length > 0) {
          this._cachedRecentPlaces = await Promise.all(
            recRows.map(async (row) => {
              const url = String(row.getResultByName("url") || "");
              const title = String(
                row.getResultByName("title") || this.extractHostname(url) || url
              );
              const icon = await this._resolveFavicon(placesUtils, url);
              return { title, url, icon };
            })
          );
        }

        if (this.isOpen && !String(this._userTypedQuery || "").trim()) {
          this.renderQuickHub();
        }
      } catch (_) {}
    }

    async queryPlacesMatches(query) {
      const q = String(query || "").trim();
      if (!q || q.startsWith(">")) return [];
      const placesUtils = await this._getPlacesUtils();
      if (!placesUtils?.promiseDBConnection) return [];
      try {
        const db = await placesUtils.promiseDBConnection();
        const escaped = q.replace(/[/%_]/g, "/$&");
        const likePattern = `%${escaped}%`;
        const rows = await db.executeCached(
          `
          SELECT h.url AS url,
                 h.title AS title,
                 EXISTS(SELECT 1 FROM moz_bookmarks b WHERE b.fk = h.id AND b.type = 1) AS isBookmark,
                 (SELECT b.title FROM moz_bookmarks b
                  WHERE b.fk = h.id AND b.type = 1 AND b.title NOTNULL
                  ORDER BY b.lastModified DESC LIMIT 1) AS btitle
          FROM moz_places h
          WHERE (
              h.title LIKE :q ESCAPE '/'
              OR h.url LIKE :q ESCAPE '/'
              OR EXISTS(
                SELECT 1 FROM moz_bookmarks b
                WHERE b.fk = h.id AND b.type = 1 AND b.title LIKE :q ESCAPE '/'
              )
            )
            AND h.url NOT LIKE 'place:%'
            AND h.url NOT LIKE 'about:%'
            AND (
              (h.hidden = 0 AND h.frecency <> 0)
              OR EXISTS(SELECT 1 FROM moz_bookmarks b WHERE b.fk = h.id AND b.type = 1)
            )
          ORDER BY isBookmark DESC, h.frecency DESC, h.last_visit_date DESC
          LIMIT 5
          `,
          { q: likePattern }
        );
        return await Promise.all(
          rows.map(async (row) => {
            const url = String(row.getResultByName("url") || "");
            const title = String(
              row.getResultByName("btitle") ||
                row.getResultByName("title") ||
                this.extractHostname(url) ||
                url
            );
            const isBookmark = Boolean(row.getResultByName("isBookmark"));
            const icon = await this._resolveFavicon(placesUtils, url);
            return { title, url, isBookmark, icon };
          })
        );
      } catch (_) {
        return [];
      }
    }

    getMatchingBookmarksAndHistory(q) {
      if (!q) return [];
      const matches = [];
      const seen = new Set();

      const tryAdd = (entry, isBookmark) => {
        if (!entry?.url) return;
        const url = String(entry.url);
        const key = url.replace(/\/+$/, "").toLowerCase();
        if (seen.has(key)) return;
        const hay = `${entry.title || ""} ${url}`.toLowerCase();
        if (!hay.includes(q)) return;
        seen.add(key);
        matches.push({
          type: isBookmark ? "bookmark" : "history",
          badge: isBookmark ? "BOOKMARK" : "HISTORY",
          title: String(entry.title || this.extractHostname(url) || url),
          subtitle: url,
          icon: entry.icon || "",
          fillValue: url,
          shortcut: "↵",
          run: (shiftKey) => this.navigateToUrl(url, shiftKey),
        });
      };

      for (const bm of this.getBookmarks(8)) {
        tryAdd(bm, true);
      }
      for (const pl of this._placesHistoryMatches) {
        tryAdd(pl, Boolean(pl.isBookmark));
      }
      for (const rec of this._cachedRecentPlaces) {
        tryAdd(rec, false);
      }
      return matches.slice(0, 5);
    }

    _buildGlyphBadge(iconUrl, label) {
      const cleanIcon = String(iconUrl || "").trim();
      if (cleanIcon && (cleanIcon.startsWith("data:") || cleanIcon.startsWith("https://") || cleanIcon.startsWith("http://"))) {
        const img = this.createHTML("img");
        img.className = "mozaika-quick-item-img";
        img.src = cleanIcon;
        img.alt = "";
        return img;
      }
      const span = this.createHTML("span");
      span.className = "mozaika-quick-item-fallback";
      span.textContent = (String(label || "?").trim().charAt(0) || "?").toUpperCase();
      return span;
    }

    renderQuickHub() {
      const hubEl = this.doc.getElementById("mozaika-floating-quick-hub");
      if (!hubEl) return;
      this.setHTML(hubEl, "");
      if (typeof hubEl.replaceChildren === "function") {
        hubEl.replaceChildren();
      }

      const recentApps = this.getRecentApps(6);

      // Section 1: Recent Apps
      if (recentApps.length > 0) {
        const appSection = this.createHTML("div");
        appSection.className = "mozaika-quick-hub-section";
        appSection.setAttribute("data-section", "recent-apps");

        const appHeader = this.createHTML("div");
        appHeader.className = "mozaika-quick-hub-header";
        appHeader.textContent = "Recent Apps";
        appSection.appendChild(appHeader);

        const appGrid = this.createHTML("div");
        appGrid.className = "mozaika-quick-apps-grid";
        for (const app of recentApps) {
          const btn = this.createHTML("button");
          btn.type = "button";
          btn.className = "mozaika-quick-app-card";
          btn.title = `${app.title} — ${app.url}`;
          if (app.isOpen) {
            btn.classList.add("is-open");
          }

          const iconWrap = this.createHTML("span");
          iconWrap.className = "mozaika-quick-app-icon";
          iconWrap.appendChild(this._buildGlyphBadge(app.icon, app.title));
          if (app.isOpen) {
            const dot = this.createHTML("span");
            dot.className = "mozaika-quick-app-dot";
            iconWrap.appendChild(dot);
          }

          const labelEl = this.createHTML("span");
          labelEl.className = "mozaika-quick-app-title";
          labelEl.textContent = app.title;

          btn.appendChild(iconWrap);
          btn.appendChild(labelEl);
          btn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (app.tab && this.win.gBrowser && !e.shiftKey) {
              this.close();
              const spatial = this.win.gMozaikaSpatial;
              const activeSession = spatial?.getActiveSession?.();
              if (activeSession?.tabs?.includes(app.tab)) {
                spatial.focusTabInSession(activeSession, app.tab, { animate: true });
              } else {
                this.win.gBrowser.selectedTab = app.tab;
              }
              return;
            }
            const pinPeek = this.win.gMozaikaPinPeek || this.win.gMozaikaEssentials;
            if (app.essentialId && typeof pinPeek?.activateEssentialApp === "function" && !e.shiftKey) {
              this.close();
              pinPeek.activateEssentialApp(app.essentialId);
              return;
            }
            this.navigateToUrl(app.url, e.shiftKey);
          });
          appGrid.appendChild(btn);
        }
        appSection.appendChild(appGrid);
        hubEl.appendChild(appSection);
      }
    }

    setQuickHubVisible(visible) {
      const hubEl = this.doc.getElementById("mozaika-floating-quick-hub");
      const card = this.doc.getElementById("mozaika-search-card");
      if (!hubEl) return;
      const show = Boolean(visible && hubEl.children?.length > 0);
      hubEl.hidden = !show;
      if (show) {
        hubEl.removeAttribute?.("hidden");
        hubEl.style.display = "flex";
        card?.classList?.add("has-quick-hub");
      } else {
        hubEl.setAttribute?.("hidden", "true");
        hubEl.style.display = "none";
        card?.classList?.remove("has-quick-hub");
      }
    }

    async fetchSearchSuggestions(query) {
      if (!this.getPrefBool("mozaika.floating_search.suggestions", true)) {
        return [];
      }
      const q = String(query || "").trim();
      if (!q || q.length < 2 || q.startsWith(">")) return [];

      // CRITICAL: Do NOT fetch search suggestions for URLs!
      // Pasting a link should navigate to the link directly, never tokenize into broken strings!
      if (this.isUrl(q)) return [];

      // 1. Prefer native Gecko SearchSuggestionController when available in chrome context
      if (typeof ChromeUtils !== "undefined" && typeof ChromeUtils.importESModule === "function") {
        try {
          const { SearchService } = ChromeUtils.importESModule(
            "moz-src:///toolkit/components/search/SearchService.sys.mjs"
          );
          const { SearchSuggestionController } = ChromeUtils.importESModule(
            "moz-src:///toolkit/components/search/SearchSuggestionController.sys.mjs"
          );
          await SearchService.init();
          const engine = await SearchService.getDefault();
          if (engine && SearchSuggestionController) {
            if (!this._geckoSuggestionCtrl) {
              this._geckoSuggestionCtrl = new SearchSuggestionController();
            }
            const res = await this._geckoSuggestionCtrl.fetch({
              searchString: q,
              inPrivateBrowsing: false,
              engine,
              maxLocalResults: 2,
              maxRemoteResults: 5,
              dedupeRemoteAndLocal: true,
            });
            const merged = [];
            for (const entry of [...(res?.local || []), ...(res?.remote || [])]) {
              const str = typeof entry === "string" ? entry : entry?.value;
              if (str && !merged.includes(str)) merged.push(str);
            }
            if (merged.length > 0) {
              return merged.slice(0, 6);
            }
          }
        } catch (_) {}
      }

      // 2. Fallback to Google Suggest endpoint / test mocked fetch
      try {
        if (typeof this.win.fetch !== "function") return [];
        const url = `https://suggestqueries.google.com/complete/search?client=firefox&q=${encodeURIComponent(
          q
        )}`;
        const res = await this.win.fetch(url, { method: "GET" });
        if (!res.ok) return [];
        const data = await res.json();
        if (Array.isArray(data) && Array.isArray(data[1])) {
          return data[1].slice(0, 5);
        }
      } catch (e) {
        // Offline or mocked test environment
      }
      return [];
    }

    /* ========================================================================
       Mozaika Workspace Commands
       ======================================================================== */

    getBuiltInCommands() {
      const spatial = this.win.gMozaikaSpatial;
      const pinPeek = this.win.gMozaikaPinPeek;
      return [
        {
          type: "command",
          badge: "OPEN CANVAS",
          title: "Start Split View or Add Next Tab into 2D Split (2 → 3 → 4 Tabs)",
          shortcut: "Alt+V",
          run: () => spatial?.addTabToSplitOrCreate(),
        },
        {
          type: "command",
          badge: "LAYOUT",
          title: "Cycle Split-View Topology (2-Cols / 2-Rows / 3-Grid / 3-Stage / 3-Cols / 2x2)",
          shortcut: "Alt+S",
          run: () => spatial?.cycleTopology(),
        },
        {
          type: "command",
          badge: "JUGGLE",
          title: "Carousel Juggle to Next Split Window (84% Main Stage / 16% Peek)",
          shortcut: "Alt+J",
          run: () => {
            const s = spatial?.getActiveSession();
            if (s && s.tabs.length >= 2) {
              const nextIdx = (s.focusedIndex + 1) % s.tabs.length;
              spatial.focusTabInSession(s, s.tabs[nextIdx], { animate: true });
            }
          },
        },
        {
          type: "command",
          badge: "BALANCE",
          title: "Balance All Split Windows Equal (50/50)",
          shortcut: "Alt+E",
          run: () => {
            const s = spatial?.getActiveSession();
            if (s) {
              s.colSplit = s.topology === "3-cols" ? 33.33 : 50;
              s.colSplit2 = 66.67;
              s.rowSplit = 50;
              s.isEqualized = true;
              spatial.applySessionLayout(s, { animate: true });
              spatial.showStatusToast("Balanced Split (50% / 50%)");
            }
          },
        },
        {
          type: "command",
          badge: "FULLSCREEN",
          title: "Fullscreen Focused Split Window (Hide Other Split Tabs, Keep Cycling)",
          shortcut: "Alt+F",
          run: () => spatial?.toggleSplitFullscreen(),
        },
        {
          type: "command",
          badge: "COMPACT",
          title: "Toggle Auto-Hide Vertical Tabs on Hover (Zen / Arc Compact Sidebar)",
          shortcut: "Alt+C",
          run: () => spatial?.toggleCompactSidebar(),
        },
        {
          type: "command",
          badge: "COMPACT",
          title: "Toggle Auto-Hide Top Bar on Hover (Zen / Arc Compact Top Bar)",
          shortcut: "Alt+T",
          run: () => spatial?.toggleCompactTopbar(),
        },
        {
          type: "command",
          badge: "COMPACT",
          title: "Toggle Full Compact Mode (Both Vertical Tabs & Top Bar Auto-Hide)",
          shortcut: "Ctrl+Alt+C",
          run: () => spatial?.toggleCompactBoth(),
        },
        {
          type: "command",
          badge: "UNSPLIT",
          title: "Exit Split View Back to Single Tabs",
          shortcut: "Alt+U",
          run: () => spatial?.unsplitCurrentSession(),
        },
        {
          type: "command",
          badge: "ESSENTIALS",
          title: "Pin / Unpin Current Tab in Essential Apps Dock",
          run: () => pinPeek?.toggleEssentialForTab(this.win.gBrowser?.selectedTab),
        },
        {
          type: "command",
          badge: "PINS DRAWER",
          title: "Open Pinned Essential Apps Pins Drawer",
          shortcut: "Ctrl+Space",
          run: () => pinPeek?.toggleDrawerPopover?.() || pinPeek?.toggleAppDrawerPopover?.(),
        },
        {
          type: "command",
          badge: "PIN LOCK",
          title: "Lock Current Tab Home URL / Reset Drifted Pinned App",
          shortcut: "Alt+R",
          run: () => pinPeek?.resetCurrentPinnedTab(),
        },
        {
          type: "command",
          badge: "PEEK",
          title: "Open Floating Peek Preview Window",
          shortcut: "Alt+P",
          run: () => pinPeek?.openPeek(),
        },
        {
          type: "command",
          badge: "OVERVIEW",
          title: "Open Bird's-Eye Workspace Overview (All Pages in 3-Column Containers)",
          shortcut: "Alt+W",
          run: () => (this.win.gMozaikaBirdsEye || spatial?.birdseye)?.toggleOverview(),
        },
        ...(spatial?.isWorkspacesEnabled?.()
          ? [
              ...(spatial.getWorkspaces?.() || []).map((ws, idx) => ({
                type: "command",
                badge: "WORKSPACE",
                title: `Switch Workspace: ${ws.name}`,
                shortcut: idx < 9 ? `Alt+${idx + 1}` : undefined,
                run: () => spatial.switchWorkspace(ws.id),
              })),
              {
                type: "command",
                badge: "WORKSPACE",
                title: "Workspace: Next Workspace",
                shortcut: this.win.MozaikaShortcuts?.getShortcut?.("workspaceNext") || "Alt+]",
                run: () => spatial.cycleWorkspace(1),
              },
              {
                type: "command",
                badge: "WORKSPACE",
                title: "Workspace: Previous Workspace",
                shortcut: this.win.MozaikaShortcuts?.getShortcut?.("workspacePrev") || "Alt+[",
                run: () => spatial.cycleWorkspace(-1),
              },
              {
                type: "command",
                badge: "WORKSPACE",
                title: "Workspace: Create New Workspace",
                run: () => spatial.openWorkspaceEditorPopover(null),
              },
            ]
          : []),
        {
          type: "command",
          badge: "THEME",
          title: "Theme: Preset — Obsidian Carbon (Default)",
          run: () => (this.win.gMozaikaTheme || spatial?.theme)?.setPreset("obsidian-carbon"),
        },
        {
          type: "command",
          badge: "THEME",
          title: "Theme: Preset — Arc Violet",
          run: () => (this.win.gMozaikaTheme || spatial?.theme)?.setPreset("arc-violet"),
        },
        {
          type: "command",
          badge: "THEME",
          title: "Theme: Preset — Nord Frost",
          run: () => (this.win.gMozaikaTheme || spatial?.theme)?.setPreset("nord-frost"),
        },
        {
          type: "command",
          badge: "THEME",
          title: "Theme: Preset — Zen Sage",
          run: () => (this.win.gMozaikaTheme || spatial?.theme)?.setPreset("zen-sage"),
        },
        {
          type: "command",
          badge: "THEME",
          title: "Theme: Preset — Midnight OLED",
          run: () => (this.win.gMozaikaTheme || spatial?.theme)?.setPreset("midnight-oled"),
        },
        {
          type: "command",
          badge: "NATIVE",
          title: "Toggle Native Firefox De-Bloat (Hide AI, Pocket, Firefox View & Bloat Menus)",
          run: () => (this.win.gMozaikaDebloat || spatial?.debloat)?.toggleDebloat(),
        },
        {
          type: "command",
          badge: "SETTINGS",
          title: "Open Mozaika Workspace Settings (about:preferences#mozaika)",
          shortcut: "about:mozaika",
          run: () => this.win.gMozaikaPreferences?.openPreferencesPane(),
        },
        {
          type: "command",
          badge: "HOT RELOAD",
          title: "Hot-Reload Mozaika UI & Styles from Disk",
          shortcut: "Ctrl+Alt+R",
          run: () => this.win.gMozaikaDevLoader?.reloadAll(),
        },
      ];
    }

    getIconSVG(item) {
      if (item.icon && (String(item.icon).startsWith("data:") || String(item.icon).startsWith("https://") || String(item.icon).startsWith("http://"))) {
        return `<img class="mozaika-palette-favicon" src="${this.escapeHTML(item.icon)}" alt="" />`;
      }
      if (item.type === "bookmark") {
        return `<svg viewBox="0 0 16 16"><path d="M4 2.5h8a1 1 0 0 1 1 1V14l-5-3-5 3V3.5a1 1 0 0 1 1-1z"></path></svg>`;
      }
      if (item.type === "history") {
        return `<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"></circle><polyline points="8 4.8 8 8 10.4 9.6"></polyline></svg>`;
      }
      if (item.type === "suggestion") {
        return `<svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.5"></circle><line x1="10.4" y1="10.4" x2="14" y2="14"></line></svg>`;
      }
      if (item.type === "tab") {
        if (String(item.badge || "").startsWith("SPLIT")) {
          return `<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" rx="2"></rect><line x1="8" y1="2.5" x2="8" y2="13.5"></line></svg>`;
        }
        return `<svg viewBox="0 0 16 16"><rect x="1.5" y="2.5" width="13" height="11" rx="2"></rect><line x1="1.5" y1="6" x2="14.5" y2="6"></line></svg>`;
      }
      if (item.type === "url") {
        return `<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"></circle><line x1="2" y1="8" x2="14" y2="8"></line><path d="M8 2a9.5 9.5 0 0 1 0 12 9.5 9.5 0 0 1 0-12z"></path></svg>`;
      }
      const b = String(item.badge || "");
      if (b === "THEME") {
        return `<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"></circle><circle cx="6" cy="6.5" r="1" fill="currentColor"></circle><circle cx="10" cy="6.5" r="1" fill="currentColor"></circle><circle cx="8" cy="10" r="1" fill="currentColor"></circle></svg>`;
      }
      if (b === "FULLSCREEN") {
        return `<svg viewBox="0 0 16 16"><polyline points="10 2 14 2 14 6"></polyline><polyline points="6 14 2 14 2 10"></polyline><line x1="14" y1="2" x2="9.5" y2="6.5"></line><line x1="2" y1="14" x2="6.5" y2="9.5"></line></svg>`;
      }
      if (b === "SETTINGS") {
        return `<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="2.2"></circle><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M12.6 3.4l-1.4 1.4M4.8 11.2l-1.4 1.4"></path></svg>`;
      }
      return `<svg viewBox="0 0 16 16"><polyline points="5 4 9 8 5 12"></polyline><line x1="10" y1="12" x2="13" y2="12"></line></svg>`;
    }

    highlightMatchHTML(text, query) {
      const str = String(text || "");
      const q = String(query || "").trim().replace(/^>\s*/, "");
      if (!q) return this.escapeHTML(str);
      const lowerStr = str.toLowerCase();
      const lowerQ = q.toLowerCase();
      const idx = lowerStr.indexOf(lowerQ);
      if (idx === -1) return this.escapeHTML(str);
      const before = str.slice(0, idx);
      const match = str.slice(idx, idx + q.length);
      const after = str.slice(idx + q.length);
      return `${this.escapeHTML(before)}<span class="mozaika-palette-match">${this.escapeHTML(match)}</span>${this.escapeHTML(after)}`;
    }

    _syncClearButton(hasText) {
      const clearBtn = this.doc.getElementById("mozaika-palette-clear-btn");
      if (!clearBtn) return;
      clearBtn.hidden = !hasText;
      if (hasText) {
        clearBtn.removeAttribute?.("hidden");
        clearBtn.style.display = "inline-flex";
      } else {
        clearBtn.setAttribute?.("hidden", "true");
        clearBtn.style.display = "none";
      }
    }

    collectItems(query = "", liveSuggestions = []) {
      const raw = String(query || "").trim();
      const q = raw.toLowerCase();
      const isCommandMode = raw.startsWith(">");
      const cmdQuery = isCommandMode ? raw.slice(1).trim().toLowerCase() : q;
      const items = [];
      const spatial = this.win.gMozaikaSpatial;
      const activeSession = spatial?.getActiveSession();
      const seenUrls = new Set();

      // 1. If in command mode
      if (isCommandMode) {
        for (const cmd of this.getBuiltInCommands()) {
          if (!cmdQuery || `${cmd.title} ${cmd.badge}`.toLowerCase().includes(cmdQuery)) {
            items.push({
              ...cmd,
              fillValue: `> ${cmd.title}`,
            });
          }
        }
        return items;
      }

      // If no query, return empty list (Recent Apps & Bookmarks Quick Hub renders instead)
      if (!raw) {
        return [];
      }

      // 2. Primary Google Search / URL Navigation Item
      const isUrl = this.isUrl(raw);
      if (isUrl) {
        const fullUrl = this.normalizeUrl(raw);
        seenUrls.add(fullUrl.replace(/\/+$/, "").toLowerCase());
        items.push({
          type: "url",
          badge: "NAVIGATE",
          title: `Open ${raw}`,
          subtitle: fullUrl,
          fillValue: raw,
          isPrimaryQuery: true,
          shortcut: "↵",
          run: (shiftKey) => this.navigateToUrl(fullUrl, shiftKey),
        });
      } else {
        items.push({
          type: "suggestion",
          badge: "GOOGLE",
          title: `Search Google for "${raw}"`,
          subtitle: "Press Enter to Search",
          fillValue: raw,
          isPrimaryQuery: true,
          shortcut: "↵",
          run: (shiftKey) => {
            const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(raw)}`;
            this.navigateToUrl(searchUrl, shiftKey);
          },
        });

        // 3. Live Google / Search Engine Suggestions (Only for search keywords, never for URLs!)
        if (Array.isArray(liveSuggestions)) {
          for (const sug of liveSuggestions) {
            if (sug && sug.toLowerCase() !== q) {
              items.push({
                type: "suggestion",
                badge: "SUGGEST",
                title: sug,
                query: sug,
                fillValue: sug,
                shortcut: "↵",
                run: (shiftKey) => {
                  const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(sug)}`;
                  this.navigateToUrl(searchUrl, shiftKey);
                },
              });
            }
          }
        }
      }

      // 4. Matching Open Tabs and Split Windows
      if (this.win.gBrowser) {
        const tabs = spatial ? spatial.getOperableTabs() : Array.from(this.win.gBrowser.tabs);
        for (const tab of tabs) {
          const inSplit = Boolean(activeSession?.tabs?.includes(tab));
          const splitIdx = inSplit ? activeSession.tabs.indexOf(tab) + 1 : 0;
          const title = tab.getAttribute?.("label") || tab.label || "Untitled";
          const url = tab.linkedBrowser?.currentURI?.spec || "";
          const searchStr = `${title} ${url}`.toLowerCase();

          if (searchStr.includes(q)) {
            if (url) seenUrls.add(url.replace(/\/+$/, "").toLowerCase());
            items.push({
              type: "tab",
              badge: inSplit ? `SPLIT #${splitIdx}` : "TAB",
              title,
              subtitle: url,
              fillValue: url || title,
              shortcut:
                tab === this.win.gBrowser.selectedTab
                  ? "Focused"
                  : inSplit
                  ? "Split"
                  : "Switch",
              run: () => {
                if (inSplit && activeSession) {
                  spatial.focusTabInSession(activeSession, tab, { animate: true });
                } else {
                  this.win.gBrowser.selectedTab = tab;
                }
              },
            });
          }
        }
      }

      // 5. Matching Bookmarks & History
      for (const bm of this.getMatchingBookmarksAndHistory(q)) {
        const key = String(bm.subtitle || "").replace(/\/+$/, "").toLowerCase();
        if (key && seenUrls.has(key)) continue;
        if (key) seenUrls.add(key);
        items.push(bm);
      }

      // 6. Matching Workspace Commands
      for (const cmd of this.getBuiltInCommands()) {
        if (`${cmd.title} ${cmd.badge}`.toLowerCase().includes(q)) {
          items.push({
            ...cmd,
            fillValue: cmd.title,
          });
        }
      }

      return items;
    }

    handleInputChange(value) {
      this._lastQuery = value;
      this._userTypedQuery = value;
      if (this._debounceTimer) {
        this.win.clearTimeout(this._debounceTimer);
        this._debounceTimer = null;
      }

      const trimmed = String(value || "").trim();
      this._syncClearButton(Boolean(value && String(value).length > 0));
      if (!trimmed) {
        this._placesHistoryMatches = [];
        this.renderItems("", []);
        return;
      }

      // Hide quick hub immediately on typing and render instant local matches
      this.setQuickHubVisible(false);
      this.renderItems(value, []);

      // Fetch debounced search suggestions + Places bookmarks/history matches
      if (!trimmed.startsWith(">")) {
        const qSeq = ++this._placesQuerySeq;
        this._debounceTimer = this.win.setTimeout(async () => {
          if (this._lastQuery === value && this.isOpen) {
            const [suggestions, places] = await Promise.all([
              trimmed.length >= 2 ? this.fetchSearchSuggestions(value) : Promise.resolve([]),
              this.queryPlacesMatches(trimmed),
            ]);
            if (this._lastQuery === value && this.isOpen && qSeq === this._placesQuerySeq) {
              this._placesHistoryMatches = Array.isArray(places) ? places : [];
              this.renderItems(value, suggestions);
            }
          }
        }, 90);
      }
    }

    renderItems(query = "", liveSuggestions = []) {
      const listEl = this.doc.getElementById("mozaika-palette-list");
      if (!listEl) return;
      const card = this.doc.getElementById("mozaika-search-card") || listEl.closest?.(".mozaika-search-outer-pill");
      const footerEl = this.doc.getElementById("mozaika-palette-footer");

      const raw = String(query || "").trim();
      if (card?.dataset) {
        card.dataset.mode = raw.startsWith(">") ? "command" : this.isUrl(raw) ? "url" : "search";
      }

      this.filteredItems = this.collectItems(query, liveSuggestions);
      if (this.filteredItems.length > 0 && this.selectedIndex >= this.filteredItems.length) {
        this.selectedIndex = 0;
      }
      this.setHTML(listEl, "");

      // When query is empty or has no items, hide list/footer cleanly and display Quick Hub when empty
      if (this.filteredItems.length === 0) {
        listEl.style.display = "none";
        card?.classList.remove("expanded");
        if (footerEl) {
          footerEl.hidden = true;
          footerEl.setAttribute?.("hidden", "true");
          footerEl.style.display = "none";
        }
        if (!raw) {
          this.renderQuickHub();
          this.setQuickHubVisible(true);
        } else {
          this.setQuickHubVisible(false);
        }
        return;
      }

      this.setQuickHubVisible(false);
      listEl.style.display = "block";
      card?.classList.add("expanded");
      if (footerEl) {
        footerEl.hidden = false;
        footerEl.removeAttribute?.("hidden");
        footerEl.style.display = "flex";
      }

      this.filteredItems.forEach((item, idx) => {
        const row = this.createHTML("div");
        row.className = "mozaika-palette-item";
        if (idx === this.selectedIndex) row.classList.add("selected");

        const badgeHTML =
          item.badge && item.badge !== "GOOGLE" && item.badge !== "SUGGEST"
            ? `<span class="mozaika-palette-badge">${this.escapeHTML(item.badge)}</span>`
            : "";

        this.setHTML(
          row,
          `
          <div class="mozaika-palette-item-left">
            <span class="mozaika-palette-icon" title="${this.escapeHTML(item.badge)}">${this.getIconSVG(item)}</span>
            <div class="mozaika-palette-text">
              <div class="mozaika-palette-title">${this.highlightMatchHTML(item.title, query)}</div>
              ${item.subtitle ? `<div class="mozaika-palette-sub">${this.escapeHTML(item.subtitle)}</div>` : ""}
            </div>
          </div>
          <div class="mozaika-palette-item-right">
            ${badgeHTML}
            ${item.shortcut ? `<span class="mozaika-palette-kbd">${this.escapeHTML(item.shortcut)}</span>` : ""}
          </div>
          `
        );

        row.addEventListener("mouseenter", () => {
          this.selectedIndex = idx;
          this.updateSelectionHighlight({ syncInput: false });
        });

        row.addEventListener("click", (e) => {
          this.selectedIndex = idx;
          this.executeSelected(e.shiftKey, query);
        });

        listEl.appendChild(row);
      });
    }

    updateSelectionHighlight(options = {}) {
      const syncInput = Boolean(options?.syncInput);
      const listEl = this.doc.getElementById("mozaika-palette-list");
      if (listEl) {
        const rows = listEl.querySelectorAll(".mozaika-palette-item");
        rows.forEach((r, idx) => {
          r.classList.toggle("selected", idx === this.selectedIndex);
          if (idx === this.selectedIndex) {
            r.scrollIntoView?.({ block: "nearest" });
          }
        });
      }

      if (syncInput) {
        const input = this.doc.getElementById("mozaika-palette-input");
        const item = this.filteredItems[this.selectedIndex];
        if (input) {
          const nextVal = item?.isPrimaryQuery
            ? this._userTypedQuery
            : item?.fillValue ?? item?.title ?? this._userTypedQuery;
          input.value = nextVal;
          this._syncClearButton(Boolean(nextVal && String(nextVal).length > 0));
          try {
            input.setSelectionRange?.(nextVal.length, nextVal.length);
          } catch (_) {}
        }
      }
    }

    executeSelected(shiftKey, rawQuery) {
      const item = this.filteredItems[this.selectedIndex];
      this.close();
      if (item && typeof item.run === "function") {
        item.run(shiftKey);
      } else if (rawQuery && rawQuery.trim()) {
        const q = rawQuery.trim();
        if (this.isUrl(q)) {
          this.navigateToUrl(q, shiftKey);
        } else {
          const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(q)}`;
          this.navigateToUrl(searchUrl, shiftKey);
        }
      }
    }

    open(prefill = "") {
      const overlay = this.doc.getElementById("mozaika-cmd-palette-overlay");
      const input = this.doc.getElementById("mozaika-palette-input");
      if (!overlay) return;

      this.isOpen = true;
      this.selectedIndex = 0;
      this._userTypedQuery = prefill;
      this._isArrowPreviewing = false;
      this.closeLensPopover();
      const card = this.doc.getElementById("mozaika-search-card");
      card?.classList.remove("expanded");
      card?.classList.remove("has-quick-hub");
      if (input) {
        input.value = prefill;
        this.handleInputChange(prefill);
      }
      if (!String(prefill || "").trim()) {
        this.refreshQuickHubData();
      }
      overlay.hidden = false;
      overlay.removeAttribute("hidden");
      overlay.classList.add("open");
      input?.focus?.();
    }

    close() {
      const overlay = this.doc.getElementById("mozaika-cmd-palette-overlay");
      if (!overlay) return;
      if (this._debounceTimer) {
        this.win.clearTimeout(this._debounceTimer);
        this._debounceTimer = null;
      }
      this.isOpen = false;
      this._isArrowPreviewing = false;
      this.closeLensPopover();
      overlay.classList.remove("open");
      overlay.hidden = true;
      overlay.setAttribute("hidden", "true");
      const card = this.doc.getElementById("mozaika-search-card");
      card?.classList.remove("expanded");
      card?.classList.remove("has-quick-hub");
      card?.classList.remove("lens-open");
      this.setQuickHubVisible(false);
      const footerEl = this.doc.getElementById("mozaika-palette-footer");
      if (footerEl) {
        footerEl.hidden = true;
        footerEl.setAttribute?.("hidden", "true");
        footerEl.style.display = "none";
      }
      const micBtn = this.doc.getElementById("mozaika-search-mic-btn");
      micBtn?.classList.remove("listening");
      const input = this.doc.getElementById("mozaika-palette-input");
      if (input && input.placeholder === "Opening Google Voice Search…") {
        input.placeholder = "Search Google or type a URL, or '>' for commands…";
      }
    }

    toggle() {
      if (this.isOpen) this.close();
      else this.open();
    }

    onPaste(event) {
      if (!this.isOpen) return;
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type?.startsWith("image/")) {
          const file = item.getAsFile?.();
          if (file) {
            event.preventDefault();
            this.closeLensPopover();
            this.submitToGoogleLens(file);
            return;
          }
        }
      }
    }

    onKeyDown(event) {
      if (event._mozaikaHandled) return;

      // 1. Ctrl + T: Intercept for Floating Search Bar if enabled
      if (
        event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        !event.metaKey &&
        event.code === "KeyT"
      ) {
        if (this.getPrefBool("mozaika.floating_search.ctrl_t", true)) {
          event._mozaikaHandled = true;
          event.preventDefault();
          event.stopPropagation();
          this.open();
          return;
        }
      }

      // 2. Toggle Floating Search Bar / Command Palette (customizable shortcut, default Ctrl+K)
      const matchesFloating = window.MozaikaShortcuts
        ? window.MozaikaShortcuts.matches(event, "floatingSearch")
        : (event.ctrlKey && !event.altKey && !event.shiftKey && event.code === "KeyK");
      if (matchesFloating) {
        event._mozaikaHandled = true;
        event.preventDefault();
        event.stopPropagation();
        this.toggle();
      }
    }

    escapeHTML(str) {
      return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }
  }

  const instance = new MozaikaFloatingSearch(win);
  win.gMozaikaPalette = instance;
  win.gMozaikaFloatingSearch = instance;
})();
