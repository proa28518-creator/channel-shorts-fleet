// Sarajevo, 28 June 1914: the morning a wrong turn changed history. One set — Appel Quay and the corner of Franz
// Joseph Street — plus the car, the cast specs, the insert props and the effects factories.
//
// WORLD API (for film.ts — everything is placed/animated through these handles; nothing else needs reaching in)
//   Layout: metres, y up. The quay runs along z (north = +z), the river is west (-x), the buildings east (+x).
//   Franz Joseph Street turns inland (+x) at the corner, z = 0. The camera mostly looks towards -x or -z.
//   Spots: CORNER (the junction), CAR_STOP + HEADING_EAST (where the car halts, facing +x), PRINCIP_MARK (in front
//   of the grocery, ~2.8 m from the Duke's seat: he steps in to fire), SHOP_FRONT / GROCER_DOOR (the shop face),
//   BOMB_SPOT (on the quay, where the bomb bursts behind the passing car), HOSPITAL_MARK / HOSPITAL_DOOR (north).
//   MARK / LAMP / SUN_DIR / MOON_DIR / MOON_SKY keep the starter film.ts and looks.ts working unchanged.
//
//   buildWorld(scene) -> World:
//     world.car        the 1914 tourer (CarRig, below). Move it with placeCar(car, x, z, heading) or by setting
//                      car.group.position/rotation directly; spin car.wheels[i].rotation.x = distance / 0.42;
//                      turn car.steer.rotation.z (the wrong-turn motif: -0.5..0.5 reads clearly).
//                      seatWorld(car, 'duke' | 'sophie' | 'driver' | 'aide') gives a seat's world position for
//                      placing an Actor (call after the car is placed; the seat point is the tub floor, so the
//                      actor's lower body hides inside the tub and the torso rides above the side panels).
//     world.calendar   the "28 June 1914" wall-calendar page (macro_insert prop), hanging by the grocery door.
//     world.warPaper   the war-announcement newspaper sheet, lying on a crate by the corner (move/rotate freely).
//     world.europe     the map-of-Europe board by the corner: europe.reveal(entente01, central01) draws the
//                      alliance lines in (0 = hidden, 1 = fully drawn; call it every frame from the shot).
//     world.shop / world.hospital / world.signPost: the named set pieces (plain groups, if a shot needs them).
//     world.lampLight / lampGlass / windowGlass: the practicals the looks drive (starter film.ts's setLook).
//   Cast: CAST_SPECS (the named characters) and EXTRA_SPECS (crowd) are CastSpec records for engine/cast.ts's
//   Actor — film.ts constructs the Actors from them. Notes: Sophie's cream body + same-colour apron reads as a
//   dress front, her light flatcap as the wide summer hat; the soldier's white beanie reads as a head bandage
//   (pose him arms 'cross' for the sling). Princip must read at a glance: darkest suit, flat cap, mustache.
//   Effects (factories, because their clocks come from film.ts's W — never hard-code story times here):
//     buildBombFx(scene, BOMB_SPOT, t0)
//                              the bomb behind the car: fire/smoke/dust PuffSystems, Debris, Embers
//                              and a Flash from engine/vfx.ts, composed for street level (vfx's buildBlast is
//                              tuned for mill's roof, so this film builds its own from the same parts).
//                              Call fx.update(t) every frame; fx.embers' uScale may be set to core.H * 0.9.
//     buildWarSmoke(scene, t0) grey smoke drifting up over the rooftops for the war beat: smoke.update(t).
//     buildMuzzleFlash()       a star sprite + point light: add mf.group to the scene, park it at the pistol's
//                              muzzle each frame, call mf.update(t, [shot1, shot2]) with the two shot times.
//   Determinism is law: every random choice below comes from a seeded rng; the set is a pure function of nothing
//   but its seeds, so every Remotion worker builds the same Sarajevo.
import * as THREE from 'three';
import { boxUVs, canvasTexture, paint, planeUVs } from '../../engine/paint';
import { clamp01, hash1, rng, smoothstep } from '../../engine/util';
import type { CastSpec } from '../../engine/cast';
import { Debris, Embers, Flash, Puff, PuffSystem } from '../../engine/vfx';

const R = rng(1914); // every random choice comes from a seed: each Remotion worker builds the same set
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- the layout: spots the shots aim at
/** The junction's centre: where Franz Joseph Street leaves the quay. */
export const CORNER = V(4.4, 0, 0);
/** Where the car stops on Franz Joseph Street, just past the corner, in front of the grocery. */
export const CAR_STOP = V(8.0, 0, 0.8);
/** Car headings (yaw, radians): the car model faces +z at heading 0. */
export const HEADING_NORTH = 0;
export const HEADING_EAST = Math.PI / 2;
export const HEADING_SOUTH = Math.PI;
/** Where Princip waits, on the pavement in front of the grocery window. Also the starter film's MARK. */
export const PRINCIP_MARK = V(7.4, 0, 3.15);
export const MARK = PRINCIP_MARK;
/** The grocery's face (its front wall plane) and its door's foot. */
export const SHOP_FRONT = V(8.6, 0, 4.6);
export const GROCER_DOOR = V(6.6, 0, 4.45);
/** Where the thrown bomb bursts on the quay, behind the passing car (south of the corner). */
export const BOMB_SPOT = V(0.8, 0.35, -16);
/** The hospital's pavement and its entrance (north end of the quay). */
export const HOSPITAL_MARK = V(4.2, 0, 36);
export const HOSPITAL_DOOR = V(5.35, 0, 36);
/** The corner lamp post's foot (the street's key practical: world.lampLight hangs from it). */
export const LAMP = V(4.85, 0, -3.3);
/** Towards the morning sun: east and high, a little south, so the quay fronts catch it and shadows fall west. */
export const SUN_DIR = V(0.48, 0.72, 0.42).normalize();
/** Towards the moon (kept for the starter's night look): behind the roofs, to the north-west. */
export const MOON_DIR = V(-0.35, 0.55, -0.72).normalize();
/** Where the moon's disc hangs in the sky (starter film.ts sets it on the sky dome once). */
export const MOON_SKY = V(-0.3, 0.38, -0.87).normalize();

// ---------------------------------------------------------------- the cast (specs for engine/cast.ts Actors)
export type CastName = 'duke' | 'sophie' | 'driver' | 'aide' | 'princip' | 'soldier' | 'grocer';
export const CAST_SPECS: Record<CastName, CastSpec> = {
  // the Archduke: dark blue-black uniform, a red sash (the scarf slot), a military cap, his mustache
  duke: { body: '#2c3444', shirt: '#e8e4da', hat: 'cap', hatColor: '#232c3e', hair: '#4a3826', scarf: '#a8232a', mustache: true, belly: 0.25, height: 1.7, seed: 101 },
  // Sophie: a cream summer dress (body + apron in one colour), a wide light hat, blush
  sophie: { body: '#93364a', shirt: '#f2ecdf', hat: 'none', hatColor: '#e8e0cc', hair: '#4a2c18', hairStyle: 'bun', apron: '#f2e8da', scarf: '#e8b4b8', blush: true, height: 1.55, seed: 102 },
  // the driver (Leopold Loyka): grey-blue uniform, cap, mustache
  driver: { body: '#3a4152', shirt: '#d8d4c8', hat: 'cap', hatColor: '#2e3442', hair: '#3a2e20', mustache: true, height: 1.66, seed: 103 },
  // the front-seat official (Governor Potiorek): green-grey uniform, cap, mustache
  aide: { body: '#39402f', shirt: '#e2ddcf', hat: 'cap', hatColor: '#313826', hair: '#54504a', mustache: true, belly: 0.3, height: 1.66, seed: 104 },
  // Princip: the darkest suit on the street, a flat cap low over the eyes, a young man's mustache
  princip: { body: '#26222a', shirt: '#cfc8bc', hat: 'flatcap', hatColor: '#1f1c22', hair: '#241a12', mustache: true, height: 1.62, seed: 105 },
  // a wounded soldier outside the hospital: khaki uniform, a white bandage (the beanie slot) round his head
  soldier: { body: '#555840', shirt: '#c9c2ae', hat: 'beanie', hatColor: '#e6dfd2', hair: '#2e241a', height: 1.68, seed: 106 },
  // the grocer: shirtsleeves under a pale apron, sleeves' ink over a cream body
  grocer: { body: '#8a6a4a', shirt: '#efe9da', hat: 'flatcap', hatColor: '#5e4630', hair: '#3c2c1c', apron: '#e8e2d2', belly: 0.35, height: 1.62, seed: 107 },
};
/** Crowd extras: varied townspeople (a worker, a clerk, an old man in a top hat, a woman, a boy, an officer...).
 *  Film.ts makes as many Actors as a shot needs from these, reusing them down the street. */
export const EXTRA_SPECS: CastSpec[] = [
  { body: '#6a5138', shirt: '#d9d2c2', hat: 'flatcap', hatColor: '#4a3826', hair: '#33241a', height: 1.64, seed: 201 },
  { body: '#44503e', shirt: '#e6e0d0', hat: 'cap', hatColor: '#37402f', hair: '#584a38', mustache: true, height: 1.7, seed: 202 },
  { body: '#3c3430', shirt: '#e8e2d4', hat: 'tophat', hatColor: '#242126', hair: '#8a8578', belly: 0.2, height: 1.66, seed: 203 },
  { body: '#7c4a56', shirt: '#f0e6da', hat: 'none', hatColor: '#cbb894', hair: '#4a2e1e', hairStyle: 'long', apron: '#7c4a56', blush: true, height: 1.56, seed: 204 },
  { body: '#5d6e7e', shirt: '#e2ddcf', hat: 'cap', hatColor: '#46525e', hair: '#6a4a26', height: 1.28, seed: 205 },
  { body: '#71463a', shirt: '#ddd5c2', hat: 'beanie', hatColor: '#54443a', hair: '#2c2016', mustache: true, height: 1.6, seed: 206 },
  { body: '#4e4438', shirt: '#e8e2d4', hat: 'flatcap', hatColor: '#66543c', hair: '#7a6a52', height: 1.72, seed: 207 },
  { body: '#86644a', shirt: '#efe8d8', hat: 'none', hatColor: '#86644a', hair: '#1f1812', apron: '#ded4c0', height: 1.6, seed: 208 },
];

