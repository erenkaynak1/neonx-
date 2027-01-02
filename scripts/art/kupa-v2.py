'''Turnuva kupası (draft-xi/ui/kupa-v2.webp). Blender'ın Python paketiyle (pip install bpy) ışın izleyerek çizilir:
  python kupa-v2.py 1200 1416 130 f1.exr saydam && python kupa-v2.py 1200 1416 44 f2.exr zemin && python kupa-v2-isle.py
Aynı klasörde gerekenler: bc.ttf (assets/ui/fonts/BarlowCondensed-Bold.woff'un ttf hali) ve sehir.png
(side-games/assets/premium-home/neon-xi-background-v4.png; yalnız metaldeki yansımalarda görünür).'''
import bpy, bmesh, math, sys, os
from mathutils import Vector, Matrix
W,H,SPP,OUT,MOD=int(sys.argv[1]),int(sys.argv[2]),int(sys.argv[3]),sys.argv[4],sys.argv[5]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene; col=sc.collection
LIME=(0.49,1.0,0.008); CYAN=(0.03,0.74,1.0)
kok=bpy.data.objects.new('kok',None); col.objects.link(kok)
def obj(me,ad,mat,smooth=True,par=True):
    o=bpy.data.objects.new(ad,me); col.objects.link(o)
    if mat: me.materials.clear(); me.materials.append(mat)
    for p in me.polygons: p.use_smooth=smooth
    if par: o.parent=kok
    return o
# ───────── malzemeler ─────────
class M:
    def __init__(s,ad):
        s.m=bpy.data.materials.new(ad); s.m.use_nodes=True; s.t=s.m.node_tree; s.t.nodes.clear()
        s.out=s.n('ShaderNodeOutputMaterial'); s.b=s.n('ShaderNodeBsdfPrincipled'); s.l(s.b.outputs[0],s.out.inputs[0])
    def n(s,t,**k):
        x=s.t.nodes.new(t)
        for a,v in k.items():
            if a.startswith('i_'): x.inputs[a[2:].replace('_',' ')].default_value=v
            else: setattr(x,a,v)
        return x
    def l(s,a,b): s.t.links.new(a,b)
    def math(s,op,a,b=None,c=None,clamp=False):
        x=s.n('ShaderNodeMath',operation=op,use_clamp=clamp)
        for i,v in enumerate((a,b,c)):
            if v is None: continue
            if isinstance(v,(int,float)): x.inputs[i].default_value=v
            else: s.l(v,x.inputs[i])
        return x.outputs[0]
    def rng(s,v,a,b,c,d):
        x=s.n('ShaderNodeMapRange',interpolation_type='SMOOTHSTEP'); s.l(v,x.inputs[0])
        for i,q in enumerate((a,b,c,d)): x.inputs[i+1].default_value=q
        return x.outputs[0]
    def mixc(s,f,a,b):
        x=s.n('ShaderNodeMix',data_type='RGBA'); s.l(f,x.inputs[0]) if not isinstance(f,(int,float)) else setattr(x.inputs[0],'default_value',f)
        for i,v in((6,a),(7,b)):
            if isinstance(v,tuple): x.inputs[i].default_value=(*v,1)
            else: s.l(v,x.inputs[i])
        return x.outputs[2]
    def noise(s,vec,scale,detail=6,rough=.6):
        x=s.n('ShaderNodeTexNoise'); x.inputs['Scale'].default_value=scale; x.inputs['Detail'].default_value=detail; x.inputs['Roughness'].default_value=rough
        if vec is not None: s.l(vec,x.inputs['Vector'])
        return x.outputs[0]
