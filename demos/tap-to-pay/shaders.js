// The studio: one light set shared by everything in the picture, and one shader per material.
export const STUDIO = /* glsl */`
uniform vec3 uL, uWall, uAccent, cameraPosition; uniform float uT, uSweep, uTau, uRings, uFerns, uBloom; uniform vec3 uCenter, uGlowCol;
uniform mat4 uOcc[3]; uniform vec4 uOccS[3];
const float PI = 3.14159265;
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float rbox(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
// a rectangle of light far away in direction c, with u to its right; soft at its edges when the surface is rough
float softbox(vec3 d, vec3 c, vec3 u, vec2 b, float r){ float k=dot(d,c); if(k<=.02) return 0.; vec3 v=cross(c,u); vec2 p=vec2(dot(d,u),dot(d,v))/k; float s=.015+r*.9; return smoothstep(s,-s,rbox(p,b,.06)); }
vec3 env(vec3 d, float r){
  float a=uSweep, cs=cos(a), sn=sin(a); d=vec3(d.x*cs-d.z*sn, d.y, d.x*sn+d.z*cs);
  vec3 c=mix(uWall*.16, mix(uWall,vec3(1.),.35)*.62, smoothstep(-.9,.9,d.y));
  c+=vec3(1.,.97,.92)*5.5*softbox(d, normalize(vec3(-.72,.62,.62)), normalize(vec3(.62,0.,.72)), vec2(.42,.62), r);
  c+=vec3(.95,.98,1.)*4.2*softbox(d, normalize(vec3(.98,.12,.28)), normalize(vec3(.28,0.,-.98)), vec2(.12,1.3), r);
  c+=vec3(1.)*2.6*softbox(d, normalize(vec3(.1,1.,.12)), vec3(1.,0.,0.), vec2(1.5,.35), r);
  c+=vec3(1.,.96,.9)*3.*softbox(d, normalize(vec3(-.95,-.1,-.3)), normalize(vec3(-.3,0.,.95)), vec2(.1,1.1), r);
  return c; }
float fres(float c, float f0){ return f0+(1.-f0)*pow(1.-clamp(c,0.,1.),5.); }
// soft shadow from the flat things: follow the light from P to each one, and blur by how far away it is
float shade(vec3 P, int self){ float s=1.; for(int i=0;i<3;i++){ if(i==self||uOccS[i].w<=0.) continue; vec3 o=(uOcc[i]*vec4(P,1.)).xyz, d=mat3(uOcc[i])*uL; float t=-o.z/(abs(d.z)<1e-4?1e-4:d.z); if(t<=.002) continue; float w=.010+t*.15; s*=1.-uOccS[i].w*smoothstep(.06,.34,abs(d.z))*smoothstep(w,-w,rbox(o.xy+d.xy*t, uOccS[i].xy, uOccS[i].z)); } return s; }
vec3 glowAt(vec3 P, vec3 N){ vec3 d=uCenter-P; float r2=dot(d,d); return uGlowCol*uBloom*(.35+.65*max(0.,dot(N,normalize(d))))/(1.+r2*5.); }
vec3 lit(vec3 alb, vec3 N, vec3 P, float s){ float k=max(0.,dot(N,uL)); return alb*(vec3(1.,.975,.94)*k*s*.86+mix(mix(uWall,vec3(1.),.4)*.3,vec3(.44,.45,.47),N.y*.5+.5)*(.55+.45*s)); }
`;
const HEAD = 'precision highp float; precision highp sampler2D; precision highp int;\n';
export const VS = HEAD + /* glsl */`in vec3 position, normal; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; out vec3 vL, vP, vN;
void main(){ vL=position; vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*p; }`;
const FS = HEAD + 'in vec3 vL, vP, vN; out vec4 o;\n' + STUDIO;

