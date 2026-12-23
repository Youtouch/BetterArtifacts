// Emberwing: a warrior drives a blade into the floor of a ruined temple and a colossal bird is born from the ash.
// Four options share every mesh; `frame` sets everything from the tokens and the time, nothing is kept between frames.
import * as THREE from 'three';
import { Pipeline } from '../lib/pipeline.js';
import { clamp, lerp, smooth, wobble, rng } from '../lib/util.js';
import { COMMON, BIRD } from './glsl.js';
import { bake, bird, SIZE } from './pose.js';
import { noiseTexture, headTexture, plumage, featherMesh, ruins, warrior, cracks } from './models.js';
import { OPTIONS, LOOP } from './options.js';
export { THREE, Pipeline, OPTIONS, LOOP };

const BLAST = 5.4, BLASTP = [0, 1.6, -9], OUT = 'out vec4 o;\n';

const SKY_FS = /* glsl */`in vec3 rd; ${OUT} void main(){ vec3 d=normalize(rd); d.y*=uFlip; o=vec4(air(d),1.); }`;

const STONE_VS = /* glsl */`in vec3 kuv; out vec3 vK,vP,vN; void main(){ vK=kuv; vP=position; vN=normal; vec3 p=position; p.y*=uFlip; gl_Position=uVP*vec4(p,1.); }`;
const LIT = /* glsl */`
vec3 lamp(vec3 p,vec3 n,vec3 pos,vec3 col,float r,float wrap){ vec3 l=pos-p; float d=length(l); l/=d; return col*max(0.,(dot(n,l)+wrap)/(1.+wrap))*r*r/(r*r+d*d); }`;
const STONE_FS = /* glsl */`in vec3 vK,vP,vN; ${OUT}${LIT}
void main(){ vec3 n=normalize(vN),V=normalize(uEye-vP); vec3 an=abs(n); vec2 q=an.y>.7?vP.xz:(an.x>an.z?vP.zy:vP.xy);
  vec4 a=N(q*.09),b=N(q*.41+.3); float worn=a.r*.6+b.g*.4; n=normalize(n+vec3(b.r-.5,b.g-.5,b.a-.5)*.9);
  float groove=1.; if(vK.x>1.5){ float f=vK.y*20.*6.28318; float w=smoothstep(.2,.5,worn+.15); vec3 T=normalize(cross(vec3(0,1,0),vN)); n=normalize(n+T*sin(f)*.75*w); groove=mix(1.,.45+.55*cos(f)*.5+.28,w); float j=abs(fract(vP.y/2.7+.02)-.5); groove*=smoothstep(.0,.022,.5-j)*.75+.25; }
  vec3 alb=mix(vec3(.10,.105,.12),vec3(.25,.24,.235),worn)*groove; alb*=mix(1.,.5,smoothstep(.55,.75,N(vec2(q.x*.3,q.y*.03)).g)); // rain streaks
  vec3 L=lamp(vP,n,uBird,uLight,15.,.15)*2.4+lamp(vP,n,HIT+vec3(0,.6,0),uBlade,3.2,.1)+lamp(vP,n,uBlastP,uBlastC,9.,.2);
  vec3 c=alb*(L+uSky*(.35+.4*n.y+uStorm*1.6*max(0.,n.z*-.4+n.y*.3-n.x*.5+.2)));
  vec3 R=reflect(-V,n); vec3 l=normalize(uBird-vP); float d=length(uBird-vP); c+=uLight*pow(max(dot(R,l),0.),18.)*.55*225./(225.+d*d);
  float rim=pow(1.-max(dot(n,V),0.),3.); c+=uLight*rim*max(0.,dot(n,l)+.35)*.5*400./(400.+d*d);
  c*=.35+.65*smoothstep(0.,1.4,vP.y);
  o=vec4(fog(c,vP,.0125),1.); }`;

const WAR_VS = /* glsl */`in vec3 kuv; out vec3 vK,vP,vN;
vec3 cloth(float a,float b){ float g=uGust,f=uT*5.2; float wv=sin(b*6.-f+a*1.5)*.10+sin(b*11.-f*1.7+a*4.)*.035; float fold=cos(a*9.+b*2.)*.045*b;
  return vec3(.1+a*(.27+.42*b)-b*b*(.42+.95*g)+wv*b*.6, 1.57-b*(1.56-.35*g)+b*b*(.08+.5*g)+wv*b*(.5+g*.6)-.10*b*(1.-a*a), .07+.13*(1.-a*a)+b*(.42+.2*g)+fold+wv*b*.6); }
void main(){ vK=kuv; vec3 p=position,n=normal; if(abs(kuv.x-3.)<.1){ float a=position.x,b=position.y*(1.-N(vec2(kuv.y*1.3,.2)).g*.18-textureLod(uN,vec2(kuv.y*4.7,.6),0.).a*.17-.16*exp(-pow((a-.18)*7.,2.))); p=cloth(a,b); n=normalize(cross(cloth(a+.03,b)-p,cloth(a,b+.03)-p)); }
  vP=p; vN=n; p.y*=uFlip; gl_Position=uVP*vec4(p,1.); }`;
const WAR_FS = /* glsl */`in vec3 vK,vP,vN; ${OUT}${LIT}
void main(){ vec3 n=normalize(vN),V=normalize(uEye-vP); if(dot(n,V)<0.) n=-n; vec3 l=normalize(uBird-vP); float d2=dot(uBird-vP,uBird-vP); vec3 E=uLight*700./(500.+d2);
  float cloak=step(2.5,vK.x)*step(vK.x,3.5), blade=step(3.5,vK.x)*step(vK.x,4.5), metal=step(4.5,vK.x);
  float rim=pow(1.-abs(dot(n,V)),2.6);
  vec3 c=vec3(.012,.013,.017)+uSky*.05*(.6+n.y); c+=E*rim*(1.5+metal*1.6)*smoothstep(-.75,.35,dot(n,l)+n.y*.4); c+=E*.05*max(0.,dot(n,l)+.25);
  c+=E*cloak*.028*(.3+vK.z)*(.6+.8*N(vK.yz*vec2(2.,.4)).r); // light through the cloth
  vec3 bl=HIT+vec3(0.,.25,0.)-vP; float bd=dot(bl,bl); c+=uBlade*.22*max(0.,dot(n,normalize(bl))+.2)/(.35+bd)*(.25+metal);
  vec3 r2=uBlastP-vP; c+=uBlastC*rim*.6*81./(81.+dot(r2,r2));
  if(blade>.5){ float run=N(vec2(vK.y*.3,vP.y*.8-uT*.5)).r; c+=(uCore*.45+uMid*1.1)*(.06+dot(uBlade,vec3(.05)))*pow(1.-smoothstep(-.1,1.15,vP.y),1.6)*(.5+run)*1.6; c+=E*.10; }
  o=vec4(c,1.); }`;

