#!/usr/bin/env python3
"""Draws the gold coin of this example: both faces as height pictures, a turning coin made from them, and 24 rendered pictures of
one full turn in frames/. The coin is this project's own. In a real project these come from the game's own render.
Needs numpy, Pillow and Blender's Python module (pip install bpy). Run: python3 make-frames.py <a Cinzel ExtraBold .ttf file>"""
import math, os, random, sys, tempfile
import bpy
import numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFilter, ImageFont
pi, ttf, TMP, HERE = math.pi, sys.argv[1], tempfile.mkdtemp(), os.path.dirname(os.path.abspath(__file__))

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

# the two faces of the coin as height pictures: rounded relief from shapes, by distance to their edge
S=1400; C=S/2
def dome(im,w,p=.5): # white shapes -> soft raised relief about w px wide at the edge
    a=np.asarray(im.resize((S,S),3)).astype('float32')/255; out=np.zeros_like(a); 
    for r in (w*.12,w*.3,w*.6,w): 
        b=np.asarray(Image.fromarray((a*255).astype('uint8')).filter(ImageFilter.GaussianBlur(r))).astype('float32')/255; out+=np.clip(b*2-1,0,1)*a/4
    return out**p
def L(): im=Image.new('L',(S*2,S*2)); d=ImageDraw.Draw(im); return im,d
def P(a,r): return (S+math.sin(a)*r*2, S-math.cos(a)*r*2)
def pt(x,y): return (S+x*2,S+y*2)
yy,xx=np.mgrid[0:S,0:S]; R=np.hypot(xx-C,yy-C)
def ringtext(im,txt,r,size,a0,a1,flip=False):
    f=ImageFont.truetype(ttf,size*2); 
    try: f.set_variation_by_axes([800])
    except Exception: pass
    w=[f.getlength(c) for c in txt]; tot=sum(w); a=a0
    k=(a1-a0)/tot
    for c,ww in zip(txt,w):
        m=a+k*ww/2; t=Image.new('L',(size*4,size*4)); ImageDraw.Draw(t).text((size*2,size*2),c,255,f,'mm'); t=t.rotate(-math.degrees(m)+(180 if flip else 0),3); x,y=P(m,r); im.paste(255,(int(x-size*2),int(y-size*2)),t); a+=k*ww
def base():
    h=np.zeros((S,S),'float32'); rim=np.clip((R-606)/14,0,1)*np.clip((690-R)/12,0,1); h=np.maximum(h,rim*1.0)
    im,d=L()
    for i in range(96): x,y=P(i*2*math.pi/96,590); d.ellipse((x-22,y-22,x+22,y+22),fill=255)
    h=np.maximum(h,dome(im,9)*.55); h=np.maximum(h,np.clip(1-np.abs(R-452)/7,0,1)**.6*.42); return h
# front: a keep on its rock with a flame above the gate, laurel around it
h=base(); im,d=L(); ringtext(im,'EMBER KEEP',521,86,-1.12,1.12); ringtext(im,'ONE CROWN',521,70,2*math.pi-2.32,2*math.pi-3.96,True); 
for a in (-1.48,1.48): x,y=P(a,521); d.regular_polygon((x,y,34),4,fill=255)
h=np.maximum(h,dome(im,9)*.62)
im,d=L() # castle
def tower(x,w,y0,y1,n):
    d.polygon([pt(x-w/2,y1),pt(x-w/2+4,y0),pt(x+w/2-4,y0),pt(x+w/2,y1)],fill=255); d.rectangle((*pt(x-w/2-9,y0-24),*pt(x+w/2+9,y0)),fill=255)
    s=(w+18)/(2*n-1)
    for i in range(n): d.rectangle((*pt(x-w/2-9+i*2*s,y0-48),*pt(x-w/2-9+i*2*s+s,y0-20)),fill=255)