export const WALL = FS + /* glsl */`uniform sampler2D uGobo, uLeafShadow; uniform vec2 uPhoneAt; uniform float uLeafOn;
float fernAt(vec2 p, vec2 at, float rot, float size, float soft){ p-=at; float c=cos(rot), s=sin(rot); p=vec2(c*p.x+s*p.y, -s*p.x+c*p.y)/size; vec2 uv=vec2(p.x+.5, 1.-p.y); if(uv.x<-.1||uv.x>1.1||uv.y<-.1||uv.y>1.1) return 0.; float a=0.; for(int i=0;i<7;i++){ float k=float(i)*2.4+h21(gl_FragCoord.xy)*1.2; a+=textureLod(uGobo, uv+vec2(cos(k),sin(k))*soft*sqrt((float(i)+.4)/7.), 2.2).r; } return a/7.; }
void main(){
  vec2 p=vP.xy; vec3 N=vec3(0.,0.,1.);
  // the wall itself moves: rings run out from the phone when the payment goes through
  vec2 q=p-uPhoneAt; float r=length(q), h=0., dh=0.;
  for(int i=0;i<4;i++){ float R=1.75*(1.-exp(-(uTau-float(i)*.17)*1.5))+.35, a=smoothstep(0.,.1,uTau-float(i)*.17)*exp(-max(0.,uTau-float(i)*.17)*1.05)*(1.-float(i)*.16), w=.075+.02*float(i), e=(r-R)/w, g=exp(-e*e); h+=a*g; dh+=-2.*e/w*a*g; }
  N=normalize(vec3(-dh*q/max(r,.001)*.07*uRings, 1.));
  // a wide disc set into the wall, so the phone has a place
  float disc=length(q-vec2(.0,.12))-1.22, edge=smoothstep(.012,-.012,disc); vec2 dn=normalize(q-vec2(0.,.12)+1e-4);
  float lip=exp(-pow(disc/.02,2.));
  float inner=smoothstep(.0,-.34,disc+dot(dn,normalize(uL.xy))*-.17)*edge+(1.-edge);
  float fall=1.30-.2*dot(p-vec2(-.5,.35),p-vec2(-.5,.35))*.42; fall=max(fall,.35);
  float sway=sin(uT*PI/3.)*.03;
  float g=max(max(fernAt(p,vec2(-2.35,-1.0),-1.02+sway,2.3,.010), fernAt(p,vec2(2.1,1.5),2.25-sway*1.3,2.2,.022)), max(fernAt(p,vec2(-1.9,1.75),-2.55+sway*.8,1.9,.03),fernAt(p,vec2(2.3,-1.5),.72+sway,2.2,.014)));
  float s=shade(vP,-1)*(1.-uFerns*.62*g)*mix(.80,1.,inner);
  vec2 lu=vec2((p.x)/5.2+.5,(p.y+.35)/5.2+.5); float ls=0.; if(uLeafOn>0.) for(int i=0;i<8;i++){ float a=float(i)*2.399; ls+=textureLod(uLeafShadow, lu+vec2(cos(a),sin(a))*.0035*sqrt(float(i)), 1.6).r; } s*=1.-.5*ls/8.;
  vec3 deep=uWall*(uWall*.55+.12); // shadows keep the wall's color instead of going grey
  vec3 col=mix(deep, uWall, s)*fall; float k=dot(N,uL)/uL.z; col*=clamp(k,.45,1.7); col*=1.+edge*.10;
  col+=uWall*lip*max(0.,dot(dn,-normalize(uL.xy)))*.28*s; col*=1.-lip*max(0.,dot(dn,normalize(uL.xy)))*.3;
  vec3 V=normalize(cameraPosition-vP); col+=pow(max(0.,dot(reflect(-uL,N),V)),24.)*.16*length(N.xy)*3.;
  col+=glowAt(vP,vec3(0.,0.,1.))*mix(uWall,vec3(1.),.3)*.9;
  col*=1.+(n2(p*210.)-.5)*.035+(n2(p*47.)-.5)*.02; o=vec4(col,1.); }`;

// read at the middle of what each pixel covers, so the thin rim cannot sparkle
const steady = (s) => s.replace(/(out|in) vec3 vL, ?vP, ?vN;/, 'centroid $1 vec3 vL, vP, vN;');
export const METALVS = steady(VS);
export const METAL = steady(FS) + /* glsl */`uniform vec3 uMetal; uniform float uBand, uPx;
void main(){ vec3 N=normalize(vN), V=normalize(cameraPosition-vP); float s=shade(vP,0);
  vec3 n=N; vec3 R=reflect(-V,n);
  float far=smoothstep(.0012,.0055,uPx), rg=min(.8,length(fwidth(n))*.5)+far*.38; vec3 e=env(R,.20+rg)*.55+env(R,.50+rg)*.45; vec3 f=uMetal+(1.-uMetal)*pow(1.-max(0.,dot(N,V)),5.);
  vec3 col=e*f*mix(.55,1.,s)*.95; col+=uMetal*.05;
  float line=uBand*(smoothstep(.0035,.0015,abs(abs(vL.y)-.80))*step(.44,abs(vL.x))+smoothstep(.0035,.0015,abs(abs(vL.x)-.27))*step(.98,abs(vL.y))); col*=1.-line*.55*(1.-far);
  if(uBand>.5&&vL.z<-.05){ col=uMetal*lit(vec3(.8),N,vP,s)+env(R,.3)*.12; }
  col=min(col,vec3(1.25)); col+=glowAt(vP,N)*.6; o=vec4(col,1.); }`;

