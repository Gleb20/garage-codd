"""Poer lower valance, fairlead and captive hook from IMG_2709/2712/2713.

Front elevation coordinates are millimetres right/up/toward the viewer.
Only the floating, photo-projected patch in primitive 14 is replaced. The
surrounding OEM bumper skin and grille retain their silhouette and creases.
"""
from math import cos, sin, pi, tau
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from api import CACHE, linear, unit

X = .0397
BASIS = np.array([-1.,1.,-1.])


def _cross(a,b):
    return a[...,0]*b[...,1] - a[...,1]*b[...,0]


def _ccw(points):
    p = np.asarray(points,dtype=float)
    return p if _cross(p,np.roll(p,-1,0)).sum()>0 else p[::-1].copy()


def _triangulate(p):
    """Ear-clipping for the concave forged hook and its spring latch."""
    ids = list(range(len(p)))
    out = []
    while len(ids)>3:
        for i,b in enumerate(ids):
            a,c = ids[i-1],ids[(i+1)%len(ids)]
            if _cross(p[b]-p[a],p[c]-p[a])<1e-7:
                continue
            q = p[[idx for idx in ids if idx not in (a,b,c)]]
            if np.any((_cross(p[b]-p[a],q-p[a])>=-1e-6)&
                      (_cross(p[c]-p[b],q-p[b])>=-1e-6)&
                      (_cross(p[a]-p[c],q-p[c])>=-1e-6)):
                continue
            out.append((a,b,c))
            ids.pop(i)
            break
        else:
            raise ValueError('Intersecting front section')
    return out+[tuple(ids)]


def _inset(p,dist):
    edge = unit(np.roll(p,-1,0)-p)
    axis = np.column_stack((-edge[:,1],edge[:,0]))
    bisector = unit(axis+np.roll(axis,1,0))
    return p+bisector*(dist/np.maximum((axis*bisector).sum(1),.64))[:,None]


def _rect(cx,cy,w,h,r=0,n=2):
    if not r:
        return np.array([[cx-w/2,cy-h/2],[cx+w/2,cy-h/2],
                         [cx+w/2,cy+h/2],[cx-w/2,cy+h/2]])
    return np.array([(cx+(w/2-r)*sx+r*cos(a),cy+(h/2-r)*sy+r*sin(a))
        for k,(sx,sy) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)])
        for a in np.linspace(k*pi/2,(k+1)*pi/2,n+1)])


def _circle(cx,cy,r,n):
    t = np.arange(n)*tau/n
    return np.column_stack((cx+r*np.cos(t),cy+r*np.sin(t)))