// ---------------------------------------------------------------- small builders (the starter's pattern)
function mesh(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], parent: THREE.Object3D, x = 0, y = 0, z = 0, shadow = true) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  o.receiveShadow = true;
  parent.add(o);
  return o;
}
/** A box with UVs in metres, so a painted surface keeps its real size on any box (paint.ts's boxUVs). */
function box(w: number, h: number, d: number, m: THREE.Material | THREE.Material[], parent: THREE.Object3D, x: number, y: number, z: number, shadow = true) {
  const g = new THREE.BoxGeometry(w, h, d);
  boxUVs(g, w, h, d, R);
  return mesh(g, m, parent, x, y, z, shadow);
}
/** A flat plane with UVs in metres. */
function plane(w: number, h: number, m: THREE.Material | THREE.Material[], parent: THREE.Object3D, x: number, y: number, z: number) {
  const g = new THREE.PlaneGeometry(w, h);
  planeUVs(g, w, h);
  return mesh(g, m, parent, x, y, z);
}
/** A flat plane with standard 0..1 UVs — for canvas-texture signs, posters and maps that must show whole. */
function plane01(w: number, h: number, m: THREE.Material | THREE.Material[], parent: THREE.Object3D, x: number, y: number, z: number) {
  const g = new THREE.PlaneGeometry(w, h);
  return mesh(g, m, parent, x, y, z);
}