const FLOOR_VS = /* glsl */`out vec3 vP; void main(){ vP=position; gl_Position=uVP*vec4(position,1.); }`;
const FLOOR_FS = /* glsl */`in vec3 vP; uniform sampler2D uRefl; uniform float uShine,uRune; uniform vec4 uWave[4]; ${OUT}${LIT}
void main(){ vec3 V=uEye-vP; float dist=length(V); V/=dist; vec2 p=vP.xz-vec2(0.,-20.); float r=length(p),an=atan(p.x,-p.y);
  float px=fwidth(r)+.004, row=r/2.15, ri=floor(row); float cnt=floor(6.+ri*5.), aa=an/6.28318*cnt+.5*mod(ri,2.); float jr=min(fract(row),1.-fract(row))*2.15, ja=min(fract(aa),1.-fract(aa))*6.28318*r/cnt; float joint=smoothstep(.02,.055+px*1.2,min(jr,ja)); float id=h2(vec2(ri,floor(aa)));
  vec4 a=N(vP.xz*.045),b=N(vP.xz*.23),c4=N(vP.xz*.9);
  float wet=smoothstep(.40,.60,a.r*.75+b.g*.35-(1.-joint)*-.1+.02); 
  vec2 bump=((b.xy-.5)*.5+(c4.xy-.5)*.35)*(1.-wet)+(vec2(id,fract(id*7.3))-.5)*.10*(1.-wet);
  vec2 rip=(N(vP.xz*.16+vec2(uT*.02,uT*.013)).rg-.5)+(N(vP.xz*.5-vec2(uT*.03,0.)).gr-.5)*.6; bump+=rip*wet*.055;
  vec3 glow=vec3(0.); for(int i=0;i<4;i++){ vec4 w=uWave[i]; if(w.w<=0.) continue; vec2 q=vP.xz-w.xy; float l=length(q)+1e-3, k=(l-w.z); float s=exp(-k*k*(k>0.?5.:.55))*w.w; bump+=q/l*s*.5*cos(k*3.); float br=N(vec2(atan(q.x,q.y)*.8,l*.05-uT*.2)).r; glow+=(uMid*.55+uCore*.35)*exp(-k*k*(k>0.?22.:1.6))*w.w*(.35+br); }
  vec3 n=normalize(vec3(bump.x,1.,bump.y));
  float rough=mix(.75,.10,wet); vec2 uv=gl_FragCoord.xy/uRes, off=vec2(bump.x*1.1,bump.y*.8)*.22*min(1.,9./dist+.25); float lod=rough*4.6; float sp=.012+rough*.055;
  vec3 R=vec3(0.); float W=0.; for(int i=-2;i<=3;i++){ float k=float(i),w=exp(-k*k*.22); vec2 q=uv+off+vec2(0.,k*sp*(.5+.5*uv.y)); q=clamp(q,.002,.998); R+=min(textureLod(uRefl,q,lod+abs(k)*.4).rgb,vec3(14.))*w; W+=w; } R/=W;
  float F=mix(.10,1.,pow(1.-max(dot(n,V),0.),3.2)); R*=F*uShine*mix(.55,1.15,wet)*mix(.35,1.,joint);
  vec3 alb=mix(vec3(.028,.030,.036),vec3(.062,.06,.062),b.r*.6+c4.a*.4)*(.7+.6*id)*mix(1.,.5,wet); alb*=mix(.25,1.,joint);
  vec3 L=lamp(vP,n,uBird,uLight,14.,.1)*3.2+lamp(vP,n,HIT+vec3(0,.7,0),uBlade,1.6,.1)*1.3+lamp(vP,n,uBlastP,uBlastC,8.,.1)*1.6+uSky*(.35+uStorm);
  vec3 c=alb*L+R+glow;
  float ring=0.; for(int i=0;i<3;i++){ float q=abs(r-(i==0?6.6:i==1?7.35:13.1)); ring+=exp(-q*q*900.)*(i==2?.6:1.)+exp(-q*2.6)*.05; } // the circle that wakes under the bird
  float seg=fract(an/6.28318*36.); ring+=smoothstep(.03,.0,abs(r-6.98)-.2)*step(.5,seg)*step(h1(floor(an/6.28318*36.)),.66)*.6; float seg2=fract(an/6.28318*12.); ring+=exp(-pow((seg2-.5)*r*.52,2.)*160.)*smoothstep(7.4,7.6,r)*smoothstep(13.1,12.,r)*.4;
  c+=(uMid*.9+uCore*.4)*ring*uRune*(.4+.9*b.r)*smoothstep(uRune*30.,uRune*30.-6.,r);
  vec2 sh=vP.xz-vec2(.08,-.05); c*=1.-.72*exp(-dot(sh*vec2(1.6,1.),sh*vec2(1.6,1.))*2.4); sh=vP.xz-vec2(.1,1.1); c*=1.-.45*exp(-dot(sh*vec2(1.5,.55),sh*vec2(1.5,.55))*1.6); // the warrior's shadow
  o=vec4(fog(c,vP,.011),1.); }`;

const CRACK_VS = /* glsl */`in vec3 a; out vec3 vA; out vec3 vP; void main(){ vA=a; vP=position; gl_Position=uVP*vec4(position,1.); }`;
const CRACK_FS = /* glsl */`in vec3 vA,vP; uniform vec3 uCrack; ${OUT} void main(){ float s=abs(vA.x),d=uCrack.x-vA.y; if(d<0.) discard; float R=vA.z*7.+.1; float n=N(vP.xz*.35+vec2(0.,uT*.05)).r;
  float wd=max(vA.z,fwidth(vA.x)*1.3); float line=min(1.,vA.z/wd*1.6)*smoothstep(wd,wd*.3,s*(1.+.6*(N(vP.xz*1.7).g-.5))); float halo=pow(max(0.,1.-s/R),2.6); float head=exp(-d*.45)*uCrack.z; float k=uCrack.y*(.35+1.1*n)+head*1.3;
  vec3 c=ramp(.35+.75*min(1.5,k))*line*(.4+k)+ (uEdge*.3+uMid*.25)*halo*(k*.42); o=vec4(c,line*.0); }`;

const FEATHER_VS = /* glsl */`in vec4 A,B; in float rank; uniform float uAura; out vec2 vS; flat out vec4 vI; out vec4 vH; out vec3 vP;
void main(){ float u=position.x,s=position.y; vec4 b=B; vec3 p,d,n; float hold=mix(1.75,1.,uFrac);
  if(uAura>.5){ b.x*=1.22; b.y*=2.1; } feather(A,b,u,uT,p,d,n);
  float wing=step(A.x,.5); vec3 sd=normalize(cross(d,n)); float W=b.y*uScale*(uStyle>.5&&uStyle<1.5?(A.x<.5?(A.w<.5?.66:.86):A.x>2.5&&A.x<4.5?1.25:1.):uStyle>1.5&&A.x>2.5&&A.x<3.5?1.2:1.)*(A.x>4.5?1.:hold)*(wing>.5?mix(.55,1.,pose(uT,1).w):1.)/(A.x>6.5?uScale*hold:1.);
  p+=sd*s*W+n*(-.10*s*s*W); if(uAura>.5){ p.y+=u*u*(1.6+2.6*b.w)*uScale; p.z-=.5; p.x+=sin(uFlow*3.+b.w*9.+u*4.)*.35*u; }
  vec4 P3=pose(uT-u*.03,3); vec4 P0=pose(uT,0); vS=vec2(u,s); vI=vec4(A.x,b.w,b.x,A.w);
  float reach=A.x<.5?A.z*.27+u*.25:A.x>2.5&&A.x<3.5?.35+u*.6:0.;
  float heat=A.x<.5?mix(1.,.42,smoothstep(0.,3.,A.z))*(1.-.42*u)+A.w*.05:A.x<1.5?.62+.25*A.z-.25*abs(A.w):A.x<2.5?.72+.2*A.z-.2*abs(A.w):A.x<3.5?.85-.55*u:.9-.4*u;
  vH=vec4(heat,P3.y*(1.35+.5)-reach,P3.z,A.x<.5&&A.w<3.5?mix(.22,1.,smoothstep(.05,.62,u)):mix(.4,1.,smoothstep(0.,.45,u)));
  if(A.x>6.5){ vH=vec4(.95-.55*u,1.85*smoothstep(5.5,5.62,uT)*smoothstep(6.39,6.0+.2*b.w,uT),.9,mix(.5,1.,u)); } vP=p; p.y*=uFlip; gl_Position=uVP*vec4(p,1.); if(rank>uFrac) gl_Position=vec4(2.,2.,2.,0.); }`;
