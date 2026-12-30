# Stands in for an engine in this example: a small shooting yard, four cameras, and one shot drawn frame by frame at
# 60 frames a second. It makes the pictures an engine capture would give: the empty yard from each camera, then what the
# shot adds, in layers of light that compose.py puts together for each version in versions.py (the same values as in
# index.html). With Blender's Python module, about an hour on four cores:
#   pip install bpy numpy pillow
#   for w in plates flash sparks trail:today trail:a trail:b trail:c smoke:c; do python3 scene.py out $w; done
#   python3 compose.py out pictures && python3 pack.py pictures ../shots.js
import math, os, random, sys
import bpy, numpy as np
from mathutils import Vector
from versions import VERSIONS

OUT, WHAT = sys.argv[1], sys.argv[2]
PREVIEW = 'preview' in sys.argv
W, H, FPS, SHOT, FRAMES = 1280, 720, 60, 4, 33       # the shot is on frame 4 of 33
MUZZLE, HIT = Vector((0.0, 0.0, 1.45)), Vector((40.0, 0.0, 1.35))
CAMS = {  # where, looking at, how wide (degrees across)
    'shooter': ((-0.80, 0.105, 1.565), (40.0, 0.0, 1.35), 66),
    'side':    ((20.0, -21.5, 3.0), (20.0, 0.0, 0.7), 90),
    'target':  ((41.6, -1.15, 1.72), (0.0, 0.25, 1.5), 66),
    'muzzle':  ((0.72, -2.0, 1.60), (0.72, 0.0, 1.43), 62),
}

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
S.render.engine = 'CYCLES'
S.cycles.device = 'CPU'
S.cycles.use_denoising = True
S.cycles.max_bounces = 4
S.cycles.seed = 7
S.render.use_persistent_data = True
S.render.resolution_x, S.render.resolution_y = W, H
S.render.resolution_percentage = 100
S.render.image_settings.file_format = 'OPEN_EXR'
S.render.image_settings.color_depth = '16'
S.view_settings.view_transform = 'Raw'
rnd = random.Random(4)


