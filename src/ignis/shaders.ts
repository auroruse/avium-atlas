// The Ignis System's shaders. One ray per pixel (SCENE) finds the star, the
// planets, their moons, Celithea's rings and the dust disc, and is bent on the
// way by Umbra Magna; nothing about the bending is faked, so the star's far side,
// the dust and the night sky all wrap round the hole by themselves. The rocks are
// real meshes drawn over it (ROCK_*), and the picture is finished with bloom and
// a film curve (DOWN, UP, FINISH).
//
// The surfaces of Hephae, Surtara, Argentis and the moons are painted once, when
// the section opens (BAKE), after the pictures in the Talopedia. Baunerth and
// Celithea are worked out live, because their weather moves.

export const VERT = `#version 300 es
const vec2 P[3] = vec2[3](vec2(-1.,-1.), vec2(3.,-1.), vec2(-1.,3.));
out vec2 v;
void main(){ gl_Position = vec4(P[gl_VertexID], 0., 1.); v = P[gl_VertexID]*.5+.5; }`

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2DArray;
const float PI = 3.14159265359;
uvec3 pcg(uvec3 v){ v = v*1664525u + 1013904223u; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y; v ^= v>>16u; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y; return v; }
vec3 h33(vec3 p){ return vec3(pcg(uvec3(ivec3(p)+ivec3(32768)))) * (1./4294967295.); }
float sat(float x){ return clamp(x,0.,1.); }
vec3 dirOf(vec2 uv){ float lo = (uv.x-.5)*2.*PI, la = (uv.y-.5)*PI; return vec3(cos(la)*cos(lo), sin(la), -cos(la)*sin(lo)); }
`

// Noise that repeats: four channels of it in a cube (scene shaders read it from
// the texture), two of gradient noise, one of cells, one coarser gradient.
export const NOISE3 = HEAD + `
in vec2 v; out vec4 o; uniform float uZ;
float gn(vec3 p, float per, float seed){
  vec3 i = floor(p), f = p-i, u = f*f*f*(f*(f*6.-15.)+10.); float r = 0.;
  for(int k=0;k<8;k++){ vec3 c = vec3(k&1,(k>>1)&1,(k>>2)&1);
    vec3 g = h33(mod(i+c,per)+seed)*2.-1.; vec3 w = mix(1.-u,u,c); r += w.x*w.y*w.z*dot(normalize(g+1e-4), f-c); }
  return r;
}
float wo(vec3 p, float per){ vec3 i=floor(p), f=p-i; float d=9.;
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 c=vec3(x,y,z); vec3 q=c+h33(mod(i+c,per)+91.)-f; d=min(d,dot(q,q)); }
  return sqrt(d); }
void main(){ vec3 p = vec3(v,uZ);
  o = vec4(gn(p*8.,8.,3.)*.5+.5, gn(p*8.,8.,211.)*.5+.5, sat(wo(p*8.,8.)), gn(p*4.,4.,77.)*.5+.5); }`

// Dust, repeating both ways: long fibers, fine grain, clumps, and a slow warp
export const DUST = HEAD + `
in vec2 v; out vec4 o;
float n2(vec2 p, vec2 per, float s){ vec2 i=floor(p), f=p-i, u=f*f*f*(f*(f*6.-15.)+10.); float r=0.;
  for(int k=0;k<4;k++){ vec2 c=vec2(k&1,k>>1); vec2 g=h33(vec3(mod(i+c,per),s)).xy*2.-1.; vec2 w=mix(1.-u,u,c); r+=w.x*w.y*dot(normalize(g+1e-4),f-c); } return r*1.5; }
float fb(vec2 p, vec2 per, float s, int n, float g){ float a=.5,r=0.; for(int i=0;i<n;i++){ r+=a*n2(p,per,s+float(i)*7.); p*=2.; per*=2.; a*=g; } return r; }
float rd(vec2 p, vec2 per, float s, int n){ float a=.5,r=0.; for(int i=0;i<n;i++){ float q=1.-abs(n2(p,per,s+float(i)*7.))*2.; r+=a*q*q; p*=2.; per*=2.; a*=.55; } return r; }
void main(){
  vec2 w = vec2(fb(v*4.,vec2(4.),9.,4,.5), fb(v*4.,vec2(4.),31.,4,.5));
  vec2 q = v + w*.10;
  o = vec4(sat(rd(q*vec2(4.,7.),vec2(4.,7.),1.,7)*.95), fb(q*vec2(8.,8.),vec2(8.),60.,7,.62)+.5, fb(v*3.+w*.3,vec2(3.),120.,6,.5)+.5, w.x+.5); }`

// --- Surfaces, painted once ---
const BAKE_LIB = HEAD + `
in vec2 v; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN;
uniform vec2 uSize;
float gn(vec3 p){ vec3 i=floor(p), f=p-i, u=f*f*f*(f*(f*6.-15.)+10.); float r=0.;
  for(int k=0;k<8;k++){ vec3 c=vec3(k&1,(k>>1)&1,(k>>2)&1); vec3 g=h33(i+c)*2.-1.; vec3 w=mix(1.-u,u,c); r+=w.x*w.y*w.z*dot(normalize(g+1e-4),f-c); } return r*1.4; }
float fb(vec3 p,int n){ float a=.5,r=0.; for(int i=0;i<n;i++){ r+=a*gn(p); p=p*2.03+17.3; a*=.5; } return r; }
float rg(vec3 p,int n){ float a=.5,r=0.,w=1.; for(int i=0;i<n;i++){ float q=1.-abs(gn(p))*1.9; q*=q; r+=a*q*w; w=sat(q*1.6); p=p*2.07+9.1; a*=.5; } return r; }
vec3 v3(vec3 p){ return vec3(fb(p,4),fb(p+31.7,4),fb(p+77.1,4)); }
// craters: x the ground they add, y fresh bright rays
vec2 crater(vec3 p, float f, float keep, float s){
  p = p*f+s; vec3 i=floor(p); vec2 r=vec2(0.);
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){
    vec3 c=i+vec3(x,y,z), h=h33(c); if(h.x>keep) continue;
    vec3 h2=h33(c+401.); float R=mix(.14,.48,h2.x*h2.x*h2.x); float d=length(p-c-.2-.6*h33(c+97.))/R; if(d>2.2) continue;
    float bowl = d<1. ? mix(-1.,.35,smoothstep(.35,1.,d)) : .35*exp(-(d-1.)*4.5);
    if(R>.33) bowl += .4*exp(-d*d*50.);
    r.x += bowl*R; r.y += h2.y>.86 ? exp(-d*1.7)*(.5+.5*gn(normalize(p-c+.001)*7.)) : 0.; }
  return r/f; }
// cracks: distance to the edges between cells
float crack(vec3 p){ vec3 i=floor(p),f=p-i; float a=9.,b=9.;
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 c=vec3(x,y,z); vec3 q=c+h33(i+c)-f; float d=dot(q,q); if(d<a){b=a;a=d;}else if(d<b)b=d; }
  return sqrt(b)-sqrt(a); }
vec3 ll(float la,float lo){ la*=PI/180.; lo*=PI/180.; return vec3(cos(la)*cos(lo),sin(la),-cos(la)*sin(lo)); }
float seg(vec3 p, vec3 a, vec3 b){ vec3 d=b-a; return length(p-a-d*sat(dot(p-a,d)/dot(d,d))); }
`

// One small program for each ground: all eight in one took the graphics card 2.5 s to
// get ready, with the whole browser held up meanwhile
export const GROUNDS = ['hephae', 'surtara', 'argentis', 'moon', 'virella', 'corvessia', 'taurelia', 'efricia']
export const bake = (ground: string) => BAKE_LIB + `
// Hephae. The Hadean Basin is a tenth of the ground, so 35 degrees in radius;
// Aethyra Mons stands on its rim.
const vec3 HAD = vec3(.72,.52,-.46);
float hephae(vec3 d, out vec3 col){
  vec3 h0 = normalize(HAD); vec3 wd = d + v3(d*3.)*.09;
  float b = acos(clamp(dot(normalize(wd),h0),-1.,1.))/.61;
  float h = fb(d*2.2,7)*.05 + fb(d*9.,6)*.012;
  float plains = smoothstep(.02,.16,fb(d*1.6+8.,5));
  float keep = 1.-.75*sat(1.4-b)*step(b,1.4);
  vec2 c = crater(d,3.,.42*keep,11.)*1.1; c += crater(d,7.,.5*keep,23.); c += crater(d,16.,.55*(1.-.5*plains),5.); c += crater(d,37.,.6,71.); c += crater(d,80.,.6,37.);
  h += c.x*.30;
  float ring = .036*exp(-pow((b-1.)/.075,2.)) + .010*exp(-pow((b-.80)/.05,2.)) + .007*exp(-pow((b-.50)/.05,2.)) + .008*exp(-pow((b-1.24)/.08,2.));
  h += ring*(.55+1.5*fb(d*9.,5)) - .036*smoothstep(1.04,.80,b) + .02*smoothstep(1.,.5,b)*rg(d*11.,5)*.4;
  vec3 e = normalize(h0 + cross(h0,vec3(0.,1.,0.))*.52 + vec3(0.,.34,0.)); float m = length(d-e)/.070;
  h += .15*exp(-m*m*1.3)*(1.+.5*fb(d*40.,4)) ;
  float scarp = fb(d*1.3+40.,4); h += .008*smoothstep(-.03,.03,scarp); // lobate scarps
  h += .012*rg(d*5.+3.,5)*plains;
  float t = fb(d*4.,6);
  col = mix(vec3(.105,.098,.094), vec3(.185,.172,.160), sat(.5+t*1.3));
  col = mix(col, vec3(.075,.072,.074), plains*.6);
  col = mix(col, vec3(.21,.198,.185), smoothstep(1.,.75,b)*.35);
  col += vec3(.22,.21,.20)*sat(c.y*9.) + vec3(.10)*exp(-pow((b-1.)/.05,2.))*.6;
  return h; }