const GRAD = /* glsl */`uniform vec3 uC1,uC2,uC3;
vec3 grad(vec2 u){ float w=uT*PI/3.; vec2 p=u*vec2(1.6,1.); p+=.23*sin(p.yx*vec2(2.6,2.1)+vec2(w,1.7-w)); p+=.12*sin(p.yx*vec2(5.1,4.3)+vec2(2.-w,.4+w));
  float a=smoothstep(.15,1.35,p.x*.62+p.y*.75), b=smoothstep(.55,-.05,length(p-vec2(1.28,.12))), c=smoothstep(.75,.0,length(p-vec2(.25,1.02)));
  vec3 g=mix(uC1,uC3,a); g=mix(g,uC2,b*.95); g=mix(g,mix(uC1,uC2,.25),c*.55); g=mix(g,uC2,.5*smoothstep(.06,.0,abs(p.x*.7-p.y+.12))*smoothstep(0.,.7,p.x)); return g; }`;

export const GLASS = FS + GRAD + /* glsl */`uniform sampler2D uPay,uDoneT,uSheetT,uTop; uniform mat4 uInv; uniform float uDone,uFill,uSheet,uSpin,uCheck,uRound,uOut,uPulse,uSheen,uSheenK,uLean,uLeanT; uniform vec3 uCanvas;
const vec2 S=vec2(390.,836.);
float arc(vec2 p, float R, float w, float a0, float a1){ float a=atan(p.x,-p.y); a=mod(a-a0,2.*PI); float len=a1-a0; float d=abs(length(p)-R)-w; if(a>len){ vec2 e0=vec2(sin(a0),-cos(a0))*R, e1=vec2(sin(a1),-cos(a1))*R; d=min(length(p-e0),length(p-e1))-w; } return d; }
float seg(vec2 p, vec2 a, vec2 b){ vec2 q=p-a, d=b-a; return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.)); }
float tick(vec2 p, float k, float s){ vec2 a=vec2(-.42,.03)*s,b=vec2(-.1,.34)*s,c=vec2(.46,-.32)*s; float k1=clamp(k/.35,0.,1.),k2=clamp((k-.35)/.65,0.,1.); float d=seg(p,a,mix(a,b,k1)); if(k2>0.) d=min(d,seg(p,b,mix(b,c,k2))); return d; }
vec3 ui(vec2 q, float px){
  vec3 bg=uCanvas, col=bg; float aa=px*.75;
  if(q.y>336.){ vec2 uv=vec2(q.x/390.,(q.y-336.)/500.); col=uDone<.5?mix(lin(texture(uPay,uv).rgb),bg,uCheck<0.?0.:uDone*2.):uCheck<0.?lin(texture(uDoneT,uv).rgb):mix(bg,lin(texture(uDoneT,uv).rgb),uDone*2.-1.); }
  vec2 c=q-vec2(195.,500.);
  if(uCheck<0.){ // the ring that fills while the phone is held at the reader, and closes when it is approved
    float R=112.+5.*uPulse-3.*uLean, w=5.+3.5*uLean+2.*uPulse; float d=abs(length(c)-R)-w, rr=length(c);
    for(int i=0;i<3;i++){ float k=fract(uLeanT*1.6-float(i)/3.), Rk=R+k*150.; col=mix(col,mix(uAccent,uAccent/max(.05,max(uAccent.r,max(uAccent.g,uAccent.b))),.55),smoothstep(5.+k*9.,0.,abs(rr-Rk))*(1.-k)*(1.-k)*.85*uLean*(1.-uDone)*step(R,rr)); }
    col=mix(col,mix(bg,uAccent,.16),smoothstep(aa,-aa,d));
    float fill=mix(uFill,1.,uDone); if(fill>.002){ d=arc(c,R,w,0.,fill*2.*PI-.0001); if(fill>.999) d=abs(length(c)-R)-w; col=mix(col,uAccent,smoothstep(aa,-aa,d)); vec2 hd=vec2(sin(fill*2.*PI),-cos(fill*2.*PI))*R; float hot=length(c-hd), on=(1.-uDone)*smoothstep(0.,.06,uFill); col=mix(col,mix(uAccent,vec3(1.,.95,.55),.8)*1.7,on*smoothstep(w*1.5+aa,w*.4,hot)); col+=vec3(1.,.86,.42)*.75*on*exp(-hot*hot/1500.)*(.4+.6*smoothstep(aa,-aa,d)); }
    float r=21.*uPulse*step(.001,uDone)+19.*uDone; if(r>.5){ vec2 b=c-vec2(0.,112.); d=length(b)-r; col=mix(col,bg,smoothstep(aa,-aa,d-5.)); col=mix(col,uAccent,smoothstep(aa,-aa,d)); d=tick(b,uDone,19.)-2.1; col=mix(col,vec3(1.),smoothstep(aa,-aa,d)); }
    vec3 vivid=uAccent/max(.05,max(uAccent.r,max(uAccent.g,uAccent.b))); col=mix(col,col*mix(vec3(1.),vivid,.62),uLean*(1.-uDone)*smoothstep(R*.30,R,rr)*smoothstep(aa,-aa,rr-R)); float glow=exp(-pow(abs(length(c)-R)/(20.+10.*uLean+26.*uPulse),2.)); col=mix(col,mix(bg,uAccent,.42),glow*(.55*uLean*(1.-uDone)+.55*uPulse)*step(10.,abs(length(c)-R)-w+10.));
  } else {
    float R=112., d=abs(length(c)-R)-4.5; float keep=1.-uDone; col=mix(col,mix(bg,uAccent,.14),smoothstep(aa,-aa,d)*keep); d=arc(c,R,4.5,uSpin,uSpin+1.5+2.2*uLean); col=mix(col,uAccent,smoothstep(aa,-aa,d)*keep);
    vec2 b=q-vec2(195.,447.); float r=80.*uCheck; if(uDone>0.){ d=length(b)-r*(1.22+.5*uPulse); col=mix(col,mix(bg,uAccent,.13),smoothstep(aa,-aa,d)*uDone); d=length(b)-r; col=mix(col,uAccent,smoothstep(aa,-aa,d)); d=tick(b,uTau/.22,82.)-7.4; col=mix(col,vec3(1.),smoothstep(aa,-aa,d)*uDone); }
  }
  // empty place in the wallet while the card is away
  float slot=rbox(q-vec2(195.,215.),vec2(171.,107.),uRound); if(slot<14.){ vec3 w=mix(bg,uAccent,.10); col=mix(col,w,smoothstep(aa,-aa,slot)*uOut); float sh=smoothstep(26.,0.,-slot-(q.y-108.)*.02)*uOut; col*=1.-.13*sh*smoothstep(aa,-aa,slot); }
  if(q.y<102.) col=lin(texture(uTop,q/vec2(390.,104.)).rgb);
  float ys=836.-586.*uSheet; if(uSheet>.001){ float d=rbox(q-vec2(195.,ys+520.),vec2(195.,520.),32.); col*=1.-.20*exp(-max(0.,d)*.045)*step(0.,d)*min(1.,uSheet*2.); vec2 uv=vec2(q.x/390.,(q.y-ys)/512.); vec3 sc=uv.y<1.&&uv.y>0.?lin(texture(uSheetT,uv).rgb):vec3(1.); col=mix(col,sc,smoothstep(aa,-aa,d)); }
  return col; }
void main(){ vec3 N=normalize(vN), V=normalize(cameraPosition-vP), R=reflect(-V,N);
  vec2 q=vec2((vL.x/.944+.5)*390., (.5-vL.y/2.024)*836.); float px=length(vec2(dFdx(q.x),dFdy(q.x))), aa=px*.75;
  float scr=rbox(q-S*.5,S*.5,58.), hole=length(q-vec2(195.,30.))-9.; float on=smoothstep(aa,-aa,scr)*smoothstep(-aa,aa,hole)*step(.99,normalize(vN).z*0.+1.);
  float s=shade(vP,0); vec3 pic=ui(clamp(q,vec2(0.),S),px)*mix(.60,1.,s); // things above the glass leave a shadow on it
  vec3 col=mix(vec3(.006), pic*.97, on); float lens=smoothstep(aa,-aa,length(q-vec2(195.,30.))-4.2); col+=vec3(.01,.02,.05)*lens;
  float F=fres(dot(N,V),.035); float rg=min(.6,length(fwidth(N))*.6); col+=min(env(R,.02+rg)*F*.9,vec3(1.1))*mix(.6,1.,s);
  float b=R.x/R.z+R.y/R.z*.55-uSheen; float sheen=smoothstep(-.10,-.085,b)*smoothstep(.085,.07,b)+.7*smoothstep(.105,.115,b)*smoothstep(.15,.14,b); col+=vec3(1.,.985,.96)*sheen*(.10+F)*uSheenK*mix(.7,1.,s); col+=glowAt(vP,N)*.10; o=vec4(col,1.); }`;

