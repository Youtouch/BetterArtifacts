#!/usr/bin/env python3
"""Draws the stand-in item icons in icons/: a health potion four ways, 128 x 128 with a clear background.
today.png is the icon today (thin outline, small shape, fine detail); bold.png has a thick dark outline;
big.png is a simpler shape that fills the square; rim.png adds a light rim so it reads on dark backgrounds.
In a real project the icons come from the game's own art. Run: python3 make-icons.py (needs Pillow)."""
import os
from PIL import Image, ImageDraw

S, K = 128, 4  # icon size, drawn K times bigger then scaled down for smooth edges
RED, DARKRED, GLASS, CORK, INK, SHINE = (214, 52, 64), (120, 20, 34), (196, 220, 232), (168, 116, 70), (28, 22, 30), (255, 255, 255)

def potion(scale, outline, detail, rim):
    im = Image.new('RGBA', (S * K, S * K), (0, 0, 0, 0))
    g = ImageDraw.Draw(im)
    c, r = S * K / 2, S * K * 0.30 * scale  # body centre x and radius
    cy = S * K * (0.66 + (1 - scale) * 0.04)
    nw, nh = r * 0.42, r * 0.62  # neck
    body = [c - r, cy - r, c + r, cy + r]
    neck = [c - nw, cy - r - nh, c + nw, cy - r * 0.6]
    cork = [c - nw * 1.2, cy - r - nh - r * 0.34, c + nw * 1.2, cy - r - nh + r * 0.04]
    ow = int(outline * K)
    if rim:  # a light rim outside the outline
        g.ellipse([v + (-1 if i < 2 else 1) * (ow + 4 * K) for i, v in enumerate(body)], fill=(255, 236, 200))
        g.rectangle([neck[0] - ow - 4 * K, neck[1] - ow - 4 * K, neck[2] + ow + 4 * K, neck[3]], fill=(255, 236, 200))
        g.rounded_rectangle([cork[0] - ow - 4 * K, cork[1] - ow - 4 * K, cork[2] + ow + 4 * K, cork[3] + ow + 4 * K], radius=6 * K, fill=(255, 236, 200))
    if ow:
        g.ellipse([body[0] - ow, body[1] - ow, body[2] + ow, body[3] + ow], fill=INK)
        g.rectangle([neck[0] - ow, neck[1] - ow, neck[2] + ow, neck[3]], fill=INK)
        g.rounded_rectangle([cork[0] - ow, cork[1] - ow, cork[2] + ow, cork[3] + ow], radius=6 * K, fill=INK)
    g.ellipse(body, fill=GLASS)
    g.rectangle(neck, fill=GLASS)
    inner = [body[0] + 3 * K, body[1] + 3 * K, body[2] - 3 * K, body[3] - 3 * K]
    g.ellipse(inner, fill=RED)
    g.chord(inner, 200, 340, fill=GLASS)  # the empty top of the bottle
    g.rounded_rectangle(cork, radius=4 * K, fill=CORK)
    if detail:  # fine detail that vanishes when small
        for i in range(5):
            x = c - r * 0.5 + i * r * 0.25
            g.ellipse([x, cy + r * 0.1 + (i % 2) * r * 0.2, x + r * 0.08, cy + r * 0.18 + (i % 2) * r * 0.2], fill=DARKRED)
        g.line([cork[0], cork[3] + r * 0.05, cork[2], cork[3] + r * 0.05], fill=CORK, width=K)
    g.ellipse([c - r * 0.62, cy - r * 0.55, c - r * 0.3, cy - r * 0.1], fill=SHINE)
    return im.resize((S, S), Image.LANCZOS)

here = os.path.dirname(os.path.abspath(__file__))
os.makedirs(os.path.join(here, 'icons'), exist_ok=True)
for name, args in {'today': (0.72, 1.5, True, False), 'bold': (0.72, 5, True, False), 'big': (0.92, 5, False, False), 'rim': (0.88, 5, False, True)}.items():
    potion(*args).save(os.path.join(here, 'icons', name + '.png'), optimize=True)