const FEATHER_FS = /* glsl */`in vec2 vS; flat in vec4 vI; in vec4 vH; in vec3 vP; uniform float uAura; ${OUT}
float stars(vec2 q,float d){ vec2 i=floor(q*d),f=fract(q*d)-.5; float h=h2(i); return step(.86,h)*exp(-dot(f-(vec2(h2(i+7.),h2(i+3.))-.5)*.6,f-(vec2(h2(i+7.),h2(i+3.))-.5)*.6)*70.)*(h-.8)*7.; }
void main(){ float u=vS.x,s=vS.y,as=abs(s),k=vI.x,L=vI.z,sd=vI.y; bool ice=uStyle>.5&&uStyle<1.5, dark=uStyle>1.5;
  float pr; float eye=0.; if(k<.5) pr=vI.w<.5?mix(.34,1.,smoothstep(0.,.32,u))*pow(max(0.,1.-pow(u,2.6)),.62):mix(.6,1.,smoothstep(0.,.3,u))*sqrt(max(0.,1.-pow(u,4.)));
  else if(k<2.5) pr=sqrt(max(0.,1.-pow(u,3.))); else if(k<3.5){ float b=(u-.87)/.085; eye=uStyle<.5?exp(-b*b):0.; pr=(.30+.16*smoothstep(0.,.7,u)+.05*sin(u*L*2.6))*(1.-smoothstep(.93,1.,u))+eye*.66; if(ice) pr=(.34+.34*smoothstep(0.,.45,u))*(.72+.28*sin(u*9.-uFlow*1.1+sd*20.))*pow(1.-u,.55); if(dark) pr=(.62-.2*u)*pow(1.-u,.6)*(.8+.35*sin(u*17.-uFlow*2.+sd*9.)); if(L<8.) pr=mix(.3,.8,u)*pow(max(0.,1.-pow(u,3.)),.6); }
  else if(k>6.5) pr=mix(.12,1.,smoothstep(.08,.35,u))*pow(max(0.,1.-pow(u,3.)),.6); else if(k<4.5) pr=ice?min(.5+1.6*u,(1.-u)*1.5):dark?.85*pow(1.-u,.8):mix(.62,.34,u)*(1.-smoothstep(.9,1.,u))+.95*exp(-pow((u-.84)/.10,2.)); else if(k<5.5) pr=1.; else pr=sqrt(max(0.,1.-pow(u*2.-1.,2.)));
  if(ice&&k<2.5) pr=k<.5&&vI.w<.5?min(mix(.42,1.,smoothstep(0.,.62,u)),(1.-u)*2.7):min(mix(.55,1.,smoothstep(0.,.4,u)),(1.-u)*2.1); // cut like glass
  if(dark&&k<2.5) pr*=1.-.75*u*smoothstep(.52,.74,N(vec2(sd*5.7+s*.06,u*L*.085+sd)).r); // torn
  vec4 n=N(vec2(s*.17+sd*7.3,u*L*.10-uFlow*(.32+.2*sd)+sd*3.1)); float m=N(vec2(s*.5+sd*3.,u*L*.34-uFlow*.9)).r;
  if(uAura>.5){ if(k>4.5) discard; float a=smoothstep(.50,.95,n.r*.75+m*.4+(1.-as)*.22-u*.34)*(1.-as)*smoothstep(0.,.25,u)*(1.-u); a*=sat(vH.y*2.); vec3 c=ramp(.26+a*.85)*a*vH.z*(dark?.8:ice?.2:1.25); o=vec4(c,0.); return; }
  float er=uBurn*(ice?.25:1.)*(k>2.5?(.06+.30*u*u):(.10+.95*u*u)*(k<.5?mix(1.35,.8,sat(vH.x*1.6)):1.)); float e=pr-as-er*(1.-n.r)*1.25-er*.4*(1.-m); float w=fwidth(e)+.02;
  float a=smoothstep(0.,w,e); float f=vH.y-n.r*.55; a*=smoothstep(0.,.08,f); if(a<.004) discard;
  float rim=exp(-max(e,0.)*(ice?10.:6.5)),shaft=k>4.5&&k<6.5?0.:exp(-as*(18.+L*1.6))*(1.-u*.55),barb=.5+.5*sin((as*3.1-u*L*1.25)*(k<.5&&vI.w<1.5?13.:9.)),birth=exp(-max(f,0.)*11.)*step(vH.y,1.75);
  vec3 c; float base=vH.w,ER=0.,EC=0.,EI=0.; if(k>2.5&&k<3.5&&L>8.&&uStyle<.5){ vec2 z=vec2((u-.875)*L*.60*uTail,s*.62); float q=length(z)*(1.+.18*(n.r-.5)); EI=smoothstep(.60,.42,q); ER=exp(-pow((q-.43)/.05,2.)); q=length(vec2(z.x*.75-.05,z.y)); EC=smoothstep(.22,.04,q); }
  if(dark){ vec2 q=gl_FragCoord.xy/uRes.y*vec2(1.,uFlip); vec3 neb=mix(uEdge,uMid,n.g)*pow(N(q*.9+vec2(.2,uT*.006)).r,3.)*.13; c=neb+(stars(q,110.)*.7+stars(q+3.3,64.))*vec3(.85,.8,1.)*.7; c*=base; rim=exp(-max(e,0.)/max(pr,.25)*7.5); float x=rim*(.35+1.25*n.r)*(.50+.55*vH.x+.35*u); c+=ramp(x*1.1)*smoothstep(.16,.6,x)*2.1+uEdge*(shaft*.10*(1.-u)); if(k>4.5&&k<6.5) c=neb*.5; c+=ramp(.80)*ER*.8+ramp(1.)*EC*.8; }
  else if(ice){ float fx=u*L*.24+as*.7*(s>0.?1.:-1.)+sd, fa=fract(fx), fc=mix(.45,h1(floor(fx)+floor(sd*90.)),.45); float side=s>0.?1.:.34; float g=side*(.55+.45*fc)*mix(.8,1.1,fa); float tw=pow(sat(sin(uFlow*1.6+fc*40.+u*5.)),60.);
    g*=.55+.9*N(vP.xy*.07+vec2(0.,-uFlow*.04)).g; rim=exp(-max(e,0.)*(k<.5&&vI.w<.5?7.:9.)); c=mix(uEdge*.10,uMid*.52,g*g*(.25+1.1*vH.x))*mix(.35,1.,base)+uCore*(rim*(k<.5?1.15:.55)*(.55+.5*fc)+shaft*(k<.5?.5:.25)+tw*fc*.5)*(.25+.8*vH.x)*mix(.45,1.,base); if(k>4.5&&k<6.5) c=uMid*.16+uEdge*.10; c=mix(c,uEdge*.10,EI*.8)+uCore*(ER*.75+EC*1.1); }
  else { float x=(.06+.56*vH.x+(n.r-.5)*.42+(m-.5)*.14+(sd-.5)*.10)*base+.05*(barb-.5)*(1.-rim)+(N(vP.xy*.045+vec2(-abs(vP.x)*.012,-uFlow*.11)).g-.5)*.62*step(k,2.5)+shaft*.40*(.3+.8*vH.x)+rim*(.22+.36*vH.x)*mix(.5,1.,base); x=mix(x,.16+.12*n.r,EI)+ER*.42+EC*.62; x+=.13*exp(-dot(vP-uBird,vP-uBird)*.03)*base; if(k>4.5&&k<6.5) x=.62+.25*n.r; c=ramp(x); }
  c+=ramp(.66)*birth*(ice?.5:1.1); c*=vH.z; a*=ice?.97:1.; if(uGhost>0.){ c=uSky*.012+uMid*rim*.10*(1.-u); }
  a*=k<.5&&vI.w<.5&&!dark?1.-.25*smoothstep(.6,1.,u):1.; o=vec4(c*a,a); }`;