def mat(name, color, rough=0.6, metal=0.0, noise=0.0, scale=3.0, bump=0.0, emit=None, power=0, wet=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if emit: b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = power
    if noise or bump or wet:
        co = n.new('ShaderNodeTexCoord'); tx = n.new('ShaderNodeTexNoise'); tx.inputs['Scale'].default_value = scale; tx.inputs['Detail'].default_value = 8; tx.inputs['Roughness'].default_value = 0.65
        l.new(co.outputs['Object'], tx.inputs['Vector'])
        if noise:
            r = n.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = 0.35; r.color_ramp.elements[1].position = 0.7
            r.color_ramp.elements[0].color = (*[c * (1 - noise) for c in color], 1); r.color_ramp.elements[1].color = (*[min(1, c * (1 + noise * 0.6)) for c in color], 1)
            l.new(tx.outputs['Fac'], r.inputs['Fac']); l.new(r.outputs['Color'], b.inputs['Base Color'])
        if bump:
            bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = 0.02
            t2 = n.new('ShaderNodeTexNoise'); t2.inputs['Scale'].default_value = scale * 9; t2.inputs['Detail'].default_value = 6
            l.new(co.outputs['Object'], t2.inputs['Vector']); l.new(t2.outputs['Fac'], bp.inputs['Height']); l.new(bp.outputs['Normal'], b.inputs['Normal'])
        if wet:
            r2 = n.new('ShaderNodeMapRange'); r2.inputs['From Min'].default_value = 0.36; r2.inputs['From Max'].default_value = 0.52
            r2.inputs['To Min'].default_value = 0.13; r2.inputs['To Max'].default_value = rough
            t3 = n.new('ShaderNodeTexNoise'); t3.inputs['Scale'].default_value = 0.33; t3.inputs['Detail'].default_value = 3
            l.new(co.outputs['Object'], t3.inputs['Vector']); l.new(t3.outputs['Fac'], r2.inputs['Value']); l.new(r2.outputs['Result'], b.inputs['Roughness'])
    return m


def mesh(name, verts, faces, m, bevel=0, loc=(0, 0, 0), smooth=False):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update(); me.materials.append(m)
    o = bpy.data.objects.new(name, me); o.location = loc; S.collection.objects.link(o)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    if bevel:
        b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 2; b.limit_method = 'ANGLE'
    return o


def box(name, x, y, z, sx, sy, sz, m, bevel=0.0, rot=0.0):
    a, b, c = sx / 2, sy / 2, sz / 2
    v = [(-a, -b, -c), (a, -b, -c), (a, b, -c), (-a, b, -c), (-a, -b, c), (a, -b, c), (a, b, c), (-a, b, c)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    o = mesh(name, v, f, m, bevel, (x, y, z)); o.rotation_euler[2] = rot
    return o


def tube(name, x0, x1, y, z, r, m, n=24, bevel=0.0):
    v, f = [], []
    for x in (x0, x1):
        for i in range(n): a = 2 * math.pi * i / n; v.append((x, y + r * math.cos(a), z + r * math.sin(a)))
    for i in range(n): j = (i + 1) % n; f.append((i, j, n + j, n + i))
    f += [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
    return mesh(name, v, f, m, bevel)


def container(x, y, z, length, color, rot=0.0, name='container'):
    """A shipping container: ribbed long sides, plain ends and roof, posts at the corners."""
    m = mat('paint', color, 0.55, 0.0, 0.45, 1.4, 0.15)
    ribs, d, h, w = int(length / 0.28), 0.05, 2.5, 2.4
    for side in (-1, 1):
        prof = []
        for i in range(ribs):
            a = -length / 2 + length * i / ribs; s = length / ribs
            prof += [(a, 0), (a + s * .35, 0), (a + s * .5, d), (a + s * .85, d)]
        prof.append((length / 2, 0))
        v = [(px, side * (w / 2 - py), zz) for zz in (0.12, h - 0.12) for px, py in prof]; k = len(prof)
        f = [(i, i + 1, k + i + 1, k + i) for i in range(k - 1)]
        o = mesh(name, v, f, m, 0, (x, y, z)); o.rotation_euler[2] = rot
    c, s = math.cos(rot), math.sin(rot)
    def part(px, py, pz, sx, sy, sz, mm=m, bv=0.012): return box(name, x + px * c - py * s, y + px * s + py * c, z + pz, sx, sy, sz, mm, bv, rot)
    part(0, 0, h - 0.06, length, w, 0.12); part(0, 0, 0.06, length, w, 0.12)
    for ex in (-1, 1):
        part(ex * (length / 2 - 0.04), 0, h / 2, 0.05, w - 0.1, h - 0.1)
        for ey in (-1, 1): part(ex * (length / 2 - 0.08), ey * (w / 2 - 0.07), h / 2, 0.16, 0.16, h)
        for ey in (-0.55, -0.2, 0.2, 0.55): part(ex * (length / 2 + 0.01), ey, h / 2, 0.035, 0.035, h - 0.3)


def yard():
    floor = mat('concrete', (0.16, 0.165, 0.17), 0.72, 0, 0.35, 0.8, 0.25, wet=1.0)
    mesh('floor', [(-30, -40, 0), (75, -40, 0), (75, 40, 0), (-30, 40, 0)], [(0, 1, 2, 3)], floor)
    steel = mat('steel', (0.32, 0.33, 0.35), 0.38, 1.0, 0.3, 6, 0.1)
    dark = mat('dark', (0.035, 0.037, 0.04), 0.5, 0.3, 0.2, 8, 0.05)
    # behind the line of fire, seen from the side camera
    colors = [(0.36, 0.07, 0.035), (0.05, 0.14, 0.22), (0.33, 0.2, 0.05), (0.08, 0.2, 0.16), (0.28, 0.3, 0.3)]
    x = -7.0
    for i in range(5): container(x + 6.1, 7.2 + 0.4 * (i % 2), 0, 12.0, colors[i % 5]); x += 12.9
    container(4.0, 7.6, 2.5, 12.0, colors[3]); container(30.5, 7.3, 2.5, 12.0, colors[0]); container(43.6, 7.4, 2.5, 12.0, colors[4])
    # both ends, so the shooter and the target look at something
    container(58, -5.5, 0, 12, colors[1], math.pi / 2); container(58, 6.7, 0, 12, colors[2], math.pi / 2); container(58, -2.0, 2.5, 12, colors[4], math.pi / 2)
    container(-14, -4.5, 0, 12, colors[0], math.pi / 2); container(-14, 7.9, 0, 12, colors[1], math.pi / 2); container(-14, 2.5, 2.5, 12, colors[3], math.pi / 2)
    container(50, -11.2, 0, 6, colors[3], 0.25); container(-8.5, -10.8, 0, 6, colors[2], -0.2)
    for i in range(6): container(-8 + 12.9 * i, -27.5, 0, 12.0, colors[(i + 2) % 5])
    for i in (0, 2, 3, 5): container(-6 + 12.9 * i, -27.7, 2.5, 12.0, colors[(i * 2) % 5])
    # cover: concrete barriers and crates
    con = mat('barrier', (0.34, 0.34, 0.33), 0.85, 0, 0.35, 3, 0.4)
    for (bx, by, r) in [(12, 3.1, 0.0), (15.2, 3.3, 0.06), (27, -3.4, 0.1), (30.1, 3.4, -0.05), (7.4, -4.1, 0.3)]:
        v = [(-1.5, -.32, 0), (1.5, -.32, 0), (1.5, .32, 0), (-1.5, .32, 0), (-1.5, -.2, .3), (1.5, -.2, .3), (1.5, .2, .3), (-1.5, .2, .3), (-1.5, -.1, .95), (1.5, -.1, .95), (1.5, .1, .95), (-1.5, .1, .95)]
        f = [(0, 3, 2, 1), (0, 1, 5, 4), (4, 5, 9, 8), (2, 3, 7, 6), (6, 7, 11, 10), (8, 9, 10, 11), (1, 2, 6, 5), (5, 6, 10, 9), (3, 0, 4, 7), (7, 4, 8, 11)]
        o = mesh('barrier', v, f, con, 0.03, (bx, by, 0)); o.rotation_euler[2] = r
    wood = mat('crate', (0.23, 0.14, 0.07), 0.8, 0, 0.4, 5, 0.3)
    for (bx, by, bz, s, r) in [(21.6, 4.4, .5, 1.0, .1), (22.8, 4.5, .5, 1.0, -.15), (22.1, 4.5, 1.4, .8, .4), (36, 4.2, .5, 1.0, .3), (17.5, -4.6, .5, 1.0, .2)]:
        box('crate', bx, by, bz, s, s, s, wood, 0.015, r)
        for e in (-1, 1): box('crate', bx, by, bz + e * s * .42, s * 1.03, s * 1.03, s * .1, wood, 0.01, r)
    # the target: a steel plate shaped like head and shoulders, on a stand
    prof = [(-.23, .55), (.23, .55), (.23, 1.42), (.13, 1.5), (.1, 1.52), (.11, 1.72), (.06, 1.8), (-.06, 1.8), (-.11, 1.72), (-.1, 1.52), (-.13, 1.5), (-.23, 1.42)]
    k = len(prof); v = [(xx, a, b) for xx in (-.012, .012) for a, b in prof]
    f = [tuple(range(k - 1, -1, -1)), tuple(range(k, 2 * k))] + [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)]
    mesh('target', v, f, mat('plate', (0.62, 0.6, 0.55), 0.5, 0.2, 0.35, 7, 0.1), 0.004, (HIT.x + .015, 0, 0))
    box('stand', HIT.x + .06, 0, .3, .05, .05, .62, dark, .004); box('stand', HIT.x + .06, 0, .03, .7, .6, .05, dark, .01)
    # the rifle
    gun, poly = mat('gunmetal', (0.05, 0.052, 0.056), 0.34, 0.85, 0.25, 14, 0.04), mat('polymer', (0.045, 0.046, 0.042), 0.62, 0, 0.2, 30, 0.15)
    z = MUZZLE.z
    tube('barrel', -.30, -.035, 0, z, .011, gun); tube('brake', -.062, -.002, 0, z, .0165, gun, bevel=.002)
    for i in range(3): box('slot', -.05 + i * .016, 0, z + .012, .006, .05, .012, dark)
    box('guard', -.40, 0, z - .004, .27, .050, .056, poly, .009)
    for i in range(9): box('rail', -.52 + i * .028, 0, z + .031, .016, .022, .010, gun, .001)
    for i in range(5): box('vent', -.50 + i * .045, 0, z - .002, .026, .053, .012, dark, .002)
    box('receiver', -.64, 0, z - .012, .23, .044, .078, gun, .007); box('bolt', -.62, .024, z + .006, .10, .004, .024, steel, .001)
    m1 = box('mag', -.60, 0, z - .125, .058, .026, .165, poly, .005); m1.rotation_euler[1] = -.18
    g1 = box('grip', -.725, 0, z - .095, .040, .030, .105, poly, .008); g1.rotation_euler[1] = .32
    box('stock', -.86, 0, z - .018, .22, .036, .060, poly, .009); box('butt', -.965, 0, z - .035, .024, .040, .125, poly, .006)
    box('sight', -.62, 0, z + .058, .055, .030, .034, gun, .005); box('front', -.31, 0, z + .042, .010, .014, .030, gun, .002)
    # a stand to hold it: this is a test yard, nobody is there
    box('rest', -.42, 0, z - .06, .06, .09, .03, dark, .006); box('post', -.42, 0, (z - .07) / 2, .045, .045, z - .07, dark, .006); box('foot', -.42, 0, .02, .5, .5, .035, dark, .01)
    # lamps on poles
    lamps = []
    for (lx, ly, col, pw) in [(-4.6, 4.6, (1, .62, .3), 620), (11, 5.2, (1, .6, .28), 650), (25, 5.2, (1, .6, .28), 650), (38.5, 5.0, (1, .66, .36), 700), (49, -4, (.5, .7, 1), 600), (-8.5, -4.5, (.5, .7, 1), 380)]:
        s = 1 if ly > 0 else -1
        tube('pole', 0, 0.01, 0, 0, .05, dark); box('pole', lx, ly + s * .2, 2.7, .09, .09, 5.4, dark); box('arm', lx, ly - s * .25, 5.35, .07, 1.0, .07, dark)
        box('head', lx, ly - s * .7, 5.3, .34, .5, .09, mat('lamp', (.8, .8, .8), .5, emit=col, power=14), .01)
        d = bpy.data.lights.new('lamp', 'SPOT'); d.energy = pw; d.color = col; d.spot_size = 2.3; d.spot_blend = .8; d.shadow_soft_size = .16
        o = bpy.data.objects.new('lamp', d); o.location = (lx, ly - s * .7, 5.2); S.collection.objects.link(o); lamps.append(o)
    d = bpy.data.lights.new('key', 'AREA'); d.energy = 45; d.size = 1.2; d.color = (.62, .78, 1)
    o = bpy.data.objects.new('key', d); o.location = (-.6, 1.6, 2.7); o.rotation_euler = (Vector((-.4, 0, 1.45)) - o.location).to_track_quat('-Z', 'Y').to_euler(); S.collection.objects.link(o); lamps.append(o)
    d = bpy.data.lights.new('fill', 'AREA'); d.energy = 40; d.size = 1.5; d.color = (1, .72, .5)
    o = bpy.data.objects.new('fill', d); o.location = (.9, -2.2, 2.6); o.rotation_euler = (Vector((-.2, 0, 1.45)) - o.location).to_track_quat('-Z', 'Y').to_euler(); S.collection.objects.link(o); lamps.append(o)
    w = bpy.data.worlds.new('dusk'); S.world = w; w.use_nodes = True
    n, l = w.node_tree.nodes, w.node_tree.links
    g, r, c = n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeValToRGB'), n.new('ShaderNodeTexCoord')
    l.new(c.outputs['Generated'], g.inputs[0]); l.new(g.outputs['Z'], r.inputs[0]); l.new(r.outputs[0], n['Background'].inputs[0])
    e = r.color_ramp.elements; e[0].position = 0.0; e[0].color = (.16, .11, .12, 1); e[1].position = .55; e[1].color = (.012, .022, .05, 1)
    m = r.color_ramp.elements.new(.12); m.color = (.055, .06, .105, 1)
    n['Background'].inputs[1].default_value = .8
    return lamps


def camera(name):
    where, at, fov = CAMS[name]
    d = bpy.data.cameras.new(name); d.angle = math.radians(fov); d.clip_start = .02; d.clip_end = 300
    o = bpy.data.objects.new(name, d); o.location = where; o.rotation_euler = (Vector(at) - Vector(where)).to_track_quat('-Z', 'Y').to_euler(); S.collection.objects.link(o)
    return o


def glow(name, color, strength, fade=None):
    """Light only: a mesh that shines, with 't' (0 tail, 1 head) making the tail die away."""
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
    out, em = n.new('ShaderNodeOutputMaterial'), n.new('ShaderNodeEmission'); em.inputs[0].default_value = (*color, 1); em.inputs[1].default_value = strength
    if fade:
        at, pw, mx, tr = n.new('ShaderNodeAttribute'), n.new('ShaderNodeMath'), n.new('ShaderNodeMixShader'), n.new('ShaderNodeBsdfTransparent')
        at.attribute_name = 't'; pw.operation = 'POWER'; pw.inputs[1].default_value = fade
        l.new(at.outputs['Fac'], pw.inputs[0]); l.new(pw.outputs[0], mx.inputs[0]); l.new(tr.outputs[0], mx.inputs[1]); l.new(em.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], out.inputs[0])
    else: l.new(em.outputs[0], out.inputs[0])
    return m


def streak(name, a, b, r, m):
    """A tapered tube from a (tail) to b (head)."""
    a, b = Vector(a), Vector(b); d = (b - a).normalized(); u = d.orthogonal().normalized(); w = d.cross(u); n, rings = 10, 24
    v, f, t = [], [], []
    for i in range(rings + 1):
        k = i / rings; rr = r * (min(1, k * 1.6) ** .7) * math.sqrt(max(0, 1 - max(0, (k - .97) / .03) ** 2)) + r * .02
        for j in range(n): q = 2 * math.pi * j / n; v.append(a.lerp(b, k) + (u * math.cos(q) + w * math.sin(q)) * rr); t.append(k)
    for i in range(rings):
        for j in range(n): f.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))
    o = mesh(name, [tuple(x) for x in v], f, m); at = o.data.attributes.new('t', 'FLOAT', 'POINT'); at.data.foreach_set('value', t)
    return o


