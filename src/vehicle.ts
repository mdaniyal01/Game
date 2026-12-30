import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { tex } from './gfx';

// Original compact hatchback (no brand design or logo)
export const SPEC = { mass: 800, force: 1500, brake: 18, topKmh: 140, tank: 27, idleLps: 0.00018, litresPerKm: 0.055 };
const WHEELS = [[0.68, 1.15], [-0.68, 1.15], [0.68, -1.1], [-0.68, -1.1]];

export class Car {
  fuel = SPEC.tank; rpm = 800; kmh = 0;
  readonly tank = SPEC.tank;
  mesh = new THREE.Group();
  body: RAPIER.RigidBody;
  private ctl: RAPIER.DynamicRayCastVehicleController;
  private wheels: THREE.Group[] = [];
  private steer = 0;
  private beams: THREE.SpotLight[] = [];
  private custom?: { lift: number };
  seat = new THREE.Vector3(0.3, 0.9, 0);

  // code-built body without physics, for traffic
  static shell(color: number) {
    const car = Object.create(Car.prototype) as Car;
    car.mesh = new THREE.Group(); car.wheels = []; car.beams = [];
    const holder = new THREE.Scene(); car.build(holder);
    car.beams.forEach(b => b.removeFromParent());
    car.wheels.forEach((w, i) => w.position.set(WHEELS[i][0] * 1.08, -0.24, WHEELS[i][1]));
    (car.mesh.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>).material.color.setHex(color);
    return car.mesh;
  }

  useModel(model: THREE.Object3D, wheels: THREE.Group[], lift: number, seat: THREE.Vector3) {
    this.mesh.clear();
    this.mesh.add(model, ...wheels, ...this.beams.flatMap(b => [b, b.target]));
    this.wheels = wheels; this.custom = { lift }; this.seat = seat;
    const fill = new THREE.PointLight(0xfff2e0, 0.5, 1.6); fill.position.copy(seat); this.mesh.add(fill);
  }

