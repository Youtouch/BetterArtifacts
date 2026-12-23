"""Pictures for the stand-ins: a ball that moves with the frame, as a .png."""
import struct
import zlib


def png(path, width, height, frame, first=1, last=48):
    t = (frame - first) / float(max(1, last - first))
    cx, cy, r = int(width * (0.1 + 0.8 * t)), int(height * (0.75 - 1.8 * t * (1 - t))), height // 9
    sky, rows = bytes((58, 74, 104)) * width, []
    ground = bytes((92, 84, 70)) * width
    for y in range(height):
        row, d = ground if y > height * 0.86 else sky, r * r - (y - cy) ** 2
        if d > 0:
            a, b = max(0, cx - int(d ** 0.5)), min(width, cx + int(d ** 0.5))
            row = row[:a * 3] + bytes((240, 160, 60)) * (b - a) + row[b * 3:]
        rows.append(b"\0" + row)

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(b"".join(rows), 1)) + chunk(b"IEND", b""))