def metal(ad,renk,ruh,fir=.0,cizik=1.0,asin=.0,kenar=(.75,.78,.78),desen=None,leke=.14,eksen='cevre',aniso=0.):
    """fırçalanmış, çizilmiş, kenarı aşınmış metal"""
    m=M(ad); b=m.b; b.inputs['Metallic'].default_value=1
    tc=m.n('ShaderNodeTexCoord').outputs['Object']; sep=m.n('ShaderNodeSeparateXYZ'); m.l(tc,sep.inputs[0]); x,y,z=sep.outputs
    aci=m.math('ARCTAN2',y,x); cmb=m.n('ShaderNodeCombineXYZ')
    if eksen=='cevre': m.l(m.math('MULTIPLY',aci,1.2),cmb.inputs[0]); m.l(m.math('MULTIPLY',z,70.),cmb.inputs[1])
    else: m.l(m.math('MULTIPLY',x,70.),cmb.inputs[0]); m.l(m.math('MULTIPLY',z,1.4),cmb.inputs[1])
    firca=m.noise(cmb.outputs[0],5.,8,.72)
    iri=m.noise(tc,1.7,5,.55); parmak=m.noise(tc,5.5,7,.62); grain=m.noise(tc,160.,3,.6)
    # ince çizikler: farklı açılarda, uzun ve kıl kadar; yalnız yer yer
    ciz=None
    for q,(ac,ol) in enumerate(((.5,46.),(-.9,58.),(1.25,39.))):
        mp=m.n('ShaderNodeMapping'); mp.inputs['Rotation'].default_value=(0,ac,ac*.4); mp.inputs['Location'].default_value=(q*3.1,q*1.7,q); mp.inputs['Scale'].default_value=(1.1,1.1,ol); m.l(tc,mp.inputs[0])
        k=m.math('MULTIPLY',m.rng(m.noise(mp.outputs[0],1.,2,.4),.715,.745,0.,1.),m.rng(m.noise(tc,2.1+q*.7,3),.50,.62,0.,1.)); ciz=k if ciz is None else m.math('MAXIMUM',ciz,k)
    ciz=m.math('MULTIPLY',ciz,cizik*.75)
    # kenar aşınması
    bv=m.n('ShaderNodeBevel',samples=6); bv.inputs['Radius'].default_value=.016; ge=m.n('ShaderNodeNewGeometry'); dt=m.n('ShaderNodeVectorMath',operation='DOT_PRODUCT'); m.l(bv.outputs[0],dt.inputs[0]); m.l(ge.outputs['Normal'],dt.inputs[1])
    ken=m.math('MULTIPLY',m.rng(dt.outputs['Value'],.9,.995,1.,0.),m.rng(m.math('ADD',m.math('MULTIPLY',parmak,.6),m.math('MULTIPLY',grain,.4)),.4,.56,.15,1.)); ken=m.math('MULTIPLY',ken,asin)
    ton=m.mixc(m.rng(iri,.35,.68,0.,1.),tuple(c*.72 for c in renk),tuple(min(1,c*1.2) for c in renk))
    ton=m.mixc(m.math('MULTIPLY',firca,fir*.55),ton,tuple(min(1,c*1.9) for c in renk))
    ton=m.mixc(m.math('MULTIPLY',ciz,.5),ton,kenar); ton=m.mixc(ken,ton,kenar)
    r=m.math('ADD',ruh,m.math('MULTIPLY',m.math('SUBTRACT',parmak,.5),leke*2)); r=m.math('ADD',r,m.math('MULTIPLY',m.math('SUBTRACT',firca,.5),fir*.5)); r=m.math('ADD',r,m.math('MULTIPLY',ciz,.16)); r=m.math('MAXIMUM',r,.045)
    yuk=m.math('ADD',m.math('MULTIPLY',firca,fir*.0032),m.math('MULTIPLY',ciz,-.0022)); yuk=m.math('ADD',yuk,m.math('MULTIPLY',grain,.00035))
    if desen: yuk,ton=desen(m,aci,z,x,yuk,ton)
    bu=m.n('ShaderNodeBump'); bu.inputs['Strength'].default_value=.55; bu.inputs['Distance'].default_value=1.; m.l(yuk,bu.inputs['Height'])
    m.l(bu.outputs[0],b.inputs['Normal']); m.l(ton,b.inputs['Base Color']); m.l(r,b.inputs['Roughness']); b.inputs['Anisotropic'].default_value=aniso
    return m.m
