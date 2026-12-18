"""Small glTF writer for rigid assemblies. Authoring frame = donor, in metres."""
import numpy as np
from functools import lru_cache
from pathlib import Path
from PIL import Image,ImageColor
from io import BytesIO
from collections import defaultdict
import json,struct,hashlib,subprocess
import os
TOOLS=Path(__file__).resolve().parent
ROOT=TOOLS.parents[1]
SRC=ROOT/'assets/vehicles/poer/source'
CACHE=ROOT/'.cache/poer'
NODE=os.environ.get('npm_node_execpath','node')
def unit(a):
    return a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-20)
def linear(c):
    if isinstance(c,str): c=np.array(ImageColor.getrgb(c if c.startswith('#') else '#'+c)[:3])/255
    else: c=np.array(c,float)
    return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4).tolist()
class API:
    def __init__(self):
        self.src=json.loads((SRC/'Pickup.gltf').read_text())
        self.bin=(SRC/'Pickup.bin').read_bytes()
        self.g=dict(asset={'version':'2.0','generator':'Poer studio / rigid parts pipeline'},scene=0,scenes=[{'nodes':[0]}],nodes=[dict(name='Great_Wall_Poer',translation=[-.0397,-.030,.2006])],meshes=[],accessors=[],bufferViews=[],materials=[],textures=[],images=[],animations=[])
        self.data=bytearray()
        self.pivots={0:np.zeros(3)}
        self.names={}
        self.groups=defaultdict(list)
        self.clips={}
        self.cache={}
        self.mesh_keys={}
    def read(self,i):
        a=self.src['accessors'][i];v=self.src['bufferViews'][a['bufferView']]
        n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
        return np.frombuffer(self.bin,dtype={5126:'<f4',5123:'<u2',5125:'<u4'}[a['componentType']],offset=v.get('byteOffset',0)+a.get('byteOffset',0),count=a['count']*n).reshape(-1,n).copy()
    @lru_cache(None)
    def source(self,i,mesh=0):
        p=self.src['meshes'][mesh]['primitives'][i];att=p['attributes']
        return (*(self.read(att[k]).astype(float) if k in att else None for k in ('POSITION','NORMAL','TEXCOORD_0')), self.read(p['indices']).reshape(-1,3).astype(int))
    def node(self,name,parent=None,pos=(0,0,0)):
        if parent is None:parent=0
        if name in self.names:raise ValueError(name)
        idx=len(self.g['nodes']);self.names[name]=idx;self.pivots[idx]=np.array(pos,float)
        self.g['nodes'][parent].setdefault('children',[]).append(idx)
        self.g['nodes'].append(dict(name=name,translation=(self.pivots[idx]-self.pivots[parent]).tolist()))
        return idx
    def find(self,name):return self.names[name]
    def mat(self,name,hexcolor,metal=0,rough=.5,double=True):
        m=dict(name=name,doubleSided=double,pbrMetallicRoughness=dict(baseColorFactor=[*linear(hexcolor),1],metallicFactor=metal,roughnessFactor=rough))
        self.g['materials'].append(m)
        return len(self.g['materials'])-1
    def view(self,data,target=None):
        self.data.extend(b'\0'*(-len(self.data)%4))
        v=dict(buffer=0,byteOffset=len(self.data),byteLength=len(data))
        if target:v['target']=target
        self.g['bufferViews'].append(v);self.data.extend(data)
        return len(self.g['bufferViews'])-1
    def texture(self,mat,pil_image,kind='baseColorTexture',alpha=False):
        b=BytesIO();pil_image.save(b,format='PNG');data=b.getvalue()
        key=hashlib.sha256(data).digest()
        if key not in self.cache:
            self.cache[key]=len(self.g['textures'])
            self.g['textures'].append(dict(source=len(self.g['images'])))
            self.g['images'].append(dict(name=self.g['materials'][mat]['name']+'_'+kind,bufferView=self.view(data),mimeType='image/png'))
        m=self.g['materials'][mat]
        where=m['pbrMetallicRoughness'] if kind in ('baseColorTexture','metallicRoughnessTexture') else m
        where[kind]=dict(index=self.cache[key])
        if alpha:m.update(alphaMode='MASK',alphaCutoff=.45)
    def geo(self,node,mat,verts,faces,normals=None,uv=None,colors=None):
        f=np.asarray(faces,int).reshape(-1,3)
        if not len(f):return
        v=np.asarray(verts,float)-self.pivots[node]
        shape=v[f];cross=np.cross(shape[:,1]-shape[:,0],shape[:,2]-shape[:,0])
        ok=np.linalg.norm(cross,axis=1)>1.e-10
        if not ok.any():return
        ids=f[ok].ravel()
        n=unit(np.asarray(normals,float)[ids]) if normals is not None else unit(cross[ok]).repeat(3,0)
        arrays=[v[ids],n]
        for a in [uv,colors]:
            if a is not None:arrays.append(np.asarray(a,float)[ids])
        self.groups[(node,mat,uv is not None,colors is not None)].append(np.column_stack(arrays).astype('<f4'))
    def access(self,x,kind='',target=None):
        x=np.asarray(x);x=x.reshape(len(x),-1)
        is_idx=kind=='indices'
        t=5123 if is_idx and x.max()<65535 else 5125 if is_idx else 5126
        x=x.astype({5123:'<u2',5125:'<u4',5126:'<f4'}[t])
        assert np.isfinite(x).all(),kind
        raw=x.tobytes()
        key=(kind,x.shape,t,hashlib.sha256(raw).digest())
        if key in self.cache:return self.cache[key]
        a=dict(bufferView=self.view(raw,target),componentType=t,count=len(x),type=['','SCALAR','VEC2','VEC3','VEC4'][x.shape[1]])
        if kind in ('POSITION','time'):a.update(min=x.min(0).tolist(),max=x.max(0).tolist())
        idx=len(self.g['accessors']);self.g['accessors'].append(a);self.cache[key]=idx
        return idx
    def anim(self,clip_name,node,path,times,values,interpolation='LINEAR'):
        if clip_name not in self.clips:
            a=dict(name=clip_name,samplers=[],channels=[])
            self.g['animations'].append(a);self.clips[clip_name]=a
        a=self.clips[clip_name]
        assert len(values)==len(times) and np.all(np.diff(np.ravel(times))>0),clip_name
        a['channels'].append(dict(sampler=len(a['samplers']),target=dict(node=node,path=path)))
        a['samplers'].append(dict(input=self.access(times,'time'),output=self.access(values,path),interpolation=interpolation))
    def save(self,path):
        meshes=defaultdict(list);counts=defaultdict(int)
        for (node,mat,uv,col),parts in self.groups.items():
            raw=np.concatenate(parts)
            tang=uv and 'normalTexture' in self.g['materials'][mat]
            if tang:
                data=subprocess.run([NODE,TOOLS/'mikk.mjs',str(raw.shape[1])],input=raw.tobytes(),capture_output=True,check=True)
                ts=np.frombuffer(data.stdout,dtype='<f4').reshape(-1,4).copy()
                ns=raw[:,3:6]
                ts[:,:3]-=ns*np.sum(ts[:,:3]*ns,axis=1,keepdims=True)
                bad=np.linalg.norm(ts[:,:3],axis=1)<.01
                ts[bad,:3]=np.cross(ns[bad],np.eye(3)[np.argmin(np.abs(ns[bad]),axis=1)])
                ts[:,:3]=unit(ts[:,:3])
                raw=np.column_stack([raw,ts])
            raw[raw==0]=0
            vs,idx=np.unique(raw,axis=0,return_inverse=True)
            attr={'POSITION':vs[:,:3],'NORMAL':vs[:,3:6]}
            if uv:attr['TEXCOORD_0']=vs[:,6:8]
            if col:attr['COLOR_0']=vs[:,8:11] if uv else vs[:,6:9]
            if tang:attr['TANGENT']=vs[:,-4:]
            p=dict(attributes={k:self.access(v,k,34962) for k,v in attr.items()},indices=self.access(idx.reshape(-1),'indices',34963),material=int(mat))
            meshes[node].append(p);counts[self.g['nodes'][node]['name']]+=len(raw)//3
        for node,prims in meshes.items():
            key=json.dumps(prims)
            if key not in self.mesh_keys:
                self.mesh_keys[key]=len(self.g['meshes'])
                self.g['meshes'].append(dict(name=self.g['nodes'][node]['name'],primitives=prims))
            self.g['nodes'][node]['mesh']=self.mesh_keys[key]
        ext=set(k for m in self.g['materials'] for k in m.get('extensions',{}))
        if ext:self.g['extensionsUsed']=sorted(ext)
        self.data.extend(b'\0'*(-len(self.data)%4))
        self.g['buffers']=[dict(byteLength=len(self.data))]
        doc=json.dumps(self.g,separators=(',',':'),ensure_ascii=False,default=lambda n:n.tolist()).encode()
        doc+=b' '*(-len(doc)%4)
        blob=struct.pack('<4sIIII',b'glTF',2,28+len(doc)+len(self.data),len(doc),0x4e4f534a)+doc+struct.pack('<II',len(self.data),0x004e4942)+self.data
        path.write_bytes(blob)
        print(path.name,sum(counts.values()),'triangles',len(blob),'bytes',list(self.clips))
        (CACHE/(path.stem+'.json')).write_text(json.dumps(dict(triangles=sum(counts.values()),nodes=counts,bytes=len(blob),sha256=hashlib.sha256(blob).hexdigest()),indent=2))
