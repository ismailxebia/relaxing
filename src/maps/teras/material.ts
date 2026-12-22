import * as THREE from 'three';
import { DUNIA, HASH, TERANG, U } from './light';

export interface Bahan {
  map?: THREE.Texture | null; nor?: THREE.Texture | null; rgh?: THREE.Texture | null;
  warna?: THREE.ColorRepresentation; kasar?: number; logam?: number;
  /** 0..1 cahaya yang menembus dari belakang (daun, kain). */
  tembus?: number;
  /** Daun dari tekstur berlubang. */
  lubang?: boolean;
  /** 0..1 seberapa basah: lebih gelap, mengilap, dan berbutir air. */
  basah?: number;
  sisi?: THREE.Side;
  /** Potongan GLSL: menggeser titik `w` (dunia), mengubah warna, dsb. */
  verPars?: string; ver?: string; fragPars?: string; frag?: string; akhir?: string;
  uniforms?: Record<string, THREE.IUniform>;
  defines?: Record<string, string>;
  tembusPandang?: boolean;
  /** Cahaya dihitung per titik model; untuk daun dan bunga. */
  titik?: boolean;
}

/** Alpha kanvas = 1 di mana-mana kecuali lubang layar laptop, jadi benda biasa tidak boleh menyentuhnya. */
export const TUTUP = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
export const CAMPUR = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
export const TAMBAH = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;

/** Satu shader untuk hampir semua benda di teras. */
export function bahan(o: Bahan = {}) {
  const c = new THREE.Color(o.warna ?? 0xffffff), def: Record<string, string> = { ...o.defines };
  if (o.map) def.ADA_MAP = ''; if (o.nor) def.ADA_NOR = ''; if (o.rgh) def.ADA_RGH = ''; if (o.lubang) def.LUBANG = ''; if (o.titik) def.TITIK = '';
  return new THREE.ShaderMaterial({
    ...(o.tembusPandang ? CAMPUR : TUTUP), side: o.sisi ?? THREE.FrontSide, alphaToCoverage: !!o.lubang, defines: def,
    uniforms: { ...U, tMap: { value: o.map ?? null }, tNor: { value: o.nor ?? null }, tRgh: { value: o.rgh ?? null }, uWarna: { value: c }, uPar: { value: new THREE.Vector4(o.kasar ?? 0.7, o.logam ?? 0, o.tembus ?? 0, o.basah ?? 0) }, ...o.uniforms },
    vertexShader: `${o.titik ? '' : 'uniform float uTime,uGust,uHujan;'} varying vec3 vW,vN,vL; varying vec2 vT; varying float vId; ${HASH} ${o.titik ? DUNIA + TERANG + 'varying vec3 vD,vB;' : ''} ${o.verPars ?? ''}
      void main(){ vT=uv; vL=position; vId=.5; vec3 p=position,n=normal;
        #ifdef USE_INSTANCING
          mat4 M=modelMatrix*instanceMatrix; vId=fract(sin(dot(instanceMatrix[3].xyz,vec3(12.9898,78.233,37.719)))*43758.5453);
        #else
          mat4 M=modelMatrix;
        #endif
        vec4 w=M*vec4(p,1.); vec3 nn=mat3(M)*n; ${o.ver ?? ''}
        vW=w.xyz; vN=normalize(nn);
        #ifdef TITIK
          duaSisi(vW,vN,vD,vB);
        #endif
        gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `${HASH}${DUNIA}${TERANG} uniform sampler2D tMap,tNor,tRgh; uniform vec3 uWarna; uniform vec4 uPar; varying vec3 vW,vN,vL; varying vec2 vT; varying float vId; ${o.titik ? 'varying vec3 vD,vB;' : ''} ${o.fragPars ?? ''}
      vec3 petaNormal(vec3 N,vec3 m){ vec3 a=dFdx(vW),b=dFdy(vW); vec2 s=dFdx(vT),t=dFdy(vT); vec3 q=cross(b,N),r=cross(N,a); vec3 T=q*s.x+r*t.x,B=q*s.y+r*t.y; float k=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-12)); return normalize(T*k*m.x+B*k*m.y+N*m.z); }
      /* butir air: xy = kemiringan, z = tutupan */
      vec3 butir(vec2 p,float isi){ vec2 i=floor(p),h=hash22(i),q=fract(p)-.5-(h-.5)*.55; float r=.10+.30*h.x*h.x,d=length(q)/r; float m=step(hash12(i+7.7),isi)*smoothstep(1.,.8,d); return vec3(q/r*m,m); }
      void main(){
        vec3 alb=uWarna; float kasar=uPar.x,logam=uPar.y,tembus=uPar.z,basah=uPar.w,ao=1.,alfa=1.; vec3 nyala=vec3(0.),N=normalize(vN)*(gl_FrontFacing?1.:-1.);
        #ifdef ADA_MAP
          vec4 tx=texture2D(tMap,vT); alb*=tx.rgb;
          #ifdef LUBANG
            alfa=smoothstep(.32,.32+max(fwidth(tx.a),.08),tx.a); if(alfa<.02) discard;
          #endif
        #endif
        #ifdef ADA_RGH
          kasar*=texture2D(tRgh,vT).g;
        #endif
        #ifdef ADA_NOR
          { vec3 m=texture2D(tNor,vT).xyz*2.-1.; N=petaNormal(N,vec3(m.xy,max(m.z,.3))); }
        #endif
        vec3 V=normalize(cameraPosition-vW);
        ${o.frag ?? ''}
        alb*=mix(1.,.62,basah); kasar=mix(kasar,min(kasar,.16),basah*.85);
        #ifdef TITIK
          vec3 G=normalize(vN)*(gl_FrontFacing?1.:-1.),D=gl_FrontFacing?vD:vB,B=gl_FrontFacing?vB:vD,R=reflect(-V,N); float ser=max(1.+1.3*dot(N-G,vec3(-.80,.45,.40)),.15),fr=.04+.60*pow(clamp(1.-dot(N,V),0.,1.),5.);
          vec3 Lb=D*ser+B*tembus;
          #ifdef KAIN
            Lb=mix((D+B)*.60,Lb,.30); /* cahaya menyebar di dalam serat, jadi arah lipatan hanya sedikit berpengaruh */
          #endif
          vec3 col=alb*Lb*(.35+.65*ao)+(langit(R,1.+kasar*5.)*1.2+D*pow(max(dot(R,normalize(vec3(-.92,1.35,-1.55)-vW)),0.),mix(40.,5.,kasar))*1.5)*fr*ao*(1.2-kasar)+nyala;
        #else
          vec3 col=terangi(vW,N,V,alb,clamp(kasar,.03,1.),logam,tembus,ao)+nyala;
        #endif
        ${o.akhir ?? ''}
        gl_FragColor=vec4(col,alfa);
      }`,
  });
}