def panel(m,aci,z,x,yuk,ton):
    """gövdede panel dikişleri ve perçinler (kazınmış, içi koyu)"""
    def cizgi(v,w): return m.rng(m.math('ABSOLUTE',v),w*.45,w,1.,0.)
    N=10; u=m.math('FRACT',m.math('ADD',m.math('MULTIPLY',aci,N/(2*math.pi)),.5)); du=m.math('MULTIPLY',m.math('SUBTRACT',u,.5),2*math.pi/N*1.15)
    dik=m.math('MULTIPLY',cizgi(du,.011),m.rng(z,1.5,1.52,1.,0.))
    yat=m.math('MAXIMUM',cizgi(m.math('SUBTRACT',z,1.51),.010),cizgi(m.math('SUBTRACT',z,.40),.010))
    # perçinler: dikişlerin iki yanında
    def per(z0,d0): return m.rng(m.math('SQRT',m.math('ADD',m.math('POWER',m.math('SUBTRACT',m.math('ABSOLUTE',du),d0),2.),m.math('POWER',m.math('SUBTRACT',z,z0),2.))),.013,.019,1.,0.)
    p=m.math('MAXIMUM',per(1.44,.06),per(.47,.06)); s=m.math('MAXIMUM',dik,yat)
    yuk=m.math('ADD',yuk,m.math('ADD',m.math('MULTIPLY',s,-.02),m.math('MULTIPLY',p,.011)))
    return yuk,m.mixc(m.math('MULTIPLY',s,.9),ton,(.006,.008,.008))
celik=metal('celik',(.27,.30,.305),.27,fir=.55,asin=.9,desen=panel,aniso=.45)
celikd=metal('celik duz',(.25,.28,.285),.25,fir=.4,asin=.9,aniso=.3)
krom=metal('krom',(.72,.76,.77),.10,fir=.1,cizik=.7,asin=.3,leke=.07)
siyah=metal('siyah',(.035,.041,.043),.36,fir=.18,cizik=.9,asin=1.,kenar=(.42,.45,.45),eksen='dikey',leke=.12)
ickap=metal('ic',(.16,.18,.18),.34,fir=.3,asin=.2)
def karbon():
    m=M('karbon'); tc=m.n('ShaderNodeTexCoord').outputs['Object']; sep=m.n('ShaderNodeSeparateXYZ'); m.l(tc,sep.inputs[0]); x,y,z=sep.outputs; f=23.
    a=m.math('MULTIPLY',m.math('ADD',x,z),f); c=m.math('MULTIPLY',m.math('SUBTRACT',x,z),f)
    ch=m.math('MODULO',m.math('ADD',m.math('FLOOR',m.math('ADD',a,200.)),m.math('FLOOR',m.math('ADD',c,200.))),2.)
    wa=m.math('ABSOLUTE',m.math('SINE',m.math('MULTIPLY',a,math.pi))); wc=m.math('ABSOLUTE',m.math('SINE',m.math('MULTIPLY',c,math.pi)))
    hh=m.math('ADD',m.math('MULTIPLY',wa,ch),m.math('MULTIPLY',wc,m.math('SUBTRACT',1.,ch)))
    bu=m.n('ShaderNodeBump'); bu.inputs['Strength'].default_value=.5; bu.inputs['Distance'].default_value=.02; m.l(hh,bu.inputs['Height']); m.l(bu.outputs[0],m.b.inputs['Normal'])
    m.l(m.mixc(ch,(.018,.022,.024),(.045,.052,.055)),m.b.inputs['Base Color']); m.b.inputs['Metallic'].default_value=.55; m.b.inputs['Roughness'].default_value=.38; m.b.inputs['Coat Weight'].default_value=.55; m.b.inputs['Coat Roughness'].default_value=.24
    return m.m
