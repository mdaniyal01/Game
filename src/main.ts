import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { buildMap } from './map';
import { Car } from './vehicle';
import { loadCarModel } from './assets';
import { addTraffic } from './life';
import { noise, setup, tex } from './gfx';

const $ = (id: string) => document.getElementById(id)!;

async function start() {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 1000);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  document.body.prepend(renderer.domElement);
  let gfx: ReturnType<typeof setup> | undefined;
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); gfx?.composer.setSize(innerWidth, innerHeight); });

  gfx = setup(renderer, scene, camera);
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
  await loadCarModel(car).catch(e => console.error('Car model failed, using simple body', e));
  const traffic = addTraffic(scene, world, spawn.roads, spawn);
  // a small pool of real lights follows the nearest streetlamps
  const lampLights = Array.from({ length: 6 }, () => new THREE.PointLight(0xffc478, 0, 22, 1.6));
  scene.add(...lampLights);
  let night = false, view = 0, orbit = 0, drag = false;
  renderer.domElement.addEventListener('pointerdown', () => drag = true);
  addEventListener('pointerup', () => drag = false);
  addEventListener('pointermove', e => { if (drag) orbit -= e.movementX * 0.006; });
  const reset = () => car.reset(spawn.x, spawn.z, spawn.yaw);
  reset();
  const help = 'Liberty Market, Gulberg. W/S drive and brake, A/D steer, Space handbrake, R reset, C camera, N night.';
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

  const STEP = 1 / 60;
  let last = performance.now(), acc = 0;
  const camPos = new THREE.Vector3(), look = new THREE.Vector3();
  renderer.setAnimationLoop(now => {
    const frame = Math.min((now - last) / 1000, 0.1);
    last = now; acc += frame;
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
    $('fuelText').textContent = `Fuel ${car.fuel.toFixed(1)} of ${car.tank} L`;
    ($('fuel') as HTMLMeterElement).value = car.fuel / car.tank;
    $('msg').textContent = car.fuel <= 0 ? 'Fuel khatam. Press F for emergency fuel.' : help;
    gfx!.composer.render();
  });
}
start().catch((e: Error) => { $('msg').textContent = e.message; });
