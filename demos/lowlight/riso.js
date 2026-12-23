// Risograph: three inks printed one over another on warm paper, eight frames a second. The O is an eye, a moon and a lamp.
import { Pass } from '../lib/index.js';
import { INFO as I, X, line, word, SAG } from './type.js';

export const EYE = [548, 452];
export function paint(g, k) { // red: letters in blue ink; green: small text; blue: the LIGHT row alone (for its shadow)
  const s = k.small; g.font = '400 400px "LL Print"';
  const put = (f) => { g.save(); g.translate(540, 640); g.rotate((k.tilt * Math.PI) / 180); g.scale(k.size, k.size); g.translate(-540, -640); f(); g.restore(); };
  g.fillStyle = '#f00'; put(() => { word(g, 'L', 48, 232, 222, 440, k.weight); word(g, 'W', 790, 232, 246, 440, k.weight); });
  g.globalCompositeOperation = 'lighter'; g.fillStyle = '#f0f'; put(() => word(g, 'LIGHT', 48, 760, 984, 350, k.weight));
  g.globalCompositeOperation = 'lighter'; g.fillStyle = '#0f0';
  g.font = `700 ${45 * s}px "LL Round"`; const a = 46 * s, b = 1.4;
  line(g, I.line1, 60, 84, 0, 0, b); line(g, I.line2, 60, 84 + a, 0, 0, b); line(g, I.dates, 1020, 84, 0, 1, b); line(g, `${I.nights}, ${I.place}`, 1020, 84 + a, 0, 1, b);
  I.days.forEach((d, i) => d.forEach((q, j) => line(g, q, X[i], 1208 + (j + (j ? .25 : 0)) * a, 0, 0, b)));
}
const FRAG = /* glsl */`precision highp sampler2D; uniform sampler2D ink; uniform vec2 res, eye, look; uniform vec3 paper, c1, c2, c3; uniform float dots, shift, fibre, grain, spin, lid, wide, fr, move, glow, tilt, size, beams, melt;
${SAG}
float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ return n2(p)*.5+n2(p*2.1+7.)*.27+n2(p*4.3+3.)*.15+n2(p*8.9)*.08; }
float px; vec3 ld(vec2 p){ return texture(ink,vec2(p.x/1080.,1.-p.y/1350.)).rgb; }
float edge(float d){ return clamp(.5+d/px,0.,1.); }
float screen(vec2 p,float a,float cov){ // a printer's dot screen: more ink, bigger dots
  if(dots<2.) return clamp(cov,0.,1.); float c=cos(a),s=sin(a); vec2 q=mat2(c,s,-s,c)*p*6.28318/dots; float t=.5-.25*(cos(q.x)+cos(q.y)), w=max(.05,1.7*px/dots);
  return cov>=.995?1.:cov<=.005?0.:smoothstep(-w,w,cov-t); }
vec2 rot(vec2 p,float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c)*p; }
float beam(vec2 d){ // two arms of light from the lamp, widening
  float r=length(d); float a=atan(d.y,d.x)-spin; float k=6.28318/beams; a=mod(a+k*.5,k)-k*.5; return edge((.21-abs(a))*r)*step(1.,r); }
vec2 jig(float s){ return (vec2(h1(vec2(fr,s)),h1(vec2(s,fr+3.)))-.5)*shift*.35*move; }
void main(){
  px=1080./res.x; vec2 p=vec2(v.x,1.-v.y)*vec2(1080.,1350.);
  vec2 e=vec2(540.,640.)+rot(eye-vec2(540.,640.),-tilt)*size; float S=size;
  vec2 py=p-vec2(-.75,.55)*shift-jig(1.), pp=p-vec2(.8,.35)*shift-jig(2.), pb=p-jig(5.);
  // ---- yellow plate
  vec2 d=py-e; float r=length(d)/S; float bm=beam(d);
  float Y=bm*step(300.*S,r*S+300.*S); Y=max(Y,edge((214.-r)*S)*.0);
  float halo=clamp(1.-(r-398.)/(60.+520.*glow),0.,1.); Y=max(Y,screen(py,1.309,halo*.55*step(.01,glow))*edge((r-398.)*S)*smoothstep(128.,240.,p.y)); Y*=1.-edge((104.-length(d/S-look*46.))*S); // the lamp keeps its own color
  // ---- pink plate
  d=pp-e; r=length(d)/S; float a=atan(d.y,d.x);
  float moon=edge((398.-r)*S); float shade=mix(1.02,.18,smoothstep(-300.,360.,dot(d/S,vec2(.42,-.9)))); 
  float P=moon*screen(pp,.2618,shade)*(1.-edge((232.-r)*S));
  float bmp=beam(pp-e);
  // ---- blue plate
  d=pb-e; r=length(d)/S; a=atan(d.y,d.x);
  vec3 k=ld(sag(pb,melt)), kp=ld(sag(pp,melt)), sh=ld(sag(pp-vec2(15.,17.),melt)); k.g=ld(pb).g;
  float bb=beam(d);
  float ring=edge((236.-r)*S)*edge((r-176.)*S); // the O
  // the eye inside the O
  vec2 q=d/S; float ir=length(q-look*46.); float in0=edge((176.-r)*S);
  float open=min(lid,1.), pr=56.*wide; float up=-150.*open+36.*(1.-open)+q.x*q.x*.0016*mix(1.,-.9,1.-open), lo=150.*open+36.*(1.-open)-q.x*q.x*.0016*mix(1.,.9,1.-open);
  float vis=edge((q.y-up)*S)*edge((lo-q.y)*S);
  float iris=edge((104.-ir)*S)*vis*in0, pup=edge((pr-ir)*S)*vis*in0; float ia=atan(q.y-look.y*46.,q.x-look.x*46.);
  float hl=edge((17.-length(q-look*46.-vec2(24.,-24.)))*S);
  float rays=edge((sin(ia*22.)*.5+.12+(ir-80.)*.012)*18.)*iris;
  float lids=in0*(1.-vis); float crease=edge((5.-abs(q.y-up))*S)*in0*(1.-step(.98,open))+edge((5.-abs(q.y-lo))*S)*in0*(1.-step(.98,open));
  if(open<.3){ float lx=clamp(floor(q.x/52.+.5),-2.,2.); vec2 l0=vec2(lx*52.,36.-lx*lx*3.9), l1=vec2(lx*15.,42.-abs(lx)*5.); vec2 lq=q-l0; float ls=clamp(dot(lq,l1)/dot(l1,l1),0.,1.); crease=max(crease,edge((6.5-3.*ls-length(lq-l1*ls))*S)*in0); } // lashes, while it is shut
  P=max(P,iris); P=max(P,lids*screen(pp,.2618,.62));
  Y=max(Y,in0*vis*(1.-iris)*.0); Y*=1.-iris*(1.-hl)*.0; Y=max(Y,iris*edge((ir-62.)*S)*0.+hl*pup);
  float let_=k.r; float B=max(let_*(1.-bb),max(ring*(1.-bb*0.),max(max(pup*(1.-hl),rays*.0+edge((5.-abs(ir-104.))*S)*vis*in0),crease)));
  P=max(P,kp.r*bmp); P=max(P,sh.b*(1.-kp.b)*screen(pp,.2618,.5)*1.); P*=1.-hl*pup;
  // rings of sound around the moon
  float w=r-398.; float rr=mod(w-fr*5.25*move,42.); float wave=edge((3.2-abs(rr-21.))*S)*step(10.,w)*smoothstep(520.,60.,w); B=max(B,wave*(1.-k.r)*(1.-k.g)*.9*step(.02,move)*smoothstep(128.,240.,p.y));
  B=max(B,k.g);
  // ---- ink on paper: uneven, speckled, soaked
  float f=fb(p*vec2(.012,.05)), sp=n2(p*.9+31.), big=fb(p*.006+vec2(3.,9.)), tooth=n2(p*.33)*.6+n2(p*.71+9.)*.4;
  float wear=(1.-k.g)*fibre*(smoothstep(.66,.88,tooth)*.6+smoothstep(.84,.97,sp)*.3);
  vec3 col=pow(paper,vec3(2.2)); col*=1.-fibre*.09*(fb(p*vec2(.05,.09))-.35)-fibre*.05*step(.93,n2(p*vec2(.5,.13)+5.));
  float dy=(.9+.12*big)*(1.-wear*.45), dp=(.86+.22*f*fibre+.06)*(1.-wear*.7), db=(.93+.14*fb(p*vec2(.05,.011)+4.)*fibre)*(1.-wear);
  col*=mix(vec3(1.),pow(c3,vec3(2.2)),clamp(Y*dy,0.,1.)); col*=mix(vec3(1.),pow(c1,vec3(2.2)),clamp(P*dp,0.,1.)); col*=mix(vec3(1.),pow(c2,vec3(2.2)),clamp(max(B*db,k.g),0.,1.)); col*=mix(vec3(1.),pow(c2,vec3(.9)),k.g); // small print goes through the blue drum twice
  col=pow(col,vec3(1./2.2)); col+=(h1(floor(gl_FragCoord.xy)+fr*7.)-.5)*grain*.5; o=vec4(col,1.); }`;
export const make = () => new Pass(FRAG, Object.fromEntries('ink res eye look paper c1 c2 c3 dots shift fibre grain spin lid wide fr move glow tilt size beams melt'.split(' ').map((k) => [k, 0])));