const HEAD_VS = /* glsl */`in float j; out vec2 vT; out vec2 vH; flat out float vJ;
void main(){ vec4 P0=pose(uT,0),P2=pose(uT,2),P3=pose(uT,3); vec2 px=(position.xy*.5+.5)*512.; px.y=512.-px.y; vT=vec2((px.x+j*512.)/1024.,1.-px.y/512.); vJ=j; vH=vec2(P3.y,P3.z);
  float S=(uStyle<.5?3.9:uStyle<1.5?3.5:4.1)*mix(1.,.86,gDive)/512.; vec2 q=vec2(px.x-278.,330.-px.y); float a=j>.5?.55*P2.w:-.16*P2.w; q=mat2(cos(a),sin(a),-sin(a),cos(a))*q; q+=vec2(278.-385.,430.-330.); q*=S; if(uStyle>1.5) q*=vec2(1.16,.84); float nod=nodding(P2); q=mat2(cos(nod),sin(nod),-sin(nod),cos(nod))*q;
  vec3 p=place(neck(1.,P2.z)+vec3(q,.12-.05*j),P0,P2); p.y*=uFlip; gl_Position=uVP*vec4(p,1.); }`;
const HEAD_FS = /* glsl */`in vec2 vT,vH; flat in float vJ; uniform sampler2D uHead; ${OUT}
void main(){ if((vJ<.5&&vT.x>.4985)||(vJ>.5&&vT.x<.5015)) discard; vec4 h=texture(uHead,vT); float soft=textureLod(uHead,vT,4.5).r, n=N(vT*vec2(2.4,1.2)+vec2(-uFlow*.25,uFlow*.12)).r;
  float cut=smoothstep(.42,.58,h.r); float neckfade=smoothstep(.09,.25,vT.y+n*.12-.04); float a=cut*neckfade*smoothstep(.75,.95,vH.x); if(a<.01) discard; float rim=1.-smoothstep(.45,.95,soft); float shade=smoothstep(.25,.75,vT.y);
  vec3 c; float eyeG=textureLod(uHead,vT,4.).a;
  if(uStyle>1.5){ c=uEdge*.03+ramp((h.g*.55+rim*.7)*(.6+.4*n))*(h.g*.7+rim)*1.1; c+=uEdge*eyeG*1.2+vec3(1.,.85,1.)*h.a*7.; }
  else if(uStyle>.5){ c=mix(uEdge*.28,uMid*.75,shade*.6+n*.3)+uCore*(h.g*.55+rim*.7)+uMid*h.b*.35; c=mix(c,uEdge*.05,smoothstep(.02,.25,eyeG)*.8); c+=(uCore+vec3(0.,.4,.6))*h.a*5.; }
  else { float x=.40+.18*shade+h.g*.34+rim*.34+(n-.5)*.25+h.b*.16; c=ramp(x); c=mix(c,uEdge*.05,smoothstep(.03,.28,eyeG)*.85); c+=vec3(1.,.93,.75)*h.a*8.; }
  c*=mix(1.,vH.y,.6); if(uGhost>0.) c=uSky*.015+uMid*rim*.12+(uCore*.4+uMid)*(h.a*9.+eyeG*.9)*uGhost; o=vec4(c*a,a); }`;

const SMOKE_VS = /* glsl */`in vec4 S; uniform float uPillar; out vec2 vQ; out vec4 vD; out vec3 vP;
void main(){ float k=S.x,sd=S.y,r1=S.z,r2=S.w; vec3 c; vec2 sz; float al=0.,ht=0.; vec4 P0=pose(uT,0),P3=pose(uT,3);
  if(k<.5){ c=vec3((r1*2.-1.)*30.+sin(uT*.1+sd*9.)*1.5,.5+r2*.9,-38.+sd*33.); sz=vec2(9.+5.*r2,1.8+2.4*r1); al=.62; }
  else if(k<1.5){ float a=sd*6.28; c=P0.xyz+vec3(cos(a)*(3.+9.*r1)*uSpan,sin(a)*4.+r2*3.-1.,-3.5)*uScale; c.y=max(c.y,2.); sz=vec2(6.5+3.*r2)*uScale; al=.34*sat(P3.y)*(uStyle>.5&&uStyle<1.5?.45:1.); ht=.10; }
  else if(k<2.5){ float t=uT-TB; float e=1.-exp(-max(t,0.)*(3.2+r2)); float a=r1*6.283; vec3 d=vec3(r1*2.-1.,.15+1.1*fract(sd*17.)*(1.25-abs(r1*2.-1.)),sin(a)*.4); c=uBlastP+d*e*(1.5+9.*r2)+vec3(0.,t*(.8+1.4*r1),0.); sz=vec2(1.3+e*(2.4+1.9*sd)); al=smoothstep(.03,.12,t)*exp(-t*(2.0+1.2*r1))*.95; ht=1.15*exp(-t*(3.4+2.4*r2)); }
  else { float t=uT-.32-sd*.35; float a=r1*6.28+t*2.6; float rr=(2.4+2.6*r2)*(1.-.35*t); c=vec3(cos(a)*rr,t*(6.+3.*r2),-22.+sin(a)*rr); sz=vec2(2.6+2.*t); al=step(0.,t)*smoothstep(0.,.15,t)*smoothstep(1.7,.6,t)*.8*uPillar; ht=.62*exp(-t*1.4); }
  al*=k>1.5&&k<2.5?mix(.55,1.,uSmoke):uSmoke; vec3 f=normalize(vec3(uEye.x-c.x,0.,uEye.z-c.z)),rt=normalize(cross(vec3(0,1,0),f)); float rot=k<.5?0.:sd*6.28+uFlow*(r2-.5)*.4; vec2 q=position.xy; vec2 w=vec2(q.x*cos(rot)-q.y*sin(rot),q.x*sin(rot)+q.y*cos(rot))*sz;
  vec3 p=c+rt*w.x+vec3(0,1,0)*w.y; vQ=q; vD=vec4(al,ht,sd,k); vP=p; p.y*=uFlip; gl_Position=uVP*vec4(p,1.); if(al<.004) gl_Position=vec4(2.,2.,2.,0.); }`;
