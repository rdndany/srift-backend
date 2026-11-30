import * as THREE from 'three';
import type { VehicleLike } from './clientSession';
import { BOAT_DECK, VEHICLE_SPECS } from '@solrift/shared';
import type { EntityLight } from './entityLight';

type RGB = [number, number, number];

function hash(x: number, y: number, s: number): number {
  let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** A 16x16 texture painted by a function, nearest-filtered like the rest of the game. */
function paint(fn: (x: number, y: number) => RGB): THREE.DataTexture {
  const data = new Uint8Array(16 * 16 * 4);
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const [r, g, b] = fn(x, y);
      const i = (y * 16 + x) * 4;
      data[i] = Math.max(0, Math.min(255, r));
      data[i + 1] = Math.max(0, Math.min(255, g));
      data[i + 2] = Math.max(0, Math.min(255, b));
      data[i + 3] = 255;
    }
  const t = new THREE.DataTexture(data, 16, 16, THREE.RGBAFormat);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** A 16-wide white texture whose picture is its transparency (foam): `fn` says how opaque each square is, 0..1. */
function paintFoam(w: number, h: number, fn: (x: number, y: number) => number): THREE.DataTexture {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      // Each square is either foam or clear: a ragged edge, not a blur.
      const on = fn(x, y) > hash(x, y, 91) ? 255 : 0;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = on;
    }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

const jit = (c: RGB, amt: number, x: number, y: number, s: number): RGB => {
  const d = (hash(x, y, s) - 0.5) * 2 * amt;
  return [c[0] + d, c[1] + d, c[2] + d];
};

const TEXTURES = {
  iron: () => paint((x, y) => (x % 8 === 0 || y % 8 === 0 ? jit([112, 116, 124], 6, x, y, 1) : jit([158, 162, 170], 8, x, y, 2))),
  inside: () => paint((x, y) => jit([88, 92, 100], 8, x, y, 3)),
  wheel: () => paint((x, y) => jit([48, 50, 56], 6, x, y, 4)),
  planks: () => paint((x, y) => (y % 4 === 3 ? jit([120, 88, 50], 6, x, y, 5) : jit([166, 128, 78], 10, x, y, 6))),
  planksDark: () => paint((x, y) => (y % 4 === 3 ? jit([96, 70, 40], 6, x, y, 7) : jit([136, 102, 62], 10, x, y, 8))),
  /** A boat's gunwale: a pale strip along the rim. */
  rim: () => paint((x, y) => (x % 8 === 0 ? jit([150, 112, 66], 6, x, y, 9) : jit([196, 156, 98], 9, x, y, 10))),
  /** The painted band round a hull. */
  paint: () => paint((x, y) => (y % 8 < 2 ? jit([226, 214, 190], 6, x, y, 11) : jit([54, 104, 140], 8, x, y, 12))),
} as const;
type TextureName = keyof typeof TEXTURES;

/** Foam round a hull afloat: a ragged ring at the waterline (over a plane 2 wide and 2.5 long, the hull in the middle). */
let ringTexture: THREE.DataTexture | null = null;
function foamRing(): THREE.DataTexture {
  ringTexture ??= paintFoam(32, 40, (x, y) => {
    const u = ((x + 0.5) / 32) * 2 - 1;
    const v = ((y + 0.5) / 40) * 2 - 1;
    // How far out from the hull's outline, as a fraction: 1 is the hull's side.
    const e = Math.hypot(u / 0.56, (v * 1.25 - 0.1) / 1.0);
    if (e < 0.9 || e > 1.55) return 0;
    return 1 - (e - 0.9) / 0.65;
  });
  return ringTexture;
}

/** The wake: a V of foam spreading out behind the stern (over a plane 2.6 wide and 3.2 long, the boat at the near end). */
let wakeTexture: THREE.DataTexture | null = null;
function foamWake(): THREE.DataTexture {
  wakeTexture ??= paintFoam(24, 32, (x, y) => {
    const u = ((x + 0.5) / 24) * 2 - 1;
    // Distance behind the boat, 0 at the stern and 1 at the far edge (the top row of the texture is the near end).
    const d = 1 - (y + 0.5) / 32;
    const c = 0.14 + 0.82 * d;
    const arm = Math.max(0, 1 - Math.abs(Math.abs(u) - c) / 0.16) * Math.pow(1 - d, 0.7);
    const churn = Math.abs(u) < 0.2 ? Math.max(0, 0.6 - d * 1.4) : 0;
    return Math.max(arm, churn);
  });
  return wakeTexture;
}

const texCache = new Map<TextureName, THREE.DataTexture>();
function texture(name: TextureName): THREE.DataTexture {
  let t = texCache.get(name);
  if (!t) {
    t = TEXTURES[name]();
    texCache.set(name, t);
  }
  return t;
}

const geoCache = new Map<string, THREE.BoxGeometry>();
function box(w: number, h: number, d: number): THREE.BoxGeometry {
  const key = `${w},${h},${d}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    geoCache.set(key, g);
  }
  return g;
}

interface Part {
  mat: THREE.MeshBasicMaterial;
}

interface View {
  group: THREE.Group;
  parts: Part[];
  /** A boat: the hull and what rides on it (it bobs and leans on the water; the foam does not). */
  hull?: THREE.Group;
  oars?: { pivot: THREE.Group; arm: THREE.Group; side: 1 | -1 }[];
  ring?: THREE.Mesh;
  wake?: THREE.Mesh;
  /** The foam's materials (lit like the rest, but never flash red). */
  foam?: THREE.MeshBasicMaterial[];
  /** Where it was drawn last (the people who sit in it are put by this), and whether somebody sits in it. */
  at?: { x: number; y: number; z: number; yaw: number; kind: 'minecart' | 'boat'; rider: boolean };
  /** What the boat did last frame, for the lean and the bob. */
  motion?: { yaw: number; rate: number; speed: number; phase: number; stroke: number; roll: number; pitch: number; lift: number; rowing: number };
}

interface Place {
  parent?: THREE.Object3D;
  rx?: number;
  ry?: number;
  rz?: number;
}

/** Add a box (size w, h, d, centred at x, y, z) to a group (or to `at.parent`, turned by `at`). */
function addBox(view: View, tex: TextureName, w: number, h: number, d: number, x: number, y: number, z: number, at: Place = {}): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({ map: texture(tex) });
  const mesh = new THREE.Mesh(box(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0);
  (at.parent ?? view.group).add(mesh);
  view.parts.push({ mat });
  return mesh;
}

/** A minecart: an open iron box on four small wheels, longer along its heading (-z) than wide. */
function buildCart(): View {
  const v: View = { group: new THREE.Group(), parts: [] };
  addBox(v, 'inside', 0.78, 0.06, 0.96, 0, 0.2, 0); // the floor
  addBox(v, 'iron', 0.06, 0.46, 0.96, 0.36, 0.43, 0); // sides
  addBox(v, 'iron', 0.06, 0.46, 0.96, -0.36, 0.43, 0);
  addBox(v, 'iron', 0.78, 0.46, 0.06, 0, 0.43, 0.45); // ends
  addBox(v, 'iron', 0.78, 0.46, 0.06, 0, 0.43, -0.45);
  for (const sx of [-0.3, 0.3])
    for (const sz of [-0.32, 0.32]) addBox(v, 'wheel', 0.1, 0.18, 0.18, sx, 0.09, sz);
  return v;
}

/** Height of the hull's rim above the boat's origin. */
const RIM = 0.5;
/** Where the water's surface lies against the boat when it floats (see `stepBoat`: it rides 0.35 under the surface, the sea is drawn 0.025 under a block's top). */
const WATERLINE = 0.325;

/**
 * A boat: a rowing boat with a pointed bow, a raised stern bench, thwarts to sit on and a pair of oars. The deck is `BOAT_DECK` above
 * the origin and the rim `RIM`; the water stands between them, so a mask over the open top keeps the sea out of it (see below).
 */
function buildBoat(): View {
  const v: View = { group: new THREE.Group(), parts: [] };
  const hull = new THREE.Group();
  v.hull = hull;
  v.group.add(hull);
  const on = { parent: hull };
  const SIDE = 0.46;
  // The bottom: a flat deck, narrowing towards the bow in steps.
  addBox(v, 'planks', 0.84, 0.06, 1.35, 0, BOAT_DECK - 0.03, 0.12, on);
  // (the three pieces meet edge to edge, so no two faces lie in the same plane and fight over the pixel)
  addBox(v, 'planks', 0.62, 0.06, 0.255, 0, BOAT_DECK - 0.03, -0.6825, on);
  addBox(v, 'planks', 0.26, 0.06, 0.16, 0, BOAT_DECK - 0.03, -0.89, on);
  // The sides, with a painted band, and the bow's two planes meeting in a point.
  for (const s of [1, -1]) {
    addBox(v, 'planksDark', 0.08, 0.34, 1.35, SIDE * s, 0.31, 0.12, on);
    // (the bands are a little shorter than the planks they are painted on: ends in the same plane would flicker)
    addBox(v, 'paint', 0.09, 0.1, 1.31, SIDE * s, 0.4, 0.12, on);
    addBox(v, 'planksDark', 0.08, 0.336, 0.72, 0.23 * s, 0.309, -0.8, { parent: hull, ry: 0.75 * s });
    addBox(v, 'paint', 0.09, 0.1, 0.68, 0.23 * s, 0.4, -0.8, { parent: hull, ry: 0.75 * s });
    // The gunwale along the top.
    addBox(v, 'rim', 0.13, 0.04, 1.4, SIDE * s, RIM - 0.01, 0.12, on);
    // (a hair higher than the side's gunwale, which it overlaps at the corner)
    addBox(v, 'rim', 0.13, 0.04, 0.76, 0.23 * s, RIM + 0.004, -0.8, { parent: hull, ry: 0.75 * s });
  }
  // The stern: a transom and a bench across it. The bow: a stem that leans forward.
  addBox(v, 'planksDark', 0.88, 0.4, 0.08, 0, 0.34, 0.8, on);
  addBox(v, 'rim', 0.9, 0.04, 0.12, 0, RIM + 0.03, 0.8, on);
  addBox(v, 'planks', 0.82, 0.05, 0.2, 0, 0.36, 0.66, on);
  addBox(v, 'planksDark', 0.12, 0.42, 0.12, 0, 0.5, -0.99, { parent: hull, rx: -0.4 });
  // Thwarts: the one the rider sits on, and one forward.
  addBox(v, 'planks', 0.84, 0.05, 0.2, 0, 0.34, 0.02, on);
  addBox(v, 'planks', 0.66, 0.05, 0.14, 0, 0.34, -0.42, on);
  // Oars in their locks, either side of the rider's thwart.
  v.oars = [];
  for (const side of [1, -1] as const) {
    const pivot = new THREE.Group();
    pivot.position.set(SIDE * side, RIM + 0.05, 0.02);
    const arm = new THREE.Group();
    pivot.add(arm);
    addBox(v, 'planks', 1.3, 0.045, 0.045, 0.42 * side, 0, 0, { parent: arm });
    addBox(v, 'planksDark', 0.3, 0.03, 0.15, 1.02 * side, 0, 0, { parent: arm });
    hull.add(pivot);
    v.oars.push({ pivot, arm, side });
  }
  // The water would otherwise show inside the hull (the sea stands above its deck): a flat patch over the open top, in the shape of the
  // inside of the hull, that draws no colour but hides the sea behind it. It is drawn after the hull (renderOrder) and before the water.
  const shape = new THREE.Shape();
  shape.moveTo(-0.42, -0.76);
  shape.lineTo(0.42, -0.76);
  shape.lineTo(0.42, 0.53);
  shape.lineTo(0, 0.96);
  shape.lineTo(-0.42, 0.53);
  shape.closePath();
  const maskGeo = new THREE.ShapeGeometry(shape);
  maskGeo.rotateX(-Math.PI / 2);
  const maskMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, side: THREE.DoubleSide });
  const mask = new THREE.Mesh(maskGeo, maskMat);
  mask.position.y = RIM - 0.02;
  mask.renderOrder = 1;
  mask.userData.noShadow = true;
  hull.add(mask);
  v.parts.push({ mat: maskMat });
  // Foam at the waterline, and the wake behind (flat on the water; these do not lean with the hull).
  v.foam = [];
  const foam = (tex: THREE.DataTexture, w: number, d: number, z: number): THREE.Mesh => {
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, WATERLINE + 0.02, z);
    m.renderOrder = 3;
    m.userData.noShadow = true;
    v.group.add(m);
    v.foam!.push(mat);
    return m;
  };
  v.ring = foam(foamRing(), 2, 2.5, 0);
  v.wake = foam(foamWake(), 2.6, 3.2, 0.8 + 1.6);
  return v;
}

/** How a rider sits (see `VehicleRenderer.seatAt`). */
export interface SeatInfo {
  kind: 'minecart' | 'boat';
  yaw: number;
  drop: number;
  phase: number;
  row: number;
}

/** Draws minecarts and boats. */
export class VehicleRenderer {
  readonly group = new THREE.Group();
  private views = new Map<number, View & { kind: string }>();

  private env: EntityLight | null = null;
  private readonly tint = new THREE.Color();

  /** Light vehicles from the world (sky colour, caves, torches) instead of by the time of day alone. */
  setEnvironment(env: EntityLight): void {
    this.env = env;
  }

  /** Tell whether a spot is in water (a boat only leans and bobs, and makes foam, when it floats). */
  setWater(isWater: (x: number, y: number, z: number) => boolean): void {
    this.isWater = isWater;
  }

  private isWater: (x: number, y: number, z: number) => boolean = () => true;
  private clock = 0;

  sync(vehicles: readonly VehicleLike[], brightness: number, dt = 1 / 60): void {
    const flat = 0.55 + 0.45 * brightness;
    const seen = new Set<number>();
    const step = Math.min(Math.max(dt, 0), 0.1);
    this.clock += step;
    for (const v of vehicles) {
      seen.add(v.id);
      let view = this.views.get(v.id);
      if (!view) {
        const b = v.kind === 'boat' ? buildBoat() : buildCart();
        view = { ...b, kind: v.kind };
        this.views.set(v.id, view);
        this.group.add(view.group);
      }
      view.group.position.set(v.x, v.y, v.z);
      view.group.rotation.y = v.yaw;
      view.at = { x: v.x, y: v.y, z: v.z, yaw: v.yaw, kind: v.kind, rider: !!v.rider };
      if (view.hull) this.moveBoat(view, v, step);
      // A hit makes it flash red for a moment.
      const hit = v.hurt < 0.25;
      let lr = flat;
      let lg = flat;
      let lb = flat;
      if (this.env) {
        this.env.at(v.x, v.y, v.z, this.tint);
        lr = this.tint.r;
        lg = this.tint.g;
        lb = this.tint.b;
      }
      for (const p of view.parts) p.mat.color.setRGB(hit ? lr * 1.25 : lr, hit ? lg * 0.5 : lg, hit ? lb * 0.5 : lb);
      if (view.foam) for (const f of view.foam) f.color.setRGB(lr, lg, lb);
    }
    for (const [id, view] of this.views) {
      if (seen.has(id)) continue;
      this.group.remove(view.group);
      for (const p of view.parts) p.mat.dispose();
      if (view.foam) for (const f of view.foam) f.dispose();
      for (const m of [view.ring, view.wake]) m?.geometry.dispose();
      this.views.delete(id);
    }
  }

  /**
   * Where a figure at (x, y, z) sits, if it is in a boat or a cart: the heading of the vehicle, how far down the figure sits, and how the oars
   * pull (the phase of the stroke, and how hard: 0 when they hang). `own` is the id of the vehicle you ride yourself (it is the one to look at);
   * for anybody else it is the vehicle with a rider closest to the spot.
   */
  seatAt(x: number, y: number, z: number, own: number | null = null): SeatInfo | null {
    let best: View & { kind: string } | null = null;
    let bestD = 0.7;
    for (const [id, view] of this.views) {
      const at = view.at;
      if (!at) continue;
      if (own !== null ? id !== own : !at.rider) continue;
      const d = Math.hypot(at.x - x, at.z - z);
      if (d >= bestD || Math.abs(at.y + VEHICLE_SPECS[at.kind].seat - y) > 0.8) continue;
      best = view;
      bestD = d;
    }
    const at = best?.at;
    if (!best || !at) return null;
    const m = best.motion;
    return { kind: at.kind, yaw: at.yaw, drop: VEHICLE_SPECS[at.kind].sit, phase: m?.stroke ?? 0, row: m?.rowing ?? 0 };
  }

  /**
   * A boat on the water: it bobs on the swell, leans into a turn, lifts its bow as it picks up speed, and the oars pull while it moves.
   * (Its place and heading are already smooth: the game eases them between snapshots.) On dry land it sits still.
   */
  private moveBoat(view: View, v: VehicleLike, dt: number): void {
    const hull = view.hull!;
    let m = view.motion;
    if (!m) {
      m = { yaw: v.yaw, rate: 0, speed: v.speed, phase: (v.id * 1.7) % 6.28, stroke: 0, roll: 0, pitch: 0, lift: 0, rowing: 0 };
      view.motion = m;
    }
    const afloat = this.isWater(v.x, v.y + 0.3, v.z);
    const k = (rate: number): number => 1 - Math.exp(-dt * rate);
    // How fast it is turning (radians a second), and how fast it is going, both eased.
    let dy = v.yaw - m.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    m.yaw = v.yaw;
    if (dt > 0) m.rate += (Math.max(-3, Math.min(3, dy / dt)) - m.rate) * k(7);
    const accel = dt > 0 ? (v.speed - m.speed) / dt : 0;
    m.speed += (v.speed - m.speed) * k(6);
    const sp = Math.min(1, m.speed / 8);
    const t = this.clock + m.phase;
    // The swell: two slow waves, a little choppier the faster it goes.
    const chop = 1 + sp * 0.7;
    const wantLift = afloat ? (Math.sin(t * 1.9) * 0.018 + Math.sin(t * 3.1 + 1) * 0.008) * chop : 0;
    const wantRoll = afloat ? Math.sin(t * 1.4 + 2) * 0.022 * chop + Math.max(-0.16, Math.min(0.16, m.rate * 0.1 * (0.3 + sp))) : 0;
    const wantPitch = afloat ? Math.sin(t * 1.15) * 0.016 * chop + sp * 0.07 + Math.max(-0.05, Math.min(0.05, accel * 0.006)) : 0;
    m.lift += (wantLift - m.lift) * k(10);
    m.roll += (wantRoll - m.roll) * k(5);
    m.pitch += (wantPitch - m.pitch) * k(4);
    // A knock sets it rocking.
    const knock = v.hurt < 0.5 ? Math.sin(v.hurt * 40) * 0.12 * (1 - v.hurt / 0.5) : 0;
    hull.position.y = m.lift;
    hull.rotation.set(m.pitch, 0, m.roll + knock);

    // The oars: they pull while the boat moves (the blades dip on the pull and lift clear on the return), and hang still otherwise.
    const rowing = afloat && v.speed > 0.6 ? Math.min(1, v.speed / 3) : 0;
    m.rowing += (rowing - m.rowing) * k(8);
    m.stroke += dt * (2.6 + m.speed * 0.45) * (rowing > 0 ? 1 : 0);
    const swing = Math.sin(m.stroke) * 0.5 * rowing;
    const clear = Math.max(0, Math.cos(m.stroke)) * 0.4 * rowing;
    for (const o of view.oars ?? []) {
      o.pivot.rotation.y = swing * -o.side;
      o.arm.rotation.z = -o.side * (afloat ? 0.26 - clear : -0.2);
    }

    // Foam: a ring at the waterline whenever it floats, and a wake that grows with its speed.
    const foam = view.foam!;
    if (view.ring) {
      view.ring.visible = afloat;
      foam[0].opacity = 0.55 + 0.25 * Math.sin(t * 2.3);
    }
    if (view.wake) {
      const w = afloat ? Math.min(1, m.speed / 5) : 0;
      view.wake.visible = w > 0.02;
      foam[1].opacity = 0.85 * w;
      view.wake.scale.set(0.6 + 0.4 * w, 0.5 + 0.5 * w, 1);
      // (the plane grows from its near edge, which stays at the stern)
      view.wake.position.z = 0.8 + 1.6 * (0.5 + 0.5 * w);
    }
  }

  clear(): void {
    this.sync([], 1);
  }

  dispose(): void {
    this.clear();
  }
}

/** Releases the shared textures and geometries (call once at shutdown). */
export function disposeVehicleAssets(): void {
  for (const t of texCache.values()) t.dispose();
  texCache.clear();
  for (const g of geoCache.values()) g.dispose();
  geoCache.clear();
}
