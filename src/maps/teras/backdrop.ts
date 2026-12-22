import * as THREE from 'three';
import { rng } from '../../core/globals';
import { DUNIA, HASH, U } from './light';
import { TAMBAH, TUTUP } from './material';
import { PANTUL } from './terrace';

/** Tajuk pohon di kejauhan: deretan kubah daun dengan lebar dan tinggi berbeda. f = jumlah pohon per radian. */
const TAJUK = /* glsl */ `float tajuk(float az,float f,float s){ float x=az*f+s,i=floor(x),m=0.; for(int k=-1;k<=1;k++){ float c=i+float(k),h=hash11(c+s*3.1),w=.62+.45*hash11(c*1.7+s); float d=(x-c-.25-.5*h)/w; m=max(m,(.45+.55*hash11(c*2.3+s))*sqrt(max(1.-d*d,0.))); } return m; }`;

/** Hutan di seberang: foto 360° yang sudah buram, digelapkan jadi senja, dengan kabut dan tirai hujan yang bergerak. */
export function createBackdrop() {
  const group = new THREE.Group(), layar = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const ARAH = 'varying vec3 vD; void main(){ vec2 p=position.xy; vD=(inverse(viewMatrix)*vec4(p.x/projectionMatrix[0][0],p.y/projectionMatrix[1][1],-1.,0.)).xyz; gl_Position=vec4(p,.9999,1.); }';
  const hutan = new THREE.ShaderMaterial({
    ...TUTUP, depthWrite: false, uniforms: { ...U }, vertexShader: ARAH,
    fragmentShader: /* glsl */ `${HASH}${DUNIA} ${TAJUK} uniform sampler2D uHutan; uniform vec3 uKabut,uSurya,uSuryaArah; uniform float uKabutK; varying vec3 vD;
      void main(){ vec3 d=normalize(vD); float el=asin(clamp(d.y,-1.,1.)),az=atan(d.x,-d.z);
        /* Foto hanya dipakai untuk rimbunnya hutan. Celah langitnya melebar jadi bercak bila ditarik ke atas, jadi bagian itu tidak dipakai. */
        vec2 uv=vec2(az*.15915494+.372,.485+.31830989*(el>0.?.30*(1.-exp(-el*2.6)):el)); uv.x+=(sin(uTime*.7+uv.y*31.)*.0011+sin(uTime*1.3+uv.x*90.)*.0006)*(.3+1.6*uGust)*smoothstep(.48,.56,uv.y);
        vec3 r=buka(texture2D(uHutan,uv).rgb); r=pow(r,vec3(1.75)); r/=1.+.30*r; vec2 rp=mat2(.80,.60,-.60,.80)*vec2(az*4.4+1.7,el*6.2); rp+=.7*(vec2(vnoise(rp*1.9),vnoise(rp*1.9+9.))-.5); float rb=fbm(rp),rd=fbm(vec2(az*15.,el*17.+4.)); vec3 c=warnai(r)*vec3(1.02,.98,1.12)*2.25*(.22+1.35*smoothstep(.25,.78,rb)*(.55+.9*rd));
        /* langit mendung saat senja: awan lembut yang bergeser pelan, paling terang tepat di atas pucuk pohon */
        float aw=fbm(vec2(az*1.7+uTime*.006,el*3.4-uTime*.002)),ab=fbm(vec2(az*4.1-uTime*.009+aw,el*7.+3.)); vec3 lg=mix(uLgtA,uLgtB,smoothstep(.15,1.05,el))*(.72+.42*aw+.22*ab);
        /* garis pucuk pohon, lebih rendah di dekat tirai sehingga langitnya terlihat */
        float gy=uGust*.012*sin(uTime*.9+az*9.),lk=.10*exp(-pow((az-.06)*3.6,2.)); float dn=.022*(vnoise(vec2(az*34.+gy*30.,el*36.))-.5)+.014*(vnoise(vec2(az*83.+gy*50.,el*88.))-.5);
        float pc=max(tajuk(az,3.1,2.)*.17+.16,tajuk(az,6.7,7.)*.13+.13)-lk+dn,jauh=tajuk(az,9.3,21.)*.075+.255-lk*.8+dn*.6;
        float jr=pc-el,lt=smoothstep(.010,-.010,jr); lg=mix(mix(lg,c*.35+uKabut*1.25+uLgtA*.10,.55),lg,smoothstep(.008,-.012,jauh-el));
        c*=mix(.62,1.,smoothstep(0.,.24,jr)); c+=lg*.30*exp(-max(jr,0.)*13.)*smoothstep(.56,.80,vnoise(vec2(az*27.,el*29.)+gy*8.)); c=mix(c,lg,lt);
        /* kabut hujan: makin dekat cakrawala makin pekat */
        float kb=exp(-pow((el+.03)*4.4,2.))*(.55+.45*fbm(vec2(az*2.4+uTime*.012,el*6.))); float sg=max(dot(d,uSuryaArah),0.); c+=uSurya*(pow(sg,60.)*.22+pow(sg,9.)*.075)*(.30+.70*lt); c=mix(c,uKabut+uSurya*pow(sg,6.)*.05,kb*(uKabutK+.30*uHujan)); c*=mix(.16,1.,smoothstep(-.42,.02,el));
        /* kilat: awan menyala dari dalam, cahayanya merembes ke kabut di antara pohon */
        float pusat=exp(-pow((az-.45)*1.1,2.))*.8+.35; c+=uKilat*pusat*(lg*(1.1+1.6*aw)*lt*2.2+vec3(.030,.048,.066)*(.35+kb)*(1.-lt)+c*1.5*(1.-lt));
        gl_FragColor=vec4(c,1.); }`,
  });
  /* Semuanya buram, jadi cukup dihitung sekali di gambar kecil lalu ditempel. */
  const tempel = new THREE.ShaderMaterial({ ...TUTUP, depthWrite: false, uniforms: { ...U }, vertexShader: ARAH, fragmentShader: 'uniform sampler2D uLatar; uniform vec2 uRes; void main(){ gl_FragColor=vec4(texture2D(uLatar,gl_FragCoord.xy/uRes).rgb,1.); }' });
  /* Tirai hujan halus di antara teras dan pohon: garis-garis rapat yang turun bergelombang, digambar sejauh 4,7 meter supaya tertutup pagar. */
  const tirai = new THREE.Mesh(layar, new THREE.ShaderMaterial({
    ...TAMBAH, uniforms: { ...U }, vertexShader: ARAH.replace('gl_Position=vec4(p,.9999,1.);', 'vec4 z=projectionMatrix*vec4(0.,0.,-4.7,1.); gl_Position=vec4(p,z.z/z.w,1.);'),
    fragmentShader: /* glsl */ `${HASH} uniform float uTime,uHujan,uMalam,uGust; uniform vec3 uLgtA; varying vec3 vD;
      float garis(vec2 p,float rapat,float panjang,float laju,float ambang){ p.x+=p.y*(.03+.10*uGust); float kol=floor(p.x*rapat),h=hash11(kol+rapat); float x=fract(p.x*rapat)-.5; float y=p.y*panjang+uTime*laju*(.8+.4*h)+h*50.; float n=vnoise(vec2(kol*7.3,y)); return smoothstep(ambang,1.,n)*smoothstep(.5,.0,abs(x)); }
      void main(){ vec3 d=normalize(vD); float az=atan(d.x,-d.z),el=asin(clamp(d.y,-1.,1.)); vec2 p=vec2(az,el);
        float g=garis(p,330.,9.,17.,.60)*.75+garis(p+3.,210.,6.5,14.,.66)*.95+garis(p+7.,520.,14.,20.,.56)*.45; g*=.35+.75*vnoise(vec2(az*3.2+uTime*.35,uTime*.13));
        gl_FragColor=vec4(uLgtA*g*uHujan*mix(.13,.30,uMalam)*smoothstep(-.75,.05,el),1.); }`,
  }));
  tirai.frustumCulled = false; tirai.renderOrder = 3; group.add(tirai);
  const sky = new THREE.Mesh(layar, tempel), refl = new THREE.Mesh(layar, hutan), pra = new THREE.Scene(), kecil = new THREE.Mesh(layar, hutan);
  sky.frustumCulled = refl.frustumCulled = kecil.frustumCulled = false; sky.renderOrder = refl.renderOrder = 50; refl.layers.set(PANTUL); pra.add(kecil); group.add(sky, refl);

  /* ---------- lampu rumah dan jalan yang jauh, jadi cakram bokeh ---------- */
  const r = rng(12), n = 26, a = new Float32Array(n * 4), b = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = -4 + ((i + r()) / n) * 20, z = -9 - r() * 7; a.set([x, -0.5 + r() * 1.7, z, (0.10 + r() * 0.10) * (-z / 9)], i * 4);
    const w = r(); b.set(w < 0.66 ? [1, 0.55, 0.2, 0.35 + r() * 0.6] : w < 0.88 ? [1, 0.84, 0.6, 0.25 + r() * 0.35] : [0.55, 0.85, 1, 0.2 + r() * 0.25], i * 4);
  }
  const q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); q.setIndex([0, 1, 2, 0, 2, 3]);
  q.setAttribute('aA', new THREE.InstancedBufferAttribute(a, 4)); q.setAttribute('aB', new THREE.InstancedBufferAttribute(b, 4)); q.instanceCount = n;
  const bokeh = new THREE.Mesh(q, new THREE.ShaderMaterial({
    ...TAMBAH, uniforms: { ...U },
    vertexShader: `attribute vec4 aA,aB; uniform float uTime,uGust,uMalam; varying vec2 vQ; varying vec3 vC; ${HASH} void main(){ vQ=position.xy; float s=aA.x*7.+aA.z; float d=.72+.28*vnoise(vec2(uTime*1.3+s,s)); d*=mix(1.,smoothstep(.22,.5,vnoise(vec2(uTime*.4+s*3.,s*1.7))),.55); vC=aB.rgb*aB.w*d*.62*uMalam; vec4 v=viewMatrix*vec4(aA.xyz,1.); v.xy+=position.xy*aA.w; gl_Position=projectionMatrix*v; }`,
    fragmentShader: 'varying vec2 vQ; varying vec3 vC; void main(){ float d=length(vQ); gl_FragColor=vec4(vC*(smoothstep(1.,.70,d)*(.75+.3*smoothstep(.45,.85,d))),1.); }',
  }));
  bokeh.frustumCulled = false; bokeh.renderOrder = 0.42; bokeh.layers.enable(PANTUL); group.add(bokeh);

  return { group, pra };
}
