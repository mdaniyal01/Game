import * as THREE from 'three';
import type { Look } from './data';
import { tex } from './gfx';

export function applyLook(root: THREE.Object3D, look: Look) {
  root.getObjectByName('mods')?.removeFromParent();
  root.traverse(o => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m?.color) return;
    const part = o.userData.part || m.name;
    if (part === 'paint') m.color.set(look.paint);
    if (part === 'rim') m.color.set(look.rim);
    if (part === 'glass') { m.color.setScalar(0.5 * (1 - look.tint)); if (m.transparent) m.opacity = 0.1 + look.tint * 0.7; }
  });
  const mods = new THREE.Group(); mods.name = 'mods';
  const box = new THREE.Box3();
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert();
  root.traverse(o => { const g = (o as THREE.Mesh).geometry; if (g && o.visible) { g.computeBoundingBox(); box.union(g.boundingBox!.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld))); } });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.castShadow = true; mods.add(mesh); return mesh; };
  if (look.spoiler) {
    const mat = new THREE.MeshPhysicalMaterial({ color: look.paint, metalness: 0.6, roughness: 0.3, clearcoat: 1 });
    const y = box.min.y + (box.max.y - box.min.y) * 0.98, z = box.min.z + 0.28;
    add(new THREE.BoxGeometry(1.4, 0.05, 0.3), mat, 0, y, z);
    for (const x of [-0.45, 0.45]) add(new THREE.BoxGeometry(0.06, 0.28, 0.12), mat, x, y - 0.15, z);
  }
  const plate = tex(256, 80, g => { g.fillStyle = '#eee'; g.fillRect(0, 0, 256, 80); g.fillStyle = '#111'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.fillText(look.plate, 128, 55, 240); });
  add(new THREE.PlaneGeometry(0.5, 0.16), new THREE.MeshStandardMaterial({ map: plate }), 0, box.min.y + 0.42, box.min.z - 0.01).rotation.y = Math.PI;
  root.add(mods);
}
