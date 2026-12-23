import * as THREE from 'three';
import { G } from '../../core/globals';
import { HASH } from '../umum';

/** Ukuran tenda, meter: setengah lebar di tanah, tinggi puncak, bidang pintu, dinding belakang, dan muka air danau. Mata penonton di sekitar (-0.1, 0.72, 0.95), memandang ke -z. */
export const T = { W: 1.22, H: 1.78, zf: -1.15, zb: 1.55, air: -0.42 };
/** Kelompok lampu tumblr yang menerangi benda; bintik di kain memakai peta cahaya tersendiri. */
export const LAMPS = 8;
/** Benda yang ikut tercermin di danau. */
export const PANTUL = 1;

const V4 = () => new THREE.Vector4(), RGB = (r = 0, g = 0, b = 0) => ({ value: new THREE.Color(r, g, b) });
/** Uniform bersama tenda; warnanya diisi waktu.ts menurut jam. */
export const U = {
  uTime: G.uTime, uGust: G.uGust, uRes: G.uRes,
  /** Langit di cakrawala dan di atas kepala, gunung, kabut danau, dan rata-rata pemandangan yang masuk lewat pintu. */
  uLgtA: RGB(), uLgtB: RGB(), uGunung: RGB(), uKabut: RGB(), uKabutK: { value: 0.02 }, uLuar: RGB(), uMalam: { value: 0 },
  /** Matahari, atau bulan di malam hari. */
  uSurya: RGB(), uSuryaArah: { value: new THREE.Vector3(0.25, 0.24, -0.93) },
  /** Rata-rata terang kain kiri, kanan, depan, dan lantai: cahaya baur di dalam tenda. */
  uKainL: RGB(), uKainR: RGB(), uKainD: RGB(), uLantai: RGB(),
  uLampu: { value: Array.from({ length: LAMPS }, V4) }, uLampuWarna: RGB(1, 0.5, 0.17), uLampuPeta: { value: null as THREE.Texture | null },
  uApi: { value: new THREE.Vector4(-0.42, 0.34, -3.9, 0) }, uApiWarna: RGB(1, 0.40, 0.10),
  uLayarPos: { value: new THREE.Vector3() }, uLayarNor: { value: new THREE.Vector3(0, 0, 1) }, uLayarWarna: RGB(),
  /** Tepi kiri dan kanan bukaan pintu menurut tinggi, dan sudut-sudutnya sebagai bidang cahaya. */
  uCelah: { value: null as THREE.Texture | null }, uPoli: { value: Array.from({ length: 5 }, () => new THREE.Vector3(0, 0, T.zf)) }, uBuka: { value: 0 },
  /** Dua pohon terdekat; siluet yang sama dipakai untuk gambar, bayangan di kain, dan berkas cahaya. */
  uCemara: { value: null as THREE.Texture | null }, uCemaraN: { value: null as THREE.Texture | null }, uPohon: { value: [V4(), V4()] }, uPohonUV: { value: [V4(), V4()] },
  /** Banyaknya lapis kain pintu di tiap titik (R kiri, G kanan), dan tinggi selimut serta peti untuk menghentikan berkas cahaya. */
  uLapis: { value: null as THREE.Texture | null }, uTinggi: { value: null as THREE.Texture | null },
  uAcak: { value: null as THREE.Texture | null },
  uPantul: { value: null as THREE.Texture | null }, uPantulVP: { value: new THREE.Matrix4() }, uSinar: { value: null as THREE.Texture | null },
};

const f = (n: number) => `(${n.toFixed(4)})`;
/** Tinggi tanah tempat pohon berdiri. */
export const DASAR = -0.62;

