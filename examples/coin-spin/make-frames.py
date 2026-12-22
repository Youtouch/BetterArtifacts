"""Renders the frames of this example: the kit's coin turning once in 24 pictures, as an artist's renderer writes them
(frames/coin_00.webp, coin_01.webp, …). python3 make-frames.py <clone of Starter-Kit-3D-Platformer>   needs numpy and Pillow"""
import json, struct, sys, pathlib
import numpy as np
from PIL import Image

kit = pathlib.Path(sys.argv[1]) / 'models'
raw = (kit / 'coin.glb').read_bytes()
size = struct.unpack('<I', raw[12:16])[0]
doc, data = json.loads(raw[20:20 + size]), raw[28 + size:]


def read(i, kind, width):
    a = doc['accessors'][i]
    v = doc['bufferViews'][a['bufferView']]
    return np.frombuffer(data, kind, a['count'] * width, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, width)


part = doc['meshes'][0]['primitives'][0]
idx = read(part['indices'], '<u2', 1).ravel()
pos, nor, uv = (read(part['attributes'][k], '<f4', w)[idx] for k, w in (('POSITION', 3), ('NORMAL', 3), ('TEXCOORD_0', 2)))
tex = np.array(Image.open(kit / 'Textures/colormap.png').convert('RGB')).astype(float)
pos = pos - (pos.min(0) + pos.max(0)) / 2
pos = pos / np.abs(pos).max()
OUT, S, N = 256, 512, 24
light = np.array([0.45, 0.6, 0.66])
for f in range(N):
    a, t = 2 * np.pi * f / N, np.radians(14)
    turn = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
    tilt = np.array([[1, 0, 0], [0, np.cos(t), -np.sin(t)], [0, np.sin(t), np.cos(t)]])
    P, M = pos @ (tilt @ turn).T, nor @ (tilt @ turn).T
    px, depth = np.zeros((S, S, 4)), np.full((S, S), -9.0)
    for k in range(0, len(P), 3):
        q, m, u = P[k:k + 3], M[k:k + 3], uv[k:k + 3]
        X, Y = S / 2 + q[:, 0] * S * 0.42, S / 2 - q[:, 1] * S * 0.42
        area = (X[1] - X[0]) * (Y[2] - Y[0]) - (Y[1] - Y[0]) * (X[2] - X[0])
        if abs(area) < 1e-9:
            continue
        x0, x1, y0, y1 = int(max(0, X.min())), int(min(S - 1, X.max() + 1)), int(max(0, Y.min())), int(min(S - 1, Y.max() + 1))
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        w0 = ((X[1] - gx) * (Y[2] - gy) - (Y[1] - gy) * (X[2] - gx)) / area
        w1 = ((X[2] - gx) * (Y[0] - gy) - (Y[2] - gy) * (X[0] - gx)) / area
        w = np.stack([w0, w1, 1 - w0 - w1], -1)
        z = w @ q[:, 2]
        on = (w.min(-1) >= 0) & (z > depth[y0:y1 + 1, x0:x1 + 1])
        n = w @ m
        n = n / (np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9)
        n = np.where(n[..., 2:] < 0, -n, n)
        c = w @ u
        col = tex[(c[..., 1] % 1 * tex.shape[0]).astype(int), (c[..., 0] % 1 * tex.shape[1]).astype(int)]
        lit = 0.42 + 0.62 * np.clip(n @ light, 0, 1)[..., None] + 0.55 * (np.clip(n @ np.array([0.24, 0.32, 0.92]), 0, 1) ** 40)[..., None]
        depth[y0:y1 + 1, x0:x1 + 1][on] = z[on]
        px[y0:y1 + 1, x0:x1 + 1][on] = np.concatenate([np.clip(col * lit, 0, 255), np.full(z.shape + (1,), 255.0)], -1)[on]
    Image.fromarray(px.astype(np.uint8)).resize((OUT, OUT), Image.LANCZOS).save(pathlib.Path(__file__).parent / f'frames/coin_{f:02d}.webp', quality=86)
