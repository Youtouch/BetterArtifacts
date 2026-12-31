# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Reading a .png with nothing but Python: enough to tell whether two pictures are of the same moment."""
import struct
import zlib


def pixels(raw):
    """(wide, high, its red, its green, its blue: one byte a pixel each, or the gray three times) of a .png with 8 bits a color. None for any other."""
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
    before, out = bytearray(line), (bytearray(), bytearray(), bytearray())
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
        for n, one in enumerate(out):
            one += now[n::size] if size > 2 else now[::size]
        before = now
    return (wide, high) + tuple(bytes(one) for one in out)


def brightness(raw):
    """0 to 255 on average, or None."""
    got = pixels(raw)
    return sum(got[3]) / float(len(got[3]) or 1) if got else None


def black(raw):
    """Whether there is nothing at all in it."""
    got = pixels(raw)
    return bool(got) and not any(max(one, default=0) for one in got[2:])


def apart(a, b):
    """How far two pictures are from each other, in (their colors, their shapes): 0 for the same one, 255 for black and white. A picture that
    lost one of its colors, as drawing in software does now and then, has the same shapes still."""
    if a == b:
        return 0.0, 0.0
    x, y = pixels(a), pixels(b)
    if not x or not y or x[:2] != y[:2]:
        return 255.0, 255.0
    many = float(len(x[2]) or 1)
    far = lambda p, q: sum(abs(m - n) for m, n in zip(p, q)) / many
    return sum(far(p, q) for p, q in zip(x[2:], y[2:])) / 3, far(map(max, *x[2:]), map(max, *y[2:]))
