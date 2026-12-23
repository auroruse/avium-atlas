// The Ignis System's shaders. One ray per pixel (SCENE) finds the star, the
// planets, their moons, Kifune's ice, Celithea's rings and the dust disc, and is bent on the
// way by Umbra Magna; nothing about the bending is faked, so the star's far side,
// the dust and the night sky all wrap round the hole by themselves. The rocks are
// real meshes drawn over it (ROCK_*), and the picture is finished with bloom and
// a film curve (DOWN, UP, FINISH).
//
// Surtara, Baunerth, Taurelia and Kifune are pictures. The surfaces of Hephae and the
// other moons are painted once, when the section opens (BAKE), after the pictures in
// the Talopedia. Celithea is worked out live, because its weather moves.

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

// Baunerth's storms, as they stand in its picture: latitude, longitude, size in radians
const STORMS = [[17, -14, 0.36], [27, 36, 0.31], [52, -46, 0.29], [4, -59, 0.3], [-19, 14, 0.31], [-24, -34, 0.29], [-6, 58, 0.3], [-52, -6, 0.29], [30, -92, 0.29], [24, 104, 0.33], [-20, -150, 0.33], [-38, 112, 0.31]]

// Chione's nine jets, three along each of its three rifts (RIFT, rift), each leaning a little its own way
export const JETS = Array.from({ length: 9 }, (_, i) => {
  const unit = (v: number[]) => { const l = Math.hypot(...v); return v.map(n => n / l) }, row = Math.floor(i / 3), x = ((i % 3) - 1) * 0.27 + 0.05 * Math.sin(i * 4), y = (row - 1) * 0.17 + 0.035 * Math.sin(x * 9 + row * 2), lean = (n: number) => 0.22 * Math.sin(i * 12.9 + n * 7.7) * 0.5
  const u = unit([0.788 + 0.6157 * y, -0.6157 + 0.788 * y, x]); return [u, unit(u.map((v, n) => v + lean(n)))]
}).flat()

// One small program for each ground: all eight in one took the graphics card 2.5 s to
// get ready, with the whole browser held up meanwhile
export const GROUNDS = ['hephae', 'surtara', 'kifune', 'moon', 'virella', 'corvessia', 'taurelia', 'efricia', 'chione']
// Surtara's ground is a picture (src/assets/ignis/surtara.webp), since its gorges were
// cut by rivers really run over it, which is too slow to do here; its slopes, east
// over north, are the gray one beside it. Laid out here as the others are
const SURTARA = HEAD + `
in vec2 v; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN;
uniform vec2 uSize; uniform sampler2D uGround, uRelief;
void main(){ vec2 uv=gl_FragCoord.xy/uSize; uv.y=1.-uv.y; float half_=.5/float(textureSize(uRelief,0).y), y=clamp(uv.y*.5,half_,.5-half_);
  oC=vec4(texture(uGround,uv).rgb,1.); oN=vec4(texture(uRelief,vec2(uv.x,y)).r,texture(uRelief,vec2(uv.x,y+.5)).r,.5,1.); }`
// Taurelia's is a picture too (taurelia.webp), with the lights in its water in the fourth channel
const TAURELIA = HEAD + `
in vec2 v; layout(location=0) out vec4 oC; layout(location=1) out vec4 oN;
uniform vec2 uSize; uniform sampler2D uGround;
void main(){ vec2 uv=gl_FragCoord.xy/uSize; oC=texture(uGround,vec2(uv.x,1.-uv.y)); oN=vec4(.5,.5,.5,1.); }`
// Kifune's two, Hikoboshi (0) and Orihime (1), one picture each: how bright, how far
// toward rust, and the slopes east and north (kifune.webp, kifune-relief.webp)
const KIFUNE = HEAD + `
in vec2 v; layout(location=0) out vec4 oC;
uniform vec2 uSize; uniform sampler2D uGround, uRelief; uniform float uWhich;
void main(){ vec2 uv=gl_FragCoord.xy/uSize; float y=clamp(1.-uv.y,.001,.999); vec3 c=texture(uGround,vec2(uv.x,(y+uWhich)*.5)).rgb;
  oC=vec4(c.r,sat((1.-c.g*c.g/max(c.r*c.r,.001))/.6),texture(uRelief,vec2(uv.x,(y+2.*uWhich)*.25)).r,texture(uRelief,vec2(uv.x,(y+2.*uWhich+1.)*.25)).r); }`
