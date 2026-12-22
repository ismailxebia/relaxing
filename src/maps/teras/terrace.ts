import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rbox } from '../../world/geo';
import { DUNIA, HASH, LAMPS, T, U } from './light';
import { bahan, TUTUP } from './material';

/** Lapisan: 0 = semua, 1 = ikut terpantul di lantai basah. */
export const PANTUL = 1;
export const cermin = <M extends THREE.Object3D>(o: M) => { o.traverse((x) => x.layers.enable(PANTUL)); return o; };
const D = T.door;

export function createTerrace(tex: { papan: THREE.Texture; papanN: THREE.Texture; ruang: THREE.Texture; kayu: THREE.Texture; kayuN: THREE.Texture }) {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, refl = true) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); if (refl) o.layers.enable(PANTUL); g.add(o); return o; };

  /* ---------- lantai papan yang basah ---------- */
  const fl = new THREE.PlaneGeometry(1.94 + 0.1, T.back - T.eaveFar + 0.1); fl.rotateX(-Math.PI / 2);
  add(fl, bahan({
    uniforms: { tPapan: { value: tex.papan }, tPapanN: { value: tex.papanN } },
    fragPars: /* glsl */ `uniform sampler2D tPapan,tPapanN,uPantul; uniform mat4 uPantulVP; uniform vec2 uRes; vec3 gCermin; vec3 gF; 
      /* cincin riak: tiap petak punya tetesnya sendiri dengan waktu acak */
      vec2 riak(vec2 p,float isi){ vec2 g=vec2(0.); for(int L=0;L<3;L++){ float fl=float(L); vec2 q=p*(6.5+fl*3.1)+fl*17.3,i=floor(q); float s=hash12(i+fl*31.),t=uTime*(.75+.6*s)+s*9.,k=floor(t); t-=k;
          vec2 h=hash22(i+k*7.31+fl*3.7),d=fract(q)-.5-(h-.5)*.36; float r=length(d),w=r-t*.46; if(hash12(i*1.7+k*3.1)>isi) continue;
          g+=d/max(r,1e-3)*sin(w*62.)*exp(-w*w*520.)*(1.-t)*smoothstep(.0,.06,t)*smoothstep(.5,.36,r); } return g; }`,
    frag: /* glsl */ `
      vec2 u=vec2(vW.x,vW.z)/.98; alb=texture2D(tPapan,u).rgb; vec4 t=texture2D(tPapanN,u); vec2 nx=(t.xy*2.-1.)*vec2(1.,-1.);
      float luar=clamp(smoothstep(-.5,.85,vW.x)*.75+smoothstep(-1.3,-3.6,vW.z)*.7,0.,1.);
      float gen=smoothstep(.02,.20,fbm(vW.xz*vec2(2.6,1.15)+vec2(3.1,1.7))*1.25-.36+luar*.42-(t.a-.45)*.42);
      vec2 rp=riak(vW.xz,.25+.75*luar*uHujan)*(.2+.8*luar)*(.35+.65*gen);
      vec2 nn=nx*mix(.42,.035,gen)+rp*.55; N=normalize(vec3(nn.x,1.,nn.y));
      float kr=mix(.30,.012,gen)*mix(1.,.8,luar);
      alb*=mix(vec3(.55,.50,.46),vec3(.26,.25,.25),.35+.65*gen);
      vec4 q=uPantulVP*vec4(vW,1.); vec2 s=q.xy/q.w*.5+.5+nn*vec2(.10,.16); vec3 a=vec3(0.); float ts=0.;
      float lod=.25+kr*9.; for(int i=0;i<5;i++){ float o=float(i)-2.,w=exp(-o*o*.35); a+=textureLod(uPantul,clamp(s+vec2(0.,o*(.006+kr*.050)),vec2(.003),vec2(.997)),lod).rgb*w; ts+=w; }
      float c=max(dot(N,V),0.); float celah=smoothstep(.12,.42,t.a); gF=vec3(.035+.80*pow(max(1.-c,0.),4.4))*mix(.50,1.15,gen)*mix(.35,1.,celah); gCermin=a/ts; ao=.55+.45*smoothstep(0.,.10,vW.x+.92); kasar=1.;`,
    akhir: 'col=col*(1.-gF)+gCermin*gF;',
  }), 0.05, 0, (T.back + T.eaveFar) / 2, false);

  /* ---------- dinding rumah dan pintu kaca ---------- */
  // Papan kayu mendatar yang saling menindih; tiap papan punya warna dan serat sendiri.
  const papanDinding = bahan({ map: tex.kayu, warna: 0xe8c9a4, kasar: 0.62, frag: `float py=vW.y/.155,pb=floor(py),pf=py-pb; vec2 pu=vec2(vW.z*.55+hash11(pb)*7.,vW.y*1.3+pb*.37); vec3 kt=texture2D(tMap,pu).rgb; alb=uWarna*mix(kt,vec3(dot(kt,vec3(.35,.45,.2)))*vec3(1.05,.95,.82),.7)*(.85+.6*hash11(pb+3.)); float cl=smoothstep(.0,.05,pf)*smoothstep(1.,.955,pf); alb*=.22+.78*cl; ao=.35+.65*smoothstep(1.,.80,pf)*smoothstep(.0,.03,pf); N=normalize(vec3(1.,.10+.35*(1.-smoothstep(0.,.05,pf)),0.)); basah=.35*smoothstep(.6,.0,vW.y); nyala=alb*uHangat*(.05+.20*exp(-max(vW.z+.95,0.)*1.9))*ao;` });
  const wall = (z0: number, z1: number, y0: number, y1: number) => { const p = new THREE.PlaneGeometry(z1 - z0, y1 - y0); const uv = p.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (z1 - z0) * 0.8, uv.getY(i) * (y1 - y0) * 0.8); p.rotateY(Math.PI / 2); add(p, papanDinding, T.wall, (y0 + y1) / 2, (z0 + z1) / 2); };
  wall(T.eaveFar, D.z0, 0, T.ceil); wall(D.z1, T.back, 0, T.ceil); wall(D.z0, D.z1, D.y1, T.ceil);
  const kayu = (warna: number, basah = 0.35) => bahan({ map: tex.kayu, nor: tex.kayuN, warna, kasar: 0.55, basah, frag: 'N=normalize(mix(normalize(vN),N,.5)); ao=.7;' });
  const frame = kayu(0x6b4630), beam = kayu(0x4a3326, 0.15);
  const bars: THREE.BufferGeometry[] = [];
  const bar = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => { const b = rbox(sx, sy, sz, 0.006); b.translate(x, y, z); bars.push(b); };
  const zc = (D.z0 + D.z1) / 2, dz = D.z1 - D.z0, yc = (D.y0 + D.y1) / 2, dy = D.y1 - D.y0;
  for (const z of [D.z0 - 0.035, D.z1 + 0.035]) bar(0.11, dy + 0.16, 0.085, T.wall + 0.012, yc, z);
  bar(0.11, 0.1, dz + 0.24, T.wall + 0.014, D.y1 + 0.045, zc); bar(0.13, 0.05, dz + 0.24, T.wall + 0.02, D.y0 - 0.02, zc);
  for (const [a, b] of [[D.z0, zc], [zc, D.z1]] as const) { // dua daun pintu
    for (const z of [a + 0.03, b - 0.03]) bar(0.045, dy, 0.06, T.wall + 0.004, yc, z);
    bar(0.045, 0.08, b - a, T.wall + 0.004, D.y1 - 0.04, (a + b) / 2); bar(0.045, 0.17, b - a, T.wall + 0.004, D.y0 + 0.085, (a + b) / 2); bar(0.034, 0.03, b - a, T.wall + 0.003, 0.86, (a + b) / 2);
  }
  add(mergeGeometries(bars)!, frame);
  // Kaca pintu terlindung atap, jadi tidak ada air hujan yang mengalir di sini.
  const pane = new THREE.PlaneGeometry(dz, dy); pane.rotateY(Math.PI / 2);
  add(pane, new THREE.ShaderMaterial({
    ...TUTUP, uniforms: { ...U, tRuang: { value: tex.ruang } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: PINTU,
  }), T.wall - 0.012, yc, zc);

  /* ---------- atap teras ---------- */
  const roof = new THREE.PlaneGeometry(T.eave - T.wall, T.back - T.eaveFar); roof.rotateX(Math.PI / 2);
  add(roof, bahan({ warna: 0x3a2a20, kasar: 0.75, frag: 'float s=fract(vW.z/.115),a=smoothstep(.0,.05,s)*smoothstep(1.,.95,s); alb*=(.45+.55*a)*(.7+.6*hash11(floor(vW.z/.115)))*(.8+.4*fbm(vW.xz*vec2(2.,40.))); ao=.35+.65*a;' }), (T.eave + T.wall) / 2, T.ceil, (T.back + T.eaveFar) / 2);
  const bm: THREE.BufferGeometry[] = []; const bmAdd = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => { const b = rbox(sx, sy, sz, 0.008); b.translate(x, y, z); bm.push(b); };
  bmAdd(0.07, 0.17, T.back - T.eaveFar, T.eave - 0.05, T.ceil - 0.07, (T.back + T.eaveFar) / 2); bmAdd(T.eave - T.wall, 0.17, 0.07, (T.eave + T.wall) / 2, T.ceil - 0.07, T.eaveFar + 0.05);
  bmAdd(0.085, T.ceil, 0.085, T.rail + 0.03, T.ceil / 2, T.far - 0.02);
  add(mergeGeometries(bm)!, beam);

  /* ---------- pagar besi ---------- */
  const besi = bahan({
    warna: 0x0d0f10, kasar: 0.38, basah: 0.75,
    // Air di besi: butir yang menggantung rapat dan urat yang turun di jeruji.
    frag: `vec3 a=abs(vN); vec2 p=a.x>a.z?vec2(vW.z,vW.y):vec2(vW.x,vW.y); if(a.y>.7) p=vec2(vW.z+vW.x,vW.x-vW.z*.0+vW.z*.33);
      vec3 b=butir(p*vec2(170.,120.),.42),b2=butir(p*vec2(75.,60.)+9.,.30*uHujan); b=b2.z>b.z?b2:b; vec3 S=a.x>a.z?vec3(0.,0.,1.):vec3(1.,0.,0.); N=normalize(N+(S*b.x+vec3(0.,1.,0.)*b.y)*.85); kasar=mix(.34,.06,b.z); alb+=b.z*.006;`,
  });
  const rail: THREE.BufferGeometry[] = []; const r1 = (sx: number, sy: number, sz: number, x: number, y: number, z: number, r = 0.006) => { const b = rbox(sx, sy, sz, r); b.translate(x, y, z); rail.push(b); };
  const L = T.back - T.far, W = T.rail - T.wall;
  r1(0.052, 0.03, L + 0.05, T.rail, T.railTop - 0.015, (T.back + T.far) / 2, 0.01); r1(0.03, 0.026, L, T.rail, 0.12, (T.back + T.far) / 2);
  r1(W, 0.03, 0.052, (T.rail + T.wall) / 2, T.railTop - 0.015, T.far, 0.01); r1(W, 0.026, 0.03, (T.rail + T.wall) / 2, 0.12, T.far);
  add(mergeGeometries(rail)!, besi);
  const rod = new THREE.CylinderGeometry(0.0075, 0.0075, T.railTop - 0.14, 8, 1), n1 = Math.floor(L / 0.108), n2 = Math.floor(W / 0.108), rods = new THREE.InstancedMesh(rod, besi, n1 + n2), M = new THREE.Matrix4();
  for (let i = 0; i < n1; i++) rods.setMatrixAt(i, M.makeTranslation(T.rail, 0.12 + (T.railTop - 0.14) / 2, T.far + (i + 0.5) * (L / n1)));
  for (let i = 0; i < n2; i++) rods.setMatrixAt(n1 + i, M.makeTranslation(T.wall + (i + 0.5) * (W / n2), 0.12 + (T.railTop - 0.14) / 2, T.far));
  rods.layers.enable(PANTUL); rods.frustumCulled = false; g.add(rods);

  /* ---------- tirai tipis yang tertiup angin ---------- */
  const zT = -2.27, x0 = T.wall + 0.03, x1 = -0.10, top = T.ceil - 0.12;
  const kelambu = bahan({
    warna: 0xfff4e4, kasar: 1, tembus: 0.92, sisi: THREE.DoubleSide, tembusPandang: true, titik: true, defines: { KAIN: '' },
    verPars: /* glsl */ `${LIPATAN}
      vec3 kain(vec2 q){ float v=1.-q.y,t=uTime,a=uGust,x=q.x,buka=v*v*(3.-2.*v); vec3 L=lipatan(x*.82,v);
        float ayun=sin(t*.55+v*1.3)*.5+sin(t*.93-v*2.2+x*2.)*.32+sin(t*1.7+x*5.-v*3.)*.10,dor=v*v*(a*.30*(.55+.45*ayun)+.020*ayun);
        vec3 p=vec3(mix(${x0.toFixed(3)},${x1.toFixed(3)},x)+buka*(x-.15)*.05*sin(t*.5+x*3.),${top.toFixed(3)}-v*${(top - 0.025).toFixed(3)},${zT.toFixed(3)});
        p.z+=L.x+dor*(.35+.65*x)+sin(v*7.-t*1.5+x*6.)*.010*a*v; p.x+=L.y+dor*.28*x+buka*.05*(x-.3); p.y+=dor*dor*.55-.012*(1.-v)*L.z; return p; }`,
    ver: 'vec2 q=position.xy+.5; vec3 c0=kain(q),cu=kain(q+vec2(.004,0.)),cv=kain(q+vec2(0.,.01)); w=vec4(c0,1.); nn=cross(cu-c0,cv-c0); vT=q;',
    fragPars: 'float gTebal;',
    frag: /* glsl */ `
      float nv=abs(dot(normalize(vN),V)); vec2 q=vT; float bawah=smoothstep(.55,0.,q.y);
      /* kain tipis: makin miring terhadap mata, makin banyak serat yang dilewati, makin putih dan pekat */
      float serat=fbm(vec2(q.x*620.,q.y*46.))-.5,sf=1.-smoothstep(.2,.8,fwidth(q.x*620.)); gTebal=1.-pow(.70,1./max(nv,.16)); gTebal=clamp(gTebal*(1.+serat*.30*sf)+.16*step(q.y,.016),0.,.93);
      float bs=smoothstep(.50,.78,fbm(q*vec2(5.,9.)+2.)+bawah*.34-.12)*uHujan; gTebal*=1.-.20*bs; alb*=mix(1.,.80,bs)*mix(.82,1.,smoothstep(.10,.55,nv)); alb*=mix(vec3(1.,.95,.86),vec3(.80,.84,.90),smoothstep(0.,1.,q.x)); ao=1.;`,
    akhir: 'col*=gTebal; alfa=gTebal;',
  });
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 170, 40), kelambu); cloth.frustumCulled = false; cloth.layers.enable(PANTUL); cloth.renderOrder = 6; g.add(cloth);
  const rel = new THREE.CylinderGeometry(0.009, 0.009, x1 - x0 + 0.16, 10); rel.rotateZ(Math.PI / 2); add(rel, besi, (x0 + x1) / 2 + 0.05, top + 0.012, zT);

  /* ---------- lampu gantung ---------- */
  const lamps: THREE.Vector3[] = [], wire: THREE.Vector3[] = [];
  const swag = (a: THREE.Vector3, b: THREE.Vector3, sag: number, n: number) => { for (let i = 0; i <= 24; i++) { const k = i / 24, p = a.clone().lerp(b, k); p.y -= sag * 4 * k * (1 - k); wire.push(p); } for (let i = 0; i < n; i++) { const k = (i + 0.5) / n, p = a.clone().lerp(b, k); p.y -= sag * 4 * k * (1 - k) + 0.045; lamps.push(p); } };
  const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  swag(V3(-0.86, T.ceil - 0.14, -3.86), V3(0.98, T.ceil - 0.14, -3.86), 0.20, 4); swag(V3(0.98, T.ceil - 0.14, -3.86), V3(0.98, T.ceil - 0.14, -1.75), 0.24, 3); swag(V3(0.98, T.ceil - 0.14, -1.75), V3(0.98, T.ceil - 0.14, 0.4), 0.24, 2);
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wire.filter((_, i) => i % 25 < 24 || i === wire.length - 1)), 150, 0.0028, 5); add(tube, besi, 0, 0, 0, false);
  const kaca = new THREE.SphereGeometry(0.021, 14, 10); kaca.scale(1, 1.25, 1);
  const uBulb = { value: 1 };
  const bulbs = new THREE.InstancedMesh(kaca, new THREE.ShaderMaterial({ ...TUTUP, uniforms: { ...U, uBulb },
    vertexShader: 'varying vec3 vN,vV; varying float vS; void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vN=normal; vV=cameraPosition-w.xyz; vS=fract(instanceMatrix[3].z*7.3+instanceMatrix[3].x*3.1); gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: 'uniform vec3 uLampuWarna; uniform float uBulb,uTime; varying vec3 vN,vV; varying float vS; void main(){ float c=max(dot(normalize(vN),normalize(vV)),0.); float n=1.+.05*sin(uTime*(1.1+vS)+vS*40.); gl_FragColor=vec4(uLampuWarna*(1.6+11.*pow(c,3.))*uBulb*n+vec3(.02,.016,.012),1.); }' }), lamps.length);
  lamps.forEach((p, i) => bulbs.setMatrixAt(i, M.makeTranslation(p.x, p.y, p.z))); cermin(bulbs); g.add(bulbs);
  const caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.011, 0.013, 0.034, 8), besi, lamps.length); lamps.forEach((p, i) => caps.setMatrixAt(i, M.makeTranslation(p.x, p.y + 0.034, p.z))); g.add(caps);

  return {
    group: g, lamps,
    /** Kekuatan lampu gantung 0..1. */
    setLamps(k: number) { uBulb.value = k; lamps.forEach((p, i) => U.uLampu.value[i].set(p.x, p.y, p.z, 0.055 * k)); },
  };
}