const SMOKE_FS = /* glsl */`in vec2 vQ; in vec4 vD; in vec3 vP; ${OUT}${LIT}
void main(){ float r=length(vQ); if(r>1.) discard; vec2 q=vQ*(vD.w<.5?vec2(.34,.13):vec2(.26))+vD.z*5.3; vec2 mv=vec2(uFlow*.02,-uFlow*.05); vec2 wr=N(q*.6+mv).rg-.5; float n=N(q+wr*.22+mv).r*.68+N(q*2.7-wr*.3+mv*2.).g*.32;
  float body=(1.-r*r); float d=smoothstep(.18,.85,body*.95+(n-.5)*1.25-.06); float a=d*vD.x*smoothstep(0.,.25,body); if(vP.y<.6) a*=smoothstep(-.1,.6,vP.y); a*=smoothstep(3.,9.,length(uEye-vP)); if(a<.004) discard;
  vec3 l=normalize(uBird-vP); float n2=N(q+wr*.22+mv+l.xy*.045).r; float lit=sat(.45+(n-n2)*3.2);
  vec3 c=vec3(.16,.165,.18)*(lamp(vP,vec3(0),uBird,uLight,13.,1.)*5.5*(.2+1.3*lit)+lamp(vP,vec3(0),HIT,uBlade,3.,1.)*.7+uSky*(1.5+uStorm*2.5)*(.5+.7*lit))+uBlastC*.03*exp(-vD.y*0.)*lit*step(1.5,vD.w)*step(vD.w,2.5);
  if(vD.y>.01){ float x=vD.y*(.55+n*1.05)-(1.-d)*.25; c+=ramp(x)*smoothstep(.08,.5,x)*1.15; }
  o=vec4(c*a,a); }`;

const PILLAR_VS = /* glsl */`in float j; uniform float uBoom; uniform vec3 uDisc; out vec3 vP; out vec2 vQ; flat out float vJ; void main(){ vQ=position.xy; vJ=j; if(j>1.5){ bool boom=j<2.5; if(boom?uBoom<0.:uDisc.x<.01){ gl_Position=vec4(2.,2.,2.,0.); return; } vec3 c=boom?uBlastP:vec3(0.,11.6,-25.5); float R=boom?34.:uDisc.x*2.4; vec3 f=normalize(uEye-c),r=normalize(cross(vec3(0,1,0),f)),q=cross(f,r); vP=c+(r*position.x+q*position.y)*R; vec3 p=vP; p.y*=uFlip; gl_Position=uVP*vec4(p,1.); return; } vec3 c=j>.5?vec3(HIT.x,.9,HIT.z):vec3(0,0,-22); vec3 f=normalize(vec3(uEye.x-c.x,0.,uEye.z-c.z)),r=normalize(cross(vec3(0,1,0),f)); vec3 p=c+r*position.x*(j>.5?3.:4.2)+vec3(0,(position.y*.5+.5)*(j>.5?16.:34.),0); p.y*=uFlip; gl_Position=uVP*vec4(p,1.); }`;
const PILLAR_FS = /* glsl */`in vec2 vQ; in vec3 vP; flat in float vJ; uniform float uPillar,uBolt,uBoom,uFlash; uniform vec3 uDisc; ${OUT} vec4 N0(vec2 p){ return textureLod(uN,p,1.); } // no seam where the angle wraps
void main(){
  if(vJ>2.5){ // the black disc the void bird unfolds from, later an eclipse behind it
    float d=length(vQ)*2.4, an=atan(vQ.y,vQ.x), n=N0(vec2(an*.95493/2.+uT*.10-d*.25,d*.35-uT*.12)).r, m=N0(vec2(an*1.27324+uT*.22-d*.6,.4)).b; float q=d-1.-(n-.5)*.10; float hole=smoothstep(.03,-.03,q);
    float ring=exp(-max(q,0.)*22.)*(1.-hole)*(.5+1.3*m)+exp(-max(q,0.)*4.2)*(1.-hole)*.30*(.3+1.4*n*m*2.)+hole*exp(q*16.)*.12; ring*=smoothstep(2.35,1.5,d); o=vec4((uCore*1.5*ring*ring+uMid*1.5*ring)*uDisc.y,hole*uDisc.z); return; }
  if(vJ>1.5){ // the blast: a hard white star, one thin ring of pressure, then rays on dark
    float t=uBoom; vec2 q=vQ*34.; float d=length(q), an=atan(q.y,q.x); float r0=2.6+7.*(1.-exp(-t*26.)); float star=exp(-pow(d/r0,2.)*1.6)*exp(-t*21.); float sp=pow(N0(vec2(an*2.546/2.,.31)).b,2.);
    float R=2.+27.*(1.-exp(-t*5.2)), wd=.16+t*1.5; float ring=exp(-abs(d-R)/wd)*exp(-t*5.)*smoothstep(0.,.03,t)*(.55+.9*N0(vec2(an*1.273,t*.6)).r); float lens=exp(-pow((d-R*.8)/(R*.30),2.))*exp(-t*9.)*.05;
    float ra=N0(vec2(an*2.546,.10+t*.05)).b*N0(vec2(an*5.093,.63-t*.06)).r; float ray=smoothstep(.16,.62,ra)*exp(-d/(5.+16.*(1.-exp(-t*6.))))*(1.-exp(-t*24.))*exp(-t*2.5)*smoothstep(.6,3.4,d);
    float spike=smoothstep(.35,.9,sp)*exp(-d*.075)*exp(-t*17.); vec3 c=vec3(1.,.97,.94)*star*(2.2+2.6*uFlash)+(uCore*.5+uMid*1.2)*(spike*1.9+ring*1.8)+(uMid*1.2+uCore*.12)*ray*.62+uMid*lens; c+=uCore*exp(-d*.5)*.55*exp(-t*2.2); o=vec4(c*smoothstep(34.,24.,d),0.); return; } if(vJ>.5){ if(uBolt<.004) discard; float y=vQ.y*.5+.5; float g=0.; for(int i=0;i<3;i++){ float k=float(i),b=step(.5,k); float x=(N(vec2(y*.42+k*.31,.13+k*.2)).a-.5)*1.2*smoothstep(0.,.12,y)+(N(vec2(y*1.9+k*.4,.7)).a-.5)*.35*smoothstep(0.,.05,y)+b*(k-1.5)*1.3*smoothstep(.12+.2*k,1.,y); float d=abs(vQ.x-x), lo=(N(vec2(y*.42+k*.31,.13+k*.2)).a-.5)*1.2*smoothstep(0.,.12,y)+b*(k-1.5)*1.3*smoothstep(.12+.2*k,1.,y)-.02, dl=vQ.x-lo; g+=(.0055/(d+.004)*smoothstep(.16,0.,d)+exp(-dl*dl*26.)*.085)*(b>.5?.35*smoothstep(.1+.2*k,.16+.2*k,y):1.); } g*=smoothstep(1.,.6,abs(vQ.x)); o=vec4((uMid*.5+uCore)*g*uBolt*(1.-.3*y),0.); return; } float x=abs(vQ.x),y=vQ.y*.5+.5; float n=N(vec2(vQ.x*.35,y*.35-uFlow*1.3)).r,m=N(vec2(vQ.x*1.1,y*.6-uFlow*2.1)).g; float w=.16+.5*exp(-y*7.)+.10*n; float k=exp(-x*x/(w*w))*(.25+1.2*n*m*2.)*exp(-y*1.7); o=vec4(ramp(.3+k*1.1)*k*uPillar*smoothstep(1.,.7,x),0.); }`;

