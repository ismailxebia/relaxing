import * as THREE from 'three';
import { canvasTex, roundRect } from '../world/geo';

/** Yang tampil di layar laptop atau tablet saat belum ada video. `gambar` mengembalikan warna dan alpha; alpha 0 = lubang tempat video terlihat. Diletakkan setelah HASH dan uTime. */
export const GAMBAR = /* glsl */ `
uniform float uPower,uVideo,uStatic,uWatch; uniform sampler2D uOsd; varying vec2 vUv; varying vec3 vW,vN;
/* layar idle: bukit berkabut saat matahari terbenam */
vec3 hiasan(vec2 u){
  float y=u.y; vec3 c=mix(vec3(1.,.46,.17),vec3(.55,.30,.27),smoothstep(.40,.60,y)); c=mix(c,vec3(.10,.19,.24),smoothstep(.55,.92,y));
  float d=length((u-vec2(.63,.47))*vec2(1.78,1.)); c+=vec3(1.,.50,.18)*(smoothstep(.062,.057,d)*.9+exp(-d*7.)*.40);
  for(int i=0;i<5;i++){ float k=float(i),h=.46-.085*k+.085*(fbm(vec2(u.x*(2.2+k*.7)+k*7.3,k))-.5)*(1.2+k*.25)*2.; float m=smoothstep(.003,-.003,y-h);
    vec3 b=mix(vec3(.62,.30,.20),vec3(.018,.045,.052),(k+1.)/5.); b=mix(b,vec3(.80,.42,.24),smoothstep(.0,.16,h-y)*.30*(1.-k/5.)); c=mix(c,b,m); }
  c+=vec3(1.,.5,.2)*.05*fbm(vec2(u.x*3.-uTime*.02,u.y*7.))*smoothstep(.55,.2,y); return c*c*1.15;
}
vec4 gambar(vec2 uv){
  vec3 img=vec3(0.); if(uVideo<.999){ img=hiasan(uv); vec4 o=texture2D(uOsd,uv); img=mix(img,vec3(1.08,.95,.80)*1.1,o.a); }
  /* memuat: titik-titik yang bernapas */
  vec2 q=(uv-.5)*vec2(1.7778,1.); float dt=0.; for(int i=0;i<3;i++){ float k=float(i); dt+=smoothstep(.0125,.0095,length(q-vec2((k-1.)*.045,0.)))*(.25+.75*pow(.5+.5*sin(uTime*4.-k*.9),2.)); }
  img=mix(img,vec3(.010,.013,.016)+vec3(1.,.66,.34)*dt,uStatic); float on=smoothstep(.1,.9,uPower); return vec4(img*on*(1.-uVideo),mix(1.,1.-on,uVideo));
}`;

/** Kaca layar datar 16:9 dengan sudut membulat, titik tempat iframe menempel, dan tulisan jam. */
export function createLayar(w: number, h: number, touch: boolean, frag: string, extra: Record<string, THREE.IUniform>) {
  const uniforms = { uPower: { value: 0 }, uVideo: { value: 0 }, uStatic: { value: 0 }, uWatch: { value: 0 }, uScan: { value: 400 }, uOsd: { value: canvasTex(4, 4, (c) => c.clearRect(0, 0, 4, 4)) as THREE.Texture } };
  const s = new THREE.Shape(); roundRect(s, -w / 2 - 0.0006, -h / 2 - 0.0006, w + 0.0012, h + 0.0012, 0.0036); const g = new THREE.ShapeGeometry(s, 8), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, g.attributes.position.getX(i) / w + 0.5, g.attributes.position.getY(i) / h + 0.5);
  const glass = new THREE.Mesh(g, new THREE.ShaderMaterial({
    blending: THREE.NoBlending, uniforms: { ...extra, ...uniforms }, fragmentShader: frag,
    vertexShader: 'varying vec2 vUv; varying vec3 vW,vN; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w; }',
  }));
  const anchor = new THREE.Object3D(); let jam = '';
  /** Jam dan ajakan di layar idle; digambar ulang tiap menit. */
  const osd = (at: number) => {
    const d = new Date(), t = `${String(Math.floor(at)).padStart(2, '0')}.${String(Math.floor((at % 1) * 60)).padStart(2, '0')}`; if (t === jam) return; jam = t;
    uniforms.uOsd.value.dispose(); uniforms.uOsd.value = canvasTex(1280, 720, (c) => {
      c.clearRect(0, 0, 1280, 720); c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = 'rgba(255,240,222,.96)'; c.font = '500 176px "Instrument Sans Variable", Helvetica, sans-serif'; c.fillText(t, 640, 262);
      c.font = '500 40px "Instrument Sans Variable", Helvetica, sans-serif'; c.fillStyle = 'rgba(255,232,206,.9)'; c.fillText(d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' }), 640, 334);
      c.fillStyle = 'rgba(255,240,222,.92)'; c.font = '500 42px "Instrument Sans Variable", Helvetica, sans-serif'; c.fillText(touch ? 'Sentuh untuk nonton' : 'Klik untuk nonton', 640, 640);
    });
  };
  return { glass, anchor, uniforms, osd };
}
