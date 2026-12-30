import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { buildMap, setCentre } from './map';
import { load, PLACES, Save, store, VEHICLES } from './data';
import { applyLook } from './look';
import { showMenu } from './menu';
import { SPEC } from './vehicle';
import { Car } from './vehicle';
import { loadCarModel } from './assets';
import { addTraffic } from './life';
import { noise, setup, tex } from './gfx';

const $ = (id: string) => document.getElementById(id)!;

async function start(save: Save) {
  const vehicle = VEHICLES.find(v => v.id === save.active)!, owned = save.owned[vehicle.id];
  const opt = save.setup;
  Object.assign(SPEC, vehicle.spec);
  setCentre(PLACES[opt.place]);
  document.body.classList.add('driving');
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 1000);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(save.quality === 'High' ? Math.min(devicePixelRatio, 1.5) : 0.8);
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  document.body.prepend(renderer.domElement);
  let gfx: ReturnType<typeof setup> | undefined;
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); gfx?.composer.setSize(innerWidth, innerHeight); });

  gfx = setup(renderer, scene, camera, ...({ Morning: [20, 0xffe2c0], Afternoon: [55, 0xfff0d8], Evening: [8, 0xff9a52], Night: [45, 0xffdcaa] } as Record<string, [number, number]>)[opt.time]);
  const sun = gfx.sun;
  const soil = tex(512, 512, g => noise(g, '#8f7e5f', 14000));
  soil.repeat.setScalar(200);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.MeshStandardMaterial({ map: soil, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  world.createCollider(RAPIER.ColliderDesc.cuboid(800, 1, 800).setTranslation(0, -1, 0));

  const spawn = await buildMap(scene, world);
  const car = new Car(scene, world);
  if (vehicle.id === 'concept') await loadCarModel(car).catch(e => console.error('Car model failed, using simple body', e));
  applyLook(car.mesh, owned.look);
  car.fuel = owned.fuel;
  const traffic = addTraffic(scene, world, spawn.roads, spawn);
  // a small pool of real lights follows the nearest streetlamps
  const lampLights = Array.from({ length: 6 }, () => new THREE.PointLight(0xffc478, 0, 22, 1.6));
  scene.add(...lampLights);
  let paused = false, saved = 0, night = false, view = opt.camera === 'First person' ? 1 : 0, orbit = 0, drag = false;
  renderer.domElement.addEventListener('pointerdown', () => drag = true);
  addEventListener('pointerup', () => drag = false);
  addEventListener('pointermove', e => { if (drag) orbit -= e.movementX * 0.006; });
  const reset = () => car.reset(spawn.x, spawn.z, spawn.yaw);
  reset();
  const help = `${opt.place}. W/S drive, A/D steer, Space handbrake, R reset, C camera, N night, Esc pause.`;
  $('msg').textContent = help;

  const keys = new Set<string>();
  addEventListener('keydown', e => {
    keys.add(e.code);
    if (e.code === 'KeyR') reset();
    if (e.code === 'KeyC') { view = (view + 1) % 3; orbit = 0; }
    if (e.code === 'KeyN') { const on = night = gfx!.toggleNight(); spawn.night(on); car.lights(on); }
    if (e.code === 'KeyF' && car.fuel <= 0) car.refuel();
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  if (opt.time === 'Night') { night = gfx.toggleNight(); spawn.night(true); car.lights(true); }
  const fog = scene.fog as THREE.FogExp2;
  if (opt.weather !== 'Sunny') { sun.intensity *= 0.3; fog.density = opt.weather === 'Foggy' ? 0.018 : 0.006; }
  let rain: THREE.Points | undefined;
  if (opt.weather === 'Rainy') {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 6000 }, (_, i) => Math.random() * (i % 3 === 1 ? 18 : 40) - (i % 3 === 1 ? 0 : 20)), 3));
    rain = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xbcd0e0, size: 0.06, transparent: true, opacity: 0.7 }));
    scene.add(rain);
    scene.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; if (m?.name === 'asphalt') { m.roughness = 0.25; m.metalness = 0.4; } });
  }
  const panel = document.createElement('div'); panel.id = 'pause'; panel.hidden = true;
  const pause = (on: boolean) => { paused = on; panel.hidden = !on; keys.clear(); };
  for (const [label, fn] of [['Resume', () => pause(false)], ['Map', () => map.classList.toggle('big')], ['Garage', () => { location.hash = 'garage'; location.reload(); }], ['Main menu', () => { location.hash = ''; location.reload(); }]] as const)
    panel.append(Object.assign(document.createElement('button'), { textContent: label, onclick: fn }));
  const map = document.createElement('canvas'); map.id = 'map'; map.width = map.height = 360;
  document.body.append(panel, map);
  addEventListener('keydown', e => { if (e.code === 'Escape') pause(!paused); });
  const mg = map.getContext('2d')!;
  const drawMap = (p: THREE.Vector3) => {
    mg.clearRect(0, 0, 360, 360); mg.strokeStyle = '#d9d4c4'; mg.lineCap = 'round';
    for (const r of spawn.roads) { mg.lineWidth = r.w / 2; mg.beginPath(); r.pts.forEach((q, i) => mg[i ? 'lineTo' : 'moveTo'](180 + (q.x - p.x) * 1.2, 180 + (q.y - p.z) * 1.2)); mg.stroke(); }
    mg.fillStyle = '#e0453a'; mg.beginPath(); mg.arc(180, 180, 7, 0, 7); mg.fill();
  };
  const STEP = 1 / 60;
  let last = performance.now(), acc = 0;
  const camPos = new THREE.Vector3(), look = new THREE.Vector3();
  renderer.setAnimationLoop(now => {
    const frame = Math.min((now - last) / 1000, 0.1);
    last = now; if (!paused) acc += frame;
    drawMap(car.mesh.position);
    if (!paused) save.money += car.kmh / 3600 * frame * 20000; // driving earns Rs 20,000 per km
    owned.fuel = car.fuel;
    if (now - saved > 2000) { saved = now; store(save); }
    if (rain) { rain.position.copy(car.mesh.position); rain.position.y = -((now / 50) % 6); }
    while (acc >= STEP) { car.update(keys, STEP); traffic(STEP, car.mesh.position); world.timestep = STEP; world.step(); acc -= STEP; }
    car.sync();
    const p = car.mesh.position;
    const q = car.mesh.quaternion;
    if (view) {
      // 1 = driver seat, 2 = bonnet
      const eye = view === 1 ? car.seat.clone() : new THREE.Vector3(0, 1.0, 0.75);
      camera.position.copy(eye).applyQuaternion(q).add(p);
      camera.lookAt(look.set(Math.sin(orbit) * 10, -1, Math.cos(orbit) * 10).add(eye).applyQuaternion(q).add(p));
    } else {
      look.copy(p).setY(p.y + 0.9);
      camPos.set(Math.sin(orbit) * -6.4, 0, Math.cos(orbit) * -6.4).applyQuaternion(q).add(p).setY(p.y + 2.3);
      // pull the camera in front of any wall between it and the car
      const dir = camPos.clone().sub(look), dist = dir.length();
      dir.divideScalar(dist);
      const hit = world.castRay(new RAPIER.Ray(look, dir), dist, true, undefined, undefined, undefined, car.body);
      if (hit) camPos.copy(look).addScaledVector(dir, Math.max(1, hit.timeOfImpact - 0.3));
      camera.position.lerp(camPos, 1 - Math.exp(-7 * frame));
      camera.lookAt(look);
    }
    const nearest = night ? [...spawn.lamps].sort((x, y) => x.distanceToSquared(p) - y.distanceToSquared(p)) : [];
    lampLights.forEach((l, i) => { l.intensity = nearest[i] ? 45 : 0; if (nearest[i]) l.position.copy(nearest[i]); });
    sun.position.copy(gfx!.sunDir).multiplyScalar(90).add(p);
    sun.target.position.copy(p);
    $('speed').textContent = car.kmh.toFixed(0);
    $('rpm').textContent = `${car.rpm.toFixed(0)} rpm`;
    $('fuelText').textContent = `${vehicle.name} · Fuel ${car.fuel.toFixed(1)} of ${car.tank} L`;
    ($('fuel') as HTMLMeterElement).value = car.fuel / car.tank;
    $('msg').textContent = car.fuel <= 0 ? 'Fuel khatam. Press F for emergency fuel, or refuel in the Garage.' : help;
    gfx!.composer.render();
  });
}
showMenu(save => start(save).catch((e: Error) => { document.body.classList.add('driving'); $('msg').textContent = e.message; }));
void load;