low,dl=L(); d=dl; d.rectangle((*pt(-190,60),*pt(190,210)),fill=255)
for i in range(9): d.rectangle((*pt(-190+i*44.7,34),*pt(-190+i*44.7+24,66)),fill=255)
h=np.maximum(h,dome(low,16)*.50)
im,d=L(); tower(-196,92,-10,215,3); tower(196,92,-10,215,3); h=np.maximum(h,dome(im,22)*.70)
im,d=L(); tower(0,150,-120,215,4); h=np.maximum(h,dome(im,30)*.9)
cut,d=L(); d.pieslice((*pt(-40,92),*pt(40,172)),180,360,fill=255); d.rectangle((*pt(-40,132),*pt(40,216)),fill=255)
for x,y in ((0,-60),(-196,60),(196,60)): d.rounded_rectangle((*pt(x-9,y-24),*pt(x+9,y+24)),18,fill=255)
for y in range(-85,215,38):
    for k,x in enumerate((-75,-25,25,75)): d.line([pt(x+(12 if (y//38)%2 else 0),y),pt(x+(12 if (y//38)%2 else 0),y+38)],fill=110,width=5)
    d.line([pt(-80,y),pt(80,y)],fill=120,width=5)
c=np.asarray(cut.resize((S,S),3)).astype('float32')/255; h=h-c*np.minimum(h,.42)
im,d=L(); fl=[(0,-372),(28,-318),(66,-278),(74,-226),(52,-184),(0,-168),(-52,-184),(-74,-226),(-60,-270),(-34,-262),(-30,-318)]
def smooth(p,n=4):
    for _ in range(n): p=[q for a,b in zip(p,p[1:]+p[:1]) for q in ((a[0]*.75+b[0]*.25,a[1]*.75+b[1]*.25),(a[0]*.25+b[0]*.75,a[1]*.25+b[1]*.75))]
    return p
d.polygon([pt(*q) for q in smooth(fl)],fill=255); h=np.maximum(h,dome(im,34)*.95)
im,d=L(); d.polygon([pt(x*.42,(y+168)*.46-180) for x,y in smooth(fl)],fill=255); c=dome(im,12); h=h-c*.28
im,d=L(); d.polygon([pt(*q) for q in smooth([(-300,214),(300,214),(262,262),(150,300),(60,352),(0,366),(-70,344),(-160,306),(-268,258)],2)],fill=255); r=dome(im,20)*.5; n=np.sin(xx*.05+np.sin(yy*.06)*2)*np.sin(yy*.045+xx*.02); h=np.maximum(h,r*(.8+.2*n))
im,d=L()
for s in (-1,1): # laurel
    for i in range(9):
        a=s*(2.55-i*.24); 
        for o in (-1,1):
            x,y=P(a,398+o*17); q=a+math.pi/2*(1 if s<0 else -1)+o*s*.55; ux,uy=math.sin(q),-math.cos(q); vx,vy=-uy,ux; ln=78; wd=21
            d.polygon([(x+ux*ln*t*2-ux*20+vx*wd*2*math.sin(math.pi*min(1,t))**.8*g,y+uy*ln*t*2-uy*20+vy*wd*2*math.sin(math.pi*min(1,t))**.8*g) for g,ts in ((1,[j/12 for j in range(13)]),(-1,[1-j/12 for j in range(13)])) for t in ts],fill=255)
h=np.maximum(h,dome(im,12)*.52*(R<446))
def save(h,n): Image.fromarray((np.clip(h,0,1)*255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.6)).save(n)
save(h,TMP+'/coin-a.png')
# back: a sun, its rays, a crown in the middle
h=base(); im,d=L(); ringtext(im,'KEEP THE FIRE',521,82,-1.25,1.25); ringtext(im,'LIT',521,70,math.pi+.2,math.pi-.2,True)
for a in (-1.62,1.62,2.5,-2.5): x,y=P(a,521); d.regular_polygon((x,y,34),4,fill=255)
h=np.maximum(h,dome(im,9)*.62)
im,d=L()
for i in range(16):
    a=i*math.pi/8; r=430 if i%2==0 else 350; d.polygon([P(a-.13,190),P(a-.02,r),P(a+.02,r),P(a+.13,190)],fill=255)
h=np.maximum(h,dome(im,24)*.6); h=np.maximum(h,np.clip(1-(R/236)**6,0,1)*.62); h=h-np.clip(1-np.abs(R-206)/8,0,1)*.2
im,d=L(); cr=[(-128,84),(128,84),(150,-66),(76,4),(0,-112),(-76,4),(-150,-66)]; d.polygon([pt(*q) for q in cr],fill=255); d.rounded_rectangle((*pt(-134,70),*pt(134,116)),16,fill=255)
for x,y in ((-150,-76),(150,-76),(0,-126)): d.ellipse((*pt(x-21,y-21),*pt(x+21,y+21)),fill=255)
h=np.maximum(h,dome(im,22)*1.0)
save(h,TMP+'/coin-b.png')

# the coin itself
frames,out,spp,size=range(24),TMP+'/c%02d.png',24,640
reset(spp=spp,w=size,h=size,view='Khronos PBR Neutral',exp=.5)
def hm(p): im=bpy.data.images.load(p); w,h=im.size; a=np.empty(w*h*im.channels,'float32'); im.pixels.foreach_get(a); return a.reshape(h,w,im.channels)[:,:,0]
A,B=hm(TMP+'/coin-a.png'),hm(TMP+'/coin-b.png')
def samp(h,x,z): # x,z in -1..1, z up
    S=h.shape[0]; u=np.clip((x*.5+.5)*(S-1),0,S-1.001); v=np.clip((z*.5+.5)*(S-1),0,S-1.001); i,j=u.astype(int),v.astype(int); f,g=u-i,v-j
    return h[j,i]*(1-f)*(1-g)+h[j,i+1]*f*(1-g)+h[j+1,i]*(1-f)*g+h[j+1,i+1]*f*g
NA,NR=1100,430; T=.075; D=.05; q=np.arange(NA)*2*pi/NA; r=np.linspace(.0008,.985,NR)
def face(h,sgn):
    rr,qq=np.meshgrid(r,q,indexing='ij'); x,z=rr*np.sin(qq),rr*np.cos(qq); H=samp(h,x,z)
    return np.stack([x*sgn,-sgn*(T+H*D-D*.9),z],-1).reshape(-1,3),H.reshape(-1)
va,ha=face(A,1); vb,hb=face(B,-1)
# the edge, reeded
y=np.array([-1,-.8,-.72,-.6,0,.6,.72,.8,1])*(T+D*.1); re=[.992,1.0,1.0]; ne=NA*2; qe=np.arange(ne)*2*pi/ne; reed=1-.024*(np.sin(qe*132)>.2); prof=[.988,1.0,1.0,None,None,None,1.0,1.0,.988]
ve=np.concatenate([np.stack([np.sin(qe)*(reed if p is None else p),np.full(ne,yy),np.cos(qe)*(reed if p is None else p)],-1) for p,yy in zip(prof,y)])
V=np.concatenate([va,vb,ve]); C=np.concatenate([ha,hb,np.where(np.tile(reed,9)<.99,.35,.9)])
def quads(n,m,o): i,j=np.meshgrid(np.arange(n-1),np.arange(m),indexing='ij'); k=(j+1)%m; return (np.stack([i*m+j,i*m+k,(i+1)*m+k,(i+1)*m+j],-1).reshape(-1,4)+o)
F=np.concatenate([quads(NR,NA,0),quads(NR,NA,len(va)),quads(9,ne,2*len(va))])
me=bpy.data.meshes.new('c'); me.vertices.add(len(V)); me.vertices.foreach_set('co',V.astype('float32').ravel()); me.loops.add(F.size); me.loops.foreach_set('vertex_index',F.astype('int32').ravel()); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start',np.arange(len(F),dtype='int32')*4); me.polygons.foreach_set('loop_total',np.full(len(F),4,'int32')); me.update(); me.validate()
at=me.attributes.new('hgt','FLOAT','POINT'); at.data.foreach_set('value',C.astype('float32'))
bm=__import__('bmesh').new(); bm.from_mesh(me); __import__('bmesh').ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); bm.free()
o=bpy.data.objects.new('coin',me); bpy.context.scene.collection.objects.link(o); me.polygons.foreach_set('use_smooth',np.ones(len(me.polygons),bool))
m=mat('gold',(.86,.50,.12),1,.26,col2=(1,.74,.30),bump=.035,ns=5); t=m.node_tree; b=t.nodes['Principled BSDF']
a=t.nodes.new('ShaderNodeAttribute'); a.attribute_name='hgt'; ra=t.nodes.new('ShaderNodeValToRGB'); e=ra.color_ramp.elements; e[0].position=.0; e[0].color=(.60,.31,.07,1); e[1].position=.55; e[1].color=(1,.74,.31,1); x=e.new(.2); x.color=(.86,.52,.16,1)
t.links.new(a.outputs['Fac'],ra.inputs[0]); t.links.new(ra.outputs[0],b.inputs['Base Color']); me.materials.append(m)
softbox(.5)
area((-3.0,-3.6,3.4),(0,0,0),230,(1,.94,.84),.9,3.2); area((3.6,-2.2,.6),(0,0,0),110,(1,.72,.42),.8,3.4); area((.4,-4.5,-3.2),(0,0,0),40,(1,.5,.25),2.5); area((-.5,2.6,3.6),(0,0,0),260,(.7,.85,1),2.4,1.2)
area((-1.2,-6.5,4.2),(0,0,0),230,(1,.90,.74),4.5,3); cam((0,-8,1.15),(0,0,0),ortho=2.28)
for f in frames: o.rotation_euler=(0,0,2*pi*f/24+.0); render(out%f)

# the pictures for the page
for f in range(24):
    a=np.asarray(Image.open(TMP+f'/c{f:02d}.png').convert('RGBA')).astype('float32')/255; c=np.clip((a[...,:3]**.86-.03)*1.10,0,1); c[...,0]*=1.03; c[...,2]*=.93
    im=Image.fromarray((np.dstack([c.clip(0,1),a[...,3]])*255).astype('uint8')).crop((20,20,620,620)).resize((512,512),1).filter(ImageFilter.UnsharpMask(1.2,45,2)); im.save(HERE+f'/frames/coin_{f:02d}.webp',quality=78,method=6)