/** Worn paper for the inserts: stains, foxing, fibres, a darkened edge (the worked example's poster technique). */
function agePaper(c: CanvasRenderingContext2D, W: number, H: number, seed: number) {
  const pr = rng(seed);
  const g = c.createRadialGradient(W / 2, H / 2, W * 0.25, W / 2, H / 2, W * 0.85);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(90,60,20,0.30)');
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  for (let i = 0; i < 7; i++) {
    const x0 = pr() * W, y0 = pr() * H;
    for (let j = 0; j < 6; j++) {
      const x = x0 + (pr() - 0.5) * W * 0.14, y = y0 + (pr() - 0.5) * H * 0.1, r = 20 + pr() * 50;
      const sg = c.createRadialGradient(x, y, 0, x, y, r);
      sg.addColorStop(0, 'rgba(140,96,40,0.07)');
      sg.addColorStop(1, 'rgba(140,96,40,0)');
      c.fillStyle = sg;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }
  for (let i = 0; i < 130; i++) {
    c.fillStyle = `rgba(120,80,30,${0.12 + pr() * 0.3})`;
    c.beginPath();
    c.arc(pr() * W, pr() * H, 1 + pr() * 3, 0, Math.PI * 2);
    c.fill();
  }
  c.lineWidth = 1;
  for (let i = 0; i < 160; i++) {
    const x = pr() * W, y = pr() * H, a = pr() * 6.28, l = 5 + pr() * 15;
    c.strokeStyle = `rgba(110,80,40,${0.1 + pr() * 0.14})`;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    c.stroke();
  }
}

// ---------------------------------------------------------------- the insert props' faces (canvas textures)
/** The wall calendar: the date as a macro_insert — a huge 28, the month in German and Arabic, the year. */
function calendarTex() {
  return canvasTexture(512, 680, (c) => {
    c.fillStyle = '#f2e7c8';
    c.fillRect(0, 0, 512, 680);
    agePaper(c, 512, 680, 2814);
    c.fillStyle = '#a3241d'; // the red header band
    c.fillRect(0, 0, 512, 108);
    c.fillStyle = '#f6ecd2';
    c.textAlign = 'center';
    c.font = '900 62px Inter';
    c.fillText('1 9 1 4', 256, 76);
    c.fillStyle = '#221812';
    c.font = '900 300px Inter';
    c.fillText('28', 256, 400);
    c.font = '900 84px Inter';
    c.fillText('JUNI', 256, 500);
    c.direction = 'rtl';
    c.font = '900 76px Cairo, Inter, sans-serif';
    c.fillText('يونيو', 256, 592);
    c.direction = 'ltr';
    c.strokeStyle = 'rgba(34,24,18,0.5)';
    c.lineWidth = 3;
    for (let i = 0; i < 4; i++) { // the rest of the month, ruled off below
      c.beginPath();
      c.moveTo(56, 622 + i * 14);
      c.lineTo(456, 622 + i * 14);
      c.stroke();
    }
    c.strokeStyle = '#7a2a1e';
    c.lineWidth = 10;
    c.strokeRect(14, 14, 484, 652);
  });
}

/** The war newspaper: an extra sheet — masthead, the announcement in Arabic big, ruled columns of print. */
function warPaperTex() {
  return canvasTexture(768, 1024, (c) => {
    c.fillStyle = '#efe4c4';
    c.fillRect(0, 0, 768, 1024);
    agePaper(c, 768, 1024, 2877);
    c.fillStyle = '#241a12';
    c.textAlign = 'center';
    c.font = '900 44px Inter';
    c.fillText('· EXTRABLATT ·', 384, 74);
    c.fillRect(48, 96, 672, 6);
    c.fillRect(48, 112, 672, 2);
    c.direction = 'rtl';
    c.font = '900 118px Cairo, Inter, sans-serif';
    c.fillText('إعلان الحرب', 384, 268);
    c.font = '700 54px Cairo, Inter, sans-serif';
    c.fillText('النمسا تعلن الحرب على صربيا', 384, 348);
    c.direction = 'ltr';
    c.fillRect(48, 386, 672, 4);
    // two columns of print (ruled lines with the odd word), a boxed proclamation between them
    const col = (x: number) => {
      for (let y = 430; y < 950; y += 26) {
        const w = 280 - (hash1(y * 3.1) < 0.18 ? 60 + hash1(y) * 90 : 0);
        c.fillStyle = 'rgba(36,26,18,0.72)';
        c.fillRect(x, y, w, 9);
      }
    };
    col(48);
    col(440);
    c.strokeStyle = '#241a12';
    c.lineWidth = 3;
    c.strokeRect(316, 560, 136, 150);
    c.fillStyle = '#a3241d'; // the imperial eagle, drawn as a crown over a shield
    c.beginPath();
    c.moveTo(344, 612); c.lineTo(344, 578); c.lineTo(362, 596); c.lineTo(384, 570); c.lineTo(406, 596); c.lineTo(424, 578); c.lineTo(424, 612);
    c.closePath();
    c.fill();
    c.fillRect(352, 622, 64, 62);
    c.fillStyle = '#efe4c4';
    c.fillRect(376, 630, 16, 46);
    c.fillRect(362, 644, 44, 14);
  });
}

/** An enamel street sign: white on deep blue (Viennese pattern). */
function streetSignTex(text: string) {
  return canvasTexture(512, 128, (c) => {
    c.fillStyle = '#1c3a6e';
    c.fillRect(0, 0, 512, 128);
    c.strokeStyle = '#eef2f8';
    c.lineWidth = 6;
    c.strokeRect(10, 10, 492, 108);
    c.fillStyle = '#eef2f8';
    c.textAlign = 'center';
    c.font = '700 44px Inter';
    c.fillText(text, 256, 82);
  });
}

/** The grocery's board over the shopfront: gold on dark green, German over Arabic. */
function shopSignTex() {
  return canvasTexture(1024, 192, (c) => {
    c.fillStyle = '#274435';
    c.fillRect(0, 0, 1024, 192);
    c.strokeStyle = '#c99a2e';
    c.lineWidth = 5;
    c.strokeRect(12, 12, 1000, 168);
    c.fillStyle = '#e8c877';
    c.textAlign = 'center';
    c.font = '900 74px Inter';
    c.fillText('DELIKATESSEN', 512, 88);
    c.direction = 'rtl';
    c.fillStyle = '#f2e7c8';
    c.font = '900 62px Cairo, Inter, sans-serif';
    c.fillText('بقالة', 512, 162);
    c.direction = 'ltr';
  });
}

/** The hanging sign at the shop's corner: a cream roundel, the grocer's name. */
function hangingSignTex() {
  return canvasTexture(256, 256, (c) => {
    c.fillStyle = '#f2e7c8';
    c.beginPath();
    c.arc(128, 128, 124, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#a3241d';
    c.lineWidth = 10;
    c.beginPath();
    c.arc(128, 128, 112, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = '#2a1a14';
    c.textAlign = 'center';
    c.font = '900 44px Inter';
    c.fillText('SCHILLER', 128, 118);
    c.direction = 'rtl';
    c.font = '900 52px Cairo, Inter, sans-serif';
    c.fillText('بقالة', 128, 182);
    c.direction = 'ltr';
  });
}

/** The hospital's board: a red cross and its name in German and Arabic. */
function hospitalSignTex() {
  return canvasTexture(768, 256, (c) => {
    c.fillStyle = '#f4efe2';
    c.fillRect(0, 0, 768, 256);
    c.strokeStyle = '#8a8578';
    c.lineWidth = 6;
    c.strokeRect(10, 10, 748, 236);
    c.fillStyle = '#b0271f';
    c.fillRect(84, 62, 44, 132);
    c.fillRect(40, 106, 132, 44);
    c.fillStyle = '#2a2118';
    c.textAlign = 'left';
    c.font = '900 72px Inter';
    c.fillText('BOLNICA', 220, 122);
    c.direction = 'rtl';
    c.textAlign = 'right';
    c.font = '900 64px Cairo, Inter, sans-serif';
    c.fillText('مستشفى', 720, 200);
    c.direction = 'ltr';
  });
}

/** Striped canvas for the shop awning: madder red and cream. */
function awningTex() {
  return canvasTexture(256, 256, (c) => {
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 ? '#efe4c8' : '#a83a30';
      c.fillRect(i * 32, 0, 32, 256);
    }
    c.fillStyle = 'rgba(90,60,20,0.13)';
    c.fillRect(0, 200, 256, 56); // grime along the street edge
  }, [3, 1]);
}

// ---------------------------------------------------------------- the map of Europe (finale board)
/** Capitals in board UV space (u east, v south), shared by the painted map and the alliance lines. */
const CAPITALS: Record<string, { u: number; v: number; side: 'entente' | 'central' | 'spark' }> = {
  london: { u: 0.135, v: 0.26, side: 'entente' },
  paris: { u: 0.175, v: 0.44, side: 'entente' },
  petersburg: { u: 0.66, v: 0.16, side: 'entente' },
  berlin: { u: 0.315, v: 0.36, side: 'central' },
  vienna: { u: 0.415, v: 0.47, side: 'central' },
  belgrade: { u: 0.465, v: 0.615, side: 'spark' },
  rome: { u: 0.3, v: 0.66, side: 'central' },
};
/** Stylised countries: rough polygons in the same UV space (a schoolroom map, not a survey). */
const COUNTRIES: { name: string; col: string; pts: [number, number][]; label?: [number, number] }[] = [
  { name: 'sea', col: '#9cc3dd', pts: [] },
  { name: 'Britain', col: '#7fa6cf', pts: [[0.09, 0.3], [0.11, 0.16], [0.15, 0.1], [0.18, 0.2], [0.16, 0.33], [0.12, 0.36]], label: [0.135, 0.42] },
  { name: 'France', col: '#5b84c4', pts: [[0.12, 0.38], [0.2, 0.34], [0.26, 0.42], [0.25, 0.56], [0.19, 0.6], [0.12, 0.52]], label: [0.185, 0.5] },
  { name: 'Spain', col: '#cbb98d', pts: [[0.05, 0.56], [0.15, 0.54], [0.17, 0.68], [0.1, 0.74], [0.04, 0.68]], label: [0.1, 0.66] },
  { name: 'Italy', col: '#b9a06a', pts: [[0.25, 0.52], [0.3, 0.56], [0.31, 0.68], [0.36, 0.8], [0.33, 0.82], [0.28, 0.66], [0.24, 0.58]], label: [0.27, 0.72] },
  { name: 'Germany', col: '#c46a52', pts: [[0.23, 0.3], [0.33, 0.26], [0.4, 0.32], [0.38, 0.46], [0.28, 0.48], [0.23, 0.4]], label: [0.31, 0.42] },
  { name: 'Austria', col: '#b34a38', pts: [[0.33, 0.48], [0.46, 0.44], [0.52, 0.52], [0.47, 0.63], [0.36, 0.6], [0.32, 0.53]], label: [0.42, 0.56] },
  { name: 'Serbia', col: '#e8762a', pts: [[0.445, 0.575], [0.485, 0.575], [0.49, 0.65], [0.45, 0.655]], label: [0.467, 0.7] },
  { name: 'Russia', col: '#86a8cc', pts: [[0.48, 0.06], [0.97, 0.04], [0.99, 0.4], [0.72, 0.55], [0.54, 0.5], [0.47, 0.3], [0.44, 0.12]], label: [0.72, 0.32] },
  { name: 'Scandinavia', col: '#c2b28a', pts: [[0.26, 0.02], [0.4, 0.02], [0.42, 0.16], [0.34, 0.24], [0.27, 0.14]], label: [0.335, 0.13] },
  { name: 'Ottoman', col: '#bfae84', pts: [[0.53, 0.64], [0.78, 0.6], [0.84, 0.74], [0.7, 0.86], [0.55, 0.78]], label: [0.68, 0.74] },
];
function europeTex() {
  return canvasTexture(1024, 700, (c) => {
    c.fillStyle = '#9cc3dd'; // the sea
    c.fillRect(0, 0, 1024, 700);
    c.fillStyle = 'rgba(255,255,255,0.25)';
    for (let i = 0; i < 26; i++) { // wave ticks
      const x = hash1(i * 7.3) * 1000, y = hash1(i * 3.9 + 5) * 680;
      c.fillRect(x, y, 22, 4);
    }
    for (const k of COUNTRIES) {
      if (!k.pts.length) continue;
      c.beginPath();
      k.pts.forEach(([u, v], i) => (i ? c.lineTo(u * 1024, v * 700) : c.moveTo(u * 1024, v * 700)));
      c.closePath();
      c.fillStyle = k.col;
      c.fill();
      c.strokeStyle = 'rgba(30,32,44,0.85)';
      c.lineWidth = 5;
      c.stroke();
      if (k.label) {
        c.fillStyle = 'rgba(24,22,30,0.9)';
        c.textAlign = 'center';
        c.font = '900 25px Inter';
        c.fillText(k.name.toUpperCase(), k.label[0] * 1024, k.label[1] * 700);
      }
    }
    for (const [name, cap] of Object.entries(CAPITALS)) { // capital dots, ringed in their alliance colour
      const x = cap.u * 1024, y = cap.v * 700;
      c.fillStyle = cap.side === 'entente' ? '#2a6ad4' : cap.side === 'central' ? '#c23a2a' : '#e8762a';
      c.beginPath();
      c.arc(x, y, 13, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#f6ecd2';
      c.beginPath();
      c.arc(x, y, 6, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(24,22,30,0.95)';
      c.font = '900 21px Inter';
      c.textAlign = 'center';
      c.fillText(name.toUpperCase(), x, y - 22);
    }
    c.strokeStyle = '#5a4632';
    c.lineWidth = 16;
    c.strokeRect(8, 8, 1008, 684);
  });
}

export interface EuropeBoard {
  group: THREE.Group;
  /** Draw the alliance lines in: entente (blue) and central (red) 0..1. Call every frame; pure in its arguments. */
  reveal: (entente: number, central: number) => void;
}
const BOARD_W = 3.4;
const BOARD_H = 2.3;
function buildEuropeBoard(): EuropeBoard {
  const g = new THREE.Group();
  const frame = new THREE.MeshStandardMaterial({ color: '#5a4632', roughness: 0.75 });
  const face = new THREE.MeshStandardMaterial({ map: europeTex(), roughness: 0.85 });
  box(BOARD_W + 0.16, BOARD_H + 0.16, 0.07, frame, g, 0, 0, -0.045);
  plane01(BOARD_W, BOARD_H, face, g, 0, 0, 0);
  for (const sx of [-1, 1]) { // easel legs, splayed (the group sits 1.78 up, so the legs reach the ground)
    const leg = box(0.09, 1.9, 0.09, frame, g, sx * 1.35, -0.82, -0.28);
    leg.rotation.x = 0.22;
    leg.rotation.z = sx * 0.1;
  }
  box(BOARD_W * 0.7, 0.07, 0.07, frame, g, 0, -1.02, 0.1); // the chalk ledge
  const boardPt = (u: number, v: number) => V((u - 0.5) * BOARD_W, (0.5 - v) * BOARD_H, 0.035);
  const line = (a: string, b: string, col: string) => {
    const pa = CAPITALS[a], pb = CAPITALS[b];
    const mid = boardPt((pa.u + pb.u) / 2, (pa.v + pb.v) / 2);
    mid.y += 0.1 + Math.hypot(pb.u - pa.u, pb.v - pa.v) * 0.35; // lines bow upward, like pins and string
    mid.z = 0.05;
    const curve = new THREE.QuadraticBezierCurve3(boardPt(pa.u, pa.v).setZ(0.05), mid, boardPt(pb.u, pb.v).setZ(0.05));
    const geo = new THREE.TubeGeometry(curve, 32, 0.016, 5, false);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col }));
    m.castShadow = false;
    g.add(m);
    return { geo, full: geo.index ? geo.index.count : 0 };
  };
  const entente = [line('london', 'paris', '#2a6ad4'), line('paris', 'petersburg', '#2a6ad4'), line('london', 'petersburg', '#2a6ad4')];
  const central = [line('berlin', 'vienna', '#c23a2a'), line('vienna', 'belgrade', '#c23a2a'), line('berlin', 'rome', '#c23a2a')];
  const apply = (set: { geo: THREE.TubeGeometry; full: number }[], k: number) => {
    let budget = clamp01(k) * set.reduce((s, x) => s + x.full, 0);
    for (const x of set) {
      const n = Math.max(0, Math.min(x.full, Math.floor(budget / 3) * 3));
      x.geo.setDrawRange(0, n);
      budget -= n;
    }
  };
  apply(entente, 0);
  apply(central, 0);
  return { group: g, reveal: (e, ce) => { apply(entente, e); apply(central, ce); } };
}

// ---------------------------------------------------------------- the car: a 1914 open-top tourer
export const CAR_WHEEL_R = 0.42;
export interface CarRig {
  /** The whole car: position/rotate this group (or use placeCar). Local space: front is +z, ground is y 0. */
  group: THREE.Group;
  /** [frontLeft, frontRight, rearLeft, rearRight]: spin with rotation.x = distance driven / CAR_WHEEL_R. */
  wheels: THREE.Group[];
  /** The steering wheel: rotation.z turns it (-0.5..0.5 reads clearly) — the wrong-turn motif. */
  steer: THREE.Group;
  /** Seat points in car-local space (the tub floor under each seat): duke/sophie ride in back, driver/aide in front. */
  seats: Record<'driver' | 'aide' | 'duke' | 'sophie', THREE.Vector3>;
  /** The headlamps' glass (a soft constant glow; not driven by the looks). */
  lampMat: THREE.MeshStandardMaterial;
}
/** Place the car with its centre at (x, z), facing `heading` (yaw radians: 0 = +z/north, PI/2 = +x/east). */
export function placeCar(car: CarRig, x: number, z: number, heading: number) {
  car.group.position.set(x, 0, z);
  car.group.rotation.y = heading;
}
/** A seat's world position (call after placing the car; the scene's matrices update on render). */
export function seatWorld(car: CarRig, seat: keyof CarRig['seats']): THREE.Vector3 {
  return car.group.localToWorld(car.seats[seat].clone());
}

function buildCar(): CarRig {
  const g = new THREE.Group();
  const coach = new THREE.MeshStandardMaterial({ color: '#20392c', roughness: 0.38, metalness: 0.25 }); // deep green coachwork
  const coachTop = new THREE.MeshStandardMaterial({ color: '#182b21', roughness: 0.45, metalness: 0.2 });
  const brass = new THREE.MeshStandardMaterial({ color: '#c8a050', roughness: 0.32, metalness: 0.75 });
  const iron = new THREE.MeshStandardMaterial({ color: '#17181c', roughness: 0.5, metalness: 0.55 });
  const leather = new THREE.MeshStandardMaterial({ color: '#5e2a22', roughness: 0.65 });
  const canvasMat = new THREE.MeshStandardMaterial({ color: '#8a7a5e', roughness: 0.95 }); // the folded hood (top)
  const tyreMat = new THREE.MeshStandardMaterial({ color: '#1d1a1c', roughness: 0.9 });
  const wheelWood = paint('wood', { base: '#7a5230', seed: 44, grime: 0 });
  const lampMat = new THREE.MeshStandardMaterial({ color: '#ffe2b0', emissive: '#ffbe78', emissiveIntensity: 0.55, roughness: 0.3 });

  const wheel = () => {
    const w = new THREE.Group();
    const tyre = mesh(new THREE.TorusGeometry(0.36, 0.055, 10, 28), tyreMat, w);
    tyre.rotation.y = Math.PI / 2; // the wheel's plane is YZ, its axle along x
    const rim = mesh(new THREE.TorusGeometry(0.325, 0.028, 8, 24), wheelWood, w);
    rim.rotation.y = Math.PI / 2;
    for (let i = 0; i < 12; i++) {
      const s = mesh(new THREE.BoxGeometry(0.034, 0.63, 0.034), wheelWood, w);
      s.rotation.x = (i * Math.PI) / 6; // spokes fan in the YZ plane
    }
    const hub = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.13, 12), brass, w);
    hub.rotation.z = Math.PI / 2;
    return w;
  };
  const wheels: THREE.Group[] = [];
  for (const [sx, sz] of [[-0.8, 1.45], [0.8, 1.45], [-0.8, -1.45], [0.8, -1.45]] as [number, number][]) {
    const w = wheel();
    w.position.set(sx, CAR_WHEEL_R, sz);
    g.add(w);
    wheels.push(w);
    // the mudguard: a half-torus arch over the wheel, widened across the tyre
    const f = mesh(new THREE.TorusGeometry(0.53, 0.07, 8, 14, Math.PI), iron, g, sx, CAR_WHEEL_R + 0.04, sz);
    f.rotation.y = Math.PI / 2;
    f.scale.x = 1.7;
  }
  for (const sx of [-1, 1]) box(0.32, 0.05, 1.85, iron, g, sx * 0.94, 0.4, 0); // running boards

  // chassis and floor
  for (const sx of [-1, 1]) box(0.09, 0.13, 3.7, iron, g, sx * 0.55, 0.5, 0);
  box(1.5, 0.1, 3.95, coachTop, g, 0, 0.6, -0.05);
  // the bonnet and radiator (front, +z)
  box(1.04, 0.52, 1.32, coach, g, 0, 0.96, 1.32);
  box(0.9, 0.09, 1.32, coachTop, g, 0, 1.26, 1.32);
  box(1.04, 0.72, 0.07, brass, g, 0, 0.94, 2.02);
  box(0.86, 0.56, 0.09, iron, g, 0, 0.94, 2.03);
  box(1.5, 0.52, 0.09, coach, g, 0, 1.06, 0.72); // the dash
  // the tub: side and back panels (the riders' legs hide inside, their torsos ride above)
  for (const sx of [-1, 1]) box(0.07, 0.56, 2.62, coach, g, sx * 0.75, 0.92, -0.58);
  box(1.57, 0.56, 0.07, coach, g, 0, 0.92, -1.9);
  box(1.57, 0.3, 0.07, coach, g, 0, 0.78, 0.7);
  // seats: front bench (driver + aide), rear bench (the couple), buttoned leather
  const bench = (z: number, backZ: number, wdt: number) => {
    box(wdt, 0.16, 0.56, leather, g, 0, 0.84, z);
    const back = box(wdt, 0.6, 0.15, leather, g, 0, 1.16, backZ);
    back.rotation.x = -0.1;
    for (let i = 0; i < 5; i++) mesh(new THREE.SphereGeometry(0.022, 8, 6), brass, g, -wdt / 2 + 0.18 + i * ((wdt - 0.36) / 4), 1.2, backZ + 0.09, false);
  };
  bench(0.38, 0.08, 1.34);
  bench(-1.02, -1.34, 1.42);
  // the folded hood (canvas top), stacked in folds behind the rear seat, with its irons
  for (let i = 0; i < 3; i++) {
    const f = box(1.36, 0.12, 0.42, canvasMat, g, 0, 1.12 + i * 0.115, -1.78 + i * 0.02);
    f.rotation.x = (i - 1) * 0.07;
  }
  for (const sx of [-1, 1]) {
    const iron1 = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.85, 8), iron, g, sx * 0.72, 1.05, -1.72);
    iron1.rotation.x = 0.5;
  }
  // the steering: a tilted column from the dash, the wheel at its top (driver sits right, as in 1914 Austria)
  const mount = new THREE.Group();
  mount.position.set(0.42, 1.1, 0.66);
  mount.rotation.x = 0.5; // the column leans back towards the driver
  g.add(mount);
  const column = mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.5, 10), iron, mount, 0, 0, -0.2);
  column.rotation.x = Math.PI / 2;
  const steer = new THREE.Group();
  steer.position.set(0, 0, -0.46);
  mount.add(steer);
  mesh(new THREE.TorusGeometry(0.21, 0.024, 8, 24), iron, steer);
  for (let i = 0; i < 4; i++) {
    const s = mesh(new THREE.BoxGeometry(0.03, 0.4, 0.02), iron, steer);
    s.rotation.z = (i * Math.PI) / 4 + Math.PI / 8;
  }
  const hub2 = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.07, 10), brass, steer);
  hub2.rotation.x = Math.PI / 2;
  // headlamps: brass, on stalks over the front wings
  for (const sx of [-1, 1]) {
    const stalk = mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.34, 8), brass, g, sx * 0.66, 1.06, 1.86);
    stalk.rotation.x = 0.25;
    const body = mesh(new THREE.CylinderGeometry(0.085, 0.105, 0.17, 14), brass, g, sx * 0.66, 1.26, 1.92);
    body.rotation.x = Math.PI / 2;
    mesh(new THREE.CircleGeometry(0.072, 14), lampMat, g, sx * 0.66, 1.26, 2.01, false);
    const rim2 = mesh(new THREE.TorusGeometry(0.085, 0.014, 6, 18), brass, g, sx * 0.66, 1.26, 2.0);
    rim2.rotation.x = 0;
  }
  // a spare wheel and a trunk at the back
  const spare = wheel();
  spare.rotation.y = Math.PI / 2;
  spare.position.set(0, 1.16, -2.1);
  g.add(spare);
  box(1.1, 0.48, 0.34, leather, g, 0, 0.66, -2.06);

  const seats: CarRig['seats'] = {
    driver: V(0.42, 0.62, 0.38),
    aide: V(-0.42, 0.62, 0.38),
    duke: V(0.44, 0.62, -1.02),
    sophie: V(-0.44, 0.62, -1.02),
  };
  return { group: g, wheels, steer, seats, lampMat };
}

