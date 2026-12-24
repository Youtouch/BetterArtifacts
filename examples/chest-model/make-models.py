#!/usr/bin/env python3
"""Writes the four treasure chests in models/ as OBJ files: wood, iron and gold, y up, the front facing +z.
Every plank is a plate with its edges beveled, set on a dark body, so light catches the edges and the seams stay dark.
In a real project these come from the game's own assets (exported to OBJ). Run: python3 make-models.py"""
import math, os

sub = lambda a, b: [a[i] - b[i] for i in range(3)]
add = lambda a, b, k=1: [a[i] + b[i] * k for i in range(3)]
mix = lambda a, b, t: [a[i] + (b[i] - a[i]) * t for i in range(3)]
cross = lambda a, b: [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]
dot = lambda a, b: sum(x * y for x, y in zip(a, b))
def unit(a): l = math.sqrt(dot(a, a)) or 1; return [x / l for x in a]

class Mesh:
    def __init__(self): self.v, self.f = [], {'wood': [], 'iron': [], 'gold': []}
    def face(self, pts, mat, out):
        """One face, wound so it points along out."""
        if dot(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])), out) < 0: pts = pts[::-1]
        self.f[mat].append(list(range(len(self.v) + 1, len(self.v) + len(pts) + 1))); self.v += pts
    def plate(self, a, b, c, d, out, h, inset, mat, sides='abcd', tilt=0):
        """A raised plate on the quad a b c d: its top is inset, so the edges are beveled. sides: which edges get one
        (a is the edge a-b). tilt lifts the c-d edge a little, so planks next to each other catch the light differently."""
        n = unit(cross(sub(b, a), sub(d, a))); n = n if dot(n, out) > 0 else [-x for x in n]
        ab, ad = unit(sub(b, a)), unit(sub(d, a)); i = lambda s: inset if s in sides else 0
        A, B = add(add(add(a, n, h), ad, i('a')), ab, i('d')), add(add(add(b, n, h), ad, i('a')), ab, -i('b'))
        C, D = add(add(add(c, n, h + tilt), ad, -i('c')), ab, -i('b')), add(add(add(d, n, h + tilt), ad, -i('c')), ab, i('d'))
        self.face([A, B, C, D], mat, n)
        for s, p, o in (('a', [a, b, B, A], [-x for x in ad]), ('b', [b, c, C, B], ab), ('c', [c, d, D, C], ad), ('d', [d, a, A, D], [-x for x in ab])):
            if s in sides: self.face(p, mat, add(n, o))
    def stud(self, p, n, r, mat='gold', h=None):
        """A four-sided nail head."""
        n = unit(n); u = unit(cross(n, [0, 1, 0] if abs(n[1]) < .9 else [1, 0, 0])); w = cross(n, u); top = add(p, n, h or r * .9)
        q = [add(add(p, u, r * math.cos(k * math.pi / 2)), w, r * math.sin(k * math.pi / 2)) for k in range(4)]
        for k in range(4): self.face([q[k], q[(k + 1) % 4], top], mat, add(n, sub(mix(q[k], q[(k + 1) % 4], .5), p), 5))
    def disc(self, c, r, n, z, bevel, mat, sq=1):
        """A round plate facing +z with a beveled rim."""
        P = lambda rr, zz: [[c[0] + rr * math.sin(2 * math.pi * (k + .5) / n), c[1] + sq * rr * math.cos(2 * math.pi * (k + .5) / n), zz] for k in range(n)]
        lo, hi = P(r, c[2]), P(r - bevel, c[2] + z)
        self.face(hi, mat, [0, 0, 1])
        for k in range(n): j = (k + 1) % n; self.face([lo[k], lo[j], hi[j], hi[k]], mat, add(sub(mix(lo[k], lo[j], .5), c), [0, 0, 1], .02))
    def write(self, name):
        path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'models', name + '.obj')
        with open(path, 'w') as fh:
            fh.write(f'# {name}: made by make-models.py\no {name}\n')
            for p in self.v: fh.write('v %.4f %.4f %.4f\n' % tuple(p))
            for mat, faces in self.f.items():
                if faces: fh.write(f'usemtl {mat}\n' + ''.join('f ' + ' '.join(map(str, ids)) + '\n' for ids in faces))
        print(f'{name}: {len(self.v)} vertices, {sum(len(i) - 2 for f in self.f.values() for i in f)} triangles')

