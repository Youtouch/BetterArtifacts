# Puts the shot's light over the empty yard, adds the glow and tone curve of a game camera, and keeps of each frame only
# the part that differs from the empty yard. python3 compose.py <render folder> <pictures folder> [camera ...]
import json, math, os, sys
import numpy as np
from PIL import Image
import bpy
from versions import VERSIONS

SRC, OUT = sys.argv[1], sys.argv[2]
CAMS, SHOT, FRAMES, RANGE = ['shooter', 'side', 'target', 'muzzle'], 4, 33, math.hypot(40, .1)
EXPOSURE = {'shooter': 1.9, 'side': 2.1, 'target': 1.9, 'muzzle': 1.6}

def load(path):
    im = bpy.data.images.load(os.path.abspath(path)); im.colorspace_settings.name = 'Non-Color'
    w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im)
    return np.nan_to_num(a.reshape(h, w, 4)[::-1, :, :3])

def blur(a, r):
    k = np.exp(-np.arange(-3 * r, 3 * r + 1) ** 2 / (2 * r * r)).astype(np.float32); k /= k.sum(); h, w, _ = a.shape
    n = [int(2 ** np.ceil(np.log2(x + len(k)))) for x in (h, w)]
    f = np.fft.rfft2(a, n, axes=(0, 1)); g = np.fft.rfft2(np.outer(k, k), n)[..., None]
    return np.fft.irfft2(f * g, n, axes=(0, 1))[3 * r:3 * r + h, 3 * r:3 * r + w].astype(np.float32)

def bloom(a): b = np.minimum(a, 30); return a + .10 * blur(b, 3) + .05 * blur(b, 11) + .025 * blur(b, 34)

def tone(a):  # the filmic curve most engines use (Narkowicz's fit of ACES), then sRGB
    a = np.clip(a, 0, None); a = np.clip(a * (2.51 * a + .03) / (a * (2.43 * a + .59) + .14), 0, 1)
    return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)

def picture(cam, plate, extra=None):
    a = plate if extra is None else plate + extra
    y, x = np.mgrid[0:a.shape[0], 0:a.shape[1]]; r = np.hypot((x / a.shape[1] - .5), (y / a.shape[0] - .5) * .7)
    return (tone(a * EXPOSURE[cam] * (1 - .55 * r ** 1.6)[..., None]) * 255 + .5).astype(np.uint8)

def layers(cam, v, values, f):
    """The files that make up frame f of version v from this camera."""
    n = f - SHOT; land = math.ceil(max(0, RANGE - values['lead']) / values['speed'] * 60)                       # the first frame with sparks
    names = [f'trail{v}_{n:02d}', f'flash_{n:02d}', f'smoke{v}_{n:02d}'] + ([f'sparks_{n - land + 1:02d}'] if n >= land else [])
    return [p for p in (f'{SRC}/exr/{cam}_{x}.exr' for x in names) if os.path.exists(p)]

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); total, made = 0, {}
    for cam in sys.argv[3:] or CAMS:                                                                           # name one camera to run four side by side
        index = {}; base = bloom(load(f'{SRC}/exr/{cam}_plate.exr')); p = picture(cam, base)
        Image.fromarray(p).save(f'{OUT}/{cam}.webp', quality=86, method=6); total += os.path.getsize(f'{OUT}/{cam}.webp')
        for v, values in VERSIONS.items():
            for f in range(SHOT, FRAMES):
                parts = layers(cam, v, values, f)
                if not parts: continue
                if (key := tuple(parts)) in made: index[f'{cam}-{v}-{f:02d}'] = made[key]; continue                 # sparks alone look the same in every version
                q = picture(cam, base, bloom(sum(load(x) for x in parts))); d = np.abs(q.astype(int) - p).max(2) > 3
                if d.sum() < 6: continue
                ys, xs = np.where(d.any(1))[0], np.where(d.any(0))[0]
                x0, x1, y0, y1 = max(0, xs[0] - 2), xs[-1] + 3, max(0, ys[0] - 2), ys[-1] + 3
                file = f'{cam}-{v}-{f:02d}.webp'; Image.fromarray(q[y0:y1, x0:x1]).save(f'{OUT}/{file}', quality=78, method=6); total += os.path.getsize(f'{OUT}/{file}')
                index[f'{cam}-{v}-{f:02d}'] = made[key] = [int(x0), int(y0), file]
        json.dump(index, open(f'{OUT}/{cam}.json', 'w'), separators=(',', ':')); print(cam, len(index), 'frames,', round(total / 1e6, 2), 'MB so far')
