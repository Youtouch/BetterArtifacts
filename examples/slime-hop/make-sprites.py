#!/usr/bin/env python3
"""Draws the two stand-in sprite sheets in sprites/: a slime's hop, eight frames of 48 x 48 pixel art in one row.
slime.png is the hop today; slime-juicy.png squashes and stretches more and jumps higher.
In a real project the sheet comes from the game's own art. Run: python3 make-sprites.py (needs Pillow)."""
import os
from PIL import Image, ImageDraw

W = H = 48
# per frame: body width and height scale, how high it is off the ground (px), and whether the eyes are shut
MILD = [(1.00, 1.00, 0, False), (1.12, 0.86, 0, True), (0.92, 1.12, 4, False), (0.96, 1.06, 10, False),
        (1.00, 1.00, 13, False), (0.96, 1.06, 8, False), (1.14, 0.84, 0, True), (1.04, 0.96, 0, False)]
JUICY = [(1.00, 1.00, 0, False), (1.30, 0.70, 0, True), (0.80, 1.30, 5, False), (0.88, 1.16, 13, False),
         (1.00, 1.00, 17, False), (0.88, 1.18, 10, False), (1.34, 0.66, 0, True), (1.08, 0.92, 0, False)]
BODY, DARK, LIGHT, EYE = (88, 196, 120), (40, 120, 70), (170, 236, 180), (20, 28, 30)

def frame(sx, sy, up, shut):
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    g = ImageDraw.Draw(im)
    ground = H - 6
    # shadow: smaller and fainter the higher it is
    k = max(0.35, 1 - up / 24)
    g.ellipse([W / 2 - 13 * k, ground - 2, W / 2 + 13 * k, ground + 3], fill=(0, 0, 0, int(90 * k)))
    bw, bh = 30 * sx, 22 * sy
    x0, x1, y1 = W / 2 - bw / 2, W / 2 + bw / 2, ground - up
    y0 = y1 - bh
    g.rounded_rectangle([x0, y0, x1, y1], radius=int(min(bw, bh) * 0.48), fill=BODY, outline=DARK, width=2)
    g.ellipse([x0 + bw * 0.18, y0 + bh * 0.14, x0 + bw * 0.42, y0 + bh * 0.36], fill=LIGHT)
    ey = y0 + bh * 0.5
    for ex in (W / 2 - bw * 0.16, W / 2 + bw * 0.16):
        if shut: g.line([ex - 2, ey, ex + 2, ey], fill=EYE, width=2)
        else: g.rectangle([ex - 1.5, ey - 3, ex + 1.5, ey + 2], fill=EYE)
    return im

def sheet(frames, path):
    out = Image.new('RGBA', (W * len(frames), H), (0, 0, 0, 0))
    for i, f in enumerate(frames): out.paste(frame(*f), (i * W, 0))
    out.save(path, optimize=True)

here = os.path.dirname(os.path.abspath(__file__))
os.makedirs(os.path.join(here, 'sprites'), exist_ok=True)
sheet(MILD, os.path.join(here, 'sprites', 'slime.png'))
sheet(JUICY, os.path.join(here, 'sprites', 'slime-juicy.png'))
print('wrote sprites/slime.png and sprites/slime-juicy.png')
