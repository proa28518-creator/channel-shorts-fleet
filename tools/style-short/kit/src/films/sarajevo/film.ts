// Sarajevo, 28 June 1914: "one small mistake set the whole world on fire" — the wrong turn that started WWI.
// 32 shots locked to the user's Arabic voiceover (words.json, verbatim). Machinery follows films/starter/film.ts
// (Shot, join, frame, the adaptive shutter); the world, cast and effects come from ./world.ts. Directing notes:
// the hook IS the wrong turn (frame 1, camera already moving); Princip is planted at his corner long before he
// matters; the audience sees the stopped car land in front of him before he does; the final shot returns to the
// hook's framing. No gore: the killings are two flashes, two slumps and a frozen street.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { Actor, Pose } from '../../engine/cast';
import { Sky } from '../../engine/sky';
import { easeInOutCubic, easeInOutSine, easeOutCubic, lerp, noise1, remap, smoothstep } from '../../engine/util';
import { Word } from '../../types';
import {
  BOMB_SPOT, CAR_STOP, CAST_SPECS, CastName, EXTRA_SPECS, GROCER_DOOR, HOSPITAL_MARK, MOON_SKY,
  PRINCIP_MARK, SHOP_FRONT, BombFx, MuzzleFlash, WarSmoke, World, buildBombFx, buildMuzzleFlash,
  buildWarSmoke, buildWorld, placeCar, seatWorld,
} from './world';
import { EnvKind, HOSPITAL, Look, LOOKS, MORNING, Mode, skyLight, TRIM } from './looks';
import words from './words.json';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const clampN = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const D = 9 / 30; // a dissolve's length: 9 frames
/** fov is vertical, in degrees. A 9x16 frame is 0.56 as wide as it is tall: line things up in depth, not side by side. */
export interface Cam { pos: THREE.Vector3; tgt: THREE.Vector3; fov?: number; roll?: number }

// ---------------------------------------------------------------- shots
export interface Shot {
  id: string;
  a: number;
  b: number;
  dissolve?: boolean;
  look: Look;
  cam: (t: number) => Cam;
  act?: (t: number, f: Film) => void;
  blur?: number;
  shutter?: number;
  shutterMax?: number;
  grade?: (t: number) => Partial<Grade>;
  aperture?: number;
  hand?: number;
  focus?: (t: number) => number;
  part?: (t: number) => Shot;
  mix?: (t: number) => { A: Shot; B: Shot; k: number } | null;
}

// ---------------------------------------------------------------- joins (copied from the starter, verbatim machinery)
function join(A: Shot, B: Shot, at: number, blend = 0.9, lift = 0, turn = false): Shot {
  const cam = (t: number): Cam => {
    if (t <= at - blend / 2) return A.cam(t);
    if (t >= at + blend / 2) return B.cam(t);
    const k = easeInOutCubic(remap(t, at - blend / 2, at + blend / 2));
    const ca = A.cam(t);
    const cb = B.cam(t);
    const pos = ca.pos.clone().lerp(cb.pos, k);
    pos.y += lift * Math.sin(Math.PI * k);
    const da = ca.tgt.clone().sub(ca.pos);
    const db = cb.tgt.clone().sub(cb.pos);
    let tgt = ca.tgt.clone().lerp(cb.tgt, k);
    if (turn && da.angleTo(db) > 1.75) {
      const la = da.length();
      const lb = db.length();
      const ya = Math.atan2(da.x, da.z);
      let dy = Math.atan2(db.x, db.z) - ya;
      while (dy > Math.PI) dy -= 2 * Math.PI;
      while (dy < -Math.PI) dy += 2 * Math.PI;
      const yaw = ya + dy * k;
      const pitch = lerp(Math.asin(da.y / la), Math.asin(db.y / lb), k);
      tgt = pos.clone().add(V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(lerp(la, lb, k)));
    }
    return { pos, tgt, fov: lerp(ca.fov ?? 50, cb.fov ?? 50, k), roll: lerp(ca.roll ?? 0, cb.roll ?? 0, k) };
  };
  const mix = (t: number): { A: Shot; B: Shot; k: number } | null => {
    if (Math.abs(t - at) < blend / 2) return { A, B, k: easeInOutCubic(remap(t, at - blend / 2, at + blend / 2)) };
    const x = t < at ? A : B;
    return x.mix ? x.mix(t) : null;
  };
  const part = (t: number): Shot => {
    const x = t < at ? A : B;
    return x.part ? x.part(t) : x;
  };
  return { ...A, id: `${A.id} + ${B.id}`, b: B.b, dissolve: A.dissolve, cam, part, mix, blur: Math.max(A.blur ?? 2, B.blur ?? 2, 3) };
}
function joinAt(L: Shot[], id: string, at: number, blend = 0.9, lift = 0, turn = false) {
  const i = L.findIndex((x) => x.id.startsWith(id));
  if (i < 0 || i + 1 >= L.length) throw new Error(`sarajevo: no shot "${id}" with a shot after it to join`);
  L.splice(i, 2, join(L[i], L[i + 1], at, blend, lift, turn));
}

// ---------------------------------------------------------------- camera helpers (starter's, verbatim)
function move(t: number, a: number, b: number, p0: THREE.Vector3, p1: THREE.Vector3, ease = easeInOutCubic) {
  return p0.clone().lerp(p1, ease(remap(t, a, b)));
}
function drift(p: THREE.Vector3, t: number, k = 1) {
  return p.clone().add(V(noise1(t * 0.6, 11) * 0.03 * k, noise1(t * 0.5, 12) * 0.02 * k, noise1(t * 0.55, 13) * 0.03 * k));
}
function handheld(c: Cam, t: number, k = 1) {
  const d = c.pos.distanceTo(c.tgt);
  const a = 0.006 * k;
  const yaw = (noise1(t * 2.4, 21) + 0.6 * noise1(t * 5.5, 22)) * a;
  const pitch = (noise1(t * 2.2, 23) + 0.6 * noise1(t * 4.7, 24)) * a * 0.8;
  const fw = c.tgt.clone().sub(c.pos).normalize();
  const r = fw.clone().cross(V(0, 1, 0)).normalize();
  const u = r.clone().cross(fw).normalize();
  c.tgt = c.tgt.clone().addScaledVector(r, yaw * d).addScaledVector(u, pitch * d);
  c.roll = (c.roll ?? 0) + noise1(t * 1.2, 25) * 0.005 * k;
  return c;
}

