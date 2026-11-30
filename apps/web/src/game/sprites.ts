import { ICON_COLORS, OUTFIT_ICONS } from './outfitIcons';
import { HOLLOW_KING_ICONS } from './hollowKingIcons';
import { ACCESSORY_MATERIALS, ARMOR_MATERIALS, ARMOR_SLOTS, COMPANIONS, WINGS, OUTFITS, OUTFIT_CLASSES, BED_RED, COMPASS_FRAMES, DYE_NAMES, DYE_RGB, TILE_PX, TOOL_KINDS, TOOL_MATERIALS, type AccessoryMaterial, type ArmorMaterial, type ArmorSlot, type CompanionDef, type WingDef, type OutfitClass, type OutfitDef, type ToolKind, type ToolMaterial } from '@solrift/shared';

/**
 * Procedural item sprites (16x16). Each sprite is rasterised once into an RGBA
 * grid, then given an automatic dark outline. All art is original.
 */

type RGB = [number, number, number];
type Cell = RGB | null;
export type SpritePixel = [number, number, number, number];

const N = TILE_PX;
const STICK: RGB = [140, 104, 58];
const OUTLINE: RGB = [24, 20, 28];

const MATERIAL_COLOR: Record<ToolMaterial, RGB> = {
  wood: [160, 120, 66],
  stone: [136, 136, 140],
  iron: [214, 218, 224],
  gold: [250, 214, 52],
  diamond: [70, 228, 214],
};

const shade = (c: RGB, d: number): RGB => [c[0] + d, c[1] + d, c[2] + d];

/**
 * 16x16 ASCII templates. h = head (material), s = handle, g = guard.
 * Short rows are padded with transparent pixels.
 */
const TOOL_ART: Record<ToolKind, string[]> = {
  pickaxe: [
    '',
    '',
    '.....hhhhh',
    '....hhhhhhhh',
    '...hhh....shh',
    '...hh....ss.hh',
    '..hh....ss...h',
    '..h....ss',
    '......ss',
    '.....ss',
    '....ss',
    '...ss',
    '..ss',
    '.ss',
  ],
  axe: [
    '',
    '.....hhh',
    '....hhhhh',
    '....hhhhhs',
    '....hhhhss',
    '.....hhss',
    '......ss',
    '.....ss',
    '....ss',
    '...ss',
    '..ss',
    '.ss',
    'ss',
  ],
  shovel: [
    '..........hhh',
    '.........hhhhh',
    '.........hhhhh',
    '.........hhhhh',
    '..........hhh',
    '.........ss',
    '........ss',
    '.......ss',
    '......ss',
    '.....ss',
    '....ss',
    '...ss',
    '..ss',
    '.ss',
  ],
  sword: [
    '..............hh',
    '.............hhh',
    '............hhh',
    '...........hhh',
    '..........hhh',
    '.........hhh',
    '........hhh',
    '.......hhh',
    '..g...hhh',
    '...g.hhh',
    '....ggg',
    '...ssgg',
    '..ss..g',
    '.ss',
    'ss',
  ],
  hoe: [
    '',
    '.........hhhh',
    '.......hhhhhhh',
    '......hh....hh',
    '.....ss.....h',
    '....ss',
    '...ss',
    '..ss',
    '.ss',
    'ss',
  ],
};

function blank(): Cell[] {
  return new Array<Cell>(N * N).fill(null);
}

function outline(grid: Cell[]): Cell[] {
  const out = grid.slice();
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (grid[y * N + x]) continue;
      const nb = (dx: number, dy: number) => {
        const nx = x + dx;
        const ny = y + dy;
        return nx >= 0 && ny >= 0 && nx < N && ny < N && grid[ny * N + nx] !== null;
      };
      if (nb(1, 0) || nb(-1, 0) || nb(0, 1) || nb(0, -1)) out[y * N + x] = OUTLINE;
    }
  }
  return out;
}

/** Light on upper-left edges, dark on lower-right edges. */
function bevel(grid: Cell[]): Cell[] {
  const out = grid.slice();
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= N || y >= N ? null : grid[y * N + x]);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const c = grid[y * N + x];
      if (!c) continue;
      if (!at(x - 1, y - 1) || !at(x, y - 1)) out[y * N + x] = shade(c, 28);
      else if (!at(x + 1, y + 1) || !at(x + 1, y)) out[y * N + x] = shade(c, -34);
    }
  }
  return out;
}

function toolGrid(kind: ToolKind, material: ToolMaterial): Cell[] {
  const grid = blank();
  const head = MATERIAL_COLOR[material];
  TOOL_ART[kind].forEach((row, y) => {
    for (let x = 0; x < N && x < row.length; x++) {
      const ch = row[x];
      if (ch === 'h') grid[y * N + x] = head;
      else if (ch === 's') grid[y * N + x] = STICK;
      else if (ch === 'g') grid[y * N + x] = shade(STICK, -18);
    }
  });
  return outline(bevel(grid));
}

function fillShape(grid: Cell[], inside: (x: number, y: number) => boolean, color: (x: number, y: number) => RGB): void {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (inside(x, y)) grid[y * N + x] = color(x, y);
}

function hashPx(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** A wooden stand: a base, a post, a pair of arms and a head. The base sits at the bottom of the icon. */
function armorStandGrid(): Cell[] {
  const g = blank();
  for (let x = 3; x <= 12; x++) {
    g[13 * N + x] = STICK;
    g[14 * N + x] = shade(STICK, -24);
  }
  for (let y = 4; y <= 12; y++) {
    g[y * N + 7] = STICK;
    g[y * N + 8] = shade(STICK, -18);
  }
  for (let x = 3; x <= 12; x++) g[6 * N + x] = x < 7 ? shade(STICK, -10) : STICK;
  for (let y = 1; y <= 4; y++) for (let x = 6; x <= 9; x++) g[y * N + x] = shade(STICK, 16);
  return outline(bevel(g));
}

function stickGrid(): Cell[] {
  const g = blank();
  for (let i = 0; i < 13; i++) {
    const x = 2 + i;
    const y = 13 - i;
    g[y * N + x] = STICK;
    g[y * N + x + 1] = shade(STICK, -22);
  }
  return outline(bevel(g));
}

/** A fishing rod: a long stick from the lower left with a reel at the grip, and a line hanging from the tip with a red and white float. */
function fishingRodGrid(withLine = true): Cell[] {
  const g = blank();
  for (let i = 0; i < 12; i++) {
    const x = 1 + i;
    const y = 14 - i;
    dot(g, x, y, i < 4 ? shade(STICK, -14) : STICK);
    dot(g, x + 1, y, shade(STICK, -26));
  }
  // The reel, just above the grip.
  for (const [x, y] of [
    [4, 10],
    [5, 10],
    [4, 11],
    [5, 11],
  ]) {
    dot(g, x, y, [128, 130, 138]);
  }
  dot(g, 4, 10, [196, 198, 206]);
  if (!withLine) return outline(bevel(g));
  // The line from the tip, down the right edge, with the float at its end.
  const cord: RGB = [236, 236, 236];
  for (let y = 3; y <= 11; y++) dot(g, 14, y, y % 2 ? cord : shade(cord, -30));
  dot(g, 13, 3, cord);
  dot(g, 13, 2, cord);
  dot(g, 14, 12, [214, 44, 44]);
  dot(g, 14, 13, [250, 250, 250]);
  dot(g, 13, 12, [160, 28, 32]);
  dot(g, 13, 13, [204, 204, 210]);
  return outline(bevel(g));
}

/** A fish, side on, nose to the right: its back, belly and fins, and an eye. `spots` lets a pattern be painted over it. */
function fishGrid(back: RGB, belly: RGB, fin: RGB, over?: (x: number, y: number, c: RGB) => RGB): Cell[] {
  const g = blank();
  const cx = 8;
  const cy = 8;
  fillShape(
    g,
    (x, y) => ((x - cx) / 5.2) ** 2 + ((y - cy) / 3.1) ** 2 <= 1 || (x >= 1 && x <= 3 && Math.abs(y - cy) <= 3 - (3 - x) * 0.4 + (x === 1 ? 1 : 0) - (x - 1) * 0.4 + 0.2),
    (x, y) => {
      let c: RGB;
      if (x <= 3) c = fin;
      else if (y <= cy - 1) c = shade(back, Math.floor(hashPx(x, y) * 12) - 6);
      else if (y >= cy + 2) c = shade(belly, -6);
      else c = belly;
      return over ? over(x, y, c) : c;
    },
  );
  // Dorsal and belly fins.
  for (const x of [6, 7, 8]) dot(g, x, cy - 4 + (x === 7 ? 0 : 1), fin);
  dot(g, 7, cy + 4, fin);
  dot(g, 8, cy + 4, fin);
  // The eye.
  dot(g, 11, cy - 1, [22, 22, 26]);
  return outline(bevel(g));
}

function codGrid(cooked: boolean): Cell[] {
  return cooked
    ? fishGrid([176, 112, 62], [214, 160, 96], [150, 88, 48])
    : fishGrid([150, 124, 92], [222, 204, 170], [124, 100, 72], (x, y, c) => (y === 7 && x >= 5 && x <= 10 && x % 2 === 0 ? [96, 76, 56] : c));
}

function salmonGrid(cooked: boolean): Cell[] {
  return cooked
    ? fishGrid([196, 108, 60], [238, 164, 108], [170, 84, 46])
    : fishGrid([86, 106, 104], [226, 112, 96], [196, 78, 70], (x, y, c) => (y >= 8 && y <= 9 && x >= 5 && x <= 10 ? [236, 126, 108] : c));
}

function tropicalFishGrid(): Cell[] {
  return fishGrid([248, 128, 28], [252, 190, 120], [250, 150, 40], (x, y, c) => (x === 6 || x === 9 ? [250, 250, 250] : x === 5 || x === 10 ? [90, 60, 40] : c));
}

function pufferfishGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => (x - 7.5) ** 2 + (y - 8.5) ** 2 <= 20,
    (x, y) => (y >= 10 ? [244, 232, 172] : shade([232, 190, 40], Math.floor(hashPx(x, y) * 16) - 8)),
  );
  // Spikes all round.
  for (const [x, y] of [
    [7, 3],
    [10, 4],
    [4, 4],
    [12, 7],
    [3, 8],
    [12, 11],
    [4, 12],
    [8, 14],
    [11, 13],
  ]) {
    dot(g, x, y, [196, 148, 30]);
  }
  // Big eyes and a small mouth.
  for (const [x, y] of [
    [9, 6],
    [10, 6],
    [9, 7],
    [10, 7],
  ]) {
    dot(g, x, y, [250, 250, 250]);
  }
  dot(g, 10, 7, [20, 20, 24]);
  dot(g, 11, 10, [140, 100, 24]);
  dot(g, 5, 8, [170, 130, 30]);
  return outline(bevel(g));
}

function coalGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => {
      const dx = x - 7.5;
      const dy = y - 8.5;
      return dx * dx + dy * dy <= 28 + Math.sin(x * 2.1 + y) * 4;
    },
    (x, y) => {
      const v = hashPx(x, y);
      const base = 44 + v * 18;
      return [base, base, base + 4];
    },
  );
  g[6 * N + 5] = [120, 120, 130];
  g[7 * N + 5] = [96, 96, 106];
  g[6 * N + 6] = [96, 96, 106];
  return outline(g);
}

function ingotGrid(color: RGB): Cell[] {
  const g = blank();
  // Slanted bar, wider at the front face.
  fillShape(
    g,
    (x, y) => y >= 5 && y <= 11 && x >= 2 + (11 - y) * 0.5 && x <= 12 + (11 - y) * 0.5 - 1,
    (x, y) => {
      if (y <= 6) return shade(color, 38);
      if (y >= 10) return shade(color, -40);
      return shade(color, hashPx(x, y) * 14 - 6);
    },
  );
  return outline(g);
}

/** A lump of ore: grey rock flecked with the metal's colour. */
function rawOreGrid(metal: RGB): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => {
      const dx = x - 7.5;
      const dy = y - 8.5;
      return dx * dx + dy * dy <= 36 + Math.sin(x * 1.7 + y * 1.3) * 7;
    },
    (x, y) => {
      const v = hashPx(x, y);
      if (v > 0.52) return shade(metal, Math.floor(hashPx(x + 9, y + 4) * 40) - 24);
      const base = 118 + v * 40;
      return [base, base, base + 6];
    },
  );
  return outline(bevel(g));
}

function diamondGrid(): Cell[] {
  const g = blank();
  const c: RGB = [78, 228, 220];
  fillShape(
    g,
    (x, y) => {
      const dx = Math.abs(x - 7.5);
      const dy = y - 3;
      if (dy < 0 || dy > 10) return false;
      return dy <= 3 ? dx <= 2.5 + dy * 0.9 : dx <= 5.2 - (dy - 3) * 0.74;
    },
    (x, y) => {
      if (y <= 5 && x > 8) return shade(c, 30);
      if (y > 6 && x < 7) return shade(c, -34);
      if (y > 8) return shade(c, -52);
      return shade(c, hashPx(x, y) * 10 - 4);
    },
  );
  g[4 * N + 6] = [235, 255, 255];
  g[5 * N + 5] = [235, 255, 255];
  return outline(g);
}

function emeraldGrid(): Cell[] {
  const g = blank();
  const c: RGB = [32, 186, 84];
  // A cut stone, tall and eight-sided: pointed top and bottom, a lighter upper-left and a dark lower-right.
  fillShape(
    g,
    (x, y) => {
      const dx = Math.abs(x - 7.5);
      const dy = Math.abs(y - 7.5);
      return dx <= 4.2 && dy <= 6 && dx + dy <= 9.2;
    },
    (x, y) => {
      const dx = x - 7.5;
      const dy = y - 7.5;
      if (Math.abs(dx) < 2.2 && Math.abs(dy) < 3.4) return shade(c, 34 - (dx + dy) * 3);
      if (dx + dy < -2) return shade(c, 22);
      if (dx + dy > 3) return shade(c, -46);
      return shade(c, hashPx(x, y) * 8 - 3);
    },
  );
  g[4 * N + 6] = [214, 255, 226];
  g[5 * N + 6] = [214, 255, 226];
  return outline(g);
}

function paperGrid(): Cell[] {
  const g = blank();
  // A sheet seen a little askew, with a few ruled lines and a curled corner.
  fillShape(
    g,
    (x, y) => x >= 3 && x <= 12 && y >= 2 && y <= 13 && !(x >= 11 && y <= 3),
    (x, y) => {
      if ((y === 5 || y === 7 || y === 9) && x >= 5 && x <= 10) return [150, 150, 160];
      if (x >= 10 && y <= 4 && x + (4 - y) >= 13) return [200, 200, 210];
      return shade([236, 236, 240], hashPx(x, y) * 8 - 6 - (x + y > 18 ? 12 : 0));
    },
  );
  return outline(g);
}

/**
 * The Auren Land Surveyor: a surveyor's stake with a golden diamond head that holds a green glow, a pennant on the right and a pointed iron
 * foot, so it reads as "mark the ground" at 16 pixels.
 */
function landSurveyorGrid(): Cell[] {
  const g = blank();
  const gold: RGB = [232, 184, 66];
  const wood: RGB = [132, 88, 46];
  const iron: RGB = [150, 156, 170];
  // The pole, a little lit on its left.
  for (let y = 6; y <= 13; y++) {
    g[y * N + 6] = shade(wood, 14 + Math.floor(hashPx(6, y) * 8) - 4);
    g[y * N + 7] = shade(wood, -16 + Math.floor(hashPx(7, y) * 8) - 4);
  }
  // The foot: iron, down to a point.
  for (const [x, y] of [[6, 14], [7, 14], [6, 15]] as const) g[y * N + x] = shade(iron, x === 6 ? 18 : -14);
  g[15 * N + 7] = shade(iron, -30);
  // The head: a gold diamond with a glowing heart.
  const cx = 6.5;
  const cy = 3.5;
  fillShape(
    g,
    (x, y) => Math.abs(x - cx) + Math.abs(y - cy) <= 3.6,
    (x, y) => {
      const d = Math.abs(x - cx) + Math.abs(y - cy);
      if (d < 1.6) return d < 0.9 ? [214, 255, 190] : [112, 232, 120];
      return shade(gold, (x + y < 10 ? 22 : -26) + Math.floor(hashPx(x, y) * 8) - 4);
    },
  );
  // A collar where the head meets the pole.
  g[6 * N + 6] = shade(gold, 10);
  g[6 * N + 7] = shade(gold, -24);
  // The pennant: gold with a green edge, hanging from the head to the right.
  for (let y = 2; y <= 5; y++) {
    const len = 6 - Math.abs(y - 3) * 2;
    for (let x = 0; x < len; x++) g[y * N + 10 + x] = x === len - 1 && len > 2 ? [80, 196, 96] : shade(gold, (y === 2 ? 18 : y === 5 ? -22 : 0) + Math.floor(hashPx(10 + x, y) * 8) - 4);
  }
  return outline(g);
}

/** A map: a sheet of parchment with a brown border, a coast with blue water, green land, a trail and a red mark. */
function mapGrid(): Cell[] {
  const g = blank();
  const paper: RGB = [226, 206, 156];
  const border: RGB = [128, 86, 44];
  fillShape(
    g,
    (x, y) => x >= 1 && x <= 14 && y >= 1 && y <= 14,
    (x, y) => {
      if (x === 1 || x === 14 || y === 1 || y === 14) return shade(border, (x + y) % 2 ? -10 : 6);
      // A fold down the middle third and a shadow in the corner.
      if (x === 5 || x === 10) return shade(paper, -26);
      const coast = x + y * 0.6 < 9 + Math.sin(y * 0.9) * 1.4;
      if (coast) return shade([76, 124, 196], Math.floor(hashPx(x, y) * 14) - 7 + (x < 4 ? -10 : 0));
      const hill = ((x - 11) * (x - 11)) / 3 + ((y - 5) * (y - 5)) / 2 < 3;
      if (hill) return shade([84, 142, 70], Math.floor(hashPx(x, y) * 12) - 6);
      return shade(paper, Math.floor(hashPx(x, y) * 10) - 5 - (x + y > 24 ? 10 : 0));
    },
  );
  // A dotted trail to a red cross.
  for (const [x, y] of [[6, 12], [7, 12], [8, 11], [9, 11], [10, 10]] as const) g[y * N + x] = [120, 70, 40];
  for (const [x, y] of [[11, 8], [13, 8], [12, 9], [11, 10], [13, 10]] as const) g[y * N + x] = [196, 40, 36];
  return outline(g);
}

function bookGrid(cover: RGB, enchanted: boolean): Cell[] {
  const g = blank();
  // A closed book standing slightly tilted: a cover, a spine on the left and pages showing on the right edge.
  fillShape(
    g,
    (x, y) => x >= 3 && x <= 12 && y >= 1 && y <= 14,
    (x, y) => {
      if (x === 3 || x === 4) return shade(cover, -34);
      if (x >= 11) return [236, 226, 196];
      if (y === 1 || y === 14) return shade(cover, -24);
      if (enchanted && ((x === 7 && y >= 5 && y <= 9) || (y === 7 && x >= 5 && x <= 9))) return [236, 196, 255];
      if (!enchanted && x >= 6 && x <= 9 && y >= 4 && y <= 5) return [214, 178, 70];
      return shade(cover, hashPx(x, y) * 14 - 5 + (x + y < 12 ? 10 : 0));
    },
  );
  return outline(g);
}
/** The gold mark on a skill book's cover: a sword for the Warrior, a four-pointed star for the Mage, an arrow for the Ranger (6 x 8 pixels). */
const BOOK_EMBLEMS = {
  sword: ['..XX..', '..XX..', '..XX..', '..XX..', 'XXXXXX', '..XX..', '..XX..', '.XXXX.'],
  star: ['..XX..', '..XX..', '.XXXX.', 'XXXXXX', 'XXXXXX', '.XXXX.', '..XX..', '..XX..'],
  arrow: ['..XX..', '.XXXX.', 'XXXXXX', '..XX..', '..XX..', '..XX..', '.X..X.', 'X....X'],
} as const;

/** A skill book: a closed book in the class's colour, edged in gold, with the class's mark on the cover (so it is never taken for a plain or an enchanted book). */
function skillBookGrid(cover: RGB, emblem: keyof typeof BOOK_EMBLEMS): Cell[] {
  const g = blank();
  const gold: RGB = [240, 200, 78];
  fillShape(
    g,
    (x, y) => x >= 3 && x <= 12 && y >= 1 && y <= 14,
    (x, y) => {
      if (x === 3 || x === 4) return shade(cover, -34);
      if (x >= 11) return [236, 226, 196];
      if (y === 1 || y === 14) return shade(gold, y === 14 ? -44 : -14);
      return shade(cover, hashPx(x, y) * 14 - 5 + (x + y < 12 ? 10 : 0));
    },
  );
  // The mark sits in the middle of the cover (columns 5 to 10, rows 4 to 11), a little darker towards the bottom.
  BOOK_EMBLEMS[emblem].forEach((row, dy) => {
    [...row].forEach((c, dx) => {
      if (c === 'X') g[(4 + dy) * N + 5 + dx] = shade(gold, dy > 4 ? -18 : 0);
    });
  });
  return outline(g);
}

/**
 * The Codex of Aurelion: a thick crimson book bound all round in gold, with a gold sun on the cover (rays round a bright core)
 * and a stud in each corner, so it is never taken for a skill book.
 */