// Surtara: ochre and gold, sand seas, a gorge along the equator, the Alps
float surtara(vec3 d, out vec3 col){
  vec3 w = d + v3(d*1.8)*.22; float big = fb(w*1.7+2.,8), mid = fb(w*5.+4.,7);
  float h = big*.10 + mid*.022;
  float la = asin(clamp(d.y,-1.,1.));
  float dark = smoothstep(-.05,.17, fb(w*1.9+vec3(9.,1.,4.),7)+.05*(1.-abs(la)*1.1)+mid*.22+.26*exp(-pow(length(d-ll(-9.,14.))/.30,2.))+.20*exp(-pow(length(d-ll(36.,2.))/.24,2.))+.18*exp(-pow(length(d-ll(-38.,-34.))/.26,2.)));
  // the gorge: a broken line of canyons near the equator
  vec3 q = d + v3(d*4.+3.)*.10; float g = min(seg(q,ll(-3.,-48.),ll(-9.,-10.)), min(seg(q,ll(-9.,-14.),ll(-5.,22.)), seg(q,ll(-1.,-40.),ll(4.,-20.))));
  float rough = fb(d*22.,5); float cut = smoothstep(.050+rough*.03,.012,g);
  h -= cut*.052; h += .012*smoothstep(.10,.05,g)*(1.-cut);
  // the Surtaran Alps
  float alp = smoothstep(.38,.10, abs(la+.10*sin(atan(d.z,d.x)*2.)-.16))*smoothstep(-.1,.45, -d.x+.25*fb(d*3.,4));
  h += alp*(rg(w*5.5,7)*.085);
  for(int i=0;i<5;i++){ vec3 c=ll(float(i)*9.-12., 150.+float(i*i)*7.); float r=length(d-c)/.075; h += .05*exp(-r*r) - .03*exp(-r*r*22.); }
  vec2 c = crater(d,4.,.16,7.)+crater(d,11.,.2,3.)+crater(d,26.,.2,41.); h += c.x*.16;
  // dunes, combed by the wind
  float sand = smoothstep(.02,-.12,big)*(1.-alp); float dn = sin((d.y*150.+fb(d*7.,5)*36.+d.x*22.)); h += sand*.0009*dn;
  col = mix(vec3(.60,.335,.115), vec3(.80,.52,.215), sat(.5+big*1.5));
  col = mix(col, vec3(.86,.61,.31), sand*.5);
  col = mix(col, vec3(.120,.066,.036), dark*.80*(.75+.5*rough));
  col = mix(col, vec3(.24,.125,.055), cut*.55);
  col = mix(col, vec3(.42,.235,.105), alp*.55);
  col = mix(col, vec3(.90,.78,.58), smoothstep(.18,.34,fb(w*3.3+21.,6))*.40); // salt
  col *= .90+.22*fb(d*30.,5)+.10*dn*sand*.3;
  return h; }

// Argentis: a broken ice shell, chaos ground, and rust-brown where it vents
float argentis(vec3 d, out vec3 col){
  vec3 w = d + v3(d*3.2)*.13; float big=fb(d*1.8+5.,7);
  float c1=crack(w*3.4), c2=crack(w*8.+3.), c3=crack(w*19.+9.);
  float zone = smoothstep(-.08,.12,fb(d*2.3+13.,5));
  float h = big*.045 + fb(d*12.,6)*.007;
  float l1=smoothstep(.030,.0,c1), l2=smoothstep(.040,.0,c2), l3=smoothstep(.06,.0,c3);
  h += .005*smoothstep(.12,.03,c1)*(1.-l1) - .006*l1; h += (.0025*smoothstep(.14,.04,c2)*(1.-l2) - .0028*l2)*(.25+.75*zone); h -= .0010*l3*zone;
  float chaos = smoothstep(.10,.20,fb(d*2.+31.,5)); vec3 cell=floor(w*26.); h += chaos*(h33(cell).x-.5)*.012 + chaos*rg(w*13.,5)*.018;
  vec2 k = crater(d,5.,.20,3.)+crater(d,13.,.24,19.)+crater(d,31.,.28,57.); h += k.x*.24*(1.-chaos*.7);
  float rust = smoothstep(.13,.27, fb(w*3.+vec3(2.,40.,7.),7)+.05*l1);
  float t=fb(w*6.,7);
  col = mix(vec3(.50,.60,.69), vec3(.83,.89,.94), sat(.55+t*1.5+big*.6));
  col = mix(col, vec3(.33,.43,.54), max(l1*.55,l2*.30*(.2+.8*zone)));
  col = mix(col, vec3(.225,.118,.095), rust*(.82+.3*t));
  col = mix(col, vec3(.90,.95,.99), sat(k.y*7.)*.7+chaos*.18);
  return h; }

// Selene, and the moons no one has named: gray, cratered ground
float moon(vec3 d, out vec3 col){
  vec3 w=d+v3(d*1.6)*.25; float mare=smoothstep(.02,.15,fb(w*1.5+3.,6)); float h=fb(d*3.,7)*.035;
  float kp=1.-.7*mare; vec2 c=crater(d,2.6,.4*kp,9.)+crater(d,6.,.5*kp,31.)+crater(d,14.,.55*kp,2.)+crater(d,33.,.6,14.)+crater(d,70.,.6,8.);
  h+=c.x*.30-mare*.012; col=mix(vec3(.40,.39,.375),vec3(.56,.55,.53),sat(.5+fb(d*5.,6)*1.4)); col=mix(col,vec3(.20,.20,.205),mare*.8); col+=vec3(.42)*sat(c.y*7.); return h; }

vec3 clamp3(vec3 a){ return clamp(a,0.,1.); }
// The four Avellinian moons. gA goes out in the picture's fourth channel: lava on
// Virella, tar on Corvessia, open methane on Taurelia
float gA=1.;
const vec2 VL[5]=vec2[5](vec2(16.,34.),vec2(-33.,112.),vec2(50.,-68.),vec2(-9.,-152.),vec2(-24.,-22.));
// Virella. Pools of lava in dark hollows, x how dark, y how molten, z the stain round them
vec3 patera(vec3 d, float f, float keep, float s){ vec3 p=d*f+s, i=floor(p), r=vec3(0.); float rough=fb(d*17.+s,4);
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 c=i+vec3(x,y,z), h=h33(c); if(h.x>keep) continue; float R=mix(.10,.30,h.y*h.y); float t=length(p-c-.2-.6*h33(c+97.))/R*(1.+rough*1.1);
    if(t<2.6){ float hot=h.z>.45?1.:.25; r.x=max(r.x,smoothstep(1.,.86,t)); r.y=max(r.y,hot*(smoothstep(.16,.0,abs(t-.84))*.9+smoothstep(.10,.0,abs(fb(d*f*14.+s,4)))*smoothstep(.9,.6,t)*.8)); r.z=max(r.z,smoothstep(2.5,1.05,t)*(1.-r.x)*(.4+.6*h33(c+5.).x)); } } return r; }
float virella(vec3 d, out vec3 col){
  vec3 w=d+v3(d*2.4)*.17; float a=fb(w*2.1+3.,8), b=fb(w*6.+9.,7), g=fb(w*3.3+40.,7), fine=fb(d*30.,5); float h=a*.035+b*.012;
  float mt=smoothstep(.10,.24,fb(d*2.3+60.,5)); h+=mt*rg(w*5.5,7)*.060;
  // (the star's light is blue, so ground meant to look gold is painted nearly orange)
  float plain=smoothstep(.03,.17,fb(w*1.9+150.,8)+b*.22), moss=smoothstep(.00,.20,fb(w*2.6+130.,8)+b*.25);
  col=mix(vec3(.46,.31,.075),vec3(.90,.60,.155),sat(.48+a*2.0+b*.7)); col=mix(col,vec3(.25,.33,.075),moss*.78); col=mix(col,vec3(.085,.115,.036),smoothstep(.10,.30,b+.5*a)*.70);
  col=mix(col,mix(vec3(.040,.036,.030),vec3(.115,.085,.050),sat(.4+fine*2.)),plain*.90);
  col=mix(col,vec3(.93,.80,.56),smoothstep(.10,.30,g+.15*b)*.66*(1.-plain*.8)); col=mix(col,vec3(.62,.34,.10),smoothstep(.13,.30,fb(w*4.1+90.,6))*.50); col=mix(col,vec3(.24,.13,.07),smoothstep(.58,.98,abs(d.y)+b*.7)*.62); col=mix(col,vec3(.42,.40,.24),mt*.45);
  vec3 p1=patera(d,2.9,.40,11.), p2=patera(d,6.6,.22,5.); vec3 p=vec3(max(p1.x,p2.x),max(p1.y,p2.y*.6),max(p1.z,p2.z*.6));
  // the five that throw plumes: a lake, flows running out of it, and the ring the plume lays down
  for(int i=0;i<5;i++){ vec3 V=ll(VL[i].x,VL[i].y); float t=acos(clamp(dot(d,V),-1.,1.)), q=t*(1.+fb(d*9.+float(i),5)*.9), s=.75+.5*h33(vec3(i,4,2)).x; vec3 e=normalize(d-V*dot(d,V)); float arms=fb(e*2.6+vec3(float(i)*7.)+t*2.2,5);
    float lake=smoothstep(.062*s,.050*s,q), flow=smoothstep(.02,.16,arms+.10-t*.55)*smoothstep(.42*s,.10,t); p.x=max(p.x,max(lake,flow*.90)); p.y=max(p.y,max(lake*(.55+1.2*smoothstep(.05,.0,abs(fb(d*46.,4)))),flow*smoothstep(.035,.0,abs(arms-.08+t*.3))*smoothstep(.30*s,.08,t))*1.0);
    col=mix(col,vec3(.56,.17,.045),exp(-pow((q-.33*s)/.050,2.))*.80); col=mix(col,vec3(.93,.92,.66),smoothstep(.31*s,.16*s,q)*.45*(1.-p.x)); }
  col=mix(col,vec3(.66,.25,.06),p.z*.42); col=mix(col,vec3(.030,.030,.022),p.x*.94); h-=p.x*.018; col*=.90+.34*fine; gA=sat(p.y); return h; }