karb=karbon(); etiket=metal('etiket',(.13,.145,.15),.36,fir=.5,asin=.8,eksen='dikey')
def neon(ad,c,g):
    m=M(ad); lw=m.n('ShaderNodeLayerWeight'); lw.inputs[0].default_value=.38; beyaz=tuple(v*.72+.28 for v in c)
    f=m.rng(lw.outputs['Facing'],.0,.5,0.,1.); m.l(m.mixc(f,beyaz,c),m.b.inputs['Emission Color']); m.b.inputs['Emission Strength'].default_value=g; m.b.inputs['Base Color'].default_value=(*[v*.2 for v in c],1); m.b.inputs['Roughness'].default_value=.08; m.b.inputs['Coat Weight'].default_value=1.
    return m.m
nl=neon('neon lime',LIME,4.2); nc=neon('neon cyan',CYAN,3.9); nlk=neon('led lime',LIME,2.6); nck=neon('led cyan',CYAN,2.5); nlx=neon('neon xi',LIME,4.8); nkl=neon('kulp lime',LIME,2.3); nkc=neon('kulp cyan',CYAN,2.2)
# ───────── geometri ─────────
def spline(pts,n):
    P=[Vector((*p,0)) for p in pts]; P=[2*P[0]-P[1]]+P+[2*P[-1]-P[-2]]; o=[]
    for i in range(1,len(P)-2):
        for k in range(n):
            t=k/n; a,b,c,d=P[i-1:i+3]; o.append(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-3*c+d-a)*t**3))
    o.append(P[-2]); return [(v.x,v.y) for v in o]
def torna(ad,prof,mat,N=288,mod=None,kapali=False,smooth=True,faz=0.):
    me=bpy.data.meshes.new(ad); V=[];F=[]
    for r,z in prof:
        for k in range(N):
            a=2*math.pi*k/N+faz; R=r+(mod(a,z,r) if mod else 0); V.append((R*math.cos(a),R*math.sin(a),z))
    n=len(prof); g=n if kapali else n-1
    for i in range(g):
        for k in range(N): j=(i+1)%n; F.append((i*N+k,i*N+(k+1)%N,j*N+(k+1)%N,j*N+k))
    me.from_pydata(V,[],F); bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); bm.free()
    return obj(me,ad,mat,smooth)
def halka(ad,R,z,t,mat,N=300): return torna(ad,[(R+t*math.cos(a),z+t*math.sin(a)) for a in [2*math.pi*i/20 for i in range(20)]],mat,N,kapali=True)
def R_ust(z):   # üst duvarın yarıçapı
    t=(z-.30)/(1.72-.30); return 1.000+.262*t**1.5+.085*math.sin(math.pi*min(1,t*.98))**1.2
# üst duvar
torna('ust duvar',[(R_ust(.30+1.42*i/70),.30+1.42*i/70) for i in range(71)],celik)
# yuvarlatılmış ağız + altında neon kanalı
agiz=spline([(1.262,1.715),(1.30,1.725),(1.315,1.745)],6)+spline([(1.315,1.80),(1.37,1.815),(1.425,1.85),(1.437,1.89),(1.415,1.925),(1.365,1.935),(1.31,1.915),(1.27,1.87)],8)
torna('agiz',agiz[7:],krom); torna('agiz alt',agiz[:7],krom); torna('kanal',[(1.315,1.745),(1.262,1.752),(1.262,1.795),(1.315,1.80)],siyah)
halka('neon agiz',1.296,1.7725,.0175,nl)
torna('ic duvar',spline([(1.27,1.87),(1.215,1.6),(1.15,1.1),(1.0,.5),(.72,.02),(.3,-.25),(.0,-.3)],14),ickap)
# bel: iki krom boncuk arasında lime halka
halka('boncuk1',1.000,.292,.026,krom); halka('boncuk2',.968,.172,.026,krom); torna('kanal2',[(.995,.275),(.945,.268),(.930,.195),(.962,.185)],siyah); halka('neon bel',.957,.231,.0185,nl)
# yivli alt kase
def yiv(a,z,r):
    k=max(0,min(1,(z+.42)/.16))*max(0,min(1,(.12-z)/.07)); return -.046*k*(r/.9)*(abs(math.sin(a*14))**.55*-1+1)
