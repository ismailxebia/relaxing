import * as THREE from 'three';
import { G } from '../core/globals';
import type { Fsq } from './fsq';

export const rt = (o: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });

const NOISE = `float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }`;

/** Tahap akhir yang dipakai semua map: bloom bertingkat, warna film, anti-gerigi, dan butir film. */
export class Post {
  private ldr = rt({ type: THREE.UnsignedByteType });
  private down: THREE.WebGLRenderTarget[] = []; private up: THREE.WebGLRenderTarget[] = [];
  private dn: THREE.ShaderMaterial; private upm: THREE.ShaderMaterial; readonly final: THREE.ShaderMaterial; private aa: THREE.ShaderMaterial;
  /** Tebal butir film. */
  set grain(v: number) { this.aa.uniforms.uGrain.value = v; }

  /** `glow` = warna rata-rata layar; di lubang video ia menggantikan gambar yang tidak ada di kanvas. */
  constructor(private fsq: Fsq, glow: THREE.Color) {
    this.dn = fsq.material(`varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx; uniform vec3 uGlow; uniform float uFirst;
      vec3 S(vec2 o){ vec4 c=texture2D(tMap,vUv+o*uPx); if(uFirst>.5){ c.rgb=min(c.rgb,vec3(24.))+uGlow*(1.-c.a)*.55; } return c.rgb; }
      void main(){ vec3 a=S(vec2(0.))*.125; a+=(S(vec2(-1,-1))+S(vec2(1,-1))+S(vec2(-1,1))+S(vec2(1,1)))*.125;
        a+=(S(vec2(-2,0))+S(vec2(2,0))+S(vec2(0,-2))+S(vec2(0,2)))*.0625; a+=(S(vec2(-2,-2))+S(vec2(2,-2))+S(vec2(-2,2))+S(vec2(2,2)))*.03125; gl_FragColor=vec4(a,1.); }`,
      { tMap: { value: null }, uPx: { value: new THREE.Vector2() }, uGlow: { value: glow }, uFirst: { value: 0 } });
    this.upm = fsq.material(`varying vec2 vUv; uniform sampler2D tMap,tBase; uniform vec2 uPx; uniform float uK;
      void main(){ vec3 s=texture2D(tMap,vUv).rgb*.25; s+=(texture2D(tMap,vUv+uPx*vec2(1,0)).rgb+texture2D(tMap,vUv-uPx*vec2(1,0)).rgb+texture2D(tMap,vUv+uPx*vec2(0,1)).rgb+texture2D(tMap,vUv-uPx*vec2(0,1)).rgb)*.125;
        s+=(texture2D(tMap,vUv+uPx).rgb+texture2D(tMap,vUv-uPx).rgb+texture2D(tMap,vUv+uPx*vec2(1,-1)).rgb+texture2D(tMap,vUv+uPx*vec2(-1,1)).rgb)*.0625;
        gl_FragColor=vec4(mix(texture2D(tBase,vUv).rgb,s,uK),1.); }`, { tMap: { value: null }, tBase: { value: null }, uPx: { value: new THREE.Vector2() }, uK: { value: 0.62 } });
    this.final = fsq.material(`${NOISE} varying vec2 vUv; uniform sampler2D tCol,tBloom,tSoft; uniform float uExp,uTime,uNight,uFade,uSoft,uVidBloom; uniform vec2 uRes; uniform vec3 uTint; uniform float uVig;
      vec3 film(vec3 x){ // kurva filmik ACES (Hill)
        x=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*x;
        x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);
        return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*x,0.,1.); }
      void main(){ vec2 c=vUv-.5; float r2=dot(c,c); vec2 ca=c*r2*.0065;
        vec4 m=texture2D(tCol,vUv); vec3 col=vec3(texture2D(tCol,vUv+ca).r,m.g,texture2D(tCol,vUv-ca).b);
        float a=m.a;
        vec3 soft=texture2D(tSoft,vUv).rgb,bl=texture2D(tBloom,vUv).rgb;
        col=mix(col,soft,uSoft*smoothstep(.07,.42,r2)*a);          /* sudut lensa lama yang lembut */
        col=col*(1.-.13*a)+bl*mix(uVidBloom,.155,a);                      /* pro-mist: highlight merembes */
        col+=bl*vec3(1.,.28,.06)*.055*mix(uVidBloom*8.,1.,a);                              /* halation film */
        col*=uExp*uTint; col*=1.-smoothstep(.12,.72,r2)*uVig*a;
        vec3 t=film(col*1.15);
        float l=dot(t,vec3(.2126,.7152,.0722));
        t=mix(vec3(l),t,1.06);
        t+=(mix(vec3(.013,.0085,.005),vec3(.005,.008,.017),uNight)*(1.-l)*(1.-l))*a;  /* hitam yang sedikit terangkat */
        t=mix(t,t*vec3(1.045,1.,.93),smoothstep(.25,.9,l)*(1.-uNight*.8));
        t=pow(max(t,0.),vec3(1./2.2));
        gl_FragColor=vec4(clamp(t,0.,1.)*uFade,mix(1.,a,uFade)); }`,
      { tCol: { value: null }, tBloom: { value: null }, tSoft: { value: null }, uExp: { value: 1 }, uTime: G.uTime, uNight: G.uNight, uFade: { value: 0 }, uVidBloom: { value: 0.12 }, uSoft: { value: 0.6 }, uRes: G.uRes, uTint: { value: new THREE.Color(1, 1, 1) }, uVig: { value: 0.62 } });
    // Anti-gerigi setelah tone mapping: MSAA pada nilai HDR tetap bergerigi di tepi yang sangat kontras,
    // paling terlihat di tepi layar monitor. Alpha ikut dihaluskan. Butir film ditambahkan terakhir.
    this.aa = fsq.material(`${NOISE} varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uRes; uniform float uTime,uGrain;
      float L(vec4 c){ return dot(c.rgb,vec3(.299,.587,.114))+(1.-c.a)*.22; }
      void main(){ vec2 px=1./uRes; vec4 M=texture2D(tMap,vUv); float m=L(M);
        float nw=L(texture2D(tMap,vUv+vec2(-1,1)*px)),ne=L(texture2D(tMap,vUv+px)),sw=L(texture2D(tMap,vUv-px)),se=L(texture2D(tMap,vUv+vec2(1,-1)*px));
        float mn=min(m,min(min(nw,ne),min(sw,se))),mx=max(m,max(max(nw,ne),max(sw,se))); vec4 o=M;
        if(mx-mn>max(.035,mx*.10)){ vec2 d=vec2(-((nw+ne)-(sw+se)),-((nw+sw)-(ne+se)));
          float rd=max((nw+ne+sw+se)*.03125,.0078),rc=1./(min(abs(d.x),abs(d.y))+rd); d=clamp(d*rc,-8.,8.)*px;
          vec4 A=.5*(texture2D(tMap,vUv+d*(1./3.-.5))+texture2D(tMap,vUv+d*(2./3.-.5)));
          vec4 B=A*.5+.25*(texture2D(tMap,vUv-d*.5)+texture2D(tMap,vUv+d*.5)); float b=L(B); o=(b<mn||b>mx)?A:B; }
        float l=dot(o.rgb,vec3(.2126,.7152,.0722));
        vec2 gp=floor(gl_FragCoord.xy/max(1.,uRes.y/1080.)); float ft=floor(uTime*24.); float gr=hash12(gp+fract(ft*.297)*311.)+hash12(gp*1.7+fract(ft*.154)*173.)-1.;
        o.rgb+=(gr*uGrain*(1.-.55*l)+(hash12(gl_FragCoord.xy+uTime)-.5)/255.)*o.a; o=clamp(o,0.,1.);
        /* Di atas video, pantulan adalah cahaya dengan alpha 0. Layar P3 (semua Mac baru) mengonversi warna dengan membagi alpha,
           sehingga cahaya itu lenyap. Alpha harus selalu >= warna supaya nilainya sah; hasilnya seperti blend "screen". */
        o.a=max(o.a,max(o.r,max(o.g,o.b))); gl_FragColor=o; }`,
      { tMap: { value: this.ldr.texture }, uRes: G.uRes, uTime: G.uTime, uGrain: { value: 0.027 } });
    for (let i = 0; i < 7; i++) { this.down.push(rt()); this.up.push(rt()); }
  }

