from api import *
from topology import simplify,display_part
import argparse

parser = argparse.ArgumentParser(description='Build a candidate in .cache/poer. Keep the published GLB untouched.')
parser.add_argument('--partial', action='store_true', help='Draft with placeholder wheels and no cargo')
parser.add_argument('--bare', action='store_true', help='Draft without equipment')
args = parser.parse_args()
CACHE.mkdir(parents=True, exist_ok=True)
subprocess.run([NODE, TOOLS/'paint.mjs'], check=True)
patrol=json.loads((TOOLS.parent/'materials/patrol.json').read_text())
a=API()
g=a.g
def material(i):return g['materials'][i]
def emit(i,col,power):
    m=material(i);m['emissiveFactor']=col
    m.setdefault('extensions',{})['KHR_materials_emissive_strength']={'emissiveStrength':power}
def glaze(i,alpha):
    m=material(i);m['alphaMode']='BLEND';m['pbrMetallicRoughness']['baseColorFactor'][3]=alpha
def hide(i):g['nodes'][i]['scale']=[0,0,0]
def atlas_mat(name,metal,rough):
    i=a.mat(name,'ffffff',metal,rough)
    m=material(i)
    for k,j in [('baseColorTexture',1),('metallicRoughnessTexture',2),('normalTexture',0)]:
        obj=m if j==0 else m['pbrMetallicRoughness'];obj[k]=dict(index=j)
    return i
def simple_tex(name,idx,metal=0,rough=.4):
    i=a.mat(name,'ffffff',metal,rough)
    material(i)['pbrMetallicRoughness']['baseColorTexture']=dict(index=idx)
    return i
paint=a.mat('Patrol • gloss vinyl','ffffff',1,1)
a.texture(paint,Image.open(CACHE/'normal.png'),'normalTexture')
a.texture(paint,Image.open(CACHE/'livery.png'))
a.texture(paint,Image.open(CACHE/'orm.png'),'metallicRoughnessTexture')
material(paint)['extensions']={'KHR_materials_clearcoat':patrol['clearcoat']}
trim=atlas_mat('Trim • graphite & chrome',.93,1)
for material_id in (paint,trim):
    material(material_id)['occlusionTexture']=dict(index=2)
windows=a.mat('Solar glass','344754',.08,.115,True);glaze(windows,.45)
lens=a.mat('Optical polycarbonate','c0d8e6',.06,.12,True);glaze(lens,.145)
mirror=a.mat('Mirror silver','bdcbd0',.98,.08)
letter=a.mat('Windscreen • patrol','ffffff',0,.52)
# Надпись занимает строки 451–513. Срез выровнен по 32 пикселям для mip-уровней.
markings=Image.open(CACHE/'markings.png')
strip_y,strip_h=416,128
a.texture(letter,markings.crop((0,strip_y,markings.width,strip_y+strip_h)),alpha=True)
rear=simple_tex('Rear lens',1,.15,.19)
head=a.mat('Reflector • cold chrome','65727c',.85,.245)
beam=a.mat('Lamp • 5100K','f4fcff',.1,.22);emit(beam,[.79,.925,1],11)
tail=simple_tex('Tail • running lights',1,0,.2);emit(tail,[1,.68,.64],4);material(tail)['emissiveTexture']={'index':1}
matte=a.mat('Cab • trim','212932',.04,.58)
amber=a.mat('Beacon • amber diffuser','ee8216',.17,.23)
flash=a.mat('Beacon • signal','ff990e',.05,.2);emit(flash,[1,.255,.004],8.0)
board=a.mat('Display • 50 frames','010101',0,1)
a.texture(board,Image.open(SRC/'textures/LED-warning-128.png'),'emissiveTexture')
emit(board,[1,1,1],2.65)
material(board)['extensions']['KHR_materials_specular']={'specularFactor':0}
body=a.node('Body');glass=a.node('Glass');cab=a.node('Cabin')
optics=a.node('Headlamps');rearOpt=a.node('RearLamps')
lights=a.node('HeadlightsOn');hide(lights)
a.anim('Headlights',lights,'scale',[0,.12,.32],[[0]*3,[1]*3,[1]*3],'STEP')
partial=args.partial
if partial:assign={}
else:
    import cargo,equipment,wheels
    assign=cargo.build(a)
    wheels.build(a)
    if not args.bare: equipment.build(a)