// Corvessia: tar-black ice, split by long bright seams
float corvessia(vec3 d, out vec3 col){
  vec3 w=d+v3(d*2.)*.11; float a=fb(w*2.6,8), b=fb(w*9.,7), ice=0., halo=0., ridge=0.;
  for(int i=0;i<22;i++){ vec3 h1=h33(vec3(i,3,1)), h2=h33(vec3(i,9,4)), n=normalize(h1*2.-1.); vec3 u=d+v3(d*1.4+float(i)*2.3)*.085; float x=abs(dot(u,n)-(h2.x-.5)*.9), wd=mix(.0040,.0115,h2.y*h2.y*h2.y), live=smoothstep(-.06,.10,fb(d*1.3+float(i)*3.7,4)+.02);
    float l=smoothstep(wd,wd*.35,x)+.55*smoothstep(wd*.7,.0,abs(x-wd*2.6)); float k=mix(.40,1.,h2.z); ice=max(ice,l*live*k); halo=max(halo,exp(-x/(wd*6.))*live*k); ridge=max(ridge,smoothstep(wd*2.,wd,x)*live*(1.-smoothstep(wd,wd*.5,x))); }
  float c1=crack(w*4.3), c2=crack(w*12.+4.), z=smoothstep(-.10,.14,fb(d*1.9+7.,5)); ice=max(ice,smoothstep(.020,.0,c1)*.62*z); ice=max(ice,smoothstep(.030,.0,c2)*.30*z);
  float wf=fb(w*2.3+17.,9)+b*.16, well=smoothstep(.185,.33,wf); ice=max(ice,well*(.70+.5*b)); halo=max(halo,smoothstep(.09,.24,wf)*.9);
  col=mix(vec3(.013,.012,.016),vec3(.050,.036,.036),sat(.42+a*1.8)); col+=vec3(.012,.013,.018)*sat(b*2.); col=mix(col,vec3(.085,.125,.175),sat(halo)*.62);
  ice=sat(ice); col=mix(col,mix(vec3(.24,.50,.76),vec3(.88,.96,1.),smoothstep(.25,.85,ice)),smoothstep(.08,.55,ice));
  vec2 k=crater(d,9.,.10,3.)+crater(d,24.,.12,8.); gA=1.-smoothstep(.10,.5,ice); return a*.016+b*.005+ridge*.006-ice*.004+k.x*.12; }

// Taurelia, under its haze: dunes at the equator, rivers, and seas toward the poles
float taurelia(vec3 d, out vec3 col){
  vec3 w=d+v3(d*2.)*.19; float a=fb(w*1.7+11.,8), b=fb(w*5.5+2.,7), la=abs(d.y), lev=fb(w*2.1+5.,9)+.46*smoothstep(.42,.95,la)-.235, sea=smoothstep(.0,.014,lev);
  float rv=smoothstep(.013,.0,abs(fb(w*2.7+30.,8)))*smoothstep(-.26,-.02,lev)*(1.-sea); float dune=smoothstep(.50,.12,la+b*.25)*smoothstep(-.02,.13,a);
  col=mix(vec3(.40,.21,.075),vec3(.78,.53,.25),sat(.5+a*1.8+b*.5)); col=mix(col,vec3(.15,.078,.036),dune*(.62+.20*sin(d.y*330.+fb(d*3.,3)*26.+a*18.)+.45*b)); col=mix(col,vec3(.90,.74,.50),smoothstep(.15,.30,fb(w*3.+50.,6))*.45);
  col=mix(col,vec3(.020,.017,.022),max(sea,rv*.85)); gA=max(sea,rv*.6); return (1.-sea)*(a*.045+rg(w*5.,6)*.020*smoothstep(.0,.2,a)-rv*.006); }

// Nuova Efricia: salt plains, stained violet by the radiation round Baunerth
float efricia(vec3 d, out vec3 col){
  vec3 w=d+v3(d*1.8)*.22; float a=fb(w*1.6+21.,9), b=fb(w*6.,7), v=a+.16*b+.10*dot(d,normalize(vec3(.6,.25,-.7))), pan=crack(w*15.), pan2=crack(w*38.+7.), flats=smoothstep(.10,-.04,v);
  col=mix(vec3(.74,.72,.73),vec3(.95,.94,.92),sat(.5+b*1.7)); float vein=smoothstep(.055,.0,abs(fb(w*2.9+33.,8)))*smoothstep(-.16,.10,v), wash=fb(d*13.+v3(d*6.)*1.4,7); col=mix(col,vec3(.70,.60,.79),smoothstep(-.10,.09,v+wash*.12)*.62); col=mix(col,vec3(.47,.34,.62),smoothstep(.02,.21,v+wash*.20)*.72); col=mix(col,vec3(.215,.105,.345),smoothstep(.13,.33,v+wash*.26)*.88); col=mix(col,vec3(.40,.24,.58),vein*.62); col=mix(col,vec3(.90,.72,.70),smoothstep(.07,.26,fb(w*2.6+70.,7)+wash*.10)*.46*(1.-smoothstep(.05,.2,v)));
  col=mix(col,vec3(.98,.97,.96),smoothstep(.055,.0,pan)*.55*(.4+.6*flats)); col*=1.-.10*smoothstep(.10,.0,pan2)*flats;
  vec2 c=crater(d,2.7,.26,4.)+crater(d,6.,.34,13.)+crater(d,14.,.42,29.)+crater(d,34.,.45,6.); col=mix(col,vec3(1.,.985,.97),sat(c.y*8.)*.75); col*=1.+clamp(c.x*2.2,-.25,.12);
  return a*.022+b*.006+smoothstep(.09,.0,pan)*.0022*flats+c.x*.25; }

void main(){
  vec2 uv = gl_FragCoord.xy/uSize; vec3 d=dirOf(uv), c, x; float e=PI*1.3/uSize.y;
  vec3 E=normalize(vec3(-sin((uv.x-.5)*2.*PI),0.,-cos((uv.x-.5)*2.*PI))), N=cross(d,E);
  // the height here and a step east and north, in a loop: written out three times it is twice as long to get ready
  float al=1., H[3]; for(int i=0;i<3;i++){ H[i]=${ground}(i==0?d:normalize(d+(i==1?E:N)*e),x); if(i==0){ c=x; al=gA; } } float h=H[0], hx=H[1], hy=H[2];
  oC=vec4(sqrt(clamp3(c)),al); oN=vec4(clamp3(vec3((h-hx)/e,(h-hy)/e,0.)*.25+.5).xy,sat(h*4.+.5),1.);
}`

// Avium's clouds: fronts, the bands displaced toward the south, and cyclones
export const CLOUDS = BAKE_LIB + `
void main(){ vec3 d=dirOf(gl_FragCoord.xy/uSize), q=d;
  for(int i=0;i<11;i++){ vec3 h=h33(vec3(i,5,9)); float la=(h.x>.5?1.:-1.)*(24.+34.*h.y); vec3 c=ll(la,h.z*360.); float R=.055+.085*h33(vec3(i,8,2)).x;
    float t=acos(clamp(dot(q,c),-1.,1.))/R; if(t<2.5){ float a=(la>0.?1.:-1.)*2.3*exp(-t*t*1.1); q=q*cos(a)+cross(c,q)*sin(a)+c*dot(c,q)*(1.-cos(a)); } }
  float la=asin(clamp(d.y,-1.,1.));
  vec3 w=q*vec3(1.,1.9,1.); w+=v3(w*2.1)*.55; w+=v3(w*6.)*.12;
  float n=fb(w*2.3+4.,9)*1.25; float band=.10*cos((la+.22)*6.)+.07*cos((la-.9)*3.);
  float cl=smoothstep(.06,.46,n+band-.03); cl*=.62+.75*sat(.5+fb(w*11.,6)*1.7); float wisp=smoothstep(.0,.5,fb(q*vec3(3.,10.,3.)+v3(q*3.)*1.2,7)+.05)*.28;
  oC=vec4(vec3(sat(cl+wisp*(1.-cl))),1.); oN=vec4(0.); }`

// The night sky's haze, one face of a cube at a time: the Aquila Galaxy, 62 degrees
// off the planets' plane
export const GALAXY = HEAD + `
in vec2 v; out vec4 o; uniform sampler3D tN; uniform mat3 uFace;
float fb3(vec3 p,int n){ float a=.5,r=0.; for(int i=0;i<n;i++){ vec4 t=textureLod(tN,p*.125,0.); r+=a*((i&1)==0?t.r:t.g)*2.-a; p=p*2.03+vec3(1.7,9.2,4.1); a*=.52; } return r*1.5; }
void main(){ vec3 d=normalize(uFace*vec3(v*2.-1.,1.));
  vec3 g=vec3(-.858,.4695,.208); float b=dot(d,normalize(g)); float n=fb3(d*3.1+4.,5), k=fb3(d*7.+20.,4);
  float band=exp(-pow(b/(.20+.07*n),2.)); float lane=smoothstep(.02,.34,fb3(d*4.6+9.,5)+.30*exp(-pow(b/.055,2.))-.05);
  o=vec4((vec3(.028,.036,.056)*(1.+1.4*k)+vec3(.040,.027,.022)*exp(-b*b*160.))*band*(1.-.82*lane)*1.05,band); }`

// --- The scene ---
export const SCENE = HEAD + `
in vec2 v; layout(location=0) out vec4 o;
uniform vec2 uRes, uShift; uniform vec3 uEye; uniform mat3 uCam; uniform float uFoc, uTime, uPix, uNear, uFar;
uniform vec4 uS, uB;            // Ignis Prime: where and how large. Umbra Magna: where, and its horizon
uniform vec4 uP[6]; uniform mat3 uR[6]; uniform vec3 uBound[6]; // planets; turned; moons: first, count, reach
uniform vec4 uM[32]; uniform vec4 uMt[32];
uniform vec4 uPe[6], uMe[32]; // planets and moons again, measured from the eye
uniform vec4 uG[13]; uniform vec3 uGc[13]; // glints: what is too small to see as a disc, where on the picture and how bright
uniform float uOrbit[6], uLit[6]; uniform float uLines, uFocus, uDust;
uniform sampler3D tN; uniform samplerCube tGal; uniform sampler2D tD, tHep, tHepN, tSur, tSurN, tArg, tArgN, tAvi, tCld, tCity;
uniform sampler2DArray tMoo, tMooN; // the moons' ground, a layer each: gray, then the Avellinian four
uniform float uMk[32]; // which layer; -1, an unnamed lump of rock
uniform vec3 uAur; uniform int uSteps;

