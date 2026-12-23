#!/usr/bin/env python3
"""Draws the four health potion icons in icons/: two flasks rendered in 3D, then given an outline, or an outline and a light rim.
They are this project's own. In a real project these come from the game's own art.
Needs numpy, Pillow and Blender's Python module (pip install bpy). Run: python3 make-icons.py"""
import math, os, random, tempfile
import bpy
import numpy as np
from mathutils import Vector
from PIL import Image, ImageFilter
pi, TMP, O = math.pi, tempfile.mkdtemp(), os.path.join(os.path.dirname(os.path.abspath(__file__)), 'icons', '')

def reset(look='AgX - Medium High Contrast',exp=0,view='AgX',spp=48,w=512,h=512,transparent=True):
    bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene
    s.render.engine='CYCLES'; s.cycles.device='CPU'; s.cycles.samples=spp; s.cycles.use_denoising=True; s.render.film_transparent=transparent; s.cycles.film_transparent_glass=True; s.cycles.film_transparent_roughness=.1
    s.cycles.max_bounces=10; s.cycles.transmission_bounces=8; s.cycles.transparent_max_bounces=8; s.cycles.sample_clamp_indirect=6
    s.render.resolution_x=w; s.render.resolution_y=h; s.view_settings.view_transform=view; s.view_settings.look=look if view=='AgX' else 'None'; s.view_settings.exposure=exp
    s.render.image_settings.file_format='PNG'; s.render.image_settings.color_mode='RGBA'; return s
def mat(n,col,metal=0,rough=.5,emit=0,col2=None,bump=0,scale=(1,1,1),ns=6,trans=0,ior=1.45,coat=0,estr=None,alpha=1):
    m=bpy.data.materials.new(n); m.use_nodes=True; t=m.node_tree; b=t.nodes['Principled BSDF']; I=b.inputs
    I['Base Color'].default_value=(*col,1); I['Metallic'].default_value=metal; I['Roughness'].default_value=rough; I['Transmission Weight'].default_value=trans; I['IOR'].default_value=ior; I['Coat Weight'].default_value=coat; I['Alpha'].default_value=alpha
    if emit: I['Emission Color'].default_value=(*(estr or col),1); I['Emission Strength'].default_value=emit
    if col2 or bump:
        tc=t.nodes.new('ShaderNodeTexCoord'); mp=t.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=scale; no=t.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value=ns; no.inputs['Detail'].default_value=8; no.inputs['Roughness'].default_value=.62
        t.links.new(tc.outputs['Object'],mp.inputs[0]); t.links.new(mp.outputs[0],no.inputs['Vector'])
        if col2:
            r=t.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position=.33; r.color_ramp.elements[1].position=.68; r.color_ramp.elements[0].color=(*col,1); r.color_ramp.elements[1].color=(*col2,1)
            t.links.new(no.outputs['Fac'],r.inputs[0]); t.links.new(r.outputs[0],I['Base Color'])
        if bump:
            bu=t.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value=bump; bu.inputs['Distance'].default_value=.03; t.links.new(no.outputs['Fac'],bu.inputs['Height']); t.links.new(bu.outputs[0],I['Normal'])
        mr=t.nodes.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value=min(1,rough+.14); mr.inputs['To Max'].default_value=max(.04,rough-.1); t.links.new(no.outputs['Fac'],mr.inputs[0]); t.links.new(mr.outputs[0],I['Roughness'])
    return m
def fin(o,m,bev=.02,seg=3,smooth=True,sub=0):
    if m: o.data.materials.append(m)
    if bev: b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=seg; b.limit_method='ANGLE'; b.angle_limit=.5
    if sub: q=o.modifiers.new('s','SUBSURF'); q.levels=q.render_levels=sub
    for p in o.data.polygons: p.use_smooth=smooth
    if smooth and bev: o.modifiers.new('w','WEIGHTED_NORMAL')
    return o
def cyl(l,r,d,m,rot=(0,0,0),v=48,bev=.012,r2=None):
    if r2 is None: bpy.ops.mesh.primitive_cylinder_add(vertices=v,radius=r,depth=d,location=l,rotation=rot)
    else: bpy.ops.mesh.primitive_cone_add(vertices=v,radius1=r,radius2=r2,depth=d,location=l,rotation=rot)
    return fin(bpy.context.object,m,bev)
def ball(l,r,m,s=(1,1,1),rot=(0,0,0)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r,location=l,rotation=rot,segments=48,ring_count=28); o=bpy.context.object; o.scale=s; return fin(o,m,0)
def tor(l,R,r,m,rot=(0,0,0),s=(1,1,1)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R,minor_radius=r,major_segments=64,minor_segments=20,location=l,rotation=rot); o=bpy.context.object; o.scale=s; return fin(o,m,0)
def lathe(prof,m,l=(0,0,0),rot=(0,0,0),n=72,sub=1,a=2*pi):
    vs=[];fs=[];k=len(prof)
    for i in range(n):
        q=a*i/n
        for r,z in prof: vs.append((r*math.cos(q),r*math.sin(q),z))
    for i in range(n):
        j=(i+1)%n
        for q in range(k-1): fs.append((i*k+q,j*k+q,j*k+q+1,i*k+q+1))
    me=bpy.data.meshes.new('l'); me.from_pydata(vs,[],fs); me.update(); o=bpy.data.objects.new('l',me); bpy.context.scene.collection.objects.link(o); o.location=l; o.rotation_euler=rot
    bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=.0002); bpy.ops.mesh.normals_make_consistent(); bpy.ops.object.mode_set(mode='OBJECT'); bpy.ops.object.select_all(action='DESELECT')
    return fin(o,m,0,sub=sub)