const EMBER_VS = /* glsl */`in vec4 A,B,R; uniform float uDrift; out vec2 vQ; out vec4 vC;
vec3 swirl(vec3 p,float s){ return vec3(sin(p.y*.55+uFlow*.9+s*6.)+.5*sin(p.z*.9+s*17.),.45*sin(p.x*.5+uFlow*.7+s*11.),cos(p.y*.47-uFlow*.8+s*9.)); }
void main(){ float u=pow(R.x,.6),ph=R.y,s=R.z,m=R.w; vec3 p,v=vec3(0.),d,n; float a=0.,heat=1.,sz=.028+.075*s*s*s*s*s; float hs=h1(s*913.+ph*71.);
  if(m>.93){ // drifting close to the camera and all through the air
    float t=uT*(.35+.5*hs)+ph*20.; vec3 c=vec3((hs-.5)*26.,0.,mix(9.,-26.,R.x)); float H=13.; float dir=uDrift<.5?1.:uDrift<1.5?-1.:.35; float y=fract(ph+dir*uT*(.05+.07*s))*H; p=vec3(c.x,y,c.z)+swirl(vec3(ph*9.,y,s*9.),s)*1.1; v=vec3(.4*sin(t),dir*1.4,0.); a=smoothstep(0.,1.2,y)*smoothstep(H,H-3.,y)*(.25+.35*sat(dot(uLight,vec3(.6))))*.8; sz=.035+.035*s; heat=.75; }
  else if(uT>=TB&&m<.5){ // the blast throws them out, then they rain down
    float t=uT-TB; float th=ph*6.283,cz=R.x*1.15-.12; vec3 dr=normalize(vec3(cos(th)*sqrt(max(0.,1.-cz*cz*.7)),cz,sin(th)*sqrt(max(0.,1.-cz*cz*.7)))); float sp=(5.+30.*s*hs),dg=2.2+hs*1.4; float e=(1.-exp(-t*dg))/dg; p=uBlastP+dr*sp*e*1.7; float g=uDrift>1.5?1.2:2.6; p.y-=g*t*t*(.45+.4*hs); p+=swirl(p,s)*t*.55; v=dr*sp*1.7*exp(-t*dg)-vec3(0,2.*g*t*.6,0); if(p.y<.04){ p.y=.04; v=vec3(.01); }
    float life=.7+1.1*hs; a=smoothstep(life,life*.35,t)*smoothstep(0.,.30,t)*(.35+.65*hs); heat=.72*exp(-t*1.3)*(.6+.5*hs)+.28; sz=min(sz*1.05,.07); }
  else if(uT<.95&&m<.05){ // sparks off the blade
    float t=uT+.16; float th=ph*6.283; vec3 dr=vec3(cos(th)*(.35+R.x),.7+2.1*hs,sin(th)*(.35+R.x)); float sp=2.+5.5*s; p=HIT+vec3(0,.1,0)+dr*sp*t*(1.-.32*t); p.y-=5.5*t*t; v=dr*sp*(1.-.64*t)-vec3(0,11.*t,0); a=smoothstep(.95,.2,t)*step(0.,p.y)*1.6; sz=.012+.014*hs; heat=1.15*exp(-t*1.5); }
  else if(uT<2.05&&m<.62){ // ash climbs in a spiral and becomes the bird
    float t0=.30+.45*ph,t1=1.15+.75*(A.x<.5?A.z*.25+u*.25:.2+.3*u); float k=sat((uT-t0)/(t1-t0)); feather(A,B,u,uT,p,d,n); p+=cross(d,n)*(hs-.5)*B.y*2.; float h=k*k*(3.-2.*k); float an=s*6.283+uT*4.6+h*3.; float rr=mix(6.5+4.*hs,1.8+2.2*hs,smoothstep(0.,.6,k)); vec3 q=vec3(cos(an)*rr,.2+k*15.*(.5+.6*hs),-22.+sin(an)*rr); float mx=smoothstep(.35,1.,k); vec3 dl=p-q; p=mix(q,p,mx); v=mix(vec3(-sin(an)*rr*4.6,9.*(1.-k),cos(an)*rr*4.6),dl*1.4,mx*.7)*step(k,.999); a=smoothstep(0.,.12,uT-t0)*smoothstep(2.05,1.7,uT)*mix(.9,.4,k); heat=.38+.5*k*hs; }
  else { // shed by the feathers, one after another
    float life=mix(.9,2.4,hs)*(uDrift>.5?1.35:1.), q=uT/life+ph; float age=fract(q)*life,tb=uT-age,fa=uFlow-pose(tb,3).w; vec4 B3=pose(tb,3); float born=step(.75,B3.y)*step(.3,tb); feather(A,B,mix(u,1.,.15),uDrift>1.5?uT:tb,p,d,n); p+=cross(d,n)*(hs-.5)*B.y*2.*uScale; float k=age/life;
    if(uDrift<.5){ v=vec3(0.,1.6+3.4*s,0.)+d*1.6*exp(-fa*1.6)+swirl(p,s)*1.3; p+=vec3(0.,(1.+3.*s)*fa+.9*fa*fa,0.)+d*(1.-exp(-fa*1.6))+swirl(p+fa,s)*fa*(.5+.5*fa); }
    else if(uDrift<1.5){ v=vec3(.5,-1.3-s,0.)+swirl(p,s)*.6; p+=vec3(.4*fa,-(.7+1.5*s)*fa-.35*fa*fa,.5*fa)+swirl(p+fa*.6,s)*fa*.55; }
    else { float w=1.-k; float an=s*6.283-w*3.6; float rr=w*w*(3.5+8.*hs); vec3 o=vec3(cos(an)*rr*1.25,sin(an)*rr,(hs-.5)*rr); v=vec3(sin(an),-cos(an),0.)*rr*2.2-o*.9; p+=o; born=step(.75,pose(uT,3).y); }
    a=born*smoothstep(0.,.22,k)*(uDrift>1.5?sin(min(k,.999)*3.1416)*.7:pow(1.-k,1.1)*1.15); heat=uDrift>1.5?.40+.35*k*hs:.72+.4*hs-.65*k; }
  float dist=length(p-uEye); float pxs=uPixel*dist; float real=max(sz,pxs*.75); a*=min(1.,sz*sz/(real*real)*1.4); 
  vec3 V=normalize(uEye-p); vec3 vv=v-V*dot(v,V); float sp=length(vv); vec3 ax=sp>.01?vv/sp:vec3(0,1,0),ay=normalize(cross(V,ax)); float len=real*(1.+min(5.,sp*.22));
  p+=ax*position.x*len+ay*position.y*real; vQ=position.xy; vC=vec4(ramp(heat)*(uStyle>1.5?1.3:1.),a); if(uStyle>.5&&uStyle<1.5) vC.rgb=mix(uMid*.9,uCore*1.5,hs);
  if(uFlip<0.) p.y=-p.y; gl_Position=uVP*vec4(p,1.); if(a<.01) gl_Position=vec4(2.,2.,2.,0.); }`;
const EMBER_FS = /* glsl */`in vec2 vQ; in vec4 vC; ${OUT} void main(){ float d=dot(vQ,vQ); if(d>1.) discard; float k=(1.-d); o=vec4(vC.rgb*vC.a*k*k*.8,0.); }`;

