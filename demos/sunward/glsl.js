import { NOISE } from '../lib/util.js';
// What every material shares: the bend of the track, the sky as light, the haze.
export const SHARED = NOISE + /* glsl */`
#define TAU 6.2831853
uniform vec3 uSun, uPX[3], uPY[3], uCam, uFlameCol, uSunCol; uniform float uHaze, uS, uT, uBankK, uBoost, uSpeed;
// the middle of the track d metres ahead, its direction and its lean
void path(float d, out vec3 c, out vec3 T, out float lean){
  c=vec3(0.,0.,-d); vec3 v=vec3(0.,0.,-1.); float bend=0.;
  for(int i=0;i<3;i++){ vec3 a=uPX[i],b=uPY[i]; float p=a.y*d+a.z,q=b.y*d+b.z;
    c.x+=a.x*(sin(p)-sin(a.z)); v.x+=a.x*a.y*cos(p); bend-=a.x*a.y*a.y*sin(p);
    c.y+=b.x*(sin(q)-sin(b.z)); v.y+=b.x*b.y*cos(q); }
  T=normalize(v); lean=clamp(-bend*uBankK,-.62,.62); }
mat3 frameAt(vec3 T,float lean){ vec3 R=normalize(cross(T,vec3(0.,1.,0.))),U=cross(R,T); float c=cos(lean),s=sin(lean); return mat3(R*c+U*s,U*c-R*s,-T); }
vec3 bendAt(vec3 p,out mat3 F){ vec3 c,T; float b; path(p.z,c,T,b); F=frameAt(T,b); return c+F[0]*p.x+F[1]*p.y; } // p: across, up, ahead
// the sky as light, without its sun disc
vec3 sky(vec3 d){
  float h=max(d.y,0.),m=max(dot(d,uSun),0.),az=clamp(dot(normalize(d.xz+1e-5),normalize(uSun.xz))*.5+.5,0.,1.);
  float k=az*az*az;
  vec3 low=mix(vec3(.055,.125,.135),mix(vec3(.30,.15,.07),vec3(.86,.285,.045),smoothstep(.72,1.,az)),smoothstep(.2,.95,az));
  vec3 mid=mix(vec3(.018,.080,.10),vec3(.20,.145,.085),k*.7), top=vec3(.004,.028,.044);
  vec3 c=mix(low,mid,smoothstep(.0,.20,h)); c=mix(c,top,smoothstep(.06,.52,h));
  c+=uSunCol*(pow(m,8.)*.018+pow(m,60.)*.055);
  return c; }
vec3 env(vec3 d,float r){ // what a surface sees, blurred by its roughness
  vec3 up=sky(normalize(vec3(d.x,max(d.y,.015),d.z)));
  float az=dot(normalize(d.xz+1e-5),normalize(uSun.xz))*.5+.5;
  vec3 dn=mix(vec3(.022,.052,.058),vec3(.62,.26,.075),az*az*az)*(1.-.5*clamp(-d.y,0.,1.));
  vec3 c=mix(up,dn,smoothstep(.05+r*.45,-.05-r*.45,d.y));
  float m=max(dot(d,uSun),0.); c+=uSunCol*pow(m,mix(2200.,5.,sqrt(r)))*mix(7.,.10,sqrt(r));
  return c; }
vec3 hazeAt(vec3 v){ vec3 d=normalize(v); d.y=max(d.y*.6,.012); return sky(normalize(d)); }
vec3 haze(vec3 c,vec3 v,float extra){ float D=length(v),k=1.-exp(-pow(D*(.00012+.00042*uHaze),1.15)-extra); return mix(c,hazeAt(v),clamp(k,0.,1.)); }
float ggx(float nh,float r){ float a=r*r,a2=a*a,x=nh*nh*(a2-1.)+1.; return a2/(3.14159*x*x+1e-5); }
vec3 lit(vec3 N,vec3 V,vec3 base,float rough,float metal,float ao){ // sun + sky
  float nv=max(dot(N,V),.02),nl=max(dot(N,uSun),0.); vec3 F0=mix(vec3(.045),base,metal),F=F0+(max(vec3(1.-rough),F0)-F0)*pow(1.-nv,5.),H=normalize(V+uSun);
  vec3 dif=base*(1.-metal)*(env(N,1.)*ao+uSunCol*nl*.055);
  vec3 sp=env(reflect(-V,N),rough)*F*mix(ao,1.,.3)+uSunCol*F*ggx(max(dot(N,H),0.),max(rough,.12))*nl*.02;
  return dif+sp; }
`;

