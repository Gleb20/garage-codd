"""Poer interior, derived from the two owner-supplied 360 panoramas.

Run this module directly to rebuild the rectilinear references and small
switchgear atlas. The normal model build only needs the baked atlas.
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from api import SRC, CACHE, unit

PHOTO = SRC / 'cabin/controls.png'
QA = CACHE / 'cabin'
X, Y, Z = np.eye(3)
C = .045
VIEWS = [('dash',82,-16,91),('console',82,-57,75),('driver',3,-20,92),
         ('passenger',161,-20,92),('back',262,-11,94),('roof',82,32,104)]
# Atlas rectangle in px, followed by source rectangle in rectilinear view.
PATCHES = {
    'screen': ((4,4,363,193),'dash',(535,458,768,578)),
    'heat': ((4,198,256,316),'dash',(577,589,720,655)),
    'emblem': ((372,4,508,140),'dash',(296,506,384,594)),
    'left': ((265,198,381,272),'dash',(214,513,288,554)),
    'right': ((385,198,509,272),'dash',(404,512,466,553)),
    'shifter': ((4,325,204,413),'console',(590,170,700,221)),
    'keys': ((213,325,288,507),'console',(566,224,605,379)),
    'lights': ((300,326,508,407),'dash',(527,112,773,179)),
    'handle': ((300,424,508,505),'dash',(1145,527,1241,593)),
    'cluster': ((372,144,508,194),None,None),
}


def references(archive_path):
    import cv2, json
    from zipfile import ZipFile
    W,H=1300,875
    QA.mkdir(exist_ok=True,parents=True)
    y,x=np.mgrid[0:H,0:W]
    atlas=Image.new('RGB',(512,512),'#222732')
    with ZipFile(archive_path) as archive:
        for tag,tail in [('edited','из фотошопа/pickup.jpg'),('source','исходники/Пикап_салон_3.jpg')]:
            path=next(p for p in archive.namelist() if p.endswith(tail))
            im=cv2.imdecode(np.frombuffer(archive.read(path),np.uint8),1)
            out=[]
            for n,yaw,pitch,fov in VIEWS:
                yh,th,fo=np.radians([yaw,pitch,fov])
                w=W/(2*np.tan(fo/2))
                a,b=(x-W/2)/w,(H/2-y)/w
                z=np.cos(th)-b*np.sin(th)
                up=np.sin(th)+b*np.cos(th)
                tx=(np.arctan2(a,z)+yh)/(2*np.pi)*im.shape[1]
                ty=(.5-np.arctan2(up,np.hypot(a,z))/np.pi)*im.shape[0]
                r=cv2.remap(im,tx.astype(np.float32),ty.astype(np.float32),
                            cv2.INTER_LANCZOS4,borderMode=cv2.BORDER_WRAP)
                cv2.imwrite(str(QA/f'{tag}-{n}.jpg'),r,[cv2.IMWRITE_JPEG_QUALITY,94])
                out.append(cv2.resize(r,(630,424),interpolation=cv2.INTER_AREA))
                if tag=='edited':
                    frame=Image.fromarray(cv2.cvtColor(r,cv2.COLOR_BGR2RGB))
                    for (l,t,rr,bb),src,rect in PATCHES.values():
                        if src==n:
                            atlas.paste(frame.crop(rect).resize((rr-l,bb-t),Image.Resampling.LANCZOS),(l,t))
            sheet=np.vstack([np.hstack(out[q:q+2]) for q in range(0,6,2)])
            cv2.imwrite(str(QA/f'sheet-{int(tag=="source")}.jpg'),sheet)
    # The wheel obscures the dials in the panorama. Fill the binnacle with
    # restrained, drawn gauges rather than duplicating a second steering rim.
    d=ImageDraw.Draw(atlas)
    for cx in (404,476):
        cy=169
        d.ellipse((cx-22,cy-22,cx+22,cy+22),fill='#272C35',outline='#929AA4')
        for i,t in enumerate(np.linspace(-.20*np.pi,1.20*np.pi,23)):
            r=15 if i%2==0 else 17
            d.line((cx-r*np.cos(t),cy-r*np.sin(t),cx-19*np.cos(t),cy-19*np.sin(t)),
                   fill='#C0CAD1')
        d.line((cx-14,cy+8,cx,cy),fill='#D39679',width=2)
    atlas.save(QA/'controls.png')
    # Exposure brackets inform the palette. Raw rgb includes ambient light.
    samples={}
    for part,n,x,y in [('dash','dash',851,500),('dashboard reflection','dash',812,431),
                       ('steering','dash',306,595),('headrest','passenger',907,362),
                       ('seat','console',1001,412),('rear','back',491,542),
                       ('ceiling','roof',999,422),('console','console',632,656)]:
        samples[part]=dict(view=n,xy=[x,y],median_srgb=[
            np.median(np.asarray(Image.open(QA/f'{tag}-{n}.jpg'))[y-10:y+10,x-10:x+10],
                      axis=(0,1)).tolist() for tag in ('edited','source')])
    (QA/'calibration.json').write_text(json.dumps(dict(width=W,height=H,
        views_yaw_pitch_hfov=VIEWS,sample_order=['edited','source'],samples=samples),indent=2))


def cover():
    """Leather grain and thread paths in upholstery coordinates, unlit."""
    image=Image.new('RGB',(1024,1024),'#C98F64')
    d=ImageDraw.Draw(image)
    for k,color in enumerate(['#CF986F','#C78B60','#C6895A','#CA9068']):
        x,y=k%2*512,k//2*512
        d.rectangle((x,y,x+511,y+511),fill=color)
        for u in ([92,420] if k in (0,1) else [28,484]):
            d.line((x+u,y+1,x+u,y+510),fill='#8C573A',width=3)
            for v in range(5,505,7):
                d.line((x+u-6,y+v,x+u-6,y+v+3),fill='#F4C7A0',width=2)
                d.line((x+u+6,y+v,x+u+6,y+v+3),fill='#F4C7A0',width=2)
        for v in ([129,258,387] if k==0 else [174,335] if k==1 else []):
            d.line((x+92,y+v,x+420,y+v),fill='#835131',width=3)
            d.line((x+94,y+v+3,x+418,y+v+3),fill='#DBA77C')
    noise=np.random.default_rng(20261217).normal(0,2.1,(1024,1024,1))
    return Image.fromarray(np.clip(np.asarray(image)+noise,0,255).astype('uint8'))


def islands(pos,faces):
    """Deterministic labels from connected components, never from elevation."""
    idx={}
    roots=list(range(len(pos)))
    def root(i):
        while roots[i]!=i:
            roots[i]=roots[roots[i]]
            i=roots[i]
        return i
    for i,p in enumerate(pos):
        roots[i]=idx.setdefault(tuple(np.rint(p*1e5)),i)
    for a,b,c in faces:
        roots[root(a)]=roots[root(b)]=root(c)
    seeds={}
    return [seeds.setdefault(root(a),i) for i,(a,b,c) in enumerate(faces)]


def build(api,cab):
    rubber=api.mat('Cab • soft touch','262B31',.02,.52)
    dark=api.mat('Cab • charcoal leather','232124',.02,.46)
    floor=api.mat('Cab • floor','15181B',0,.78)
    roof=api.mat('Cab • warm grey liner','C2BAAF',0,.77)
    tan=api.mat('Cab • saddle bolsters','C68B60',0,.53)
    trim=api.mat('Cab • door trim','D29A72',0,.46)
    silver=api.mat('Cab • brushed aluminium','ABB1B6',.72,.29)
    gloss=api.mat('Cab • black lacquer','161A21',.20,.19)
    orange=api.mat('Cab • emergency bags','EA6029',0,.68)
    webbing=api.mat('Cab • belts','181E2A',0,.78)
    label=api.mat('Cab • first aid','118064',0,.64)
    hide=api.mat('Cab • stitched hide','FFFFFF',0,.53)
    api.texture(hide,cover())
    atlas=api.mat('Cab • Poer controls','FFFFFF',.15,.33)
    api.texture(atlas,Image.open(PHOTO))
    v,n,uv,f=api.source(15)
    seed=np.array(islands(v,f))
    assert len(seed)==1982 and len(set(seed))==30
    # Keep donor cabin envelope, its vents, instrument hood and mirror.
    # The donor tunnel was a flat prism obstructing the console.
    mats=np.full(len(f),rubber)
    mats[np.isin(seed,[0,5,13,16,20,31,73])]=roof
    mats[np.isin(seed,[3,15,135,156,208,1970,1974])]=floor
    mats[np.isin(seed,[7,61,102,363])]=gloss
    mats[seed==1960]=-1
    for m in set(mats):
        if m>=0: api.geo(cab,int(m),v,f[mats==m],n)

    target=cab
    def mesh(m,p,f,n=None,uv=None):
        api.geo(target,m,p,f,normals=n,uv=uv)

    # Trim returns on the A/B/C posts. The glass-facing edge comes from the
    # window outline, inset along the driver's sight line to retain its angle.
    # Only the inward face is drawn. No overlap with exterior paint.
    lining=api.mat('Cab • pillar lining','BEB7AD',0,.78,False)
    gasket=api.mat('Cab • window return','252A30',.02,.58,False)
    eye=np.array([.0447,1.5202,-.039])
    def ribbon(m,outer,inner):
        pp=np.array([q for pair in zip(outer,inner) for q in pair])
        ff=np.array([[j,j+1,j+2] for j in range(len(pp)-2)])
        a,b,c=pp[ff].transpose(1,0,2)
        flip=np.sum(np.cross(b-a,c-a)*(eye-a),axis=1)<0
        ff[flip]=ff[flip,::-1]
        mesh(m,eye+.917*(pp-eye),ff)
    for sign in (-1,1):
        def side(points):
            arr=np.array(points,float)
            arr[:,0]=.03967+sign*(arr[:,0]-.03967)
            return arr
        def lip(points):
            return eye+.926*(side(points)-eye)
        def finish(edge,core,material=lining):
            narrow=edge*.82+core*.18
            ribbon(gasket,edge,narrow)
            ribbon(material,narrow,core)
        # A-post and the mirror sail. Extend to the underside of the dash.
        front=lip([[.776,1.242,-1.166],[.767,1.284,-1.162],[.733,1.431,-1.003],
                   [.696,1.566,-.798],[.676,1.619,-.666],[.667,1.645,-.553]])
        shoulder=side([[.667,1.225,-1.208],[.671,1.293,-1.208],[.652,1.422,-1.108],
                       [.617,1.554,-.906],[.600,1.628,-.78],[.588,1.677,-.62]])
        finish(front,shoulder)
        foot=side([[.690,1.239,-1.123],[.690,1.27,-1.142],
                   [.688,1.424,-1.016],[.686,1.284,-.982],[.694,1.25,-.94]])
        ribbon(gasket,foot,foot+[sign*.052,-.007,0.])
        mesh(gasket,eye+.917*(foot-eye),[(0,1,2),(0,2,3),(0,3,4)] if sign<0 else
             [(2,1,0),(3,2,0),(4,3,0)])
        # Sill over the interior cards, B post, and both roof rails.
        forward=lip([[.776,1.242,-1.166],[.794,1.262,-.309],[.791,1.281,-.213]])
        rear=lip([[.821,1.275,-.022],[.817,1.287,.491],[.818,1.316,.603]])
        ribbon(gasket,np.vstack((forward,rear)),side([[.686,1.238,-1.214],
            [.717,1.243,-.370],[.692,1.25,-.217],[.666,1.232,-.032],
            [.683,1.245,.489],[.709,1.25,.629]]))
        ribbon(gasket,side([[.68,.707,-.26],[.673,.987,-.26],[.66,1.205,-.26]]),
                      side([[.709,.707,.14],[.71,.987,.14],[.71,1.205,.14]]))
        bp=lip([[.791,1.281,-.213],[.669,1.676,-.174]])
        br=lip([[.821,1.275,-.022],[.689,1.674,-.006]])
        finish(bp,br)
        roofline=np.vstack((front[-1],bp[1],br[1],lip([[.711,1.664,.593]])[0]))
        finish(roofline,side([[.567,1.659,-.727],[.57,1.68,-.166],
                              [.57,1.684,.006],[.56,1.66,.645]]))
        # Wide C-pillar and its lower section, tied into the parcel shelf.
        cp=lip([[.818,1.316,.603],[.792,1.403,.614],[.711,1.664,.593]])
        end=side([[.562,1.259,.747],[.565,1.422,.740],[.568,1.663,.715]])
        finish(cp,end)
        ribbon(gasket,[cp[0],end[0]],
               side([[.734,.71,.548],[.562,.71,.742]]))
        ribbon(gasket,[cp[0],side([[.734,.71,.548]])[0]],
               side([[.717,1.21,.443],[.702,.71,.448]]))
        ribbon(lining,end,side([[.524,1.259,.790],[.524,1.422,.803],[.524,1.663,.798]]))
    ribbon(lining,[[-.55,1.67,-.720],[-.568,1.69,-.169],[-.569,1.70,.22],[-.55,1.668,.73]],
                   [[.63,1.67,-.720],[.648,1.69,-.169],[.649,1.70,.22],[.63,1.668,.73]])

    # Door flange gaskets. Follow the short folded lips of the actual donor
    # strips rather than bridging the clear part of the window with polygons.
    outer,_,_,fac=api.source(5)
    flanges=[
        (2828,2842),(2878,2884),(2973,2976),(2984,2985),(3284,3288),(3293,3301),
        (3329,3333),(3574,3581),(3588,3591),(3854,3870),(3905,3910),(3914,3915),(4002,4003),
        (4101,4105),(4205,4206),(4303,4304),(4310,4317),(4322,4329),(4602,4609),
        (4357,4362),(4619,4621),(5004,5007),(5179,5182),(5282,5286),(5400,5402),(5542,5543),
        (5548,5550),(5562,5576),(5726,5752),(6664,6667),(6840,6843),(6945,6947),
        (7061,7063),(7207,7209),(7221,7235),(7383,7414)]
    faces=np.vstack([fac[i:j] for i,j in flanges])
    a,b,c=outer[faces].transpose(1,0,2)
    rev=np.sum(np.cross(b-a,c-a)*(eye-a),axis=1)<0
    faces[rev]=faces[rev,::-1]
    mesh(gasket,eye+.868*(outer-eye),faces)
    def prism(m,p,d):
        p=np.array(p)
        if np.cross(p[1]-p[0],p[2]-p[0])@d<0:p=p[::-1]
        k=len(p)
        faces=[]
        for i in range(k):
            j=(i+1)%k
            faces += [(i,j,k+i),(k+i,j,k+j)]
        for i in range(1,k-1):
            faces += [(0,i+1,i),(k,i+k,i+k+1)]
        mesh(m,np.vstack([p,p+d]),faces)
    def box(m,c,w,h,d,base=(X,Y,Z),bevel=0):
        u,t,b=base
        w,h=w/2,h/2
        e=bevel
        shape=[(-w,-h),(w,-h),(w,h),(-w,h)] if not e else [
            (-w+e,-h),(w-e,-h),(w,-h+e),(w,h-e),(w-e,h),(-w+e,h),(-w,h-e),(-w,-h+e)]
        prism(m,[np.asarray(c)+x*u+y*t-d*b/2 for x,y in shape],d*b)
    def cyl(m,p,q,r,k=10):
        p,q=np.asarray(p),np.asarray(q)
        d=unit(q-p)
        u=unit(np.cross(d,X if abs(d[0])<.9 else Y))
        t=np.cross(d,u)
        prism(m,[p+r*(u*np.cos(a)+t*np.sin(a)) for a in np.arange(k)*2*np.pi/k],q-p)
    def photo(key,c,u,t,k=0):
        x,y,r,b=PATCHES[key][0]
        xy=np.array([[-1,-1],[1,-1],[1,1],[-1,1]])
        if k:
            a=np.arange(k)*2*np.pi/k
            xy=np.column_stack([np.cos(a),np.sin(a)])
        uv=(np.array([x+r,b+y])+xy*np.array([r-x-2,y-b+2]))/1024
        mesh(atlas,[np.array(c)+i*u*.5+j*t*.5 for i,j in xy],
             [(0,i,i+1) for i in range(1,len(xy)-1)],uv=uv)

    def pad(start,end,up,width,thick,style,material=tan):
        # Shared rings keep the piping, cushion channels and bolsters aligned.
        start,end=np.array(start),np.array(end)
        s=unit(end-start)
        normal=unit(np.cross(s,X))
        assert np.dot(normal,up)>.9
        if style in (0,1):
            section=[(-1,-.28),(-.94,.09),(-.78,.21),(-.64,.035),(-.61,0),
                     (0,.018),(.61,0),(.64,.035),(.78,.21),(.94,.09),(1,-.28)]
            lines=[(0,.84,-.25),(.056,.96,-.065),(.14,1,0),(.25,1,-.016),
                   (.38,1,.025),(.50,.995,-.016),(.64,.98,.02),(.755,.96,-.014),
                   (.9,.90,0),(1,.79,-.205)]
            if style==1:
                lines=[(0,.86,-.23),(.08,.99,-.01),(.28,1,.04),(.34,1,-.01),
                       (.47,.96,.01),(.65,.94,-.01),(.78,.89,.02),(.91,.84,0),(1,.67,-.22)]
        else:
            section=[(-1,-.31),(-.92,-.10),(-.7,0),(0,.035),(.7,0),(.92,-.10),(1,-.31)]
            lines=[(0,.8,-.25),(.1,.98,-.055),(.27,1,0),(.78,.97,0),(.94,.91,-.07),(1,.76,-.22)]
        edge=len(section)-1
        section+=[(.95,-.76),(.74,-.98),(0,-1),(-.74,-.98),(-.95,-.76)]
        ring=len(section)
        P=[];U=[];skin=[];shell=[]
        for i,(t,w,h) in enumerate(lines):
            for j,(u,vv) in enumerate(section):
                a=t*(end-start)+start
                depth=vv+h if j<=edge else vv
                P.append(a+u*w*width*.5*X+normal*depth*thick)
                U.append(((style%2*512+7+(u+1)*249)/1024,
                          (style//2*512+7+t*498)/1024))
                if i==0:continue
                a=(i-1)*ring+j;b=(i-1)*ring+(j+1)%ring
                group=skin if j<edge else shell
                group.extend([(a,a+ring,b),(b,a+ring,b+ring)])
        P=np.array(P)
        N=np.zeros_like(P)
        ff=np.array(skin+shell)
        a,b,c=P[ff].transpose(1,0,2)
        fn=unit(np.cross(b-a,c-a))
        for col in ff.T:np.add.at(N,col,fn)
        mesh(hide if material==tan else material,P,skin,unit(N),U if material==tan else None)
        mesh(dark,P,shell,unit(N))
        for i in (0,len(lines)-1):
            # Split the end caps along the actual leather/shell edge.
            r=P[i*ring:(i+1)*ring]
            front=r[:edge+1]
            back=np.vstack([r[edge:],r[0]])
            for m,strip in ((material,front),(dark,back)):
                mid=(strip[0]+strip[-1])*.5
                fs=np.array([[len(strip),j,j+1] for j in range(len(strip)-1)])
                mesh(m,np.vstack([strip,mid]),fs if i==0 else fs[:,::-1])
    def headrest(x,z):
        for dx in (-.072,.072):
            cyl(silver,(x+dx,1.255,z-.022),(x+dx,1.379,z),.008,8)
            cyl(dark,(x+dx,1.267,z-.018),(x+dx,1.302,z-.012),.023,8)
        pad([x,1.319,z-.069],[x,1.509,z-.05],-Z,.238,.126,2)

    # Factory two-tone seats. Black shells and exposed posts replace the
    # joined donor blocks. Spacing follows the GWM seat and pedal centres.
    for x in (-.305,.397):
        box(floor,(x,.687,-.487),.431,.185,.469,bevel=.031)
        pad([x,.833,-.793],[x,.810,-.268],Y,.481,.106,0)
        pad([x,.80,-.358],[x,1.303,-.198],-Z,.488,.134,1)
        headrest(x,-.133)
        s=np.sign(x-C)
        box(rubber,(x-s*.223,.826,-.346),.026,.080,.047)
        box(orange,(x-s*.223,.865,-.346),.022,.009,.038)
    box(floor,(C,.689,.47),1.20,.195,.526,bevel=.045)
    for s in (-1,1):
        x=C+s*.382
        pad([x,.836,.157],[x,.812,.602],Y,.484,.118,0)
        pad([x,.80,.487],[x,1.316,.614],-Z,.486,.112,1)
        headrest(x,.657)
    pad([C,.832,.165],[C,.806,.603],Y,.373,.108,3,dark)
    pad([C,.80,.482],[C,1.318,.61],-Z,.407,.106,3,dark)
    box(floor,(C,.59,-.517),1.344,.028,1.395)
    box(floor,(C,.752,-1.114),1.344,.329,.046)

    # Upper and lower dashboard panels meet at the horizontal chrome strip.
    slope=unit(Y-.206*Z)
    face=unit(np.cross(X,slope))
    panel=(X,slope,face)
    p=np.array([C,1.203,-.917])
    box(rubber,p-.027*face,.320,.187,.055,panel,.012)
    box(silver,p,.311,.175,.010,panel,.009)
    photo('screen',p+.0058*face,.303*X,.166*slope)
    box(gloss,p+.007*face,.180,.100,.004,panel,.006)
    box(rubber,(-.302,1.232,-.969),.345,.169,.054,panel,.031)
    photo('cluster',(-.302,1.232,-.940),.318*X,.134*slope)
    p=np.array([C,1.061,-.868])
    box(gloss,p-.024*face,.222,.121,.061,panel,.012)
    photo('heat',p+.0068*face,.204*X,.095*slope)
    for s in (-1,1):
        knob=p+.011*face+s*.073*X+.014*slope
        cyl(silver,knob-.006*face,knob+.003*face,.017,12)
        cyl(rubber,knob+.003*face,knob+.005*face,.014,12)
    box(trim,(.443,1.197,-.982),.484,.162,.085,panel,.023)
    box(silver,(.448,1.144,-.923),.44,.015,.011,panel,.006)
    box(tan,(.44,1.212,-.942),.452,.002,.006,panel)
    for x in (-.559,.606):
        q=np.array([x,1.207,-.927])
        box(silver,q,.122,.084,.013,panel,.016)
        box(gloss,q+.007*face,.112,.075,.006,panel,.011)
        for h in np.arange(-2,3)*.011:
            box(rubber,q+.012*face+h*slope,.096,.0035,.007,panel)
    # GWM wheel, circular padded rim, twin switch packs and the photographed badge.
    p=np.array([-.304,1.218,-.735])
    tilt=unit(Y-.359*Z)
    driver=np.cross(X,tilt)
    # Колонка вместе с торцевой крышкой остаётся в Cabin.
    cyl(rubber,p-.325*driver,p,.055,12)
    target=api.node('SteeringWheel',parent=cab,pos=p)
    api.g['nodes'][target]['extras']={'axis':driver.tolist(),'ratio':15}
    P=[];N=[];F=[]
    for i,angle in enumerate(np.arange(36)*2*np.pi/36):
        radial=np.cos(angle)*X+np.sin(angle)*tilt
        for j,t in enumerate(np.arange(7)*2*np.pi/7):
            normal=np.cos(t)*radial+np.sin(t)*driver
            P.append(p+.165*radial+.0175*normal)
            N.append(normal)
            k=i*7+j; l=i*7+(j+1)%7
            F.extend([(k,(k+7)%252,l),(l,(k+7)%252,(l+7)%252)])
    mesh(dark,P,F,N)
    cyl(rubber,p-.02*driver,p+.028*driver,.072,16)
    cyl(silver,p+.027*driver,p+.031*driver,.055,16)
    photo('emblem',p+.032*driver,.106*X,.106*tilt,16)
    for s in (-1,1):
        p0=p+s*.109*X
        box(silver,p0,.103,.057,.024,(X,tilt,driver),.01)
        photo('left' if s<0 else 'right',p0+.013*driver,.079*X,.045*tilt)
        axis=unit(-tilt+s*.63*X)
        box(rubber,p+.097*axis,.027,.144,.024,(np.cross(axis,driver),axis,driver))

    target=cab
    # Transmission tunnel, top-mounted switch block and twin cup recesses.
    box(rubber,(C,.731,-.555),.186,.272,.949,bevel=.020)
    box(gloss,(C,.873,-.659),.183,.029,.383)
    for s in (-1,1):
        box(silver,(C+s*.094,.875,-.595),.009,.022,.535)
    box(rubber,(C,.941,-.852),.177,.153,.083,panel,.008)
    box(silver,(C,.892,-.694),.086,.011,.120)
    box(dark,(C,.907,-.694),.069,.03,.100)
    box(silver,(C,.955,-.703),.025,.084,.043)
    box(dark,(C,1.003,-.707),.111,.05,.058,bevel=.014)
    photo('shifter',(C,1.003,-.677),.098*X,.042*Y)
    photo('keys',(C-.061,.889,-.645),.038*X,-.170*Z)
    cyl(silver,(C,.886,-.548),(C,.909,-.548),.033,16)
    cyl(gloss,(C,.908,-.548),(C,.914,-.548),.026,16)
    for x in (C-.045,C+.045):
        cyl(silver,(x,.863,-.411),(x,.873,-.411),.043,14)
        cyl(floor,(x,.872,-.411),(x,.875,-.411),.039,14)
    box(rubber,(C,.876,-.202),.197,.084,.258,bevel=.024)
    pad([C,.944,-.329],[C,.944,-.069],Y,.193,.069,3)

    # Inset arm pads sit on the door cards, not the structural pillars.
    for s in (-1,1):
        inside=-s*X
        for z,width,offset in ((-.608,.562,.677),(.287,.395,.624)):
            x=C+s*offset
            plate=(s*Z,Y,inside)
            q=np.array([x,1.043,z])
            box(trim,q-.023*inside,width,.161,.064,plate,.034)
            box(tan,q+.023*inside-.064*Y+.031*Z,width*.76,.052,.082,plate,.016)
            box(rubber,q+.012*inside-.008*Y-.31*width*Z,.105,.069,.083,plate,.014)
            h=q+.135*Y-.147*width*Z
            box(silver,h-.012*inside,.173,.06,.044,plate,.013)
            photo('handle',h+.011*inside,.158*s*Z,.053*Y)
        # Belt over B pillar.
        z=-.076
        x=C+s*.623
        box(webbing,(x,1.247,z),.009,.45,.048)
        box(rubber,(x,1.473,z),.039,.044,.074,bevel=.010)
        box(silver,(x,1.177,z),.016,.031,.053)
        box(roof,(C+.296*s,1.635,-.744),.319,.043,.144,panel,.012)
    box(roof,(C,1.634,-.714),.18,.075,.157,bevel=.013)
    photo('lights',(C,1.596,-.715),.167*X,.075*Z)
    box(gloss,(C,1.575,-.746),.161,.041,.009,bevel=.008)
    box(silver,(C,1.573,-.740),.148,.033,.005,bevel=.006)

    # Two hanging medical bags on the rear seats, as in the 360 sweep.
    for s in (-1,1):
        p=np.array([C+s*.382,1.130,.451])
        for dx in (-.073,.073):
            a=p+dx*X+.079*Y
            b=np.array([p[0]+dx,1.326,.62])
            axis=unit(b-a)
            box(webbing,(a+b)*.5,.023,np.linalg.norm(b-a),.008,(X,axis,np.cross(X,axis)))
        box(webbing,p,.277,.167,.098,bevel=.025)
        box(orange,p-.039*Z+.018*Y,.272,.116,.061,bevel=.020)
        box(silver,p-.052*Z-.055*Y,.25,.013,.008)
        q=p-.072*Z-.033*Y
        box(label,q,.045,.045,.009)
        box(roof,q-.006*Z,.026,.008,.004)
        box(roof,q-.006*Z,.008,.026,.004)


if __name__=='__main__':
    import argparse
    parser = argparse.ArgumentParser(description='Rebuild reference views under .cache/poer/cabin')
    parser.add_argument('archive', type=Path, help='Photo ZIP containing both 360 panoramas')
    references(parser.parse_args().archive)
