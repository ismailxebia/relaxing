import * as THREE from 'three';
import { G, rng } from '../core/globals';
import { NOISE, PROBE } from '../core/glsl';
import { LAYER, WIN } from '../core/layout';

/**
 * Jadwal benturan tetes di tiap daun. Dipakai bersama oleh vertex shader daun dan percikannya,
 * jadi percikan selalu muncul tepat saat daun yang bersangkutan tertekan.
 * x = detik sejak tetes terakhir, y = 1 bila siklus ini benar-benar kena.
 */
export const LEAF_HIT = /* glsl */ `
uniform float uRain,uWet;
vec2 leafHit(vec4 s,float t){
  float T=1.15*(.65+.9*s.x), c=t/T+s.y*37.+s.w*11., k=floor(c);
  float h=fract(sin(mod(k,4096.)*12.9898+s.x*78.233+s.w*37.7)*43758.5453);
  return vec2(fract(c)*T,step(h,uRain*.85));
}`;

const addBlend = {
  transparent: true, depthWrite: false, blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
} as const;

/** Garis hujan yang jatuh di luar jendela. */
function streaks(count: number) {
  const g = new THREE.InstancedBufferGeometry(), r = rng(404);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const a = new Float32Array(count * 4); for (let i = 0; i < a.length; i++) a[i] = r();
  g.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4));
  g.instanceCount = count;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    ...addBlend, side: THREE.DoubleSide,
    uniforms: { uTime: G.uTime, uGust: G.uGust, uRain: G.uRain, uRes: G.uRes, uPx: { value: 2 }, uSkyTop: G.uSkyTop, uSkyLow: G.uSkyLow, uLeafSun: G.uLeafSun },
    vertexShader: `attribute vec4 aR; uniform float uTime,uGust,uRain,uPx; uniform vec2 uRes; varying vec2 vQ; varying float vK;
      void main(){ float sp=6.4+2.8*aR.w; vec3 vel=normalize(vec3(.05+.16*uGust,-1.,-.10-.26*uGust));
        float y=4.7-mod(aR.z*6.+uTime*sp,6.); vec3 o=vec3(mix(-7.,-.2,sqrt(aR.x)),y,mix(-5.5,5.5,aR.y));
        o.xz+=vel.xz*(4.7-y);
        vec3 side=normalize(cross(vel,cameraPosition-o)); float L=.15+.17*aR.w;
        /* lebar minimal 1,3 piksel; yang lebih tipis dibuat lebih redup, bukan lebih sempit */
        float px=length(cameraPosition-o)/(uRes.y*projectionMatrix[1][1]*.5)*uPx,wd=max(.0052,px*1.3);
        vec3 p=o-vel*L*position.y+side*position.x*wd;
        vQ=vec2(position.x*2.,position.y); vK=(.5+.7*aR.w)*.0052/wd;
        gl_Position=fract(aR.w*17.3+aR.x*5.1)<uRain?projectionMatrix*viewMatrix*vec4(p,1.):vec4(2.,2.,2.,1.); }`,
    fragmentShader: `uniform vec3 uSkyTop,uSkyLow,uLeafSun; varying vec2 vQ; varying float vK;
      void main(){ float a=max(1.-vQ.x*vQ.x,0.)*smoothstep(0.,.12,vQ.y)*(1.-smoothstep(.25,1.,vQ.y));
        gl_FragColor=vec4((uSkyTop*.8+uSkyLow*.45+uLeafSun*.18)*a*vK*1.15,1.); }`,
  }));
  m.frustumCulled = false; m.layers.set(LAYER.outside); m.renderOrder = 4;
  return m;
}

