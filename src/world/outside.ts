import * as THREE from 'three';
import { G, rng } from '../core/globals';
import { NOISE } from '../core/glsl';
import { LAYER } from '../core/layout';
import { createRain, LEAF_HIT } from './rain';

/** Vertex shader daun: ayunan dahan (pelan, besar) + kibasan tiap daun (cepat, kecil). */
const leafVert = /* glsl */ `${LEAF_HIT}
attribute vec4 aSeed; attribute vec3 aHinge;
uniform float uTime,uGust;
varying vec3 vN,vW; varying float vHue,vAO; varying vec2 vL;
void main(){
  float ph=aSeed.x*6.2831, w=uGust;
  float travel=dot(aHinge.xz,vec2(.55,-.35));
  float sway=sin(uTime*.9-travel+aSeed.w*4.)*.6+sin(uTime*2.1-travel*1.7+aSeed.w*9.)*.28;
  float flut=sin(uTime*(5.+aSeed.y*5.)+ph)*(.08+.5*w*w);
  vec3 p=position;
  float c=cos(flut),s=sin(flut);
  p=vec3(p.x*c-p.z*s,p.y,p.x*s+p.z*c);
  mat3 m=mat3(instanceMatrix);
  vec4 wp=modelMatrix*vec4(m*p+instanceMatrix[3].xyz,1.);
  float amp=(.018+.13*w)*(.35+aSeed.z);
  wp.xyz+=vec3(sway*.5,-abs(sway)*.35,sway)*amp;
  /* tetes hujan menekan ujung daun, lalu daun memantul balik dan bergetar teredam */
  float tip=clamp(-position.y*10.,0.,1.); vec2 hit=leafHit(aSeed,uTime);
  float dip=hit.y*exp(-hit.x*5.2)*sin(hit.x*21.);
  wp.y-=dip*(.012+.062*tip)+uWet*.016*tip;
  vL=position.xy;
  vN=normalize(m*vec3(-s,0.15,c)+vec3(0.,dip*.9,0.));
  vW=wp.xyz; vHue=aSeed.y; vAO=aSeed.w;
  gl_Position=projectionMatrix*viewMatrix*wp;
}`;

const leafFrag = /* glsl */ `
uniform vec3 uSunDir,uLeafSun,uLeafAmb,uSkyTop; uniform float uTime,uWet;
varying vec3 vN,vW; varying float vHue,vAO; varying vec2 vL;
${NOISE}
void main(){
  vec3 N=normalize(vN), V=normalize(cameraPosition-vW);
  vec3 deep=vec3(.10,.21,.07), mid=vec3(.36,.46,.09), gold=vec3(.95,.60,.10);
  vec3 alb=mix(deep,mid,smoothstep(.0,.62,vHue)); alb=mix(alb,gold,smoothstep(.72,.97,vHue));
  float ns=abs(dot(N,uSunDir));
  float shade=smoothstep(.3,.72,vnoise(vW.zy*1.5+vec2(uTime*.12,0.))*.75+.25*vHue);
  float back=pow(max(dot(-V,uSunDir)*.5+.5,0.),1.5);
  vec3 c=alb*uLeafSun*(.25+.75*ns)*shade*(.5+1.2*back)*1.5;
  c+=alb*uLeafAmb*2.4;
  c+=uLeafAmb*.35*pow(1.-abs(dot(N,V)),3.);
  if(uWet>.01){ /* daun basah: lebih pekat, mengilap, berbintik butir air */
    c*=mix(1.,.74,uWet);
    float gl=pow(abs(dot(N,normalize(V+vec3(-.35,.85,.2)))),14.);
    vec2 bc=vL*vec2(120.,95.)+vHue*31.,bi=floor(bc); float bd=smoothstep(.34,.1,length(bc-bi-.3-.4*hash22(bi)))*step(.55,hash12(bi+vAO*9.));
    c+=(uSkyTop*.55+uLeafSun*.35)*(gl*.9+bd*.9)*uWet;
  }
  float far=clamp((-vW.x-1.5)/7.,0.,1.);
  c=mix(c,uSkyTop*.55,far*.5);
  gl_FragColor=vec4(c,1.);
}`;

/** Versi untuk gobo: daun bukan hitam pekat, sedikit meloloskan cahaya hijau-emas. */
const leafGoboFrag = /* glsl */ `
varying vec3 vN,vW; varying float vHue,vAO;
void main(){ gl_FragColor=vec4(mix(vec3(.05,.055,.02),vec3(.17,.10,.03),vHue),1.); }`;