from front import Front
import cabin
front=Front(a,body)
cabin.build(a,cab)
if not partial: wheels.steering(a)
lid_extras=[]
for i in range(16):
    if i in (12,15): continue  # authored by cabin.build
    v,n,uv,f=a.source(i)
    if i==3 and not partial: wheels.clearance(v)
    idx=np.arange(len(f))
    nodes=np.array(assign.get(i,np.zeros(len(f),int)),int)
    c=v[f].mean(axis=1)
    nodes[nodes==0]=body
    mats=np.full(len(f),paint if i in (0,5) else trim,int)
    if i==5:nodes[7949:10149]=-1 # Four stationary donor wheel faces and hubs.
    if i in (0,13):
        # The two forward latch plates in the archive were left floating when the sign was raised.
        pick=slice(1068,1100) if i==0 else slice(0,12)
        lid_extras.append((v,n,uv,f[pick],mats[pick.start]))
        nodes[pick]=-1
    if i==1:mats[:]=matte
    if i==2:
        mats[:]=windows;nodes[:]=glass
        use=((idx>=274)&(idx<1634))|((idx>=1694)&(idx<1716))|((idx>=1730)&(idx<1752))
        mats[use]=lens; nodes[use&(c[:,2]<-2)]=optics
    if i==3:
        # Projector surrounds and grille inserts.
        nodes[3719:4116]=optics
        # The donor paints door gaps with a bright metal texel. Use the actual seam ribbons.
        for first,end in [(4358,4422),(4630,4756),(4868,4930)]:
            mats[first:end]=matte
            seam=np.unique(f[first:end])
            v[seam,0]+=np.sign(v[seam,0])*.00085
        mats[4930:5754]=paint
    if i in (4,7,8):
        mats[:]=rear if i==8 else head;nodes[:]=rearOpt if i==8 else optics
        off=np.array([0,0,.0018 if i==8 else -.0018])
        a.geo(lights,tail if i==8 else beam,v+off,f,n,uv if i==8 else None)
    # Одна карта с полями. Спереди ось X направлена влево от зрителя.
    if i in (0,9):
        rng=slice(750,752) if i==0 else slice(2874,2896)
        ip=np.unique(f[rng])
        xy=v[ip,:2]
        uv[ip]=.001+.998*(xy.max(0)-xy)/np.ptp(xy,axis=0)
        if i==0:uv[ip,0]=1-uv[ip,0]
        plate=patrol['plate']
        m=a.mat('Plate • '+('rear' if i==0 else 'front'),'ffffff',
                plate['metallicFactor'],plate['roughnessFactor'])
        a.texture(m,Image.open(CACHE/'plate.png'))
        mats[rng]=m
    if i==10:mats[:]=mirror
    if i==11:mats[:]=letter
    front.adjust(i,v,n,uv,f,nodes,mats)
    for node,m in set(zip(nodes.tolist(),mats.tolist())):
        if node<0:continue
        faces=f[(nodes==node)&(mats==m)]
        uv0=uv if "baseColorTexture" in material(m)["pbrMetallicRoughness"] else None
        reduced=simplify(v,n,uv0,faces)
        if m==letter:
            # Упрощение использует исходный масштаб UV. Меняем только V готовой сетки.
            rows=uv0[:,1]*markings.height-strip_y
            if rows.min()<30 or rows.max()>strip_h-30:
                raise ValueError('Проверьте поля надписи на лобовом стекле')
            uv0=uv0.copy()
            uv0[:,1]=rows/strip_h
        if len(reduced)!=len(faces):print('Dissolve',i,g['nodes'][node]['name'],len(faces)-len(reduced))
        a.geo(node,m,v,reduced,n,uv0)
if partial:
    tire=a.mat('Placeholder rubber','212121',0,.69)
    for i in range(13,17):
        v,n,uv,f=a.source(0,i);a.geo(a.node('WheelSpin_'+str(i)),tire,v,f,n)
# Convert the animated donor back to metric units. Shell and rams are already baked in scene space.
source=a.src['nodes']
s=source[0]['scale'][0];offset=np.array(source[0]['translation'])
ids={};mmap={0:paint,31:board}
for i in range(32,37):
    mmap[i]=len(g['materials']);g['materials'].append(a.src['materials'][i])
for i in [86,82,84,94,96,*range(29,82),83,85,87,88,89,90,91,92,93,95]:
    ob=source[i];parent=next((k for k in ids if i in source[k].get('children',[])),None)
    pos=np.array(ob.get('translation',[0,0,0]))/s+(a.pivots[ids[parent]] if parent else -offset/s)
    name='LED_%02d'%(i-29) if i<79 else {85:'DisplayCover',86:'DisplayHinge',87:'DisplayBase'}.get(i,'DisplayPart_'+str(i))
    node=ids[i]=a.node(name,ids.get(parent),pos)
    if 'rotation' in ob:g['nodes'][node]['rotation']=ob['rotation']
    if i<79:
        hide(node)
        start=(i-29)/25;end=(i-28)/25
        times=[start,end];values=[[1]*3,[0]*3]
        if start>0:times.insert(0,0);values.insert(0,[0]*3)
        if end<2:times.append(2);values.append([0]*3)
        a.anim('Warning',node,'scale',times,values,'STEP')
    if 'mesh' in ob:
        for j,p in enumerate(a.src['meshes'][ob['mesh']]['primitives']):
            v,n,uv,f=a.source(j,ob['mesh'])
            if i in (79,80,81,83,88,89,90,91,92,93,95):
                v,n,uv,f=display_part(i,v)
            a.geo(node,mmap[p['material']],v/s+pos,f,n,uv if p['material'] in [0,31] else None)
for v,n,uv,f,m in lid_extras:a.geo(ids[86],m,v,f,n,uv)
for ch in a.src['animations'][0]['channels'][:5]:
    sp=a.src['animations'][0]['samplers'][ch['sampler']]
    a.anim('Display',ids[ch['target']['node']],'rotation',np.arange(37)/24,a.read(sp['output'])[10:47])
beacons=a.node('BeaconLenses');blink={}
for i in range(1,13):
    v,n,uv,f=a.source(0,i);a.geo(beacons,amber if i>10 else trim,v,f,n,uv if i<=10 else None)
    j=i+16
    sp=a.src['animations'][1]['samplers'][j-17]
    if sp['input'] not in blink:
        node=blink[sp['input']]=a.node('BeaconFlash_'+str(len(blink)));hide(node)
        a.anim('Beacons',node,'scale',a.read(sp['input']),np.rint(a.read(sp['output'])/s),'STEP')
    v,n,uv,f=a.source(0,j);a.geo(blink[sp['input']],flash,v,f,n)
if not partial:
    import ao
    (CACHE/'occlusion.json').write_text(json.dumps(ao.apply(a),indent=2))
a.save(CACHE/('Poer-draft.glb' if partial or args.bare else 'Poer.glb'))
