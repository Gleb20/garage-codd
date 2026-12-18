// Build-only short-range occlusion tracer. Input: float32 triangle soup followed
// by unique (position, normal) pairs. Output: one obstruction value per pair.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>

using V = std::array<float, 3>;
V operator+(V a, V b) { return {a[0]+b[0], a[1]+b[1], a[2]+b[2]}; }
V operator-(V a, V b) { return {a[0]-b[0], a[1]-b[1], a[2]-b[2]}; }
V operator*(V a, float b) { return {a[0]*b, a[1]*b, a[2]*b}; }
float dot(V a, V b) { return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]; }
V cross(V a, V b) {
    return {a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]};
}
V unit(V a) { return a*(1.f/std::sqrt(std::max(1e-20f, dot(a,a)))); }

struct Triangle {
    V a,b,c;
    float center(int k) const { return (a[k]+b[k]+c[k])/3; }
};

struct BVH {
    V lo{1e10f,1e10f,1e10f}, hi{-1e10f,-1e10f,-1e10f};
    Triangle *start, *end;
    int left = -1, right = -1;
    void split(Triangle *first, Triangle *last, std::vector<BVH>& tree) {
        start=first; end=last;
        for(auto t=first; t<last; ++t) {
            for(int i=0; i<3; ++i) {
                lo[i]=std::min({lo[i], t->a[i],t->b[i],t->c[i]});
                hi[i]=std::max({hi[i], t->a[i],t->b[i],t->c[i]});
            }
        }
        if(last-first<=6) return;
        V span=hi-lo;
        int k=std::max_element(span.begin(),span.end())-span.begin();
        auto mid=first+(last-first)/2;
        std::nth_element(first,mid,last,[k](const Triangle& a,const Triangle& b) {
            return a.center(k)<b.center(k);
        });
        left=tree.size(); right=left+1;
        tree.resize(tree.size()+2);
        tree[left].split(first,mid,tree);
        tree[right].split(mid,last,tree);
    }
    void trace(const BVH* tree, V o, V d, V inv, float& limit) const {
        float near=.0003f, far=limit;
        for(int i=0; i<3; ++i) {
            float a=(lo[i]-o[i])*inv[i], b=(hi[i]-o[i])*inv[i];
            near=std::max(near,std::min(a,b));
            far=std::min(far,std::max(a,b));
        }
        if(far<near) return;
        if(left!=-1) {
            tree[left].trace(tree,o,d,inv,limit);
            tree[right].trace(tree,o,d,inv,limit);
            return;
        }
        for(auto t=start; t<end; ++t) {
            // Double-sided Möller-Trumbore. Ignore coplanar self hits.
            V e=t->b-t->a, f=t->c-t->a, p=cross(d,f);
            float det=dot(e,p);
            if(std::abs(det)<1e-11f) continue;
            V a=o-t->a;
            float u=dot(a,p)/det;
            if(u<0 || u>1) continue;
            V q=cross(a,e);
            float v=dot(d,q)/det;
            if(v<0 || u+v>1) continue;
            float h=dot(f,q)/det;
            if(h>.0003f && h<limit) limit=h;
        }
    }
};

int main(int argc, char **argv) {
    if(argc!=4) return 1;
    int nt=std::atoi(argv[1]), nv=std::atoi(argv[2]);
    float radius=std::atof(argv[3]);
    if(nt<1 || nv<1 || radius<=0) return 1;
    static_assert(sizeof(Triangle)==9*sizeof(float));
    std::vector<Triangle> triangles(nt);
    std::vector<std::array<V,2>> samples(nv);
    if(std::fread(triangles.data(),sizeof(Triangle),nt,stdin)!=size_t(nt)
       || std::fread(samples.data(),sizeof(V)*2,nv,stdin)!=size_t(nv)) return 2;
    std::vector<BVH> tree(1);
    tree.reserve(2*nt); // stable references during recursion
    tree[0].split(triangles.data(),triangles.data()+nt,tree);

    // Low discrepancy cosine-weighted hemisphere, shared by all vertices.
    std::array<V,96> rays;
    for(size_t i=0; i<rays.size(); ++i) {
        double a=i*2.399963229728653;
        double r=(i+.5)/rays.size();
        rays[i]={float(std::sqrt(r)*std::cos(a)),float(std::sqrt(r)*std::sin(a)),float(std::sqrt(1-r))};
    }
    std::vector<float> result(nv,0);
    for(int i=0; i<nv; ++i) {
        V n=unit(samples[i][1]);
        V o=samples[i][0]+n*.00055f;
        V u=unit(cross(n,std::abs(n[1])<.9f ? V{0,1,0}:V{0,0,1}));
        V v=cross(n,u);
        for(V r:rays) {
            V d=u*r[0]+v*r[1]+n*r[2];
            V inv;
            for(int k=0;k<3;++k) inv[k]=std::abs(d[k])<1e-12f ? 1e12f : 1/d[k];
            float h=radius;
            tree[0].trace(tree.data(),o,d,inv,h);
            float w=1-h/radius;
            result[i]+=w*w*(3-2*w);
        }
        result[i]/=rays.size();
    }
    return std::fwrite(result.data(),sizeof(float),nv,stdout)==size_t(nv) ? 0 : 3;
}
