import * as THREE from 'three';
import { G } from '../../core/globals';

/** Ukuran teras, meter. Mata penonton di sekitar (0, 1.2, 0.4), memandang ke -z. */
export const T = {
  wall: -0.92, rail: 0.86, eave: 1.08, far: -3.72, eaveFar: -3.98, back: 1.4, ceil: 2.7, railTop: 0.98,
  door: { z0: -2.16, z1: -0.95, y0: 0.05, y1: 2.3 },
};
/** Jumlah lampu gantung; semuanya dihitung shader sebagai lampu titik. */
export const LAMPS = 9;

/** Uniform bersama teras. */
export const U = {
  uTime: G.uTime, uGust: G.uGust, uRes: G.uRes,
  uLangit: { value: null as THREE.Texture | null },
  uHutan: { value: null as THREE.Texture | null },
  /** Warna hutan, langit, kabut, dan matahari menurut jam; diisi oleh waktu.ts. */
  uHutA: { value: new THREE.Color() }, uHutB: { value: new THREE.Color() }, uHutM: { value: 0.34 }, uLgtA: { value: new THREE.Color() }, uLgtB: { value: new THREE.Color() },
  uKabut: { value: new THREE.Color() }, uKabutK: { value: 0.28 }, uSurya: { value: new THREE.Color(0, 0, 0) }, uSuryaArah: { value: new THREE.Vector3(0.4, 0.4, -0.8) }, uMalam: { value: 1 },
  /** Cahaya dari dalam rumah. */
  uHangat: { value: new THREE.Color(2.0, 0.80, 0.165) },
  uLampu: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, 2, -3, 0)) },
  uLampuWarna: { value: new THREE.Color(1, 0.55, 0.2) },
  uLayarPos: { value: new THREE.Vector3() }, uLayarNor: { value: new THREE.Vector3(0, 0, 1) }, uLayarWarna: { value: new THREE.Color(0, 0, 0) },
  /** Terang kilat di balik awan. */
  uKilat: { value: 0 },
  uHujan: { value: 0.75 },
  /** Hutan dan langit yang sudah dihitung di gambar kecil. */
  uLatar: { value: null as THREE.Texture | null },
  uPantul: { value: null as THREE.Texture | null }, uPantulVP: { value: new THREE.Matrix4() },
};

const f = (n: number) => `(${n.toFixed(4)})`;
const D = T.door;

export const HASH = /* glsl */ `
float hash11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }`;

/** Pemandangan luar dan ruang teras sebagai satu fungsi "warna ke arah d dari titik P". */
export const DUNIA = /* glsl */ `
#ifndef DUNIA_DEF
#define DUNIA_DEF
uniform sampler2D uLangit; uniform float uHutM,uTime,uGust,uHujan; uniform vec3 uHutA,uHutB,uLgtA,uLgtB; uniform vec3 uHangat; uniform float uKilat;
vec3 buka(vec3 y){ y=pow(y,vec3(2.2)); return y/max(1.02-y,.02); }
/* foto siang yang diwarnai ulang menurut jam */
vec3 warnai(vec3 c){ float l=dot(c,vec3(.3,.58,.12)); return mix(l*uHutA,c*uHutB,uHutM); }
vec2 arahUV(vec3 d){ float e=asin(clamp(d.y,-1.,1.)); e=e>0.?e*(1.+.95*smoothstep(0.,.5,e)):e; return vec2(atan(d.x,-d.z)*.15915494+.372,.485+min(e,1.5)*.31830989); }
vec3 langit(vec3 d,float lod){
  vec3 c=warnai(buka(textureLod(uLangit,arahUV(d),lod).rgb)); float e=d.y,w=lod*.05; c=mix(c,mix(uLgtA,uLgtB,smoothstep(.15,.95,e)),smoothstep(.26-w,.42+w,e)*.85);
  c*=.25+.75*smoothstep(-.7,.05,d.y);
  return c*(1.+uKilat*9.)+uKilat*vec3(.030,.046,.066)*(.4+.6*smoothstep(-.2,.5,d.y));
}
float pita(float v,float a,float b,float s){ return smoothstep(a-s,a+s,v)*(1.-smoothstep(b-s,b+s,v)); }
/* tirai di balik kaca pintu, disinari lampu kamar */
vec3 dalam(float z,float y,float s){
  float a=z*31.+sin(z*7.3)*1.9+sin(y*1.3+z*3.)*.35, fold=.5+.5*sin(a);
  float k=mix(.30+.85*fold*fold,.72,clamp(s*3.,0.,1.));
  float lamp=exp(-dot(vec2(z+1.6,(y-1.42)*.8),vec2(z+1.6,(y-1.42)*.8))*1.1);
  return uHangat*k*(.17+1.02*lamp)*mix(vec3(1.,.86,.72),vec3(1.,1.06,1.25),lamp*.6);
}
vec3 dinding(float z,float y,float s){
  float m=pita(z,${f(D.z0)},${f(D.z1)},s)*pita(y,${f(D.y0)},${f(D.y1)},s);
  float kus=1.-.85*(1.-smoothstep(.03,.03+s+.004,abs(abs(z-${f((D.z0 + D.z1) / 2)})-.0)))*(1.-min(s*4.,1.));
  return mix(uHangat*.012+uLgtA*.012,dalam(z,y,s)*kus,m);
}
vec3 dunia(vec3 P,vec3 d,float lod){
  float s=.012+lod*.10; vec3 c=langit(d,lod);
  if(d.y>.001){ float t=(${f(T.ceil)}-P.y)/d.y; vec3 h=P+d*t; float m=(1.-smoothstep(${f(T.eave)}-s,${f(T.eave)}+s,h.x))*smoothstep(${f(T.eaveFar)}-s,${f(T.eaveFar)}+s,h.z);
    c=mix(c,uLgtA*.022+uHangat*(.006+.030*exp(-abs(h.x+.7)*2.2)*smoothstep(-3.2,-1.8,h.z)),m); }
  else if(d.y<-.001){ float t=P.y/-d.y; vec3 h=P+d*t; float m=(1.-smoothstep(1.-s,1.+s,h.x))*smoothstep(-3.9-s,-3.9+s,h.z);
    c=mix(c,uLgtA*.020+uHangat*.030*exp(-max(h.x+.92,0.)*2.2)*smoothstep(-3.1,-1.9,h.z),m*.94); }
  if(d.x<-.001){ float t=(P.x-${f(T.wall)})/-d.x; vec3 h=P+d*t;
    float m=smoothstep(-3.9-s,-3.9+s,h.z)*(1.-smoothstep(${f(T.ceil)}-s,${f(T.ceil)}+s,h.y))*smoothstep(-s,s,h.y);
    if(m>.001) c=mix(c,dinding(h.z,h.y,s*(.4+t*.35)),m); }
  return c;
}
#endif
`;