function codexGrid(): Cell[] {
  const g = blank();
  const cover: RGB = [122, 22, 44];
  const gold: RGB = [248, 206, 74];
  fillShape(
    g,
    (x, y) => x >= 2 && x <= 13 && y >= 1 && y <= 14,
    (x, y) => {
      if (x === 2) return shade(gold, -40);
      if (x === 13) return [238, 226, 190];
      if (y === 1) return shade(gold, 6);
      if (y === 14) return shade(gold, -46);
      if (x === 3) return shade(gold, -14);
      if (x === 12) return shade(gold, -30);
      return shade(cover, hashPx(x, y) * 14 - 5 + (x + y < 12 ? 10 : 0));
    },
  );
  // The sun: a core, four long rays and four short ones.
  const cx = 7;
  const cy = 7;
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) g[(cy + dy) * N + cx + dx] = [255, 244, 170];
  for (const [dx, dy] of [[-1, 0], [-1, 1], [2, 0], [2, 1], [0, -1], [1, -1], [0, 2], [1, 2]] as const) g[(cy + dy) * N + cx + dx] = gold;
  for (const [dx, dy] of [[0, -2], [1, -2], [0, 3], [1, 3], [-2, 0], [-2, 1], [3, 0], [3, 1]] as const) g[(cy + dy) * N + cx + dx] = shade(gold, -22);
  for (const [dx, dy] of [[-2, -2], [3, -2], [-2, 3], [3, 3]] as const) g[(cy + dy) * N + cx + dx] = shade(gold, -34);
  // The corner studs.
  for (const [x, y] of [[4, 2], [11, 2], [4, 13], [11, 13]] as const) g[y * N + x] = [255, 238, 150];
  return outline(g);
}

/** The cloth of each bag, smallest first: plain burlap, leather, then blue, green, purple and a dark violet for the rarest. */
const BAG_COLORS: readonly RGB[] = [
  [164, 134, 96],
  [140, 88, 46],
  [70, 112, 168],
  [64, 146, 80],
  [138, 66, 168],
  [52, 42, 92],
];

/**
 * A bag: a round sack tied at the neck with a gold band and a buckle. The bigger the bag the wider the sack, and from
 * the third on it has a pocket stitched on the front.
 */
function bagGrid(tier: number): Cell[] {
  const cover = BAG_COLORS[tier - 1];
  const gold: RGB = [240, 200, 78];
  const g = blank();
  const rx = 4.9 + tier * 0.18;
  fillShape(
    g,
    (x, y) => {
      const dx = x - 7.5;
      const dy = y - 9.4;
      return (dx * dx) / (rx * rx) + (dy * dy) / (5.2 * 5.2) <= 1;
    },
    (x, y) => shade(cover, Math.floor(hashPx(x, y) * 14) - 5 + (x + y < 14 ? 12 : 0) - (x >= 11 ? 16 : 0) - (y >= 13 ? 12 : 0)),
  );
  // The neck, gathered above the body, and the frill on top of it.
  fillShape(
    g,
    (x, y) => y >= 2 && y <= 5 && x >= 5 && x <= 10 && !(y === 2 && (x === 5 || x === 10)),
    (x, y) => shade(cover, y === 2 ? -26 : x >= 9 ? -22 : -6),
  );
  for (let x = 5; x <= 10; x++) g[5 * N + x] = shade(gold, x >= 9 ? -34 : 0);
  // The pocket, and the buckle on it.
  if (tier >= 3) {
    for (let x = 5; x <= 10; x++) {
      g[11 * N + x] = shade(cover, -34);
      g[12 * N + x] = shade(cover, x >= 9 ? -30 : -14);
    }
  }
  g[8 * N + 7] = gold;
  g[8 * N + 8] = shade(gold, -30);
  g[9 * N + 7] = shade(gold, -14);
  g[9 * N + 8] = shade(gold, -40);
  return outline(g);
}

/** An icon drawn from rows of letters (a space or a dot is clear), each letter a colour of the palette. */
function artGrid(rows: readonly string[], palette: Record<string, RGB>): Cell[] {
  const g = blank();
  rows.forEach((row, y) => {
    for (let x = 0; x < N && x < row.length; x++) {
      const c = palette[row[x]];
      if (c) g[y * N + x] = c;
    }
  });
  return g;
}

/** The Warden Scroll: a sheet of old parchment, rolled at both ends, crowded with ink and sealed in red wax. */
function wardenScrollGrid(): Cell[] {
  return outline(
    artGrid(
      [
        '................',
        '..KKKKKKKKKKKK..',
        '.KPPPPPPPPPPPPK.',
        '.KDKKKKKKKKKKDK.',
        '..KPPPPPPPPPPK..',
        '..KPIIIIPIIIPK..',
        '..KPPPPPPPPPPK..',
        '..KPIIPIIIIPPK..',
        '..KPPPPRRPPPPK..',
        '..KPIIIRrRIIPK..',
        '..KPPPPRRPPPPK..',
        '..KPIIIIPIIPPK..',
        '..KPPPPPPPPPPK..',
        '.KDKKKKKKKKKKDK.',
        '.KPPPPPPPPPPPPK.',
        '..KKKKKKKKKKKK..',
      ],
      { K: [150, 118, 76], P: [236, 218, 170], D: [188, 160, 112], I: [96, 66, 44], R: [186, 44, 40], r: [118, 22, 28] },
    ),
  );
}

/** The Hollow Bone: a long bone with a knob at each end, cracked, with an ember glowing in the cracks. */
function hollowBoneGrid(): Cell[] {
  const g = blank();
  const light: RGB = [234, 228, 208];
  const dark: RGB = [166, 156, 134];
  const ember: RGB = [246, 130, 42];
  const put = (x: number, y: number, c: RGB): void => {
    if (x >= 0 && y >= 0 && x < N && y < N) g[y * N + x] = c;
  };
  for (let i = 0; i <= 8; i++) {
    const x = 4 + i;
    const y = 11 - i;
    put(x, y, light);
    put(x + 1, y, dark);
    put(x, y - 1, light);
  }
  // The two knobs at the ends, each with a notch between its lobes.
  for (const [cx, cy] of [[3, 12], [12, 3]] as const) {
    for (const [dx, dy] of [[-1, 0], [0, 1], [-1, 1], [1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [0, 0]] as const) put(cx + dx, cy + dy, dx + dy > 0 ? dark : light);
  }
  put(2, 13, light);
  put(13, 2, light);
  put(1, 12, light);
  put(14, 3, light);
  // The glow in the cracks.
  for (const [x, y] of [[7, 8], [8, 7], [9, 6], [10, 5]] as const) put(x, y, ember);
  put(8, 8, shade(ember, 30));
  return outline(g);
}

/** The Hollow Sigil: a disc of black iron on a ring, with an ember eye, the mark that the Hollow Cellar lets through. */
function hollowSigilGrid(): Cell[] {
  const g = blank();
  const CX = 7.5;
  const CY = 8.6;
  fillShape(
    g,
    (x, y) => Math.hypot(x - CX, y - CY) <= 6.3,
    (x, y) => {
      const r = Math.hypot(x - CX, y - CY);
      const d = Math.floor(hashPx(x, y) * 10) - 4;
      if (r > 5.0) return shade([128, 130, 148], (x + y < 16 ? 16 : -22) + d);
      const eye = Math.abs(x - CX) + Math.abs(y - CY);
      if (eye <= 1.9) return [255, 220, 110];
      if (eye <= 3.9) return [240, 118, 36];
      return shade([44, 38, 58], d);
    },
  );
  // The ring it hangs by.
  for (const [x, y] of [[7, 0], [8, 0], [6, 1], [9, 1], [6, 2], [9, 2]] as const) g[y * N + x] = [176, 178, 194];
  return outline(g);
}
/** The flame carved into the Emberstone (6 x 7 pixels): X is the ember, O its bright heart. */
const EMBER_FLAME = ['..XX..', '.XXX..', '.XXXX.', 'XXOOXX', 'XXOOXX', '.XOOX.', '..XX..'] as const;

/**
 * The Emberstone: a chunky hearth-stone, wider than tall, with a lumpy outline and chipped corners, a bevelled edge (light on the top left,
 * dark on the bottom right), a few cracks and a glowing flame in the middle.
 */
function emberstoneGrid(): Cell[] {
  const g = blank();
  const ember: RGB = [240, 124, 36];
  const heart: RGB = [255, 214, 92];
  const flame = new Set<string>();
  EMBER_FLAME.forEach((row, dy) => [...row].forEach((c, dx) => c !== '.' && flame.add(`${5 + dx},${4 + dy}`)));
  const CX = 7.5;
  const CY = 7.3;
  // How far out the edge is at each angle: a squarish oval whose outline wanders a little (never the same on two sides).
  const edge = (x: number, y: number): number => {
    const u = (x - CX) / 7.1;
    const v = (y - CY) / 5.7;
    const rho = (Math.abs(u) ** 3 + Math.abs(v) ** 3) ** (1 / 3);
    const a = Math.atan2(v, u);
    const wobble = 1 + 0.09 * Math.sin(3 * a + 1.1) + 0.06 * Math.sin(5 * a + 2.3) + 0.04 * Math.sin(9 * a);
    return rho / wobble;
  };
  // Pieces broken off two corners.
  const chipped = (x: number, y: number): boolean => (x >= 13 && y <= 3) || (x <= 2 && y >= 11) || (x >= 13 && y >= 11 && x + y >= 25);
  const cracks = new Set(['3,9', '4,10', '4,11', '11,10', '12,11', '10,3', '11,2', '11,4']);
  fillShape(
    g,
    (x, y) => edge(x, y) <= 1 && !chipped(x, y),
    (x, y) => {
      // The stone is lit from the top left; the rim is a bevel and the ember warms the pixels around the flame.
      const rim = edge(x, y) > 0.74;
      const lit = x - CX + (y - CY) < 0;
      let d = Math.floor(hashPx(x, y) * 18) - 8 + (x + y < 13 ? 10 : 0) - (x >= 11 ? 12 : 0) - (y >= 11 ? 12 : 0);
      if (rim) d += lit ? 26 : -30;
      if (cracks.has(`${x},${y}`)) d -= 44;
      let c = shade([112, 116, 128], d);
      let near = false;
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) if (flame.has(`${x + ox},${y + oy}`)) near = true;
      if (near) c = [Math.min(255, c[0] + 54), c[1] + 6, Math.max(0, c[2] - 30)] as RGB;
      return c;
    },
  );
  EMBER_FLAME.forEach((row, dy) => {
    [...row].forEach((c, dx) => {
      if (c !== '.') g[(4 + dy) * N + 5 + dx] = c === 'O' ? heart : shade(ember, dy > 4 ? -22 : 0);
    });
  });
  return outline(g);
}

/**
 * The compass: a round brass case with a pale face and a ring on top to hang it by. One of `COMPASS_FRAMES` pictures: the
 * needle (red tip, dark tail) is turned `frame` steps clockwise from straight up, so a hand holding it shows which way the
 * linked block lies compared with where you look.
 */
function compassGrid(frame: number): Cell[] {
  const g = blank();
  const brass: RGB = [214, 170, 66];
  const face: RGB = [236, 230, 208];
  fillShape(
    g,
    (x, y) => {
      const dx = x - 7.5;
      const dy = y - 9;
      return dx * dx + dy * dy <= 6.4 * 6.4;
    },
    (x, y) => {
      const dx = x - 7.5;
      const dy = y - 9;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 5) return shade(brass, (x + y < 15 ? 16 : -22) + Math.floor(hashPx(x, y) * 8) - 4);
      return shade(face, Math.floor(hashPx(x, y) * 8) - 4 - (x + y > 18 ? 10 : 0));
    },
  );
  // The ring on top.
  for (const [x, y] of [[7, 1], [8, 1], [6, 2], [9, 2]]) g[y * N + x] = shade(brass, y === 1 ? 10 : -14);
  // A mark at the top of the rim: that is straight ahead of whoever holds it.
  g[4 * N + 7] = [74, 50, 24];
  g[4 * N + 8] = [74, 50, 24];
  // The needle, a long thin diamond around the pivot.
  const a = (frame / COMPASS_FRAMES) * Math.PI * 2;
  const ux = Math.sin(a);
  const uy = -Math.cos(a);
  const TIP = 4.9;
  const TAIL = 3.6;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = x - 7.5;
      const dy = y - 9;
      const t = dx * ux + dy * uy;
      const w = Math.abs(-dx * uy + dy * ux);
      const half = t >= 0 ? 1.15 * (1 - t / TIP) + 0.2 : 1.05 * (1 + t / TAIL) + 0.2;
      if (t > TIP || t < -TAIL || w > half) continue;
      g[y * N + x] = t >= 0 ? (w < 0.5 && t > 1 ? [236, 70, 60] : [196, 36, 34]) : w < 0.5 && t < -1 ? [92, 88, 100] : [54, 50, 60];
    }
  }
  // The pivot.
  g[9 * N + 7] = [252, 244, 214];
  g[9 * N + 8] = [214, 196, 150];
  return outline(g);
}

/**
 * The three jewels: Dawn is a round golden brilliant, the Rift a violet kite-cut stone with a dark heart and a cold glow in
 * it, Bloom a rose-pink teardrop with a green leaf. All are lit from the top left, with a glint.
 */
function jewelGrid(kind: 'dawn' | 'rift' | 'bloom'): Cell[] {
  const g = blank();
  const base: RGB = kind === 'dawn' ? [252, 196, 52] : kind === 'rift' ? [132, 76, 224] : [238, 74, 136];
  fillShape(
    g,
    (x, y) => {
      const dx = x - 7.5;
      const dy = y - 8;
      if (kind === 'dawn') return dx * dx + dy * dy <= 31;
      if (kind === 'rift') return Math.abs(dx) / 5.2 + Math.abs(dy) / 7 <= 1;
      const top = y - 6.5;
      return dx * dx + top * top <= 21.2 || (top >= 0 && y <= 13.5 && Math.abs(dx) <= (4.6 * (13.5 - y)) / 7);
    },
    (x, y) => {
      const dx = x - 7.5;
      const dy = y - 8;
      if (dx * dx + dy * dy < 7) return shade(base, 38 - Math.round((dx + dy) * 3));
      if (dx + dy < -2) return shade(base, 30);
      if (dx + dy > 3) return shade(base, -46);
      return shade(base, Math.floor(hashPx(x, y) * 12) - 5);
    },
  );
  const glint: RGB = [255, 250, 232];
  g[5 * N + 5] = glint;
  g[5 * N + 6] = glint;
  g[6 * N + 5] = glint;
  if (kind === 'rift') {
    // A dark heart with a cold light round it.
    for (const [x, y] of [[7, 8], [8, 8], [7, 9], [8, 9]]) g[y * N + x] = [34, 16, 78];
    for (const [x, y] of [[6, 8], [9, 9], [7, 7], [8, 10]]) g[y * N + x] = [124, 232, 255];
  }
  if (kind === 'bloom') {
    for (const [x, y] of [[9, 1], [10, 1], [10, 2], [11, 2]]) g[y * N + x] = [74, 172, 62];
    g[2 * N + 9] = [50, 138, 48];
  }
  return outline(g);
}

function appleGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => {
      const dx = x - 7.5;
      const dy = y - 9.2;
      return dx * dx + dy * dy <= 22 - (x === 7 || x === 8 ? 0 : 0);
    },
    (x, y) => {
      if (x >= 4 && x <= 6 && y >= 6 && y <= 8) return [244, 92, 84];
      if (x >= 9 && y >= 10) return [150, 22, 28];
      return [204, 36, 40];
    },
  );
  g[5 * N + 8] = STICK;
  g[4 * N + 8] = STICK;
  g[4 * N + 9] = [74, 170, 60];
  g[5 * N + 10] = [74, 170, 60];
  g[4 * N + 10] = [54, 140, 48];
  return outline(g);
}

/** A raw potato: a tan oval with a few dark eyes. */
function potatoGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => {
      const dx = (x - 8) / 5.4;
      const dy = (y - 8.4) / 4.1;
      return dx * dx + dy * dy <= 1;
    },
    (x, y) => {
      if (x <= 6 && y <= 8) return [214, 168, 88];
      if (x >= 10 && y >= 10) return [146, 98, 46];
      return [184, 136, 62];
    },
  );
  for (const [x, y] of [[6, 6], [11, 10], [7, 12]] as const) g[y * N + x] = [88, 58, 30];
  return outline(g);
}

/** A carrot: an orange root with a little green top. */
function carrotGrid(): Cell[] {
  const g = blank();
  for (let y = 3; y <= 13; y++) {
    const t = (y - 3) / 10;
    const half = y <= 5 ? 2 : Math.max(0, Math.round(2.4 * (1 - (t - 0.15))));
    for (let x = 8 - half; x <= 8 + half; x++) {
      g[y * N + x] = y <= 5 ? (x < 8 ? [96, 168, 52] : [64, 132, 40]) : x < 8 ? [236, 132, 40] : [196, 84, 24];
    }
  }
  g[13 * N + 8] = [168, 64, 20];
  return outline(g);
}

/** A curling stem, youngest to ripe. The ripe stage shows a bud of the fruit it grows. */
function stemGrid(stage: number, bud: RGB): Cell[] {
  const g = blank();
  const h = [3, 6, 9, 12][stage]!;
  const vine: RGB = [58, 140, 36];
  blade(g, 7, h, vine, stage % 2 ? 1 : -1);
  blade(g, 9, Math.max(2, h - 2), shade(vine, -12), 1);
  if (stage === 3) {
    const top = N - 1 - h;
    dot(g, 6, top + 1, bud);
    dot(g, 7, top, shade(bud, 18));
    dot(g, 5, top + 2, shade(bud, -18));
  }
  return g;
}

/** A few loose seeds. */
function cropSeedGrid(color: RGB): Cell[] {
  const g = blank();
  for (const [x, y] of [
    [6, 7],
    [9, 8],
    [7, 11],
    [11, 10],
    [5, 12],
    [8, 5],
  ] as const) {
    dot(g, x, y, color);
    dot(g, x + 1, y, shade(color, -22));
  }
  return outline(g);
}

/** A beetroot: a dark red bulb with a green top. */
function beetrootGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => {
      const dx = (x - 8) / 4.2;
      const dy = (y - 9.5) / 3.6;
      return dx * dx + dy * dy <= 1 || (x >= 6 && x <= 9 && y >= 3 && y <= 6);
    },
    (x, y) => {
      if (y <= 5) return y <= 3 ? [46, 120, 36] : [70, 150, 42];
      return x <= 7 ? [168, 32, 52] : [112, 16, 36];
    },
  );
  return outline(g);
}

/** A cocoa pod, small and green, then orange, then a ripe brown pod. */
function cocoaPodGrid(stage: number): Cell[] {
  const g = blank();
  const body: RGB = stage === 0 ? [78, 132, 40] : stage === 1 ? [196, 112, 36] : [150, 70, 22];
  const rx = 3.2 + stage;
  const ry = 2.6 + stage * 0.5;
  fillShape(
    g,
    (x, y) => {
      const dx = (x - 7.5) / rx;
      const dy = (y - 8) / ry;
      return dx * dx + dy * dy <= 1;
    },
    (x, y) => ((x + y) % 4 === 0 ? shade(body, 30) : x < 7 ? shade(body, 14) : shade(body, -18)),
  );
  return g;
}

/** A handful of cocoa beans. */
function cocoaBeansGrid(): Cell[] {
  const g = blank();
  const bean: RGB = [120, 64, 28];
  for (const [x, y] of [
    [5, 6],
    [8, 5],
    [11, 7],
    [6, 10],
    [9, 11],
    [12, 10],
  ] as const) {
    dot(g, x, y, shade(bean, 16));
    dot(g, x + 1, y, bean);
    dot(g, x, y + 1, shade(bean, -20));
  }
  return outline(g);
}

/** A cookie: a tan disc with a few dark chips. */
function cookieGrid(): Cell[] {
  const g = blank();
  const dough: RGB = [214, 164, 96];
  const chip: RGB = [92, 52, 28];
  fillShape(
    g,
    (x, y) => {
      const dx = (x - 7.5) / 5.2;
      const dy = (y - 8) / 4.6;
      return dx * dx + dy * dy <= 1;
    },
    (x, y) => (y < 7 ? shade(dough, 22) : shade(dough, -8)),
  );
  dot(g, 6, 7, chip);
  dot(g, 9, 6, chip);
  dot(g, 8, 10, chip);
  dot(g, 11, 9, shade(chip, 16));
  return outline(g);
}

/** A sweet berry bush, youngest to ripe. Berries show from the third stage. */
function sweetBerryBushGrid(stage: number): Cell[] {
  const g = blank();
  const leaf: RGB = [46, 130, 38];
  const h = [4, 7, 10, 13][stage]!;
  for (let x = 3; x < 13; x += 2) blade(g, x, h - (x % 3), x % 2 ? leaf : shade(leaf, -14), x % 2 ? 1 : -1);
  if (stage >= 2) {
    const berry: RGB = [176, 24, 36];
    const spots: readonly (readonly [number, number])[] =
      stage === 2
        ? [
            [6, 8],
            [10, 9],
            [8, 11],
          ]
        : [
            [5, 6],
            [8, 5],
            [11, 7],
            [6, 10],
            [9, 11],
            [12, 10],
            [7, 13],
          ];
    for (const [x, y] of spots) {
      dot(g, x, y, berry);
      dot(g, x + 1, y, shade(berry, 22));
    }
  }
  return g;
}

/** A handful of sweet berries. */
function sweetBerriesGrid(): Cell[] {
  const g = blank();
  const berry: RGB = [186, 28, 40];
  for (const [x, y] of [
    [5, 7],
    [8, 5],
    [11, 7],
    [6, 11],
    [9, 10],
    [12, 11],
  ] as const) {
    dot(g, x, y, shade(berry, 24));
    dot(g, x + 1, y, berry);
    dot(g, x, y + 1, shade(berry, -18));
  }
  dot(g, 8, 8, [56, 130, 40]);
  dot(g, 9, 8, [40, 100, 32]);
  return outline(g);
}

