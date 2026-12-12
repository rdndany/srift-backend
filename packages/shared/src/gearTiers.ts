/**
 * The tiers of gear: the level bands that a piece of found gear belongs to. A tier is the look and the name of a piece (what it is made of and
 * how it is worked), the grade (Common, Uncommon, Rare, Epic, Legendary: see gear.ts) is how good that piece is among its tier.
 *
 * Six tiers of five levels cover the class levels, 1 to 30. The names are the game's own: a found piece is called by its tier ("Ironbound
 * Chestplate of Might"), not by a material of another game. Pure data: nothing here needs the item table.
 */
export interface GearTier {
  /** 1 to 6. */
  id: number;
  name: string;
  /** The class levels it covers, both included. */
  min: number;
  max: number;
  /** A line of what the pieces of the tier are like. */
  blurb: string;
}

export const GEAR_TIERS: readonly GearTier[] = [
  { id: 1, name: 'Recruit', min: 1, max: 5, blurb: 'Plain gear for a first adventurer: boiled leather and rough steel.' },
  { id: 2, name: 'Ironbound', min: 6, max: 10, blurb: 'Iron-banded and riveted: the gear of a seasoned fighter.' },
  { id: 3, name: 'Emberforged', min: 11, max: 15, blurb: 'Worked in the deep forges, with a glow in the metal.' },
  { id: 4, name: 'Stormwrought', min: 16, max: 20, blurb: 'Hardened in the storm, with a crackle along the edges.' },
  { id: 5, name: 'Starforged', min: 21, max: 25, blurb: 'Made of what fell from the sky.' },
  { id: 6, name: 'Riftborn', min: 26, max: 30, blurb: 'Taken from the rift itself: the best a hero can wear.' },
];

/** The highest class level a tier covers (the cap of the game's classes). */
export const GEAR_TIER_MAX_LEVEL = GEAR_TIERS[GEAR_TIERS.length - 1].max;

/** The tier of a level (levels below the first count as the first, and above the last as the last). */
export function gearTierOf(level: number): GearTier {
  const l = Number.isFinite(level) ? Math.floor(level) : 1;
  for (const t of GEAR_TIERS) if (l <= t.max) return t;
  return GEAR_TIERS[GEAR_TIERS.length - 1];
}

/** "Ironbound (levels 6 to 10)". */
export const gearTierText = (t: GearTier): string => `${t.name} (levels ${t.min} to ${t.max})`;