export const CARD = FS + GRAD + /* glsl */`uniform sampler2D uFront,uBack; uniform mat4 uInv; uniform float uLift,uStamp,uClip,uRound; uniform vec3 uShape;
void main(){ vec3 ph=(uInv*vec4(vP,1.)).xyz; float cl=(ph.y-uClip)/max(1e-5,fwidth(ph.y)); if(uLift<.12&&cl<-.5) discard;
  vec3 N=normalize(vN), V=normalize(cameraPosition-vP); vec2 uv=vec2(vL.x/uShape.x+.5,.5-vL.y/uShape.y); bool back=vL.z<0.; if(back) uv.x=1.-uv.x;
  float face=smoothstep(.55,.95,abs(normalize(vL.z>0.?vec3(0.,0.,1.):vec3(0.,0.,-1.)).z)); vec3 m=back?texture(uBack,uv).rgb:texture(uFront,uv).rgb;
  vec2 e=vec2(1./1024.,1./641.)*1.5; float hx=back?texture(uBack,uv+vec2(e.x,0.)).g-texture(uBack,uv-vec2(e.x,0.)).g:texture(uFront,uv+vec2(e.x,0.)).g-texture(uFront,uv-vec2(e.x,0.)).g, hy=back?texture(uBack,uv+vec2(0.,e.y)).g-texture(uBack,uv-vec2(0.,e.y)).g:texture(uFront,uv+vec2(0.,e.y)).g-texture(uFront,uv-vec2(0.,e.y)).g;
  float fine=smoothstep(2.4,.9,max(length(dFdx(uv*vec2(1024.,641.))),length(dFdy(uv*vec2(1024.,641.))))); hx*=.35+.65*fine; hy*=.35+.65*fine; float hid=smoothstep(.12,.55,abs(dot(N,V))); hx*=hid; hy*=hid;
  vec3 c=grad(back?vec2(1.-uv.x,uv.y):uv); c=mix(c,c*c*.55+c*.5,back?.55:0.); c*=1.-m.g*.10; vec3 ink=vec3(1.,.985,.95); float st=m.b*uStamp; vec3 flat_=mix(c,ink,clamp(m.r*.96+(back?0.:st),0.,1.));
  vec3 n=normalize(N+vec3(hx,-hy,0.)*.22), R=reflect(-V,n); float s=shade(vP,1);
  vec3 l=max(lit(flat_,N,vP,s)*1.02,flat_*.74); float F=fres(dot(N,V),.05); l+=env(R,.05)*F*1.0+env(R,.22)*mix(vec3(.05),c*.42+.05,m.g)*.55;
  float film=dot(R,normalize(vec3(.3,.8,.5))); l+=m.g*(.5+.5*cos(6.28*(film*2.2+vec3(0.,.33,.67))))*.10*F*14.*hid;
  float lift=smoothstep(0.,.16,uLift); vec3 onglass=flat_+env(reflect(-V,N),.02)*fres(dot(N,V),.035)*.9; o=vec4(mix(onglass*mix(.6,1.,s),l,lift)+glowAt(vP,N)*.12,1.);
  if(uLift<.12) o.rgb=mix(vec3(1.04)*mix(.6,1.,s),o.rgb,clamp(cl+.5,0.,1.)); if(uLift>.02&&abs(vL.z)<uShape.z*.72) o.rgb=mix(uC2,vec3(1.),.4)*(.30+min(env(reflect(-V,N),.6)*.42,vec3(.62))); }`;