/** A cluster of glow berries. */
function glowBerriesGrid(): Cell[] {
  const g = blank();
  const fruit: RGB = [250, 176, 44];
  for (const [x, y] of [
    [5, 6],
    [8, 4],
    [11, 7],
    [6, 10],
    [9, 11],
    [12, 10],
  ] as const) {
    dot(g, x, y, [255, 228, 140]);
    dot(g, x + 1, y, fruit);
    dot(g, x, y + 1, shade(fruit, -28));
    dot(g, x + 1, y + 1, shade(fruit, -48));
  }
  dot(g, 8, 8, [70, 120, 46]);
  return outline(g);
}

/** Beetroot tops, youngest to ripe. A ripe one shows the red root at the soil. */
function beetrootCropGrid(stage: number): Cell[] {
  const g = blank();
  const h = [3, 6, 10, 13][stage]!;
  const leaf: RGB = [40, 120, 36];
  for (let x = 2; x < N - 1; x += 3) blade(g, x, h - (x % 2), leaf, x % 2 ? 0 : 1);
  if (stage >= 2) {
    const root: RGB = [150, 24, 44];
    dot(g, 5, N - 2, root);
    dot(g, 6, N - 3, shade(root, 28));
    if (stage === 3) {
      dot(g, 10, N - 2, root);
      dot(g, 11, N - 3, shade(root, -16));
    }
  }
  return g;
}

/** A wooden bowl seen from above, with a rim, a hollow, and a foot. `fill` is the soup in it. */
function bowlGrid(fill: RGB | null): Cell[] {
  const g = blank();
  const wood: RGB = [184, 116, 50];
  const light: RGB = [222, 166, 94];
  const dark: RGB = [108, 62, 26];
  const hole: RGB = [58, 34, 16];
  fillShape(
    g,
    (x, y) => {
      const cx = 7.5;
      if (y < 2 || y > 14) return false;
      if (y <= 6) {
        const dx = (x - cx) / 6.5;
        const dy = (y - 4.2) / 2.3;
        return dx * dx + dy * dy <= 1;
      }
      const half = 6.2 - ((y - 6) / 8) * 3.1;
      return Math.abs(x - cx) <= half;
    },
    (x, y) => {
      const cx = 7.5;
      const dx = (x - cx) / 4.3;
      const dy = (y - 4.3) / 1.35;
      const inside = y <= 6 && dx * dx + dy * dy <= 1;
      if (inside) {
        if (!fill) return y <= 4 ? hole : shade(hole, -12);
        return y <= 4 ? shade(fill, 30) : shade(fill, y === 5 ? 8 : -14);
      }
      if (y <= 5) return x < cx ? light : shade(light, -24);
      if (y >= 13) return dark;
      if (x <= cx - 3) return shade(wood, 18);
      if (x >= cx + 3) return shade(wood, -26);
      return shade(wood, Math.floor(hashPx(x, y) * 12) - 8);
    },
  );
  return outline(g);
}

/** Frosting on top of a cake, with a few berries. */
function cakeTopGrid(): Cell[] {
  const g = blank();
  const icing: RGB = [248, 246, 242];
  fillShape(
    g,
    (x, y) => x >= 1 && x <= 14 && y >= 1 && y <= 14,
    (x, y) => (x < 4 || y < 4 ? shade(icing, 8) : shade(icing, -8 + Math.floor(hashPx(x, y) * 10))),
  );
  for (const [x, y] of [
    [4, 4],
    [8, 3],
    [12, 5],
    [5, 8],
    [11, 8],
    [7, 12],
    [12, 12],
  ] as const) {
    dot(g, x, y, [176, 28, 36]);
    dot(g, x + 1, y, [210, 48, 52]);
  }
  return g;
}

/** The side of a cake: a band of frosting over the sponge. */
function cakeSideGrid(): Cell[] {
  const g = blank();
  const icing: RGB = [246, 244, 238];
  const sponge: RGB = [214, 150, 72];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (y <= 4) g[y * N + x] = y === 4 ? shade(icing, -18) : x < 5 ? shade(icing, 10) : shade(icing, -6);
      else g[y * N + x] = (x + y) % 5 === 0 ? shade(sponge, 22) : x < 4 ? shade(sponge, 12) : shade(sponge, -14);
    }
  }
  return g;
}

/** The bottom of a cake. */
function cakeBottomGrid(): Cell[] {
  const g = blank();
  const crust: RGB = [168, 104, 46];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) g[y * N + x] = (x + y) % 4 === 0 ? shade(crust, 16) : shade(crust, -8);
  return g;
}

/** A whole cake, as it sits in the inventory. */
function cakeGrid(): Cell[] {
  const g = blank();
  const icing: RGB = [248, 246, 242];
  const sponge: RGB = [214, 148, 68];
  const crust: RGB = [150, 88, 36];
  fillShape(
    g,
    (x, y) => {
      if (y >= 4 && y <= 7) return x >= 2 && x <= 13;
      if (y >= 8 && y <= 12) return x >= 3 && x <= 12;
      return false;
    },
    (x, y) => {
      if (y <= 6) return x < 7 ? shade(icing, 8) : shade(icing, -14);
      if (y === 7) return shade(icing, -28);
      if (y >= 12) return crust;
      return x < 5 ? shade(sponge, 16) : shade(sponge, -10);
    },
  );
  dot(g, 8, 5, [176, 28, 36]);
  dot(g, 9, 5, [214, 52, 56]);
  dot(g, 5, 6, [176, 28, 36]);
  dot(g, 11, 6, [176, 28, 36]);
  return outline(g);
}

/** Carrot tops, youngest to ripe. A ripe one shows the orange roots. */
function carrotCropGrid(stage: number): Cell[] {
  const g = blank();
  const h = [3, 6, 10, 13][stage]!;
  const leaf: RGB = [48, 132, 40];
  for (let x = 2; x < N - 1; x += 3) blade(g, x, h - (x % 2), leaf, x % 2 ? 0 : 1);
  if (stage >= 2) {
    const root: RGB = [228, 112, 32];
    const top = N - 1 - h;
    dot(g, 4, top + 1, root);
    dot(g, 5, top, shade(root, 20));
    if (stage === 3) {
      dot(g, 10, top + 1, root);
      dot(g, 11, top, shade(root, -12));
      dot(g, 7, top, shade(root, 24));
    }
  }
  return g;
}

/** A potato plant, youngest to ripe. The ripe stage shows the tubers at the soil. */
function potatoCropGrid(stage: number): Cell[] {
  const g = blank();
  const h = [4, 7, 11, 14][stage];
  const leaf: RGB = stage === 3 ? [64, 124, 40] : [52, 148, 46];
  for (let x = 2; x < N - 1; x += 3) blade(g, x, h - (x % 2), leaf, x % 2 ? 0 : 1);
  if (stage >= 2) {
    const tuber: RGB = stage === 3 ? [186, 140, 64] : [150, 112, 52];
    dot(g, 4, N - 2, tuber);
    dot(g, 5, N - 3, shade(tuber, 16));
    if (stage === 3) {
      dot(g, 11, N - 2, tuber);
      dot(g, 12, N - 3, shade(tuber, -12));
    }
  }
  return g;
}

function bakedPotatoGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => {
      const dx = (x - 8) / 5.2;
      const dy = (y - 8.2) / 3.8;
      return dx * dx + dy * dy <= 1;
    },
    (x, y) => {
      if (x <= 6 && y <= 7) return [236, 196, 96];
      if (x >= 10 && y >= 10) return [150, 82, 32];
      return [204, 140, 52];
    },
  );
  g[7 * N + 6] = [92, 52, 24];
  g[10 * N + 11] = [72, 40, 18];
  return outline(g);
}

function poisonousPotatoGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => {
      const dx = (x - 8) / 5.4;
      const dy = (y - 8.4) / 4.1;
      return dx * dx + dy * dy <= 1;
    },
    (x, y) => {
      if (x <= 6 && y <= 8) return [150, 168, 72];
      if (x >= 10 && y >= 10) return [72, 96, 40];
      return [112, 132, 52];
    },
  );
  for (const [x, y] of [[6, 6], [11, 10], [7, 12]] as const) g[y * N + x] = [48, 64, 28];
  return outline(g);
}

/** A wedge of melon: red flesh and a green rind. */
function melonSliceGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => {
      const dx = x - 3;
      const dy = y - 13;
      return dx >= 0 && dy <= 0 && dx * dx + dy * dy <= 70 && y >= 5;
    },
    (x, y) => {
      const dx = x - 3;
      const dy = y - 13;
      if (dx * dx + dy * dy > 48) return [54, 132, 44];
      return (x + y) % 3 === 0 ? [214, 52, 56] : [176, 32, 40];
    },
  );
  return outline(g);
}

function sugarGrid(): Cell[] {
  const g = blank();
  for (const [x, y] of [
    [6, 6],
    [8, 7],
    [10, 6],
    [5, 9],
    [7, 9],
    [9, 10],
    [11, 9],
    [6, 12],
    [8, 12],
    [10, 13],
  ] as const) {
    dot(g, x, y, [246, 246, 250]);
    dot(g, x + 1, y, [214, 214, 224]);
  }
  return outline(g);
}

/** A fried egg in the pan of the hand: a white with a bright yolk and a browned edge. */
function friedEggGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => {
      const dx = (x - 7.5) / 6.4 + Math.sin(y * 0.9) * 0.06;
      const dy = (y - 8.5) / 5;
      return dx * dx + dy * dy <= 1;
    },
    (x, y) => {
      const dx = x - 6.5;
      const dy = y - 8;
      if (dx * dx + dy * dy < 5.5) return shade([252, 190, 36], hashPx(x, y) * 14 - (dx + dy > 1 ? 18 : 0));
      const edge = Math.hypot((x - 7.5) / 6.4, (y - 8.5) / 5);
      if (edge > 0.82) return shade([226, 196, 120], hashPx(x, y) * 16 - 8);
      return shade([252, 248, 236], hashPx(x, y) * 10 - 5);
    },
  );
  return outline(g);
}

function eggGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => {
      const dx = (x - 8) / 4.1;
      const dy = (y - 8.6) / 5.5;
      return dx * dx + dy * dy <= 1;
    },
    (x, y) => (x <= 7 && y <= 8 ? [252, 248, 238] : [210, 180, 142]),
  );
  return outline(g);
}

function pumpkinPieGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => {
      const dx = (x - 8) / 6.2;
      const dy = (y - 9) / 4.4;
      return dx * dx + dy * dy <= 1;
    },
    (x, y) => {
      if (y >= 11) return [132, 74, 32];
      if (x === 8 || y === 7) return [112, 58, 24];
      return [214, 120, 34];
    },
  );
  return outline(g);
}

function meatGrid(cooked: boolean): Cell[] {
  const g = blank();
  const base: RGB = cooked ? [150, 84, 46] : [226, 120, 128];
  const fat: RGB = cooked ? [196, 130, 82] : [248, 190, 192];
  fillShape(
    g,
    (x, y) => {
      const dx = (x - 7.5) / 6.4;
      const dy = (y - 8.5) / 4.8;
      return dx * dx + dy * dy <= 1;
    },
    (x, y) => {
      if ((x + y * 2) % 7 === 0) return fat;
      if (y >= 11) return shade(base, -30);
      return shade(base, hashPx(x, y) * 20 - 10);
    },
  );
  // Bone knob on the upper right.
  for (const [x, y] of [
    [12, 4],
    [13, 3],
    [13, 4],
    [12, 3],
  ]) {
    g[y * N + x] = [240, 236, 224];
  }
  g[5 * N + 11] = [230, 226, 214];
  return outline(g);
}

function dot(g: Cell[], x: number, y: number, c: RGB): void {
  if (x >= 0 && y >= 0 && x < N && y < N) g[y * N + x] = c;
}

/** Diagonal line from (x0,y0) to (x1,y1), `w` pixels thick. */
function line(g: Cell[], x0: number, y0: number, x1: number, y1: number, c: RGB, w = 1): void {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / steps);
    const y = Math.round(y0 + ((y1 - y0) * i) / steps);
    for (let k = 0; k < w; k++) dot(g, x + k, y, c);
  }
}

function boneGrid(): Cell[] {
  const g = blank();
  const bone: RGB = [236, 232, 218];
  line(g, 4, 12, 11, 5, bone, 2);
  for (const [x, y] of [
    [2, 12],
    [3, 13],
    [3, 11],
    [4, 14],
    [11, 3],
    [12, 4],
    [12, 2],
    [13, 3],
  ]) {
    dot(g, x, y, bone);
  }
  dot(g, 3, 12, bone);
  dot(g, 12, 3, bone);
  return outline(bevel(g));
}

function arrowGrid(): Cell[] {
  const g = blank();
  line(g, 3, 12, 11, 4, STICK, 1);
  line(g, 4, 12, 11, 5, shade(STICK, -24), 1);
  // stone head
  for (const [x, y] of [
    [12, 3],
    [13, 2],
    [12, 2],
    [13, 3],
    [11, 3],
    [12, 4],
    [14, 1],
  ]) {
    dot(g, x, y, [170, 170, 176]);
  }
  // feathers
  for (const [x, y] of [
    [2, 11],
    [1, 12],
    [2, 13],
    [3, 14],
    [3, 10],
    [4, 11],
    [4, 13],
  ]) {
    dot(g, x, y, [236, 236, 240]);
  }
  return outline(g);
}

function powderGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => y >= 5 && y <= 12 && Math.abs(x - 7.5) <= 2 + (y - 5) * 0.75 + Math.sin(x * 3) * 0.6,
    (x, y) => {
      const v = hashPx(x, y);
      const base = 108 + v * 60;
      return v > 0.82 ? [60, 60, 66] : [base, base, base + 6];
    },
  );
  return outline(g);
}

function fleshGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => {
      const dx = (x - 7.5) / 6;
      const dy = (y - 8.5) / 4.6;
      return dx * dx + dy * dy <= 1 + Math.sin(x * 2 + y) * 0.12;
    },
    (x, y) => {
      const v = hashPx(x, y);
      if (v > 0.8) return [96, 128, 56];
      if (y >= 11) return [92, 66, 50];
      return [138 + v * 24, 96 + v * 20, 72];
    },
  );
  return outline(g);
}

// ---- plants and torches (world tiles: no outline) --------------------------

/** One grass-blade-like column rising from the bottom edge. */
function blade(g: Cell[], x: number, h: number, c: RGB, lean = 0): void {
  for (let i = 0; i < h; i++) {
    const t = i / Math.max(1, h - 1);
    dot(g, x + Math.round(lean * t), N - 1 - i, i > h - 3 ? shade(c, 18) : shade(c, -((h - i) % 3) * 6));
  }
}

function tallGrassGrid(): Cell[] {
  const g = blank();
  const green: RGB = [86, 156, 48];
  const spec: [number, number, number][] = [
    [2, 9, -1],
    [4, 12, 1],
    [6, 7, 0],
    [7, 13, -1],
    [9, 10, 1],
    [11, 14, 0],
    [12, 8, -1],
    [13, 11, 1],
  ];
  for (const [x, h, lean] of spec) blade(g, x, h, green, lean);
  return g;
}

function deadBushGrid(): Cell[] {
  const g = blank();
  const wood: RGB = [120, 88, 52];
  // A knot of dry twigs fanning up from one root.
  for (let y = 11; y < N; y++) dot(g, 7, y, shade(wood, y % 2 ? -10 : 0));
  line(g, 7, 11, 3, 5, wood, 1);
  line(g, 7, 11, 11, 4, shade(wood, -8), 1);
  line(g, 7, 12, 2, 9, shade(wood, 6), 1);
  line(g, 7, 12, 13, 9, wood, 1);
  line(g, 5, 8, 4, 4, shade(wood, -12), 1);
  line(g, 9, 8, 9, 3, shade(wood, 4), 1);
  return g;
}

function flowerGrid(petal: RGB, centre: RGB): Cell[] {
  const g = blank();
  const stem: RGB = [64, 128, 40];
  for (let y = 7; y < N; y++) dot(g, 7, y, shade(stem, y % 2 ? -10 : 0));
  dot(g, 6, 11, stem);
  dot(g, 5, 10, stem);
  dot(g, 9, 12, stem);
  dot(g, 10, 11, stem);
  for (const [x, y] of [
    [6, 3],
    [7, 3],
    [8, 3],
    [5, 4],
    [6, 4],
    [8, 4],
    [9, 4],
    [6, 5],
    [7, 5],
    [8, 5],
    [7, 2],
    [7, 6],
  ]) {
    dot(g, x, y, petal);
  }
  dot(g, 7, 4, centre);
  return g;
}

/** A campfire as held and in the inventory: two crossed logs and a flame. */
function campfireGrid(): Cell[] {
  const g = blank();
  const wood: RGB = [140, 92, 48];
  const dark: RGB = [92, 58, 30];
  const hot: RGB = [255, 220, 90];
  const mid: RGB = [255, 140, 32];
  const edge: RGB = [200, 60, 16];
  for (let i = 2; i <= 13; i++) {
    dot(g, i, 11, i % 2 ? wood : dark);
    dot(g, i, 12, dark);
    dot(g, 3, i, i % 2 ? dark : wood);
    dot(g, 4, i, dark);
    dot(g, 11, i, i % 2 ? wood : dark);
    dot(g, 12, i, dark);
  }
  for (const [x, y, c] of [
    [7, 3, hot],
    [8, 3, hot],
    [6, 4, mid],
    [7, 4, hot],
    [8, 4, hot],
    [9, 4, mid],
    [6, 5, edge],
    [7, 5, mid],
    [8, 5, mid],
    [9, 5, edge],
    [7, 6, edge],
    [8, 6, mid],
    [7, 7, edge],
    [8, 7, edge],
  ] as [number, number, RGB][]) dot(g, x, y, c);
  return g;
}

function torchGrid(tip: RGB = [255, 168, 40], top: RGB = [255, 236, 130], glow: RGB | null = [255, 150, 40]): Cell[] {
  const g = blank();
  // Stem lives in columns 7-8, rows 6-15: the in-world mesh samples exactly that window.
  for (let y = 8; y < N; y++) {
    dot(g, 7, y, y % 3 === 0 ? [112, 80, 44] : [140, 104, 58]);
    dot(g, 8, y, y % 3 === 0 ? [92, 64, 36] : [118, 86, 48]);
  }
  for (const x of [7, 8]) {
    dot(g, x, 6, top);
    dot(g, x, 7, tip);
  }
  // A few warm pixels beside the tip, so the icon reads as a flame too.
  for (const [x, y] of [
    [6, 6],
    [9, 6],
    [6, 7],
    [9, 7],
    [7, 5],
    [8, 5],
  ]) {
    if (glow) g[y * N + x] = glow;
  }
  return g;
}

/** The flame that stands on a torch: a teardrop, clear around it, swaying a little from frame to frame. */
function torchFlameGrid(frame: number): Cell[] {
  const g = blank();
  const sway = [0, 1.1, 0.2, -1.1][frame] ?? 0;
  const hot: RGB = [255, 246, 186];
  const mid: RGB = [255, 168, 36];
  const edge: RGB = [232, 78, 14];
  const tip: RGB = [168, 28, 8];
  for (let y = 0; y < N; y++) {
    const up = (N - 1 - y) / 13;
    if (up > 1) continue;
    const lean = sway * up * up;
    const half = up < 0.18 ? 1.3 + up * 6 : 3.6 * (1 - up) + 0.45;
    for (let x = 0; x < N; x++) {
      const dx = x - 7.5 - lean;
      const e = Math.abs(dx) / half;
      if (e > 1) continue;
      const c = up > 0.72 ? tip : e > 0.62 ? edge : up < 0.28 && e < 0.4 ? hot : mid;
      g[y * N + x] = shade(c, Math.floor((1 - e) * 10) - 4);
    }
  }
  return g;
}

/** A pile of red dust. */
function redstoneGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => y >= 6 && y <= 13 && Math.abs(x - 7.5) <= 2.5 + (y - 6) * 0.65 + Math.sin(x * 3) * 0.6,
    (x, y) => {
      const v = hashPx(x, y);
      return v > 0.8 ? [120, 12, 8] : v > 0.35 ? [200 + v * 40, 24, 16] : [164, 14, 10];
    },
  );
  return outline(g);
}

function wheatGrid(stage: number): Cell[] {
  const g = blank();
  const heights = [3, 6, 10, 14];
  const h = heights[stage];
  const green: RGB = stage === 2 ? [150, 170, 54] : [88, 160, 52];
  const gold: RGB = [214, 176, 70];
  for (let x = 1; x < N; x += 3) {
    const hh = h - ((x * 5) % 3);
    blade(g, x, hh, stage === 3 ? [176, 150, 62] : green, x % 2 ? 0 : 1);
    if (stage === 3) {
      for (let k = 0; k < 4; k++) dot(g, x + (k % 2), N - 1 - hh - 1 + k, gold);
    }
  }
  return g;
}

function seedsGrid(): Cell[] {
  const g = blank();
  for (const [x, y] of [
    [5, 9],
    [6, 8],
    [8, 9],
    [9, 8],
    [7, 11],
    [10, 11],
    [4, 11],
    [8, 6],
  ]) {
    dot(g, x, y, [86, 140, 52]);
    dot(g, x + 1, y, [60, 106, 38]);
  }
  return outline(g);
}

function wheatItemGrid(): Cell[] {
  const g = blank();
  for (const x of [5, 8, 11]) {
    line(g, x - 2, 14, x + 1, 4, [190, 160, 70], 1);
    for (let k = 0; k < 4; k++) {
      dot(g, x + 1 + (k % 2), 3 + k, [226, 188, 76]);
      dot(g, x - (k % 2), 4 + k, [208, 170, 64]);
    }
  }
  line(g, 3, 12, 12, 11, [150, 110, 60], 1);
  return outline(g);
}

function breadGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => {
      const dx = (x - 7.5) / 6.5;
      const dy = (y - 9) / 3.6;
      return dx * dx + dy * dy <= 1;
    },
    (x, y) => {
      const v = hashPx(x, y);
      if (y <= 7) return [196 + v * 20, 140 + v * 14, 64];
      return [168 + v * 16, 112 + v * 12, 52];
    },
  );
  for (const x of [5, 8, 11]) dot(g, x, 8, [222, 176, 98]);
  return outline(g);
}

function saplingGrid(leaf: RGB = [60, 130, 40], stem: RGB = [96, 70, 40]): Cell[] {
  const g = blank();
  for (let y = 9; y < N; y++) dot(g, 7, y, shade(stem, y % 2 ? -8 : 0));
  const leaves: [number, number][] = [
    [7, 3], [6, 4], [7, 4], [8, 4], [5, 5], [6, 5], [7, 5], [8, 5], [9, 5], [6, 6], [7, 6], [8, 6],
    [4, 7], [5, 7], [6, 7], [8, 7], [9, 7], [10, 7], [5, 8], [9, 8], [7, 8],
  ];
  for (const [x, y] of leaves) dot(g, x, y, shade(leaf, ((x * 3 + y * 5) % 4) * 8 - 8));
  return g;
}

// ---- the plants of the new biomes -------------------------------------------------------------------

/** A feathery frond: a stalk from (x0, y0) leaning by (dx, dy) per step, with a pair of leaflets on every other step. */
function frond(g: Cell[], x0: number, y0: number, dx: number, dy: number, steps: number, c: RGB, spread: number): void {
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(x0 + dx * i);
    const y = Math.round(y0 + dy * i);
    dot(g, x, y, shade(c, i % 2 ? -8 : 4));
    if (i >= 2 && i % 2 === 0) {
      const len = Math.max(1, Math.round(spread * (1 - i / (steps + 3))));
      for (let k = 1; k <= len; k++) {
        dot(g, x - k, y - (k > 1 ? 1 : 0), shade(c, k === len ? 14 : -4));
        dot(g, x + k, y - (k > 1 ? 1 : 0), shade(c, k === len ? 10 : -10));
      }
    }
  }
}

function fernGrid(): Cell[] {
  const g = blank();
  const green: RGB = [84, 150, 50];
  frond(g, 7, 15, 0, -1, 11, green, 3);
  frond(g, 7, 15, -0.45, -0.8, 9, shade(green, -6), 2);
  frond(g, 7, 15, 0.45, -0.8, 9, shade(green, -4), 2);
  return g;
}

function tulipGrid(petal: RGB): Cell[] {
  const g = blank();
  const stem: RGB = [64, 128, 40];
  for (let y = 8; y < N; y++) dot(g, 7, y, shade(stem, y % 2 ? -10 : 0));
  for (const [x, y] of [[6, 12], [5, 11], [4, 11], [8, 13], [9, 12], [10, 12]] as [number, number][]) dot(g, x, y, shade(stem, 6));
  // A closed cup with three points.
  for (const [x, y] of [[6, 3], [8, 3], [7, 4], [6, 4], [8, 4], [6, 5], [7, 5], [8, 5], [6, 6], [7, 6], [8, 6], [7, 7]] as [number, number][]) {
    dot(g, x, y, x === 6 ? shade(petal, 22) : x === 8 ? shade(petal, -26) : petal);
  }
  dot(g, 7, 3, shade(petal, 34));
  return g;
}

/** A flat-faced flower: a ring of petals round a centre, on a stem with two leaves. */
function ringFlowerGrid(petal: RGB, centre: RGB, reach: number): Cell[] {
  const g = blank();
  const stem: RGB = [64, 128, 40];
  for (let y = 7; y < N; y++) dot(g, 7, y, shade(stem, y % 2 ? -10 : 0));
  for (const [x, y] of [[6, 11], [5, 10], [9, 12], [10, 11]] as [number, number][]) dot(g, x, y, stem);
  for (let a = 0; a < 8; a++) {
    const ang = (a / 8) * Math.PI * 2;
    const r = a % 2 === 0 ? reach : reach - 0.4;
    dot(g, Math.round(7 + Math.cos(ang) * r), Math.round(4 + Math.sin(ang) * r), a < 4 ? shade(petal, 6) : shade(petal, -16));
  }
  dot(g, 7, 4, centre);
  dot(g, 8, 4, shade(centre, -20));
  return g;
}

function alliumGrid(): Cell[] {
  const g = blank();
  const stem: RGB = [72, 132, 50];
  for (let y = 6; y < N; y++) dot(g, 7, y, shade(stem, y % 2 ? -10 : 0));
  for (const [x, y] of [[6, 13], [5, 12], [4, 11], [8, 14], [9, 13], [10, 12]] as [number, number][]) dot(g, x, y, shade(stem, 8));
  // A round head of tiny florets.
  for (let y = 0; y <= 6; y++) {
    for (let x = 3; x <= 11; x++) {
      const d = Math.hypot(x - 7, y - 3);
      if (d > 3.4) continue;
      const fl = hashPx(x, y);
      const base: RGB = fl > 0.66 ? [214, 150, 244] : fl > 0.33 ? [178, 100, 226] : [148, 76, 200];
      dot(g, x, y, d > 2.6 ? shade(base, -22) : x + y < 9 ? shade(base, 14) : base);
    }
  }
  return g;
}

function bluetGrid(): Cell[] {
  const g = blank();
  const stem: RGB = [68, 130, 46];
  for (const [x, top] of [[4, 9], [8, 7], [11, 10]] as [number, number][]) {
    for (let y = top; y < N; y++) dot(g, x, y, shade(stem, y % 2 ? -10 : 0));
    // Four pale petals round a gold eye.
    for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as [number, number][]) dot(g, x + ox, top - 1 + oy, [226, 236, 252]);
    dot(g, x, top - 1, [250, 214, 70]);
  }
  for (const [x, y] of [[6, 13], [9, 14], [2, 13]] as [number, number][]) dot(g, x, y, shade(stem, 6));
  return g;
}

function mushroomGrid(cap: RGB, spots: RGB | null): Cell[] {
  const g = blank();
  const stalk: RGB = [214, 198, 170];
  const mush = (cx: number, top: number, w: number): void => {
    for (let y = top + 2; y < N; y++) for (let x = cx; x <= cx + 1; x++) dot(g, x, y, x === cx ? stalk : shade(stalk, -22));
    for (let row = 0; row < 3; row++) {
      const half = w - (row === 0 ? 2 : row === 2 ? 0 : 1);
      for (let x = cx - half + 1; x <= cx + half; x++) dot(g, x, top + row, row === 0 ? shade(cap, 16) : row === 2 ? shade(cap, -24) : cap);
    }
    if (spots) {
      dot(g, cx - 1, top + 1, spots);
      dot(g, cx + 1, top, spots);
      if (w > 3) dot(g, cx + 2, top + 1, spots);
    }
  };
  mush(6, 8, 4);
  mush(11, 11, 2);
  return g;
}

function sugarCaneGrid(): Cell[] {
  const g = blank();
  const base: RGB = [140, 198, 92];
  for (const x0 of [2, 7, 12]) {
    for (let y = 0; y < N; y++) {
      const node = y % 5 === 4;
      dot(g, x0, y, node ? [84, 140, 56] : shade(base, 10));
      dot(g, x0 + 1, y, node ? [66, 118, 46] : shade(base, -22));
    }
  }
  // Leaves slanting off the nodes.
  for (const [x, y, d] of [[3, 3, 1], [8, 8, 1], [13, 13, -1], [1, 8, -1], [6, 13, -1], [11, 3, -1]] as [number, number, number][]) {
    dot(g, x + d, y, [112, 176, 70]);
    dot(g, x + d * 2, y - 1, [124, 188, 80]);
  }
  return g;
}

/** A coral fan: a short stem and a spread of branches. */
function coralFanGrid(body: RGB, tip: RGB): Cell[] {
  const g = blank();
  const put = (x: number, y: number, c: RGB) => {
    if (x >= 0 && y >= 0 && x < N && y < N) g[y * N + x] = c;
  };
  for (let y = 9; y < 16; y++) {
    put(7, y, body);
    put(8, y, [Math.max(0, body[0] - 30), Math.max(0, body[1] - 30), Math.max(0, body[2] - 20)]);
  }
  const arms: [number, number, number][] = [
    [7, 8, -1],
    [8, 8, 1],
    [6, 6, -1],
    [9, 6, 1],
    [5, 4, -1],
    [10, 4, 1],
  ];
  for (const [x, y, d] of arms) {
    put(x, y, body);
    put(x + d, y - 1, tip);
    put(x + d * 2, y - 2, tip);
    put(x + d * 2, y - 3, body);
  }
  return g;
}

/** A bubble bloom: a short green stalk and pale bubbles rising off it. */
function bubbleBloomGrid(): Cell[] {
  const g = blank();
  const stem: RGB = [36, 150, 96];
  const dark: RGB = [20, 96, 64];
  const bubble: RGB = [186, 236, 255];
  for (let y = 9; y < 16; y++) {
    g[y * N + 7] = stem;
    g[y * N + 8] = dark;
  }
  const dots: [number, number][] = [
    [5, 7],
    [10, 6],
    [4, 4],
    [11, 4],
    [6, 2],
    [9, 3],
    [8, 1],
  ];
  for (const [x, y] of dots) g[y * N + x] = bubble;
  return g;
}

/** The diving helmet: a steel box, a glass face behind bars, and a copper fitting on the side. */
function divingHelmGrid(): Cell[] {
  const g = blank();
  const steel: RGB = [168, 176, 186];
  const dark: RGB = [58, 66, 76];
  const glass: RGB = [90, 186, 204];
  const copper: RGB = [204, 118, 46];
  for (let y = 2; y <= 13; y++) {
    for (let x = 3; x <= 12; x++) g[y * N + x] = steel;
  }
  for (let y = 5; y <= 11; y++) {
    for (let x = 5; x <= 10; x++) g[y * N + x] = dark;
  }
  for (let y = 5; y <= 11; y++) {
    for (const x of [5, 7, 9]) g[y * N + x] = glass;
  }
  for (let y = 6; y <= 10; y++) {
    g[y * N + 13] = copper;
    g[y * N + 14] = copper;
  }
  g[1 * N + 7] = copper;
  g[1 * N + 8] = copper;
  g[12 * N + 4] = dark;
  g[12 * N + 11] = dark;
  return g;
}

/** A glass bottle of air. */
function oxygenGrid(): Cell[] {
  const g = blank();
  const neck: RGB = [168, 176, 184];
  const glass: RGB = [176, 228, 238];
  const air: RGB = [72, 186, 214];
  for (let y = 1; y <= 3; y++) {
    g[y * N + 7] = neck;
    g[y * N + 8] = neck;
  }
  for (let y = 4; y <= 14; y++) {
    for (let x = 5; x <= 10; x++) g[y * N + x] = y < 9 ? air : glass;
  }
  return g;
}

/** A glass bottle with a cork, filled to `fill` (0 to 1) with water of the given colour: empty, salt (murky green-blue) or fresh (clear blue). */
function waterBottleGrid(fill: number, water: RGB | null): Cell[] {
  const g = blank();
  const glass: RGB = [196, 226, 232];
  // The round body, a short neck and a cork.
  const body = (x: number, y: number): boolean => {
    const dx = (x - 7.5) / 4.6;
    const dy = (y - 10.2) / 4.8;
    return dx * dx + dy * dy <= 1 || (x >= 6 && x <= 9 && y >= 4 && y <= 6);
  };
  const top = 10.2 - 4.8 * 0.9 + (1 - fill) * 9.2;
  fillShape(
    g,
    body,
    (x, y) => {
      if (y <= 6) return shade(glass, 6);
      const dx = x - 7.5;
      const dy = y - 10.2;
      if (dx + dy < -4.2) return [240, 252, 255];
      if (water && y >= top) return shade(water, hashPx(x, y) * 18 - 9 - (dy > 2 ? 22 : 0));
      return dx * dx + dy * dy > 16 ? shade(glass, -22) : shade(glass, 10);
    },
  );
  for (let x = 6; x <= 9; x++) {
    dot(g, x, 2, [150, 104, 54]);
    dot(g, x, 3, [122, 82, 42]);
  }
  return outline(g);
}

/** A brown hairy nut with the three dark eyes of a coconut. */
function coconutGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => {
      const dx = (x - 7.5) / 5.6;
      const dy = (y - 8.5) / 5.6;
      return dx * dx + dy * dy <= 1;
    },
    (x, y) => {
      const dx = x - 7.5;
      const dy = y - 8.5;
      // The eyes, near the top.
      if ((x === 6 && y === 6) || (x === 9 && y === 6) || ((x === 7 || x === 8) && y === 8)) return [40, 24, 14];
      const hair = hashPx(x, y) * 26 - 13;
      if (dx + dy < -3.6) return shade([150, 104, 62], hair + 14);
      return shade([104, 66, 36], hair - (dx + dy > 3 ? 18 : 0));
    },
  );
  return outline(g);
}

/** A round pad seen from above, with a notch cut out of it. */
function lilyPadGrid(): Cell[] {
  const g = blank();
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = x - 7.5;
      const dy = y - 7.5;
      const d = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      if (d > 6.9 || (d > 1.2 && Math.abs(ang - 0.5) < 0.2)) continue;
      const vein = Math.abs(((ang + Math.PI) / (Math.PI * 2)) * 10 - Math.round(((ang + Math.PI) / (Math.PI * 2)) * 10)) < 0.08 && d > 1.5;
      const c: RGB = d > 6 ? [26, 92, 36] : vein ? [74, 156, 62] : [34 + hashPx(x, y) * 14, 116 + hashPx(y, x) * 14, 44];
      dot(g, x, y, c);
    }
  }
  return g;
}

/** A few petals scattered on the ground. */
function petalsGrid(): Cell[] {
  const g = blank();
  const spots: [number, number][] = [[3, 3], [10, 2], [5, 9], [11, 10], [8, 13]];
  spots.forEach(([x, y], i) => {
    const a: RGB = [248, 176, 214];
    const b: RGB = [232, 140, 192];
    dot(g, x, y, a);
    dot(g, x + 1, y, b);
    dot(g, x, y + 1, i % 2 ? a : b);
    dot(g, x + 1, y + 1, shade(a, -18));
    dot(g, x + (i % 2 ? -1 : 2), y + 1, [236, 200, 224]);
  });
  for (const [x, y] of [[6, 5], [9, 7], [4, 12]] as [number, number][]) dot(g, x, y, [76, 140, 56]);
  return g;
}
// ---- the plants and crystals of the caves ---------------------------------------------------------------

/** Vines hanging from the top edge, three strands that waver, each with pairs of leaves; the berry kind carries glowing fruit. */
function caveVinesGrid(berries: boolean): Cell[] {
  const g = blank();
  const leaf: RGB = [70, 120, 46];
  const strands: [number, number, number][] = [[3, 13, 1], [7, 16, -1], [12, 11, 1]];
  for (const [x0, len, sway] of strands) {
    for (let y = 0; y < len; y++) {
      const x = x0 + (Math.floor(y / 3) % 2 === 0 ? 0 : sway);
      dot(g, x, y, shade(leaf, y % 2 ? -12 : 4));
      if (y % 4 === 2) {
        dot(g, x - 1, y, shade(leaf, 14));
        dot(g, x + 1, y + 1, shade(leaf, 22));
      }
    }
    dot(g, x0, len, shade(leaf, 26));
  }
  if (berries) {
    const fruit: [number, number][] = [[3, 6], [7, 4], [7, 11], [12, 7], [3, 11]];
    for (const [bx, by] of fruit) {
      dot(g, bx, by, [250, 176, 44]);
      dot(g, bx + 1, by, [232, 132, 28]);
      dot(g, bx, by + 1, [226, 120, 24]);
      dot(g, bx + 1, by + 1, [200, 96, 20]);
      dot(g, bx, by, [255, 228, 120]);
    }
  }
  return g;
}

/** A small bush of dark leaves on a short trunk. `flowers` studs it with pink blossoms. */
function azaleaGrid(flowers = true): Cell[] {
  const g = blank();
  for (let y = 11; y < N; y++) dot(g, 7, y, shade([104, 78, 48], y % 2 ? -10 : 0));
  dot(g, 8, 13, [88, 64, 40]);
  for (let y = 1; y <= 12; y++) {
    for (let x = 1; x <= 14; x++) {
      const d = Math.hypot((x - 7.5) / 6.6, (y - 7) / 5.8);
      if (d > 1 || hashPx(x, y) < 0.08 + d * 0.22) continue;
      const base: RGB = hashPx(y, x) > 0.5 ? [58, 112, 44] : [74, 132, 52];
      dot(g, x, y, d > 0.8 ? shade(base, -22) : y < 5 ? shade(base, 12) : base);
    }
  }
  if (flowers) {
    for (const [x, y] of [[4, 5], [9, 3], [11, 7], [6, 8], [8, 10], [3, 9], [10, 5]] as [number, number][]) {
      if (!g[y * N + x]) continue;
      dot(g, x, y, [240, 124, 176]);
      dot(g, x + 1, y, [252, 190, 214]);
    }
  }
  return g;
}

/** A pink flower seen from below, hanging from a short green stalk with a few pale stamens. */
function sporeBlossomGrid(): Cell[] {
  const g = blank();
  for (let y = 0; y < 3; y++) dot(g, 7, y, [84, 138, 52]);
  for (let a = 0; a < 10; a++) {
    const ang = (a / 10) * Math.PI * 2;
    const r = a % 2 === 0 ? 3.6 : 2.8;
    dot(g, Math.round(7.5 + Math.cos(ang) * r), Math.round(5 + Math.sin(ang) * r * 0.8), a < 5 ? [244, 150, 198] : [222, 116, 172]);
  }
  for (const [x, y] of [[6, 4], [7, 4], [8, 4], [7, 5], [6, 5], [8, 5], [7, 6]] as [number, number][]) dot(g, x, y, [206, 70, 132]);
  for (const [x, y, len] of [[5, 7, 3], [7, 8, 4], [9, 7, 2]] as [number, number, number][]) {
    for (let k = 0; k < len; k++) dot(g, x, y + k, [236, 214, 226]);
    dot(g, x, y + len, [250, 244, 120]);
  }
  return g;
}

/**
 * One piece of dripstone: a cone with its point `up` (a stalagmite stands on the floor) or down (a stalactite hangs). A `tip` is
 * thin and ends in a point; a base is thick and cut off flat where it meets the next piece or the rock.
 */
function dripstoneGrid(tip: boolean, hanging: boolean): Cell[] {
  const g = blank();
  for (let row = 0; row < N; row++) {
    // `row` counts from the rock end: 0 = where it joins the floor or ceiling.
    const y = hanging ? row : N - 1 - row;
    const t = row / (N - 1); // 0 at the rock, 1 at the point
    const half = tip ? 3.4 - t * 2.9 : 5.6 - t * 1.8;
    if (tip && t > 0.9) continue;
    for (let x = 0; x < N; x++) {
      const d = x + 0.5 - 8;
      if (Math.abs(d) > half) continue;
      const strata = hashPx(0, row >> 1) * 14 - 7;
      const base: RGB = [142 + strata, 118 + strata, 100 + strata];
      const side = d < -half * 0.45 ? 16 : d > half * 0.45 ? -26 : 0;
      dot(g, x, y, Math.abs(d) > half - 1 ? shade(base, side - 16) : shade(base, side + (hashPx(x, row) - 0.5) * 8));
    }
  }
  return g;
}

/** Faint green-blue patches of lichen, scattered over the cell like a stain. */
function glowLichenGrid(): Cell[] {
  const g = blank();
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const n = Math.sin(x * 0.9 + Math.sin(y * 0.7) * 1.7) + Math.cos(y * 0.8 - x * 0.35) * 1.2;
      if (n < 0.45 || hashPx(x, y) < 0.12) continue;
      const hi = n > 1.5 && hashPx(y, x) > 0.4;
      dot(g, x, y, hi ? [178, 244, 196] : n > 1 ? [106, 196, 150] : [66, 150, 118]);
    }
  }
  return g;
}

/** A cluster of crystals: a tall spire between two shorter ones, each lit on the left and shaded on the right. */
function amethystClusterGrid(): Cell[] {
  const g = blank();
  const crystal = (cx: number, top: number, bottom: number, half: number, lean: number): void => {
    for (let y = top; y <= bottom; y++) {
      const w = Math.min(half, Math.floor((y - top) / 2));
      const shift = Math.round((bottom - y) * lean);
      for (let x = -w; x <= w; x++) {
        const c: RGB = x < 0 ? [190, 142, 244] : x > 0 ? [112, 72, 168] : [152, 104, 214];
        dot(g, cx + x + shift, y, y === top ? [236, 204, 255] : y % 5 === 0 ? shade(c, 18) : c);
      }
    }
  };
  crystal(4, 6, 15, 1, -0.12);
  crystal(11, 5, 15, 1, 0.14);
  crystal(7, 1, 15, 2, 0);
  crystal(9, 9, 15, 1, 0.05);
  return g;
}

