#!/usr/bin/env python3
"""
Mozaika Browser — PE Resource Icon Patcher
Injects multi-resolution .ico into Windows PE binary (.exe) resources.
"""

import sys
import struct
import ctypes
from ctypes import wintypes
from pathlib import Path

def patch_exe_icon(exe_path: str, ico_path: str):
    exe_file = Path(exe_path).resolve()
    ico_file = Path(ico_path).resolve()

    if not exe_file.exists():
        raise FileNotFoundError(f"Target executable not found: {exe_file}")
    if not ico_file.exists():
        raise FileNotFoundError(f"Icon file not found: {ico_file}")

    ico_bytes = ico_file.read_bytes()
    reserved, ico_type, count = struct.unpack_from('<HHH', ico_bytes, 0)
    if ico_type != 1:
        raise ValueError("Provided file is not a valid Windows .ico container")

    kernel32 = ctypes.windll.kernel32
    kernel32.BeginUpdateResourceW.restype = wintypes.HANDLE
    kernel32.BeginUpdateResourceW.argtypes = [wintypes.LPCWSTR, wintypes.BOOL]

    kernel32.UpdateResourceW.restype = wintypes.BOOL
    kernel32.UpdateResourceW.argtypes = [
        wintypes.HANDLE, wintypes.LPCWSTR, wintypes.LPCWSTR,
        wintypes.WORD, ctypes.c_void_p, wintypes.DWORD
    ]

    kernel32.EndUpdateResourceW.restype = wintypes.BOOL
    kernel32.EndUpdateResourceW.argtypes = [wintypes.HANDLE, wintypes.BOOL]

    hUpdate = kernel32.BeginUpdateResourceW(str(exe_file), False)
    if not hUpdate:
        raise ctypes.WinError()

    RT_ICON = ctypes.cast(3, wintypes.LPCWSTR)
    RT_GROUP_ICON = ctypes.cast(14, wintypes.LPCWSTR)

    try:
        # Use high non-colliding RT_ICON IDs (9001..) so other icon groups (like Private Browsing) stay intact
        grp_header = bytearray(struct.pack('<HHH', reserved, ico_type, count))
        offset = 6
        for i in range(count):
            w, h, colors, res, planes, bpp, size, img_offset = struct.unpack_from('<BBBBHHII', ico_bytes, offset)
            offset += 16
            icon_id = 9001 + i
            grp_header.extend(struct.pack('<BBBBHHIH', w, h, colors, res, planes, bpp, size, icon_id))
            img_data = ico_bytes[img_offset:img_offset + size]
            kernel32.UpdateResourceW(hUpdate, RT_ICON, ctypes.cast(icon_id, wintypes.LPCWSTR), 0x0409, img_data, size)

        # Replace primary app, document, window, and IDI_APPLICATION groups (keep 5 = Private Browsing mask untouched)
        for gid in (1, 2, 3, 4, 32512):
            kernel32.UpdateResourceW(
                hUpdate,
                RT_GROUP_ICON,
                ctypes.cast(gid, wintypes.LPCWSTR),
                0x0409,
                bytes(grp_header),
                len(grp_header),
            )

        if not kernel32.EndUpdateResourceW(hUpdate, False):
            raise ctypes.WinError()
        try:
            ctypes.windll.shell32.SHChangeNotify(0x08000000, 0x0000, None, None)
        except Exception:
            pass
        print(f"[OK] Patched PE icon in {exe_file.name} ({count} resolutions embedded across groups 1,2,3,4,32512)")
    except Exception as e:
        kernel32.EndUpdateResourceW(hUpdate, True)
        raise e

if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python patch-runtime-icon.py <target.exe> <icon.ico>")
        sys.exit(1)
    patch_exe_icon(sys.argv[1], sys.argv[2])
