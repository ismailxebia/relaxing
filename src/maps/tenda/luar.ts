import * as THREE from 'three';
import { rng } from '../../core/globals';
import { CAMPUR, TAMBAH, TUTUP, type Bagian } from '../umum';
import { CAHAYA, DASAR, HASH, PANTUL, T, TERANG_LUAR, U } from './cahaya';
import { bahan } from './bahan';

/** Petak tiap pohon di cemara.webp: [u, v, lebar, tinggi], ukuran aslinya dalam meter. Dua pertama pinus, dua terakhir cemara. */
const PETAK: { uv: [number, number, number, number]; w: number; h: number }[] = [
  { uv: [0.00313, 0.00313, 0.35586, 0.97708], w: 7.23, h: 14.89 }, { uv: [0.36289, 0.00313, 0.23828, 0.73125], w: 7.62, h: 17.55 },
  { uv: [0.60508, 0.00313, 0.2043, 0.78854], w: 6.53, h: 18.93 }, { uv: [0.81328, 0.00313, 0.17539, 0.58594], w: 5.61, h: 14.06 },
];
/** Pohon dekat: [petak, x, z, tinggi, dibalik]. Dua pertama juga membentuk bayangan dan berkas cahaya. */
const DEKAT: [number, number, number, number, boolean][] = [[0, 4.1, -13.2, 11.6, false], [3, -6.3, -14.5, 13.5, true], [1, 8.6, -17, 15, true], [2, 6.6, -21, 17, false], [1, -10.5, -19, 15.5, false], [2, 12.5, -13, 16, true], [3, -12.5, -11, 13, false]];

/** Garis tepi danau: tanah ada di sisi z yang lebih besar. Teluk kecil di tengah, daratan menjorok di kanan dan kiri. */
const tepi = (x: number) => -5.75 + 0.55 * Math.sin(x * 0.55 + 0.5) + 0.22 * Math.sin(x * 1.7 + 2) - 9.5 * THREE.MathUtils.smoothstep(x, 1.3, 5.2) - 10 * THREE.MathUtils.smoothstep(-x, 3.6, 8.5);
const tanah = (x: number, z: number) => { const s = z - tepi(x), k = THREE.MathUtils.smoothstep(s, -0.4, 3.6), dekat = THREE.MathUtils.smoothstep(z, -3.6, -1.6); return s < -0.4 ? T.air - 0.06 + (s + 0.4) * 0.16 : T.air - 0.06 + (-T.air + 0.045) * k + (1 - dekat) * k * (0.035 * Math.sin(x * 1.3 + z * 0.7) + 0.022 * Math.sin(x * 2.9 - z * 2.1 + 1)); };

