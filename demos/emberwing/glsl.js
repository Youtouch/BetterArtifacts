// Shader parts every mesh of the scene shares: light, air, color ramp and the bird's skeleton.
export const COMMON = /* glsl */`
precision highp float; precision highp sampler2D;
uniform float uT, uFlow, uFlip, uStyle, uBurn, uSmoke, uShafts, uGust, uStorm, uScale, uSpan, uTail, uFrac, uPixel, uGhost;
uniform vec3 uCore, uMid, uEdge, uSky, uBird, uLight, uBlade, uBlastC, uEye, uBlastP;
uniform mat4 uVP; uniform sampler2D uN, uPose; uniform vec2 uRes;
const vec3 HIT=vec3(1.05,0.,-.35);           // where the blade stands
const float TB=5.4;                           // the blast
float sat(float x){ return clamp(x,0.,1.); }
vec4 N(vec2 p){ return texture(uN,p); }
float h1(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 ramp(float x){ // smoke, ember, flame, white heat
  vec3 c=uEdge*.02; c=mix(c,uEdge*.42,smoothstep(0.,.35,x)); c=mix(c,uMid*.95,smoothstep(.3,.72,x)); c=mix(c,uCore*2.1,smoothstep(.68,1.05,x)); return mix(c,uCore*4.6,smoothstep(1.05,1.6,x)); }
vec3 air(vec3 rd){ // the storm behind everything; fog uses the same, so far stone melts into it
  float h=max(rd.y,-.02), az=atan(rd.x,-rd.z);
  vec3 b=normalize(uBird-uEye); float a=max(dot(rd,b),0.);
  vec2 q=vec2(az*.42,h*.62); float w1=N(q*.55+vec2(uT*.0025,0.)).r, n=N(q*1.1+vec2(w1*.22+uT*.004,w1*.16)).g, f=N(q*3.1+w1*.3).r;
  float cl=smoothstep(.3,.78,n*.72+f*.3);
  vec3 c=uSky*(.22+1.5*exp(-h*3.8))*(.30+1.3*cl);
  c+=(uSky*vec3(.8,1.,1.25)+uMid*.05)*uStorm*((cl*2.2+.3)*exp(-abs(az+.55)*2.6)+(cl*3.+.5)*uGhost*1.5*pow(a,5.));
  float near=pow(a,26.), mid=pow(a,7.);
  c+=uLight*(near*.05+mid*.014)*(.25+1.5*cl)+uLight*pow(a,3.)*.004;
  if(uShafts>0.){ vec3 rt=normalize(cross(b,vec3(0,1,0))), up=cross(rt,b); float an=atan(dot(rd,up),dot(rd,rt)); float ry=N(vec2(an*.31,uT*.012)).g*N(vec2(an*.93+3.,.4-uT*.017)).r; c+=uLight*uShafts*smoothstep(.2,.55,ry)*mid*.10*(1.-near); }
  if(uStyle>.5&&uStyle<1.5){ // northern lights
    float x=az*1.5+N(vec2(az*.35,uT*.012)).r*1.6; float y0=.30+.13*sin(x*2.1)+.05*sin(x*5.3+uT*.4); float r=N(vec2(x*.9,uT*.02)).b*.6+N(vec2(x*3.4,.3+uT*.03)).r*.7;
    float d=h-y0; float cu=smoothstep(-.015,.03,d)*exp(-max(d,0.)*4.2)*r*r*1.6; float d2=h-y0-.16-.05*sin(x*3.+2.); cu+=smoothstep(-.02,.05,d2)*exp(-max(d2,0.)*5.)*r*.35;
    float hole=1.-.88*smoothstep(.80,.965,a); c+=mix(vec3(.05,.62,.42),vec3(.18,.20,.78),sat(d*3.6))*cu*.62*hole; c*=mix(.42,1.,hole); }
  if(uStyle>1.5){ vec2 g=vec2(az,h)*150.,gi=floor(g),gf=fract(g)-.5; float s=smoothstep(.985,1.,h2(gi))*exp(-dot(gf,gf)*28.)*2.*step(.03,h); c+=s*vec3(.6,.55,.9)*.3*(1.-cl); c*=.55+.45*pow(a,6.); c+=uLight*(pow(a,18.)*.34+pow(a,90.)*.45)*(.25+1.5*cl); }
  return c; }
vec3 fog(vec3 c, vec3 p, float k){ vec3 d=p-uEye; float l=length(d); return mix(c,air(vec3(d.x,abs(d.y),d.z)/l),1.-exp(-max(l-6.,0.)*k)); }
`;

