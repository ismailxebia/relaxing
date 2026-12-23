import * as THREE from 'three';
import { rng } from '../../core/globals';
import type { Fsq } from '../../render/fsq';
import { TAMBAH } from '../umum';
import { CAHAYA, HASH, T, U } from './cahaya';

/**
 * Berkas cahaya. Untuk tiap arah pandang, udara dijumlahkan sedikit demi sedikit: di dalam tenda (debu halus) lalu di luar pintu (kabut danau).
 * Titik yang tertutup kain atau dahan tidak ikut bersinar, jadi berkasnya selalu mengikuti pohon dan bukaan pintu yang sebenarnya.
 * Dihitung di gambar kecil: R matahari di dalam, G matahari di luar, B api di dalam.
 */
export function sinarMat(fsq: Fsq) {
  const ray = fsq.material(`${HASH}${CAHAYA} varying vec2 vUv; uniform mat4 uInv; uniform vec3 uMata; uniform sampler2D uTinggi;
    /* selimut dan peti menghentikan pandangan, supaya udara di baliknya tidak ikut terhitung */
    float tinggi(vec3 p){ return textureLod(uTinggi,vec2((p.x+TW)/(2.*TW),(p.z-ZF)/2.8),0.).r*.6375; }
    void main(){
      vec4 h=uInv*vec4(vUv*2.-1.,1.,1.); vec3 O=uMata,d=normalize(h.xyz/h.w-O),k=uSuryaArah; float j=fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))),mu=dot(d,k);
      float a=(TW*TH-(-O.x*TH+O.y*TW))/max(-d.x*TH+d.y*TW,1e-4),b=(TW*TH-(O.x*TH+O.y*TW))/max(d.x*TH+d.y*TW,1e-4),c=d.z<0.?(ZF-O.z)/d.z:99.,l=d.y<0.?-O.y/d.y:99.,t=min(min(a,b),min(c,l)); t=min(t,3.2);
      float fase=.26+.50*pow(max(mu*.5+.5,0.),5.)+.7*pow(max(mu,0.),16.),S=0.,A=0.,G=0.,st=t/14.; bool sk=uSurya.r+uSurya.b>.01;
      for(int i=0;i<14;i++){ vec3 p=O+d*st*(float(i)+j); if(p.y<tinggi(p)){ t=0.; break; } float deb=.75+.5*texture2D(uAcak,p.xy*.55+p.z*.4+vec2(uTime*.010,uTime*.006)).r; if(sk) S+=suryaMasuk(p,2.8)*deb; if(uApi.w>.0){ vec3 v=uApi.xyz-p; float q=(ZF-p.z)/v.z; A+=celah(p.xy+v.xy*q,.05+.10*(p.z-ZF))/dot(v,v); } }
      S*=st; S=S*S/(S+.20); S=S/(1.+.55*S)*fase; A*=st; /* bagian tipis ditekan supaya berkasnya terpisah jelas */
      if(t>0.&&c<=min(min(a,b),l)+.001&&sk){ vec3 P=O+d*c; if(celah(P.xy,.12)>.01){ float e=d.y<-.001?(O.y+.42)/-d.y:99.; e=min(e,17.)-c; if(e>0.){ st=e/12.; for(int i=0;i<12;i++){ vec3 p=P+d*st*(float(i)+j); float y=p.y+.42; G+=bayang(p,2.6)*exp(-y*.22)*(.45+1.1*texture2D(uAcak,p.xy*vec2(.05,.09)+p.z*.031+vec2(uTime*.004,0.)).g); } G*=st*(.05+.95*pow(max(mu,0.),9.)); } } }
      gl_FragColor=vec4(S,G,A,1.); }`, { ...U, uInv: { value: new THREE.Matrix4() }, uMata: { value: new THREE.Vector3() } });
  const lembut = fsq.material('varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx; void main(){ vec4 s=vec4(0.); for(int y=-1;y<=2;y++) for(int x=-1;x<=2;x++) s+=texture2D(tMap,vUv+(vec2(x,y)-.5)*uPx); gl_FragColor=s*.0625; }', { tMap: { value: null }, uPx: { value: new THREE.Vector2() } });
  return { ray, lembut };
}