class Chest:
    """The shape every chest shares: a body that widens to the top, and a lid over an arch (ky: how high it stands)."""
    def __init__(self, w=1.0, d=.64, h=.46, taper=.06, ky=.86):
        self.w, self.d, self.h, self.t, self.ky, self.m = w, d, h, taper, ky, Mesh()
    def at(self, side, u, v, out=0):
        """A point on a side of the body: u from -1 to 1 across, v from 0 (floor) to 1 (rim)."""
        k = 1 - self.t * (1 - v); hw, hd, y = self.w / 2 * k, self.d / 2 * k, v * self.h
        return {'f': [u * hw, y, hd + out], 'b': [-u * hw, y, -hd - out], 'r': [hw + out, y, -u * hd], 'l': [-hw - out, y, u * hd]}[side]
    N = {'f': [0, 0, 1], 'b': [0, 0, -1], 'r': [1, 0, 0], 'l': [-1, 0, 0]}
    def lid(self, x, a, r=0):
        R = self.d / 2 + r; return [x, self.h + .035 + math.sin(a) * R * self.ky, math.cos(a) * R]
    def core(self, mat='iron', segs=6, lid=True):
        for s in 'fbrl': self.m.face([self.at(s, -1, 0), self.at(s, 1, 0), self.at(s, 1, 1), self.at(s, -1, 1)], mat, self.N[s])
        if lid: self.arch(-self.w / 2, self.w / 2, 0, segs, mat)
    def arch(self, x0, x1, r, segs, mat, caps=True):
        A = [math.pi * i / segs for i in range(segs + 1)]
        for a, b in zip(A, A[1:]): self.m.face([self.lid(x0, a, r), self.lid(x1, a, r), self.lid(x1, b, r), self.lid(x0, b, r)], mat, [0, math.sin((a + b) / 2), math.cos((a + b) / 2)])
        if caps:
            for x, o in ((x0, -1), (x1, 1)): self.m.face([self.lid(x, a, r) for a in A], mat, [o, 0, 0])
    TILT = [.006, -.005, .003, -.006, .005, -.003, .006, -.004]
    def planks(self, rows=4, h=.02, bevel=.012, u=1.0):
        for k, s in enumerate('fbrl'):
            for i in range(rows):
                a, b = i / rows + .008, (i + 1) / rows - .008
                self.m.plate(self.at(s, -u, a), self.at(s, u, a), self.at(s, u, b), self.at(s, -u, b), self.N[s], h, bevel, 'wood', 'ac', self.TILT[(i + k * 3) % 8])
    def staves(self, n=8, h=.02, bevel=.012, x=None):
        x = x or self.w / 2
        for i in range(n):
            a, b = math.pi * i / n + .012, math.pi * (i + 1) / n - .012
            self.m.plate(self.lid(-x, a), self.lid(x, a), self.lid(x, b), self.lid(-x, b), [0, math.sin((a + b) / 2), math.cos((a + b) / 2)], h, bevel, 'wood', 'ac', self.TILT[i % 8])
    def strap(self, x, hw, segs, h=.036, mat='iron', bevel=.012, back=True, lid=True):
        """An iron band up the front, over the lid and down the back, its long edges beveled."""
        u = x / (self.w / 2); du = hw / (self.w / 2)
        for s in ('fb' if back else 'f'):
            q = u if s == 'f' else -u
            self.m.plate(self.at(s, q - du, 0), self.at(s, q + du, 0), self.at(s, q + du, 1), self.at(s, q - du, 1), self.N[s], h, bevel, mat, 'bd')
        if not lid: return
        A = [math.pi * i / segs for i in range(segs + 1)]
        for a, b in zip(A, A[1:]):
            c = (a + b) / 2; lo = [self.lid(x - hw, a), self.lid(x + hw, a), self.lid(x + hw, b), self.lid(x - hw, b)]
            hi = [self.lid(x - hw + bevel, a, h), self.lid(x + hw - bevel, a, h), self.lid(x + hw - bevel, b, h), self.lid(x - hw + bevel, b, h)]
            up = [0, math.sin(c), math.cos(c)]; self.m.face(hi, mat, up)
            self.m.face([lo[0], hi[0], hi[3], lo[3]], mat, add(up, [-1, 0, 0])); self.m.face([lo[1], hi[1], hi[2], lo[2]], mat, add(up, [1, 0, 0]))
    def rim(self, y0, y1, out, mat='gold', bevel=.012, sides='fbrl', grow=0):
        """A trim all the way round, beveled above and below, mitred at the corners."""
        X, Z = self.w / 2, self.d / 2; P = lambda s, u, y, o: {'f': [u * (X + o), y, Z + o], 'b': [-u * (X + o), y, -Z - o], 'r': [X + o, y, -u * (Z + o)], 'l': [-X - o, y, u * (Z + o)]}[s]
        for s in sides:
            for (ya, oa), (yb, ob), n in (((y0, grow), (y0 + bevel, out), -1), ((y0 + bevel, out), (y1 - bevel, out), 0), ((y1 - bevel, out), (y1, grow), 1)):
                self.m.face([P(s, -1, ya, oa), P(s, 1, ya, oa), P(s, 1, yb, ob), P(s, -1, yb, ob)], mat, add(self.N[s], [0, n, 0]))
    def corners(self, w=.075, h=.04, mat='iron', v0=0, v1=1):
        """An iron angle up each corner."""
        for a, b in (('f', 'r'), ('r', 'b'), ('b', 'l'), ('l', 'f')):
            wa = w / ((self.w if a in 'fb' else self.d) / 2); wb = w / ((self.w if b in 'fb' else self.d) / 2); c = h * .55; n = add(self.N[a], self.N[b])
            E = lambda s, u, v, o, push=0: add(self.at(s, u, v, o), self.N[b if s == a else a], push)
            for (p, q, nn) in ((lambda v: E(a, 1 - wa, v, 0), lambda v: E(a, 1 - wa * .85, v, h), self.N[a]), (lambda v: E(a, 1 - wa * .85, v, h), lambda v: E(a, 1, v, h, h - c), self.N[a]), (lambda v: E(a, 1, v, h, h - c), lambda v: E(b, -1, v, h, h - c), n), (lambda v: E(b, -1, v, h, h - c), lambda v: E(b, -1 + wb * .85, v, h), self.N[b]), (lambda v: E(b, -1 + wb * .85, v, h), lambda v: E(b, -1 + wb, v, 0), self.N[b])):
                self.m.face([p(v0), q(v0), q(v1), p(v1)], mat, nn)
    def ends(self, segs, inset=.06, h=.025):
        """The two half-round ends of the lid, a raised wooden panel in each."""
        A = [math.pi * i / segs for i in range(segs + 1)]
        for o in (-1, 1): self.m.face([self.lid(o * (self.w / 2 + h), a, -inset) for a in A], 'wood', [o, 0, 0])

# Today: the placeholder, a box with a flat lid and two bands
c = Chest(taper=.04); m = c.m
for s in 'fbrl': m.face([c.at(s, -1, 0), c.at(s, 1, 0), c.at(s, 1, 1), c.at(s, -1, 1)], 'wood', c.N[s])
m.plate([-.53, .46, .35], [.53, .46, .35], [.53, .46, -.35], [-.53, .46, -.35], [0, 1, 0], .15, .02, 'wood')
for x in (-.32, .32):
    F = lambda pts, n: m.face([[x + sx * .04, y, z] for sx, (y, z) in ((-1, pts[0]), (1, pts[0]), (1, pts[1]), (-1, pts[1]))], 'iron', n)
    for z in (1, -1): F(((0, z * .322), (.455, z * .334)), [0, 0, z]); F(((.455, z * .366), (.62, z * .342)), [0, 0, z])
    F(((.622, .342), (.622, -.342)), [0, 1, 0])
m.plate([-.07, .34, .335], [.07, .34, .335], [.07, .52, .335], [-.07, .52, .335], [0, 0, 1], .05, .012, 'gold'); m.plate([-.02, .39, .386], [.02, .39, .386], [.02, .46, .386], [-.02, .46, .386], [0, 0, 1], .003, .001, 'iron', 'ac')
m.face([[-.5, 0, .3], [.5, 0, .3], [.5, 0, -.3], [-.5, 0, -.3]], 'wood', [0, -1, 0])
for x in (-.12, .12): m.face([[x - .05, .4, -.337], [x + .05, .4, -.337], [x + .05, .455, -.337], [x - .05, .455, -.337]], 'iron', [0, 0, -1])
m.write('chest_flat')

# A: the classic arched lid, planks all round, bands over the top and a round gold lock
c = Chest(); m = c.m
c.core(segs=6); c.planks(3); c.staves(7); c.ends(6)
for x in (-.3, .3): c.strap(x, .042, 7)
c.corners(.07, .034); c.rim(.435, .505, .045); c.rim(-.005, .05, .045, 'iron')
m.disc([0, .455, .345], .105, 10, .05, .02, 'gold', 1.08); m.disc([0, .475, .396], .026, 6, .003, .001, 'iron'); m.plate([-.013, .405, .396], [.013, .405, .396], [.009, .47, .396], [-.009, .47, .396], [0, 0, 1], .003, .001, 'iron', 'ac')
for x in (-.3, .3):
    for v in (.3, .72): m.stud(c.at('f', x * 2, v, .036), [0, 0, 1], .02)
    for a in (.35, .95): m.stud(c.lid(x, a, .034), [0, math.sin(a), math.cos(a)], .02)
