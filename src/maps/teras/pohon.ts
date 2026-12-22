import * as THREE from 'three';
import { DUNIA, HASH, TERANG, U } from './light';
import { CAMPUR } from './material';
import { PANTUL } from './terrace';

/** [petak gambar 0-3, x, z, tinggi, dibalik] dari yang terjauh. Pangkalnya di halaman, beberapa meter di bawah teras. */
const POHON: [number, number, number, number, boolean][] = [
  [3, -8, -19, 10.5, false], [3, 2.6, -21, 9.2, true], [3, 12, -17, 11.5, false], [2, 7.4, -18, 8.6, false], [3, 21, -7, 12, true], [3, 20, 3, 12, false],
  [0, -3.4, -12, 7.6, false], [2, 5.2, -11.5, 6.4, true], [1, 11, -8.5, 7.8, false], [2, 13.5, -2, 7.2, false],
  [2, 7.0, -5.2, 5.6, false], [0, 2.0, -7.8, 5.9, true], [1, 3.9, -3.5, 7.0, true], [2, 6.6, -0.2, 5.6, true],
];
/** Pohon sungguhan yang dipotret dari model 3D (warna, arah permukaan, tembus pandang), jadi murah digambar tapi tetap disinari dengan benar. */
export function createTrees(warna: THREE.Texture, bentuk: THREE.Texture) {
  const g = new THREE.Group();
  POHON.forEach(([k, x, z, h, balik], i) => {
    const geo = new THREE.PlaneGeometry(h, h, 1, 1), u = geo.attributes.uv, d = Math.hypot(x, z - 0.44); for (let j = 0; j < 4; j++) { const a = balik ? 1 - u.getX(j) : u.getX(j); u.setXY(j, (a * 0.996 + 0.002 + (k % 2)) / 2, (u.getY(j) * 0.996 + 0.002 + (k < 2 ? 1 : 0)) / 2); }
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      ...CAMPUR, uniforms: { ...U, tW: { value: warna }, tB: { value: bentuk }, uP: { value: new THREE.Vector4(d, i * 1.7, balik ? -1 : 1, h) } },
      vertexShader: `${HASH}${DUNIA}${TERANG} uniform vec4 uP; varying vec2 vT; varying vec3 vW,vA,vS,vR,vX,vZ; void main(){ vT=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vX=normalize(mat3(modelMatrix)*vec3(1.,0.,0.)); vZ=normalize(mat3(modelMatrix)*vec3(0.,0.,1.));
          vec3 o=modelMatrix[3].xyz; vA=langit(vec3(0.,1.,0.),5.); vS=langit(normalize(vZ+vec3(0.,.15,0.)),5.); vec3 r=vec3(-.4,1.2,-1.6)-w.xyz; vR=uHangat*1.5/(dot(r,r)+1.5); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `${HASH}${DUNIA} uniform sampler2D tW,tB; uniform vec4 uP; uniform vec3 uSurya,uSuryaArah,uKabut; varying vec2 vT; varying vec3 vW,vA,vS,vR,vX,vZ;
        void main(){ float t=uTime,tinggi=smoothstep(-2.,3.5,vW.y); vec2 uv=vT; /* dahan mengayun pelan, daunnya bergetar oleh tetes hujan */
          uv.x+=uP.z*tinggi*(.0030+.010*uGust)*(sin(t*.7+uP.y+vW.y*.9)*.6+sin(t*1.33+uP.y*2.+vW.y*2.1+vW.x)*.4); uv+=tinggi*(vec2(vnoise(vW.xy*3.1+t*.9),vnoise(vW.xy*3.1-t*1.1+7.))-.5)*(.0016+.0045*uGust+.0010*uHujan);
          vec3 b=texture2D(tB,uv).rgb; float a=smoothstep(.22,.62,b.b); if(a<.01) discard; vec2 n=(b.rg*2.-1.)*vec2(uP.z,1.);
          /* rimbun = kepadatan daun di sekitarnya: tepi tajuk tipis dan terang, bagian dalam gelap. Kemiringannya memberi tajuk bentuk yang membulat. */
          float r0=textureLod(tB,uv,5.).b,rx=textureLod(tB,uv+vec2(.014,0.),5.).b-textureLod(tB,uv-vec2(.014,0.),5.).b,ry=textureLod(tB,uv+vec2(0.,.014),5.).b-textureLod(tB,uv-vec2(0.,.014),5.).b;
          n=mix(n,clamp(-vec2(rx*uP.z,ry)*1.9,-1.,1.),.62); float dalam=smoothstep(.25,.95,r0),gelap=mix(1.25,.30,dalam)*(.70+.60*vnoise(vT*vec2(26.,26.)+uP.y)); vec3 N=normalize(vX*n.x+vec3(0.,1.,0.)*n.y+vZ*sqrt(max(1.-dot(n,n),.05)));
          vec3 alb=pow(texture2D(tW,uv).rgb,vec3(2.2))*vec3(.92,1.,.88)*1.5; float hijau=smoothstep(.0,.05,alb.g-alb.r*.98);
          vec3 E=mix(vS,vA,clamp(N.y*.6+.4,0.,1.))*(.45+.55*tinggi)*gelap*1.5; float s=dot(N,uSuryaArah); E+=uSurya*(max(s,0.)*.55+hijau*(1.15-dalam)*(.25+.55*pow(max(dot(normalize(vW-cameraPosition),uSuryaArah),0.),3.)))*(.35+.65*tinggi)*mix(1.,.45,dalam);
          E+=vR*max(dot(N,normalize(vec3(-.4,1.2,-1.6)-vW))*.7+.3,0.); E+=uKilat*vec3(.5,.66,.85)*(.35+.65*max(N.y,0.));
          vec3 c=alb*E+vA*.035*pow(1.-max(N.z,0.),3.); float kb=(1.-exp(-max(uP.x-3.,0.)*(.022+.030*uHujan)))*(1.-.40*tinggi); c=mix(c,uKabut*1.1,kb); gl_FragColor=vec4(c*a,a); }`,
    }));
    m.position.set(x, -3.1 + h / 2 - h * 0.02, z); m.lookAt(0, m.position.y, 0.44); m.renderOrder = 0.1 + i * 0.05; m.layers.enable(PANTUL); g.add(m);
  });
  return g;
}