// ---------------------------------------------------------------- the set builders
/** One window unit on a facade (local space: the wall face is +z). Returns the glass so builders can vary it. */
function windowUnit(parent: THREE.Group, x: number, y: number, z: number, o: { trim: THREE.Material; glass: THREE.Material; shutter?: string; tall?: boolean }) {
  const h = o.tall ? 2.3 : 1.7;
  box(1.06, h + 0.16, 0.09, o.trim, parent, x, y, z);
  plane(0.86, h, o.glass, parent, x, y, z + 0.055);
  box(0.06, h, 0.06, o.trim, parent, x, y, z + 0.06); // the mullion cross
  box(0.86, 0.05, 0.06, o.trim, parent, x, y, z + 0.06);
  box(1.2, 0.09, 0.16, o.trim, parent, x, y - h / 2 - 0.1, z + 0.03); // the sill
  if (o.shutter) {
    const sm = new THREE.MeshStandardMaterial({ color: o.shutter, roughness: 0.85 });
    for (const sx of [-1, 1]) box(0.4, h, 0.04, sm, parent, x + sx * 0.75, y, z + 0.02);
  }
}

/** A pitched roof in local space (the ridge runs along x), with a chimney. */
function pitchedRoof(parent: THREE.Group, w: number, d: number, y: number, col: string, seed: number) {
  const rm = paint('tiles', { base: col, seed, grime: 0.25 });
  const run = Math.hypot(d / 2 + 0.4, 1.15);
  for (const s of [-1, 1]) {
    const slab = box(w + 0.7, 0.14, run, rm, parent, 0, y + 0.55, (s * (d / 2 + 0.4)) / 2);
    slab.rotation.x = s * Math.atan2(1.15, d / 2 + 0.4);
  }
  box(w + 0.5, 0.18, 0.3, rm, parent, 0, y + 1.13, 0);
  const chim = paint('brick', { base: '#9a6a58', seed: seed + 5, grime: 0.3 });
  box(0.55, 1.3, 0.55, chim, parent, w * 0.28, y + 1.2, 0);
  box(0.72, 0.16, 0.72, chim, parent, w * 0.28, y + 1.9, 0);
}