const LANGIT = /* glsl */ `${HASH}${CAHAYA} uniform vec3 uGunung; varying vec3 vW;
float punggung(float a,float fr,float sd){ float s=0.,k=.5,f=fr; for(int i=0;i<5;i++){ float n=textureLod(uAcak,vec2(a*f+sd,sd*1.7),0.).r; s+=k*(i<3?1.-abs(n*2.-1.)*1.5:n); k*=.5; f*=2.07; } return s; }
void main(){
  vec3 d=normalize(vW-cameraPosition),k=uSuryaArah; float e=d.y,a=atan(d.x,-d.z)*.1592,s=max(dot(d,k),0.);
  vec3 c=mix(uLgtA,uLgtB,smoothstep(-.02,.52,e)); c+=uSurya*(.050*pow(s,5.)+.16*pow(s,48.)*(1.-.6*uMalam));
  /* awan tipis yang hanyut */
  { vec2 p=d.xz/(max(e,0.)+.16); float w=textureLod(uAcak,p*vec2(.050,.115)+vec2(uTime*.0007,.2),0.).r*.6+textureLod(uAcak,p*vec2(.13,.31)-vec2(uTime*.0011,0.),0.).g*.4; w=smoothstep(.47,.74,w)*smoothstep(.02,.20,e); c=mix(c,(uLgtA*1.05+uSurya*(.055+.25*s*s*s*s))*(1.-.35*uMalam),w*.62); }
  if(uMalam>.02){ vec2 g=vec2(a*6.2832/.0105,e/.0105),i=floor(g); vec2 h=hash22(i),q=fract(g)-.2-h*.6; float m=hash12(i+4.7),b=step(.955,m)*pow(fract(m*91.7),5.); c+=vec3(.85,.92,1.)*exp(-dot(q,q)*42.)*(b*1.5+step(.955,m)*.10)*(.75+.25*sin(uTime*(1.+h.x*2.)+h.y*40.))*uMalam*smoothstep(.10,.32,e); }
  { float r=mix(.99990,.99986,uMalam),x=smoothstep(r-.00006,r+.00002,dot(d,k)); c+=uSurya*x*mix(5.,2.6*(.7+.5*textureLod(uAcak,d.xy*9.,0.).r),uMalam); }
  /* tiga lapis gunung; makin jauh makin larut di udara */
  for(int i=0;i<3;i++){ float n=float(i),fr=i==0?1.05:i==1?1.7:2.6,p=punggung(a,fr,.13+n*.31),t=(i==0?.085+.250*p*smoothstep(-.17,.03,a)*(1.-.45*smoothstep(.02,.16,a)):i==1?.045+.150*p:.030+.075*p);
    if(i==2) t+=.010*textureLod(uAcak,vec2(a*21.,.4),0.).b+.006*textureLod(uAcak,vec2(a*70.,.7),0.).b; float w=fwidth(e)*1.2+.0004,m=smoothstep(w,-w,e-t); if(m<.001) continue;
    /* lereng yang menghadap cahaya lebih terang; salju tipis di puncak terjauh */
    vec2 q=vec2(a*fr*3.2+e*1.4,e*2.4-a*fr*1.1); float r0=textureLod(uAcak,q,0.).r,r1=textureLod(uAcak,q+vec2(.018,.010)*sign(k.x+.001),0.).r,lereng=clamp((r0-r1)*7.+.5,0.,1.),dl=clamp((t-e)/t,0.,1.);
    vec3 b=uGunung*(.50+.55*lereng)*(i==2?.55:1.)+uSurya*.020*lereng; if(i==0) b=mix(b,(uLgtA*.45+uLgtB*.35)*(.60+.55*lereng)+uSurya*.03*lereng,smoothstep(.50,.10,dl+.35*r0)*.75);
    vec3 udara=mix(uLgtA*.72+uLgtB*.10,uKabut,smoothstep(.0,1.,dl))+uSurya*.10*pow(s,6.); m*=1.; c=mix(c,mix(b,udara,clamp((i==0?.62:i==1?.44:.20)+.55*dl*dl+uKabutK*9.,0.,.97)),m); }
  gl_FragColor=vec4(c,1.); }`;

/* Pohon: foto dari model 3D. b = kerapatan; arah permukaan dibulatkan supaya tajuknya terasa berisi. */
const POHONF = /* glsl */ `${HASH}${CAHAYA} uniform sampler2D uCemara; varying vec2 vT; varying vec3 vW,vX; varying vec4 vR,vP; varying vec3 vA,vS;
void main(){ vec2 q=clamp(vT+ayun(vT,vP.x)*vP.w,.002,.998),uv=vR.xy+q*vR.zw; vec3 b=texture2D(uCemaraN,uv).rgb; float a=smoothstep(.20,.60,b.b); if(a<.01) discard;
  vec2 n=(b.rg*2.-1.)*vec2(vP.y,1.); float r0=textureLod(uCemaraN,uv,5.).b; n=mix(n,vec2((q.x-.5)*1.5*vP.y,.25),.40); vec3 N=normalize(vec3(n,sqrt(max(1.-dot(n,n),.06))));
  vec3 t=pow(texture2D(uCemara,uv).rgb,vec3(2.2)); float daun=smoothstep(.0,.012,t.g-t.r*.93); vec3 alb=t*vP.z*mix(vec3(1.),vec3(.80,1.06,.66),daun); float dalam=smoothstep(.20,.95,r0),gelap=mix(1.20,.42,dalam);
  vec3 E=mix(vS,vA,clamp(N.y*.55+.45,0.,1.))*gelap; float nk=dot(N,uSuryaArah),dp=max(dot(normalize(vW-cameraPosition),uSuryaArah),0.);
  E+=uSurya*(max(nk,0.)*.8+(1.05-dalam)*daun*(.10+.9*pow(dp,5.))); 
  vec3 v=uApi.xyz-vW; float d2=dot(v,v); E+=uApiWarna*uApi.w*max(dot(N,v)/sqrt(d2)*.7+.3,0.)/(d2+.5)*1.5;
  vec3 c=kabuti(alb*E,vW,1.); gl_FragColor=vec4(c*a,a); }`;