const vec3 STAR = vec3(.70,.83,1.);
float n3(vec3 p){ return texture(tN,p*.125).r*2.-1.; }
float fb3(vec3 p,int n){ float a=.5,r=0.; for(int i=0;i<n;i++){ vec4 t=textureLod(tN,p*.125,0.); r+=a*((i&1)==0?t.r:t.g)*2.-a; p=p*2.03+vec3(1.7,9.2,4.1); a*=.52; } return r*1.5; }
vec2 uvOf(vec3 q){ return vec2(atan(-q.z,q.x)/(2.*PI)+.5, asin(clamp(q.y,-1.,1.))/PI+.5); }
vec4 tex(sampler2D t, vec3 q, float foot){ vec2 uv=uvOf(q); float w=float(textureSize(t,0).x); return textureLod(t,uv,max(0.,log2(foot*w/(2.*PI)))); }
vec4 texA(sampler2DArray t, float l, vec3 q, float foot){ float w=float(textureSize(t,0).x); return textureLod(t,vec3(uvOf(q),l),max(0.,log2(foot*w/(2.*PI)))); }
vec3 spin(vec3 p, vec3 k, float a){ float c=cos(a),s=sin(a); return p*c+cross(k,p)*s+k*dot(k,p)*(1.-c); }

// distance along a ray to a ball, or -1
float ball(vec3 ro, vec3 rd, vec4 s){ vec3 q=ro-s.xyz; float b=dot(q,rd), c=dot(q,q)-s.w*s.w; float h;
  vec3 k=q-b*rd; h=s.w*s.w-dot(k,k); if(h<0.) return -1.; h=sqrt(h); float t=-b-h; if(t>0.) return t; return c<0. ? -b+h : -1.; }

// The dust, the rocks and the falling-off of light were tuned on a tighter
// system; nr takes a distance from the middle back to that one (ROCK_VERT has
// the inverse)
float nr(float r){ return 2.55*pow(max(r,.01)/6.4,.87); }

// a small moon is a lump longer one way than the other. Its long way, a vector
// squared up to the ball it would be, and where a ray meets it
uniform vec3 uLong[32];
vec3 squared(vec3 v, vec3 a){ float d=dot(v,a); return (v-a*d)/.60+a*d; }
float lump(vec3 ro, vec3 rd, vec4 s, int k){ vec3 a=uLong[k], q=squared(ro-s.xyz,a), d=squared(rd,a); float A=dot(d,d), B=dot(q,d)/A; vec3 m=q-d*B; float h=(s.w*s.w-dot(m,m))/A; return h<0.||-B<0.?-1.:-B-sqrt(h); }

// how much of the star a point sees past the planets: soft-edged, as the star has a size
float gSoft=0.; // the least width a shadow's edge may have: a pixel, on the dust
float shade(vec3 p, int skip, int moons){ vec3 L=uS.xyz-p; float D=length(L); L/=D; float s=1.;
  for(int i=0;i<6;i++){ if(i==skip) continue; vec3 q=uP[i].xyz-p; float t=dot(q,L); if(t<=0.||t>D) continue;
    float d=length(q-L*t), w=t/D*uS.w*.05+uP[i].w*.04+gSoft; s*=1.-smoothstep(uP[i].w+w,max(uP[i].w-w,-w*.4),d)*min(1.,uP[i].w/w*1.25); }
  if(moons>=0){ int a=int(uBound[moons].x), n=int(uBound[moons].y); for(int i=a;i<a+n;i++){ vec3 q=uM[i].xyz-p; float t=dot(q,L); if(t<=uM[i].w*1.5) continue;
    float d=length(q-L*t), w=t/D*uS.w*.05+uM[i].w*.1; s*=1.-smoothstep(uM[i].w+w,max(uM[i].w-w,-w*.4),d)*min(1.,uM[i].w/w*1.25); } }
  return s; }
float power(vec3 p){ float r=nr(length(p-uS.xyz)); return 1.45*pow(max(r,.4)/3.,-.30); }

// --- the night sky ---
vec3 starLayer(vec3 d, float f, float keep, float px){
  vec3 a=abs(d); float m=max(a.x,max(a.y,a.z)); vec2 uv; float face; vec3 n=d/m;
  if(m==a.x){uv=n.yz;face=n.x>0.?0.:1.;} else if(m==a.y){uv=n.xz;face=n.y>0.?2.:3.;} else {uv=n.xy;face=n.z>0.?4.:5.;}
  uv=uv*f; vec2 i=floor(uv); vec3 h=h33(vec3(i,face*7.+f)); if(h.x>keep) return vec3(0.);
  vec3 g=h33(vec3(i,face*7.+f+300.)); vec2 q=(uv-i-.25-.5*g.xy)/f; float r=max(px*.90,.0005); float mag=pow(h.y,16.)*3.0+.02+.07*h.y*h.y*h.y;
  vec3 c=mix(vec3(1.,.80,.62),vec3(.66,.80,1.),smoothstep(.15,.75,h.z)); return c*mag*exp(-dot(q,q)/(r*r))*min(1.,.0011/r); }
vec3 sky(vec3 d, float px){
  vec3 c=starLayer(d,30.,.22,px)+starLayer(d,84.,.26,px)*.5+starLayer(d,190.,.40,px)*.30;
  // the Aquila Galaxy stands still, so it is worked out once (GALAXY); a, how thick the band is there
  vec4 g=texture(tGal,d); return (c*(1.+g.a*1.2)+g.rgb)*.85+vec3(.0012,.0016,.0026); }

// --- Ignis Prime ---
vec3 starSkin(vec3 p, vec3 rd){ vec3 n=normalize(p-uS.xyz); float mu=max(0.,-dot(n,rd)); vec3 q=spin(n,vec3(0.,1.,0.),uTime*.012)*2.1; float t=uTime*.02;
  vec3 w=vec3(fb3(q+t,4),fb3(q+5.2-t,4),fb3(q+9.7,4)); float a=fb3(q*1.7+w*1.9+t*.7,6), f=1.-abs(fb3(q*2.6+w*2.6-t,5))*2.4; f=sat(f); f*=f*f;
  float g=fb3(q*13.+w*3.+t*3.,3); float h=sat(.50+a*1.1+f*.30+g*.12);
  vec3 c=mix(vec3(.05,.17,.62),vec3(.24,.46,1.05),smoothstep(.10,.50,h)); c=mix(c,vec3(.98,1.18,1.50),smoothstep(.42,.98,h));
  c+=vec3(1.2,1.45,1.8)*pow(f,3.)*.55; return c*(.42+.52*pow(mu,.6))+vec3(.26,.50,1.25)*pow(1.-mu,3.)*.9; }
// light scattered along a straight stretch of ray, near and wide
float glowOf(vec3 ro, vec3 rd, float T){ vec3 q=uS.xyz-ro; float tc=dot(q,rd), d=max(length(q-rd*tc),uS.w), e=T-tc;
  float A=(atan(e/d)+atan(tc/d)); float n=(A+e*d/(d*d+e*e)+tc*d/(d*d+tc*tc))/(2.*d*d*d); return .0027*A/d+.231*n; }

