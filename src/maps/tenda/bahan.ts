import * as THREE from 'three';
import { CAMPUR, TUTUP } from '../umum';
import { CAHAYA, HASH, TERANG, TERANG_LUAR, U } from './cahaya';

export interface Bahan {
  map?: THREE.Texture | null; nor?: THREE.Texture | null; rgh?: THREE.Texture | null;
  /** Peta kain: RG arah permukaan, B terang benang. */
  kain?: THREE.Texture; ulang?: number;
  warna?: THREE.ColorRepresentation; kasar?: number; /** 0..1 cahaya yang menembus dari belakang */ tembus?: number;
  sisi?: THREE.Side; lubang?: boolean; /** Benda di luar tenda. */ luar?: boolean; tembusPandang?: boolean;
  verPars?: string; ver?: string; fragPars?: string; frag?: string; akhir?: string; uniforms?: Record<string, THREE.IUniform>;
}
/** Satu shader untuk benda padat di dalam dan di luar tenda. */
export function bahan(o: Bahan = {}) {
  const def: Record<string, string> = {}; if (o.map) def.ADA_MAP = ''; if (o.nor) def.ADA_NOR = ''; if (o.rgh) def.ADA_RGH = ''; if (o.kain) def.ADA_KAIN = ''; if (o.lubang) def.LUBANG = '';
  return new THREE.ShaderMaterial({
    ...(o.tembusPandang ? CAMPUR : TUTUP), side: o.sisi ?? THREE.FrontSide, alphaToCoverage: !!o.lubang, defines: def,
    uniforms: { ...U, tMap: { value: o.map ?? null }, tNor: { value: o.nor ?? null }, tRgh: { value: o.rgh ?? null }, tKain: { value: o.kain ?? null }, uUlang: { value: o.ulang ?? 1 }, uWarna: { value: new THREE.Color(o.warna ?? 0xffffff) }, uPar: { value: new THREE.Vector2(o.kasar ?? 0.8, o.tembus ?? 0) }, ...o.uniforms },
    vertexShader: `${HASH}${CAHAYA} varying vec3 vW,vN,vL; varying vec2 vT; varying float vId; ${o.verPars ?? ''}
      void main(){ vT=uv; vL=position; vId=.5; vec3 p=position,n=normal;
        #ifdef USE_INSTANCING
          mat4 M=modelMatrix*instanceMatrix; vId=fract(sin(dot(instanceMatrix[3].xyz,vec3(12.9898,78.233,37.719)))*43758.5453);
        #else
          mat4 M=modelMatrix;
        #endif
        vec4 w=M*vec4(p,1.); vec3 nn=mat3(M)*n; ${o.ver ?? ''} vW=w.xyz; vN=normalize(nn); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `${HASH}${CAHAYA}${o.luar ? TERANG_LUAR : TERANG} uniform sampler2D tMap,tNor,tRgh,tKain; uniform float uUlang; uniform vec3 uWarna; uniform vec2 uPar; varying vec3 vW,vN,vL; varying vec2 vT; varying float vId; ${o.fragPars ?? ''}
      vec3 petaNormal(vec3 N,vec2 m,float k){ vec3 a=dFdx(vW),b=dFdy(vW); vec2 s=dFdx(vT),t=dFdy(vT); vec3 q=cross(b,N),r=cross(N,a),T=q*s.x+r*t.x,B=q*s.y+r*t.y; float i=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-12)); return normalize(T*i*m.x*k+B*i*m.y*k+N*sqrt(max(1.-dot(m,m),.09))); }
      void main(){
        vec3 alb=uWarna; float kasar=uPar.x,tembus=uPar.y,ao=1.,alfa=1.,benang=1.; vec3 nyala=vec3(0.),N=normalize(vN)*(gl_FrontFacing?1.:-1.),V=normalize(cameraPosition-vW);
        #ifdef ADA_MAP
          vec4 tx=texture2D(tMap,vT); alb*=tx.rgb;
          #ifdef LUBANG
            alfa=smoothstep(.30,.30+max(fwidth(tx.a),.10),tx.a); if(alfa<.02) discard;
          #endif
        #endif
        #ifdef ADA_RGH
          kasar*=texture2D(tRgh,vT).g;
        #endif
        #ifdef ADA_NOR
          N=petaNormal(N,texture2D(tNor,vT).xy*2.-1.,1.);
        #endif
        #ifdef ADA_KAIN
          vec3 kn=texture2D(tKain,vT*uUlang).xyz; benang=kn.z*2.; N=petaNormal(N,kn.xy*2.-1.,1.); alb*=benang;
        #endif
        ${o.frag ?? ''}
        vec3 col=${o.luar ? 'kabuti(terangLuar(vW,N,alb,tembus,ao,2.),vW,1.)' : 'terangi(vW,N,V,alb,clamp(kasar,.04,1.),tembus,ao)'}+nyala;
        ${o.akhir ?? ''}
        gl_FragColor=vec4(col,alfa); }`,
  });
}
