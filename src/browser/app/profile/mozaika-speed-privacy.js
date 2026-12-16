// =============================================================================
// Mozaika Browser — Speed (Fastfox + Smoothfox 120Hz) & Privacy (Betterfox/Arkenfox)
// Can be used as user.js / autoconfig defaults or compiled into greprefs.js
// =============================================================================

// -----------------------------------------------------------------------------
// 1. SPEED & COMPOSITOR TUNING (Fastfox v154 + Layer Compositor)
// -----------------------------------------------------------------------------
user_pref("gfx.webrender.all", true);
user_pref("gfx.webrender.precache-shaders", true);
user_pref("gfx.webrender.compositor", true);
user_pref("gfx.webrender.layer-compositor", true);
user_pref("gfx.content.skia-font-cache-size", 20);
user_pref("gfx.canvas.accelerated", true);
user_pref("gfx.canvas.accelerated.cache-items", 8192);
user_pref("gfx.canvas.accelerated.cache-size", 512);
user_pref("layers.gpu-process.enabled", true);
user_pref("media.hardware-video-decoding.force-enabled", true);
user_pref("browser.startup.preXulSkeletonUI", false);
user_pref("browser.startup.blankWindow", false);
user_pref("layout.css.corner-shape.enabled", true);

// Smart Tab Unloading & Memory Discipline
user_pref("browser.tabs.unloadOnLowMemory", true);
user_pref("browser.tabs.min_inactive_duration_before_unload", 300000);
user_pref("browser.tabs.unloadTabInContextMenu", true);
user_pref("browser.tabs.fadeOutExplicitlyUnloadedTabs", true);

// Memory, Disk & Media Cache Balance (Fastfox + JS Bytecode Cache)
user_pref("browser.cache.disk.enable", true); // Keep HTTP & JS bytecode disk cache fast across startups
user_pref("browser.cache.disk.smart_size.enabled", false);
user_pref("browser.cache.disk.capacity", 512000); // 512 MB cap
user_pref("browser.cache.disk.preload_chunk_count", 8);
user_pref("browser.cache.jsbc_compression_level", 3);
user_pref("browser.cache.memory.enable", true);
user_pref("browser.cache.memory.capacity", 65536); // 64 MB RAM cache (above FF legacy 32 MB cap)
user_pref("browser.cache.memory.max_entry_size", 10240);
user_pref("browser.sessionhistory.max_total_viewers", -1);
user_pref("browser.startup.page", 3); // Restore open tabs, vertical folders & workspaces across restarts
user_pref("browser.sessionstore.resume_from_crash", true);
user_pref("browser.sessionstore.interval", 3000); // Save session & folder state promptly so closed tabs never return on restart
user_pref("browser.sessionstore.max_tabs_undo", 10);
user_pref("browser.tabs.groups.enabled", true);
user_pref("media.memory_cache_max_size", 65536);
user_pref("media.cache_readahead_limit", 3600);
user_pref("media.cache_resume_threshold", 1800);
user_pref("image.mem.decode_bytes_at_a_time", 32768);

// Network & HTTP/3 Pipelining
user_pref("network.buffer.cache.size", 65535);
user_pref("network.buffer.cache.count", 48);
user_pref("network.http.max-connections", 1800);
user_pref("network.http.max-persistent-connections-per-server", 10);
user_pref("network.http.max-urgent-start-excessive-connections-per-host", 5);
user_pref("network.http.request.max-start-delay", 5);
user_pref("network.http.pacing.requests.enabled", false);
user_pref("network.dnsCacheEntries", 10000);
user_pref("network.dnsCacheExpiration", 3600);
user_pref("network.ssl_tokens_cache_capacity", 10240);
user_pref("network.http.speculative-parallel-limit", 0); // Prevent privacy-leaking speculative connections
user_pref("browser.urlbar.speculativeConnect.enabled", false);
user_pref("browser.places.speculativeConnect.enabled", false);
user_pref("network.dns.disablePrefetch", true);
user_pref("network.dns.disablePrefetchFromHTTPS", true);
user_pref("network.prefetch-next", false);

