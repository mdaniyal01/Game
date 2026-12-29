import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const LAT = 31.5102, LON = 74.3441; // Liberty Market, Gulberg
const toXZ = (p: { lat: number; lon: number }) =>
  new THREE.Vector2((p.lon - LON) * 111320 * Math.cos(LAT * Math.PI / 180), -(p.lat - LAT) * 111320);

type Way = { tags: Record<string, string>; geometry: { lat: number; lon: number }[] };

async function fetchOSM(): Promise<Way[]> {
  const q = `[out:json][timeout:25];(way[highway~"^(primary|secondary|tertiary|residential|unclassified|service|trunk)(_link)?$"](around:450,${LAT},${LON});way[building](around:450,${LAT},${LON}););out tags geom;`;
  for (const host of ['https://overpass-api.de', 'https://overpass.kumi.systems']) {
    try {
      const r = await fetch(`${host}/api/interpreter`, { method: 'POST', body: new URLSearchParams({ data: q }), signal: AbortSignal.timeout(30000) });
      if (r.ok) return (await r.json()).elements;
    } catch { /* try the next mirror */ }
  }
  throw new Error('OpenStreetMap server did not respond. Reload to try again.');
}

export async function buildMap(scene: THREE.Scene, world: RAPIER.World) {
  const ways = await fetchOSM();
  const road: number[] = [], lines: number[] = [], walls: THREE.BufferGeometry[][] = [[], [], [], []];
  let spawn = { x: 0, z: 0, yaw: 0 }, best = Infinity;
  const quad = (out: number[], a: THREE.Vector2, b: THREE.Vector2, w: number, y: number) => {
    const n = new THREE.Vector2(a.y - b.y, b.x - a.x).setLength(w / 2);
    for (const p of [a.clone().add(n), b.clone().add(n), a.clone().sub(n), b.clone().add(n), b.clone().sub(n), a.clone().sub(n)])
      out.push(p.x, y, p.y);
  };
  ways.forEach((way, i) => {
    const pts = way.geometry.map(toXZ);
    if (way.tags.highway) {
      const width = /primary|trunk/.test(way.tags.highway) ? 14 : /secondary|tertiary/.test(way.tags.highway) ? 10 : 6;
      const y = 0.02 + (i % 20) * 0.0005;
      pts.forEach((a, j) => {
        for (let k = 0; k < 12; k++) { // round joints
          const t = k / 12 * Math.PI * 2, u = (k + 1) / 12 * Math.PI * 2, r = width / 2;
          road.push(a.x, y, a.y, a.x + Math.cos(t) * r, y, a.y + Math.sin(t) * r, a.x + Math.cos(u) * r, y, a.y + Math.sin(u) * r);
        }
        const b = pts[j + 1];
        if (!b) return;
        quad(road, a, b, width, y);
        const len = a.distanceTo(b);
        if (width >= 10) for (let d = 0; d + 3 < len; d += 8)
          quad(lines, a.clone().lerp(b, d / len), a.clone().lerp(b, (d + 3) / len), 0.18, 0.04);
        const dist = a.length();
        if (len > 8 && dist < best) { best = dist; spawn = { x: (a.x + b.x) / 2, z: (a.y + b.y) / 2, yaw: Math.atan2(b.x - a.x, b.y - a.y) }; }
      });
    } else if (way.tags.building && pts.length > 3) {
      const h = Number(way.tags['building:levels']) * 3.2 || 6 + (i % 4) * 2;
      const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p.x, -p.y))), { depth: h, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      const v = geo.attributes.position.array as Float32Array;
      world.createCollider(RAPIER.ColliderDesc.trimesh(v.slice(), Uint32Array.from({ length: v.length / 3 }, (_, n) => n)));
      walls[i % 4].push(geo);
    }
  });
  const flat = (v: number[], color: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide }));
    m.receiveShadow = true;
    scene.add(m);
  };
  flat(road, 0x35373a);
  flat(lines, 0xe8e2cc);
  [0xb5654a, 0xd8c7a3, 0x9c9c94, 0xc99a6b].forEach((color, i) => {
    if (!walls[i].length) return;
    const m = new THREE.Mesh(mergeGeometries(walls[i]), new THREE.MeshStandardMaterial({ color, roughness: 0.85 }));
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
  });
  return spawn;
}
