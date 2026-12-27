"""blender -b -t 4 -P scripts/tribun_blender.py -- /tmp/tribun.png
ffmpeg -i /tmp/tribun.png -quality 94 draft-xi/ui/mac/tribun.webp
8 poses x (4 supporters per team). Camera looks down on the left stand.
"""
import math
import sys
import bpy
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 12
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 2
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = 768
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "Standard"
scene.world = bpy.data.worlds.new('Ambient')
scene.world.color = (.48, .51, .56)
bpy.ops.object.camera_add(location=(0,-12,21), rotation=(math.atan(.6),0,0))
scene.camera = bpy.context.object
scene.camera.data.type = 'ORTHO'
scene.camera.data.ortho_scale = 8*2.4
bpy.ops.object.light_add(type='SUN', rotation=(.35,.65,.32))
bpy.context.object.data.energy = 3.6
bpy.context.object.data.angle = .42
materials = {}
bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10)
base = bpy.context.object
base.hide_render = True
for face in base.data.polygons:
    face.use_smooth = True


def part(pos, size, color, rot=None):
    if color not in materials:
        m = bpy.data.materials.new(color)
        m.diffuse_color = [pow(v/255, 2.2) for v in bytes.fromhex(color)] + [1]
        materials[color] = m
    obj = base.copy()
    obj.hide_render = False
    scene.collection.objects.link(obj)
    obj.location = origin + Vector(pos)
    obj.scale = size
    if not obj.data.materials:
        obj.data.materials.append(materials[color])
    obj.material_slots[0].link = 'OBJECT'
    obj.material_slots[0].material = materials[color]
    if rot:
        obj.rotation_mode = 'QUATERNION'
        obj.rotation_quaternion = rot


def limb(a, b, r, color):
    v = Vector(b)-Vector(a)
    part(Vector(a)+v*.5, (r, r, v.length*.5+r*.68), color, v.to_track_quat('Z','Y'))


for row in range(8):
    i = row % 4
    accent = ['bdff12','21deff'][row//4]
    top = [accent, '262937', accent, '181c24'][i]
    hair = ['392017','151316','bc8659','482f26'][i]
    skin = ['eab084','ac6947','f3c696','d79866'][i]
    for pose in range(8):
        origin = Vector(((pose-3.5)*2.4,(3.5-row)*2.4*math.sqrt(1.36)-.24,0))
        part((0,0,1.13), (.197,.308,.37), top)
        part((.016,0,1.403), (.15,.2,.061), accent if i%2 else '171d24')
        part((.065,0,1.592), (.168,.16,.207), skin)
        part((.214,0,1.58), (.057,.04,.052), skin)
        part((.014,0,1.68), (.184,.17,.153), hair)
        if i == 3:
            part((.065,0,1.716), (.19,.184,.136), accent)
            part((.24,0,1.708), (.135,.143,.025), accent)
        for s in (-1,1):
            limb((0,s*.13,.89),(.075,s*.18,.18),.122,'22263a')
            part((.14,s*.18,.087),(.174,.084,.07),'c6cbd0')
            elbow, hand = [
                ((.07,.35,1.05),(.28,.28,.94)),
                ((.23,.4,1.18),(.55,.29,1.42)),
                ((.26,.32,1.26),(.55,.048,1.49)),
                ((.23,.47,1.44),(.39,.55,1.71)),
                ((.14,.52,1.64),(.29,.65,1.96)),
                ((.03,.41,1.7),(.1,.44,2.05)),
                ((.12,.53,1.56),(.28,.69,1.89)),
                ((.27,.43,1.48),(.13,.153,1.76))
            ][pose]
            a=(0,s*.264,1.347)
            b=(elbow[0],elbow[1]*s,elbow[2])
            c=(hand[0],hand[1]*s,hand[2])
            limb(a,b,.078,skin)
            limb(a,Vector(a).lerp(Vector(b),.63),.105,top)
            limb(b,c,.066,skin)
            part(c,(.078,.065,.09),skin)
        if pose == 6:
            part((.32,0,1.95),(.086,.87,.06),accent)
            for y in (-.56,.56):
                part((.32,y,1.963),(.082,.04,.057),'1f2328')
scene.render.filepath=sys.argv[-1]
bpy.ops.render.render(write_still=True)