/** Shears: two iron blades crossing at a pivot, with a loop for each finger. */
function shearsGrid(): Cell[] {
  const g = blank();
  const iron: RGB = [196, 198, 206];
  const grip: RGB = [150, 60, 56];
  // Blades climb to the top right, crossing at the pivot (7, 8).
  for (let i = 0; i <= 7; i++) {
    dot(g, Math.floor(7 + i * 0.85), 8 - i, shade(iron, i % 2 ? -10 : 8));
    dot(g, Math.floor(8 + i * 0.55), 8 - i, shade(iron, -30));
  }
  // The two handles run to the bottom left and bottom, each ending in a ring.
  for (let i = 0; i <= 4; i++) {
    dot(g, 7 - i, Math.floor(9 + i * 0.7), shade(iron, -6));
    dot(g, Math.floor(6 + i * 0.3), 9 + i, shade(iron, -22));
  }
  for (const [cx, cy] of [[2, 13], [6, 14]]) {
    for (let a = 0; a < 8; a++) {
      const x = Math.round(cx + Math.cos((a / 8) * Math.PI * 2) * 1.6);
      const y = Math.round(cy + Math.sin((a / 8) * Math.PI * 2) * 1.6);
      dot(g, x, y, shade(grip, a < 4 ? 10 : -14));
    }
  }
  dot(g, 7, 8, [70, 70, 80]);
  return g;
}

/** A minecart: an open iron box seen from the side, on two wheels. */
function minecartGrid(): Cell[] {
  const g = blank();
  const iron: RGB = [160, 164, 172];
  // The box: a trapezoid, wider at the top, with a dark inside showing over the rim.
  fillShape(g, (x, y) => y >= 4 && y <= 11 && x >= 2 + (y < 7 ? 0 : 1) && x <= 13 - (y < 7 ? 0 : 1), (x, y) => shade(iron, (y === 4 ? 26 : y > 9 ? -30 : 0) + Math.floor(hashPx(x, y) * 10) - 5));
  fillShape(g, (x, y) => y === 5 && x >= 3 && x <= 12, () => [74, 78, 86]);
  // Rivets along the side.
  for (let x = 4; x <= 11; x += 3) dot(g, x, 8, shade(iron, -40));
  // Wheels.
  for (const cx of [4, 11]) fillShape(g, (x, y) => (x - cx) ** 2 + (y - 12.5) ** 2 <= 3.2, (x, y) => (x === cx && y === 12 ? [150, 152, 160] : [50, 52, 58]));
  return outline(g);
}

/** A boat: a plank hull seen from the side, bow to the right. */
function boatGrid(): Cell[] {
  const g = blank();
  const wood: RGB = [166, 128, 78];
  fillShape(g, (x, y) => y >= 7 && y <= 12 && x >= 1 + (y - 7) * 0.6 && x <= 14 - (12 - y) * 0.3, (x, y) => shade(wood, (y === 7 ? 24 : y === 12 ? -34 : y % 2 ? -8 : 6) + Math.floor(hashPx(x, y) * 8) - 4));
  fillShape(g, (x, y) => y >= 5 && y <= 6 && x >= 12 && x <= 14, () => shade(wood, -14));
  fillShape(g, (x, y) => y === 8 && x >= 4 && x <= 10, () => shade(wood, -50));
  return outline(g);
}

function flintSteelGrid(): Cell[] {
  const g = blank();
  const steel: RGB = [188, 192, 204];
  // The striker: a loop of steel bottom left.
  for (let x = 3; x <= 8; x++) {
    dot(g, x, 8, shade(steel, 14));
    dot(g, x, 13, shade(steel, -26));
  }
  for (let y = 9; y <= 12; y++) {
    dot(g, 2, y, shade(steel, 4));
    dot(g, 9, y, shade(steel, -14));
  }
  // The flint it strikes, with a pair of sparks between them.
  fillShape(
    g,
    (x, y) => {
      const dx = (x - 11.5) / 3.2;
      const dy = (y - 4.5) / 3;
      return dx * dx + dy * dy <= 1;
    },
    (x, y) => {
      const v = hashPx(x, y);
      return v > 0.7 ? [140, 140, 150] : [64 + v * 28, 64 + v * 28, 72 + v * 28];
    },
  );
  dot(g, 8, 6, [255, 214, 80]);
  dot(g, 9, 7, [255, 150, 40]);
  dot(g, 7, 7, [255, 240, 160]);
  return outline(g);
}

function lapisGrid(): Cell[] {
  const g = blank();
  const c: RGB = [38, 70, 176];
  // A rough lump of deep blue stone with pale flecks, lit from the upper left.
  fillShape(
    g,
    (x, y) => {
      const dx = (x - 7.5) / 5.6;
      const dy = (y - 8.2) / 5;
      return dx * dx + dy * dy <= 1 + (hashPx(x, y) - 0.5) * 0.35;
    },
    (x, y) => {
      const dx = x - 7.5;
      const dy = y - 8.2;
      const v = hashPx(x, y);
      if (v > 0.86) return [168, 190, 255];
      if (dx + dy < -3) return shade(c, 26);
      if (dx + dy > 3) return shade(c, -34);
      return shade(c, v * 14 - 5);
    },
  );
  return outline(g);
}

function experienceBottleGrid(): Cell[] {
  const g = blank();
  const glass: RGB = [196, 226, 232];
  const glow: RGB = [124, 252, 96];
  // A round flask with a short neck and a cork, full of glowing green.
  fillShape(
    g,
    (x, y) => {
      const dx = (x - 7.5) / 5;
      const dy = (y - 10) / 4.6;
      return (dx * dx + dy * dy <= 1) || (x >= 6 && x <= 9 && y >= 4 && y <= 6);
    },
    (x, y) => {
      if (y <= 6) return shade(glass, 6);
      const dx = x - 7.5;
      const dy = y - 10;
      const v = hashPx(x, y);
      if (dx + dy < -4.4) return [236, 255, 232];
      if (dx * dx + dy * dy > 18) return shade(glass, -22);
      return shade(glow, v * 24 - 14 - (dy > 1.5 ? 28 : 0));
    },
  );
  for (let x = 6; x <= 9; x++) {
    dot(g, x, 2, [150, 104, 54]);
    dot(g, x, 3, [122, 82, 42]);
  }
  dot(g, 5, 9, [255, 255, 255]);
  return outline(g);
}
function flintGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => {
      const dx = (x - 7.5) / 5.2;
      const dy = (y - 8.5) / 4.4;
      return dx * dx + dy * dy <= 1 && x + (15 - y) * 0.35 > 5;
    },
    (x, y) => {
      const v = hashPx(x, y);
      return v > 0.78 ? [128, 128, 138] : [60 + v * 30, 60 + v * 30, 68 + v * 30];
    },
  );
  return outline(g);
}

function stringGrid(): Cell[] {
  const g = blank();
  const c: RGB = [238, 238, 238];
  for (let i = 0; i < 12; i++) {
    dot(g, 3 + i, 12 - i + (i % 3 === 0 ? 1 : 0), i % 2 ? c : shade(c, -26));
    dot(g, 4 + i, 12 - i, shade(c, -12));
  }
  return outline(g);
}

/** A bed seen from the side: white pillow at the left, a blanket of the given colour, wooden legs. */
function bedGrid(red: RGB = [186, 38, 40]): Cell[] {
  const g = blank();
  const pillow: RGB = [238, 238, 244];
  const wood: RGB = [150, 108, 58];
  for (let x = 1; x <= 14; x++) {
    for (let y = 5; y <= 9; y++) {
      const isPillow = x <= 5 && y <= 8;
      if (isPillow) dot(g, x, y, y === 5 ? shade(pillow, 10) : y === 8 ? shade(pillow, -34) : shade(pillow, -((x + y) % 2) * 8));
      else if (y >= 6) dot(g, x, y, y === 6 ? shade(red, 26) : y === 9 ? shade(red, -40) : shade(red, ((x >> 1) + y) % 2 ? -10 : 0));
    }
  }
  for (let x = 1; x <= 14; x++) for (let y = 10; y <= 11; y++) dot(g, x, y, shade(wood, y === 11 ? -30 : -6 + ((x + y) % 3) * 4));
  for (const x of [1, 2, 13, 14]) for (let y = 12; y <= 13; y++) dot(g, x, y, shade(wood, -36));
  return outline(g);
}
/** A wooden door: two panels with a row of window panes and a knob. */
function doorGrid(): Cell[] {
  const g = blank();
  const wood: RGB = [160, 116, 62];
  for (let x = 4; x <= 11; x++) {
    for (let y = 1; y <= 14; y++) {
      const rim = x === 4 || x === 11 || y === 1 || y === 14;
      const pane = y >= 3 && y <= 4 && ((x >= 5 && x <= 6) || (x >= 9 && x <= 10));
      if (pane) dot(g, x, y, shade(wood, -64));
      else if (rim) dot(g, x, y, shade(wood, -38));
      else if (y === 8 || x === 7 || x === 8) dot(g, x, y, shade(wood, -22));
      else dot(g, x, y, shade(wood, ((x + y) % 3) * 5 - 4));
    }
  }
  dot(g, 10, 9, [214, 214, 220]);
  dot(g, 10, 10, [170, 172, 180]);
  return outline(g);
}
/** A fence: two posts joined by two rails. */
function fenceGrid(): Cell[] {
  const g = blank();
  const wood: RGB = [152, 110, 58];
  for (const px of [3, 11]) for (let x = px; x <= px + 1; x++) for (let y = 2; y <= 14; y++) dot(g, x, y, shade(wood, x === px ? 8 : -22));
  for (const ry of [5, 10]) for (let x = 5; x <= 10; x++) for (let y = ry; y <= ry + 1; y++) dot(g, x, y, shade(wood, y === ry ? 4 : -26));
  return outline(g);
}
/** A fence gate: two posts, rails in between and a middle bar. */
function gateGrid(): Cell[] {
  const g = blank();
  const wood: RGB = [152, 110, 58];
  for (const px of [1, 13]) for (let x = px; x <= px + 1; x++) for (let y = 3; y <= 14; y++) dot(g, x, y, shade(wood, x === px ? 8 : -22));
  for (const ry of [5, 10]) for (let x = 3; x <= 12; x++) for (let y = ry; y <= ry + 1; y++) dot(g, x, y, shade(wood, y === ry ? 4 : -26));
  for (let y = 7; y <= 9; y++) for (let x = 7; x <= 8; x++) dot(g, x, y, shade(wood, -10));
  return outline(g);
}
/** A heater shield: planks bound by an iron rim, with an iron boss in the middle. */
function shieldGrid(): Cell[] {
  const g = blank();
  const wood: RGB = [156, 114, 62];
  const iron: RGB = [196, 200, 208];
  const LEFT = [4, 5, 5, 6, 7];
  const inside = (x: number, y: number): boolean => {
    if (y < 2 || y > 14) return false;
    if (y <= 9) return x >= 3 && x <= 12;
    const l = LEFT[y - 10];
    return x >= l && x <= 15 - l;
  };
  fillShape(g, inside, (x, y) => {
    const rim = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
    if (rim) return shade(iron, x <= 7 ? 10 : -34 + Math.floor(hashPx(x, y) * 10));
    if ((x === 7 || x === 8) && (y === 6 || y === 7)) return shade(iron, x === 7 && y === 6 ? 26 : -8);
    if (x === 6 || x === 9) return shade(wood, -34);
    return shade(wood, Math.floor(hashPx(x, y) * 18) - 9);
  });
  return outline(g);
}
/** A bow; without the string it is the frame the first-person hand draws its own, moving string on. */
function bowGrid(withString = true): Cell[] {
  const g = blank();
  const wood: RGB = [150, 106, 54];
  const leather: RGB = [88, 56, 34];
  // A plain wooden bow: one arc from the bottom-left to the top-right, bulging to the upper-left, thick at the belly and thin
  // at the tips, with a leather-wrapped grip in the middle.
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const belly = Math.sin(t * Math.PI);
    const x = Math.round(2 + t * 11 - belly * 4.4);
    const y = Math.round(14 - t * 12 - belly * 4.4);
    const wide = belly > 0.82 ? 3 : belly > 0.5 ? 2 : 1;
    const grip = t > 0.4 && t < 0.6;
    const base = grip ? leather : wood;
    dot(g, x, y, shade(base, 0));
    if (wide >= 2) {
      dot(g, x + 1, y, shade(base, -26)); // the shaded inside of the limb
      dot(g, x, y + 1, shade(base, -26));
    }
    if (wide >= 3 || grip) {
      dot(g, x - 1, y, shade(base, 20)); // the lit outside
      dot(g, x, y - 1, shade(base, 20));
    }
  }
  dot(g, 2, 14, [230, 214, 170]); // the nocks at the tips
  dot(g, 13, 2, [230, 214, 170]);
  // String from tip to tip.
  if (withString) line(g, 2, 14, 13, 2, [226, 226, 226], 1);
  return outline(g);
}

// ---- class weapons -------------------------------------------------------------------------------

function greatswordGrid(): Cell[] {
  const g = blank();
  const steel: RGB = [212, 218, 228];
  const wood: RGB = [112, 78, 42];
  const gold: RGB = [232, 188, 60];
  // A broad blade from the hilt (lower left) to the tip (upper right), with a bright edge and a dark one.
  line(g, 5, 10, 14, 1, shade(steel, -26), 3);
  line(g, 5, 9, 14, 0, steel, 2);
  line(g, 6, 9, 13, 2, shade(steel, 22), 1);
  // Cross-guard, grip and pommel.
  line(g, 3, 8, 8, 13, gold, 1);
  line(g, 4, 8, 8, 12, shade(gold, -30), 1);
  line(g, 2, 14, 5, 11, wood, 2);
  dot(g, 1, 15, gold);
  return outline(g);
}

function daggerGrid(): Cell[] {
  const g = blank();
  const steel: RGB = [224, 228, 236];
  const wood: RGB = [96, 66, 40];
  const gold: RGB = [220, 176, 56];
  // A slim blade from the guard to the tip (upper right): wide at the base, a bright edge on one side, a dark one on the other, and a fuller down the middle.
  const widths = [4, 4, 3, 3, 3, 2, 2, 1, 1];
  widths.forEach((w, i) => {
    const x = 6 + i;
    const y = 10 - i;
    const x0 = x - Math.floor(w / 2);
    for (let k = 0; k < w; k++) {
      const edge = k === 0 ? shade(steel, 24) : k === w - 1 ? shade(steel, -46) : w >= 3 && k === 1 ? shade(steel, -14) : steel;
      dot(g, x0 + k, y, edge);
    }
  });
  // The cross-guard (gold, with a darker underside), the leather-bound grip and the pommel.
  for (let k = -2; k <= 2; k++) {
    dot(g, 5 + k, 11 + k, k < 0 ? shade(gold, 18) : gold);
    dot(g, 6 + k, 11 + k, shade(gold, -34));
  }
  line(g, 4, 12, 2, 14, wood, 1);
  dot(g, 3, 12, shade(wood, -22));
  dot(g, 2, 13, shade(wood, -22));
  dot(g, 4, 13, shade(wood, 14));
  dot(g, 1, 15, gold);
  dot(g, 2, 15, shade(gold, -30));
  return outline(g);
}

function staffGrid(): Cell[] {
  const g = blank();
  const wood: RGB = [136, 92, 52];
  const woodDark: RGB = [92, 60, 34];
  const gold: RGB = [240, 194, 66];
  const goldDark: RGB = [190, 140, 44];
  const crystal: RGB = [150, 92, 244];
  // Upright: a thin shaft of two woods with brass rings and a foot, and a decorated head: a gold cup and prongs round a violet orb, with a gold tip.
  // (The held staff is drawn stretched upwards, so the head is squat here and the shaft one pixel wide.)
  for (let y = 5; y <= 14; y++) dot(g, 7, y, y % 3 === 0 ? woodDark : wood);
  dot(g, 7, 15, gold);
  for (const y of [8, 12]) {
    dot(g, 6, y, gold);
    dot(g, 7, y, gold);
    dot(g, 8, y, goldDark);
  }
  // The head.
  dot(g, 7, 0, gold);
  for (let x = 5; x <= 9; x++) dot(g, x, 3, x < 7 ? gold : goldDark);
  for (const x of [6, 7, 8]) dot(g, x, 4, x < 7 ? gold : goldDark);
  for (const y of [1, 2]) {
    dot(g, 5, y, gold);
    dot(g, 9, y, goldDark);
  }
  dot(g, 5, 0, gold);
  dot(g, 9, 0, goldDark);
  for (const [x, y] of [
    [6, 1],
    [7, 1],
    [8, 1],
    [6, 2],
    [7, 2],
    [8, 2],
  ] as const) dot(g, x, y, shade(crystal, (7 - x + (1 - y)) * 30));
  dot(g, 6, 1, [250, 238, 255]);
  return outline(g);
}

function wandGrid(): Cell[] {
  const g = blank();
  const wood: RGB = [92, 62, 44];
  const star: RGB = [255, 214, 92];
  line(g, 3, 13, 11, 5, wood, 1);
  line(g, 4, 13, 11, 6, shade(wood, 26), 1);
  dot(g, 12, 4, star);
  dot(g, 13, 3, shade(star, 20));
  dot(g, 12, 2, [200, 140, 255]);
  dot(g, 14, 4, [200, 140, 255]);
  dot(g, 12, 6, [200, 140, 255]);
  dot(g, 11, 3, [200, 140, 255]);
  dot(g, 13, 5, [200, 140, 255]);
  return outline(g);
}

function spellbookGrid(): Cell[] {
  const g = blank();
  const cover: RGB = [98, 56, 152];
  const gold: RGB = [232, 188, 60];
  fillShape(
    g,
    (x, y) => x >= 3 && x <= 12 && y >= 2 && y <= 13,
    (x, y) => {
      if (x === 3) return shade(cover, -40); // the spine
      if (y === 13 || x === 12) return [236, 226, 196]; // the pages show on the edges
      return shade(cover, ((x * 3 + y * 5) % 4) * 6 - 6);
    },
  );
  // A gold rune and corner studs.
  for (const [x, y] of [
    [7, 5],
    [8, 5],
    [6, 6],
    [9, 6],
    [7, 7],
    [8, 7],
    [7, 8],
    [8, 8],
    [6, 9],
    [9, 9],
  ] as const) dot(g, x, y, gold);
  dot(g, 4, 3, gold);
  dot(g, 11, 3, gold);
  dot(g, 4, 12, gold);
  return outline(g);
}

/** The Mage's orb: a ball of glass with arcane light turning inside, resting on a little gold claw. */
function orbGrid(): Cell[] {
  const g = blank();
  const gold: RGB = [226, 178, 56];
  const cx = 7.5;
  const cy = 6.5;
  const R = 5.6;
  // The claw underneath, drawn first so the ball sits in front of it.
  line(g, 4, 13, 11, 13, shade(gold, -34), 1);
  line(g, 5, 12, 10, 12, gold, 1);
  dot(g, 4, 11, shade(gold, -20));
  dot(g, 11, 11, shade(gold, -50));
  fillShape(
    g,
    (x, y) => Math.hypot(x - cx, y - cy) <= R,
    (x, y) => {
      const d = Math.hypot(x - cx, y - cy) / R;
      // Light pours from the middle: pale in the heart, blue to violet toward the glass.
      const heart: RGB = [196, 232, 255];
      const mid: RGB = [86, 140, 236];
      const rim: RGB = [66, 52, 150];
      const t = Math.min(1, d * 1.15);
      const lerp = (a: RGB, b: RGB, k: number): RGB => [Math.round(a[0] + (b[0] - a[0]) * k), Math.round(a[1] + (b[1] - a[1]) * k), Math.round(a[2] + (b[2] - a[2]) * k)];
      let c = t < 0.55 ? lerp(heart, mid, t / 0.55) : lerp(mid, rim, (t - 0.55) / 0.45);
      // A swirl of motes inside.
      if ((x * 5 + y * 3) % 7 === 0 && d < 0.8) c = shade(c, 38);
      return shade(c, Math.floor(hashPx(x, y) * 10) - 5);
    },
  );
  // The glint on the glass.
  dot(g, 5, 4, [255, 255, 255]);
  dot(g, 6, 3, [236, 246, 255]);
  dot(g, 5, 5, [214, 236, 255]);
  return outline(g);
}

/** A crossbow; without the string and the bolt it is the frame the first-person hand adds its own to. */
function crossbowGrid(withString = true): Cell[] {
  const g = blank();
  const wood: RGB = [132, 92, 50];
  const dark: RGB = [88, 58, 32];
  const iron: RGB = [176, 180, 190];
  // The prod: a bow laid across the stock, its limbs bent forward (toward the upper right), with iron on the tips.
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const bend = Math.sin(t * Math.PI) * 2.2;
    const x = Math.round(6.5 + t * 8 + bend * 0.707);
    const y = Math.round(3.5 + t * 8 - bend * 0.707);
    const tip = t < 0.12 || t > 0.88;
    dot(g, x, y, tip ? iron : shade(wood, 8));
    dot(g, x - 1, y, tip ? shade(iron, -30) : dark);
    if (!tip && t > 0.3 && t < 0.7) dot(g, x, y - 1, shade(wood, 22));
  }
  // The stock runs from the butt (lower left) up to the middle of the prod, with a stirrup of iron on the front and a lock behind the prod.
  for (let k = 0; k <= 8; k++) {
    const x = 3 + k;
    const y = 15 - k;
    dot(g, x, y, shade(wood, k % 2 ? 4 : -2));
    dot(g, x + 1, y, shade(wood, -18));
    dot(g, x - 1, y, shade(wood, 14));
  }
  dot(g, 2, 15, dark);
  dot(g, 3, 15, dark);
  dot(g, 2, 14, shade(wood, -26));
  line(g, 11, 6, 12, 5, iron, 1); // the stirrup
  dot(g, 12, 4, iron);
  dot(g, 8, 9, shade(iron, -30)); // the lock
  dot(g, 7, 10, [214, 168, 70]);
  // The string and the bolt in the groove.
  if (withString) {
    line(g, 6, 3, 14, 11, [226, 226, 226], 1);
    line(g, 4, 12, 9, 7, [226, 226, 226], 1);
    dot(g, 10, 6, [200, 70, 60]);
  }
  return outline(g);
}

