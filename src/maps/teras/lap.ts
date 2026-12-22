import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ScreenRig } from '../../world/computer';
import { canvasTex, rbox, roundRect } from '../../world/geo';
import { DUNIA, HASH, LAMPS, U } from './light';
import { bahan, TAMBAH } from './material';
import type { Bagian } from './plants';
import { cermin } from './terrace';

/** Layar laptop 15 inci, meter. */
export const LAYAR = { w: 0.336, h: 0.189 };
const LX = 0.012, HINGE = new THREE.Vector3(LX, 0.676, -0.262), LERENG = 0.105, REBAH = 0.34;

/** Selimut wol di atas paha: rata di antara dua paha, menggantung di samping dan di depan lutut. */
function selimut() {
  const NU = 104, NV = 84, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const hip = [0.36, 0.527], knee = [-0.52, 0.630], R = 0.105, dz = knee[0] - hip[0], dy = knee[1] - hip[1], L = Math.hypot(dz, dy), a0 = Math.atan2(dy, -dz);
  /** t meter dari pinggul -> z, y, dan kemiringan f; arah normalnya (sin f, cos f) di bidang z-y. */
  const spine = (t: number) => {
    if (t < L) { const k = t / L; return [hip[0] + dz * k, hip[1] + dy * k + 0.012 * Math.sin(k * Math.PI), a0] as const; }
    const arc = R * (a0 + Math.PI / 2 - 0.12), s = Math.min(t - L, arc), d = t - L - s, f = a0 - s / R;
    return [knee[0] + R * (Math.sin(f) - Math.sin(a0)) - d * Math.cos(f), knee[1] + R * (Math.cos(f) - Math.cos(a0)) + d * Math.sin(f), f] as const;
  };
  const T = L + 0.72, S = 0.68;
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const t = (j / NV) * T, s = (i / NU * 2 - 1) * S, d = Math.abs(s), sg = Math.sign(s), [z, y, th] = spine(t), lutut = Math.max(0, t - L * 0.86);
    const flat = 0.232 + 0.014 * Math.sin(t * 5), r = 0.088; let x: number, n: number; // n = sepanjang normal
    const thigh = (v: number) => -0.030 * Math.exp(-((v / 0.060) ** 2)) * (1 - 0.35 * Math.min(1, t / L)) - 0.055 * Math.max(0, (v - 0.15) / 0.08) ** 2 * 0.35;
    if (d < flat) { x = d; n = thigh(d); }
    else if (d < flat + r * 1.45) { const q = (d - flat) / r; x = flat + r * Math.sin(q); n = thigh(flat) - r * (1 - Math.cos(q)); }
    else { const q = d - flat - r * 1.45; x = flat + r * Math.sin(1.45) + q * 0.20; n = thigh(flat) - r * (1 - Math.cos(1.45)) - q * 0.97; }
    // Lipatan: halus di atas paha, dalam di bagian yang menggantung.
    const hang = Math.min(1, Math.max(0, d - flat) / 0.22), fold = Math.sin(t * 17 + sg * 1.3 + Math.sin(t * 5.1 + sg) * 1.6 + d * 3);
    x += hang * (0.026 * fold + 0.012 * Math.sin(t * 41 + sg * 2)); const drop = Math.min(1, lutut / 0.4);
    const ker = 0.0055 * Math.sin(s * 23 + t * 14 + Math.sin(t * 9 + s * 5) * 1.8) + 0.0035 * Math.sin(t * 38 - s * 17 + Math.sin(s * 19) * 1.2), front = drop * (0.024 * Math.sin(s * 27 + Math.sin(t * 6) * 0.8) + 0.010 * Math.sin(s * 61 + 1));
    n += ker * (1 - hang * 0.6) + front * (1 - hang);
    pos.push(LX + sg * x, y + n * Math.cos(th), z + n * Math.sin(th)); uv.push(s / 0.62 + 0.5, t / 0.62);
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i; idx.push(a, a + 1, a + NU + 1, a + 1, a + NU + 2, a + NU + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/** Huruf keyboard, satu tekstur untuk seluruh papan ketik. */
const BARIS = [
  ['esc', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12', ''],
  ['`', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', 'hapus:1.5'],
  ['tab:1.5', 'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '[', ']', '\\'],
  ['caps:1.78', 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';', "'", 'enter:1.78'],
  ['shift:2.32', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '/', 'shift:2.32'],
  ['fn', 'ctrl', 'opt', 'cmd:1.25', ':5.4', 'cmd:1.25', 'opt', '◂', '▾', '▸'],
];

const LAYARF = /* glsl */ `${HASH}${DUNIA}
uniform float uPower,uVideo,uStatic,uWatch,uScan; uniform sampler2D uOsd; uniform vec4 uLampu[${LAMPS}]; uniform vec3 uLampuWarna; varying vec2 vUv; varying vec3 vW,vN;
/* layar idle: bukit berkabut saat matahari terbenam */
vec3 hiasan(vec2 u){
  float y=u.y; vec3 c=mix(vec3(1.,.46,.17),vec3(.55,.30,.27),smoothstep(.40,.60,y)); c=mix(c,vec3(.10,.19,.24),smoothstep(.55,.92,y));
  float d=length((u-vec2(.63,.47))*vec2(1.78,1.)); c+=vec3(1.,.50,.18)*(smoothstep(.062,.057,d)*.9+exp(-d*7.)*.40);
  for(int i=0;i<5;i++){ float k=float(i),h=.46-.085*k+.085*(fbm(vec2(u.x*(2.2+k*.7)+k*7.3,k))-.5)*(1.2+k*.25)*2.; float m=smoothstep(.003,-.003,y-h);
    vec3 b=mix(vec3(.62,.30,.20),vec3(.018,.045,.052),(k+1.)/5.); b=mix(b,vec3(.80,.42,.24),smoothstep(.0,.16,h-y)*.30*(1.-k/5.)); c=mix(c,b,m); }
  c+=vec3(1.,.5,.2)*.05*fbm(vec2(u.x*3.-uTime*.02,u.y*7.))*smoothstep(.55,.2,y); return c*c*1.15;
}
/* yang dilihat kaca layar: langit-langit, lampu gantung, dan jendela rumah di belakang penonton */
vec3 pantulan(vec3 P,vec3 R,float lod){
  vec3 c=dunia(P,R,lod);
  if(R.x<-.001){ float t=(P.x+.92)/-R.x; vec3 h=P+R*t; float s=.03+lod*.05;
    float m=pita(h.z,.95,3.3,s)*pita(h.y,.95,2.22,s); m*=1.-.8*(1.-smoothstep(.03,.03+s,abs(h.z-2.1))); m*=1.-.7*(1.-smoothstep(.02,.02+s,abs(h.y-1.62)));
    c=mix(c,uHangat*(.55+.45*sin(h.z*26.+sin(h.z*5.)*2.))*(.55+.6*exp(-pow(h.y-1.7,2.)*2.)),m); }
  for(int i=0;i<6;i++){ float k=float(i); vec3 b=vec3(.98-.02*k,2.24-.10*sin(k*1.7),.7+k*.62); vec3 v=normalize(b-P); float a=dot(v,R); c+=uLampuWarna*5.*step(.01,uLampu[0].w)*smoothstep(.99982-lod*.0010,.99996,a)/(1.+lod*2.); }
  return c;
}
void main(){
  vec2 uv=vUv,c=uv*2.-1.; vec3 N=normalize(vN),V=normalize(vW-cameraPosition);
  vec3 img=vec3(0.); if(uVideo<.999){ img=hiasan(uv); vec4 o=texture2D(uOsd,uv); img=mix(img,vec3(1.08,.95,.80)*1.1,o.a); }
  /* memuat: titik-titik yang bernapas */
  vec2 q=(uv-.5)*vec2(1.7778,1.); float dt=0.; for(int i=0;i<3;i++){ float k=float(i); dt+=smoothstep(.0125,.0095,length(q-vec2((k-1.)*.045,0.)))*(.25+.75*pow(.5+.5*sin(uTime*4.-k*.9),2.)); }
  img=mix(img,vec3(.010,.013,.016)+vec3(1.,.66,.34)*dt,uStatic);
  float on=smoothstep(.1,.9,uPower); img*=on; float a=mix(1.,1.-on,uVideo); img*=1.-uVideo;
  float F=.040+.96*pow(clamp(1.+dot(V,N),0.,1.),5.); vec3 R=reflect(V,N); 
  /* debu dan titik air kecil di kaca */
  vec2 gp=uv*vec2(64.,36.); vec2 gi=floor(gp),h=hash22(gi),f=fract(gp)-.5-(h-.5)*.6; float r=.08+.14*h.x*h.x,l=length(f)/r,bt=step(hash12(gi+3.3),.055*uHujan)*smoothstep(1.,.75,l)*smoothstep(1.,.2,uWatch*.55+.2);
  R=normalize(R+vec3(f/r*bt*.55,0.));
  vec3 rf=(min(pantulan(vW,R,.35),vec3(9.))*1.5+min(langit(R,4.),vec3(6.))*.45)*F;
  float smudge=smoothstep(.35,.8,fbm(uv*vec2(5.,3.)+4.)); rf+=uHangat*.0022*smudge*(1.-uv.x*.6);
  rf+=bt*(uHangat*.05*smoothstep(-.2,-.9,f.y/r)+langit(vec3(0.,.5,.8),2.)*.4);
  gl_FragColor=vec4(img*1.25+rf+vec3(.0035,.0042,.005)*(1.-uVideo),a);
}`;

export function createLap(tex: { wol: THREE.Texture; wolN: THREE.Texture }, props: Map<string, Bagian>, touch: boolean) {
  const group = new THREE.Group();
  /* ---------- selimut ---------- */
  const wol = bahan({
    map: tex.wol, nor: tex.wolN, warna: 0xffffff, kasar: 0.95, tembus: 0.10, sisi: THREE.DoubleSide,
    uniforms: { tWolN: { value: tex.wolN } }, fragPars: 'uniform sampler2D tWolN;',
    frag: `ao=mix(.55,1.,texture2D(tWolN,vT).b)*mix(.25,1.,smoothstep(.05,.62,vW.y));
      /* bayangan laptop di atas selimut */
      vec2 lp=abs(vec2(vW.x-${LX.toFixed(3)},vW.z+.145))-vec2(.176,.118); float ld=length(max(lp,0.))+min(max(lp.x,lp.y),0.); ao*=mix(.22,1.,smoothstep(-.012,.055,ld)); alb*=1.18;`,
    // Bulu halus wol menangkap cahaya di tepi siluet.
    akhir: 'float tp=pow(clamp(1.-dot(N,V),0.,1.),3.); col+=alb*tp*(dunia(vW,N,4.)*1.1+uHangat*.05*max(-N.x,0.))*ao;',
  });
  const blanket = new THREE.Mesh(selimut(), wol); group.add(blanket);

  /* ---------- laptop ---------- */
  const root = new THREE.Group(); root.position.copy(HINGE); root.rotation.x = LERENG; group.add(root);
  const alu = bahan({ warna: 0x33363a, kasar: 0.42, logam: 0.86, frag: `float g=hash12(floor(vL.xz*3800.)); kasar*=.9+.25*g; alb*=.92+.14*g; vec3 b=butir(vL.xz*vec2(74.,74.)+3.,vL.z>.13?.045*uHujan:0.); N=normalize(N+(vec3(1.,0.,0.)*b.x+vec3(0.,0.,1.)*b.y)*.9); kasar=mix(kasar,.05,b.z); ao=.9;` });
  const hitam = bahan({ warna: 0x08090a, kasar: 0.35 });
  const W = 0.352, D = 0.238, TH = 0.0145;
  const shell = rbox(W, TH, D, 0.0055, 4); shell.translate(0, -TH / 2, D / 2 + 0.004); const base = new THREE.Mesh(shell, alu); root.add(base);
  // papan ketik
  const KW = 0.282, KD = 0.108, KZ = 0.022, well = new THREE.Shape(); roundRect(well, -KW / 2 - 0.003, -KD / 2 - 0.003, KW + 0.006, KD + 0.006, 0.004);
  const wg = new THREE.ShapeGeometry(well, 6); wg.rotateX(-Math.PI / 2); wg.translate(0, 0.0003, KZ + KD / 2);
  const uKunci = { value: null as THREE.Texture | null }, uKeyK = { value: 1 };
  const lampuBawah = { uKunci, uKeyK };
  root.add(new THREE.Mesh(wg, bahan({ warna: 0x050506, kasar: 0.6, uniforms: lampuBawah, fragPars: 'uniform float uKeyK;', frag: 'nyala=vec3(1.,.78,.52)*.055*uKeyK*(.7+.5*fbm(vL.xz*50.));' })));
  const keys: THREE.Matrix4[] = [], M = new THREE.Matrix4(), rowH = KD / 5.62, labels: { x: number; z: number; t: string; s: number }[] = [];
  BARIS.forEach((row, r) => {
    const items = row.map((k) => { const m = /^(.*):([\d.]+)$/.exec(k); return m ? { t: m[1], w: +m[2] } : { t: k, w: 1 }; }), sum = items.reduce((a, b) => a + b.w, 0), h = r === 0 ? 0.62 : 1; let x = -KW / 2; const z = KZ + (r === 0 ? 0.31 : 0.62 + r - 0.5) * rowH;
    for (const k of items) { const w = (k.w / sum) * KW; keys.push(M.clone().compose(new THREE.Vector3(x + w / 2, 0.0011, z), new THREE.Quaternion(), new THREE.Vector3(w - 0.0028, 1, h * rowH - 0.0028))); labels.push({ x: x + w / 2, z, t: k.t, s: k.t.length > 1 ? 0.62 : 1 }); x += w; }
  });
  uKunci.value = canvasTex(2048, 800, (c) => { c.fillStyle = '#000'; c.fillRect(0, 0, 2048, 800); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; for (const l of labels) { c.font = `500 ${Math.round(50 * l.s)}px "Instrument Sans Variable", Helvetica, sans-serif`; c.fillText(l.t, (l.x / KW + 0.5) * 2048, ((l.z - KZ) / KD) * 800); } }, false);
  const kg = rbox(1, 0.0022, 1, 0.0009, 1), kp = kg.attributes.position; // sudut kotak tombol dibuat dalam skala satuan
  for (let i = 0; i < kp.count; i++) { const x = kp.getX(i), z = kp.getZ(i), t = kp.getY(i) > 0.0008 ? 0.965 : 1; kp.setX(i, Math.sign(x) * Math.min(Math.abs(x), 0.5) * t); kp.setZ(i, Math.sign(z) * Math.min(Math.abs(z), 0.5) * t); }
  const km = new THREE.InstancedMesh(kg, bahan({
    warna: 0x0b0c0e, kasar: 0.55, uniforms: lampuBawah, fragPars: 'uniform sampler2D uKunci; uniform float uKeyK; varying vec3 vK;', verPars: 'varying vec3 vK;', ver: 'vK=(instanceMatrix*vec4(p,1.)).xyz;',
    frag: `vec2 k=vec2(vK.x/${KW.toFixed(4)}+.5,1.-(vK.z-${KZ.toFixed(4)})/${KD.toFixed(4)}); float h=texture2D(uKunci,k).r*step(.0018,vK.y); alb=mix(alb,vec3(.35),h*.5); nyala=vec3(1.,.80,.56)*h*.34*uKeyK; ao=.55+.45*smoothstep(0.,.002,vK.y);`,
  }), keys.length); keys.forEach((m, i) => km.setMatrixAt(i, m)); km.computeBoundingSphere(); root.add(km);
  const pad = new THREE.Shape(); roundRect(pad, -0.062, -0.0385, 0.124, 0.077, 0.004); const pg = new THREE.ShapeGeometry(pad, 6); pg.rotateX(-Math.PI / 2); pg.translate(0, 0.0004, D - 0.050);
  root.add(new THREE.Mesh(pg, bahan({ warna: 0x4a4e53, kasar: 0.24, logam: 0.8, frag: `vec2 q=abs(vL.xz-vec2(0.,${(D - 0.05).toFixed(4)}))-vec2(.062,.0385); alb=mix(alb,vec3(.62),smoothstep(-.0011,-.0005,max(q.x,q.y))*.8);` })));

  // layar
  const lid = new THREE.Group(); lid.position.set(0, 0.001, 0.002); lid.rotation.x = -(LERENG + REBAH); root.add(lid);
  const LW = LAYAR.w + 0.012, LH = LAYAR.h + 0.021, cy = 0.012 + LAYAR.h / 2;
  const back = rbox(LW + 0.002, LH + 0.002, 0.0052, 0.0024, 3); back.translate(0, LH / 2 + 0.001, -0.0036); lid.add(new THREE.Mesh(back, alu));
  const bz = new THREE.Shape(); roundRect(bz, -LW / 2, 0.001, LW, LH, 0.005); const hp = new THREE.Path(); roundRect(hp, -LAYAR.w / 2, cy - LAYAR.h / 2, LAYAR.w, LAYAR.h, 0.0032); bz.holes.push(hp);
  const bezel = new THREE.Mesh(new THREE.ShapeGeometry(bz, 8), bahan({ warna: 0x040506, kasar: 0.12, frag: 'ao=.9;' })); bezel.position.z = -0.0006; lid.add(bezel);
  const cam = new THREE.Mesh(new THREE.CircleGeometry(0.0013, 16), bahan({ warna: 0x10181e, kasar: 0.05 })); cam.position.set(0, LH - 0.0042, -0.0003); lid.add(cam);
  const eng = new THREE.CylinderGeometry(0.0048, 0.0048, W * 0.78, 18); eng.rotateZ(Math.PI / 2); eng.translate(0, 0.0008, 0.0005); root.add(new THREE.Mesh(eng, hitam));
  const uniforms = { uPower: { value: 0 }, uVideo: { value: 0 }, uStatic: { value: 0 }, uWatch: { value: 0 }, uScan: { value: 400 }, uOsd: { value: canvasTex(4, 4, (c) => c.clearRect(0, 0, 4, 4)) as THREE.Texture } };
  const sg = new THREE.Shape(); roundRect(sg, -LAYAR.w / 2 - 0.0006, -LAYAR.h / 2 - 0.0006, LAYAR.w + 0.0012, LAYAR.h + 0.0012, 0.0036); const gg = new THREE.ShapeGeometry(sg, 8), gu = gg.attributes.uv; for (let i = 0; i < gu.count; i++) gu.setXY(i, gg.attributes.position.getX(i) / LAYAR.w + 0.5, gg.attributes.position.getY(i) / LAYAR.h + 0.5);
  const glass = new THREE.Mesh(gg, new THREE.ShaderMaterial({
    blending: THREE.NoBlending, uniforms: { ...U, ...uniforms }, fragmentShader: LAYARF,
    vertexShader: 'varying vec2 vUv; varying vec3 vW,vN; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w; }',
  }));
  glass.position.set(0, cy, -0.0004); lid.add(glass);
  const anchor = new THREE.Object3D(); anchor.position.set(0, cy, -0.0009); lid.add(anchor);
  const rig: ScreenRig = { kind: 'wide', root, glass, anchor, power: base, w: LAYAR.w, h: LAYAR.h, uCrt: 0 };

  /** Jam dan ajakan di layar idle; digambar ulang tiap menit. */
  let jam = '';
  const osd = (h: number) => {
    const d = new Date(), t = `${String(Math.floor(h)).padStart(2, '0')}.${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`; if (t === jam) return; jam = t;
    uniforms.uOsd.value.dispose(); uniforms.uOsd.value = canvasTex(1280, 720, (c) => {
      c.clearRect(0, 0, 1280, 720); c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = 'rgba(255,240,222,.96)'; c.font = '500 176px "Instrument Sans Variable", Helvetica, sans-serif'; c.fillText(t, 640, 262);
      c.font = '500 40px "Instrument Sans Variable", Helvetica, sans-serif'; c.fillStyle = 'rgba(255,232,206,.9)'; c.fillText(d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' }), 640, 334);
      c.fillStyle = 'rgba(255,240,222,.92)'; c.font = '500 42px "Instrument Sans Variable", Helvetica, sans-serif'; c.fillText(touch ? 'Sentuh untuk nonton' : 'Klik untuk nonton', 640, 640);
    });
  };

  /* ---------- bangku dan cangkir ---------- */
  const add = (n: string, m: THREE.Material, x: number, y: number, z: number, s: number, ry = 0) => { const o = new THREE.Mesh(props.get(n)!.geo, m); o.position.set(x, y, z); o.scale.setScalar(s); o.rotation.y = ry; cermin(o); group.add(o); return o; };
  const pm = (n: string, o: Parameters<typeof bahan>[0] = {}) => { const m = props.get(n)!.mat; return bahan({ map: m.map, nor: m.normalMap, rgh: m.roughnessMap, ...o }); };
  const st = [...props.keys()].filter((k) => k.startsWith('wooden_stool_02')), BX = -0.50, BZ = -0.50, bs = 2.75, by = props.get(st[0])!.h * bs;
  for (const n of st) add(n, pm(n, { warna: 0xb09078, kasar: 0.8, basah: 0.25, frag: 'ao=.4+.6*smoothstep(.0,.5,vW.y);' }), BX, 0, BZ, bs, 0.4);
  const prof = [[0, 0], [0.030, 0], [0.034, 0.003], [0.0385, 0.02], [0.040, 0.05], [0.040, 0.086], [0.0405, 0.09], [0.0385, 0.091], [0.0372, 0.088], [0.0368, 0.05], [0.034, 0.02], [0, 0.012]].map(([a, b]) => new THREE.Vector2(a, b));
  const cup = new THREE.LatheGeometry(prof, 48), ear = new THREE.TorusGeometry(0.024, 0.0052, 10, 28, Math.PI * 1.15); ear.rotateZ(-Math.PI * 0.575); ear.scale(0.92, 1.12, 1); ear.translate(0.040, 0.047, 0);
  const cupG = mergeGeometries([cup.toNonIndexed(), ear.toNonIndexed()])!, mug = new THREE.Group(); mug.position.set(BX + 0.035, by, BZ + 0.05); mug.rotation.y = 0.5; group.add(mug);
  mug.add(new THREE.Mesh(cupG, bahan({ warna: 0xd9c6a6, kasar: 0.28, sisi: THREE.DoubleSide, frag: 'float n=fbm(vec2(atan(vL.x,vL.z)*4.,vL.y*60.)); alb*=.86+.24*n; alb=mix(alb,vec3(.16,.23,.24),smoothstep(.034,.030,vL.y+.004*n)); alb=mix(alb,vec3(.30,.16,.08),smoothstep(.0885,.0905,vL.y)*.8); kasar=mix(.30,.62,smoothstep(.030,.026,vL.y)); ao=length(vL.xz)<.0375&&vL.y>.013?.35+.5*smoothstep(.05,.09,vL.y):.55+.45*smoothstep(0.,.03,vL.y);' })));
  const tea = new THREE.CircleGeometry(0.0369, 40); tea.rotateX(-Math.PI / 2); tea.translate(0, 0.077, 0);
  mug.add(new THREE.Mesh(tea, bahan({ warna: 0x4a1b08, kasar: 0.04, frag: 'float r=length(vL.xz)/.0369; alb*=.5+.9*r*r; vec2 w=vec2(vnoise(vL.xz*90.+uTime*.35),vnoise(vL.xz*90.-uTime*.3+7.))-.5; N=normalize(vec3(w.x*.05,1.,w.y*.05)); nyala=uHangat*.012*r;' })));
  const uap = new THREE.PlaneGeometry(0.15, 0.30, 1, 1); uap.translate(0, 0.15, 0);
  const steam = new THREE.Mesh(uap, new THREE.ShaderMaterial({
    ...TAMBAH, uniforms: { ...U }, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vQ; varying vec3 vW; void main(){ vQ=uv; vec4 o=modelMatrix*vec4(0.,0.,0.,1.); vec3 r=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0])); vec3 w=o.xyz+r*position.x+vec3(0.,position.y,0.); vW=w; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
    fragmentShader: `${HASH}${DUNIA} varying vec2 vQ; varying vec3 vW; void main(){ float y=vQ.y,t=uTime; float x=(vQ.x-.5)*2.; x+=(fbm(vec2(y*2.6-t*.42,3.))-.5)*1.5*y+uGust*y*y*.8; float w=.20+.42*y; float n=fbm(vec2(x*2.4+4.,y*3.2-t*.62)+fbm(vec2(x*2.,y*2.6-t*.36))*1.4); float a=exp(-x*x/(w*w)*1.6)*smoothstep(.30,.78,n)*smoothstep(0.,.07,y)*pow(max(1.-y,0.),1.5); gl_FragColor=vec4((uHangat*.075+langit(vec3(0.,.3,-1.),4.)*1.2)*a,1.); }`,
  }));
  steam.position.set(0, 0.078, 0); steam.renderOrder = 20; steam.frustumCulled = false; mug.add(steam);

  root.updateWorldMatrix(true, true);
  return { group, root, rig, uniforms, osd, steam, blanket, mug, kunci: uKeyK };
}