def slab(pts,d,m,l=(0,0,0),rot=(0,0,0),bev=.02,seg=3,pinch=None):
    """an outline in x,z pulled out along y"""
    n=len(pts); vs=[(x,-d/2,z) for x,z in pts]+[(x,d/2,z) for x,z in pts]; fs=[tuple(range(n)),tuple(range(2*n-1,n-1,-1))]+[(i,i+n,(i+1)%n+n,(i+1)%n) for i in range(n)]
    me=bpy.data.meshes.new('s'); me.from_pydata(vs,[],fs); me.update(); o=bpy.data.objects.new('s',me); bpy.context.scene.collection.objects.link(o); o.location=l; o.rotation_euler=rot
    bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(); bpy.ops.object.mode_set(mode='OBJECT'); bpy.ops.object.select_all(action='DESELECT')
    return fin(o,m,bev,seg)
def area(l,to,e,c,size,sy=None):
    a=bpy.data.lights.new('a','AREA'); a.energy=e; a.color=c; a.size=size
    if sy: a.shape='RECTANGLE'; a.size_y=sy
    o=bpy.data.objects.new('a',a); o.location=l; o.rotation_euler=(Vector(to)-Vector(l)).to_track_quat('-Z','Y').to_euler(); bpy.context.scene.collection.objects.link(o); return o
def softbox(k=1): # a studio: dark, with big soft lights to mirror in metal and glass
    w=bpy.data.worlds.new('w'); bpy.context.scene.world=w; w.use_nodes=True; t=w.node_tree; b=t.nodes['Background']; tc=t.nodes.new('ShaderNodeTexCoord'); g=t.nodes.new('ShaderNodeSeparateXYZ'); r=t.nodes.new('ShaderNodeValToRGB'); mr=t.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value=-1
    t.links.new(tc.outputs['Generated'],g.inputs[0]); t.links.new(g.outputs['Z'],mr.inputs[0]); t.links.new(mr.outputs[0],r.inputs[0]); t.links.new(r.outputs[0],b.inputs[0])
    e=r.color_ramp.elements; e[0].position=.2; e[0].color=(.05,.035,.04,1); e[1].position=1; e[1].color=(.75,.82,1,1); x=e.new(.48); x.color=(.09,.08,.11,1); x=e.new(.56); x.color=(.42,.40,.46,1); b.inputs[1].default_value=k
def cam(pos,to,lens=50,ortho=None):
    c=bpy.data.cameras.new('c'); o=bpy.data.objects.new('c',c); s=bpy.context.scene; s.collection.objects.link(o); s.camera=o; o.location=pos; o.rotation_euler=(Vector(to)-Vector(pos)).to_track_quat('-Z','Y').to_euler(); c.lens=lens
    if ortho: c.type='ORTHO'; c.ortho_scale=ortho
    return o
def render(p): bpy.context.scene.render.filepath=p; bpy.ops.render.render(write_still=True)

