#!/usr/bin/env python3
"""Draws the two sprite sheets in sprites/: a slime's hop at dusk, eight frames of 256 x 144 pixel art in one row.
slime.png is the hop today; slime-juicy.png squashes and stretches more, jumps higher and splashes.
The scenery lets MIST through (the sprite block's bg), so an onion skin of the frame before shows behind the slime.
In a real project the sheet comes from the game's own art. Run: python3 make-sprites.py (needs Pillow and numpy)."""
import os
import numpy as np
from PIL import Image

W, H, GROUND, CX = 256, 144, 104, 128
MIST = np.array([156., 74., 124.])  # slime-bg in review.json: #9c4a7c
# per frame: body width and height scale, how high it is off the ground (px), and whether the eyes are shut
MILD = [(1.00, 1.00, 0, False), (1.12, 0.86, 0, True), (0.92, 1.12, 9, False), (0.96, 1.06, 22, False),
        (1.00, 1.00, 28, False), (0.96, 1.06, 17, False), (1.14, 0.84, 0, True), (1.04, 0.96, 0, False)]
JUICY = [(1.00, 1.00, 0, False), (1.32, 0.66, 0, True), (0.78, 1.32, 11, False), (0.88, 1.16, 30, False),
         (1.02, 0.98, 41, False), (0.86, 1.20, 23, False), (1.38, 0.60, 0, True), (1.08, 0.92, 0, False)]