interface BuildingOpts {
  w: number; h: number; d: number; base: string; seed: number; floors?: number; shutter?: string; roofCol?: string; stone?: boolean;
}
/** One Austro-Hungarian block in local space: its front face is +z at z = d/2, its ground floor is stone. */
function building(parent: THREE.Group, o: BuildingOpts, mats: { trim: THREE.Material; glass: THREE.Material }) {
  const g = new THREE.Group();
  parent.add(g);
  const floors = o.floors ?? 3;
  const body = o.stone
    ? paint('stone', { base: o.base, seed: o.seed, grime: 0.2 })
    : paint('plaster', { base: o.base, seed: o.seed, grime: 0.22 });
  box(o.w, o.h, o.d, body, g, 0, o.h / 2, 0);
  const stone = paint('stone', { base: '#b5a88f', seed: o.seed + 2, grime: 0.3 });
  box(o.w + 0.24, 3.3, o.d + 0.24, stone, g, 0, 1.65, 0); // the rusticated ground floor
  box(o.w + 0.34, 0.3, o.d + 0.34, mats.trim, g, 0, 3.42, 0); // the string course
  box(o.w + 0.4, 0.42, o.d + 0.4, mats.trim, g, 0, o.h - 0.1, 0); // the cornice
  const cols = Math.max(2, Math.floor((o.w - 1.6) / 1.9));
  for (let f = 0; f < floors; f++) {
    const y = 4.6 + f * 2.65;
    if (y > o.h - 1.2) break;
    for (let i = 0; i < cols; i++) {
      const x = cols === 1 ? 0 : -((cols - 1) * 1.9) / 2 + i * 1.9;
      windowUnit(g, x, y, o.d / 2 + 0.13, { trim: mats.trim, glass: mats.glass, shutter: o.shutter, tall: f === 0 });
    }
  }
  // the ground floor: arched shop/house windows and a door, on the front face
  const gw = Math.max(2, Math.floor(o.w / 3.1));
  for (let i = 0; i < gw; i++) {
    const x = -((gw - 1) * 3.1) / 2 + i * 3.1;
    if (Math.abs(x) < 1.2) continue; // the door takes the middle
    box(1.5, 2.3, 0.1, mats.trim, g, x, 1.5, o.d / 2 + 0.14);
    plane(1.28, 2.05, mats.glass, g, x, 1.5, o.d / 2 + 0.2);
  }
  const doorM = paint('wood', { base: '#4c3420', seed: o.seed + 7, grime: 0.15 });
  box(1.3, 2.7, 0.12, doorM, g, 0, 1.35, o.d / 2 + 0.15);
  box(1.7, 0.16, 0.5, stone, g, 0, 0.08, o.d / 2 + 0.3);
  pitchedRoof(g, o.w, o.d, o.h + 0.1, o.roofCol ?? '#8a4a3a', o.seed + 11);
  return g;
}

/** A crate of goods (the starter pattern): slatted sides and a paler lid. */
function crate(parent: THREE.Group, x: number, y: number, z: number, s: number, seed: number, ry = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  parent.add(g);
  const side = paint('wood', { base: '#8a6a42', seed, grime: 0.3 });
  const lid = paint('wood', { base: '#a8835c', seed: seed + 1, grime: 0.2 });
  box(s, s * 0.92, s, side, g, 0, s * 0.46, 0);
  box(s * 1.04, s * 0.1, s * 1.04, lid, g, 0, s * 0.95, 0);
  for (const sz of [-1, 1]) box(s * 1.02, s * 0.12, 0.03, lid, g, 0, s * 0.5, sz * (s / 2 + 0.01));
  return g;
}
/** A tied burlap sack. */
function sack(parent: THREE.Group, x: number, z: number, seed: number) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = seed;
  parent.add(g);
  const m = paint('burlap', { base: '#a8895a', seed, grime: 0.25 });
  const body = mesh(new THREE.SphereGeometry(0.34, 12, 10), m, g, 0, 0.36, 0);
  body.scale.set(1, 1.12, 1);
  mesh(new THREE.CylinderGeometry(0.09, 0.14, 0.18, 10), m, g, 0, 0.78, 0);
  const band = mesh(new THREE.TorusGeometry(0.1, 0.024, 6, 14), paint('wood', { base: '#5e4630', seed: seed + 2, grime: 0 }), g, 0, 0.72, 0);
  band.rotation.x = Math.PI / 2;
  return g;
}
/** A wooden barrel (lathe profile, two iron hoops). */
function barrel(parent: THREE.Group, x: number, z: number, seed: number) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  parent.add(g);
  const pts: THREE.Vector2[] = [];
  for (const [r, y] of [[0.26, 0], [0.315, 0.25], [0.335, 0.45], [0.315, 0.65], [0.26, 0.9]] as [number, number][]) pts.push(new THREE.Vector2(r, y));
  mesh(new THREE.LatheGeometry(pts, 14), paint('wood', { base: '#7d5a34', seed, grime: 0.3 }), g);
  const hoop = new THREE.MeshStandardMaterial({ color: '#26262a', roughness: 0.5, metalness: 0.6 });
  for (const y of [0.18, 0.72]) {
    const t = mesh(new THREE.TorusGeometry(y === 0.18 ? 0.3 : 0.3, 0.016, 6, 20), hoop, g, 0, y, 0);
    t.rotation.x = Math.PI / 2;
  }
  return g;
}

/** The grocery's glass: shelves of jars and bottles behind the shopfront (seen in every corner shot). */
function groceryTex() {
  return canvasTexture(512, 384, (c) => {
    c.fillStyle = '#3d2c1c';
    c.fillRect(0, 0, 512, 384);
    const shelf = paintShelf(c);
    for (let s = 0; s < 3; s++) {
      const y = 78 + s * 104;
      c.fillStyle = '#6b4a2a';
      c.fillRect(18, y + 44, 476, 12);
      let x = 30;
      while (x < 470) {
        const w = 18 + hash1(x * 1.7 + s) * 16;
        const h = 30 + hash1(x * 0.9 + s * 3) * 14;
        c.fillStyle = shelf[Math.floor(hash1(x + s * 31) * shelf.length)];
        c.fillRect(x, y + 44 - h, w, h);
        c.fillStyle = 'rgba(240,230,200,0.85)'; // the jar's paper label
        c.fillRect(x + 3, y + 44 - h * 0.62, w - 6, h * 0.3);
        x += w + 7 + hash1(x * 2.3) * 8;
      }
    }
    c.fillStyle = '#54381f'; // the counter
    c.fillRect(0, 356, 512, 28);
    c.fillStyle = 'rgba(255,214,150,0.10)'; // warm lamplight wash
    c.fillRect(0, 0, 512, 384);
  });
}
function paintShelf(c: CanvasRenderingContext2D): string[] {
  void c;
  return ['#7d9b4a', '#b0622f', '#8a3b2e', '#c2a24a', '#5d7d8a', '#94744a'];
}

// ---------------------------------------------------------------- the built world (the starter contract, extended)
export interface World {
  /** The corner lamp's light (the starter contract: looks drive its intensity). */
  lampLight: THREE.PointLight;
  /** The lamp lanterns' glass (the starter contract: looks drive its emissive). */
  lampGlass: THREE.MeshStandardMaterial;
  /** The grocery window's glass (the starter contract: looks drive its emissive and colour). */
  windowGlass: THREE.MeshStandardMaterial;
  /** The 1914 tourer, parked at CAR_STOP facing east. Animate via placeCar / CarRig. */
  car: CarRig;
  /** The "28 June 1914" wall calendar by the grocery's quay wall (the date insert). */
  calendar: THREE.Group;
  /** The war-announcement broadsheet on its crate (move/rotate freely for the insert). */
  warPaper: THREE.Mesh;
  /** The map-of-Europe board: europe.reveal(entente01, central01) draws the alliance lines in. */
  europe: EuropeBoard;
  /** The corner grocery block (awning, sign, goods and all). */
  shop: THREE.Group;
  /** The hospital block with its portico. */
  hospital: THREE.Group;
  /** The corner street-sign post (FRANZ JOSEPH STR. / APPEL QUAI). */
  signPost: THREE.Group;
}