// Bird space: x to the bird's side, y up, z toward the camera. One unit is about a meter.
export const BIRD = /* glsl */`
float gDive=0.; // 1 while the bird is head down; set by every look at row 2
vec4 pose(float t,int row){ float x=clamp((t+.5)/8.*319.,0.,318.99); int i=int(x); vec4 r=mix(texelFetch(uPose,ivec2(i,row),0),texelFetch(uPose,ivec2(i+1,row),0),fract(x)); if(row==2) gDive=smoothstep(.6,2.3,r.y); return r; }
vec3 neck(float v,float sw){ vec3 a=vec3(0.,1.3,.5),b=vec3(1.5+sw*.4,3.4,1.),c=vec3(1.75+sw*1.2,5.6,1.3),d=vec3(-.35+sw*1.8,6.35,1.6);
  if(uStyle>1.5){ b=vec3(2.3+sw*.4,3.5,1.); c=vec3(2.7+sw*1.2,7.1,1.4); d=vec3(-.9+sw*2.,8.2,1.9); } else if(uStyle>.5){ b=vec3(.9+sw*.3,3.6,1.); c=vec3(1.1+sw,5.9,1.3); d=vec3(-.2+sw*1.6,6.9,1.6); }
  if(gDive>0.){ b=mix(b,vec3(.35,2.7,.6),gDive); c=mix(c,vec3(.55,4.2,.7),gDive); d=mix(d,vec3(.1,uStyle>1.5?6.4:5.4,.8),gDive); } float m=1.-v; return a*m*m*m+b*3.*m*m*v+c*3.*m*v*v+d*v*v*v; }
vec3 neckT(float v,float sw){ return normalize(neck(v+.02,sw)-neck(v-.02,sw)); }
float nodding(vec4 P2){ return mix(-.10+P2.z*.35,-1.32,gDive); }
vec3 place(vec3 p,vec4 P0,vec4 P2){ // pitch, roll, then size and position in the arena
  float c=cos(P2.x),s=sin(P2.x); p.yz=vec2(p.y*c-p.z*s,p.y*s+p.z*c); c=cos(P2.y); s=sin(P2.y); p.xy=vec2(p.x*c-p.y*s,p.x*s+p.y*c);
  return p*uScale*P0.w+P0.xyz; }
// A point on a feather. A=(kind, side, place on the limb, layer), B=(length, width, angle, seed), u along it.
// Every point looks up the skeleton a moment ago, later toward the tip: that is what bends feathers and trails them.
float ago(float t,float l){ return t>.45?max(t-l,.45):t-l; } // never back into the shadow at the start
void feather(vec4 A,vec4 B,float u,float t,out vec3 p,out vec3 dir,out vec3 nrm){
  float kind=A.x,side=A.y,w=A.z; nrm=vec3(0,0,1);
  if(kind<.5){ // wing
    vec4 P1=pose(ago(t,u*(.05+.028*w)+w*.012),1); vec4 P3=pose(ago(t,u*.1),3); vec3 a=radians(P1.xyz);
    vec2 d1=vec2(cos(a.x),sin(a.x)),d2=vec2(cos(a.y),sin(a.y)),d3=vec2(cos(a.z),sin(a.z));
    vec2 q=vec2(.75,1.25)+(d1*3.3*min(w,1.)+d2*5.2*clamp(w-1.,0.,1.)+d3*3.7*max(w-2.,0.))*uSpan;
    float ba=mix(mix(a.x,a.y,smoothstep(.6,1.4,w)),a.z,smoothstep(1.7,2.4,w)), fan=P1.w;
    float th=ba+B.z*mix(.14,1.,fan)+ .05*sin(uFlow*2.3+w*2.+B.w*6.)*u;
    float cu=(w>2.?.16*(w-2.):-.10*(2.-w)*.5)*fan, len=B.x*uSpan; bool ice=uStyle>.5&&uStyle<1.5,dark=uStyle>1.5; if(ice){ cu*=.25; if(A.w<.5) len*=1.04+.10*sin(B.w*40.); } vec2 f=vec2(cos(th),sin(th)),pe=vec2(-f.y,f.x);
    q+=len*(f*u+pe*cu*u*u); if(dark&&A.w<1.5) q-=len*pe*u*u*u*(.12+.34*smoothstep(1.,3.,w))*mix(.5,1.,fan); float x=q.x; dir=vec3(normalize(f+pe*2.*cu*u),0.);
    p=vec3(q,A.w*.07-.1+P3.x*x*.16*(1.+u*.4)-x*x*.006+.03*w+u*len*.03);
    p.x*=side; dir.x*=side; nrm=normalize(vec3(-side*.25,.15,1.));
  } else if(kind<1.5){ // breast and belly
    float v=A.z,x=A.w*sqrt(max(0.,1.-v*v)); p=vec3(x*1.55,v*2.5-.35,1.1*sqrt(max(0.,1.-v*v*.8-A.w*A.w*.7))); dir=normalize(vec3(x*.62,-1.,.16)); p+=dir*B.x*u+vec3(0,0,.12*u); nrm=normalize(vec3(x*.8,.2,1.));
  } else if(kind<2.5){ // neck
    vec4 P2=pose(t-.06,2); float v=A.z; vec3 T=neckT(v,P2.z),R=normalize(cross(T,vec3(0,0,1))); float r=mix(1.02,.42,smoothstep(0.,.75,v)); p=neck(v,P2.z)+R*A.w*r+vec3(0,0,.5*(1.-A.w*A.w)); dir=normalize(-T+R*A.w*(.55+.5*u)+.05*sin(uFlow*3.+B.w*9.+u*3.)*R); p+=dir*B.x*u; nrm=normalize(R*A.w+vec3(0,0,1));
  } else if(kind<3.5){ // tail
    pose(t,2); float dv=gDive; float sway=sin(u*4.2-uFlow*1.5+B.w*6.283)*u*(.5+.9*u)+.5*sin(uFlow*.9+B.w*3.)*u; float L=B.x*uTail; float th=B.z*(.75+.25*u)*(1.-.62*dv);
    if(uStyle>1.5){ sway=sway*1.3+(sin(u*8.5-uFlow*2.1+B.w*31.)*1.15+sin(u*15.-uFlow*2.8+B.w*17.)*.4)*u; th*=1.12; } else if(uStyle>.5) sway=sway*.7+sin(u*5.+A.z*2.-uFlow*.9)*.9*u;
    vec2 f=vec2(sin(th),-cos(th)); p=vec3(A.z*.75,-2.1,.1)+vec3(f*L*u,0.)+vec3(f.y,-f.x,0.)*-sway*.9+vec3(side*u*u*u*L*.26,u*u*u*L*(uStyle>1.5?.16:.09),0.)*(1.-.8*dv)+vec3(0,0,u*u*2.4*B.w); dir=normalize(vec3(f+vec2(side*u*u*.8,u*u*.27),0.)+vec3(f.y,-f.x,0.)*-cos(u*4.2-uFlow*1.5+B.w*6.283)*.25*u);
  } else if(kind<4.5){ // crest
    vec4 P2=pose(t-u*.05,2); vec3 h=neck(1.,P2.z); float th=B.z+.12*sin(uFlow*2.6+u*3.+B.w*5.)*u-1.05*u*u, Lc=B.x; vec2 bs=vec2(mix(-.55,.42,A.z),mix(1.86,1.15,A.z));
    if(uStyle>1.5){ th=mix(.62,-.02,A.z)+.35*u-.9*u*u*A.z; Lc*=1.1; } else if(uStyle>.5){ th=mix(2.05,-.02,A.z); Lc=2.1+1.9*sin(A.z*3.1)*(.75+.5*fract(A.w*.5)*2.)*.7; bs=vec2(mix(-.75,.75,A.z),mix(1.55,.75,A.z)+.35*sin(A.z*3.1)); }
    vec2 f=vec2(cos(th),sin(th)); vec2 q=bs+f*Lc*u; float nd=nodding(P2)-.16*P2.w; q=mat2(cos(nd),sin(nd),-sin(nd),cos(nd))*q; p=h+vec3(q,-.05); dir=vec3(f,0.);
  } else if(kind>6.5){ // loose feathers, floating down after the blast
    float a=max(0.,t-u*.10-5.42),sd=B.w; float th=B.z+.7*sin(a*2.2+sd*20.)+u*.5*sin(a*2.2+sd*20.-.8); dir=vec3(cos(th),sin(th)*.75,.35*sin(sd*40.+a)); p=vec3(w,A.w,side)+vec3(sin(a*2.2+sd*20.)*.9*(.5+sd),-(1.-exp(-a*3.))*.6-a*(1.0+.7*sd),0.)+vec3(w,A.w-4.,0.)*-.75*exp(-a*3.2); p+=dir*B.x*(u-.5); nrm=normalize(vec3(.3*sin(a+sd*9.),.25,1.)); p.y=.05+.5*(p.y+sqrt(p.y*p.y+.05)); return;
  } else { // the hot shape under the neck feathers, and under the breast
    if(kind<5.5){ vec4 P2=pose(t,2); p=neck(u,P2.z); dir=neckT(u,P2.z); } else { p=vec3(0.,1.9-u*4.6,.2); dir=vec3(0,-1,0); }
  }
  float lagT = kind>2.5&&kind<3.5 ? u*.5 : kind<.5 ? u*.05 : 0.; if(kind>2.5&&kind<3.5) lagT*=uStyle>1.5?.08+.92*smoothstep(1.9,3.1,t):1.; lagT*=1.-.35*smoothstep(4.6,5.1,t); vec4 P0=pose(ago(t,lagT),0),P2=pose(ago(t,lagT),2);
  p=place(p,P0,P2); float c=cos(P2.x),s=sin(P2.x); dir.yz=vec2(dir.y*c-dir.z*s,dir.y*s+dir.z*c); nrm.yz=vec2(nrm.y*c-nrm.z*s,nrm.y*s+nrm.z*c);
  float fl=.2+.15*B.w,d=p.y-fl; p.y=fl+.5*(d+sqrt(d*d+.5)); if(kind>2.5&&kind<3.5) { float k=1.-exp(-max(0.,1.2-d)*.32); p.z+=4.2*k; p.x+=side*k*1.5*abs(A.z); }
}
`;
