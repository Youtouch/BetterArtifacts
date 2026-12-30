# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Reading a .png with nothing but Python: enough to tell whether two pictures are of the same moment."""
import struct
import zlib


def green(raw):
    """(wide, high, one byte a pixel: its green, or its gray) of a .png with 8 bits a color. None for any other."""
    if raw[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    at, data, wide, high, size = 8, b"", 0, 0, 0
    try:
        while at < len(raw):
            long, kind = struct.unpack(">I4s", raw[at:at + 8])
            part = raw[at + 8:at + 8 + long]
            at += 12 + long
            if kind == b"IHDR":
                wide, high, bits, color, _, _, laced = struct.unpack(">IIBBBBB", part)
                size = {0: 1, 2: 3, 4: 2, 6: 4}.get(color)
                if bits != 8 or not size or laced:
                    return None
            elif kind == b"IDAT":
                data += part
        data, line = zlib.decompress(data), wide * size
    except (struct.error, zlib.error, TypeError):
        return None
    before, out = bytearray(line), bytearray()
    for y in range(high):
        how, now = data[y * (line + 1)], bytearray(data[y * (line + 1) + 1:(y + 1) * (line + 1)])
        if how:
            for x in range(line):
                a, b, c = now[x - size] if x >= size else 0, before[x], before[x - size] if x >= size else 0
                if how == 1:
                    now[x] = (now[x] + a) & 255
                elif how == 2:
                    now[x] = (now[x] + b) & 255
                elif how == 3:
                    now[x] = (now[x] + (a + b) // 2) & 255
                elif how == 4:
                    p = a + b - c
                    near = min((abs(p - a), 0, a), (abs(p - b), 1, b), (abs(p - c), 2, c))
                    now[x] = (now[x] + near[2]) & 255
        out += now[1::size] if size > 2 else now[::size]
        before = now
    return wide, high, bytes(out)


def brightness(raw):
    """0 to 255 on average, or None."""
    got = green(raw)
    return sum(got[2]) / float(len(got[2]) or 1) if got else None


def apart(a, b):
    """How far two pictures are from each other: 0 for the same one, 255 for black and white."""
    if a == b:
        return 0.0
    x, y = green(a), green(b)
    if not x or not y or x[:2] != y[:2]:
        return 255.0
    return sum(abs(p - q) for p, q in zip(x[2], y[2])) / float(len(x[2]) or 1)