export const bake = (ground: string) => ground === 'surtara' ? SURTARA : ground === 'kifune' ? KIFUNE : ground === 'taurelia' ? TAURELIA : BAKE_LIB + `
// Hephae, whose outer 10 km set as foam and is a maze of caverns. An impact there
// crushes the ground and throws little out: a steep pit with no rim, no rays, and
// often a hole in its floor through to the dark. The Hadean Basin (a tenth of the
// ground, 35 degrees in radius) goes down through all of it in terraces, their
// cliffs full of cave mouths, to solid rock, where craters have rims as elsewhere;
// Aethyra Mons, of the same deep rock, is its central peak.
const vec3 HAD = vec3(.72,.52,-.46);
// pits: x the ground they take away, y how much of an open hole, z the floor round it
vec3 pits(vec3 p, float f, float keep, float s, float open){
  p=p*f+s; vec3 i=floor(p), r=vec3(0.); float rough=gn(p*5.)*.10+gn(p*11.)*.05;
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){
    vec3 c=i+vec3(x,y,z), h=h33(c); if(h.x>keep) continue;
    vec3 h2=h33(c+401.), q=p-c-.2-.6*h33(c+97.); float R=mix(.13,.47,h2.x*h2.x*h2.x), d=length(q)/R+rough; if(d>1.) continue;
    float wall=smoothstep(1.,.74,d), deep=.55+.45*h2.y; r.x=max(r.x,wall*R*deep); r.z=max(r.z,smoothstep(.80,.68,d));
    if(h.y>open) continue;
    if(R<.30) r.y=max(r.y,smoothstep(.03,-.03,d-mix(.36,.64,h.z)-rough*.8));
    else for(int k=0;k<4;k++){ vec3 o=(h33(c+vec3(k*13+7))-.5)*.95; r.y=max(r.y,smoothstep(.05,-.03,length(q/R-o)+rough*1.6-mix(.10,.27,h33(c+vec3(k*5+3)).x))); } }
  return vec3(r.x/f,r.yz); }
// cave mouths: how far into one, on ground as steep as the terraces' cliffs
float mouths(vec3 p, float keep){ vec3 i=floor(p); float r=0.;
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 c=i+vec3(x,y,z), h=h33(c); if(h.x>keep) continue; r=max(r,smoothstep(1.,.72,length(p-c-.15-.7*h33(c+61.))/mix(.22,.50,h.y))); } return r; }
float hephae(vec3 d, out vec3 col){
  vec3 h0=normalize(HAD), u0=normalize(cross(h0,vec3(0.,1.,0.))), w0=cross(h0,u0), wd=normalize(d+v3(d*3.4)*.055);
  float an=acos(clamp(dot(wd,h0),-1.,1.)), b=an/.61, az=atan(dot(wd,w0),dot(wd,u0)), foam=smoothstep(.985,1.01,b);
  float t=fb(d*4.,6), h=fb(d*2.2,7)*.040+fb(d*9.,6)*.008;
  col=mix(vec3(.098,.093,.090),vec3(.178,.167,.157),sat(.5+t*1.3)); col=mix(col,vec3(.070,.067,.068),smoothstep(.02,.16,fb(d*1.6+8.,5))*.55);
  float hole=0., bed=0.;
  if(b>.96){ // the foam
    vec3 k=pits(d,2.7,.46,11.,.62); float dig=k.x; hole=k.y; bed=k.z;
    k=pits(d,5.6,.50,23.,.66); dig=max(dig,k.x); hole=max(hole,k.y); bed=max(bed,k.z);
    k=pits(d,12.5,.46,5.,.55); dig=max(dig,k.x*1.15); hole=max(hole,k.y); bed=max(bed,k.z);
    k=pits(d,28.,.42,71.,.50); dig+=k.x; hole=max(hole,k.y); bed=max(bed,k.z);
    k=pits(d,62.,.40,37.,.60); dig+=k.x; hole=max(hole,k.y*.9);
    // roofs come down: long trenches and strings of pits, out from the basin and here and there besides
    float line=9., along=0.; for(int i=0;i<13;i++){ vec3 r=h33(vec3(i,2,8)); float a0=(float(i)+r.x*.8)*.4833-PI, reach=mix(1.7,3.4,r.y); if(b>reach) continue; float da=az-a0-(gn(vec3(an*3.2,float(i)*5.,1.))*.34+gn(vec3(an*9.,float(i)*5.,4.))*.09); da=abs(mod(da+PI,2.*PI)-PI); float l=da*sin(an)/mix(1.,.45,b/reach); if(l<line){ line=l; along=an*57.+r.z*30.; } }
    float wild=abs(fb(d*1.15+vec3(3.,9.,1.)+v3(d*2.)*.15,5)); float own=0.; if(wild*1.1<line&&fb(d*2.+70.,3)>.03){ line=wild*1.1; own=1.; }
    float kind=own>0.?.03+gn(d*9.)*.35:gn(vec3(along*.10,3.,7.)), bead=length(vec2(line/.0125,(fract(along*.55)-.5)*2.5)), wide=.0085*(1.+.5*gn(d*40.));
    float tr=smoothstep(wide,wide*.62,line)*smoothstep(.02,.10,kind), bd=smoothstep(1.,.70,bead)*smoothstep(.06,-.02,kind)*(1.-own); float down=max(tr,bd)*foam;
    dig=max(dig,down*.0125); hole=max(hole,max(bd*smoothstep(.75,.5,bead),tr*smoothstep(wide*.42,wide*.25,line)*smoothstep(.0,.12,gn(d*52.)+.06))*foam); bed=max(bed,down);
    hole*=foam; h-=dig*.62*foam; col*=1.-.30*bed*foam; col*=.88+.24*sat(.5+fb(d*55.,4)*1.6);
  }
  // the wall, in three great steps, uneven along their length
  float in_=sat((1.01-b)/.36), st=in_*3.+(fb(d*3.1+14.,4)*2.3+fb(d*9.+4.,5)*1.05+fb(d*30.,4)*.30)*smoothstep(0.,.08,in_)*smoothstep(1.,.9,in_), fr=fract(st), cl=smoothstep(.0,.05,fr)*smoothstep(.52,.46,fr)*step(.001,in_)*step(st,3.);
  float down=(min(floor(st),3.)+(st<3.?smoothstep(.0,.50,fr):0.))/3.; h-=down*.088;
  col=mix(col,mix(vec3(.150,.141,.132),vec3(.215,.203,.190),sat(.5+gn(vec3(st*13.,az*3.,2.))*1.6)),cl*.75); // the cliffs' beds, laid bare
  col=mix(col,vec3(.128,.121,.115),step(.001,in_)*(1.-cl)*(1.-smoothstep(.95,1.,in_))*.6);
  float cave=max(mouths(d*46.,.62),mouths(d*96.+9.,.55)*.95)*cl; cave=max(cave,mouths(d*60.+31.,.13)*step(.001,in_)*(1.-cl)*(1.-smoothstep(.9,1.,in_))*.9); hole=max(hole,cave); h-=cave*.006;
  // the floor, below the foam: broken rock and smooth sheets of melt, craters with rims
  float fl=smoothstep(.655,.635,b);
  if(fl>0.){ vec3 q=d+v3(d*7.)*.030; float melt=smoothstep(-.02,.09,fb(d*5.5+20.,5)+.10*smoothstep(.35,.6,b)-.03), c1=crack(q*9.), c2=crack(q*23.+5.), blk=h33(floor(q*9.)).x;
    float ju=(1.-melt)*fl; h+=ju*((h33(floor(q*15.)).x-.5)*.0022+rg(d*13.,6)*.0085-.0042*smoothstep(.09,.0,c1)-.0014*smoothstep(.10,.0,c2)); h-=melt*fl*.0015*smoothstep(.05,.0,crack(q*14.+40.));
    vec2 c=crater(d,8.,.30,11.)+crater(d,19.,.36,5.)+crater(d,44.,.42,71.); h+=c.x*.34*fl;
    vec3 fc=mix(vec3(.200,.190,.179),vec3(.158,.151,.145),melt)*(.86+.34*sat(.5+fb(d*24.,5)*1.5)); fc*=1.-.28*ju*smoothstep(.06,.0,c1); fc+=vec3(.12,.115,.11)*sat(c.y*7.); col=mix(col,fc,fl); }
  // Aethyra Mons
  float m=length(normalize(d+v3(d*9.)*.018)-h0)/.125; if(m<2.){ float up=exp(-m*m*2.1)-.02; vec3 sp=normalize(d-h0*dot(d,h0)+1e-5); float ribs=mix(rg(d*17.+v3(d*14.)*.5,6),rg(sp*1.5+d*9.,4),.30*smoothstep(.15,.6,m)); h+=max(up,0.)*(.100+.085*ribs); col=mix(col,vec3(.235,.224,.211)*(.80+.40*ribs),smoothstep(1.15,.65,m)*.85); }
  // ice, only in the pits by the poles, where the sun never comes
  float ice=bed*foam*(1.-hole)*smoothstep(.915,.955,abs(d.y)+fb(d*7.,3)*.03)*smoothstep(-.10,.06,fb(d*19.+50.,4)+.02); col=mix(col,vec3(.66,.70,.74),ice*.92);
  col*=vec3(1.36,1.20,.98)*(1.-.985*sat(hole)); return h; } // warm, as the star's light is blue: it comes out gray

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

// Nuova Efricia: salt plains, stained violet by the radiation round Baunerth
float efricia(vec3 d, out vec3 col){
  vec3 w=d+v3(d*1.8)*.22; float a=fb(w*1.6+21.,9), b=fb(w*6.,7), v=a+.16*b+.10*dot(d,normalize(vec3(.6,.25,-.7))), pan=crack(w*15.), pan2=crack(w*38.+7.), flats=smoothstep(.10,-.04,v);
  col=mix(vec3(.74,.72,.73),vec3(.95,.94,.92),sat(.5+b*1.7)); float vein=smoothstep(.055,.0,abs(fb(w*2.9+33.,8)))*smoothstep(-.16,.10,v), wash=fb(d*13.+v3(d*6.)*1.4,7); col=mix(col,vec3(.70,.60,.79),smoothstep(-.10,.09,v+wash*.12)*.62); col=mix(col,vec3(.47,.34,.62),smoothstep(.02,.21,v+wash*.20)*.72); col=mix(col,vec3(.215,.105,.345),smoothstep(.13,.33,v+wash*.26)*.88); col=mix(col,vec3(.40,.24,.58),vein*.62); col=mix(col,vec3(.90,.72,.70),smoothstep(.07,.26,fb(w*2.6+70.,7)+wash*.10)*.46*(1.-smoothstep(.05,.2,v)));
  col=mix(col,vec3(.98,.97,.96),smoothstep(.055,.0,pan)*.55*(.4+.6*flats)); col*=1.-.10*smoothstep(.10,.0,pan2)*flats;
  vec2 c=crater(d,2.7,.26,4.)+crater(d,6.,.34,13.)+crater(d,14.,.42,29.)+crater(d,34.,.45,6.); col=mix(col,vec3(1.,.985,.97),sat(c.y*8.)*.75); col*=1.+clamp(c.x*2.2,-.25,.12);
  return a*.022+b*.006+smoothstep(.09,.0,pan)*.0022*flats+c.x*.25; }

// Chione: young snow over ice that has split and healed many times. The north keeps some
// old, slumped craters; the south has none, only folds and the three rifts, each a deep
// blue trench between raised banks, with finer cracks running off it
float chione(vec3 d, out vec3 col){
  vec3 w=d+v3(d*2.1)*.10; float a=fb(w*2.2+7.,7), b=fb(w*8.+3.,6), fine=fb(d*42.,5), south=smoothstep(-.02,-.34,d.y+a*.25), h=a*.022+b*.0045+fine*.0007;
  float belt=smoothstep(.02,.14,fb(d*1.7+44.,5)+.02), fold=rg(vec3(dot(w,vec3(.6157,.788,0.))*15.,w.z*3.2,dot(w,vec3(.788,-.6157,0.))*3.2),6); h+=south*fold*.0125+belt*(1.-south)*rg(w*7.5+20.,6)*.0085;
  float old=(1.-south)*(1.-belt*.8); vec2 k=crater(d,3.4,.34,21.)+crater(d,8.,.42,6.)+crater(d,19.,.46,33.)+crater(d,43.,.42,12.); h+=k.x*.17*old;
  float g1=0., up=0., g3=smoothstep(.05,.0,crack(w*17.))*south; // long faults, some old and filled, some open
  for(int i=0;i<26;i++){ vec3 h1=h33(vec3(i,6,2)), h2=h33(vec3(i,1,8)), n=normalize(h1*2.-1.); vec3 u=d+v3(d*1.3+float(i)*3.1)*.13; float x=abs(dot(u,n)-(h2.x-.5)*1.1), wd=mix(.0022,.0075,h2.y*h2.y), live=smoothstep(.0,.14,fb(d*1.5+float(i)*5.3,4)+.02)*mix(.3,1.,h2.z); g1=max(g1,smoothstep(wd,wd*.3,x)*live); up=max(up,smoothstep(wd*3.6,wd*1.2,x)*live); }
  h+=.0042*up*(1.-g1)-.0062*g1-.0008*g3;
  float rift=0., bank=0., halo=0.; if(dot(d,vec3(.788,-.6157,0.))>.5){ vec2 z=vec2(d.z,dot(d,vec3(.6157,.788,0.))); for(int i=0;i<3;i++){ float e=abs(z.y-(float(i)-1.)*.17-.035*sin(z.x*9.+float(i)*2.)-.016*gn(d*20.)-.006*gn(d*55.)), on=smoothstep(.52,.34,abs(z.x)+.05*gn(d*13.+float(i)*4.)); rift=max(rift,smoothstep(.0125,.0035,e)*on); bank=max(bank,smoothstep(.040,.014,e)*on); halo=max(halo,exp(-e/.045)*on); } }
  h+=.0075*bank*(1.-rift)-.0130*rift;
  col=mix(vec3(.58,.62,.66),vec3(.80,.82,.835),sat(.52+a*1.3+b*.8)); col=mix(col,vec3(.50,.575,.64),belt*(1.-south)*.35); col*=.93+.16*sat(.5+fine*1.7);
  col=mix(col,vec3(.30,.49,.62),max(g1*.70,g3*.30)); col=mix(col,vec3(.42,.63,.75),halo*.55); col=mix(col,vec3(.045,.20,.33),rift*.92); col+=vec3(.05)*sat(k.y*6.)*old; return h; }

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
uniform vec4 uPath[6], uNearest[6]; // each orbit: its axis and how far off round; the way to its nearest point and its size
uniform vec3 uAir; // whether the moons' air, Celithea's aurora (1) and Chione's jets (2), and Kifune's ice are near enough to show
uniform float uFocus, uDust;
uniform sampler3D tN, tIce; uniform samplerCube tGal; uniform sampler2D tD, tHep, tHepN, tSur, tSurN, tAvi, tCld, tCity, tBau;
uniform sampler2DArray tMoo, tMooN, tKif; // the moons' ground, a layer each: gray, then the Avellinian four. Kifune's two
uniform float uMk[32]; // which layer; -1, an unnamed lump of rock
uniform vec3 uAur, uTip; uniform vec3 uFace; // Celithea's magnetic north, and the axis of its outer ring
 uniform int uSteps; // uFace: from Ignis Prime toward Umbra Magna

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

// Kifune's two, each drawn out 100 km and more toward the other
const float OV=1.0415, OF=.979;
vec3 pairWay(){ return vec3(uR[4][0].x,uR[4][1].x,uR[4][2].x); }
float oval(vec3 ro, vec3 rd, vec4 s){ vec3 a=pairWay(), q=ro-s.xyz; q=(q+a*dot(q,a)*(OF/OV-1.))/OF; vec3 d=(rd+a*dot(rd,a)*(OF/OV-1.))/OF; float A=dot(d,d), B=dot(q,d)/A; vec3 m=q-d*B; float h=(s.w*s.w-dot(m,m))/A; return h<0.||-B<0.?-1.:-B-sqrt(h); }
vec3 ovalUp(vec3 d){ vec3 a=pairWay(); return normalize(d+a*dot(d,a)*(OF*OF/(OV*OV)-1.)); } // straight up from the ground there

// how much of the star a point sees past the planets: soft-edged, as the star has a size
float gSoft=0.; // the least width a shadow's edge may have: a pixel, on the dust
float shade(vec3 p, int skip, int moons){ vec3 L=uS.xyz-p; float D=length(L); L/=D; float s=1.;
  for(int i=0;i<6;i++){ if(i==skip) continue; vec3 q=uP[i].xyz-p; float t=dot(q,L); if(t<=0.||t>D) continue;
    float d=length(q-L*t), w=t/D*uS.w*.05+uP[i].w*.04+gSoft; s*=1.-smoothstep(uP[i].w+w,max(uP[i].w-w,-w*.4),d)*min(1.,uP[i].w/w*1.25); }
  if(moons>=0){ int a=int(uBound[moons].x), n=int(uBound[moons].y); for(int i=a;i<a+n;i++){ vec3 q=uM[i].xyz-p; float t=dot(q,L); if(t<=uM[i].w*1.5) continue;
    float d=length(q-L*t), w=t/D*uS.w*.05+uM[i].w*.1; s*=1.-smoothstep(uM[i].w+w,max(uM[i].w-w,-w*.4),d)*min(1.,uM[i].w/w*1.25); } }
  return s; }
float power(vec3 p){ float r=nr(length(p-uS.xyz)); return 1.45*pow(max(r,.4)/3.,-.30); }

float gWide=1.; // how much a bent ray blurs what it reads
vec3 gRay; // the ray as it left the eye: the galaxy's glow is read along it, unbent, or it makes a ring round the hole that passes for a disc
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
  vec4 g=texture(tGal,gRay); return (c*(1.+g.a*1.2)+g.rgb)*.85+vec3(.0012,.0016,.0026); }

// --- Ignis Prime ---
// It keeps one face to Umbra Magna, so its ground is laid out from there (x, the
// way to it). The debris of its twin's supernova lies on it as ash, drawn out in
// dark drifts, thickest on the far side; and the near side beats, waves going out
// over it from the point under Umbra Magna and dying before they are halfway round
vec3 starSkin(vec3 p, vec3 rd){ vec3 n=normalize(p-uS.xyz); float mu=max(0.,-dot(n,rd)), t=uTime*.02; vec3 a=uFace, q=vec3(dot(n,a),n.y,dot(n,cross(a,vec3(0.,1.,0.))));
  vec3 w=vec3(fb3(q*1.6+t*.4,3),fb3(q*1.6+5.2,3),fb3(q*1.6+9.7-t*.4,2)); vec3 s=vec3(q.x*1.1,q.y*3.4,q.z*1.1)+w*1.7;
  float ash=smoothstep(-.10,.34,fb3(s*1.25+3.,5)-.15*q.x+.04), vein=1.-abs(fb3(s*1.9+w*1.5+11.,4))*3.2; vein=sat(vein); vein*=vein; float g=fb3(q*17.+w*2.+t*2.,3);
  float th=acos(clamp(q.x,-1.,1.)), beat=sin(th*17.-uTime*1.3+w.x*1.6)*exp(-th*th*.95), swell=(.5+.5*sin(uTime*1.3))*exp(-th*th*1.8);
  vec3 c=mix(vec3(.98,1.18,1.52),vec3(.40,.66,1.24),sat(.5+g*1.2-w.y*.5)); c=mix(c,vec3(.05,.15,.56),ash*.80); c+=vec3(.62,.70,.80)*vein*ash*.60;
  c*=1.+beat*.42+swell*.5; return c*(.44+.56*pow(mu,.55))+vec3(.26,.50,1.25)*pow(1.-mu,3.)*.75; }
// light scattered along a straight stretch of ray, near and wide
float glowOf(vec3 ro, vec3 rd, float T){ vec3 q=uS.xyz-ro; float tc=dot(q,rd), d=max(length(q-rd*tc),uS.w), e=T-tc;
  float A=(atan(e/d)+atan(tc/d)); float n=(A+e*d/(d*d+e*e)+tc*d/(d*d+tc*tc))/(2.*d*d*d); return .0027*A/d+.231*n; }

// --- planets ---
vec3 bump(sampler2D t, vec3 q, vec3 n, mat3 R, float foot, float k){ vec2 g=(tex(t,q,foot).xy-.5)*4.*k; vec3 E=normalize(vec3(q.z,0.,-q.x)+vec3(1e-5,0.,0.)), N=cross(q,E); return normalize(n+transpose(R)*(E*g.x+N*g.y)); }
// Baunerth: white water cloud wound into giant storms, each with a clear eye that
// looks down into blue. The clouds are a picture (baunerth.webp); each storm turns
// in it (SL, its place and size), and before it winds up tight a fresh copy
// fades in. By night, lightning, and the aurora with a bright spot below each big moon
const int NS=${STORMS.length};
const vec4 SL[NS]=vec4[NS](${STORMS.map(([la, lo, r]) => { const a = la * Math.PI / 180, o = lo * Math.PI / 180; return `vec4(${[Math.cos(a) * Math.cos(o), Math.sin(a), -Math.cos(a) * Math.sin(o), r].map(v => v.toFixed(5))})` })});
vec3 baunerth(vec3 q, float foot, float night, float nv, out vec3 glow){ float f0=fract(uTime/110.), f1=fract(uTime/110.+.5), w=smoothstep(.40,.60,abs(2.*f0-1.)*.5+.25); glow=vec3(0.); vec3 p0=q, p1=q, fl=vec3(0.);
  for(int i=0;i<NS;i++){ vec3 c=SL[i].xyz; float k=dot(q,c); if(k<.82) continue; float R=SL[i].w, d=acos(min(k,1.))/R, g=smoothstep(1.9,1.2,d)*exp(-d*d*1.5)/(1.+pow(d/.55,1.6))*(c.y>-.13?1.:-1.)*.75;
    p0=spin(p0,c,-g*(f0-.5)); p1=spin(p1,c,-g*(f1-.5));
    if(night>0.&&d<1.6) for(int j=0;j<5;j++){ float t=uTime*(.75+.21*float(j))+float(i)*3.7+float(j)*11.3; vec3 h=h33(vec3(floor(t),i,j+3)), h2=h33(vec3(floor(t),i,j+40)); if(h.z>.92) continue; float a=h.x*6.2832, e=R*(.35+.8*h.y); vec3 u=normalize(cross(c,vec3(.1,1.,.2))), b=c+(u*cos(a)+cross(c,u)*sin(a))*e; vec3 o=q-normalize(b); float r2=dot(o,o)/pow(.0028+.0055*h2.x*h2.x,2.), ft=fract(t); fl+=vec3(.62,.76,1.)*(exp(-r2)+.20*exp(-sqrt(r2)))*exp(-ft*3.6)*(.55+.45*sin(ft*70.)); } }
  // the copy just begun has no turn on it to hide, so the change is quick
  vec3 c=mix(tex(tBau,p1,foot).rgb,tex(tBau,p0,foot).rgb,1.-w); c*=c; float cloud=smoothstep(.10,.55,c.r); if(foot<.006) c*=1.+fb3(q*260.,4)*.22*(1.-foot/.006)*cloud;
  if(night>0.){ glow+=fl*cloud*4.2+c*.0045; vec3 m=normalize(vec3(.262,.956,-.13)); float th=acos(clamp(dot(q,m),-1.,1.)); if(th<.45||th>2.69){ if(th>1.57){ th=PI-th; m=-m; } float wv=fb3(q*5.+uTime*.02,4)*.05, ray=.55+.8*sat(.5+fb3(vec3(q.xz*24.,uTime*.12),3)); glow+=(vec3(.75,.26,.86)*exp(-pow((th-.285-wv)/.013,2.))+vec3(.24,.42,.95)*exp(-pow((th-.262-wv*1.4)/.012,2.))*.7+vec3(.20,.16,.42)*exp(-pow((th-.22)/.05,2.))*.22)*ray*min(3.,1./max(nv,.25))*.42;
    for(int k=0;k<4;k++){ int n=int(uBound[3].x)+k; vec3 a=uR[3]*normalize(uM[n].xyz-uP[3].xyz); a=normalize(a-m*dot(a,m)); vec3 o=q-(m*cos(.325)+a*sin(.325)); glow+=vec3(.85,.62,1.)*exp(-dot(o,o)/.00022)*1.5; } } glow*=night; }
  return c; }
// Kifune's ground, k 0 Hikoboshi and 1 Orihime: its color, and its slope in the body's own turn
vec3 kifune(float k, vec3 q, float foot, out vec3 slope){ vec4 s=texA(tKif,k,q,foot); float l=s.r*s.r; vec2 g=(s.ba-.5)*2.; vec3 E=normalize(vec3(q.z,0.,-q.x)+1e-5), N=cross(q,E); slope=E*g.x+N*g.y;
  vec3 c=k<.5?l*.333*vec3(1.,1.-.6*s.g,.93-.77*s.g):l*vec3(1.,1.012,1.035); if(foot<.004){ float f=1.-foot/.004; c*=1.+fb3(q*300.,4)*(k<.5?.55:.16)*f; } return c; }
// Celithea: one color all the way down, jade where the summer haze lies thick (the
// south) and dark teal where the winter air is clear (the north); there, banks of
// ammonia cloud at three depths, the nearest shading what is under it
float banks(vec3 q, float at, float f, float flat_, int n){ return fb3(vec3(q.x*f,q.y*f*flat_+at,q.z*f)+fb3(vec3(q.x,q.y*2.,q.z)*f*.8+at,2)*.8,n)*2.; }
vec3 celithea(vec3 q, float foot){ float la=asin(clamp(q.y,-1.,1.)), t=uTime*.0016; vec3 Y=vec3(0.,1.,0.), w=spin(q,Y,fb3(vec3(q.y*4.,3.,1.),2)*1.1+t);
  float band=fb3(vec3(q.y*6.,9.,2.),3)*1.2+.3*fb3(vec3(w.x*1.6,q.y*11.,w.z*1.6),4), so=sat(smoothstep(1.22,-.96,la)+.055*band);
  vec3 a=vec3(.0020,.022,.030), b=vec3(.0130,.150,.138), c=vec3(.095,.400,.200); c=mix(mix(a,b,so),mix(b,c,so),so)*(1.+.16*band);
  float clear=smoothstep(.02,.60,la); if(clear>0.){ float up=smoothstep(.10,.70,la), m=.22*fb3(q*1.7+20.,2);
    float k3=smoothstep(-.10,.60,banks(spin(w,Y,-t*.5),8.1,3.4,2.6,2)+m), k2=smoothstep(-.02,.75,banks(spin(w,Y,-t*.25),2.7,4.2,3.4,4)-m), k1=pow(smoothstep(-.04,.88,banks(w,15.3,3.5,4.2,6)+m*.6),1.3), s1=pow(smoothstep(-.04,.88,banks(normalize(w+vec3(.03,-.03,0.)),15.3,3.5,4.2,3)+m*.6),1.3);
    c*=1.-.34*clear; c=mix(c,vec3(.0085,.086,.102),.62*k3*clear); c=mix(c,vec3(.026,.170,.186),.60*k2*clear); c*=1.-.30*s1*(1.-k1)*up; c=mix(c,vec3(.085,.335,.340),.90*k1*up); }
  return c; }
const vec3 AIR[6]=vec3[6](vec3(0.),vec3(.95,.52,.20),vec3(.26,.52,1.),vec3(.38,.62,1.),vec3(0.),vec3(.13,.80,.74));
const float AIRH[6]=float[6](.0,.016,.018,.012,.004,.010), AIRK[6]=float[6](0.,.55,1.,.34,0.,.62);

vec3 planet(int i, vec3 p, vec3 n, vec3 rd, float t){ vec4 P=uP[i]; mat3 R=uR[i]; vec3 q=R*n; if(i==4){ q=normalize(q); n=ovalUp(n); } vec3 L=normalize(uS.xyz-p); float nv=max(.06,-dot(n,rd)), foot=t*uPix/(P.w*nv);
  float I=power(p)*shade(p,i,i); vec3 c, a=AIR[i]; float nl=dot(n,L); vec3 lit=STAR*I, r; vec3 N=n;
  if(i==0){ c=tex(tHep,q,foot).rgb; c*=c; N=bump(tHepN,q,n,R,foot,1.5); if(foot<.004){ float f=fb3(q*420.,3); c*=1.+f*.35*(1.-foot/.004); } r=c*lit*pow(sat(dot(N,L)),.82)*sat(nl*6.+.2)*.82; }
  else if(i==1){ c=tex(tSur,q,foot).rgb; c*=c; N=bump(tSurN,q,n,R,foot,.167); float hz=smoothstep(.10,.50,fb3(q*vec3(2.,4.,2.)+uTime*.004,6)); r=c*lit*sat(dot(N,L)*.92+.06)*smoothstep(-.08,.16,nl)*.86; r=mix(r,vec3(.62,.42,.22)*lit*sat(nl+.05),hz*.14); }
  else if(i==2){ vec3 qm=vec3(q.x,-q.y,q.z); vec4 s=tex(tAvi,qm,foot); c=pow(s.rgb,vec3(2.1)); c=mix(vec3(dot(c,vec3(.3,.6,.1))),c,.86)*1.75; float sea=sat((s.a-.5)*2.); vec3 qc=spin(q,vec3(0.,1.,0.),uTime*.0016); float cl=tex(tCld,qc,foot).r; vec3 Lq=R*L; float cs=tex(tCld,normalize(qc+spin(Lq,vec3(0.,1.,0.),uTime*.0016)*.012),foot*2.).r;
    vec3 H=normalize(L-rd); float sp=pow(sat(dot(n,H)),90.)*sea*(1.-cl)*.9; float dl=smoothstep(-.10,.20,nl); r=(c*(1.-.55*cs)*sat(nl+.02)*1.25+sp*vec3(.9,.95,1.))*lit; r=mix(r,vec3(.93)*lit*sat(nl*.95+.05)*(.75+.35*cl),cl*.92);
    r*=mix(vec3(1.15,.62,.36),vec3(1.),smoothstep(-.02,.24,nl)); float city=tex(tCity,qm,foot).r; r+=vec3(1.,.66,.30)*city*city*(1.-dl)*(1.-.8*cl)*1.6; }
  else if(i==3){ vec3 g; c=baunerth(q,foot,smoothstep(.10,-.12,nl),nv,g); r=c*lit*pow(sat((nl+.03)/1.03),.95)*mix(vec3(1.,.70,.46),vec3(1.),smoothstep(-.02,.30,nl))*.86+g; }
  else if(i==4){ vec3 sl; c=kifune(0.,q,foot,sl); N=normalize(n+transpose(R)*sl); float l=sat(dot(N,L)); r=c*lit*mix(l/(l+nv)*1.2,l,.35)*smoothstep(-.02,.03,nl)*1.7;
    // Orihime's light on it, strong from so near
    vec3 O=uM[int(uBound[4].x)].xyz-p; float D=length(O), rr=uM[int(uBound[4].x)].w/D; O/=D; float ph=sat(.5-.5*dot(O,L)); r+=c*STAR*power(p)*(.9*rr*rr*ph*ph*sat(dot(N,O)*.8+.2)*smoothstep(-.35,.25,dot(n,O))+.004*nv); }
  else { c=celithea(q,foot); r=c*lit*pow(sat(nl),1.15)*1.45;
    // the inner ring's faint shadow across it, the pale oval of ice under the crown, and the crown's own light on the cloud
    vec3 ax=vec3(R[0].y,R[1].y,R[2].y); float dn=dot(ax,L), tt=-dot(p-P.xyz,ax)/dn; if(tt>0.){ float rr=length(p+L*tt-P.xyz)/P.w; r*=1.-.12*smoothstep(1.48,1.56,rr)*smoothstep(2.67,2.60,rr); }
    float th=acos(clamp(dot(n,uAur),-1.,1.)); if(th<.80){ float o=th-.4957-.03*fb3(q*2.3,3), ic=exp(-pow((o-.012)/.075,2.))*sat(.62+.9*fb3(q*8.+4.,4)); r=mix(r,vec3(.60,.72,.80)*lit*sat(nl)*.8,ic*.42); r+=(vec3(.02,.05,.045)+c*.4+.10*ic)*vec3(.12,1.,.50)*(exp(-o*o/.0012)+.35*exp(-o*o/.008))*.34; }
    r+=c*vec3(.8,.9,1.)*.012*(1.-smoothstep(-.02,.25,nl)); }
  float day=smoothstep(-.18,.35,nl), rim=pow(1.-max(0.,-dot(n,rd)),3.2); r+=a*lit*AIRK[i]*day*(rim*.62+.035); return r; }

// Taurelia's ring: how solid it is at a distance (in the moon's radii), read no finer
// than w. It lies in the plane of Baunerth's equator, as Taurelia's own does
vec3 tauAxis(){ return vec3(uR[3][0].y,uR[3][1].y,uR[3][2].y); }
float line_(float r, float at, float s, float w){ float k=sqrt(s*s+w*w); return s/k*exp(-pow((r-at)/k,2.)); }
float tauRing(float r, float w){ if(r<1.40||r>2.20) return 0.; float n=w<.02?fb3(vec3(r*60.,3.,1.),4):0., e=.012+w;
  float a=smoothstep(1.803-e,1.803+e,r)*smoothstep(2.014+e,2.014-e,r)*(.80+.5*n)*(1.-.92*line_(r,1.937,.0085,w)); a=max(a,.80*line_(r,1.700,.0100,w)); a=max(a,.65*line_(r,1.655,.0045,w)); a=max(a,.70*line_(r,2.085,.0055,w));
  return sat(max(a,.075*smoothstep(1.42,1.70,r)*smoothstep(2.18,2.09,r))); }
const vec3 RIFT=vec3(.7880,-.6157,0.); // the middle of Chione's rifts, in its own turn
const float MB[7]=float[7](1.3,.95,.9,.55,1.15,1.15,0.);
vec3 moonSkin(int k, vec3 p, vec3 n, vec3 rd, float t){ vec4 P=uM[k]; vec3 L=normalize(uS.xyz-p), Y=vec3(0.,1.,0.); float a=uMt[k].w, m=max(uMk[k],0.); vec3 at_=normalize(n); if(m>5.5) n=ovalUp(n); if(uMk[k]<0.){ vec3 w=uLong[k]; n=normalize(squared(squared(n,w),w)); }
  vec3 n0=n; if(m>2.5&&m<3.5){ vec3 A=tauAxis(), x=cross(A,Y); n0=n+cross(x,n)+cross(x,cross(x,n))/(1.+dot(A,Y)); } vec3 q=spin(m>5.5?at_:n0,Y,a); float nv=max(.08,-dot(n,rd)), foot=t*uPix/(P.w*nv), nl=dot(n,L); vec4 s=texA(tMoo,m,q,foot); vec3 c=s.rgb*s.rgb; vec2 g=(texA(tMooN,m,q,foot).xy-.5)*4.*MB[int(m)]; vec3 E=normalize(vec3(q.z,0.,-q.x)+1e-5), N=cross(q,E); N=normalize(n+spin(E*g.x+N*g.y,Y,-a));
  vec3 lit=STAR*power(p)*shade(p,-1,-1), H=normalize(L-rd), r;
  if(m>5.5){ vec3 sl; c=kifune(1.,q,foot,sl); N=normalize(n+spin(sl,Y,-a)); float l=sat(dot(N,L)); return c*lit*(mix(l/(l+nv)*1.1,l,.80)*.95*smoothstep(-.02,.03,nl)+.0035); }
  if(m<.5) return c*uMt[k].rgb*lit*(sat(dot(N,L))*1.15+.005);
  if(foot<.005) c*=1.+fb3(q*230.,4)*.38*(1.-foot/.005);
  if(m>4.5) return c*lit*(sat(dot(N,L))*.92*smoothstep(-.03,.05,nl)+.004)+lit*vec3(.30,.55,.75)*pow(1.-nv,3.5)*.05*sat(nl+.1);
  if(m<1.5){ r=c*lit*sat(dot(N,L))*1.08; float beat=.72+.28*sin(uTime*.9+fb3(q*5.,2)*11.); r+=(vec3(3.6,.80,.10)*s.a*s.a+vec3(1.1,.14,.01)*s.a*.45)*beat*(1.15-.95*sat(nl*2.6)); }
  else if(m<2.5){ r=c*lit*sat(dot(N,L))*1.20; float h=sat(dot(N,H)); r+=lit*s.a*(pow(h,70.)*.62+pow(h,11.)*.050)*smoothstep(-.02,.12,nl)+lit*vec3(.45,.60,.90)*pow(1.-nv,4.)*.13*sat(nl+.15)*s.a; }
  else if(m<3.5){ // the black ocean: the star on it, the ring's shadow, and by night the lights in the water and the ring's dust burning up
    float day=smoothstep(-.03,.06,nl), sea=smoothstep(.16,.05,max(c.r,c.g)), nh=max(dot(n,H),.01), tn=(1.-nh*nh)/(nh*nh), glows=sat((s.a-.3)/.7); vec3 A=tauAxis(); float al=dot(A,L), dn=dot(n,A), sh=1.; if(dn*al<0.) sh=1.-.92*tauRing(length(n-L*dn/al),foot*2.);
    r=c*lit*(sat(nl)*1.10+.004)+lit*vec3(1.,.94,.84)*sea*day*(.30*exp(-tn/.012)+.10*exp(-tn/.055)+.018*exp(-tn/.2))*(1.+.7*fb3(vec3(q.x*30.,q.y*10.,q.z*30.),3)); r*=sh; r+=vec3(.12,.26,.52)*lit*(.016+.30*pow(1.-nv,4.))*smoothstep(-.16,.30,nl)*(.4+.6*sh);
    float nt=smoothstep(.04,-.12,nl); if(nt>0.){ r+=vec3(.10,.80,.66)*glows*nt*.42*(.75+.25*sin(uTime*.5+q.x*9.+q.z*7.));
      for(int i=0;i<4;i++){ float u=uTime*.45+float(i)*.27, f=fract(u); vec3 h=h33(vec3(floor(u),i,17)); if(f>.45) continue; float lo=h.x*6.2832, la=(h.y-.5)*.36, go=.10*f/.45; vec3 e=vec3(cos(la)*cos(lo),sin(la),-cos(la)*sin(lo)), t=vec3(-sin(lo),0.,-cos(lo)); float x=dot(q-e,t); vec3 o=q-e-t*clamp(x,go-.045,go); float wd=.0022+foot; r+=vec3(1.,.86,.62)*exp(-dot(o,o)/(wd*wd))*smoothstep(go-.045,go,x)*sin(f/.45*PI)*nt*1.3*(.0022/wd); } } }
  else r=c*lit*sat(dot(N,L))*.98;
  // Baunerth's own light on the side that faces it
  vec3 Q=uP[3].xyz-p; float D=length(Q); Q/=D; float full=sat(.5-.5*dot(Q,L)); return r+c*vec3(.80,.86,.84)*sat(dot(n,Q)*.75+.25)*full*.055; }

// what stands off two of the moons: Taurelia's thin blue air, seen edge on, and Virella's plumes, thrown up and falling back like fountains
const vec2 VL[5]=vec2[5](vec2(16.,34.),vec2(-33.,112.),vec2(50.,-68.),vec2(-9.,-152.),vec2(-24.,-22.));
vec3 moonAir(vec3 off, vec3 rd, float hit){ vec3 s=vec3(0.);
  { vec4 P=uMe[3]; float tc=dot(P.xyz,rd)-dot(off,rd); vec3 k=P.xyz-off-rd*tc; float d=length(k)/P.w; if(tc>0.&&d>1.&&d<1.2&&(hit<0.||hit>tc-P.w)){ vec3 n=-k/(d*P.w), w=uM[3].xyz, L=normalize(uS.xyz-w); float day=smoothstep(-.45,.5,dot(n,L)); s+=STAR*power(w)*shade(w,-1,-1)*day*vec3(.20,.42,.80)*exp(-(d-1.)/.0075)*.55; } }
  vec4 P=uMe[1]; if(P.w>uPix*length(P.xyz)*9.){ vec3 q=P.xyz-off; float tc=dot(q,rd), dm=length(q-rd*tc)/P.w; if(tc>0.&&dm<1.42){ float jit=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); vec3 w=uM[1].xyz, L=normalize(uS.xyz-w), lit=STAR*power(w)*shade(w,-1,-1);
    // in the moon's own turn and size; only the plumes the ray goes through are walked
    vec3 yo=spin(-q,vec3(0.,1.,0.),uMt[1].w)/P.w, yd=spin(rd,vec3(0.,1.,0.),uMt[1].w), yl=spin(L,vec3(0.,1.,0.),uMt[1].w); float end=hit>0.?hit/P.w:1e9;
    for(int v=0;v<5;v++){ vec2 l=VL[v]*PI/180.; vec3 V=vec3(cos(l.x)*cos(l.y),sin(l.x),-cos(l.x)*sin(l.y)), m=V*1.15-yo; float mid=dot(m,yd), d2=dot(m-yd*mid,m-yd*mid); if(d2>.17) continue; float hf=sqrt(.17-d2), st=hf/7., top=.19+.15*fract(float(v)*.37+.2);
      for(int i=0;i<14;i++){ float t=mid-hf+st*(float(i)+jit); if(t>end) break; vec3 y=yo+yd*t; float h=length(y)-1., u=h/top; if(h<0.||u>1.) continue; float al=dot(y,V), rho=length(y-V*al)/al, sb=dot(y,yl), sun=sb>0.?1.:smoothstep(.97,1.03,length(y-yl*sb)); vec3 e=(y-V*al)*24.; float n=sat(.55+1.15*fb3(vec3(e.x*1.3,(e.y+e.z)*1.3,h*15.-uTime*.40+float(v)*5.),4));
        float wide=top*1.05*pow(sat(1.-u),.42)*smoothstep(-.06,.42,u), shell=exp(-pow((rho-wide)/(.050+.035*u),2.))*.34, fill=exp(-rho*rho/(wide*wide*.8+.0004))*.40, core=exp(-rho*rho/(.0004+.0045*u))*exp(-u*2.6)*3.2; s+=(shell+fill+core)*n*smoothstep(1.,.45,u)*st*(vec3(.93,.95,.78)*lit*sun*1.05+vec3(1.9,.46,.06)*exp(-u*6.)*.70); } } } }
  return s; }

// The ice on its way from Hikoboshi to Orihime: a block (tIce) that turns with the pair,
// of how much there is and how long ago it left the ground. The vents come and go, and what
// they throw is carried along by that age, so it crosses as fast as the real grains would, 69 minutes. Lengths in thousands of km from the middle they go round
const float MM=.0011287; const vec3 ICE0=vec3(-3.6,-4.6,-2.8), ICE=vec3(8.,7.2,5.6);
vec3 iceStream(vec3 rd, float hit){ mat3 R=uR[4]; vec3 a=R*(-uPe[4].xyz)/MM, o=vec3(a.x-4.122,-a.z,a.y), d, l; a=R*rd; d=vec3(a.x,-a.z,a.y); a=R*normalize(uS.xyz-uP[4].xyz); l=vec3(a.x,-a.z,a.y);
  vec3 A=(ICE0-o)/d, B=(ICE0+ICE-o)/d, m=min(A,B), M=max(A,B); float t0=max(max(m.x,m.y),max(m.z,0.)), t1=min(min(M.x,M.y),M.z); if(hit>0.) t1=min(t1,hit/MM); if(t1<=t0) return vec3(0.);
  float st=(t1-t0)/30., jit=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453), sum=0.;
  for(int i=0;i<30;i++){ vec3 p=o+d*(t0+st*(float(i)+jit)), u=(p-ICE0)/ICE; vec2 g=texture(tIce,u).rg; float s=g.r; if(s<.02) continue; s*=s; s*=s; float age=(g.g*8000.-uTime*480.)/520.; s*=.22+1.9*pow(sat(.5+1.15*fb3(vec3(p.y*1.5,age,p.z*1.5),3)),1.6); vec3 e=smoothstep(0.,.12,u)*smoothstep(0.,.12,1.-u); s*=e.x*e.y*e.z;
    vec3 h=vec3(-4.122,0.,0.)-p; float k=dot(h,l); if(k>0.) s*=smoothstep(2.70,2.88,length(h-l*k)); h=vec3(4.478,0.,0.)-p; k=dot(h,l); if(k>0.) s*=smoothstep(2.50,2.68,length(h-l*k)); sum+=s*st; }
  return vec3(.90,.98,1.08)*STAR*power(uP[4].xyz)*pow(sum,.80)*.42; }

const vec3 JET[18]=vec3[18](${JETS.map(v => `vec3(${v.map(n => n.toFixed(5))})`)}); // where each of Chione's jets leaves the ground, and which way
// Chione's eruptions: jets of vapor and ice along its rifts, most of it thrown clear of
// the moon and into the ring. Each is a narrow cone, summed where the ray passes nearest
// its middle, and flickers as gusts go up it
vec3 jets(vec3 rd, float hit){ int k=int(uBound[5].x); vec4 P=uMe[k]; if(P.w<uPix*length(P.xyz)*6.) return vec3(0.); float tc=dot(P.xyz,rd); vec3 m=P.xyz-rd*tc; if(tc<0.||dot(m,m)>P.w*P.w*45.) return vec3(0.);
  vec3 Y=vec3(0.,1.,0.), w=uM[k].xyz, L=spin(normalize(uS.xyz-w),Y,uMt[k].w), o=spin(-P.xyz,Y,uMt[k].w)/P.w, d=spin(rd,Y,uMt[k].w); vec3 b=o-RIFT*1.7; float bd=dot(b,d); if(dot(b,b)-bd*bd>1.5) return vec3(0.); float end=hit>0.?hit/P.w:1e9, s=0.;
  for(int i=0;i<9;i++){ float f=float(i); vec3 u=JET[i*2], V=JET[i*2+1], q=o-u; float c=dot(d,V), n=max(1.-c*c,.02), t=(c*dot(q,V)-dot(q,d))/n; if(t>end||t<0.) continue; vec3 p=q+d*t; float h=dot(p,V); if(h<0.||h>2.2) continue; float r=length(p-V*h), wide=.012+.12*h; if(r>wide*2.6) continue; float beat=.45+.55*sin(uTime*(.5+.13*f)+f*2.3)*.5+.35;
    float g=exp(-r*r/(wide*wide)), core=exp(-r*r/(wide*wide*.12)); vec3 a=o+d*t; float sb=dot(a,L), sun=sb>0.?1.:smoothstep(.96,1.04,length(a-L*sb));
    s+=(g*.55+core*.9)*wide/sqrt(n)*beat*(.55+.9*sat(.5+fb3(vec3(f*7.+r*6.,h*5.-uTime*.9,f),3)))/(wide*wide*17.+.05)*pow(sat(1.-h/2.2),1.5)*smoothstep(0.,.02,h)*sun; }
  return s<=0.?vec3(0.):vec3(.84,.94,1.06)*STAR*power(w)*shade(w,-1,-1)*s*.34; }

// Taurelia's ring, before or behind the moon: its light, and how much it hides
vec4 moonRing(vec3 rd, float hit){ vec4 P=uMe[3]; vec3 A=tauAxis(); float k=dot(rd,A), t=dot(P.xyz,A)/k; if(t<=0.||(hit>0.&&t>hit)) return vec4(0.); vec3 v=rd*t-P.xyz; float r=length(v)/P.w; if(r<1.40||r>2.20) return vec4(0.); float w=t*uPix/P.w*mix(1.,1./max(abs(k),.05),abs(dot(v/(r*P.w),normalize(rd-A*k)))), a=tauRing(r,w*.7); a=1.-pow(1.-min(a,.98),min(4.,.5/max(abs(k),.05)));
  vec3 x=uM[3].xyz+v, L=uS.xyz-x; L=normalize(L); float b=dot(v,L), sh=b<0.?smoothstep(P.w*.97,P.w*1.03,length(v-L*b)):1.; float face=dot(A,L)*-k>0.?1.:.45; return vec4(vec3(.94,.86,.76)*STAR*power(x)*(sh*shade(x,-1,-1)*face*.62+.004),a); }

// --- the dust disc, lying in the planets' plane ---
float gEnd=-1.; // how far the last stretch's solid thing was, -1 for none
float gDepth; // how far the first solid thing is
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
  for(int i=0;i<6;i++){ float w=uP[i].w; float g=(r-uNearest[i].w*(1.-uPath[i].w*dot(er,uNearest[i].xz)))/LANE[i]; if(abs(g)<3.) d*=1.-(i==3?.72:i==5?.62:.30)*exp(-g*g); vec2 q=p.xz-uP[i].xz; d*=smoothstep(3.,45.,length(q)/w); } // each planet keeps its lane clear
  float alpha=1.-exp(-d*(.80+.55*min(1.,.25/sl)));
  // lit from one side: ridges that face the star catch it
  float relief=.90+.80*(fine-.5)+.9*(ring-.5)+.35*(grain-.5)+.9*(body-.5);
  gSoft=px*1.1; float sh=shade(p,-1,-1); gSoft=0.; float ND=max(nr(D),1.9), E=3.9*pow(ND/2.4,-1.30)+.10*exp(-ND*.10); float fw=.65+.9*pow(sat(dot(rd,-L)*.5+.5),5.);
  vec3 c=mix(vec3(.76,.79,.86),vec3(.86,.72,.60),smoothstep(3.5,12.,R)); c=mix(c,vec3(.86,.87,.90),sat(ring*1.8-.85)*.4); c=mix(c,vec3(.70,.60,.52),smoothstep(.55,.75,body)*.35);
  vec3 L3=c*STAR*E*max(.08,relief)*fw*(sh*.985+.015)*.40;
  alpha*=mix(1.,smoothstep(.01,.09,abs(rd.y)),(gWide-1.)/1.6); if(uFocus>0.) alpha*=mix(.10,1.,smoothstep(.45,1.10,t/uFocus)); return vec4(L3,alpha*.93*uDust*(1.-.96*(gWide-1.)/1.6)); } // seen bent close round the hole it is let down, or it would pass for a disc of the hole's own

// Celithea's rings. The inner is ice rubble round the equator, thin and faint, with
// three gaps; the outer, ice dust so fine it is blue, is held by the magnetic field and
// so tipped 20 degrees toward the magnetic pole, densest at its inner edge
float ringLight(vec3 p, vec3 rd, out float fw){ vec4 P=uP[5]; vec3 L=normalize(uS.xyz-p), q=P.xyz-p; float t=dot(q,L); fw=.75+1.1*pow(sat(dot(rd,L)),4.); return t>0.?smoothstep(P.w*.93,P.w*1.07,length(q-L*t)):1.; }
vec4 ringIn(vec3 p, vec3 rd, float mu){ vec4 P=uP[5]; float r=length(p-P.xyz)/P.w; if(r<1.48||r>2.68) return vec4(0.); float px=length(p-uEye)*uPix/P.w, n=fb3(vec3(r*9.,3.,1.),3), m=px<.02?fb3(vec3(r*70.,8.,2.),3):0.;
  float d=smoothstep(1.48,1.56,r)*smoothstep(2.67,2.62,r)*(1.+.8*n+.35*m); vec3 g=(r-vec3(1.83,2.21,2.52))/vec3(.014,.024,.011); d*=1.-.85*max(exp(-g.x*g.x),max(exp(-g.y*g.y),exp(-g.z*g.z)));
  float fw, k=ringLight(p,rd,fw); return vec4(vec3(.62,.86,1.02)*STAR*power(p)*k*fw*.62,1.-exp(-.017*max(d,0.)/max(mu,.13))); }
vec4 ringOut(vec3 p, vec3 rd, float mu){ vec4 P=uP[5]; float r=length(p-P.xyz)/P.w; if(r<3.2||r>6.3) return vec4(0.); float d=smoothstep(3.22,3.62,r)*exp(-max(0.,r-3.45)/.85)*smoothstep(6.2,4.6,r); d*=max(.4,1.+.7*fb3((p-P.xyz)/P.w*vec3(.9)+3.,3));
  float fw, k=ringLight(p,rd,fw); return vec4(vec3(.17,.38,.92)*STAR*power(p)*k*fw*.95,1.-exp(-.017*d/max(mu,.11))); }
// where a ray meets each, and the two laid one over the other; tg, the nearer
vec4 rings(vec3 ro, vec3 rd, float hit, out float tg){ vec3 q=uP[5].xyz-ro, a=vec3(uR[5][0].y,uR[5][1].y,uR[5][2].y); tg=-1.; float b=dot(q,rd), w=uP[5].w*6.3; if(dot(q,q)-b*b>w*w) return vec4(0.);
  float m1=dot(rd,a), m2=dot(rd,uTip), t1=dot(q,a)/m1, t2=dot(q,uTip)/m2; vec4 A=t1>0.&&t1<hit?ringIn(ro+rd*t1,rd,abs(m1)):vec4(0.), B=t2>0.&&t2<hit?ringOut(ro+rd*t2,rd,abs(m2)):vec4(0.); if(A.a<=0.&&B.a<=0.) return vec4(0.);
  tg=A.a<=0.?t2:B.a<=0.?t1:min(t1,t2); if(t2<t1){ vec4 s=A; A=B; B=s; } float k=1.-(1.-A.a)*(1.-B.a); return vec4((A.rgb*A.a+B.rgb*B.a*(1.-A.a))/k,k); }

// The crown of light over Celithea's magnetic north: curtains 38,000 km across and
// 5,000 high, leaning out along the field as they rise, green low and violet high
// Each is a sheet far thinner than a step, so its light is summed exactly between one
// step and the next, taking the way across it as straight: no grain, and no steps to see
float across(float a, float b){ float d=b-a; return abs(d)<1e-3?exp(-a*a):.8862*(tanh(1.2*b)-tanh(1.2*a))/d; }
vec3 aurora(vec3 ro, vec3 rd, float hit){ vec4 P=uP[5]; vec3 o=(ro-P.xyz)/P.w; float b=dot(o,rd), g=b*b-dot(o,o)+1.365; if(g<0.) return vec3(0.); g=sqrt(g); float t0=max(-b-g,0.), t1=-b+g; if(hit>0.) t1=min(t1,hit/P.w); if(t1<=t0) return vec3(0.);
  vec3 s=vec3(0.), m=uAur, u=normalize(cross(m,vec3(.3,.1,1.))), w=cross(m,u); const int N=40; float st=(t1-t0)/float(N); vec2 was=vec2(9.);
  for(int i=0;i<=N;i++){ vec3 x=o+rd*(t0+st*float(i)); float r=length(x), a=acos(clamp(dot(x,m)/r,-1.,1.))/(1.+.42*(r-1.)); if(a<.33||a>.68){ was=vec2(a<.33?-9.:9.); continue; }
    vec2 cs=normalize(vec2(dot(x,u),dot(x,w))); float f1=.045*fb3(vec3(cs*2.3,uTime*.03),3), f2=.022*fb3(vec3(cs*8.,uTime*.05),2); vec2 now=vec2(a-.4957-f1-f2,a-.464-f1*1.6-f2)/.0095;
    for(int j=0;j<2;j++){ float p0=was[j], p1=now[j]; if(i==0||(p0*p1>0.&&min(abs(p0),abs(p1))>2.6)) continue; float k=across(p0,p1)*st*(j==0?1.:.45); if(k<1e-5) continue;
      vec3 y=x-rd*st*(1.-clamp(p0/(p0-p1),0.,1.)); float h=length(y)-1.; if(h<.001) continue; vec2 c=normalize(vec2(dot(y,u),dot(y,w)));
      float br=.14+1.5*pow(sat(.48+1.2*fb3(vec3(c*2.6+9.,uTime*.02),3)),1.4), top=.065+.115*sat(.45+fb3(vec3(c*4.+5.,uTime*.04),3)*1.4), ray=.35+1.0*sat(.42+fb3(vec3(c*26.,uTime*.10),4)*1.1);
      float lo=smoothstep(.001,.010,h)*exp(-h/.030), hi=smoothstep(.016,.062,h)*pow(smoothstep(top*1.35,top*.05,h),1.5)*1.5, pk=smoothstep(.012,.03,h)*exp(-pow((h-.036)/.022,2.));
      s+=(vec3(.04,1.,.36)*lo*(.5+.5*ray)*2.8+vec3(1.,.12,.52)*pk*ray*.5+vec3(.42,.12,1.)*hi*ray)*br*k*16.; }
    was=now; }
  return s; }

vec3 halo(vec3 ro, vec3 rd, float hit){ vec3 s=vec3(0.); for(int i=1;i<6;i++){ vec3 q=uP[i].xyz-ro; float tc=dot(q,rd); if(tc<0.||(hit>0.&&hit<tc-uP[i].w)) continue; vec3 k=q-rd*tc; float d=length(k)/uP[i].w; if(d<1.||d>1.25) continue;
    vec3 n=-k/(d*uP[i].w); vec3 L=normalize(uS.xyz-uP[i].xyz); s+=AIR[i]*STAR*power(uP[i].xyz)*AIRK[i]*smoothstep(-.35,.45,dot(n,L))*exp(-(d-1.)/AIRH[i])*.55; } return s; }

// everything on one straight stretch of ray. Returns true when something solid stops it

bool stretch(vec3 ro, vec3 rd, float T, float base, inout vec3 col, inout float tr){ vec3 off=ro-uEye;
  float hit=T; int id=-1; float t=ball(ro,rd,uS); if(t>0.&&t<hit){hit=t;id=20;}
  for(int i=0;i<6;i++){ if(i==4) continue; t=ball(off,rd,uPe[i]); if(t>0.&&t<hit){hit=t;id=i;} if(uBound[i].y>0.){ t=ball(off,rd,vec4(uPe[i].xyz,uBound[i].z)); if(t>0.&&(id<0||t<hit||length(ro-uP[i].xyz)<uBound[i].z)){ int a=int(uBound[i].x), n=int(uBound[i].y); for(int k=a;k<a+n;k++){ float u=ball(off,rd,uMe[k]); if(u>0.&&uMk[k]<0.) u=lump(off,rd,uMe[k],k); if(u>0.&&u<hit){hit=u;id=100+k;} } } } }
  { vec3 q=uPe[4].xyz-off; float b=dot(q,rd), w=uBound[4].z; if(b>-w&&dot(q,q)-b*b<w*w){ int k=int(uBound[4].x); t=oval(off,rd,uPe[4]); if(t>0.&&t<hit){hit=t;id=4;} t=oval(off,rd,uMe[k]); if(t>0.&&t<hit){hit=t;id=100+k;} } } // Kifune's two
  // the thin sheets, nearest first
  float td=-ro.y/rd.y; vec4 A=(td>0.&&td<hit)?disc(ro+rd*td,rd,base+td):vec4(0.); float tg; vec4 G=rings(ro,rd,hit,tg);
  if(tg>0.&&tg<td){ vec4 s=A; A=G; G=s; }
  gEnd=id>=0?hit:-1.;
  float far=min(hit,80.), sheet=min(far,A.a>0.||G.a>0.?max(min(td>0.?td:far,tg>0.?tg:far),0.):far);
  col+=tr*glowOf(ro,rd,sheet)*STAR;
  col+=tr*A.rgb*A.a; tr*=1.-A.a; col+=tr*G.rgb*G.a; tr*=1.-G.a; if(sheet<far) col+=tr*glowOf(ro+rd*sheet,rd,far-sheet)*STAR;
  if(id<0) return false; vec3 p=ro+rd*hit; if(gDepth>1e8) gDepth=base+hit;
  col+=tr*(id==20?starSkin(p,rd):id>=100?moonSkin(id-100,p,(off+rd*hit-uMe[id-100].xyz)/uMe[id-100].w,rd,base+hit):planet(id,p,(off+rd*hit-uPe[id].xyz)/uPe[id].w,rd,base+hit)); tr=0.; return true; }

// how hard Umbra Magna turns light at a distance (squared, in horizons), let down to nothing at the edge of its reach
float pull(float r2, float l){ float r=sqrt(r2); return l/(r2*r2*r)*(r>8.?1.-smoothstep(8.,15.,r):1.); }
void main(){
  vec2 c=(gl_FragCoord.xy-.5*uRes)/uRes.y*2.-uShift; vec3 rd=normalize(uCam*vec3(c,-uFoc)), ro=uEye, col=vec3(0.); gRay=rd; float tr=1.; gDepth=1e9; float px=uPix;
  float rs=uB.w, RL=rs*15.; vec3 q=ro-uB.xyz; float b=dot(q,rd), k2=dot(q-rd*b,q-rd*b), h=RL*RL-k2; float base=0.;
  bool by=h>0.&&-b+sqrt(max(h,0.))>0.; float t0=by?max(0.,-b-sqrt(h)):1e4; bool stop=stretch(ro,rd,t0,0.,col,tr);
  // air and auroras, on the straight way only: too small to matter seen round the hole, and dear to work out twice
  if(!by||stop){ col+=halo(ro,rd,gEnd); if(uAir.x>0.){ col+=moonAir(vec3(0.),rd,gEnd); vec4 g=moonRing(rd,gEnd); col=mix(col,g.rgb,g.a); tr*=1.-g.a; } if(uAir.y>0.&&uAir.y!=2.) col+=aurora(ro,rd,gEnd); if(uAir.y>1.5) col+=jets(rd,gEnd); if(uAir.z>0.) col+=iceStream(rd,gEnd); }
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
  if(!stop&&tr>.004) col+=tr*sky(rd,px);
  for(int i=0;i<13;i++) if(uG[i].z>0.){ vec2 g=(gl_FragCoord.xy-uG[i].xy)/uG[i].w; float e=dot(g,g); if(e<40.) col+=uGc[i]*uG[i].z*(exp(-e)+.05*exp(-e*.16)); }
  o=vec4(min(col,vec3(60.)),gDepth>1e8?1.:0.);
  float z=gDepth>1e8?uFar:gDepth*dot(normalize(uCam*vec3(c,-uFoc)),uCam*vec3(0.,0.,-1.)); z=clamp(z,uNear,uFar); gl_FragDepth=(uFar/(uFar-uNear))*(1.-uNear/z);
}`