// Content Paint & 120Hz MSD Spring Smooth Scrolling (Zen + Betterfox Smoothfox)
user_pref("nglayout.initialpaint.delay", 5);
user_pref("nglayout.initialpaint.delay_in_oopif", 5);
user_pref("content.notify.interval", 100000);
user_pref("apz.overscroll.enabled", true);
user_pref("general.smoothScroll", true);
user_pref("general.smoothScroll.msdPhysics.enabled", true);
user_pref("general.smoothScroll.currentVelocityWeighting", "0.15");
user_pref("general.smoothScroll.stopDecelerationWeighting", "0.6");
user_pref("mousewheel.min_line_scroll_amount", 10);
user_pref("general.smoothScroll.mouseWheel.durationMinMS", 80);
user_pref("general.smoothScroll.msdPhysics.continuousMotionMaxDeltaMS", 12);
user_pref("general.smoothScroll.msdPhysics.motionBeginSpringConstant", 600);
user_pref("general.smoothScroll.msdPhysics.regularSpringConstant", 650);
user_pref("general.smoothScroll.msdPhysics.slowdownMinDeltaMS", 25);
user_pref("general.smoothScroll.msdPhysics.slowdownMinDeltaRatio", "2");
user_pref("general.smoothScroll.msdPhysics.slowdownSpringConstant", 250);
user_pref("mousewheel.default.delta_multiplier_y", 200);
user_pref("mozaika.scrolling.profile", "msd-120hz");

// -----------------------------------------------------------------------------
// 2. PRIVACY, FINGERPRINT FARBLING & TRACKER BLOCKING (Securefox + Mozaika)
// -----------------------------------------------------------------------------
user_pref("browser.contentblocking.category", "strict");
user_pref("network.cookie.cookieBehavior", 5); // Total Cookie Protection (dFPI)
user_pref("privacy.partition.network_state", true);
user_pref("privacy.partition.serviceWorkers", true);
user_pref("privacy.bounceTrackingProtection.mode", 1);
user_pref("privacy.query_stripping.enabled", true);
user_pref("privacy.query_stripping.enabled.pbmode", true);
user_pref("privacy.trackingprotection.enabled", true);
user_pref("privacy.trackingprotection.socialtracking.enabled", true);
user_pref("privacy.trackingprotection.cryptomining.enabled", true);
user_pref("privacy.trackingprotection.fingerprinting.enabled", true);
user_pref("privacy.globalprivacycontrol.enabled", true);
user_pref("network.http.referer.XOriginTrimmingPolicy", 2);

// Yield Gecko RFP/FPP to Mozaika's deterministic Brave-style Farbling engine (matches config.js)
user_pref("privacy.resistFingerprinting", false);
user_pref("privacy.fingerprintingProtection", false);
user_pref("privacy.fingerprintingProtection.overrides", "");
user_pref("webgl.enable-debug-renderer-info", false);
user_pref("beacon.enabled", false);
user_pref("dom.battery.enabled", false);

// Contextual Identities (Workspace Containers)
user_pref("privacy.userContext.enabled", true);
user_pref("privacy.userContext.ui.enabled", true);

// HTTPS-Only Mode & Transport / PDF Hardening (Betterfox v154)
user_pref("dom.security.https_only_mode", true);
user_pref("dom.security.https_only_mode_send_http_background_request", false);
user_pref("security.tls.enable_0rtt_data", false);
user_pref("security.OCSP.enabled", 0);
user_pref("pdfjs.enableScripting", false);
user_pref("network.IDN_show_punycode", true);