const POHONV = (inst: boolean) => `${CAHAYA} ${inst ? 'attribute vec4 aR,aP;' : 'uniform vec4 uR,uQ;'} varying vec2 vT; varying vec3 vW,vX,vA,vS; varying vec4 vR,vP; void main(){ vT=uv; vR=${inst ? 'aR' : 'uR'}; vP=${inst ? 'aP' : 'uQ'}; if(vP.y<0.) vT.x=1.-vT.x; vec4 w=modelMatrix*${inst ? 'instanceMatrix*' : ''}vec4(position,1.); vW=w.xyz; vA=uLgtB*.7+uLgtA*.25; vS=uLgtA*.40+uKabut*.12; gl_Position=projectionMatrix*viewMatrix*w; }`;

export function createLuar(flora: Map<string, Bagian>, batu: Bagian, tex: { tanah: THREE.Texture; tanahN: THREE.Texture; kulit: THREE.Texture }) {
  const g = new THREE.Group(), pra = new THREE.Group(), r = rng(77), cermin = (o: THREE.Object3D) => { o.layers.enable(PANTUL); return o; }; g.add(pra);
  const quad = (w: number, h: number) => new THREE.PlaneGeometry(w, h), tambah = (o: THREE.Mesh, order: number) => { o.renderOrder = order; o.frustumCulled = false; g.add(o); return o; };

  /* ---------- langit dan gunung ---------- */
  const langit = tambah(new THREE.Mesh(quad(360, 150), new THREE.ShaderMaterial({ ...TUTUP, depthWrite: false, uniforms: { ...U }, fragmentShader: LANGIT, vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }' })), 1); langit.position.set(0, 40, -110); cermin(langit);

  /* ---------- hutan di seberang danau ---------- */
  { const list: { z: number; m: THREE.Matrix4; R: number[]; P: number[] }[] = []; for (let i = 0; i < 230; i++) { const baris = i % 5, z = -58 - baris * 4.5 - r() * 4, x = (r() * 2 - 1) * (52 + baris * 6), k = r() < 0.34 ? Math.floor(r() * 2) : 2 + Math.floor(r() * 2), p = PETAK[k], h = (6.6 + 6.2 * r() * r() + baris * 0.75) * (0.86 + 0.24 * Math.sin(x * 0.11 + 1) ** 2), w = (h / p.h) * p.w * (0.95 + r() * 0.35); list.push({ z, m: new THREE.Matrix4().makeScale(w, h, 1).setPosition(x, T.air + h * 0.46 + baris * 0.25, z), R: p.uv, P: [r() * 6, r() < 0.5 ? -1 : 1, k < 2 ? 2.2 : 1.15, 0.25] }); }
    list.sort((a, b) => a.z - b.z); const geo = quad(1, 1); geo.setAttribute('aR', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((l) => l.R)), 4)); geo.setAttribute('aP', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((l) => l.P)), 4));
    const m = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ ...CAMPUR, uniforms: { ...U }, vertexShader: POHONV(true), fragmentShader: POHONF }), list.length); list.forEach((l, i) => m.setMatrixAt(i, l.m)); m.frustumCulled = false; m.renderOrder = 2; cermin(m); g.add(m); }

  /* ---------- danau ---------- */
  const air = tambah(new THREE.Mesh(new THREE.PlaneGeometry(170, 72), new THREE.ShaderMaterial({
    ...TUTUP, uniforms: { ...U }, vertexShader: 'uniform mat4 uPantulVP; varying vec3 vW; varying vec4 vC; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vC=uPantulVP*w; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `${HASH}${CAHAYA} uniform sampler2D uPantul; varying vec3 vW; varying vec4 vC; void main(){
      vec3 V=cameraPosition-vW; float l=length(V); V/=l; vec2 p=vW.xz; float t=uTime,jauh=1./(1.+l*.05);
      vec2 n=(texture2D(uAcak,p*vec2(.055,.10)+vec2(t*.006,t*.011)).rg-.5)*.55+(texture2D(uAcak,p*vec2(.19,.42)+vec2(-t*.013,t*.017)).gr-.5)*.40+(texture2D(uAcak,p*vec2(.6,1.3)+vec2(t*.02,-t*.03)).rg-.5)*.16*jauh; n*=(.25+.75*uGust)*(.6+.8*texture2D(uAcak,p*.013+t*.001).g);
      vec2 uv=vC.xy/vC.w*.5+.5+vec2(n.x*.030,n.y*.110)*vec2(jauh+.15,jauh+.22); vec3 rf=textureLod(uPantul,clamp(uv,.002,.998),1.+1.5*jauh).rgb;
      vec3 N=normalize(vec3(n.x*.16,1.,n.y*.16)); float F=.03+.97*pow(1.-clamp(dot(N,V),0.,1.),4.); vec3 dasar=(uLgtB*.05+uLgtA*.03)*vec3(.55,.9,.85); vec3 c=mix(dasar,rf*vec3(.90,.95,.97),clamp(F*1.12,0.,.96));
      vec3 v=uApi.xyz-vW; c+=uApiWarna*uApi.w*pow(max(dot(reflect(-V,normalize(vec3(n.x*.5,1.,n.y*.5))),normalize(v)),0.),40.)*.02;
      gl_FragColor=vec4(kabuti(c,vW,.8),1.); }`,
  })), 3); air.rotation.x = -Math.PI / 2; air.position.set(0, T.air, -40);

  /* ---------- tanah ---------- */
  { const NX = 130, NZ = 130, pos: number[] = [], uv: number[] = [], idx: number[] = []; for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const a = (i / NX) * 2 - 1, x = Math.sign(a) * Math.abs(a) ** 1.5 * 20, z = -1.05 - (j / NZ) ** 1.4 * 24; pos.push(x, tanah(x, z), z); uv.push(x * 0.36, -z * 0.36); if (i < NX && j < NZ) { const k = j * (NX + 1) + i; idx.push(k, k + 1, k + NX + 1, k + 1, k + NX + 2, k + NX + 1); } }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    tambah(new THREE.Mesh(geo, bahan({ luar: true, sisi: THREE.DoubleSide, map: tex.tanah, nor: tex.tanahN, warna: 0xd8dcc8, uniforms: { tKecil: { value: tex.tanahN } }, fragPars: 'uniform sampler2D tKecil;', frag: `if(N.y<0.) N=-N; ao=texture2D(tKecil,vT).b*texture2D(tKecil,vT*.37+.3).b*1.25; float basah=1.-smoothstep(.02,.22,vW.y-(${T.air.toFixed(3)})+.05*vnoise(vW.xz*3.)); alb*=mix(1.,.38,basah); float hangus=length((vW.xz-uApi.xz)*vec2(1.,1.1)); alb*=.9; alb=mix(alb,vec3(.030,.026,.022),smoothstep(.95,.45,hangus)*.85); alb*=mix(.55,1.,smoothstep(-1.1,-1.9,vW.z));` })), 4); }

  /* ---------- rumput ---------- */
  { const jenis = [...flora.values()].sort((a, b) => a.h - b.h), tempat: { x: number; z: number; s: number; k: number }[] = [];
    for (let i = 0; i < 900 && tempat.length < 330; i++) { const x = (r() * 2 - 1) * 6.5, z = -1.35 - r() ** 0.8 * 7.5, s = z - tepi(x), api = Math.hypot(x - U.uApi.value.x, z - U.uApi.value.z); if (s < 0.1 || api < 1.05) continue; const jalan = Math.exp(-((x + 0.2) ** 2) / 0.35) * THREE.MathUtils.smoothstep(z, -4, -1.2); if (r() < jalan * 1.1) continue; const pinggir = s < 0.9; tempat.push({ x, z, s: (pinggir ? 1.05 : 0.95) * (0.75 + 0.6 * r()), k: pinggir ? jenis.length - 1 - Math.floor(r() * 3) : Math.floor(r() ** 1.2 * jenis.length) }); }
    // bingkai kiri dan kanan pintu
    for (let i = 0; i < 34; i++) { const a = i % 2 ? 1 : -1; tempat.push({ x: a * (0.42 + r() * 0.9), z: -1.42 - r() * 0.7, s: 0.8 + r() * 0.5, k: Math.floor(r() * jenis.length) }); }
    jenis.forEach((b, k) => { const L = tempat.filter((t) => t.k === k); if (!L.length) return; const tn = rng(k + 5), m = new THREE.InstancedMesh(b.geo, new THREE.ShaderMaterial({
      ...TUTUP, side: THREE.DoubleSide, alphaToCoverage: true, uniforms: { ...U, tMap: { value: b.mat.map } },
      vertexShader: `${HASH}${CAHAYA}${TERANG_LUAR} varying vec2 vT; varying vec3 vD,vB,vW; void main(){ vT=uv; mat4 M=modelMatrix*instanceMatrix; vec4 w=M*vec4(position,1.); vec3 o=M[3].xyz; float h=position.y,t=uTime; w.xz+=h*h*(uGust*1.6+.12)*(vec2(sin(t*1.3+o.x*1.7+o.z),cos(t*1.1+o.z*1.9))*.5+vec2(sin(t*3.1+o.x*5.+h*9.),0.)*.18); vW=w.xyz; vec3 N=normalize(mat3(M)*normal*.6+vec3(0.,.7,0.)); float ao=.35+.65*smoothstep(0.,.10,h); vD=terangLuar(w.xyz,N,vec3(1.),.0,ao,2.); vB=terangLuar(w.xyz,-N,vec3(1.),0.,ao,2.)*.55; float bl=max(dot(normalize(w.xyz-cameraPosition),uSuryaArah),0.); vD+=uSurya*bayang(w.xyz,2.)*pow(bl,4.)*.55*smoothstep(0.,.08,h); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `${HASH}${CAHAYA} uniform sampler2D tMap; varying vec2 vT; varying vec3 vD,vB,vW; void main(){ vec4 t=texture2D(tMap,vT); float a=smoothstep(.30,.30+max(fwidth(t.a),.1),t.a); if(a<.02) discard; vec3 c=t.rgb*vec3(1.75,1.75,1.20)*(gl_FrontFacing?vD+vB*.4:vB+vD*.4); gl_FragColor=vec4(kabuti(c,vW,1.),a); }`,
    }), L.length); const o = new THREE.Object3D(); L.forEach((t, i) => { o.position.set(t.x, tanah(t.x, t.z) - 0.012, t.z); o.rotation.set((tn() - 0.5) * 0.2, tn() * 6.28, (tn() - 0.5) * 0.2); o.scale.setScalar(t.s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.frustumCulled = false; m.renderOrder = 5; g.add(m); }); }

  /* ---------- pohon dekat ---------- */
  DEKAT.forEach(([k, x, z, h, balik], i) => {
    const p = PETAK[k], w = (h / p.h) * p.w, m = new THREE.Mesh(quad(w, h), new THREE.ShaderMaterial({ ...CAMPUR, uniforms: { ...U, uR: { value: new THREE.Vector4(...p.uv) }, uQ: { value: new THREE.Vector4(i * 2.3, balik ? -1 : 1, k < 2 ? 2.4 : 1.2, 1) } }, vertexShader: POHONV(false), fragmentShader: POHONF }));
    m.position.set(x, DASAR + h / 2, z); tambah(m, 6 + (30 + z) * 0.02); cermin(m); if (i < 2) { U.uPohon.value[i].set(x, z, balik ? -w : w, h); U.uPohonUV.value[i].set(...p.uv); }
  });

  /* ---------- kabut yang melayang di atas danau ---------- */
  ([[-14, 1.2, 6.2], [-20, 1.9, 6.1], [-27, 2.8, 3.5], [-39, 4.0, 3.4], [-54, 6.5, 3.3]] as const).forEach(([z, h, o], i) => {
    const m = new THREE.Mesh(quad(-z * 3.4, h), new THREE.ShaderMaterial({ ...CAMPUR, uniforms: { ...U, uI: { value: i * 0.37 }, uTb: { value: [0.25, 0.5, 0.8, 1, 1.2][i] } }, vertexShader: 'varying vec2 vQ; varying vec3 vW; void main(){ vQ=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `${HASH}${CAHAYA} uniform float uI,uTb; varying vec2 vQ; varying vec3 vW; void main(){ vec2 p=vW.xy*vec2(.030,.075)+vec2(uI*3.1,uI); float t=uTime,n=texture2D(uAcak,p+vec2(t*.0032*(1.+uI),0.)).r*.6+texture2D(uAcak,p*2.3+vec2(-t*.0025,t*.0014)).g*.4; float y=vQ.y,a=smoothstep(0.,.16,y)*smoothstep(1.,.18,y+(.5-n)*.9)*smoothstep(.34,.62,n+.22*(1.-y)); a*=clamp(uKabutK*46.*uTb,0.,.82)*smoothstep(0.,.12,vQ.x)*smoothstep(1.,.88,vQ.x); float s=max(dot(normalize(vW-cameraPosition),uSuryaArah),0.); vec3 c=(uKabut*1.05+uSurya*(.05*s*s*s+.12*pow(s,24.)))*(.88+.24*n); gl_FragColor=vec4(c*a,a); }` }));
    m.position.set(0, T.air + h * 0.46, z); tambah(m, o); if (i > 1) cermin(m);
  });

  /* ---------- api unggun ---------- */
  const A = U.uApi.value, api = new THREE.Group(), dasar = tanah(A.x, A.z); api.position.set(A.x, dasar, A.z); g.add(api);
  const cincin = new THREE.Mesh(batu.geo, bahan({ luar: true, map: batu.mat.map, nor: batu.mat.normalMap, warna: 0xcfc4b4, frag: 'float jr=length(vL.xz); ao=mix(.45,1.,smoothstep(-.02,.16,vL.y)); alb*=mix(.35,1.,smoothstep(.36,.60,jr)); nyala=uApiWarna*min(uApi.w,1.5)*(.9*pow(vnoise(vL.xz*22.+vnoise(vL.xz*60.)),3.)*(.7+.3*sin(uTime*2.+vL.x*30.)))*smoothstep(.40,.16,jr)*smoothstep(.12,.0,vL.y)*3.;' })); cincin.scale.setScalar(0.74); cincin.position.y = 0.05; cincin.renderOrder = 5; api.add(cincin);
  const kayu = bahan({ luar: true, map: tex.kulit, warna: 0x9a8674, frag: 'float ujung=length(vec2(vW.x-uApi.x,vW.z-uApi.z)); float gosong=smoothstep(.30,.10,ujung); alb*=mix(1.,.10,gosong); vec2 kl=vec2(atan(vL.x,vL.z)*2.4,vL.y*44.); float rt=abs(vnoise(kl*1.6)-.5)*2.; float bara=smoothstep(.20,.02,rt)*smoothstep(.20,.07,ujung)*smoothstep(.36,.20,vW.y-uApi.y+.24)*(.75+.25*sin(uTime*1.7+vL.y*20.)); nyala=vec3(1.,.22,.03)*bara*min(uApi.w,1.5)*1.6; ao=.8;' });
  for (let i = 0; i < 5; i++) { const a = i * 1.26 + 0.75 + 0.2 * Math.sin(i * 4), L = 0.46 + 0.07 * Math.sin(i * 3), c = new THREE.CylinderGeometry(0.026 + 0.006 * Math.sin(i * 2), 0.036 + 0.006 * Math.cos(i), L, 12, 5), q = c.attributes.position; for (let k = 0; k < q.count; k++) { const s = 1 + 0.10 * Math.sin(q.getY(k) * 30 + i) + 0.07 * Math.sin(Math.atan2(q.getZ(k), q.getX(k)) * 3 + i); q.setX(k, q.getX(k) * s); q.setZ(k, q.getZ(k) * s); } c.computeVertexNormals(); const u = c.attributes.uv; for (let k = 0; k < u.count; k++) u.setXY(k, u.getX(k) * 0.5 + i * 0.13, u.getY(k) * 0.8); const o = new THREE.Mesh(c, kayu); o.position.set(Math.cos(a) * 0.15, 0.19, Math.sin(a) * 0.15); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-Math.cos(a) * 0.62, 0.72 + 0.1 * Math.sin(i * 5), -Math.sin(a) * 0.62).normalize()); o.renderOrder = 5; api.add(o); }
  const uNyala = { value: 1 };
  const lidah = new THREE.Mesh(quad(0.86, 1.10), new THREE.ShaderMaterial({ ...TAMBAH, uniforms: { ...U, uNyala, uO: { value: new THREE.Vector3(A.x, dasar + 0.10, A.z) } },
    vertexShader: 'varying vec3 vW; uniform vec3 uO; void main(){ vec3 d=normalize(vec3(cameraPosition.x-uO.x,0.,cameraPosition.z-uO.z)),r=vec3(d.z,0.,-d.x); vec3 w=uO+r*position.x+vec3(0.,position.y+.52,0.)+d*.12; vW=w; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
    // Nyala api: gas panas yang naik dan robek oleh pusaran, dijumlahkan sepanjang garis pandang.
    fragmentShader: `${HASH} uniform sampler2D uAcak; uniform float uTime,uGust,uNyala; uniform vec3 uO; varying vec3 vW;
      float n3(vec3 p){ float z=p.z*6.,i=floor(z),f=fract(z); f=f*f*(3.-2.*f); vec2 a=p.xy+i*vec2(.373,.617); return mix(textureLod(uAcak,a,0.).r,textureLod(uAcak,a+vec2(.373,.617),0.).r,f); }
      void main(){ vec3 d=normalize(vW-cameraPosition),P=vW-uO; float t=uTime; vec3 S=vec3(0.); float T=1.,st=.036,j=hash12(gl_FragCoord.xy+fract(t)*61.); P+=d*(st*(j-9.));
        for(int i=0;i<18;i++){ vec3 p=P+d*st*float(i); float y=p.y/.78; if(y<-.02||y>1.25) continue; float up=t*.95; vec3 q=p; q.xz+=(vec2(n3(vec3(p.xz*.9+vec2(0.,p.y*.50-up*.40),.1+t*.05)),n3(vec3(p.zx*.9+vec2(.4,p.y*.50-up*.42),.6+t*.05)))-.5)*(.10+.62*max(y,0.))*.62; q.x-=uGust*.20*max(y,0.)*max(y,0.);
          float rd=length(q.xz),R=.165*pow(max(1.-y*.90,0.),.62)*(.55+.45*smoothstep(-.02,.22,y)),n=n3(vec3(q.x*1.6+.2,p.y*.95-up*.80,q.z*1.6+t*.06)),m=n3(vec3(q.x*3.6,p.y*2.1-up*1.7,q.z*3.6+.3)); float k=(1.-rd/max(R,.004))*.85+(n-.5)*2.3+(m-.5)*.9-y*.42+.06; k=smoothstep(.0,.62,k)*smoothstep(1.2,.35,y); if(k<.004) continue;
          vec3 w=mix(vec3(1.5,.21,.014),vec3(3.0,.98,.13),smoothstep(.10,.75,k)); w=mix(w,vec3(4.2,2.1,.55),smoothstep(.66,1.,k)*(1.-y)); S+=T*w*k*st*8.; T*=1.-k*.20; }
        gl_FragColor=vec4(S*uNyala,1.); }` })); lidah.frustumCulled = false; lidah.renderOrder = 7.2; g.add(lidah);
  // percikan yang naik lalu padam
  const NP = 26, bp = new Float32Array(NP * 3); for (let i = 0; i < NP; i++) { bp[i * 3] = r(); bp[i * 3 + 1] = r(); bp[i * 3 + 2] = r(); } const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(bp, 3));
  const percik = new THREE.Points(pg, new THREE.ShaderMaterial({ ...TAMBAH, uniforms: { ...U, uNyala, uO: { value: new THREE.Vector3(A.x, dasar + 0.2, A.z) } },
    vertexShader: 'uniform float uTime,uGust,uNyala; uniform vec2 uRes; uniform vec3 uO; varying float vK; void main(){ float u=.22+.2*position.x,t=uTime*u+position.y*7.,c=floor(t),f=fract(t); vec3 h=fract(sin(vec3(c*12.9+position.x*78.,c*39.3+position.y*11.,c*7.7+position.z*51.))*43758.5); vec3 w=uO+vec3((h.x-.5)*.16+sin(f*9.+h.y*6.)*.05*f-uGust*.35*f*f,f*(.7+h.z*1.1),(h.y-.5)*.16+cos(f*8.+h.z*6.)*.05*f); vK=step(.35,h.x)*smoothstep(0.,.05,f)*pow(1.-f,1.6)*uNyala; vec4 v=viewMatrix*vec4(w,1.); gl_Position=projectionMatrix*v; gl_PointSize=max(uRes.y*.0062/-v.z*(.7+.6*h.y),1.2); }',
    fragmentShader: 'varying float vK; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(7.,2.6,.55)*vK*smoothstep(.5,.1,d),1.); }' })); percik.frustumCulled = false; percik.renderOrder = 7.3; g.add(percik);
  /** 0..1 nyala api. */
  const nyala = (k: number) => { uNyala.value = k; lidah.visible = percik.visible = k > 0.01; };
  return { group: g, nyala };
}
