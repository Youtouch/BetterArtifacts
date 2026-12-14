"""Renders the stills for examples/cutscene-timing with Blender: the level of Kenney's Starter Kit 3D Platformer
(scenes/main.tscn), rebuilt from the kit's own models (CC0) at the positions the level file gives.
Run: blender -b --python render-shots.py -- <kit folder> <out folder>   (xvfb-run -a on a machine without a screen)"""
import bpy, math, sys, os, re
from mathutils import Vector, Matrix, Euler

argv = sys.argv[sys.argv.index('--') + 1:]
KIT, OUT = argv[0], argv[1]
SCENES = {'platform.tscn': ['platform'], 'platform_medium.tscn': ['platform-medium'],
          'platform_falling.tscn': ['platform-falling'], 'coin.tscn': ['coin'], 'brick.tscn': ['brick'],
          'cloud.tscn': ['cloud'], 'flag.glb': ['flag'], 'player.tscn': ['character'],
          'platform_grass_large_round.tscn': ['platform-grass-large-round']}

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
G2B = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # Godot y-up to Blender z-up

def load(name, m=None, offset=(0, 0, 0)):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(KIT, 'models', name + '.glb'))
    top = [o for o in bpy.data.objects if o not in before and o.parent is None][0]
    if m is not None:
        top.matrix_world = G2B @ m @ Matrix.Translation(offset) @ G2B.inverted() @ top.matrix_world
    return top

# Read the level: every instance of a known scene, with its Transform3D (basis rows, then origin).
text = open(os.path.join(KIT, 'scenes', 'main.tscn')).read()
res = {m.group(2): os.path.basename(m.group(1)) for m in re.finditer(r'path="res://([^"]+)" id="([^"]+)"', text)}
objs = {}
for m in re.finditer(r'^\[node name="([^"]+)"[^\n]*instance=ExtResource\("([^"]+)"\)\]\n(?:transform = Transform3D\(([^)]*)\))?', text, re.M):
    name, rid, tf = m.group(1), m.group(2), m.group(3)
    f = res.get(rid)
    if f not in SCENES: continue
    v = [float(x) for x in tf.split(',')] if tf else [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]
    mg = Matrix(((v[0], v[1], v[2], v[9]), (v[3], v[4], v[5], v[10]), (v[6], v[7], v[8], v[11]), (0, 0, 0, 1)))
    for model in SCENES[f]:
        off = (0, 0.25, 0) if model == 'coin' else (0, 0, 0)
        o = load(model, mg, off); objs[name] = o
        if model == 'platform-grass-large-round':
            for g, p in (('grass-small', (-1.2632, 0.490424, 1.54658)), ('grass', (1.38911, 0.443581, 1.45133))):
                load(g, mg @ Matrix.Translation(p))
hero = objs["Player"]

sun_data = bpy.data.lights.new('sun', 'SUN'); sun_data.energy = 3.2; sun_data.angle = math.radians(3)
sun = bpy.data.objects.new('sun', sun_data); scene.collection.objects.link(sun)
sun.rotation_euler = Euler((math.radians(40), math.radians(-20), math.radians(-35)))
world = bpy.data.worlds.new('sky'); scene.world = world; world.use_nodes = True
sky = world.node_tree.nodes.new('ShaderNodeTexEnvironment')
sky.image = bpy.data.images.load(os.path.join(KIT, 'sprites', 'skybox.png'))
world.node_tree.links.new(sky.outputs['Color'], world.node_tree.nodes['Background'].inputs['Color'])
scene.render.engine = 'BLENDER_EEVEE'
scene.eevee.taa_render_samples = 24; scene.eevee.use_gtao = True; scene.eevee.gtao_distance = 0.45
scene.eevee.use_soft_shadows = True; scene.eevee.shadow_cube_size = '1024'; scene.eevee.shadow_cascade_size = '4096'
scene.eevee.use_bloom = True; scene.eevee.bloom_intensity = 0.02
scene.view_settings.view_transform = 'Standard'; scene.view_settings.look = 'Medium High Contrast'
scene.render.resolution_x, scene.render.resolution_y = 960, 540
cam_data = bpy.data.cameras.new('camera'); cam_data.sensor_fit = 'VERTICAL'
cam = bpy.data.objects.new('camera', cam_data); scene.collection.objects.link(cam); scene.camera = cam

def g(x, y, z): return Vector((x, -z, y))  # a Godot position in Blender

def shot(name, eye, look, fov=40, face=None):
    if face is not None:
        hero.rotation_mode = 'XYZ'; hero.rotation_euler = (0, 0, face)
    cam_data.angle = math.radians(fov)
    cam.location = eye; cam.rotation_euler = (look - eye).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(OUT, name + '.png')
    bpy.ops.render.render(write_still=True)

hp = hero.location.copy()
# the game's own follow camera: 40 degrees, 10 m back, turned 45 degrees and 25 degrees down
yaw, pitch = math.radians(45), math.radians(25)
back = Vector((math.sin(yaw) * math.cos(pitch), -math.cos(yaw) * math.cos(pitch), math.sin(pitch)))
shot('wide', g(6, 14, 16), g(-10, 0.5, -1), 38)
shot('path', g(-2.2, 3.4, 3.6), g(-7, 1.4, -1.4), 40)
shot('hero', hp + Vector((2.5, -1.0, 0.85)), hp + Vector((0, 0, 0.5)), 30, face=math.radians(68))
shot('reveal', g(-3.2, 4.4, -2.2), g(0, 4.1, -6), 34)
shot('falling', g(-7.6, 2.8, 7.8), g(-10.6, 0.2, 4), 40)
shot('title', g(10, 18, 20), g(-10, 0, -1), 44)
shot('handoff', hp + Vector((0, 0, 0.5)) + Vector((-back.x, back.y, back.z)) * 10, hp + Vector((0, 0, 0.5)), 40, face=math.radians(-45))