export const PAPERVS = HEAD + /* glsl */`in vec3 position, normal; in vec2 uv; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; out vec3 vL, vP, vN; out vec2 vU;
void main(){ vL=position; vU=uv; vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*p; }`;
export const RECEIPT = HEAD + 'in vec3 vL, vP, vN; in vec2 vU; out vec4 o;\n' + STUDIO + /* glsl */`uniform sampler2D uPaper; uniform float uTorn, uCreaseV, uCreaseK, uFade; uniform vec3 uTint;
void main(){ float z=abs(fract(vU.x*24.)-.5)*2.; float px=fwidth(vU.y); if(vU.y<.010*z) discard; if(uTorn>0.&&vU.y>1.-.012*z) discard; if(uFade<.999&&h21(floor(gl_FragCoord.xy))>uFade) discard;
  vec3 N=normalize(vN), V=normalize(cameraPosition-vP); bool back=dot(N,V)<0.; if(back) N=-N; float s=shade(vP,2);
  vec3 a=back?vec3(.90,.89,.85):lin(texture(uPaper,vU).rgb); a=mix(a,uTint,(1.-uFade)*.0);
  float k=max(0.,dot(N,uL)), t=max(0.,dot(-N,uL)); vec3 col=a*(vec3(1.,.98,.95)*(k*.92*s+t*.42)+mix(uWall,vec3(1.),.7)*.44);
  col*=1.-.16*uCreaseK*exp(-pow((vU.y-uCreaseV)/.012,2.)); col*=1.-(n2(vU*vec2(420.,700.))-.5)*.035; float R=pow(max(0.,dot(reflect(-uL,N),V)),18.); col+=R*.10; col+=glowAt(vP,N)*.2; o=vec4(col,1.); }`;