def potion(which,out,spp=64,size=900):
    reset(spp=spp,w=size,h=size,view='Khronos PBR Neutral')
    glass=mat('glass',(.80,.90,1),0,.02,trans=1,ior=1.3)
    cork=mat('cork',(.36,.19,.08),0,.75,col2=(.66,.42,.20),bump=.6,ns=9)
    gold=mat('gold',(.72,.40,.10),1,.25,col2=(1,.74,.32),bump=.05,ns=7)
    rope=mat('rope',(.40,.26,.12),0,.8,col2=(.66,.48,.26),bump=.5,ns=22)
    red=mat('red',(.80,.004,.02),0,.12,trans=.25,ior=1.36,emit=.16,estr=(1,.01,.03)); hot=mat('hot',(1,.45,.35),0,.3,emit=.55,estr=(1,.42,.30)); bub=mat('bub',(1,.35,.32),0,.1,emit=.5,estr=(1,.35,.3))
    random.seed(3)
    if which=='thin':   # today: a tall flask with a long neck and fine bubbles
        lathe([(0,-1),(.35,-1),(.60,-.90),(.76,-.62),(.78,-.32),(.64,-.0),(.40,.22),(.24,.40),(.21,.60),(.21,.98),(.27,1.03),(.27,1.10),(.19,1.10),(.16,1.0),(.155,.62),(.19,.38),(.36,.16),(.58,-.04),(.71,-.33),(.69,-.6),(.55,-.83),(.33,-.93),(0,-.93)],glass)
        lathe([(0,-.92),(.32,-.92),(.54,-.82),(.68,-.6),(.70,-.33),(.665,-.2),(0,-.2)],red,sub=1)
        cyl((0,0,1.14),.18,.34,cork,bev=.03,r2=.215); tor((0,0,.44),.245,.035,rope); tor((0,0,.50),.235,.032,rope)
        for i in range(38):
            a=random.uniform(-1.3,1.3); r=random.uniform(.2,.62); ball((math.sin(a)*r,-abs(math.cos(a))*(.70-r*.12)*1.0,random.uniform(-.8,-.24)),random.uniform(.022,.06),bub)
        T=(0,0,.12); O=2.75; tilt=.16
    else:               # a round, heavy bottle that fills the square, a heart of light inside
        lathe([(0,-1.0),(.45,-1.0),(.80,-.86),(1.02,-.5),(1.06,-.15),(.95,.22),(.70,.48),(.46,.60),(.40,.72),(.40,.84),(.50,.88),(.50,1.0),(.36,1.0),(.30,.92),(.30,.68),(.38,.55),(.62,.41),(.86,.18),(.95,-.15),(.92,-.47),(.73,-.77),(.42,-.90),(0,-.90)],glass)
        lathe([(0,-.89),(.41,-.89),(.72,-.76),(.91,-.47),(.94,-.15),(.90,.06),(.55,.10),(0,.08)],red)
        H=[]
        for i in range(56): t=2*pi*i/56; H.append((.026*16*math.sin(t)**3,.026*(13*math.cos(t)-5*math.cos(2*t)-2*math.cos(3*t)-math.cos(4*t))))
        slab(H,.22,hot,l=(0,-.96,-.36),bev=.10,seg=6)
        cyl((0,0,1.08),.31,.40,cork,bev=.05,r2=.37); tor((0,0,.66),.42,.075,gold); tor((0,0,.80),.44,.045,gold)
        T=(0,0,.10); O=2.55; tilt=.16
    for o in [o for o in bpy.context.scene.objects]: o.select_set(True)
    e=bpy.data.objects.new('e',None); bpy.context.scene.collection.objects.link(e)
    for o in list(bpy.context.scene.objects):
        if o.parent is None and o is not e: o.parent=e
    e.rotation_euler=(0,tilt,0)
    softbox(.42); area((-3.2,-3.4,3.6),(0,0,0),190,(1,.95,.88),1.5,3.4); area((3.4,1.6,2.4),(0,0,0),170,(.55,.75,1),1.4); area((2.6,-3,-1.6),(0,0,-.2),30,(1,.5,.3),2); area((0,3.4,.2),(0,0,0),70,(1,.45,.35),2.4).visible_transmission=False
    cam((0,-8,1.6),T,ortho=O); render(out)

def blur(a,r): return np.asarray(Image.fromarray((a*255).astype('uint8')).filter(ImageFilter.GaussianBlur(r))).astype('float32')/255
def grow(a,r): # a round edge exactly r px out
    S=a.shape[0]; y,x=np.mgrid[:S,:S]; y=np.minimum(y,S-y); x=np.minimum(x,S-x); k=(np.hypot(x,y)<=r).astype('float32')
    hit=np.fft.irfft2(np.fft.rfft2((a>.03).astype('float32'))*np.fft.rfft2(k),s=a.shape)>.5; return blur(hit.astype('float32'),1.2)
def make(src,name,line,col,rim=0,fill=None,sat=1.0):
    S=1024; im=Image.open(src).convert('RGBA'); bb=im.getchannel('A').point(lambda v:255 if v>40 else 0).getbbox(); im=im.crop(bb); m=line+rim+10; k=(S-2*m)*(fill or 1)/max(im.size); im=im.resize((int(im.width*k),int(im.height*k)),3); c=Image.new('RGBA',(S,S)); c.paste(im,((S-im.width)//2,(S-im.height)//2))
    a=np.asarray(c).astype('float32')/255; A=a[...,3]; rgb=a[...,:3]; solid=np.clip(A*1.0,0,1)
    out=np.zeros((S,S,3),'float32'); al=np.zeros((S,S),'float32')
    def over(cl,al2):
        nonlocal out,al
        n=al2+al*(1-al2); out=np.where(n[...,None]>0,(np.array(cl)*al2[...,None]+out*(al*(1-al2))[...,None])/np.maximum(n,1e-4)[...,None],out); al=n
    if rim: over((1,.95,.82),grow(solid,line+rim))
    over([int(col[i:i+2],16)/255 for i in (1,3,5)],grow(solid,line)*(1 if line>12 else .85)); over(rgb,A)
    r=Image.fromarray((np.dstack([out,al]).clip(0,1)*255).astype('uint8')).resize((256,256),1); r.save(O+name+'.png',optimize=True); return r
for shape in ('thin','big'): potion(shape,TMP+f'/{shape}.png')
[make(TMP+'/thin.png','today',5,'#1b1420',fill=.80),make(TMP+'/thin.png','bold',38,'#140c18'),make(TMP+'/big.png','big',26,'#1a0a14'),make(TMP+'/big.png','rim',24,'#1a0a14',30)]
