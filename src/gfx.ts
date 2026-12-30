import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { hdr } from './pbr';

let seed = 7;
export const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

export function tex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
export function noise(g: CanvasRenderingContext2D, base: string, n: number) {
  g.fillStyle = base; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  for (let i = 0; i < n; i++) {
    g.fillStyle = rand() > 0.5 ? '#ffffff14' : '#00000024';
    g.fillRect(rand() * g.canvas.width, rand() * g.canvas.height, 2, 2);
  }
}
// one bay (4 m x 3.2 m) with a window, frame, grille and sill
export const windowGlow = () => tex(256, 256, g => { g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#8a6a34'; g.fillRect(62, 60, 66, 130); });
export const facade = (wall: string, brick = false) => tex(256, 256, g => {
  noise(g, wall, 2500);
  if (brick) { g.fillStyle = '#d9c9b055'; for (let y = 0; y < 256; y += 16) { g.fillRect(0, y, 256, 2); for (let x = y % 32; x < 256; x += 32) g.fillRect(x, y, 2, 16); } }
  g.fillStyle = '#e9e2d0'; g.fillRect(52, 50, 152, 150);
  const gr = g.createLinearGradient(60, 60, 200, 190);
  gr.addColorStop(0, '#6f93a6'); gr.addColorStop(1, '#14222b');
  g.fillStyle = gr; g.fillRect(62, 60, 132, 130);
  g.fillStyle = '#2b2b2b'; for (let x = 62; x <= 194; x += 33) g.fillRect(x, 60, 3, 130);
  g.fillStyle = '#00000055'; g.fillRect(46, 200, 164, 10); g.fillRect(0, 248, 256, 8);
});
// invented shop names, not real businesses
export const shop = (name: string, urdu: string, color: string) => tex(512, 256, g => {
  noise(g, '#8d8678', 2000);
  g.fillStyle = color; g.fillRect(8, 6, 496, 76);
  g.fillStyle = '#fff'; g.textAlign = 'center';
  g.font = 'bold 34px sans-serif'; g.fillText(name, 256, 42);
  g.font = '28px serif'; g.fillText(urdu, 256, 74);
  g.fillStyle = '#182830'; g.fillRect(30, 96, 300, 160); g.fillRect(360, 96, 120, 160);
  g.fillStyle = '#ffd98a66'; g.fillRect(40, 150, 280, 100);
  g.fillStyle = '#c9c5bb'; for (let x = 30; x <= 330; x += 100) g.fillRect(x, 96, 5, 160);
});

export function setup(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, elevation = 45, warm = 0xffdcaa) {
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elevation), 0.8);
  const sky = new Sky(); sky.scale.setScalar(900);
  const u = sky.material.uniforms;
  u.turbidity.value = 6; u.rayleigh.value = 1.4; u.mieCoefficient.value = 0.006; u.sunPosition.value.copy(sunDir);
  const env = new THREE.Scene(); env.add(sky);
  const skyEnv = new THREE.PMREMGenerator(renderer).fromScene(env, 0, 0.1, 1000).texture;
  scene.environment = skyEnv;
  let dayEnv: THREE.Texture = skyEnv, nightEnv: THREE.Texture = skyEnv;
  hdr(elevation < 15 ? 'evening' : 'day').then(t => { dayEnv = t; if (!night) scene.environment = t; });
  hdr('night').then(t => { nightEnv = t; if (night) scene.environment = t; });
  scene.add(sky);
  scene.fog = new THREE.FogExp2(0xc8c3b4, 0.0035);
  const hemi = new THREE.HemisphereLight(0xcfe2ff, 0x7a6248, 0.5);
  const sun = new THREE.DirectionalLight(warm, 2.6);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, far: 260 });
  scene.add(hemi, sun, sun.target);

  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(size.x, size.y, { samples: 4, type: THREE.HalfFloatType }));
  composer.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, innerWidth, innerHeight);
  ao.updateGtaoMaterial({ radius: 0.8 });
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.15, 0.4, 0.95);
  composer.addPass(ao); composer.addPass(bloom); composer.addPass(new OutputPass());
  renderer.toneMappingExposure = 0.85;

  let night = false;
  return {
    composer, sun, sunDir,
    toggleNight() {
      night = !night;
      scene.environment = night ? nightEnv : dayEnv;
      sky.visible = !night;
      scene.background = night ? new THREE.Color(0x070b16) : null;
      (scene.fog as THREE.FogExp2).color.set(night ? 0x070b16 : 0xc8c3b4);
      scene.environmentIntensity = night ? 0.9 : 0.8;
      sun.intensity = night ? 0.15 : 2.6; hemi.intensity = night ? 1.1 : 0.5;
      bloom.strength = night ? 0.45 : 0.15; bloom.threshold = night ? 0.7 : 0.95;
      renderer.toneMappingExposure = night ? 0.9 : 0.85;
      return night;
    },
  };
}