/** Percikan kecil dan tetes yang jatuh dari ujung daun, dipicu oleh `leafHit` daun yang sama. */
function splashes(leaf: { pos: Float32Array; seed: Float32Array; pick: number[] }) {
  const PER = 5, n = leaf.pick.length * PER, r = rng(88);
  const p = new Float32Array(n * 3), s = new Float32Array(n * 4), d = new Float32Array(n * 4);
  leaf.pick.forEach((li, i) => {
    for (let k = 0; k < PER; k++) {
      const j = i * PER + k, a = r() * Math.PI * 2, v = 0.35 + r() * 0.75;
      p.set(leaf.pos.subarray(li * 3, li * 3 + 3), j * 3); s.set(leaf.seed.subarray(li * 4, li * 4 + 4), j * 4);
      d.set([Math.cos(a) * v, 0.55 + r() * 1.1, Math.sin(a) * v, k === 0 ? 1 : 0], j * 4); // k=0: tetes jatuh
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(s, 4)); g.setAttribute('aDir', new THREE.BufferAttribute(d, 4));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    ...addBlend,
    uniforms: { uTime: G.uTime, uRain: G.uRain, uWet: G.uWet, uRes: G.uRes, uSkyTop: G.uSkyTop, uSkyLow: G.uSkyLow, uLeafSun: G.uLeafSun },
    vertexShader: `${LEAF_HIT} attribute vec4 aSeed,aDir; uniform float uTime; uniform vec2 uRes; varying float vA;
      void main(){ vec2 h=leafHit(aSeed,uTime); float t=h.x; vec3 p=position; float a=0.,sz=1.;
        if(aDir.w<.5){ p+=vec3(0.,-.02,0.)+aDir.xyz*t*.62; p.y-=4.9*t*t; a=smoothstep(.0,.015,t)*smoothstep(.30,.08,t); }
        else { float u=t-.16; p.y-=.085+4.9*max(u,0.)*max(u,0.); a=smoothstep(.05,.16,t)*smoothstep(.62,.5,t); sz=1.7; }
        vA=a*h.y; vec4 v=viewMatrix*vec4(p,1.); gl_Position=vA>.004?projectionMatrix*v:vec4(2.,2.,2.,1.);
        float px=uRes.y*.0056*sz/-v.z; vA*=min(1.,px*px/2.6)*(.35+.65*fract(aSeed.x*91.7)); gl_PointSize=clamp(px,1.6,8.); }`,
    fragmentShader: `uniform vec3 uSkyTop,uSkyLow,uLeafSun; varying float vA;
      void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4((uSkyTop*1.5+uSkyLow*1.1+uLeafSun*.8)*vA*(1.-smoothstep(.2,1.,d))*1.15,1.); }`,
  }));
  m.frustumCulled = false; m.layers.set(LAYER.outside); m.renderOrder = 5;
  return m;
}

/**
 * Kaca jendela. Kering: pantulan tipis dan debu. Basah: tiap tetes dari simulasi (world/glass.ts)
 * membiaskan pemandangan luar secara terbalik seperti lensa, di atas embun yang tersapu di jalur alirannya.
 */
