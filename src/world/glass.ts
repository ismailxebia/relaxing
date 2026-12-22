import * as THREE from 'three';
import { G, clamp } from '../core/globals';
import { WIN } from '../core/layout';

/**
 * Air di kaca jendela, disimulasikan sebagai tetes sungguhan, bukan pola.
 *
 * - Tetes mendarat di titik acak; ukurannya mengikuti sebaran tetes hujan (banyak kecil, sedikit besar).
 * - Selama ringan, tetes tertahan tegangan permukaan. Begitu beratnya melewati ambang, ia meluncur;
 *   ambang itu berbeda-beda di tiap titik kaca, jadi jalannya tersendat dan berkelok.
 * - Dua tetes yang bersentuhan menyatu: volume dan momentumnya dijumlahkan.
 * - Tetes yang meluncur menyapu butir di jalurnya, meninggalkan lapisan basah dan sisa butir,
 *   lalu berhenti lagi ketika airnya habis. Tetes berikutnya cenderung memakai jalur yang sudah basah.
 *
 * Hasilnya ditulis ke dua tekstur yang dibaca shader kaca:
 *   A = tetes yang disimulasikan, digambar ulang tiap langkah
 *   B = butir halus dan jejak sapuan, menumpuk dari waktu ke waktu
 * Isi: rg = arah permukaan x bobot, b = bobot (ketebalan), a pada B = bagian yang tersapu bersih.
 */
const MAX = 720, STAMP = 1024, WIPE = 512;
const W = WIN.z1 - WIN.z0, H = WIN.y1 - WIN.y0;
/** Radius (meter) saat tetes mulai terlalu berat untuk menempel. */
const RC = 0.0124;
/** Skala ukuran tetes. Sedikit lebih besar dari aslinya supaya terbaca dari kursi. */
const S = 2.15;
const GW = 96, GH = 104;

