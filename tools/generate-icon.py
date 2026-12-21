#!/usr/bin/env python3
"""
Mozaika Browser — Icon & Branding Asset Generator
Generates rounded-squircle Dark (default) and Light multi-resolution PNGs
and hybrid Windows .ico packages from branding/source-dark.jpg and source-light.jpg.
"""

import io
import math
import struct
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw

SCRIPT_DIR = Path(__file__).resolve().parent
MOZAIKA_ROOT = SCRIPT_DIR.parent
BRANDING_DIR = MOZAIKA_ROOT / "branding"
SOURCE_DARK_RAW = BRANDING_DIR / "source-dark.jpg"
SOURCE_LIGHT_RAW = BRANDING_DIR / "source-light.jpg"
SOURCE_PRIVATE_RAW = BRANDING_DIR / "source-private.jpg"
DARK_MASTER_PNG = BRANDING_DIR / "mozaika-dark-1024.png"
LIGHT_MASTER_PNG = BRANDING_DIR / "mozaika-light-1024.png"
PRIVATE_MASTER_PNG = BRANDING_DIR / "mozaika-private-1024.png"
PRIVATE_ICO_PATH = BRANDING_DIR / "mozaika-private.ico"
SOURCE_MASTER_PNG = BRANDING_DIR / "mozaika-master.png"
MASTER_PNG = BRANDING_DIR / "mozaika-1024.png"
ICO_PATH = BRANDING_DIR / "mozaika.ico"
SRC_BRANDING_DIR = MOZAIKA_ROOT / "src" / "browser" / "branding" / "mozaika"

# ICO sizes for Windows shell (Explorer, Taskbar, Alt+Tab, Start Menu)
# Classic BMP DIB for <= 128px and PNG compression for 256px (Windows Vista+ native convention)
BMP_ICO_SIZES = [(16, 16), (20, 20), (24, 24), (32, 32), (40, 40), (48, 48), (64, 64), (128, 128)]
PNG_ICO_SIZES = [(256, 256)]
PNG_RESOLUTIONS = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256, 512]


def build_squircle_polygon(size: int, margin: float, exponent: float = 4.6, steps: int = 256):
    """Return vertices of a smooth continuous superellipse (squircle) centered in size x size."""
    cx = (size - 1) / 2.0
    cy = (size - 1) / 2.0
    radius = (size / 2.0) - margin
    pts = []
    for i in range(steps):
        theta = (2.0 * math.pi * i) / steps
        ct = math.cos(theta)
        st = math.sin(theta)
        x = cx + radius * math.copysign(abs(ct) ** (2.0 / exponent), ct)
        y = cy + radius * math.copysign(abs(st) ** (2.0 / exponent), st)
        pts.append((x, y))
    return pts


def make_squircle_mask(size: int, margin: float, exponent: float = 4.6, aa: int = 4) -> Image.Image:
    hi = size * aa
    mask_hi = Image.new("L", (hi, hi), 0)
    draw = ImageDraw.Draw(mask_hi)
    pts = build_squircle_polygon(hi, margin * aa, exponent=exponent, steps=360)
    draw.polygon(pts, fill=255)
    return mask_hi.resize((size, size), Image.Resampling.LANCZOS)