// -----------------------------------------------------------------------------
// 3. ZERO TELEMETRY, STUDIES, POCKET & SPONSORED BLOAT
// -----------------------------------------------------------------------------
user_pref("datareporting.policy.dataSubmissionEnabled", false);
user_pref("datareporting.healthreport.uploadEnabled", false);
user_pref("datareporting.usage.uploadEnabled", false);
user_pref("dom.private-attribution.submission.enabled", false);
user_pref("toolkit.telemetry.unified", false);
user_pref("toolkit.telemetry.enabled", false);
user_pref("toolkit.telemetry.dap_enabled", false);
user_pref("toolkit.telemetry.server", "data:,");
user_pref("browser.ping-centre.telemetry", false);
user_pref("browser.urlbar.quicksuggest.dataCollection.enabled", false);
user_pref("browser.urlbar.merino.endpointURL", "");
user_pref("browser.search.serpEventTelemetry.enabled", false);
user_pref("browser.search.serpEventTelemetryCategorization.enabled", false);
user_pref("browser.crashReports.unsubmittedCheck.enabled", false);
user_pref("browser.crashReports.unsubmittedCheck.autoSubmit2", false);
user_pref("security.protectionspopup.recordEventTelemetry", false);
user_pref("network.trr.confirmation_telemetry_enabled", false);
user_pref("toolkit.telemetry.archive.enabled", false);
user_pref("toolkit.telemetry.newProfilePing.enabled", false);
user_pref("toolkit.telemetry.shutdownPingSender.enabled", false);
user_pref("toolkit.telemetry.updatePing.enabled", false);
user_pref("toolkit.telemetry.bhrPing.enabled", false);
user_pref("toolkit.telemetry.firstShutdownPing.enabled", false);
user_pref("toolkit.telemetry.coverage.opt-out", true);
user_pref("toolkit.coverage.opt-out", true);
user_pref("toolkit.coverage.endpoint.base", "");
user_pref("app.shield.optoutstudies.enabled", false);
user_pref("app.normandy.enabled", false);
user_pref("app.normandy.api_url", "");
user_pref("nimbus.rollouts.enabled", false);
user_pref("breakpad.reportURL", "");
user_pref("browser.tabs.crashReporting.sendReport", false);
user_pref("extensions.pocket.enabled", false);
user_pref("browser.newtabpage.enabled", true);
user_pref("browser.newtab.preload", true);
user_pref("browser.newtabpage.activity-stream.testing.shouldInitializeFeeds", true);
user_pref("browser.newtabpage.activity-stream.feeds.telemetry", false);
user_pref("browser.newtabpage.activity-stream.telemetry", false);
user_pref("browser.newtabpage.activity-stream.showSponsored", false);
user_pref("browser.newtabpage.activity-stream.showSponsoredTopSites", false);
user_pref("browser.newtabpage.activity-stream.showSponsoredCheckboxes", false);
user_pref("browser.newtabpage.activity-stream.feeds.section.topstories", false);
user_pref("browser.newtabpage.activity-stream.feeds.system.topstories", false);
user_pref("browser.newtabpage.activity-stream.feeds.recommendationprovider", false);
user_pref("browser.discovery.enabled", false);
user_pref("extensions.getAddons.showPane", false);
user_pref("extensions.htmlaboutaddons.recommendations.enabled", false);

// -----------------------------------------------------------------------------
// 3B. KILL AI CHATBOT, FIREFOX VIEW, SHOPPING, RELAY, VPN & URLBAR BLOAT
// -----------------------------------------------------------------------------
user_pref("browser.ai.control.default", "blocked");
user_pref("browser.ml.enable", false);
user_pref("browser.ml.chat.enabled", false);
user_pref("browser.ml.chat.sidebar", false);
user_pref("browser.ml.chat.shortcuts", false);
user_pref("browser.ml.chat.menu", false);
user_pref("browser.ml.chat.page", false);
user_pref("browser.ml.linkPreview.enabled", false);
user_pref("extensions.ml.enabled", false);
user_pref("browser.tabs.groups.smart.enabled", false);

user_pref("browser.nova.enabled", false);
user_pref("pdfjs.enableNova", false);
user_pref("browser.mini-window.enabled", false);
user_pref("browser.tabs.notes.enabled", false);
user_pref("browser.tabs.hoverPreview.enabled", false);
user_pref("browser.tabs.groups.hoverPreview.enabled", false);
user_pref("browser.aboutwelcome.enabled", false);

user_pref("browser.tabs.firefox-view", false);
user_pref("browser.tabs.firefox-view-next", false);
user_pref("browser.shopping.experience2023.enabled", false);
user_pref("browser.shopping.experience2023.optedIn", 2);
user_pref("browser.shopping.experience2023.active", false);
user_pref("signon.firefoxRelay.feature", "disabled");
user_pref("browser.vpn_promo.enabled", false);
user_pref("browser.promo.focus.enabled", false);
user_pref("browser.promo.pin.enabled", false);
user_pref("identity.fxaccounts.toolbar.pxiToolbarEnabled", false);
user_pref("browser.preferences.moreFromMozilla", false);
user_pref("browser.shell.customIcon.enabled", false);
user_pref("app.update.enabled", false);
user_pref("app.update.auto", false);
user_pref("app.update.background.enabled", false);
user_pref("browser.compactmode.show", true);
user_pref("browser.aboutConfig.showWarning", false);
user_pref("full-screen-api.transition-duration.enter", "0 0");
user_pref("full-screen-api.transition-duration.leave", "0 0");
user_pref("full-screen-api.warning.timeout", 0);

user_pref("browser.urlbar.keepPanelOpenDuringImeComposition", true);
user_pref("browser.urlbar.closeOnWindowBlur", false);
user_pref("findbar.highlightAll", true);
user_pref("browser.download.open_pdf_attachments_inline", true);