  constructor(scene: THREE.Scene, world: RAPIER.World) {
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCanSleep(false).setCcdEnabled(true));
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.75, 0.35, 1.7).setTranslation(0, 0.15, 0).setDensity(0), this.body);
    this.body.setAdditionalMassProperties(SPEC.mass, { x: 0, y: -0.25, z: 0 }, { x: 900, y: 1000, z: 300 }, { x: 0, y: 0, z: 0, w: 1 }, true);
    this.ctl = world.createVehicleController(this.body);
    this.ctl.indexUpAxis = 1;
    this.ctl.setIndexForwardAxis = 2;
    WHEELS.forEach(([x, z], i) => {
      this.ctl.addWheel({ x, y: 0, z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, 0.3, 0.31);
      this.ctl.setWheelSuspensionStiffness(i, 28);
      this.ctl.setWheelSuspensionCompression(i, 3);
      this.ctl.setWheelSuspensionRelaxation(i, 4);
    });
    this.build(scene);
  }

  private build(scene: THREE.Scene) {
    const paint = new THREE.MeshPhysicalMaterial({ color: 0x8a1520, metalness: 0.6, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.05 });
    paint.name = 'paint';
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x1b2d36, metalness: 0.9, roughness: 0.04 });
    glass.name = 'glass';
    const black = new THREE.MeshStandardMaterial({ color: 0x101010, roughness: 0.85 });
    const rim = new THREE.MeshStandardMaterial({ color: 0xd4d7db, metalness: 1, roughness: 0.22 });
    rim.name = 'rim';
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, to: THREE.Object3D = this.mesh) => {
      const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.castShadow = true; to.add(mesh); return mesh;
    };
    const box = (w: number, h: number, d: number) => new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * 0.4);
    // side profile extruded across the width; curves and wheel arches
    const side = (s: THREE.Shape, width: number, m: THREE.Material) => {
      const g = new THREE.ExtrudeGeometry(s, { depth: width, curveSegments: 20, bevelThickness: 0.11, bevelSize: 0.07, bevelSegments: 6 });
      g.translate(0, 0, -width / 2); g.rotateY(-Math.PI / 2); add(g, m);
    };
    const body = new THREE.Shape();
    body.moveTo(-1.62, -0.08).lineTo(-1.5, -0.08).absarc(-1.1, -0.08, 0.4, Math.PI, 0, true).lineTo(0.75, -0.08)
      .absarc(1.15, -0.08, 0.4, Math.PI, 0, true).lineTo(1.66, -0.06).quadraticCurveTo(1.76, 0.2, 1.62, 0.34)
      .quadraticCurveTo(1.2, 0.5, 0.72, 0.54).lineTo(-1.55, 0.6).quadraticCurveTo(-1.74, 0.4, -1.62, -0.08);
    side(body, 1.34, paint);
    const cabin = new THREE.Shape();
    cabin.moveTo(-1.55, 0.62).lineTo(0.7, 0.58).quadraticCurveTo(0.35, 1.05, 0, 1.13).lineTo(-1.2, 1.15).quadraticCurveTo(-1.5, 1.05, -1.55, 0.62);
    side(cabin, 1.2, glass);
    add(box(1.36, 0.1, 1.45), paint, 0, 1.2, -0.62);
    for (const x of [-0.7, 0.7]) {
      for (const z of [-1.3, -0.5]) add(box(0.05, 0.55, 0.1), paint, x, 0.87, z);
      add(box(0.05, 0.75, 0.07), paint, x, 0.86, 0.34).rotation.x = -0.7;
      add(box(0.22, 0.14, 0.12), paint, x * 1.19, 0.72, 0.52);
      add(box(0.04, 0.035, 0.18), rim, x * 1.11, 0.48, -0.25);
    }
    const glow = (c: number) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.7 });
    const head = glow(0xfff3d0), tail = glow(0xc0140e);
    for (const x of [-0.48, 0.48]) {
      add(box(0.36, 0.14, 0.1), head, x, 0.3, 1.75);
      add(box(0.2, 0.3, 0.08), tail, x * 1.12, 0.42, -1.76);
      const beam = new THREE.SpotLight(0xfff0cf, 0, 45, 0.5, 0.6, 1.2);
      beam.position.set(x, 0.45, 2.25); beam.target.position.set(x, -0.6, 14);
      beam.castShadow = x > 0; beam.shadow.mapSize.set(1024, 1024); beam.shadow.bias = -0.001;
      this.mesh.add(beam, beam.target); this.beams.push(beam);
    }
    add(box(0.7, 0.2, 0.08), black, 0, 0.1, 1.79);
    add(box(1.4, 0.16, 0.14), black, 0, 0, 1.69); add(box(1.4, 0.18, 0.14), black, 0, 0.02, -1.7);
    for (let i = 0; i < 4; i++) {
      const w = new THREE.Group(), spin = new THREE.Group();
      add(new THREE.TorusGeometry(0.225, 0.088, 16, 36), black, 0, 0, 0, spin).rotation.y = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.17, 0.17, 0.13, 30), black, 0, 0, 0, spin).rotation.z = Math.PI / 2;
      for (const x of [-0.08, 0.08]) {
        add(new THREE.TorusGeometry(0.165, 0.018, 8, 30), rim, x, 0, 0, spin).rotation.y = Math.PI / 2;
        for (let k = 0; k < 5; k++) add(box(0.025, 0.33, 0.045), rim, x, 0, 0, spin).rotation.x = k * Math.PI / 5;
      }
      w.add(spin); this.mesh.add(w); this.wheels.push(w);
    }
    scene.add(this.mesh);
  }

  lights(on: boolean) { this.beams.forEach(b => b.intensity = on ? 200 : 0); }

  reset(x: number, z: number, yaw: number) {
    this.body.setTranslation({ x, y: 1, z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  refuel() { this.fuel = SPEC.tank; }

  update(keys: Set<string>, dt: number) {
    const has = (...k: string[]) => k.some(c => keys.has(c));
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(this.body.rotation() as THREE.Quaternion);
    const speed = fwd.dot(this.body.linvel() as THREE.Vector3);
    this.kmh = Math.abs(speed) * 3.6;
    const w = has('KeyW', 'ArrowUp'), s = has('KeyS', 'ArrowDown');
    let drive = 0, brake = 0;
    if (w) speed < -1 ? brake = SPEC.brake : drive = 1;
    if (s) speed > 1 ? brake = SPEC.brake : drive = -0.45;
    if (this.fuel <= 0 || this.kmh > SPEC.topKmh || (drive < 0 && this.kmh > 25)) drive = 0;
    const target = (Number(has('KeyA', 'ArrowLeft')) - Number(has('KeyD', 'ArrowRight'))) * 0.6 / (1 + this.kmh / 45);
    this.steer = THREE.MathUtils.damp(this.steer, target, 8, dt);
    const hand = has('Space');
    for (let i = 0; i < 4; i++) {
      const front = i < 2;
      this.ctl.setWheelSteering(i, front ? this.steer : 0);
      this.ctl.setWheelEngineForce(i, front ? drive * SPEC.force : 0);
      this.ctl.setWheelBrake(i, hand && !front ? 30 : brake || (drive ? 0 : 1.5));
      this.ctl.setWheelFrictionSlip(i, hand && !front ? 0.7 : 2);
      this.ctl.setWheelSideFrictionStiffness(i, hand && !front ? 0.4 : 1);
    }
    this.mesh.traverse(o => {
      if (!/Taillights$/.test(o.name)) return;
      o.traverse(c => { const mat = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (mat?.emissive) { mat.emissive.setHex(0xff1408); mat.emissiveIntensity = brake || hand ? 5 : 0.8; } });
    });
    this.ctl.updateVehicle(dt);
    if (this.fuel > 0) {
      const perKm = SPEC.litresPerKm * (0.7 + Math.abs(drive) * 0.8);
      this.fuel = Math.max(0, this.fuel - SPEC.idleLps * dt - perKm * Math.abs(speed) * dt / 1000);
      const gearTop = [30, 55, 85, 115, 145].find(g => this.kmh < g) ?? 145;
      this.rpm = 800 + (this.kmh / gearTop) * 4800 + Math.abs(drive) * 400;
    } else this.rpm = 0;
  }

  sync() {
    this.mesh.position.copy(this.body.translation() as THREE.Vector3);
    this.mesh.quaternion.copy(this.body.rotation() as THREE.Quaternion);
    this.wheels.forEach((w, i) => {
      const y = -(this.ctl.wheelSuspensionLength(i) ?? 0.3);
      if (this.custom) w.position.y = y + this.custom.lift;
      else w.position.set(WHEELS[i][0] * 1.08, y, WHEELS[i][1]);
      w.rotation.y = this.ctl.wheelSteering(i) ?? 0;
      w.children[0].rotation.x = this.ctl.wheelRotation(i) ?? 0;
    });
  }
}