/** Pintu, bayangan pohon, api, dan kabut. Semua bagian memakai fungsi yang sama, jadi cahayanya selalu cocok satu sama lain. */
export const CAHAYA = /* glsl */ `
#define TW ${f(T.W)}
#define TH ${f(T.H)}
#define ZF ${f(T.zf)}
uniform float uTime,uGust,uKabutK,uMalam,uBuka; uniform vec3 uLgtA,uLgtB,uKabut,uLuar,uSurya,uSuryaArah,uKainL,uKainR,uKainD,uLantai,uLampuWarna,uApiWarna,uLayarPos,uLayarNor,uLayarWarna;
uniform vec4 uApi,uLampu[${LAMPS}],uPohon[2],uPohonUV[2]; uniform sampler2D uCelah,uCemaraN,uLampuPeta,uAcak; uniform vec3 uPoli[5];
/* 1 di dalam bukaan pintu, 0 di kain; s = lembut tepinya */
float celah(vec2 p,float s){ vec2 e=textureLod(uCelah,vec2(clamp(p.y/TH,0.,1.),.5),0.).xy; return smoothstep(-s,s,p.x-e.x)*smoothstep(-s,s,e.y-p.x)*smoothstep(-s,s,p.y)*smoothstep(.0,.07,e.y-e.x); }
/* dahan mengayun pelan bersama angin */
vec2 ayun(vec2 q,float b){ float t=uTime; return vec2(q.y*q.y*(.0035+.011*uGust)*(sin(t*.62+b)*.6+sin(t*1.17+b*2.+q.y*5.)*.4)+q.y*(.0012+.0040*uGust)*sin(t*1.9+q.y*23.+q.x*9.+b),q.y*(.0006+.0022*uGust)*sin(t*1.5+q.x*17.+b)); }
/* cahaya matahari yang lolos di sela dahan sampai ke titik P */
float bayang(vec3 P,float lod){ float a=0.; for(int i=0;i<2;i++){ vec4 g=uPohon[i]; float t=(g.y-P.z)/min(uSuryaArah.z,-.05); vec3 h=P+uSuryaArah*t; vec2 q=vec2((h.x-g.x)/g.z+.5,(h.y-${f(DASAR)})/g.w); if(q.x<.0||q.x>1.||q.y>1.) continue; q=clamp(q+ayun(q,float(i)*2.3),0.,1.); vec4 r=uPohonUV[i]; a=max(a,textureLod(uCemaraN,r.xy+q*r.zw,lod).b); } return 1.-.96*smoothstep(.04,.92,a); }
/* matahari yang masuk lewat pintu */
float suryaMasuk(vec3 P,float lod){ float t=(ZF-P.z)/min(uSuryaArah.z,-.05); vec2 h=P.xy+uSuryaArah.xy*t; float m=celah(h,.010+.012*t); return m>.002?m*bayang(P,lod):0.; }
vec3 api(vec3 P){ vec3 v=uApi.xyz-P; float m=1.; if(P.z>ZF){ float t=(ZF-P.z)/v.z; m=celah(P.xy+v.xy*t,.03+.10*(P.z-ZF)); } return uApiWarna*uApi.w*m/(dot(v,v)+.05); }
vec3 kabuti(vec3 c,vec3 P,float k){ vec3 d=P-cameraPosition; float l=length(d),y=max(P.y+.42,0.),F=1.-exp(-max(l-3.5,0.)*uKabutK*k*(.25+.75*exp(-y*.17))); d/=l; float s=max(dot(d,uSuryaArah),0.); return mix(c,uKabut+uSurya*(.045*s*s*s+.10*pow(s,24.)),F); }
vec3 sisi(vec3 a,vec3 b){ float x=dot(a,b),y=abs(x),v=(.8543985+(.4965155+.0145206*y)*y)/(3.4175940+(4.1616724+y)*y); return cross(a,b)*(x>0.?v:.5*inversesqrt(max(1.-x*x,1e-7))-v); }
vec3 bidangPintu(vec3 P){ P.z=max(P.z,ZF+.03); vec3 a=normalize(uPoli[0]-P),b=normalize(uPoli[1]-P),c=normalize(uPoli[2]-P),d=normalize(uPoli[3]-P),e=normalize(uPoli[4]-P); vec3 F=sisi(a,b)+sisi(b,c)+sisi(c,d)+sisi(d,e)+sisi(e,a); return F.z>0.?-F:F; }
/* cahaya baur dari kain di sekeliling, menurut arah hadap N */
vec3 baur(vec3 P,vec3 N){ float l=.5+.5*dot(N,vec3(-.825,.565,0.)),r=.5+.5*dot(N,vec3(.825,.565,0.)),d=.5-.5*N.z,b=.5-.5*N.y; float x=clamp(P.x/TW,-1.,1.)*.35; return uKainL*l*l*(1.-x)+uKainR*r*r*(1.+x)+uKainD*d*d*.7*smoothstep(1.6,-1.1,P.z)+uLantai*b*b; }
`;

