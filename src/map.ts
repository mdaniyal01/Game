import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { noise, rand, shop, tex } from './gfx';
import { pbr } from './pbr';
import { plantTrees } from './assets';

let LAT = 31.5102, LON = 74.3441;
export const setCentre = ([lat, lon]: [number, number]) => { LAT = lat; LON = lon; };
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
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o });
  const surface = (base: string, n: number, rep: number) => { const t = tex(512, 512, g => noise(g, base, n)); t.repeat.setScalar(rep); return t; };
  const asphalt = pbr('asphalt_02', 0.22, { color: 0xb8b8b8 });
  const paving = tex(256, 256, g => { noise(g, '#a8968a', 3000); g.strokeStyle = '#00000050'; for (let i = 0; i < 256; i += 32) { g.strokeRect(i, 0, 32, 256); g.strokeRect(0, i, 256, 32); } });
  paving.repeat.setScalar(0.5);
  const walk = pbr('concrete_floor_02', 0.4);
  const white = std({ color: 0xe8e2cc, roughness: 0.6 });
  const kerb = std({ map: tex(64, 64, g => { g.fillStyle = '#d8d3c4'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#2b2b2b'; g.fillRect(0, 0, 32, 64); }) });
    const upper = [pbr('brick', 1), pbr('clay_plaster', 1), pbr('concrete_wall_008', 1), pbr('blue_plaster_weathered', 1), pbr('clay_plaster', 1, { color: 0xffdfc0 }), pbr('concrete_wall_008', 1, { color: 0xfff2dc })];
  const shops = ([['AL-NOOR CLOTH', 'النور کلاتھ', '#8c1f28'], ['CHAI KHANA', 'چائے خانہ', '#155c43'], ['BISMILLAH MOBILES', 'بسم اللہ موبائلز', '#1d3f8f'], ['LAHORI SWEETS', 'لاہوری مٹھائی', '#a85a0c']])
    .map(([a, b, c]) => { const t = shop(a, b, c); return std({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.08 }); });
  asphalt.name = 'asphalt';
  const roof = pbr('concrete_wall_008', 0.25, { color: 0x9a958a });
  type Spot = { x: number; y: number; z: number; yaw: number };
  const panes: Spot[] = [], lit: Spot[] = [], awnings: Spot[] = [];

  // geometry is batched per material and 150 m chunk, so off-screen chunks are culled
  const batches = new Map<string, { m: THREE.Material; p: number[]; uv: number[] }>();
  const tri = (m: THREE.Material, v: number[][]) => {
    const key = `${m.uuid}:${Math.floor(v[0][0] / 150)}:${Math.floor(v[0][2] / 150)}`;
    let b = batches.get(key);
    if (!b) batches.set(key, b = { m, p: [], uv: [] });
    for (const [x, y, z, s, t] of v) { b.p.push(x, y, z); b.uv.push(s ?? x, t ?? z); }
  };
  const quad = (m: THREE.Material, a: THREE.Vector2, b: THREE.Vector2, w: number, y: number, off = 0) => {
    const d = new THREE.Vector2(a.y - b.y, b.x - a.x).normalize();
    const at = (p: THREE.Vector2, k: number) => [p.x + d.x * k, y, p.y + d.y * k];
    const l = off - w / 2, r = off + w / 2;
    tri(m, [at(a, r), at(b, r), at(a, l)]); tri(m, [at(b, r), at(b, l), at(a, l)]);
  };
  const disc = (m: THREE.Material, c: THREE.Vector2, r: number, y: number) => {
    for (let k = 0; k < 16; k++) {
      const t = k / 16 * Math.PI * 2, u = (k + 1) / 16 * Math.PI * 2;
      tri(m, [[c.x, y, c.y], [c.x + Math.cos(t) * r, y, c.y + Math.sin(t) * r], [c.x + Math.cos(u) * r, y, c.y + Math.sin(u) * r]]);
    }
  };

  const widthOf = (h: string) => /primary|trunk/.test(h) ? 14 : /secondary|tertiary/.test(h) ? 10 : 6;
  const roads = ways.filter(w => w.tags.highway).map(w => ({ pts: w.geometry.map(toXZ), w: widthOf(w.tags.highway) }));
  const prints = ways.filter(w => w.tags.building && w.geometry.length > 3);
  const line = new THREE.Line3(), tmp = new THREE.Vector3();
  const segs = roads.flatMap(r => r.pts.slice(1).map((b, j) => ({ a: r.pts[j], b, w: r.w })));
  const rings = prints.map(w => w.geometry.map(toXZ));
  const inside = (p: THREE.Vector2, ring: THREE.Vector2[]) => ring.reduce((c, a, i) => {
    const b = ring[(i + 1) % ring.length];
    return (a.y > p.y) !== (b.y > p.y) && p.x < a.x + (p.y - a.y) / (b.y - a.y) * (b.x - a.x) ? !c : c;
  }, false);
  const free = (p: THREE.Vector2) => segs.every(s => {
    line.start.set(s.a.x, 0, s.a.y); line.end.set(s.b.x, 0, s.b.y);
    line.closestPointToPoint(tmp.set(p.x, 0, p.y), true, tmp);
    return Math.hypot(tmp.x - p.x, tmp.z - p.y) > s.w / 2 + 0.8;
  }) && !rings.some(r => inside(p, r));

  let spawn = { x: 0, z: 0, yaw: 0 }, best = Infinity;
  const trees: THREE.Vector2[] = [], lamps: { p: THREE.Vector2; yaw: number }[] = [];
  roads.forEach(({ pts, w }, i) => {
    const y = 0.05 + (i % 20) * 0.0006;
    pts.forEach((a, j) => {
      disc(walk, a, w / 2 + 2.2, 0.02); disc(asphalt, a, w / 2, y);
      const b = pts[j + 1];
      if (!b) return;
      quad(walk, a, b, w + 4.4, 0.02); quad(asphalt, a, b, w, y);
      const len = a.distanceTo(b), at = (d: number) => a.clone().lerp(b, d / len);
      const n = new THREE.Vector2(a.y - b.y, b.x - a.x).normalize();
      for (let d = 3; d + 3 < len - 3; d += 2) for (const side of [-1, 1]) {
        const off = side * (w / 2 + 0.15);
        if (free(at(d + 1).addScaledVector(n, side * 1.5))) quad(kerb, at(d), at(d + 2), 0.3, 0.1, off);
      }
      if (w >= 10) {
        for (let d = 2; d + 3 < len; d += 7) quad(white, at(d), at(d + 3), 0.16, 0.07);
        for (const side of [-1, 1]) quad(white, a, b, 0.12, 0.069, side * (w / 2 - 0.5));
      }
      for (let d = 6; d < len; d += 11) {
        const side = rand() > 0.5 ? 1 : -1, p = at(d).addScaledVector(n, side * (w / 2 + 1.6));
        if (!free(p)) continue;
        if (rand() > 0.35) trees.push(p);
        else lamps.push({ p, yaw: Math.atan2(-side * n.x, -side * n.y) });
      }
      const dist = a.length();
      if (len > 8 && dist < best) { best = dist; spawn = { x: (a.x + b.x) / 2, z: (a.y + b.y) / 2, yaw: Math.atan2(b.x - a.x, b.y - a.y) }; }
    });
  });

  // zebra crossings at road ends, plus drain covers and asphalt patches
  const patch = std({ color: 0x2c2d30, roughness: 0.95 }), iron = std({ color: 0x55504a, metalness: 0.7, roughness: 0.5 });
  roads.forEach(({ pts, w }, i) => {
    const a = pts[0], b = pts[1];
    if (!b) return;
    const d = b.clone().sub(a).normalize(), len = a.distanceTo(b);
    if (w >= 10 && len > 14) for (let off = -w / 2 + 1; off < w / 2 - 0.5; off += 1.1)
      quad(white, a.clone().addScaledVector(d, 6), a.clone().addScaledVector(d, 9), 0.55, 0.072, off);
    if (len > 12) {
      disc(iron, a.clone().addScaledVector(d, len * 0.6).addScalar(1.2), 0.42, 0.068);
      if (i % 3 === 0) quad(patch, a.clone().addScaledVector(d, len * 0.3), a.clone().addScaledVector(d, len * 0.3 + 2.5), 1.8, 0.065, w / 5);
    }
  });

  const balconies: { x: number; y: number; z: number; yaw: number }[] = [];
  prints.forEach((way, i) => {
    const pts = rings[i];
    const h = Number(way.tags['building:levels']) * 3.2 || 6.4 + Math.floor(rand() * 3) * 3.2;
    const solid: number[] = [];
    if (THREE.ShapeUtils.area(pts.slice(0, -1)) > 0) pts.reverse(); // so shop signs read correctly from outside
    pts.forEach((a, j) => {
      const b = pts[j + 1];
      if (!b) return;
      const len = a.distanceTo(b);
      const wall = (m: THREE.Material, y0: number, y1: number, u: number, v: number) => {
        const A = [a.x, y0, a.y, 0, 0], B = [b.x, y0, b.y, u, 0], C = [b.x, y1, b.y, u, v], D = [a.x, y1, a.y, 0, v];
        tri(m, [A, B, C]); tri(m, [A, C, D]);
      };
      wall(shops[(i + j) % 4], 0, 3.4, Math.max(1, Math.round(len / 6)), 1);
      wall(upper[i % upper.length], 3.4, h, Math.max(1, Math.round(len / 4)), (h - 3.4) / 3.2);
      wall(roof, h, h + 0.8, len / 4, 0.25);
      // real window and awning geometry on the outer face
      const yaw = -Math.atan2(b.y - a.y, b.x - a.x), nx = Math.sin(yaw), nz = Math.cos(yaw), bays = Math.floor(len / 2.6);
      for (let k = 0; k < bays; k++) {
        const f = (k + 0.5) / bays, x = a.x + (b.x - a.x) * f + nx * 0.04, z = a.y + (b.y - a.y) * f + nz * 0.04;
        for (let y = 5; y < h - 0.8; y += 3.2) (rand() > 0.7 ? lit : panes).push({ x, y, z, yaw });
        if (k % 2 === 0 && len > 5) awnings.push({ x: x + nx * 0.5, y: 2.55, z: z + nz * 0.5, yaw });
      }
      solid.push(a.x, 0, a.y, b.x, 0, b.y, b.x, h, b.y, a.x, 0, a.y, b.x, h, b.y, a.x, h, a.y);
      if (len > 6 && h > 8 && rand() > 0.6) balconies.push({ x: (a.x + b.x) / 2, y: 6.5, z: (a.y + b.y) / 2, yaw: -Math.atan2(b.y - a.y, b.x - a.x) });
    });
    const flatRing = pts.slice(0, -1);
    for (const f of THREE.ShapeUtils.triangulateShape(flatRing, [])) tri(roof, f.map(k => [flatRing[k].x, h, flatRing[k].y]));
    world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(solid), Uint32Array.from({ length: solid.length / 3 }, (_, n) => n)));
  });

  for (const b of batches.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    g.computeVertexNormals();
    // flat ground layers must face up
    if (b.m === asphalt || b.m === walk || b.m === white || b.m === kerb) {
      const n = g.attributes.normal;
      for (let k = 0; k < n.count; k++) n.setXYZ(k, 0, n.getY(k) < 0 ? -1 : 1, 0);
      (b.m as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    }
    const mesh = new THREE.Mesh(g, b.m);
    mesh.receiveShadow = true; mesh.castShadow = b.m !== asphalt && b.m !== walk && b.m !== white;
    scene.add(mesh);
  }

  const o = new THREE.Object3D();
  const instances = (g: THREE.BufferGeometry, m: THREE.Material, list: { x: number; y: number; z: number; yaw: number }[]) => {
    const mesh = new THREE.InstancedMesh(g, m, list.length);
    list.forEach((t, k) => { o.position.set(t.x, t.y, t.z); o.rotation.y = t.yaw; o.updateMatrix(); mesh.setMatrixAt(k, o.matrix); });
    mesh.castShadow = true; mesh.computeBoundingSphere(); scene.add(mesh);
  };
  const at = (list: THREE.Vector2[], y: number) => list.map(p => ({ x: p.x, y, z: p.y, yaw: rand() * 6 }));
  plantTrees(scene, world, trees);
  const steel = std({ color: 0x4c5358, metalness: 0.7, roughness: 0.4 });
  const posts = lamps.map(l => ({ x: l.p.x, y: 3, z: l.p.y, yaw: l.yaw }));
  instances(new THREE.CylinderGeometry(0.07, 0.12, 6, 8), steel, posts);
  instances(new THREE.BoxGeometry(0.08, 0.08, 1.3).translate(0, 3, 0.6), steel, posts);
  const bulb = std({ color: 0xfff1cc, emissive: 0xffc870, emissiveIntensity: 0.2 });
  instances(new THREE.BoxGeometry(0.3, 0.14, 0.5).translate(0, 2.95, 1.25), bulb, posts);
  instances(new THREE.BoxGeometry(2.6, 0.15, 0.9).translate(0, 0, 0.3), roof, balconies);
  instances(new THREE.BoxGeometry(2.6, 0.8, 0.06).translate(0, 0.45, 0.72), steel, balconies);
  const paneGlass = std({ color: 0x223844, metalness: 1, roughness: 0.06 });
  const paneLit = std({ color: 0x223844, metalness: 0.6, roughness: 0.15, emissive: 0xffc774, emissiveIntensity: 0 });
  const frame = std({ color: 0xe4dfd2, roughness: 0.55 });
  for (const [list, mat] of [[panes, paneGlass], [lit, paneLit]] as const) instances(new THREE.BoxGeometry(1.3, 1.6, 0.05), mat, list);
  const all = [...panes, ...lit];
  for (const [w, t, x, y] of [[1.5, 0.1, 0, 0.83], [1.62, 0.14, 0, -0.85], [0.09, 1.7, -0.69, 0], [0.09, 1.7, 0.69, 0], [0.05, 1.6, 0, 0]])
    instances(new THREE.BoxGeometry(w, t, y < -0.8 ? 0.28 : 0.14).translate(x, y, 0.05), frame, all);
  [0x8c1f28, 0x155c43].forEach((c, i) => instances(new THREE.BoxGeometry(2.4, 0.07, 1.1).rotateX(0.28), std({ color: c, roughness: 0.8 }), awnings.filter((_, k) => k % 2 === i)));
  const night = (on: boolean) => { paneLit.emissiveIntensity = on ? 1.4 : 0; bulb.emissiveIntensity = on ? 5 : 0.2; shops.forEach(m => m.emissiveIntensity = on ? 0.9 : 0.08); upper.forEach(m => m.emissiveIntensity = on ? 0.9 : 0); };
  return { ...spawn, night, roads, lamps: lamps.map(l => new THREE.Vector3(l.p.x, 5.6, l.p.y)) };
}
