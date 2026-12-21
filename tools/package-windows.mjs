#!/usr/bin/env node
/**
 * ============================================================================
 * Mozaika Browser — Standalone Windows x64 Packager (Portable ZIP + Setup EXE)
 * ============================================================================
 * Builds two ready-to-share Windows x64 packages under dist/:
 *   1. dist/Mozaika-Windows-x64-Portable.zip   (Unzip & double-click mozaika.exe)
 *   2. dist/Mozaika-Setup-x64.exe              (Per-user installer, shortcuts & uninstaller)
 */

import fs from "fs";
import path from "path";
import { execSync, spawnSync } from "child_process";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");
const distDir = path.join(repoRoot, "dist");
const runtimeSrc = path.join(repoRoot, ".runtime", "firefox-dev");
const icoPath = path.join(repoRoot, "branding", "mozaika.ico");

const SEVEN_ZIP = fs.existsSync("C:\\Program Files\\7-Zip\\7z.exe")
  ? "C:\\Program Files\\7-Zip\\7z.exe"
  : "7z";

console.log("===================================================================");
console.log("  Mozaika Browser — Windows x64 Distribution Packager");
console.log("===================================================================\n");

if (!fs.existsSync(runtimeSrc)) {
  console.error("ERROR: Gecko runtime not found at:", runtimeSrc);
  process.exit(1);
}

// 1. Rebuild native launcher (mozaika.exe) with latest portable/installed logic & icon
console.log("[1/5] Building native mozaika.exe launcher...");
execSync("node tools/build-launcher.mjs", { cwd: repoRoot, stdio: "inherit" });

// 2. Stage clean standalone bundle
const stageRoot = path.join(distDir, "_stage_win64");
const appStage = path.join(stageRoot, "app");
const portableStage = path.join(stageRoot, "portable");
const portableInner = path.join(portableStage, "Mozaika-Portable");

fs.rmSync(stageRoot, { recursive: true, force: true });
fs.mkdirSync(appStage, { recursive: true });

console.log("\n[2/5] Staging standalone Mozaika Browser files...");

function copyTreeFiltered(src, dest, skipNames = new Set()) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (skipNames.has(entry.name)) continue;
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyTreeFiltered(s, d, skipNames);
    } else if (entry.isFile()) {
      fs.copyFileSync(s, d);
    }
  }
}

// Launcher
fs.copyFileSync(path.join(repoRoot, "mozaika.exe"), path.join(appStage, "mozaika.exe"));

// Branded Gecko runtime -> mozaika-core/
const coreDest = path.join(appStage, "mozaika-core");
copyTreeFiltered(runtimeSrc, coreDest, new Set(["minidumps", "crashreporter-symbols", "update-settings.ini", "mozaika.exe"]));

// Ensure clean mozaika.exe inside mozaika-core/ with patched M icon
const coreFxExe = path.join(coreDest, "firefox.exe");
const coreMozExe = path.join(coreDest, "mozaika.exe");
if (fs.existsSync(coreFxExe)) {
  fs.copyFileSync(coreFxExe, coreMozExe);
  const privateIcoPath = path.join(repoRoot, "branding", "mozaika-private.ico");
  const privArg = fs.existsSync(privateIcoPath) ? ` "${privateIcoPath}"` : "";
  for (const bin of [coreMozExe, coreFxExe]) {
    execSync(`python tools/patch-runtime-icon.py "${bin}" "${icoPath}"${privArg}`, {
      cwd: repoRoot,
      stdio: "inherit",
    });
  }
  const corePrivExe = path.join(coreDir, "private_browsing.exe");
  if (fs.existsSync(corePrivExe) && fs.existsSync(privateIcoPath)) {
    execSync(`python tools/patch-runtime-icon.py "${corePrivExe}" "${privateIcoPath}" "${privateIcoPath}"`, {
      cwd: repoRoot,
      stdio: "inherit",
    });
  }
}