// ---------------------------------------------------------------- the word times we cut on
const WORDS = words as Word[];
function at(w: string, n = 0) {
  const hit = WORDS.filter((x) => x.w === w)[n];
  if (!hit) throw new Error(`sarajevo: "${w}" (#${n}) is not in words.json: update W in film.ts`);
  return hit.s;
}
const W = {
  open: 0,
  date: at('28'),
  city: at('مدينة'),
  duke: at('الأرشيدوق'),
  ride: at('ركب'),
  visit: at('في', 1),
  bomb: at('واحد', 1),
  but: at('بس'),
  survived: at('ونجا'),
  carryOn: at('راح'),
  hospital: at('وراح'),
  returning: at('وهو'),
  driverErr: at('السواق'),
  instead: at('بدل'),
  entered: at('دخل'),
  wrongStreet: at('الشارع'),
  noticed: at('واكتشف'),
  coincidence: at('والصدفة'),
  princip: at('جافريلو'),
  standing: at('كان', 1),
  gaveUp: at('وكان'),
  found: at('لقى'),
  drew: at('طلع'),
  shots: at('رصاصتين'),
  first: at('الأولى'),
  died: at('ماتوا'),
  theMistake: at('الغلطة', 1),
  austria: at('النمسا', 1),
  alliances: at('والتحالفات'),
  war: at('وبدأت'),
  twenty: at('20'),
  final: at('غلطة', 1),
  end: WORDS[WORDS.length - 1].e + 1.05, // the last shot holds after the last word (the house style's held ending)
};
export const DURATION = W.end;

// ---------------------------------------------------------------- the car's day: one keyframed path for the whole film
// [t, x, z, heading] — the hook (0–4.66) is a flash-forward of the turn itself; the story then restarts down the
// quay. The two jumps (to the hospital and back) sit inside dissolves. Heading: 0 = north (+z), π/2 = east (+x).
const PATH: [number, number, number, number][] = [
  [0.0, 1.8, -7.0, 0], [2.2, 2.4, -1.8, 0], [3.6, 4.6, 0.4, 0.9], [4.66, 7.4, 0.8, Math.PI / 2],
  [8.14, 1.8, -30.0, 0], [11.9, 1.8, -29.2, 0], [13.5, 1.8, -26.5, 0], [15.45, 1.8, -20.5, 0],
  [16.6, 1.8, -15.6, 0], [17.6, 1.8, -12.4, 0], [19.3, 1.8, -9.0, 0], [20.5, 1.8, -6.0, 0],
  [21.3, 1.8, -3.5, 0], [21.45, 2.4, 33.0, 0], [23.2, 2.4, 33.0, 0], [23.55, 1.9, 26.0, Math.PI],
  [24.62, 1.9, 15.0, Math.PI], [26.22, 1.9, 5.5, Math.PI], [27.53, 2.7, 1.0, Math.PI * 0.8],
  [28.99, 5.6, 0.7, Math.PI / 2], [30.08, 7.3, 0.8, Math.PI / 2], [31.2, 8.0, 0.8, Math.PI / 2],
  [32.61, 7.5, 0.8, Math.PI / 2], [65.4, 7.5, 0.8, Math.PI / 2],
];
function carPose(t: number): { pos: THREE.Vector3; heading: number } {
  if (t <= PATH[0][0]) return { pos: V(PATH[0][1], 0, PATH[0][2]), heading: PATH[0][3] };
  for (let i = 0; i < PATH.length - 1; i++) {
    const [t0, x0, z0, h0] = PATH[i];
    const [t1, x1, z1, h1] = PATH[i + 1];
    if (t > t1) continue;
    const k = smoothstep(t0, t1, t);
    let dh = h1 - h0;
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    return { pos: V(lerp(x0, x1, k), 0, lerp(z0, z1, k)), heading: h0 + dh * k };
  }
  const L = PATH[PATH.length - 1];
  return { pos: V(L[1], 0, L[2]), heading: L[3] };
}
/** Signed distance travelled along the path up to t (a lookup table: the wheels and the bomb timing read it). */
const DIST: number[] = (() => {
  const out = [0];
  let prev = carPose(0).pos;
  for (let i = 1; i <= 3300; i++) {
    const t = (i / 3300) * 66;
    const p = carPose(t).pos;
    const h = carPose(t).heading;
    const d = p.clone().sub(prev);
    out.push(out[i - 1] + d.length() * Math.sign(d.x * Math.sin(h) + d.z * Math.cos(h) || 1));
    prev = p;
  }
  return out;
})();
function distAt(t: number) {
  const i = clampN((t / 66) * 3300, 0, 3300);
  const i0 = Math.floor(i);
  return lerp(DIST[i0], DIST[Math.min(3300, i0 + 1)], i - i0);
}
/** Princip's feet at t: at his mark, walks away in despair, stops, steps in to two metres. */
function principPos(t: number): THREE.Vector3 {
  const away = V(9.9, 0, 3.7);
  const stepIn = V(7.15, 0, 2.0);
  if (t < W.gaveUp) return PRINCIP_MARK.clone();
  if (t < W.gaveUp + 1.3) return PRINCIP_MARK.clone().lerp(away, easeInOutSine(remap(t, W.gaveUp, W.gaveUp + 1.3)));
  if (t < W.found) return away.clone();
  if (t < W.found + 1.9) return away.clone().lerp(stepIn, easeInOutSine(remap(t, W.found, W.found + 1.9)));
  return stepIn.clone();
}
const SHOT_TIMES = [at('وضرب') + 0.14, at('رصاصتين') + 0.3]; // the two pistol cracks
const BOMB_T = 17.55; // the bomb goes off behind the car (word: وانفجرت)

type Who = CastName | 'x0' | 'x1' | 'x2' | 'x3' | 'x4' | 'x5' | 'x6' | 'x7';

