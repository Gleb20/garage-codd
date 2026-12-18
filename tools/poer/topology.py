"""Constrained retriangulation of interior vertices in flat patches, preserving UV seams."""
import numpy as np
from api import unit

def simplify(v,n,uv,f):
    # Only complete, consistently wound disks, with no inherited hard edges or split vertices.
    counts=np.bincount(f.ravel(),minlength=len(v))
    order=np.argsort(f.ravel())
    dead=np.zeros(len(f),bool);added=[]
    for degree in (6,4,5,3,7,8):
        ids=np.where(counts==degree)[0]
        if not len(ids):continue
        indices=order[(counts.cumsum()-degree)[ids,None]+np.arange(degree)]
        face=indices//3
        pair=f[face[:,:,None],(indices[:,:,None]+[1,2])%3]
        loop=[pair[:,0,0],pair[:,0,1]]
        for _ in range(degree-1):
            which=np.argmax(pair[:,:,0]==loop[-1][:,None],axis=1)
            loop.append(pair[np.arange(len(ids)),which,1])
        ring=np.stack(loop[:-1],axis=1)
        good=(loop[0]==loop[-1]) & (np.diff(np.sort(ring,axis=1),axis=1)>0).all(1)
        good&=(np.sort(ring,axis=1)==np.sort(pair[:,:,0],axis=1)).all(1)
        good&=(np.sort(ring,axis=1)==np.sort(pair[:,:,1],axis=1)).all(1)
        centre=v[ids]
        normals=unit(np.cross(v[ring]-centre[:,None],v[np.roll(ring,-1,axis=1)]-centre[:,None]))
        good&=(np.sum(normals*normals[:,:1],axis=2)>.9975).all(1)
        for j in np.flatnonzero(good):
            if dead[face[j]].any():continue
            k=ids[j];r=ring[j]
            # A legal new diagonal must preserve shading and the atlas at the removed centre.
            dp=v[r]-v[k]
            if np.abs(dp@normals[j,0]).max()>.00018:continue
            if (n[r]@n[k]).min()<.98:continue
            best=None;quality=0
            for shift in range(degree if degree>3 else 1):
                q=np.roll(r,shift)
                tri=np.stack([q[0]+np.zeros(degree-2,int),q[1:-1],q[2:]],axis=1)
                a,b,c=np.transpose(v[tri],(1,0,2));tn=np.cross(b-a,c-a)
                if (tn@normals[j,0]).min()<=1.e-9:continue
                div=np.sum(tn*tn,axis=1)
                s=np.sum(np.cross(v[k]-a,c-a)*tn,axis=1)/div
                t=np.sum(np.cross(b-a,v[k]-a)*tn,axis=1)/div
                w=np.stack([1-s-t,s,t],axis=1);m=np.argmax(w.min(1))
                if w[m].min()<-.0001:continue
                if any(np.linalg.norm(w[m]@A[tri[m]]-A[k])>eps for A,eps in ((v,.00009),(n,.008),(uv,.00012)) if A is not None):continue
                qual=(np.sqrt(div)/(np.sum((b-a)**2+(c-a)**2+(b-c)**2,axis=1))).min()
                if qual>quality:best=tri;quality=qual
            if best is not None:
                added.extend(best);dead[face[j]]=True
    return np.vstack([f[~dead],np.array(added,int).reshape(-1,3)])

def display_part(i,v):
    """Retopologise the small struts as rings and the shells as mitred sections."""
    lo,hi=v.min(0),v.max(0)
    pts=[];normals=[];tri=[]
    def add(quad,n):
        s=len(pts)
        pts.extend(quad);normals.extend(n)
        tri.extend([[s,s+1,s+2],[s,s+2,s+3]])
    if i in (81,83,91,92,93,95):
        count=12 if i in (91,92) else 10
        a=np.arange(count)*np.pi*2/count
        rim=np.stack((np.cos(a),np.zeros(count),-np.sin(a)),1)
        bottom=rim*hi[0]+[0,lo[1],0]
        top=rim*hi[0]+[0,hi[1],0]
        for j in range(count):
            k=(j+1)%count
            add([bottom[j],bottom[k],top[k],top[j]],[rim[j],rim[k],rim[k],rim[j]])
        for poly,d in [(bottom[::-1],-1),(top,1)]:
            s=len(pts);pts.extend(poly);normals.extend([[0,d,0]]*count)
            tri.extend([[s,s+j,s+j+1] for j in range(1,count-1)])
    else:
        # Keep a broad face and catch the studio strip on narrow perimeter bevels.
        d=min(hi.min()*.52,.0016)
        rx,ry,rz=hi
        def loop(offset,h):
            x,z=rx-offset,rz-offset
            t=2*d-offset*.48
            return np.array([[x-t,h,z],[x,h,z-t],[x,h,-z+t],[x-t,h,-z],[-x+t,h,-z],[-x,h,-z+t],[-x,h,z-t],[-x+t,h,z]])
        low,high=loop(d,-ry),loop(d,ry)
        rings=[low,loop(0,-ry+d),loop(0,ry-d),high]
        for a,b in zip(rings,rings[1:]):
            for j in range(8):
                k=(j+1)%8
                normal=unit(np.cross(a[k]-a[j],b[j]-a[j]))
                add([a[j],a[k],b[k],b[j]],[normal]*4)
        for poly,d in [(low[::-1],-1),(high,1)]:
            s=len(pts);pts.extend(poly);normals.extend([[0,d,0]]*8)
            tri.extend([[s,s+j,s+j+1] for j in range(1,7)])
    return np.array(pts),np.array(normals),None,np.array(tri)
