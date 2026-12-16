#!/usr/bin/env node
/**
 * Mozaika Browser — Omnijar & Chrome Packaging Tool
 * 
 * Packages mozaika/src/ into standard Gecko omni.ja format or synchronizes
 * directly with the isolated Firefox Developer Edition runtime.
 * 
 * Usage:
 *   node tools/package-chrome.mjs --check
 *   node tools/package-chrome.mjs --pack
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { execSync, spawnSync } from "child_process";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");
const srcDir = path.join(repoRoot, "src");
const distDir = path.join(repoRoot, "dist");

console.log("===================================================================");
console.log("  Mozaika Browser — Omnijar & Chrome Packaging Tool");
console.log("===================================================================");

// 1. Source verification
const keyFiles = [
  "browser/components/mozaika/MozaikaBrowserManager.sys.mjs",
  "browser/components/mozaika/aboutDialog.xhtml",
  "browser/components/preferences/MozaikaPreferences.js",
  "browser/components/spatial/SpatialTableManager.js",
  "browser/components/tabs/PinnedTabLock.js",
  "browser/components/theme/MaterialYouEngine.sys.mjs",
  "browser/components/theme/MozaikaThemeManager.sys.mjs",
  "browser/components/debloat/MozaikaDebloatManager.sys.mjs",
  "browser/components/contextmenu/MozaikaContextMenuManager.sys.mjs",
  "browser/components/overview/MozaikaBirdsEyeManager.sys.mjs",
  "browser/components/setup/MozaikaSetupWizard.sys.mjs",
  "browser/components/media/MozaikaMediaManager.sys.mjs",
  "browser/components/media/MozaikaMediaTaskbar.sys.mjs",
  "browser/components/media/MozaikaVolumeParent.sys.mjs",
  "browser/components/media/MozaikaVolumeChild.sys.mjs",
  "browser/components/newtab/MozaikaHomeWidgetHost.sys.mjs",
  "browser/components/newtab/MozaikaNewTabParent.sys.mjs",
  "browser/components/newtab/MozaikaNewTabChild.sys.mjs",
  "browser/components/newtab/mozaika-about-newtab-process.js",
  "browser/components/newtab/mozaika-home.html",
  "browser/components/newtab/mozaika-home.css",
  "browser/components/newtab/mozaika-home.mjs",
  "browser/components/newtab/mozaika-search.mjs",
  "browser/components/newtab/mozaika-wallpaper-engine.mjs",
  "browser/components/newtab/mozaika-widgets.mjs",
  "browser/components/newtab/sample-widgets/mozaika-focus-timer/index.html",
  "browser/components/newtab/sample-widgets/mozaika-focus-timer/manifest.json",
  "browser/components/palette/CommandPalette.js",
  "browser/components/farbling/MozaikaFarblingCore.js",
  "browser/components/farbling/MozaikaFarblingParent.sys.mjs",
  "browser/components/farbling/MozaikaFarblingChild.sys.mjs",
  "browser/themes/shared/icons/essential-pin.svg",
  "browser/themes/shared/icons/glance.svg",
  "browser/themes/shared/icons/lock-home.svg",
  "browser/themes/shared/icons/media-player.svg",
  "browser/themes/shared/icons/overview.svg",
  "browser/themes/shared/icons/plus-bold.svg",
  "browser/themes/shared/icons/split-view.svg",
  "browser/themes/shared/icons/volume-mixer.svg",
  "browser/themes/shared/mozaika.css",
  "browser/themes/wallpapers/cyberpunk.svg",
  "browser/themes/wallpapers/forest.svg",
  "browser/themes/wallpapers/minimal.svg",
  "browser/themes/wallpapers/nebula.svg",
  "browser/themes/wallpapers/obsidian.svg",
  "browser/themes/wallpapers/sunset.svg",
];

let allExist = true;
for (const rel of keyFiles) {
  const full = path.join(srcDir, rel);
  if (!fs.existsSync(full)) {
    console.error(`  [MISSING] ${rel}`);
    allExist = false;
  } else {
    const stat = fs.statSync(full);
    console.log(`  [OK] ${rel} (${(stat.size / 1024).toFixed(1)} KB)`);
  }
}

// Verify moz.build & jar.mn manifest parity with runtime sources
const mozBuildPath = path.join(srcDir, "browser/components/mozaika/moz.build");
const jarMnPath = path.join(srcDir, "browser/components/mozaika/jar.mn");
if (fs.existsSync(mozBuildPath) && fs.existsSync(jarMnPath)) {
  const mozBuildSrc = fs.readFileSync(mozBuildPath, "utf8");
  const jarMnSrc = fs.readFileSync(jarMnPath, "utf8");
  for (const rel of keyFiles) {
    if (rel.endsWith(".sys.mjs")) {
      const base = path.basename(rel);
      if (!mozBuildSrc.includes(base)) {
        console.error(`  [MANIFEST MISSING] ${rel} not listed in moz.build EXTRA_JS_MODULES`);
        allExist = false;
      }
    }
    if (!jarMnSrc.includes(`src/${rel}`)) {
      console.error(`  [MANIFEST MISSING] ${rel} not mapped under resource://mozaika/src/ in jar.mn`);
      allExist = false;
    }
  }
  if (/^\s*content\/browser\/mozaika\/[^/]+\.sys\.mjs\s/m.test(jarMnSrc)) {
    console.error("  [MANIFEST DUPLICATE] jar.mn should not duplicate top-level *.sys.mjs in content/browser/mozaika/");
    allExist = false;
  }
  if (!jarMnSrc.includes("% resource mozaika %content/browser/mozaika/src/")) {
    console.error("  [MANIFEST MISSING] jar.mn must register % resource mozaika %content/browser/mozaika/src/");
    allExist = false;
  }
}

if (!allExist) {
  console.error("\nPackaging aborted: Missing essential source files.");
  process.exit(1);
}

// 2. Package into omni archive if requested
const shouldPack = process.argv.includes("--pack") || process.argv.includes("-p");
if (shouldPack) {
  if (!fs.existsSync(distDir)) {
    fs.mkdirSync(distDir, { recursive: true });
  }

  const outOmni = path.join(distDir, "mozaika-chrome.omni.ja");
  console.log(`\nPackaging mozaika source into: ${outOmni}...`);

  // Use Python zipfile with 0 or 9 compression (standard Gecko omni.ja format)
  const pyScript = `
import zipfile, os

src_dir = r"${srcDir}"
out_zip = r"${outOmni}"

with zipfile.ZipFile(out_zip, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
    for root, dirs, files in os.walk(src_dir):
        for f in files:
            full = os.path.join(root, f)
            rel = os.path.relpath(full, src_dir)
            # Gecko chrome convention: chrome/mozaika/...
            arcname = 'chrome/mozaika/' + rel.replace('\\\\', '/')
            zf.write(full, arcname)

print(f"Packed {out_zip} successfully: {os.path.getsize(out_zip) / 1024:.1f} KB")
`;

  try {
    const res = spawnSync("python", ["-c", pyScript], {
      cwd: repoRoot,
      stdio: "inherit",
    });
    if (res.status !== 0) {
      throw new Error(`Process exited with code ${res.status}`);
    }
    console.log("Omnijar packaging completed successfully! ✨");
  } catch (err) {
    console.error("Packaging failed:", err.message);
    process.exit(1);
  }
} else {
  console.log("\nSource audit passed. Use --pack to generate mozaika-chrome.omni.ja.");
}
