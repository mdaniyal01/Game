import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { hdr, pbr } from './pbr';

// code-built hall: polished floor with mirror reflection, glass wall, steel roof, light strips
export function buildShowroom(scene: THREE.Scene) {
  RectAreaLightUniformsLib.init();
  hdr('studio').then(t => { scene.environment = t; scene.environmentIntensity = 0.55; });
  const Y = -0.6;
  const mirror = new Reflector(new THREE.PlaneGeometry(30, 30), { textureWidth: 1024, textureHeight: 1024, color: 0x777777 });
  mirror.rotation.x = -Math.PI / 2; mirror.position.y = Y - 0.005;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), pbr('concrete_floor', 6, { color: 0x3a4246, transparent: true, opacity: 0.82, roughness: 0.5 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = Y; floor.receiveShadow = true;
  scene.add(mirror, floor);
  const steel = new THREE.MeshStandardMaterial({ color: 0x14171a, metalness: 0.9, roughness: 0.35 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0c1620, metalness: 1, roughness: 0.04 });
  const led = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.6, 2) });
  const bar = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, rz = 0) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.rotation.z = rz; scene.add(b);
  };
  for (let side = 0; side < 4; side++) {
    const wall = new THREE.Group(); wall.rotation.y = side * Math.PI / 2;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(28, 5), glass); pane.position.set(0, Y + 2.5, -14); wall.add(pane);
    for (let x = -14; x <= 14; x += 2.8) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 5, 0.2), steel); m.position.set(x, Y + 2.5, -13.9); wall.add(m); }
    const strip = new THREE.Mesh(new THREE.BoxGeometry(28, 0.06, 0.06), led); strip.position.set(0, Y + 5, -13.8); wall.add(strip);
    scene.add(wall);
  }
  for (let z = -12; z <= 12; z += 4) for (const s of [-1, 1]) {
    bar(15, 0.22, 0.18, steel, s * 7, Y + 6.3, z, -s * 0.35);
    bar(9, 0.04, 0.08, led, s * 7, Y + 6.1, z, -s * 0.35);
  }
  for (const [x, z, color, power] of [[0, 0, 0xfff1dc, 5], [-5, 2, 0x8fb8ff, 4], [5, -2, 0xffd9a0, 4]]) {
    const l = new THREE.RectAreaLight(color, power, 1.2, 6); l.position.set(x, 3.6, z); l.lookAt(x * 0.3, 0, z * 0.3); scene.add(l);
  }
}
