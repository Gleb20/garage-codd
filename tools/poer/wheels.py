"""Poer factory-style six-spoke wheels. Reference: supplied IMG_2703 / 2704.

Positive local W points out of the vehicle. Geometry here uses millimetres
and a right-handed u,v,w frame. Rig nodes remain in unmirrored glTF axes.
"""
from math import cos, sin, pi, tau, radians
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont


def _rubber(api):
    """Continuous bead-to-bead tread with molded lettering, in glTF UV order."""
    mat = api.mat('Tyre • Discoverer HTS', 'FFFFFF', rough=.68, double=False)
    w, h = 2048, 512
    u = (np.arange(w,dtype='f')[None,:]+.5) / w
    y = (np.arange(h,dtype='f')[:,None]+.5-h/2) * (580/h)
    a = np.abs(y)
    def ramp(z):
        return np.clip(z,0,1)
    def band(z,width,blur=1.2):
        return ramp(.5+(width-np.abs(z))/blur)
    def pitch(z):
        return ((z+.5)%1-.5)*34
    phase = u*72 + (y>0)*.43
    main = np.maximum(band(a-66,4.2),band(a-22,3.8))
    # Shoulder slots run up onto the sidewall. The shallow return sipes
    # alternate with full-depth drainage channels on each row.
    shoulder = band(pitch(phase + .34*((a-105)/42)**2),2.1)*ramp((a-66)/7)*ramp((149-a)/6)
    outer = band(pitch(phase + .5 - .014*(a-108)),.67)*ramp((a-68)/5)*ramp((126-a)/6)
    inner = band(pitch(phase + .34 + .013*(a-59)),2.0)*ramp((a-28)/6)*ramp((70-a)/5)
    middle = band(pitch(phase+.019*a),1.2)*ramp((a-4)/8)*ramp((24-a)/3)
    tread = np.maximum.reduce([main + 0*u,shoulder,outer*.63,inner,middle*.79])
    ribs = sum(band(a-x,.94) for x in (145,151,156,169,223,248,255,269))
    knurl = ramp((a-157)/3)*ramp((168-a)/3)*band(pitch(u*380+.056*y),6)
    accents = ramp((a-171)/4)*ramp((210-a)/5)*band(pitch(u*84+.008*y),8)
    accents *= ramp((np.cos(tau*2*u)-.48)*15)
    stamp = Image.new('L',(w,h))
    draw = ImageDraw.Draw(stamp)
    # Placement U=0 is the top of the wheel, increasing clockwise.
    def mould(x,row,text,size,large):
        face = Path('/System/Library/Fonts/Supplemental/Arial Bold Italic.ttf')
        font = ImageFont.truetype(str(face),size) if face.exists() else ImageFont.load_default(size=size)
        draw.text((x,row),text,font=font,anchor='mm',fill=152 if large else 255,
                  stroke_width=1 if large else 0,stroke_fill=255)
    for x,label in [(480,'COOPER'),(1504,'DISCOVERER   HTS')]:
        mould(x,426,label,31,True)
    for x,label in [(165,'TUBELESS'),(1002,'COOPERTIRES.COM'),(1872,'RADIAL')]:
        mould(x,451,label,11,False)
    text = np.asarray(stamp,dtype='f')/255
    text += text[::-1,::-1].copy()
    relief = -3.1*tread + .54*ribs + .39*knurl + 1.12*text + .37*accents
    dx = (np.roll(relief,1,1)-np.roll(relief,-1,1))*.46
    dy = (np.roll(relief,1,0)-np.roll(relief,-1,0))*.46
    normals = np.stack((dx,dy,np.ones_like(dx)),axis=-1)
    normals /= np.linalg.norm(normals,axis=-1,keepdims=True)
    lum = 38 + 6*ramp((110-a)/12) - 25*tread + 4*text + 3*ribs + 2*knurl + 2*accents
    albedo = lum[:,:,None]*np.array([.96,.98,1.0])
    api.texture(mat,Image.fromarray(np.rint(albedo).astype('uint8')),'baseColorTexture')
    api.texture(mat,Image.fromarray(np.rint((normals+1)*127.5).astype('uint8')),'normalTexture')
    return mat


def _unit(a):
    return a / np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-10)


