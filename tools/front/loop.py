# Draws docs/pictures/hero.webp, the moving picture on the README: drag, note, pick. Needs Pillow and the Inter fonts:
#   python3 tools/front/loop.py /usr/share/fonts/opentype/inter
import sys, os, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter
here = os.path.dirname(os.path.abspath(__file__)); fonts = sys.argv[1]; S = 2; W, H = 960, 470
font = lambda n, z: ImageFont.truetype(os.path.join(fonts, n + '.otf'), z * S)
B, M = font('Inter-Bold', 21), font('Inter-SemiBold', 20)
def cover(n): im = Image.open(os.path.join(here, n)).convert('RGB').resize((W * S, W * S * 9 // 16), Image.LANCZOS); return im.crop((0, 16 * S, W * S, (16 + H) * S))
fire, frost = cover('fire.webp'), cover('frost.webp')
ease = lambda t: t * t * (3 - 2 * t)
def soft(im, fn, blur, a):
    m = Image.new('L', im.size); fn(ImageDraw.Draw(m)); im.paste((0, 0, 0), (0, 0), m.filter(ImageFilter.GaussianBlur(blur * S)).point(lambda v: v * a // 255))
def pill(im, x, y, text, f, fill, ink, k=1.0):
    d = ImageDraw.Draw(im); b = d.textbbox((0, 0), text, font=f); w, h = b[2] - b[0] + 28 * S, 40 * S; box = (x, y - h // 2, x + w, y + h // 2)
    soft(im, lambda q: q.rounded_rectangle((box[0], box[1] + 5 * S, box[2], box[3] + 5 * S), 12 * S, fill=255), 7, 120); d.rounded_rectangle(box, 12 * S, fill=fill); d.text((x + 14 * S, y), text, font=f, fill=ink, anchor='lm')
def frame(x, notes, press=0, picked=0):
    im = fire.copy(); X = round(x * W * S); im.paste(frost.crop((X, 0, W * S, H * S)), (X, 0)); d = ImageDraw.Draw(im)
    if 4 * S < X < W * S - 4 * S:
        cy = 330 * S; soft(im, lambda q: q.ellipse((X - 25 * S, cy - 21 * S, X + 25 * S, cy + 29 * S), fill=255), 8, 130)
        d.rectangle((X - 1.5 * S, 0, X + 1.5 * S, H * S), fill='white'); d.ellipse((X - 25 * S, cy - 25 * S, X + 25 * S, cy + 25 * S), fill='white')
        for s in (-1, 1): d.line([(X + s * 7 * S, cy - 8 * S), (X + s * 15 * S, cy), (X + s * 7 * S, cy + 8 * S)], fill=(27, 29, 38), width=4 * S, joint='curve')
    for x0, t in ((16, 'Fire'), (W - 88, 'Frost')): d.rounded_rectangle((x0 * S, 16 * S, (x0 + (56 if t == 'Fire' else 72)) * S, 50 * S), 17 * S, fill=(11, 13, 20)); d.text(((x0 + (28 if t == 'Fire' else 36)) * S, 33 * S), t, font=font('Inter-SemiBold', 18), fill='white', anchor='mm')
    for n, (px, py, text, col, k) in enumerate(notes, 1):
        if k <= 0: continue
        r = 17 * S * min(1, k * 1.6) * (1 + .25 * math.sin(min(1, k) * math.pi)); X2, Y2 = px * S, (py - (1 - min(1, k * 1.6)) * 26) * S
        d.ellipse((X2 - r - 3 * S, Y2 - r - 3 * S, X2 + r + 3 * S, Y2 + r + 3 * S), fill='white'); d.ellipse((X2 - r, Y2 - r, X2 + r, Y2 + r), fill=col); d.text((X2, Y2), str(n), font=B, fill='white', anchor='mm')
        if k > .5: pill(im, round(X2 + 28 * S), round(Y2), text[:max(1, round(len(text) * min(1, (k - .5) * 1.4)))], M, 'white', (18, 20, 26))
    if picked > 0:
        y = round((H - 46 + (1 - ease(min(1, picked * 1.5))) * 90) * S); t = 'Frost is the pick. 2 notes, each on its spot.'; b = d.textbbox((0, 0), t, font=M); w = b[2] + 72 * S; x0 = (W * S - w) // 2
        soft(im, lambda q: q.rounded_rectangle((x0, y - 20 * S, x0 + w, y + 32 * S), 26 * S, fill=255), 9, 140); d.rounded_rectangle((x0, y - 26 * S, x0 + w, y + 26 * S), 26 * S, fill=(91, 91, 240)); d.line([(x0 + 22 * S, y), (x0 + 29 * S, y + 8 * S), (x0 + 42 * S, y - 8 * S)], fill='white', width=4 * S, joint='curve'); d.text((x0 + 54 * S, y), t, font=M, fill='white', anchor='lm')
    return im.resize((W, H), Image.LANCZOS)
out, ms = [], []
def add(im, t): out.append(im); ms.append(t)
A, C = (232, 118, 'More sparks', (234, 76, 76)), (668, 150, 'Love this one', (32, 160, 96))
notes = lambda a, c: [(*A, a), (*C, c)]
add(frame(.5, notes(0, 0)), 500)
path = [(.5, .86, 9), (.86, .86, 0), (.86, .1, 14)]
for i in range(1, 10): add(frame(.5 + .36 * ease(i / 9), notes(0, 0)), 55)
for i in range(1, 9): add(frame(.86, notes(i / 8 * 1.25, 0)), 60)
ms[-1] = 650
for i in range(1, 15): add(frame(.86 - .72 * ease(i / 14), notes(1.25, 0)), 55)
for i in range(1, 9): add(frame(.14, notes(1.25, i / 8 * 1.25)), 60)
ms[-1] = 750
for i in range(1, 7): add(frame(.14 * (1 - ease(i / 6)), notes(1.25, 1.25)), 50)
for i in range(1, 8): add(frame(0, notes(1.25, 1.25), 0, i / 7), 50)
ms[-1] = 2200
dest = os.path.join(here, '..', '..', 'docs', 'pictures', 'hero.webp'); os.makedirs(os.path.dirname(dest), exist_ok=True)
out[0].save(dest, save_all=True, append_images=out[1:], duration=ms, loop=0, quality=72, method=4, minimize_size=False)
if len(sys.argv) > 2: [out[i].save(f'{sys.argv[2]}/f{i}.png') for i in (0, 9, 17, 31, 39, 52)]
print(len(out), 'frames', os.path.getsize(dest) // 1000, 'KB')
