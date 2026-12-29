import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { buildMap } from './map';
import { Car } from './vehicle';

const $ = (id: string) => document.getElementById(id)!;

async function start() {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xbfd3dc);
  scene.fog = new THREE.Fog(0xbfd3dc, 120, 480);
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 1000);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  document.body.prepend(renderer.domElement);
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

  scene.add(new THREE.HemisphereLight(0xdcecff, 0x8a7456, 1.4));
  const sun = new THREE.DirectionalLight(0xffe2b5, 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, far: 250 });
  scene.add(sun, sun.target);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.MeshStandardMaterial({ color: 0x9b8b6c, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  world.createCollider(RAPIER.ColliderDesc.cuboid(800, 1, 800).setTranslation(0, -1, 0));

  const spawn = await buildMap(scene, world);
  const car = new Car(scene, world);
  const reset = () => car.reset(spawn.x, spawn.z, spawn.yaw);
  reset();
  const help = 'Liberty Market, Gulberg. W/S drive and brake, A/D steer, Space handbrake, R reset.';
  $('msg').textContent = help;

  const keys = new Set<string>();
  addEventListener('keydown', e => {
    keys.add(e.code);
    if (e.code === 'KeyR') reset();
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
    while (acc >= STEP) { car.update(keys, STEP); world.timestep = STEP; world.step(); acc -= STEP; }
    car.sync();
    const p = car.mesh.position;
    camPos.set(0, 2.6, -7).applyQuaternion(car.mesh.quaternion).add(p);
    camPos.y = p.y + 2.6;
    camera.position.lerp(camPos, 1 - Math.exp(-6 * frame));
    camera.lookAt(look.copy(p).setY(p.y + 0.8));
    sun.position.set(p.x + 40, 70, p.z + 30);
    sun.target.position.copy(p);
    $('speed').textContent = car.kmh.toFixed(0);
    $('rpm').textContent = `${car.rpm.toFixed(0)} rpm`;
    $('fuelText').textContent = `Fuel ${car.fuel.toFixed(1)} of ${car.tank} L`;
    ($('fuel') as HTMLMeterElement).value = car.fuel / car.tank;
    $('msg').textContent = car.fuel <= 0 ? 'Fuel khatam. Press F for emergency fuel.' : help;
    renderer.render(scene, camera);
  });
}
start().catch((e: Error) => { $('msg').textContent = e.message; });