/** Penerangan satu titik permukaan di dalam tenda. */
export const TERANG = /* glsl */ `
uniform sampler2D uTinggi;
/* bayangan peti dan selimut dari matahari: menyusuri arah sinar di atas peta tingginya */
float teduh(vec3 P){ float m=1.; for(int i=1;i<=7;i++){ vec3 q=P+uSuryaArah*(.03+.085*float(i)); float h=textureLod(uTinggi,vec2((q.x+TW)/(2.*TW),(q.z-ZF)/2.8),0.).r*.6375; m=min(m,smoothstep(-.035-.004*float(i),.012,q.y-h)); } return m; }
vec3 terangi(vec3 P,vec3 N,vec3 V,vec3 alb,float kasar,float tembus,float ao){
  vec3 F=bidangPintu(P); float l=length(F),fn=dot(F,N); vec3 E=uLuar*(max((l*l+fn)/(l+1.),0.)+tembus*max((l*l-fn)/(l+1.),0.))*ao; E+=baur(P,N)*ao;
  vec3 R=reflect(-V,N); float fr=pow(1.-clamp(dot(N,V),0.,1.),5.),Fs=.04+(max(1.-kasar,.04)-.04)*fr,r2=max(kasar*kasar,.003),pw=min(2./(r2*r2),4000.); vec3 S=baur(P,R)*Fs*ao;
  for(int i=0;i<${LAMPS};i++){ vec4 q=uLampu[i]; vec3 v=q.xyz-P; float d2=dot(v,v)+.02,e=q.w/d2; v*=inversesqrt(d2); float nl=dot(N,v); E+=uLampuWarna*e*(max(nl,0.)+tembus*max(-nl,0.))*mix(ao,1.,.4); S+=uLampuWarna*Fs*min(e*(pw+2.)*.10*pow(max(dot(R,v),0.),pw),6.)*step(0.,nl); }
  vec3 v=uLayarPos-P; float d2=dot(v,v); v*=inversesqrt(d2); float muka=max(dot(-v,uLayarNor),0.); if(muka>0.) E+=uLayarWarna*muka*smoothstep(0.,.3,muka)*max(dot(N,v),0.)/(d2+.03);
  float nk=dot(N,uSuryaArah),sm=suryaMasuk(P,2.6); if(sm>0.){ vec3 s=uSurya*sm*teduh(P); E+=s*(max(nk,0.)+tembus*max(-nk,0.)); S+=s*Fs*min(pow(max(dot(R,uSuryaArah),0.),max(pw*.4,6.))*(pw*.4+2.)*.12,5.); }
  if(uApi.w>.0){ vec3 a=api(P),k=normalize(uApi.xyz-P); E+=a*(max(dot(N,k),0.)+tembus*max(-dot(N,k),0.)); S+=a*Fs*pow(max(dot(R,k),0.),max(pw*.3,5.))*2.; }
  return alb*E*(.3+.7*ao)+S;
}`;

/** Penerangan benda di luar tenda: langit, matahari di sela dahan, dan api unggun. */
export const TERANG_LUAR = /* glsl */ `
vec3 terangLuar(vec3 P,vec3 N,vec3 alb,float tembus,float ao,float lod){
  vec3 E=mix(uLgtA*.42+uKabut*.18,uLgtB*.75+uLgtA*.25,clamp(N.y*.5+.5,0.,1.))*ao; float nk=dot(N,uSuryaArah); E+=uSurya*bayang(P,lod)*(max(nk,0.)+tembus*max(-nk,0.));
  vec3 v=uApi.xyz-P; float d2=dot(v,v)+.02; v*=inversesqrt(d2); float na=dot(N,v); E+=uApiWarna*uApi.w/(d2+.05)*(max(na*.8+.2,0.)+tembus*max(-na,0.)); return alb*E; }`;
export { HASH };

/** Derau ubin 256x256: R dan G awan halus, B butir kasar, A butir rapat. Dipakai langit, kabut, riak air, dan api. */
export function derau() {
  const N = 256, d = new Uint8Array(N * N * 4), h = (x: number, y: number, s: number) => { const a = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return a - Math.floor(a); };
  const vn = (x: number, y: number, p: number, s: number) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const q = (a: number, b: number) => h(((a % p) + p) % p, ((b % p) + p) % p, s); return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = (y * N + x) * 4, f = (p0: number, o: number, s: number) => { let a = 0.5, r = 0, n = 0, p = p0; for (let i = 0; i < o; i++) { r += a * vn((x / N) * p, (y / N) * p, p, s + i); n += a; a *= 0.5; p *= 2; } return r / n; };
    d[k] = f(4, 5, 1) * 255; d[k + 1] = f(4, 5, 31) * 255; d[k + 2] = f(16, 3, 7) * 255; d[k + 3] = f(64, 2, 3) * 255;
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