torna('alt kase',spline([(.955,.155),(.925,.06),(.835,-.09),(.67,-.26),(.45,-.41),(.26,-.505),(.175,-.56)],16),celikd,N=672,mod=yiv)
# sap
torna('sap ust',spline([(.175,-.55),(.20,-.575),(.285,-.595),(.30,-.625),(.285,-.65)],8),krom); torna('sap kanal',[(.285,-.65),(.235,-.655),(.235,-.70),(.285,-.705)],siyah); halka('neon sap',.262,-.677,.0175,nc,160)
torna('sap alt',spline([(.285,-.705),(.30,-.73),(.28,-.76),(.20,-.785),(.165,-.82)],8),krom)
torna('sap',spline([(.165,-.82),(.150,-.95),(.165,-1.10),(.225,-1.24),(.34,-1.345),(.43,-1.385)],14),celikd,N=240,mod=lambda a,z,r:-.012*(1-abs(math.sin(a*8))**.5))
torna('sap taban',spline([(.43,-1.385),(.475,-1.395),(.49,-1.42),(.475,-1.445),(.43,-1.45)],8),krom)
# sekizgen kaide
def sekiz(ad,katlar,mat,pah=.018,seg=3):
    c=1/math.cos(math.pi/8); me=bpy.data.meshes.new(ad); bm=bmesh.new(); hal=[]
    for r,z in katlar: hal.append([bm.verts.new((r*c*math.sin(math.pi/8+i*math.pi/4),r*c*math.cos(math.pi/8+i*math.pi/4),z)) for i in range(8)])
    for a,b in zip(hal,hal[1:]):
        for i in range(8): bm.faces.new((a[i],a[(i+1)%8],b[(i+1)%8],b[i]))
    bm.faces.new(hal[0]); bm.faces.new(hal[-1]); bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    if pah: bmesh.ops.bevel(bm,geom=list(bm.edges),offset=pah,segments=seg,profile=.7,affect='EDGES')
    bm.to_mesh(me); bm.free(); o=obj(me,ad,mat,False); return o
sekiz('k1',[(.66,-1.44),(.74,-1.60)],siyah); sekiz('led1',[(.70,-1.595),(.70,-1.645)],nck,0); sekiz('k2',[(.86,-1.64),(.93,-1.70),(1.00,-2.06)],siyah,.02); sekiz('led2',[(.985,-2.055),(.985,-2.11)],nlk,0); sekiz('k3',[(1.13,-2.105),(1.19,-2.17),(1.19,-2.29)],siyah,.02)
# kaide yüzlerinde civatalar ve ön plaka
def silindir(ad,konum,yon,r,h,mat,kose=24,pah=.004):
    me=bpy.data.meshes.new(ad); bm=bmesh.new(); bmesh.ops.create_cone(bm,cap_ends=True,segments=kose,radius1=r,radius2=r,depth=h); bmesh.ops.bevel(bm,geom=[e for e in bm.edges if abs(e.verts[0].co.z-e.verts[1].co.z)<1e-6],offset=pah,segments=2,affect='EDGES'); bm.to_mesh(me); bm.free()
    o=obj(me,ad,mat,False); o.matrix_local=Matrix.Translation(konum)@Vector(yon).to_track_quat('Z','Y').to_matrix().to_4x4(); return o
egim=math.atan2(1.00-.93,.36)
for i in range(8):
    a=i*math.pi/4; d=Vector((math.sin(a),-math.cos(a),0)); t=Vector((math.cos(a),math.sin(a),0)); n=(d*math.cos(egim)+Vector((0,0,1))*math.sin(egim)).normalized()
    for s in(-1,1):
        for z in(-1.765,-1.995): silindir(f'civ{i}{s}{z}',d*(.93+(-1.70-z)*(.07/.36)+.004)+t*s*.338+Vector((0,0,z)),n,.022,.02,krom,6)
def duzlem(ad,poly,kal,mat,pah=.008):
    me=bpy.data.meshes.new(ad); bm=bmesh.new(); vs=[bm.verts.new((x,y,0)) for x,y in poly]; f=bm.faces.new(vs); r=bmesh.ops.extrude_face_region(bm,geom=[f]); bmesh.ops.translate(bm,verts=[v for v in r['geom'] if isinstance(v,bmesh.types.BMVert)],vec=(0,0,kal)); bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    if pah: bmesh.ops.bevel(bm,geom=list(bm.edges),offset=pah,segments=2,affect='EDGES')
    bm.to_mesh(me); bm.free(); return obj(me,ad,mat,False)