// ---------------------------------------------------------------- the shot list
function shots(world: World): Shot[] {
  const seats = world.car.seats;
  const rot = (v: THREE.Vector3, h: number) => V(v.x * Math.cos(h) + v.z * Math.sin(h), v.y, -v.x * Math.sin(h) + v.z * Math.cos(h));
  /** A seat's world position at t, from the path alone (cameras run before the car is placed for this frame). */
  const seatAt = (seat: keyof typeof seats, t: number) => {
    const cp = carPose(t);
    return cp.pos.clone().add(rot(seats[seat], cp.heading));
  };
  const carTgt = (t: number, y = 0.85) => carPose(t).pos.clone().add(V(0, y, 0));
  const bombPos = (t: number) => {
    if (t < W.bomb + 0.55) return V(3.3, 1.55, -17.6);
    const k = remap(t, W.bomb + 0.55, BOMB_T);
    const p = V(3.3, 1.6, -17.6).lerp(BOMB_SPOT, k);
    p.y += Math.sin(k * Math.PI) * 1.7;
    return p;
  };
  const quayCrowd = (f: Film, t: number, mood: 'wave' | 'duck' | 'calm') => {
    const spots: [Who, number, number][] = [['x0', 4.6, -23], ['x1', 4.7, -18.5], ['x2', 4.6, -11], ['x3', 4.7, -7.5], ['x7', 4.9, -2.8]];
    spots.forEach(([who, x, z], i) => {
      if (mood === 'wave') f.put(who, V(x, 0, z), { face: i % 2 ? 'laugh' : 'neutral', arms: i % 2 ? 'fan' : 'up', turn: -0.4 });
      else if (mood === 'duck') f.put(who, V(x, 0, z), { face: 'shock', arms: t > BOMB_T && t < BOMB_T + 1.1 ? 'flail' : 'down', turn: -0.4 });
      else f.put(who, V(x, 0, z), { face: 'neutral', arms: 'down', turn: -0.4 });
    });
  };
  const cornerCrowd = (f: Film, t: number, mood: 'calm' | 'frozen') => {
    const fr = mood === 'frozen';
    f.put('x4', V(5.4, 0, 4.35), { face: fr ? 'worried' : 'neutral', arms: 'down', turn: 0.5 });
    f.put('x5', V(10.1, 0, 4.45), { face: fr ? 'worried' : 'neutral', arms: fr ? 'down' : 'hips', turn: -0.5 });
    f.put('grocer', GROCER_DOOR.clone(), { face: fr ? 'worried' : 'neutral', arms: 'cross', turn: 0.3 });
  };
  const M = MORNING;
  const S: Shot[] = [
    {
      // HOOK: the wrong turn itself, frame 1, camera already moving — the car swings under the FRANZ JOSEPH sign
      id: 'hook: the wrong turn, flash-forward', a: W.open, b: W.date, look: M, hand: 0.5,
      cam: (t) => ({ pos: move(t, W.open, W.date, V(5.9, 1.32, 5.3), V(5.5, 1.27, 4.7)), tgt: carTgt(t, 0.85), fov: 46 }),
      act: (t, f) => f.stage(t),
    },
    {
      // every number is a macro insert: the calendar page
      id: 'insert: 28 June 1914', a: W.date, b: W.city, look: M, aperture: 2.5, hand: 0.3,
      cam: (t) => ({ pos: move(t, W.date, W.city, V(3.2, 1.95, 5.9), V(3.55, 1.95, 5.9), easeInOutSine), tgt: V(5.42, 1.95, 5.9), fov: 42 }),
      act: (t, f) => f.stage(t),
    },
    {
      // new place: the wide establish
      id: 'wide: Sarajevo morning', a: W.city, b: W.duke, look: M, hand: 0.4,
      cam: (t) => ({ pos: move(t, W.city, W.duke, V(-6.5, 4.6, -25), V(-4.5, 3.2, -20), easeInOutSine), tgt: V(3.5, 1.0, -13), fov: 55 }),
      act: (t, f) => { f.stage(t); quayCrowd(f, t, 'calm'); },
    },
    {
      // the duke, introduced standing by the car: a slow push-in (importance)
      id: 'intro: the Archduke', a: W.duke, b: W.ride, look: M, hand: 0.4,
      cam: (t) => ({ pos: move(t, W.duke, W.ride, V(4.7, 1.6, -26.6), V(4.1, 1.5, -27.5), easeInOutSine), tgt: V(3.05, 1.42, -29.3), fov: 42 }),
      act: (t, f) => {
        f.stage(t, false);
        f.put('duke', V(3.05, 0, -29.3), { face: 'determined', arms: 'hips', turn: 0.25 });
        f.put('aide', V(1.9, 0, -28.4), { face: 'neutral', arms: 'down', turn: 0.4 });
        f.put('sophie', f.seat('sophie'), { face: 'smug', arms: 'down' });
        f.put('driver', f.seat('driver'), { face: 'neutral', arms: 'down' });
      },
    },
    {
      // they ride: a ground track alongside the car as it pulls away
      id: 'track: the open car pulls away', a: W.ride, b: W.visit, look: M, hand: 0.6,
      cam: (t) => { const cp = carPose(t).pos; return { pos: cp.clone().add(V(2.7, 1.05, 1.4)), tgt: cp.clone().add(V(0, 0.95, 0)), fov: 48 }; },
      act: (t, f) => { f.stage(t); quayCrowd(f, t, 'wave'); },
    },
    {
      // the official visit, early morning: the motorcade from the river side, crowd waving
      id: 'wide: the motorcade', a: W.visit, b: W.bomb, look: M, hand: 0.5,
      cam: (t) => { const cp = carPose(t).pos; return { pos: cp.clone().add(V(-3.2, 1.9, 5.5)), tgt: cp.clone().add(V(0, 0.9, 0)), fov: 50 }; },
      act: (t, f) => { f.stage(t); quayCrowd(f, t, 'wave'); },
    },
    {
      // a hand throws a bomb: the camera rides the bomb's arc
      id: 'the bomb is thrown', a: W.bomb, b: W.but, look: M, hand: 0.8,
      cam: (t) => ({ pos: drift(V(3.0, 1.6, -11.2), t), tgt: bombPos(t).add(V(0, 0.2, 0)), fov: 46 }),
      act: (t, f) => {
        f.stage(t); quayCrowd(f, t, 'calm');
        f.put('x6', V(3.3, 0, -17.6), { face: 'angry', arms: 'hammer', armsFrom: 'down', armsK: smoothstep(W.bomb + 0.4, W.bomb + 0.6, t), turn: -0.5 });
      },
    },
    {
      // it falls behind them and goes off: blast blooms between camera and car, the car lurches on
      id: 'the bomb goes off behind', a: W.but, b: W.survived, look: M, hand: 1.1, blur: 3,
      cam: (t) => ({ pos: move(t, W.but, W.survived, V(-3.4, 3.8, -24.5), V(-3.2, 3.6, -23.8), easeInOutSine), tgt: V(1.8, 0.8, -14.0), fov: 52 }),
      act: (t, f) => { f.stage(t); quayCrowd(f, t, 'duck'); f.put('x6', V(3.3, 0, -17.6), { face: 'shock', arms: 'flail', turn: -0.5 }); },
    },
    {
      // he survived: ECU on the duke's face — shock, then defiance
      id: 'ecu: the duke, unhurt', a: W.survived, b: W.carryOn, look: M, aperture: 3.5, shutterMax: 0.25, hand: 0.5,
      cam: (t) => { const s = seatAt('duke', t); return { pos: s.clone().add(V(1.05, 1.3, 0.95)), tgt: s.clone().add(V(0, 1.32, 0)), fov: 38 }; },
      act: (t, f) => {
        f.stage(t, false);
        f.put('duke', f.seat('duke'), { face: t < W.survived + 0.6 ? 'shock' : 'determined', arms: 'down', turn: 0.2 });
        f.put('sophie', f.seat('sophie'), { face: 'worried', arms: 'down' });
        f.put('driver', f.seat('driver'), { face: 'determined', arms: 'down' });
        f.put('aide', f.seat('aide'), { face: 'shock', arms: 'down' });
      },
    },
    {
      // he carries on with his day
      id: 'track: he carries on', a: W.carryOn, b: W.hospital, look: M, hand: 0.5,
      cam: (t) => { const cp = carPose(t).pos; return { pos: cp.clone().add(V(-2.8, 1.7, 4.5)), tgt: cp.clone().add(V(0, 0.9, 0)), fov: 50 }; },
      act: (t, f) => { f.stage(t); quayCrowd(f, t, 'calm'); },
    },
    {
      // a change of place on a dissolve: the hospital visit
      id: 'the hospital visit (dissolve)', a: W.hospital, b: W.returning, look: HOSPITAL, dissolve: true, hand: 0.4,
      cam: (t) => ({ pos: move(t, W.hospital, W.returning, V(0.4, 1.8, 31.6), V(0.7, 1.75, 32.2), easeInOutSine), tgt: V(4.7, 1.35, 36.0), fov: 44 }),
      act: (t, f) => {
        f.stage(t, false);
        f.put('duke', HOSPITAL_MARK.clone().add(V(0, 0, -0.6)), { face: 'neutral', arms: 'raise', armsFrom: 'down', armsK: smoothstep(W.hospital + 0.2, W.hospital + 0.6, t), turn: 0.3 });
        f.put('soldier', V(4.95, 0, 35.5), { face: 'worried', arms: 'down', turn: -0.3 });
        f.put('sophie', f.seat('sophie'), { face: 'neutral', arms: 'down' });
        f.put('driver', f.seat('driver'), { face: 'neutral', arms: 'down' });
        f.put('aide', V(3.3, 0, 33.6), { face: 'neutral', arms: 'down', turn: 0.5 });
      },
    },
    {
      // back on the quay, heading home (dissolve back)
      id: 'returning from the hospital (dissolve)', a: W.returning, b: W.driverErr, look: M, dissolve: true, hand: 0.5,
      cam: (t) => ({ pos: drift(V(-2.5, 2.4, 27), t), tgt: carTgt(t, 0.8), fov: 50 }),
      act: (t, f) => { f.stage(t); quayCrowd(f, t, 'calm'); },
    },
    {
      // the driver errs: CU, the crossroads ahead, his eyes flicking
      id: 'cu: the driver hesitates', a: W.driverErr, b: W.instead, look: M, hand: 0.5,
      cam: (t) => { const cp = carPose(t).pos; return { pos: cp.clone().add(V(1.4, 1.35, -2.6)), tgt: seatAt('driver', t).add(V(0, 0.55, 0)), fov: 40 }; },
      act: (t, f) => {
        f.stage(t, false);
        f.put('driver', f.seat('driver'), { face: 'worried', arms: 'down', look: Math.sin(t * 2.2) * 0.7 });
        f.put('duke', f.seat('duke'), { face: 'neutral', arms: 'down' });
        f.put('sophie', f.seat('sophie'), { face: 'neutral', arms: 'down' });
        f.put('aide', f.seat('aide'), { face: 'neutral', arms: 'down' });
        f.put('princip', principPos(t), { face: 'neutral', arms: 'down', turn: -0.3 });
      },
    },
    {
      // instead of going straight: ECU on the steering wheel as it cranks the wrong way
      id: 'ecu: the wheel turns wrong', a: W.instead, b: W.entered, look: M, aperture: 3, hand: 0.35,
      cam: (t) => {
        const cp = carPose(t);
        const steerW = cp.pos.clone().add(rot(V(0.42, 1.1, 0.2), cp.heading));
        return { pos: cp.pos.clone().add(rot(V(1.7, 1.3, 1.6), cp.heading)), tgt: steerW, fov: 42 };
      },
      act: (t, f) => f.stage(t),
    },
    {
      // he enters Franz Joseph Street: low at the corner as the car swings past the sign
      id: 'low: into Franz Joseph Street', a: W.entered, b: W.wrongStreet, look: M, hand: 0.6,
      cam: (t) => ({ pos: drift(V(6.9, 0.55, 3.95), t), tgt: carTgt(t, 0.7), fov: 54 }),
      act: (t, f) => { f.stage(t); f.put('princip', principPos(t), { face: 'neutral', arms: 'down', turn: -0.4 }); cornerCrowd(f, t, 'calm'); },
    },
    {
      // the wrong street: narrower, quieter, the colour already draining a little
      id: 'the wrong street', a: W.wrongStreet, b: W.noticed, look: M, hand: 0.4,
      grade: () => ({ sat: 0.85 }),
      cam: (t) => ({ pos: drift(V(11.6, 1.35, 0.85), t), tgt: carTgt(t, 0.8), fov: 48 }),
      act: (t, f) => { f.stage(t); cornerCrowd(f, t, 'calm'); },
    },
    {
      // he notices, stops, starts to reverse — with Princip in the frame's edge, watching
      id: 'he stops to reverse', a: W.noticed, b: W.coincidence, look: M, hand: 0.45,
      cam: (t) => ({ pos: drift(V(10.6, 1.5, -0.9), t), tgt: carTgt(t, 0.85), fov: 44 }),
      act: (t, f) => {
        f.stage(t, false);
        f.put('driver', f.seat('driver'), { face: t < W.noticed + 0.35 ? 'worried' : 'shock', arms: 'down', look: -0.6 });
        f.put('duke', f.seat('duke'), { face: 'angry', arms: 'down' });
        f.put('sophie', f.seat('sophie'), { face: 'worried', arms: 'down' });
        f.put('aide', f.seat('aide'), { face: 'worried', arms: 'down' });
        f.put('princip', principPos(t), { face: 'neutral', arms: 'down', turn: -0.35 });
      },
    },
    {
      // and the strange coincidence: a slow push toward the grocery shop front
      id: 'push: the grocery shop', a: W.coincidence, b: W.princip, look: M, hand: 0.3,
      cam: (t) => ({ pos: move(t, W.coincidence, W.princip, V(8.15, 1.5, -0.7), V(8.3, 1.45, 0.7), easeInOutSine), tgt: SHOP_FRONT.clone().add(V(0, 1.3, 0)), fov: 46 }),
      act: (t, f) => { f.stage(t); f.put('princip', principPos(t), { face: 'neutral', arms: 'down', turn: -0.2 }); cornerCrowd(f, t, 'calm'); },
    },
    {
      // Princip, revealed: the push lands on him (joined from the shop push — one motivated move)
      id: 'reveal: Princip', a: W.princip, b: W.standing, look: M, aperture: 3, hand: 0.35,
      cam: (t) => ({ pos: move(t, W.princip, W.standing, V(6.15, 1.5, 0.85), V(6.65, 1.45, 1.75), easeInOutSine), tgt: principPos(t).add(V(0, 1.28, 0)), fov: 40 }),
      act: (t, f) => { f.stage(t); f.put('princip', principPos(t), { face: 'determined', arms: 'down', tilt: 0.06 }); },
    },
    {
      // he was standing in front of the shop, in the same street: both ends of the trap in one wide
      id: 'wide: the same street', a: W.standing, b: W.gaveUp, look: M, hand: 0.4,
      cam: (t) => ({ pos: drift(V(11.9, 1.95, 3.6), t), tgt: V(7.7, 0.95, 1.7), fov: 50 }),
      act: (t, f) => { f.stage(t); f.put('princip', principPos(t), { face: 'determined', arms: 'down', turn: 0.4 }); cornerCrowd(f, t, 'calm'); },
    },
    {
      // he had already given up and walked away: the camera follows his back
      id: 'he walks away', a: W.gaveUp, b: W.found, look: M, hand: 0.5,
      cam: (t) => ({ pos: move(t, W.gaveUp, W.found, V(6.2, 1.5, 1.0), V(8.4, 1.5, 1.5), easeInOutSine), tgt: principPos(t).add(V(0, 1.1, 0)), fov: 46 }),
      act: (t, f) => {
        f.stage(t);
        const walking = t > W.gaveUp + 0.15 && t < W.gaveUp + 1.3;
        f.put('princip', principPos(t), { face: 'sleepy', arms: 'down', walk: walking ? t * 1.6 : undefined, turn: 0.2 });
      },
    },
    {
      // he finds the car stopped in front of him, two metres away: over his shoulder, held, almost still
      id: 'ots: two metres', a: W.found, b: W.drew, look: M, hand: 0.15,
      cam: (t) => ({ pos: drift(V(5.4, 1.25, 2.7), t), tgt: principPos(t).add(V(0, 1.0, 0)), fov: 46 }),
      act: (t, f) => {
        f.stage(t);
        f.put('princip', principPos(t), { face: t < W.found + 0.8 ? 'shock' : 'determined', arms: 'down', walk: t > W.found + 0.2 && t < W.found + 1.9 ? t * 1.6 : undefined });
      },
    },
    {
      // he draws the pistol: ECU on the rising hand
      id: 'ecu: the pistol rises', a: W.drew, b: W.shots, look: M, aperture: 3, hand: 0.3,
      cam: (t) => { const pp = principPos(t); return { pos: pp.clone().add(V(0.85, 0.32, 0.6)), tgt: pp.clone().add(V(-0.2, 1.12, -0.3)), fov: 38 }; },
      act: (t, f) => {
        f.stage(t);
        f.put('princip', principPos(t), { face: 'determined', arms: 'point', armsFrom: 'down', armsK: smoothstep(W.drew, W.drew + 0.45, t), turn: -0.3 });
      },
    },
    {
      // two shots: two flashes from the car's side, the grade kicking with each crack
      id: 'two shots', a: W.shots, b: W.first, look: M, hand: 0.7, blur: 3,
      grade: (t) => { const s = SHOT_TIMES.reduce((a, st) => a + Math.exp(-Math.abs(t - st) * 22), 0); return { exposure: 1 + 0.3 * s }; },
      cam: (t) => ({ pos: drift(V(4.9, 1.5, 3.1), t), tgt: V(7.3, 1.05, 1.1), fov: 50 }),
      act: (t, f) => { f.stage(t); f.put('princip', principPos(t), { face: 'determined', arms: 'point', turn: -0.3 }); cornerCrowd(f, t, 'frozen'); },
    },
    {
      // the first in the duke's neck, the second in Sophie's belly: two slumps, no gore
      id: 'the two slumps', a: W.first, b: W.died, look: M, hand: 0.4,
      cam: (t) => ({ pos: drift(V(4.6, 1.8, -0.6), t), tgt: seatAt('duke', t).add(V(0, 0.5, 0)), fov: 42 }),
      act: (t, f) => { f.stage(t); cornerCrowd(f, t, 'frozen'); },
    },
    {
      // both died the same day: the frozen wide, held
      id: 'wide: the frozen street', a: W.died, b: W.theMistake, look: M, hand: 0.3,
      grade: () => ({ sat: 0.55, exposure: 0.94 }),
      cam: (t) => ({ pos: drift(V(12.6, 2.7, 5.6), t), tgt: V(7.5, 0.9, 0.8), fov: 50 }),
      act: (t, f) => { f.stage(t); f.put('princip', principPos(t), { face: 'determined', arms: 'down' }); cornerCrowd(f, t, 'frozen'); },
    },
    {
      // callback insert: the wrong street's sign, the spark catching (the grade warms)
      id: 'callback: the sign', a: W.theMistake, b: W.austria, look: M, hand: 0.3,
      grade: () => ({ sat: 1.06, warm: 0.04 }),
      cam: (t) => ({ pos: move(t, W.theMistake, W.austria, V(3.4, 2.0, -0.2), V(3.6, 1.98, 0.3), easeInOutSine), tgt: V(4.82, 2.58, 3.52), fov: 44 }),
      act: (t, f) => f.stage(t),
    },
    {
      // Austria declares war on Serbia: the broadsheet macro
      id: 'insert: the declaration', a: W.austria, b: W.alliances, look: M, aperture: 2.5, hand: 0.3,
      cam: (t) => ({ pos: move(t, W.austria, W.alliances, V(4.7, 1.9, -3.2), V(4.9, 1.7, -3.5), easeInOutSine), tgt: V(5.2, 0.6, -3.95), fov: 38 }),
      act: (t, f) => f.stage(t),
    },
    {
      // the alliances drag in all of Europe: the map board, lines drawing themselves in, a small crane up
      id: 'the map: alliances', a: W.alliances, b: W.war, look: M, hand: 0.4,
      cam: (t) => ({ pos: move(t, W.alliances, W.war, V(-2.0, 1.95, -6.2), V(-1.8, 2.05, -6.2), easeInOutSine), tgt: V(4.95, 1.7, -6.2), fov: 50 }),
      act: (t, f) => f.stage(t),
    },
    {
      // WWI begins: smoke over the rooftops, the colour going (dissolve)
      id: 'war begins (dissolve)', a: W.war, b: W.twenty, look: M, dissolve: true, hand: 0.4,
      grade: () => ({ sat: 0.6, exposure: 0.94 }),
      cam: (t) => ({ pos: move(t, W.war, W.twenty, V(-3.2, 3.4, -11), V(-2.6, 3.8, -9), easeInOutSine), tgt: V(6, 2.2, -4), fov: 52 }),
      act: (t, f) => f.stage(t),
    },
    {
      // twenty million dead: a slow crane up over the empty corner, the car small and grey below
      id: 'twenty million', a: W.twenty, b: W.final, look: M, hand: 0.3,
      grade: () => ({ sat: 0.42, exposure: 0.92 }),
      cam: (t) => ({ pos: move(t, W.twenty, W.final, V(2.2, 2.0, 6.5), V(2.2, 4.6, 7.6), easeOutCubic), tgt: V(7.5, 0.8, 0.8), fov: 50 }),
      act: (t, f) => f.stage(t),
    },
    {
      // final callback: the hook's framing — the sign, the corner, the stopped car — held to the last word and past it
      id: 'final: one mistake', a: W.final, b: W.end, look: M, hand: 0.25,
      grade: () => ({ sat: 0.85 }),
      cam: (t) => ({ pos: move(t, W.final, W.end, V(8.6, 1.55, 6.8), V(8.4, 1.5, 6.5), easeInOutSine), tgt: V(7.5, 1.0, 0.85), fov: 46 }),
      act: (t, f) => {
        f.stage(t, false);
        f.put('duke', f.seat('duke'), { face: 'sleepy', arms: 'down', lean: 0.5, tilt: 0.25 });
        f.put('sophie', f.seat('sophie'), { face: 'sleepy', arms: 'down', lean: 0.45, tilt: -0.2 });
        f.put('driver', f.seat('driver'), { face: 'worried', arms: 'down' });
        f.put('aide', f.seat('aide'), { face: 'worried', arms: 'down' });
      },
    },
  ];
  // the push into the shop runs on into Princip's reveal: one motivated move, no cut
  joinAt(S, 'push: the grocery shop', W.princip, 0.9);
  return S;
}

