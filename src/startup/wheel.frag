#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform vec4 profile; // тип диска, радиус обода, секторы, шаг протектора
uniform vec3 state;   // сборка, угол вправо, половина поля в радиусах шины

const float tau = 6.28318530718;
const vec3 bg = vec3(10.,14.,17.)/255.;
const vec3 steel = vec3(.85,.90,1.);
const vec3 ice = vec3(.65,.79,1.);
float px, r, a, angle, rim, light, radial, t;
vec2 p, dir;

float sat(float v){return clamp(v,0.,1.);}
float inside(float d){return 1.-smoothstep(-px,px,d);}
float line(float d,float w){return inside(abs(d)-w);}
float bell(float d,float w){float v=d/w;return exp(-v*v);}
float time(float start,float end){return smoothstep(start,end,t);}
float wrap(float v){return fract(v+.5)-.5;}
vec2 sector(float n,float offset){
  float v=wrap(angle*n/tau-offset)*tau/n;
  return vec2(sin(v),cos(v))*r;
}
float box(vec2 q, vec2 b){
  vec2 d=abs(q)-b;
  return length(max(d,0.))+min(max(d.x,d.y),0.);
}
float hexagon(vec2 v){
  v=abs(v);
  return max(v.x,.5*v.x+.8660254*v.y);
}
// Отражения студийных полос. Вращение меняет нормаль детали, но не направление света.
float softbox(float h){
  return .72*bell(h-.71,.24)+.85*bell(h+.64,.10)+.25*bell(h+.83,.07);
}
float chrome(float d){
  return .19+.19*light+.35*softbox(radial+d)+.55*bell(radial+d-.77,.09);
}
vec3 edge(vec3 c,float d,float height){
  float slope = dot(normalize(vec2(dFdx(d),dFdy(d)) + vec2(1e-7)),vec2(-.56,.83));
  float bevel=bell(d+.004,.004+px);
  return c*(1.-.55*bevel*sat(-slope)) + steel*bevel*height*(.18+.82*sat(slope));
}

// Боковина с двумя посадочными рёбрами и диагональными ламелями на плече.
// У КамАЗа отдельные грани высоких грунтозацепов заходят на боковину.
vec3 tyre(int kind){
  float u=(r-rim)/(1.-rim);
  float n=profile.w;
  float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5;
  float b=.063+.067*bell(u-.56,.41)+.034*bell(u-.16,.18);
  float sheen=bell(u-.69,.31)*(.075*sat(radial)+.042*sat(-radial));
  b+=sheen*1.25+.026*radial*(u-.4)+.007*grain;
  b+=.056*bell(u-.90,.09)*softbox(radial);
  b*=.52+.48*smoothstep(.01,.15,u);
  b-=.025*bell(u-.06,.019);
  float bead=kind==1?.36:kind==3?.48:.29;
  b+=.029*bell(u-bead+.021,.019)-.055*bell(u-bead,.021);
  b+=.019*bell(u-.765,.012)-.025*bell(u-.786,.009);
  if(kind==0){
    float ribs=wrap(angle*84./tau+.68*u);
    b+=.017*line(ribs*.065,.012)*smoothstep(.42,.46,u)*(1.-smoothstep(.66,.7,u))*smoothstep(-.4,.15,cos(2.*angle));
    b+=.014*sin(u*110.)*bell(u-.21,.06);
  }
  float build=time(.72,.99);
  float pitch=wrap(angle*n/tau-(kind==2?.48:0.));
  float groove=wrap(pitch+(kind==2?1.48*(u-.93):.21*sin(u*11.)));
  if(kind==2){
    float f=u-.80-.061*pitch;
    float d=max(abs(groove)*.19-.083,-f*.48);
    float v=.15+.061*radial+.059*softbox(radial);
    v+=.061*smoothstep(.88,.9,u-.11*abs(groove));
    v-=.099*smoothstep(.21,.32,groove);
    v+=.054*bell(groove+.34,.04);
    b=mix(b,.048,build*smoothstep(.753,.776,u));
    b=mix(b,v,inside(d)*build);
  }else{
    float l=kind==1?.892:kind==3?.815:.80;
    float cut=smoothstep(l,l+.055,u)*build;
    float w=kind==1?.04:kind==3?.118:.072;
    b+=cut*(.05*bell(groove+w+.045,.045)-.099*line(groove*tau/n,w*tau/n));
    b-=cut*.038*line((abs(groove)-.48)*tau/n,.0016);
  }
  b*=1.-.52*smoothstep(.97,1.,u);
  b+=.128*bell(r-.991,.008)*(.63+.37*radial);
  return steel*b+ice*sheen*.45;
}