T=Matrix.Translation((0,-(.965+.001),-1.88))@Matrix.Rotation(math.pi/2-egim,4,'X')
pl=duzlem('plaka',[(-.268,-.100),(.268,-.100),(.298,-.070),(.298,.100),(-.268,.100),(-.298,.070)],.014,etiket,.005); pl.matrix_local=T
fo=bpy.data.fonts.load(os.path.abspath('bc.ttf')); tx=bpy.data.curves.new('yazi','FONT'); tx.body='NEON XI'; tx.font=fo; tx.size=.172; tx.align_x='CENTER'; tx.align_y='CENTER'; tx.extrude=.006; tx.bevel_depth=.0015; tx.space_character=1.12; tx.materials.append(krom)
yo=bpy.data.objects.new('yazi',tx); col.objects.link(yo); yo.parent=kok; yo.matrix_local=T@Matrix.Translation((0,0,.015))
# kulplar: pahlı profil, önünde neon kanalı
def yuvarla(pts,r,n=12):
    o=[Vector(pts[0])]
    for a,b,c in zip(pts,pts[1:],pts[2:]):
        a,b,c=Vector(a),Vector(b),Vector(c); u=(a-b).normalized(); v=(c-b).normalized(); k=min(r,(a-b).length*.48,(c-b).length*.48); p,q=b+u*k,b+v*k
        for i in range(n+1): t=i/n; o.append((1-t)**2*p+2*t*(1-t)*b+t*t*q)
    o.append(Vector(pts[-1])); return o
def sik(P,d):
    o=[P[0]]
    for a,b in zip(P,P[1:]):
        k=max(1,int((b-a).length/d)); o+= [a.lerp(b,i/k) for i in range(1,k+1)]
    return o
def boru(ad,P,r,mat,kapali=False):
    cu=bpy.data.curves.new(ad,'CURVE'); cu.dimensions='3D'; cu.bevel_depth=r; cu.bevel_resolution=6; s=cu.splines.new('POLY'); s.points.add(len(P)-1)
    for q,p in zip(s.points,P): q.co=(*p,1)
    s.use_cyclic_u=kapali; cu.use_fill_caps=True; cu.materials.append(mat); o=bpy.data.objects.new(ad,cu); col.objects.link(o); o.parent=kok; return o
for s in(-1,1):
    yol=sik(yuvarla([(1.17,1.40),(1.52,1.60),(1.86,1.60),(2.06,1.36),(2.06,.98),(1.56,.44),(1.02,.33)],.15),.025); n=len(yol); V=[];F=[]
    g,h,c=.098,.086,.024; prof=[(-g,-h+c),(-g+c,-h),(-.027,-h),(-.023,-h+.030),(.023,-h+.030),(.027,-h),(g-c,-h),(g,-h+c),(g,h-c),(g-c,h),(-g+c,h),(-g,h-c)]; K=len(prof); orta=[]
    for i,p in enumerate(yol):
        d=(yol[min(i+1,n-1)]-yol[max(i-1,0)]).normalized(); nn=Vector((-d.y,d.x)); t=i/(n-1); o=1.12-.26*math.sin(math.pi*t)
        for a,b in prof: V.append((s*(p.x+nn.x*a*o),b*(.9+.1*o),p.y+nn.y*a*o))
        orta.append(Vector((s*p.x,(-h+.020)*(.9+.1*o),p.y)))
    for i in range(n-1):
        for k in range(K): F.append((i*K+k,i*K+(k+1)%K,(i+1)*K+(k+1)%K,(i+1)*K+k))
    me=bpy.data.meshes.new('kulp'); me.from_pydata(V,[],F); bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); bm.free(); ko=obj(me,'kulp',celikd,False)
    me.polygons.foreach_set('use_smooth',[True]*len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(28)); md=ko.modifiers.new('b','BEVEL'); md.width=.005; md.segments=2; md.limit_method='ANGLE'; md.angle_limit=math.radians(28)
    boru('neon kulp',orta[7:-7],.0125,nkl if s<0 else nkc)
    for (bx,bz,rot) in((1.245,1.445,30),(1.10,.345,12)):   # bağlantı kelepçeleri
        me=bpy.data.meshes.new('kelepce'); bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1.); bmesh.ops.scale(bm,vec=(.12,.215,.235),verts=bm.verts); bmesh.ops.bevel(bm,geom=list(bm.edges),offset=.022,segments=3,affect='EDGES'); bm.to_mesh(me); bm.free(); k=obj(me,'kelepce',siyah,False); k.matrix_local=Matrix.Translation((s*bx,0,bz))@Matrix.Rotation(-s*math.radians(rot),4,'Y')
        for q in(-.07,.07): silindir('vida',Matrix.Translation((s*bx,-.108,bz))@Matrix.Rotation(-s*math.radians(rot),4,'Y')@Vector((0,0,q)),(0,-1,0),.021,.02,krom,6)