def render_squircle_master(raw_path: Path, is_dark: bool, size: int = 1024, rim_override=None) -> Image.Image:
    """Crop tightly around the pixel-mosaic mark, center in a continuous squircle with a subtle rim."""
    src = Image.open(raw_path).convert("RGB")
    w, h = src.size
    bg = src.getpixel((12, 12))
    px = src.load()

    # Detect exact glyph bounding box so both dark and light align identically
    minx, miny, maxx, maxy = w, h, 0, 0
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            if abs(r - bg[0]) + abs(g - bg[1]) + abs(b - bg[2]) > 36:
                if x < minx:
                    minx = x
                if y < miny:
                    miny = y
                if x > maxx:
                    maxx = x
                if y > maxy:
                    maxy = y

    # Keep a tiny safety margin around the detected outer pixel edge
    pad = 8
    minx = max(0, minx - pad)
    miny = max(0, miny - pad)
    maxx = min(w - 1, maxx + pad)
    maxy = min(h - 1, maxy + pad)
    glyph_crop = src.crop((minx, miny, maxx + 1, maxy + 1))

    # Build clean flat tile canvas matching source background
    outer_margin = 28.0  # crisp inset so the squircle breathes cleanly on Windows taskbar
    tile_span = size - (outer_margin * 2.0)
    target_glyph_max = int(round(tile_span * 0.77))  # bold, legible even at 16px-32px

    gw, gh = glyph_crop.size
    scale = target_glyph_max / max(gw, gh)
    new_w = max(1, int(round(gw * scale)))
    new_h = max(1, int(round(gh * scale)))
    glyph_resized = glyph_crop.resize((new_w, new_h), Image.Resampling.LANCZOS)

    tile = Image.new("RGBA", (size, size), (*bg, 255))
    paste_x = (size - new_w) // 2
    paste_y = (size - new_h) // 2
    tile.paste(glyph_resized.convert("RGBA"), (paste_x, paste_y))

    # Apply smooth anti-aliased continuous squircle alpha mask
    outer_mask = make_squircle_mask(size, margin=outer_margin, exponent=5.0, aa=4)
    inner_rim_width = 9.0  # whisper-thin crisp border (~1px at 128px, ~2px at 256px)
    inner_mask = make_squircle_mask(size, margin=outer_margin + inner_rim_width, exponent=5.0, aa=4)
    rim_alpha = ImageChops.subtract(outer_mask, inner_mask)

    # Composite subtle edge rim so Dark pops on dark taskbars and Light pops on light taskbars
    if rim_override is not None:
        rim_color, rim_opacity = rim_override
    elif is_dark:
        rim_color = (255, 255, 255)
        rim_opacity = 0.14
    else:
        rim_color = (15, 20, 28)
        rim_opacity = 0.12

    rim_scaled_alpha = rim_alpha.point(lambda v: int(round(v * rim_opacity)))
    rim_layer = Image.new("RGBA", (size, size), (*rim_color, 0))
    rim_layer.putalpha(rim_scaled_alpha)
    tile = Image.alpha_composite(tile, rim_layer)

    # Final transparent cutout outside the squircle
    tile.putalpha(outer_mask)
    return tile


def build_hybrid_ico(pil_img: Image.Image) -> bytes:
    entries = []
    for sz_list, fmt in ((BMP_ICO_SIZES, "bmp"), (PNG_ICO_SIZES, "png")):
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


def generate_variant_assets(master_img: Image.Image, prefix: str, ico_path: Path):
    for size in PNG_RESOLUTIONS:
        resized = master_img.resize((size, size), Image.Resampling.LANCZOS)
        out_png = BRANDING_DIR / f"{prefix}-{size}.png"
        resized.save(out_png, "PNG", optimize=True)
    ico_bytes = build_hybrid_ico(master_img)
    ico_path.write_bytes(ico_bytes)
    print(f"      Generated {prefix}-{{16..512}}.png + {ico_path.name} ({len(ico_bytes):,} bytes)")
    return ico_bytes


def prepare_masters():
    BRANDING_DIR.mkdir(parents=True, exist_ok=True)
    print("[1/3] Preparing Dark (default) and Light squircle masters...")

    if SOURCE_DARK_RAW.exists():
        dark_img = render_squircle_master(SOURCE_DARK_RAW, is_dark=True, size=1024)
        dark_img.save(DARK_MASTER_PNG, "PNG", optimize=True)
        print(f"      Built dark squircle master: {DARK_MASTER_PNG.name} ({DARK_MASTER_PNG.stat().st_size:,} bytes)")
    elif DARK_MASTER_PNG.exists():
        dark_img = Image.open(DARK_MASTER_PNG).convert("RGBA").resize((1024, 1024), Image.Resampling.LANCZOS)
    else:
        raise FileNotFoundError(f"Dark master not found: {SOURCE_DARK_RAW} or {DARK_MASTER_PNG}")

    if SOURCE_LIGHT_RAW.exists():
        light_img = render_squircle_master(SOURCE_LIGHT_RAW, is_dark=False, size=1024)
        light_img.save(LIGHT_MASTER_PNG, "PNG", optimize=True)
        print(f"      Built light squircle master: {LIGHT_MASTER_PNG.name} ({LIGHT_MASTER_PNG.stat().st_size:,} bytes)")
    elif LIGHT_MASTER_PNG.exists():
        light_img = Image.open(LIGHT_MASTER_PNG).convert("RGBA").resize((1024, 1024), Image.Resampling.LANCZOS)
    else:
        raise FileNotFoundError(f"Light master not found: {SOURCE_LIGHT_RAW} or {LIGHT_MASTER_PNG}")

    # Default everywhere = Dark Tile
    dark_img.save(SOURCE_MASTER_PNG, "PNG", optimize=True)
    dark_img.save(MASTER_PNG, "PNG", optimize=True)

    private_img = None
    if SOURCE_PRIVATE_RAW.exists():
        private_img = render_squircle_master(
            SOURCE_PRIVATE_RAW,
            is_dark=True,
            size=1024,
            rim_override=((196, 156, 255), 0.24),
        )
        private_img.save(PRIVATE_MASTER_PNG, "PNG", optimize=True)
        print(f"      Built private squircle master: {PRIVATE_MASTER_PNG.name} ({PRIVATE_MASTER_PNG.stat().st_size:,} bytes)")
    elif PRIVATE_MASTER_PNG.exists():
        private_img = Image.open(PRIVATE_MASTER_PNG).convert("RGBA").resize((1024, 1024), Image.Resampling.LANCZOS)

    return dark_img, light_img, private_img


