# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Reading and writing .wav files, and how large a picture is."""
import array
import math
import struct
import sys

MOST_WAVE = 16 * 1024 * 1024   # a longer one plays in the page with fewer samples
LONGEST = 30.0                 # seconds of a sound that has no end
QUIET = 0.0004                 # under this it counts as silence: -68 dB


def wave_info(raw):
    """(channels, samples a second, bits, format, where the samples start, how many bytes) of a .wav, or None."""
    if raw[:4] != b"RIFF" or raw[8:12] != b"WAVE":
        return None
    at, form = 12, None
    while at + 8 <= len(raw):
        kind, size = raw[at:at + 4], struct.unpack("<I", raw[at + 4:at + 8])[0]
        if kind == b"fmt ":
            code, channels, rate, _, _, bits = struct.unpack("<HHIIHH", raw[at + 8:at + 24])
            if code == 0xFFFE and size >= 26:
                code = struct.unpack("<H", raw[at + 32:at + 34])[0]
            form = (channels, rate, bits, code)
        elif kind == b"data" and form:
            size = min(size, len(raw) - at - 8)
            return form + (at + 8, size)
        at += 8 + size + (size & 1)
    return None


def wave_file(samples, channels, rate):
    """16 bit samples as a .wav."""
    if sys.byteorder == "big":
        samples = array.array("h", samples)
        samples.byteswap()
    data = samples.tobytes()
    return b"RIFF" + struct.pack("<I", 36 + len(data)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, channels, rate, rate * channels * 2, channels * 2, 16) + b"data" + struct.pack("<I", len(data)) + data


def samples_of(raw):
    """(16 bit samples, channels, samples a second), or None for a form of .wav this doesn't read."""
    info = wave_info(raw)
    if not info or info[3] != 1 or info[2] != 16:
        return None
    channels, rate, _, _, at, size = info
    out = array.array("h")
    out.frombytes(raw[at:at + size - size % (2 * channels)])
    if sys.byteorder == "big":
        out.byteswap()
    return out, channels, rate


def lighter(raw):
    """The same sound in a file that a page can hold. A long one gets one channel, then half the samples until it fits."""
    got = samples_of(raw) if len(raw) > MOST_WAVE else None
    if not got:
        return raw, ""
    s, channels, rate = got
    if channels > 1:
        left, right = s[0::channels], s[1::channels]
        s = array.array("h", ((a + b) >> 1 for a, b in zip(left, right)))
    while len(s) * 2 > MOST_WAVE:
        s = array.array("h", ((a + b) >> 1 for a, b in zip(s[0::2], s[1::2])))
        rate //= 2
    return wave_file(s, 1, rate), "plays here in mono at %d kHz" % round(rate / 1000)


def trimmed(raw):
    """A recording without the silence before and after the sound. None when there is nothing else in it."""
    got = samples_of(raw)
    if not got:
        return raw
    s, channels, rate = got
    step, floor = channels * max(1, rate // 500), int(32767 * QUIET)
    loud = [i for i in range(0, len(s), step) if max(s[i:i + step]) > floor or min(s[i:i + step]) < -floor]
    if not loud:
        return None
    return wave_file(s[loud[0]:min(len(s), loud[-1] + step + channels * (rate // 20))], channels, rate)


def picture_size(raw):
    """(wide, high) of a .png or .jpg, or None."""
    if raw[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", raw[16:24])
    if raw[:2] == b"\xff\xd8":
        at = 2
        while at + 9 < len(raw) and raw[at] == 0xFF:
            if 0xC0 <= raw[at + 1] <= 0xCF and raw[at + 1] not in (0xC4, 0xC8, 0xCC):
                return struct.unpack(">HH", raw[at + 5:at + 9])[::-1]
            at += 2 + struct.unpack(">H", raw[at + 2:at + 4])[0]
    return None


def seconds_of(raw):
    info = wave_info(raw)
    return info[5] / float(max(1, info[0] * info[1] * info[2] // 8)) if info else 0.0


def words_of(raw):
    """What a recording is: "1.24 s, stereo, 48 kHz"."""
    info = wave_info(raw)
    if not info:
        return ""
    return "%.2f s, %s, %s kHz" % (seconds_of(raw), {1: "mono", 2: "stereo"}.get(info[0], "%d channels" % info[0]), ("%.1f" % (info[1] / 1000.0)).rstrip("0").rstrip("."))


def decibels(volume):
    return 20 * math.log10(max(1e-3, volume))
