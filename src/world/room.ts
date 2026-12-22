import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, rng } from '../core/globals';
import { NOISE, PROBE } from '../core/glsl';
import { BLIND, CURTAIN_EDGE, DESK, LAYER, ROOM, WIN } from '../core/layout';
import { lit } from '../core/material';
import { canvasTex, mergeStatic, mesh, rbox, worldUV } from './geo';
import { paneMaterial } from './rain';
import { pbr } from './textures';

export function createRoom() {
  const g = new THREE.Group();

  /* ---------- material ---------- */
  const wallTex = pbr('beige_wall_001', 0.9);
  const wall = lit(new THREE.MeshStandardMaterial({ ...wallTex, color: 0xcfae86, roughness: 1, normalScale: new THREE.Vector2(0.9, 0.9) }), {
    key: 'wall',
    fragColor: 'float st=fbm(wPos.xy*1.7+wPos.z*1.3); diffuseColor.rgb*=.84+.28*st;',
  });
  const woodTex = pbr('rosewood_veneer1', 1.1);
  const wood = lit(new THREE.MeshPhysicalMaterial({ ...woodTex, color: 0xb5977a, roughness: 0.78, clearcoat: 0.35, clearcoatRoughness: 0.32, normalScale: new THREE.Vector2(0.5, 0.5) }), {
    key: 'wood',
    fragColor: 'float w=fbm(wPos.xz*3.1+wPos.y*2.); diffuseColor.rgb*=.72+.5*w;',
  });
  const frameWood = lit(new THREE.MeshPhysicalMaterial({ ...woodTex, color: 0x9c7657, roughness: 0.7, clearcoat: 0.25, clearcoatRoughness: 0.4 }));
  const floorMat = lit(new THREE.MeshStandardMaterial({ ...pbr('wood_floor_worn', 0.62), color: 0x9c7a5c, roughness: 0.9 }));
  const brass = lit(new THREE.MeshStandardMaterial({ color: 0x8a6a35, metalness: 0.95, roughness: 0.42 }));

  /* ---------- cangkang ruangan ---------- */
  const shell = (w: number, h: number, m: THREE.Material, pos: [number, number, number], rot: [number, number, number]) => {
    const geo = new THREE.PlaneGeometry(w, h);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
    const o = mesh(geo, m, ...pos, false);
    o.rotation.set(...rot);
    g.add(o);
    return o;
  };
  const { w, h, d } = ROOM;
  shell(w, h, wall, [w / 2, h / 2, 0], [0, 0, 0]);
  shell(w, h, wall, [w / 2, h / 2, d], [0, Math.PI, 0]);
  shell(d, h, wall, [w, h / 2, d / 2], [0, -Math.PI / 2, 0]);
  shell(w, d, wall, [w / 2, h, d / 2], [Math.PI / 2, 0, 0]);
  shell(w, d, floorMat, [w / 2, 0, d / 2], [-Math.PI / 2, 0, 0]);
  // Dinding jendela: empat bidang mengelilingi bukaan.
  const wx = (z0: number, z1: number, y0: number, y1: number) =>
    shell(z1 - z0, y1 - y0, wall, [0, (y0 + y1) / 2, (z0 + z1) / 2], [0, Math.PI / 2, 0]);
  wx(0, WIN.z0, 0, h); wx(WIN.z1, d, 0, h); wx(WIN.z0, WIN.z1, 0, WIN.y0); wx(WIN.z0, WIN.z1, WIN.y1, h);

  // Papan lis bawah.
  const base1 = mesh(worldUV(rbox(w, 0.09, 0.014, 0.004), 1, 'x'), frameWood, w / 2, 0.045, 0.007, false);
  const base2 = mesh(worldUV(rbox(0.014, 0.09, d, 0.004), 1, 'z'), frameWood, 0.007, 0.045, d / 2, false);
  g.add(base1, base2);

  /* ---------- jendela ---------- */
  const zc = (WIN.z0 + WIN.z1) / 2, wz = WIN.z1 - WIN.z0, yc = (WIN.y0 + WIN.y1) / 2, wy = WIN.y1 - WIN.y0;
  const win = new THREE.Group();
  const bar = (sx: number, sy: number, sz: number, x: number, y: number, z: number, grain: 'y' | 'z') =>
    win.add(mesh(worldUV(rbox(sx, sy, sz, 0.004), 1, grain, z + y), frameWood, x, y, z, false));
  // kusen
  bar(0.03, wy + 0.16, 0.075, 0.008, yc, WIN.z0 - 0.036, 'y');
  bar(0.03, wy + 0.16, 0.075, 0.008, yc, WIN.z1 + 0.036, 'y');
  bar(0.03, 0.085, wz + 0.16, 0.009, WIN.y1 + 0.04, zc, 'z');
  bar(0.1, 0.028, wz + 0.22, 0.036, WIN.y0 - 0.012, zc, 'z');
  bar(0.02, 0.07, wz + 0.14, 0.008, WIN.y0 - 0.06, zc, 'z');
  // daun jendela
  for (const z of [WIN.z0 + 0.018, WIN.z1 - 0.018]) bar(0.034, wy, 0.036, -0.03, yc, z, 'y');
  bar(0.034, 0.05, wz, -0.03, WIN.y1 - 0.02, zc, 'z');
  bar(0.04, 0.052, wz, -0.026, WIN.rail, zc, 'z');
  bar(0.034, 0.06, wz, -0.03, WIN.y0 + 0.022, zc, 'z');
  g.add(win);

  const glass = new THREE.Mesh(new THREE.PlaneGeometry(wz, wy), paneMaterial());
  glass.position.set(-0.03, yc, zc); glass.rotation.y = Math.PI / 2;
  glass.layers.set(LAYER.veil);
  g.add(glass);

  /* ---------- blinds ---------- */
  const n = Math.floor(wy / BLIND.pitch);
  const slatGeo = new THREE.PlaneGeometry(BLIND.width, wz - 0.045, 4, 1);
  slatGeo.rotateX(-Math.PI / 2);
  { // bilah sedikit melengkung
    const p = slatGeo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, (1 - Math.pow(p.getX(i) / (BLIND.width / 2), 2)) * 0.0022);
    slatGeo.computeVertexNormals();
  }
  const slatMat = lit(new THREE.MeshStandardMaterial({ color: 0xe9dcc4, roughness: 0.55, side: THREE.DoubleSide }), { translucent: 0.35, veil: false, key: 'slat' });
  const slats = new THREE.InstancedMesh(slatGeo, slatMat, n);
  slats.receiveShadow = true;
  slats.frustumCulled = false;
  const cord = lit(new THREE.MeshStandardMaterial({ color: 0xd9c9ad, roughness: 0.9 }));
  const cords: THREE.Mesh[] = [];
  for (const z of [WIN.z0 + 0.22, zc, WIN.z1 - 0.22])
    for (const dx of [-0.012, 0.012]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.0007, 0.0007, 1, 4), cord);
      c.position.set(BLIND.x + dx, yc, z);
      cords.push(c); g.add(c);
    }
  const head = mesh(rbox(0.04, 0.035, wz - 0.03, 0.004), slatMat, BLIND.x, WIN.y1 - 0.014, zc, false);
  const foot = mesh(rbox(0.026, 0.014, wz - 0.045, 0.004), slatMat, BLIND.x, 0, zc, false);
  const wand = mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.7, 6), slatMat, BLIND.x + 0.028, WIN.y1 - 0.39, WIN.z1 - 0.12, false);
  g.add(slats, head, foot, wand);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3();
  let lastKey = '';
  /** Menyusun ulang bilah saat blinds dibuka, ditutup, atau ditarik ke atas. */
  const updateBlinds = () => {
    const { x: tilt, y: drop } = G.uBlind.value;
    const key = tilt.toFixed(4) + drop.toFixed(4);
    if (key === lastKey) return;
    lastKey = key;
    const yb = WIN.y1 + (WIN.y0 - WIN.y1) * drop;
    for (let i = 0; i < n; i++) {
      const y = WIN.y0 + (i + 0.5) * BLIND.pitch;
      const stacked = y < yb;
      P.set(BLIND.x, stacked ? yb + 0.012 + (i * 0.0014) % 0.05 : y, zc);
      Q.setFromEuler(E.set(0, 0, stacked ? 0 : tilt + Math.sin(i * 12.9) * 0.012));
      slats.setMatrixAt(i, M.compose(P, Q, S));
    }
    slats.instanceMatrix.needsUpdate = true;
    foot.position.y = yb + 0.004;
    for (const c of cords) { c.scale.y = WIN.y1 - yb; c.position.y = (WIN.y1 + yb) / 2; }
  };

  /* ---------- tirai ---------- */
  /**
   * Kain digantung sebagai fungsi cloth(q): q.x = sepanjang rel, q.y = tinggi. Jumlah kain tetap, jadi ketika
   * lebarnya menyempit lipatannya harus makin dalam; itu yang membuat ikatan terlihat seperti kain, bukan karet.
   * vFold = 0 di lembah lipatan, 1 di punggungnya: dipakai untuk menggelapkan celah antar lipatan.
   */
  const fabric = (seg: [number, number], func: string, mat: THREE.MeshStandardMaterial, o: { trans: number; even?: number; sun?: number; backlight?: number; key: string; frag: string }) => {
    lit(mat, {
      translucent: o.trans, even: o.even, veil: false, sun: o.sun, backlight: o.backlight, key: o.key,
      vertexPars: `uniform float uTime,uGust; varying float vFold; varying vec2 vQ; float fold; vec3 cloth(vec2 q){ float v=1.-q.y,t=uTime; ${func} }`,
      vertexNormal: `vec2 q=position.xy+.5; vec3 cu=cloth(q+vec2(.003,0.)),cv=cloth(q+vec2(0.,.008)),c0=cloth(q); vFold=fold; vQ=q;
        vec3 objectNormal=normalize(cross(cu-c0,cv-c0));`,
      vertexPos: 'vec3 transformed=c0;',
      fragPars: 'varying float vFold; varying vec2 vQ;',
      fragColor: o.frag,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, ...seg), mat);
    m.frustumCulled = false; m.layers.set(LAYER.cloth); m.receiveShadow = true;
    return m;
  };
  const top = WIN.y1 + 0.12, f3 = (n: number) => n.toFixed(4);

  /* tirai tipis: lipatan tidak seragam, bergerak pelan kena angin */
  const SW = CURTAIN_EDGE - 0.02 - 0.24;
  const sheer = fabric([170, 48], `
    float ph=6.2831*(q.x*6.2+.26*sin(q.x*7.+.8)+.07*sin(q.x*17.))+.8*sin(v*1.7+q.x*4.);
    float A=.0165*(.55+.6*v)*(.68+.32*sin(q.x*13.+1.));
    float x=A*(sin(ph)+.13*sin(2.*ph+1.)), z=q.x*${f3(SW)}-.0045*sin(2.*ph);
    float fr=v*v, wv=sin(t*.75+q.x*2.6-v*2.1)*.55+sin(t*1.35-v*3.6+q.x*4.7)*.3+sin(t*2.6+q.x*9.-v*6.)*.12;
    x+=fr*(wv*.07+.075*uGust)*(.25+uGust*1.5); z+=fr*sin(t*.6-v*2.4)*.028*(.3+uGust)*(.3+q.x);
    fold=.5+.5*sin(ph);
    return vec3(.096+x,.32+q.y*${f3(top - 0.32)}+fr*uGust*.02,.24+z);`,
  new THREE.MeshStandardMaterial({ color: 0xf0e6d6, roughness: 0.95, side: THREE.DoubleSide, transparent: true, opacity: 0.5, depthWrite: false }), {
    trans: 1.12, even: 0.7, backlight: 0.006, key: 'sheer',
    // Kain tipis: makin miring terhadap mata, makin banyak benang yang dilewati, makin pekat. Kelim bawah dua lapis.
    frag: `float weave=.93+.07*sin(wPos.y*2600.)*sin((wPos.z+wPos.x)*2600.), g=abs(dot(normalize(vNormal),normalize(vViewPosition)));
      float al=mix(.74,diffuseColor.a,smoothstep(.05,.80,g)); if(vQ.y<.045) al=1.-(1.-al)*(1.-al);
      diffuseColor.rgb*=weave*(.80+.20*vFold)*(1.-.12*smoothstep(.003,.0,abs(vQ.y-.045))); diffuseColor.a=al;`,
  });

  /* gorden linen: disibak ke dinding dan diikat, kainnya jatuh melengkung ke titik ikat */
  const VT = 0.575, DW = 0.43, DY = 0.2, DH = top - DY, PIN = 0.27;
  const drapeCloth = new THREE.MeshStandardMaterial({ color: 0xd4bf9e, roughness: 0.96, side: THREE.DoubleSide });
  const drape = fabric([176, 64], `
    float up=clamp(v/${f3(VT)},0.,1.), dn=clamp((v-${f3(VT)})/${f3(1 - VT)},0.,1.);
    float g=v<${f3(VT)}?pow(up,2.7):1.-.46*(1.-exp(-dn*2.6)), pin=1.-${f3(1 - PIN)}*g;
    float ph=6.2831*(q.x*6.5+.20*sin(q.x*8.+1.3)+.09*sin(q.x*21.))+.7*sin(v*2.6+q.x*5.)*(1.-g)+.5*sin(dn*3.+q.x*7.)*dn;
    float A=mix(.026,.041,g)*(.74+.26*sin(q.x*15.+2.))*(.72+.28*smoothstep(0.,.10,v));
    float x=A*(sin(ph)+.20*sin(2.*ph+.6)), z=q.x*pin*${f3(DW)}-.0095*pin*sin(2.*ph);
    float near=exp(-pow((v-${f3(VT)})/.10,2.));
    x+=near*.0035*sin(q.x*57.+v*46.)+.016*sin(3.1416*up)*up;           /* kerut tarikan di sekitar ikatan, kain menggelembung di atasnya */
    x+=(up*(1.-g)*.012+dn*dn*.030)*(sin(t*.7+q.x*2.4-v*2.)*.6+sin(t*1.3-v*3.1)*.3)*(.3+uGust);
    z+=(1.-g)*up*sin(t*.55-v*2.)*.007*(.3+uGust);
    fold=.5+.5*sin(ph); fold=mix(fold,fold*.86,g);
    return vec3(.116+x,${f3(DY)}+q.y*${f3(DH)}+q.x*.055*smoothstep(${f3(VT * 0.5)},${f3(VT)},v)-.02*q.x*sin(3.1416*up)*up,.022+z);`,
  drapeCloth, {
    trans: 0.3, sun: 0.8, backlight: 0.0105, key: 'drape',
    frag: `float slub=vnoise(vec2(vQ.y*1500.,vQ.x*34.))*.5+vnoise(vec2(vQ.y*46.,vQ.x*900.))*.5;
      diffuseColor.rgb*=(.80+.34*slub)*mix(.26,1.,smoothstep(0.,.75,vFold)); if(vQ.y<.04) diffuseColor.rgb*=.93;
      diffuseColor.rgb*=1.-.35*smoothstep(.0025,.0,abs(vQ.y-.04));`,
  });

  /* pita pengikat dan kait kuningan di dinding */
  const tieY = DY + (1 - VT) * DH + 0.022, tieZ = 0.022 + (PIN * DW) / 2;
  const band = new THREE.CylinderGeometry(1, 1, 0.034, 40, 3, true), bp = band.attributes.position;
  for (let i = 0; i < bp.count; i++) { const a = Math.atan2(bp.getZ(i), bp.getX(i)), k = 1 + 0.035 * Math.sin(a * 7) - 0.05 * (Math.abs(bp.getY(i)) / 0.017); bp.setX(i, Math.cos(a) * 0.050 * k); bp.setZ(i, Math.sin(a) * 0.069 * k); bp.setY(i, bp.getY(i) + Math.sin(a) * 0.014); }
  band.computeVertexNormals();
  const tie = mesh(band, lit(new THREE.MeshStandardMaterial({ color: 0xa98a63, roughness: 0.9, side: THREE.DoubleSide }), { key: 'tie', fragColor: 'diffuseColor.rgb*=.78+.3*vnoise(vec2(wPos.y*900.,(wPos.z+wPos.x)*120.));' }), 0.118, tieY, tieZ, false);
  const hook = mesh(new THREE.TorusGeometry(0.016, 0.0032, 8, 20, Math.PI * 1.4), brass, 0.052, tieY + 0.012, 0.03, false);
  const knob = mesh(new THREE.SphereGeometry(0.009, 14, 10), brass, 0.012, tieY + 0.012, 0.03, false);
  g.add(tie, hook, knob);
  sheer.renderOrder = 3;
  const rod = mesh(new THREE.CylinderGeometry(0.009, 0.009, wz + 0.75, 12), brass, 0.112, WIN.y1 + 0.13, zc - 0.05, false);
  rod.rotation.x = Math.PI / 2;
  g.add(sheer, drape, rod);

  /* ---------- meja ---------- */
  const desk = new THREE.Group();
  const dw = DESK.x1 - DESK.x0, dd = DESK.z1 - DESK.z0, dx = (DESK.x0 + DESK.x1) / 2, dz = (DESK.z0 + DESK.z1) / 2;
  const wbox = (sx: number, sy: number, sz: number, x: number, y: number, z: number, grain: 'x' | 'y' | 'z', r = 0.005, off = 0) => {
    const o = mesh(worldUV(rbox(sx, sy, sz, r, 3), 1, grain, off), wood, x, y, z);
    desk.add(o); return o;
  };
  wbox(dw, 0.032, dd, dx, DESK.top - 0.016, dz, 'x', 0.012);
  wbox(dw - 0.05, 0.016, dd - 0.03, dx, DESK.top - 0.04, dz - 0.004, 'x', 0.006, 0.3);
  const bodyTop = DESK.top - 0.048, bodyH = 0.6, by = bodyTop - bodyH / 2, front = DESK.z1 - 0.05;
  wbox(dw - 0.1, bodyH, dd - 0.1, dx, by, dz - 0.01, 'x', 0.006, 0.7);
  for (const lx of [DESK.x0 + 0.06, dx - 0.28, dx + 0.34, DESK.x1 - 0.06])
    wbox(0.05, bodyTop, 0.03, lx, bodyTop / 2, front + 0.008, 'y', 0.007, lx);
  const cols: [number, number][] = [[DESK.x0 + 0.09, dx - 0.31], [dx - 0.25, dx + 0.31], [dx + 0.37, DESK.x1 - 0.09]];
  const pulls: THREE.BufferGeometry[] = [];
  cols.forEach(([a, b], ci) => {
    const pw = b - a, px = (a + b) / 2;
    const rows = ci === 1 ? [0.15, 0.4] : [0.15, 0.2, 0.19];
    let y = bodyTop - 0.012;
    rows.forEach((rh, ri) => {
      const cy = y - rh / 2;
      wbox(pw - 0.012, rh - 0.012, 0.02, px, cy, front + 0.004, 'x', 0.006, ci * 0.37 + ri * 0.21);
      wbox(pw - 0.06, rh - 0.058, 0.008, px, cy, front + 0.0155, 'x', 0.0035, ci * 0.2 + ri * 0.43);
      const plate = new THREE.CylinderGeometry(0.014, 0.016, 0.004, 20); plate.rotateX(Math.PI / 2);
      const drop = new THREE.TorusGeometry(0.02, 0.0028, 8, 22, Math.PI); drop.rotateZ(Math.PI); drop.rotateX(-0.25);
      for (const q of [plate, drop]) { q.translate(px, cy + 0.006, front + 0.0225); pulls.push(q); }
      for (const sx of [-0.02, 0.02]) { const s = new THREE.SphereGeometry(0.0042, 10, 8); s.translate(px + sx, cy + 0.006, front + 0.0225); pulls.push(s); }
      y -= rh;
    });
  });
  desk.add(mesh(mergeGeometries(pulls.map((p) => (p.index ? p.toNonIndexed() : p))), brass));
  g.add(desk);

  /* ---------- kasur di latar depan ---------- */
  const linen = pbr('rough_linen', 2.4);
  const bedMat = lit(new THREE.MeshStandardMaterial({ ...linen, color: 0xb99b7a, roughness: 1, normalScale: new THREE.Vector2(1.2, 1.2) }));
  const bw = 1.5, bl = 2.1;
  const bed = new THREE.PlaneGeometry(bw, bl, 150, 200);
  bed.rotateX(-Math.PI / 2);
  {
    const p = bed.attributes.position, r = rng(5);
    const dents = Array.from({ length: 26 }, () => ({ x: (r() - 0.5) * bw, z: (r() - 0.5) * bl, a: r() * Math.PI, l: 0.15 + r() * 0.5, w: 0.018 + r() * 0.03, h: 0.012 + r() * 0.026 }));
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const ex = Math.max(0, Math.abs(x) - (bw / 2 - 0.12)) / 0.12, ez = Math.max(0, Math.abs(z) - (bl / 2 - 0.12)) / 0.12;
      let y = 0.52 - (ex * ex * 0.16 + ez * ez * 0.16);
      y += 0.014 * Math.sin(x * 5.1 + Math.sin(z * 3.3) * 1.2) + 0.012 * Math.sin(z * 6.7 + x * 2.2);
      for (const k of dents) { // lipatan kain
        const c = Math.cos(k.a), s = Math.sin(k.a), u = (x - k.x) * c + (z - k.z) * s, v = -(x - k.x) * s + (z - k.z) * c + Math.sin(u * 7) * 0.02;
        y += k.h * Math.exp(-((v / k.w) ** 2)) * Math.exp(-((u / k.l) ** 2));
      }
      p.setY(i, y);
    }
    bed.computeVertexNormals();
    const uv = bed.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), p.getZ(i));
  }
  const blanket = mesh(bed, bedMat, 0.12 + bw / 2, 0, 1.52 + bl / 2);
  const mattress = mesh(rbox(bw - 0.06, 0.42, bl - 0.06, 0.05, 4), bedMat, 0.12 + bw / 2, 0.21, 1.52 + bl / 2);
  g.add(blanket, mattress);

  /* ---------- bingkai foto: lukisan + kaca yang memantulkan jendela ---------- */
  const fw = 0.86, fh = 0.6, fr = new THREE.Group();
  const rail = (len: number, x: number, y: number, vert: boolean) => {
    const o = mesh(worldUV(rbox(vert ? 0.034 : len, vert ? len : 0.034, 0.026, 0.005), 1, vert ? 'y' : 'x', x), frameWood, x, y, 0.014);
    fr.add(o);
  };
  rail(fw + 0.034, 0, fh / 2, false); rail(fw + 0.034, 0, -fh / 2, false); rail(fh, -fw / 2, 0, true); rail(fh, fw / 2, 0, true);
  const art = canvasTex(1024, 720, (c) => {
    const s = c.createLinearGradient(0, 0, 0, 720);
    s.addColorStop(0, '#2b3440'); s.addColorStop(0.45, '#7a5a4c'); s.addColorStop(0.6, '#b8764a'); s.addColorStop(0.64, '#3a3430'); s.addColorStop(1, '#14130f');
    c.fillStyle = s; c.fillRect(0, 0, 1024, 720);
    const r = rng(12);
    for (let i = 0; i < 1400; i++) { // sapuan kuas
      const y = r() * 720, k = y < 450 ? 0 : 1;
      c.strokeStyle = k ? `rgba(${20 + r() * 60},${20 + r() * 40},${15 + r() * 25},.25)` : `rgba(${90 + r() * 130},${70 + r() * 80},${60 + r() * 50},.12)`;
      c.lineWidth = 2 + r() * 9; c.beginPath(); const x = r() * 1024; c.moveTo(x, y); c.quadraticCurveTo(x + 40, y + r() * 16 - 8, x + 60 + r() * 120, y + r() * 14 - 7); c.stroke();
    }
    c.fillStyle = 'rgba(255,205,130,.9)'; c.beginPath(); c.arc(640, 418, 15, 0, 7); c.fill();
  });
  const artMesh = mesh(new THREE.PlaneGeometry(fw, fh), lit(new THREE.MeshStandardMaterial({ map: art, roughness: 0.9, color: 0x9a9a9a })), 0, 0, 0.006, false);
  const reflMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { uProbe: G.uProbe, uProbePos: G.uProbePos, uSunDir: G.uSunDir, uSunColor: G.uSunColor },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    // Normal dibelokkan sedikit ke arah jendela, seperti bingkai yang tergantung agak miring.
    fragmentShader: `${PROBE} uniform vec3 uSunDir,uSunColor; varying vec3 vW; void main(){ vec3 V=normalize(vW-cameraPosition),N=normalize(vec3(-.392,-.025,1.));
      vec3 R=reflect(V,N); float F=.07+.93*pow(1.-max(dot(-V,N),0.),5.);
      gl_FragColor=vec4(min(probeReflect(vW,R,0.),vec3(8.))*F*2.3+uSunColor*(exp((dot(R,uSunDir)-1.)*52000.)*1.3+exp((dot(R,uSunDir)-1.)*420.)*.022),1.); }`,
  });
  const refl = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh), reflMat);
  refl.position.z = 0.016; refl.layers.set(LAYER.veil);
  fr.add(artMesh, refl);
  fr.position.set(1.86, 1.72, 0.012); fr.rotation.z = -0.006;
  g.add(fr);

  head.name = 'head'; foot.name = 'foot'; for (const c of cords) c.name = 'cord';
  mergeStatic(g);

  return { group: g, updateBlinds, slats, sheer, drape, wood, brass, frameWood };
}
