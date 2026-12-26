"""Renders the concept guns (needs `pip install bpy`). From the repo root:
  python concept/weapons4/shoot.py <out dir> <samples> <width> <views: hero,side> <codes...>
Writes each parts list, its GLB and its pictures to the out dir; nothing in the game changes.
"""
import sys, os, math
import types
HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,HERE)
P=os.path.join(HERE,'../../tools/blender/gun_build.py')
g=types.ModuleType('gun_build'); g.__file__=os.path.abspath(P)
exec(compile(open(P).read().rsplit('main()',1)[0],P,'exec'),g.__dict__)  # without its command line
from concepts import ALL
S=os.path.abspath(sys.argv.pop(1)); os.makedirs(S,exist_ok=True)
import bpy
from mathutils import Vector
g.SPEC=g.OUT=S
samples,width,views,codes=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3].split(','),sys.argv[4:]
def area(name,loc,to,size,energy,col):
    l=bpy.data.lights.new(name,'AREA'); l.shape='RECTANGLE'; l.size,l.size_y=size; l.energy=energy; l.color=col
    o=bpy.data.objects.new(name,l); o.location=loc; o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); bpy.context.scene.collection.objects.link(o)
for code in codes:
    ALL[code]().save(S); g.build(code); sc=bpy.context.scene
    sc.render.engine='CYCLES'; sc.cycles.samples=samples; sc.cycles.use_denoising=True; sc.render.threads_mode='FIXED'; sc.render.threads=2
    sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=.55
    sc.render.film_transparent=True; sc.render.image_settings.color_mode='RGBA'
    w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; b=w.node_tree.nodes['Background'].inputs; b['Color'].default_value=(.5,.56,.66,1); b['Strength'].default_value=.45
    ms=[o for o in sc.objects if o.type=='MESH']; cs=[o.matrix_world@Vector(c) for o in ms for c in o.bound_box]
    lo=[min(v) for v in zip(*cs)]; hi=[max(v) for v in zip(*cs)]; c=Vector([(a+b)/2 for a,b in zip(lo,hi)]); L=max(b-a for a,b in zip(lo,hi))
    area('key',c+Vector((-1.6,-.5,1.7)),c,(1.4,1.0),60,(1,.95,.88)); area('fill',c+Vector((-1.5,-1.6,.1)),c,(1.2,.8),18,(.75,.85,1)); area('rim',c+Vector((1.3,.7,1.2)),c,(1.6,.4),70,(.7,.85,1))
    cd=bpy.data.cameras.new('c'); cam=bpy.data.objects.new('c',cd); sc.collection.objects.link(cam); sc.camera=cam
    for v in views:
        if v=='side': cd.type='ORTHO'; cd.ortho_scale=1.3; d=Vector((-3,0,0)); t=Vector((c.x,-.14,.02)); r=.44
        else: cd.type='PERSP'; cd.lens=70; d=Vector((-1.0,-.95,.5)).normalized()*(L*2.35+.18); t=c+Vector((0,-.02*L,0)); r=.5625
        sc.render.resolution_x=width; sc.render.resolution_y=int(width*r); cam.location=t+d; cam.rotation_euler=(-d).to_track_quat('-Z','Y').to_euler()
        sc.render.filepath=f'{S}/{code}_{v}.png'; bpy.ops.render.render(write_still=True)
