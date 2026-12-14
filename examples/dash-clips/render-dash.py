"""Renders one take of the dash for examples/dash-clips with Blender, from the models, animations and sky of
Kenney's Starter Kit 3D Platformer (https://github.com/KenneyNL/Starter-Kit-3D-Platformer; models, sprites and
sounds CC0, code MIT; none of its code is used here). The kit's camera lens and angle, its idle and walk clips,
its dust puff and its squash-and-settle are used as they are; the dash itself is what each option changes.

Run through make-clips.sh, or:
  blender -b --python render-dash.py -- <kit folder> <frames folder> <distance m> <duration s> <linear|out|back>
On a machine without a screen, put xvfb-run -a in front. Writes 60 PNG frames (2 s at 30 fps), press at 0.5 s."""
import bpy, math, sys, os
from mathutils import Vector, Euler

argv = sys.argv[sys.argv.index('--') + 1:]
KIT, OUT, DIST, DUR, EASE = argv[0], argv[1], float(argv[2]), float(argv[3]), argv[4]
FRAMES, FPS, PRESS, START_X = 60, 30, 0.5, -2.6
FACE = math.pi / 2  # the model faces -y; turned to face +x, the way the dash runs

def ease(u):
    u = min(max(u, 0.0), 1.0)
    if EASE == 'linear': return u
    if EASE == 'out': return 1 - (1 - u) ** 3
    if EASE == 'back': return 1 + 2.70158 * (u - 1) ** 3 + 1.70158 * (u - 1) ** 2
    raise SystemExit(f'unknown easing {EASE}')

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def load(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(KIT, 'models', name + '.glb'))
    new = [o for o in bpy.data.objects if o not in before]
    top = [o for o in new if o.parent is None][0]
    top.rotation_mode = 'XYZ'
    return top, new

# The level: two large platforms end to end, grass, a flag at the start and a coin every metre as a ruler.
for x in (-2.5, 2.5):
    p, _ = load('platform-large'); p.location = (x, 0, -0.55)
for x, y in ((-4.2, 1.6), (3.6, 1.9), (0.4, 2.1), (-1.2, -1.9)):
    g, _ = load('grass'); g.location = (x, y, 0); g.rotation_euler = (0, 0, x)
flag, _ = load('flag'); flag.location = (START_X - 0.9, 0.9, 0)
coins = []
for i in range(1, 6):
    c, _ = load('coin'); c.location = (START_X + i, 1.1, 0.5); coins.append(c)
for loc, s in (((-1.5, 9, 3.5), 1.6), ((4.5, 8, 2.2), 1.0)):
    c, _ = load('cloud'); c.location = loc; c.scale = (s, s, s)

hero, parts = load('character')
hero.location = (START_X, 0, 0); hero.rotation_euler = (0, 0, FACE)
limbs = {o.name: o for o in parts}
clips = {a.name: a for a in bpy.data.actions}
dust_src, _ = load('dust'); dust_src.hide_render = True; dust_src.location = (0, 0, -50)
for o in limbs.values():
    o.animation_data_clear(); o.rotation_mode = 'QUATERNION'

def pose(anim, t, frame):
    """Pose the character with its own clip (idle or walk) at time t, as the game's AnimationPlayer does."""
    for name, o in limbs.items():
        a = clips.get(f'{anim}_{name}')
        if a:
            length = (a.frame_range[1] - a.frame_range[0]) / 24.0  # glTF clips come in at 24 fps
            local = a.frame_range[0] + ((t % length) * 24.0 if length > 0 else 0)
            for fc in a.fcurves:
                getattr(o, fc.data_path)[fc.array_index] = fc.evaluate(local)
        for dp in ('location', 'rotation_quaternion', 'scale'):
            o.keyframe_insert(dp, frame=frame)

