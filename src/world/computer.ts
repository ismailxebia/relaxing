import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, rng } from '../core/globals';
import { KEYLIGHT, NOISE, PROBE } from '../core/glsl';
import { DESK, LAYER } from '../core/layout';
import { lit } from '../core/material';
import { canvasTex, loft, mergeStatic, mesh, rbox, roundRect } from './geo';

/** Bukaan layar CRT 4:3, dalam meter. */
export const SCREEN = { w: 0.352, h: 0.264 };
/** Monitor lebar 16:9. */
export const WIDE = { w: 0.608, h: 0.342 };

export type MonitorKind = 'crt' | 'wide';
export interface ScreenRig {
  kind: MonitorKind; root: THREE.Group; glass: THREE.Mesh; anchor: THREE.Object3D; power: THREE.Mesh;
  w: number; h: number; uCrt: number;
}

const screenFrag = /* glsl */ `
${NOISE}${KEYLIGHT}${PROBE}
uniform float uPower,uVideo,uStatic,uWatch,uScan,uCrt; uniform sampler2D uOsd; uniform vec3 uGlow;
varying vec2 vUv; varying vec3 vW,vN;

vec3 sunset(vec2 uv){
  float w=.012*sin(uv.x*5.+uTime*.25)+.008*sin(uv.x*11.-uTime*.4);
  float y=uv.y+w*smoothstep(.5,.2,uv.y);
  vec3 c=mix(vec3(.035,.085,.10),vec3(.10,.15,.17),smoothstep(0.,.36,y));
  c=mix(c,vec3(1.,.30,.10),smoothstep(.30,.415,y));
  c=mix(c,vec3(.92,.42,.30),smoothstep(.43,.50,y));
  c=mix(c,vec3(.50,.36,.42),smoothstep(.48,.62,y));
  c=mix(c,vec3(.20,.31,.37),smoothstep(.60,.98,y));
  float d=length((uv-vec2(.56,.455))*vec2(1.33,1.));
  float sun=smoothstep(.088,.080,d)*step(.405,uv.y);
  sun*=smoothstep(.0,.35,.5+.5*sin((uv.y-.40)*(160.-uv.y*160.)))*.6+.4;
  c+=vec3(1.,.55,.20)*(sun*.75+exp(-d*7.5)*.42);
  float gl=smoothstep(.40,.1,uv.y)*exp(-abs(uv.x-.56)*9.)*smoothstep(.35,.9,vnoise(vec2(uv.x*22.,uv.y*70.-uTime*.9)));
  c+=vec3(1.,.42,.14)*gl*.55*step(uv.y,.405);
  return c;
}
void main(){
  vec2 uv=vUv,c=uv*2.-1.;
  vec3 N=normalize(vN),V=normalize(vW-cameraPosition),R=reflect(V,N);
  /* gambar tabung: idle sunset, semut saat ganti kaset */
  float jit=(hash12(vec2(floor(uv.y*180.),floor(uTime*24.)))-.5)*.02*uStatic;
  vec3 img=sunset(uv+vec2(jit,0.));
  vec4 osd=texture2D(uOsd,uv+vec2(jit,0.)); img=mix(img,osd.rgb*1.5,osd.a*.92);
  float sn=hash12(floor(uv*vec2(300.,220.))+floor(uTime*30.)*17.3);
  float roll=smoothstep(.0,.12,abs(fract(uv.y-uTime*.55)-.5));
  vec3 blank=mix(vec3(.012,.013,.016)+vec3(.9,.5,.25)*.05*exp(-length(c)*2.),vec3(sn*sn)*vec3(.72,.84,.95)*(.45+.55*roll),uCrt);
  img=mix(img,blank,uStatic);
  float vig=1.-.62*uCrt*pow(clamp(length(c*vec2(.80,.84)),0.,1.35),3.6);
  float ln=uv.y*uScan, fw=fwidth(ln);
  float scan=1.-uCrt*(.17*(.5-.5*cos(ln*6.2831)))*smoothstep(.62,.25,fw);
  float ph=vUv.x*uScan*2.4, pf=fwidth(ph);
  vec3 mask=1.-uCrt*.13*vec3(.5+.5*cos(ph*6.28),.5+.5*cos((ph-.333)*6.28),.5+.5*cos((ph-.666)*6.28))*smoothstep(.6,.25,pf);
  float flick=1.+.012*uCrt*sin(uTime*59.);
  /* animasi tabung menyala: garis tipis lalu mengembang */
  float open=smoothstep(.25,.85,uPower), line=smoothstep(.0,.25,uPower);
  float hgt=mix(mix(1.3,.004,uCrt),1.3,open*open);
  float gate=smoothstep(hgt,hgt*.8,abs(c.y))*line;
  float burst=uCrt*(1.-open)*line*exp(-abs(c.y)*60.)*3.;
  float lit2=mix(open,1.,uCrt);
  img=img*vig*scan*mask*flick*gate*lit2+vec3(.8,.9,1.)*burst;
  float dim=vig*scan*gate*lit2;
  float a=mix(1.,1.-dim,uVideo);
  img*=1.-uVideo;
  /* kaca: pantulan ruangan + debu yang menyala saat kena matahari */
  float F=.045+.955*pow(1.-max(dot(-V,N),0.),5.);
  /* dua lapis: pantulan tajam dari permukaan kaca + halo lembut dari lapisan anti-silau */
  /* saat menonton lurus dari depan, arah pantul digeser sedikit ke kiri supaya jendela tetap tertangkap kaca */
  R.x-=uWatch*.78*smoothstep(1.05,0.,uv.x); R=normalize(R);
  vec3 rs=min(probeReflect(vW,R,mix(.6,1.2,uCrt)),vec3(7.)),rb=min(probeReflect(vW,R,4.2),vec3(5.));
  vec3 rf=(rs*mix(1.55,1.7,uCrt)+rb*.45)*F*mix(1.,.95,uWatch);
  float smudge=.25+.75*smoothstep(.3,.75,fbm(uv*vec2(5.,3.6)+2.));
  vec3 k=keyWindow(vW,1.); if(k.r>.002) k*=keyShadow(vW,N,ign(gl_FragCoord.xy));
  vec3 haze=k*uSunColor*max(dot(N,uSunDir),0.)*smudge*mix(.016,.0045,uWatch);
  vec3 H=normalize(uSunDir-V); haze+=k*uSunColor*pow(max(dot(N,H),0.),90.)*.12*mix(1.,.35,uWatch);
  vec3 tube=vec3(.010,.012,.011)*(1.-uVideo);
  gl_FragColor=vec4(img*1.35+rf+haze+tube,a);
}`;

