#!/usr/bin/env python3
"""
Mozaika Browser — Icon & Branding Asset Generator
Generates multi-resolution PNGs and Windows .ico package from master vector render.
"""

import os
import sys
import io
import struct
import subprocess
from pathlib import Path
from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
MOZAIKA_ROOT = SCRIPT_DIR.parent
BRANDING_DIR = MOZAIKA_ROOT / "branding"
SVG_PATH = BRANDING_DIR / "mozaika.svg"
ROOT_MASTER_PNG = MOZAIKA_ROOT / "mosaic_globe_icon.png"
SOURCE_MASTER_PNG = BRANDING_DIR / "mozaika-master.png"
MASTER_PNG = BRANDING_DIR / "mozaika-1024.png"
ICO_PATH = BRANDING_DIR / "mozaika.ico"
SRC_BRANDING_DIR = MOZAIKA_ROOT / "src" / "browser" / "branding" / "mozaika"

EDGE_BIN = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"

def prepare_master():
    dark_master = BRANDING_DIR / "mozaika-dark-1024.png"
    src_png = dark_master if dark_master.exists() else SOURCE_MASTER_PNG
    if src_png.exists():
        print(f"[1/3] Loading transparent squircle master: {src_png.name}...")
        img = Image.open(src_png).convert("RGBA")
        if img.size != (1024, 1024):
            img = img.resize((1024, 1024), Image.Resampling.LANCZOS)
        BRANDING_DIR.mkdir(parents=True, exist_ok=True)
        img.save(SOURCE_MASTER_PNG, "PNG", optimize=True)
        img.save(MASTER_PNG, "PNG", optimize=True)
        print(f"      Synced: {MASTER_PNG} ({MASTER_PNG.stat().st_size:,} bytes)")
        return

    raise FileNotFoundError(f"Master icon not found: {dark_master} or {SOURCE_MASTER_PNG}")

def generate_sizes():
    print(f"[2/3] Generating multi-scale anti-aliased raster assets...")
    img = Image.open(MASTER_PNG).convert("RGBA")
    
    # Ensure square 1024x1024
    if img.size != (1024, 1024):
        img = img.resize((1024, 1024), Image.Resampling.LANCZOS)

    resolutions = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256, 512]

    for size in resolutions:
        resized = img.resize((size, size), Image.Resampling.LANCZOS)
        out_png = BRANDING_DIR / f"mozaika-{size}.png"
        resized.save(out_png, "PNG", optimize=True)
        print(f"      Generated {out_png.name} ({size}x{size})")

    # ICO sizes for Windows shell (Explorer, Taskbar, Alt+Tab, Start Menu)
    # Use classic BMP DIB for <= 128px and PNG compression for 256px (Windows Vista+ native convention)
    bmp_sizes = [(16, 16), (20, 20), (24, 24), (32, 32), (40, 40), (48, 48), (64, 64), (128, 128)]
    png_sizes = [(256, 256)]
    ico_sizes = bmp_sizes + png_sizes

    def build_hybrid_ico(pil_img: Image.Image) -> bytes:
        entries = []
        for sz_list, fmt in ((bmp_sizes, "bmp"), (png_sizes, "png")):
            buf = io.BytesIO()
            pil_img.save(buf, format="ICO", sizes=sz_list, bitmap_format=fmt)
            data = buf.getvalue()
            cnt = struct.unpack_from("<H", data, 4)[0]
            for i in range(cnt):
                w, h, colors, res, planes, bpp, size, off = struct.unpack_from("<BBBBHHII", data, 6 + i * 16)
                entries.append((w, h, colors, res, planes, bpp, data[off:off + size]))

        header = bytearray(struct.pack("<HHH", 0, 1, len(entries)))
        payload = bytearray()
        cur_offset = 6 + 16 * len(entries)
        for w, h, colors, res, planes, bpp, raw in entries:
            header.extend(struct.pack("<BBBBHHII", w, h, colors, res, planes, bpp, len(raw), cur_offset))
            payload.extend(raw)
            cur_offset += len(raw)
        return bytes(header) + bytes(payload)

    ico_bytes = build_hybrid_ico(img)
    ICO_PATH.write_bytes(ico_bytes)
    print(f"[3/3] Generated Windows Icon Container: {ICO_PATH} ({ICO_PATH.stat().st_size:,} bytes)")

    # Also save firefox.ico fallback alias in branding
    (BRANDING_DIR / "firefox.ico").write_bytes(ico_bytes)

    # Sync branding defaults in src/browser/branding/mozaika
    if SRC_BRANDING_DIR.exists():
        for size in (16, 32, 48, 64, 128, 256):
            resized = img.resize((size, size), Image.Resampling.LANCZOS)
            resized.save(SRC_BRANDING_DIR / f"default{size}.png", "PNG", optimize=True)
        (SRC_BRANDING_DIR / "mozaika.ico").write_bytes(ico_bytes)
        wordmark_src = BRANDING_DIR / "mozaika-wordmark.svg"
        if wordmark_src.exists():
            (SRC_BRANDING_DIR / "about-wordmark.svg").write_bytes(wordmark_src.read_bytes())
        for name, canvas_dim, icon_dim in [
            ("VisualElements_150.png", 300, 148),
            ("VisualElements_70.png", 142, 70),
        ]:
            tile = Image.new("RGBA", (canvas_dim, canvas_dim), (0, 0, 0, 0))
            glyph = img.resize((icon_dim, icon_dim), Image.Resampling.LANCZOS)
            offset = (canvas_dim - icon_dim) // 2
            tile.alpha_composite(glyph, (offset, offset))
            tile.save(SRC_BRANDING_DIR / name, "PNG", optimize=True)
        print(f"      Synced source branding assets: {SRC_BRANDING_DIR}")

    # Copy to runtime window icon paths if runtime directory exists
    runtime_dir = MOZAIKA_ROOT / ".runtime" / "firefox-dev"
    runtime_browser = runtime_dir / "browser"
    for icons_dir in (
        runtime_browser / "chrome" / "icons" / "default",
        runtime_dir / "chrome" / "icons" / "default",
    ):
        if runtime_dir.exists():
            icons_dir.mkdir(parents=True, exist_ok=True)
            (icons_dir / "default.ico").write_bytes(ico_bytes)
            (icons_dir / "main-window.ico").write_bytes(ico_bytes)
            print(f"      Synced icons to Gecko runtime: {icons_dir}")

    # Sync Windows Start Tile VisualElements
    runtime_ve = runtime_browser / "VisualElements"
    if runtime_ve.exists():
        for name, canvas_dim, icon_dim in [
            ("VisualElements_150.png", 300, 148),
            ("VisualElements_70.png", 142, 70),
        ]:
            tile = Image.new("RGBA", (canvas_dim, canvas_dim), (0, 0, 0, 0))
            glyph = img.resize((icon_dim, icon_dim), Image.Resampling.LANCZOS)
            offset = (canvas_dim - icon_dim) // 2
            tile.alpha_composite(glyph, (offset, offset))
            tile.save(runtime_ve / name, "PNG", optimize=True)
        print(f"      Synced Windows Start tiles: {runtime_ve}")

if __name__ == "__main__":
    try:
        prepare_master()
        generate_sizes()
        print("\nAll Mozaika branding assets generated successfully! ✨")
    except Exception as e:
        print(f"Error generating branding assets: {e}", file=sys.stderr)
        sys.exit(1)