# ön amblem: sekizgen karbon plaka + neon XI (logonun kendi harfleri)
def sar(u,v,w): z=.96+v; r=R_ust(z)+w; a=u/1.17; return Vector((r*math.sin(a),-r*math.cos(a),z))
def levha(ad,g,h,k,w0,w1,mat,pah):
    poly=[(-g+k,-h),(g-k,-h),(g,-h+k),(g,h-k),(g-k,h),(-g+k,h),(-g,h-k),(-g,-h+k)]; o=duzlem(ad,poly,w1-w0,mat,pah); bm=bmesh.new(); bm.from_mesh(o.data)
    for i in range(-28,29): bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=(i*.024,0,0),plane_no=(1,0,0))
    for i in range(-16,17): bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=(0,i*.03,0),plane_no=(0,1,0))
    for v in bm.verts: v.co=sar(v.co.x,v.co.y,w0+v.co.z)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(o.data); bm.free(); return o
levha('cerceve',.615,.465,.15,-.02,.040,krom,.012); levha('plaka2',.578,.428,.137,-.01,.046,karb,.006)
for u in(-.495,.495):
    for v in(-.345,.345): p=sar(u*1.03,v*1.04,.05); silindir('vida2',p,(p.x,p.y,0),.019,.016,krom,6)