export const FRAG = /* glsl */`float line(float x,float w,float b){ float a=max(fwidth(x),1e-5)+b; return smoothstep(w+a,w-a*.0,abs(x))*min(1.,w/(a*.5+1e-5)); }
// stripes along the track, averaged over how far they travel while the shutter is open
float stripes(float s,float period,float on,float blur){ float b=max(blur,fwidth(s))/period,x=s/period,a=x-b*.5,c=x+b*.5; float A=floor(a)*on+min(fract(a),on),C=floor(c)*on+min(fract(c),on); return clamp((C-A)/max(b,1e-4),0.,1.); }
`;
export const SKY_FS = /* glsl */`${SHARED}
varying vec2 vUv; uniform mat4 uInv; uniform sampler2D uCloud; uniform vec2 uPx; uniform vec3 uPlanet,uRingN; uniform float uSunR,uStars;
void main(){
  vec4 f=uInv*vec4(vUv*2.-1.,1.,1.); vec3 d=normalize(f.xyz/f.w); vec3 c=sky(d);
  float m=dot(d,uSun),ang=acos(clamp(m,-1.,1.));
  // high thin cloud, combed across the sky
  if(d.y>.0){ vec2 p=d.xz/(d.y+.16); float n=fbm2(vec2(p.x*.55+p.y*.12,p.y*1.9)+3.),n2v=fbm2(vec2(p.x*1.4,p.y*5.)+9.); float ci=smoothstep(.46,.86,n*.72+n2v*.32)*smoothstep(.02,.2,d.y)*smoothstep(1.,.3,d.y);
    c=mix(c,c*1.1+uSunCol*.05*pow(max(m,0.),5.)+vec3(.008,.026,.030),ci*.8); }
  // the planet: lit from the sun's side, sunk in the haze, with its rings
  { float pr=.205; vec3 P=uPlanet; float cp=dot(d,P); if(cp>.8){
      vec3 q=d-P*cp; float r=length(q)/cp; float below=smoothstep(-.02,.16,d.y);
      vec3 ringc=vec3(0.); float ringa=0.; float dn=dot(d,uRingN),t=dot(P,uRingN)/(abs(dn)<1e-4?1e-4:dn); vec3 hit=d*t-P; float rr=length(hit)/pr;
      float front=step(t,1.);
      if(t>0.){ float band=smoothstep(1.28,1.33,rr)*smoothstep(2.3,2.22,rr); float g=.55+.45*n2(vec2(rr*34.,3.)); g*=smoothstep(.0,.03,abs(rr-1.86))*.85+.15; g*=.6+.4*n2(vec2(rr*110.,8.)); ringa=band*g; ringc=mix(vec3(.62,.44,.27),vec3(.32,.42,.42),smoothstep(1.3,2.2,rr))*.62; }
      float disc=smoothstep(pr,pr-fwidth(r)*1.5-.0012,r);
      vec3 bg=c;
      if(ringa>0.&&front<.5) c=mix(c,ringc+bg*.5,ringa*.62*below);
      if(disc>0.){ vec3 n=normalize(q/cp-P*sqrt(max(pr*pr-r*r,0.))); vec3 L=normalize(uSun*.55-P*.1+vec3(0.,.55,0.)); float dl=dot(n,L);
        float b=dot(n,uRingN); float bands=fbm2(vec2(b*9.+n2(n.xy*5.)*.5,1.5)); vec3 alb=mix(vec3(.10,.16,.17),vec3(.62,.42,.26),bands);
        float sh=1.-.55*smoothstep(.05,.0,abs(b*.9-.17))*step(0.,dl);
        vec3 pc=alb*smoothstep(-.12,.95,dl)*1.15*sh; float lim=pow(clamp(r/pr,0.,1.),6.); pc+=vec3(.75,.5,.26)*lim*smoothstep(-.1,.7,dl)*.42;
        c=mix(c,bg*.62+pc*.8,disc*(.12+.88*below)); }
      if(ringa>0.&&front>.5) c=mix(c,ringc+bg*.45,ringa*.72*below);
  } }
  // the sun: huge, soft limb, cut by thin bars of cloud
  float disc=smoothstep(uSunR,uSunR*.965,ang); float yb=(d.y-uSun.y)/uSunR; float bars=smoothstep(.35,.75,n2(vec2(d.x*7.,d.y*60.))+yb*.18+.18);
  c=mix(c,mix(vec3(4.2,2.35,.86),vec3(2.7,.92,.13),smoothstep(.7,-.9,yb))*mix(.38,1.,bars),disc*mix(.75,1.,bars));
  c+=uSunCol*.11*exp(-max(ang-uSunR,0.)*16.)*(1.-disc);
  c+=uStars*smoothstep(.985,1.,h21(floor(d.xy*340.)))*smoothstep(.1,.6,d.y)*.5;
  vec4 cl=texture2D(uCloud,vUv)*.2+(texture2D(uCloud,vUv+uPx*vec2(1.6,.8))+texture2D(uCloud,vUv+uPx*vec2(-.8,1.6))+texture2D(uCloud,vUv+uPx*vec2(-1.6,-.8))+texture2D(uCloud,vUv+uPx*vec2(.8,-1.6)))*.2;
  gl_FragColor=vec4(c*(1.-cl.a)+cl.rgb,1.); }`;

