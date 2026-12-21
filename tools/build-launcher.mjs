#!/usr/bin/env node
/**
 * ============================================================================
 * Mozaika Browser — Launcher & Binary Packaging Tool
 * ============================================================================
 * Compiles the native C++ standalone launcher (mozaika.exe) with embedded icons,
 * manifest, version resources, and patches the Gecko runtime binary.
 */

import fs from "fs";
import path from "path";
import { execSync } from "child_process";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");

console.log("===================================================================");
console.log("  Mozaika Browser — Native Binary Build & Packaging");
console.log("===================================================================\n");

// 1. Verify Branding & Icon Assets (sync from source-dark.jpg / source-light.jpg when newer)
const icoPath = path.join(repoRoot, "branding", "mozaika.ico");
const privateIcoPath = path.join(repoRoot, "branding", "mozaika-private.ico");
const darkSrc = path.join(repoRoot, "branding", "source-dark.jpg");
const lightSrc = path.join(repoRoot, "branding", "source-light.jpg");
const privateSrc = path.join(repoRoot, "branding", "source-private.jpg");
const needsIconGen =
  !fs.existsSync(icoPath) ||
  (fs.existsSync(privateSrc) && !fs.existsSync(privateIcoPath)) ||
  (fs.existsSync(darkSrc) && fs.statSync(darkSrc).mtimeMs > fs.statSync(icoPath).mtimeMs) ||
  (fs.existsSync(lightSrc) && fs.statSync(lightSrc).mtimeMs > fs.statSync(icoPath).mtimeMs) ||
  (fs.existsSync(privateSrc) && fs.existsSync(privateIcoPath) && fs.statSync(privateSrc).mtimeMs > fs.statSync(privateIcoPath).mtimeMs);
if (needsIconGen) {
  console.log("[1/4] Generating branding assets from icon master...");
  execSync("python tools/generate-icon.py", { cwd: repoRoot, stdio: "inherit" });
} else {
  console.log(`[1/4] Icon verified: ${icoPath} (${fs.statSync(icoPath).size.toLocaleString()} bytes)`);
}

// 2. Compile Windows Resource Script (mozaika.rc -> mozaika.res)
console.log("[2/4] Compiling Windows Resources (mozaika.rc)...");
const rcFile = path.join(repoRoot, "src", "launcher", "mozaika.rc");
const resFile = path.join(repoRoot, "src", "launcher", "mozaika.res");
execSync(`windres "${rcFile}" -O coff -o "${resFile}"`, { cwd: repoRoot, stdio: "inherit" });
console.log(`      Generated resource object: ${resFile}`);

// 3. Compile Native Launcher (mozaika.exe)
console.log("[3/4] Linking standalone native launcher (mozaika.exe)...");
const cppFile = path.join(repoRoot, "src", "launcher", "mozaika_launcher.cpp");
const outExe = path.join(repoRoot, "mozaika.exe");
const compileCmd = `g++ -mwindows -O3 -s -static -municode "${cppFile}" "${resFile}" -o "${outExe}" -lshlwapi -lshell32 -lole32 -luuid -ladvapi32`;
execSync(compileCmd, { cwd: repoRoot, stdio: "inherit" });
const exeSize = fs.statSync(outExe).size;
console.log(`      Compiled standalone binary: ${outExe} (${exeSize.toLocaleString()} bytes)`);

// 4. Runtime Branding & Loader Synchronization
console.log("[4/4] Branding Gecko Engine Runtime...");
const runtimeDir = path.join(repoRoot, ".runtime", "firefox-dev");
if (fs.existsSync(runtimeDir)) {
  const fxExe = path.join(runtimeDir, "firefox.exe");
  const mozExe = path.join(runtimeDir, "mozaika.exe");

  if (fs.existsSync(fxExe)) {
    try {
      fs.copyFileSync(fxExe, mozExe);
      const privArg = fs.existsSync(privateIcoPath) ? ` "${privateIcoPath}"` : "";
      for (const binPath of [mozExe, fxExe]) {
        execSync(`python tools/patch-runtime-icon.py "${binPath}" "${icoPath}"${privArg}`, {
          cwd: repoRoot,
          stdio: "inherit",
        });
      }
      const privExe = path.join(runtimeDir, "private_browsing.exe");
      if (fs.existsSync(privExe) && fs.existsSync(privateIcoPath)) {
        execSync(`python tools/patch-runtime-icon.py "${privExe}" "${privateIcoPath}" "${privateIcoPath}"`, {
          cwd: repoRoot,
          stdio: "inherit",
        });
      }
    } catch (e) {
      console.warn("      Warning: Could not update runtime binary (may be running):", e.message);
    }
  }

  // Sync portable AutoConfig & policies into runtime
  const prefDir = path.join(runtimeDir, "defaults", "pref");
  const distDir = path.join(runtimeDir, "distribution");
  fs.mkdirSync(prefDir, { recursive: true });
  fs.mkdirSync(distDir, { recursive: true });
  for (const [srcRel, destFull] of [
    ["dev-loader/config.js", path.join(runtimeDir, "config.js")],
    ["dev-loader/config-prefs.js", path.join(prefDir, "config-prefs.js")],
    ["dev-loader/autoconfig.js", path.join(prefDir, "autoconfig.js")],
    ["src/browser/app/distribution/policies.json", path.join(distDir, "policies.json")],
  ]) {
    const srcFull = path.join(repoRoot, srcRel);
    if (fs.existsSync(srcFull)) {
      fs.copyFileSync(srcFull, destFull);
    }
  }

  // Update application.ini
  const appIni = path.join(runtimeDir, "application.ini");
  if (fs.existsSync(appIni)) {
    let content = fs.readFileSync(appIni, "utf8");
    content = content.replace(/^Name=.*$/m, "Name=Mozaika");
    content = content.replace(/^RemotingName=.*$/m, "RemotingName=mozaika");
    content = content.replace(/^Vendor=.*$/m, "Vendor=Mozaika");
    content = content.replace(/^CodeName=.*$/m, "CodeName=Mozaika Browser");
    fs.writeFileSync(appIni, content, "utf8");
    console.log("      Updated application.ini with Mozaika branding");
  }
}

console.log("\nStandalone Mozaika Browser (.exe) build complete! ✨");