// ferns and petals: every leaf is one copy of a small folded blade, placed by a closed formula so any moment can be drawn
export const LEAFVS = HEAD + /* glsl */`in vec3 position; in vec4 aA, aB; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform float uGrow,uT,uTau,uSpread,uGather,uPetals,uTravel; uniform vec3 uBase,uHome,uL; uniform float uKeep; out vec3 vP,vN; out vec4 vC; out vec2 vX;
vec3 rot(vec3 v, vec3 k, float a){ return v*cos(a)+cross(k,v)*sin(a)+k*dot(k,v)*(1.-cos(a)); }
void main(){ float u=position.x, v=position.y, w; vec3 p, n; vC=vec4(aB.w,v,abs(u),aA.w); vX=vec2(u,aA.y);
  if(aA.w<1.5){ // a leaflet (0) or a piece of stem (1) on frond aA.x, at aA.y along it, on side aA.z
    float a=aA.x, s=aA.y, side=aA.z, L=aB.x*uTravel*(1.-smoothstep(.45,.92,uGather))*(1.-uKeep*.62*exp(-pow((atan(sin(a-3.95),cos(a-3.95)))/.62,2.))), g=clamp((uGrow*1.45-aB.y*.45),0.,1.); g=g*g*(3.-2.*g);
    float curl=(1.-g)*9.5, sw=sin(uT*PI_/3.*2.+a*3.)*.05;
    vec3 Z=vec3(0.,0.,1.), O=vec3(cos(a),sin(a),0.), pos=uBase+O*.25-Z*.0, T=Z; float len=L*(.22+.78*g)*smoothstep(0.,.12,g), ds=s*len/12.;
    for(int i=0;i<12;i++){ float x=(float(i)+.5)/12.*s; float th=1.22+aB.z*.5+x*1.35+sw*x+curl*x*x; float aa=a+x*(.55+.35*sin(a*5.3))*1.1; O=vec3(cos(aa),sin(aa),0.); T=Z*cos(th)+O*sin(th); pos+=T*ds; }
    vec3 S=normalize(cross(O,Z)), N=normalize(cross(T,S));
    if(aA.w<.5){ float open=smoothstep(s*.75,s*.75+.25,g); float sz=L*.20*pow(sin(PI_*min(1.,.13+s*.87)),.8)*(1.-.4*s)*open; float wd=L*.0175*(1.-.45*s)*open;
      vec3 D=normalize(S*side+T*(.42+s*.5)-N*.16), W=normalize(cross(N,D)); float prof=pow(sin(PI_*pow(clamp(v,0.,1.),.62)),.8);
      p=pos+D*v*sz+W*u*prof*wd-N*(v*v*sz*.22)+N*abs(u)*prof*wd*.45; n=normalize(N-W*sign(u)*.42*step(.01,abs(u))+D*v*.4); }
    else { p=pos+S*u*L*.0085*(1.25-s)*smoothstep(0.,.05,g)+T*(v-.5)*len*.09; n=normalize(N+S*u*.8); }
  } else if(aA.w>2.5){ // a petal of the flower: closed over the amount, then laid open round it
    float a=aA.x+uTau*.05, lay=aA.y, g=clamp(uGrow*1.7-(1.-lay)*.35-aB.y*.22,0.,1.); g=1.-pow(1.-g,2.2); g+=sin(g*PI_)*.10*uSpread; vec3 Z=vec3(0.,0.,1.), O=vec3(cos(a),sin(a),0.), S=vec3(-O.y,O.x,0.);
    float L=aB.x*uTravel*smoothstep(0.,.35,g)*(1.-smoothstep(.30,.86,uGather)), th0=mix(-.75,mix(.50,1.12,lay),g)+sin(uT*PI_/3.*2.+a*2.)*.025, bend=mix(-.9,mix(.75,.55,lay),g); vec3 q=uBase+O*mix(.11,.222+.03*lay,g)-Z*.012*lay, T=Z; float ds=v*L/8.;
    for(int i=0;i<8;i++){ float th=th0+bend*(float(i)+.5)/8.*v*(1.+.6*v); T=Z*cos(th)+O*sin(th); q+=T*ds; }
    float prof=pow(sin(PI_*pow(clamp(v*.985+.012,0.,1.),1.38)),.74)+.09*(1.-v); float wd=L*(.33+.05*aB.z)*prof; vec3 N=normalize(cross(S,T)); N=N; N*=sign(dot(N,vec3(0.,0.,1.))*sin(th0)+dot(N,-O)*cos(th0)+1e-4);
    float cup=u*u*(.42-.30*v)+(.07*sin(u*5.+a*9.)+.085*sin(v*13.+a*17.+u*2.)*abs(u))*v; p=q+S*u*wd+N*cup*wd; n=normalize(N-S*u*(.85-.3*v)-T*.12*sin(u*6.+a*4.)*v);
  } else { // a petal: thrown out, slowed by the air, tumbling, then called home to the balance
    float t=max(0.,uTau-aB.y*.22), e=1.-exp(-t*2.3); vec3 dir=normalize(vec3(cos(aA.x),sin(aA.x),.42+aA.y*.9)); vec3 c=uBase+dir*(.24+aB.x*1.25*e*uTravel*(.35+aA.z*.75)); c.y-=.085*t*t; c+=vec3(sin(t*2.1+aA.x*5.),cos(t*1.7+aA.y*9.),sin(t*1.3+aA.z*7.))*.05*min(1.,t);
    float hm=clamp(uGather*1.5-aA.z*.5,0.,1.); hm=hm*hm*(3.-2.*hm); c=mix(c,uHome+vec3((aA.y-.5)*.5,(aA.z-.5)*.05,.02),hm); c.xy+=vec2(-(c.y-uHome.y),c.x-uHome.x)*sin(hm*PI_)*.7;
    float size=(.03+.045*aB.z*aB.z)*smoothstep(0.,.12,t)*(1.-smoothstep(.75,1.,hm))*uPetals; vec4 at=projectionMatrix*viewMatrix*modelMatrix*vec4(c,1.); at.xy/=at.w; size*=1.-uKeep*smoothstep(-.14,-.21,at.x)*smoothstep(-.10,-.19,at.y); vec3 k=normalize(vec3(aA.y-.5,aA.z-.5,.3)); float sp=t*(1.6+aB.z*3.)+aA.x*3.;
    vec3 D=rot(vec3(0.,1.,0.),k,sp), W=rot(vec3(1.,0.,0.),k,sp), N=cross(W,D); float prof=pow(sin(PI_*pow(clamp(v*.93+.05,0.,1.),.8)),.6);
    p=c+D*(v-.5)*size*1.35+W*u*prof*size*.52+N*(u*u*.22+(v-.5)*(v-.5)*.5)*size; n=normalize(N-W*u*.6-D*(v-.5)*.8); }
  p.z=mix(p.z,max(p.z,.064+.004*aB.w),smoothstep(.57,.50,abs(p.x)));
  vec4 wp=modelMatrix*vec4(p,1.); vP=wp.xyz; vN=mat3(modelMatrix)*n;
#ifdef SHADOW
  vec3 q=wp.xyz-uL*((wp.z+1.15)/uL.z); gl_Position=vec4((q.x)/2.6,(q.y+.35)/2.6,0.,1.);
#else
  gl_Position=projectionMatrix*viewMatrix*wp;
#endif
}`.replaceAll('PI_', '3.14159265');
export const LEAF = HEAD + 'in vec3 vP, vN; in vec4 vC; in vec2 vX; out vec4 o;\n' + STUDIO + /* glsl */`uniform vec3 uLeafA,uLeafB,uPet1,uPet2;
void main(){ vec3 N=normalize(vN), V=normalize(cameraPosition-vP); if(dot(N,V)<0.) N=-N; bool pet=vC.w>1.5, big=vC.w>2.5; float s=shade(vP,-1);
  vec3 a=pet?mix(uPet1,uPet2,smoothstep(.3,.7,vC.x)):mix(uLeafA,uLeafB,clamp(vC.x*.7+vC.y*.45,0.,1.)); a*=pet?mix(.82,1.06,vC.y):mix(.72,1.,smoothstep(0.,.16,vC.z)); if(vC.w>.5&&!pet) a=mix(uLeafB,vec3(1.),.12);
  float lift=1.;
  if(big){ float lay=vX.y, y=vC.y+(vC.x-.5)*.08; vec3 heart=mix(uPet2,uPet2*vec3(1.,.55,.40),.35+.65*lay); a=mix(heart,mix(uPet1,mix(uPet1,uPet2,.30),lay),smoothstep(.02,mix(.50,.80,lay),y)); a=mix(a,mix(uPet1,uPet2*vec3(1.,.62,.62),.62),max(smoothstep(.90,1.,vC.z)*.75*smoothstep(.1,.4,y),smoothstep(.88,1.02,y)*.6));
    float vein=sin((vX.x*(2.2-y)+vC.x*3.)*23.)*.5+.5; a*=1.-.13*vein*smoothstep(1.02,.35,y); a*=mix(vec3(.90,.80,.76),vec3(1.05),smoothstep(0.,.75,vC.z)); a*=1.-.16*exp(-pow(vX.x/.05,2.))*smoothstep(.95,.3,y); lift=mix(.30,1.,smoothstep(.0,mix(.42,.80,lay),y)); a*=mix(vec3(1.,.66,.56),vec3(1.),lift); }
  float back=max(0.,dot(-N,uL)); vec3 col=lit(a,N,vP,s*mix(.55,1.,lift))+a*a*back*(big?.9:.55)+a*vec3(1.,1.,.6)*pow(back,2.)*.25; if(pet) col+=a*(big?.06:.26); vec3 R=reflect(-V,N); col+=env(R,.30)*fres(dot(N,V),.045)*(pet?.5:.9); col+=a*glowAt(vP,N)*1.5; o=vec4(col,1.); }`;