// --- planets ---
vec3 bump(sampler2D t, vec3 q, vec3 n, mat3 R, float foot, float k){ vec2 g=(tex(t,q,foot).xy-.5)*4.*k; vec3 E=normalize(vec3(q.z,0.,-q.x)+vec3(1e-5,0.,0.)), N=cross(q,E); return normalize(n+transpose(R)*(E*g.x+N*g.y)); }
const float SR[12]=float[12](.27,.25,.19,.21,.15,.17,.13,.23,.12,.14,.18,.11);
const vec2 SL[12]=vec2[12](vec2(24.,-28.),vec2(-31.,8.),vec2(-4.,30.),vec2(-8.,-78.),vec2(33.,52.),vec2(-36.,88.),vec2(52.,8.),vec2(12.,128.),vec2(-54.,-52.),vec2(6.,176.),vec2(-26.,-142.),vec2(41.,-112.));
vec3 baunerth(vec3 q, float foot){ vec3 p=q; float arm=0., eye=0., near=0.; float t=uTime*.03;
  for(int i=0;i<12;i++){ vec2 l=SL[i]*PI/180.; l.y+=t*.05*cos(l.x*3.); vec3 c=vec3(cos(l.x)*cos(l.y),sin(l.x),-cos(l.x)*sin(l.y)); float d=acos(clamp(dot(q,c),-1.,1.))/SR[i]; if(d>1.9) continue;
    float s=l.x>0.?1.:-1., f=smoothstep(1.9,.0,d); f*=f; p=spin(p,c,s*5.6*f); vec3 u=normalize(cross(vec3(0.,1.,0.),c)); float ph=atan(dot(q,cross(c,u)),dot(q,u));
    float a=.5+.5*sin(ph*2.*s+7.5*log(d+.06)+t*7.*s+float(i)); float m=smoothstep(1.25,.45,d)*smoothstep(.0,.12,d); arm+=a*m; eye+=exp(-d*d*90.)*.7+exp(-pow((d-.17)/.05,2.))*.35; near=max(near,smoothstep(1.3,.5,d)); }
  vec3 w=p*vec3(2.1,3.4,2.1); vec3 k=vec3(fb3(w+t*.35,4),fb3(w+7.,4),fb3(w+13.-t*.3,4)); float a=fb3(w*1.25+k*2.3,6), b=fb3(w*3.1+k*3.2+4.,5), z=foot<.02?fb3(w*13.+k*6.,4):0.;
  vec3 c=mix(vec3(.665,.755,.700),vec3(.955,.905,.770),sat(.56+a*1.30)); c=mix(c,vec3(.86,.735,.55),smoothstep(.08,.60,b)*.45); c=mix(c,vec3(.60,.72,.70),smoothstep(.08,.55,-b-a*.3)*.55);
  c=mix(c,vec3(1.,.955,.86),sat(arm*(.62+b*.8))*.62); c=mix(c,vec3(.58,.68,.655),near*sat(.55-arm)*.50); c+=vec3(.10,.09,.07)*eye; c*=1.+z*.12+b*.10;
  c=mix(c,vec3(.72,.74,.83),smoothstep(.62,1.,abs(q.y))*.5); return c*c*.98; }
vec3 celithea(vec3 q, float foot){ float t=uTime*.01; vec3 w=vec3(q.x*1.2,q.y*7.,q.z*1.2); vec3 k=vec3(fb3(w*.7+t,3),fb3(w*.7+5.,3),0.); float la=q.y+k.x*.05;
  float a=fb3(vec3(q.x*.9,la*13.,q.z*.9)+3.+vec3(t*2.,0.,0.),5), b=fb3(vec3(q.x*2.2,la*38.,q.z*2.2)+k*1.5,4); vec3 c=mix(vec3(.010,.235,.240),vec3(.040,.440,.395),sat(.5+a*1.0+.25*q.y));
  c+=vec3(.05,.20,.17)*pow(sat(b*1.5),3.)+vec3(.01,.03,.03)*b; c=mix(c,vec3(.14,.48,.47),smoothstep(.60,1.,abs(q.y))*.45);
  float s=length((q-normalize(vec3(.75,-.36,-.5)))*vec3(1.,2.1,1.)); c*=1.-.35*smoothstep(.20,.06,s); c+=vec3(.12,.25,.24)*exp(-pow((s-.21)/.03,2.))*.5; return c; }
const vec3 AIR[6]=vec3[6](vec3(0.),vec3(.95,.52,.20),vec3(.26,.52,1.),vec3(.72,.78,.95),vec3(.25,.35,.5),vec3(.10,.85,.80));
const float AIRH[6]=float[6](.0,.016,.018,.012,.004,.022), AIRK[6]=float[6](0.,.55,1.,.55,.06,.75);

vec3 planet(int i, vec3 p, vec3 n, vec3 rd, float t){ vec4 P=uP[i]; mat3 R=uR[i]; vec3 q=R*n, L=normalize(uS.xyz-p); float nv=max(.06,-dot(n,rd)), foot=t*uPix/(P.w*nv);
  float I=power(p)*shade(p,i,i); vec3 c, a=AIR[i]; float nl=dot(n,L); vec3 lit=STAR*I, r; vec3 N=n;
  if(i==0){ c=tex(tHep,q,foot).rgb; c*=c; N=bump(tHepN,q,n,R,foot,1.5); if(foot<.004){ float f=fb3(q*420.,3); c*=1.+f*.35*(1.-foot/.004); } r=c*lit*pow(sat(dot(N,L)),.82)*sat(nl*6.+.2)*.82; }
  else if(i==1){ c=tex(tSur,q,foot).rgb; c*=c; N=bump(tSurN,q,n,R,foot,1.15); float hz=smoothstep(.10,.50,fb3(q*vec3(2.,4.,2.)+uTime*.004,6)); r=c*lit*sat(dot(N,L)*.92+.06)*smoothstep(-.08,.16,nl)*.86; r=mix(r,vec3(.62,.42,.22)*lit*sat(nl+.05),hz*.14); }
  else if(i==2){ vec3 qm=vec3(q.x,-q.y,q.z); vec4 s=tex(tAvi,qm,foot); c=pow(s.rgb,vec3(2.1)); c=mix(vec3(dot(c,vec3(.3,.6,.1))),c,.86)*1.75; float sea=sat((s.a-.5)*2.); vec3 qc=spin(q,vec3(0.,1.,0.),uTime*.0016); float cl=tex(tCld,qc,foot).r; vec3 Lq=R*L; float cs=tex(tCld,normalize(qc+spin(Lq,vec3(0.,1.,0.),uTime*.0016)*.012),foot*2.).r;
    vec3 H=normalize(L-rd); float sp=pow(sat(dot(n,H)),90.)*sea*(1.-cl)*.9; float dl=smoothstep(-.10,.20,nl); r=(c*(1.-.55*cs)*sat(nl+.02)*1.25+sp*vec3(.9,.95,1.))*lit; r=mix(r,vec3(.93)*lit*sat(nl*.95+.05)*(.75+.35*cl),cl*.92);
    r*=mix(vec3(1.15,.62,.36),vec3(1.),smoothstep(-.02,.24,nl)); float city=tex(tCity,qm,foot).r; r+=vec3(1.,.66,.30)*city*city*(1.-dl)*(1.-.8*cl)*1.6; }
  else if(i==3){ c=baunerth(q,foot); r=c*lit*pow(sat((nl+.10)/1.10),1.25)*1.05; }
  else if(i==4){ c=tex(tArg,q,foot).rgb; c*=c; N=bump(tArgN,q,n,R,foot,.85); if(foot<.004) c*=1.+fb3(q*300.,3)*.16*(1.-foot/.004); vec3 H=normalize(L-rd); r=c*lit*sat(dot(N,L))*1.02+STAR*I*pow(sat(dot(N,H)),36.)*.13*c.b; }
  else { c=celithea(q,foot); r=c*lit*pow(sat((nl+.10)/1.10),1.25)*1.25;
    // the rings' shadow across it
    vec3 ax=vec3(R[0].y,R[1].y,R[2].y); float dn=dot(ax,L), tt=-dot(p-P.xyz,ax)/dn; if(tt>0.){ float rr=length(p+L*tt-P.xyz)/P.w; r*=1.-.34*smoothstep(1.48,1.56,rr)*smoothstep(2.24,2.10,rr); } }
  float day=smoothstep(-.18,.35,nl), rim=pow(1.-max(0.,-dot(n,rd)),3.2); r+=a*lit*AIRK[i]*day*(rim*.62+.035); return r; }

const float MB[5]=float[5](1.3,.95,.9,.55,1.15);
vec3 moonSkin(int k, vec3 p, vec3 n, vec3 rd, float t){ vec4 P=uM[k]; vec3 L=normalize(uS.xyz-p), Y=vec3(0.,1.,0.); float a=uMt[k].w, m=max(uMk[k],0.); if(uMk[k]<0.){ vec3 w=uLong[k]; n=normalize(squared(squared(n,w),w)); }
  vec3 q=spin(n,Y,a); float nv=max(.08,-dot(n,rd)), foot=t*uPix/(P.w*nv), nl=dot(n,L); vec4 s=texA(tMoo,m,q,foot); vec3 c=s.rgb*s.rgb; vec2 g=(texA(tMooN,m,q,foot).xy-.5)*4.*MB[int(m)]; vec3 E=normalize(vec3(q.z,0.,-q.x)+1e-5), N=cross(q,E); N=normalize(n+spin(E*g.x+N*g.y,Y,-a));
  vec3 lit=STAR*power(p)*shade(p,-1,-1), H=normalize(L-rd), r;
  if(m<.5) return c*uMt[k].rgb*lit*(sat(dot(N,L))*1.15+.005);
  if(foot<.005) c*=1.+fb3(q*230.,4)*.38*(1.-foot/.005);
  if(m<1.5){ r=c*lit*sat(dot(N,L))*1.08; float beat=.72+.28*sin(uTime*.9+fb3(q*5.,2)*11.); r+=(vec3(3.6,.80,.10)*s.a*s.a+vec3(1.1,.14,.01)*s.a*.45)*beat*(1.15-.95*sat(nl*2.6)); }
  else if(m<2.5){ r=c*lit*sat(dot(N,L))*1.20; float h=sat(dot(N,H)); r+=lit*s.a*(pow(h,70.)*.62+pow(h,11.)*.050)*smoothstep(-.02,.12,nl)+lit*vec3(.45,.60,.90)*pow(1.-nv,4.)*.13*sat(nl+.15)*s.a; }
  else if(m<3.5){ float day=smoothstep(-.24,.50,nl), cb=smoothstep(-.05,.45,fb3(vec3(q.x*1.7,q.y*7.,q.z*1.7)+vec3(uTime*.012,0.,uTime*.007),6)); r=c*lit*sat(dot(N,L)*.95+.05)*1.15+lit*s.a*pow(sat(dot(n,H)),110.)*1.1;
    vec3 air=mix(vec3(.66,.31,.085),vec3(.96,.64,.30),cb*.75+.10*q.y); r=mix(r,air*lit*day*.92,sat(.18+.40*cb*cb+.66*pow(1.-nv,1.7)-.10*s.a)); r+=vec3(.26,.36,.95)*lit*pow(1.-nv,5.)*day*.55; }
  else r=c*lit*sat(dot(N,L))*.98;
  // Baunerth's own light on the side that faces it
  vec3 Q=uP[3].xyz-p; float D=length(Q); Q/=D; float full=sat(.5-.5*dot(Q,L)); return r+c*vec3(.80,.86,.84)*sat(dot(n,Q)*.75+.25)*full*.055; }

