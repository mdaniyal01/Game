import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { Car } from './vehicle';

// Parked and moving cars. These reuse the simple code-built hatchback (placeholder art).
export function addTraffic(scene: THREE.Scene, world: RAPIER.World, roads: { pts: THREE.Vector2[]; w: number }[], start: { x: number; z: number }) {
  const near = roads.filter(r => r.w >= 6 && r.pts.length > 1)
    .map(r => ({ ...r, len: r.pts.slice(1).reduce((s, p, i) => s + p.distanceTo(r.pts[i]), 0) }))
    .filter(r => r.len > 40)
    .sort((a, b) => Math.hypot(a.pts[0].x - start.x, a.pts[0].y - start.z) - Math.hypot(b.pts[0].x - start.x, b.pts[0].y - start.z))
    .slice(0, 6);
  const colors = [0xdddddd, 0x1f3f7a, 0x7d8085, 0x202020, 0x2d6b4a, 0xb0a48c];
  const cars = near.map((road, i) => {
    const mesh = Car.shell(colors[i]);
    scene.add(mesh);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    world.createCollider(RAPIER.ColliderDesc.cuboid(0.75, 0.6, 1.75).setTranslation(0, 0.3, 0), body);
    return { road, mesh, body, moving: i % 2 === 0, d: road.len * 0.4, dir: 1 };
  });
  const place = (c: (typeof cars)[number]) => {
    let d = c.d, i = 0;
    const p = c.road.pts;
    while (i < p.length - 2 && d > p[i].distanceTo(p[i + 1])) { d -= p[i].distanceTo(p[i + 1]); i++; }
    const t = p[i + 1].clone().sub(p[i]).normalize().multiplyScalar(c.dir);
    const at = p[i].clone().lerp(p[i + 1], Math.min(1, d / p[i].distanceTo(p[i + 1])));
    // left-hand traffic; parked cars sit at the kerb
    const off = c.moving ? c.road.w / 4 : c.road.w / 2 - 0.9;
    at.add(new THREE.Vector2(t.y, -t.x).multiplyScalar(off));
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(t.x, t.y));
    c.mesh.position.set(at.x, 0.55, at.y); c.mesh.quaternion.copy(q);
    c.body.setNextKinematicTranslation({ x: at.x, y: 0.55, z: at.y }); c.body.setNextKinematicRotation(q);
  };
  cars.forEach(place);
  return (dt: number, player: THREE.Vector3) => cars.forEach(c => {
    if (!c.moving) return;
    const ahead = player.clone().sub(c.mesh.position);
    if (ahead.length() < 9 && ahead.dot(new THREE.Vector3(0, 0, 1).applyQuaternion(c.mesh.quaternion)) > 0) return;
    c.d += 7 * dt * c.dir;
    if (c.d > c.road.len || c.d < 0) { c.dir *= -1; c.d = THREE.MathUtils.clamp(c.d, 0, c.road.len); }
    place(c);
  });
}