// Sync AutoConfig, policies, icons, and application.ini inside mozaika-core/
const corePrefDir = path.join(coreDest, "defaults", "pref");
const coreDistDir = path.join(coreDest, "distribution");
fs.mkdirSync(corePrefDir, { recursive: true });
fs.mkdirSync(coreDistDir, { recursive: true });
fs.copyFileSync(path.join(repoRoot, "dev-loader", "config.js"), path.join(coreDest, "config.js"));
fs.copyFileSync(path.join(repoRoot, "dev-loader", "config-prefs.js"), path.join(corePrefDir, "config-prefs.js"));
fs.copyFileSync(path.join(repoRoot, "dev-loader", "autoconfig.js"), path.join(corePrefDir, "autoconfig.js"));
fs.copyFileSync(
  path.join(repoRoot, "src", "browser", "app", "distribution", "policies.json"),
  path.join(coreDistDir, "policies.json")
);

for (const iconsRel of [
  path.join("browser", "chrome", "icons", "default"),
  path.join("chrome", "icons", "default"),
]) {
  const iconDir = path.join(coreDest, iconsRel);
  fs.mkdirSync(iconDir, { recursive: true });
  fs.copyFileSync(icoPath, path.join(iconDir, "main-window.ico"));
  fs.copyFileSync(icoPath, path.join(iconDir, "default.ico"));
}

const coreIni = path.join(coreDest, "application.ini");
if (fs.existsSync(coreIni)) {
  let ini = fs.readFileSync(coreIni, "utf8");
  ini = ini.replace(/^Name=.*$/m, "Name=Mozaika");
  ini = ini.replace(/^RemotingName=.*$/m, "RemotingName=mozaika");
  ini = ini.replace(/^Vendor=.*$/m, "Vendor=Mozaika");
  ini = ini.replace(/^CodeName=.*$/m, "CodeName=Mozaika Browser");
  fs.writeFileSync(coreIni, ini);
}

// Copy Mozaika chrome sources (src/browser/) & minimal dev-loader config sync files
copyTreeFiltered(
  path.join(repoRoot, "src", "browser"),
  path.join(appStage, "src", "browser"),
  new Set(["__pycache__", ".DS_Store"])
);

const stageDevLoader = path.join(appStage, "dev-loader");
fs.mkdirSync(stageDevLoader, { recursive: true });
for (const f of ["config.js", "config-prefs.js", "autoconfig.js"]) {
  fs.copyFileSync(path.join(repoRoot, "dev-loader", f), path.join(stageDevLoader, f));
}

// Copy branding assets (only needed .ico & .png files, skip huge 1024px masters except dark/light/master)
const stageBranding = path.join(appStage, "branding");
fs.mkdirSync(stageBranding, { recursive: true });
for (const entry of fs.readdirSync(path.join(repoRoot, "branding"), { withFileTypes: true })) {
  if (!entry.isFile()) continue;
  if (entry.name.endsWith(".ico") || entry.name.endsWith(".png") || entry.name.endsWith(".svg")) {
    if (entry.name.includes("1024") || entry.name === "mozaika-master.png") continue;
    fs.copyFileSync(path.join(repoRoot, "branding", entry.name), path.join(stageBranding, entry.name));
  }
}

function makeZip(sourceDir, outZipPath) {
  if (fs.existsSync(outZipPath)) fs.unlinkSync(outZipPath);
  const res = spawnSync(SEVEN_ZIP, ["a", "-tzip", "-mx=5", "-mmt=on", outZipPath, "*"], {
    cwd: sourceDir,
    stdio: "inherit",
  });
  if (res.status !== 0) {
    throw new Error(`7z failed creating ${outZipPath} (exit ${res.status})`);
  }
}

// 3. Build Portable ZIP (dist/Mozaika-Windows-x64-Portable.zip)
console.log("\n[3/5] Building Portable ZIP (dist/Mozaika-Windows-x64-Portable.zip)...");
fs.mkdirSync(portableInner, { recursive: true });
copyTreeFiltered(appStage, portableInner);
fs.writeFileSync(
  path.join(portableInner, "portable.txt"),
  "Mozaika Portable Mode — keeps browsing profile inside .\\profile next to mozaika.exe.\r\n"
);
fs.writeFileSync(
  path.join(portableInner, "README-PORTABLE.txt"),
  [
    "Mozaika Browser — Portable Windows x64 Edition",
    "================================================",
    "1. Extract this folder anywhere on your Windows 10/11 PC.",
    "2. Double-click mozaika.exe to launch.",
    "3. All your bookmarks, spaces, and settings are saved inside .\\profile.",
    "   No admin rights or installation required!",
    "",
  ].join("\r\n")
);

