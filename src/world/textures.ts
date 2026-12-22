import * as THREE from 'three';

const loader = new THREE.TextureLoader();
export const pending: Promise<unknown>[] = [];

function load(url: string, srgb: boolean, rep: number) {
  const t = new THREE.Texture();
  pending.push(loader.loadAsync(url).then((l) => { t.image = l.image; t.needsUpdate = true; }));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep, rep);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** Set PBR Poly Haven (CC0). */
export function pbr(name: string, rep = 1) {
  const b = `${import.meta.env.BASE_URL}textures/${name}/`;
  return { map: load(b + 'diffuse.jpg', true, rep), normalMap: load(b + 'nor_gl.jpg', false, rep), roughnessMap: load(b + 'rough.jpg', false, rep) };
}
