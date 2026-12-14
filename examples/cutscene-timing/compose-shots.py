"""Turns the renders into the stills of examples/cutscene-timing: adds the name card and the game's own coin HUD
(sprites/coin.png and its Lilita One font, laid out as scenes/main.tscn does at 1280 wide), saves WebP.
Run: python3 compose-shots.py <kit folder> <renders folder> <out folder>"""
import sys, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance
KIT, IN, OUT = sys.argv[1:4]
os.makedirs(OUT, exist_ok=True)
font = lambda px: ImageFont.truetype(os.path.join(KIT, 'fonts', 'lilita_one_regular.ttf'), px)
k = 960 / 1280  # the HUD is laid out for 1280 wide

def text(d, xy, s, f, fill=(255, 255, 255), anchor='la'):
    d.text((xy[0] + 2 * k, xy[1] + 2 * k), s, font=f, fill=(0, 0, 0, 96), anchor=anchor)  # the label's shadow
    d.text(xy, s, font=f, fill=fill, anchor=anchor)

for name in ('wide', 'path', 'hero', 'reveal', 'falling', 'title', 'handoff'):
    im = Image.open(os.path.join(IN, name + '.png')).convert('RGBA')
    if name == 'title':
        im = ImageEnhance.Brightness(im.filter(ImageFilter.GaussianBlur(3))).enhance(0.7)
        d = ImageDraw.Draw(im)
        text(d, (480, 250), 'SKY GARDENS', font(96), anchor='ms')
        text(d, (480, 300), 'World 1, the floating islands', font(30), fill=(255, 236, 170), anchor='ms')
    if name == 'handoff':
        coin = Image.open(os.path.join(KIT, 'sprites', 'coin.png')).convert('RGBA')
        s = round(256 * 0.2 * k)  # a 256 px box at scale 0.2, as in main.tscn
        im.alpha_composite(coin.resize((s, s), Image.LANCZOS), (round(57 * k), round(67 * k)))
        d = ImageDraw.Draw(im)
        text(d, (112 * k, 64 * k), '×', font(round(48 * k)))
        text(d, (144 * k, 64 * k), '0', font(round(48 * k)))
    im.convert('RGB').save(os.path.join(OUT, name + '.webp'), 'WEBP', quality=78, method=6)
