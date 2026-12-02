# The Wither, the Crypt Wight and the Beacon

This document describes what was built, how it plays, and where it lives in the code. It covers:

- the **crypt wight**, a new monster found only deep in the caves,
- the **Wither**, a three-headed flying boss that you call up yourself,
- the **Nether Star** it drops,
- the **Beacon**, a block you build with the star that gives potion effects to every player near it.

The Wither is similar to the one in the game it was inspired by, but not identical: it has its own rising sequence, nova, court of wights and armoured phase.

---

## 1. At a glance

| Part | What it is |
| --- | --- |
| Crypt wight | Hostile cave monster. Drops **Soul Dust** every time, and a **Wight Skull** about 30% of the time. |
| Soul sand | A block made from **sand + Soul Dust** (one of each for one block). |
| Wight skull | A small block (placeable on a solid floor) and the key to the summon. |
| The Wither | Flying boss, summoned from a T of 4 soul sand with 3 skulls on top. 85% chance to drop a **Nether Star**. |
| Nether Star | The only thing that makes a Beacon. |
| Beacon | Block on a pyramid of iron / gold / diamond / emerald blocks. Gives potion effects to every player in range. |
| Metal blocks | Iron, gold, diamond and emerald blocks (3x3 of ingots, and back to 9 ingots) for the pyramid. |

---

## 2. The crypt wight

**Where it lives.** It is born only inside caves (no open sky above), and only below height **55** (`SEA_LEVEL - 8`). If the spawner draws a wight higher up, it spawns a zombie instead. Up to **3** wights can be near a player (within 64 blocks). In the cave spawn table its weight is 1.2 (a zombie is 3, so it is uncommon).

**What it is.** A grey ghoul in black rags with glowing soul-blue eyes. It walks like the other undead, with 32 health and a melee hit of 4 damage that also applies the **Wither** status (see below). It does not burn in daylight, but it never reaches the surface anyway.

**What it drops.**

- 1 to 2 **Soul Dust**, always.
- 0 to 2 bones.
- A **Wight Skull** with a 30% chance (`WIGHT_SKULL_CHANCE`).

Three skulls are needed per Wither, so expect to kill about ten wights per summon. Four soul sand also take four Soul Dust, which the same kills provide.

Mob level and rank: rare tier, level 12.

---

## 3. Summoning the Wither

**The build.** Four blocks of soul sand in a T and a wight skull on each of the three in the row:

```
 S S S      <- skulls (3)
 # # #      <- soul sand (3 in a row)
   #        <- soul sand (1, the stem)
```

It can stand along the x axis or the z axis. The two cells under the ends of the row must be empty (it is a T, not a wall). The skulls and sand can be placed in any order. The build completes when the **last piece** goes down, whether it is the last skull or the last soul sand.

**What happens.** The 7 blocks are removed (with a burst of block particles), the Wither appears where the foot of the stem stood and turns to face the player who built it. Everyone within 110 blocks sees the warning *"The Wither awakens!"*.

**Where it may be summoned.** Anywhere in survival except:

- protected places (the hub, outposts, vaults),
- claimed land,
- dungeons and dungeon copies,
- within **128 blocks** of another living Wither.

If it is refused, the player is told why and the blocks stay where they are, so nothing is lost.

Code: `packages/shared/src/wither.ts` (finding the T), `Realm.tryWakeWither` and `Realm.witherRefusal` in `realm.ts`, called from `Player` when a skull or soul sand is placed.

---

## 4. The fight

**Stats.** Flying boss, 300 health in the game's plain units, fire-immune, no knockback, never despawns by distance rules (it has its own, see "Leaving"). Epic tier, level 20. It is not kept in saves: a Wither never survives a restart or a saved world.

### 4.1 Rising (9 seconds)