const ih = (i: number, j: number) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = ih(i, j), b = ih(i + 1, j), c = ih(i, j + 1), d = ih(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
const rnd = Math.random;

const SHAPE = /* glsl */ `
/* Garis tepi tetes tidak pernah bulat sempurna: tiap tetes punya bentuk sendiri. */
float rim(vec2 p,float s,float am){ float a=atan(p.y,p.x+1e-5);
  return 1.+am*(.50*cos(2.*a+s*6.28)+.36*cos(3.*a+s*41.)+.22*cos(5.*a+s*97.)); }
float kern(float q2){ float w=max(1.-q2/1.69,0.); return w*w; }`;

export function createGlass() {
  const f = () => new Float32Array(MAX);
  const X = f(), Y = f(), R = f(), VX = f(), VY = f(), PX = f(), PY = f(), ST = f(), WB = f(), WP = f(), SD = f(), NX = f(), SL = f();
  /** Selisih gambar terhadap simulasi: saat dua tetes menyatu, bentuknya mengalir ke posisi baru, tidak melompat. */
  const OX = f(), OY = f(), RD = f();
  const arrays = [X, Y, R, VX, VY, PX, PY, ST, WB, WP, SD, NX, SL, OX, OY, RD];
  const dirty = new Uint8Array(MAX);
  let n = 0;
  const wet = new Float32Array(GW * GH);
  const wetAt = (x: number, y: number) => { const i = clamp(Math.floor((x / W) * GW), 0, GW - 1), j = clamp(Math.floor((y / H) * GH), 0, GH - 1); return wet[j * GW + i]; };
  const rail = WIN.rail - WIN.y0;

  /* ---------- penggambar ---------- */
  const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
  const attr = (g: THREE.InstancedBufferGeometry, name: string, count: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
  const layer = (g: THREE.BufferGeometry, m: THREE.ShaderMaterial) => { const s = new THREE.Scene(), o = new THREE.Mesh(g, m); o.frustumCulled = false; s.add(o); return s; };
  const base = { side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending } as const;
  const box = `const vec2 BOX=vec2(${W.toFixed(4)},${H.toFixed(4)});`;

  const gA = quad(), aA = attr(gA, 'aA', MAX), aB = attr(gA, 'aB', MAX);
  const drops = layer(gA, new THREE.ShaderMaterial({
    ...base, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: `${box} attribute vec4 aA,aB; varying vec2 vP; varying vec4 vB; varying float vS;
      void main(){ vec2 l=position.xy*1.5; if(l.y>0.) l.y*=1.+aA.w*1.3; vP=l; vB=aB; vS=aA.w;
        vec2 w=aA.xy+aA.z*vec2(l.x-aB.x*max(l.y,0.),l.y); gl_Position=vec4(w/BOX*2.-1.,0.,1.); }`,
    fragmentShader: `${SHAPE} varying vec2 vP; varying vec4 vB; varying float vS;
      void main(){ vec2 p=vP; float up=max(p.y,0.);
        p.x*=1.+.42*min(vS,1.)*smoothstep(.2,1.+1.3*vS,up);     /* ekor menyempit */
        if(p.y>0.) p.y/=1.+vS*1.3;
        p.x*=1.+.17*vB.w*p.y;                                    /* perut bawah lebih berat */
        p*=vec2(1.-vB.y,1.+vB.y);
        float k=rim(p,vB.z,.15*(1.-.7*min(vS,1.))); float w=kern(dot(p,p)/(k*k)); if(w<=0.) discard;
        gl_FragColor=vec4(p/k*vec2(1.,p.y>0.?1.-.75*min(vS*1.4,1.):1.)*w,w,w); }`,
  }));

  const gS = quad(), aS = attr(gS, 'aA', STAMP);
  const stamps = layer(gS, new THREE.ShaderMaterial({
    ...base, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: `${box} attribute vec4 aA; varying vec2 vP; varying float vS; void main(){ vP=position.xy*1.9; vS=aA.w; gl_Position=vec4((aA.xy+aA.z*vP)/BOX*2.-1.,0.,1.); }`,
    fragmentShader: `${SHAPE} varying vec2 vP; varying float vS; void main(){ float k=rim(vP,vS,.24),q2=dot(vP,vP)/(k*k),w=kern(q2); gl_FragColor=vec4(vP/k*w,w,smoothstep(3.4,2.2,q2)); }`,
  }));

  const gW = quad(), wA = attr(gW, 'aA', WIPE), wB = attr(gW, 'aB', WIPE);
  const wipes = layer(gW, new THREE.ShaderMaterial({
    ...base, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `${box} attribute vec4 aA,aB; varying vec2 vP; varying float vL;
      void main(){ vec2 d=aA.zw-aA.xy; float L=length(d); d=L>1e-6?d/L:vec2(0.,-1.); vec2 s=vec2(-d.y,d.x);
        vL=L/aB.x; vP=vec2(position.x,position.y>0.?vL+1.:-1.); gl_Position=vec4((aA.xy+aB.x*(s*vP.x+d*vP.y))/BOX*2.-1.,0.,1.); }`,
    fragmentShader: 'varying vec2 vP; varying float vL; void main(){ float d=length(vec2(vP.x,vP.y-clamp(vP.y,0.,vL))); gl_FragColor=vec4(0.,0.,0.,smoothstep(1.,.74,d)); }',
  }));

  const uDry = { value: 1 }, uFog = { value: 1 };
  const fade = layer(quad(), new THREE.ShaderMaterial({
    ...base, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.SrcAlphaFactor,
    uniforms: { uDry, uFog }, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: 'uniform float uDry,uFog; void main(){ gl_FragColor=vec4(vec3(uDry),uFog); }',
  }));
  ((fade.children[0] as THREE.Mesh).geometry as THREE.InstancedBufferGeometry).instanceCount = 1;

  const mk = () => new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const rtA = mk(), rtB = mk(), cam = new THREE.Camera();
  G.uGlassA.value = rtA.texture; G.uGlassB.value = rtB.texture;
  let texel = W / 1024, fresh = true, ns = 0, nw = 0, amount = 0;

  /* ---------- aturan air ---------- */
  const stamp = (x: number, y: number, r: number) => { if (ns < STAMP) aS.array.set([x, y, Math.max(r, texel * 0.95), rnd()], ns++ * 4); };
  const wipe = (x0: number, y0: number, x1: number, y1: number, r: number) => { if (nw < WIPE) { wA.array.set([x0, y0, x1, y1], nw * 4); wB.array[nw++ * 4] = r; } };
  const kill = (i: number) => { n--; if (i !== n) { for (const a of arrays) a[i] = a[n]; dirty[i] = dirty[n]; } };
  const add = (x: number, y: number, r: number) => {
    if (n >= MAX) return -1;
    const i = n++; X[i] = PX[i] = x; Y[i] = PY[i] = y; R[i] = r; VX[i] = VY[i] = ST[i] = SL[i] = OX[i] = OY[i] = 0; RD[i] = r * 0.55; WB[i] = 0.16; WP[i] = 0; SD[i] = rnd(); NX[i] = r * (1 + 2 * rnd()); dirty[i] = 1; return i;
  };
  /** Tetes j masuk ke tetes i. Volume ~ r^3. */
  const merge = (i: number, j: number) => {
    const a = R[i] ** 3, b = R[j] ** 3, v = a + b, k = b / v;
    const mx = (X[j] - X[i]) * k, my = (Y[j] - Y[i]) * k * (VY[i] > 0.01 ? 0.25 : 1);
    X[i] += mx; Y[i] += my; OX[i] -= mx; OY[i] -= my;
    VX[i] += (VX[j] - VX[i]) * k; VY[i] += (VY[j] - VY[i]) * k; R[i] = Math.cbrt(v);
    WB[i] = Math.min(0.24, WB[i] + 0.34 * Math.sqrt(k)); WP[i] = 0; dirty[i] = 1;
  };
  const touch = (i: number) => {
    // Kembalikan indeks i setelah semua tetangga yang bersentuhan menyatu.
    for (let k = n - 1; k >= 0; k--) {
      if (k === i) continue;
      const d = (R[i] + R[k]) * 0.88, dx = X[k] - X[i], dy = Y[k] - Y[i];
      if (dx > d || dx < -d || dy > d || dy < -d || dx * dx + dy * dy > d * d) continue;
      if (R[k] > R[i] && VY[i] < 0.01) { merge(k, i); return; }
      merge(i, k); wipe(X[i], Y[i], X[i], Y[i], R[i] * 1.05);
      const lastIdx = n - 1; kill(k); if (i === lastIdx) i = k;
    }
    dirty[i] = 0;
  };

  const step = (dt: number, rain: number, gust: number) => {
    // hujan mendarat
    if (rain > 0.01) {
      let c = Math.floor(rain * 30 * (1 + 2.2 * Math.exp(-n / 110)) * clamp((640 - n) / 260) * dt + rnd());
      while (c-- > 0) {
        const r = S * Math.min(0.0066, 0.0016 - 0.00125 * Math.log(1 - rnd() * 0.995)), x = rnd() * W, y = rnd() * H;
        const i = add(x, y, r); if (i >= 0) wipe(x, y, x, y, r * 1.1);
      }
      // Air yang terkumpul di kusen atas menetes masuk ke kaca, begitu juga sesekali tetes besar yang langsung jatuh.
      if (rnd() < rain * 1.5 * dt) { const up = rnd() < 0.62, x = rnd() * W, y = up ? H - 0.012 : rnd() < 0.5 ? rail - 0.03 : H * (0.3 + 0.7 * rnd()), i = add(x, y, RC * (1.08 + 0.62 * rnd() ** 1.5)); if (i >= 0) { VY[i] = 0.03; wipe(x, y, x, y, R[i]); } }
      c = Math.floor(rain * 230 * dt + rnd());
      while (c-- > 0) stamp(rnd() * W, rnd() * H, S * (0.0007 + 0.0013 * rnd() ** 2.2));
    }
    const dryK = Math.exp(-dt * 0.22); for (let i = 0; i < wet.length; i++) wet[i] *= dryK;
    const evap = (rain > 0.01 ? 0.000008 : 0.00011) * dt;

    for (let i = n - 1; i >= 0; i--) {
      if (i >= n) continue;
      let r = (R[i] -= evap); if (r < 0.0011 * S) { stamp(X[i], Y[i], r); kill(i); continue; }
      if (WB[i] > 0.002) { WB[i] *= Math.exp(-5.5 * dt); WP[i] += dt * 46 * (0.01 / r) ** 0.8; }
      const x = X[i], y = Y[i], w = wetAt(x, y);
      // Ambang gerak: kasar-halusnya kaca, jalur yang sudah basah lebih licin, dan tetes yang bergerak lebih sulit berhenti.
      let crit = RC * (0.78 + 0.44 * noise(x * 42, y * 42)) * (1 - 0.2 * w) * (1 - 0.1 * gust);
      if (VY[i] > 0.004) crit *= 0.80;
      const drive = 1 - (crit / r) ** 2;
      if (drive <= 0 && VY[i] < 0.004) { VY[i] = VX[i] = 0; ST[i] *= Math.exp(-4 * dt); if (dirty[i]) touch(i); continue; }
      VY[i] = Math.max(0, VY[i] + (1.75 * drive - 10.5 * (RC / r) * VY[i]) * dt);
      let slope = (noise(x * 26 + 7, y * 19) - 0.5) * 1.25 + (noise(x * 95, y * 70 + 5) - 0.5) * 0.75;
      slope += (wetAt(x + 0.02, y - 0.02) - wetAt(x - 0.02, y - 0.02)) * 0.55;
      // Tertarik ke tetes terdekat di bawahnya.
      let best = 9; for (let k = 0; k < n; k++) { const dy = y - Y[k]; if (dy < r * 0.6 || dy > r * 3.6) continue; const dx = X[k] - x, a = Math.abs(dx); if (a < r * 2 && a < best) { best = a; SL[i] = dx / dy; } }
      if (best < 9) slope += clamp(SL[i], -0.8, 0.8) * 0.6;
      VX[i] += (VY[i] * slope - VX[i]) * (1 - Math.exp(-11 * dt));
      const nx = clamp(x + VX[i] * dt, 0.004, W - 0.004), ny = y - VY[i] * dt, ds = Math.hypot(nx - x, ny - y);
      X[i] = nx; Y[i] = ny; ST[i] += (clamp(VY[i] * 5, 0, 0.62) - ST[i]) * (1 - Math.exp(-9 * dt));
      const gi = clamp(Math.floor((nx / W) * GW), 0, GW - 1), gj = clamp(Math.floor((ny / H) * GH), 0, GH - 1); wet[gj * GW + gi] = Math.min(1, wet[gj * GW + gi] + ds * 60);

      // Air berkurang jadi lapisan tipis di jejak, bertambah dari butir halus yang tersapu.
      let vol = r ** 3 - 0.0044 * r * r * ds + 4.4e-5 * rain * r * ds;
      if ((NX[i] -= ds) < 0) {
        const rr = r * (0.15 + 0.27 * rnd() ** 1.6); NX[i] = r * (1.1 + 4.2 * rnd() ** 1.4); vol -= rr ** 3;
        const bx = nx + (rnd() - 0.5) * r * 0.55, by = ny + r * (1.45 + 1.5 * ST[i]);
        if (by < H && !(y < rail && by > rail - 0.01)) { if (rr > 0.0036) { const b = add(bx, by, rr); if (b >= 0) dirty[b] = 0; } else stamp(bx, by, rr); }
      }
      R[i] = r = Math.cbrt(Math.max(vol, 1e-10));
      const floor = y >= rail ? rail + 0.012 : 0;
      if (ny < floor - r * 0.4) { wipe(PX[i], PY[i], nx, ny, r * 0.8); kill(i); continue; }
      if ((PX[i] - nx) ** 2 + (PY[i] - ny) ** 2 > (texel * 1.5) ** 2) { wipe(PX[i], PY[i], nx, ny, r * 0.8); PX[i] = nx; PY[i] = ny; }
      touch(i);
    }
  };

  const flush = (gl: THREE.WebGLRenderer, dt: number, rain: number) => {
    const old = gl.getRenderTarget();
    gl.setClearColor(0x000000, 0);
    gl.setRenderTarget(rtB); if (fresh) { gl.clear(); fresh = false; }
    uFog.value = Math.exp(-dt * 0.10); uDry.value = rain > 0.01 ? 1 : Math.exp(-dt * 0.06); gl.render(fade, cam);
    if (nw) { gW.instanceCount = nw; for (const a of [wA, wB]) { a.clearUpdateRanges(); a.addUpdateRange(0, nw * 4); a.needsUpdate = true; } gl.render(wipes, cam); nw = 0; }
    if (ns) { gS.instanceCount = ns; aS.clearUpdateRanges(); aS.addUpdateRange(0, ns * 4); aS.needsUpdate = true; gl.render(stamps, cam); ns = 0; }
    gl.setRenderTarget(rtA); gl.clear();
    if (n) {
      const ease = Math.exp(-dt * 15);
      for (let i = 0; i < n; i++) {
        const j = i * 4; OX[i] *= ease; OY[i] *= ease; RD[i] = R[i] + (RD[i] - R[i]) * ease;
        aA.array[j] = X[i] + OX[i]; aA.array[j + 1] = Y[i] + OY[i]; aA.array[j + 2] = RD[i]; aA.array[j + 3] = ST[i];
        aB.array[j] = VY[i] > 0.004 ? clamp(VX[i] / VY[i], -0.7, 0.7) : 0; aB.array[j + 1] = WB[i] * Math.cos(WP[i]); aB.array[j + 2] = SD[i]; aB.array[j + 3] = clamp(R[i] / RC);
      }
      gA.instanceCount = n; for (const a of [aA, aB]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; } gl.render(drops, cam);
    }
    gl.setRenderTarget(old);
  };

  return {
    rts: [rtA, rtB],
    get count() { return n; },
    /** Tetes yang sedang meluncur: [x, y, radius mm, laju cm/s]. */
    get moving() { const o: number[][] = []; for (let i = 0; i < n; i++) if (VY[i] > 0.004) o.push([+X[i].toFixed(3), +Y[i].toFixed(3), +(R[i] * 1000).toFixed(1), +(VY[i] * 100).toFixed(1)]); return o; },
    /** Lebar tekstur air; mode hemat memakai yang kecil. Butir halus disebar ulang karena isinya ikut hilang. */
    setSize(px: number) {
      if (rtA.width === px) return;
      const h = Math.round((px * H) / W); rtA.setSize(px, h); rtB.setSize(px, h); texel = W / px; fresh = true;
      if (amount > 0.05) for (let i = 0; i < 900; i++) stamp(rnd() * W, rnd() * H, S * (0.0007 + 0.0013 * rnd() ** 2.2));
    },
    update(gl: THREE.WebGLRenderer, dt: number, rain: number, gust: number) {
      amount = Math.max(rain, amount * Math.exp(-dt * 0.02));
      if (rain < 0.01 && !n && amount < 0.02) return;
      // Langkah simulasi dibagi rata dari waktu frame yang sebenarnya, jadi laju tetes tidak pernah tersendat.
      const t = Math.min(dt, 0.1), c = Math.max(1, Math.round(t * 60));
      for (let i = 0; i < c; i++) step(t / c, rain, gust);
      flush(gl, t, rain);
    },
    /** Kalau hujan sudah menyala saat halaman dibuka, kaca langsung dalam keadaan basah. */
    prewarm(gl: THREE.WebGLRenderer, sec: number, rain: number) {
      amount = rain; for (let t = 0; t < sec; t += 0.5) { for (let i = 0; i < 30; i++) step(1 / 60, rain, 0.3); flush(gl, 0.5, rain); }
    },
  };
}