export const SHADOWFS = HEAD + 'in vec3 vP, vN; in vec4 vC; out vec4 o; void main(){ o=vec4(1.); }';

export const HALOVS = HEAD + /* glsl */`in vec3 position; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; out vec2 v; void main(){ v=position.xy; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }`;
export const HALO = HEAD + /* glsl */`in vec2 v; out vec4 o; uniform vec3 uGlowCol; uniform float uBloom,uTau; void main(){ float r=length(v), a=atan(v.y,v.x); float ray=.6+.4*sin(a*13.+uTau*1.2)*sin(a*7.-uTau*.8); float g=exp(-r*r*7.)*.55+exp(-pow((r-.26-.3*(1.-exp(-uTau*2.5)))/.05,2.))*.5*exp(-uTau*2.2)+ray*exp(-r*3.4)*.28; o=vec4(uGlowCol*g*uBloom*smoothstep(1.,.6,r),1.); }`;
// a leaf close to the lens, far out of focus
export const NEAR = HEAD + /* glsl */`in vec2 v; out vec4 o; uniform sampler2D uGobo; uniform vec3 uNear; uniform float uLod; void main(){ vec2 u=v*vec2(.5,-.5)+.5; float a=0.; for(int i=0;i<12;i++){ float k=float(i)*2.399, r=.028*sqrt(float(i)/12.); vec2 p=u+vec2(cos(k),sin(k))*r; a+=textureLod(uGobo,p,uLod).r*step(0.,p.x)*step(p.x,1.)*step(0.,p.y)*step(p.y,1.); } a/=12.; float e=smoothstep(1.,.8,max(abs(v.x),abs(v.y))); o=vec4(uNear*(.8+.5*v.y),min(1.,a*1.25)*e*.94); }`;

// The last pass: light that spills from the bright spots, then a tone curve that leaves color alone (Khronos neutral)
export const FINAL = /* glsl */`uniform sampler2D src, glow; uniform vec2 res; uniform float bloom, seed; uniform vec3 fade; uniform float fadeAt;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 neutral(vec3 c){ float x=min(c.r,min(c.g,c.b)), f=x<.08?x-6.25*x*x:.04; c-=f; float p=max(c.r,max(c.g,c.b)); if(p<.76) return c; float d=.24, q=1.-d*d/(p+d-.76); c*=q/p; return mix(c,vec3(q),1.-1./(.15*(p-q)+1.)); }
void main(){ vec3 c=texture(src,v).rgb+texture(glow,v).rgb*bloom; vec2 d=(v-.5)*vec2(min(1.,res.x/res.y),1.); c*=1.-dot(d,d)*.42;
  if(fadeAt>0.) c=mix(c,fade,smoothstep(fadeAt,fadeAt*.60,v.y)*.985);
  c=neutral(c); c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c)); c+=(hash(gl_FragCoord.xy+seed*91.)-.5)*.014; o=vec4(clamp(c,0.,1.),1.); }`;