def _gray(value):
    return np.array([.945,.969,1.0])*value


def _polar(angle, radius, depth, offset=0):
    c,s = cos(angle),sin(angle)
    return (radius*c-offset*s,radius*s+offset*c,depth)


class Part:
    def __init__(self,api,name,parent,center,side,material):
        self.api = api
        self.node = api.node(name,parent,center)
        self.material = material
        self.center = center
        self.basis = np.array([[0,0,-side],[0,1,0],[side,0,0]])

    def emit(self,verts,faces,colors,normals=None,uv=None):
        pos = np.asarray(verts) @ self.basis * .001 + self.center
        axes = np.asarray(normals) @ self.basis if normals is not None else None
        self.api.geo(self.node,self.material,pos,faces,normals=axes,uv=uv,colors=colors)

    def cap(self,loop,value,front=True):
        n = len(loop)
        faces = [(0,i+1,i) if front else (0,i,i+1) for i in range(1,n-1)]
        self.emit(loop,faces,[_gray(value)]*n)

    def join(self,a,b,value,smooth=False,closed=True):
        # Clockwise rings, from the inner edge outwards when facing the camera.
        n = len(a)
        faces = []
        for i in range(n-int(not closed)):
            j=(i+1)%n
            faces += [(i,j,n+i),(n+i,j,n+j)]
        verts = np.vstack((a,b))
        normals = None
        if smooth:
            radial = np.asarray(b)-a
            def normal(ring):
                d = np.roll(ring,-1,axis=0)-np.roll(ring,1,axis=0)
                if not closed:
                    d[0]=ring[1]-ring[0]
                    d[-1]=ring[-1]-ring[-2]
                return _unit(np.cross(d,radial))
            normals = np.vstack((normal(a),normal(b)))
        self.emit(verts,faces,[_gray(value)]*(2*n),normals=normals)

    def turn(self,profile,n,values=None,offset=(0,0),cap=None,smooth=True):
        """Revolve a section r,w. Tyres include V in the profile."""
        tire = len(profile[0])==3
        t = np.linspace(0,tau,n+1)
        direction = np.column_stack((np.sin(t),np.cos(t)))
        direction[-1] = direction[0]
        rings = [np.column_stack((direction*r+offset,np.full(n+1,z))) for r,z,*_ in profile]
        profile = np.array(profile)
        dr,dz = np.diff(profile[:,:2],axis=0).T
        normals = _unit(np.column_stack((-dz,dr)))
        if tire:
            normals = _unit(np.vstack((normals[0],normals[:-1]+normals[1:],normals[-1])))
        for i,(left,right) in enumerate(zip(rings,rings[1:])):
            axes = []
            for j in (i,i+int(tire)):
                ar,az = normals[j]
                axes.extend(np.column_stack((direction*ar,np.full(n+1,az))))
            uv = colors = None
            if tire:
                uv = [(k/n,1-profile[j,2]) for j in (i,i+1) for k in range(n+1)]
            else:
                colors = [_gray(values[i])]*(2*(n+1))
            faces = []
            for k in range(n):
                faces += [(k,k+1,k+n+1),(k+n+1,k+1,k+n+2)]
            self.emit(np.vstack((left,right)),faces,colors,normals=axes if smooth else None,uv=uv)
        if cap is not None:
            self.cap(rings[0][:-1],cap[0])
            self.cap(rings[-1][:-1],cap[1],False)


def _tire(part):
    shoulder = [(237,110,.003),(254,129,.045),(308,140,.139),
                (355,128,.222),(378,113,.273),(386,92,.318)]
    profile = shoulder + [(r,-z,1-v) for r,z,v in reversed(shoulder)]
    part.turn(profile,48)


def _hub(part):
    # The six wells are real apertures in the front face of the boss.
    for j in range(6):
        a = pi/2 + tau*j/6
        x,y,_ = _polar(a,62,0)
        boundary = [_polar(a+radians(k),r,90) for r,k in
                    [(88,30),(88,15),(88,0),(88,-15),(88,-30),(35,-30),(35,0),(35,30)]]
        dirs = _unit(np.asarray(boundary)[:,:2]-[x,y])
        top = np.column_stack((dirs*16+[x,y],np.full(8,90)))
        well = np.column_stack((dirs*12+[x,y],np.full(8,76)))
        part.join(top,boundary,.137)
        part.join(well,top,.048,True)
        part.cap(well,.015)
        part.turn([(7,91),(9.5,89),(9.5,75)],6,[.535,.269],(x,y),(.37,.017),False)
    part.turn([(88,90),(89,39),(72,22)],24,[.066,.051])
    part.turn([(10,96),(17,99),(23,94),(33,94),(35,90)],12,
              [.265,.63,.079,.185],cap=(.02,.054))