// ---- armor ---------------------------------------------------------------------------------------

const ARMOR_COLOR: Record<ArmorMaterial, RGB> = {
  leather: [158, 98, 58],
  gold: [250, 212, 54],
  iron: [206, 210, 218],
  diamond: [74, 226, 212],
};

/** The silhouette of each piece, on the 16x16 grid. */
const ARMOR_SHAPE: Record<ArmorSlot, (x: number, y: number) => boolean> = {
  // A dome with cheek guards and an open face.
  helmet: (x, y) => {
    if (y < 3 || y > 12 || x < 2 || x > 13) return false;
    if (y === 3) return x >= 5 && x <= 10;
    if (y === 4) return x >= 3 && x <= 12;
    if (x >= 5 && x <= 10 && y >= 9) return false;
    return true;
  },
  // Shoulders, short sleeves and a body with a neck hole.
  chestplate: (x, y) => {
    if (y < 2 || y > 14) return false;
    if (x >= 6 && x <= 9 && y <= 3) return false;
    if (x >= 1 && x <= 3 && y <= 8) return x >= 1 + (y > 6 ? 1 : 0);
    if (x >= 12 && x <= 14 && y <= 8) return x <= 14 - (y > 6 ? 1 : 0);
    if (x >= 4 && x <= 11) return y <= 14 - (y > 12 && (x === 4 || x === 11) ? 1 : 0);
    return false;
  },
  // A waist band over two legs.
  leggings: (x, y) => {
    if (y < 2 || y > 14) return false;
    if (y <= 5) return x >= 3 && x <= 12;
    return (x >= 3 && x <= 6) || (x >= 9 && x <= 12);
  },
  // Two boots: a shaft and a longer foot.
  boots: (x, y) => {
    if (y < 4 || y > 13) return false;
    const shaft = y <= 9;
    const left = shaft ? x >= 2 && x <= 6 : x >= 1 && x <= 7;
    const right = shaft ? x >= 9 && x <= 13 : x >= 8 && x <= 14;
    return left || right;
  },
};

function armorGrid(slot: ArmorSlot, material: ArmorMaterial): Cell[] {
  const g = blank();
  const base = ARMOR_COLOR[material];
  const inside = ARMOR_SHAPE[slot];
  fillShape(g, inside, (x, y) => {
    let c = shade(base, Math.floor(hashPx(x, y) * 14) - 7);
    // Stitching and rivets differ by material.
    if (material === 'leather' && ((x + y) % 4 === 0 || (x === 7 || x === 8) && y % 2 === 0)) c = shade(base, -30);
    if (material === 'iron' && (x * 3 + y * 5) % 11 === 0) c = shade(base, -42);
    if (material === 'gold' && hashPx(x * 3, y * 7) > 0.88) c = shade(base, 26);
    if (material === 'diamond' && hashPx(x * 5, y * 3) > 0.9) c = [226, 255, 252];
    return c;
  });
  return outline(bevel(g));
}

function leatherGrid(): Cell[] {
  const g = blank();
  const base: RGB = [168, 108, 64];
  fillShape(
    g,
    (x, y) => {
      const dx = (x - 7.5) / 6;
      const dy = (y - 8) / 5.2;
      return dx * dx + dy * dy <= 1 + Math.sin(x * 1.7 + y * 1.3) * 0.18;
    },
    (x, y) => shade(base, Math.floor(hashPx(x, y) * 26) - 14),
  );
  // A fold across the middle.
  for (let x = 4; x <= 11; x++) g[(8 + (x % 2)) * N + x] = shade(base, -34);
  return outline(bevel(g));
}

/** An iron bucket, empty or holding a liquid. */
function bucketGrid(content: RGB | null): Cell[] {
  const g = blank();
  const iron: RGB = [196, 200, 208];
  fillShape(
    g,
    (x, y) => y >= 4 && y <= 13 && x >= 3 + Math.floor((y - 4) / 3) && x <= 12 - Math.floor((y - 4) / 3),
    (x, y) => {
      if (y === 4) return content ? content : [52, 54, 62];
      if (y === 5 && content && x > 4 && x < 11) return shade(content, -24);
      if (x <= 4) return shade(iron, 26);
      if (x >= 10 || y >= 12) return shade(iron, -44);
      return shade(iron, Math.floor(hashPx(x, y) * 12) - 6);
    },
  );
  // A bail over the rim.
  for (const [x, y] of [[4, 3], [3, 2], [4, 1], [5, 0], [10, 0], [11, 1], [12, 2], [11, 3]] as [number, number][]) dot(g, x, y, shade(iron, -30));
  for (let x = 6; x <= 9; x++) dot(g, x, 0, shade(iron, -30));
  return outline(g);
}

function featherGrid(): Cell[] {
  const g = blank();
  const vane: RGB = [236, 238, 242];
  for (let i = 0; i <= 10; i++) {
    const x = 3 + i;
    const y = 13 - i;
    const w = i < 2 ? 0 : i > 8 ? 1 : 2;
    for (let k = 1; k <= w; k++) {
      dot(g, x - k, y, shade(vane, -((i + k) % 3) * 12));
      dot(g, x, y - k, shade(vane, -((i + k) % 2) * 16));
    }
    dot(g, x, y, [170, 172, 180]);
  }
  dot(g, 2, 14, [170, 172, 180]);
  return outline(g);
}

/** A chop or a drumstick: a meaty blob with a bone stub. */
function meatCutGrid(raw: boolean, kind: 'chop' | 'leg' | 'small'): Cell[] {
  const g = blank();
  const base: RGB = raw ? (kind === 'leg' ? [236, 196, 170] : kind === 'small' ? [220, 140, 130] : [200, 80, 90]) : kind === 'leg' ? [196, 124, 56] : kind === 'small' ? [176, 112, 70] : [156, 92, 58];
  const fat: RGB = raw ? [250, 226, 214] : [212, 156, 96];
  const cx = kind === 'leg' ? 9.5 : 7.5;
  const cy = kind === 'leg' ? 6.5 : 8.5;
  const rx = kind === 'small' ? 4.2 : kind === 'leg' ? 4.6 : 5.6;
  const ry = kind === 'small' ? 3.4 : kind === 'leg' ? 4.2 : 4.4;
  fillShape(
    g,
    (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1,
    (x, y) => {
      if ((x * 2 + y * 3) % 7 === 0) return fat;
      if (y > cy + ry * 0.5) return shade(base, -26);
      if (y < cy - ry * 0.5 && x < cx) return shade(base, 22);
      return shade(base, Math.floor(hashPx(x, y) * 14) - 7);
    },
  );
  const bone: RGB = [238, 232, 216];
  if (kind === 'leg') {
    line(g, 7, 9, 3, 13, bone, 1);
    dot(g, 2, 12, bone);
    dot(g, 3, 14, bone);
    dot(g, 2, 13, shade(bone, -30));
  } else if (kind === 'chop') {
    line(g, 4, 11, 2, 13, bone, 1);
    dot(g, 2, 12, shade(bone, -30));
  } else {
    dot(g, 4, 11, bone);
    dot(g, 3, 12, bone);
  }
  return outline(g);
}

function inkSacGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => ((x - 7.5) / 5) ** 2 + ((y - 9) / 4.8) ** 2 <= 1 || (y >= 3 && y <= 5 && x >= 6 && x <= 9),
    (x, y) => {
      const v = hashPx(x, y);
      if ((x === 5 || x === 6) && (y === 7 || y === 8)) return [92, 104, 150];
      return [26 + v * 14, 30 + v * 14, 52 + v * 20];
    },
  );
  return outline(g);
}

function slimeballGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => ((x - 7.5) / 4.6) ** 2 + ((y - 8.5) / 4.6) ** 2 <= 1,
    (x, y) => {
      if (x >= 5 && x <= 6 && y >= 6 && y <= 7) return [214, 250, 200];
      if (y >= 10 || x >= 10) return [58, 140, 52];
      return [112 + hashPx(x, y) * 14, 200 + hashPx(y, x) * 14, 96];
    },
  );
  return outline(g);
}

function enderPearlGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => ((x - 7.5) / 5.2) ** 2 + ((y - 8) / 5.2) ** 2 <= 1,
    (x, y) => {
      const d = Math.hypot(x - 7.5, y - 8);
      const swirl = Math.sin(x * 0.9 + y * 0.6) + Math.sin(y * 1.1 - x * 0.4);
      if (x >= 5 && x <= 6 && y >= 5 && y <= 6) return [190, 250, 230];
      if (swirl > 1.1) return [40, 160, 130];
      return [16 + d * 3, 70 + d * 6 - hashPx(x, y) * 14, 66 + d * 5];
    },
  );
  return outline(g);
}

function spiderEyeGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => ((x - 7.5) / 5.2) ** 2 + ((y - 8.5) / 3.8) ** 2 <= 1,
    (x, y) => {
      if (x >= 7 && x <= 9 && y >= 8 && y <= 9) return [28, 12, 20];
      if (y <= 6) return [190, 50, 66];
      return [132 + hashPx(x, y) * 20, 26, 42];
    },
  );
  for (const [x, y] of [[2, 11], [3, 12], [12, 5], [13, 4]] as [number, number][]) dot(g, x, y, [120, 40, 52]);
  return outline(g);
}

/** A small heap of coloured powder with a lighter top. */
function dyeGrid(c: RGB): Cell[] {
  const g = blank();
  const shade = (k: number): RGB => [Math.max(0, Math.min(255, c[0] + k)), Math.max(0, Math.min(255, c[1] + k)), Math.max(0, Math.min(255, c[2] + k))];
  const rows: [number, number, number][] = [
    [4, 6, 9],
    [5, 5, 10],
    [6, 4, 11],
    [7, 3, 12],
    [8, 3, 12],
    [9, 3, 12],
    [10, 4, 11],
    [11, 5, 10],
  ];
  for (const [y, x0, x1] of rows) {
    for (let x = x0; x <= x1; x++) {
      const light = y <= 6 || (y <= 8 && x <= x0 + 2);
      const dark = y >= 10 || x >= x1 - 1;
      dot(g, x, y, light ? shade(28) : dark ? shade(-26) : c);
    }
  }
  dot(g, 7, 6, shade(60));
  dot(g, 6, 7, shade(46));
  return outline(g);
}

/**
 * A horn that calls a mount: a curved war horn with a bell mouth, bound in two bands of trim. It comes in the colours of the
 * Fenrir it calls (its fur, the bone of its horns and the glow of its eyes at the mouth).
 */
function hornGrid(armor: RGB, trim: RGB, glow: RGB): Cell[] {
  const g = blank();
  const at = (t: number): [number, number] => [(1 - t) * (1 - t) * 13.4 + 2 * (1 - t) * t * 13.4 + t * t * 2.4, (1 - t) * (1 - t) * 1.8 + 2 * (1 - t) * t * 12.2 + t * t * 12.8];
  const STEPS = 60;
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    const [cx, cy] = at(t);
    const r = 0.6 + t * 2.7;
    const band = (t > 0.5 && t < 0.58) || t > 0.93;
    for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++) {
      for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy > r * r) continue;
        // Lit from the top left: the far side of the tube is darker.
        const side = (dx + dy) / Math.max(1, r);
        dot(g, x, y, band ? shade(trim, Math.round(side * -22)) : shade(armor, Math.round(side * -30) + (hashPx(x, y) < 0.15 ? -10 : 0)));
      }
    }
  }
  // The mouth: dark inside, with the glow of the eyes deep in it.
  const [mx, my] = at(1);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = x - (mx - 0.5);
      const dy = y - (my - 0.4);
      if (dx * dx + dy * dy <= 3.4) dot(g, x, y, shade(armor, -90));
      if (dx * dx + dy * dy <= 1.2) dot(g, x, y, glow);
    }
  }
  return outline(bevel(g));
}

// ---- the clothes of the classes ------------------------------------------------------------------

/** A class's clothes are painted by hand, pixel by pixel (see outfitIcons.ts). */
function outfitGrid(cls: OutfitClass, slotIndex: number): Cell[] {
  const rows = OUTFIT_ICONS[`${cls}_${ARMOR_SLOTS[slotIndex]}`];
  const colors = ICON_COLORS[cls];
  const g = blank();
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const ch = rows?.[y]?.[x];
      if (ch && ch !== '.') g[y * N + x] = colors[ch] ?? null;
    }
  }
  return outline(g);
}

// ---- the glowing sets of the token shop ------------------------------------------------------------

const cssRgb = (hex: string): RGB => {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/**
 * The picture of a glowing set: a bust in its own colours (the cloth, the second cloth, the trim) with its light at the heart of it, and the
 * silhouette of its class (plate with spiked shoulders, a robe under a pointed hat, a hooded cloak with feathers). Sets of a higher tier glow more:
 * they have a ring of sparks about them.
 */
function outfitSetGrid(def: OutfitDef): Cell[] {
  const g = blank();
  const cloth = cssRgb(def.shirt);
  const lining = cssRgb(def.pants);
  const trim = cssRgb(def.trim);
  const glow = cssRgb(def.glow);
  /** A block of colour, lit from the top left and shaded at the bottom right. */
  const fill = (x0: number, y0: number, x1: number, y1: number, c: RGB): void => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) dot(g, x, y, shade(c, x === x0 || y === y0 ? 18 : x === x1 || y === y1 ? -26 : hashPx(x, y) < 0.2 ? -8 : 0));
  };
  const put = (list: [number, number][], c: RGB): void => list.forEach(([x, y]) => dot(g, x, y, c));
  const gem = (x: number, y: number): void => {
    put([[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]], glow);
    dot(g, x, y, shade(glow, 70));
  };

  if (def.cls === 'warrior') {
    // Spiked pauldrons, a breastplate with a gem, a belt and faulds.
    fill(1, 4, 4, 6, trim);
    fill(11, 4, 14, 6, trim);
    put([[1, 3], [2, 2], [14, 3], [13, 2]], shade(trim, 30));
    fill(4, 3, 11, 10, cloth);
    fill(6, 2, 9, 3, trim);
    fill(4, 10, 11, 11, trim);
    fill(4, 12, 7, 14, lining);
    fill(8, 12, 11, 14, lining);
    gem(7, 6);
    put([[5, 5], [10, 5]], shade(cloth, 26));
  } else if (def.cls === 'mage') {
    // A pointed hat with a band and a star, over a robe that widens to the hem.
    fill(7, 0, 8, 1, cloth);
    fill(6, 2, 9, 3, cloth);
    fill(5, 4, 10, 5, cloth);
    fill(3, 5, 12, 5, trim);
    dot(g, 7, 3, shade(glow, 60));
    fill(5, 6, 10, 8, cloth);
    fill(4, 9, 11, 11, cloth);
    fill(3, 12, 12, 14, lining);
    fill(3, 14, 12, 14, trim);
    fill(4, 9, 11, 9, trim);
    gem(7, 7);
    put([[6, 6], [9, 6]], trim);
  } else {
    // A hood, a cloak with a strap and a quiver, and feathers of light at the shoulders.
    fill(6, 1, 9, 2, cloth);
    fill(5, 3, 10, 5, cloth);
    put([[7, 4], [8, 4]], shade(cloth, -70));
    fill(4, 6, 11, 9, cloth);
    fill(3, 10, 12, 13, lining);
    fill(3, 13, 12, 14, cloth);
    for (let i = 0; i < 6; i++) dot(g, 5 + i, 6 + i, trim);
    gem(7, 8);
    put([[2, 7], [1, 6], [0, 5], [2, 8], [1, 8]], glow);
    put([[13, 7], [14, 6], [15, 5], [13, 8], [14, 8]], glow);
  }
  // The higher the tier, the more it sparkles about the figure.
  if (def.tier !== 'common') put([[0, 1], [15, 1], [1, 14]], shade(glow, 50));
  if (def.tier === 'epic') put([[14, 14], [0, 9], [15, 9], [8, 0]], shade(glow, 80));
  return outline(g);
}
// ---- lanterns and chains --------------------------------------------------------------------------------

interface LanternPalette {
  iron: RGB;
  hi: RGB;
  dark: RGB;
  glow: RGB;
  outer: RGB;
  mid: RGB;
  core: RGB;
}

const LANTERN_PAL: LanternPalette = {
  iron: [92, 94, 100],
  hi: [140, 142, 150],
  dark: [58, 60, 66],
  glow: [128, 64, 18],
  outer: [236, 128, 30],
  mid: [255, 190, 62],
  core: [255, 244, 176],
};
// A darker frame and a blue flame.
const SOUL_PAL: LanternPalette = {
  iron: [52, 56, 70],
  hi: [88, 96, 118],
  dark: [32, 34, 46],
  glow: [18, 54, 108],
  outer: [34, 122, 230],
  mid: [88, 206, 255],
  core: [210, 255, 255],
};
const palOf = (soul: boolean): LanternPalette => (soul ? SOUL_PAL : LANTERN_PAL);

/**
 * The lantern seen from the side, laid out the way the mesh cuts it (see shapes.ts lanternBoxes): the cage is
 * columns 5-10, 7 rows tall; the lid, the ring and (hanging) the hook above it. Row numbers count up from the floor.
 */
function lanternSideGrid(soul: boolean, hanging: boolean): Cell[] {
  const p = palOf(soul);
  const g = blank();
  const at = (col: number, yb: number, c: RGB): void => dot(g, col, N - 1 - yb, c);
  const up = hanging ? 2 : 0;
  for (let c = 5; c <= 10; c++) {
    at(c, up, p.dark);
    at(c, up + 6, p.hi);
  }
  for (let r = 1; r <= 5; r++) {
    at(5, up + r, p.hi);
    at(10, up + r, p.dark);
    for (let c = 6; c <= 9; c++) at(c, up + r, p.glow);
  }
  for (const c of [6, 9]) for (const r of [2, 3]) at(c, up + r, p.outer);
  for (const c of [7, 8]) {
    at(c, up + 1, p.mid);
    at(c, up + 2, p.core);
    at(c, up + 3, p.core);
    at(c, up + 4, p.mid);
    at(c, up + 5, p.outer);
  }
  for (let c = 6; c <= 9; c++) {
    at(c, up + 7, p.dark);
    at(c, up + 8, p.hi);
    at(c, up + 10, c === 6 ? p.hi : p.iron);
  }
  at(6, up + 9, p.iron);
  at(9, up + 9, p.dark);
  if (hanging) {
    for (const c of [7, 8]) for (let r = 13; r <= 15; r++) at(c, r, r % 2 ? p.iron : p.hi);
  }
  return g;
}

/** The lid and the base: plain metal with a darker rim round the cage. */
function lanternTopGrid(soul: boolean): Cell[] {
  const p = palOf(soul);
  const g = blank();
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const rim = x === 5 || x === 10 || y === 5 || y === 10;
      g[y * N + x] = rim ? p.dark : x >= 6 && x <= 9 && y >= 6 && y <= 9 ? p.hi : p.iron;
    }
  }
  return g;
}

/** The inventory picture: a cage with a flame, a lid and a ring. */
function lanternItemGrid(soul: boolean): Cell[] {
  const p = palOf(soul);
  const g = blank();
  const rect = (x0: number, y0: number, x1: number, y1: number, c: RGB): void => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) dot(g, x, y, c);
  };
  rect(6, 1, 9, 1, p.hi);
  dot(g, 5, 2, p.iron);
  dot(g, 10, 2, p.dark);
  rect(4, 3, 11, 3, p.hi);
  rect(4, 4, 11, 4, p.iron);
  rect(3, 5, 12, 5, p.hi);
  rect(3, 6, 12, 12, p.glow);
  rect(3, 6, 3, 12, p.hi);
  rect(12, 6, 12, 12, p.dark);
  rect(6, 8, 9, 11, p.outer);
  rect(7, 7, 8, 12, p.mid);
  rect(7, 9, 8, 11, p.core);
  rect(3, 13, 12, 13, p.dark);
  rect(4, 14, 11, 14, p.iron);
  return outline(g);
}

/** Links alternate between facing us (a ring) and edge-on (a bar). */
function chainGrid(): Cell[] {
  const g = blank();
  const iron: RGB = [86, 88, 96];
  const hi: RGB = [132, 134, 144];
  const dark: RGB = [52, 54, 62];
  // Cols 6-9 of every row: the mesh is two crossed plates, each showing this window.
  for (let yb = 0; yb < N; yb++) {
    const y = N - 1 - yb;
    switch (yb % 4) {
      case 0:
        dot(g, 7, y, hi);
        dot(g, 8, y, iron);
        break;
      case 1:
      case 2:
        dot(g, 6, y, yb % 4 === 1 ? hi : iron);
        dot(g, 9, y, dark);
        break;
      default:
        dot(g, 7, y, iron);
        dot(g, 8, y, dark);
    }
  }
  return g;
}

function chainItemGrid(): Cell[] {
  const g = blank();
  const iron: RGB = [86, 88, 96];
  const hi: RGB = [140, 142, 152];
  const dark: RGB = [52, 54, 62];
  const ring = (y0: number): void => {
    for (let x = 6; x <= 9; x++) {
      dot(g, x, y0, hi);
      dot(g, x, y0 + 5, dark);
    }
    for (let y = y0 + 1; y <= y0 + 4; y++) {
      dot(g, 6, y, hi);
      dot(g, 9, y, dark);
    }
  };
  const bar = (y0: number, y1: number): void => {
    for (let y = y0; y <= y1; y++) {
      dot(g, 7, y, hi);
      dot(g, 8, y, iron);
    }
  };
  ring(0);
  bar(4, 9);
  ring(8);
  bar(12, 15);
  return outline(g);
}

