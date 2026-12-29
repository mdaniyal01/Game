import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

// Original compact hatchback (no brand design or logo)
const SPEC = { mass: 800, force: 1500, brake: 18, topKmh: 140, tank: 27, idleLps: 0.00018, litresPerKm: 0.055 };
const WHEELS = [[0.68, 1.15], [-0.68, 1.15], [0.68, -1.1], [-0.68, -1.1]];

export class Car {
  fuel = SPEC.tank; rpm = 800; kmh = 0;
  readonly tank = SPEC.tank;
  mesh = new THREE.Group();
  body: RAPIER.RigidBody;
  private ctl: RAPIER.DynamicRayCastVehicleController;
  private wheels: THREE.Group[] = [];
  private steer = 0;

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
    const paint = new THREE.MeshPhysicalMaterial({ color: 0x0f6b55, metalness: 0.5, roughness: 0.3, clearcoat: 1 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x14242c, metalness: 0.8, roughness: 0.1 });
    const black = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.8 });
    const rim = new THREE.MeshStandardMaterial({ color: 0xbfc3c7, metalness: 0.9, roughness: 0.3 });
    const profile = (pts: number[][], width: number, mat: THREE.Material) => {
      const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
      const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelThickness: 0.07, bevelSize: 0.05, bevelSegments: 3 });
      g.translate(0, 0, -width / 2); g.rotateY(-Math.PI / 2);
      const m = new THREE.Mesh(g, mat); m.castShadow = true; this.mesh.add(m);
    };
    profile([[-1.65, -0.1], [1.65, -0.1], [1.7, 0.25], [1.45, 0.42], [0.8, 0.52], [-1.65, 0.55]], 1.35, paint);
    profile([[-1.6, 0.6], [0.75, 0.57], [0.25, 1.05], [-1.4, 1.08]], 1.25, glass);
    profile([[-1.45, 1.12], [0.22, 1.1], [0.05, 1.2], [-1.3, 1.22]], 1.27, paint);
    const lamp = (x: number, z: number, color: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.13, 0.06), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.8 }));
      m.position.set(x, 0.33, z); this.mesh.add(m);
    };
    for (const x of [-0.48, 0.48]) { lamp(x, 1.75, 0xfff3c4); lamp(x, -1.72, 0xc0201a); }
    for (let i = 0; i < 4; i++) {
      const w = new THREE.Group(), spin = new THREE.Group();
      const cyl = (r: number, h: number, m: THREE.Material) => {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24), m); c.rotation.z = Math.PI / 2; spin.add(c);
      };
      cyl(0.31, 0.2, black); cyl(0.19, 0.22, rim);
      spin.add(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.05), black));
      w.add(spin); this.mesh.add(w); this.wheels.push(w);
    }
    scene.add(this.mesh);
  }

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
      w.position.set(WHEELS[i][0] * 1.08, -(this.ctl.wheelSuspensionLength(i) ?? 0.3), WHEELS[i][1]);
      w.rotation.y = this.ctl.wheelSteering(i) ?? 0;
      w.children[0].rotation.x = this.ctl.wheelRotation(i) ?? 0;
    });
  }
}