export function make({ renderer, pipe }) {
  const col = () => ({ value: new THREE.Vector3() }), num = (v = 0) => ({ value: v });
  const U = { uT: num(), uFlow: num(), uFlip: num(1), uStyle: num(), uBurn: num(), uSmoke: num(), uShafts: num(), uGust: num(), uStorm: num(), uScale: num(1), uSpan: num(1), uTail: num(1), uFrac: num(1), uPixel: num(.001), uAura: num(), uDrift: num(), uPillar: num(), uBolt: num(), uGhost: num(), uBoom: num(-1), uFlash: num(), uDisc: { value: new THREE.Vector3() }, uShine: num(1), uRune: num(), uCrack: col(),
    uCore: col(), uMid: col(), uEdge: col(), uSky: col(), uBird: col(), uLight: col(), uBlade: col(), uBlastC: col(), uEye: col(), uBlastP: { value: new THREE.Vector3(...BLASTP) }, uVP: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uN: { value: noiseTexture() }, uPose: { value: null }, uHead: { value: headTexture() }, uRefl: { value: null }, uWave: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uIP: { value: new THREE.Matrix4() } };
  const mat = (vs, fs, o = {}) => { const { own, ...rest } = o; return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...U, ...own }, vertexShader: COMMON + BIRD + 'in vec3 position; in vec3 normal;\n' + vs, fragmentShader: COMMON + fs, side: THREE.DoubleSide, ...rest }); };
  const soft = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(46, 1, .3, 400), r = rng(4);
  let order = 0; const put = (geo, m) => { const q = geo.isMesh ? geo : new THREE.Mesh(geo, m); q.frustumCulled = false; q.renderOrder = order++; scene.add(q); return q; };
  const quad = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
  const many = (attrs, n) => { const q = quad(), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', q.attributes.position); g.setIndex(q.index); for (const k in attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(attrs[k][0]), attrs[k][1])); g.instanceCount = n; return g; };

  put(quad(), mat('uniform mat4 uIP; out vec3 rd; void main(){ vec4 p=uIP*vec4(position.xy,1.,1.); rd=p.xyz/p.w-uEye; gl_Position=vec4(position.xy,.99999,1.); }', SKY_FS, { depthWrite: false, depthTest: false }));
  put(ruins(), mat(STONE_VS, STONE_FS));
  const hero = put(warrior(), mat(WAR_VS, WAR_FS));
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute([-90, 0, 24, 90, 0, 24, 90, 0, -130, -90, 0, -130], 3)); fg.setIndex([0, 1, 2, 0, 2, 3]);
  const floor = put(fg, mat(FLOOR_VS, FLOOR_FS));
  const crack = put(cracks(), mat(CRACK_VS, CRACK_FS, { ...soft, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40 }));
  const S = []; const puff = (k, n) => { for (let i = 0; i < n; i++) S.push(k, (i + r() * .6) / n, r(), r()); }; puff(0, 22); puff(1, 14); puff(3, 12); puff(2, 34);
  put(many({ S: [S, 4] }, S.length / 4), mat(SMOKE_VS, SMOKE_FS, soft));
  const pillar = put(many({ j: [[0, 1, 3, 2], 1] }, 4), mat(PILLAR_VS, PILLAR_FS, soft));
  const plumes = plumage(), fm = (a) => mat(FEATHER_VS, FEATHER_FS, { ...soft, own: { uAura: num(a) } });
  const aura = put(featherMesh(plumes.feathers.filter((f) => f[0] < .5 && f[3] < 1.5), 8, fm(1)));
  const tail = put(featherMesh(plumes.tail, 34, fm(0))), wings = put(featherMesh(plumes.feathers, 9, tail.material));
  const loose = put(featherMesh(plumes.loose, 12, tail.material));
  const head = put(many({ j: [[1, 0], 1] }, 2), mat(HEAD_VS, HEAD_FS, soft));
  // embers: each one belongs to a feather, more of them on the big ones
  const MAX = 30000, pool = []; for (const f of [...plumes.feathers, ...plumes.tail]) if (f[0] < 4.5) for (let i = 0; i < Math.ceil(f[4] * (f[0] === 3 ? 1.1 : f[0] === 0 && f[3] === 0 ? 1.7 : f[0] === 0 ? .7 : .35)); i++) pool.push(f);
  const EA = new Float32Array(MAX * 4), EB = new Float32Array(MAX * 4), ER = new Float32Array(MAX * 4); for (let i = 0; i < MAX; i++) { const f = pool[(r() * pool.length) | 0]; EA.set(f.slice(0, 4), i * 4); EB.set(f.slice(4, 8), i * 4); ER.set([r(), r(), r(), r()], i * 4); }
  const embers = put(many({ A: [EA, 4], B: [EB, 4], R: [ER, 4] }, MAX), mat(EMBER_VS, EMBER_FS, soft));

  const poses = new Map(), mirrors = new Map(), C = new THREE.Color(), V3 = new THREE.Vector3();
  const pose = (o) => { const k = JSON.stringify(o); let t = poses.get(k); if (!t) { t = new THREE.DataTexture(bake(o), SIZE, 4, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; poses.set(k, t); if (poses.size > 12) { const [a, b] = poses.entries().next().value; b.dispose(); poses.delete(a); } } return t; };
  const mirror = (w, h) => { const k = `${w}x${h}`; let t = mirrors.get(k); if (!t) { t = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true }); mirrors.set(k, t); if (mirrors.size > 3) { const [a, b] = mirrors.entries().next().value; b.dispose(); mirrors.delete(a); } } return t; };
  const setC = (u, hex, k = 1) => { C.set(hex); u.value.set(C.r * k, C.g * k, C.b * k); return u.value; };
  const pulse = (t, at, k) => (t < at ? 0 : Math.exp(-(t - at) * k));

  function frame({ tokens, t, w, h }) {
    const T = (k) => Number(tokens[k]), tall = w / h < 1, lite = w < 700 || tall, style = { fire: 0, ice: 1, void: 2 }[tokens.element] ?? 0;
    t = clamp(t, 0, LOOP - .0001);
    const span = T('span') * (tall ? .84 : 1), o = { beat: T('beat'), slowmo: T('slowmo'), lift: tall ? 13 : 0, kind: ['fire', 'ice', 'void'][style] }, P = bird(t, o);
    U.uPose.value = pose(o); U.uT.value = t; U.uFlow.value = P.flow; U.uStyle.value = style; U.uBurn.value = T('ragged'); U.uSmoke.value = T('smoke'); U.uShafts.value = T('shafts');
    U.uScale.value = 1.08 * Math.pow(span, .62); U.uSpan.value = 1.12 * Math.pow(span, .38); U.uTail.value = T('tail') * (tall ? .95 : 1); U.uFrac.value = clamp(T('feathers') / 100, .05, 1); U.uDrift.value = { rise: 0, fall: 1, inward: 2 }[tokens.drift] ?? 0; U.uShine.value = T('shine');
    setC(U.uCore, tokens.core); setC(U.uMid, tokens.mid); setC(U.uEdge, tokens.edge); setC(U.uSky, tokens.sky);
    // light: the bird, the blade, the blast, and lightning in the first moment
    const open = pulse(t, 1.8, 2.4), hit = Math.exp(-(t + .04) * 2.6), burst = pulse(t, .35, 3.4), boom = pulse(t, BLAST, 2.6);
    U.uBird.value.set(P.x, Math.max(1.5, P.y + 1), P.z + 1.5);
    const mix = (a, b, k, out, g) => { setC(out, a); const x = out.value.x, y = out.value.y, z = out.value.z; C.set(b); out.value.set(lerp(x, C.r, k) * g, lerp(y, C.g, k) * g, lerp(z, C.b, k) * g); };
    const after = t > BLAST ? smooth(LOOP + .5, 5.6, t) * .42 : 0; const ghost = t < .35 ? 1 : 0; U.uGhost.value = ghost;
    U.uBoom.value = t >= BLAST - .005 ? Math.max(0, t - BLAST) : -1; U.uFlash.value = T('flash'); if (style === 2) { const k = smooth(.36, .95, t) * smooth(5.0, 4.6, t); U.uDisc.value.set((.6 + 6.6 * k) * (1 + .1 * open) * (k > 0 ? 1 : 0), k * (.75 + .5 * open), k * lerp(1, .5, smooth(1.3, 2, t))); } else U.uDisc.value.set(0, 0, 0); if (t > BLAST) U.uBird.value.set(0, 5, -12);
    mix(tokens.mid, tokens.core, .3, U.uLight, T('light') * (P.glow * .95 + burst * .5 + after + .02) * (style === 1 ? .8 : 1));
    mix(tokens.mid, tokens.core, .5, U.uBlade, 5.5 * hit + .55 + .35 * wobble(t * 3, 2) * .3 + 1.5 * burst); mix(tokens.mid, tokens.core, .55, U.uBlastC, boom * 3.2 * (.4 + .6 * T('flash')));
    U.uStorm.value = Math.max(0, 1.15 * Math.exp(-t * 5.5) * (.75 + .25 * Math.sin(t * 90)) + .6 * smooth(5.98, 6.03, t) * Math.exp(-Math.max(0, t - 6.03) * 6));
    U.uGust.value = .30 + .12 * wobble(t * 1.6, 1) + .55 * pulse(t, .36, 2.2) + .4 * open + 1.05 * pulse(t, 3.42, 1.7) * smooth(3.38, 3.6, t) + .55 * boom;
    U.uPillar.value = smooth(.28, .42, t) * smooth(1.75, 1.0, t) * [1.5, 1.9, .25][style]; U.uBolt.value = 2.2 * Math.exp(-t * 9) * (t < .3 ? .75 + .25 * Math.cos(t * 110) : 0); U.uRune.value = smooth(.3, 1.2, t) * (.55 + .5 * open + .6 * pulse(t, 3.45, 2)) * smooth(LOOP + .3, 5.6, t);
    U.uCrack.value.set(30 * (1 - Math.exp(-(t + .14) * 3.6)), (.16 + .75 * Math.exp(-t * 1.3) + .6 * pulse(t, 3.45, 2) + 1.1 * boom) * smooth(LOOP + .5, 5.9, t) + .02, smooth(1.4, .5, t));
    const wave = (i, x, z, at, sp, k, g) => { const a = t - at; U.uWave.value[i].set(x, z, sp * (1 - Math.exp(-a * k)) / k, a > 0 ? g * Math.exp(-a * 1.7) * smooth(0, .05, a) : 0); };
    wave(0, 1.05, -.35, -.22, 22, 1.5, 1.5); wave(1, 0, -22, .35, 34, 1.1, 1.0); wave(2, 0, -20, 3.44, 38, .9, 1.25 * T('beat')); wave(3, 0, -9, BLAST, 44, 1.2, 1.6);
    // camera: low behind the warrior, creeping in, looking up as the bird rises
    const pu = T('push') * (smooth(-.5, 3.2, t) * .8 + smooth(3.2, 5.4, t) * .35 - smooth(5.4, 6.6, t) * .25), sh = T('shake') * (.75 * burst + .3 * open + .55 * pulse(t, 3.42, 3) + 1.5 * boom + .5 * hit);
    const up = smooth(.35, 1.75, t), high = T('height'), fov = tall ? 60 : 46, back = tall ? 14.2 : 13.4;
    cam.fov = fov * (1 - .05 * pu * smooth(1.2, 2.2, t)); cam.aspect = w / h; cam.near = .3; cam.far = 400;
    cam.position.set(Math.sin(t * .33) * .5 * (.3 + T('push')) + wobble(t, 3) * .04, high + wobble(t, 5) * .03, back - pu * 3.6);
    V3.set(.12, clamp(P.y - 12.3, -4, 3) * .3 * up + lerp(tall ? 7.4 : 5.4, tall ? 10.8 : 9.05, up) + high * .3 - (t > BLAST ? smooth(BLAST, 6.3, t) * 2.2 : 0), -22);
    { const k = smooth(4.3, 4.85, t) * smooth(5.4, 5.1, t); V3.y += k * (tall ? .4 : .9); cam.position.z += k * 2.2; cam.position.y -= k * .35; } cam.position.x += sh * .16 * Math.sin(t * 71); cam.position.y += sh * .12 * Math.sin(t * 83 + 1); V3.x += sh * .55 * Math.sin(t * 64 + 2); V3.y += sh * .5 * Math.cos(t * 77);
    cam.up.set(Math.sin(sh * .02 * Math.sin(t * 59)), 1, 0); cam.lookAt(V3); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    U.uEye.value.copy(cam.position); U.uVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); U.uIP.value.copy(U.uVP.value).invert(); U.uPixel.value = 2 * Math.tan(cam.fov * Math.PI / 360) / h;
    const c = V3.copy(U.uBird.value).project(cam), cx = c.x * .5 + .5, cy = c.y * .5 + .5;
    // what shows and how much
    const count = Math.round(clamp(T('embers'), 0, MAX) * (lite ? .55 : 1)), alive = P.form > .001 && t < BLAST;
    pillar.visible = U.uPillar.value > .01 || U.uBolt.value > .004 || U.uBoom.value >= 0 || U.uDisc.value.x > 0; aura.visible = alive && U.uBurn.value > .02; tail.visible = wings.visible = head.visible = alive; loose.visible = t > BLAST;
    // first the mirror world for the wet floor, then the picture
    const mw = Math.max(32, w >> 1), mh = Math.max(32, h >> 1), M = mirror(mw, mh);
    U.uFlip.value = -1; U.uRefl.value = null; floor.visible = crack.visible = false; embers.geometry.instanceCount = Math.min(3000, count >> 3); const au = aura.visible; aura.visible = false; U.uRes.value.set(mw, mh); renderer.setRenderTarget(M); renderer.render(scene, cam);
    aura.visible = au; U.uFlip.value = 1; U.uRefl.value = M.texture; floor.visible = crack.visible = true; embers.geometry.instanceCount = count; U.uRes.value.set(w, h);
    const fl = T('flash') * (.02 * Math.exp(-t * 14) + .07 * pulse(t, .35, 12) + .07 * pulse(t, 1.78, 9) + .16 * pulse(t, BLAST - .005, 34)), fc = C.set(tokens.core);
    pipe.render({ scene, camera: cam, w, h, time: t, look: { bloom: .035 + .02 * open - .017 * boom, exposure: .92, center: [cx, cy], radial: U.uShafts.value * .02 + .22 * pulse(t, BLAST, 7) + .15 * burst, fringe: .002 + .008 * sh, flash: fl, flashColor: [fc.r * .3 + U.uMid.value.x * .6, fc.g * .3 + U.uMid.value.y * .6, fc.b * .3 + U.uMid.value.z * .6], vignette: .75, grain: .02, saturation: 1.06, contrast: 1.05, lift: style === 2 ? [.006, 0, .012] : [0, .003, .009] } });
  }
  return { frame, hero };
}
