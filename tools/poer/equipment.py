"""Poer road service kit. Raw glTF metres, relative to the centreline.

References: IMG_2735..2743 in the owner's archive. The accessories behind
the rack and the inward-facing parts are reconstructed to fit the bed.
All pieces below use vertex tints on shared PBR materials. The small atlas
is drawn from scratch, including the rack perforation and gauge faces.
"""
from functools import lru_cache
from math import cos, sin, pi
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from api import linear, unit

X, Y, Z = np.eye(3)
ORIGIN = X * .0397
BLACK, RUBBER, GUN, SILVER = '181d22', '2b3036', '545d65', 'c5cace'
GREEN, DARK_GREEN, RED, BLUE = '4ca633', '367929', 'd62c20', '135ad5'
WHITE, YELLOW, ORANGE = 'f4f4ed', 'fbcd31', 'ff5216'


def graphics():
    tex = Image.new("RGBA", (1024, 1024), '#bfc6cc')
    draw = ImageDraw.Draw(tex)
    # Punched sheet with dark recess and bright lower edge.
    for y in range(60, 565, 36):
        for x in range(55, 985, 36):
            draw.ellipse((x-8, y-8, x+8, y+8), fill='#e8ebee')
            draw.ellipse((x-8, y-9, x+8, y+6), fill='#53575c')
            draw.ellipse((x-6, y-6, x+6, y+6), fill=(0, 0, 0, 0))

    def text(x, y, value, size, color='#f3f5f6'):
        fonts = ['/System/Library/Fonts/Supplemental/Arial Black.ttf',
                 '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']
        font = next((ImageFont.truetype(f, size) for f in fonts if Path(f).is_file()),
                    ImageFont.load_default(size))
        draw.text((x, y), value, font=font, fill=color, anchor='mm')

    draw.rectangle((0,600,511,744), fill='#15181c')
    draw.rectangle((16,718,495,729), fill='#f2632e')
    text(255,658,'GIGANT',92)
    draw.rectangle((535,600,766,744), fill='#232629')
    text(650,668,'3 HP',63)
    for i, t in enumerate(('2.5 t', '50 t', 'AVS', 'ОП-4')):
        u = 256*i
        draw.rectangle((u,776,u+255,1023), fill='#e7e7e5')
        draw.rectangle((u,776,u+255,847), fill='#2c323b')
        draw.rectangle((u,989,u+255,1001), fill='#d82315')
        text(u+128,810,t,50)
        for j in range(7):
            draw.rectangle((u+21,865+j*16,u+228-(j*51)%59,870+j*16), fill='#666a6e')
    draw.rectangle((792,590,1023,753), fill='#eceee9')
    for i in range(-9, 10):
        a = i * .235
        for r in range(48 if i%2 else 43, 55):
            x, y = 908 + r * sin(a), 674 - r * cos(a)
            draw.rectangle((x,y,x+2,y+2), fill='#1b1b1c' if i < 6 else '#db1614')
    draw.line((894,687,938,644), fill='#bf301f', width=6)
    draw.ellipse((901,667,915,681), fill='#17191b')
    return tex


@lru_cache(None)
def rgb(code):
    return np.array(linear(code))


@lru_cache(None)
def rings(n):
    j = np.arange(n)
    k = (j+1) % n
    return np.vstack([np.column_stack([j,k,k+n]),np.column_stack([j,k+n,j+n])])


def fan(n):
    return [(0, i, i+1) for i in range(1,n-1)]


def axes(axis):
    a = unit(np.asarray(axis,float))
    u = unit(np.cross(a, Y if abs(a[1])<.9 else Z))
    return u, np.cross(a, u), a