// a tile of cloud shapes: billows large (r) and small (b), soft noise (g)
export const NOISE_FS = /* glsl */`
vec2 h(vec2 p,float per){ p=mod(p,per); vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float w(vec2 p,float per){ vec2 i=floor(p),f=fract(p); float d=1.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),q=g+h(i+g,per)-f; d=min(d,dot(q,q)); } return 1.-sqrt(d); }
float g(vec2 p,float per){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i,per).x,h(i+vec2(1,0),per).x,f.x),mix(h(i+vec2(0,1),per).x,h(i+vec2(1,1),per).x,f.x),f.y); }
void main(){ float a=w(v*4.,4.)*.55+w(v*9.+.3,9.)*.28+w(v*19.,19.)*.17, b=g(v*4.,4.)*.5+g(v*8.,8.)*.25+g(v*16.,16.)*.15+g(v*32.,32.)*.1, c=w(v*6.,6.)*.5+w(v*14.,14.)*.32+w(v*30.,30.)*.18; o=vec4(a,b,c,1.); }`;

// the sea of cloud, marched at half size
export const CLOUD_FS = SHARED + /* glsl */`
uniform sampler2D uTile; uniform mat4 uInv; uniform vec3 uOff; uniform float uSeed;
const float TOP=-5., BASE=-130.;
float H(vec2 p,float lod){ vec2 q=p/1700.; float a=textureLod(uTile,q,lod).r,b=textureLod(uTile,q.yx*2.7+.37,lod+1.).b,g=textureLod(uTile,q*.31+.6,0.).g,e=textureLod(uTile,q*9.3+.1,lod+1.6).b;
  float x=a*.62+b*.27+e*.11; x=smoothstep(.18,.80,x)*.92+(g-.5)*.75; return BASE+clamp(x,0.,1.05)*(TOP-BASE); }
void main(){
  vec4 f=uInv*vec4(v*2.-1.,1.,1.); vec3 d=normalize(f.xyz/f.w); o=vec4(0.); if(d.y>-.0005) return;
  float t0=max((TOP-uCam.y-uOff.y)/d.y,2.),t1=min((BASE-uCam.y-uOff.y)/d.y,16000.); if(t0>15000.) { o=vec4(0.); return; }
  if(uCam.y+uOff.y<TOP) t0=2.;
  float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),T=1.; vec3 C=vec3(0.); vec2 S=normalize(uSun.xz); float ph=max(dot(d,uSun),0.); float glow=.10+.55*pow(ph,5.)+1.3*pow(ph,40.);
  float az=dot(normalize(d.xz),S)*.5+.5; vec3 shade=mix(vec3(.010,.040,.050),vec3(.045,.058,.055),az*az*az), body=mix(vec3(.05,.10,.105),vec3(.62,.24,.07),az*az*az);
  float r=pow(t1/t0,1./22.),t=t0*pow(r,n*.9),dt;
  for(int i=0;i<23;i++){ dt=t*(r-1.); vec3 p=uCam+d*t; vec2 q=p.xz+uOff.xz; float y=p.y+uOff.y; float lod=clamp(log2(t/420.),0.,6.); float hh=H(q,lod),soft=5.+t*.014; float den=smoothstep(-soft,soft*1.4,hh-y);
    if(den>.004){ float up=clamp((y-BASE)/(TOP-BASE),0.,1.); float h2=H(q+S*55.,lod),h3=H(q+S*170.,lod+.5); float occ=max(h2-y-5.,0.)*.030+max(h3-y-22.,0.)*.016; float sunl=exp(-occ*1.25);
      float a=1.-exp(-den*dt*.055); vec3 c=mix(shade,body,smoothstep(.40,.98,up)*(.25+.75*sunl)); c+=uSunCol*sunl*glow*(.05+.26*(1.-den))*smoothstep(.35,.95,up);
      float D=1.-exp(-pow(t*(.00003+.00011*uHaze),1.1)); c=mix(c,hazeAt(d),D);
      C+=T*a*c; T*=1.-a; if(T<.02) break; }
    t*=r; if(t>t1) break; }
  float far=smoothstep(15000.,9000.,t0); // the last of it melts into the sky
  float A=(1.-T); vec3 floorC=mix(shade*.8,hazeAt(d),1.-exp(-t1*(.00003+.00011*uHaze))); C+=T*floorC; A=1.;
  o=vec4(C,A)*far; }`;