def _spoke(part,angle):
    # A shallow fluted web joins the recessed centre to the outer lip.
    # Split the outer face to shape the triangular hollow in each spoke.
    stations = [(77,18,89,61),(107,25,109,66),(153,40,120,72),
                (176,43,122,75),(229,63,112,69)]
    rings = []
    for r,w,front,back in stations:
        profile = [(-1,back),(-1,front-7),(-.91,front),(-.78,front+1),
                   (-.70,front-1),(.70,front-1),(.78,front+1),(.91,front),
                   (1,front-7),(1,back)]
        rings.append([_polar(angle,r-t*t*w*w/(2*r),z,w*t) for t,z in profile])
    rings = np.asarray(rings)
    edge = [.066,.186,.155,.091,.139,.091,.155,.186,.066,.059]
    for k,color in enumerate(edge):
        a,b = rings[:,k], rings[:,(k+1)%len(edge)]
        if k==4:
            tip = (a[-2]+b[-2])*.5
            l,r = .77*a[-1]+.23*b[-1], .23*a[-1]+.77*b[-1]
            root = (l+r)*.5-[0,0,14]
            part.emit([a[-2],a[-1],l,tip,r,b[-1],b[-2],root],
                      [(0,1,2),(0,2,3),(3,2,7),(3,7,4),(3,4,6),(4,5,6)],
                      [_gray(v) for v in (.139,.139,.135,.139,.142,.139,.139,.025)])
            a,b = a[:-1],b[:-1]
        part.join(a,b,color,True,False)
    # Both ends terminate within the barrel and the hub.


def _rim(part):
    part.turn([(214,105),(221,114),(242,114),(243,-109),(220,-109),(214,105)],
              48,[.172,.138,.074,.065,.044])
    for j in range(6):
        _spoke(part,pi/2 + tau*j/6)
    _hub(part)
    # Valve stems occupy the inside edge of a single opening.
    x,y,_ = _polar(2*pi/3,213,0)
    part.turn([(4,123),(5,112),(5,97)],6,[.35,.043],(x,y),(.057,.058))


def _rotor_material(api):
    mat = api.mat('Brakes • Turned steel','ffffff',metal=.79,rough=.37,double=False)
    u,v = np.meshgrid(np.arange(128,dtype='f')/128,np.arange(256,dtype='f')/256)
    grain = np.random.default_rng(77).uniform(-11,11,(256,1))
    grey = 99 + grain + 6*np.cos(4*pi*u+v*1.1) + 4*np.sin(17*v)
    grey -= 36*np.exp(-((v-.055)/.058)**2) + 22*np.exp(-((v-.963)/.037)**2)
    rgb = grey[:,:,None]*np.array([1.04,1.02,1.0])
    api.texture(mat,Image.fromarray(np.rint(rgb).astype('uint8')),'baseColorTexture')
    return mat


def _disc(part,front):
    r = 165 if front else 155
    # One strip unrolls the friction surface. Constant UV for the darker bell
    # and edges keeps the whole rotor in one primitive.
    n = 32
    rings = [(79,22,.046,.2),(92,22,.003,.55),(r,22,.997,1.0),
             (r,-9,.98,.44),(80,-9,.05,.35)]
    verts,colors,uv,faces = [],[],[],[]
    for j,(radius,depth,v,brightness) in enumerate(rings):
        for i in range(n+1):
            verts.append(_polar(pi/2-i*tau/n,radius,depth))
            uv.append((i/n,v))
            colors.append(_gray(brightness))
            k = j*(n+1)+i
            if j<len(rings)-1 and i<n:
                faces.extend([(k,k+1,k+n+1),(k+n+1,k+1,k+n+2)])
        if j==0:
            faces.extend((0,i+1,i) for i in range(1,n-1))
        if j==len(rings)-1:
            start = j*(n+1)
            faces.extend((start,start+i,start+i+1) for i in range(1,n-1))
    part.emit(verts,faces,colors,uv=uv)