// ---------------------------------------------------------------- buildWorld
export function buildWorld(scene: THREE.Scene): World {
  const R2 = rng(777); // street-dressing jitter (a second stream so the layout constants stay stable)
  void R2;
  const trim = new THREE.MeshStandardMaterial({ color: '#efe6d0', roughness: 0.8 });
  const facadeGlass = new THREE.MeshStandardMaterial({ color: '#54626e', roughness: 0.18, metalness: 0.1 });
  const windowGlass = new THREE.MeshStandardMaterial({ // the STARTER contract material: the grocery's lit window
    map: groceryTex(), emissiveMap: undefined, emissive: '#ffffff', emissiveIntensity: 0,
    color: '#8a97a2', roughness: 0.18, metalness: 0.05,
  });
  windowGlass.emissiveMap = windowGlass.map;
  const lampGlass = new THREE.MeshStandardMaterial({ color: '#ffd9a0', emissive: '#ffb85e', emissiveIntensity: 0, roughness: 0.4 });

  const world = new THREE.Group();
  scene.add(world);
  let hospital: THREE.Group;
  let signPost: THREE.Group;
  const stone = paint('stone', { base: '#a89a80', seed: 21, grime: 0.3 });

  // ---- the ground: one dirt plane under everything, the L-shaped cobbled road, the pavements
  const dirt = mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshStandardMaterial({ color: '#77694f', roughness: 1 }), world, 0, -0.06, 0);
  dirt.rotation.x = -Math.PI / 2;
  dirt.receiveShadow = true;
  const roadShape = new THREE.Shape(); // (shape x = world x, shape y = -world z)
  const roadPts: [number, number][] = [[-3.6, 70], [4.4, 70], [4.4, 3.2], [42, 3.2], [42, -3.2], [4.4, -3.2], [4.4, -70], [-3.6, -70]];
  roadShape.moveTo(roadPts[0][0], roadPts[0][1]);
  for (let i = 1; i < roadPts.length; i++) roadShape.lineTo(roadPts[i][0], roadPts[i][1]);
  roadShape.closePath();
  const road = new THREE.Mesh(new THREE.ShapeGeometry(roadShape), paint('cobbles', { base: '#8d8578', seed: 5, grime: 0.35 }));
  road.geometry.applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2));
  road.position.y = 0.012;
  road.receiveShadow = true;
  world.add(road);
  const pave = paint('slabs', { base: '#b3a88f', seed: 9, grime: 0.25 });
  const pavement = (w: number, d: number, x: number, z: number) => {
    const p = box(w, 0.09, d, pave, world, x, 0.045, z);
    p.receiveShadow = true;
  };
  pavement(1.5, 66.8, 5.15, -36.6); // the quay's east pavement, south of the corner
  pavement(1.5, 66.8, 5.15, 36.6); // …and north of it
  pavement(37.6, 1.5, 23.2, 3.95); // Franz Joseph Street, north side
  pavement(37.6, 1.5, 23.2, -3.95); // …south side
  pavement(0.95, 140, -4.05, 0); // the narrow walk along the parapet

  // ---- the river: parapet and railing on the west edge, the Miljacka below, the far bank
  const parapet = box(0.35, 0.8, 140, stone, world, -4.75, 0.4, 0);
  parapet.receiveShadow = true;
  box(0.5, 0.12, 140, stone, world, -4.75, 0.86, 0);
  const railM = new THREE.MeshStandardMaterial({ color: '#23272c', roughness: 0.45, metalness: 0.6 });
  box(0.05, 0.05, 140, railM, world, -4.78, 1.32, 0, false);
  for (let z = -68; z <= 68; z += 4) box(0.05, 0.44, 0.05, railM, world, -4.78, 1.1, z, false);
  const river = mesh(new THREE.PlaneGeometry(56, 150), new THREE.MeshStandardMaterial({ color: '#3d6a86', roughness: 0.16, metalness: 0.08 }), world, -33, -1.7, 0);
  river.rotation.x = -Math.PI / 2;
  river.receiveShadow = true;
  box(1.2, 3.4, 150, stone, world, -5.6, -1.75, 0); // the embankment wall below the parapet
  box(2.5, 4.2, 150, stone, world, -60.5, -0.4, 0); // the far bank's wall
  const farM = new THREE.MeshStandardMaterial({ color: '#8298ab', roughness: 1 }); // hazy blue silhouettes across the river
  for (let i = 0; i < 9; i++) {
    const z = -64 + i * 15 + hash1(i * 3.7) * 6;
    const h = 6 + hash1(i * 1.3 + 2) * 5;
    box(7 + hash1(i) * 3, h, 9, farM, world, -64 - hash1(i * 2.1) * 4, h / 2 - 1.6, z, false);
  }
  for (const [hx, hz, hr] of [[-95, -55, 42], [-105, 15, 52], [-92, 80, 40]] as [number, number, number][]) { // the hills over the town
    const hill = mesh(new THREE.SphereGeometry(hr, 20, 14), new THREE.MeshStandardMaterial({ color: '#93a884', roughness: 1 }), world, hx, -hr * 0.45, hz, false);
    hill.scale.y = 0.55;
  }

  // ---- the quay's east side: apartment blocks, the hospital among them
  const mats = { trim, glass: facadeGlass };
  const quayBlock = (o: BuildingOpts, zc: number) => {
    const b = building(world, o, mats);
    b.position.set(5.9 + o.d / 2, 0, zc);
    b.rotation.y = -Math.PI / 2; // the front faces the street (-x)
    return b;
  };
  quayBlock({ w: 13, h: 10, d: 6, base: '#e6cf9e', seed: 31, shutter: '#5d7350' }, -30);
  quayBlock({ w: 10, h: 12, d: 6, base: '#dcb98f', seed: 47, shutter: '#71543a' }, -19);
  quayBlock({ w: 8, h: 9, d: 5.5, base: '#e8d9b0', seed: 59 }, -8.5);
  quayBlock({ w: 11, h: 11, d: 6, base: '#e2c491', seed: 67, shutter: '#5d7350' }, 13);
  quayBlock({ w: 9, h: 10, d: 5.5, base: '#ead9ae', seed: 71 }, 23.5);
  quayBlock({ w: 10, h: 12, d: 6, base: '#dcc096', seed: 83, shutter: '#71543a' }, 49);

  // ---- Franz Joseph Street: blocks on both sides past the grocery
  const crossBlock = (o: BuildingOpts, xc: number, side: 1 | -1) => {
    const b = building(world, o, mats);
    b.position.set(xc, 0, side * (4.7 + o.d / 2));
    b.rotation.y = side === 1 ? Math.PI : 0; // north side faces -z, south side faces +z
    return b;
  };
  crossBlock({ w: 10, h: 11, d: 6, base: '#e4cda0', seed: 91, shutter: '#5d7350' }, 19.5, 1);
  crossBlock({ w: 11, h: 10, d: 6, base: '#dbc094', seed: 97 }, 30.5, 1);
  crossBlock({ w: 12, h: 11, d: 6, base: '#e8d3a4', seed: 103, shutter: '#71543a' }, 13, -1);
  crossBlock({ w: 10, h: 9, d: 5.5, base: '#dfc491', seed: 109 }, 25, -1);

  // ---- the corner grocery (Schiller's): the block the whole story turns on
  const shop = new THREE.Group();
  world.add(shop);
  {
    const plaster = paint('plaster', { base: '#e9d3a0', seed: 113, grime: 0.2 });
    box(7.8, 9.5, 7.4, plaster, shop, 9.5, 4.75, 8.3);
    box(8.0, 3.3, 7.6, stone, shop, 9.5, 1.65, 8.3);
    box(8.1, 0.3, 7.7, trim, shop, 9.5, 3.42, 8.3);
    box(8.2, 0.42, 7.8, trim, shop, 9.5, 9.4, 8.3);
    const roofG = new THREE.Group();
    roofG.position.set(9.5, 9.55, 8.3);
    shop.add(roofG);
    pitchedRoof(roofG, 7.8, 7.4, 0, '#7d4a3c', 121);
    // the front (faces -z, towards Franz Joseph Street): a subgroup turned around, so local +z is the street side
    const front = new THREE.Group();
    front.position.set(9.5, 0, 4.6);
    front.rotation.y = Math.PI;
    shop.add(front);
    for (const fy of [4.6, 7.25]) for (const fx of [-2.2, 0, 2.2])
      windowUnit(front, fx, fy, 0.13, { trim, glass: facadeGlass, shutter: '#4f6b46', tall: fy === 4.6 });
    // the shop window: shelves of jars behind glass (the film's windowGlass — it glows with the looks)
    box(3.5, 2.3, 0.1, trim, front, -1.1, 1.5, 0.14);
    plane(3.2, 2.0, windowGlass, front, -1.1, 1.5, 0.2);
    box(0.05, 2.0, 0.05, trim, front, -1.1, 1.5, 0.22);
    box(3.2, 0.05, 0.05, trim, front, -1.1, 1.5, 0.22);
    // the shop door (GROCER_DOOR in world space)
    const doorM = paint('wood', { base: '#3f5a3a', seed: 131, grime: 0.2 });
    box(1.15, 2.6, 0.1, trim, front, 2.9, 1.42, 0.14);
    box(0.95, 2.4, 0.09, doorM, front, 2.9, 1.32, 0.17);
    mesh(new THREE.SphereGeometry(0.045, 10, 8), new THREE.MeshStandardMaterial({ color: '#c8a050', roughness: 0.3, metalness: 0.7 }), front, 2.55, 1.3, 0.24);
    box(1.3, 0.14, 0.55, stone, front, 2.9, 0.07, 0.35);
    // the board, the awning and its poles
    plane01(5.8, 1.05, new THREE.MeshStandardMaterial({ map: shopSignTex(), roughness: 0.7 }), front, 0, 3.78, 0.16);
    const awn = plane(5.9, 1.7, new THREE.MeshStandardMaterial({ map: awningTex(), roughness: 0.9, side: THREE.DoubleSide }), front, 0, 2.75, 0.85);
    awn.rotation.x = -0.5;
    const poleM = new THREE.MeshStandardMaterial({ color: '#3a3f45', roughness: 0.5, metalness: 0.5 });
    for (const px of [-2.8, 2.8]) mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.0, 8), poleM, front, px, 1.0, 1.29);
    // the hanging sign over the quay pavement, by the corner
    const ironM = new THREE.MeshStandardMaterial({ color: '#23272c', roughness: 0.5, metalness: 0.55 });
    box(0.95, 0.06, 0.06, ironM, shop, 5.28, 3.38, 4.42);
    mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 6), ironM, shop, 4.92, 3.18, 4.42);
    const hangMat = new THREE.MeshStandardMaterial({ map: hangingSignTex(), roughness: 0.7 });
    const hangA = plane01(0.74, 0.74, hangMat, shop, 4.914, 2.78, 4.42);
    hangA.rotation.y = -Math.PI / 2; // faces the quay (-x): readable, not mirrored
    const hangB = plane01(0.74, 0.74, hangMat, shop, 4.926, 2.78, 4.42);
    hangB.rotation.y = Math.PI / 2; // faces the street (+x)
    // goods out front: crates, sacks, barrels
    crate(shop, 11.9, 0, 3.35, 0.62, 141, 0.2);
    crate(shop, 12.62, 0, 3.85, 0.55, 149, -0.15);
    crate(shop, 11.9, 0.6, 3.35, 0.5, 157, 0.5);
    sack(shop, 7.55, 3.45, 163);
    sack(shop, 8.1, 3.2, 167);
    barrel(shop, 12.95, 2.6, 173);
    barrel(shop, 11.35, 2.85, 179);
  }
  // the calendar on the shop's quay wall, beside the corner (the date insert lives here)
  const calendar = new THREE.Group();
  calendar.position.set(5.42, 1.95, 5.9);
  calendar.rotation.y = -Math.PI / 2; // faces the quay (-x)
  world.add(calendar);
  box(1.0, 1.32, 0.05, paint('wood', { base: '#6b4a2a', seed: 181, grime: 0.2 }), calendar, 0, 0, 0);
  plane01(0.9, 1.2, new THREE.MeshStandardMaterial({ map: calendarTex(), roughness: 0.85 }), calendar, 0, 0, 0.035);

  // ---- the hospital: a stone block on the quay with a portico and its sign
  {
    const hosp = building(world, { w: 13, h: 10, d: 6, base: '#cfc4a8', seed: 191, floors: 2, stone: true, roofCol: '#6e4a3e' }, mats);
    hosp.position.set(8.6, 0, HOSPITAL_MARK.z);
    hosp.rotation.y = -Math.PI / 2;
    hospital = hosp;
    const colM = paint('stone', { base: '#c9bda0', seed: 197, grime: 0.15 });
    box(6.6, 0.3, 1.7, colM, hosp, 0, 0.15, 3.75); // the portico floor
    for (const cx of [-2.4, -0.8, 0.8, 2.4]) mesh(new THREE.CylinderGeometry(0.16, 0.19, 3.3, 12), colM, hosp, cx, 1.95, 4.35);
    box(6.8, 0.5, 1.9, colM, hosp, 0, 3.85, 3.8); // the entablature
    for (const s of [-1, 1]) {
      const ped = box(7.0, 0.13, 1.25, colM, hosp, 0, 4.32, 3.8 + s * 0.48);
      ped.rotation.x = s * 0.5;
    }
    const red = new THREE.MeshStandardMaterial({ color: '#b0271f', roughness: 0.6 });
    box(0.17, 0.52, 0.05, red, hosp, 0, 4.32, 4.42, false); // the cross over the door
    box(0.52, 0.17, 0.05, red, hosp, 0, 4.32, 4.42, false);
    plane01(3.2, 1.05, new THREE.MeshStandardMaterial({ map: hospitalSignTex(), roughness: 0.8 }), hosp, 0, 5.7, 3.14);
  }

  // ---- street furniture: the corner sign post, lamps, plane trees
  {
    const ironM = new THREE.MeshStandardMaterial({ color: '#23272c', roughness: 0.5, metalness: 0.55 });
    const post = new THREE.Group();
    post.position.set(4.8, 0, 3.52);
    world.add(post);
    signPost = post;
    mesh(new THREE.CylinderGeometry(0.035, 0.05, 3.1, 10), ironM, post, 0, 1.55, 0);
    mesh(new THREE.SphereGeometry(0.06, 10, 8), ironM, post, 0, 3.14, 0);
    const signPair = (tex: THREE.Texture, y: number, ry: number) => {
      const sg = new THREE.Group();
      sg.position.y = y;
      sg.rotation.y = ry;
      post.add(sg);
      box(1.86, 0.5, 0.045, ironM, sg, 0, 0, 0);
      const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 });
      plane01(1.8, 0.44, m, sg, 0, 0, 0.028);
      const back = plane01(1.8, 0.44, m, sg, 0, 0, -0.028);
      back.rotation.y = Math.PI;
    };
    signPair(streetSignTex('FRANZ JOSEPH STR.'), 2.68, 0); // read from the quay
    signPair(streetSignTex('APPEL QUAI'), 2.08, Math.PI / 2); // read along the street
  }
  const lampPost = (x: number, z: number, ax: number, az: number) => {
    const lp = new THREE.Group();
    lp.position.set(x, 0, z);
    world.add(lp);
    const ironM = new THREE.MeshStandardMaterial({ color: '#20242a', roughness: 0.45, metalness: 0.6 });
    mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.3, 10), ironM, lp, 0, 0.15, 0);
    mesh(new THREE.CylinderGeometry(0.04, 0.06, 2.9, 10), ironM, lp, 0, 1.6, 0);
    const arm = box(0.05, 0.05, 0.6, ironM, lp, ax * 0.22, 3.06, az * 0.22);
    arm.rotation.y = Math.atan2(ax, az);
    const cap = mesh(new THREE.CylinderGeometry(0.02, 0.18, 0.15, 4), ironM, lp, ax * 0.42, 3.12, az * 0.42);
    cap.rotation.y = Math.PI / 4;
    box(0.21, 0.27, 0.21, lampGlass, lp, ax * 0.42, 2.9, az * 0.42);
    mesh(new THREE.SphereGeometry(0.035, 8, 6), ironM, lp, ax * 0.42, 2.72, az * 0.42);
    return lp;
  };
  lampPost(LAMP.x, LAMP.z, -1, 0); // THE corner lamp — its light is the World's lampLight
  lampPost(4.85, -22, -1, 0);
  lampPost(4.85, 20, -1, 0);
  lampPost(4.85, 46, -1, 0);
  lampPost(16, 3.95, 0, -1);
  lampPost(28, -3.95, 0, 1);
  const lampLight = new THREE.PointLight('#ffb366', 0, 0, 2);
  lampLight.position.set(LAMP.x - 0.42, 2.95, LAMP.z);
  scene.add(lampLight);

  const tree = (x: number, z: number, s: number, seed: number) => {
    const tg = new THREE.Group();
    tg.position.set(x, 0, z);
    tg.scale.setScalar(s);
    world.add(tg);
    mesh(new THREE.CylinderGeometry(0.09, 0.14, 1.7, 8), paint('wood', { base: '#5e4630', seed, grime: 0.4 }), tg, 0, 0.85, 0);
    const leaf = new THREE.MeshStandardMaterial({ color: '#5d7d36', roughness: 1, flatShading: true });
    const leaf2 = new THREE.MeshStandardMaterial({ color: '#6d8c40', roughness: 1, flatShading: true });
    mesh(new THREE.SphereGeometry(1.35, 10, 8), leaf, tg, 0, 2.6, 0);
    mesh(new THREE.SphereGeometry(0.95, 10, 8), leaf2, tg, 0.8, 2.1, 0.3);
    mesh(new THREE.SphereGeometry(0.85, 10, 8), leaf2, tg, -0.75, 2.2, -0.35);
  };
  tree(5.3, -26, 1.05, 211);
  tree(5.3, -13, 0.95, 223);
  tree(5.3, 17, 1.0, 227);
  tree(5.3, 44, 1.1, 229);
  tree(10.5, 4.05, 0.9, 233);
  tree(20, -4.05, 1.0, 239);

  // ---- the finale board, waiting on the quay south of the corner
  const europe = buildEuropeBoard();
  europe.group.position.set(4.95, 1.78, -6.2);
  europe.group.rotation.y = -Math.PI / 2; // faces the street
  world.add(europe.group);

  // ---- the war broadsheet, left on a crate at the south corner
  crate(world, 5.2, 0, -3.95, 0.55, 241, 0.3);
  const warPaper = plane01(0.62, 0.83, new THREE.MeshStandardMaterial({ map: warPaperTex(), roughness: 0.85, side: THREE.DoubleSide }), world, 5.2, 0.6, -3.95);
  warPaper.rotation.set(-Math.PI / 2 + 0.14, 0, 0.25);

  // ---- the car, parked at the stop: the frozen moment, facing east into Franz Joseph Street
  const car = buildCar();
  placeCar(car, CAR_STOP.x, CAR_STOP.z, HEADING_EAST);
  world.add(car.group);

  return { lampLight, lampGlass, windowGlass, car, calendar, warPaper, europe, shop, hospital, signPost };
}