/** A short candle with a flame, drawn in the middle of the tile so a cross of them reads as one wick. */
function candleGrid(wax: RGB): Cell[] {
  const g = blank();
  for (let y = 7; y <= 14; y++) {
    for (let x = 6; x <= 9; x++) dot(g, x, y, shade(wax, y === 7 ? 18 : y > 12 ? -16 : x === 6 ? -8 : 0));
  }
  dot(g, 7, 6, [40, 32, 28]);
  dot(g, 8, 6, [40, 32, 28]);
  const flame: [number, number, RGB][] = [
    [7, 5, [255, 236, 140]],
    [8, 5, [255, 210, 70]],
    [7, 4, [255, 170, 40]],
    [8, 4, [255, 140, 30]],
    [7, 3, [255, 90, 30]],
    [8, 2, [255, 240, 200]],
  ];
  for (const [x, y, c] of flame) dot(g, x, y, c);
  return g;
}

/** A flag on a pole. The cloth is the dye colour, with a lighter stripe so two banners don't read as one block. */
function bannerGrid(cloth: RGB): Cell[] {
  const g = blank();
  const pole: RGB = [92, 64, 40];
  for (let y = 1; y <= 15; y++) {
    dot(g, 2, y, shade(pole, y % 4 === 0 ? -12 : 0));
    dot(g, 3, y, shade(pole, 8));
  }
  for (let y = 2; y <= 12; y++) {
    for (let x = 4; x <= 13; x++) {
      const stripe = y === 6 || y === 7;
      dot(g, x, y, shade(cloth, stripe ? 28 : x === 13 ? -18 : 0));
    }
  }
  return g;
}

/** The picture of an empty flower pot. The pot in the world is a clay model; this is only the icon. */
function flowerPotGrid(): Cell[] {
  const g = blank();
  const clay: RGB = [158, 98, 78];
  for (let y = 8; y <= 14; y++) {
    const inset = y > 12 ? 4 : y > 10 ? 5 : 4;
    for (let x = inset; x <= 15 - inset; x++) dot(g, x, y, shade(clay, y === 8 ? 16 : x === inset ? -12 : 0));
  }
  for (let x = 3; x <= 12; x++) dot(g, x, 7, shade(clay, 10));
  return outline(g);
}

// ---- the parts of the companions and the companions (see companions.ts) ----------------------------------------------------------

/** An Imp Horn: a short curved horn, dark red at the root and hot at the tip. */
function impHornGrid(): Cell[] {
  const g = blank();
  const path: [number, number][] = [[4, 13], [5, 13], [4, 12], [5, 12], [6, 12], [5, 11], [6, 11], [7, 11], [6, 10], [7, 10], [8, 10], [7, 9], [8, 9], [9, 8], [8, 8], [9, 7], [10, 7], [10, 6], [11, 6], [11, 5], [12, 5], [12, 4], [13, 3]];
  path.forEach(([x, y], i) => {
    const t = i / (path.length - 1);
    const c: RGB = [Math.round(112 + 143 * t), Math.round(22 + 130 * t * t), Math.round(18 + 40 * t)];
    dot(g, x, y, shade(c, x + y < 14 ? 14 : -10));
  });
  // A ridge of light along the back of the horn and the ember at its point.
  for (const [x, y] of [[5, 11], [6, 10], [7, 9], [8, 8], [9, 7]] as const) dot(g, x, y, [236, 120, 74]);
  dot(g, 13, 3, [255, 226, 130]);
  dot(g, 14, 2, [255, 170, 60]);
  return outline(g);
}

/** A Cinder Heart: a heart of black stone with a fire in it, cracked, the cracks bright. */
function cinderHeartGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => {
      const u = (x - 7.5) / 6.4;
      const v = -(y - 8.2) / 6.2;
      return Math.pow(u * u + v * v - 1, 3) - u * u * v * v * v <= 0;
    },
    (x, y) => {
      const r = Math.hypot(x - 7.5, y - 8);
      const heat = Math.max(0, 1 - r / 6);
      const d = Math.floor(hashPx(x, y) * 12) - 6;
      return shade([Math.round(70 + 170 * heat), Math.round(20 + 90 * heat * heat), 24], d + (x + y < 13 ? 10 : -8));
    },
  );
  for (const [x, y] of [[7, 5], [7, 6], [8, 7], [7, 8], [6, 9], [7, 10], [8, 11]] as const) dot(g, x, y, [255, 208, 96]);
  dot(g, 4, 5, [255, 160, 90]);
  dot(g, 10, 5, [255, 160, 90]);
  return outline(g);
}

/** A Seraph Feather: a long white quill with a vane that glows gold at the edge. */
function seraphFeatherGrid(): Cell[] {
  const g = blank();
  const x0 = 3;
  const y0 = 13.5;
  const x1 = 12.5;
  const y1 = 2.5;
  const len = Math.hypot(x1 - x0, y1 - y0);
  const ux = (x1 - x0) / len;
  const uy = (y1 - y0) / len;
  fillShape(
    g,
    (x, y) => {
      const t = ((x - x0) * ux + (y - y0) * uy) / len;
      const d = Math.abs(-(x - x0) * uy + (y - y0) * ux);
      return t >= 0 && t <= 1 && d <= 3.1 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05 + 0.04)), 0.8) + 0.4;
    },
    (x, y) => {
      const t = ((x - x0) * ux + (y - y0) * uy) / len;
      const d = Math.abs(-(x - x0) * uy + (y - y0) * ux);
      if (d < 0.6) return [255, 236, 170]; // the quill
      const base: RGB = d > 2 ? [255, 224, 140] : [252, 250, 242];
      return shade(base, Math.floor(hashPx(x, y) * 10) - 5 + (t > 0.7 ? 8 : 0));
    },
  );
  dot(g, 2, 14, [214, 176, 96]);
  dot(g, 13, 1, [255, 255, 220]);
  return outline(g);
}

/** A Halo Ring: a ring of gold seen a little from above, with a glint. */
function haloRingGrid(): Cell[] {
  const g = blank();
  fillShape(
    g,
    (x, y) => {
      const r = Math.hypot((x - 7.5) / 6.4, (y - 8.5) / 3.6);
      return r <= 1 && r >= 0.55;
    },
    (x, y) => {
      const r = Math.hypot((x - 7.5) / 6.4, (y - 8.5) / 3.6);
      const base: RGB = r > 0.8 ? [214, 158, 40] : [255, 226, 110];
      return shade(base, y < 8.5 ? 16 : -14 + Math.floor(hashPx(x, y) * 8));
    },
  );
  dot(g, 4, 7, [255, 255, 220]);
  dot(g, 5, 6, [255, 255, 220]);
  dot(g, 11, 4, [255, 255, 255]);
  dot(g, 11, 3, [255, 246, 190]);
  dot(g, 10, 4, [255, 246, 190]);
  dot(g, 12, 4, [255, 246, 190]);
  return outline(g);
}

// ---- rings and necklaces (see accessories.ts) ----------------------------------------------------------------------------

/** The colour of the band or the chain of a piece of jewelry, by material (the diamond ones are set in a pale silver). */
const JEWEL_BASE: Record<AccessoryMaterial, RGB> = {
  leather: [150, 100, 58],
  iron: [204, 208, 216],
  gold: [248, 208, 46],
  diamond: [226, 230, 240],
};
/** The stone set in a ring or hanging from a necklace (none for leather and iron rings). */
const JEWEL_STONE: Record<AccessoryMaterial, RGB | null> = {
  leather: null,
  iron: null,
  gold: [222, 52, 64],
  diamond: [120, 240, 250],
};

/** A ring seen from the front: a round band, with a setting and a stone at the top (the stone is bright, the band shaded top to bottom). */
function ringGrid(material: AccessoryMaterial): Cell[] {
  const g = blank();
  const base = JEWEL_BASE[material];
  const stone = JEWEL_STONE[material];
  fillShape(
    g,
    (x, y) => {
      const r = Math.hypot(x - 7.5, y - 9.5);
      return r <= 5.4 && r >= 3;
    },
    (x, y) => {
      const r = Math.hypot(x - 7.5, y - 9.5);
      const lit = y < 9.5 ? 22 : -22;
      return shade(base, lit + (r > 4.4 ? -10 : 8) + Math.floor(hashPx(x, y) * 8));
    },
  );
  if (material === 'leather') {
    // Stitches along the band.
    for (const [x, y] of [[3, 8], [4, 12], [7, 14], [11, 13], [12, 8]] as const) dot(g, x, y, shade(base, -62));
  }
  // The setting: a small block above the band that holds the stone.
  for (let x = 6; x <= 9; x++) for (let y = 3; y <= 5; y++) dot(g, x, y, shade(base, y === 3 ? 18 : -8));
  if (stone) {
    for (let x = 7; x <= 8; x++) for (let y = 2; y <= 4; y++) dot(g, x, y, shade(stone, y === 2 ? 40 : x === 7 ? 14 : -28));
    dot(g, 7, 2, [255, 255, 255]);
  } else {
    dot(g, 7, 3, shade(base, 40));
  }
  return outline(g);
}

/** A necklace: a chain (or a cord) hanging in a curve from the top corners, and a pendant at the bottom. */
function necklaceGrid(material: AccessoryMaterial): Cell[] {
  const g = blank();
  const stone = JEWEL_STONE[material];
  const chain: RGB = material === 'diamond' ? JEWEL_BASE.gold : JEWEL_BASE[material];
  const side: [number, number][] = [[1, 1], [2, 3], [3, 5], [4, 7], [6, 9], [7, 10]];
  side.forEach(([x, y], i) => {
    const c = material === 'leather' ? shade(chain, i % 2 === 0 ? 0 : -14) : shade(chain, i % 2 === 0 ? 24 : -24);
    dot(g, x, y, c);
    dot(g, 15 - x, y, c);
    // A second pixel makes the line two thick where it climbs steeply.
    if (i < side.length - 1) {
      dot(g, x + 1, y, shade(c, -10));
      dot(g, 14 - x, y, shade(c, -10));
    }
  });
  // The pendant.
  if (material === 'diamond' && stone) {
    fillShape(g, (x, y) => Math.abs(x - 7.5) + Math.abs(y - 12) <= 3.4, (x, y) => shade(stone, y < 12 ? 24 : -26 + (x < 7.5 ? 10 : 0)));
    dot(g, 6, 11, [255, 255, 255]);
    dot(g, 7, 10, [210, 252, 255]);
  } else {
    const base = JEWEL_BASE[material];
    fillShape(g, (x, y) => Math.hypot(x - 7.5, y - 12.3) <= 2.9, (x, y) => shade(base, (y < 12.3 ? 20 : -22) + Math.floor(hashPx(x, y) * 8)));
    if (stone) {
      dot(g, 7, 12, stone);
      dot(g, 8, 12, shade(stone, -30));
      dot(g, 7, 11, shade(stone, 50));
    } else {
      dot(g, 7, 11, shade(base, 44));
    }
  }
  return outline(g);
}

/** The Cinder Imp: a round red head with two horns, yellow eyes and a grin of fangs, over a flame. */
function cinderImpGrid(def: CompanionDef): Cell[] {
  const g = blank();
  const body = cssRgb(def.body);
  const glow = cssRgb(def.glow);
  const trim = cssRgb(def.trim);
  // Little wings behind the head.
  for (const [x, y] of [[1, 5], [2, 4], [2, 5], [3, 6], [1, 6], [14, 5], [13, 4], [13, 5], [12, 6], [14, 6]] as const) dot(g, x, y, shade(body, -40));
  // The head.
  fillShape(
    g,
    (x, y) => Math.hypot((x - 7.5) / 5.2, (y - 8.8) / 4.8) <= 1,
    (x, y) => shade(body, (x + y < 15 ? 22 : -20) + Math.floor(hashPx(x, y) * 10) - 5),
  );
  // Horns.
  for (const [x, y] of [[3, 4], [4, 3], [4, 4], [3, 2], [2, 1], [12, 4], [11, 3], [11, 4], [12, 2], [13, 1]] as const) dot(g, x, y, shade(trim, x < 8 ? 10 : -10));
  dot(g, 2, 1, glow);
  dot(g, 13, 1, glow);
  // Eyes, a nose and a grin.
  for (const [x, y] of [[5, 7], [6, 7], [9, 7], [10, 7]] as const) dot(g, x, y, [255, 232, 120]);
  dot(g, 6, 7, [40, 10, 6]);
  dot(g, 9, 7, [40, 10, 6]);
  for (const x of [5, 6, 7, 8, 9, 10]) dot(g, x, 11, [38, 8, 8]);
  dot(g, 5, 10, [38, 8, 8]);
  dot(g, 10, 10, [38, 8, 8]);
  dot(g, 6, 12, [255, 248, 230]);
  dot(g, 9, 12, [255, 248, 230]);
  // The flame it floats on.
  for (const [x, y] of [[7, 14], [8, 14], [7, 15], [8, 13]] as const) dot(g, x, y, glow);
  dot(g, 7, 15, [255, 214, 100]);
  return outline(g);
}

/** The Dawn Seraph: a pale round head under a ring of light, two feathered wings and a calm face. */
function dawnSeraphGrid(def: CompanionDef): Cell[] {
  const g = blank();
  const body = cssRgb(def.body);
  const trim = cssRgb(def.trim);
  const glow = cssRgb(def.glow);
  // Wings, with the feathers showing along their lower edge.
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 5 - i; j++) {
        const x = sx < 0 ? 3 - i - 0 : 12 + i;
        dot(g, x, 5 + j + i, shade(body, j === 4 - i ? -34 : -6 + i * 4));
      }
    }
  }
  // The head.
  fillShape(
    g,
    (x, y) => Math.hypot((x - 7.5) / 4.6, (y - 9) / 4.6) <= 1,
    (x, y) => shade(body, (x + y < 16 ? 12 : -14) + Math.floor(hashPx(x, y) * 8) - 4),
  );
  // The halo.
  for (const x of [5, 6, 7, 8, 9, 10]) dot(g, x, 2, trim);
  dot(g, 4, 3, trim);
  dot(g, 11, 3, trim);
  for (const x of [5, 6, 7, 8, 9, 10]) dot(g, x, 3, shade(trim, -50));
  dot(g, 7, 1, glow);
  dot(g, 8, 1, glow);
  // Eyes (shut, content) and a small smile.
  for (const [x, y] of [[5, 9], [6, 9], [9, 9], [10, 9]] as const) dot(g, x, y, [96, 74, 40]);
  dot(g, 6, 12, [214, 150, 120]);
  dot(g, 7, 12, [214, 150, 120]);
  dot(g, 8, 12, [214, 150, 120]);
  dot(g, 4, 11, [250, 190, 170]);
  dot(g, 11, 11, [250, 190, 170]);
  return outline(g);
}


// ---- the frame and the feather of the wings, and the wings (see wings.ts) ----------------------------------------------------------

/** A tapering quill from (x0, y0) to (x1, y1), at most `w` wide at its fullest: `color` gives each pixel, `d` is how far it is from the shaft (0 on it). */
function quill(g: Cell[], x0: number, y0: number, x1: number, y1: number, w: number, color: (t: number, d: number, x: number, y: number) => RGB): void {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const ux = (x1 - x0) / len;
  const uy = (y1 - y0) / len;
  fillShape(
    g,
    (x, y) => {
      const t = ((x - x0) * ux + (y - y0) * uy) / len;
      const d = Math.abs(-(x - x0) * uy + (y - y0) * ux);
      return t >= 0 && t <= 1 && d <= w * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)), 0.7) + 0.35;
    },
    (x, y) => {
      const t = ((x - x0) * ux + (y - y0) * uy) / len;
      const d = Math.abs(-(x - x0) * uy + (y - y0) * ux);
      return color(t, d, x, y);
    },
  );
}

/** A Wing Frame: two bars of iron on a spine of bone, the arch the wings are stretched on. */
function wingFrameGrid(): Cell[] {
  const g = blank();
  const iron: RGB = [196, 202, 214];
  const bone: RGB = [236, 228, 204];
  // The spine, and a bar from its top out to each side, bending down at the end.
  for (let y = 4; y <= 13; y++) for (const x of [7, 8]) dot(g, x, y, shade(bone, x === 7 ? 10 : -14));
  for (const sx of [-1, 1]) {
    const pts: [number, number][] = [[6, 5], [5, 4], [4, 3], [3, 3], [2, 3], [1, 4], [1, 5], [1, 6], [1, 7]];
    pts.forEach(([x, y], i) => dot(g, sx < 0 ? x : 15 - x, y, shade(iron, i % 2 ? -12 : 8)));
    for (const [x, y] of [[6, 8], [5, 8], [4, 9], [3, 10], [2, 10]] as const) dot(g, sx < 0 ? x : 15 - x, y, shade(iron, -22));
  }
  dot(g, 7, 3, [255, 255, 255]);
  dot(g, 8, 3, bone);
  return outline(g);
}

/** A Storm Feather: a long quill the blue of a sky before rain, with the white of a lightning at its heart. */
function stormFeatherGrid(): Cell[] {
  const g = blank();
  quill(g, 3, 13.5, 12.5, 2.5, 3.2, (t, d, x, y) => {
    if (d < 0.6) return [236, 246, 255];
    const base: RGB = d > 2 ? [70, 120, 230] : [150, 208, 250];
    return shade(base, Math.floor(hashPx(x, y) * 10) - 5 + (t > 0.7 ? 10 : 0));
  });
  for (const [x, y] of [[8, 8], [7, 9], [8, 10], [7, 11]] as const) dot(g, x, y, [255, 240, 140]);
  dot(g, 2, 14, [150, 150, 170]);
  dot(g, 13, 1, [255, 255, 255]);
  return outline(g);
}

/** A pair of wings, spread, in the colours of the wings: a bat's skin on bone, long feathers, or blades of glass. Wings of the second kind have more of everything and a light on them. */
function wingsGrid(def: WingDef): Cell[] {
  const g = blank();
  const body = cssRgb(def.body);
  const trim = cssRgb(def.trim);
  const glow = cssRgb(def.glow);
  const t2 = def.tier === 2;
  const both = (x: number, y: number, c: RGB): void => {
    dot(g, x, y, c);
    dot(g, 15 - x, y, shade(c, -10));
  };
  if (def.shape === 'bat') {
    // Membrane hung from an arm of bone that rises to the wrist, scalloped along the lower edge between the fingers.
    const fingers = t2 ? [1, 3, 5] : [2, 4];
    for (let x = 0; x <= 6; x++) {
      const top = Math.round(2 + x * 0.65);
      const bottom = [9, 12, 9, 13, 10, 13, 12][x] + (t2 ? 1 : 0);
      for (let y = top; y <= Math.min(14, bottom); y++) both(x, y, shade(body, (y - top) * -2 + (x < 3 ? 8 : -4) + Math.floor(hashPx(x, y) * 8) - 4));
    }
    for (let x = 0; x <= 6; x++) both(x, Math.round(2 + x * 0.65), shade(trim, 40));
    for (const fx of fingers) for (let y = Math.round(2 + fx * 0.65); y <= [9, 12, 9, 13, 10, 13, 12][fx] + (t2 ? 1 : 0); y++) both(fx, y, shade(trim, 24));
    both(0, 1, shade(trim, 60));
    if (t2) {
      both(0, 0, glow);
      both(2, 14, glow);
    }
    for (const x of [6, 7]) for (let y = 7; y <= 13; y++) dot(g, x === 6 ? 6 : 9, y, shade(trim, 30));
  } else if (def.shape === 'feather') {
    // Quills fanned out from the shoulder: the longest at the top, shorter below, edged in the colour of the trim.
    const set: [number, number][] = t2 ? [[0.3, 1.2], [0.4, 4.2], [0.6, 7.2], [1.2, 10], [2.6, 12.2], [4.4, 13.2]] : [[0.5, 2.5], [0.6, 6], [1.2, 9.5], [3, 12.2]];
    for (const [tx, ty] of set) {
      for (const sx of [0, 1]) {
        const x0 = sx ? 9.2 : 6.3;
        const x1 = sx ? 15 - tx : tx;
        quill(g, x0, 11.2, x1, ty, 1.7, (tt, d, x, y) => {
          if (d < 0.5) return shade(trim, 30);
          return shade(d > 1.3 ? trim : body, Math.floor(hashPx(x, y) * 10) - 5 + (tt > 0.75 ? (t2 ? 14 : 6) : 0));
        });
      }
    }
    if (t2) for (const [x, y] of [[1, 1], [14, 1], [4, 14], [11, 14]] as const) dot(g, x, y, glow);
  } else {
    // Blades of glass fanned from the shoulder, veined down the middle.
    const set: [number, number][] = t2 ? [[0.5, 1.5], [0, 6], [0.8, 11], [3.5, 13.5]] : [[0.8, 2], [0.2, 8.5], [2.6, 13.2]];
    for (const [tx, ty] of set) {
      for (const sx of [0, 1]) {
        const x0 = sx ? 9 : 6.5;
        const x1 = sx ? 15 - tx : tx;
        quill(g, x0, 10.8, x1, ty, 2.1, (tt, d, x, y) => {
          if (d < 0.55) return shade(glow, tt > 0.6 ? 0 : -30);
          return shade(d > 1.5 ? trim : body, Math.floor(hashPx(x, y) * 10) - 5 + (tt > 0.7 ? 10 : 0));
        });
      }
    }
  }
  // The shoulders, where the two meet.
  for (const y of [10, 11, 12]) for (const x of [7, 8]) dot(g, x, y, shade(trim, x === 7 ? 30 : 10));
  return outline(g);
}