def generate_all(dark_img: Image.Image, light_img: Image.Image, private_img: Image.Image = None):
    print("[2/3] Generating multi-scale PNGs & hybrid .ico containers...")
    dark_ico = generate_variant_assets(dark_img, "mozaika-dark", BRANDING_DIR / "mozaika-dark.ico")
    generate_variant_assets(light_img, "mozaika-light", BRANDING_DIR / "mozaika-light.ico")
    if private_img is not None:
        generate_variant_assets(private_img, "mozaika-private", PRIVATE_ICO_PATH)

    # Default aliases mirror Dark Tile
    for size in PNG_RESOLUTIONS:
        resized = dark_img.resize((size, size), Image.Resampling.LANCZOS)
        resized.save(BRANDING_DIR / f"mozaika-{size}.png", "PNG", optimize=True)
    ICO_PATH.write_bytes(dark_ico)
    (BRANDING_DIR / "firefox.ico").write_bytes(dark_ico)
    print(f"[3/3] Synced default branding container: {ICO_PATH.name} ({ICO_PATH.stat().st_size:,} bytes)")

    # Sync branding defaults in src/browser/branding/mozaika
    if SRC_BRANDING_DIR.exists():
        for size in (16, 32, 48, 64, 128, 256):
            resized = dark_img.resize((size, size), Image.Resampling.LANCZOS)
            resized.save(SRC_BRANDING_DIR / f"default{size}.png", "PNG", optimize=True)
        (SRC_BRANDING_DIR / "mozaika.ico").write_bytes(dark_ico)
        wordmark_src = BRANDING_DIR / "mozaika-wordmark.svg"
        if wordmark_src.exists():
            (SRC_BRANDING_DIR / "about-wordmark.svg").write_bytes(wordmark_src.read_bytes())
        for name, canvas_dim, icon_dim in [
            ("VisualElements_150.png", 300, 148),
            ("VisualElements_70.png", 142, 70),
        ]:
            tile = Image.new("RGBA", (canvas_dim, canvas_dim), (0, 0, 0, 0))
            glyph = dark_img.resize((icon_dim, icon_dim), Image.Resampling.LANCZOS)
            offset = (canvas_dim - icon_dim) // 2
            tile.alpha_composite(glyph, (offset, offset))
            tile.save(SRC_BRANDING_DIR / name, "PNG", optimize=True)
        print(f"      Synced source branding assets: {SRC_BRANDING_DIR}")

    # Copy to runtime window icon paths if runtime directories exist
    for rt_root in (MOZAIKA_ROOT / ".runtime" / "firefox-dev", MOZAIKA_ROOT / "mozaika-core"):
        if not rt_root.exists():
            continue
        for icons_dir in (
            rt_root / "browser" / "chrome" / "icons" / "default",
            rt_root / "chrome" / "icons" / "default",
        ):
            icons_dir.mkdir(parents=True, exist_ok=True)
            (icons_dir / "default.ico").write_bytes(dark_ico)
            (icons_dir / "main-window.ico").write_bytes(dark_ico)
        rt_ve = rt_root / "browser" / "VisualElements"
        if rt_ve.exists():
            for name, canvas_dim, icon_dim in [
                ("VisualElements_150.png", 300, 148),
                ("VisualElements_70.png", 142, 70),
            ]:
                tile = Image.new("RGBA", (canvas_dim, canvas_dim), (0, 0, 0, 0))
                glyph = dark_img.resize((icon_dim, icon_dim), Image.Resampling.LANCZOS)
                offset = (canvas_dim - icon_dim) // 2
                tile.alpha_composite(glyph, (offset, offset))
                tile.save(rt_ve / name, "PNG", optimize=True)
        print(f"      Synced runtime icons: {rt_root}")


if __name__ == "__main__":
    try:
        dark_master, light_master, private_master = prepare_masters()
        generate_all(dark_master, light_master, private_master)
        print("\nAll Mozaika branding assets generated successfully! ✨")
    except Exception as e:
        print(f"Error generating branding assets: {e}", file=sys.stderr)
        sys.exit(1)