// what stands off two of the moons: Taurelia's haze, seen edge on with a thin blue
// layer over it, and Virella's plumes, thrown up and falling back like fountains
const vec2 VL[5]=vec2[5](vec2(16.,34.),vec2(-33.,112.),vec2(50.,-68.),vec2(-9.,-152.),vec2(-24.,-22.));
vec3 moonAir(vec3 off, vec3 rd, float hit){ vec3 s=vec3(0.);
  { vec4 P=uMe[3]; float tc=dot(P.xyz,rd)-dot(off,rd); vec3 k=P.xyz-off-rd*tc; float d=length(k)/P.w; if(tc>0.&&d>1.&&d<1.2&&(hit<0.||hit>tc-P.w)){ vec3 n=-k/(d*P.w), w=uM[3].xyz, L=normalize(uS.xyz-w); float day=smoothstep(-.45,.5,dot(n,L)); s+=STAR*power(w)*shade(w,-1,-1)*day*(vec3(1.,.55,.20)*exp(-(d-1.)/.020)*.75+vec3(.30,.42,1.)*exp(-pow((d-1.050)/.0190,2.))*.17); } }
  vec4 P=uMe[1]; if(P.w>uPix*length(P.xyz)*9.){ vec3 q=P.xyz-off; float tc=dot(q,rd), dm=length(q-rd*tc)/P.w; if(tc>0.&&dm<1.42){ float jit=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); vec3 w=uM[1].xyz, L=normalize(uS.xyz-w), lit=STAR*power(w)*shade(w,-1,-1);
    // in the moon's own turn and size; only the plumes the ray goes through are walked
    vec3 yo=spin(-q,vec3(0.,1.,0.),uMt[1].w)/P.w, yd=spin(rd,vec3(0.,1.,0.),uMt[1].w), yl=spin(L,vec3(0.,1.,0.),uMt[1].w); float end=hit>0.?hit/P.w:1e9;
    for(int v=0;v<5;v++){ vec2 l=VL[v]*PI/180.; vec3 V=vec3(cos(l.x)*cos(l.y),sin(l.x),-cos(l.x)*sin(l.y)), m=V*1.15-yo; float mid=dot(m,yd), d2=dot(m-yd*mid,m-yd*mid); if(d2>.17) continue; float hf=sqrt(.17-d2), st=hf/7., top=.19+.15*fract(float(v)*.37+.2);
      for(int i=0;i<14;i++){ float t=mid-hf+st*(float(i)+jit); if(t>end) break; vec3 y=yo+yd*t; float h=length(y)-1., u=h/top; if(h<0.||u>1.) continue; float al=dot(y,V), rho=length(y-V*al)/al, sb=dot(y,yl), sun=sb>0.?1.:smoothstep(.97,1.03,length(y-yl*sb)); vec3 e=(y-V*al)*24.; float n=sat(.55+1.15*fb3(vec3(e.x*1.3,(e.y+e.z)*1.3,h*15.-uTime*.40+float(v)*5.),4));
        float wide=top*1.05*pow(sat(1.-u),.42)*smoothstep(-.06,.42,u), shell=exp(-pow((rho-wide)/(.050+.035*u),2.))*.34, fill=exp(-rho*rho/(wide*wide*.8+.0004))*.40, core=exp(-rho*rho/(.0004+.0045*u))*exp(-u*2.6)*3.2; s+=(shell+fill+core)*n*smoothstep(1.,.45,u)*st*(vec3(.93,.95,.78)*lit*sun*1.05+vec3(1.9,.46,.06)*exp(-u*6.)*.70); } } } }
  return s; }

// --- the dust disc, lying in the planets' plane ---
float gDepth, gWide=1.; // how far the first solid thing is; and how much a bent ray blurs what it reads
const float LANE[6]=float[6](.30,.32,.36,1.5,.55,2.2);
vec4 disc(vec3 p, vec3 rd, float t){ float r=length(p.xz), R=nr(r); if(R<1.9||R>21.||uDust<=0.) return vec4(0.);
  float th=atan(-p.z,p.x), px=t*uPix*gWide, sl=max(abs(rd.y),.02);
  vec2 er=p.xz/r, et=vec2(-er.y,er.x), h=normalize(rd.xz+1e-6), s=vec2(-h.y,h.x); // footprint of the pixel on the plane
  vec2 a=s*px, b=h*px/sl; float lr=log(r); vec3 L=uS.xyz-p; float D=length(L); L/=D;
  float T=80., ph=uTime/T, wsum=0., big=0., body=0., ring=0., fine=0., grain=0.; float om=2.2*pow(R,-1.5);
  vec2 dA=vec2(dot(a,et)/r/(2.*PI),dot(a,er)/r), dB=vec2(dot(b,et)/r/(2.*PI),dot(b,er)/r);
  // five readings of the dust sheet, wound along slightly open spirals; two copies
  // cross-fade as the inner dust overtakes the outer, so it never winds up tight
  #define RD(X,Y,S,O) textureGrad(tD,vec2(tt*X,lr*Y+tt*S+O),vec2(dA.x*X,dA.y*Y+dA.x*S),vec2(dB.x*X,dB.y*Y+dB.x*S))
  for(int k=0;k<2;k++){ float f=fract(ph+float(k)*.5), w=1.-abs(2.*f-1.); float tt=(th-om*(f-.5)*T*.10)/(2.*PI)+float(k)*.37; float wv=(RD(1.,.7,1.,.2).a-.5);
    vec4 x=RD(2.,1.25,1.,wv*.2); big+=w*x.b; body+=w*x.g; vec4 y=RD(1.,3.6,2.,wv*.16); ring+=w*(y.g*.6+y.r*.4); fine+=w*RD(1.,13.,5.,wv*.5).g; grain+=w*RD(26.,40.,3.,0.).g; wsum+=w; }
  big/=wsum; body/=wsum; ring/=wsum; fine/=wsum; grain/=wsum;
  float d=.20+.95*smoothstep(.28,.74,big*.52+ring*.26+body*.22); d*=.60+.82*smoothstep(.20,.82,ring*.56+fine*.44); d*=.84+.32*grain;
  d*=smoothstep(2.0,2.75,R+(big-.5)*.4)*(1.-smoothstep(11.5,20.,R+(big-.5)*6.));
  for(int i=0;i<6;i++){ float w=uP[i].w; float g=(r-uOrbit[i])/LANE[i]; d*=1.-(i==3?.72:i==5?.62:.30)*exp(-g*g); vec2 q=p.xz-uP[i].xz; d*=smoothstep(3.,45.,length(q)/w); } // each planet keeps its lane clear
  float alpha=1.-exp(-d*(.80+.55*min(1.,.25/sl)));
  // lit from one side: ridges that face the star catch it
  float relief=.90+.80*(fine-.5)+.9*(ring-.5)+.35*(grain-.5)+.9*(body-.5);
  gSoft=px*1.1; float sh=shade(p,-1,-1); gSoft=0.; float ND=max(nr(D),1.9), E=3.9*pow(ND/2.4,-1.30)+.10*exp(-ND*.10); float fw=.65+.9*pow(sat(dot(rd,-L)*.5+.5),5.);
  vec3 c=mix(vec3(.76,.79,.86),vec3(.86,.72,.60),smoothstep(3.5,12.,R)); c=mix(c,vec3(.86,.87,.90),sat(ring*1.8-.85)*.4); c=mix(c,vec3(.70,.60,.52),smoothstep(.55,.75,body)*.35);
  vec3 L3=c*STAR*E*max(.08,relief)*fw*(sh*.985+.015)*.40;
  // orbits, the lit one brighter
  if(uLines>0.) for(int i=0;i<6;i++){ float w=max(length(vec2(dot(a,er),dot(b,er))),.00003); float l=exp(-pow((r-uOrbit[i])/(w*(uLit[i]>0.?1.25:.95)),2.)); l*=.42*uLit[i]+.075*uLines; l*=smoothstep(1.4,5.,length(p-uP[i].xyz)/uP[i].w); L3+=vec3(.55,.72,1.)*l/max(alpha,.25); alpha=max(alpha,min(.25,l)); }
  alpha*=mix(1.,smoothstep(.01,.09,abs(rd.y)),(gWide-1.)/1.6); if(uFocus>0.) alpha*=mix(.10,1.,smoothstep(.45,1.10,t/uFocus)); return vec4(L3,alpha*.93*uDust); }

// Celithea's rings: thin, faint, with waves and gaps
vec4 rings(vec3 p, vec3 rd){ vec4 P=uP[5]; float r=length(p-P.xyz)/P.w; if(r<1.40||r>2.36) return vec4(0.); float n=fb3(vec3(r*26.,3.,1.),5), m=fb3(vec3(r*90.,8.,2.),3);
  float d=smoothstep(1.46,1.56,r)*smoothstep(2.30,2.16,r)*(.26+.55*sat(.5+n*1.3)+.2*m); d*=1.-.9*exp(-pow((r-1.86)/.022,2.)); d*=1.-.7*exp(-pow((r-1.69)/.012,2.)); d+=.35*exp(-pow((r-2.23)/.012,2.));
  vec3 L=normalize(uS.xyz-p), q=P.xyz-p; float t=dot(q,L), k=t>0.?smoothstep(P.w*.97,P.w*1.03,length(q-L*t)):1.; float fw=.6+1.3*pow(sat(dot(rd,L)),4.); return vec4(vec3(.66,.78,.82)*STAR*power(p)*k*fw*.75,sat(d*.24)); }

