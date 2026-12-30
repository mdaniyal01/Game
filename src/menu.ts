import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { load, LOCKED, newLook, PLACES, Save, store, VEHICLES } from './data';
import { applyLook } from './look';
import { previewCar } from './assets';
import { buildShowroom } from './showroom';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const pkr = (n: number) => 'Rs ' + Math.round(n).toLocaleString('en-PK');
const PRICES = { paint: 45000, rim: 60000, tint: 8000, spoiler: 90000, plate: 5000 };

export function showMenu(onEnter: (s: Save) => void) {
  const s = load();
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true;
  document.body.prepend(renderer.domElement);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0a1512); scene.fog = new THREE.Fog(0x0a1512, 16, 40);
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 60);
  camera.position.set(4.6, 1.7, 4.8);
  const orbit = new OrbitControls(camera, renderer.domElement);
  Object.assign(orbit, { enablePan: false, minDistance: 3.5, maxDistance: 10, maxPolarAngle: 1.5, autoRotate: true, autoRotateSpeed: 0.8 });
  orbit.target.set(0, 0.3, 0);
  buildShowroom(scene);
  const key = new THREE.SpotLight(0xffe8c4, 60, 20, 0.7, 0.8); key.position.set(3, 6, 3); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  scene.add(key);
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { samples: 4, type: THREE.HalfFloatType }));
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.35, 0.4, 1.1));
  composer.addPass(new OutputPass());
  addEventListener('resize', resize); resize();
  function resize() { camera.aspect = innerWidth / innerHeight; if (innerWidth > 700) camera.setViewOffset(innerWidth, innerHeight, -200, 0, innerWidth, innerHeight); else camera.clearViewOffset(); camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); }
  renderer.setAnimationLoop(() => { orbit.update(); composer.render(); });

  const ui = document.createElement('div'); ui.id = 'menu'; document.body.append(ui);
  let shown = s.active || 'hatch', model: THREE.Object3D | undefined, token = 0;
  const car = () => VEHICLES.find(v => v.id === shown)!;
  const look = () => s.owned[shown]?.look ?? newLook();
  async function show(id: string) {
    shown = id; const t = ++token;
    if (model) scene.remove(model);
    model = undefined;
    const next = await previewCar(id);
    if (t !== token) return;
    model = next; applyLook(model, look()); scene.add(model);
  }
  const btn = (label: string, fn: () => void, off = false) => { const b = document.createElement('button'); b.textContent = label; b.disabled = off; b.onclick = fn; return b; };
  function page(title: string, ...items: (Node | string)[]) {
    const h = document.createElement('h1'); h.textContent = title;
    ui.replaceChildren(h, ...items, ...(title === 'PROJECT LAHORE' ? [] : [btn('Back', home)]), Object.assign(document.createElement('small'), { textContent: `Balance ${pkr(s.money)}` }));
  }
  const row = (label: string, ...items: Node[]) => { const d = document.createElement('div'); d.className = 'row'; d.append(label, ...items); return d; };
  const home = () => page('PROJECT LAHORE', btn('Start game', setup), btn('Garage', garage), btn('Vehicle collection', collection), btn('Customize vehicle', customize, !s.owned[s.active]), btn('Settings', settings));
  const views = () => row('View', ...([['Front', 0, 6], ['Side', 6, 0], ['Rear', 0, -6]] as const).map(([n, x, z]) => btn(n, () => { orbit.autoRotate = false; camera.position.set(x, 1.3, z); })));

  function collection() {
    const v = car(), own = !!s.owned[v.id];
    const locked = document.createElement('details');
    locked.innerHTML = `<summary>${LOCKED.length} locked (3D model needed)</summary>${LOCKED.join(', ')}`;
    page('Showroom', row('', ...VEHICLES.map(x => btn(x.name, () => { show(x.id); collection(); }, x.id === shown))),
      Object.assign(document.createElement('p'), { textContent: `${v.cat} · ${pkr(v.price)} · ${v.hp} hp · ${v.nm} Nm · ${v.spec.topKmh} km/h · 0–100 in ${v.accel} s · ${v.spec.tank} L tank · ${v.handling} handling` }),
      views(),
      own ? btn(s.active === v.id ? 'Selected' : 'Select', () => { s.active = v.id; store(s); collection(); }, s.active === v.id)
        : btn(`Buy for ${pkr(v.price)}`, () => { s.money -= v.price; s.owned[v.id] = { look: newLook(), fuel: v.spec.tank }; s.active = v.id; store(s); collection(); }, s.money < v.price),
      locked);
  }
  function garage() {
    const list = VEHICLES.filter(v => s.owned[v.id]).map(v => {
      const o = s.owned[v.id], cost = Math.ceil((v.spec.tank - o.fuel) * 275);
      return row(`${v.name}: fuel ${o.fuel.toFixed(1)}/${v.spec.tank} L `,
        btn('Select', () => { s.active = v.id; store(s); show(v.id); garage(); }, s.active === v.id),
        btn(`Refuel ${pkr(cost)}`, () => { s.money -= cost; o.fuel = v.spec.tank; store(s); garage(); }, cost < 1 || s.money < cost),
        btn(`Sell ${pkr(v.price * 0.6)}`, () => { s.money += v.price * 0.6; delete s.owned[v.id]; if (s.active === v.id) s.active = Object.keys(s.owned)[0] ?? ''; store(s); garage(); }));
    });
    page('Garage', ...(list.length ? list : ['No cars yet. Buy one in Vehicle collection.']));
  }
  function customize() {
    if (shown !== s.active) show(s.active);
    const o = s.owned[s.active];
    const buy = (k: keyof typeof PRICES, value: never) => {
      if (o.look[k] === value || s.money < PRICES[k]) return;
      s.money -= PRICES[k]; (o.look[k] as never) = value; store(s); if (model) applyLook(model, o.look); customize();
    };
    const picker = Object.assign(document.createElement('input'), { type: 'color', value: o.look.paint });
    picker.onchange = () => buy('paint', picker.value as never);
    const plate = Object.assign(document.createElement('input'), { value: o.look.plate, maxLength: 10 });
    plate.onchange = () => buy('plate', plate.value.toUpperCase() as never);
    const opts = (k: keyof typeof PRICES, list: [string, unknown][]) => list.map(([n, v]) => btn(n, () => buy(k, v as never), o.look[k] === v));
    page('Customize',
      row(`Paint ${pkr(PRICES.paint)}`, ...opts('paint', [['Black', '#101010'], ['White', '#ececec'], ['Red', '#8a1520'], ['Blue', '#14396e'], ['Silver', '#b8bcc0'], ['Grey', '#55595e']]), picker),
      row(`Rim finish ${pkr(PRICES.rim)}`, ...opts('rim', [['Silver', '#d4d7db'], ['Black', '#1a1a1a'], ['Gold', '#c9a24a']])),
      row(`Window tint ${pkr(PRICES.tint)}`, ...opts('tint', [['None', 0], ['Light', 0.3], ['Dark', 0.8]])),
      row(`Spoiler ${pkr(PRICES.spoiler)}`, ...opts('spoiler', [['Off', false], ['Wing', true]])),
      row(`Number plate ${pkr(PRICES.plate)}`, plate), views());
  }
  function choice(label: string, list: string[], value: string, set: (v: string) => void) {
    const sel = document.createElement('select');
    list.forEach(v => sel.add(new Option(v, v, false, v === value)));
    sel.onchange = () => { set(sel.value); store(s); };
    return row(label, sel);
  }
  function setup() {
    const u = s.setup;
    page('Game setup',
      choice('Location', Object.keys(PLACES), u.place, v => u.place = v),
      choice('Time', ['Morning', 'Afternoon', 'Evening', 'Night'], u.time, v => u.time = v),
      choice('Weather', ['Sunny', 'Cloudy', 'Rainy', 'Foggy'], u.weather, v => u.weather = v),
      choice('Camera', ['Third person', 'First person'], u.camera, v => u.camera = v),
      s.owned[s.active] ? '' : 'Buy a car first.',
      btn('ENTER LAHORE', () => { renderer.setAnimationLoop(null); removeEventListener('resize', resize); orbit.dispose(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove(); ui.remove(); onEnter(s); }, !s.owned[s.active]));
  }
  const settings = () => page('Settings', choice('Graphics', ['High', 'Performance'], s.quality, v => s.quality = v), btn('Reset save data', () => { localStorage.clear(); location.reload(); }));

  location.hash === '#garage' ? garage() : home();
  show(shown);
}