// ---------------------------------------------------------------- effects factories (the film triggers them by time)
// All engine clocks here are ABSOLUTE (puff births and debris births are baked with t0, exactly like vfx's
// buildBlast): call update(t) with the film's absolute time every frame.
export interface BombFx {
  group: THREE.Group;
  /** The burst's embers: the film sets embers.mat.uniforms.uScale.value = core.H * 0.9 each frame (mill's pattern). */
  embers: Embers;
  /** Drive with absolute time; the burst fires at the t0 given to the factory. Inert outside its life. */
  update: (t: number) => void;
}
/** The morning bomb: a fire burst, a smoke column and a dust ring at `origin`, debris and embers, a flash and a light kick. */
export function buildBombFx(scene: THREE.Scene, origin: THREE.Vector3, t0: number): BombFx {
  const g = new THREE.Group();
  scene.add(g);
  const FR = rng(19140628);
  const spin = (s: number) => V((FR() - 0.5) * s, (FR() - 0.5) * s, (FR() - 0.5) * s);
  const fire: Puff[] = [];
  for (let i = 0; i < 12; i++) { // the fire core
    const a = FR() * Math.PI * 2;
    fire.push({
      birth: t0 + FR() * 0.1, life: 0.9 + FR() * 0.7,
      origin: origin.clone().add(V(Math.cos(a) * 0.25, 0.15 + FR() * 0.3, Math.sin(a) * 0.25)),
      dir: V(Math.cos(a) * 0.5, 1.1, Math.sin(a) * 0.5).normalize(), dist: 1.7, expand: 0.4,
      rise: 1.5, buoy: 0.5, size: 0.5 + FR() * 0.35, grow: 0.16, heat0: 1, cool: 0.4,
      spin: spin(5), shade: 0.6 + FR() * 0.2, wind: V(0.3, 0, 0.1),
    });
  }
  const smoke: Puff[] = [];
  for (let i = 0; i < 14; i++) { // the smoke column
    const a = FR() * Math.PI * 2;
    smoke.push({
      birth: t0 + 0.15 + FR() * 0.6, life: 3.4 + FR() * 2.2,
      origin: origin.clone().add(V(Math.cos(a) * 0.7, 0.3 + FR() * 0.5, Math.sin(a) * 0.7)),
      dir: V(Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4).normalize(), dist: 1.2, expand: 1,
      rise: 2.6, buoy: -0.3, size: 0.35 + FR() * 0.25, grow: 0.5, heat0: 0.4, cool: 0.4,
      spin: spin(2.4), shade: 0.5 + FR() * 0.25, wind: V(0.6, 0, 0.15),
    });
  }
  const dust: Puff[] = [];
  for (let i = 0; i < 14; i++) { // the dust ring at street level
    const a = (i / 14) * Math.PI * 2 + FR() * 0.3;
    dust.push({
      birth: t0 + 0.04 + FR() * 0.1, life: 1.1 + FR() * 0.7,
      origin: origin.clone().add(V(0, 0.16, 0)),
      dir: V(Math.cos(a), 0.1, Math.sin(a)).normalize(), dist: 2.6 + FR() * 1.2, expand: 0.35,
      rise: 0.5, buoy: 0, size: 0.22 + FR() * 0.18, grow: 0.2, heat0: 0, cool: 1,
      spin: spin(3), shade: 0.75 + FR() * 0.2, wind: V(0.35, 0, 0.08),
    });
  }
  const systems: PuffSystem[] = [];
  const mkSys = (puffs: Puff[], smokeCol: string, seed: number, glow: number) => {
    const sys = new PuffSystem(puffs, smokeCol, seed);
    sys.mat.uniforms.uSun.value.copy(SUN_DIR);
    sys.mat.uniforms.uSunCol.value.set('#fff2d8');
    sys.mat.uniforms.uAmb.value.set('#8a97a8');
    sys.mat.uniforms.uGlowPos.value.copy(origin);
    sys.mat.uniforms.uGlow.value = glow;
    g.add(sys.mesh);
    systems.push(sys);
    return sys;
  };
  mkSys(fire, '#5a4a42', 1, 1.4);
  mkSys(smoke, '#7a756f', 2, 0.5);
  mkSys(dust, '#c9b48f', 3, 0);
  const debris = new Debris(origin.clone().add(V(0, 0.4, 0)), t0, 26, 19140628);
  g.add(debris.mesh);
  const embers = new Embers(origin.clone(), 26, 19140629);
  g.add(embers.points);
  const flash = new Flash(origin.clone().add(V(0, 0.55, 0)), V(origin.x, 0.03, origin.z));
  g.add(flash.core);
  g.add(flash.ring);
  const light = new THREE.PointLight('#ffb35c', 0, 15, 2);
  light.position.copy(origin).add(V(0, 1, 0));
  g.add(light);
  return {
    group: g,
    embers,
    update: (t) => {
      const age = t - t0;
      const after = age >= 0;
      for (const s of systems) s.update(t);
      debris.mesh.visible = after;
      if (after) debris.update(t);
      embers.points.visible = after;
      embers.mat.uniforms.uAge.value = after ? age : -1;
      const fi = after && age < 0.6 ? Math.exp(-age * 7) : 0; // the flash envelope
      flash.coreMat.uniforms.uI.value = 3.2 * fi;
      flash.ringMat.uniforms.uI.value = 2.2 * fi;
      flash.ringMat.uniforms.uP.value = clamp01(age / 0.6);
      light.intensity = after ? 90 * Math.exp(-age * 6) + 22 * Math.exp(-age * 1.1) : 0;
    },
  };
}