const portableZipPath = path.join(distDir, "Mozaika-Windows-x64-Portable.zip");
makeZip(portableStage, portableZipPath);

// 4. Build Per-User Windows Setup Installer (dist/Mozaika-Setup-x64.exe)
console.log("\n[4/5] Building Native Windows Setup Installer (dist/Mozaika-Setup-x64.exe)...");
fs.copyFileSync(path.join(repoRoot, "src", "installer", "install-finish.ps1"), path.join(appStage, "install-finish.ps1"));
fs.copyFileSync(path.join(repoRoot, "src", "installer", "uninstall.ps1"), path.join(appStage, "uninstall.ps1"));

const payloadZipPath = path.join(stageRoot, "Mozaika-Payload.zip");
makeZip(appStage, payloadZipPath);

// Compile native Win32 setup stub
const setupRc = path.join(repoRoot, "src", "installer", "mozaika_setup.rc");
const setupRes = path.join(stageRoot, "mozaika_setup.res");
const setupCpp = path.join(repoRoot, "src", "installer", "mozaika_setup.cpp");
const setupStubExe = path.join(stageRoot, "mozaika_setup_stub.exe");

execSync(`windres "${setupRc}" -O coff -o "${setupRes}"`, { cwd: repoRoot, stdio: "inherit" });
execSync(
  `g++ -mwindows -O3 -s -static -municode "${setupCpp}" "${setupRes}" -o "${setupStubExe}" -lgdiplus -ldwmapi -lcomctl32 -lshell32 -lole32 -luuid`,
  { cwd: repoRoot, stdio: "inherit" }
);

// Assemble self-extracting installer: [stub][payload.zip][uint64 size]["MOZAIKA_SFX_V1\0\0"]
const setupFinalPath = path.join(distDir, "Mozaika-Setup-x64.exe");
if (fs.existsSync(setupFinalPath)) fs.unlinkSync(setupFinalPath);

const stubBytes = fs.readFileSync(setupStubExe);
const payloadSize = BigInt(fs.statSync(payloadZipPath).size);
const footer = Buffer.alloc(24);
footer.writeBigUInt64LE(payloadSize, 0);
Buffer.from("MOZAIKA_SFX_V1\0\0", "ascii").copy(footer, 8);

const outFd = fs.openSync(setupFinalPath, "w");
try {
  fs.writeSync(outFd, stubBytes);
  const inFd = fs.openSync(payloadZipPath, "r");
  try {
    const chunk = Buffer.alloc(4 * 1024 * 1024);
    let bytesRead = 0;
    while ((bytesRead = fs.readSync(inFd, chunk, 0, chunk.length, null)) > 0) {
      fs.writeSync(outFd, chunk, 0, bytesRead);
    }
  } finally {
    fs.closeSync(inFd);
  }
  fs.writeSync(outFd, footer);
} finally {
  fs.closeSync(outFd);
}

// 5. Cleanup temporary staging directory
console.log("\n[5/5] Cleaning staging directory...");
fs.rmSync(stageRoot, { recursive: true, force: true });

const zipMB = (fs.statSync(portableZipPath).size / (1024 * 1024)).toFixed(1);
const exeMB = (fs.statSync(setupFinalPath).size / (1024 * 1024)).toFixed(1);
console.log("\n===================================================================");
console.log("  Mozaika Browser Windows x64 Packages Ready!");
console.log("===================================================================");
console.log(`  [Portable ZIP] ${portableZipPath} (${zipMB} MB)`);
console.log(`  [Setup EXE]    ${setupFinalPath} (${exeMB} MB)`);
console.log("===================================================================\n");