RAMP = np.array([[12, 52, 62], [16, 88, 82], [28, 134, 94], [58, 184, 104], [112, 224, 116], [178, 246, 138], [236, 255, 196]], float)
BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16 - 0.47
Y, X = np.mgrid[0:H, 0:W].astype(float)
X += 0.5; Y += 0.5
dither = np.tile(BAYER, (H // 4, W // 4))
here = os.path.dirname(os.path.abspath(__file__))
art = lambda name: Image.open(os.path.join(here, '..', 'jump-feel', name))

def scene():
    """The clearing: the dusk of the jump example at this size, a grassy bank, a lantern and glowing mushrooms."""
    sky = art('dusk.webp').convert('RGB')
    k = max(W / sky.width, H / sky.height)
    sky = sky.resize((round(sky.width * k), round(sky.height * k)), Image.BOX).crop((0, 0, W, H))
    a = np.asarray(sky.quantize(40, dither=Image.Dither.NONE).convert('RGB')).astype(float)
    # mist behind the slime, so it stands clear of the trees
    m = np.exp(-(((X - CX) / 84) ** 4 + ((Y - 50) / 78) ** 4)) * (a.mean(2) < 170)
    a += (MIST - a) * (np.floor((m * 0.5 + dither * 0.05) * 12) / 12).clip(0, 1)[..., None]
    m = np.exp(-(((X - CX) / 90) ** 2 + ((Y - 96) / 24) ** 2))
    a += (np.array([236, 120, 150]) - a) * (np.floor((m * 0.45 + dither * 0.07) * 8) / 8).clip(0, 1)[..., None]
    rnd = np.random.default_rng(7)
    top = GROUND - 3 + np.round(2.2 * np.sin(np.arange(W) / 23 + 1) * (np.abs(np.arange(W) - CX) > 56) + 0 * X[0])
    blade = np.zeros(W)
    for i in range(W):
        blade[i] = rnd.choice([0, 1, 1, 2, 3, 4]) if abs(i - CX) > 52 else rnd.choice([0, 0, 1])
    depth = Y - (top - blade)[None]
    soil = [(3, (142, 240, 160)), (7, (54, 178, 132)), (11, (30, 116, 112)), (16, (32, 70, 96)), (999, (30, 34, 70))]
    d2 = depth + dither * 5
    out = a.copy(); done = depth < 0
    for lim, c in soil:
        sel = ~done & (d2 < lim); out[sel] = c; done |= sel
    # stones in the bank
    for _ in range(46):
        x, y, r = rnd.integers(0, W), rnd.integers(GROUND + 16, H), rnd.integers(3, 8)
        e = ((X - x) / r) ** 2 + ((Y - y) / (r * 0.62)) ** 2
        out[(e < 1) & (depth > 12)] = (44, 44, 88); out[(e < 1) & (Y < y - r * 0.2) & (depth > 12)] = (66, 60, 118)
    im = Image.fromarray(out.clip(0, 255).astype('uint8')).convert('RGBA')
    lamp = art('lantern.webp').convert('RGBA'); lamp = lamp.resize((46, round(46 * lamp.height / lamp.width)), Image.BOX)
    l = np.asarray(lamp).copy(); l[..., 3] = np.where(l[..., 3] > 120, 255, 0); lamp = Image.fromarray(l)
    b = np.asarray(im).astype(float)
    def glow(x, y, r, c, s):
        g = np.exp(-((X - x) ** 2 + (Y - y) ** 2) / (r * r)) * s
        g = np.floor((g + dither * 0.12) * 6).clip(0, 9) / 6
        b[..., :3] += (np.array(c) - b[..., :3]) * g.clip(0, 1)[..., None]
    glow(27, 73, 30, (255, 176, 92), 0.62)
    im = Image.fromarray(b.clip(0, 255).astype('uint8')); im.alpha_composite(lamp, (4, GROUND + 1 - lamp.height + 1)); b = np.asarray(im).astype(float)
    for x, h, r in [(212, 15, 9), (226, 9, 6), (199, 7, 5), (62, 6, 4)]:
        y = GROUND - 1; glow(x, y - h, r * 2.0, (110, 226, 255), 0.55)
        b[(np.abs(X - x) < max(1.2, r * 0.22)) & (Y > y - h) & (Y < y + 1), :3] = (214, 236, 255)
        cap = ((X - x) / r) ** 2 + ((Y - (y - h + 1)) / (r * 0.85)) ** 2
        on = (cap < 1) & (Y < y - h + 1); b[on, :3] = (52, 148, 214); b[on & ((X - x - r * 0.25) ** 2 + (Y - (y - h - r * 0.35)) ** 2 < (r * 0.55) ** 2), :3] = (120, 226, 255)
        for dx, dy in [(-0.4, -0.3), (0.35, -0.55), (0.55, -0.12)]: b[(np.abs(X - x - dx * r) < 1) & (np.abs(Y - (y - h + dy * r)) < 1), :3] = (240, 255, 255)
    for _ in range(18):
        x, y = rnd.integers(40, 250), rnd.integers(30, 98); b[y, x, :3] = (255, 240, 170); b[y, max(0, x - 1):x + 2, :3] = b[y, max(0, x - 1):x + 2, :3] * 0.5 + np.array([255, 220, 130]) * 0.5
    return np.asarray(Image.fromarray(b[..., :3].clip(0, 255).astype('uint8')).quantize(96, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGB')).astype(float)

def frame(back, i, sx, sy, up, shut, juicy):
    p = back.copy()
    bw, bh = 84 * sx, 60 * sy
    base = GROUND + 1 - up
    # the shadow: smaller the higher it is
    k = max(0.45, 1 - up / 70)
    sh = ((X - CX) / (bw * 0.56 * k)) ** 2 + ((Y - GROUND - 2) / (6 * k + 1)) ** 2
    p[(sh + dither * 0.35 < 1) & (Y > GROUND - 3)] *= np.array([0.36, 0.42, 0.62])
    # the body: a dome, flatter below
    cy, a = base - bh * 0.40, bw / 2
    dx, dy = (X - CX) / a, (Y - cy) / np.where(Y < cy, bh * 0.60, bh * 0.40)
    n = np.where(Y < cy, 2.15, 2.9)
    f = np.abs(dx) ** n + np.abs(dy) ** n
    body = f < 1
    nx, ny = np.sign(dx) * np.abs(dx) ** 1.5, np.sign(dy) * np.abs(dy) ** 1.5
    nz = np.sqrt(np.clip(1 - np.clip(nx * nx + ny * ny, 0, 1), 0, 1))
    lit = nx * 0.42 - ny * 0.62 + nz * 0.42
    # light that has gone through the jelly gathers on the far side, low down
    lit += 0.55 * np.exp(-((dx + 0.42) ** 2 + (dy - 0.42) ** 2) / 0.10)
    v = np.clip((lit * 0.62 + 0.36) * 5.3 + dither * 0.75, 0, 5.99).astype(int)
    col = RAMP[v]
    rim = (f > 0.80) & (dx < -0.2) & (dy < 0.35); col[rim] = col[rim] * 0.45 + np.array([190, 110, 230]) * 0.55
    p[body] = col[body]
    edge = body & ~(np.roll(body, 1, 0) & np.roll(body, -1, 0) & np.roll(body, 1, 1) & np.roll(body, -1, 1))
    p[edge] = RAMP[0]
    p[edge & (dx > 0.15) & (dy < -0.35)] = (150, 236, 140)
    put = lambda sel, c: p.__setitem__(sel & body, c)
    ell = lambda x, y, rx, ry: ((X - x) / rx) ** 2 + ((Y - y) / ry) ** 2 < 1
    # the shine, and bubbles inside
    put(ell(CX + a * 0.40, cy - bh * 0.34, a * 0.21, bh * 0.085), (246, 255, 222)); put(ell(CX + a * 0.66, cy - bh * 0.17, 2.6, 3.2), (246, 255, 222))
    for bx, by, r in [(-0.62, 0.02, 3), (0.70, 0.42, 2.4), (-0.30, -0.58, 2), (-0.46, 0.60, 2)]:
        x, y = CX + bx * a, cy + by * bh * 0.5; put(ell(x, y, r, r), (196, 250, 160)); put(ell(x + 0.6, y + 0.8, r - 1, r - 1), (92, 208, 112))
    # the face
    ey, air = cy - bh * 0.03, up > 0
    for s in (-1, 1):
        x = CX + s * a * 0.32
        put(ell(x + s * a * 0.20, ey + bh * 0.17, 5.6 * sx, 2.8), (246, 142, 140))
        if shut:
            for t in range(-6, 7): put((np.floor(X) == round(x + t)) & (np.abs(Y - (ey + 1 + abs(t) * 0.55 - 1.5)) < 1.6), (10, 30, 44))
        else:
            ry = 9.4 * min(1.18, max(0.9, sy)); put(ell(x, ey, 6.4, ry), (10, 30, 44)); put(ell(x + 1.8, ey - ry * 0.36, 2.7, 3.1), (255, 255, 255)); put(ell(x - 2, ey + ry * 0.45, 1.6, 1.8), (96, 170, 176))
    if air: put(ell(CX, ey + bh * 0.17, 5.2, 5.6) & (Y > ey + bh * 0.13), (92, 24, 56)); put(ell(CX, ey + bh * 0.17 + 4, 3.2, 2.6) & (Y > ey + bh * 0.13), (240, 110, 130))
    else:
        for t in range(-5, 6): put((np.floor(X) == CX + t) & (np.abs(Y - (ey + bh * 0.19 - t * t * 0.09)) < 1.2), (10, 30, 44))
    # drops: thrown off at the jump and at the landing
    drops = {2: [(-34, 5, 2.6), (32, 8, 2.2), (-22, 13, 1.7), (25, 2, 1.7)], 6: [(-68, 15, 3.2), (69, 13, 3.4), (-80, 6, 2.2), (82, 5, 2.3), (-58, 25, 2), (60, 25, 1.9)], 7: [(-88, 2, 2), (89, 2, 2)]} if juicy else {6: [(-56, 6, 2.2), (56, 6, 2.2)]}
    for x, y, r in drops.get(i, []):
        for q, c in [(r + 1, RAMP[0]), (r, RAMP[3]), (r * 0.5, RAMP[6])]: p[ell(CX + x + (0 if q > r * 0.6 else 0.7), GROUND - y - (0 if q > r * 0.6 else 0.7), q, q)] = c
    # grass in front of its feet
    rnd = np.random.default_rng(3)
    for x in range(CX - 66, CX + 67):
        h = rnd.choice([0, 0, 0, 1, 3, 4]) if abs(x - CX) > 14 else 0
        if h: p[GROUND + 3 - h:GROUND + 4, x] = (86, 214, 142) if h > 2 else (40, 146, 122)
    return p

def sheet(back, frames, path, juicy):
    full = np.concatenate([frame(back, i, *f, juicy) for i, f in enumerate(frames)], 1).clip(0, 255).round()
    still = np.concatenate([back] * len(frames), 1)
    moving = (np.abs(full - still).max(2) > 0)
    # what moves is solid; the scenery is as see-through as it can be and still look the same over MIST
    pal, solid = [], Image.fromarray(np.where(moving[..., None], full, 0).astype('uint8')).quantize(150, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    sp = np.array(solid.getpalette()[:450]).reshape(-1, 3)
    index = np.asarray(solid).astype(int); pal = [(*c, 255) for c in sp]
    colors, inv = np.unique(still.reshape(-1, 3), axis=0, return_inverse=True)
    inv = inv.reshape(still.shape[:2])
    for c in colors:
        need = np.where(c < MIST, (MIST - c) / MIST, (c - MIST) / (255 - MIST)).max()
        k = np.ceil(max(need, 0.2) * 255) / 255
        pal.append((*((c - MIST * (1 - k)) / k).round().clip(0, 255).astype(int), int(round(k * 255))))
    index = np.where(moving, index, inv + len(sp))
    im = Image.fromarray(index.astype('uint8'), 'P'); im.putpalette([int(v) for c in pal for v in c[:3]])
    im.save(path, optimize=True, transparency=bytes(c[3] for c in pal))
    print(os.path.basename(path), len(pal), 'colors', os.path.getsize(path), 'bytes')

os.makedirs(os.path.join(here, 'sprites'), exist_ok=True)
back = scene()
sheet(back, MILD, os.path.join(here, 'sprites', 'slime.png'), False)
sheet(back, JUICY, os.path.join(here, 'sprites', 'slime-juicy.png'), True)
print('wrote sprites/slime.png and sprites/slime-juicy.png')