export interface WarSmoke {
  group: THREE.Group;
  update: (t: number) => void;
}
/** Slow grey smoke over the rooftops for the war beats: big soft puffs born staggered from t0, drifting east. */
export function buildWarSmoke(scene: THREE.Scene, t0: number): WarSmoke {
  const g = new THREE.Group();
  scene.add(g);
  const FR = rng(19140728);
  const puffs: Puff[] = [];
  for (let i = 0; i < 22; i++) {
    puffs.push({
      birth: t0 + FR() * 20, life: 15 + FR() * 8,
      origin: V(-6 + FR() * 36, 6.5 + FR() * 4.5, -30 + FR() * 75),
      dir: V(0.3, 1, 0.1).normalize(), dist: 2.5, expand: 3,
      rise: 1.1, buoy: 0.04, size: 1.8 + FR() * 1.2, grow: 2.5, heat0: 0, cool: 1,
      spin: V((FR() - 0.5), (FR() - 0.5), (FR() - 0.5)), shade: 0.45 + FR() * 0.2, wind: V(0.85, 0, 0.2),
    });
  }
  const sys = new PuffSystem(puffs, '#6a6d72', 7);
  sys.mat.uniforms.uSun.value.copy(SUN_DIR);
  sys.mat.uniforms.uSunCol.value.set('#ffe8c8');
  sys.mat.uniforms.uAmb.value.set('#7d8a99');
  sys.mat.uniforms.uGlow.value = 0;
  g.add(sys.mesh);
  return {
    group: g,
    update: (t) => {
      sys.update(t);
    },
  };
}

export interface MuzzleFlash {
  /** Position this group at the pistol's muzzle (and aim it with rotation); update() does the rest. */
  group: THREE.Group;
  light: THREE.PointLight;
  /** `shots` = the absolute times of the shots; a flash lives 0.13 s after each. */
  update: (t: number, shots: number[]) => void;
}
/** A pistol muzzle flash: a hot core (vfx Flash), a star of crossed planes and a light kick, fired by the shot times. */
export function buildMuzzleFlash(): MuzzleFlash {
  const g = new THREE.Group();
  const flash = new Flash(V(0, 0, 0), V(0, -1.35, 0)); // core at the muzzle, its ring on the street below
  g.add(flash.core);
  g.add(flash.ring);
  flash.core.scale.setScalar(0.32);
  flash.ring.scale.setScalar(0.5);
  const star = new THREE.Group();
  const starM = new THREE.MeshBasicMaterial({ color: '#ffd9a0', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (let i = 0; i < 3; i++) {
    const p = mesh(new THREE.PlaneGeometry(0.62, 0.1), starM, star, 0.22, 0, 0, false);
    p.rotation.z = (i * Math.PI) / 3;
    const q = mesh(new THREE.PlaneGeometry(0.62, 0.1), starM, star, 0.22, 0, 0, false);
    q.rotation.y = Math.PI / 2;
    q.rotation.z = (i * Math.PI) / 3 + 0.4;
  }
  star.visible = false;
  g.add(star);
  const light = new THREE.PointLight('#ffd9a0', 0, 7, 2);
  g.add(light);
  g.visible = false;
  return {
    group: g,
    light,
    update: (t, shots) => {
      let lt = -1;
      for (const s of shots) {
        const d = t - s;
        if (d >= 0 && d < 0.13 && (lt < 0 || d < lt)) lt = d;
      }
      if (lt < 0) {
        g.visible = false;
        light.intensity = 0;
        star.visible = false;
        flash.coreMat.uniforms.uI.value = 0;
        flash.ringMat.uniforms.uI.value = 0;
        return;
      }
      g.visible = true;
      const k = 1 - lt / 0.13;
      flash.coreMat.uniforms.uI.value = 3.5 * k;
      flash.ringMat.uniforms.uI.value = 1.6 * k;
      flash.ringMat.uniforms.uP.value = lt / 0.13;
      star.visible = true;
      star.scale.setScalar(0.7 + lt * 4);
      starM.opacity = 0.95 * k;
      light.intensity = 30 * k;
    },
  };
}