def _caliper(part,side,front):
    # Both visible calipers sit aft. Keep the two shoes clear of the rotor.
    r = 165 if front else 155
    z = 1 if front else .90
    outline = [(-49,42),(-34,69),(-14,76),(7,59),(19,22),
               (19,-25),(5,-63),(-25,-74),(-47,-55),(-50,-32)]
    def shape(w,shrink=1):
        a = [(-(r-16+(x+16)*shrink)*side, y*shrink*z,w) for x,y in outline]
        return a if side<0 else a[::-1]
    near,edge,back = shape(55,.81),shape(49),shape(25)
    part.cap(near,.21)
    part.join(near,edge,.29,True)
    part.join(edge,back,.119,True)
    part.cap(back,.076,False)
    inside,base = shape(-12),shape(-32)
    part.cap(inside,.063)
    part.join(inside,base,.095)
    part.cap(base,.115,False)
    # The dust shield behind the rotor is fixed relative to the carrier.
    part.turn([(64,-37),(r+20,-37),(r+20,-40),(64,-40)],24,
              [.021,.045,.018],cap=(.032,.039))
    for k in (-1,1):
        x,y = -(r-23)*side,k*44*z
        part.turn([(6,59),(6,54)],6,[.11],(x,y),(.069,.09),False)
        x,y = -(r+9)*side,k*28*z
        bridge = np.array([(x-6,y+9,37),(x+6,y+9,37),(x+6,y-9,37),(x-6,y-9,37)])
        part.join(bridge,bridge-[0,0,57],.108)


def clearance(v):
    """Recess only the two inner front well walls of donor primitive 3.

    The parked wheels had 16–18 cm to each wall. The swept section reaches
    25 cm from the axis at full lock. Keep the outer arch and its lip intact.
    """
    front = (v[:,2]>-2.25) & (v[:,2]<-1.15)
    v[front & np.isclose(v[:,0],-.592458),0] = -.50
    v[front & np.isclose(v[:,0], .672631),0] =  .56
    return v


def build(api):
    rubber = _rubber(api)
    rotor = _rotor_material(api)
    alloy = api.mat('Wheel • Graphite alloy','ffffff',metal=.69,rough=.265,double=False)
    steel = api.mat('Brakes • Steel','ffffff',metal=.64,rough=.39,double=False)
    for tag,x,z in [('FL',-.7737,-1.77004),('FR',.8323,-1.77004),
                    ('RL',-.7732,1.36866),('RR',.8294,1.36888)]:
        side = 1 if x>0 else -1
        front = tag[0]=='F'
        center = np.array([x,.416,z])
        suspension = api.node('Suspension_'+tag,pos=center)
        steer = api.node('Steering_'+tag,suspension,center)
        spin = api.node('WheelSpin_'+tag,steer,center)
        _tire(Part(api,'Tire_'+tag,spin,center,side,rubber))
        _rim(Part(api,'Rim_'+tag,spin,center,side,alloy))
        _disc(Part(api,'BrakeDisc_'+tag,spin,center,side,rotor),front)
        _caliper(Part(api,'BrakeCaliper_'+tag,steer,center,side,steel),side,front)
        # Rolling toward -Z requires angular velocity about -X at both hubs.
        steps = np.linspace(0,1,9)
        api.anim('Wheels',spin,'rotation',steps*1.6,
                 [(-sin(t*pi),0,0,cos(t*pi)) for t in steps])

def steering(api):
    steps=np.linspace(0,1,9)
    half=radians(11)*steps*steps*(3-2*steps)
    for tag in ('FL','FR'):
        api.anim('Steering',api.find('Steering_'+tag),'rotation',steps*.85,
                 [(0,sin(a),0,cos(a)) for a in half])
    wheel=api.find('SteeringWheel')
    column=api.g['nodes'][wheel]['extras']
    axis=np.array(column['axis'])
    api.anim('Steering',wheel,'rotation',steps*.85,
             [(*axis*sin(a),cos(a)) for a in half*column['ratio']])