// heat haze over the exhaust, light drawn out into threads at the edges, a cooler grade
export const WARP_FS = NOISE + /* glsl */`
uniform sampler2D src; uniform vec2 res,uC,uE0,uE1; uniform float uHeat,uThread,uCool,uT,uER;
void main(){ vec2 p=v; float asp=res.x/res.y;
  if(uHeat>.001){ float m=0.; for(int i=0;i<2;i++){ vec2 e=i==0?uE0:uE1; vec2 q=(p-e)*vec2(asp,1.); float up=max(q.y,0.); m+=exp(-dot(q,q)/(uER*uER)*5.); }
    vec2 q=p*vec2(asp,1.)/uER; float a=n2(q*vec2(4.5,3.)+vec2(0.,-uT*9.))-.5,b=n2(q*vec2(9.,6.)+vec2(4.,-uT*15.))-.5; p+=vec2(a+b*.6,(b+a*.4))*min(m,1.4)*uHeat*uER*.028; }
  vec3 c=texture(src,p).rgb;
  if(uThread>.001){ vec2 d=p-uC; float r=length(d*vec2(asp,1.)),k=uThread*smoothstep(.22,.95,r); float a=atan(d.y,d.x*asp); float th=n2(vec2(a*70.,1.3))*.5+n2(vec2(a*190.,7.3))*.5; k*=.55+.9*th; float j=h21(gl_FragCoord.xy)*1.;
    vec3 s=vec3(0.),mx=vec3(0.); float w=0.; for(int i=0;i<12;i++){ float q=(float(i)+j)/12.; vec3 e=min(texture(src,uC+d*(1.-q*k*.42)).rgb,vec3(24.)); float g=1.-q*.55; s+=e*g; w+=g; mx=max(mx,e*(1.-q)); } c=mix(s/w,mx,.32*clamp(k,0.,1.)*th); }
  if(uCool>.001){ float l=dot(c,vec3(.25,.6,.15)); vec3 g=l*mix(vec3(.10,.80,1.05),vec3(.62,1.04,1.10),smoothstep(.02,.7,l))*1.15+max(c.g-c.r,0.)*vec3(0.,.35,.3); float warm=smoothstep(.45,1.8,l)*smoothstep(.55,.3,c.b/max(c.r,.001)); warm=max(warm,smoothstep(.5,.2,c.g/max(c.r,.001))*smoothstep(.15,.6,c.r)); c=mix(c,g,uCool*(1.-.75*warm)); }
  o=vec4(c,1.); }`;
