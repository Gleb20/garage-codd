"""Poer canopy, bed, folding gate checks, gas springs and telescopic carrier.

Dimensions in the donor's unscaled, Y-up frame. Geometry in the original paint
atlas stays on the moving skins. Each lid and its stays have one reversible
clip. The slides and their load share a single parent.
"""
import numpy as np

X = .039673
EX, EY, EZ = np.eye(3)
T = np.linspace(0., 1., 31)
EASE = T*T*(3.-2.*T)


def unit(x):
    return x / np.maximum(1e-12, np.linalg.norm(x, axis=-1, keepdims=True))


def rotate(point, origin, axis, theta):
    v = point-origin
    a = theta[:, None]
    return (origin + v*np.cos(a) + np.cross(axis, v)*np.sin(a)
            + axis*np.dot(axis, v)*(1.-np.cos(a)))


def hinge(api, clip, pivot, axis, degrees, seconds):
    node = api.node(clip+'Hinge', pos=pivot)
    angles = np.radians(degrees)*EASE
    q = np.column_stack((axis*np.sin(angles[:, None]/2), np.cos(angles/2)))
    api.anim(clip, node, 'rotation', T*seconds, q)
    return node, lambda v: rotate(v, pivot, axis, angles)


def links(api, clip, name, seconds, starts, ends):
    """Rigid link, no per-frame scaling. Its rest origin follows starts."""
    node = api.node(clip+name, pos=starts[0])
    if not np.allclose(starts, starts[0]):
        api.anim(clip, node, 'translation', T*seconds, starts)
    d = unit(ends-starts)
    q = unit(np.column_stack((np.cross(d[0], d), 1.+d@d[0])))
    # Maintain a common quaternion hemisphere on successive keys.
    assert (np.sum(q[1:]*q[:-1], axis=1) > 0).all()
    api.anim(clip, node, 'rotation', T*seconds, q)
    return node