m.write('chest_arched')

# B: the boss chest: four bands, gold edges, studs everywhere, a shield of a lock, feet
c = Chest(1.04, .68, .47, .03, .92); m = c.m
c.core(segs=5); c.planks(3); c.staves(6); c.ends(6)
for x in (-.17, .17): c.strap(x, .045, 6, .04)
for x in (-.485, .485): c.strap(x, .055, 6, .055, 'gold', .016, lid=True)
c.corners(.085, .05, 'gold'); c.rim(.435, .52, .06, 'gold', .016); c.rim(-.01, .06, .062, 'iron', .016)
for sx in (-1, 1):
    for sz in (-1, 1): m.plate([sx * .51 - .085, -.012, sz * .33 - .085], [sx * .51 + .085, -.012, sz * .33 - .085], [sx * .51 + .085, -.012, sz * .33 + .085], [sx * .51 - .085, -.012, sz * .33 + .085], [0, -1, 0], .075, .022, 'gold')
m.disc([0, .45, .38], .15, 12, .055, .026, 'gold', 1.12); m.disc([0, .45, .436], .1, 10, .012, .008, 'iron', 1.12); m.stud([0, .45, .449], [0, 0, 1], .062, 'gold', .05)
for o in (-1, 1): # a drop handle on each end
    X = o * .53; m.plate([X, .25, -.05], [X, .25, .05], [X, .36, .05], [X, .36, -.05], [o, 0, 0], .045, .012, 'gold')
    R = lambda a, r, x: [X + o * x, .3 - math.sin(a) * r * .9, math.cos(a) * r]; A = [math.pi * i / 5 for i in range(6)]
    for a, b in zip(A, A[1:]):
        n = [0, -math.sin((a + b) / 2), math.cos((a + b) / 2)]
        for (r0, x0), (r1, x1), k in (((.135, .03), (.12, .062), n), ((.12, .062), (.1, .062), [o, 0, 0]), ((.1, .062), (.085, .03), [-q for q in n])): m.face([R(a, r0, x0), R(b, r0, x0), R(b, r1, x1), R(a, r1, x1)], 'gold', add(k, [o * .3, 0, 0]))
left = 770 - sum(len(i) - 2 for f in m.f.values() for i in f); print('left for nails', left)
nails = [(c.at('f', x / .52, v, .04), [0, 0, 1]) for x in (-.17, .17) for v in (.3, .7)] + [(c.at('f', x / .52, v, .05), [0, 0, 1]) for x in (-.48, .48) for v in (.2, .5, .8)]
nails += [(c.lid(x, a, .04 if abs(x) < .3 else .055), [0, math.sin(a), math.cos(a)]) for a in (.26, .79, 1.31) for x in (-.17, .17, -.485, .485)] + [(c.at(s, u, v, .02), c.N[s]) for s in 'rl' for u, v in ((-.72, .5), (.72, .5), (0, .2))]
nails += [(c.at('b', x / .52, v, .04 if abs(x) < .3 else .055), [0, 0, -1]) for v in (.25, .72, .5) for x in (-.17, .17, -.48, .48)] + [(c.lid(x, math.pi - a, .04), [0, math.sin(a), -math.cos(a)]) for a in (.26, .79) for x in (-.17, .17)]
for k, (p, n) in enumerate(nails[:left // 4]): m.stud(p, n, .024, 'iron' if abs(p[0]) > .4 else 'gold')
m.write('chest_heavy')

# C: low poly, for far away and for phones: a five-sided lid, one gold trim, a gold lock, nothing else
c = Chest(taper=.1, ky=.9); m = c.m
for s in 'fbrl': m.face([c.at(s, -1, 0), c.at(s, 1, 0), c.at(s, 1, 1), c.at(s, -1, 1)], 'wood', c.N[s])
c.arch(-.53, .53, .03, 5, 'wood')
for s in 'frl': X, Z = .55, .37; P = {'f': ([-X, 0, Z], [X, 0, Z]), 'r': ([X, 0, Z], [X, 0, -Z]), 'l': ([-X, 0, -Z], [-X, 0, Z])}[s]; m.face([add(P[0], [0, .42, 0]), add(P[1], [0, .42, 0]), add(P[1], [0, .51, 0]), add(P[0], [0, .51, 0])], 'gold', c.N[s])
m.plate([-.1, .34, .372], [.1, .34, .372], [.1, .58, .372], [-.1, .58, .372], [0, 0, 1], .06, .02, 'gold')
m.write('chest_lowpoly')