// The crown of light over Celithea's magnetic north
vec3 aurora(vec3 ro, vec3 rd, float hit){ vec4 P=uP[5]; vec3 q=P.xyz-ro; float tc=dot(q,rd); if(tc<0.||length(q-rd*tc)>P.w*1.30) return vec3(0.); vec3 s=vec3(0.); vec3 m=uAur, u=normalize(cross(m,vec3(.3,.1,1.))), w=cross(m,u);
  for(int k=0;k<22;k++){ float H=(float(k)+fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453))/22., R=P.w*(1.004+.20*H); vec3 o1=ro-P.xyz; float b=dot(o1,rd), c=dot(o1,o1)-R*R, h=b*b-c; if(h<0.) continue; h=sqrt(h);
    for(int j=0;j<2;j++){ float t=j==0?-b-h:-b+h; if(t<0.||(hit>0.&&t>hit)) continue; vec3 x=(o1+rd*t)/R; float a=acos(clamp(dot(x,m),-1.,1.)), f=atan(dot(x,w),dot(x,u)); vec2 cs=vec2(cos(f),sin(f));
      float n=fb3(vec3(cs*1.6,uTime*.05),3); float ring=.34+.055*n; float g=exp(-pow((a-ring)/.020,2.))+.35*exp(-pow((a-ring-.06)/.03,2.)); float ray=.30+1.1*pow(sat(.5+fb3(vec3(cs*17.,uTime*.10),3)*1.1),2.2);
      float lim=1./max(.22,abs(dot(x,rd))); vec3 col=mix(vec3(.12,1.,.62),vec3(.50,.22,1.),smoothstep(.10,.75,H)); s+=col*g*ray*exp(-H*2.0)*min(lim,3.)*.095; } }
  return s; }

vec3 halo(vec3 ro, vec3 rd, float hit){ vec3 s=vec3(0.); for(int i=1;i<6;i++){ vec3 q=uP[i].xyz-ro; float tc=dot(q,rd); if(tc<0.||(hit>0.&&hit<tc-uP[i].w)) continue; vec3 k=q-rd*tc; float d=length(k)/uP[i].w; if(d<1.||d>1.25) continue;
    vec3 n=-k/(d*uP[i].w); vec3 L=normalize(uS.xyz-uP[i].xyz); s+=AIR[i]*STAR*power(uP[i].xyz)*AIRK[i]*smoothstep(-.35,.45,dot(n,L))*exp(-(d-1.)/AIRH[i])*.55; } return s; }

// everything on one straight stretch of ray. Returns true when something solid stops it

bool stretch(vec3 ro, vec3 rd, float T, float base, inout vec3 col, inout float tr){ vec3 off=ro-uEye;
  float hit=T; int id=-1; float t=ball(ro,rd,uS); if(t>0.&&t<hit){hit=t;id=20;}
  for(int i=0;i<6;i++){ t=ball(off,rd,uPe[i]); if(t>0.&&t<hit){hit=t;id=i;} if(uBound[i].y>0.){ t=ball(off,rd,vec4(uPe[i].xyz,uBound[i].z)); if(t>0.&&(id<0||t<hit||length(ro-uP[i].xyz)<uBound[i].z)){ int a=int(uBound[i].x), n=int(uBound[i].y); for(int k=a;k<a+n;k++){ float u=ball(off,rd,uMe[k]); if(u>0.&&uMk[k]<0.) u=lump(off,rd,uMe[k],k); if(u>0.&&u<hit){hit=u;id=100+k;} } } } }
  // the two thin sheets, nearest first
  float td=-ro.y/rd.y; vec4 A=(td>0.&&td<hit)?disc(ro+rd*td,rd,base+td):vec4(0.); vec3 ax=vec3(uR[5][0].y,uR[5][1].y,uR[5][2].y); float tg=dot(uP[5].xyz-ro,ax)/dot(rd,ax); vec4 G=(tg>0.&&tg<hit)?rings(ro+rd*tg,rd):vec4(0.);
  if(tg<td){ vec4 s=A; A=G; G=s; }
  float end=id>=0?hit:-1.;
  float far=min(hit,80.), sheet=min(far,A.a>0.||G.a>0.?max(min(td>0.?td:far,tg>0.?tg:far),0.):far);
  col+=tr*(glowOf(ro,rd,sheet)*STAR+halo(ro,rd,end)+moonAir(off,rd,end)+aurora(ro,rd,end));
  col+=tr*A.rgb*A.a; tr*=1.-A.a; col+=tr*G.rgb*G.a; tr*=1.-G.a; if(sheet<far) col+=tr*glowOf(ro+rd*sheet,rd,far-sheet)*STAR;
  if(id<0) return false; vec3 p=ro+rd*hit; if(gDepth>1e8) gDepth=base+hit;
  col+=tr*(id==20?starSkin(p,rd):id>=100?moonSkin(id-100,p,(off+rd*hit-uMe[id-100].xyz)/uMe[id-100].w,rd,base+hit):planet(id,p,(off+rd*hit-uPe[id].xyz)/uPe[id].w,rd,base+hit)); tr=0.; return true; }

// how hard Umbra Magna turns light at a distance (squared, in horizons), let down to nothing at the edge of its reach
float pull(float r2, float l){ float r=sqrt(r2); return l/(r2*r2*r)*(r>8.?1.-smoothstep(8.,15.,r):1.); }
void main(){
  vec2 c=(gl_FragCoord.xy-.5*uRes)/uRes.y*2.-uShift; vec3 rd=normalize(uCam*vec3(c,-uFoc)), ro=uEye, col=vec3(0.); float tr=1.; gDepth=1e9; float px=uPix;
  float rs=uB.w, RL=rs*15.; vec3 q=ro-uB.xyz; float b=dot(q,rd), k2=dot(q-rd*b,q-rd*b), h=RL*RL-k2; float base=0.;
  bool by=h>0.&&-b+sqrt(max(h,0.))>0.; float t0=by?max(0.,-b-sqrt(h)):1e4; bool stop=stretch(ro,rd,t0,0.,col,tr);
  if(by&&!stop){ // near Umbra Magna: from the edge of its reach, follow the light round it.
    // Nothing else stands within that reach (scene.ts sees to it), so the light is only
    // turned here: the star, the dust and the sky are met again beyond
    base=t0; vec3 x=(q+rd*t0)/rs, vv=rd, x0=x; float gone=0.;
    for(int i=0;i<uSteps;i++){ float r2=dot(x,x), r=sqrt(r2), in_=dot(x,vv); if(r<1.5&&in_<0.){ stop=true; break; } if(r>15.01&&in_>0.) break; // inward of 1.5 nothing comes back
      // fourth-order steps: few, and closer to the true path than many small ones
      float dt=r*.17, H=dt*.5; vec3 L=cross(x,vv); float l=-1.5*dot(L,L); vec3 a1=x*pull(r2,l), v2=vv+a1*H, a2, a3, v3, v4; vec3 y=x+vv*H; a2=y*pull(dot(y,y),l); v3=vv+a2*H; y=x+v2*H; a3=y*pull(dot(y,y),l); v4=vv+a3*dt; y=x+v3*dt;
      vec3 x1=x+(vv+2.*(v2+v3)+v4)*(dt/6.); vv=normalize(vv+(a1+2.*(a2+a3)+y*pull(dot(y,y),l))*(dt/6.)); gone+=length(x1-x); x=x1; }
    // the star's glow along the way, taken as straight across
    vec3 way=x-x0; float across=length(way); col+=tr*glowOf(uB.xyz+x0*rs,way/max(across,1e-4),across*rs)*STAR*(stop?.12:1.); base+=gone*rs;
    if(stop) gDepth=min(gDepth,base);
    else { ro=uB.xyz+x*rs; float bent=smoothstep(.0,.16,length(vv-rd)); rd=vv; gWide=1.+1.6*bent; stop=stretch(ro,rd,1e4,base,col,tr); }
  }
  if(!stop) col+=tr*sky(rd,px);
  for(int i=0;i<13;i++) if(uG[i].z>0.){ vec2 g=(gl_FragCoord.xy-uG[i].xy)/uG[i].w; float e=dot(g,g); if(e<40.) col+=uGc[i]*uG[i].z*(exp(-e)+.05*exp(-e*.16)); }
  o=vec4(min(col,vec3(60.)),gDepth>1e8?1.:0.);
  float z=gDepth>1e8?uFar:gDepth*dot(normalize(uCam*vec3(c,-uFoc)),uCam*vec3(0.,0.,-1.)); z=clamp(z,uNear,uFar); gl_FragDepth=(uFar/(uFar-uNear))*(1.-uNear/z);
}`

// --- rocks ---
export const ROCK_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aP; layout(location=1) in vec4 aO; layout(location=2) in vec4 aS; // radius, angle, height, size; stretch, seed
uniform vec3 uEye; uniform mat3 uCam; uniform float uFoc, uAsp, uTime, uNear, uFar; uniform vec2 uShift; uniform vec4 uS, uB, uP[6]; out vec3 vW; out vec3 vO; out vec3 vN; out float vL; flat out float vK;
void main(){ float a=aO.y+2.2*pow(aO.x,-1.5)*uTime*.10, R=6.4*pow(aO.x/2.55,1.1494); vec3 c=vec3(cos(a)*R,aO.z*2.4,-sin(a)*R); float sz=min(aO.w*2.,length(c-uEye)*.0020*(.35+aO.w*26.));
  // one all but straight behind Umbra Magna would be drawn out into a ring, which a
  // rock's few corners cannot make: they fly apart into sheets. It shrinks away instead
  { vec3 e=c-uEye, bd=uB.xyz-uEye; float dl=length(bd), zb=dot(e,bd)/dl; if(zb>dl) sz*=smoothstep(.28,.75,length(e/zb*dl-bd)/sqrt(2.*uB.w*dl*(zb-dl)/zb)); } float k=aS.w;
  float s=uTime*(.10+.25*fract(k*7.3))+k*40.; vec3 ax=normalize(vec3(sin(k*91.),cos(k*37.),sin(k*53.)+.1)); vec3 nn=normalize(aP/aS.xyz); vO=aP*2.+k*9.; vec3 p=aP*aS.xyz*sz; p=p*cos(s)+cross(ax,p)*sin(s)+ax*dot(ax,p)*(1.-cos(s)); nn=nn*cos(s)+cross(ax,nn)*sin(s)+ax*dot(ax,nn)*(1.-cos(s)); vN=nn; vec3 w=c+p;
  vec3 L=uS.xyz-c; float D=length(L); L/=D; float sh=1.; for(int i=0;i<6;i++){ vec3 q=uP[i].xyz-c; float t=dot(q,L); if(t<=0.||t>D) continue; float d=length(q-L*t), wd=t/D*uS.w*.05+uP[i].w*.04; sh*=1.-smoothstep(uP[i].w+wd,max(uP[i].w-wd,-wd*.4),d)*min(1.,uP[i].w/wd*1.25); }
  // behind Umbra Magna a rock is seen shifted outward, as its light is bent
  vec3 e=w-uEye, bd=uB.xyz-uEye; float dl=length(bd); vec3 bn=bd/dl; float zb=dot(e,bn); if(zb>dl){ vec3 o=e/zb*dl-bd; float be=length(o), te2=4.*uB.w*dl*(zb-dl)/zb*.5; float th=.5*(be+sqrt(be*be+4.*te2)); float f=1.-smoothstep(uB.w*8.,uB.w*15.,be); w=uEye+(bd+o*mix(1.,th/be,f))*zb/dl; }
  vec3 v=transpose(uCam)*(w-uEye); vW=w; vL=sh*1.7*pow(max(2.55*pow(D/6.4,.87),.4)/3.,-.45); vK=fract(k*13.7); float z=-v.z; gl_Position=vec4((v.x*uFoc+uShift.x*z)/uAsp,v.y*uFoc+uShift.y*z,(uFar/(uFar-uNear))*(z-uNear)*2.-z,z); }`