class Kit:
    def __init__(self, api):
        self.api = api
        self.plastic = api.mat('Kit • polymer and enamel','ffffff',.08,.38,False)
        self.steel = api.mat('Kit • satin steel','ffffff',.74,.275,False)
        self.label = api.mat('Kit • markings','ffffff',.06,.5,False)
        self.sheet = api.mat('Kit • perforated steel','ffffff',.72,.295,True)
        atlas = graphics()
        api.texture(self.sheet, atlas, alpha=True)
        api.texture(self.label, atlas)

    def mesh(self, verts, faces, tint, normals=None, metal=False):
        self.api.geo(self.node, self.steel if metal else self.plastic,
                     ORIGIN + np.asarray(verts), faces, normals=normals,
                     colors=np.repeat(rgb(tint)[None,:],len(verts),axis=0))

    def decal(self, center, width, height, region, corners=None):
        """Width and height are full 3D vectors, pointing right and up."""
        c = center
        if corners is None:
            v = [c-width/2-height/2,c+width/2-height/2,c+width/2+height/2,c-width/2+height/2]
            x,y,r,b = region
            uv = np.array([(x,b),(r,b),(r,y),(x,y)])/1024
        else:
            v = np.array(corners)
            uv = np.column_stack([.5+v[:,0]/width,.285-(v[:,1]-height)/width])
        self.api.geo(self.node,self.sheet if corners is not None else self.label,
                     ORIGIN + np.asarray(v),fan(len(v)),uv=uv)

    def block(self, p, size, tint, bevel=0, metal=False, basis=None):
        w,h,d = np.asarray(size)*.5
        b = bevel
        # Shallow three-axis edge break by trimming the two end caps.
        if b:
            sections = [(-d,w-b,h-b),(-d+b,w,h),(d-b,w,h),(d,w-b,h-b)]
        else:
            sections = [(-d,w,h),(d,w,h)]
        verts = []
        for z,x,y in sections:
            verts.extend([(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)])
        faces = [(0,2,1),(0,3,2)]
        for i in range(len(sections)-1):
            faces.extend(rings(4)+4*i)
        faces.extend(np.asarray(fan(4))+len(verts)-4)
        verts = np.array(verts)
        if basis is not None:
            verts = verts @ np.array(basis)
        self.mesh(verts+p,faces,tint,metal=metal)

    def turned(self,p,axis,profile,tint,n=12,metal=False,caps=True):
        """Lathe. Preserve crisp shoulder rings and smooth the curved walls."""
        u,v,w = axes(axis)
        a = np.arange(n)[:,None]*(2*pi/n)
        radial = np.cos(a)*u+np.sin(a)*v
        for i, ((z,r),(q,s)) in enumerate(zip(profile,profile[1:])):
            ring = np.vstack([p+z*w+r*radial,p+q*w+s*radial])
            norm = unit((q-z)*radial+(r-s)*w)
            color = tint if isinstance(tint,str) else tint[i]
            self.mesh(ring,rings(n),color,np.vstack([norm,norm]),metal)
            if caps and i==0:
                self.mesh(ring[:n],np.array(fan(n))[:,::-1],color,metal=metal)
            if caps and i==len(profile)-2:
                self.mesh(ring[n:],fan(n),color,metal=metal)

    def cyl(self,a,b,r,tint,n=10,metal=False,caps=True):
        self.turned(a,np.subtract(b,a),[(0,r),(np.linalg.norm(np.subtract(b,a)),r)],tint,n,metal,caps)

    def wire(self,points,r,tint,n=6,metal=False):
        """Small hoses, rods and handles with parallel-transported sections."""
        p = np.array(points,float)
        dirs = unit(np.diff(p,axis=0))
        tangents = unit(np.vstack((dirs[0], dirs[1:]+dirs[:-1], dirs[-1])))
        u = axes(tangents[0])[0]
        a = np.arange(n)[:,None]*2*pi/n
        normals = []
        for t in tangents:
            v = unit(np.cross(t,u))
            u = np.cross(v,t)
            normals.append(np.cos(a)*u+np.sin(a)*v)
        ring = p[:,None,:]+np.asarray(normals)*r
        faces = np.vstack([rings(n)+i*n for i in range(len(points)-1)])
        self.mesh(ring.reshape(-1,3),faces,tint,np.vstack(normals),metal)

    def cones(self):
        # Five square feet, individually nested. The reflective bands are
        # separate vertex tints; the small open mouth is recessed.
        axis = unit(-X+.242*Y)
        p = np.array([.043,1.06472,2.127])
        self.turned(p,axis,[(0,.135),(.105,.114),(.183,.0985),(.27,.081),(.342,.067),
                           (.413,.053),(.474,.041),(.534,.029),(.537,.028),(.537,.022),(.49,.022)],
                    [ORANGE,WHITE,ORANGE,WHITE,ORANGE,WHITE,ORANGE,ORANGE,ORANGE,'a92a09'],20,caps=False)
        self.cyl(p+.489*axis,p+.491*axis,.022,'481808',12)
        # Chamfered, slightly rounded-square outer feet around a circular throat.
        t=np.arange(16)[:,None]*pi/8
        radial=np.cos(t)*Z+np.sin(t)*np.cross(axis,Z)
        square=radial/np.maximum(np.abs(np.cos(t)),np.abs(np.sin(t)))
        square[2::4]*=.91
        for i in range(5):
            c=p+.0505*i*X
            if i:
                self.turned(c,axis,[(0,.135),(.053,.124)],'f44912',16,caps=False)
            bands=[c+.116*radial,c+.157*square,c-.009*axis+.157*square,c-.009*axis+.117*radial]
            for j,color in enumerate(['fd5419','ee410e','d23d10']):
                self.mesh(np.vstack(bands[j:j+2]),rings(16)[:,::-1],color)
        self.turned(c,axis,[(.055,.078),(.045,.100),(-.009,.117)],['b02f0f','c53b14'],16,caps=False)
        self.mesh(c+.055*axis+.078*radial,np.asarray(fan(16))[:,::-1],'82220d')

    def channels(self):
        # Folded metal holders for the two horizontal red pressure bottles.
        for side in (-1,1):
            x = side*.425
            c = np.array([x,1.026,2.031])
            basis = (unit(X+Y),unit(Y-X),Z)
            for vec in (basis[0],basis[1]):
                for sign in (-1,1):
                    self.block(c+sign*.076*vec, (.153,.003,.50) if vec is basis[1] else (.003,.153,.50),
                               SILVER,metal=True,basis=basis)
            self.block((x,.931,2.031),(.144,.041,.495),GUN,metal=True)
            self.turned(c,Z,[(-.246,.048),(-.234,.065),(.170,.065),(.197,.058),(.214,.035),(.216,.014)],RED,12)
            self.cyl(c+.215*Z,c+.239*Z,.014,'ceb163',8,True)
            handle=unit(X+Y) if side==1 else unit(X-Y)
            self.block(c+.237*Z+handle*.027,(.098,.017,.013),SILVER,metal=True,
                       basis=(handle,np.cross(Z,handle),Z))
            for z in [1.821,2.232]:
                self.block((x,.926,z),(.218,.032,.029),GUN,metal=True)

    def basket(self):
        # Rear partition with clipped corners and cut-out holes.
        wall=[(-.308,.916,1.940),(.308,.916,1.940),(.308,1.305,1.940),(.204,1.372,1.940),
              (-.204,1.372,1.940),(-.308,1.305,1.940)]
        self.decal(None,.848,1.146,None,corners=wall)
        for a,b in zip(wall,wall[1:]):
            self.cyl(a,b,.006,'dee3e5',6,True,False)
        for side in (-1,1):
            # Folded side cheeks are punched in the same pattern as the back.
            sidepanel=np.array([[.305*side,y,z] for y,z in
                              ((.916,1.938),(.916,1.718),(1.305,1.718),(1.305,1.938))])
            uv=np.column_stack([.5+(sidepanel[:,2]-1.828)/.848,.285-(sidepanel[:,1]-1.11)/.848])
            self.api.geo(self.node,self.sheet,sidepanel+ORIGIN,fan(4),uv=uv)
            for point in (sidepanel[1],sidepanel[3]):
                self.cyl(sidepanel[2],point,.0055,'e4e6e8',6,True)
            for y in (.959,1.292):
                q=np.array([.291*side,y,1.940])
                self.cyl(q,q+.005*Z,.009,GUN,8,True)
                self.cyl(q+.005*Z,q+.008*Z,.007,'ebeef0',6,True)
            self.wire([(.305*side,y,z) for y,z in ((1.302,1.908),(1.329,1.908),(1.338,1.898),
                          (1.338,1.776),(1.329,1.766),(1.302,1.766))],.006,SILVER,6,True)
            self.block((side*.121,1.133,1.829),(.005,.435,.219),SILVER,metal=True)
            self.block((side*.214,1.015,1.721),(.194,.201,.008),SILVER,metal=True)
            p=np.array([side*.214,.914,1.831])
            self.turned(p,Y,[(0,.071),(.014,.081),(.314,.081),(.337,.073),(.358,.048),(.361,.021)],RED)
            self.cyl(p+.359*Y,p+.387*Y,.021,'d9b945',8,True)
            self.block(p+.389*Y+side*.033*X,(.113,.012,.026),SILVER,metal=True)
            self.block(p+.406*Y+side*.038*X,(.12,.011,.022),'db342c',metal=True)
            # Safety pin and pull ring.
            self.cyl(p+.377*Y,p+.377*Y+.034*Z,.005,SILVER,6,True)
            self.wire([p+.034*Z+.362*Y+.015*(sin(a)*X+cos(a)*Y)
                       for a in np.linspace(0,2*pi,11)],.002,SILVER,4,True)
            self.wire([p+.375*Y,p+.377*Y-.052*Z,p+.353*Y-.083*Z,p+.13*Y-.091*Z],.008,BLACK)
            self.decal(p+.202*Y-.082*Z,-.094*X,.153*Y,(771,780,1019,1018))
        self.block((0,1.123,1.720),(.245,.416,.008),SILVER,metal=True)
        self.block((0,.914,1.832),(.63,.008,.221),SILVER,metal=True)
        for y in (1.019,1.238):
            self.strap((0,y,1.831),Z,.101,.136)

    def strap(self, p, direction, r, length, color=YELLOW):
        # Wound tow webbing. A few dark turns at the end read as layers.
        self.turned(p,direction,[(-length/2,r*.91),(-length*.48,r),(length*.48,r),(length*.5,r*.91),
                   (length*.5,r*.74),(length*.5,r*.70),(length*.5,r*.54),(length*.5,r*.50),
                   (length*.5,r*.27),(length*.5,r*.24),(-length*.5,r*.24)],
                    [color,color,color,color,'977428',color,'977428',color,'977428','5d4e33'],12,caps=False)

    def containers(self):
        # Three small fuel cans captured by steel saddles behind the screen.
        for x,col,edge in [(-.253,'536043','455337'),(0,'de291d','c32011'),(.253,'495c3e','3a4b30')]:
            c = np.array([x,.916,1.568])
            self.block(c+.137*Y,(.222,.274,.228),col,.018)
            for s in (-1,1):
                self.block(c+.006*Y+s*.095*X,(.018,.024,.241),GUN,metal=True)
                self.block(c+.145*Y+s*.097*X,(.013,.29,.035),SILVER,metal=True)
                # Recessed broad faces, handle and captive corrugated pour tube.
                z = s*.114
                self.wire([c+[q*.085,.132+t*.085,z] for q,t in ((-1,-1),(1,1))],.006,edge,5)
                self.wire([c+[q*.085,.132+t*.085,z] for q,t in ((1,-1),(-1,1))],.006,edge,5)
                self.wire([c+[k,j,s*.032] for k,j in
                          ((-.035,.267),(-.035,.308),(-.021,.32),(.066,.32),(.082,.308),(.082,.267))],
                          .013,col,7)
            self.block(c+.277*Y,(.208,.007,.034),SILVER,metal=True)
            self.block(c+.135*Y-.116*Z,(.032,.26,.004),SILVER,metal=True)
            self.turned(c-.072*X+.27*Y,Y,[(0,.025),(.019,.025),(.02,.031),(.043,.031),(.044,.026)],BLACK,10)
            self.wire([c+[w,.285,-.062] for w in (-.066,.034,.093)],.009,BLACK)
            self.cyl(c+[.061,.285,-.062],c+[.104,.285,-.062],.015,RUBBER,8)
            self.decal(c+[.051,.275,.058],.078*X,-.093*Z,(516,780,764,1018))
        self.block((0,.914,1.568),(.78,.008,.252),GUN,metal=True)
        for z in (1.45,1.694):
            self.block((0,.975,z),(.778,.113,.009),SILVER,metal=True)
        self.strap((-.249,.985,2.035),Z,.075,.102)
        self.strap((-.461,1.005,1.55),X,.095,.134,'ced3d7')
        self.strap((.461,1.005,1.55),X,.095,.134,'ced3d7')
        for side in (-1,1):
            self.block((side*.461,1.005,1.555),(.144,.19,.022),GUN,metal=True)

    def case(self,p,size,col=RUBBER,trim=YELLOW):
        w,h,d=size
        self.block(p,size,col,.01)
        self.block(p,(w+.003,.012,d+.003),BLACK)
        for x in (-1,1):
            self.block(p+x*.5*w*X,(.014,.016,d*.35),BLACK)
            for s in (-1,1):
                self.block(p+x*.502*w*X+s*.349*d*Z,(.013,.038,.03),trim)
                self.block(p+x*.347*w*X+s*.423*d*Z,(.021,h+.004,.014),GUN)

    def pulling(self):
        # Low-profile trolley jack, its two pairs of wheels and link plates.
        p=np.array([-.150,.91,1.274])
        for s in (-1,1):
            self.block(p+s*.078*Z+.071*Y,(.508,.076,.013),GUN,.005,True)
            self.block(p+s*.069*Z+.087*Y,(.434,.023,.013),BLACK,metal=True)
            for end in (-1,1):
                c=p+end*.216*X+.039*Y+s*.101*Z
                self.cyl(c-.015*Z,c+.015*Z,.039,RUBBER)
                self.cyl(c-.017*Z,c+.017*Z,.019,SILVER,8,True)
        self.block(p+.066*Y,(.491,.029,.149),BLACK,metal=True)
        self.block(p+.105*Y+.033*X,(.382,.042,.128),'373d44',.012,True)
        self.decal(p+[.035,.1266,0],.17*X,-.106*Z,(4,780,250,1018))
        self.turned(p+.179*X+.113*Y,Y,[(0,.033),(.035,.033),(.043,.065),(.064,.065)],[GUN,SILVER,BLACK],16)
        self.turned(p-.19*X+.071*Y,Y,[(0,.029),(.127,.029),(.127,.018),(.081,.018)],
                    [BLACK,GUN,BLACK],10,caps=False)
        self.cyl(p-.195*X+.118*Y-.086*Z,p-.195*X+.118*Y+.087*Z,.013,SILVER,8,True)
        self.case(np.array([.005,1.002,1.048]),(.957,.178,.152),'9ea7aa',BLACK)
        for x in [-.391,.391]:
            self.block((x,1.002,1.048),(.037,.184,.158),RUBBER)
        # Loose bow shackles along the edge; contrasting captive pins.
        for i,x in enumerate((.196,.329,.461)):
            c=np.array([x,.937,1.283])
            points=[c-.039*X+.064*Z]
            for a in np.linspace(-.51,pi+.51,12):
                points.append(c-.048*cos(a)*X-(.031+.048*sin(a))*Z)
            points.append(c+.039*X+.064*Z)
            self.wire(points,.014,'bc9e50' if i==1 else SILVER,7,True)
            for s in (-1,1):
                e=c+s*.039*X+.063*Z
                self.cyl(e-.011*X,e+.011*X,.026,GUN,8,True)
            self.cyl(c+[-.058,0,.063],c+[.058,0,.063],.012,RED,8)
            self.block(c+X*.057+Z*.063,(.012,.025,.037),RED)

    def compressor(self):
        # The motor stays on the forward shelf while the lower tray moves.
        self.block((0,1.301,1.132),(.844,.023,.386),DARK_GREEN,metal=True)
        for side in (-1,1):
            self.block((side*.39,1.396,1.03),(.042,.084,.069),GREEN,metal=True)
            for z in (1.03,1.3):
                self.block((side*.401,1.333,z),(.054,.042,.054),DARK_GREEN,metal=True)
                self.block((side*.43,1.336,z),(.044,.014,.054),GREEN,metal=True)
                self.cyl((side*.405,1.343,z+.026),(side*.405,1.343,z+.033),.009,SILVER,6,True)
        c = np.array([-.077,1.428,1.193])
        self.turned(c,X,[(-.29,.032),(-.28,.071),(-.26,.092),(-.238,.099),
                         (.238,.099),(.26,.092),(.28,.071),(.29,.032)],'da461b',20)
        for s in (-1,1):
            self.cyl(c+s*.228*X,c+s*.234*X,.101,'bb3619',18,caps=False)
            self.block(c+s*.176*X-.094*Y,(.036,.043,.194),'cb4118',metal=True)
        self.decal(c+.100*Z,.216*X,.055*Y,(7,607,505,739))
        self.block(c+.096*Y,(.411,.012,.159),'c93e18',metal=True)
        m = c + .181*Y
        self.turned(m,X,[(-.202,.048),(-.193,.066),(-.173,.073),(-.027,.073),
                         (-.014,.078),(.091,.078),(.121,.062),(.13,.05)],
                    [GUN,GUN,'acb3b8',BLACK,BLACK,BLACK,BLACK],14)
        for a in np.arange(14)*pi/7:
            u=cos(a)*Z+sin(a)*Y
            self.block(m-.1*X+.075*u,(.143,.007,.008),SILVER,metal=True,basis=(X,np.cross(u,X),u))
        self.decal(m+.036*X+.079*Z,.077*X,.043*Y,(542,607,760,739))
        copper = 'bb7540'
        self.wire([m-.186*X+.02*Y+.053*Z,m-.186*X+.022*Y+.098*Z,
                   m-.186*X-.054*Y+.098*Z,m-.175*X-.083*Y+.098*Z,
                   m+.189*X-.083*Y+.098*Z,m+.189*X-.083*Y+.057*Z,
                   m+.189*X-.024*Y+.057*Z],.006,copper,7,True)
        v=m+.187*X+.033*Z
        self.block(v,(.075,.072,.076),BLACK,.004)
        self.cyl(v-.105*Y,v+.048*Y,.012,'b48448',8,True)
        self.cyl(v+.047*Y,v+.068*Y,.026,RED,10)
        for s in (-1,1):
            q=v+[s*.031,-.018,.061]
            self.cyl(q-.027*Z,q+.012*Z,.029,GUN,12,True)
            self.cyl(q+.012*Z,q+.013*Z,.026,WHITE,12)
            self.decal(q+.0135*Z,.036*X,.036*Y,(851,617,965,731))
        self.wire([v,v+.131*X,v+.161*X-.119*Y,v+.247*X-.161*Y,
                   v+.266*X-.161*Y,[.389,1.448,1.087],[.413,1.448,1.087]],.011,BLUE)
        for x in [.255,.335]:
            self.block((x,1.367,1.201),(.065,.109,.131),BLACK,.007)
            self.cyl((x,1.42,1.201),(x,1.456,1.201),.024,RED)

    def racks(self):
        for side in (-1,1):
            x=.512*side
            for y in (1.36,1.563,1.7):
                end = 2.006 if y == 1.563 else 2.136
                self.block((x,y,(.943+end)/2),(.19,.012,end-.943),GREEN,metal=True)
            for z in (.996,1.358,1.757,2.071):
                self.block((side*.607,1.337,z),(.082,.036,.049),DARK_GREEN,metal=True)
            self.block((side*.51,1.429,2.006),(.16,.131,.02),DARK_GREEN,metal=True)
            for z in (.959,1.387,1.925,2.117):
                self.block((.431*side,1.532,z),(.031,.339,.028),DARK_GREEN,metal=True)
                for y in (1.39,1.467,1.548,1.635):
                    self.block((.447*side,y,z),(.002,.016,.006),'162e14')
            # Retaining baffles behind the cases and hose.
            for z in (1.235,1.664):
                self.block((side*.421,1.479,z),(.008,.142,.239),'295e29',metal=True)
                for y in (1.432,1.459,1.486):
                    self.block((side*.4255,y,z),(.002,.011,.161),'142d1c')
            # Captive rods under the top shelf, with two steel clamps.
            self.cyl((.470*side,1.672,1.027),(.470*side,1.672,2.045),.011,SILVER,8,True)
            for z in [1.357,1.913]:
                self.block((.47*side,1.678,z),(.035,.032,.029),GREEN)
            self.case(np.array([x,1.613,1.772]),(.114,.085,.445),RUBBER,GUN)
        # Driver-side equipment is hidden in the photographs. Neutral cases.
        for z,col in ((1.205,'4d555b'),(1.67,'30373f')):
            self.case(np.array([-.523,1.457,z]),(.141,.178,.406),col)
            self.block((-.598,1.49,z),(.013,.025,.146),BLACK)
        self.case(np.array([-.522,1.614,1.236]),(.123,.085,.426),GUN,BLACK)
        self.case(np.array([.524,1.608,1.389]),(.112,.075,.221),BLACK,GUN)
        self.case(np.array([.534,1.393,1.849]),(.126,.05,.219),BLACK,GUN)

    def air(self):
        # Right hatch. Equal angular steps, tighter pitch at the trailing end.
        pts=[]
        for t in np.linspace(0,1,27*8+1):
            z=1.084+.822*(.6*t+.4*(1-(1-t)**3))
            a=2*pi*27*t
            pinch=np.exp(-((z-1.446)/.12)**4)
            r=.051-.038*pinch
            x=.519-.044*pinch
            y=1.448+.044*np.clip((z-1.615)*8,0,1)
            pts.append([x+r*cos(a),y+r*sin(a),z])
        self.wire([[.413,1.448,1.087],[.537,1.448,1.087],*pts,[.583,1.478,1.958]],.008,BLUE,5)
        self.cyl((.413,1.448,1.087),(.472,1.448,1.087),.015,'b98142',8,True)
        self.cyl((.583,1.478,1.945),(.583,1.478,1.996),.011,'b98142',8,True)
        c=np.array([.55,1.366,1.446])
        self.turned(c,Y,[(0,.055),(.015,.055),(.017,.046),(.134,.046),(.143,.041),
                        (.149,.029),(.164,.029),(.166,.021),(.179,.021)],'333842',12,True)
        self.cyl(c+.179*Y,c+.19*Y,.016,'ae6b30',8,True)
        for r in (.021,.135):
            self.cyl(c+r*Y,c+(r+.004)*Y,.048,GUN,12,True,False)
        self.wire([c+[.016,.134,.042],c+[.016,.134,.069],c+[.016,.123,.079],
                   c+[.016,.042,.079],c+[.016,.031,.069],c+[.016,.031,.042]],.005,GUN,6,True)
        self.decal(c+.047*X+.078*Y,-.054*Z,.093*Y,(262,780,508,1018))
        # Folded measuring wheel and telescopic grip.
        p=np.array([.561,1.631,1.129])
        self.turned(p,X,[(-.014,.048),(-.014,.061),(.014,.061),(.014,.048),(-.014,.048)],
                    ['db8c20',RUBBER,'eaa330','d08a2b'],16,caps=False)
        self.cyl(p-.014*X,p+.016*X,.014,'E39620',8)
        self.cyl(p+.016*X,p+.019*X,.008,SILVER,8,True)
        for a in [0,pi/2]:
            u=Y*cos(a)+Z*sin(a)
            self.block(p,(.018,.104,.01),'f0a234',metal=True,basis=(X,u,np.cross(X,u)))
        self.wire([p-.023*X,p-.023*X+.052*Z,p-.023*X+.068*Z+.041*Y,
                   p-.023*X+.399*Z+.041*Y],.008,SILVER,8,True)
        p=p+.041*Y
        self.cyl(p-.023*X+.128*Z,p-.023*X+.36*Z,.014,BLACK,8)

    def lamp(self):
        # Two pairs of portable signal lamps stored at the rear pillars.
        for s in (-1,1):
            for x,y,z in [(.486,1.369,2.092),(.557,1.446,2.076)]:
                p=np.array([s*x,y,z])
                self.turned(p,Y,[(0,.018),(.081,.018),(.084,.03),(.103,.03),
                                 (.106,.035),(.149,.035),(.164,.028),(.175,.013)],
                            ['1143a6',WHITE,'d5ddd9',WHITE,'f13b19','f4491e','ff6021'],10)
                self.block([p[0],y+.034,(z+2.005)/2],(.047,.015,z-2.027),DARK_GREEN,metal=True)

def build(api):
    kit=Kit(api)
    kit.node=api.node('TrayEquipment',parent=api.find('TraySlide'))
    kit.cones()
    kit.channels()
    kit.basket()
    kit.containers()
    kit.pulling()
    kit.node=api.node('EquipmentShelves')
    kit.compressor()
    kit.racks()
    kit.air()
    kit.lamp()
