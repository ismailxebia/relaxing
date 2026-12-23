import * as THREE from 'three';
import { clamp, damp, rng } from '../../core/globals';
import { TUTUP } from '../umum';
import { CAHAYA, HASH, T, U } from './cahaya';
import { bahan } from './bahan';

/** Kanvas tenda. Cahaya luar menembusnya; siluet dahan, jahitan, dan benang ikut terlihat karena dihitung dari cahaya yang sama. */
const KAIN = /* glsl */ `${HASH}${CAHAYA}
uniform sampler2D tKanvas,uLapis; varying vec3 vW,vN; varying vec2 vQ,vM; varying vec4 vS;
vec3 petaN(vec3 N,vec2 q,vec2 m){ vec3 a=dFdx(vW),b=dFdy(vW); vec2 s=dFdx(q),t=dFdy(q); vec3 u=cross(b,N),r=cross(N,a),X=u*s.x+r*t.x,Y=u*s.y+r*t.y; float i=inversesqrt(max(max(dot(X,X),dot(Y,Y)),1e-12)); return normalize(X*i*m.x+Y*i*m.y+N*sqrt(max(1.-dot(m,m),.09))); }
float jahit(float d,float s){ float w=fwidth(d); return (1.-smoothstep(.0009,.0012+w,abs(d)))*smoothstep(.25,.40,abs(fract(s*150.)-.5)*2.)*min(1.,.0016/max(w,1e-5)); }
void main(){
  vec3 V=normalize(cameraPosition-vW),G=normalize(vN); if(dot(G,V)<0.) G=-G; vec3 kn=texture2D(tKanvas,vQ*2.1).xyz,N=petaN(G,vQ,(kn.xy*2.-1.)*.55); float benang=kn.z*2.,kusam=texture2D(uAcak,vQ*.23).r*.5+texture2D(uAcak,vQ*.9+.3).g*.5;
  /* lapis = kain dobel di jahitan dan kelim, tj = benang jahit */
  float lapis=vS.x,tj=0.;
  #ifndef PINTU
    float sx=mod(vQ.x+.12,.70)-.35; lapis=max(1.-smoothstep(.0105,.012,abs(sx)),1.-smoothstep(.026,.028,vQ.y)); lapis=max(lapis,smoothstep(2.095,2.10,vQ.y)); tj=max(jahit(abs(sx)-.0088,vQ.y),jahit(vQ.y-.024,vQ.x));
  #else
    tj=max(jahit(vS.y-.030,vQ.y),jahit(vQ.y-.028,vQ.x)); vec2 lm=texture2D(uLapis,vM).rg; float tumpuk=max((vW.x<0.?lm.x:lm.y)*9.107,1.);
  #endif
  vec3 No=-N,k=uSuryaArah; float c=dot(No,k),rumput=1.;
  /* rumput di luar menempel di kaki tenda, jadi bagian bawah kain lebih teduh dan berbayang helai */
  { float h=.05+.15*vnoise(vec2(vQ.x*9.,3.))+.09*vnoise(vec2(vQ.x*47.+vQ.y*14.,9.)); rumput=mix(1.,.40+.60*smoothstep(h-.05,h+.03,vW.y),.85)*mix(.62,1.,smoothstep(.0,.75,vW.y)); }
  vec3 luar=mix(uLgtA*.55+uKabut*.12,uLgtB*.85+uLgtA*.15,clamp(No.y*.6+.4,0.,1.))*rumput;
  float g=0.; if(c>-.15&&uSurya.r+uSurya.b>.01) g=bayang(vW,2.7)*mix(1.,rumput,.8);
  /* kain menghamburkan sinar terutama ke depan: paling terang di sekitar arah matahari */
  float maju=pow(max(dot(-V,k),0.),7.); luar+=uSurya*g*(max(c,0.)*(.62+1.10*maju)+.10*smoothstep(-.15,.2,c));
  if(uApi.w>.0&&No.z<-.2){ vec3 v=uApi.xyz-vW; float d2=dot(v,v); v*=inversesqrt(d2); luar+=uApiWarna*uApi.w/d2*max(dot(No,v),0.)*(1.+2.*pow(max(dot(-V,v),0.),10.))*1.3; }
  float tebal=mix(benang,1.,.30)*(.90+.22*kusam)*mix(1.,.50,lapis)*(1.-.45*tj); vec3 c0=vec3(1.,.815,.56),teruskan=c0*mix(vec3(1.),c0,lapis*.8)*.235*tebal;
  #ifdef PINTU
    teruskan*=mix(vec3(1.),c0,min(tumpuk-1.,2.)*.5)*pow(tumpuk,-1.15); /* lipatan: cahaya harus menembus beberapa lapis */
  #endif
  /* sisi dalam: lampu tumblr, sinar dari pintu, dan pantulan benda di dalam */
  float lp=texture2D(uLampuPeta,vM).
  #ifdef PINTU
    b;
  #else
    r; if(vW.x>0.) lp=texture2D(uLampuPeta,vM).g;
  #endif
  vec3 E=uLampuWarna*lp*lp*5.2*(.80+.35*dot(N-G,vec3(0.,1.,0.))*2.)+baur(vW,N)*.55+uLantai*.25; vec3 F=bidangPintu(vW); float l=length(F),fn=dot(F,N); E+=uLuar*max((l*l+fn)/(l+1.),0.);
  #ifndef PINTU
    float nk=dot(N,k); if(nk>0.){ float m=suryaMasuk(vW,2.2); if(m>0.) E+=uSurya*nk*m; }
    if(uApi.w>.0){ vec3 a=api(vW); E+=a*max(dot(N,normalize(uApi.xyz-vW)),0.); }
  #endif
  { vec3 v=uLayarPos-vW; float d2=dot(v,v); v*=inversesqrt(d2); float mk=max(dot(-v,uLayarNor),0.); E+=uLayarWarna*mk*smoothstep(0.,.3,mk)*max(dot(N,v),0.)/(d2+.05); }
  float sudut=smoothstep(-.02,.16,vW.y)*.55+.45; vec3 alb=vec3(.640,.545,.400)*benang*(.86+.28*kusam)*mix(1.,.80,tj); vec3 col=luar*teruskan+alb*E*sudut*vS.z;
  gl_FragColor=vec4(col,1.); }`;
