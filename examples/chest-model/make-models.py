#!/usr/bin/env python3
"""Writes the four stand-in treasure chests in models/ as OBJ files: wood, iron and gold, y up, the front facing +z.
In a real project these come from the game's own assets (exported to OBJ). Run: python3 make-models.py"""
import math, os

class Mesh:
    def __init__(self):
        self.v, self.f = [], {'wood': [], 'iron': [], 'gold': []}
    def face(self, pts, mat, ref):
        # wind each face so it points away from ref (a point inside the solid it belongs to)
        a, b, c = pts[0], pts[1], pts[2]
        u = [b[i] - a[i] for i in range(3)]; w = [c[i] - a[i] for i in range(3)]
        n = [u[1]*w[2]-u[2]*w[1], u[2]*w[0]-u[0]*w[2], u[0]*w[1]-u[1]*w[0]]
        cen = [sum(p[i] for p in pts) / len(pts) for i in range(3)]
        if sum(n[i] * (cen[i] - ref[i]) for i in range(3)) < 0: pts = pts[::-1]
        ids = []
        for p in pts:
            self.v.append(p); ids.append(len(self.v))
        self.f[mat].append(ids)
    def box(self, x0, y0, z0, x1, y1, z1, mat):
        c = [(x0+x1)/2, (y0+y1)/2, (z0+z1)/2]
        X, Y, Z = (x0, x1), (y0, y1), (z0, z1)
        for x in X: self.face([(x, y0, z0), (x, y0, z1), (x, y1, z1), (x, y1, z0)], mat, c)
        for y in Y: self.face([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], mat, c)
        for z in Z: self.face([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], mat, c)
    def arch(self, x0, x1, yc, r, segs, mat, r0=None):
        """Half a cylinder along x over the chest (z from -r to r), solid, or a band from r0 to r when r0 is given."""
        ang = [math.pi * i / segs for i in range(segs + 1)]
        pt = lambda x, rr, a: (x, yc + rr * math.sin(a), rr * math.cos(a))
        ref = ((x0 + x1) / 2, yc, 0)
        for i in range(segs):
            a, b = ang[i], ang[i + 1]
            self.face([pt(x0, r, a), pt(x1, r, a), pt(x1, r, b), pt(x0, r, b)], mat, ref)
        for x, out in ((x0, -1), (x1, 1)):
            cap_ref = (x - out, yc, 0)
            if r0 is None:
                self.face([pt(x, r, a) for a in ang], mat, cap_ref)
            else:
                for i in range(segs):
                    a, b = ang[i], ang[i + 1]
                    self.face([pt(x, r0, a), pt(x, r, a), pt(x, r, b), pt(x, r0, b)], mat, cap_ref)
    def write(self, path, name):
        with open(path, 'w') as fh:
            fh.write(f'# {name}: a stand-in made by make-models.py\no {name}\n')
            for p in self.v: fh.write('v %.4f %.4f %.4f\n' % p)
            for mat in ('wood', 'iron', 'gold'):
                if not self.f[mat]: continue
                fh.write(f'usemtl {mat}\n')
                for ids in self.f[mat]: fh.write('f ' + ' '.join(map(str, ids)) + '\n')
        tris = sum(len(ids) - 2 for fs in self.f.values() for ids in fs)
        print(f'{os.path.relpath(path)}: {len(self.v)} vertices, {tris} triangles')

W, D, H = 1.0, 0.62, 0.48   # body width (x), depth (z), height (y)
here = os.path.dirname(os.path.abspath(__file__))
out = lambda n: os.path.join(here, 'models', n)

def body(m, bands, t=0.022):
    m.box(-W/2, 0, -D/2, W/2, H, D/2, 'wood')
    for x in bands:
        m.box(x - 0.035, -0.005, -D/2 - t, x + 0.035, H + 0.005, D/2 + t, 'iron')

# Today: a box with a flat lid
m = Mesh(); body(m, [-0.32, 0.32])
m.box(-W/2 - 0.03, H, -D/2 - 0.03, W/2 + 0.03, H + 0.14, D/2 + 0.03, 'wood')
m.box(-0.06, H - 0.12, D/2, 0.06, H + 0.04, D/2 + 0.04, 'gold')
m.write(out('chest_flat.obj'), 'chest_flat')

# A: arched lid, bands over the top
m = Mesh(); body(m, [-0.32, 0.32])
r = D/2 + 0.02
m.arch(-W/2 - 0.02, W/2 + 0.02, H, r, 12, 'wood')
for x in (-0.32, 0.32): m.arch(x - 0.035, x + 0.035, H, r + 0.022, 12, 'iron', r0=r - 0.001)
m.box(-0.06, H - 0.13, D/2, 0.06, H + 0.05, D/2 + 0.045, 'gold')
m.write(out('chest_arched.obj'), 'chest_arched')

# B: heavy: four bands, corner brackets, studs, feet, a bigger lock
m = Mesh(); xs = [-0.4, -0.14, 0.14, 0.4]; body(m, xs, t=0.026)
r = D/2 + 0.025
m.arch(-W/2 - 0.02, W/2 + 0.02, H, r, 16, 'wood')
for x in xs: m.arch(x - 0.035, x + 0.035, H, r + 0.026, 16, 'iron', r0=r - 0.001)
for sx in (-1, 1):
    for sz in (-1, 1):
        x, z = sx * W/2, sz * D/2
        m.box(x - 0.05 * (sx > 0) - 0.012 * (sx < 0), 0.02, z - 0.05 * (sz > 0) - 0.012 * (sz < 0), x + 0.012 * (sx > 0) + 0.05 * (sx < 0), H - 0.02, z + 0.012 * (sz > 0) + 0.05 * (sz < 0), 'iron')
        m.box(x - 0.06 * sx - 0.04, -0.06, z - 0.06 * sz - 0.04, x - 0.06 * sx + 0.04, 0, z - 0.06 * sz + 0.04, 'iron')
for x in xs:
    for y in (0.1, 0.24, 0.38):
        m.box(x - 0.012, y - 0.012, D/2 + 0.026, x + 0.012, y + 0.012, D/2 + 0.04, 'gold')
m.box(-0.08, H - 0.16, D/2, 0.08, H + 0.06, D/2 + 0.055, 'gold')
m.box(-0.025, H - 0.11, D/2 + 0.055, 0.025, H - 0.05, D/2 + 0.065, 'iron')
m.write(out('chest_heavy.obj'), 'chest_heavy')

# C: low poly: five-sided lid, no lid bands, for distant or mobile
m = Mesh(); body(m, [])
m.arch(-W/2 - 0.02, W/2 + 0.02, H, D/2 + 0.02, 5, 'wood')
m.box(-0.06, H - 0.12, D/2, 0.06, H + 0.03, D/2 + 0.04, 'gold')
m.write(out('chest_lowpoly.obj'), 'chest_lowpoly')
