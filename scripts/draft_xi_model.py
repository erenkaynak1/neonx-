# Blender 4.3.  Local +Y is the front of the jersey, +Z follows the bone.
import bpy, math, json, sys
from math import sin,cos,pi
bpy.ops.wm.read_factory_settings(use_empty=True)
materials={}
out={}
def profile(name,rows,count=12):
    verts=[];faces=[];cols=[]
    for i,(z,x,y,dy,col) in enumerate(rows):
        for j in range(count):
            a=2*pi*j/count
            verts.append((x*cos(a),dy+y*sin(a),z))
            if i:
                v=(i-1)*count+j
                w=(i-1)*count+(j+1)%count
                faces.append((v,w,w+count,v+count));cols.append(col)
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    for c in cols:
        if c not in materials:materials[c]=bpy.data.materials.new(c)
        if c not in mesh.materials:mesh.materials.append(materials[c])
    for f,c in zip(mesh.polygons,cols):
        f.material_index=mesh.materials.find(c);f.use_smooth=True
    mesh.update();mesh.calc_loop_triangles()
    out[name]=dict(p=[[round(q,5) for q in (*v.co,*v.normal)] for v in mesh.vertices],
        t=[[*tri.vertices,cols[tri.polygon_index]] for tri in mesh.loop_triangles])
def tube(n,seq):
    profile(n,[(z,r,r*.93,0,c) for z,r,c in seq],10)
def oval(name,w,d,h,c):
    profile(name,[(sin(a)*h,w*cos(a),d*cos(a),0,c) for a in [-1.57,-1.03,-.53,0,.53,1.03,1.57]],10)
profile('shirt',[(0,0,0,0,'ink'),(.01,.211,.149,0,'ink'),(.07,.219,.157,0,'shade'),(.11,.221,.161,0,'kit'),(.16,.21,.159,0,'kit'),(.3,.198,.154,0,'kit'),(.55,.234,.165,.01,'kit'),(.71,.27,.172,.015,'kit'),(.84,.292,.161,0,'kit'),(.91,.255,.138,0,'kit'),(.97,.145,.112,0,'kit'),(1,.111,.104,0,'ink'),(1.01,.001,.001,0,'ink')],16)
profile('head',[(-.19,.02,.04,.07,'skin'),(-.14,.102,.119,.04,'skin'),(-.05,.142,.154,.01,'skin'),(.025,.153,.166,.007,'skin'),(.103,.142,.151,0,'skin'),(.154,.113,.127,0,'hair'),(.19,.01,.01,0,'hair')])
profile('crop',[(-.086,.079,.059,-.083,'hair'),(-.021,.149,.127,-.035,'hair'),(.063,.157,.164,-.006,'hair'),(.115,.154,.172,.005,'hair'),(.169,.129,.135,0,'hair'),(.207,.078,.081,-.012,'hair'),(.22,.001,.001,0,'hair')])
profile('boot',[(-.075,.01,.02,.056,'ink'),(-.055,.084,.171,.066,'ink'),(-.017,.088,.174,.072,'shoe'),(.017,.083,.167,.064,'shoe'),(.05,.068,.103,.01,'ink'),(.07,.02,.023,0,'ink')])
tube('arm',[(-.26,.01,'kit'),(-.18,.084,'kit'),(.05,.119,'kit'),(.48,.109,'kit'),(.54,.106,'ink'),(.6,.105,'detail'),(.64,.106,'ink'),(.642,.084,'skin'),(.76,.077,'skin'),(.99,.068,'skin'),(1.09,.034,'skin')])
tube('lower',[(-.12,.03,'skin'),(0,.066,'skin'),(.29,.073,'skin'),(.76,.05,'skin'),(.97,.046,'skin'),(1.05,.04,'skin')])
tube('shorts',[(-.18,.05,'ink'),(-.11,.12,'ink'),(.18,.133,'ink'),(.49,.134,'ink'),(.56,.131,'detail'),(.62,.126,'ink'),(.63,.108,'skin'),(.83,.088,'skin'),(1,.084,'skin'),(1.12,.052,'skin')])
tube('sock',[(-.13,.02,'skin'),(0,.081,'skin'),(.1,.084,'skin'),(.11,.089,'ink'),(.17,.088,'detail'),(.22,.089,'ink'),(.35,.09,'kit'),(.63,.074,'kit'),(.9,.054,'kit'),(1,.056,'white')])
for args in [('neck',.102,.112,.147,'skin'),('nose',.028,.043,.04,'skin'),('ear',.032,.034,.051,'skin'),('hand',.055,.064,.085,'skin'),('glove',.09,.083,.128,'white'),('tuft',.083,.093,.075,'hair'),('patch',.041,.017,.05,'ink'),('eye',.026,.012,.01,'ink'),('tape',.061,.064,.051,'white'),('hip',.222,.157,.152,'ink')]:oval(*args)
with open(sys.argv[-1], "w") as output:
    output.write("export default \n")
    json.dump(out, output, separators=(",", ":"))
    output.write(";\n")
