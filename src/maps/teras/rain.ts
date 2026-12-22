import * as THREE from 'three';
import { rng } from '../../core/globals';
import { DUNIA, HASH, LAMPS, T, TERANG, U } from './light';
import { CAMPUR, TAMBAH } from './material';
import { PANTUL } from './terrace';

const quad = (n: number, sets: Record<string, Float32Array>) => {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const k in sets) g.setAttribute(k, new THREE.InstancedBufferAttribute(sets[k], sets[k].length / n)); g.instanceCount = n; return g;
};

/** Hujan: garis jatuh di udara, tetes yang menggantung lalu lepas dari cucuran atap, dan percikan di tempat ia mendarat. */
export function createRain() {
  const group = new THREE.Group(), r = rng(5), parts: { g: THREE.InstancedBufferGeometry; n: number }[] = [];
  const add = (g: THREE.InstancedBufferGeometry, m: THREE.Material, order: number, refl = false) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; if (refl) o.layers.enable(PANTUL); group.add(o); parts.push({ g, n: g.instanceCount }); return o; };

  /* ---------- garis hujan ---------- */
  const jatuh = new THREE.ShaderMaterial({
    ...TAMBAH, uniforms: { ...U },
    vertexShader: /* glsl */ `${HASH}${DUNIA} attribute vec4 aA,aB; uniform vec4 uLampu[${LAMPS}]; uniform vec3 uLampuWarna; uniform float uMalam; uniform vec2 uRes; varying vec2 vQ; varying vec3 vC;
      void main(){ vQ=position.xy; float v=aB.x,H=6.4,isi=step(aB.z,uHujan*1.05);
        float f=uTime*v/H+aA.w,k=floor(f),y=4.3-fract(f)*H; vec2 j=(hash22(vec2(aA.w*97.,k))-.5)*1.3;
        vec3 w=vec3(aA.x+j.x,y,aA.z+j.y); w.x=max(w.x,mix(-99.,${(T.eave + 0.03).toFixed(3)},step(${(T.eaveFar - 0.03).toFixed(3)},w.z)));
        float mir=.05+uGust*.16; vec3 dir=normalize(vec3(-mir,-1.,mir*.35)); w.x+=(4.3-y)*-mir+mir*2.; if(w.z>${T.eaveFar.toFixed(3)}) w.x=max(w.x,${(T.eave + 0.02).toFixed(3)});
        vec4 c=viewMatrix*vec4(w,1.); vec3 d=mat3(viewMatrix)*dir; vec2 s=normalize(d.xy+1e-5); vec2 n=vec2(-s.y,s.x);
        float px=-c.z*2./(projectionMatrix[1][1]*uRes.y),lb=.0015*aB.y,wd=max(lb,px*.62),al=min(1.,lb/(px*.62));
        c.xy+=n*position.x*wd; c.xyz+=d*position.y*(v*.022+.03)*aB.y; gl_Position=projectionMatrix*c; if(-c.z<.35) isi=0.;
        /* tetes membiaskan langit di belakangnya, dan menyala keemasan di dekat jendela */
        vec3 L=langit(normalize(w-cameraPosition)+vec3(0.,.5,0.),4.)*mix(1.2,4.2,uMalam)+uLgtA*mix(.03,.085,uMalam);
        vec3 q=w-vec3(${T.wall.toFixed(2)},1.3,-1.5); L+=uHangat*.42/(1.+dot(q,q)*.8); L*=1.+uKilat*2.5;
        for(int i=0;i<${LAMPS};i++){ vec3 e=uLampu[i].xyz-w; L+=uLampuWarna*uLampu[i].w*1.6/(dot(e,e)+.03); }
        vC=L*11.*isi*al*(.55+.8*aB.w)*(1.-smoothstep(9.,17.,-c.z)*.5)*smoothstep(.35,.9,-c.z); }`,
    fragmentShader: 'varying vec2 vQ; varying vec3 vC; void main(){ float a=1.-vQ.x*vQ.x; float b=smoothstep(-1.,-.2,vQ.y)*smoothstep(1.,.55,vQ.y); gl_FragColor=vec4(vC*a*b*(.6+.8*smoothstep(0.,.8,-vQ.y)),1.); }',
  });
  const N1 = 5200, a = new Float32Array(N1 * 4), b = new Float32Array(N1 * 4);
  for (let i = 0; i < N1; i++) {
    const kiri = r() < 0.42, z = kiri ? -4.2 - r() ** 1.3 * 12 : 0.6 - r() ** 1.15 * 13, x = kiri ? -5 + r() * 10 : 1.12 + r() ** 1.5 * (2.2 - z * 0.9);
    a.set([x, 0, z, r()], i * 4); b.set([5.2 + r() * 2.4, 0.7 + r() * r() * 1.3, r(), r()], i * 4);
  }
  add(quad(N1, { aA: a, aB: b }), jatuh, 4, true);

  /* ---------- tetes di cucuran atap ---------- */
  const butir = new THREE.ShaderMaterial({
    ...CAMPUR, uniforms: { ...U },
    vertexShader: /* glsl */ `${HASH} attribute vec4 aA; uniform float uTime,uHujan,uGust; varying vec2 vQ; varying vec3 vW; varying vec4 vP;
      void main(){ vQ=position.xy; float Tm=aA.w/(.35+.9*uHujan),f=uTime/Tm+aA.w*37.7,k=floor(f),t=(f-k)*Tm,h=hash12(vec2(k,aA.w*91.)); float tg=Tm-.80; 
        float g=clamp(t/tg,0.,1.),R=mix(.0020,.0058,pow(g,.7))*(.8+.4*h),yy,st=1.; vec3 w=aA.xyz; w.xz+=(hash22(vec2(k,aA.w*13.))-.5)*vec2(.012,.05);
        if(t<tg){ float p=smoothstep(.80,1.,g); st=1.+.35*g+1.1*p*p; w.y-=R*st*.75+.006*p*p; w.x+=sin(uTime*9.+aA.w*50.)*.0006*p; }
        else { float q=t-tg,v=9.8*q; w.y-=.012+4.9*q*q; R*=.86; st=1.+v*.85; w.x-=uGust*.10*q*q; w.x+=.004*sin(q*30.)*exp(-q*9.); }
        vP=vec4(R,st,step(.05,uHujan),0.); vW=w; vec4 c=viewMatrix*vec4(w,1.); float s=1.25; c.xy+=vec2(vQ.x*R*s,vQ.y*R*st*s); gl_Position=projectionMatrix*c; }`,
    fragmentShader: /* glsl */ `${HASH}${DUNIA} varying vec2 vQ; varying vec3 vW; varying vec4 vP;
      void main(){ vec2 p=vQ*1.25; float up=vP.y<2.6?smoothstep(-.3,1.,p.y)*.42:0.; p.x/=max(1.-up,.2); float r=length(p); float a=smoothstep(1.,.86,r); if(a<.01||vP.z<.5) discard; float z=sqrt(max(1.-r*r,0.));
        vec3 V=normalize(vW-cameraPosition),X=normalize(cross(V,vec3(0.,1.,0.))),Y=cross(X,V),N=normalize(X*p.x+Y*p.y-V*z);
        /* bola air membalik pemandangan */
        vec3 d=normalize(V-(X*p.x+Y*p.y)*1.35*r); vec3 c=dunia(vW,d,1.5)*1.15; float F=.02+.98*pow(1.-z,4.); c=mix(c,dunia(vW,reflect(V,N),1.),F*.8); c*=mix(1.,.45,smoothstep(.70,1.,r)*(1.-F));
        c+=uHangat*.55*smoothstep(.32,.05,length(p-vec2(-.42,.18)))+uHangat*.16*smoothstep(.5,.1,length(p-vec2(.45,-.35))); c+=uLgtA*.35*smoothstep(.25,.0,length(p-vec2(.25,.5)));
        float al=a*mix(.92,.55,smoothstep(2.,7.,vP.y)); gl_FragColor=vec4(c*al,al); }`,
  });
  const N2 = 300, c = new Float32Array(N2 * 4);
  for (let i = 0; i < N2; i++) { const far = i < 90, k = r(); c.set(far ? [-0.9 + k * 1.95, T.ceil - 0.158, T.eaveFar + 0.012, 1.2 + r() * 3.6] : [T.eave - 0.012, T.ceil - 0.158, T.eaveFar + 0.1 + k * 4.6, 1.2 + r() * 3.8], i * 4); }
  add(quad(N2, { aA: c }), butir, 9);

  /* ---------- percikan ---------- */
  const percik = new THREE.ShaderMaterial({
    ...TAMBAH, uniforms: { ...U },
    vertexShader: /* glsl */ `${HASH} attribute vec4 aA,aB; uniform float uTime,uHujan; uniform vec2 uRes; varying vec2 vQ; varying vec3 vW; varying float vA;
      void main(){ vQ=position.xy; float Tm=.34+.3*aB.x,f=uTime/Tm+aB.y*11.,k=floor(f),t=(f-k)*Tm; vec2 h=hash22(vec2(k*1.31+aB.y*57.,aB.z*31.)),g=hash22(vec2(k*.77+aB.z*17.,aB.y*83.));
        float isi=step(hash12(vec2(k,aB.z*71.)),uHujan*.9); vec3 w=aA.xyz; vec2 rg=aA.w<.5?vec2(.024,.07):aA.w<1.5?vec2(.09,.34):vec2(.3,.3); w.xz+=(h-.5)*2.*rg; if(aA.w>2.5) w.xz=aA.xz+(h-.5)*vec2(1.6,.05);
        float th=aB.w*6.2831+h.x*6.; float s=.18+.42*g.x,vy=.55+.85*g.y; w+=vec3(cos(th)*s*t,vy*t-4.9*t*t,sin(th)*s*t); if(w.y<aA.y-.01) isi=0.;
        vW=w; vec4 c=viewMatrix*vec4(w,1.); float px=-c.z*2./(projectionMatrix[1][1]*uRes.y),R=.0011+.0012*g.x,rr=max(R,px*.8); vec3 v=mat3(viewMatrix)*vec3(cos(th)*s,vy-9.8*t,sin(th)*s); vec2 d=normalize(v.xy+1e-4),n=vec2(-d.y,d.x);
        c.xy+=n*vQ.x*rr+d*vQ.y*(rr+length(v.xy)*.007); vA=isi*min(1.,R/(px*.8))*(1.-smoothstep(.6,1.,t/Tm)); gl_Position=projectionMatrix*c; }`,
    fragmentShader: /* glsl */ `${HASH}${DUNIA}${TERANG} varying vec2 vQ; varying vec3 vW; varying float vA; void main(){ if(vA<.01) discard; float a=smoothstep(1.,.2,length(vQ)); vec3 q=vW-vec3(${T.wall.toFixed(2)},1.2,-1.5); vec3 L=langit(vec3(.4,.5,-.7),4.)*1.6+uLgtA*.06+uHangat*.42/(1.+dot(q,q)*.8); for(int i=0;i<${LAMPS};i++){ vec3 e=uLampu[i].xyz-vW; L+=uLampuWarna*uLampu[i].w*2./(dot(e,e)+.03); } gl_FragColor=vec4(L*a*vA*1.6,1.); }`,
  });
  const N3 = 900, d = new Float32Array(N3 * 4), e = new Float32Array(N3 * 4);
  for (let i = 0; i < N3; i++) {
    const k = i % 10, z = 0.3 + r() * (T.far - 0.3);
    if (k < 5) d.set([T.rail, T.railTop + 0.002, z, 0], i * 4); // pagar samping
    else if (k < 7) d.set([T.rail - 0.13, 1.03, [-0.08, -0.98, -1.88, -2.78][i % 4], 1], i * 4); // bak bunga
    else if (k < 8) d.set([0.0, T.railTop + 0.002, T.far, 3], i * 4); // pagar ujung
    else d.set([r() < 0.6 ? 0.62 : -0.5 + r() * 1.1, 0.004, r() < 0.6 ? z : -3.4, 2], i * 4); // lantai
    e.set([r(), r(), r(), r()], i * 4);
  }
  add(quad(N3, { aA: d, aB: e }), percik, 10);

  return { group, setDensity(k: number) { for (const p of parts) p.g.instanceCount = Math.round(p.n * k); } };
}
