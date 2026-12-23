# Draws share.jpg, the picture a link to the front page shows (1200 x 627). Needs Pillow and the Inter fonts:
#   python3 tools/front/share.py /usr/share/fonts/opentype/inter
import sys, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter
here = os.path.dirname(os.path.abspath(__file__)); fonts = sys.argv[1]
S = 2; W, H = 1200 * S, 627 * S
font = lambda name, size: ImageFont.truetype(os.path.join(fonts, name + '.otf'), size * S)
def cover(name):
    im = Image.open(os.path.join(here, name)).convert('RGB'); k = W * 1.06 / im.width
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS); x, y = im.width - W, 0
    return im.crop((x, y, x + W, y + H))
day, night = cover('day.webp'), cover('night.webp'); X = 600 * S
im = day.copy(); im.paste(night.crop((X, 0, W, H)), (X, 0))
# a dark foot for the words
foot = Image.new('L', (1, H)); foot.putdata([int(235 * max(0, min(1, (y / H - .37) / .38)) ** 1.05) for y in range(H)])
im.paste(Image.new('RGB', (W, H), (12, 11, 30)), (0, 0), foot.resize((W, H)))
d = ImageDraw.Draw(im)
def shadow(shape, blur, a=150, dy=6):
    m = Image.new('L', (W, H)); shape(ImageDraw.Draw(m), dy * S); im.paste((0, 0, 0), (0, 0), m.filter(ImageFilter.GaussianBlur(blur * S)).point(lambda v: v * a // 255))
def pill(x, y, text, f, fill, ink, padx=16, pady=9, r=None):
    b = d.textbbox((0, 0), text, font=f); w, h = b[2] - b[0] + padx * 2 * S, b[3] - b[1] + pady * 2 * S
    box = (x, y, x + w, y + h); shadow(lambda q, o: q.rounded_rectangle((box[0], box[1] + o, box[2], box[3] + o), h // 2 if r is None else r * S, fill=255), 9)
    d.rounded_rectangle(box, h // 2 if r is None else r * S, fill=fill); d.text((x + padx * S - b[0], y + pady * S - b[1]), text, font=f, fill=ink); return box
# the line between the two, with its handle
shadow(lambda q, o: q.rectangle((X - 3 * S, 0, X + 3 * S, H), fill=255), 8, 170, 0)
d.rectangle((X - 2 * S, 0, X + 2 * S, 392 * S), fill='white')
cy = 196 * S; shadow(lambda q, o: q.ellipse((X - 34 * S, cy - 34 * S + o, X + 34 * S, cy + 34 * S + o), fill=255), 10)
d.ellipse((X - 34 * S, cy - 34 * S, X + 34 * S, cy + 34 * S), fill='white')
for s in (-1, 1): d.line([(X + s * 10 * S, cy - 11 * S), (X + s * 21 * S, cy), (X + s * 10 * S, cy + 11 * S)], fill=(27, 29, 38), width=5 * S, joint='curve')
pill(28 * S, 24 * S, 'Day', font('Inter-SemiBold', 25), (11, 13, 20), 'white'); b = d.textbbox((0, 0), 'Night', font=font('Inter-SemiBold', 25)); pill(W - 28 * S - (b[2] - b[0]) - 32 * S, 24 * S, 'Night', font('Inter-SemiBold', 25), (11, 13, 20), 'white')
def note(x, y, n, text, color):
    x *= S; y *= S; r = 21 * S; shadow(lambda q, o: q.ellipse((x - r, y - r + o, x + r, y + r + o), fill=255), 8)
    d.ellipse((x - r - 3 * S, y - r - 3 * S, x + r + 3 * S, y + r + 3 * S), fill='white'); d.ellipse((x - r, y - r, x + r, y + r), fill=color); d.text((x, y), str(n), font=font('Inter-Bold', 24), fill='white', anchor='mm')
    pill(x + r + 12 * S, y - 24 * S, text, font('Inter-SemiBold', 25), 'white', (18, 20, 26), 15, 11, 14)
note(150, 176, 1, 'Too bright here', (234, 76, 76)); note(806, 268, 2, 'Love the glow', (32, 160, 96))
d.text((56 * S, 396 * S), 'Show the options.', font=font('InterDisplay-Bold', 76), fill='white'); d.text((56 * S, 476 * S), 'Get a clear answer.', font=font('InterDisplay-Bold', 76), fill='white')
bx, by, k = 906 * S, 520 * S, 1.25 * S
d.rounded_rectangle((bx, by, bx + 32 * k, by + 32 * k), 8 * k, fill=(91, 91, 240))
for q in (8, 17): d.rectangle((bx + q * k, by + 9 * k, bx + (q + 7) * k, by + 23 * k), outline='white', width=round(2.4 * k))
d.text((bx + 32 * k + 12 * S, by + 16 * k), 'BetterArtifacts', font=font('Inter-Bold', 27), fill='white', anchor='lm')
im.resize((1200, 627), Image.LANCZOS).save(os.path.join(here, 'share.jpg'), quality=90, optimize=True, progressive=True)