function leafGeometry() {
  // Daun melengkung, 20 segitiga. Tidak pakai alpha test supaya MSAA bekerja di tepinya.
  const g = new THREE.BufferGeometry();
  const spine = [[0, 0], [0.12, 0.021], [0.32, 0.037], [0.58, 0.034], [0.82, 0.018], [1, 0]];
  const v: number[] = [], idx: number[] = [];
  for (const [t, w] of spine) {
    const y = -t * 0.1, bend = -0.018 * t * t;
    v.push(-w / 1, y, bend + w * 0.25, 0, y, bend, w / 1, y, bend + w * 0.25);
  }
  for (let i = 0; i < spine.length - 1; i++) {
    const a = i * 3;
    idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  return g;
}

const backdropFrag = /* glsl */ `
uniform float uTime,uNight,uRain; uniform vec3 uSunDir,uSkyTop,uSkyLow,uLeafSun,uLeafAmb;
varying vec3 vW;
${NOISE}
/* Cakram bokeh dalam grid: bintik cahaya di sela dedaunan yang jauh. */
float bokeh(vec2 p,float dens,float r){
  vec2 i=floor(p),f=fract(p); float s=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 o=vec2(x,y),h=hash22(i+o);
    if(h.x>dens) continue;
    float d=length(o+hash22(i+o+7.7)-f), rr=r*(.5+.6*h.y);
    s+=smoothstep(rr,rr*.82,d)*(.55+.45*smoothstep(rr*.6,rr,d))*(.4+.6*h.y)*(.8+.2*sin(uTime*(.6+h.y)+h.x*90.));
  }
  return s;
}
void main(){
  vec2 p=vW.zy;
  float toward=clamp((p.x+4.)/22.,0.,1.);
  float h=clamp((p.y+1.)/11.,0.,1.);
  vec3 sky=mix(uSkyLow*mix(.32,1.25,toward),uSkyTop*mix(.9,1.2,toward),smoothstep(0.,.75,h));
  sky+=uSkyLow*exp(-length((p-vec2(uSunDir.z/-uSunDir.x*12.,uSunDir.y/-uSunDir.x*12.+1.3))*vec2(.16,.24)))*1.8*(1.-uNight);
  sky+=vec3(.7,.8,1.)*uNight*step(.9975,hash12(floor(p*9.)))*.5*smoothstep(.2,.7,h);
  vec2 wv=vec2(sin(uTime*.35+p.y)*.06,0.);
  float t1=fbm(p*.42+wv+3.), t2=fbm(p*.9+wv*2.+11.);
  float line=6.2+3.2*(t1-.5)*2.;
  float tree=smoothstep(line+.7,line-.9,p.y+2.4*(t2-.5));
  float gap=smoothstep(.56,.68,t2)*.6*smoothstep(-.5,2.,p.y);
  float lay=fbm(p*vec2(.7,1.1)+vec2(20.,wv.x)); vec3 fol=uLeafAmb*mix(vec3(.28,.62,.58),vec3(1.15,1.35,.62),smoothstep(.3,.68,lay))*1.05;
  fol+=uLeafSun*vec3(.34,.30,.05)*smoothstep(.5,.78,t2)*smoothstep(.4,.6,lay)*.9;
  vec3 c=mix(sky,fol,tree*(1.-gap));
  float bk=bokeh(p*1.25+wv*3.,.34,.42)*.6+bokeh(p*2.3+wv*4.+9.,.3,.4)*.5;
  c+=bk*tree*mix(uSkyLow*vec3(.8,.75,.45),uLeafSun*vec3(.5,.42,.12),t1)*.62*(1.-uNight*.9);
  /* halaman: pagar pucat dan jalan yang kebiruan */
  float yard=smoothstep(.7,-.9,p.y+(lay-.5)*1.6);
  vec3 yd=uSkyTop*vec3(.62,.80,.86)*.72;
  yd*=.75+.25*smoothstep(.2,.35,abs(fract(p.x*1.6)-.5))*step(p.y,.45);
  c=mix(c,yd,yard*.5); c+=bokeh(p*1.7+30.+wv*2.,.26,.34)*yard*uSkyLow*vec3(.5,.42,.25)*.5*(1.-uNight);
  /* lampu rumah tetangga saat malam */
  vec2 wq=(p-vec2(-6.1,1.4))/vec2(.55,.7); float win=smoothstep(1.,.75,max(abs(wq.x),abs(wq.y)));
  vec2 wq2=(p-vec2(-7.9,1.5))/vec2(.4,.6); win+=.6*smoothstep(1.,.75,max(abs(wq2.x),abs(wq2.y)));
  float lamps=bokeh(p*vec2(.5,.7)+3.3,.18,.16)*step(p.y,4.5);
  c+=vec3(1.,.55,.2)*(win*.85+lamps*.6)*smoothstep(.25,.9,uNight);
  c=mix(c,uSkyTop*.62+uSkyLow*.16,uRain*(.38+.22*fbm(p*.5+vec2(uTime*.22,uTime*.5))));
  gl_FragColor=vec4(c,1.);
}`;

export function createOutside() {
  const group = new THREE.Group();
  const r = rng(77);

  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(64, 26),
    new THREE.ShaderMaterial({
      uniforms: { uTime: G.uTime, uNight: G.uNight, uRain: G.uRain, uSunDir: G.uSunDir, uSkyTop: G.uSkyTop, uSkyLow: G.uSkyLow, uLeafSun: G.uLeafSun, uLeafAmb: G.uLeafAmb },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: backdropFrag,
    }),
  );
  backdrop.rotation.y = Math.PI / 2;
  backdrop.position.set(-12, 6, 4);
  backdrop.layers.set(LAYER.outside);
  group.add(backdrop);

  // Dahan: kurva yang merunduk, daun menempel berselang-seling sepanjang dahan.
  const COUNT = 6200;
  const geo = leafGeometry();
  const seeds = new Float32Array(COUNT * 4), hinge = new Float32Array(COUNT * 3), pos = new Float32Array(COUNT * 3);
  const mats: THREE.Matrix4[] = [];
  const twig: THREE.BufferGeometry[] = [];
  const q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  let n = 0, b = 0;
  while (n < COUNT) {
    b++;
    // Dua zona: yang terlihat kamera lewat jendela (z kecil) dan yang dilewati sinar matahari (z besar).
    const sunSide = b % 2 === 0;
    const x = -(1.3 + r() * 4.6);
    const z = sunSide ? 1.1 - x * (0.35 + r() * 0.95) + (r() - 0.5) * 0.9 : 1.6 + x * (0.05 + r() * 1.05);
    const y = sunSide ? 0.9 + r() * 2.9 : 0.5 + Math.pow(r(), 0.7) * 3.4;
    const start = new THREE.Vector3(x, y + 0.35, z);
    const dir = new THREE.Vector3(r() - 0.5, -0.15 - r() * 0.45, r() - 0.5).normalize();
    const len = 0.7 + r() * 1.1;
    const end = start.clone().addScaledVector(dir, len);
    const mid = start.clone().lerp(end, 0.5).add(new THREE.Vector3(0, 0.18 + r() * 0.15, 0));
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    twig.push(new THREE.TubeGeometry(curve, 6, 0.005 + r() * 0.004, 3));
    const hue = Math.pow(r(), 1.35), bs = r();
    const leaves = 34 + Math.floor(r() * 34);
    for (let i = 0; i < leaves && n < COUNT; i++, n++) {
      const t = Math.pow((i + 0.5) / leaves, 0.8);
      curve.getPoint(t, p);
      p.x += (r() - 0.5) * 0.2; p.y += (r() - 0.5) * 0.16; p.z += (r() - 0.5) * 0.2;
      e.set((r() - 0.3) * 1.7, r() * Math.PI * 2, (r() - 0.5) * 1.7);
      q.setFromEuler(e);
      const sc = 0.75 + r() * 0.75;
      s.set(sc, sc, sc);
      mats.push(new THREE.Matrix4().compose(p, q, s));
      seeds.set([r(), Math.min(1, Math.max(0, hue + (r() - 0.5) * 0.35)), t, bs], n * 4);
      hinge.set([start.x, start.y, start.z], n * 3);
      pos.set([p.x, p.y, p.z], n * 3);
    }
  }
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  geo.setAttribute('aHinge', new THREE.InstancedBufferAttribute(hinge, 3));
  const uniforms = { uTime: G.uTime, uGust: G.uGust, uSunDir: G.uSunDir, uLeafSun: G.uLeafSun, uLeafAmb: G.uLeafAmb, uSkyTop: G.uSkyTop, uRain: G.uRain, uWet: G.uWet };
  const leafMat = new THREE.ShaderMaterial({ uniforms, vertexShader: leafVert, fragmentShader: leafFrag, side: THREE.DoubleSide });
  const goboMat = new THREE.ShaderMaterial({ uniforms, vertexShader: leafVert, fragmentShader: leafGoboFrag, side: THREE.DoubleSide });
  const leaves = new THREE.InstancedMesh(geo, leafMat, COUNT);
  mats.forEach((m, i) => leaves.setMatrixAt(i, m));
  leaves.frustumCulled = false;
  leaves.layers.set(LAYER.outside);
  group.add(leaves);

  const rain = createRain({ pos, seed: seeds });
  group.add(rain.group);

  /** Kurangi daun dan garis hujan di mode hemat. Urutan daun sudah acak per dahan, jadi pohon tetap merata. */
  const setDetail = (k: number) => {
    leaves.count = Math.round(COUNT * k);
    (rain.streaks.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.round(1500 * k);
    rain.splashes.geometry.setDrawRange(0, Math.round(rain.splashes.geometry.attributes.position.count * k));
  };
  return { group, leaves, leafMat, goboMat, backdrop, rain, setDetail };
}