  resize(w: number, h: number) {
    this.ldr.setSize(w, h);
    let bw = w, bh = h;
    for (let i = 0; i < 7; i++) { bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); this.down[i].setSize(bw, bh); this.up[i].setSize(bw, bh); }
  }

  render(r: THREE.WebGLRenderer, from: THREE.WebGLRenderTarget, levels: number, exposure: number) {
    const f = this.fsq; let src = from;
    this.down.slice(0, levels).forEach((d, i) => { const u = this.dn.uniforms; u.tMap.value = src.texture; u.uPx.value.set(1 / src.width, 1 / src.height); u.uFirst.value = i === 0 ? 1 : 0; f.render(r, this.dn, d); src = d; });
    for (let i = levels - 2; i >= 0; i--) { const u = this.upm.uniforms; u.tMap.value = src.texture; u.tBase.value = this.down[i].texture; u.uPx.value.set(1.4 / src.width, 1.4 / src.height); f.render(r, this.upm, this.up[i]); src = this.up[i]; }
    const u = this.final.uniforms; u.tCol.value = from.texture; u.tBloom.value = this.up[0].texture; u.tSoft.value = this.down[1].texture; u.uExp.value = exposure;
    f.render(r, this.final, this.ldr);
    f.render(r, this.aa, null);
  }
}