/** The thrown bomb's position at t (module-level twin of the arc the bomb shot's camera rides). */
function bombPosAt(t: number): THREE.Vector3 {
  if (t < W.bomb + 0.55) return V(3.3, 1.55, -17.6);
  const k = remap(t, W.bomb + 0.55, BOMB_T);
  const p = V(3.3, 1.6, -17.6).lerp(BOMB_SPOT, k);
  p.y += Math.sin(k * Math.PI) * 1.7;
  return p;
}

/** Blend two looks (or grades) k of the way from a to b (the starter's blendObj, verbatim). */
function blendObj(a: object, b: object, k: number): object {
  const A = a as Record<string, unknown>;
  const B = b as Record<string, unknown>;
  const o: Record<string, unknown> = { ...(k < 0.5 ? A : B) };
  for (const key of Object.keys(B)) {
    const x = A[key];
    const y = B[key];
    if (typeof x === 'number' && typeof y === 'number') o[key] = lerp(x, y, k);
    else if (Array.isArray(x) && Array.isArray(y) && key !== 'shadow') o[key] = y.map((v: number, i: number) => lerp(x[i] as number, v, k));
    else if (typeof x === 'string' && typeof y === 'string' && /^#[0-9a-f]{6}$/i.test(x) && /^#[0-9a-f]{6}$/i.test(y)) o[key] = '#' + new THREE.Color(x).lerp(new THREE.Color(y), k).getHexString();
    else if (x instanceof THREE.Vector3 && y instanceof THREE.Vector3) o[key] = x.clone().lerp(y, k).normalize();
    else if (x && y && typeof x === 'object' && typeof y === 'object' && !Array.isArray(x) && !(x instanceof THREE.Vector3)) o[key] = blendObj(x, y, k);
  }
  return o;
}

// ---------------------------------------------------------------- the film
export class Film {
  core: Core;
  scene = new THREE.Scene();
  world: World;
  sky = new Sky();
  cast: Record<string, Actor>;
  hemi = new THREE.HemisphereLight();
  key = new THREE.DirectionalLight('#ffffff', 1);
  fog = new THREE.FogExp2('#000000', 0.01);
  env: Record<EnvKind, THREE.Texture>;
  readonly shots: Shot[];
  private trim: Partial<Grade>;
  private placed = new Set<string>();
  private redraw = true;
  private curT = 0;
  private probeCams = [new THREE.PerspectiveCamera(), new THREE.PerspectiveCamera()];
  private bombFx: BombFx;
  private muzzle: MuzzleFlash;
  private warSmoke: WarSmoke;
  private bombMesh: THREE.Mesh;

  static create(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }, mode: Mode) {
    return new Film(canvas, o, mode);
  }

  private constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }, mode: Mode) {
    this.core = new Core(canvas, o);
    this.trim = TRIM[mode];
    this.env = skyLight(this.core.renderer);
    const s = this.scene;
    s.fog = this.fog;
    s.add(this.hemi, this.key, this.key.target, this.sky.mesh);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(4096, 4096);
    this.key.shadow.bias = -0.0003;
    this.key.shadow.normalBias = 0.025;
    this.key.shadow.camera.near = 1;
    this.key.shadow.camera.far = 140;
    this.sky.mat.uniforms.uMoonDir.value.copy(MOON_SKY);
    this.world = buildWorld(s);
    // the effects, built once with their absolute start times (world.ts factories)
    this.bombFx = buildBombFx(s, BOMB_SPOT.clone(), BOMB_T);
    this.muzzle = buildMuzzleFlash();
    s.add(this.muzzle.group);
    this.warSmoke = buildWarSmoke(s, W.war);
    // the thrown bomb: a small dark sphere, a film-owned prop
    this.bombMesh = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshStandardMaterial({ color: '#2a2c30', roughness: 0.6 }));
    s.add(this.bombMesh);
    // the cast: the named seven from the world's specs, plus eight crowd extras
    this.cast = {};
    (Object.keys(CAST_SPECS) as CastName[]).forEach((name) => { this.cast[name] = new Actor(CAST_SPECS[name]); });
    EXTRA_SPECS.forEach((spec, i) => { this.cast[`x${i}`] = new Actor(spec); });
    for (const a of Object.values(this.cast)) {
      s.add(a.mesh, a.blob);
      a.hide();
    }
    this.shots = shots(this.world);
    this.core.collect(s); // last: every mesh built so far gets its normal material for the ink pass
  }

  /** A seat's current world position (the car is placed by stage() before any act runs). */
  seat(seat: 'driver' | 'aide' | 'duke' | 'sophie') {
    return seatWorld(this.world.car, seat);
  }

  /** The world at time t: the car on its path (wheels, steering), the riders in their seats with their
   *  time-driven faces, the bomb, and every effect clock. Every shot's act calls this first; shots that
   *  pose the riders themselves pass riders = false and place all four. */
  stage(t: number, riders = true) {
    const w = this.world;
    const cp = carPose(t);
    placeCar(w.car, cp.pos.x, cp.pos.z, cp.heading);
    const spin = distAt(t) / 0.42;
    for (const wheel of w.car.wheels) wheel.rotation.x = spin;
    let dh = carPose(t + 0.2).heading - carPose(t - 0.2).heading;
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    w.car.steer.rotation.z = clampN(dh * 1.4, -0.6, 0.6);
    // effects clocks (all absolute-time, all pure functions of t)
    this.bombFx.update(t);
    this.bombFx.embers.mat.uniforms.uScale.value = this.core.H * 0.9;
    const pp = principPos(t);
    const aimAt = seatWorld(w.car, 'duke');
    this.muzzle.group.position.copy(pp.clone().add(V(0.1, 1.32, -0.3)));
    this.muzzle.group.lookAt(aimAt.x, aimAt.y + 0.4, aimAt.z);
    this.muzzle.update(t, SHOT_TIMES);
    this.warSmoke.update(t);
    w.europe.reveal(smoothstep(W.alliances + 0.25, W.alliances + 1.1, t), smoothstep(W.alliances + 0.85, W.war - 0.15, t));
    // the bomb: in the thrower's hand, then on its arc, then gone under the blast
    this.bombMesh.visible = t > W.bomb + 0.4 && t < BOMB_T + 0.05;
    if (this.bombMesh.visible) this.bombMesh.position.copy(bombPosAt(t));
    if (!riders) return;
    // the riders, with the day written on their faces
    const shot1 = SHOT_TIMES[0];
    const shot2 = SHOT_TIMES[1];
    this.put('driver', this.seat('driver'), { face: t < W.driverErr ? 'neutral' : 'worried', arms: 'down' });
    this.put('aide', this.seat('aide'), { face: t < shot1 ? 'neutral' : 'worried', arms: 'down' });
    const dukeOut = (t >= W.duke && t < W.ride) || (t >= W.hospital && t < W.returning);
    if (!dukeOut) {
      const slump = smoothstep(shot1 + 0.75, shot1 + 1.35, t);
      this.put('duke', this.seat('duke'), {
        face: slump > 0.5 ? 'sleepy' : t > shot1 ? 'shock' : 'determined',
        arms: 'down', lean: 0.5 * slump, tilt: 0.25 * slump,
      });
    }
    const sSlump = smoothstep(shot2 + 1.9, shot2 + 2.5, t);
    this.put('sophie', this.seat('sophie'), {
      face: sSlump > 0.5 ? 'sleepy' : t > shot1 ? 'worried' : 'neutral',
      arms: 'down', lean: 0.45 * sSlump, tilt: -0.2 * sSlump,
    });
  }

  /** Place a character with its feet at p, facing the camera, in a Pose. */
  put(who: Who, p: THREE.Vector3, pose: Pose, flip = false) {
    const a = this.cast[who];
    a.place(p.x, p.y, p.z, this.core.camera, flip);
    if (this.redraw) a.draw(this.alive(who, pose));
    this.placed.add(who);
  }

  /** Nobody is ever still: a slow sway, breathing and a blink every 3.2 s, each actor on his own phase. */
  private alive(who: Who, pose: Pose): Pose {
    const T = this.curT;
    const ph = 1.7 * (Object.keys(this.cast).indexOf(who) + 1);
    const closed = pose.face === 'laugh' || pose.face === 'sleepy' || pose.face === 'blow';
    return {
      ...pose,
      tilt: (pose.tilt ?? 0) + 0.05 * Math.sin(T * 1.6 + ph) + 0.02 * Math.sin(T * 3.3 + 2 * ph),
      lean: (pose.lean ?? 0) + 0.02 * Math.sin(T * 1.05 + 3 * ph),
      bob: (pose.bob ?? 0) + 2.5 * Math.sin(T * 2.3 + ph),
      blink: pose.blink || (!closed && (T + ph * 0.61) % 3.2 < 0.09),
    };
  }

  /** The shots on screen at t and their weights (two during a dissolve). */
  private shotsAt(t: number): [Shot, number][] {
    const out: [Shot, number][] = [];
    const S = this.shots;
    for (let i = 0; i < S.length; i++) {
      const s = S[i];
      const inD = s.dissolve ? D / 2 : 0;
      const outD = S[i + 1]?.dissolve ? D / 2 : 0;
      if (t < s.a - inD || t >= s.b + outD) continue;
      let w = 1;
      if (inD > 0 && t < s.a + inD) w = remap(t, s.a - inD, s.a + inD);
      if (outD > 0 && t > s.b - outD) w = Math.min(w, 1 - remap(t, s.b - outD, s.b + outD));
      if (w > 0.001) out.push([s, w]);
    }
    if (!out.length) out.push([S[S.length - 1], 1]);
    return out;
  }

  private setLook(look: Look, cam: Cam) {
    const s = this.scene;
    this.hemi.color.set(look.hemiSky);
    this.hemi.groundColor.set(look.hemiGround);
    this.hemi.intensity = look.hemi;
    s.environment = this.env[look.envKind];
    s.environmentIntensity = look.env;
    this.key.color.set(look.keyColor);
    this.key.intensity = look.key;
    const [cx, cz, half] = look.shadow;
    this.key.target.position.set(cx, 0, cz);
    this.key.position.set(cx, 0, cz).addScaledVector(look.keyDir, 60);
    const sc = this.key.shadow.camera;
    if (sc.right !== half) {
      sc.left = sc.bottom = -half;
      sc.right = sc.top = half;
      sc.updateProjectionMatrix();
    }
    this.fog.color.set(look.fog);
    this.fog.density = look.fogDensity;
    const u = this.sky.mat.uniforms;
    const k = look.sky;
    u.uTop.value.set(k.top);
    u.uHorizon.value.set(k.horizon);
    u.uBottom.value.set(k.bottom);
    u.uCloudCol.value.set(k.cloudCol);
    [u.uClouds.value, u.uStars.value, u.uMoon.value, u.uBands.value, u.uRanges.value] = [k.clouds, k.stars, k.moon, k.bands, 0];
    this.sky.mesh.position.copy(cam.pos);
    const w = this.world;
    w.lampLight.intensity = 10 * look.lamp;
    w.lampGlass.emissiveIntensity = 3.2 * look.lamp;
    w.windowGlass.emissiveIntensity = 1.3 * look.lamp;
    w.windowGlass.color.set(look.lamp > 0 ? '#2a2420' : '#6a7480');
    for (const a of Object.values(this.cast)) {
      (a.colorMat.uniforms.uTint.value as THREE.Color).setRGB(...look.tint);
      (a.colorMat.uniforms.uRim.value as THREE.Color).setRGB(0, 0, 0);
    }
  }

  private aim(q: THREE.PerspectiveCamera, c: Cam) {
    q.fov = c.fov ?? 50;
    q.updateProjectionMatrix();
    q.position.copy(c.pos);
    q.up.set(0, 1, 0);
    q.lookAt(c.tgt);
    if (c.roll) q.rotateZ(c.roll);
    q.updateMatrixWorld();
  }

  private shutterPx(shot: Shot, t0: number, t1: number) {
    const { W: w, H } = this.core;
    const [a, b] = this.probeCams;
    for (const [q, tt] of [[a, t0], [b, t1]] as [THREE.PerspectiveCamera, number][]) {
      q.aspect = w / H;
      this.aim(q, handheld(shot.cam(tt), tt, shot.hand ?? 1));
    }
    let px = 0;
    for (const nx of [-0.8, 0, 0.8])
      for (const ny of [-0.8, 0, 0.8])
        for (const d of [2.5, 5, 15]) {
          const v = V(nx, ny, 0.5).unproject(a).sub(a.position).normalize().multiplyScalar(d).add(a.position);
          const p0 = v.clone().project(a);
          const p1 = v.clone().project(b);
          if (Math.abs(p1.z) <= 1) px = Math.max(px, Math.hypot(((p1.x - p0.x) * w) / 2, ((p1.y - p0.y) * H) / 2));
        }
    return px;
  }

  private renderShot(shot: Shot, t: number, weight: number) {
    const tc = (globalThis as { __thumbCam?: { pos: number[]; tgt: number[]; fov: number } | null }).__thumbCam;
    const bl = this.blendAt(shot, t);
    const p: Shot = { ...(shot.part ? shot.part(t) : shot), look: bl.look, aperture: bl.aperture };
    const cam = tc ? { pos: V(tc.pos[0], tc.pos[1], tc.pos[2]), tgt: V(tc.tgt[0], tc.tgt[1], tc.tgt[2]), fov: tc.fov } : handheld(shot.cam(t), t, p.hand ?? 1);
    this.aim(this.core.camera, cam);
    this.placed.clear();
    this.curT = t;
    p.act?.(t, this);
    for (const k of Object.keys(this.cast)) if (!this.placed.has(k)) this.cast[k].hide();
    this.sky.mat.uniforms.uTime.value = t;
    this.setLook(p.look, cam);
    this.scene.updateMatrixWorld();
    this.core.view(this.scene, weight, {
      clear: new THREE.Color(p.look.clear),
      ink: p.look.ink,
      inkFar: 60,
      bloom: p.look.bloom,
      bloomThreshold: p.look.bloomThreshold,
      focus: p.focus ? p.focus(t) : cam.pos.distanceTo(cam.tgt),
      aperture: p.aperture ?? 0,
    });
  }

  private blendAt(s0: Shot, t: number): { look: Look; aperture: number } {
    const m = s0.mix ? s0.mix(t) : null;
    if (!m) {
      const x = s0.part ? s0.part(t) : s0;
      return { look: x.look, aperture: x.aperture ?? 0 };
    }
    const a = this.blendAt(m.A, t);
    const b = this.blendAt(m.B, t);
    return { look: blendObj(a.look, b.look, m.k) as Look, aperture: lerp(a.aperture, b.aperture, m.k) };
  }

  /** Draw the frame at t seconds. quality 0: one subframe (stills, previews); 1: each shot's motion blur. */
  frame(t: number, fps: number, quality: number) {
    const shots = this.shotsAt(t);
    const two = shots.length === 2;
    this.core.begin();
    shots.forEach(([shot, w], li) => {
      this.core.setLayer(two ? li : 0);
      let n = quality > 0 ? shot.blur ?? 2 : 1;
      const fast = shot.shutter === undefined && quality > 0 ? smoothstep(25, 70, this.shutterPx(shot, t - 0.5 / fps, t + 0.5 / fps)) : 0;
      const shutter = Math.min(shot.shutterMax ?? 1, shot.shutter ?? lerp(0.15, 0.3, fast)) / fps;
      if (n > 1) n = Math.max(n, Math.min(24, Math.ceil(this.shutterPx(shot, t - shutter / 2, t + shutter / 2) / 5)));
      for (let s = 0; s < n; s++) {
        this.redraw = s === 0;
        this.renderShot(shot, n > 1 ? t + ((s + 0.5) / n - 0.5) * shutter : t, (two ? 1 : w) / n);
      }
    });
    this.core.setLayer(0);
    const gradeOf = (s0: Shot): Grade => {
      const m = s0.mix ? s0.mix(t) : null;
      if (m) return blendObj(gradeOf(m.A), gradeOf(m.B), m.k) as Grade;
      const s = s0.part ? s0.part(t) : s0;
      const g: Grade = { ...DEFAULT_GRADE, ...s.look.grade, ...(s.grade ? s.grade(t) : {}) };
      for (const k of ['exposure', 'gamma', 'lift', 'contrast', 'sat'] as const) g[k] = (g[k] ?? 1) * (this.trim[k] ?? 1);
      return g;
    };
    if (two) {
      const [[s0, w0], [s1, w1]] = shots;
      this.core.finish(gradeOf(s0), gradeOf(s1), w1 / Math.max(1e-6, w0 + w1));
    } else this.core.finish(gradeOf(shots[0][0]));
  }

  dispose() {
    this.core.dispose();
  }
}