scale = Vector((1, 1, 1)); dusts = []
for frame in range(FRAMES):
    t = frame / FPS
    dashing = PRESS <= t < PRESS + DUR
    x = START_X + DIST * ease((t - PRESS) / DUR) if t >= PRESS else START_X
    # stretched on the press frame, then eased back each frame: the game's own squash after a jump (lerp, 10/s)
    if abs(t - PRESS) < 1e-6: scale = Vector((1.5, 0.6, 0.75))
    scale = scale.lerp(Vector((1, 1, 1)), min(1, 10 / FPS))
    hero.location = (x, 0, 0); hero.keyframe_insert('location', frame=frame)
    hero.scale = (scale.y, scale.x, scale.z); hero.keyframe_insert('scale', frame=frame)
    hero.rotation_euler = (0.3 if dashing else 0.0, 0, FACE); hero.keyframe_insert('rotation_euler', frame=frame)
    pose('walk' if dashing else 'idle', (t - PRESS) * 3 if dashing else t, frame)
    if dashing:
        d = dust_src.copy(); scene.collection.objects.link(d); d.hide_render = False; dusts.append((d, frame, x))
    for i, c in enumerate(coins):
        c.rotation_euler = (0, 0, t * 2 + i); c.keyframe_insert('rotation_euler', frame=frame)

# Dust: one puff per frame of the dash, growing for the first quarter of its life, then shrinking away.
LIFE = 0.45
for d, f0, x0 in dusts:
    for frame in range(FRAMES):
        age = (frame - f0) / FPS
        k = 0.0 if age < 0 or age > LIFE else (age / (LIFE * 0.25) if age < LIFE * 0.25 else 1 - (age - LIFE * 0.25) / (LIFE * 0.75))
        s = 0.9 * max(k, 0)
        d.location = (x0 - 0.25, 0, 0.12 + age * 0.3); d.scale = (s, s, s)
        d.keyframe_insert('location', frame=frame); d.keyframe_insert('scale', frame=frame)

for o in scene.objects:  # one pose per frame, nothing in between
    if o.animation_data and o.animation_data.action:
        for fc in o.animation_data.action.fcurves:
            for k in fc.keyframe_points: k.interpolation = 'CONSTANT'

# The game's camera: a 40 degree lens looking 25 degrees down, turned so the dash runs across the picture.
cam_data = bpy.data.cameras.new('camera'); cam_data.sensor_fit = 'VERTICAL'; cam_data.angle = math.radians(40)
cam = bpy.data.objects.new('camera', cam_data); scene.collection.objects.link(cam); scene.camera = cam
target, pitch, dist, yaw = Vector((-0.6, 0.4, 0.3)), math.radians(25), 6.9, math.radians(28)
cam.location = target + Vector((math.sin(yaw) * math.cos(pitch), -math.cos(yaw) * math.cos(pitch), math.sin(pitch))) * dist
cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()

sun_data = bpy.data.lights.new('sun', 'SUN'); sun_data.energy = 3.2; sun_data.angle = math.radians(3)
sun = bpy.data.objects.new('sun', sun_data); scene.collection.objects.link(sun)
sun.rotation_euler = Euler((math.radians(40), math.radians(-20), math.radians(-35)))
world = bpy.data.worlds.new('sky'); scene.world = world; world.use_nodes = True
sky = world.node_tree.nodes.new('ShaderNodeTexEnvironment')
sky.image = bpy.data.images.load(os.path.join(KIT, 'sprites', 'skybox.png'))
world.node_tree.links.new(sky.outputs['Color'], world.node_tree.nodes['Background'].inputs['Color'])

scene.render.engine = 'BLENDER_EEVEE'
scene.eevee.taa_render_samples = 16; scene.eevee.use_gtao = True; scene.eevee.gtao_distance = 0.45
scene.eevee.use_soft_shadows = True; scene.eevee.shadow_cube_size = '1024'; scene.eevee.shadow_cascade_size = '2048'
scene.view_settings.view_transform = 'Standard'; scene.view_settings.look = 'Medium High Contrast'
scene.render.resolution_x, scene.render.resolution_y = 640, 360
scene.render.fps = FPS; scene.frame_start, scene.frame_end = 0, FRAMES - 1
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = os.path.join(OUT, 'f_')
bpy.ops.render.render(animation=True)