const BUILDERS: Record<string, () => Cell[]> = {
  lantern: () => lanternSideGrid(false, false),
  lantern_hang: () => lanternSideGrid(false, true),
  soul_lantern: () => lanternSideGrid(true, false),
  soul_lantern_hang: () => lanternSideGrid(true, true),
  lantern_top: () => lanternTopGrid(false),
  soul_lantern_top: () => lanternTopGrid(true),
  lantern_item: () => lanternItemGrid(false),
  soul_lantern_item: () => lanternItemGrid(true),
  chain: chainGrid,
  chain_item: chainItemGrid,
  birch_sapling: () => saplingGrid([112, 168, 76], [212, 210, 200]),
  spruce_sapling: () => saplingGrid([40, 92, 56], [70, 50, 34]),
  bucket: () => bucketGrid(null),
  water_bucket: () => bucketGrid([46, 100, 220]),
  lava_bucket: () => bucketGrid([248, 120, 24]),
  feather: featherGrid,
  mutton: () => meatCutGrid(true, 'chop'),
  cooked_mutton: () => meatCutGrid(false, 'chop'),
  chicken: () => meatCutGrid(true, 'leg'),
  cooked_chicken: () => meatCutGrid(false, 'leg'),
  rabbit: () => meatCutGrid(true, 'small'),
  cooked_rabbit: () => meatCutGrid(false, 'small'),
  ink_sac: inkSacGrid,
  slimeball: slimeballGrid,
  ender_pearl: enderPearlGrid,
  spider_eye: spiderEyeGrid,
  leather: leatherGrid,
  sapling: saplingGrid,
  acacia_sapling: () => saplingGrid([100, 154, 52], [132, 122, 110]),
  jungle_sapling: () => saplingGrid([44, 140, 36], [88, 68, 36]),
  dark_oak_sapling: () => saplingGrid([36, 96, 40], [60, 42, 26]),
  cherry_sapling: () => saplingGrid([246, 176, 204], [94, 58, 66]),
  pale_oak_sapling: () => saplingGrid([186, 198, 180], [168, 156, 132]),
  mangrove_propagule: () => saplingGrid([62, 122, 72], [96, 62, 44]),
  fern: fernGrid,
  tulip_red: () => tulipGrid([214, 36, 40]),
  tulip_orange: () => tulipGrid([240, 124, 28]),
  tulip_white: () => tulipGrid([240, 240, 236]),
  tulip_pink: () => tulipGrid([246, 148, 190]),
  oxeye_daisy: () => ringFlowerGrid([248, 248, 244], [250, 204, 40], 2.6),
  cornflower: () => ringFlowerGrid([84, 110, 226], [214, 226, 250], 2.2),
  blue_orchid: () => ringFlowerGrid([46, 176, 228], [224, 248, 255], 2.4),
  allium: alliumGrid,
  azure_bluet: bluetGrid,
  brown_mushroom: () => mushroomGrid([142, 102, 72], null),
  red_mushroom: () => mushroomGrid([208, 44, 44], [244, 236, 224]),
  sugar_cane: sugarCaneGrid,
  lily_pad: lilyPadGrid,
  coral_fan_yellow: () => coralFanGrid([232, 196, 64], [255, 236, 140]),
  coral_fan_red: () => coralFanGrid([214, 64, 72], [255, 150, 130]),
  bubble_bloom: bubbleBloomGrid,
  diver_helm: divingHelmGrid,
  oxygen: oxygenGrid,
  empty_bottle: () => waterBottleGrid(0, null),
  salt_water_bottle: () => waterBottleGrid(0.8, [92, 150, 130]),
  fresh_water_bottle: () => waterBottleGrid(0.8, [64, 150, 240]),
  coconut: coconutGrid,
  pink_petals: petalsGrid,
  cave_vines: () => caveVinesGrid(false),
  cave_vines_berries: () => caveVinesGrid(true),
  flowering_azalea: () => azaleaGrid(true),
  azalea: () => azaleaGrid(false),
  spore_blossom: sporeBlossomGrid,
  stalagmite_base: () => dripstoneGrid(false, false),
  stalagmite_tip: () => dripstoneGrid(true, false),
  stalactite_base: () => dripstoneGrid(false, true),
  stalactite_tip: () => dripstoneGrid(true, true),
  glow_lichen: glowLichenGrid,
  amethyst_cluster: amethystClusterGrid,
  flint: flintGrid,
  flint_and_steel: flintSteelGrid,
  shears: shearsGrid,
  minecart: minecartGrid,
  boat: boatGrid,
  lapis_lazuli: lapisGrid,
  experience_bottle: experienceBottleGrid,
  string: stringGrid,
  bow: () => bowGrid(),
  bow_frame: () => bowGrid(false),
  greatsword: greatswordGrid,
  dagger: daggerGrid,
  staff: staffGrid,
  wand: wandGrid,
  spellbook: spellbookGrid,
  crossbow: () => crossbowGrid(),
  crossbow_frame: () => crossbowGrid(false),
  orb: orbGrid,
  shield: shieldGrid,
  bed: () => bedGrid(),
  door: doorGrid,
  fence: fenceGrid,
  fence_gate: gateGrid,
  tall_grass: tallGrassGrid,
  dead_bush: deadBushGrid,
  rose: () => flowerGrid([204, 28, 40], [250, 214, 60]),
  dandelion: () => flowerGrid([250, 214, 40], [214, 150, 20]),
  torch: () => torchGrid(),
  torch_flame_0: () => torchFlameGrid(0),
  torch_flame_1: () => torchFlameGrid(1),
  torch_flame_2: () => torchFlameGrid(2),
  torch_flame_3: () => torchFlameGrid(3),
  redstone_torch: () => torchGrid([230, 40, 28], [255, 110, 90], [220, 40, 30]),
  redstone_torch_off: () => torchGrid([92, 28, 24], [120, 52, 46], null),
  redstone: redstoneGrid,
  wheat_0: () => wheatGrid(0),
  wheat_1: () => wheatGrid(1),
  wheat_2: () => wheatGrid(2),
  wheat_3: () => wheatGrid(3),
  potato_0: () => potatoCropGrid(0),
  potato_1: () => potatoCropGrid(1),
  potato_2: () => potatoCropGrid(2),
  potato_3: () => potatoCropGrid(3),
  carrot_0: () => carrotCropGrid(0),
  carrot_1: () => carrotCropGrid(1),
  carrot_2: () => carrotCropGrid(2),
  carrot_3: () => carrotCropGrid(3),
  melon_stem_0: () => stemGrid(0, [86, 170, 48]),
  melon_stem_1: () => stemGrid(1, [86, 170, 48]),
  melon_stem_2: () => stemGrid(2, [86, 170, 48]),
  melon_stem_3: () => stemGrid(3, [86, 170, 48]),
  pumpkin_stem_0: () => stemGrid(0, [214, 126, 32]),
  pumpkin_stem_1: () => stemGrid(1, [214, 126, 32]),
  pumpkin_stem_2: () => stemGrid(2, [214, 126, 32]),
  pumpkin_stem_3: () => stemGrid(3, [214, 126, 32]),
  beetroot_0: () => beetrootCropGrid(0),
  beetroot_1: () => beetrootCropGrid(1),
  beetroot_2: () => beetrootCropGrid(2),
  beetroot_3: () => beetrootCropGrid(3),
  wheat_seeds: seedsGrid,
  wheat: wheatItemGrid,
  bread: breadGrid,
  bone: boneGrid,
  arrow: arrowGrid,
  gunpowder: powderGrid,
  rotten_flesh: fleshGrid,
  stick: stickGrid,
  fishing_rod: () => fishingRodGrid(true),
  fishing_rod_cast: () => fishingRodGrid(false),
  raw_cod: () => codGrid(false),
  cooked_cod: () => codGrid(true),
  raw_salmon: () => salmonGrid(false),
  cooked_salmon: () => salmonGrid(true),
  tropical_fish: tropicalFishGrid,
  pufferfish: pufferfishGrid,
  warden_scroll: wardenScrollGrid,
  hollow_bone: hollowBoneGrid,
  hollow_sigil: hollowSigilGrid,
  imp_horn: impHornGrid,
  cinder_heart: cinderHeartGrid,
  seraph_feather: seraphFeatherGrid,
  halo_ring: haloRingGrid,
  coal: coalGrid,
  raw_iron: () => rawOreGrid([222, 170, 140]),
  raw_gold: () => rawOreGrid([250, 214, 56]),
  iron_ingot: () => ingotGrid([210, 214, 220]),
  gold_ingot: () => ingotGrid([248, 208, 46]),
  diamond: diamondGrid,
  emerald: emeraldGrid,
  paper: paperGrid,
  map: mapGrid,
  book: () => bookGrid([150, 98, 52], false),
  enchanted_book: () => bookGrid([112, 58, 168], true),
  skillbook_warrior: () => skillBookGrid([170, 52, 44], 'sword'),
  skillbook_mage: () => skillBookGrid([58, 92, 190], 'star'),
  skillbook_ranger: () => skillBookGrid([62, 140, 66], 'arrow'),
  bag_1: () => bagGrid(1),
  bag_2: () => bagGrid(2),
  bag_3: () => bagGrid(3),
  bag_4: () => bagGrid(4),
  bag_5: () => bagGrid(5),
  bag_6: () => bagGrid(6),
  emberstone: emberstoneGrid,
  codex_of_aurelion: codexGrid,
  horn_fenrir: () => hornGrid([172, 66, 38], [236, 222, 186], [214, 96, 255]),
  horn_fenrir_black: () => hornGrid([48, 46, 58], [214, 204, 190], [255, 70, 50]),
  horn_fenrir_blue: () => hornGrid([44, 100, 204], [196, 232, 255], [96, 236, 255]),
  horn_fenrir_gold: () => hornGrid([238, 186, 50], [255, 246, 176], [255, 255, 190]),
  compass: () => compassGrid(0),
  land_surveyor: landSurveyorGrid,
  jewel_dawn: () => jewelGrid('dawn'),
  jewel_rift: () => jewelGrid('rift'),
  jewel_bloom: () => jewelGrid('bloom'),
  apple: appleGrid,
  potato: potatoGrid,
  baked_potato: bakedPotatoGrid,
  poisonous_potato: poisonousPotatoGrid,
  melon_slice: melonSliceGrid,
  sugar: sugarGrid,
  egg: eggGrid,
  fried_egg: friedEggGrid,
  pumpkin_pie: pumpkinPieGrid,
  carrot: carrotGrid,
  melon_seeds: () => cropSeedGrid([214, 206, 150]),
  pumpkin_seeds: () => cropSeedGrid([232, 196, 110]),
  beetroot_seeds: () => cropSeedGrid([140, 36, 48]),
  beetroot: beetrootGrid,
  bowl: () => bowlGrid(null),
  beetroot_soup: () => bowlGrid([132, 28, 44]),
  mushroom_stew: () => bowlGrid([150, 96, 42]),
  rabbit_stew: () => bowlGrid([168, 78, 42]),
  cocoa_0: () => cocoaPodGrid(0),
  cocoa_1: () => cocoaPodGrid(1),
  cocoa_2: () => cocoaPodGrid(2),
  cocoa_beans: cocoaBeansGrid,
  cookie: cookieGrid,
  cake_top: cakeTopGrid,
  cake_side: cakeSideGrid,
  cake_bottom: cakeBottomGrid,
  cake: cakeGrid,
  milk_bucket: () => bucketGrid([244, 242, 232]),
  sweet_berry_0: () => sweetBerryBushGrid(0),
  sweet_berry_1: () => sweetBerryBushGrid(1),
  sweet_berry_2: () => sweetBerryBushGrid(2),
  sweet_berry_3: () => sweetBerryBushGrid(3),
  sweet_berries: sweetBerriesGrid,
  glow_berries: glowBerriesGrid,
  campfire: campfireGrid,
  raw_meat: () => meatGrid(false),
  cooked_meat: () => meatGrid(true),
};
for (let f = 1; f < COMPASS_FRAMES; f++) BUILDERS[`compass_${f}`] = () => compassGrid(f);
DYE_NAMES.forEach((n, i) => {
  if (i === BED_RED) return;
  const c = DYE_RGB[i];
  BUILDERS[`bed_${n}`] = () => bedGrid([c[0] * 0.9, c[1] * 0.9, c[2] * 0.9]);
});
DYE_NAMES.forEach((n, i) => (BUILDERS[`dye_${n}`] = () => dyeGrid(DYE_RGB[i] as unknown as RGB)));
BUILDERS.candle = () => candleGrid([236, 224, 196]);
DYE_NAMES.forEach((n, i) => {
  const c = DYE_RGB[i] as unknown as RGB;
  BUILDERS[`candle_${n}`] = () => candleGrid(c);
  BUILDERS[`banner_${n}`] = () => bannerGrid(c);
});
BUILDERS.flower_pot_item = flowerPotGrid;
BUILDERS.armor_stand = armorStandGrid;
for (const m of TOOL_MATERIALS) for (const k of TOOL_KINDS) BUILDERS[`${m}_${k}`] = () => toolGrid(k, m);
for (const m of ARMOR_MATERIALS) for (const s of ARMOR_SLOTS) BUILDERS[`${m}_${s}`] = () => armorGrid(s, m);
for (const c of OUTFIT_CLASSES) ARMOR_SLOTS.forEach((s, i) => (BUILDERS[`outfit_${c}_${s}`] = () => outfitGrid(c, i)));
for (const o of OUTFITS) BUILDERS[`outfit_set_${o.id}`] = () => outfitSetGrid(o);
/** A picture from a character template (row by row, '.' is clear) and a palette. */
function templateGrid(rows: string[], pal: Record<string, RGB>): Cell[] {
  const g = blank();
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length && x < 16; x++) {
      const c = pal[row[x]];
      if (c && y < 16) dot(g, x, y, c);
    }
  });
  return outline(g);
}

/** A glowing ember: a hot core in a halo, in the colours of its country. */
function emberGrid(core: RGB, halo: RGB, spark: RGB): Cell[] {
  const g = blank();
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x - 7.5, y - 8);
      if (d < 2.4) dot(g, x, y, shade(spark, Math.floor(hashPx(x, y) * 10) - 5));
      else if (d < 4.3) dot(g, x, y, shade(core, Math.floor(hashPx(x, y) * 14) - 7));
      else if (d < 5.6 && hashPx(x + 3, y + 1) > 0.35) dot(g, x, y, shade(halo, Math.floor(hashPx(x, y) * 10) - 5));
    }
  }
  return outline(g);
}

const QUEST_ART: Record<string, () => Cell[]> = {
  // a scrap of cloth with a burnt edge
  rift_singed_rag: () =>
    templateGrid(
      ['', '', '.....rrrr', '....rcccccr', '...rccccccccr', '...rcccmcccccr', '..rcccmmmccccr', '..rccccmcccccr', '...rcccccccrr', '...rrcccccrr', '.....rrrrr'],
      { r: [196, 64, 40], c: [96, 70, 120], m: [226, 126, 60] },
    ),
  // a leather strap with a buckle, torn at one end
  torn_satchel_scrap: () =>
    templateGrid(
      ['', '', '', '..tttttttttt', '.tbbbbbbbbbbtt', '.tbbyyyybbbbbt', '.tbbyggybbbbbt', '.tbbyyyybbbbbt', '..tbbbbbbbbbt', '...tt.tttttt'],
      { t: [96, 62, 34], b: [150, 100, 56], y: [226, 190, 80], g: [90, 60, 30] },
    ),
  // a reed charm: a ring of woven reeds with a blue bead
  drowned_reed_charm: () =>
    templateGrid(
      ['', '', '......gg', '....gggggg', '...gg....gg', '..gg..bb..gg', '..g..bbbb..g', '..g..bbbb..g', '..gg..bb..gg', '...gg....gg', '....gggggg', '.....g..g'],
      { g: [110, 150, 70], b: [80, 170, 220] },
    ),
  // a notched tally stick
  sun_scorched_tally: () =>
    templateGrid(
      ['', '', '..............ww', '.............wss', '............wsss', '...........wsns', '..........wsnss', '.........wsnss', '........wsnss', '.......wsnss', '......wsnss', '.....wsnss', '....wsss', '....sss'],
      { w: [236, 220, 170], s: [200, 160, 90], n: [90, 60, 30] },
    ),
  // a leather tag on a cord
  caravan_tally_tag: () =>
    templateGrid(
      ['', '.......cc', '......c..c', '......c..c', '.....tttttt', '....tbbbbbbt', '....tbddbbbt', '....tbbbdbbt', '....tbddbbbt', '....tbbbbbbt', '.....tttttt'],
      { c: [210, 200, 170], t: [96, 62, 34], b: [176, 124, 70], d: [70, 44, 24] },
    ),
  // a small silver bell
  frozen_ward_bell: () =>
    templateGrid(
      ['', '', '......hh', '.....h..h', '.....hhhh', '....wwwwww', '...wwiiiiww', '...wiiiiiiw', '...wiiiiiiw', '..wwiiiiiiww', '..wwwwwwwwww', '.......kk'],
      { h: [180, 190, 210], w: [150, 170, 200], i: [220, 238, 250], k: [60, 90, 150] },
    ),
  // a page of writing with a seal
  warden_ledger_page: () =>
    templateGrid(
      ['', '', '...pppppppp', '...pwwwwwwwp', '...pwkkkkkwp', '...pwwwwwwwp', '...pwkkkkwwp', '...pwwwwwwwp', '...pwkkkkkwp', '...pwwwrrwwp', '...pwwwrrwwp', '....pppppppp'],
      { p: [160, 140, 100], w: [236, 224, 190], k: [70, 56, 44], r: [190, 50, 40] },
    ),
  // a dull grey medal on a ribbon
  ashen_medal: () =>
    templateGrid(
      ['', '', '.....rr.rr', '.....rrrrr', '......rrr', '.....mmmmm', '....mggggmm', '...mgggssgmm', '...mggssggmm', '...mgggssgmm', '....mggggmm', '.....mmmmm'],
      { r: [120, 50, 50], m: [110, 108, 112], g: [170, 168, 172], s: [220, 218, 222] },
    ),
  // a scorched fuse: a cord with a black end
  scorched_fuse: () =>
    templateGrid(
      ['', '', '...........kk', '..........kkk', '.........ccc', '........ccc', '.......ccc', '...cc.ccc', '..cccccc', '..ccc', '...cc'],
      { c: [190, 170, 120], k: [36, 32, 36] },
    ),
  // a small iron-bound coffer
  sealed_coffer: () =>
    templateGrid(
      ['', '', '', '..iiiiiiiiii', '.iwwwwwwwwwwi', '.iwwwwwwwwwwi', '.iiiiiiyyiiii', '.iwwwwwyywwwi', '.iwwwwwwwwwwi', '.iwwwwwwwwwwi', '..iiiiiiiiii'],
      { i: [86, 88, 96], w: [150, 104, 56], y: [236, 200, 80] },
    ),
  // a glass jar of green spores with a cork
  spore_jar: () =>
    templateGrid(
      ['', '', '.....kkkk', '.....kkkk', '....gggggg', '...gsssssg', '...gsPsssg', '...gssPssg', '...gsPsPsg', '...gssssPg', '....gggggg'],
      { k: [150, 110, 60], g: [200, 230, 240], s: [110, 170, 80], P: [210, 240, 140] },
    ),
  // a pale curved claw
  bear_claw: () =>
    templateGrid(
      ['', '', '..bbbb', '..bwwbb', '...bwwwb', '....bwwwb', '.....bwwwb', '......bwwb', '.......bwb', '........bb', '.........b'],
      { b: [120, 110, 100], w: [240, 234, 220] },
    ),
  // a gold scale
  gilded_scale: () =>
    templateGrid(
      ['', '', '.....gggg', '....gyyyyg', '...gyyhhyyg', '..gyyhyyyyyg', '..gyyyyyyyyg', '...gyyyyyyg', '....gyyyyg', '.....gyyg', '......gg'],
      { g: [170, 120, 30], y: [244, 200, 70], h: [255, 244, 170] },
    ),
  reed_ember: () => emberGrid([90, 200, 90], [40, 130, 70], [220, 255, 190]),
  sand_ember: () => emberGrid([240, 170, 50], [190, 100, 30], [255, 240, 180]),
  frost_ember: () => emberGrid([90, 190, 255], [50, 110, 200], [230, 250, 255]),
  throne_ember: () => emberGrid([255, 90, 50], [170, 30, 40], [255, 230, 190]),
};
for (const [name, build] of Object.entries(QUEST_ART)) BUILDERS[name] = build;
for (const [name, build] of Object.entries(HOLLOW_KING_ICONS)) BUILDERS[name] = build;
BUILDERS.wing_frame = wingFrameGrid;
BUILDERS.storm_feather = stormFeatherGrid;
for (const w of WINGS) BUILDERS[`wings_${w.id}`] = () => wingsGrid(w);
for (const m of ACCESSORY_MATERIALS) {
  BUILDERS[`${m}_ring`] = () => ringGrid(m);
  BUILDERS[`${m}_necklace`] = () => necklaceGrid(m);
}
for (const c of COMPANIONS) BUILDERS[`companion_${c.id}`] = () => (c.id === 'cinder-imp' ? cinderImpGrid(c) : dawnSeraphGrid(c));

/** Returns a 16x16 RGBA getter for a sprite name, or null if the name is not an item sprite. */
export function spritePainter(name: string): ((x: number, y: number) => SpritePixel) | null {
  const build = BUILDERS[name];
  if (!build) return null;
  const grid = build();
  // Tall grass is tinted by the biome: alpha 250 marks the pixels the shader may tint.
  const alpha = name === 'tall_grass' || name === 'fern' ? 250 : 255;
  return (x, y) => {
    const c = grid[y * N + x];
    return c ? [c[0], c[1], c[2], alpha] : [0, 0, 0, 0];
  };
}