/** Dua lembar yang menempelkan berkas cahaya: yang luar di belakang kain, yang dalam di depan segalanya. Ditambah debu yang berkilau saat melintas di sinar. */
export function createSinar(reduced: boolean) {
  const g = new THREE.Group(), r = rng(3);
  const uK = { uDebu: { value: 0.3 }, uUap: { value: 0.05 } };
  const luar = new THREE.Mesh(new THREE.PlaneGeometry(5, 5), new THREE.ShaderMaterial({ ...TAMBAH, uniforms: { ...U, ...uK }, vertexShader: 'void main(){ gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }', fragmentShader: 'uniform sampler2D uSinar; uniform vec2 uRes; uniform vec3 uSurya; uniform float uUap; void main(){ gl_FragColor=vec4(uSurya*texture2D(uSinar,gl_FragCoord.xy/uRes).g*uUap,1.); }' }));
  luar.position.set(0, 1, T.zf - 0.12); luar.renderOrder = 8; luar.frustumCulled = false; g.add(luar);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const dalam = new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...TAMBAH, depthTest: false, uniforms: { ...U, ...uK }, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'uniform sampler2D uSinar; uniform vec2 uRes; uniform vec3 uSurya,uApiWarna; uniform vec4 uApi; uniform float uDebu; void main(){ vec3 s=texture2D(uSinar,gl_FragCoord.xy/uRes).rgb; gl_FragColor=vec4(uSurya*s.r*uDebu+uApiWarna*uApi.w*s.b*.045,1.); }' }));
  dalam.renderOrder = 30; dalam.frustumCulled = false; g.add(dalam);
  const N = 240, p = new Float32Array(N * 3), q = new Float32Array(N * 3); for (let i = 0; i < N; i++) { p[i * 3] = r(); p[i * 3 + 1] = r(); p[i * 3 + 2] = r(); q[i * 3] = r(); q[i * 3 + 1] = r(); q[i * 3 + 2] = r(); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(p, 3)); pg.setAttribute('aQ', new THREE.BufferAttribute(q, 3));
  const debu = new THREE.Points(pg, new THREE.ShaderMaterial({ ...TAMBAH, uniforms: { ...U, ...uK, uDiam: { value: reduced ? 0 : 1 } },
    vertexShader: `${HASH}${CAHAYA} attribute vec3 aQ; uniform vec2 uRes; uniform float uDiam,uDebu; varying vec3 vC; void main(){ float t=uTime*uDiam; vec3 u=fract(position+vec3(.0065*(aQ.x-.5),-.0035*aQ.y-.001,.006*(aQ.z-.5))*t); vec3 w=vec3((u.x*2.-1.)*TW,u.y*1.7,ZF+.05+u.z*1.75); w+=vec3(sin(t*.23+aQ.x*40.),sin(t*.19+aQ.y*40.),cos(t*.21+aQ.z*40.))*.035; float tepi=smoothstep(0.,.08,u.x)*smoothstep(1.,.92,u.x)*smoothstep(0.,.06,u.y)*smoothstep(1.,.94,u.y)*step(abs(w.x)*TH+w.y*TW,TW*TH*.97);
      vec4 v=viewMatrix*vec4(w,1.); float d=-v.z,mu=max(dot(normalize(w-cameraPosition),uSuryaArah),0.); vC=(uSurya*suryaMasuk(w,2.4)*(.10+1.2*pow(mu,6.))*uDebu*7.+api(w)*.5)*tepi*(.35+.65*pow(.5+.5*sin(t*(.6+aQ.y)+aQ.z*50.),2.))*smoothstep(.25,.6,d); gl_Position=projectionMatrix*v; gl_PointSize=clamp(uRes.y*.0021*(.6+aQ.x*.9)/max(d,.3),1.2,7.); }`,
    fragmentShader: 'varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(vC*smoothstep(.5,.05,d),1.); }' })); debu.frustumCulled = false; debu.renderOrder = 31; g.add(debu);
  return { group: g, ...uK, tampil(v: boolean) { luar.visible = dalam.visible = debu.visible = v; } };
}