def srgb(h): return tuple(((int(h[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (1, 3, 5))


def shot(v, age, cam, layer):
    """One layer of what the shot adds at `age` seconds after the trigger (for sparks: after it lands). v: the version's values."""
    made = []
    if age < 0: return made
    total = (HIT - MUZZLE).length; d = (HIT - MUZZLE).normalized()
    head = v['lead'] + v['speed'] * age; tail = max(0, head - v['length'])
    col = srgb(v['color'])
    if layer == 'trail' and tail < total and min(head, total) - tail > .01:
        made.append(streak('trail', MUZZLE + d * tail, MUZZLE + d * min(head, total), v['width'] / 200, glow('trail', [c * .75 + .25 * max(col) for c in col], 13 * v['bright'], v['fade'])))
    if layer == 'smoke' and age < v['smoke_life'] + total / v['speed']:
        end = min(head, total); far = Vector(CAMS[cam][0]); steps = 90; vv, ff, tt = [], [], []
        for i in range(steps + 1):
            s = end * i / steps; p = MUZZLE + d * s; since = max(0, age - max(0, (s - v['lead']) / v['speed']))      # how long ago the bullet was here
            left = max(0, 1 - since / v['smoke_life']); wid = .018 + .10 * (since / .35) ** .6
            p = p + Vector((0, .05 * math.sin(s * 1.3) + .03 * math.sin(s * 4.1), .10 * since + .035 * math.sin(s * .9 + 1))) * min(1, since * 5)
            side = d.cross(far - p).normalized() * wid
            for k in (-1, 0, 1): vv.append(tuple(p + side * k)); tt.append(left ** 1.4 * (1 if k == 0 else 0))
        for i in range(steps):
            for k in (0, 1): ff.append((i * 3 + k, i * 3 + k + 1, i * 3 + k + 4, i * 3 + k + 3))
        m = glow('smoke', (.55, .6, .7), .42 * v['smoke'], 1.3); n, l = m.node_tree.nodes, m.node_tree.links
        co, tx, mp, mu = n.new('ShaderNodeNewGeometry'), n.new('ShaderNodeTexNoise'), n.new('ShaderNodeMapRange'), n.new('ShaderNodeMath')
        tx.inputs['Scale'].default_value = 5; tx.inputs['Detail'].default_value = 5; mp.inputs['From Min'].default_value = .35; mp.inputs['From Max'].default_value = .68; mu.operation = 'MULTIPLY'
        l.new(co.outputs['Position'], tx.inputs['Vector']); l.new(tx.outputs['Fac'], mp.inputs['Value']); l.new(mp.outputs[0], mu.inputs[0])
        mix = [x for x in n if x.type == 'MIX_SHADER'][0]; src = mix.inputs[0].links[0].from_socket; l.new(src, mu.inputs[1]); l.new(mu.outputs[0], mix.inputs[0])
        o = mesh('smoke', vv, ff, m, smooth=True); at = o.data.attributes.new('t', 'FLOAT', 'POINT'); at.data.foreach_set('value', tt); o.visible_diffuse = o.visible_glossy = False; made.append(o)
    r = random.Random(11)
    if layer == 'flash' and age < 2.5 / FPS:                                                                                         # the flash, the same in every version
        k = 1 - age * FPS / 3; m = glow('flash', (1, .55, .2), 9 * k)
        for i in range(9):
            q = i * 2.4; o = Vector((r.uniform(.10, .30), math.cos(q) * r.uniform(.03, .11), math.sin(q) * r.uniform(.03, .11))) * (.5 + .5 * k)
            made.append(streak('flash', MUZZLE + o, MUZZLE + o * .08, .016 * k + .004, m))
    hit = age
    if layer == 'sparks' and hit < .16:                                                                                          # sparks where it lands, the same too
        k = 1 - hit / .16; m = glow('spark', (1, .6, .25), 24 * k)
        for i in range(26):
            s = Vector((-r.uniform(1.5, 9), r.gauss(0, 3.2), r.gauss(1.4, 2.8))); p = HIT + s * hit + Vector((-.02, 0, -4.9 * hit * hit)); q = HIT + s * max(0, hit - .018) + Vector((-.02, 0, 0))
            if (p - q).length > .004: made.append(streak('spark', q, p, .006, m))
        if hit < 1.5 / FPS: made.append(streak('spark', HIT + Vector((-.10, 0, 0)), HIT, .09, m))
    return made


def render(path, samples):
    S.cycles.samples = samples; S.render.filepath = path; bpy.ops.render.render(write_still=True)


lamps = yard(); cams = {k: camera(k) for k in CAMS}
os.makedirs(os.path.join(OUT, 'exr'), exist_ok=True)
if WHAT == 'plates':
    for name, c in cams.items(): S.camera = c; render(os.path.join(OUT, 'exr', f'{name}_plate.exr'), 24 if PREVIEW else 220)
else:                                                                                                            # only what the shot adds: light adds up, so it goes over the empty yard
    for o in lamps: o.hide_render = True
    S.world.node_tree.nodes['Background'].inputs[1].default_value = 0
    for m in bpy.data.materials:
        if m.name.startswith('lamp') and m.node_tree: m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 0
    S.cycles.max_bounces = 2; S.cycles.denoising_quality = 'FAST'; S.cycles.denoising_input_passes = 'RGB'
    layer, _, which = WHAT.partition(':')                                                                        # flash and sparks are the same in every version
    v = VERSIONS[which or 'today']; S.cycles.samples = 4 if layer == 'smoke' else 10
    for n in range(1, FRAMES) if layer == 'sparks' else range(FRAMES - SHOT):
        for name, c in cams.items():
            path = os.path.join(OUT, 'exr', f'{name}_{layer}{which}_{n:02d}.exr')
            if os.path.exists(path): continue
            made = shot(v, n / FPS, name, layer)
            if made:
                S.camera = c; render(path, S.cycles.samples)
                for o in made: me = o.data; bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