class Front:
    def __init__(self,api,body):
        self.api = api
        self.body = body
        self.node = api.node('Fairlead',body)
        self.cast = api.mat('Winch • powder coat','ffffff',.24,.42)
        self.alloy = api.mat('Valance • graphite','ffffff',.48,.315)
        self.bolt = api.mat('Winch • hardware','ffffff',.80,.25)
        self.chrome = api.mat('Grille • bright chrome','cbd0d4',.985,.125)
        self.grille = api.mat('Grille • dark polymer','ffffff',.04,.63)
        self.fog = api.mat('Fog • fluted reflector','ffffff',.61,.305)
        self.optical_textures()
        self.skin = self.wrap_material()
        self.valance()
        self.hook()

    def mesh(self,mat,verts,faces,color=None,normals=None,uv=None):
        v = np.asarray(verts)*BASIS*.001 + [X,0,0]
        n = None if normals is None else np.asarray(normals)*BASIS
        col = None if color is None else np.tile(linear(color),(len(v),1))
        self.api.geo(self.node,mat,v,faces,normals=n,colors=col,uv=uv)

    def extrusion(self,p,back,front,color,bevel=0,mat=None,smooth=False):
        """One finished front cap with a separate bevel and hard rear return."""
        if mat is None: mat=self.cast
        p = _ccw(p)
        cap = _inset(p,bevel) if bevel else p
        def at(poly,z):
            return np.column_stack((poly,np.broadcast_to(z,len(p))))
        low,high,top = at(p,back),at(p,front-bevel),at(cap,front)
        ix = np.arange(len(p));n = len(p);nxt = (ix+1)%n
        f = np.vstack((np.stack((ix,nxt,ix+n),1),np.stack((ix+n,nxt,nxt+n),1)))
        side = unit(np.cross(low[nxt]-low,high-low))
        side = unit(side+np.roll(side,1,0))
        self.mesh(mat,np.vstack((low,high)),f,color,np.tile(side,(2,1)) if smooth else None)
        if bevel:
            normal = unit(np.cross(high[nxt]-high,top-high))
            normal = unit(normal+np.roll(normal,1,0))
            self.mesh(mat,np.vstack((high,top)),f,color,np.tile(normal,(2,1)) if smooth else None)
        self.mesh(mat,top,_triangulate(cap),color)
        # Back cap is occluded where the casting sits on the bumper.
        if back>2675:
            self.mesh(mat,low,np.asarray(_triangulate(p))[:,::-1],color)

    def wrap_material(self):
        # The old rectangular overlay was sampled on top of the hazard tape.
        # Chart the continuous lower return and the plate backing by the same
        # horizontal distance and height, so stripes cross the join cleanly.
        u,v = np.meshgrid(np.arange(2048,dtype='f')+.5,np.arange(256,dtype='f')+.5)
        x = np.abs((u/2048-.5)*2680)
        y = 787-v*1.25
        edge = 650 + 69*np.clip((x-310)/560,0,1)**1.5
        paint = np.clip((y-edge)/1.5+.5,0,1)[...,None]
        d=x-.97*(650-y)
        yellow=np.clip((70-np.abs((d-423+204)%408-204))/1.8+.5,0,1)
        yellow=(yellow*(d>250))[...,None]
        green = np.array(Image.open(CACHE/'livery.png').convert('RGB').getpixel((1152,765)))
        green_orm = np.array(Image.open(CACHE/'orm.png').convert('RGB').getpixel((576,382)))
        albedo=paint*green+(1-paint)*(yellow*[250,146,17]+(1-yellow)*[25,26,27])
        orm=paint*green_orm+(1-paint)*(yellow*[255,104,4]+(1-yellow)*[255,97,5])
        m=self.api.mat('Bumper • patrol wrap','ffffff',1,1)
        self.api.texture(m,Image.fromarray(albedo.astype('uint8')),'baseColorTexture')
        self.api.texture(m,Image.fromarray(orm.astype('uint8')),'metallicRoughnessTexture')
        if self.api.g['materials'][0].get('extensions'):
            self.api.g['materials'][m]['extensions']=self.api.g['materials'][0]['extensions'].copy()
        return m

    def registration(self,m):
        # Front plate in IMG_2709. The original, smaller atlas lettering
        # left the right-hand fastener directly on top of the last digit.
        if not self.api.g['materials'][m]['name'].startswith('Plate'):
            m=self.api.mat('Plate • reflective front','ffffff',.05,.34)
        k=6
        img=Image.new('RGB',(333*k,67*k),'#e8e7e2')
        ink='#161619'
        draw=ImageDraw.Draw(img)
        for box in [(1,1,234,66),(234,1,332,66)]:
            draw.rounded_rectangle(tuple(q*k for q in box),radius=5*k,outline=ink,width=k*2)
        def stroke(coords,w):
            pts=[(x*k,y*k) for x,y in coords]
            draw.line(pts,ink,int(w*k),joint='curve')
            r=int(w*k/2)-1
            for x,y in pts:
                draw.ellipse((x-r,y-r,x+r,y+r),fill=ink)
        stroke([(23,55),(23,24),(39,24),(44,28),(44,35),(39,39),(23,39)],5.8)
        stroke([(61,20),(72,12),(72,55)],6.8)
        stroke([(94,12),(115,12),(101,30),(109,30),(116,37),(116,48),(109,55),(99,55),(93,49)],6.8)
        stroke([(145,12),(131,39),(156,39)],6.8)
        stroke([(151,31),(151,55)],6.8)
        for x in (165,199):
            stroke([(x,55),(x,24),(x+12,44),(x+24,24),(x+24,55)],5.8)
        stroke([(247,39),(260,21),(260,15),(255,10),(247,10),(242,15),
                (242,22),(247,26),(255,26)],5.8)
        for x in (271,300):
            stroke([(x,10),(x+18,10),(x+5,39)],5.8)
        draw.text((257*k,52*k),'RUS',font=ImageFont.load_default(size=15*k),fill=ink,anchor='mm')
        for j,c in enumerate(('#f8f6f1','#253974','#b91d2a')):
            draw.rectangle((293*k,(46+4*j)*k,321*k,(50+4*j)*k),fill=c)
        draw.rectangle((293*k,46*k,321*k,58*k),outline=ink,width=4)
        self.api.texture(m,img.resize((1024,256),Image.Resampling.LANCZOS))
        return m

    def optical_textures(self):
        # A regular hexagonal mesh behind the horizontal chrome slats.
        u,v=np.meshgrid(np.arange(1024)+.5,np.arange(512)+.5)
        v=v*1.14
        dx=np.abs((u+10)%20-10)
        dy=np.abs((v+17.32)%34.64-17.32)
        reach=np.maximum(dx,.5*dx+.866*dy)
        reach=np.minimum(reach,np.maximum(10-dx,.5*(10-dx)+.866*(17.32-dy)))
        grey=6+29*np.clip((reach-8.3)*1.3,0,1)
        self.api.texture(self.grille,Image.fromarray(np.repeat(grey[...,None],3,2).astype('uint8')))
        # Three faceted cells and vertical prisms in each recessed fog lamp.
        u,v=np.meshgrid((np.arange(512)+.5)/512,(np.arange(128)+.5)/128)
        x=((u-.5)*3.95+.5)%1-.5
        y=(v-.5)*1.57
        r=np.hypot(x,y)
        flute=np.sin(u*tau*55)
        mask=np.clip((.47-r)*18,0,1)
        h=mask*(.46-r)**2*74 + .65*flute + .3*np.sin(v*tau*19)
        dy,dx=np.gradient(h)
        normal=unit(np.stack((-dx,-dy,np.ones_like(h)),axis=2))
        value=98+flute*16+mask*50+np.clip((.13-r)*34,0,1)*40
        self.api.texture(self.fog,Image.fromarray((value[...,None]*np.array([1.,.992,.966])).astype('uint8')))
        self.api.texture(self.fog,Image.fromarray(np.rint((normal+1)*127.5).astype('uint8')),'normalTexture')

    def adjust(self,i,v,n,uv,f,nodes,mats):
        if i==14:
            assert len(f)==160
            nodes[:]=-1
            return
        if i==4:
            # The switchable light layer is emitted by build.py beforehand.
            # Remove only its static opaque duplicate over the reflector.
            nodes[:]=-1
            return
        if i not in (3,9):
            return
        ids=np.arange(len(f))
        if i==3:
            d=v[f].mean(1)
            shell=(ids<450)&(d[:,1]>.70)
            mats[shell|((ids>=2780)&(ids<3139))]=self.chrome
            honeycomb=np.column_stack(((v[:,0]-X)/1.20+.50,(1.18-v[:,1])/.53))
            self.api.geo(self.body,self.grille,v,f[3139:3251],n,honeycomb)
            nodes[3139:3251]=-1
            atlas=uv[f].mean(1)*2048
            pick=(ids<1880)&~shell&(atlas[:,1]>710)&(atlas[:,0]<1500)
            inserts=(ids>=450)&(ids<1880)&(atlas[:,0]>1600)&(atlas[:,1]>710)
            reflect=np.column_stack((.08+.84*(np.abs(v[:,0]-X)-.64+2.584+v[:,2])/.37,
                                     (.723-v[:,1])/.12))
            self.api.geo(self.api.find('Headlamps'),self.fog,v,f[inserts],n,reflect)
            nodes[inserts]=-1
        else:
            mats[2896:3130]=self.chrome
            pick=(ids>=2714)&(ids<2734)
            plate=slice(2874,2896)
            points=np.unique(f[plate])
            xy=v[points,:2]
            uv[points]=.001+.998*(xy.max(0)-xy)/np.ptp(xy,axis=0)
            mats[plate]=self.registration(int(mats[plate.start]))
        chart=np.empty_like(uv)
        x=v[:,0]-X
        chart[:,0]=.5+(x+np.sign(x)*np.clip(v[:,2]+2.50,0,.47)*.76)/2.68
        chart[:,1]=(.787-v[:,1])/.320
        self.api.geo(self.body,self.skin,v,f[pick],n,chart)
        nodes[pick]=-1

    def valance(self):
        # Crest, flat face, break line and three underside ribs. Longitudinal
        # sections are mirrored to keep highlight strips straight.
        along=np.array([-1,-.98,-.95,-.90,-.82,-.72,-.58,-.38,-.20,0,
                          .20,.38,.58,.72,.82,.90,.95,.98,1])
        def sweep(x):
            a=np.abs(x)/565
            return 7*a*a+23*a**7
        def rise(x):
            return 5*(np.abs(x)/565)**4
        def panel(profile,color,material):
            verts=[]
            for w,y,z in profile:
                x=w*along
                verts.append(np.column_stack((x,y+rise(x),z-sweep(x))))
            verts=np.stack(verts)
            dy,dx=np.gradient(verts,axis=(0,1))
            normals=unit(np.cross(dy,dx))
            f=[]; k=len(along)
            for i in range(len(profile)-1):
                for j in range(k-1):
                    a=i*k+j
                    f += [(a,a+k,a+1),(a+1,a+k,a+k+1)]
            self.mesh(material,verts.reshape(-1,3),f,color,normals.reshape(-1,3))
            for j in (0,-1):
                p=verts[:,j]
                q=p.copy();q[:,2]=2445
                ff=[]
                for b in range(len(p)-1):
                    ff += [(b,b+1,b+len(p)),(b+1,b+1+len(p),b+len(p))]
                self.mesh(material,np.vstack((p,q)),ff,color)
        panel([(497,616,2645),(526,608,2664),(549,598,2667),(562,582,2667),
               (565,561,2666),(561,527,2652),(541,497,2607),(520,479,2534)],'111416',self.cast)
        panel([(495,597,2658),(511,596,2665),(534,588,2671),(547,576,2674),
               (551,559,2676),(551,537,2676),(549,534,2675),(545,531,2672)],
              '51565b',self.alloy)
        panel([(545,531,2672),(540,521,2661),(522,495,2629),
               (505,480,2596),(489,476,2556),(470,476,2491)],'393e43',self.cast)
        for side in (-1,1):
            # Two recessed horizontal channels and ultrasonic sensor ports.
            # Retain longitudinal sections to follow the curved surface.
            # A single diagonal between the ends would enter the fascia.
            t=np.array([0,.021,.063,.22,.46,.64,.76,.83,.90,.96,.985,1.0])
            def rail(x0,x1,y0,y1,z):
                x=x0+(x1-x0)*t
                return np.column_stack((x*side,y0+(y1-y0)*t,z-sweep(x)))
            rails=[(rail(135,480,555,564,2678),'252729'),
                   (rail(139,477,551,560,2679),'171a1c'),
                   (rail(148,477,545,550,2678),'63666a'),
                   (rail(150,481,541,545,2680),'282b2d'),
                   (rail(140,487,536,541,2678),None)]
            for (p,color),(q,_) in zip(rails,rails[1:]):
                k=len(t)
                faces=[]
                for j in range(k-1):
                    faces += [(j,j+k,j+1),(j+1,j+k,j+k+1)]
                self.mesh(self.alloy,np.vstack((p,q)),np.array(faces)[:,::side],color)
            x=181*side
            self.extrusion(_rect(x,573,29,28,4),2669,2678,'212528',1.8)
            self.extrusion(_rect(x,573,25,24,3),2676,2679,'55595c',1.2,self.alloy)
            self.extrusion(_circle(x,573,2.1,10),2678,2680,'15181b',.6)
            # Plate mounting button and inset screw.
            self.extrusion(_circle(225*side,658,5.1,12),2664,2668,'494b4e',.6)
            self.extrusion(_circle(225*side,658,3.8,8),2667,2669,'a0a3ab',.5,self.bolt)
        self.extrusion(_rect(0,595,484,17,5),2643,2667,'1f2224',1.8)
        for x,w in [(-355,229),(0,277),(355,229)]:
            # Stamped lower recesses, with a bright chamfer on each rib.
            rows=[(528,2670,0,'191e23'),(523,2665,4,'41454b'),
                  (519,2664,6,'696d72'),(515,2660,6,'34393e'),
                  (510,2650,6,'1e2228'),(499,2637,8,'55595e'),
                  (495,2634,9,'686c70'),(491,2627,10,'26292c'),
                  (486,2612,12,None)]
            for (y,z,b,c),(y1,z1,b1,_) in zip(rows,rows[1:]):
                points=[]
                for yy,zz,bb in [(y,z,b),(y1,z1,b1)]:
                    u=x+np.linspace(-w/2+bb,w/2-bb,9)
                    points.extend(np.column_stack((u,yy+rise(u),zz-sweep(u))))
                faces=[]
                for j in range(8):
                    faces += [(j,j+9,j+1),(j+1,j+9,j+10)]
                self.mesh(self.alloy,points,faces,c)

    def hook(self):
        # Dimensions traced locally in IMG_2712, 1320x990 inspection frame.
        def tr(x,y):return ((x-625)*.28,551-(y-475)*.28)
        def contour(shape,*args,**kwargs):
            self.extrusion([tr(*xy) for xy in shape],*args,**kwargs)
        def pin(x,y,r,z1,z2,c,n=12,b=.75,metal=False):
            self.extrusion(_circle(*tr(x,y),r*.28,n),z1,z2,c,b,self.bolt if metal else self.cast,n!=6)
        contour([(110,405),(126,376),(176,340),(223,323),(1022,323),(1060,335),
                 (1120,382),(1134,408),(1125,540),(1100,570),(1060,600),
                 (1023,609),(211,609),(175,601),(124,557)],2667,2692,'323639',3)
        self.extrusion(_rect(0,551,215,73,28,5),2691,2696,'1d2022',1.6)
        self.extrusion(_rect(0,551,197,49,21,5),2695,2698,'08090b',.7)
        for side in (-1,1):
            for sy in (-1,1):
                p=np.array([(103,11),(103,16),(122,28),(132,28),(131,23),(109,11)])
                p=p*[side,sy]+[0,551]
                self.extrusion(p,2683,2693,'3e4246',.4)
            x=625+side*438
            pin(x,475,48,2691,2695,'111418',14)
            pin(x,475,40,2694,2697,'5b5e60',14,.65,True)
            pin(x,475,33,2696,2703,'505356',6,1.3,True)
            pin(x,475,22,2702,2703.3,'3f4347',10,.26,True)
        # C-shaped forged hook. The two apertures reveal the dark fairlead.
        contour([(493,365),(422,365),(373,371),(322,398),(287,430),(268,472),
                 (265,518),(279,570),(310,603),(347,628),(400,640),(444,632),
                 (478,619),(545,579),(590,579),(663,625),(694,634),(851,631),
                 (898,623),(934,606),(971,579),(989,550),(986,536),(714,536),
                 (697,533),(683,523),(677,508),(678,489),(688,476),(706,465),
                 (727,459),(983,457),(999,446),(990,425),(966,390),(935,370),
                 (909,361),(862,353),(681,354),(650,370),(630,421),(455,544),
                 (432,556),(404,558),(385,550),(370,538),(361,518),(358,494),
                 (364,471),(377,457),(405,435),(489,382)],
                2696,2732,'2d3034',2.45,None,True)
        contour([(473,384),(647,369),(669,366),(682,383),(673,405),
                 (631,416),(492,423),(454,414)],2700,2726,'676b6c',1)
        for k in range(8):
            x=490+k*19
            contour([(x,379),(x+12,378),(x+12,391),(x,392)],2718,2727,'494c50',.5)
        for x,y in [(693,406),(695,589)]:
            pin(x,y,36,2730,2735,'24272a',16)
            pin(x,y,29,2734,2737,'46494b',14)
        pin(693,406,17,2736,2739,'c5c6c6',12,.7,True)
        pin(693,406,7,2738,2739.2,'514f54',6,.23,True)
        pin(695,589,17,2736,2737.7,'34373b',10,.3)
        for x in [738,807,876]:
            contour([(x,429),(x+37,388),(x+53,388),(x+18,430)],
                    2731.7,2732.8,'25292c',.48)
        self.roller(*tr(811,500))
        self.badge(*tr(825,587))

    def roller(self,x,y):
        # The vertical sheave carries three short turns of braided steel line.
        n=20
        t=np.arange(n)*tau/n
        cable=self.api.mat('Winch • braided steel cable','ffffff',.70,.37)
        u,v=np.meshgrid(np.arange(512)/512,np.arange(32)/32)
        strand=np.sin(tau*(u*46+v*1.35))
        strand2=np.sin(tau*(u*92+v*3.1))
        edge=np.sin(pi*v)
        albedo=(116+44*edge+29*strand+13*strand2)[...,None]*[1.,.992,.966]
        dy,dx=np.gradient(.69*strand+.24*strand2)
        normal=unit(np.stack((-dx,-dy,np.ones_like(u)),axis=2))
        self.api.texture(cable,Image.fromarray(np.rint(albedo).astype('uint8')))
        self.api.texture(cable,Image.fromarray(np.rint((normal+1)*127.5).astype('uint8')),'normalTexture')
        def axle(profile,color=None):
            rings=[np.column_stack((x+r*np.cos(t),y+np.zeros(n)+h,2710+r*np.sin(t)))
                   for r,h in profile]
            for i,(a,b) in enumerate(zip(rings,rings[1:])):
                ns=unit(np.cross(b-a,np.roll(a,-1,axis=0)-np.roll(a,1,axis=0)))
                faces=[]; stride=n+1
                for k in range(n):
                    faces+=[(k,k+stride,k+1),(k+1,k+stride,k+1+stride)]
                uv=None if color else [(k/n,(j+.03)/3.06)
                    for j in (i,i+1) for k in range(n+1)]
                self.mesh(self.bolt if color else cable,np.vstack((a,a[0],b,b[0])),faces,
                          color,np.tile(np.vstack((ns,ns[0])),(2,1)),uv)
        axle([(7,-13),(7,13)],'949596')
        axle([(19,-9),(21,-8.5),(21,-7.2),(17,-6),(17,5.8),(21,6.6),
              (21,7.8),(19,8.5)],'b3b4b1')
        for k in range(3):
            y0=-6+k*4
            axle([(17,y0),(19.8,y0+1.2),(20,y0+2.7),(17,y0+4)])

    def badge(self,x,y):
        self.extrusion(_rect(x,y,48,8.5,1.5),2731,2733,'151719',.4)
        mat=self.api.mat('Winch • maker plate','ffffff',.19,.42)
        img=Image.new('RGB',(512,76),'#1a1d1f')
        draw=ImageDraw.Draw(img)
        font=Path('/System/Library/Fonts/Supplemental/Arial Narrow Bold.ttf')
        typeface=ImageFont.truetype(str(font),66) if font.exists() else ImageFont.load_default(size=51)
        draw.text((80,37),'YUNLIANG4X4',font=typeface,anchor='lm',fill='#dbdbd1')
        draw.rounded_rectangle((7,8,66,67),radius=10,outline='#efc940',width=6)
        draw.line([(19,20),(26,36),(45,36),(53,18),(39,51),(19,51)],fill='#efc940',width=6)
        self.api.texture(mat,img.resize((512,128),Image.Resampling.LANCZOS))
        quad=np.column_stack((_rect(x,y,44,6.8),np.full(4,2733.2)))
        self.mesh(mat,quad,[(0,1,2),(0,2,3)],uv=[(0,1),(1,1),(1,0),(0,0)])
