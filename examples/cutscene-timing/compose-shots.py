"""Turns seven renders into the stills of examples/cutscene-timing: sets the name card and the race HUD, saves WebP.
The renders are shots of this project's own hover race (demos/sunward/scene.js), one 1280x720 PNG per shot, named
wide, path, hero, reveal, falling, title and handoff. In your own project they come from the engine (a screenshot
per shot) or the storyboard. The type is Anton and Barlow Condensed, both SIL Open Font License 1.1.
Run: python3 compose-shots.py <renders folder> <Anton.ttf> <BarlowCondensed-Bold.ttf> <out folder>   (needs Pillow)"""
import os, sys
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

IN, ANTON, BARLOW, OUT = sys.argv[1:5]
os.makedirs(OUT, exist_ok=True)
CREAM, GOLD = (255, 246, 226, 255), (255, 214, 140, 255)
anton, barlow = (lambda px: ImageFont.truetype(ANTON, px)), (lambda px: ImageFont.truetype(BARLOW, px))

def spaced(d, cx, y, s, font, fill, gap):
    """A centered line with space between its letters."""
    x = cx - (sum(d.textlength(c, font=font) + gap for c in s) - gap) / 2
    for c in s:
        d.text((x, y), c, font=font, fill=fill, anchor='ls')
        x += d.textlength(c, font=font) + gap

def lay(im, draw, blur, dark):
    """Lettering over a picture, with a soft shadow so it reads on a bright sky."""
    top = Image.new('RGBA', im.size)
    draw(ImageDraw.Draw(top))
    shadow = Image.new('RGBA', im.size, (*dark, 0))
    shadow.putalpha(top.getchannel('A').filter(ImageFilter.GaussianBlur(blur)))
    im = im.convert('RGBA')
    im.alpha_composite(shadow)
    im.alpha_composite(top)
    return im.convert('RGB')

def title(d):
    spaced(d, 640, 392, 'CLOUD RING', anton(190), CREAM, 4)
    spaced(d, 640, 446, 'RACE 1  ·  EIGHT GATES  ·  ONE LAP', barlow(36), GOLD, 7)

def hud(d):
    d.text((48, 38), 'GATE', font=barlow(28), fill=GOLD)
    d.text((48, 62), '1/8', font=anton(64), fill=CREAM)
    d.text((1232, 38), 'POSITION', font=barlow(28), fill=GOLD, anchor='ra')
    d.text((1232, 62), '3rd', font=anton(64), fill=CREAM, anchor='ra')
    d.text((640, 46), 'GO', font=anton(120), fill=(255, 232, 170, 255), anchor='ma')

for name in ('wide', 'path', 'hero', 'reveal', 'falling', 'title', 'handoff'):
    im = Image.open(os.path.join(IN, name + '.png')).convert('RGB')
    if name == 'title':
        im = lay(ImageEnhance.Brightness(im).enhance(0.72), title, 16, (40, 18, 4))
    if name == 'handoff':
        im = lay(im, hud, 7, (20, 8, 0))
    im.save(os.path.join(OUT, name + '.webp'), 'WEBP', quality=80, method=6)