/** Lipatan kain yang jatuh alami: jaraknya tidak rata, ada yang lebar ada yang mati di tengah jalan. x dalam meter, v = 0 di atas. Hasil: maju-mundur, geser, dan rapat. */
const LIPATAN = /* glsl */ `
vec3 lipatan(float x,float v){ float u=x+.030*sin(x*9.+.6)+.016*sin(x*23.+2.); float ph=u*44.+v*(.9*sin(v*1.4+x*3.7)+.35*sin(v*4.3+x*11.)),p2=u*113.+1.3+v*1.6*sin(x*5.+v*2.),b=v*v*(3.-2.*v);
  float a=mix(.017,.046,b)*(.42+.58*(.5+.5*sin(x*15.+v*1.9+.8))),a2=mix(.007,.0045,b)*(.5+.5*sin(x*31.+v*2.6)),s=sin(ph); return vec3(s*a*(1.12-.22*s*s)+sin(p2)*a2,cos(ph)*a*.42+cos(p2)*a2*.4,.5+.5*s); }`;

/** Kaca pintu di bawah atap: kering, hanya berembun di bagian bawah. Di baliknya ruang keluarga sungguhan (foto) yang di luar fokus. */
const PINTU = /* glsl */ `${HASH}${DUNIA}${LIPATAN}
uniform sampler2D tRuang; varying vec3 vW;
/* Potongan ruang yang ada lampu berdirinya. Fotonya terang merata dan sangat kuning; di sini dibuat temaram, hanya lampunya yang menyala hangat. */
vec3 ruang(vec3 V,float lod){ float az=atan(V.x,-V.z); vec2 q=vec2(.745+(az+.44)*1.18+(vW.z+1.55)*.05,.462+asin(clamp(V.y,-1.,1.))*.78); vec3 c=min(buka(textureLod(tRuang,clamp(q,.004,.996),lod).rgb),vec3(9.)); float l=dot(c,vec3(.35,.55,.10)); c=c/max(l,.02); c=mix(vec3(1.),c*vec3(1.,.93,1.25),.6)*(.02+.13*pow(l,1.35)+.9*smoothstep(3.,8.,l)); return c*(uHangat.r*vec3(.245,.146,.070)+uLgtA*.05); }
void main(){
  vec3 V=normalize(vW-cameraPosition); float zc=${((D.z0 + D.z1) / 2).toFixed(4)},hw=${((D.z1 - D.z0) / 2).toFixed(4)};
  float bn=fbm(vW.zy*vec2(5.,3.)),embun=smoothstep(.80,.05,vW.y+bn*.55)*.8; vec3 c=ruang(V,embun*3.);
  /* tirai dalam, disibak ke tepi kiri dan kanan */
  vec2 h=vW.zy+V.zy*(.10/max(-V.x,.12)); float s=abs(h.x-zc)/hw,v=1.-(h.y-.05)/2.25,bk=.70+.09*sin(v*3.+.4)-.10*v*v,tp=smoothstep(bk-.015,bk+.02,s+.03*sin(v*9.));
  float e=.004; vec3 L0=lipatan(h.x*1.5,v),L1=lipatan((h.x+e)*1.5,v); float mir=(L1.x-L0.x)/e; vec3 kain=(ruang(vec3(-.42,.02,-.9),6.)*.85+uHangat*.10)*(.62-.30*clamp(mir*.55,-1.,1.)+.25*L0.z)*vec3(1.,.96,.88)*(.75+.35*smoothstep(1.,.2,v));
  c=mix(c,kain+c*.10,tp*.95);
  c=mix(c,uHangat*.16+uLgtA*.03+c*.55,embun*.5);
  vec3 R=reflect(V,vec3(1.,0.,0.)); float F=.04+.96*pow(clamp(1.+V.x,0.,1.),5.); c=c*(1.-F)+dunia(vW+vec3(.01,0.,0.),normalize(R+vec3(0.,bn-.5,0.)*.02),.8)*F*1.15;
  gl_FragColor=vec4(c,1.);
}`;