/** Penerangan satu titik permukaan. Pintu kaca dihitung sebagai bidang cahaya sungguhan, jadi gradasinya lembut. */
export const TERANG = /* glsl */ `
uniform vec4 uLampu[${LAMPS}]; uniform vec3 uLampuWarna,uLayarPos,uLayarNor,uLayarWarna,uSurya,uSuryaArah;
vec3 sisi(vec3 a,vec3 b){ float x=dot(a,b),y=abs(x),v=(.8543985+(.4965155+.0145206*y)*y)/(3.4175940+(4.1616724+y)*y); return cross(a,b)*(x>0.?v:.5*inversesqrt(max(1.-x*x,1e-7))-v); }
vec3 bidangPintu(vec3 P){
  P.x=max(P.x,${f(T.wall + 0.02)});
  vec3 a=normalize(vec3(${f(T.wall)},${f(D.y0)},${f(D.z0)})-P),b=normalize(vec3(${f(T.wall)},${f(D.y0)},${f(D.z1)})-P),c=normalize(vec3(${f(T.wall)},${f(D.y1)},${f(D.z1)})-P),d=normalize(vec3(${f(T.wall)},${f(D.y1)},${f(D.z0)})-P);
  vec3 F=sisi(a,b)+sisi(b,c)+sisi(c,d)+sisi(d,a); return F.x>0.?-F:F; }
/* cahaya kamar yang memantul berkali-kali di bawah atap */
#define PANTULAN(p) uHangat*.085*(1.-smoothstep(-.6,1.6,p.x))*(1.-.75*smoothstep(-1.9,-3.6,p.z))
/* kilat datang dari luar; atap menghalangi bagian dalam teras */
const vec3 ARAH_KILAT=vec3(.4191,.4989,-.7584);
float terbuka(vec3 P,vec3 k){ float t=(${f(T.ceil)}-P.y)/max(k.y,.02); return max(smoothstep(${f(T.eave - 0.25)},${f(T.eave + 0.15)},P.x+k.x*t),smoothstep(${f(T.eaveFar + 0.3)},${f(T.eaveFar - 0.2)},P.z+k.z*t)); }
vec3 kilat(vec3 P){ return vec3(.62,.80,1.)*uKilat*(.07+.70*terbuka(P,ARAH_KILAT)); }
/* matahari yang sudah tersaring dedaunan: bercak lembut yang ikut bergoyang */
vec3 surya(vec3 P){ vec3 k=uSuryaArah; vec2 q=vec2(dot(P,normalize(vec3(-k.z,0.,k.x))),P.y-dot(P.xz,k.xz)*k.y/max(length(k.xz),.05)); q+=uGust*.05*vec2(sin(uTime*.8+q.y*2.),sin(uTime*.6+q.x*2.));
  float g=vnoise(q*2.1+3.)*.65+vnoise(q*5.3+9.)*.35; return uSurya*terbuka(P,k)*(.12+.88*smoothstep(.40,.66,g)); }
vec3 terangi(vec3 P,vec3 N,vec3 V,vec3 alb,float kasar,float logam,float tembus,float ao){
  vec3 F=bidangPintu(P); float l=length(F),fn=dot(F,N);
  vec3 E=uHangat*1.15*(max((l*l+fn)/(l+1.),0.)+tembus*max((l*l-fn)/(l+1.),0.));
  E+=dunia(P,N,5.)*ao+PANTULAN(P); if(tembus>0.) E+=dunia(P,-N,5.)*tembus*.75*ao;
  vec3 R=reflect(-V,N); float ndv=clamp(dot(N,V),0.,1.),fr=pow(1.-ndv,5.); vec3 F0=mix(vec3(.04),alb,logam),Fs=F0+(max(vec3(1.-kasar),F0)-F0)*fr;
  float r2=max(kasar*kasar,.0025),pw=min(2./(r2*r2),6000.); vec3 S=dunia(P,R,kasar*5.5)*Fs*mix(ao,1.,.3);
  for(int i=0;i<${LAMPS};i++){ vec4 q=uLampu[i]; vec3 v=q.xyz-P; float d2=dot(v,v)+.004,e=q.w/d2-.010; if(e<=0.) continue; /* lampu yang jauh tidak berpengaruh */ v*=inversesqrt(d2); float nl=dot(N,v);
    E+=uLampuWarna*e*(max(nl,0.)+tembus*max(-nl,0.)); S+=uLampuWarna*Fs*min(e*(pw+2.)*.10*pow(max(dot(R,v),0.),pw),14.)*step(0.,nl); }
  vec3 v=uLayarPos-P; float d2=dot(v,v); v*=inversesqrt(d2); float muka=max(dot(-v,uLayarNor),0.); if(muka>0.) E+=uLayarWarna*muka*smoothstep(0.,.3,muka)*max(dot(N,v),0.)/(d2+.03);
  if(uSurya.r>.01){ vec3 k=uSuryaArah,sc=surya(P); E+=sc*(max(dot(N,k),0.)+tembus*max(-dot(N,k),0.)); S+=sc*Fs*min(pow(max(dot(R,k),0.),max(pw*.4,6.))*(pw*.4+2.)*.12,6.); }
  if(uKilat>.001){ vec3 k=ARAH_KILAT,kc=kilat(P); E+=kc*(max(dot(N,k),0.)+tembus*max(-dot(N,k),0.)+.10); S+=kc*Fs*pow(max(dot(R,k),0.),max(pw*.15,8.))*2.; }
  return alb*(1.-logam)*E*(.35+.65*ao)+S;
}
/* Cahaya baur di kedua sisi sehelai daun, dihitung per titik model: segitiga daun lebih kecil dari piksel, jadi menghitungnya per piksel sia-sia. */
void duaSisi(vec3 P,vec3 N,out vec3 D,out vec3 B){
  vec3 F=bidangPintu(P); float l=length(F),fn=dot(F,N); D=uHangat*1.15*max((l*l+fn)/(l+1.),0.); B=uHangat*1.15*max((l*l-fn)/(l+1.),0.);
  D+=dunia(P,N,5.)+PANTULAN(P); B+=dunia(P,-N,5.)*.75;
  for(int i=0;i<${LAMPS};i++){ vec4 q=uLampu[i]; vec3 v=q.xyz-P; float d2=dot(v,v)+.004,nl=dot(N,v)*inversesqrt(d2); vec3 e=uLampuWarna*max(q.w/d2-.010,0.); D+=e*max(nl,0.); B+=e*max(-nl,0.); }
  vec3 v=uLayarPos-P; float d2=dot(v,v); v*=inversesqrt(d2); float muka=max(dot(-v,uLayarNor),0.); D+=uLayarWarna*muka*smoothstep(0.,.3,muka)*max(dot(N,v),0.)/(d2+.03);
  if(uSurya.r>.01){ vec3 sc=surya(P); float k=dot(N,uSuryaArah); D+=sc*max(k,0.); B+=sc*max(-k,0.); }
  if(uKilat>.001){ vec3 kc=kilat(P); float k=dot(N,ARAH_KILAT); D+=kc*(max(k,0.)+.10); B+=kc*(max(-k,0.)+.10); }
}`;
