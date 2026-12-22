import * as THREE from 'three';
import { G } from '../core/globals';
import { dayState } from '../core/daytime';
import { KEYLIGHT, NOISE } from '../core/glsl';
import { LAYER, WIN } from '../core/layout';
import { Fsq } from './fsq';

const HF = THREE.HalfFloatType;
const WINDOW = new THREE.Box3(new THREE.Vector3(-0.1, WIN.y0, WIN.z0), new THREE.Vector3(0.06, WIN.y1, WIN.z1));
const rt = (o: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(4, 4, { type: HF, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });

export interface Quality {
  dpr: number; maxPx: number; samples: number;
  /** skala resolusi dan sampel SSGI/AO */
  gi: number; giN: number;
  vol: number; volSteps: number;
  out: number; outN: number; taps: number; bloom: number;
  gobo: number; leaves: number;
  /** lebar tekstur simulasi air di kaca */
  glass: number;
  /** pantulan jendela di layar ikut bergerak */
  liveProbe: boolean;
}
export const QUALITY: Record<'hemat' | 'sedang' | 'tinggi', Quality> = {
  hemat: { dpr: 1, maxPx: 0.8e6, samples: 2, gi: 0.25, giN: 7, vol: 0.18, volSteps: 9, out: 0.4, outN: 12, taps: 8, bloom: 5, gobo: 256, leaves: 0.5, glass: 1024, liveProbe: false },
  sedang: { dpr: 1.25, maxPx: 2.0e6, samples: 4, gi: 0.33, giN: 10, vol: 0.28, volSteps: 16, out: 0.5, outN: 20, taps: 10, bloom: 6, gobo: 512, leaves: 0.8, glass: 1536, liveProbe: false },
  tinggi: { dpr: 1.75, maxPx: 3.4e6, samples: 4, gi: 0.33, giN: 14, vol: 0.36, volSteps: 26, out: 0.6, outN: 32, taps: 16, bloom: 7, gobo: 768, leaves: 1, glass: 2048, liveProbe: true },
};

/**
 * Urutan: normal+depth -> SSGI/AO -> scene HDR (MSAA) -> god rays -> bloom -> grade.
 * Alpha dijaga sepanjang jalur: di area layar monitor alpha turun ke 0 sehingga iframe YouTube
 * di belakang kanvas terlihat, sementara pantulan, debu, dan bloom tetap ditambahkan di atasnya.
 */
export class Pipeline {
  private sceneRT = rt({ samples: 4, depthBuffer: true });
  private preRT = rt({ depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private outRT = rt({ samples: 4, depthBuffer: true }); private outBlur = rt({ generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); private ldr = rt({ type: THREE.UnsignedByteType }); private outCam = new THREE.PerspectiveCamera();
  private giRaw = rt(); private giA = rt(); private giB = rt(); private giOut = rt();
  private volA = rt(); private volB = rt();
  private comp = rt();
  private down: THREE.WebGLRenderTarget[] = []; private up: THREE.WebGLRenderTarget[] = [];
  private pre: THREE.ShaderMaterial; private gi: THREE.ShaderMaterial; private giAcc: THREE.ShaderMaterial; private giBlur: THREE.ShaderMaterial;
  private vol: THREE.ShaderMaterial; private volBlur: THREE.ShaderMaterial; private composite: THREE.ShaderMaterial;
  private dof: THREE.ShaderMaterial;
  /** Pemandangan luar yang sudah di-blur, digambar di jarak terjauh bersama kamar: hanya piksel yang terbuka yang diisi. */
  readonly backdrop: THREE.Mesh;
  /** Radius blur pemandangan luar, fraksi tinggi layar. */
  blurOut = 0.0042;
  /** 0 = kamera jauh, 1 = menonton: kabut di atas video dikurangi. */
  watch = 0;
  private dn: THREE.ShaderMaterial; private upm: THREE.ShaderMaterial; readonly final: THREE.ShaderMaterial; private aa: THREE.ShaderMaterial;
  private prevVP = new THREE.Matrix4(); private frame = 0;
  private preCam = new THREE.PerspectiveCamera(); private frustum = new THREE.Frustum(); private vp = new THREE.Matrix4();
  /** Saat menonton, jendela di luar pandangan: pohon, hujan, dan air di kaca tidak perlu digambar. */
  windowSeen = true;
  q: Quality = QUALITY.tinggi;
  /** Warna rata-rata layar: ikut memantul ke bezel, keyboard, dan bloom. */
  screenGlow = new THREE.Color();

  constructor(private fsq: Fsq) {
    this.pre = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      vertexShader: `varying vec3 vN; varying float vZ; void main(){
        vec3 n=normal; vec4 p=vec4(position,1.);
        #ifdef USE_INSTANCING
          n=mat3(instanceMatrix)*n; p=instanceMatrix*p;
        #endif
        vN=normalMatrix*n; vec4 v=modelViewMatrix*p; vZ=-v.z; gl_Position=projectionMatrix*v; }`,
      fragmentShader: 'varying vec3 vN; varying float vZ; void main(){ vec3 n=normalize(vN)*(gl_FrontFacing?1.:-1.); gl_FragColor=vec4(n,vZ); }',
      blending: THREE.NoBlending,
    });
    const common = { tPre: { value: this.preRT.texture }, uP: { value: new THREE.Vector4() }, uRes2: { value: new THREE.Vector2() }, uFrame: { value: 0 } };
    const VIEW = `uniform sampler2D tPre; uniform vec4 uP; uniform vec2 uRes2; uniform float uFrame; varying vec2 vUv;
      vec3 vpos(vec2 uv,float z){ return vec3((uv*2.-1.)*uP.xy*z,-z); }`;

    this.gi = fsq.material(`${NOISE}${VIEW} uniform sampler2D tCol; uniform vec3 uGlow; const float R=.42; uniform int N;
      void main(){ vec4 g=texture2D(tPre,vUv); if(g.w<=0.){ gl_FragColor=vec4(0.,0.,0.,1.); return; }
        vec3 P=vpos(vUv,g.w),n=normalize(g.xyz); P+=n*.002*g.w;
        vec2 rs=vec2(R/(uP.x*2.*g.w),R/(uP.y*2.*g.w)); rs*=min(1.,.32/max(rs.x,rs.y));
        float a0=ign(gl_FragCoord.xy+5.588238*mod(uFrame,64.))*6.2831853,j=fract(ign(gl_FragCoord.yx+31.)+uFrame*.618034),occ=0.; vec3 L=vec3(0.);
        for(int i=0;i<N;i++){ float r=(float(i)+j)/float(N); r=max(r*r,.0008)+.012; float a=a0+float(i)*2.39996;
          vec2 uv=vUv+vec2(cos(a),sin(a))*r*rs; if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))) continue;
          vec4 s=texture2D(tPre,uv); if(s.w<=0.) continue;
          vec3 v=vpos(uv,s.w)-P; float d2=dot(v,v),d=sqrt(d2); v/=max(d,1e-4);
          float cp=max(dot(n,v)-.06,0.),fall=max(1.-d/R,0.);
          occ+=cp*fall*(.35+1.3*r);
          float cq=max(dot(-v,normalize(s.xyz)),0.);
          vec4 c=textureLod(tCol,uv,0.); vec3 col=min(c.rgb,vec3(5.))+uGlow*(1.-c.a);
          L+=col*cp*cq*(R*R*r*2.4)/max(d2,.0016)*smoothstep(0.,.25,fall); }
        float ao=clamp(1.-occ*3.1/float(N),0.,1.);
        gl_FragColor=vec4(min(L/float(N),vec3(4.)),ao*ao*.5+ao*.5); }`,
      { ...common, tCol: { value: null }, uGlow: { value: this.screenGlow }, N: { value: 14 } });
    this.giAcc = fsq.material(`${VIEW} uniform sampler2D tNew,tOld; uniform mat4 uInvV,uPrevVP; uniform float uReset;
      void main(){ vec4 n=texture2D(tNew,vUv); float z=texture2D(tPre,vUv).w; if(z<=0.){ gl_FragColor=n; return; }
        vec2 px=1./uRes2; vec4 mn=n,mx=n; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec4 s=texture2D(tNew,vUv+vec2(x,y)*px*1.5); mn=min(mn,s); mx=max(mx,s); }
        vec4 c=uPrevVP*(uInvV*vec4(vpos(vUv,z),1.)); vec2 uv=c.xy/c.w*.5+.5;
        vec4 o=clamp(texture2D(tOld,uv),mn-.05,mx+.05);
        float k=(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))?1.:.08; gl_FragColor=mix(o,n,max(k,uReset)); }`,
      { ...common, tNew: { value: this.giRaw.texture }, tOld: { value: null }, uInvV: { value: new THREE.Matrix4() }, uPrevVP: { value: this.prevVP }, uReset: { value: 0 } });
    this.giBlur = fsq.material(`${VIEW} uniform sampler2D tMap;
      void main(){ vec4 g=texture2D(tPre,vUv); vec2 px=1./uRes2; vec4 s=vec4(0.); float w=0.;
        for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ vec2 uv=vUv+vec2(x,y)*px*1.6; vec4 h=texture2D(tPre,uv);
          float k=exp(-float(x*x+y*y)*.22)*exp(-abs(h.w-g.w)*42./max(g.w,.2))*pow(max(dot(h.xyz,g.xyz),0.),6.)+1e-5; s+=texture2D(tMap,uv)*k; w+=k; }
        gl_FragColor=s/w; }`, { ...common, tMap: { value: null } });

    this.vol = fsq.material(`${NOISE}${KEYLIGHT}${VIEW} uniform mat4 uInvV; uniform vec3 uCam; uniform float uFog; uniform int uSteps;
      void main(){ float z=texture2D(tPre,vUv).w; vec3 dv=vpos(vUv,1.); vec3 D=mat3(uInvV)*dv; float len=length(D); D/=len;
        float tm=(z<=0.?9.:z)*len; if(D.x<0.) tm=min(tm,(uCam.x-.02)/-D.x); tm=min(tm,5.5);
        float j=ign(gl_FragCoord.xy+mod(uFrame,32.)*5.588238),dt=tm/float(uSteps); vec3 s=vec3(0.);
        float c=dot(D,uSunDir),g=.58,ph=(1.-g*g)/pow(1.+g*g-2.*g*c,1.5)*.25+.16;
        for(int i=0;i<uSteps;i++){ vec3 p=uCam+D*(float(i)+j)*dt; vec3 k=keyWindow(p,1.);
          if(k.r+k.g>.002){ float d=.55+.9*vnoise(p.xy*3.2+vec2(uTime*.05,p.z*2.6-uTime*.035)); s+=k*keyTap(p)*d; } }
        gl_FragColor=vec4(s*dt*uSunColor*ph*uFog*.075,1.); }`,
      { ...G, ...common, uInvV: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uFog: { value: 1 }, uSteps: { value: 28 } });
    this.volBlur = fsq.material(`${VIEW} uniform sampler2D tMap; uniform vec2 uDir;
      void main(){ float z=texture2D(tPre,vUv).w; vec3 s=vec3(0.); float w=0.;
        for(int i=-4;i<=4;i++){ vec2 uv=vUv+uDir*float(i); float h=texture2D(tPre,uv).w; float k=exp(-float(i*i)*.11)*exp(-abs(h-z)*5.)+1e-4; s+=texture2D(tMap,uv).rgb*k; w+=k; }
        gl_FragColor=vec4(s/w,1.); }`, { ...common, tMap: { value: null }, uDir: { value: new THREE.Vector2() } });
    // Bokeh untuk dunia di luar jendela; dirender terpisah supaya tidak merembes ke kisi dan kusen.
    this.dof = fsq.material(`${NOISE} varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uRad; uniform int uN;
      void main(){ vec3 s=vec3(0.); float w=0.,a0=ign(gl_FragCoord.xy)*6.28;
        for(int i=0;i<uN;i++){ float r=sqrt((float(i)+.5)/float(uN)),a=float(i)*2.39996+a0; vec3 c=max(texture2D(tMap,vUv+vec2(cos(a),sin(a))*r*uRad).rgb,0.);
          float k=1.+pow(dot(c,vec3(.333)),2.)*1.6; s+=c*k; w+=k; }
        gl_FragColor=vec4(s/w,1.); }`, { tMap: { value: this.outRT.texture }, uRad: { value: new THREE.Vector2() }, uN: { value: 32 } });
    G.uOut.value = this.outBlur.texture;
    this.backdrop = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), new THREE.ShaderMaterial({
      uniforms: { tMap: { value: this.outBlur.texture } }, depthWrite: false, blending: THREE.NoBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,1.,1.); }',
      fragmentShader: 'varying vec2 vUv; uniform sampler2D tMap; void main(){ gl_FragColor=vec4(texture2D(tMap,vUv).rgb,1.); }',
    }));
    this.backdrop.frustumCulled = false; this.backdrop.layers.set(LAYER.backdrop); this.backdrop.renderOrder = 50;
    this.composite = fsq.material(`varying vec2 vUv; uniform sampler2D tCol,tVol; uniform vec3 uGlow; uniform float uVid;
      void main(){ vec4 c=texture2D(tCol,vUv); gl_FragColor=vec4(max(c.rgb+texture2D(tVol,vUv).rgb*mix(uVid,1.,c.a),0.),c.a); }`,
      { tCol: { value: this.sceneRT.texture }, tVol: { value: this.volA.texture }, uGlow: { value: this.screenGlow }, uVid: { value: 0.45 } });
    this.dn = fsq.material(`varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx; uniform vec3 uGlow; uniform float uFirst;
      vec3 S(vec2 o){ vec4 c=texture2D(tMap,vUv+o*uPx); if(uFirst>.5){ c.rgb=min(c.rgb,vec3(24.))+uGlow*(1.-c.a)*.55; } return c.rgb; }
      void main(){ vec3 a=S(vec2(0.))*.125; a+=(S(vec2(-1,-1))+S(vec2(1,-1))+S(vec2(-1,1))+S(vec2(1,1)))*.125;
        a+=(S(vec2(-2,0))+S(vec2(2,0))+S(vec2(0,-2))+S(vec2(0,2)))*.0625; a+=(S(vec2(-2,-2))+S(vec2(2,-2))+S(vec2(-2,2))+S(vec2(2,2)))*.03125; gl_FragColor=vec4(a,1.); }`,
      { tMap: { value: null }, uPx: { value: new THREE.Vector2() }, uGlow: { value: this.screenGlow }, uFirst: { value: 0 } });
    this.upm = fsq.material(`varying vec2 vUv; uniform sampler2D tMap,tBase; uniform vec2 uPx; uniform float uK;
      void main(){ vec3 s=texture2D(tMap,vUv).rgb*.25; s+=(texture2D(tMap,vUv+uPx*vec2(1,0)).rgb+texture2D(tMap,vUv-uPx*vec2(1,0)).rgb+texture2D(tMap,vUv+uPx*vec2(0,1)).rgb+texture2D(tMap,vUv-uPx*vec2(0,1)).rgb)*.125;
        s+=(texture2D(tMap,vUv+uPx).rgb+texture2D(tMap,vUv-uPx).rgb+texture2D(tMap,vUv+uPx*vec2(1,-1)).rgb+texture2D(tMap,vUv+uPx*vec2(-1,1)).rgb)*.0625;
        gl_FragColor=vec4(mix(texture2D(tBase,vUv).rgb,s,uK),1.); }`, { tMap: { value: null }, tBase: { value: null }, uPx: { value: new THREE.Vector2() }, uK: { value: 0.62 } });
    this.final = fsq.material(`${NOISE} varying vec2 vUv; uniform sampler2D tCol,tBloom,tSoft; uniform float uExp,uTime,uNight,uFade,uSoft,uVidBloom; uniform vec2 uRes; uniform vec3 uTint;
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
        col*=uExp*uTint; col*=1.-smoothstep(.12,.72,r2)*.62*a;
        vec3 t=film(col*1.15);
        float l=dot(t,vec3(.2126,.7152,.0722));
        t=mix(vec3(l),t,1.06);
        t+=(mix(vec3(.013,.0085,.005),vec3(.005,.008,.017),uNight)*(1.-l)*(1.-l))*a;  /* hitam yang sedikit terangkat */
        t=mix(t,t*vec3(1.045,1.,.93),smoothstep(.25,.9,l)*(1.-uNight*.8));
        t=pow(max(t,0.),vec3(1./2.2));
        gl_FragColor=vec4(clamp(t,0.,1.)*uFade,mix(1.,a,uFade)); }`,
      { tCol: { value: this.comp.texture }, tBloom: { value: null }, tSoft: { value: null }, uExp: { value: 1 }, uTime: G.uTime, uNight: G.uNight, uFade: { value: 0 }, uVidBloom: { value: 0.12 }, uSoft: { value: 0.6 }, uRes: G.uRes, uTint: { value: dayState.shadowTint } });
    // Anti-gerigi setelah tone mapping: MSAA pada nilai HDR tetap bergerigi di tepi yang sangat kontras,
    // paling terlihat di tepi layar monitor. Alpha ikut dihaluskan. Butir film ditambahkan terakhir.
    this.aa = fsq.material(`${NOISE} varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uRes; uniform float uTime;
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
        o.rgb+=(gr*.027*(1.-.55*l)+(hash12(gl_FragCoord.xy+uTime)-.5)/255.)*o.a; o=clamp(o,0.,1.);
        /* Di atas video, pantulan adalah cahaya dengan alpha 0. Layar P3 (semua Mac baru) mengonversi warna dengan membagi alpha,
           sehingga cahaya itu lenyap. Alpha harus selalu >= warna supaya nilainya sah; hasilnya seperti blend "screen". */
        o.a=max(o.a,max(o.r,max(o.g,o.b))); gl_FragColor=o; }`,
      { tMap: { value: this.ldr.texture }, uRes: G.uRes, uTime: G.uTime });
    for (let i = 0; i < 7; i++) { this.down.push(rt()); this.up.push(rt()); }
  }

  resize(w: number, h: number) {
    G.uRes.value.set(w, h);
    if (this.sceneRT.samples !== this.q.samples) { this.sceneRT.dispose(); this.sceneRT.samples = this.q.samples; }
    this.sceneRT.setSize(w, h); this.comp.setSize(w, h); this.ldr.setSize(w, h);
    G.uTaps.value = this.q.taps; this.gi.uniforms.N.value = this.q.giN; this.dof.uniforms.uN.value = this.q.outN;
    this.outRT.setSize(Math.ceil(w * this.q.out), Math.ceil(h * this.q.out)); this.outBlur.setSize(Math.ceil(w * this.q.out), Math.ceil(h * this.q.out));
    const gw = Math.ceil(w * this.q.gi), gh = Math.ceil(h * this.q.gi);
    for (const t of [this.preRT, this.giRaw, this.giA, this.giB, this.giOut]) t.setSize(gw, gh);
    this.gi.uniforms.uRes2.value.set(gw, gh);
    for (const m of [this.giAcc, this.giBlur, this.vol, this.volBlur]) m.uniforms.uRes2 = this.gi.uniforms.uRes2;
    const vw = Math.ceil(w * this.q.vol), vh = Math.ceil(h * this.q.vol);
    this.volA.setSize(vw, vh); this.volB.setSize(vw, vh);
    let bw = w, bh = h;
    for (let i = 0; i < 7; i++) { bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); this.down[i].setSize(bw, bh); this.up[i].setSize(bw, bh); }
    this.frame = 0;
  }

  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    const f = this.fsq; this.frame++;
    const env = scene.environment;
    const p = cam.projectionMatrix.elements;
    // 1. normal + depth, hanya benda padat di dalam ruangan
    this.preCam.copy(cam, false); this.preCam.layers.set(LAYER.opaque);
    this.preCam.matrixWorld.copy(cam.matrixWorld); this.preCam.matrixWorldInverse.copy(cam.matrixWorldInverse); this.preCam.matrixAutoUpdate = false;
    scene.overrideMaterial = this.pre; scene.environment = null;
    r.setClearColor(0x000000, 0); r.setRenderTarget(this.preRT); r.clear(); r.render(scene, this.preCam);
    scene.overrideMaterial = null; scene.environment = env;

    // 2. SSGI + AO memakai warna frame sebelumnya
    for (const m of [this.gi, this.giAcc, this.giBlur, this.vol, this.volBlur]) { m.uniforms.uP.value.set(1 / p[0], 1 / p[5], 0, 0); m.uniforms.uFrame.value = this.frame; }
    this.gi.uniforms.tCol.value = this.sceneRT.texture;
    f.render(r, this.gi, this.giRaw);
    this.giAcc.uniforms.uInvV.value.copy(cam.matrixWorld); this.giAcc.uniforms.tOld.value = this.giA.texture; this.giAcc.uniforms.uReset.value = this.frame < 3 ? 1 : 0;
    f.render(r, this.giAcc, this.giB);
    [this.giA, this.giB] = [this.giB, this.giA];
    this.giBlur.uniforms.tMap.value = this.giA.texture; f.render(r, this.giBlur, this.giOut);
    this.prevVP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);

    // 3. scene utama
    G.uSSGI.value = this.giOut.texture; G.uSSGIOn.value = this.frame > 2 ? 1 : 0;
    this.outCam.copy(cam, false); this.outCam.matrixAutoUpdate = false; this.outCam.layers.set(LAYER.outside);
    this.frustum.setFromProjectionMatrix(this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    this.windowSeen = this.frustum.intersectsBox(WINDOW);
    r.setClearColor(0x000000, 1);
    if (this.windowSeen) {
    r.setRenderTarget(this.outRT); r.clear(); r.render(scene, this.outCam);
    this.dof.uniforms.uRad.value.set((this.blurOut * this.outRT.height) / this.outRT.width, this.blurOut); f.render(r, this.dof, this.outBlur);
    }
    r.setRenderTarget(this.sceneRT); r.clear(); this.backdrop.visible = this.windowSeen;
    r.render(scene, cam);
    r.setClearColor(0x000000, 0);
    G.uSSGIOn.value = 0;

    // 4. god rays
    const v = this.vol.uniforms; v.uInvV.value.copy(cam.matrixWorld); v.uCam.value.setFromMatrixPosition(cam.matrixWorld); v.uFog.value = dayState.fog; v.uSteps.value = this.q.volSteps;
    f.render(r, this.vol, this.volA);
    const b = this.volBlur.uniforms;
    b.tMap.value = this.volA.texture; b.uDir.value.set(1.3 / this.volA.width, 0); f.render(r, this.volBlur, this.volB);
    b.tMap.value = this.volB.texture; b.uDir.value.set(0, 1.3 / this.volA.height); f.render(r, this.volBlur, this.volA);
    this.composite.uniforms.uVid.value = 0.45 - 0.37 * this.watch; this.final.uniforms.uVidBloom.value = 0.12 - 0.07 * this.watch;
    f.render(r, this.composite, this.comp);

    // 5. bloom bertingkat
    let src: THREE.WebGLRenderTarget = this.comp;
    const lv = this.q.bloom;
    this.down.slice(0, lv).forEach((d, i) => { const u = this.dn.uniforms; u.tMap.value = src.texture; u.uPx.value.set(1 / src.width, 1 / src.height); u.uFirst.value = i === 0 ? 1 : 0; f.render(r, this.dn, d); src = d; });
    for (let i = lv - 2; i >= 0; i--) { const u = this.upm.uniforms; u.tMap.value = src.texture; u.tBase.value = this.down[i].texture; u.uPx.value.set(1.4 / src.width, 1.4 / src.height); f.render(r, this.upm, this.up[i]); src = this.up[i]; }

    // 6. grade
    const u = this.final.uniforms; u.tBloom.value = this.up[0].texture; u.tSoft.value = this.down[1].texture; u.uExp.value = dayState.exposure;
    f.render(r, this.final, this.ldr);
    f.render(r, this.aa, null);
  }
}