export const ROCK_FRAG = `#version 300 es
precision highp float; precision highp sampler3D; in vec3 vW, vO, vN; in float vL; flat in float vK; uniform vec4 uS; uniform sampler3D tN; layout(location=0) out vec4 o;
float h(vec3 p){ return texture(tN,p*.11).r*.6+texture(tN,p*.31).g*.26+texture(tN,p*.83).r*.14+smoothstep(.35,.1,texture(tN,p*.16+.3).b)*-.22; }
void main(){ vec3 n=normalize(vN); float a=h(vO); vec3 dx=dFdx(vW), dy=dFdy(vW); vec3 r1=cross(dy,n), r2=cross(n,dx); float det=dot(dx,r1); float sz=length(dx)/max(length(dFdx(vO)),1e-6); vec3 g=sign(det)*(dFdx(a)*r1+dFdy(a)*r2)*sz*2.6; float fw=length(fwidth(vO)); n=normalize(abs(det)*n-g/(1.+fw*fw*30.));
  vec3 L=normalize(uS.xyz-vW); float d=clamp(dot(n,L),0.,1.); vec3 c=mix(vec3(.13,.115,.10),vec3(.34,.31,.28),vK*vK)*(.6+.8*a); o=vec4(c*vec3(.72,.84,1.)*vL*(d*1.35+.010),0.); }`

// --- the map, curling into Avium ---
// The Atlas's own square, laid over the picture where the Map had it (uF, uG) and
// wrapped onto the globe as uK goes from 0 to 1, the middle first and the edges
// after it. The square is the globe slit along one meridian (fromGeo in main.ts),
// so nothing tears: its four sides close up on the far side.
export const SHEET_VERT = `#version 300 es
precision highp float; layout(location=0) in vec2 aM; const float PI=3.14159265359, S=.70710678;
uniform vec4 uF; uniform vec3 uG, uC; uniform mat3 uM; uniform float uR, uK, uFoc, uAsp; uniform vec2 uShift; out vec2 vM; out vec3 vN;
void main(){ vM=aM; vec2 d=aM-.5; float u=(d.x-d.y)*S, v=-(d.x+d.y)*S, la=v/S*PI*.5, hw=S-abs(v), lo=hw<1e-6?0.:u/hw*PI;
  vec3 q=vec3(cos(la)*cos(lo),sin(la),-cos(la)*sin(lo)), n=uM*q; float k=clamp(uK*1.5-.5*acos(clamp(q.x,-1.,1.))/PI,0.,1.); k=k*k*(3.-2.*k);
  vec2 m=(aM-uF.xy)*uG.x; m=vec2(m.x*uG.y-m.y*uG.z,m.x*uG.z+m.y*uG.y); vec2 s=uF.zw+vec2(m.x,-m.y); float D=-uC.z;
  vec3 p=mix(vec3((s-uShift)*D/uFoc,uC.z),uC+n*uR,k); vN=normalize(mix(vec3(0.,0.,1.),n,k)); float w=-p.z;
  gl_Position=vec4((p.x*uFoc+uShift.x*w)/uAsp,p.y*uFoc+uShift.y*w,clamp(w/D-1.,-.99,.99)*w,w); }`
export const SHEET_FRAG = `#version 300 es
precision highp float; in vec2 vM; in vec3 vN; uniform sampler2D t; uniform vec3 uL; uniform float uLit, uAlpha; layout(location=0) out vec4 o; const float PI=3.14159265359, S=.70710678;
void main(){ vec2 d=vM-.5; float u=(d.x-d.y)*S, v=-(d.x+d.y)*S, hw=max(S-abs(v),1e-5); vec3 c=texture(t,vec2(u/hw*.5+.5,.5-v/S*.5)).rgb; vec3 n=normalize(vN); float l=dot(n,uL);
  vec3 a=c*(.07+1.18*smoothstep(-.12,.75,l))+vec3(.16,.32,.62)*pow(1.-max(n.z,0.),3.)*smoothstep(-.3,.5,l); o=vec4(mix(c,a,uLit),uAlpha); }`

// --- finishing ---
export const DOWN = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D t; uniform float uFirst;
void main(){ vec2 p=1./vec2(textureSize(t,0)); vec3 c=vec3(0.); float w=0.; for(int i=0;i<4;i++){ vec2 s=vec2(i&1,i>>1)*2.-1.; vec3 a=texture(t,v+s*p).rgb; float k=uFirst>0.?1./(1.+max(a.r,max(a.g,a.b))*.35):1.; c+=a*k; w+=k; } c/=w; if(uFirst>0.) c*=smoothstep(.55,2.2,max(c.r,max(c.g,c.b))); o=vec4(c,1.); }`
export const UP = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D t; uniform float uK;
void main(){ vec2 p=1./vec2(textureSize(t,0)); vec3 c=vec3(0.); for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++) c+=texture(t,v+vec2(x,y)*p).rgb*float((2-abs(x))*(2-abs(y))); o=vec4(c/16.*uK,1.); }`
// tone, then a light smoothing of hard edges
export const TONE = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D t, tB; uniform float uBloom;
void main(){ vec3 c=texture(t,v).rgb+texture(tB,v).rgb*uBloom; vec2 q=(v-.5)*1.; c*=1.-dot(q,q)*.45; c*=.92;
  c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); c=clamp(c,0.,1.); c=pow(c,vec3(1./2.2)); o=vec4(c,dot(c,vec3(.299,.587,.114))); }`
export const FINISH = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D t, tS; uniform float uTime;
void main(){ vec2 p=1./vec2(textureSize(t,0)); vec4 m=texture(t,v); float solid=min(texture(tS,v).a,min(min(texture(tS,v-p).a,texture(tS,v+p).a),min(texture(tS,v+vec2(p.x,-p.y)).a,texture(tS,v+vec2(-p.x,p.y)).a))); float a=texture(t,v+vec2(-1.,-1.)*p).a,b=texture(t,v+vec2(1.,-1.)*p).a,c=texture(t,v+vec2(-1.,1.)*p).a,d=texture(t,v+p).a; float lo=min(m.a,min(min(a,b),min(c,d))),hi=max(m.a,max(max(a,b),max(c,d))); vec3 r=m.rgb;
  if(solid<.5&&hi-lo>max(.04,hi*.11)){ vec2 g=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); float k=1./(min(abs(g.x),abs(g.y))+max((a+b+c+d)*.03125,.0078)); g=clamp(g*k,-8.,8.)*p; vec3 A=.5*(texture(t,v+g*(1./3.-.5)).rgb+texture(t,v+g*(2./3.-.5)).rgb), B=A*.5+.25*(texture(t,v-g*.5).rgb+texture(t,v+g*.5).rgb); float l=dot(B,vec3(.299,.587,.114)); r=(l<lo||l>hi)?A:B; }
  float n=fract(sin(dot(gl_FragCoord.xy+fract(uTime)*61.,vec2(12.9898,78.233)))*43758.5453)-.5; o=vec4(r+n*.012,1.); }`