// --- rocks ---
export const ROCK_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aP; layout(location=1) in vec4 aO; layout(location=2) in vec4 aS; // radius, angle, height, size; stretch, seed
uniform vec3 uEye; uniform mat3 uCam; uniform float uFoc, uAsp, uTime, uNear, uFar; uniform vec2 uShift; uniform vec4 uS, uB, uP[6]; out vec3 vW; out vec3 vO; out vec3 vN; out float vL; flat out float vK;
void main(){ float a=aO.y+2.2*pow(aO.x,-1.5)*uTime*.10, R=6.4*pow(aO.x/2.55,1.1494); vec3 c=vec3(cos(a)*R,aO.z*R*.22,-sin(a)*R); float sz=min(aO.w*2.,length(c-uEye)*.0020*(.35+aO.w*26.));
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

// --- the orbits ---
// Each a thin ribbon in a plane of its own, turned to face the eye and a few pixels
// wide whatever the distance. Drawn after the scene, against its depth: worked out
// ray by ray they took a tenth of every frame
export const ORBIT_VERT = `#version 300 es
precision highp float; const float N=2048., PI=3.14159265359;
uniform vec3 uEye; uniform mat3 uCam; uniform float uFoc, uAsp, uNear, uFar, uPix, uLines, uFocus, uDust; uniform vec2 uShift; uniform vec4 uB, uP[6], uPath[6], uNearest[6]; uniform float uLit[6]; out float vX; out float vL;
vec3 at(int i, float a){ vec3 n=uPath[i].xyz, x=uNearest[i].xyz, y=cross(n,x); return (x*cos(a)+y*sin(a))*(uNearest[i].w/(1.+uPath[i].w*cos(a))); }
void main(){ int i=gl_InstanceID; float a=float(gl_VertexID>>1)/N*2.*PI, side=float(gl_VertexID&1)*2.-1.; vec3 p=at(i,a), e=p-uEye; float D=length(e), wide=uLit[i]>0.?1.25:.95; vec3 t=at(i,a+.001)-p;
  vX=side*2.6; vL=(.42*uLit[i]+.075*uLines*(i<3?.95:i==3?.85:i==4?.6:.4))*smoothstep(1.4,5.,length(p-uP[i].xyz)/uP[i].w*(i==4?.2:1.))*uDust; if(uFocus>0.) vL*=mix(.10,1.,smoothstep(.45,1.10,D/uFocus));
  vec3 bd=uB.xyz-uEye; float dl=length(bd), zb=dot(e,bd)/dl; if(zb>dl){ vec3 o=e/zb*dl-bd; float be=length(o), te=2.*uB.w*dl*(zb-dl)/zb, th=.5*(be+sqrt(be*be+4.*te)), f=1.-smoothstep(uB.w*8.,uB.w*15.,be); e=(bd+o*mix(1.,th/be,f))*zb/dl; vL*=1.-f; }
  e+=normalize(cross(t,e))*side*2.6*wide*uPix*D; vec3 v=transpose(uCam)*e; float z=-v.z; gl_Position=vec4((v.x*uFoc+uShift.x*z)/uAsp,v.y*uFoc+uShift.y*z,(uFar/(uFar-uNear))*(z-uNear)*2.-z,z); }`
export const ORBIT_FRAG = `#version 300 es
precision highp float; in float vX, vL; layout(location=0) out vec4 o; void main(){ o=vec4(vec3(.55,.72,1.)*vL*exp(-vX*vX),0.); }`

// --- what Chione throws out, on its way into Celithea's outer ring ---
// Strands, each the path of ice from one of the jets. It leaves straight; the magnetic
// field, which turns with the planet and so faster than Chione goes round, takes hold of
// it and carries it off ahead of the moon; along the field it swings to and fro across
// the ring's own plane and settles there, drifting outward. No two leave alike, so they
// part as they go. Measured from the planet, and the planet from the eye (uOff): out
// here, places in the whole system are too coarse to take a direction from
export const STRANDS = 153, STREAM_STEPS = 130
export const STREAM_VERT = `#version 300 es
precision highp float; const float N=${STREAM_STEPS}.;
uniform vec3 uAxis, uTip, uOff, uJet[18]; uniform mat3 uCam; uniform float uFoc, uAsp, uNear, uFar, uPix; uniform vec2 uShift; uniform vec4 uS, uP[6], uChione; out vec3 vX; out vec3 vC;
float rnd(float n){ return fract(sin(n*12.9898+4.1)*43758.5453); }
// where on its way a strand is after a time; one is how long the field takes to gain a radian on the moon
vec3 way(float t, vec3 u, vec3 V, float speed, float hold, float out_){ float R=uP[5].w, r0=length(uChione.xyz), f=t-hold*(1.-exp(-t/hold)); vec3 a=uChione.xyz/r0, b=cross(uAxis,a), d=a*cos(f)+b*sin(f);
  float kz=2.7, fade=(1.+1.25*t)*exp(-1.25*t), tilt=-dot(d,uTip)/dot(uAxis,uTip), tilt0=-dot(a,uTip)/dot(uAxis,uTip), r=r0+R*out_*(1.-exp(-t/1.2))+dot(V,a)*speed*R*t*exp(-t*5.); // tilt: how far the ring's plane stands over the equator there
  float z=r*tilt-r0*tilt0*cos(kz*t)*fade+dot(V,uAxis)*speed*R*sin(kz*t)/kz*fade; return d*r+uAxis*z+b*dot(V,b)*speed*R*t*exp(-t*5.)+u*uChione.w*exp(-t*1.5); }
void main(){ float i=float(gl_InstanceID), j=mod(i,9.), s=float(gl_VertexID>>1)/N, side=float(gl_VertexID&1)*2.-1., t=pow(s,2.3)*2.7; int J=int(j)*2; vec3 u=uJet[J], V=uJet[J+1];
  // most keep close to the jet's middle, a few stray wide
  float g=rnd(i+.3)*6.2832, st=.34*pow(rnd(i+7.7),1.7); vec3 e1=normalize(cross(V,vec3(.3,.9,.2))), e2=cross(V,e1); V=normalize(V+(e1*cos(g)+e2*sin(g))*st);
  float speed=.62*(.70+.62*rnd(i+31.1)), hold=.24*(.6+1.0*rnd(i+53.9)), out_=.35+1.45*rnd(i+71.3)*rnd(i+17.9), R=uP[5].w; vec3 q=way(t,u,V,speed,hold,out_), T=way(t+.0006+t*.004,u,V,speed,hold,out_)-q, e=q+uOff, p=q+uP[5].xyz; float far=length(e), gone=speed*t+3.5*(t-hold*(1.-exp(-t/hold)));
  float w0=uChione.w*(.02+.07*min(gone/.05,1.))+R*(.018+.075*rnd(i+3.1)*rnd(i+3.1))*(1.-exp(-gone*.7)), w=max(w0,far*uPix*1.1), pace=speed+3.5*(1.-exp(-t/hold));
  vec3 L=uS.xyz-p; float D=length(L); L/=D; float al=dot(q,L), sun=al>0.?1.:smoothstep(.95,1.05,length(q-L*al)/R), r=2.55*pow(D/6.4,.87);
  vC=mix(vec3(.84,.94,1.05),vec3(.18,.40,.98),1.-exp(-gone/1.5))*vec3(.70,.83,1.)*1.45*pow(r/3.,-.30)*sun*(.16+2.6*pow(rnd(i+91.7),3.)); // white while it is thick, blue once the grains are apart
  vC*=.017*pow(R*.02/w0,.22)*pow(1./pace,.45)*smoothstep(-.02,.035,gone)*mix(.34,1.,smoothstep(5.,70.,length(uChione.xyz+uOff)/uChione.w))*w0/w*exp(-t/1.35)*smoothstep(2.7,1.5,t)*smoothstep(0.,.0015,t)*smoothstep(.02,.22,length(cross(normalize(T),e))/far)*smoothstep(.22,.05,w/far);
  vX=vec3(side*2.1,t,i); e+=normalize(cross(T,e))*side*2.1*w; vec3 v=transpose(uCam)*e; float z=-v.z; gl_Position=vec4((v.x*uFoc+uShift.x*z)/uAsp,v.y*uFoc+uShift.y*z,(uFar/(uFar-uNear))*(z-uNear)*2.-z,z); }`
export const STREAM_FRAG = `#version 300 es
precision highp float; precision highp sampler3D; in vec3 vX; in vec3 vC; uniform sampler3D tN; uniform float uTime; layout(location=0) out vec4 o;
// the gusts travel at the ice's own pace: the field gains a radian in 226 seconds of ours
void main(){ float a=vX.y-uTime/226.; float n=mix(texture(tN,vec3(a*7.,vX.z*.137,.2)).r,texture(tN,vec3(a*1.1,vX.z*.137,.6)).r,smoothstep(.04,.45,vX.y)); o=vec4(vC*max(exp(-vX.x*vX.x)-.0122,0.)*(.15+1.9*smoothstep(.30,.74,n)),0.); }`

// --- the dust round the disc ---
// The disc itself is a flat sheet (disc, above), sharp and cheap. This is the thinner
// dust above and below it, a wedge that deepens outward by the same share as the
// planets' tilts, so that all of them lie in it. It is soft, so it is worked out at a
// quarter of the pixels, up to the first solid thing in each, and laid over (HAZE_OVER)
export const HAZE = HEAD + `
in vec2 v; layout(location=0) out vec4 o; uniform vec3 uEye; uniform mat3 uCam; uniform float uFoc, uAsp, uTime, uNear, uFar, uFocus, uDust, uThin; uniform vec2 uShift; uniform int uSteps;
uniform vec4 uS, uB, uP[6], uPath[6], uNearest[6]; uniform sampler2D tD, tZ;
const float LANE[6]=float[6](.45,.45,.5,1.6,.9,2.4), OUT=60., DEEP=.026, THICK=.020; // DEEP: how high it stands at a distance of one
float nr(float r){ return 2.55*pow(max(r,.01)/6.4,.87); }
// how much dust there is at a place
float dust(vec3 p){ float r=length(p.xz), R=nr(r); if(R<1.95||R>20.) return 0.; float y=p.y/(DEEP*r), up=exp(-y*y); if(up<.004) return 0.;
  float th=atan(-p.z,p.x), lr=log(r), om=2.2*pow(R,-1.5), ph=uTime/80., big=0., ring=0.;
  for(int k=0;k<2;k++){ float f=fract(ph+float(k)*.5), w=1.-abs(2.*f-1.), tt=(th-om*(f-.5)*8.)/(2.*PI)+float(k)*.37; big+=w*textureLod(tD,vec2(tt*2.,lr*1.25+tt),2.).b; ring+=w*textureLod(tD,vec2(tt,lr*3.6+tt*2.),3.).g; }
  float d=.25+1.6*smoothstep(.30,.75,big*.55+ring*.45); d*=smoothstep(2.05,2.9,R)*(1.-smoothstep(10.5,19.,R)); vec2 e=p.xz/r;
  for(int i=0;i<6;i++){ float g=(r-uNearest[i].w*(1.-uPath[i].w*dot(e,uNearest[i].xz)))/LANE[i]; if(abs(g)<3.) d*=1.-(i==3?.7:i==5?.6:.35)*exp(-g*g); vec3 q=p-uP[i].xyz; float c=uP[i].w*30.; d*=smoothstep(.05,1.,dot(q,q)/(c*c)); }
  return d*up/(DEEP*r); }
vec3 light(vec3 p, vec3 rd){ vec3 L=uS.xyz-p; float D=length(L), N=max(nr(D),1.9), a=sat(dot(rd,-L/D)*.5+.5), R=nr(length(p.xz)); a*=a; return mix(vec3(.76,.79,.86),vec3(.86,.72,.60),smoothstep(3.5,12.,R))*vec3(.70,.83,1.)*(3.9*pow(N/2.4,-1.30)+.10*exp(-N*.10))*(.65+.9*a*a)*.40; }
void main(){ vec2 c=(v*2.-1.)*vec2(uAsp,1.)-uShift; vec3 ray=uCam*vec3(c,-uFoc); float far=length(ray); vec3 rd=ray/far; o=vec4(0.,0.,0.,1.);
  float z=texelFetch(tZ,ivec2(v*vec2(textureSize(tZ,0))),0).r, hit=z>=1.?1e4:uNear/(1.-z*(uFar-uNear)/uFar)*far/uFoc;
  float b=dot(uEye,rd), h=b*b-dot(uEye,uEye)+OUT*OUT; if(h<=0.) return; h=sqrt(h); float t0=max(0.,-b-h), t1=min(hit,-b+h);
  // only as far each side of the disc as there is dust
  float tc=-uEye.y/rd.y, r=clamp(length((uEye+rd*tc).xz),4.,OUT), w=2.4*DEEP*r/abs(rd.y)*(1.+.5*min(1.,.03/abs(rd.y))); if(abs(rd.y)>.004){ t0=max(t0,tc-w); t1=min(t1,tc+w); } if(t1<=t0) return;
  int n=int(mix(float(uSteps),7.,smoothstep(.04,.25,abs(rd.y)))); float st=(t1-t0)/float(n), j=(mod(floor(gl_FragCoord.x),2.)*2.+mod(floor(gl_FragCoord.x)+floor(gl_FragCoord.y),2.)+.5)*.25, tr=1.; vec3 s=vec3(0.);
  // (thinner when a body is open, to see it by)
  for(int i=0;i<n;i++){ float t=t0+st*(float(i)+j); vec3 p=uEye+rd*t; float d=dust(p)*THICK; if(uThin>0.) d*=mix(1.,.42*smoothstep(.75,1.8,t/max(uFocus,1e-6)),uThin); if(d<1e-5) continue; float a=1.-exp(-d*st); s+=tr*a*light(p,rd); tr*=1.-a; }
  // the two giants' shadows, each a rod of dark through it: how long the ray is inside, and the dust there
  for(int i=3;i<6;i+=2){ vec3 L=normalize(uP[i].xyz-uS.xyz), q=uEye-uP[i].xyz; float k=dot(rd,L), m=1.-k*k; if(m<1e-4) continue; float ta=(k*dot(q,L)-dot(q,rd))/m; vec3 p=uEye+rd*ta; float al=dot(p-uP[i].xyz,L); if(ta<t0||ta>t1||al<0.) continue; float x=length(p-uP[i].xyz-L*al)/uP[i].w; if(x>1.4) continue;
    s-=min(s*.9,dust(p)*THICK*light(p,rd)*2.*uP[i].w/sqrt(m)*(1.-smoothstep(.5,1.4,x))*smoothstep(1.,4.,al/uP[i].w)); }
  o=vec4(s*uDust,mix(1.,tr,uDust)); }`
export const HAZE_OVER = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D t, tZ; uniform float uNear, uFar;
float far(ivec2 p){ return uNear/(1.-min(texelFetch(tZ,p,0).r,.9999995)*(uFar-uNear)/uFar); }
// Each block of four took its steps from four different starts, so a reading at the
// corner where they meet is the four together, without the grain. Where the four near
// a pixel are not at one depth, only those at its own are used, or edges would glow
void main(){ ivec2 S=textureSize(t,0), Z=textureSize(tZ,0); vec2 q=v*vec2(S)-.5; ivec2 i=ivec2(floor(q)); vec2 f=q-vec2(i); float z=far(ivec2(gl_FragCoord.xy)), W=0., apart=0.; vec4 c=vec4(0.), g=vec4(0.);
  for(int k=0;k<4;k++){ ivec2 a=ivec2(k&1,k>>1), p=clamp(i+a,ivec2(0),S-1); float y=abs(log(far(ivec2((vec2(p)+.5)/vec2(S)*vec2(Z)))/z)), w=(a.x==1?f.x:1.-f.x)*(a.y==1?f.y:1.-f.y); apart=max(apart,y);
    g+=w*texture(t,vec2(p+a)/vec2(S)); w=(w+.02)/(.02+y); c+=w*texelFetch(t,p,0); W+=w; }
  if(apart<.05){ o=g; return; }
  o=c/W; }`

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