export const paneMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  uniforms: { uProbe: G.uProbe, uProbePos: G.uProbePos, uSkyLow: G.uSkyLow, uSkyTop: G.uSkyTop, uLeafSun: G.uLeafSun, uTime: G.uTime, uWet: G.uWet, uOut: G.uOut, uRes: G.uRes, uGlassA: G.uGlassA, uGlassB: G.uGlassB },
  vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
  fragmentShader: /* glsl */ `${NOISE}${PROBE}
uniform vec3 uSkyLow,uSkyTop,uLeafSun; uniform float uTime,uWet; uniform sampler2D uOut,uGlassA,uGlassB; uniform vec2 uRes; varying vec3 vW;
#define EDGE .1668
void main(){
  vec3 V=normalize(vW-cameraPosition),R=reflect(V,vec3(1.,0.,0.));
  float F=.05+.95*pow(1.-min(abs(V.x),1.),5.),dust=smoothstep(.45,.9,fbm(vW.zy*7.))*.035*(1.-uWet);
  vec3 col=probeReflect(vec3(.06,vW.yz),R,1.5)*F+uSkyLow*dust; float a=F*.6+dust;
  if(uWet>.004){
    vec2 p=vW.zy,g=(p-vec2(${WIN.z0.toFixed(3)},${WIN.y0.toFixed(3)}))/vec2(${(WIN.z1 - WIN.z0).toFixed(3)},${(WIN.y1 - WIN.y0).toFixed(3)}),suv=gl_FragCoord.xy/uRes;
    vec4 A=texture2D(uGlassA,g),B=texture2D(uGlassB,g); float clear=B.a;
    vec3 f=A.b>B.b?A.rgb:B.rgb; float e=clamp(max(fwidth(A.b),fwidth(B.b)),.02,.5),m=smoothstep(EDGE-e*.35,EDGE+e*.65,f.b);
    vec2 n=f.xy/max(f.b,.02); float q=sqrt(clamp(1.69*(1.-sqrt(min(f.b,1.))),0.,1.)); n*=min(1.,q/max(length(n),1e-3));
    mat3 vm=mat3(viewMatrix); vec2 asp=vec2(uRes.y/uRes.x,1.);
    /* embun: pemandangan jadi susu, lebih tebal di bawah dan pinggir, bersih di jalur aliran */
    float mist=uWet*(.16+.34*smoothstep(.35,.75,fbm(p*2.6+vec2(0.,uTime*.01)))+.34*(1.-smoothstep(.62,1.35,p.y)));
    mist*=1.-.92*clear;
    vec3 fogc=textureLod(uOut,suv,4.5).rgb*.84+uSkyTop*.20+uSkyLow*.07;
    /* lapisan air tipis di jalur aliran: tepinya sedikit membelokkan cahaya */
    float cz=textureLod(uGlassB,g+vec2(.0022,0.),0.).a-textureLod(uGlassB,g-vec2(.0022,0.),0.).a;
    vec3 film=textureLod(uOut,clamp(suv+(vm*vec3(0.,0.,cz)).xy*.045*asp,vec2(.002),vec2(.998)),0.).rgb; float fk=min(abs(cz)*1.6,.8)*uWet*(1.-m);
    /* tetes = lensa: gambar di dalamnya terbalik, langit terang di bawah dan tanah gelap di atas */
    vec3 nV=vm*vec3(0.,n.y,n.x);
    vec3 drop=textureLod(uOut,clamp(suv-nV.xy*(.05+.15*q*q)*asp,vec2(.002),vec2(.998)),1.).rgb;
    float rimk=smoothstep(.62,1.,q),low=1.-smoothstep(-.85,.55,n.y);
    drop*=mix(.70,1.34,low)*mix(1.,mix(.46,1.,low),rimk);
    drop+=uSkyTop*.07+uSkyLow*.02;
    drop+=(uSkyTop*.75+uSkyLow*.4)*smoothstep(.2,1.,q)*low*.30;
    drop+=(uSkyTop*1.1+uSkyLow*.5)*(1.-smoothstep(.05,.24,length(n-vec2(-.20,.50))))*1.1;
    /* butir yang lebih kecil dari beberapa piksel hanya terbaca sebagai kilau */
    drop=mix(drop,textureLod(uOut,suv,1.).rgb*1.18+uSkyTop*.16+uSkyLow*.06,smoothstep(.13,.42,e)*.85);
    col=mix(mix(col,fogc,mist),drop,m); a=mix(mix(a,1.,mist),1.,m);
    col=mix(col,film*1.05,fk*(1.-m)); a=mix(a,1.,fk*(1.-m));
    col+=(uSkyTop*.5+uSkyLow*.25)*clamp(cz*1.6,-.35,.6)*uWet*(1.-m)*.42;  /* satu tepi jejak menangkap langit, tepi lainnya gelap */
  }
  gl_FragColor=vec4(max(col,0.),clamp(a,0.,1.));
}`,
});

export function createRain(leaf: { pos: Float32Array; seed: Float32Array }) {
  // Hanya daun yang mungkin terlihat dari dalam kamar yang diberi percikan.
  const pick: number[] = [];
  for (let i = 0; i < leaf.pos.length / 3; i++) if (leaf.pos[i * 3] > -4.6 && leaf.pos[i * 3 + 2] < 2.2) pick.push(i);
  const group = new THREE.Group();
  const s = streaks(1500), sp = splashes({ ...leaf, pick: pick.filter((_, i) => i % 2 === 0).slice(0, 1300) });
  group.add(s, sp);
  return { group, streaks: s, splashes: sp };
}