def build(api):
    liner = api.mat('Bed / moulded graphite', '#252B2F', .14, .52)
    seal = api.mat('Bed / EPDM and stays', '#101518', .05, .58)
    inner = api.mat('Canopy / folded returns', '#419D30', .18, .4)
    paint = api.mat('Canopy / green alloy', '#55B633', .23, .36)
    steel = api.mat('Slide / brushed aluminium', '#929FA4', .75, .32)
    chrome = api.mat('Slide / plated steel', '#CCD5D8', .78, .23)
    plate = api.mat('Slide / dark galvanised steel', '#535E63', .52, .43)
    light = api.mat('Canopy / work strips', '#EBF8FF', .08, .38)
    api.g['materials'][light]['emissiveFactor'] = [.83, .91, 1.]
    bed = api.node('BedLiner')
    plan = {i: np.zeros(len(api.source(i)[3]), int) for i in [0, 3, 5, 13]}
    V, _, _, F = api.source(0)
    assert np.array_equal(F[1290], [1752,1750,1746])
    # Trim the canopy skirt along the mating lip. The original, static skin
    # was buried in the rear fender and projected into the upper tailgate.
    for lower,upper in [(1719,1715),(1725,1727),(1751,1748),(1753,1756)]:
        V[lower] += (V[upper]-V[lower])*((1.345-V[lower,1])/(V[upper,1]-V[lower,1]))

    def prism(obj, mat, pts, shift, front=True, back=True):
        """Extrude a convex section. Correct winding on both mirror sides."""
        p=np.array(pts,float)
        if np.cross(p[1]-p[0],p[2]-p[0]) @ shift < 0:
            p=p[::-1]
        n=len(p)
        faces=[]
        for i in range(n):
            j=(i+1)%n
            faces += [(i,j,n+i),(n+i,j,n+j)]
        for i in range(1,n-1):
            if front: faces.append((0,i+1,i))
            if back: faces.append((n,n+i,n+i+1))
        api.geo(obj, mat, np.vstack((p,p+shift)), faces)

    def bar(obj, mat, a, b, w, h, out=EY):
        a,b = np.array(a),np.array(b)
        u=unit(np.cross(b-a,out))*w/2
        v=unit(np.cross(u,b-a))*h/2
        assert np.dot(u,u)>1e-12
        prism(obj,mat,[a-u-v,a+u-v,a+u+v,a-u+v],b-a)

    def box(obj, mat, x, y, z, w, h, d):
        bar(obj,mat,(x,y,z-d/2),(x,y,z+d/2),w,h)

    def roundbar(obj, mat, a, b, r, k=8):
        a,b=np.array(a),np.array(b)
        n=unit(b-a)
        u=unit(np.cross(n, EY if abs(n[1])<.9 else EZ))
        v=np.cross(n,u)
        ring = a + r*np.array([u*np.cos(t)+v*np.sin(t)
                               for t in np.arange(k)*(2*np.pi/k)])
        prism(obj,mat,ring,b-a)

    def lid(sign):
        # d is distance down the skin, h positive into the car, u transverse.
        if sign:
            clip='SideRight' if sign==1 else 'SideLeft'
            pivot=np.array([X+sign*.611925,1.752665,1.50])
            down=unit(np.array([sign*.125955,-.422848,0.]))
            inward=np.array([sign*down[1],-sign*down[0],0.])
            axis=EZ
            panel=[1714,1718,1720,1722] if sign>0 else [1733,1730,1726,1724]
            for lower,upper in zip(panel[2:],panel[1::-1]):
                V[lower] += (V[upper]-V[lower])*((1.345-V[lower,1])/(V[upper,1]-V[lower,1]))
            V[panel,2]+=[.003,-.003,-.003,.003]
            outline=V[panel]
            obj, path=hinge(api,clip,pivot,axis,86*sign,1.05)
            start=1276 if sign>0 else 1278
            plan[0][start:start+2]=obj
            handles=np.arange(1300,1468)
            plan[0][handles[(V[F[handles],0].mean(axis=1)-X)*sign>0]] = obj
            # Keep both rams outside the usable shelf.
            brackets=[-.570,.672]
            width=.536
            edge=.344
        else:
            clip='Hatch'
            pivot=np.array([X,1.78077,2.24864])
            down=unit(np.array([0.,-.449575,.193567]))
            inward=np.array([0.,-down[2],down[1]])
            axis=EX
            # On the donor the rear skin penetrates the painted tailgate lip.
            # Raise its free edge along the slope and maintain the original UV.
            V[[1752,1750]]-=down*.015
            V[[1754,1746,1750,1752],0]+=[.003,-.003,-.007,.007]
            outline=V[[1754,1746,1750,1752]]
            obj, path=hinge(api,clip,pivot,axis,-82,1.05)
            plan[0][1290:1292]=obj
            plan[0][1468:1558]=obj
            plan[13][24:30]=obj
            brackets=[-.47,.47]
            width=.422
            edge=.411

        def pt(u,d,h):
            return pivot+axis*u+down*d+inward*h

        hinge_faces = np.flatnonzero(plan[0]==obj)
        hinge_faces = hinge_faces[((hinge_faces>=1388)&(hinge_faces<1468))|(hinge_faces>=1528)]
        V[np.unique(F[hinge_faces])]+=down*.007

        # Powder-coated inside, weather strip, folded reinforcement and hinge rail.
        prism(obj,inner,outline,inward*.010,front=False)
        for i in range(4):
            if not sign and i==2:  # no beam across the rear cargo opening
                continue
            j=(i+1)%4
            a,b=outline[i].copy(),outline[j].copy()
            to_center=outline.mean(axis=0)-(a+b)*.5
            edge_axis = unit(b-a)
            across=unit(to_center-edge_axis*(to_center@edge_axis))
            inset=across*(.007 if sign else .012)
            if not sign and i in (1,3):
                if i==1: b-=edge_axis*.049
                else: a+=edge_axis*.049
            if sign and i==2: a-=EZ*.041
            if sign and i==1: b-=edge_axis*.045
            bar(bed,paint,a+inset+inward*.042,b+inset+inward*.042,.038,.041,inward)
            bar(bed,seal,a+inset+inward*.016,b+inset+inward*.016,.024,.010,inward)
            if i:
                # Visible seam around each aperture, slightly below the skin.
                bar(bed,seal,a-across*.004+inward*.011,b-across*.004+inward*.011,
                    .005,.010,inward)
        for s in (-1,1):
            u=s*width
            bar(obj,inner,pt(u,.061,.021),pt(u,edge,.021),.032,.023,inward)
        for d in (.094 if sign else .068,edge-.011):
            bar(obj,paint,pt(-width-.016,d,.022),pt(width+.016,d,.022),
                .034,.022,inward)
            for u in np.linspace(-width+.048,width-.048,10 if sign else 7):
                # Die-cut slots are dark inlays to keep the roof inexpensive.
                corners=[pt(u+a,d+b,.0334) for a,b in
                         [(-.015,-.003),(.005,-.003),(.010,-.006),(.015,-.004),
                          (.015,.004),(.010,.006),(.005,.003),(-.015,.003)]]
                slots=np.array([(0,1,6),(0,6,7),(1,2,3),(1,3,4),(1,4,6),(4,5,6)])
                api.geo(obj,seal,corners,slots[:,::-1] if sign>0 else slots)
            for u in (-width,width):
                roundbar(obj,steel,pt(u,d,.033),pt(u,d,.036),.0055,6)
        for k,u in enumerate(brackets):
            a=pt(u,.111,.065)
            b=pt(u,edge+(.014 if sign else -.015),.045)
            ends=path(b)
            roots=np.tile(a,(len(T),1))
            length=np.linalg.norm(ends-a,axis=1)
            barrel=.536*length.max()
            rod=.53*length.max()
            assert length.min()>max(barrel,rod)
            base=links(api,clip,'Cylinder'+str(k),1.05,roots,ends)
            slide=links(api,clip,'Piston'+str(k),1.05,ends,roots)
            direction=unit(b-a)
            roundbar(base,seal,a,a+direction*barrel,.010)
            roundbar(base,seal,a+direction*(barrel-.019),a+direction*barrel,.012)
            roundbar(slide,chrome,b,b-direction*rod,.0055)
            # Stamped steel mounting tabs and shoulder bolts.
            toward_edge=-1 if k==0 else 1
            q=a+axis*(.075*toward_edge if sign else .065*toward_edge)
            bar(bed,liner,a,q,.030,.023,inward)
            bar(obj,liner,b,b-inward*.033,.029,.026,axis)
            for part,c in ((bed,a),(obj,b)):
                roundbar(part,steel,c-axis*.016,c+axis*.016,.008,6)
        return obj

    lid(0)
    lid(-1)
    lid(1)

    # The donor gate is a curved open skin. Retain the stamped outer geometry,
    # lock and GWM badge. Replace the concealed static miniature checks.
    pivot=np.array([X,.775,2.452])
    gate, path=hinge(api,'Tailgate',pivot,EX,90,1.15)
    plan[5][648:2568]=gate
    # Taper the outer 4 mm of the gate into a new reveal, eliminating the
    # donor's baked black strips spanning the moving jambs.
    gv,_,_,gf=api.source(5)
    gx=np.unique(gf[648:2568])
    dx=gv[gx,0]-X
    gv[gx,0]-=np.sign(dx)*np.maximum(0,np.abs(dx)-.650)*.127
    plan[3][4422:4518]=-1
    plan[3][6006:6784]=-1
    plan[3][6784:7302]=gate
    box(gate,liner,X,1.038,2.400,1.356,.565,.030)
    for x in np.linspace(X-.53,X+.53,13):
        # Raised ribs have a light-catching folded edge at each side.
        profile=[[x+dx,.825,z] for dx,z in
                 [(-.022,2.386),(-.017,2.379),(.017,2.379),(.022,2.386)]]
        prism(gate,liner,profile,EY*.426)
    for y in (.806,1.27):
        for x in (X-.575,X-.23,X+.23,X+.575):
            roundbar(gate,plate,(x,y,2.386),(x,y,2.382),.009,6)

    for s in (-1,1):
        # Two non-stretching articulated stays each fold in the gap between
        # tray and jamb. A small knee offset avoids an extended singularity.
        x=X+s*.625
        a=np.array([x,1.219,2.278])
        b=np.array([x,1.219,2.355])
        ends=path(b)
        roots=np.tile(a,(len(T),1))
        chord=ends-roots
        length2=(chord*chord).sum(axis=1)
        arm2=length2.max()/4+.009**2
        mid=((roots+ends)*.5 + unit(np.cross(EX,chord))*
             np.sqrt(arm2-length2/4)[:,None])
        j=mid[0]
        suffix='R' if s>0 else 'L'
        main=links(api,'Tailgate','Stay'+suffix,1.15,roots,mid)
        tip=links(api,'Tailgate','Link'+suffix,1.15,ends,mid)
        bar(main,seal,a,j,.015,.007,EX)
        bar(tip,seal,b,j,.015,.007,EX)
        bar(bed,seal,a,a+s*EX*.047,.038,.029)
        bar(gate,seal,b,b+EZ*.038,.038,.031)
        for obj,p in ((main,j),(bed,a),(gate,b)):
            roundbar(obj,steel,p-EX*.009,p+EX*.009,.011,6)

    # Steel bed liner, wheel arch boxes and front bulkhead.
    box(bed,liner,X,1.042,.887,1.414,.591,.026)
    box(bed,liner,X,.775,1.629,1.409,.049,1.489)
    box(bed,liner,X,1.759,1.528,1.163,.031,1.365)
    for s in (-1,1):
        x=X+s*.672
        # A folded return on the back corner closes the thin donor shell.
        # The reveal clears both neighbouring leaves and the painted gate lip.
        corners=V[[1715,1748,1751,1719] if s>0 else [1727,1756,1753,1725]]
        core=corners*.73+corners[[1,0,3,2]]*.27 + [-s*.018,0.,-.026]
        prism(bed,inner,core,[-s*.006,0.,-.006])
        p,q=corners[2:]
        prism(bed,seal,[p,q+.008*unit(p-q),core[3],core[2]],-EY*.0035)
        box(bed,inner,X+s*.697,1.321,2.346,.070,.034,.071)
        box(bed,liner,x,1.042,1.626,.054,.591,1.478)
        box(bed,liner,X+s*.684,1.321,1.599,.094,.024,1.420)
        box(bed,liner,X+s*.676,1.044,2.356,.034,.565,.033)
        box(bed,liner,X+s*.618,.923,1.427,.090,.249,.866)
        box(bed,seal,X+s*.618,1.040,1.427,.094,.020,.869)
        # Recessed strip lights run along the high rails over the work area.
        box(bed,seal,X+s*.331,1.737,1.597,.042,.016,1.126)
        box(bed,light,X+s*.331,1.728,1.597,.025,.004,1.079)
        for z in (1.01,1.346,1.69,2.031,2.254):
            box(bed,plate,X+s*.645,1.185,z,.011,.233,.025)
        for x in (X+s*.114,X+s*.198,X+s*.283,X+s*.371):
            box(bed,liner,x,.803,1.621,.037,.011,1.406)

    # The centre telescopic member moves half as far as the load-bearing stage.
    tray=api.node('TraySlide')
    slide=api.node('TrayIntermediate')
    for node,stroke in ((tray,.95),(slide,.475)):
        api.anim('Tray',node,'translation',T*1.3,stroke*EASE[:,None]*EZ)
    box(tray,plate,X,.895,1.635,1.08,.030,1.35)
    for s in (-1,1):
        x=X+s*.475
        box(bed,seal,x,.826,1.620,.078,.056,1.402)
        box(bed,steel,x,.852,1.620,.085,.014,1.402)
        box(slide,steel,x,.867,1.627,.061,.013,1.359)
        box(tray,liner,x,.877,1.635,.043,.009,1.346)
        box(tray,steel,X+s*.541,.897,1.635,.009,.038,1.35)
        box(tray,seal,X+s*.545,.896,1.635,.005,.012,1.345)
        # Twin grips, latch tabs and bolts as in IMG_2737.
        x=X+s*.286
        roundbar(tray,liner,(x-.081,.891,2.335),(x+.081,.891,2.335),.022,10)
        for dx in (-.088,.088):
            roundbar(tray,plate,(x+dx-.007,.891,2.335),(x+dx+.007,.891,2.335),.022,8)
        x=X+s*.458
        box(tray,liner,x,.895,2.329,.063,.043,.043)
        box(tray,chrome,x,.875,2.348,.042,.012,.030)
        roundbar(tray,chrome,(x,.902,2.349),(x,.902,2.353),.006,6)
    box(tray,seal,X,.89,2.334,1.098,.031,.026)
    box(tray,steel,X,.894,2.314,1.083,.041,.009)
    return plan