vec3 brake(bool drilled){
  float size=drilled?.485:.428;
  float c=.18+.16*light+.17*softbox(radial+.14)+.014*sin(570.*r);
  c*=.43+.57*smoothstep(.21,.32,r);
  c+=.16*bell(r-size+.012,.007);
  if(drilled){
    float d=min(length(sector(25.,0.)-vec2(0.,.394)),length(sector(25.,-.358)-vec2(0.,.449)));
    c*=1.-.87*inside(d-.009);
  }
  if(!drilled)c*=.46;
  vec3 disc=mix(steel*.066,steel*c,inside(r-size));
  // Суппорт остаётся слева при качении диска.
  vec2 q=p+vec2(drilled?.439:.372,0.);
  float d=box(q,drilled?vec2(.066,.162):vec2(.062,.146))-.026;
  float shoe=.25+.17*light+.09*bell(q.x,.038)+.12*line(abs(q.y)-.107,.018);
  if(!drilled)shoe*=.64;
  return mix(disc,edge(steel*shoe,d,.29),inside(d));
}

vec3 alloy(bool paired,vec2 q,float reach){
  vec3 c=mix(bg,brake(paired),time(.26,.52)*inside(r-mix(.15,.55,time(.23,.48))));
  float x=q.x, y=q.y;
  float d, face;
  vec3 blade;
  if(paired){
    // Две фрезерованные полки Москвича. Сдвиг −Z вправо, общая закрутка к −X экрана.
    float s=sat((y-.149)/.506);
    float u=abs(x+.0394*s);
    d=max(abs(u-.0334-.161*s)-.047-.0545*s,max(.148-y,y-.656));
    face=max(abs(u-.0485-.161*s)-.0243-.053*s,max(.148-y,y-.656));
    float l=.51+.29*light+.14*softbox(radial+.24*s)+.06*s;
    blade=mix(steel*(.105+.094*light),edge(mix(steel,vec3(1.),.55)*l,face,.28),inside(face));
  }else{
    // Шесть графитовых спиц Poer с парой рёбер и углублением у обода.
    float w=.233*r+.012*smoothstep(.27,.40,r)+.014*smoothstep(.46,.59,r);
    float u=abs(x)/w;
    d=max(abs(x)-w,max(.199-r,r-.591));
    float l=.102+.083*light+.087*bell(r-.399,.114)+.234*softbox(radial+(r-.405)*3.);
    l+=.21*bell(u-.826,.082)-.082*bell(u-.684,.06)-.123*smoothstep(.85,1.,u);
    l*=1.-.21*smoothstep(.449,.458,r);
    float hollow=max(abs(x)-.62*(r-.456),r-.579);
    l=mix(l,.043+.104*sat(sign(x)*dir.y)+.026*sat(dir.x),inside(hollow));
    blade=edge(steel*l,hollow,.32);
  }
  float shape=max(d,r-reach);
  return mix(c,edge(blade,shape,.46),inside(shape));
}

vec3 truck(vec2 q){
  float d=length(q-vec2(0.,.3154))-.0703;
  float base=.087+.067*light+.042*softbox(radial)+.024*bell(r-.282,.13);
  base+=.18*bell(r-.398,.014)-.079*bell(r-.43,.016);
  vec3 c=steel*base;
  float cut=d+.08*(1.-time(.31,.53));
  c=mix(c,vec3(.064,.066,.071)+vec3(.076)*inside(r-.349),inside(cut));
  c+=steel*line(cut-.004,.004)*chrome(.07)*.4;
  return edge(c,-cut,.26);
}

float badge(vec2 q){
  float x=abs(q.x);
  float stem=box(vec2(abs(x-.117)-.039,q.y),vec2(.012,.030));
  float m=abs(q.y-.94*abs(x-.117)+.015)-.014;
  float n=abs(q.y+.52*(x-.117))-.014;
  float letter=max(box(vec2(x-.117,q.y),vec2(.039,.03)),q.x<0.?m:n);
  float middle=max(abs(x-.026+.68*q.y)-.016,abs(q.y)-.03);
  return min(min(stem,letter),min(middle,box(q+vec2(0.,.012),vec2(.026,.006))));
}

vec3 coach(vec2 q){
  float c=.498+.26*light+.16*softbox(radial+.14)+.06*radial;
  c+=.082*bell(r-.415,.126)-.147*bell(r-.522,.015);
  vec3 cap=vec3(.969,.979,1.)*c;
  float window=box(q-vec2(0.,.482),vec2(.099,.035));
  cap=mix(cap,steel*.057,inside(window));
  cap=edge(cap,-window,.36);
  vec2 w=sector(8.,.5);
  float plate=box(w-vec2(0.,.396),vec2(.072,.095));
  vec3 inset=steel*(.55+.21*light+.17*softbox(radial-.12));
  inset-=steel*.25*line(w.y-.304,.004);
  return mix(cap,edge(inset,plate,.32),inside(plate));
}

