import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Tree } from '@dgreenheck/ez-tree';
import { Car } from './vehicle';

// "Car Concept" glTF sample model, CC BY 4.0 (see CREDITS.md). Logos and plate are hidden.
export async function previewCar(id: string) {
  const root = new THREE.Group();
  if (id === 'hatch') { root.add(Car.shell(0x8a1520)); return root; }
  const car = { useModel: (m: THREE.Object3D, w: THREE.Group[]) => root.add(m, ...w) };
  await loadCarModel(car as unknown as Car);
  return root;
}

export async function loadCarModel(car: Car) {
  const gltf = await new GLTFLoader().loadAsync('/models/car.glb');
  const m = gltf.scene;
  const find = (n: string) => m.getObjectByName(n)!;
  const centre = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
  m.updateMatrixWorld(true);
  const base = centre(find('WheelFrontL')).z - centre(find('WheelRearL')).z;
  m.rotation.y = base < 0 ? Math.PI : 0;
  m.scale.setScalar(2.25 / Math.abs(base));
  m.traverse(o => {
    if (/Emblem|License/i.test(o.name)) o.visible = false;
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = mesh.receiveShadow = true;
    const mat = mesh.material as THREE.MeshPhysicalMaterial;
    for (let n: THREE.Object3D | null = o; n && n !== m; n = n.parent) {
      if (/Color1/.test(n.name)) o.userData.part = 'paint';
      else if (/Rim$/.test(n.name)) o.userData.part = 'rim';
      else if (/Window(?!.*Gasket)|Windshield$|Rearwindow/.test(n.name) && mat.transmission > 0) o.userData.part = 'glass';
    }
    if (mat.transmission > 0) Object.assign(mat, { transmission: 0, transparent: true, opacity: 0.1, depthWrite: false });
  });
  m.updateMatrixWorld(true);
  const names = ['FrontL', 'FrontR', 'RearL', 'RearR'].map(n => 'Wheel' + n);
  // physics order: +x front, -x front, +x rear, -x rear
  const nodes = names.map(find).sort((a, b) => centre(b).z - centre(a).z);
  const order = [...nodes.slice(0, 2).sort((a, b) => centre(b).x - centre(a).x), ...nodes.slice(2).sort((a, b) => centre(b).x - centre(a).x)];
  const centres = order.map(centre);
  const mid = centres.reduce((s, c) => s.add(c), new THREE.Vector3()).divideScalar(4);
  const radius = new THREE.Box3().setFromObject(order[0]).getSize(new THREE.Vector3()).y / 2;
  const shift = new THREE.Vector3(-mid.x, -0.28 + radius - 0.31 - mid.y, 0.025 - mid.z);
  m.position.add(shift); m.updateMatrixWorld(true);
  const wheels = order.map((node, i) => {
    const pivot = new THREE.Group(), spin = new THREE.Group();
    pivot.position.copy(centres[i]).add(shift);
    pivot.add(spin); pivot.updateMatrixWorld(true);
    spin.attach(node);
    return pivot;
  });
  const steering = m.getObjectByName('InteriorSteeringWheel01');
  const seat = steering ? centre(steering).add(new THREE.Vector3(0, 0.22, -0.42)) : new THREE.Vector3(0.3, 0.75, -0.2);
  car.useModel(m, wheels, radius - 0.31, seat);
}

export function plantTrees(scene: THREE.Scene, world: RAPIER.World, spots: THREE.Vector2[]) {
  const o = new THREE.Object3D();
  ['Oak Medium', 'Ash Medium', 'Aspen Medium'].forEach((preset, k) => {
    const tree = new Tree();
    tree.loadPreset(preset); tree.options.seed = 11 + k * 97; tree.options.leaves.count *= 2; tree.options.leaves.size *= 1.4; tree.generate();
    const height = new THREE.Box3().setFromObject(tree).max.y;
    const parts = [tree.branchesMesh, tree.leavesMesh].map((mesh, i) => {
      const src = mesh.material as THREE.MeshPhongMaterial;
      return { g: mesh.geometry, m: new THREE.MeshStandardMaterial({ map: src.map, color: src.color, roughness: 1, alphaTest: i ? 0.2 : 0, side: i ? THREE.DoubleSide : THREE.FrontSide }) };
    });
    const mine = spots.filter((_, i) => i % 3 === k).slice(0, 25);
    const sizes = mine.map((_, i) => (5.5 + ((i * 7) % 5) * 0.6) / height);
    for (const part of parts) {
      const inst = new THREE.InstancedMesh(part.g, part.m, mine.length);
      mine.forEach((p, i) => { o.position.set(p.x, 0, p.y); o.rotation.y = i * 2.4; o.scale.setScalar(sizes[i]); o.updateMatrix(); inst.setMatrixAt(i, o.matrix); });
      inst.castShadow = inst.receiveShadow = true; inst.computeBoundingSphere(); scene.add(inst);
    }
    mine.forEach(p => world.createCollider(RAPIER.ColliderDesc.cylinder(1.5, 0.18).setTranslation(p.x, 1.5, p.y)));
  });
}
