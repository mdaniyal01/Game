import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

// CC0 Poly Haven textures; arm = ambient occlusion, roughness, metalness
export function pbr(name: string, repeat: number, extra: THREE.MeshStandardMaterialParameters = {}) {
  const load = (m: string, color = false) => {
    const t = new THREE.TextureLoader().load(`/pbr/${name}_${m}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(repeat); t.anisotropy = 16;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const maps = name === 'brick' ? { map: load('diffuse', true), bumpMap: load('bump'), bumpScale: 3, roughnessMap: load('roughness') } : { map: load('diff', true), normalMap: load('nor_gl'), roughnessMap: load('arm') };
  return new THREE.MeshStandardMaterial({ ...maps, side: THREE.DoubleSide, ...extra });
}

export async function hdr(name: string) {
  const t = await new RGBELoader().loadAsync(`/hdr/${name}.hdr`);
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}
