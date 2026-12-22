import * as THREE from 'three';
import { G } from '../core/globals';
import { LAYER, WIN } from '../core/layout';
import { Fsq } from './fsq';

/** Merender gobo daun (tiap frame) dan shadow map ruangan (hanya saat matahari bergeser). */
export class KeyLight {
  private goboCam = new THREE.OrthographicCamera(-1.05, 1.05, 1.05, -1.05, 0.1, 14);
  private sunCam = new THREE.OrthographicCamera(-1.8, 1.8, 1.8, -1.8, 0, 7);
  private goboRT: THREE.WebGLRenderTarget;
  private blurRT: THREE.WebGLRenderTarget;
  private depthRT: THREE.WebGLRenderTarget;
  private blur: THREE.ShaderMaterial;
  private depthMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
  private lastDir = new THREE.Vector3();
  dirty = true;

  constructor(private fsq: Fsq) {
    this.goboRT = new THREE.WebGLRenderTarget(768, 768, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.blurRT = new THREE.WebGLRenderTarget(512, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false });
    this.depthRT = new THREE.WebGLRenderTarget(2048, 2048);
    this.depthRT.depthTexture = new THREE.DepthTexture(2048, 2048, THREE.UnsignedIntType);
    this.depthRT.depthTexture.minFilter = this.depthRT.depthTexture.magFilter = THREE.NearestFilter;
    this.goboCam.layers.set(LAYER.outside);
    this.sunCam.layers.set(LAYER.caster);
    G.uGobo.value = this.blurRT.texture;
    G.uSunDepth.value = this.depthRT.depthTexture;
    // Kernel cakram: tiap celah daun memproyeksikan piringan matahari, bukan tepi daun yang tajam.
    this.blur = fsq.material(/* glsl */ `
      uniform sampler2D tMap; varying vec2 vUv;
      void main(){ vec3 s=vec3(0.);
        for(int i=0;i<28;i++){ float r=sqrt((float(i)+.5)/28.)*.0125, a=float(i)*2.39996;
          s+=textureLod(tMap,vUv+r*vec2(cos(a),sin(a)),.8).rgb; }
        s/=28.; gl_FragColor=vec4(smoothstep(vec3(.03),vec3(.93),s),1.); }`, { tMap: { value: this.goboRT.texture } });
  }

  setQuality(size: number) {
    this.goboRT.setSize(size, size); this.blurRT.setSize(Math.min(512, size), Math.min(512, size));
  }

  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, leaves: THREE.Mesh, leafMat: THREE.Material, goboMat: THREE.Material, hide: THREE.Object3D[]) {
    const S = G.uSunDir.value;
    const c = new THREE.Vector3(0, (WIN.y0 + WIN.y1) / 2, (WIN.z0 + WIN.z1) / 2);
    this.goboCam.position.copy(c).addScaledVector(S, 13);
    this.goboCam.lookAt(c);
    this.goboCam.updateMatrixWorld();
    G.uGoboMat.value.multiplyMatrices(this.goboCam.projectionMatrix, this.goboCam.matrixWorldInverse);

    const bg = scene.background, env = scene.environment;
    scene.background = null;
    leaves.material = goboMat;
    for (const o of hide) o.visible = false;
    renderer.setClearColor(0xffffff, 1);
    renderer.setRenderTarget(this.goboRT);
    renderer.clear();
    renderer.render(scene, this.goboCam);
    leaves.material = leafMat;
    for (const o of hide) o.visible = true;
    renderer.setClearColor(0x000000, 0);
    this.fsq.render(renderer, this.blur, this.blurRT);

    if (this.dirty || this.lastDir.angleTo(S) > 0.0008) {
      this.dirty = false;
      this.lastDir.copy(S);
      const r = new THREE.Vector3(1.2, 1.05, 0.55);
      this.sunCam.position.copy(r).addScaledVector(S, 3.4);
      this.sunCam.lookAt(r);
      this.sunCam.updateMatrixWorld();
      G.uSunMat.value.multiplyMatrices(this.sunCam.projectionMatrix, this.sunCam.matrixWorldInverse);
      scene.overrideMaterial = this.depthMat;
      renderer.setRenderTarget(this.depthRT);
      renderer.clear();
      renderer.render(scene, this.sunCam);
      scene.overrideMaterial = null;
    }
    scene.background = bg; scene.environment = env;
    renderer.setRenderTarget(null);
  }
}