/** Garis lubang layar yang sedikit cembung seperti tabung asli. */
function screenOutline(w: number, h: number, r: number, n = 120) {
  const s = new THREE.Shape(); roundRect(s, -w / 2, -h / 2, w, h, r);
  return s.getSpacedPoints(n).slice(0, n).map((p) => new THREE.Vector2(
    p.x * (1 + 0.016 * (1 - (p.y / (h / 2)) ** 2)), p.y * (1 + 0.02 * (1 - (p.x / (w / 2)) ** 2))));
}

export function createComputer(stand: THREE.Material) {
  const group = new THREE.Group();
  const plastic = lit(new THREE.MeshPhysicalMaterial({ color: 0xd9c5a0, roughness: 0.52, clearcoat: 0.06, clearcoatRoughness: 0.5 }), {
    key: 'plastic',
    fragColor: `float g1=fbm(wPos.xy*9.+wPos.z*7.); diffuseColor.rgb*=.86+.24*g1;
      diffuseColor.rgb*=1.-.05*hash12(floor(wPos.xy*1800.)+floor(wPos.z*1800.));
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.,.90,.70),smoothstep(.4,.8,fbm(wPos.zy*4.+4.))*.6);`,
  });
  const plasticDark = lit(new THREE.MeshStandardMaterial({ color: 0xa8957a, roughness: 0.6 }));
  const black = lit(new THREE.MeshStandardMaterial({ color: 0x14110f, roughness: 0.7 }));

  /* ---------- monitor ---------- */
  const mon = new THREE.Group();
  const W = 0.462, H = 0.408, cy = 0.248, sy = 0.022; // sy: layar sedikit di atas tengah bodi
  const body = new THREE.Group(); body.position.y = cy; mon.add(body);

  const face = new THREE.Shape(); roundRect(face, -W / 2 + 0.006, -H / 2 + 0.006, W - 0.012, H - 0.012, 0.016);
  const hole = screenOutline(SCREEN.w + 0.02, SCREEN.h + 0.02, 0.03).map((p) => new THREE.Vector2(p.x, p.y + sy));
  face.holes.push(new THREE.Path(hole.slice().reverse()));
  const faceGeo = new THREE.ExtrudeGeometry(face, { depth: 0.036, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 4, curveSegments: 12 });
  body.add(mesh(faceGeo, plastic, 0, 0, -0.036));
  // corong dari bezel ke kaca
  {
    const a = screenOutline(SCREEN.w + 0.012, SCREEN.h + 0.012, 0.028), b = screenOutline(SCREEN.w - 0.012, SCREEN.h - 0.012, 0.024);
    const n = a.length, pos: number[] = [], idx: number[] = [];
    for (const [ring, z] of [[a, 0.0035], [b, -0.0165]] as const) for (const p of ring) pos.push(p.x, p.y + sy, z);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(i, j, i + n, j, j + n, i + n); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = plastic.clone(); m.side = THREE.DoubleSide; m.userData = {}; m.color.set(0xb7a480);
    lit(m, { key: 'funnel' });
    body.add(mesh(g, m));
  }
  body.add(mesh(loft([
    { z: -0.034, w: W - 0.004, h: H - 0.004, r: 0.018 }, { z: -0.05, w: W - 0.004, h: H - 0.004, r: 0.018 },
    { z: -0.052, w: W - 0.03, h: H - 0.026, r: 0.016 }, { z: -0.215, w: W - 0.036, h: H - 0.034, r: 0.018 },
    { z: -0.232, w: W - 0.06, h: H - 0.06, r: 0.022, y: -0.004 }, { z: -0.36, w: W - 0.13, h: H - 0.12, r: 0.03, y: -0.012 },
    { z: -0.418, w: W - 0.17, h: H - 0.15, r: 0.03, y: -0.016 },
  ]), plastic));
  // kisi ventilasi di sisi kanan-kiri dan atas
  const vents: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 13; i++) for (const s of [-1, 1]) {
    const v = new THREE.BoxGeometry(0.003, 0.0038, 0.075); v.translate(s * (W / 2 - 0.0165), 0.055 - i * 0.0098, -0.155); vents.push(v);
  }
  for (let i = 0; i < 16; i++) { const v = new THREE.BoxGeometry(0.26, 0.003, 0.0036); v.translate(0, H / 2 - 0.0142, -0.09 - i * 0.0075); vents.push(v); }
  body.add(mesh(mergeGeometries(vents), black));
  // dagu: slot disket, tombol, LED, logo
  body.add(mesh(rbox(0.098, 0.0036, 0.004, 0.001), black, 0.078, -H / 2 + 0.034, 0.0055));
  body.add(mesh(rbox(0.022, 0.007, 0.004, 0.0015), plasticDark, 0.112, -H / 2 + 0.034, 0.0075));
  const power = mesh(rbox(0.03, 0.013, 0.008, 0.003), plasticDark, 0.182, -H / 2 + 0.034, 0.007);
  power.name = 'power'; body.add(power);
  const led = new THREE.Mesh(new THREE.CircleGeometry(0.0024, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 4, 0.9) }));
  led.position.set(0.156, -H / 2 + 0.034, 0.0062); body.add(led);
  for (let i = 0; i < 4; i++) body.add(mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.006, 16).rotateX(Math.PI / 2), plasticDark, -0.19 + i * 0.016, -H / 2 + 0.034, 0.006));
  const logo = canvasTex(256, 64, (c) => { c.clearRect(0, 0, 256, 64); c.fillStyle = '#3b3128'; c.font = '600 34px "Instrument Sans Variable", Helvetica, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; (c as unknown as { letterSpacing: string }).letterSpacing = '7px'; c.fillText('SENJA', 128, 34); });
  const logoMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.056, 0.014), lit(new THREE.MeshStandardMaterial({ map: logo, transparent: true, roughness: 0.4 })));
  logoMesh.position.set(-0.045, -H / 2 + 0.034, 0.0066); logoMesh.layers.set(LAYER.veil); body.add(logoMesh);
  // kaki
  mon.add(mesh(rbox(0.3, 0.02, 0.27, 0.009, 3), plastic, 0, 0.01, -0.15));
  mon.add(mesh(new THREE.CylinderGeometry(0.09, 0.115, 0.03, 40), plasticDark, 0, 0.032, -0.15));

  /* ---------- kaca ---------- */
  const uniforms = {
    ...G, uPower: { value: 0 }, uVideo: { value: 0 }, uStatic: { value: 0 }, uWatch: { value: 0 }, uScan: { value: 200 }, uCrt: { value: 1 },
    uOsd: { value: null as THREE.Texture | null }, uGlow: { value: new THREE.Color() },
  };
  const gg = new THREE.PlaneGeometry(SCREEN.w, SCREEN.h, 40, 30);
  {
    const p = gg.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) / (SCREEN.w / 2), y = p.getY(i) / (SCREEN.h / 2); p.setZ(i, 0.013 * (1 - 0.55 * x * x - 0.45 * y * y)); }
    gg.computeVertexNormals();
  }
  const glass = new THREE.Mesh(gg, new THREE.ShaderMaterial({
    uniforms, blending: THREE.NoBlending, fragmentShader: screenFrag,
    vertexShader: 'varying vec2 vUv; varying vec3 vW,vN; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w; }',
  }));
  glass.position.set(0, sy, -0.0155);
  glass.name = 'screen';
  body.add(glass);
  /** Titik jangkar untuk iframe: bidang datar persis di belakang kaca. */
  const anchor = new THREE.Object3D(); anchor.position.set(0, sy, -0.009); body.add(anchor);

  mon.position.set(0.98, DESK.top, 0.475); mon.rotation.y = 0.05;
  body.rotation.x = -0.035;
  group.add(mon);

  /* ---------- monitor lebar ---------- */
  const wide = new THREE.Group();
  const wb = new THREE.Group(); wide.add(wb);
  const bw = WIDE.w + 0.022, bh = WIDE.h + 0.03;
  const wf = new THREE.Shape(); roundRect(wf, -bw / 2, -bh / 2, bw, bh, 0.011);
  const wh = new THREE.Path(); roundRect(wh, -WIDE.w / 2, -WIDE.h / 2 + 0.004, WIDE.w, WIDE.h, 0.004); wf.holes.push(wh);
  wb.add(mesh(new THREE.ExtrudeGeometry(wf, { depth: 0.01, bevelEnabled: true, bevelSize: 0.0016, bevelThickness: 0.0016, bevelSegments: 3 }), plastic, 0, 0, -0.01));
  wb.add(mesh(rbox(bw - 0.004, bh - 0.004, 0.014, 0.006), plastic, 0, 0, -0.021));
  wb.add(mesh(rbox(bw * 0.62, bh * 0.6, 0.026, 0.012, 3), plastic, 0, -0.02, -0.036));
  const wPower = mesh(rbox(0.018, 0.004, 0.006, 0.0015), plasticDark, bw / 2 - 0.035, -bh / 2 - 0.0006, -0.006); wPower.name = 'power'; wb.add(wPower);
  const wled = new THREE.Mesh(new THREE.CircleGeometry(0.0014, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.2, 0.8) }));
  wled.position.set(bw / 2 - 0.016, -bh / 2 + 0.0062, 0.0018); wb.add(wled);
  wide.add(mesh(rbox(0.05, 0.24, 0.02, 0.006, 3), stand, 0, 0.13, -0.075));
  wide.add(mesh(rbox(0.25, 0.013, 0.17, 0.006, 3), stand, 0, 0.0065, -0.055));
  const wGlass = new THREE.Mesh(new THREE.PlaneGeometry(WIDE.w, WIDE.h), glass.material);
  wGlass.position.set(0, 0.004, -0.004); wGlass.name = 'screen'; wb.add(wGlass);
  const wAnchor = new THREE.Object3D(); wAnchor.position.set(0, 0.004, -0.0045); wb.add(wAnchor);
  wb.position.set(0, 0.262, 0); wb.rotation.x = -0.03;
  wide.position.set(0.98, DESK.top, 0.4); wide.rotation.y = 0.05; wide.visible = false;
  group.add(wide);

  /* ---------- keyboard ---------- */
  const U = 0.0182, kb = new THREE.Group();
  const light: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [];
  const legends: { t: string; x: number; z: number; small?: boolean }[] = [];
  const cap = (x: number, z: number, w: number, h: number, isDark: boolean, t: string) => {
    const g = rbox(w * U - 0.0012, 0.0092, h * U - 0.0012, 0.0014, 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) {
      const kx = 1 - 0.0052 / (w * U), kz = 1 - 0.005 / (h * U);
      p.setX(i, p.getX(i) * kx); p.setZ(i, p.getZ(i) * kz - 0.0006);
    }
    g.computeVertexNormals(); g.translate((x + w / 2) * U, 0.0205, (z + h / 2) * U);
    (isDark ? dark : light).push(g);
    if (t) legends.push({ t, x: (x + w / 2) * U, z: (z + h / 2) * U, small: t.length > 1 });
  };
  // Tiap baris: "label:lebar", "_:n" = celah, awalan * = tombol gelap.
  const rows = [
    ['*Esc:1', '_:1', 'F1:1', 'F2:1', 'F3:1', 'F4:1', '_:.5', '*F5:1', '*F6:1', '*F7:1', '*F8:1', '_:.5', 'F9:1', 'F10:1', 'F11:1', 'F12:1', '_:.25', '*Prt:1', '*Scr:1', '*Brk:1'],
    ['`:1', ...'1234567890-='.split('').map((k) => k + ':1'), '*Back:2', '_:.25', '*Ins:1', '*Hom:1', '*PgU:1', '_:.25', '*Num:1', '*/:1', '**:1', '*-:1'],
    ['*Tab:1.5', ...'QWERTYUIOP[]'.split('').map((k) => k + ':1'), '\\:1.5', '_:.25', '*Del:1', '*End:1', '*PgD:1', '_:.25', '7:1', '8:1', '9:1'],
    ['*Caps:1.75', ...'ASDFGHJKL;\''.split('').map((k) => k + ':1'), '*Enter:2.25', '_:3.5', '4:1', '5:1', '6:1'],
    ['*Shift:2.25', ...'ZXCVBNM,./'.split('').map((k) => k + ':1'), '*Shift:2.75', '_:1.25', '*↑:1', '_:1.25', '1:1', '2:1', '3:1'],
    ['*Ctrl:1.5', '_:1', '*Alt:1.5', ' :7', '*Alt:1.5', '_:1', '*Ctrl:1.5', '_:.25', '*←:1', '*↓:1', '*→:1', '_:.25', '0:2', '.:1'],
  ];
  rows.forEach((row, ri) => {
    let x = 0; const z = ri === 0 ? 0 : ri + 0.4;
    for (const k of row) {
      const c = k.lastIndexOf(':'), w = parseFloat(k.slice(c + 1)); let t = k.slice(0, c);
      const isDark = t.length > 1 && t[0] === '*'; if (isDark) t = t.slice(1);
      if (t !== '_') cap(x, z, w, 1, isDark, t.trim());
      x += w;
    }
  });
  cap(21.5, 2.4, 1, 2, true, '+'); cap(21.5, 4.4, 1, 2, true, '↵');
  const KW = 22.5 * U, KD = 6.4 * U;
  const prof = new THREE.Shape(); // penampang samping casing
  prof.moveTo(-0.012, 0); prof.lineTo(-0.012, 0.024); prof.quadraticCurveTo(-0.011, 0.028, -0.006, 0.0275); prof.lineTo(0, 0.017); prof.lineTo(KD + 0.001, 0.0165); prof.lineTo(KD + 0.012, 0.0155); prof.quadraticCurveTo(KD + 0.016, 0.014, KD + 0.016, 0.009); prof.lineTo(KD + 0.015, 0);
  const caseGeo = new THREE.ExtrudeGeometry(prof, { depth: KW + 0.02, bevelEnabled: true, bevelSize: 0.0025, bevelThickness: 0.0025, bevelSegments: 3 });
  caseGeo.rotateY(-Math.PI / 2); caseGeo.translate(KW + 0.01, 0, 0);
  kb.add(mesh(caseGeo, plastic));
  const keyLight = lit(new THREE.MeshStandardMaterial({ color: 0xe6d8ba, roughness: 0.5 }), { key: 'cap', fragColor: 'diffuseColor.rgb*=.9+.18*vnoise(wPos.xz*55.);' });
  const keyDark = lit(new THREE.MeshStandardMaterial({ color: 0xb09c7c, roughness: 0.5 }), { key: 'cap', fragColor: 'diffuseColor.rgb*=.9+.18*vnoise(wPos.xz*55.);' });
  kb.add(mesh(mergeGeometries(light), keyLight), mesh(mergeGeometries(dark), keyDark));
  const legendTex = canvasTex(2048, Math.round((2048 * KD) / KW), (c) => {
    const s = 2048 / KW; c.fillStyle = '#2e2720'; c.textBaseline = 'middle'; c.textAlign = 'left';
    for (const l of legends) { c.font = `${l.small ? 500 : 600} ${l.small ? 21 : 34}px Helvetica, Arial, sans-serif`; const w = c.measureText(l.t).width; c.fillText(l.t, l.x * s - (l.small ? w / 2 : 21), l.z * s - (l.small ? 6 : 10)); }
  });
  const lg = new THREE.Mesh(new THREE.PlaneGeometry(KW, KD).rotateX(-Math.PI / 2), lit(new THREE.MeshStandardMaterial({ map: legendTex, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 })));
  lg.position.set(KW / 2, 0.02535, KD / 2); lg.layers.set(LAYER.veil); kb.add(lg);
  kb.rotation.set(0.075, 0.13, 0, 'YXZ');
  kb.position.set(0.62, DESK.top + 0.0095, 0.6);
  group.add(kb);

  /* ---------- alas mouse bermotif karpet + mouse ---------- */
  const rug = canvasTex(1024, 820, (c) => {
    const r = rng(9);
    c.fillStyle = '#5c1512'; c.fillRect(0, 0, 1024, 820);
    const cols = ['#a33a22', '#c9713a', '#2c3b46', '#e0b27a', '#7c1f1a', '#1f2a2f'];
    const flower = (x: number, y: number, R: number) => {
      for (let k = 3; k >= 0; k--) {
        c.fillStyle = cols[(k * 2 + Math.floor(R)) % cols.length];
        const n = 8; c.beginPath();
        for (let i = 0; i <= 96; i++) { const a = (i / 96) * Math.PI * 2, q = (R * (k + 1)) / 4 * (1 + 0.2 * Math.cos(a * n)); c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
        c.fill();
      }
    };
    for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) flower(110 + x * 162 + (y % 2) * 80, 110 + y * 150, 58 + (x + y) % 3 * 8);
    c.lineWidth = 3;
    for (let i = 0; i < 260; i++) { c.strokeStyle = cols[i % 6] + '99'; c.beginPath(); const x = r() * 1024, y = r() * 820; c.moveTo(x, y); c.bezierCurveTo(x + 40, y - 40, x + 60, y + 50, x + r() * 90 - 20, y + r() * 90 - 40); c.stroke(); }
    c.lineWidth = 26; c.strokeStyle = '#3a0f0e'; c.strokeRect(13, 13, 998, 794); c.lineWidth = 5; c.strokeStyle = '#d29a5a'; c.strokeRect(38, 38, 948, 744);
    for (let i = 0; i < 26000; i++) { c.fillStyle = r() > 0.5 ? 'rgba(255,230,190,.07)' : 'rgba(0,0,0,.12)'; c.fillRect(r() * 1024, r() * 820, 2, 2); }
  });
  const padGeo = rbox(0.25, 0.004, 0.2, 0.0018); { const p = padGeo.attributes.position, uv = padGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 0.25 + 0.5, 0.5 - p.getZ(i) / 0.2); }
  const pad = mesh(padGeo, lit(new THREE.MeshStandardMaterial({ map: rug, roughness: 0.95 })), 1.265, DESK.top + 0.002, 0.63);
  pad.rotation.y = 0.16; group.add(pad);

  const mg = new THREE.SphereGeometry(1, 48, 32);
  {
    const p = mg.attributes.position, q = (v: number, e: number) => Math.sign(v) * Math.pow(Math.abs(v), e);
    for (let i = 0; i < p.count; i++) {
      const x = q(p.getX(i), 0.78), y = p.getY(i), z = q(p.getZ(i), 0.82);
      p.setXYZ(i, x * 0.031 * (1 + z * 0.06), y < 0 ? y * 0.006 : Math.pow(y, 0.75) * 0.03 * (1 - 0.3 * Math.max(0, -z) ** 2), z * 0.052);
    }
    mg.computeVertexNormals();
  }
  const mouse = new THREE.Group();
  mouse.add(mesh(mg, plastic, 0, 0.006, 0));
  const surf = (x: number, z: number) => { const nz = z / 0.052, nx = x / 0.031; const yy = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(nz), 2.44) - Math.pow(Math.abs(nx), 2.56))); return 0.0062 + Math.pow(yy, 0.75) * 0.03 * (1 - 0.3 * Math.max(0, -nz) ** 2); };
  const groove = (pts: [number, number][]) => mouse.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, surf(x, z), z))), 30, 0.00055, 5), black));
  groove(Array.from({ length: 12 }, (_, i) => [0, -0.049 + i * 0.0034]));
  groove(Array.from({ length: 13 }, (_, i) => [-0.029 + (i * 0.058) / 12, -0.0116]));
  mouse.position.set(1.27, DESK.top + 0.004, 0.64); mouse.rotation.y = 0.34;
  group.add(mouse);

  const cable = (pts: [number, number, number][], r = 0.0021) => group.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 80, r, 6), plasticDark));
  const T = DESK.top + 0.002;
  cable([[1.25, T + 0.008, 0.592], [1.235, T + 0.003, 0.55], [1.27, T + 0.001, 0.48], [1.24, T, 0.4], [1.2, T, 0.3], [1.1, T, 0.16], [1.0, T, 0.1]]);
  cable([[0.84, T + 0.014, 0.59], [0.8, T + 0.003, 0.55], [0.73, T, 0.52], [0.68, T, 0.42], [0.74, T, 0.26], [0.88, T, 0.14]]);

  const rigs: Record<MonitorKind, ScreenRig> = {
    crt: { kind: 'crt', root: mon, glass, anchor, power, w: SCREEN.w, h: SCREEN.h, uCrt: 1 },
    wide: { kind: 'wide', root: wide, glass: wGlass, anchor: wAnchor, power: wPower, w: WIDE.w, h: WIDE.h, uCrt: 0 },
  };
  led.name = wled.name = 'led';
  mergeStatic(mon); mergeStatic(wide); mergeStatic(kb); mergeStatic(mouse); mon.name = 'crt'; wide.name = 'wide';
  let active = rigs.crt;
  const setMonitor = (k: MonitorKind) => {
    active = rigs[k];
    for (const r of Object.values(rigs)) r.root.visible = r === active;
    uniforms.uCrt.value = active.uCrt;
    active.root.updateWorldMatrix(true, true);
    // Cahaya layar dipancarkan dari pusat panel yang sedang aktif.
    active.anchor.getWorldPosition(G.uScrPos.value);
    active.anchor.getWorldDirection(G.uScrNor.value);
    return active;
  };
  setMonitor('crt');
  return { group, rigs, get active() { return active; }, setMonitor, uniforms, mouse };
}
