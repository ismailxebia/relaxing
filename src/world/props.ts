import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { G, rng } from '../core/globals';
import { KEYLIGHT, NOISE } from '../core/glsl';
import { DESK, LAYER } from '../core/layout';
import { lit } from '../core/material';
import { canvasTex, mergeStatic, mesh, rbox } from './geo';

const T = DESK.top;

export async function createProps(manager: THREE.LoadingManager) {
  const group = new THREE.Group();
  const loader = new GLTFLoader(manager);
  const load = async (n: string) => {
    const { scene } = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${n}/${n}.gltf`);
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      const clear = mat.transparent;
      // Tekstur kaca jam berformat JPG tanpa alpha, jadi transparansinya diatur di sini.
      if (clear && mat.name.endsWith('_Glass')) { mat.map = null; mat.color.set(0xffffff); mat.opacity = 0.07; mat.roughness = 0.06; mat.roughnessMap = null; mat.depthWrite = false; }
      // Satu material "transmission" saja membuat three.js menggambar ulang seluruh kamar tiap frame (4 dari 11 ms).
      // Lensa kamera cukup jadi kaca gelap mengilap.
      const phys = mat as THREE.MeshPhysicalMaterial;
      if (phys.transmission > 0) { phys.transmission = 0; phys.thickness = 0; mat.color.set(0x07080b); mat.roughness = 0.06; mat.metalness = 0; phys.clearcoat = 1; phys.clearcoatRoughness = 0.04; }
      lit(mat, { key: 'gltf' });
      m.castShadow = !clear; m.receiveShadow = true;
      if (clear) m.layers.set(LAYER.veil); else m.layers.enable(LAYER.caster);
    });
    return scene;
  };
  const put = (o: THREE.Object3D, x: number, y: number, z: number, ry = 0, s = 1) => {
    o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s); group.add(o); return o;
  };
  const [lamp, box, plant, clock, tea, cam, pads, cards] = await Promise.all(
    ['desk_lamp_arm_01', 'boombox', 'potted_plant_04', 'alarm_clock_01', 'tea_set_01', 'Camera_01', 'office_notepads', 'postcard_set_01'].map(load));

  /* ---------- tumpukan buku ---------- */
  const r = rng(31);
  const books = new THREE.Group();
  const pages = lit(new THREE.MeshStandardMaterial({ color: 0xd8c6a0, roughness: 1 }), { key: 'pages', fragColor: 'diffuseColor.rgb*=.78+.3*hash12(vec2(floor(wPos.y*2600.),1.));' });
  const stack = (x: number, z: number, y0: number, list: [number, number, number, string, string][]) => {
    let y = y0;
    for (const [w, h, d, col, title] of list) {
      const b = new THREE.Group();
      const cover = lit(new THREE.MeshStandardMaterial({ color: col, roughness: 0.75 }), { key: 'cover', fragColor: 'diffuseColor.rgb*=.8+.35*fbm(wPos.xz*22.);' });
      b.add(mesh(rbox(w, 0.0025, d, 0.001), cover, 0, 0.00125, 0), mesh(rbox(w, 0.0025, d, 0.001), cover, 0, h - 0.00125, 0));
      b.add(mesh(rbox(w, h, 0.004, 0.0018), cover, 0, h / 2, d / 2 - 0.002));
      b.add(mesh(rbox(w - 0.008, h - 0.005, d - 0.008, 0.001), pages, 0, h / 2, -0.002));
      const t = canvasTex(512, 64, (c) => { c.fillStyle = '#e9d3a4'; c.font = '600 34px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(title, 256, 34); c.fillRect(20, 8, 472, 3); c.fillRect(20, 54, 472, 3); });
      const lbl = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.8, h * 0.62), lit(new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6 })));
      lbl.position.set(0, h / 2, d / 2 + 0.0006); lbl.layers.set(LAYER.veil); b.add(lbl);
      b.position.set(x + (r() - 0.5) * 0.012, y, z + (r() - 0.5) * 0.012); b.rotation.y = 0.25 + (r() - 0.5) * 0.28;
      books.add(b); y += h + 0.0006;
    }
    return y;
  };
  const topY = stack(0.42, 0.3, T, [
    [0.25, 0.036, 0.18, '#3d2a22', 'ENSIKLOPEDIA SORE'], [0.235, 0.024, 0.165, '#6b2f22', 'Hujan Bulan Juni'],
    [0.22, 0.03, 0.16, '#2f4440', 'ANGIN TIMUR'], [0.2, 0.02, 0.14, '#b08a4c', 'Peta Langit'],
  ]);
  const lowY = stack(0.33, 0.57, T, [[0.2, 0.026, 0.145, '#23303a', 'CATATAN SENJA'], [0.19, 0.017, 0.135, '#7a4a2a', 'Kopi & Kaset']]);
  mergeStatic(books);
  group.add(books);

  put(cam, 0.41, topY + 0.001, 0.31, 0.5, 1.25);
  put(box, 1.68, T, 0.25, -0.3, 0.6);
  put(plant, 0.23, T, 0.16, 0.6, 1.0);
  put(clock, 0.335, lowY + 0.004, 0.575, 0.22, 0.8);
  // Pegangan boombox menjadi garis satu piksel di shadow map lampu meja, jadi bayangan lampunya dimatikan.
  box.traverse((o) => { o.castShadow = false; });
  put(lamp, 1.36, T + 0.062, 0.1, -1.15, 0.72);

  // Cangkir + tatakan saja dari set teh.
  const keep = new Set(['tea_set_01_cup_small_01', 'tea_set_01_saucer_circular_04']);
  for (const c of [...tea.children]) { if (!keep.has(c.name)) tea.remove(c); else { c.position.x = 0; c.position.z = 0; } }
  const cup = tea.getObjectByName('tea_set_01_cup_small_01'); if (cup) cup.position.y = 0.006;
  put(tea, 1.58, T, 0.59, 2.2, 0.92);
  const teaTop = mesh(new THREE.CircleGeometry(0.041, 40).rotateX(-Math.PI / 2), lit(new THREE.MeshPhysicalMaterial({ color: 0x5a2408, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 })), 1.58, T + 0.057, 0.59, false);
  group.add(teaTop);

  // Kertas catatan berserakan di kanan meja.
  const pad = pads.getObjectByName('office_notepads_yellow_pad'), sheet = pads.getObjectByName('office_notepads_a4_a');
  if (pad) { pad.removeFromParent(); put(pad, 1.82, T, 0.6, 0.35, 0.85); }
  if (sheet) { sheet.removeFromParent(); put(sheet, 1.74, T + 0.0008, 0.52, -0.2, 0.9); }

  // Kartu pos ditempel di dinding belakang.
  const pick: [string, number, number, number][] = [['postcard_03', 0.6, 1.43, 0.05], ['postcard_10', 0.79, 1.49, -0.07], ['postcard_17', 0.64, 1.29, -0.04], ['postcard_08', 0.835, 1.36, 0.06]];
  for (const [n, x, y, rot] of pick) {
    const c = cards.getObjectByName(n) as THREE.Mesh | undefined; if (!c) continue;
    c.removeFromParent(); c.position.set(x, y, 0.004); c.rotation.set(Math.PI / 2, 0, 0); c.rotateY(-rot); c.scale.setScalar(0.92);
    group.add(c);
  }

  /* ---------- jarum jam mengikuti waktu di dunia ini ---------- */
  const hands = (['houd_hand', 'minute_hand', 'second_hand'] as const).map((n) => {
    const o = clock.getObjectByName(n) as THREE.Mesh;
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox!, q0 = o.quaternion.clone();
    // ujung jarum = sudut bounding box terjauh dari poros
    const tip = new THREE.Vector3(Math.abs(bb.min.x) > bb.max.x ? bb.min.x : 0, 0, 0);
    if (n === 'second_hand') tip.set(0, bb.max.y, 0);
    tip.applyQuaternion(q0);
    return { o, q0, a0: Math.atan2(tip.x, tip.y) };
  });
  const Z = new THREE.Vector3(0, 0, 1), Q = new THREE.Quaternion();
  const setClock = (hour: number) => {
    const m = (hour % 1) * 60, s = (m % 1) * 60;
    [((hour % 12) / 12), m / 60, Math.floor(s) / 60].forEach((v, i) => {
      const h = hands[i];
      h.o.quaternion.copy(Q.setFromAxisAngle(Z, -(v * Math.PI * 2 - h.a0))).multiply(h.q0);
    });
  };

  /* ---------- lampu meja ---------- */
  lamp.updateWorldMatrix(true, true);
  let bulb: THREE.Mesh | null = null;
  lamp.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const mt = m.material as THREE.MeshStandardMaterial; if (mt.name.endsWith('_light')) bulb = m; else mt.color.setRGB(0.62, 0.86, 1.1); });
  const bulbMat = bulb ? ((bulb as THREE.Mesh).material as THREE.MeshStandardMaterial) : null;
  const bp = new THREE.Vector3();
  if (bulb) new THREE.Box3().setFromObject(bulb).getCenter(bp);
  const spot = new THREE.SpotLight(0xffc48c, 0, 4, 1.05, 0.75, 1.6);
  spot.position.copy(bp);
  spot.target.position.set(1.25, T, 0.62);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024); spot.shadow.camera.near = 0.06; spot.shadow.camera.far = 3; spot.shadow.bias = -0.0008; spot.shadow.normalBias = 0.004; spot.shadow.radius = 4;
  group.add(spot, spot.target);
  const setLamp = (v: number) => {
    spot.intensity = 9 * v;
    if (bulbMat) { bulbMat.emissive.setRGB(1, 0.62, 0.28); bulbMat.emissiveIntensity = v * 14; }
  };

  /* ---------- uap teh ---------- */
  const steam = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.22, 1, 20).translate(0, 0.11, 0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { ...G },
    vertexShader: `uniform float uTime,uGust; varying vec2 vUv; varying vec3 vW;
      void main(){ vUv=uv; vec3 p=position; float h=uv.y;
        vec4 c=modelMatrix*vec4(0.,p.y,0.,1.);
        vec3 r=normalize(vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]));
        c.xyz+=r*p.x*(.5+h*.9); c.x+=(sin(h*7.-uTime*1.3)*.012+uGust*.05*h)*h; c.z+=cos(h*5.-uTime)*.008*h;
        vW=c.xyz; gl_Position=projectionMatrix*viewMatrix*c; }`,
    fragmentShader: `${NOISE}${KEYLIGHT} uniform vec3 uSkyLow,uScrColor; varying vec2 vUv; varying vec3 vW;
      void main(){ vec2 q=vUv; float n=fbm(vec2(q.x*3.5+sin(q.y*5.-uTime)*.35,q.y*3.2-uTime*.42));
        float w=smoothstep(.38,.78,n)*smoothstep(.0,.12,q.y)*pow(1.-q.y,1.4)*smoothstep(.5,.12,abs(q.x-.5));
        vec3 k=keyWindow(vW,1.); if(k.r>.001) k*=keyTap(vW);
        gl_FragColor=vec4((k*uSunColor*.15+uSkyLow*.16+uScrColor*.5)*w,1.); }`,
  }));
  steam.position.set(1.58, T + 0.06, 0.59); steam.layers.set(LAYER.veil); steam.renderOrder = 6; steam.frustumCulled = false;
  group.add(steam);

  /* ---------- lampu tumblr di dinding ---------- */
  const N = 26, pts: THREE.Vector3[] = [];
  const nails = [[0.05, 1.96], [0.86, 1.73], [1.4, 2.08], [2.36, 2.1], [3.6, 2.2]];
  for (let k = 0; k < nails.length - 1; k++) for (let i = 0; i < 12; i++) {
    const t = i / 12, [ax, ay] = nails[k], [bx, by] = nails[k + 1];
    pts.push(new THREE.Vector3(ax + (bx - ax) * t, ay + (by - ay) * t - Math.sin(t * Math.PI) * 0.09, 0.022));
  }
  const wire = new THREE.CatmullRomCurve3(pts);
  const wireMesh = mesh(new THREE.TubeGeometry(wire, 240, 0.0013, 5), lit(new THREE.MeshStandardMaterial({ color: 0x2a2018, roughness: 0.8 })), 0, 0, 0, false);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0085, 12, 10).scale(1, 1.35, 1), new THREE.MeshBasicMaterial({ color: 0x000000 }), N);
  const halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { uK: { value: 0 }, uTime: G.uTime },
    vertexShader: 'varying vec2 vUv; varying float vI; void main(){ vUv=uv*2.-1.; vI=instanceMatrix[3].x; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform float uK,uTime; varying vec2 vUv; varying float vI; void main(){ float d2=dot(vUv,vUv); float f=.02/(d2+.025)*smoothstep(1.,.2,d2); gl_FragColor=vec4(vec3(1.,.52,.2)*f*uK*(.9+.1*sin(uTime*1.3+vI*40.)),1.); }',
  }), N);
  const M = new THREE.Matrix4(), p = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    wire.getPointAt((i + 0.5) / N, p);
    bulbs.setMatrixAt(i, M.makeTranslation(p.x, p.y - 0.014, p.z)); halo.setMatrixAt(i, M.makeTranslation(p.x, p.y - 0.014, 0.003));
  }
  halo.layers.set(LAYER.veil);
  group.add(wireMesh, bulbs, halo);
  const fairyLight = new THREE.PointLight(0xffb474, 0, 5, 1.6); fairyLight.position.set(0.9, 1.85, 0.42); group.add(fairyLight);
  const setFairy = (v: number) => {
    (bulbs.material as THREE.MeshBasicMaterial).color.setRGB(0.12 + 7 * v, 0.09 + 3.4 * v, 0.05 + 1.1 * v);
    (halo.material as THREE.ShaderMaterial).uniforms.uK.value = v * 0.42; fairyLight.intensity = v * 1.15;
  };

  return { group, lamp, boombox: box, clock, setClock, setLamp, setFairy, spot };
}

/** Debu yang melayang; hanya terlihat ketika melintasi sinar matahari. */
export function createDust(count = 900) {
  const g = new THREE.BufferGeometry(), r = rng(3);
  const a = new Float32Array(count * 3), s = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) { a.set([0.05 + r() * 2.6, 0.3 + r() * 2.0, 0.05 + r() * 2.4], i * 3); s.set([r(), r()], i * 2); }
  g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 2));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { ...G, uPx: { value: 1 } },
    vertexShader: `${KEYLIGHT} attribute vec2 aS; uniform float uPx; varying vec3 vC;
      void main(){ vec3 p=position; float t=uTime;
        p+=vec3(sin(t*.11+aS.x*40.),sin(t*.09+aS.y*50.)-.3,cos(t*.1+aS.x*70.))*.16+vec3(sin(t*.5+aS.y*30.),cos(t*.4+aS.x*20.),0.)*.012;
        p.x+=mod(t*.015*(.4+aS.x)+uGust*.05*sin(t*.3+aS.y*9.),.3);
        vec3 k=keyWindow(p,1.); if(k.r>.002) k*=keyTap(p);
        float tw=.55+.45*sin(t*(.8+aS.x*2.)+aS.y*60.);
        vC=k*uSunColor*.05*tw*(.3+aS.y);
        vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v;
        gl_PointSize=clamp(uPx*(.0012+.0022*aS.x*aS.x)/-v.z,1.2,14.);
        if(k.r<.002) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: 'varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vC*smoothstep(1.,.1,d),1.); }',
  });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.layers.set(LAYER.veil); p.renderOrder = 8;
  return p;
}