user_pref("browser.urlbar.quicksuggest.enabled", false);
user_pref("browser.urlbar.suggest.quicksuggest.nonsponsored", false);
user_pref("browser.urlbar.suggest.quicksuggest.sponsored", false);
user_pref("browser.urlbar.trending.featureGate", false);
user_pref("browser.urlbar.suggest.trending", false);
user_pref("browser.urlbar.addons.featureGate", false);
user_pref("browser.urlbar.mdn.featureGate", false);
user_pref("browser.urlbar.pocket.featureGate", false);
user_pref("browser.urlbar.weather.featureGate", false);
user_pref("browser.urlbar.yelp.featureGate", false);

user_pref("browser.newtabpage.activity-stream.asrouter.userprefs.cfr.addons", false);
user_pref("browser.newtabpage.activity-stream.asrouter.userprefs.cfr.features", false);
user_pref("browser.messaging-system.whatsNewPanel.enabled", false);
user_pref("browser.uitour.enabled", false);
user_pref("browser.uitour.url", "");
// NOTE: Do NOT hardcode sidebar.main.tools in user.js, as user tool selections must persist in prefs.js.

// Keep Menu Bar permanently hidden (even when Alt is pressed) & caption controls inline in #nav-bar
user_pref("ui.key.menuAccessKeyFocuses", false);
user_pref("ui.key.menuAccessKey", 0);
user_pref("browser.tabs.inTitlebar", 1);
user_pref("browser.tabs.closeWindowWithLastTab", false);
user_pref("browser.ctrlTab.sortByRecentlyUsed", true);
user_pref("browser.tabs.dragDrop.moveOverThresholdPercent", 50);
user_pref("browser.tabs.dragDrop.createGroup.delayMS", 550);

// -----------------------------------------------------------------------------
// 4. MOZAIKA CUSTOM ENGINE & MATERIAL YOU PREFS
// -----------------------------------------------------------------------------
user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);
user_pref("mozaika.spatial.enabled", true);
user_pref("mozaika.spatial.smartInputGuard", true);
user_pref("mozaika.spatial.tileGap", 8);
user_pref("mozaika.splitView.badgeMode", "on");
user_pref("mozaika.pinned.urlLockEnabled", true);
user_pref("mozaika.peek.enabled", true);
user_pref("mozaika.peek.activationMethod", "alt");
user_pref("browser.altClickSave", false);
user_pref("mozaika.shortcuts.glanceOpen", "Alt+P");
user_pref("mozaika.shortcuts.glanceExpand", "Alt+Enter");
user_pref("mozaika.shortcuts.splitArrows", "both");
user_pref("mozaika.shortcuts.splitToggle", "Alt+V");
user_pref("mozaika.shortcuts.splitFullscreen", "Alt+F");
user_pref("mozaika.shortcuts.splitCycle", "Alt+S");
user_pref("mozaika.shortcuts.splitJuggle", "Alt+J");
user_pref("mozaika.shortcuts.splitEqualize", "Alt+E");
user_pref("mozaika.shortcuts.splitExit", "Alt+U");
user_pref("mozaika.shortcuts.birdseye", "Alt+W");
user_pref("mozaika.shortcuts.compactSidebar", "Alt+C");
user_pref("mozaika.shortcuts.compactTopbar", "Alt+T");
user_pref("mozaika.shortcuts.lockPinned", "Alt+R");
user_pref("mozaika.shortcuts.workspacePrev", "Alt+[");
user_pref("mozaika.shortcuts.workspaceNext", "Alt+]");
user_pref("mozaika.workspaces.enabled", true);
user_pref("mozaika.workspaces.active", "ws-default");
user_pref("mozaika.workspaces.scrollWheel", true);
user_pref("mozaika.debloat.enabled", true);
user_pref("mozaika.farbling.mode", "balanced");
user_pref("mozaika.farbling.canvas.enabled", true);
user_pref("mozaika.farbling.audio.enabled", true);
user_pref("mozaika.farbling.webgl.enabled", true);
user_pref("mozaika.farbling.clientrects.enabled", true);
user_pref("mozaika.farbling.hardware.enabled", true);
// Note: `mozaika.theme.*` defaults live on the default pref branch (config.js / MozaikaBrowserManager)
// rather than user.js so user appearance/blur choices persist in prefs.js across restarts.
user_pref("mozaika.home.enabled", true);
user_pref("mozaika.home.gridPreset", "5x4");
user_pref("mozaika.home.iconSize", "medium");
user_pref("mozaika.taskbar.mediaControls", true);
user_pref("mozaika.media.sidebarCompact", true);
user_pref("mozaika.dev.hotReload", false);
