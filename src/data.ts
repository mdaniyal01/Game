// Game values are balance numbers, not manufacturer specifications.
export type Spec = { mass: number; force: number; brake: number; topKmh: number; tank: number; idleLps: number; litresPerKm: number };
export type Vehicle = { id: string; name: string; cat: string; price: number; hp: number; nm: number; accel: number; handling: string; spec: Spec };
const base = { mass: 800, brake: 18, idleLps: 0.00018 };
export const VEHICLES: Vehicle[] = [
  { id: 'hatch', name: 'Lahore Hatch (basic model)', cat: 'Hatchbacks', price: 2300000, hp: 67, nm: 90, accel: 14, handling: 'Nimble', spec: { ...base, force: 1200, topKmh: 140, tank: 27, litresPerKm: 0.055 } },
  { id: 'concept', name: 'Khronos Concept GT', cat: 'Sports Cars', price: 9000000, hp: 250, nm: 330, accel: 7, handling: 'Sharp', spec: { ...base, force: 2300, topKmh: 220, tank: 55, litresPerKm: 0.11 } },
];
// no licensed 3D model yet, so these cannot be bought
export const LOCKED = ['Suzuki Alto', 'Suzuki Cultus', 'Suzuki Swift', 'Toyota Corolla', 'Toyota Yaris', 'Honda City', 'Honda Civic', 'Toyota Fortuner', 'Haval H6', 'Kia Sportage', 'Hyundai Tucson', 'Mercedes-Benz', 'BMW', 'Porsche', 'Lamborghini', 'Ferrari'];
export const PLACES: Record<string, [number, number]> = { 'Liberty Market': [31.5102, 74.3441], 'Gulberg Main Boulevard': [31.5204, 74.3487], 'Johar Town': [31.4697, 74.2728], 'Model Town': [31.4834, 74.3265], DHA: [31.475, 74.378], 'Canal Road': [31.52, 74.333] };
export type Look = { paint: string; rim: string; tint: number; spoiler: boolean; plate: string };
export type Owned = { look: Look; fuel: number };
export type Save = { money: number; active: string; owned: Record<string, Owned>; setup: { place: string; time: string; weather: string; camera: string }; quality: string };
export const newLook = (): Look => ({ paint: '#8a1520', rim: '#d4d7db', tint: 0.3, spoiler: false, plate: 'LEA 2026' });
const KEY = 'lahore-save-v1';
export function load(): Save {
  const fresh: Save = { money: 12000000, active: '', owned: {}, setup: { place: 'Liberty Market', time: 'Afternoon', weather: 'Sunny', camera: 'Third person' }, quality: 'High' };
  try { return { ...fresh, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return fresh; }
}
export const store = (s: Save) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } };
