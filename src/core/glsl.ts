import { WIN, BLIND, CURTAIN_EDGE, ROOM } from './layout';

const f = (n: number) => n.toFixed(5);

export const NOISE = /* glsl */ `
float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;

/**
 * KEY LIGHT
 * Matahari (atau bulan) yang masuk lewat jendela. Bukaan jendela, rangka, kisi blinds, dan tirai
 * dihitung analitik dengan penumbra yang melebar sesuai jarak; daun diambil dari gobo yang
 * dirender dari sudut matahari; benda di ruangan memakai shadow map + PCSS.
 * Dipakai oleh material, god rays, debu, dan uap sekaligus, jadi semuanya selalu sinkron.
 */
export const KEYLIGHT = /* glsl */ `
#ifndef KEYLIGHT_DEF
#define KEYLIGHT_DEF
uniform float uTime; uniform float uGust;
uniform vec3 uSunDir; uniform vec3 uSunColor;
uniform sampler2D uGobo; uniform mat4 uGoboMat;
uniform highp sampler2D uSunDepth; uniform mat4 uSunMat;
uniform vec2 uBlind; uniform float uWet; uniform int uTaps;
float kHash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float kNoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(kHash(i),kHash(i+vec2(1,0)),f.x),mix(kHash(i+vec2(0,1)),kHash(i+vec2(1,1)),f.x),f.y); }

float kBand(float v,float a,float b,float s){ return smoothstep(a-s,a+s,v)*(1.-smoothstep(b-s,b+s,v)); }
float kSlatI(float x,float d){ return floor(x)*d+min(fract(x),d); }

vec3 keyWindow(vec3 P, float veil){
  float sx=-uSunDir.x;
  if(P.x<0.||sx<.02) return vec3(0.);
  float t=P.x/sx;
  vec3 W=P+uSunDir*t;
  float pen=.003+t*.0075;
  float m=kBand(W.z,${f(WIN.z0)},${f(WIN.z1)},pen)*kBand(W.y,${f(WIN.y0)},${f(WIN.y1)},pen);
  if(m<=.0005) return vec3(0.);
  m*=1.-kBand(W.y,${f(WIN.rail - 0.026)},${f(WIN.rail + 0.026)},pen);
  float t2=(P.x-${f(BLIND.x)})/sx;
  if(t2>0.){
    float y2=P.y+uSunDir.y*t2;
    float e=atan(uSunDir.y,sx);
    float cover=abs(sin(uBlind.x+e))/cos(e)*${f(BLIND.width / BLIND.pitch)}+.05;
    float open=clamp(1.-cover,0.,1.);
    float b=max(t2*.0125/${f(BLIND.pitch)},.05)+(1.-veil)*1.15; /* kain menyebarkan cahaya, garis blinds melebur */
    float q=(y2-${f(WIN.y0)})/${f(BLIND.pitch)}+open*.5;
    float s=(kSlatI(q+b*.5,open)-kSlatI(q-b*.5,open))/b;
    s+=(1.-open)*.05;
    float yb=mix(${f(WIN.y1)},${f(WIN.y0)},uBlind.y);
    m*=mix(1.,s,smoothstep(yb-pen,yb+pen,y2));
  }
  float cz=${f(CURTAIN_EDGE)}+.02*sin(W.y*4.+uTime*.7)*(.4+uGust);
  m*=mix(1.,mix(.26,1.,smoothstep(cz-pen-.012,cz+pen+.012,W.z)),veil);
  /* air yang mengalir di kaca membelokkan cahaya: urat terang-gelap yang turun di dinding */
  if(uWet>.01){
    float r=kNoise(vec2(W.z*34.+kNoise(vec2(W.z*5.,W.y*4.))*2.2,W.y*6.5+uTime*.55))*.65+kNoise(vec2(W.z*71.,W.y*13.+uTime*1.1))*.35;
    m*=mix(1.,.45+1.5*smoothstep(.38,.8,r),uWet*.75*exp(-t*.22));
  }
  vec2 guv=(uGoboMat*vec4(P,1.)).xy*.5+.5;
  vec3 g=textureLod(uGobo,guv,clamp(log2(1.+t*.9),0.,4.)).rgb;
  return m*g;
}

float keyTap(vec3 P){
  vec3 s=(uSunMat*vec4(P,1.)).xyz*.5+.5;
  if(any(lessThan(s.xy,vec2(0.)))||any(greaterThan(s.xy,vec2(1.)))) return 1.;
  return step(s.z-.0012,textureLod(uSunDepth,s.xy,0.).r);
}
#define SUN_SPAN 3.6
#define SUN_DEPTH 7.0
float keyShadow(vec3 P,vec3 N,float rnd){
  vec3 s=(uSunMat*vec4(P+N*.004,1.)).xyz*.5+.5;
  if(any(lessThan(s.xy,vec2(0.)))||any(greaterThan(s.xy,vec2(1.)))) return 1.;
  float z=s.z-.0005, bl=0., bn=0., a=rnd*6.2831853;
  int nb=max(uTaps/2,8);
  for(int i=0;i<nb;i++){
    float r=sqrt((float(i)+.5)/float(nb))*.045/SUN_SPAN; float th=a+float(i)*2.39996;
    float d=textureLod(uSunDepth,s.xy+r*vec2(cos(th),sin(th)),0.).r;
    if(d<z){ bl+=d; bn+=1.; }
  }
  if(bn<.5) return 1.;
  float w=clamp((z-bl/bn)*SUN_DEPTH*.012*clamp(float(uTaps)/14.,.5,1.),.0012,.05)/SUN_SPAN, sh=0.;
  for(int i=0;i<uTaps;i++){
    float r=sqrt((float(i)+.5)/float(uTaps))*w; float th=a+float(i)*2.39996;
    sh+=step(z,textureLod(uSunDepth,s.xy+r*vec2(cos(th),sin(th)),0.).r);
  }
  return sh/float(uTaps);
}
#endif
`;

/** Refleksi dari cubemap ruangan dengan koreksi paralaks berbentuk kotak. */
export const PROBE = /* glsl */ `
uniform samplerCube uProbe; uniform vec3 uProbePos;
vec3 probeReflect(vec3 P,vec3 R,float lod){
  vec3 mx=vec3(${f(ROOM.w)},${f(ROOM.h)},${f(ROOM.d)});
  vec3 a=(mx-P)/R,b=(-P)/R,c=max(a,b);
  vec3 H=P+R*min(min(c.x,c.y),c.z)-uProbePos;
  return textureLod(uProbe,vec3(H.x,H.yz),lod).rgb;
}
`;