const kanvasMat = (kanvas: THREE.Texture, pintu: boolean, uniforms: Record<string, THREE.IUniform>, attr: string, ver: string) => new THREE.ShaderMaterial({
  ...TUTUP, side: THREE.DoubleSide, defines: pintu ? { PINTU: '' } : {}, uniforms: { ...U, tKanvas: { value: kanvas }, ...uniforms }, fragmentShader: KAIN,
  vertexShader: `uniform float uTime,uGust; ${attr} varying vec3 vW,vN; varying vec2 vQ,vM; varying vec4 vS; void main(){ vec3 w=position,n=normal; vQ=uv; vS=vec4(0.,1.,1.,0.); ${ver} vW=w; vN=n; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
});

/** Dua bidang atap yang sedikit melendut di antara tiang dan pasaknya. */
function atap(sisi: number) {
  const NU = 120, NV = 74, { W, H, zf, zb } = T, pos: number[] = [], uv: number[] = [], idx: number[] = [], L = Math.hypot(W, H), nx = (-sisi * H) / L, ny = -W / L, r = rng(sisi > 0 ? 4 : 9), ph = Array.from({ length: 12 }, () => r() * 6.28);
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const v = j / NV, s = v * L, z = zf + (i / NU) * (zb + 0.25 - zf), a = (z - zf) / (zb - zf), lentur = Math.sin(Math.PI * Math.min(1, v)), ujung = Math.min(1, a * 5);
    // lendut besar, lalu garis tarikan miring dari pasak dan puncak
    let d = 0.042 * lentur ** 1.2 * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, a * 0.9 + 0.05))) * ujung + 0.010 * Math.sin((z - zf) * 8.98 + ph[0]) * lentur * ujung;
    for (let q = 0; q < 4; q++) { const m = q % 2 ? 0.55 : -0.62, t = (z - zf) * (9 + q * 5) + s * m * (9 + q * 5) + 1.2 * Math.sin(s * 2.1 + ph[q + 1]) + ph[q + 5]; d += (0.0042 / (1 + q * 0.6)) * (1 - Math.abs(Math.sin(t))) ** 3 * lentur * ujung * (0.4 + 0.6 * Math.sin(z * 1.7 + ph[q + 8]) ** 2); }
    pos.push(sisi * W * (1 - v) + nx * d, v * H + ny * d - (v === 0 ? 0.012 : 0), z); uv.push(z - zf, s);
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i; idx.push(a, a + 1, a + NU + 1, a + 1, a + NU + 2, a + NU + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/** Pintu: hasil simulasi kain di beberapa bukaan (berkas pintu.bin), dicampur menurut bukaan saat ini. */
function createPintu(data: Int16Array, kanvas: THREE.Texture) {
  const [nu, nv, K] = data, n = nu * nv, uRiak = { value: 0 }, g = new THREE.Group(), geos: THREE.BufferGeometry[] = [], NC = 48, edge = new Float32Array(NC * 4), tc = new THREE.DataTexture(edge, NC, 1, THREE.RGBAFormat, THREE.FloatType); tc.magFilter = tc.minFilter = THREE.LinearFilter; U.uCelah.value = tc;
  const LX = 96, LY = 80, lap = [new Float32Array(LX * LY), new Float32Array(LX * LY)], tmp = new Float32Array(LX * LY), lapis = new Uint8Array(LX * LY * 4), tl = new THREE.DataTexture(lapis, LX, LY); tl.magFilter = tl.minFilter = THREE.LinearFilter; U.uLapis.value = tl;
  const mat = kanvasMat(kanvas, true, { uRiak }, 'uniform float uRiak; attribute vec2 aU;', `float b=aU.x*(1.-aU.y),t=uTime; float da=b*(uGust*.022*sin(t*1.6+w.y*4.+w.x*3.)+uGust*.010*sin(t*3.7+w.y*9.)+uRiak*.030*sin(t*8.5-w.y*7.+w.x*4.)); w.z+=da*smoothstep(0.,.25,w.y+.05); n.y+=-b*(uGust*.09*cos(t*1.6+w.y*4.+w.x*3.)+uRiak*.2*cos(t*8.5-w.y*7.+w.x*4.)); vM=vec2(w.x/${(2 * T.W).toFixed(3)}+.5,w.y/${T.H.toFixed(3)}); vS.y=(1.-aU.x)*uv.x; vQ=vec2(vS.y,uv.y); vS.x=max(1.-smoothstep(.034,.038,vS.y),1.-smoothstep(.030,.034,uv.y));`);
  for (let f = 0; f < 2; f++) {
    const G = new THREE.BufferGeometry(), aU = new Float32Array(n * 2), q = new Float32Array(n * 2), idx: number[] = []; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = (j * nu + i) * 2, u = i / (nu - 1), v = j / (nv - 1); aU[k] = u; aU[k + 1] = v; q[k] = T.W * (1 - v) + 0.05; q[k + 1] = v * T.H; if (i + 1 < nu && j + 1 < nv) { const a = j * nu + i; idx.push(a, a + 1, a + nu, a + 1, a + nu + 1, a + nu); } }
    // vS.y harus jarak ke tepi bebas dalam meter; uv.x menyimpan lebar baris itu
    G.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); G.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); G.setAttribute('aU', new THREE.BufferAttribute(aU, 2)); G.setAttribute('uv', new THREE.BufferAttribute(q, 2)); G.setIndex(idx);
    const m = new THREE.Mesh(G, mat); m.frustumCulled = false; g.add(m); geos.push(G);
  }
  const L = new Float32Array(NC), R = new Float32Array(NC); let buka = -1, laju = 0, kini = 0;
  function bentuk(x: number) {
    const s = clamp(x) * (K - 1), a = Math.min(K - 2, Math.floor(s)), t = s - a, at = (f: number, k: number) => 4 + (f * K + clamp(k, 0, K - 1)) * n * 3; L.fill(-9); R.fill(9);
    geos.forEach((G, f) => {
      const p = G.attributes.position.array as Float32Array, o = [at(f, a - 1), at(f, a), at(f, a + 1), at(f, a + 2)], t2 = t * t, t3 = t2 * t, w = [(-t3 + 2 * t2 - t) / 2, (3 * t3 - 5 * t2 + 2) / 2, (-3 * t3 + 4 * t2 + t) / 2, (t3 - t2) / 2];
      for (let i = 0; i < n * 3; i++) p[i] = (data[o[0] + i] * w[0] + data[o[1] + i] * w[1] + data[o[2] + i] * w[2] + data[o[3] + i] * w[3]) * 1e-4;
      for (let i = 0; i < n; i++) { const b = Math.round(clamp(p[i * 3 + 1] / T.H) * (NC - 1)); if (f === 0) L[b] = Math.max(L[b], p[i * 3]); else R[b] = Math.min(R[b], p[i * 3]); }
      // luas kain yang menutupi tiap petak = banyaknya lapisan di situ
      const D = lap[f].fill(0), cx = LX / (2 * T.W), cy = LY / T.H, SB = 3; for (let j = 0; j + 1 < nv; j++) for (let i = 0; i + 1 < nu; i++) { const k = (j * nu + i) * 3, e = k + 3, b = k + nu * 3, h = b + 3, A = (T.W * (1 - (j + 0.5) / (nv - 1)) / (nu - 1)) * (T.H / (nv - 1)) * cx * cy / (SB * SB); for (let v = 0; v < SB; v++) for (let u = 0; u < SB; u++) { const a = (u + 0.5) / SB, q = (v + 0.5) / SB, X = ((p[k] * (1 - a) + p[e] * a) * (1 - q) + (p[b] * (1 - a) + p[h] * a) * q + T.W) * cx, Y = ((p[k + 1] * (1 - a) + p[e + 1] * a) * (1 - q) + (p[b + 1] * (1 - a) + p[h + 1] * a) * q) * cy, xi = X | 0, yi = Y | 0; if (xi >= 0 && xi < LX && yi >= 0 && yi < LY) D[yi * LX + xi] += A; } }
      tmp.set(D); for (let y = 0; y < LY; y++) for (let x = 0; x < LX; x++) { let s = 0, w = 0; for (let v = -2; v <= 2; v++) for (let u = -1; u <= 1; u++) { const a = x + u, b = y + v; if (a < 0 || b < 0 || a >= LX || b >= LY) continue; const g = u ? 1 : 2; s += tmp[b * LX + a] * g; w += g; } lapis[(y * LX + x) * 4 + f] = Math.min(255, (s / w) * 28); }
      G.computeVertexNormals(); G.attributes.position.needsUpdate = G.attributes.normal.needsUpdate = true;
    });
    for (let i = 1; i < NC; i++) { if (L[i] < -8) L[i] = L[i - 1]; if (R[i] > 8) R[i] = R[i - 1]; } if (L[0] < -8) L[0] = L[1]; if (R[0] > 8) R[0] = R[1];
    for (let i = 0; i < NC; i++) { const y = i / (NC - 1), top = y > 0.95 ? (y - 0.95) * 4 : 0; edge[i * 4] = L[i] + top; edge[i * 4 + 1] = R[i] - top; } tc.needsUpdate = tl.needsUpdate = true;
    const e = (y: number) => { const i = Math.round((y / T.H) * (NC - 1)); return [edge[i * 4], Math.max(edge[i * 4], edge[i * 4 + 1])]; }, a0 = e(0.05), a1 = e(0.66), a2 = e(1.45), P = U.uPoli.value, z = T.zf;
    P[0].set(a0[0], 0, z); P[1].set(a0[1], 0, z); P[2].set(a1[1], 0.66, z); P[3].set((a2[0] + a2[1]) / 2, 1.45 + (a2[1] - a2[0]) * 0.8, z); P[4].set(a1[0], 0.66, z);
  }
  return {
    group: g,
    /** Pegas berat: kain ikut terayun sedikit setelah berhenti. */
    update(dt: number, tuju: number, langsung: boolean) {
      if (langsung) { kini = tuju; laju = 0; } else { const h = dt / 3; for (let i = 0; i < 3; i++) { laju += ((tuju - kini) * 13 - laju * 6.0) * h; kini += laju * h; } }
      if (Math.abs(kini - tuju) < 4e-4 && Math.abs(laju) < 4e-4) kini = tuju; const x = clamp(kini); uRiak.value = damp(uRiak.value, Math.min(1, Math.abs(laju) * 1.6), laju > 0.02 ? 6 : 1.3, dt); if (Math.abs(x - buka) > 1e-5) { bentuk((buka = x)); U.uBuka.value = x; }
      return x;
    },
  };
}

export function createKain(pintu: Int16Array, tex: { kanvas: THREE.Texture; kayu: THREE.Texture; kayuN: THREE.Texture }) {
  const g = new THREE.Group(), { W, H, zf, zb } = T;
  const m = kanvasMat(tex.kanvas, false, {}, '', `float s=uv.y/${Math.hypot(W, H).toFixed(4)},b=sin(3.1416*clamp(s,0.,1.))*smoothstep(0.,.5,uv.x),t=uTime; float a=b*uGust*(.016*sin(t*1.1+uv.x*2.3)+.007*sin(t*2.7+uv.x*5.1+uv.y*3.)); w+=n*a; n.z+=-b*uGust*(.05*cos(t*1.1+uv.x*2.3)+.05*cos(t*2.7+uv.x*5.1+uv.y*3.)); vM=vec2((w.z-(${zf.toFixed(3)}))/${(zb - zf).toFixed(3)},w.y/${H.toFixed(3)});`);
  for (const s of [-1, 1]) { const o = new THREE.Mesh(atap(s), m); o.frustumCulled = false; g.add(o); }
  const p = createPintu(pintu, tex.kanvas); g.add(p.group);
  // tiang kayu: dua bersilang di pintu, satu di sepanjang puncak
  const kayu = bahan({ map: tex.kayu, nor: tex.kayuN, warna: 0xffffff, kasar: 0.62, frag: 'float lk=dot(alb,vec3(.4,.45,.15)); alb=vec3(.60,.385,.215)*(lk*5.2+.06)*(.75+.5*fbm(vec2(vT.x*9.,vT.y*2.))); ao=.8;' });
  const tiang = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number) => { const L = a.distanceTo(b), c = new THREE.CylinderGeometry(r1, r0, L, 20, 12, true), q = c.attributes.position; for (let i = 0; i < q.count; i++) { const y = q.getY(i), k = 1 + 0.05 * Math.sin(y * 9 + a.x) + 0.03 * Math.sin(y * 23 + 1); q.setX(i, q.getX(i) * k + 0.003 * Math.sin(y * 4 + a.x * 3)); q.setZ(i, q.getZ(i) * k); } c.computeVertexNormals(); const u = c.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getY(i) * L * 1.6, u.getX(i) * 0.22); const o = new THREE.Mesh(c, kayu); o.position.copy(a).add(b).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); g.add(o); };
  const zt = zf + 0.085, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z); tiang(V(-W + 0.035, 0, zt), V(0.045, H + 0.02, zt - 0.016), 0.021, 0.017); tiang(V(W - 0.035, 0, zt), V(-0.045, H + 0.02, zt + 0.018), 0.021, 0.017); tiang(V(0, H - 0.062, zf + 0.02), V(0, H - 0.062, zb), 0.018, 0.018);
  return { group: g, pintu: p };
}