X=[(683,40),(742,40),(788,88),(835,40),(888,40),(810,110),(924,221),(858,180),(834,180),(788,132),(742,182),(684,182),(760,110)]; I=[(918,41),(958,41),(958,180),(918,180)]
olc=.90/275; 
for ad,P in(('X',X),('I',I)):
    Q=[Vector(((x-820.5)*olc,-(y-112)*olc)) for x,y in P]; m=len(Q); halk=[]
    for i in range(m):
        a,b,c=Q[i-1],Q[i],Q[(i+1)%m]; u=(a-b).normalized(); v=(c-b).normalized(); k=.022
        for t in(0,.25,.5,.75,1): halk.append((1-t)**2*(b+u*k)+2*t*(1-t)*b+t*t*(b+v*k))
    yol=sik(halk+[halk[0]],.02)[:-1]; boru('neon '+ad,[sar(p.x,p.y,.082) for p in yol],.0175,nlx,True)
    for i in range(0,len(yol),max(9,len(yol)//(7 if ad=='X' else 4))): p=sar(yol[i].x,yol[i].y,.06); silindir('ayak',p,(p.x,p.y,0),.010,.045,krom,12,.002)
kok.rotation_euler[2]=math.radians(9)
# ───────── zemin, ışık, kamera ─────────
if MOD=='zemin':
    me=bpy.data.meshes.new('zemin'); me.from_pydata([(-9,-9,-2.292),(9,-9,-2.292),(9,9,-2.292),(-9,9,-2.292)],[],[(0,1,2,3)]); m=M('zemin'); m.b.inputs['Base Color'].default_value=(.006,.008,.008,1); tc=m.n('ShaderNodeTexCoord').outputs['Object']; m.l(m.rng(m.noise(tc,2.6,6),.36,.66,.10,.34),m.b.inputs['Roughness']); obj(me,'zemin',m.m,par=False)
def alan(ad,konum,hedef,gx,gy,renk,guc,gor=True):
    l=bpy.data.lights.new(ad,'AREA'); l.shape='RECTANGLE'; l.size=gx; l.size_y=gy; l.color=renk; l.energy=guc; o=bpy.data.objects.new(ad,l); col.objects.link(o); o.location=konum; o.rotation_euler=(Vector(hedef)-Vector(konum)).to_track_quat('-Z','Y').to_euler(); return o
alan('ana',(-4.6,-6.2,5.2),(0,0,.3),2.4,3.6,(1,.975,.94),760)
alan('dolgu',(5.6,-5.6,1.4),(0,0,0),3.2,4.2,(.84,.94,1.),270)
alan('tepe',(0,.6,6.4),(0,0,0),4.0,2.4,(.95,1,.98),250)
alan('kontur sol',(-4.8,3.6,1.6),(0,0,.1),1.1,5.6,(.72,1.,.30),420)
alan('kontur sag',(4.8,3.6,1.6),(0,0,.1),1.1,5.6,(.25,.80,1.),460)
alan('serit sol',(-3.0,-5.2,.6),(0,0,.4),.22,4.6,(1,1,1),60); alan('serit sag',(3.3,-5.0,.5),(0,0,.4),.18,4.2,(.85,.97,1),46)
alan('alt',(0,-5.2,-2.0),(0,0,-.3),4.6,1.2,(.90,1.,.95),150)
# yansımalarda gerçek bir yer olsun: kameranın arkasında oyunun neon şehri
im=bpy.data.images.load(os.path.abspath('sehir.png')); m=M('sehir'); t=m.n('ShaderNodeTexImage',image=im); em=m.n('ShaderNodeEmission'); em.inputs[1].default_value=2.2; m.l(t.outputs[0],em.inputs[0]); m.l(em.outputs[0],m.out.inputs[0])
for s in(-1,1):
    me=bpy.data.meshes.new('sehir'); me.from_pydata([(-3,0,-6),(3,0,-6),(3,0,6),(-3,0,6)],[],[(0,1,2,3)]); uv=me.uv_layers.new(); 
    for i,c in enumerate([(0,0),(1,0),(1,1),(0,1)]): uv.data[i].uv=c
    o=obj(me,'sehir',m.m,False,False); o.location=(s*6.4,-10.5,2.); o.rotation_euler[2]=math.radians(-s*28); o.visible_camera=False; o.visible_shadow=False
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.010,.014,.016,1); w.node_tree.nodes['Background'].inputs[1].default_value=1.
c=bpy.data.cameras.new('k'); c.lens=86; c.sensor_width=36; co=bpy.data.objects.new('k',c); col.objects.link(co); co.location=(0,-13.0,2.75); hed=Vector((0,0,-.17)); co.rotation_euler=(hed-co.location).to_track_quat('-Z','Y').to_euler(); sc.camera=co; c.sensor_fit='HORIZONTAL'
c.lens=36/(2*math.tan(math.atan(2.45/13.3)))
sc.render.engine='CYCLES'; cy=sc.cycles; cy.device='CPU'; cy.samples=SPP; cy.use_adaptive_sampling=True; cy.adaptive_threshold=.012; cy.use_denoising=True; cy.denoiser='OPENIMAGEDENOISE'; cy.max_bounces=9; cy.glossy_bounces=6; cy.sample_clamp_indirect=6.; cy.caustics_reflective=False
sc.render.resolution_x=W; sc.render.resolution_y=H; sc.render.film_transparent=(MOD!='zemin'); sc.render.image_settings.file_format='OPEN_EXR'; sc.render.image_settings.color_depth='32'; sc.render.image_settings.color_mode='RGBA'; sc.render.filepath=os.path.abspath(OUT); sc.render.use_persistent_data=False
bpy.ops.render.render(write_still=True)