vec3 hub(int kind,float size){
  float d=r-size;
  float base=.135+.133*light+.105*softbox(radial+.2)*smoothstep(.08,.27,r);
  if(kind==2)base=.072+.065*light+.17*bell(d+.024,.017)*(.62+.52*radial);
  if(kind==3)base=.039+.041*light+.044*bell(d+.014,.013);
  vec3 c=edge(steel*base,d,.29);
  if(kind<2){
    float cap=r-(kind==1?.082:.091);
    c=mix(c,steel*(chrome(.18)+.2),inside(cap));
    c=mix(c,steel*(.045+.07*light),inside(cap+(kind==0?.045:.022)));
    if(kind==0)c+=steel*.19*line(r-.073,.006);
  }
  if(kind==3){
    vec2 h=vec2(sin(angle),cos(angle))*r;
    float logo=badge(h);
    c=mix(c,steel*(.68+.21*light),inside(logo));
  }
  return c;
}

vec3 nut(vec3 c,int kind,vec2 q){
  float delay=fract(floor(a*profile.z/tau+.5)/profile.z+.01)*.14;
  float k=time(.095+delay,.24+delay);
  float size=kind==0?.0246:.0275;
  vec2 v=q-vec2(0.,kind==0?.1606:kind==1?.1334:.206);
  float d=hexagon(v)-size*k;
  vec3 well=steel*.046;
  float facing=atan(v.y,v.x)+angle-a;
  float l=.355+.33*light+.22*sin(floor(facing*6./tau+.5)*tau/6.)*smoothstep(.012,.026,length(v));
  l+=.25*bell(d+.005,.003);
  well=mix(well,steel*l,inside(d));
  float border=length(v)-(size+.015)*k;
  well+=steel*.15*bell(border+.004,.003);
  return mix(c,edge(well,-border,.19),inside(border)*k);
}

void main(){
  p=uv*state.z;
  px=.65*fwidth(p.x);
  r=max(length(p),1e-5);
  if(r>1.+px){color=vec4(bg,1.);return;}
  dir=p/r;
  a=atan(p.x,p.y+1e-7);
  angle=a-state.y;
  rim=profile.y;
  radial=dot(dir,vec2(-.52,.854));
  light=sat(.49+.43*p.y-.27*p.x+.13*radial);
  t=state.x;
  int kind=int(profile.x);
  vec2 q=sector(profile.z,0.);
  float stagger=fract(floor(a*profile.z/tau+.5)/profile.z+.01)*.13;
  float reach=mix(.14,rim-.016,time(.205+stagger,.536+stagger));
  vec3 c=bg;
  if(kind<=1)c=alloy(kind==1,q,reach);
  else {
    vec3 plate=kind==2?truck(q):coach(q);
    c=mix(bg,plate,inside(r-reach)*time(.18,.31));
  }
  float size=kind==0?.228:kind==1?.211:kind==2?.158:.226;
  float hubEdge=r-size*(.44+.56*time(0.,.19));
  c=mix(c,hub(kind,size),inside(hubEdge));
  if(kind<3)c=nut(c,kind,kind==2?sector(10.,.5):q);

  // Две дуги обода сходятся внизу, следом по окружности укладывается резина.
  float sweep=abs(a)*2./tau;

  float close=1.01*smoothstep(.44,.715,t);
  float arc=inside((sweep-close)*rim*3.)*time(.44,.49);
  float u=(rim-r)/(kind==0?.077:kind==1?.064:kind==2?.093:.067);
  float metal=chrome(.62*sin(u*5.))*(kind==0?.72:kind==2?.85:1.);
  metal+=.25*bell(u-.095,.073)-.14*bell(u-.41,.11)+.16*bell(u-.77,.052);
  if(kind==0)metal*=.6+.32*light;
  vec3 lip=steel*metal+ice*(.35*bell(u-.042,.039)+.18*bell(u-.95,.043));
  c=mix(c,lip,arc*inside(-u*.07)*inside((u-1.)*.07));
  if(kind==0){
    float valve=length(vec2(sin(angle),cos(angle))*r-vec2(-.276,.478));
    c=mix(c,steel*(.082+.28*bell(valve-.012,.003)),inside(valve-.016)*arc);
  }
  float winding=smoothstep(.592,.947,t);
  float outer=rim+(1.-rim)*smoothstep(-.31,.0,winding*1.31-sweep-.31);
  float rubber=inside(r-outer)*inside(rim-r)*time(.59,.62);
  c=mix(c,tyre(kind),rubber);
  float trace=bell(r-reach,.005)*time(.21,.32)*(1.-time(.53,.69))*inside(rim-r);
  trace+=.38*bell(r-outer,.006)*rubber*(1.-time(.86,.95));
  c+=ice*trace*.47*sat(length(c)*5.);
  color=vec4(mix(bg,c,inside(r-1.)),1.);
}