- It is **invulnerable** while it rises (`ward = 1`) and cannot be hurt by anything.
- Its health grows from one third to full over the 9 seconds.
- It ends with a **blast** of radius 4.2 (55% of a full explosion's damage) that breaks blocks outside protected places.
- The health bar shows a "Rising" cast bar during this time.

### 4.2 Hunting

- It flies, hovering about 3.4 blocks above its target and keeping 6.5 to 13 blocks away, strafing from side to side.
- It throws **wither skulls** from one of its three heads every 1.7 to 2.1 seconds, at anything it can see within 40 blocks:
  - **Black skull**: speed 13, 5 damage on impact, small explosion (radius 1.7, 30% of a full blast's damage).
  - **Blue skull** (18% of throws): slower (speed 8.5), larger explosion (radius 2.7, 50% of a full blast's damage), and it breaks more.
  - Both apply the **Wither** status to the player they hit.
- Every second it cuts a quiet hole (radius 1.9, no damage) through whatever is round it, so it can follow a player into a tunnel or a house. Nothing in a protected place or claimed land is broken.

### 4.3 The nova

Every 15 seconds, if a player is within about 6 blocks and in sight, it stops, gathers for 1.3 seconds (a "Nova" cast bar shows on the health bar) and then:

- throws back every player within 7 blocks,
- deals 8 damage and applies the Wither status,
- tears up the ground round it (radius 2.4, no damage).

### 4.4 The armoured phase (half health or less)

- Arrows glance off it (a "block" spark shows). Sword, spells and other melee still work.
- It is faster (x1.35), comes closer (3.2 blocks near, 7 far) and flies lower.
- It throws **three skulls at a time** (a fan) every 1.15 to 1.55 seconds.
- Once, it calls **two crypt wights** to appear round the player it is fighting.
- The nova comes 30% more often.
- The health bar shows phase 2 and a mark at 50%.

### 4.5 Leaving

If nobody has been within 90 blocks for 40 seconds, the Wither **dissolves** and leaves nothing (no drops, no experience). A player who kills it gets experience (500 base), coins and the drop below.

### 4.6 Drops

An 85% chance of **one Nether Star**, and nothing else (`WITHER_STAR_CHANCE`).

---

## 5. The Wither status effect

A new status on the player, used by wights and the Wither:

- 1 damage per second for 6 seconds (refreshing, not stacking), **can kill**, and armor does not reduce it.
- A death by it reads as killed by the Wither.
- On other players' target frame it shows as "Wither" with the seconds left.
- Note: your own HUD does not yet have a dedicated Wither badge.

---

## 6. Explosions that hurt less

The explosion function gained a `harm` value (the share of a full blast's damage):

- 1 for a normal explosion (creeper and the others, unchanged),
- 0.3 or 0.5 for the Wither's skulls,
- 0.55 for its rising blast,
- **0** for the quiet block-cutting, which only breaks blocks.

Blocks in protected places and on claimed land are never broken (`Realm.isGriefProof`).

---

## 7. The Nether Star and the Beacon

### 7.1 Crafting

| Result | Recipe |
| --- | --- |
| Soul sand | Sand + Soul Dust (shapeless) |
| Beacon | Glass, Glass, Glass / Glass, Nether Star, Glass / Obsidian x 3 |
| Iron / Gold / Diamond / Emerald block | 3x3 of the ingot, gem or diamond |
| 9 ingots / gems | One block, shapeless |

### 7.2 The pyramid

A beacon needs a pyramid of metal blocks directly under it:

| Layer | Size under the beacon |
| --- | --- |
| 1 | 3 x 3 |
| 2 | 5 x 5 |
| 3 | 7 x 7 |
| 4 | 9 x 9 |

Each layer may be iron, gold, diamond or emerald blocks, mixed freely, but the layer must be full. **The sky above must be clear** (glass lets the beam through, anything solid and opaque stops it). If the pyramid is broken or the beam is blocked the beacon gives nothing, and its beam goes out.

### 7.3 What it gives

The effects are the potions of the shop (the same names and the same strength as the small and large potions):

| Layers | First power you may choose |
| --- | --- |
| 1 | Speed, Mining |
| 2 | adds Leaping, Water breathing |
| 3 | adds Fire resistance, Night vision, Wisdom, Jewels |
| 4 | the same first powers, plus a **second power**: Regeneration, or the **first power again, stronger** (the large potion's strength) |

- **Range**: 10 + 10 per layer on each side, any height (20, 30, 40 or 50 blocks).
- **Who**: every player in range, in survival or creative, not spectators or the dead. This is the multiplayer-friendly version: stand near it and it works for you and for everyone with you.
- **How often**: it pulses every 4 seconds; each pulse lasts 9 + 2 per layer seconds plus the pulse interval, so the effect has no gaps while you stand in range.
- A stronger potion already at work is never weakened by a pulse; the same strength is only lengthened.
- **Cost**: switching it on, or changing its choice, takes one **iron ingot, gold ingot, diamond or emerald** from the player (creative costs nothing). Choosing the same thing again is free.
- The choice is saved with the world.

### 7.4 The window and the beam

- Right-click a beacon to open its window: four layer pips, the first powers (locked ones show how many layers they need), the second power, the cost, and Confirm / Close. Escape also closes it.
- Its beam is a bright core with a wider faint halo, tinted by the colour of the first effect, going up out of sight and turning slowly. It is visible from a long way (the server tells players about beacons within 140 blocks).
- The server checks everything: reach, the pyramid's real layers, the choice allowed for those layers, and the payment. A client cannot ask for more than its layers allow.

---

## 8. What the player sees

- **Models**: the crypt wight (a grey ghoul with soul-blue glowing eyes) and the Wither (three black skulls with pale eyes, a spine, ribs and a tail), in `apps/web/src/game/mobWither.ts` and `mobHostile.ts`.
- **Skulls in flight**: dark tumbling cubes (blue for the heavy ones) with a faint glow.
- **Sounds**: a low growl for the wight, a thin hollow wail over a growl for the Wither, a long fall on death.
- **Boss bar**: "The Wither", level 20, a Rising or Nova cast bar, a mark at 50%, and the number of crypt wights alive near it.
- **Blocks and items**: soul sand, wight skull (a skull model), beacon (glowing), the four metal blocks, Nether Star and Soul Dust have their own textures and icons.

---

## 9. Where it lives in the code

**Shared (`packages/shared/src`)**

| File | Contents |
| --- | --- |
| `blocks.ts`, `items.ts`, `crafting.ts` | New blocks (soul sand, wight skull, beacon, metal blocks), items (Nether Star, Soul Dust) and recipes |
| `shapes.ts`, `raycast.ts`, `plants.ts` | The skull's shape and its placement rule |
| `mobs.ts` | `crypt_wight` and `wither`, `thinkWither`, `throwSkull`, `witherNova`, `callWights`, the cave spawn rule, all the `WITHER_*` tunables |
| `mobTier.ts` | Their tier and level |
| `wither.ts` | Finding the T of soul sand and skulls |
| `beacon.ts` | Pyramid and beam checks, the effect tiers, range, seconds, allowed choices, views |
| `blockEntities.ts` | Saved beacon choices |
| `realm.ts` | `tryWakeWither`, the summon refusals, the Wither's health bar, the beacon pulse every 2 seconds, harm-scaled explosions |
| `player.ts` | The Wither status, using a beacon, paying for it, granting potion effects |
| `sessionProtocol.ts`, `netProtocol.ts` | The `beacon` command and `beaconView` event, the `beacons` list in snapshots, the `wither` status kind |

**Server (`apps/server/src/room.ts`)**: puts `beacons` into each player's snapshot (within 140 blocks) and the Wither status into their target frame. No new database table: the beacon choice rides along in the world's block-entity data.

**Web (`apps/web/src`)**: `BeaconWindow.tsx` and its CSS, `beaconBeams.ts` (the beam), `mobWither.ts` (the Wither's model and skins), the wight in `mobHostile.ts`, skull projectiles in `mobRenderer.ts`, sounds in `audio.ts`, animation in `creatureMotion.ts`, window plumbing in `gameWindows.ts`, `gameEvents.ts`, `uiApi.ts`, `ui/store.ts` and `main.ts`, and the snapshot reader in `remote.ts`.

---

## 10. Tests

`packages/shared/src/wither.test.ts` has 30 tests covering:

- block, item and recipe sanity, and that every block tile index is below 1000,
- the crypt wight's drops and its cave-only spawning,
- the Wither: rising, the blast, skulls, block cutting, the nova, the armoured phase with 2 wights, not being saved, dissolving when alone, the 85% star,
- finding the T (both axes, missing skull, missing stem, blocked ends, finished by the sand or the skull),
- waking it in-game, and the refusals (protected, dungeon, second Wither),
- the Wither's health bar,
- the beacon: layers, beam, allowed effects, saving, command and payment, reach, range, no effect when blocked, the second power, the pulse running by itself, placing a beacon, and the wire format.

The earlier tests for armor and item obtainability were adjusted for the new items (the metal-block recipe changed one armor pattern in `armor.test.ts`).

Known unrelated failures in this repo on Windows: `apps/server/src/token.test.ts` (it uses a Linux `/tmp` path).

---

## 11. Tunables

All in `mobs.ts` and `beacon.ts`; change a number and the test file tells you what it affects.

| Name | Value | Meaning |
| --- | --- | --- |
| `WIGHT_SKULL_CHANCE` | 0.30 | Skull drop from a crypt wight |
| `WITHER_STAR_CHANCE` | 0.85 | Nether Star from the Wither |
| `WITHER_AWAKEN` | 9 s | Rising time |
| `WITHER_AWAKEN_BLAST` | 4.2 | Rising blast radius |
| `WITHER_SKULL_SPEED` / `WITHER_BLUE_SPEED` | 13 / 8.5 | Skull speeds |
| `WITHER_SKULL_DAMAGE` | 5 | Skull impact damage |
| `WITHER_SKULL_BLAST` / `WITHER_BLUE_BLAST` | 1.7 / 2.7 | Skull explosion radius |
| `WITHER_BLUE_CHANCE` | 0.18 | Share of blue skulls |
| `WITHER_THROW` / `WITHER_THROW_ARMORED` | 1.7 s / 1.15 s | Time between throws |
| `WITHER_NOVA_*` | range 7, wind-up 1.3 s, every 15 s, 8 damage | The nova |
| `WITHER_ARMOR_AT` | 0.5 | Health share where it becomes armoured |
| `WITHER_LONELY_*` | 90 blocks, 40 s | When it gives up |
| `WITHER_SPACING` (realm) | 128 | Distance between two Withers |
| `BEACON_*` | range 10 + 10/layer, pulse 4 s | The beacon's reach and rhythm |

---

## 12. Not done / ideas

- A dedicated Wither badge on your own HUD (other players already see it on the target frame).
- Beam particles and a sound for the beacon switching on.
- A trophy or a first-kill achievement for the Wither.
- Making the Wither's drops shared by the whole party (today the normal boss reward rules apply).
