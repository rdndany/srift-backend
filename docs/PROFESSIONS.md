# Professions: gathering, crafting and mastery in the multiplayer realm

This is the plan for adding professions to the online game: trades a hero learns, levels up with use, and that alone can make a certain set of items. It is written to be built from. Every part names the files it touches, the messages it adds, what is saved, and the tests that must exist before it ships.

Nothing here is built yet. Where this document says "today", it describes the code as of 2 December 2026, and it says which file shows it.

**Contents**

1. [The idea in one picture](#1-the-idea-in-one-picture)
2. [What exists today, and what that means](#2-what-exists-today-and-what-that-means)
3. [Principles](#3-principles)
4. [The model: slots, skill, ranks, specializations](#4-the-model-slots-skill-ranks-specializations)
5. [Skill-up math](#5-skill-up-math)
6. [The professions](#6-the-professions)
7. [Gathering in a shared world](#7-gathering-in-a-shared-world)
8. [Crafting: stations, casts, quality, signatures](#8-crafting-stations-casts-quality-signatures)
9. [Learning: trainers, recipes, scrolls](#9-learning-trainers-recipes-scrolls)
10. [Multiplayer: what changes when other people are watching](#10-multiplayer-what-changes-when-other-people-are-watching)
11. [Economy](#11-economy)
12. [The player's journey, level 1 to 30](#12-the-players-journey-level-1-to-30)
13. [Technical design](#13-technical-design)
14. [Client UI](#14-client-ui)
15. [Content budget: ids, items, blocks, art](#15-content-budget-ids-items-blocks-art)
16. [Abuse and exploits](#16-abuse-and-exploits)
17. [Tests](#17-tests)
18. [Phases](#18-phases)
19. [Decisions still open](#19-decisions-still-open)
20. [Appendix: file list, example data, glossary](#20-appendix-file-list-example-data-glossary)

---

## 1. The idea in one picture

```
 GATHER                         REFINE                          CRAFT                        USE / SELL
 ------                         ------                          -----                        ----------
 Mining      ores, crystals --> Smelt (Mining, furnace) -----+
 Herbalism   herbs ----------> Brew base (Alchemy) ----------+--> Blacksmithing  gear, tools   Wear it, drink it,
 Skinning    hides ----------> Tan (Leatherworking) ---------+--> Leatherworking gear          eat it, or sell it
 Fishing     fish, pearls ---> Cook (Cooking) ---------------+--> Alchemy        elixirs        to someone who needs it
                                                             +--> Cooking        dishes         (trade, auction, orders)
```

- A hero has **two main professions** and any number of **secondary** ones. Each has a **skill from 1 to 300**, split into four **ranks** that a trainer sells and that need a character level.
- Skill goes up **by doing**: mining a node, picking a herb, skinning a carcass, finishing a recipe. The nearer a task is to the hero's skill, the likelier a skill point.
- A crafting profession has its own **recipes**, learned from trainers, scrolls, quests and bosses. They make things nothing else makes: gear with rolled stats, elixirs, dishes, bandages, tools.
- No hero can do everything. A blacksmith needs a miner's steel and a skinner's leather. That is what makes players trade with each other, and that is the point of the feature.
- The base grid crafting (the 2x2 and 3x3 recipes) is **not touched**. Nobody loses a recipe they have today.

---

## 2. What exists today, and what that means

I read the code before writing this. These facts drive the design.

### 2.1 The name is taken

`Profession` in `packages/shared/src/trading.ts:11` is the **villager's** trade type (farmer, cleric, armorer, and so on), with `PROFESSIONS`, `TRADING_PROFESSIONS`, `professionName`, `variantProfession`. It is used by the villager renderer, the trade window and the realm's folk.

So in code the player's trades are called **vocations** (`Vocation`, `VocationId`, `VocationBook`, files `vocations*.ts`). In the interface and in this document they are "professions". Nothing else is renamed.

### 2.2 Crafting is a flat list of grid recipes

- `packages/shared/src/crafting.ts`: 763 recipes in one array, `RECIPES`. A recipe is `{ result, pattern?, key?, shapeless? }`. There is **no station, skill, level or unlock field**. A recipe needs a 2x2 or 3x3 grid and nothing else.
- Counts: 613 building, 101 misc, 26 tools, 17 armor, 6 food.
- Crafting is **server-authoritative**. The server owns the `CraftingMenu`; the client sends `{t:'click'}`, `{t:'recipe', index, all}` and `{t:'forge'}`; the server finds the recipe from the grid it holds (`findRecipe`) and, after `CRAFT_TIME` (0.9 s), emits `{t:'crafted'}`.
- The recipe book (`RecipeBookPanel.tsx`) lists every recipe. `recipeBook.ts` has `learn()`, and `RecipeToast` exists, but **nothing calls them**. There is no server-side recipe state and no save field for recipes.
- The `recipe` command allows indices 0..4095, and 4000..4003 are the forge steps. Vocation recipes must **not** use this index space.
- There is no smithing table, brewing stand, loom or tanning rack. Stations today are the crafting table, furnace, campfire, anvil, grindstone and the enchanting table (the "Runic Altar").

What this means: vocations need their **own recipe registry**, their own command, and their own save field. They sit beside the grid system, they do not extend it.

### 2.3 Items

- `packages/shared/src/items.ts`: `ItemDef` has `tool, food, armor, weapon, use, kind` and more. There are 1034 items. Block items share their block id (1..255 and 1000 up). `BLOCK_COUNT = 4096` and the highest block id in use is **3203**.
- **Non-block item ids are 256..999, and 436 of them are free** (I counted them with a script on 2 December 2026): `295-299, 307-309, 326-329, 377, 398-399, 412-419, 426-429, 436-439, 445-459, 505-519, 544-549, 556-559, 562-569, 576-579, 584-589, 594-599, 617-619, 653-699, 709-999`. The two big runs are **653-699 (47 ids)** and **709-999 (291 ids)**. This is the real budget for new items. See section 15.
- Ids are append-only: saves store them.
- `ItemStack` is `{ id, count, damage, ench?, name?, rc?, gear? }`. It saves as `[id, count, damage, ench?, {n, r, g}?]`.
- `gear.ts` rolls **rarity** (1 Uncommon, 2 Rare, 3 Epic), a required class level `l`, an optional class `c`, stats `s`, an upgrade `u`, and a Bloom stat `o`. `gearStack(id, level, rarity, cls, rand)` makes a stack. `canRollGear(id)` is true for armor, shields, weapons, off-hand, swords and bows. Rings and necklaces cannot carry a roll.

### 2.4 Survival has no rolled gear

This is the most important finding for the design.

- `realm.ts:1058-1063`: `creativeLoot()` is true only when `mode === 'creative'`. Uncommon, rare and epic gear, skill books and the Codex "belong to creative. Survival does not find them."
- Online heroes are created in survival (`apps/server/src/room.ts:798`, `:1028`).
- So a survival hero today wears **plain** items: leather, gold, iron and diamond pieces from the grid, with no rolled stats.
- Professions would be the **first survival route to rolled gear**. That makes crafting gear a real power source, so rarity and stats must be tuned with care (section 8.4), and decision 1 in section 19 must be answered by you before gear crafting ships.

### 2.5 Gathering has no skill

- Break rules are in `items.ts` (`canHarvest`, `breakTime`, `blockDrops`) and `Player.breakBlock` (`player.ts` ~1497). Tool tier gating exists through `BlockDef.harvest`: wood 1, stone 2, iron 3, gold 1 (it is fast but weak), diamond 4.
- Ore harvest levels: coal 1, iron 2, lapis 2, redstone 2, gold 3, diamond 3, emerald 3, obsidian 4.
- There is **no gathering skill of any kind**: no mining, woodcutting, herb, skinning or fishing level. Fishing exists (`fishing.ts`) with no skill.
- **Six minerals from the World Beyond are unused**: `malachite`, `azurite`, `cinnabar_ore`, `sulfur_ore`, `jade`, `crystal_ore` (`beyondUnderground.ts:70`, `beyondBlocks.ts:98`), plus four translucent crystals (`azure_crystal`, `rose_crystal`, `verdant_crystal`, `amber_crystal`). They only drop themselves. **No recipe consumes them.** They are made for this feature.
- Beyond flora has flowers and ferns (`heather`, `lavender`, `luminous_fern`, `glow_bloom`, `moonpetal` in `beyondFlora.ts`) that are decoration only. There is no herb item. The exact block names must be confirmed against `beyondBlocks.ts` when the herb table is written.
- Mobs drop leather, bones, string, feathers and so on **on death**. There is no skinning step.

### 2.6 The things vocations can plug into

| Hook | Where | Use |
|---|---|---|
| Per-hero saved state | `PlayerSave` (`save.ts:30-90`), whitelist parse in `parsePlayerSave`, `Player.savePlayer/loadPlayer` | New optional `voc` key |
| Hero stats | `StatModifier` into `computeStats` (`classes.ts`, `abilities.ts` `ClassState.recompute`) | Small passive bonuses and elixirs |
| Block break | `Player.breakBlock` → `questEvent({t:'mine'})` | Gather hook |
| Craft/smelt results | `player.ts:5958-5959` → `questEvent({t:'craft'})` | Quests can already count crafts |
| Timed craft | `CraftingMenu.startForge/stepForge`, `forgeStart` and `crafted` events | The cast pattern to copy |
| Banking cast | `room.ts` `Member.banking`, `BankCastBar` in `SatchelPanel.tsx` | The cast bar to generalize |
| Drops with owner | `drops.spawn(stack, x,y,z, vx,vy,vz, delay, owner, shareKill(owner))` | Who may pick up a bonus drop |
| NPCs and dialogs | `quests.ts` `BASE_NPCS`, `QuestUI.tsx` `DialogPanel`, `Player.talkNpc` | Trainers |
| Shops | `economy.ts` `SHOPS`, `Player.shopCommand` | Reagent and recipe vendors |
| Auction house | `auction.ts`, `Realm.auctions`, `room_kv` key `auction:<seed>` | Selling crafted goods |
| Quests | `QuestEvent`, `Objective`, `QuestLog.record` | "Gather N" and "make N" quests |
| Loot tables | `loot.ts` `LOOT_TABLES`, `questDrops.ts` | Recipe scroll sources |

### 2.7 Constraints from the project rules

From `PROJECT_OVERVIEW.md` section 11, and they bind this feature:

- Game rules live in `packages/shared`. The client never owns a rule.
- Simulation takes an injected `rand`. No `Math.random`.
- Network messages and saves are hostile input. Validate and clamp.
- Never put balances in saves.
- Each feature ships with tests.
- A protocol change updates `docs/ACCOUNTS_AND_SAVES.md`.
- Other games are not named in code or docs.

---

## 3. Principles

1. **Additive.** Existing recipes, items, ores and saves keep working. A hero who ignores professions plays the game as before.
2. **Server decides everything.** Skill, recipes known, materials consumed, products made, the dice for skill-ups and quality. The client sends intent and draws results.
3. **Interdependence.** No profession can reach the top alone. Every crafting profession needs at least one thing only a gathering profession (or a boss) provides.
4. **Personal skill, shared world.** Skill belongs to the hero. The world is shared, so contention (two players, one ore vein) must be designed, not left to chance (section 7).
5. **Nothing mints $SOLRIFT.** Professions create Auren and items. They never create tokens, Token Notes, or anything that feeds `payAchievements`. Selling for tokens on the auction house still works, because that is an existing player-to-player market (section 11.4).
6. **Time, not luck, is the cost.** A skill-up chance can fail, but a hero who keeps working always reaches the cap. Rare outcomes (an epic piece) are luck on top of that, never a gate to progress.
7. **Cheap to keep honest.** All numbers live in tunable tables, like `tuning.ts`, so balance changes need no code change.
8. **One data model for both modes.** The code in `Player` also runs the single-player session, so vocations work there too. They are only **enabled** online in survival heroes (decision 11).

---

## 4. The model: slots, skill, ranks, specializations

### 4.1 Professions and slots

- `PRIMARY_SLOTS = 2`. Mining, Herbalism, Skinning, Blacksmithing, Leatherworking, Alchemy, and later Jewelcrafting and Runecraft are **primary**.
- **Secondary** professions (Cooking, Fishing, Field Medic) take no slot. Every hero may learn all three.
- A third primary slot is **not** sold in the token shop (decision 6). It would be a pay-for-power item in a game with a real-money token.
- Slots are **per hero**, not per wallet. A wallet has up to 3 heroes plus the bought hero slots (`maxCharacters`), so a player who wants every trade has to play several heroes and trade between them. That is intended.

### 4.2 Skill and ranks

Skill is an integer 1..300 per profession. A rank is a cap and a requirement:

| Rank | Skill range | Hero level needed | Training fee (Auren) | Where |
|---|---|---|---|---|
| Apprentice | 1 to 75 | 1 | 40 | Dawnwatch |
| Journeyman | 76 to 150 | 10 | 400 | Dawnwatch |
| Expert | 151 to 225 | 20 | 2,500 | Highmarket |
| Master | 226 to 300 | 30 | 10,000 | Greykeep |

Rules:

- Skill cannot rise past the cap of the hero's current rank. At the cap, work gives no skill-ups (the toast says "Your Mining skill needs a Journeyman trainer").
- Training is a one-time purchase per rank per profession. Training Journeyman when the hero is level 9 is refused with the level shown.
- The totals are about 13k Auren per profession for all ranks. For scale: bags cost 40 to 1,600 (`BAG_PRICES`), wings 3,000 or 9,000, and a daily camp check-in pays 60 plus 40 per day up to day 7. All of these are `VOCATION_TUNING` values.
- The skill number shown to the player is `skill / rankCap`, for example `Mining 82 / 150 (Journeyman)`.

### 4.3 Unlearning

- A hero can unlearn a profession from a trainer. It frees the slot.
- **The skill is set to 0** and the rank is lost.
- **The learned recipes stay** in the book, greyed out and unusable until the profession is relearned. This is gentler than a full wipe, because heroes are scarce (3 plus bought slots) and a mistaken pick should not cost weeks.
- Relearning starts at skill 1 and Apprentice. A recipe above the hero's skill shows "Requires Blacksmithing 120".
- Unlearning has a 24 h cooldown per hero, to stop slot-swapping to dodge a crafting commitment inside an auction or order (section 10.4).

### 4.4 Specializations

At Expert (151+) a crafting profession can take **one** specialization from a trainer. It costs 1,000 Auren, and it can be changed for 2,500 Auren. It unlocks that branch's recipes and gives a small procs bonus.

| Profession | Specializations | What they give |
|---|---|---|
| Blacksmithing | **Weaponsmith**, **Armorsmith** | Branch-only master recipes (greatsword and dagger line, or plate and shield line); +10% chance to roll a higher rarity on that branch |
| Leatherworking | **Hunter's Kit**, **Wayfarer's Kit** | Branch-only recipes (crossbow, quiver and light armor, or hide armor and satchel line) |
| Alchemy | **Elixirs**, **Transmutation** | Elixirs: +20% elixir duration, 10% chance of a double batch. Transmutation: transmute cooldown 20 h → 12 h, and 10% double |

Mining, Herbalism, Skinning and the secondary professions have no specialization. They have rank perks (4.5) only.

### 4.5 Rank perks (the passive reward)

Each rank gives a small permanent stat through the existing `StatModifier` path (`ClassState.recompute`), for the **two primary** professions only. They are deliberately small: the real reward is the things one can make.

| Profession | Perk (cumulative per rank) |
|---|---|
| Mining | +1 Vitality point per rank (up to 4) |
| Herbalism | +1 Energy point per rank; herb pickup radius +0.5 block per rank |
| Skinning | +1 Agility point per rank |
| Blacksmithing | +1 Strength point per rank |
| Leatherworking | +1 Agility point per rank |
| Alchemy | +1 Energy point per rank; potion and elixir duration +5% per rank |

These are **attribute points** in the sense of `statPoints.ts` (str, agi, vit, ene), added as free `StatModifier`s, not taken from the 5-per-level pool. One point is worth about +0.5% of its damage type or +0.15 HP, so the full set is worth a few percent at most.

---

## 5. Skill-up math

One pure function, shared by gathering and crafting, in `packages/shared/src/vocations.ts`. It takes an injected `rand` so tests are exact.

### 5.1 Difficulty bands

Every task (a recipe, or a node) has four numbers: `[orange, yellow, green, grey]`.

| Band | Hero skill | Chance of +1 skill |
|---|---|---|
| Orange | below `yellow` | 100% |
| Yellow | `yellow` to below `green` | falls from 100% to 75% |
| Green | `green` to below `grey` | falls from 75% to 25% |
| Grey | `grey` and above | 0% |

Concretely, with `t` = `skill`:

```ts
export function skillUpChance(skill: number, [orange, yellow, green, grey]: Ladder): number {
  if (skill < orange) return 0;                                   // cannot attempt it at all
  if (skill < yellow) return 1;
  if (skill < green) return lerp(1, 0.75, (skill - yellow) / (green - yellow));
  if (skill < grey) return lerp(0.75, 0.25, (skill - green) / (grey - green));
  return 0;
}
```

(The exact curve is a table in `VOCATION_TUNING.skillUp`; the shape above is the default.)

### 5.2 Ladders

- Crafting recipes: `ladder(req) = [req, req + 15, req + 30, req + 45]`.
- Gathering nodes: wider, because there are fewer of them: `[req, req + 25, req + 50, req + 75]`.
- A recipe or node can override its ladder.

### 5.3 What counts as one attempt

- One **craft** (one product, not one stack) rolls once. "Craft all" is a series of casts, so it rolls once per cast. There is no way to get more rolls per second than the cast time allows.
- One **node** (one block broken, one herb picked, one carcass skinned) rolls once.
- A task the hero cannot attempt (`skill < orange`) cannot be started. For a node it simply gives no skill-up and no profession drop, and it shows the requirement.

### 5.4 Pace targets

Numbers to aim at, with tests that print them (section 17):

- Crafting recipes: roughly 1.8 skill-ups per 3 crafts at the middle of a ladder. A full 1 to 300 on a crafting profession is about **450 to 600 crafts**, or about 40 minutes of pure casting, plus gathering the materials (hours). Target total: **15 to 20 hours** with a normal gathering mix.
- Gathering: about **10 to 14 hours** from 1 to 300 on a mixed route, faster with party help.
- No profession needs more than ~110 recipes to be filled in, so every band has several recipes to choose from and the player is never stuck on one expensive recipe.

### 5.5 Gathering yield bonus

A hero with the profession gets, per node:

- `bonusYield(skill) = 0.0008 × skill`, up to +24% chance of **one extra** unit.
- `rareChance(node, skill)`: the rare byproduct (a gem from a crystal, a lucky seed) is 3% at `orange`, rising to 8% at `green`, then flat.

---

## 6. The professions

### 6.1 Overview

| Profession | Kind | Slot | Makes | Needs |
|---|---|---|---|---|
| Mining | Gathering | Primary | Ores, gems, bars, steel | Pickaxe, furnace |
| Herbalism | Gathering | Primary | Herbs | Sickle (optional), hands |
| Skinning | Gathering | Primary | Hides, sinew | Skinning knife |
| Blacksmithing | Crafting | Primary | Weapons, plate armor, shields, whetstones, tools | Mining bars, leather, anvil, furnace |
| Leatherworking | Crafting | Primary | Leather armor, crossbows, quivers, strips | Skinning hides, tanning rack |
| Alchemy | Crafting | Primary | Elixirs, draughts, transmutes | Herbs, minerals, alchemy table |
| Cooking | Secondary | None | Dishes with a "Well Fed" bonus | Fish, meat, herbs, campfire |
| Fishing | Secondary | None | Fish, pearls, lures | Rod |
| Field Medic | Secondary | None | Bandages | Linen (wool, string) |
| Jewelcrafting | Crafting | Primary | Cut gems, rings, necklaces (phase 4) | Mining crystals |
| Runecraft | Crafting | Primary | Staves, wands, orbs, spellbooks, glyph tomes (phase 4) | Herbs, minerals, the Runic Altar |

Each class has gear that **someone** must craft: warriors (greatsword, plate: Blacksmithing), rangers (dagger, crossbow, leather: Blacksmithing and Leatherworking), mages (staff, wand, orb, spellbook: Runecraft). Until Runecraft ships in phase 4, mages rely on drops and shops, and Alchemy and Cooking give them the first bonuses. This gap is noted as a known limitation (section 19, decision 8).

Every recipe table below is a **starting point for tuning**, not a final balance. Recipe names are working names. Result item ids are existing items where one exists (a rolled `armorId(slot, 'iron')` piece, for example) and new ones where not.

### 6.2 Mining

**Role**: dig ore, smelt it into bars and alloys, get gems out of crystals.

**What a miner gets that others do not**

1. **Skill-ups** on the nodes below.
2. **Extra yield and rare byproducts** (5.5) on every ore block.
3. **The World Beyond minerals.** A hero without Mining who breaks `malachite`, `azurite`, `cinnabar_ore`, `sulfur_ore`, `jade` or `crystal_ore` gets only cobble. With Mining at the node's requirement, the block drops its chunk (see below). This is what gives those blocks a purpose.
4. **Smelting recipes** for alloys (they use the existing furnace).

**What nobody loses**: coal, iron, gold, diamond, lapis, redstone and emerald keep dropping exactly what they drop today for every hero. Survival progression to iron tools is untouched (decision 2 asks whether to make them miner-only).

**Nodes**

| Node (block) | Req | Ladder | Drops for a miner | Rare byproduct |
|---|---|---|---|---|
| `COAL_ORE` | 1 | 1/26/51/76 | Coal | |
| `IRON_ORE` | 25 | 25/50/75/100 | Raw iron | |
| `LAPIS_ORE`, `REDSTONE_ORE` | 50 | 50/75/100/125 | As today | |
| `GOLD_ORE` | 75 | 75/100/125/150 | Raw gold | |
| `malachite` | 75 | 75/100/125/150 | Malachite Chunk | |
| `azurite` | 100 | 100/125/150/175 | Azurite Chunk | |
| `sulfur_ore` | 125 | 125/150/175/200 | Brimstone Lump | |
| `cinnabar_ore` | 150 | 150/175/200/225 | Cinnabar Chunk | |
| `EMERALD_ORE` | 150 | 150/175/200/225 | Emerald | |
| `jade` | 175 | 175/200/225/250 | Jade Shard | |
| `DIAMOND_ORE` | 200 | 200/225/250/275 | Diamond | Rough gem (rare) |
| `azure_crystal`, `rose_crystal`, `verdant_crystal`, `amber_crystal` | 225 | 225/250/275/300 | Rough Azure, Rose, Verdant, Amber Gem | |
| `crystal_ore` | 250 | 250/275/300/300 | Crystal Core | Rift Shard (rare) |

(Harvest levels still apply on top: `jade` needs an iron pick, `crystal_ore` needs an iron pick, and so on, because `canHarvest` is unchanged.)

**Recipes** (station: furnace within 5 blocks, unless said):

| Recipe | Req | Mats | Makes |
|---|---|---|---|
| Smelt Steel | 40 | 2 Iron Ingot, 2 Coal | 1 Steel Ingot |
| Smelt Malachite | 75 | 2 Malachite Chunk, 1 Flux | 1 Malachite Bar |
| Smelt Azurite | 100 | 2 Azurite Chunk, 1 Flux | 1 Azure Bar |
| Refine Quicksilver | 150 | 2 Cinnabar Chunk | 1 Quicksilver (used by Alchemy) |
| Auric Steel | 160 | 2 Steel Ingot, 1 Gold Ingot | 1 Auric Steel Ingot |
| Smelt Jadesteel | 190 | 2 Steel Ingot, 2 Jade Shard, 1 Flux | 1 Jadesteel Ingot |
| Smelt Riftsteel | 260 | 2 Jadesteel Ingot, 1 Crystal Core | 1 Riftsteel Ingot |
| Cut Rough Gem | 230 | 1 Rough Gem (any colour) | 1 Polished Gem (until Jewelcrafting exists, gems are sold as is) |
| Prospect | 125 | 5 Raw Iron | 1 Steel-grade Fragment, plus a chance at a Rough Gem. A cooldown-less filler recipe to let skill-up continue with surplus ore |
| Transmute Iron to Gold | 200 | 3 Iron Ingot, 1 Quicksilver | 1 Gold Ingot. **20 h cooldown** (so gold ingot supply is bounded) |

Flux is sold by an Apprentice vendor (6 Auren) and also made from Brimstone Lump, so a miner is never held up.

### 6.3 Herbalism

**Role**: pick herbs. Alchemy's raw material.

**Mechanic.** The herbs are existing plant blocks. A hero with Herbalism who breaks one **gets a herb item in place of the plain drop** (flowers drop themselves, ferns drop nothing, today). A hero without Herbalism picks them exactly as today. Picking a herb removes the block, as normal. Herbs regrow only as the existing plant growth and flora allow, so they are scarce where players crowd. That is one reason Herbalism is worth having an alt for.

| Herb | Source block | Req | Biome / note |
|---|---|---|---|
| Dawnleaf | fern, tall grass | 1 | Everywhere |
| Ember Poppy | rose, poppy | 15 | Meadows |
| Sunpetal | dandelion | 30 | Meadows |
| Bogcap | brown and red mushroom | 45 | Forests, caves |
| Tidekelp | kelp | 60 | Oceans |
| Mirebloom | lily pad | 75 | Swamps |
| Thornberry | sweet berry bush | 90 | Taiga |
| Dune Bloom | cactus | 105 | Deserts |
| Highheather | `heather` | 120 | Beyond highlands |
| Lavender Sprig | `lavender` | 135 | Beyond meadows |
| Glowfrond | `luminous_fern` | 150 | Beyond, luminous forests |
| Glimmerbloom | `glow_bloom` | 170 | Beyond, glowing biomes |
| Moonpetal | `moonpetal` | 190 | Beyond, night biomes |
| Lantern Berry | glow berries (cave vines) | 210 | Caves |
| Riftbloom | **new block** | 250 | Signature realms (Crystal Expanse, Emerald Hollow); needs a flora entry in `beyondFlora.ts` |

(Beyond block names above must be checked against `beyondBlocks.ts` before the table is coded. Where one does not exist the herb takes the nearest plant, so no worldgen change is needed except for the Riftbloom.)

Ladder for herbs: `[req, req + 20, req + 40, req + 60]`.

The Herbalist's Sickle (a tool, made by Blacksmithing, req 20) makes herbs break instantly and gives +10% yield. It is optional.

### 6.4 Skinning

**Role**: turn animal and monster kills into hides, the base of Leatherworking.

**Mechanic: carcasses.** Today mobs drop leather on death. For a hero's kill of a **skinnable** mob:

1. The mob drops, as an item with the killer's ownership and party share (`drops.spawn(..., owner, shareKill(owner))`), a **carcass item** (new ids in 653-699) and its usual non-hide loot.
2. A hero **with Skinning and a Skinning Knife** can right-click the carcass in the bags, or pick it up and use it, to start a 1.5 s skinning cast. This turns it into hides and sinew and rolls a skill-up.
3. A hero **without Skinning** cannot pick the carcass up (the pickup is refused, so it does not clutter the bags). It despawns with the normal drop timer.
4. The plain leather drop stays as today for mobs that dropped it, so a hero without Skinning loses nothing. Skinning gives **more and better** hide.

(Why an item, not a new entity: the drop system already has ownership, party share, despawn and pickup. A new corpse entity would need rendering, network sync and despawn rules. The cost of the item approach is a pickup filter in the drop pickup path, to be checked in `drops.ts`; it is small.)

| Hide | Mob tier (`mobTier.ts` rank) | Skinning req | Examples |
|---|---|---|---|
| Scrap Hide | 1 to 3 | 1 | Rabbit, chicken, zombie, spider |
| Light Hide | 3 to 5 | 25 | Cow, sheep, pig, skeleton |
| Medium Hide | 5 to 7 | 75 | Horse, donkey, mule, llama, creeper |
| Heavy Hide | 7 to 10 | 150 | Enderman, hollow priest |
| Rugged Hide | 10 to 15 | 225 | Hollow King, elites in the Beyond |
| Aurelion Hide | 15+ (boss) | 275 | Aurelion; guaranteed from the Hollow King's chest once a week |

(Ranks come from `mobTier.ts` `RANK`; the table is a draft keyed by rank, to be finished once every mob's rank is listed.)

A skinner also gets **Sinew** (a byproduct, 25%) and, for tiers 3 and up, a small chance of **Bone Shards**, both used in Leatherworking and Blacksmithing.

The Skinning Knife (Blacksmithing, req 15) has durability. It wears 1 per skinned carcass.

### 6.5 Blacksmithing

**Role**: weapons, plate armor, shields, tools and weapon buffs.

Products are existing items (`greatsword`, `dagger`, `armorId(slot, 'iron' | 'diamond')`, the shield) **with a rolled `GearRoll`**: rarity, a level `l` and stats. The base item decides the model and the slot. Steel and Riftsteel pieces reuse the iron and diamond models until art exists (section 15.4).

Rarity ceiling by rank, level band and stations: see 8.4. Recipes below give the **level** of the piece.

| Recipe | Req | Station | Mats | Makes | Lvl |
|---|---|---|---|---|---|
| Iron Dagger | 1 | anvil | 2 Iron Ingot, 1 Stick | Dagger | 3 |
| Iron Greatsword | 10 | anvil | 5 Iron Ingot, 1 Leather | Greatsword | 5 |
| Iron Helm | 20 | anvil | 5 Iron Ingot | Iron helmet | 6 |
| Iron Boots | 25 | anvil | 4 Iron Ingot | Iron boots | 6 |
| Iron Greaves | 35 | anvil | 7 Iron Ingot, 1 Sinew | Iron leggings | 7 |
| Iron Cuirass | 45 | anvil | 8 Iron Ingot, 2 Leather | Iron chestplate | 8 |
| Iron Shield | 55 | anvil | 6 Iron Ingot, 1 Steel Ingot | Shield | 8 |
| Skinning Knife | 15 | anvil | 2 Iron Ingot, 1 Stick | Skinning Knife | |
| Herbalist's Sickle | 20 | anvil | 2 Iron Ingot, 1 Stick | Sickle | |
| Whetstone I | 30 | anvil | 1 Flux, 1 Stone | Whetstone (+damage 30 min) | |
| Steel Dagger | 75 | anvil | 2 Steel Ingot, 1 Leather Strip | Dagger | 10 |
| Steel Greatsword | 85 | anvil | 5 Steel Ingot, 2 Leather Strip | Greatsword | 12 |
| Steel Helm, Boots, Greaves, Cuirass | 90 to 120 | anvil | 4 to 8 Steel Ingot, 1 to 2 Cured Leather | Iron pieces | 10 to 14 |
| Malachite-plated Shield | 110 | anvil | 6 Steel Ingot, 2 Malachite Bar | Shield | 13 |
| Whetstone II | 100 | anvil | 1 Flux, 1 Azure Bar | Whetstone (+more) | |
| Auric Helm to Boots | 160 to 200 | anvil + furnace | 4 to 8 Auric Steel, 2 Cured Leather | Iron pieces | 16 to 21 |
| Jadesteel Greatsword / Dagger (Weaponsmith) | 190 | anvil + furnace | 5 Jadesteel, 2 Hardened Leather | Weapons | 22 |
| Jadesteel Plate set (Armorsmith) | 190 to 225 | anvil + furnace | 5 to 9 Jadesteel, 2 Hardened Leather | Diamond pieces | 22 to 25 |
| Riftsteel Greatsword / Dagger (Weaponsmith) | 260 | anvil + furnace | 6 Riftsteel, 1 Crystal Core, 1 Aurelion Hide | Weapons | 28 to 30 |
| Riftsteel Plate set (Armorsmith) | 250 to 295 | anvil + furnace | 6 to 10 Riftsteel, 1 Crystal Core | Diamond pieces | 27 to 30 |
| Whetstone III | 250 | anvil | 1 Crystal Core | Whetstone (+most) | |

Notes:

- **No Repair Kit.** The Repair Kit is a token-shop item and `repairKit.test.ts` asserts nothing in the game makes it. Blacksmithing does not add a path to it. A smith repairs through the existing anvil rules (`repairMaterial`), which already take ingots.
- **The Hollow King relics** (`hollowKing.ts`) are untouched and stay a boss-only source.

### 6.6 Leatherworking

**Role**: leather and hide armor, crossbows and quivers; the middle step between Skinning and the hero.

| Recipe | Req | Station | Mats | Makes | Lvl |
|---|---|---|---|---|---|
| Cure Leather | 1 | tanning rack | 1 Scrap Hide + 1 Salt | Cured Leather | |
| Cut Leather Strips | 10 | none | 1 Cured Leather | 3 Leather Strips | |
| Leather Cap | 15 | tanning rack | 4 Cured Leather | Leather helmet | 3 |
| Leather Boots | 20 | tanning rack | 3 Cured Leather | Leather boots | 3 |
| Leather Leggings | 30 | tanning rack | 5 Cured Leather, 1 Sinew | Leather leggings | 4 |
| Leather Vest | 40 | tanning rack | 6 Cured Leather, 1 Sinew | Leather chestplate | 5 |
| Light-hide set (4 recipes) | 50 to 90 | tanning rack | Light Hide based | Leather pieces | 6 to 9 |
| Hunter's Crossbow | 70 | tanning rack | 4 Leather Strips, 2 Iron Ingot, 1 String | Crossbow | 9 |
| Harden Leather | 75 | tanning rack | 2 Medium Hide + 1 Salt | Hardened Leather | |
| Medium-hide set (4) | 100 to 140 | tanning rack | Medium Hide based | Leather pieces | 11 to 15 |
| Heavy-hide set (4) | 160 to 200 | tanning rack | Heavy Hide + Hardened Leather | Leather pieces | 16 to 22 |
| Wayfarer / Hunter specialization lines (6) | 190 to 250 | tanning rack | Heavy and Rugged Hide | Leather pieces and quivers | 20 to 26 |
| Rugged set (4) | 235 to 275 | tanning rack | Rugged Hide + Riftsteel Rivet | Leather pieces | 26 to 29 |
| Aurelion set (4) | 280 to 295 | tanning rack | Aurelion Hide + Crystal Core | Leather pieces | 30 |

Armor kits (a permanent stat sewn onto a piece, using a new `GearRoll.k` field) are deferred to phase 4. A quiver (off-hand, ranger) is deferred with them.

### 6.7 Alchemy

**Role**: elixirs, draughts and transmutes.

**Not the potions in the token shop.** The 12 potion effects (`speed`, `healing`, `antidote`, `fire`, `water`, `night`, `stoneskin`, `leaping`, `mining`, `wisdom`, `regen`, `jewels`) are token-shop items (`token.ts` `SKU_POTION`, prices in `DEFAULT_POTION_PRICES`). If Alchemy brewed them, it would sink token sales. So Alchemy makes **new items**:

- **Draughts** (instant): Healing Draught and Focus Draught (restores class resource). Own cooldown group (30 s), separate from the potion `HEAL_COOLDOWN`.
- **Elixirs** (60 minutes, stats): one **Battle** elixir and one **Guardian** elixir active at once. A new elixir of the same group replaces the old one. They apply `StatModifier`s through the same path as gear.
- **Transmutes** (cooldown recipes): turn one material into another. 20 h cooldown per recipe per hero.

Decision 4 asks whether Alchemy may also brew the existing potion effects in a weaker form.

| Recipe | Req | Station | Mats | Makes |
|---|---|---|---|---|
| Minor Healing Draught | 1 | alchemy table | 2 Dawnleaf, 1 Bottle | Heals 8 HP |
| Minor Focus Draught | 15 | alchemy table | 2 Sunpetal, 1 Bottle | Restores 20 resource |
| Healing Draught | 40 | alchemy table | 2 Ember Poppy, 1 Dawnleaf, 1 Bottle | Heals 16 HP |
| Elixir of Might I | 50 | alchemy table | 2 Bogcap, 1 Sunpetal, 1 Bottle | +Might, 60 min |
| Elixir of Ward I | 60 | alchemy table | 2 Tidekelp, 1 Bogcap, 1 Bottle | +Ward, 60 min |
| Lesser Healing Draught | 75 | alchemy table | 2 Mirebloom, 1 Ember Poppy, 1 Bottle | Heals 26 HP |
| Elixir of Aim I | 80 | alchemy table | 2 Thornberry, 1 Sunpetal, 1 Bottle | +Aim, 60 min |
| Elixir of Arcane I | 90 | alchemy table | 2 Dune Bloom, 1 Mirebloom, 1 Bottle | +Arcane, 60 min |
| Elixir of Vigor | 100 | alchemy table | 2 Highheather, 1 Thornberry, 1 Bottle | +Vitality, 60 min |
| Greater Healing Draught | 120 | alchemy table | 2 Lavender Sprig, 1 Mirebloom, 1 Bottle | Heals 38 HP |
| Transmute Iron to Gold | 125 | alchemy table | 3 Iron Ingot, 1 Quicksilver | Gold Ingot (**20 h cooldown**) |
| Elixir of Might II / Ward II / Aim II / Arcane II | 130 to 170 | alchemy table | Beyond herbs | Stronger versions |
| Elixir of Haste | 160 | alchemy table | 2 Glowfrond, 1 Quicksilver, 1 Bottle | +Haste, 60 min |
| Superior Healing Draught | 180 | alchemy table | 2 Glimmerbloom, 1 Lavender Sprig, 1 Bottle | Heals 52 HP |
| Transmute Crystal | 200 | alchemy table | 3 Rough Gem (any), 1 Quicksilver | 1 Rough Gem of a chosen colour (**20 h cooldown**) |
| Elixir III set | 200 to 240 | alchemy table | Moonpetal, Lantern Berry | Strongest versions |
| Flask of the Rift | 250 | alchemy table | 1 Riftbloom, 1 Crystal Core, 1 Bottle | A 2-hour elixir that fills both elixir groups and **survives death** |
| Master's Transmute | 270 | alchemy table | 1 Riftsteel Ingot | 1 Crystal Core (**72 h cooldown**) |

The Elixir numbers are in stat points of the existing `StatModifier` type. They are tuned so that **two elixirs together are worth about one Uncommon piece** of the same level, and a flask is worth a Rare piece. That keeps them useful and not mandatory.

Heal values are given against a hero's HP: a level-30 warrior has about 45 HP, a mage about 30 (`CLASS_BALANCE`, `LEVEL_SCALING.health = 0.6` per level), so a Superior draught heals more than half of a mage's bar.

### 6.8 Secondary professions

**Cooking** (campfire or furnace). Dishes from meat, fish and herbs with a **Well Fed** bonus: +stat for 30 minutes, one at a time, lost on death. It is separate from hunger. The existing hunger values and campfire stay as they are.

| Recipe | Req | Mats | Makes |
|---|---|---|---|
| Roast Herbed Meat | 1 | 1 Raw Meat, 1 Dawnleaf | Well Fed: +Vitality (small) |
| Smoked Fish | 15 | 1 Cod or Salmon, 1 Salt | Well Fed: +Ward |
| Berry Tart | 40 | 2 Thornberry, 1 Wheat, 1 Egg | Well Fed: +Haste |
| Hearty Stew | 75 | 1 Meat, 1 Bogcap, 1 Potato | Well Fed: +Might |
| Sea Chowder | 110 | 1 Salmon, 1 Tidekelp, 1 Bowl | Well Fed: +Focus |
| Spiced Roast | 150 | 1 Meat, 1 Dune Bloom | Well Fed: +Aim |
| Glowfrond Pasta | 190 | 1 Glowfrond, 1 Wheat, 1 Egg | Well Fed: +Arcane |
| Feast (shared) | 250 | 4 of the above, 1 Cake | A table block: **everyone within 8 blocks** gets Well Fed for 60 min (10 min lifetime) |

**Fishing**. A secondary profession on top of the rod that exists. Skill rises per catch. It changes `rollCatch` (`fishing.ts`): skill adds to `luck` and unlocks the species and treasure of the bands below. A species the hero has not the skill for is replaced by a lower one, so skill never wastes a catch.

| Skill | Adds to the catch table |
|---|---|
| 1 | Cod, salmon, junk |
| 75 | Pufferfish more often; pearls (an Alchemy and Jewelcrafting reagent) |
| 150 | Treasure chance doubled; a sealed crate (loot roll) |
| 225 | Rare "Rift Carp" and "Deep Eel", Cooking-only |
| 300 | A very small chance of a recipe scroll |

Two crafts under Fishing: the **Lure** (Lure enchant equivalent, 5 minutes) and the **Net Float**.

**Field Medic**. Bandages, healing over time, and the way a hero heals a friend.

| Recipe | Req | Mats | Makes |
|---|---|---|---|
| Linen Bandage | 1 | 2 Wool or 3 String | Heals 10 over 6 s, channel, 60 s "Recently Bandaged" |
| Heavy Bandage | 60 | 3 Linen, 1 Dawnleaf | Heals 24 over 6 s |
| Herbal Bandage | 130 | 3 Linen, 1 Sunpetal | Heals 38 over 6 s, cleanses poison |
| Riftcloth Bandage | 220 | 3 Linen, 1 Glimmerbloom | Heals 55 over 6 s |

A bandage can be used on **a party member** in range. The "Recently Bandaged" lock is per target, 60 s. A hit on the healer or the patient interrupts it.

---

## 7. Gathering in a shared world

### 7.1 The contention problem

Ore blocks and plants are **world blocks**. When one hero breaks one, it is gone for everyone until the world regenerates it (it does not, outside plant growth). In a world with up to 120 players this has three consequences:

1. Popular veins empty quickly.
2. A hero can be pushed out of progression by crowding.
3. A griefer can strip a spot just to deny it.

### 7.2 What the design does about it

- **Wide supply.** Overworld ore density is unchanged, and the Beyond minerals appear across 110 biomes and five cave kinds, so most of the world is a mining ground. Herbs are plants and spread across every biome.
- **Party share.** The profession bonus drops (extra yield, byproducts) spawn with `owner` set to the gatherer and `share` set by `shareKill(owner)`. Party members within range may pick them up. The base block drop follows existing rules.
- **No-gate gathering for the base materials.** Because the base ores keep dropping for everyone (6.2), a crowded vein does not lock a hero out of iron.
- **Protection.** Dawnwatch, outposts and vaults are protected, so no profession node is placed there, and no one can farm skill at the hub.
- **Personal resource nodes: a later option.** If crowding turns out to be a real problem, phase 5 adds **personal nodes**: a server-side list of "rich veins" that respawn per hero, so two heroes can both harvest the same vein. This needs a new placeholder prop and per-hero state, so it is deliberately not in the first build.

### 7.3 The gather hook

`Player.breakBlock` (`player.ts`, around line 1497) does these steps today: build the tool's enchants, spawn the drops (`blockDrops`), award XP orbs, wear the tool, count exhaustion, emit `questEvent({t:'mine'})`. The vocation step goes **after the block is confirmed breakable and before the drops spawn**:

```ts
// in Player.breakBlock, once the block is known to break
const gather = this.vocations.onBreak(blockId, this.rand);     // pure: { skillUp?, extra: ItemStack[], replace?: ItemStack[], blocked?: string }
if (gather.replace) drops = gather.replace;                     // Beyond mineral: chunk instead of cobble
if (gather.extra.length) for (const s of gather.extra) this.dropShared(s);   // owner + party share
if (gather.skillUp) this.emit({ t: 'vocUp', id: gather.skillUp.id, skill: gather.skillUp.skill });
this.questEvent({ t: 'gather', vocation: ..., item: ... });
```

`onBreak` is a single `Map<blockId, GatherNode>` lookup: O(1), no scan, and it costs nothing for a block that is not a node. `VocationBook` has no reference to `Player`; it gets the block id and the `rand`, and returns what to do. The same function runs on the single-player session.

When the hero has not the skill, `onBreak` returns `blocked: 'Requires Mining 75'` and the Beyond mineral gives only its stone, with a short toast. The break itself is **not** refused, so a pickaxe does not get stuck on a block.

### 7.4 Tooltips and aiming

The crosshair target tooltip (the one that shows a block name) gains a second line for nodes: `Mining 75 (you have 40)` in red, green when the hero can gather it, grey when it will give no skill. It is built from `GatherNode` plus the hero's skill, in the client, from data the server already sent in `vocView` (the skill table), so it needs no new message.

---

## 8. Crafting: stations, casts, quality, signatures

### 8.1 Stations

A recipe names one station. The server checks, **at the start and each second of the cast**, that a matching block is within 5 blocks of the hero, in an unobstructed line.

| Station | Block | Exists today | Used by |
|---|---|---|---|
| None | (anywhere) | yes | Cutting strips, bandages, simple prep |
| Furnace | `B.FURNACE` | yes | Smelting alloys, Cooking (as campfire) |
| Anvil | `ANVIL`, chipped, damaged | yes | Blacksmithing |
| Campfire | `campfire` | yes | Cooking |
| Runic Altar | `B.ENCHANTING_TABLE` | yes | Runecraft (phase 4) |
| **Tanning Rack** | new block | no | Leatherworking |
| **Alchemy Table** | new block | no | Alchemy |

(New blocks use ids 3204 and up. See section 15.2.)

**Where stations are.** Dawnwatch and the outposts are protected, so heroes cannot build there. The stations in the hub are therefore **pre-placed** by `adventure.ts` in the market stalls and workshops (the free stalls at the south-east market square, x 11..15 and 26..30, z 11..13, and x 11..15, z 17..19, plus `WORKSHOPS` in `outposts.ts`). A hero can also **craft the stations** (grid recipes, cheap) and place them on their own claimed land (`LAND.md`), so a land owner has a home workshop. This ties professions to the land system without any new rule: a station that is placed is an ordinary block.

A station block that is broken during a cast cancels the cast. The check runs every 20 ticks.

### 8.2 The cast

A craft is a **cast**: the hero stands near the station while a bar fills. It is the same pattern as the forge and the banking cast, and it reuses the client bar.

- `seconds` per recipe: 1.5 s for simple prep, up to 8 s for a master piece. It is data on the recipe, not a constant.
- **Cancelled by**: moving more than 1.5 blocks from where the cast began (the same limit as banking), taking damage, opening another window, or the station leaving range.
- **Cannot start** within 5 s of combat. (Banking uses a longer 10 s fight lock; crafting is lighter.)
- A cast checks **before** starting that the materials are there and the product fits (`canFit`, as `shopCommand` does). A failed check refuses the cast with a message and consumes nothing.
- Materials are **consumed when the cast completes**, and the product is placed **in the same server step**. A cancel consumes nothing. No state exists where materials are gone and the product is not made.
- `n` crafts are queued: the client sends `{t:'voc', a:'craft', recipe, n}` with `n` 1..20 and the server runs them one after another, re-checking everything at each start. The queue stops at the first failure.
- The server rolls the skill-up and the quality **at completion**, with `Player.rand()`.

### 8.3 What a recipe can produce

```ts
type Product =
  | { kind: 'item'; item: number; count: number }                      // dishes, bars, bandages
  | { kind: 'gear'; base: number; level: number; classId?: ClassId; grade: 'fine' | 'masterwork' | 'plain' }
  | { kind: 'choice'; options: Product[] };                            // transmute to a chosen colour
```

`gear` products go through `gearStack(base, level, rarity, cls, rand)` with a rarity from 8.4, so they reuse stat rolling, `canRollGear`, the tooltip and the serializer unchanged.

### 8.4 Quality: how rarity comes out of a craft

Existing rarities are 1 Uncommon, 2 Rare, 3 Epic. A new craft produces:

- **Plain (r = 0)** is the grid result: not a vocation product.
- A vocation `gear` product is **at least Uncommon**.
- The chance of each rarity comes from the **grade** of the recipe and the **margin**: `margin = clamp((skill - orange) / (grey - orange), 0, 1)`.

Rarity weights `[Uncommon, Rare, Epic]` by grade, from a recipe at its orange to one at grey:

| Grade | At margin 0 | At margin 1 | Notes |
|---|---|---|---|
| Standard | `[92, 8, 0]` | `[62, 36, 2]` | Apprentice and Journeyman recipes |
| Fine | `[70, 28, 2]` | `[30, 58, 12]` | Expert recipes and the specialization lines |
| Masterwork | `[0, 80, 20]` | `[0, 55, 45]` | Master recipes; need a rare reagent in the mats (a Crystal Core, an Aurelion Hide) |

- A branch **specialization** adds 10% of the Uncommon weight to Rare and 5% of the Rare weight to Epic for that branch.
- **No grade yields an Epic from an Apprentice or Journeyman recipe.** The weight tables above are the only source of Epic crafts, so the supply of Epic pieces is bounded by Crystal Cores and Aurelion Hide, which come from the hardest content.
- The rolled **stats** are the existing `rollGear` result (class pool, `slotWeight`, `power`). The level comes from the recipe, not from the hero's.
- A hero picks the **class** when it matters: a recipe with `classId` fixed produces a class-bound item (a Warrior's Cuirass), one without produces a piece anyone can wear.
- A new optional **Catalyst** reagent (phase 4) lets the crafter pick the primary stat.

Crafted gear is **tradeable and sellable**, and unlike drops it can be resold for a profit (section 11).

### 8.5 Procs

- **Inspiration**: 5% (Master 8%) chance that a craft yields **one extra** product. Not on gear.
- **Cooldown recipes** (transmutes) have their next-use time saved as an absolute server timestamp (`until`).

### 8.6 The maker's mark

A crafted piece of gear carries the **maker's name**: `meta.m` in the serialized stack and `m?: string` on the `ItemStack`. It shows as "Crafted by Aldric" at the bottom of the tooltip.

- It exists so players can build a reputation and so a buyer on the auction house can find a smith they trust.
- It is **only** on gear (not stackable), so it never prevents stacking. `canMerge` needs no change for gear. It is not added to stackable products.
- It is clipped to the 24 characters of a hero name and sanitized like `name`.
- The wire form of an inventory (`InventoryView` in `netProtocol.ts`) and `serializeStack` must both carry it. The exact slot encoding must be checked before coding; if the wire stack has no room, the mark rides in `meta` like `n`.

---

## 9. Learning: trainers, recipes, scrolls

### 9.1 Trainers

Trainers are **NPCs with a dialog window**, built exactly like a merchant: an `NpcDef` in `BASE_NPCS` (`quests.ts`) with a station (`npcStations()` in `adventure.ts`) and a window keyed by NPC id.

| Where | Teaches | Why there |
|---|---|---|
| Dawnwatch market square | Apprentice and Journeyman, every profession (8 NPCs; the three secondary can share one) | The hub, level 1 to 10 |
| Highmarket (level 11 to 13) | Expert rank, specializations | A trade town. It already has three NPCs (thessaly, vael, ivo) |
| Greykeep (level 13 to 16) | Master rank | The far outpost, so the last rank is a journey |

The trainer window has: the hero's two main professions with skill bars and ranks, the **Learn**, **Train rank** and **Unlearn** buttons with prices, the list of recipes the trainer sells, and a hint when a rank needs a higher hero level.

A trainer is also a **vendor** (`SHOPS`): reagents (Flux, Salt, Bottles, Thread), the Apprentice tools, and the trainer-taught recipes are in the `recipes` list, not as items. Trainers sell **no** materials above the Apprentice tier, so gold cannot buy skill (11.2).

### 9.2 Where a recipe comes from

| Source | Share of recipes | How it works |
|---|---|---|
| **Trainer** | about 45% | Pay Auren (`price = 8 × req`), needs the rank. Taught instantly |
| **Recipe scroll** | about 25% | An item. Right-click to learn it; it is consumed. Tradeable until learned |
| **Quest reward** | about 10% | Profession quests (9.4) and a few story quests |
| **Boss and dungeon drop** | about 10% | A guaranteed scroll from the Hollow King (once per week per hero) and chances in dungeon, temple and relic chests |
| **Discovery** | about 5% | Skill-ups on a recipe sometimes reveal a hidden recipe of the same profession |
| **Specialization** | about 5% | Branch recipes |

A **scroll** is a new item per scroll-sourced recipe (ids 880 to 939). A new `ItemUse` `'recipe_scroll'` calls `Player.useRecipeScroll(slot)`, which checks the profession is known and the rank and skill are enough, adds the recipe to the book, consumes the scroll and emits `{t:'vocLearn'}`. A scroll for a profession the hero does not have, or with too little skill, is **not** consumed.

### 9.3 The book

`VocationBook` holds the learned recipe ids. The server **only** crafts a recipe in the book. The client's list is a view of it (`vocView`).

### 9.4 Daily work orders

A small daily loop, so there is always something to do:

- One order per profession per UTC day, rolled deterministically from the day number (the same approach as `bountiesOn(day)` in `bounties.ts`), so the server needs no clock state: "Bring 10 Iron Ingots", "Make 3 Healing Draughts", "Gather 20 Dawnleaf".
- It is turned in at the trainer. It pays **Auren and a guaranteed skill-up** (when below the grey band), never tokens.
- The order book (`VocationBook.daily`) is separate from `BountyBook`. Adding a profession stat to `BountyStat` would make profession work pay tokens through `TokenService.rewardBounty`, so it is **not** done (principle 5).
- The Auren payout is capped by day (a few hundred per hero), so it cannot grow into an income source.

---

## 10. Multiplayer: what changes when other people are watching

### 10.1 Shared stations and crowds

- Several heroes may use the same station at once. A station has no occupancy. The 5-block range is the limit, and the server tick is the only cost.
- A cast is **visible**: the hero stays still with a short action animation, and other players see a cast indicator (a small bar over the head, drawn by `PlayerFrame` or the name tag) and hear the station sound. This makes crafting hubs look alive. The cast itself is not broadcast every tick: start, end and cancel are events to nearby players. The snapshot only needs one small field (`cast: recipeId | 0`) for players within the snapshot radius.

### 10.2 Trading and the auction house

Professions use the markets that exist:

- **Direct trade** (`playerTrade.ts`, 6 slots, both accept): crafted items and materials trade as ordinary items. Gear carries its roll and maker's mark in the trade, which is atomic. Nothing to add.
- **Auction house** (`auction.ts`): listing deposit 15% (lost if unsold), 5% cut, max 30 listings, Auren or $SOLRIFT price. Nothing to add in code; materials are searchable by name as any item. The market page (`MarketPage.tsx`) shows them too.
- **Mail** (`maxMail 60`) is how a buyer or a customer gets an order back.

### 10.3 Crafting orders (phase 5)

A player with no profession can **request** an item and a crafter can **fill** it:

- A **board** NPC (Dawnwatch). A customer posts: item, quantity, optional materials they supply, and an Auren reward.
- The reward is **held in escrow** when posted (taken from the purse, written to the order, shown as spent). When a crafter delivers the item at the board, the server moves the item to the customer's mail and the reward to the crafter's purse, minus a 5% fee.
- An unfilled order expires after 48 h and refunds the customer in full.
- Orders are stored as `room_kv` key `orders:<seed>`, like `auction:<seed>`, with the same single-writer rule (the room), and a `kv` write in the same batch (`setJsonBatch`) as the purse change, so a crash cannot lose the escrow.
- Limit: 5 open orders per hero.

### 10.4 Commitments and slot swapping

A pending order or listing for a profession's product does not depend on the seller's profession, so unlearning does not break anything in flight. The 24 h unlearn cooldown (4.3) only prevents flipping a slot for every market opportunity.

### 10.5 Parties and guilds

- **Party share** of bonus gather drops (7.2).
- **Bandages** can target a party member (6.8).
- **Feast** table gives Well Fed to everyone near it (6.8).
- **Guild**: phase 5. Guild members can post a **guild order** visible to guild members only (the `GUILD_COST` guild registry already exists). A guild with a land claim can place stations on it, and the stations work for guild members only if the claim allows it (the existing `claim_permissions`). No new guild rule is needed.
- **Chat links**: a recipe or a crafted piece can be shown in chat. It needs a chat message form that carries an item stack, which is a protocol change, so it is phase 5.

### 10.6 Who sees what

- A hero's skills are visible to others through the **inspect** window (`inspect` message): profession names, ranks and skill. The skill numbers are not private.
- Hero nameplates are not changed.

### 10.7 Anti-grief

- A cast cannot be interrupted by another hero except by hurting them (duels and PvP rules are as today).
- Stations are not claimable, so nobody can "own" the hub anvil.
- Bonus gather drops are ownership-protected for a short window (the existing drop-owner timer), so a passer-by cannot snipe a miner's extra yield.
- Carcasses are owned by the killer and the party (6.4), so a skinner cannot be skinned out of a kill. After the owner window anyone with the profession can skin them (the same window as loot).

---

## 11. Economy

### 11.1 Sources and sinks

Auren sources a profession adds:

| Source | Size |
|---|---|
| Daily work orders | A few hundred a day, capped |
| NPC buy price of materials | Low floors (11.3) |
| Sale of crafted goods to NPCs | Low, below the material cost (so it is never profitable to craft for the NPC) |

Auren sinks:

| Sink | Size |
|---|---|
| Training | 40, 400, 2,500, 10,000 per profession (about 13k) |
| Specialization | 1,000 and 2,500 to change |
| Trainer recipes | `8 × req` each; about 45% of ~110 recipes |
| Reagent vendors | Flux, Salt, Bottles, Thread: pennies, but they are used up by every craft |
| Auction house deposit (15% of the sell value, lost if unsold) and the 5% cut | Existing |
| Crafting-order fee | 5% |
| Station crafting (cheap) | Small |
| Death does not cost Auren | Unchanged |

The aim is that professions are a **net sink of Auren in total** (training and recipes alone take thousands), with the player-to-player market moving the rest.

### 11.2 No buying skill

- Trainers sell Apprentice reagents only. They do not sell ores above coal and iron, any herb, or any hide.
- Higher-tier materials only come from gathering or from other players. A hero with gold can buy materials from a miner but not from a shop, which is the purpose.

### 11.3 Price anchors

New materials get `SELL` entries in `economy.ts` so the NPC buy price is a floor and the auction price is not zero:

| Class | NPC buy price |
|---|---|
| Common herb or hide | 1 to 3 Auren |
| Ore chunk or alloy bar | 4 to 20 Auren |
| Rare reagent (Crystal Core, Aurelion Hide) | 80 Auren |
| Crafted gear (any grade) | **much lower than** the cheapest use of the materials, so NPC sale is never the best option |

Elixirs and draughts cost 5 to 30 Auren of herbs. An elixir that is worth about an Uncommon piece in a fight would sell for more than that on the auction, so crafting is profitable if the market wants it. No fixed price is set by the code.

### 11.4 $SOLRIFT

Professions are an **Auren system** in this version.

- No profession work, skill, recipe or item pays $SOLRIFT. `payAchievements`, `rewardBounty`, `noteDrops`, Token Notes and `TokenService` are **not changed**.
- Achievements for professions go on a **new board** `'craft'` that never pays (as the isle board does). The realm board pays tokens in the `ACH_TIERS` (bronze 5 up to mythic 120) through the server, so a realm achievement would mint tokens from botting.
- **The auction house already lists in $SOLRIFT** (when `TOKEN_MINT` is set; it is not set on the droplet today). So a crafter can sell a piece for tokens to another player, and the fee goes through the existing path. That is a player market and it needs no profession code. It does raise the stake of botting (section 16).
- The token shop keeps selling potions, Repair Kits, mounts, outfits and satchels. Nothing in this document makes any of them craftable (decisions 4 and 6).

---

## 12. The player's journey, level 1 to 30

An example path, to check the pacing makes sense. The hero is a ranger who takes Skinning and Leatherworking, and Cooking.

| Level | What happens |
|---|---|
| 1 to 3 | Leaves the tutorial and arrives in Dawnwatch. The trainer ("Master Orrin") teaches **Skinning** and **Leatherworking** at Apprentice for 80 Auren. A quest gives a Skinning Knife. Skins rabbits and chickens (Scrap Hide, skill 1). First Cure Leather, then a Leather Cap (skill 15) |
| 3 to 8 | Hunts cows and skeletons, Light Hide at skill 25. Crafts leather vest and set pieces at Uncommon, wears them. Sells extra Cured Leather. Learns Cooking at the campfire, cooks Smoked Fish. A Dawnwatch blacksmith (another player) wants Leather Strips and pays for a stack |
| 10 | Pays 400 Auren and trains **Journeyman** (levels 10). Hunts horses and llamas for Medium Hide. Can craft a Hunter's Crossbow (skill 70) for himself |
| 10 to 19 | Goes to the outposts. Buys Steel Ingots from a miner for Hardened Leather in exchange. Crafts Rare pieces. Unlocks Expert once level 20 is reached |
| 20 | **Expert** at Highmarket for 2,500 Auren. Takes the **Hunter's Kit** specialization (1,000) |
| 20 to 29 | Heavy and Rugged Hide in the Beyond and the Hollow Deep. Hollow King drops a Master scroll. Crafts Fine pieces with a 10 to 25% Epic chance on the Rugged set |
| 30 | **Master** at Greykeep for 10,000. Crafts the Aurelion set with a Crystal Core bought on the auction house. Sells his masterwork pieces with his name on them |

A level-30 hero with two primary professions at 300 has put roughly 25 to 40 hours into them, which matches the targets in 5.4.

---

## 13. Technical design

### 13.1 Module layout (packages/shared/src)

New files. Each has its test next to it.

| File | Contents |
|---|---|
| `vocations.ts` | `VocationId`, `VOCATIONS` table (name, kind, slot), `RANKS`, `VOCATION_TUNING`, `skillUpChance`, `ladder`, `rankFor`, `bonusYield`, `rarityWeights`. Pure. No imports from `player.ts` or `realm.ts` |
| `vocationRecipes.ts` | `VocationRecipe` type, `VOCATION_RECIPES` (the table), `recipeById`, `recipesFor(vocation)`, `canMake(book, recipe, have)` |
| `vocationNodes.ts` | `GatherNode` type, `NODES: Map<blockId, GatherNode>`, `nodeFor(blockId)`, `herbFor(blockId)`, hide table by mob tier |
| `vocationItems.ts` | The id constants (`V.STEEL_INGOT`, ...) and `add()` calls of the new items. Imported by `items.ts` |
| `vocationBook.ts` | `VocationBook`: known professions, skill, rank, spec, recipe set, cooldowns, daily orders. `onBreak`, `onSkin`, `onCraft`, `learn`, `train`, `unlearn`, `spec`, `view()`, `toJSON()`, `loadJSON()` |
| `vocationCraft.ts` | `planCraft(book, recipe, haveFn, rand)`: pure result, `{ consume, produce, skillUp?, inspiration? }`. `Player` applies it |

`VocationBook` follows the shape of `AchievementBook` and `QuestLog`: state class, own `loadJSON` that clamps everything, `toJSON` that writes only non-default values.

### 13.2 Data types

```ts
export const VOCATION_IDS = ['mining', 'herbalism', 'skinning', 'blacksmithing',
  'leatherworking', 'alchemy', 'cooking', 'fishing', 'fieldmedic'] as const;   // append-only: saves store the index
export type VocationId = (typeof VOCATION_IDS)[number];

export type Station = 'none' | 'furnace' | 'anvil' | 'campfire' | 'tanning_rack' | 'alchemy_table' | 'altar';
export type Ladder = readonly [orange: number, yellow: number, green: number, grey: number];
export type LearnFrom = 'trainer' | 'scroll' | 'quest' | 'drop' | 'discovery' | { spec: string };

export interface VocationRecipe {
  id: number;                     // stable, append-only: saved in the book
  vocation: VocationId;
  name: string;
  req: number;                    // = ladder[0]
  ladder?: Ladder;                // default ladder(req)
  station: Station;
  seconds: number;                // cast time
  mats: readonly { item: number; count: number }[];
  product: Product;               // see 8.3
  from: LearnFrom;
  price?: number;                 // trainer price, default 8 * req
  spec?: string;                  // branch
  cooldownHours?: number;         // transmutes
  grade?: 'standard' | 'fine' | 'masterwork';
}

export interface GatherNode {
  vocation: VocationId;
  block: number;
  req: number;
  ladder?: Ladder;
  yields: readonly { item: number; min: number; max: number }[];   // what a skilled hero gets in place of the plain drop
  rare?: { item: number; chance: number };
  replaces?: boolean;                                              // Beyond mineral: nothing without the skill
}
```

### 13.3 What is saved

New optional key on `PlayerSave` (`save.ts`):

```ts
voc?: {
  v: 1;
  k: [vocationIndex: number, skill: number, spec?: number][];     // known professions
  r: number[];                                                     // learned recipe ids
  cd?: [recipeId: number, untilMs: number][];                      // cooldowns
  d?: { day: number; done: number[] };                             // daily orders (UTC day)
};
```

The pattern is the one in `docs/ACCOUNTS_AND_SAVES.md` and the research of `save.ts`:

1. Add `voc?: unknown` to `PlayerSave`.
2. Add `...(isObject(raw.voc) ? { voc: raw.voc } : {})` to `parsePlayerSave`.
3. `Player.savePlayer` writes it only when the hero knows a profession.
4. `Player.loadPlayer` calls `VocationBook.loadJSON`, which clamps every field: skill 1..300 and not above the rank cap, rank from `skill`, unknown ids dropped, the recipe list de-duplicated and capped at 512, cooldowns capped at 30 days ahead, the day clamped to today.
5. A test in `save.test.ts` and a room test that opens a save from before vocations (as `classRoom.test.ts` does for classes).

Per **hero**, not per wallet. No wallet record is needed. There are **no balances** in the save.

**Rollback caution.** `parsePlayerSave` is a whitelist copy. If the server is rolled back to a version without `voc`, the next autosave drops the key and the hero's professions are lost. Keep a pre-deploy backup of `solrift.db` (already the rule for deploys), and do not roll back a server with professions live without restoring from it.

### 13.4 Protocol

All in `sessionProtocol.ts`. Commands pass through `room.ts` to `Player.apply` unchanged, so the server room needs no code (`runQueue` calls `p.apply(item.c)`). The per-hero command bucket (`CMD_RATE = 40/s`, burst 60) and `MAX_QUEUE = 240` already cap spam.

**Client to server** (one command, `t:'voc'`):

```ts
| { t: 'voc'; a: 'learn'; id: number }                        // a profession, from the open trainer dialog
| { t: 'voc'; a: 'train'; id: number }                        // next rank
| { t: 'voc'; a: 'unlearn'; id: number }
| { t: 'voc'; a: 'spec'; id: number; spec: number }
| { t: 'voc'; a: 'recipe'; id: number }                       // learn a trainer recipe
| { t: 'voc'; a: 'craft'; recipe: number; n: number }         // n 1..20
| { t: 'voc'; a: 'cancel' }
| { t: 'voc'; a: 'order'; i: number }                         // turn in a daily order
```

`parseSessionMessage` validates each branch: integers only, ranges (`id` 0..31, `recipe` 0..4095 in the vocation id space, `n` 1..20, `spec` 0..7). A malformed one returns `null`, which the room counts as an invalid message (strike 5).

**Server to client events** (`SessionEvent`):

```ts
| { t: 'voc'; view: VocationView }                            // the full book view, on join and after a change
| { t: 'vocCast'; recipe: number; total: number; left: number; end?: 'done' | 'cancel' | 'fail'; reason?: string }
| { t: 'vocUp'; id: number; skill: number }                   // skill-up toast
| { t: 'vocLearn'; recipe: number }                           // recipe learned toast
| { t: 'vocNode'; ... }                                       // none: nodes are in the static table
```

`VocationView` holds: for each known profession its skill, rank, rank cap, spec; the learned recipes; cooldown remaining; and the day's orders. It is small (a few hundred bytes) and is only sent when it changes, using the same JSON dedupe as `satchelTick` does.

**Snapshot.** One optional field per nearby player, `cast?: number` (the recipe id being cast), so other players can show an indicator. It is sent only for players within the snapshot radius that are casting.

**Static data** (the recipe table, the node table) is **not** sent. Client and server share the same `packages/shared` module, so the client builds its recipe list locally and only the hero's own state (`VocationView`) comes from the server. If the client and server versions differ, `VOC_DATA_VERSION` in `VocationView` makes the client show a "please reload" notice rather than a wrong recipe list.

### 13.5 Server logic in `Player`

- `vocations: VocationBook` field. `savePlayer` and `loadPlayer` as 13.3.
- `case 'voc'` in `Player.apply`, split into `vocCommand(c)` (like `questCommand`, `shopCommand`, `auctionCommand`).
  - `learn`, `train`, `unlearn`, `spec`, `recipe`, `order` need the **trainer dialog open** and the trainer for that profession in range (`DIALOG_RANGE = 7`, `dialogNpc`).
  - `craft` needs the station check and the product to fit.
- Cast state: `private vocCast: { recipe, left, total, at: Vec3, queue: number } | null`. It ticks beside `menu.stepForge(dt)` (around `player.ts:5872`), and emits `vocCast` events.
- Cancel conditions are checked each tick: moved, damaged (hook the damage path, as `die()` and the combat lock do), window opened, station lost, died.
- Hooks: `breakBlock` (7.3), `useOnMob`/pickup for carcasses (6.4), `useRecipeScroll`, `drinkElixir` (elixirs are items with `use: 'elixir'`, applying a `StatModifier` through `ClassState.recompute`, and `useBandage`).
- `questEvent({t:'craft'})` is fired for vocation crafts so existing "make N" quests can count them. A new `{t:'gather'}` event and a `gather` `Objective` are added to `quests.ts` for "gather N herbs" quests.
- `achAdd` is **not** used. Profession counters go to the new `'craft'` board (11.4), added to `AchStat`, `ZERO()`, `STAT_CAP` and the `A(...)` rows.

### 13.6 Where the existing code changes

| File | Change |
|---|---|
| `packages/shared/src/items.ts` | New ids and `add()` defs for materials, elixirs, draughts, bandages, scrolls, tools (via `vocationItems.ts`); new `ItemUse` values `elixir`, `draught`, `bandage`, `recipe_scroll`, `carcass`; `ItemKind` values `Herb`, `Ore`, `Hide`, `Reagent`, `Recipe` |
| `packages/shared/src/save.ts` | `voc?` on `PlayerSave` and in `parsePlayerSave` |
| `packages/shared/src/sessionProtocol.ts` | `Command` `voc`; `SessionEvent` `voc`, `vocCast`, `vocUp`, `vocLearn`; parser cases |
| `packages/shared/src/netProtocol.ts` | Snapshot `cast?` on a player view; maker's mark in the inventory stack form |
| `packages/shared/src/inventory.ts` | `ItemStack.m?`; serialization `meta.m` |
| `packages/shared/src/player.ts` | Fields, hooks and `vocCommand` (13.5) |
| `packages/shared/src/realm.ts` | Skinnable kill drops a carcass item; pickup filter; skin cast through `Player` |
| `packages/shared/src/gear.ts` | `rarityFor(weights, rand)` helper (or reuse `pickRarity`); no change to stat rolls |
| `packages/shared/src/fishing.ts` | `rollCatch(rand, luck, open, isle, skill?)`: skill adds to `luck` and unlocks the species |
| `packages/shared/src/quests.ts` | Trainer NPCs in `BASE_NPCS`; `gather` objective and event |
| `packages/shared/src/adventure.ts` | Trainer and station placement in `npcStations()` and the stalls |
| `packages/shared/src/economy.ts` | Trainer and reagent `SHOPS`; `SELL` entries for the new items |
| `packages/shared/src/loot.ts`, `questDrops.ts` | Scroll entries in dungeon, temple, relic and hollow-king tables |
| `packages/shared/src/achievements.ts` | `'craft'` board and stats |
| `packages/shared/src/blocks.ts`, `beyondBlocks.ts` | Tanning Rack, Alchemy Table, and later Riftbloom; their grid recipes |
| `apps/server/src/room.ts` | **Nothing for commands.** `payAchievements` is unchanged. Possibly a `vocations` room option as a feature flag (13.8) |
| `apps/web/src/...` | Section 14 |
| `docs/ACCOUNTS_AND_SAVES.md`, `docs/TOKEN.md` (one line), `PROJECT_OVERVIEW.md` | Update |

### 13.7 Performance

- The gather hook is a `Map.get` per broken block. No allocation when the block is not a node.
- Recipes are indexed by id (`Map<number, VocationRecipe>`) and by vocation. There is no linear scan at craft time (unlike the grid's `findRecipe`, which scans 763).
- A cast is two numbers on the `Player`. The snapshot field is one small integer per casting player. `vocView` is sent on change only, and deduped like `satchelTick` so a skill-up (which changes it) costs one message.
- The station check is one block lookup scan within 5 blocks, once per second per casting hero. At 120 casters it is about 120 × 1 000 block reads a second, so it is negligible next to chunk work. A tick-local cache by hero position avoids repeats.
- Phase 4's "Mineral Sense" (a short scan that highlights nodes within 24 blocks) is the one potentially costly feature: 49³ blocks is about 117k reads. It needs a cooldown (30 s), a chunk-limited scan and a per-tick budget. It is last on purpose.

### 13.8 Feature flag and rollout

- `RoomOptions.vocations: boolean` (env `VOCATIONS=1` on the server). When off, `Player` ignores `voc` commands, `breakBlock` skips the hook, trainer NPCs do not spawn, and the save key is kept untouched (not dropped).
- Online survival heroes only (decision 11). Creative mode ignores skill (all recipes visible, as `recipesAll` does for the grid).
- The server is backed up before the first enable, as for any deploy (copy the `.db`, `-wal` and `-shm` files on the droplet).

### 13.9 Determinism

Every dice roll (skill-up, rarity, rare byproduct, inspiration, discovery) uses the `Player`'s injected `rand`. Test suites use a seeded `mulberry32`. A craft of the same recipe with the same seed and state gives the same result.

---

## 14. Client UI

### 14.1 The Professions window

- A new **tab** in the inventory window (`invTab: 'inventory' | 'attributes' | 'crafting' | 'spells'` plus `'professions'`) in `MenuScreen.tsx`. A hotkey **N** opens it (N is only used for "decline" while a trade, duel or party prompt is open, in `gameKeys.ts`, so the key is free otherwise). Check for any conflict with `E`, `B`, `L`, `O`, `P`, `K`, `U`, `M`, `H`, `R`, `F`, `Q`, `V`.
- Layout, following the existing bronze window style:

```
+-----------------------------------------------------------------------+
| Professions                                                          x |
+--------------------+--------------------------------------------------+
| Mining      82/150 | [All] [Can make] [search........]                 |
| ###########----    |  [o] Smelt Steel                      skill 40     |
| Journeyman         |  [y] Smelt Malachite                  skill 75     |
|                    |  [g] Auric Steel (needs furnace)      skill 160    |
| Blacksmithing 130  | ---------------------------------------------- |
| ########-------    |  Auric Steel Ingot                                |
| Journeyman         |  2 Steel Ingot  (12 / 2)                           |
|                    |  1 Gold Ingot   ( 0 / 1)   <- red                  |
| Cooking        64  |  Needs: furnace nearby   Cast: 3 s                |
| Fishing         9  |  [Craft] [Craft x5] [Craft all]                    |
| Field Medic     -  |                                                    |
+--------------------+--------------------------------------------------+
```

- Recipes are coloured by band (orange, yellow, green, grey) as in the skill-up table, with a tooltip "Chance of a skill point: 75%".
- A recipe whose station is not near is listed but the Craft button says "Needs an anvil nearby" and shows the distance to the nearest known station if it is in the loaded area.
- The **hover tooltip** of a product uses `tooltipLines`. For gear it shows the **rarity range** this craft can give ("Uncommon to Rare").
- Item tooltips get `kind` labels for the new items (`Herb`, `Ore`, `Hide`, `Reagent`, `Recipe`), via `ItemKind` and `tooltip.ts`'s `itemKind(id)`, and `itemAbout.ts` lines for what each is for ("Used in Alchemy").
- The inspect window gets a Professions row.

### 14.2 The cast bar

`BankCastBar` in `SatchelPanel.tsx` is already a rAF-driven bar that uses a `scaleX` transform and refs, anchored to the end time with a re-anchor guard. Move it to a shared `CastBar` component fed by a `{ label, total, left }` source, and use it for banking, crafting and skinning. One bar on screen at a time (they cannot overlap, because a hero is in one cast at a time). `#bank-cast-hud` becomes `#cast-hud`.

### 14.3 Trainer dialog

`QuestUI.tsx`'s `DialogPanel` picks the window by NPC id (Auctioneer, stash, shop). A trainer adds a branch: `trainerOf(npc.id)` returns the professions it teaches and renders `TrainerPanel`: professions the hero has, ranks to buy (with the level and Auren shown and a disabled reason when not enough), the recipe shop list, and the daily order. Buttons call `api.vocAction(...)`, which sends `{t:'voc', ...}`.

### 14.4 Feedback

- **Skill-up toast**: "Mining skill increased to 83" through the existing chat notice and `PickupFeed`.
- **New recipe**: `RecipeToast` (already built and unused) shows "New recipe: Auric Steel". The `pushRecipeToast` call finally has a user.
- **Gather**: the crosshair node line (7.4) and a short sound (`audio.ts`) on a skill-up.
- **Cast**: the action animation on the hero and the nearby-player cast indicator.
- **Errors**: toasts with the reason ("Needs an anvil nearby", "Bags are full", "Requires Blacksmithing 120").

### 14.5 Store and API

- `ui/store.ts`: `voc: VocationView | null`, `vocCast: {...} | null`, and `UiApi` methods `vocAction(action)` and `vocCraft(recipe, n)`.
- `uiApi.ts`: wired through `sendCommand({ t: 'voc', ... })`.
- `gameEvents.ts`: `case 'voc'`, `'vocCast'`, `'vocUp'`, `'vocLearn'`. The `events` are held until the next snapshot (as `remote.ts` does), so the inventory is current when the window updates.
- `uiSync.ts`: no change needed. `voc` is event-driven, not polled.
- New files: `ProfessionsPanel.tsx`, `TrainerPanel.tsx`, `CastBar.tsx`, `professions.css`. Register the CSS import in the component, as `satchel.css` is.

---

## 15. Content budget: ids, items, blocks, art

### 15.1 Item ids

| Range | Use | Count |
|---|---|---|
| 653 to 660 | Carcasses (one per hide tier plus fish) | 8 |
| 661 to 699 | Reserve | 39 |
| 709 to 798 | Materials: ores, bars, herbs, hides, reagents, salts, flux | 90 |
| 800 to 879 | Consumables: draughts, elixirs, dishes, bandages, whetstones, lures | 80 |
| 880 to 939 | Recipe scrolls (one per scroll-sourced recipe) | 60 |
| 940 to 959 | Tools: Skinning Knife, Sickle, and tiers | 20 |
| 960 to 999 | Reserve | 40 |

This uses 298 of the 338 ids in the two big runs, and leaves the small gaps for emergencies. **Gear needs no new ids**, because crafted gear is an existing base item with a roll. That is what makes this fit.

If a later profession needs more ids than are left, the next place is an ordinary growth of the non-block id range, which needs a check that every place that parses a stack id (`inventory.ts`, `save.ts`, `netProtocol.ts`, `sessionProtocol.ts`) accepts values above 999. Do not assume it. Test it first.

Ids in each range are assigned in the order of the tables and **never moved**.

### 15.2 Block ids

3204 and up are free (the limit is 4095). Needed: Tanning Rack, Alchemy Table, Feast Table, and later Riftbloom and decorative blocks. Each needs a texture in the atlas, a `BlockDef`, hardness, a drop (itself), and a grid recipe so a hero can make one.

### 15.3 Item count

About 90 materials, 80 consumables, 60 scrolls, 20 tools: **250 new items**, plus about 110 recipes of data (no new ids).

### 15.4 Art and audio

| Asset | Needed | Fallback |
|---|---|---|
| Item icons (atlas tiles) | 250 | Recolour an existing tile (ingots, bottles, books) per family, then replace as art arrives |
| Block textures | 3 to 5 | Reuse crafting table and furnace textures with a tint for the first version |
| Gear models for Steel, Jadesteel, Riftsteel | 3 sets | Reuse iron and diamond models. Tooltip and name tell them apart |
| Station sounds | 3 | Reuse the anvil and furnace sounds |
| Cast action animation | 1 | Reuse the "use item" animation |
| Trainer NPC looks | 8 | A `look` in `NpcDef` like the others |

Art is not on the critical path: recolours ship phase 1, and real art lands as it is done.

---

## 16. Abuse and exploits

| Risk | Mitigation |
|---|---|
| **Dupe through cancel or disconnect during a cast** | Materials are consumed and the product given in one server step at completion. A disconnect cancels the cast and consumes nothing. `leave()` already closes menus. Add vocation commands to the `dupe.test.ts` fuzz (the item-conservation check) |
| **Crafting with materials in a trade window or in a chest** | Only the hero's own inventory counts. The cast reads bags, not menus. A trade in progress locks its offered stacks (existing) |
| **Skill-up farming with grey recipes** | Grey gives 0 chance. A craft cannot be repeated faster than its cast time |
| **Skill-up from bought-and-sold loops** | Not an exploit: it costs materials and the auction cut. The loop is a sink |
| **Macro and bot gathering** | Gather yields are bounded by block breaking speed. Fatigue: after 150 skill-eligible nodes in an hour (per hero), bonus yield and rare chance halve for the hour. A per-hero counter logged per hour (`voc_log`) flags outliers for review. Bots sell their output through the auction, so the existing 30-listing cap and the deposit also apply |
| **Tokens through crafting** | Not possible. No profession path touches the ledger (11.4). When the auction lists in $SOLRIFT, botted goods can be sold for tokens by a person. That is a market question, watch it with the log above |
| **Hostile save** | `VocationBook.loadJSON` clamps skill, ranks, recipe ids, cooldowns, days; unknown profession and recipe ids are dropped; sizes are capped |
| **Hostile command** | Strict parser (13.4), the per-hero bucket, strikes for a malformed message |
| **Trainer from range** | Server checks `dialogNpc` and `DIALOG_RANGE` as the shop does |
| **Station spoof** | The server reads the world blocks, not client claims |
| **Cooldown reset by clock change** | Cooldowns are absolute server timestamps. The server clock, not the client's, is used. A negative or far-future value on load is clamped |
| **Scroll dupe** | A scroll is consumed and the recipe added in one step. Failure to add leaves the scroll |
| **Unlearn swap to dodge order commitments** | 24 h cooldown (4.3) |
| **Epic flood** | Epic only from Master recipes with a rare reagent (8.4). Total supply is capped by Crystal Cores and Aurelion Hide |
| **Carcass hoarding** | Carcasses are items with the normal drop timer and cannot be picked up by non-skinners. A stack limit of 8 |
| **Grief by stripping a vein** | Bonus drops and base drops both go to the gatherer. Contention is a world fact, answered by supply (7.2) and personal nodes (phase 5) |

---

## 17. Tests

All in Vitest next to the code, as the repo does. `vitest.setup.ts` sets `CLASSIC_TUNING`; vocation tuning is its own table with its own default.

**packages/shared**

- `vocations.test.ts`
  - `skillUpChance` is 1 below yellow, falls monotonically, is 0 at grey, and is exact at the band edges.
  - `ladder(req)` is strictly increasing.
  - `rankFor(skill)` and rank caps line up with the table in 4.2.
  - `rarityWeights` sums to 100, has no Epic for Standard recipes at the start, and respects the specialization shift.
  - A **pace test** simulates a crafting hero with a seeded `rand` going from 1 to 300 on the recipe table and prints the craft count; it asserts a band (450 to 700 crafts), so a balance edit that breaks the target fails the build.
- `vocationRecipes.test.ts` (data integrity)
  - Ids are unique and fit the save.
  - Every `mats` item and every product item exists in `ITEMS`.
  - `from: 'scroll'` recipes each have a scroll item.
  - The ladders cover 1 to 300 with no gap larger than 30 in any crafting profession (no stuck point).
  - A **snapshot of ids** so that renumbering a recipe fails.
  - No product is worth more as an NPC sale than its materials cost.
  - No recipe produces a Repair Kit, a token-shop potion, a jewel or a Token Note.
- `vocationNodes.test.ts`: every node block exists, `jade`, `crystal_ore` and the rest are covered, and ladders are valid.
- `vocationBook.test.ts`: learn, train (level check), unlearn keeps recipes, spec, cooldowns, `loadJSON` clamps hostile input, round trip `toJSON/loadJSON`, a save from before vocations loads empty.
- `save.test.ts`: `voc` survives `parsePlayerSave`, is ignored when malformed, and does not break an old save.
- `vocationCraft.test.ts`: `planCraft` consumes exactly the materials, gives exactly the product, never makes an item on failure, gear rarity matches the seeded roll, inspiration adds one.

**apps/server**

- `vocationRoom.test.ts` (room level, like `bankRoom.test.ts`): trainer dialog gates learn and train, craft needs the station and bag room, a cast is cancelled by a move and by damage and consumes nothing, a completed cast is atomic, a disconnect mid-cast consumes nothing, scrolls, the rate limit, `payAchievements` is untouched by crafting, and a hero with the flag off cannot send `voc`.
- `dupe.test.ts`: the 6 × 1500 fuzz gains `voc` craft, cancel and scroll ops, and still checks conservation.
- `vocationGather.test.ts`: breaking each node block with and without the skill, the Beyond mineral gives stone without Mining, party share of bonus drops, fatigue.
- `skinning.test.ts`: a kill drops a carcass owned by the killer, a non-skinner cannot pick it up, the knife wears, hide tier follows mob rank.

**apps/web**

- Store tests for `vocView` and `vocCast` handling, the cast bar anchoring (the logic from `BankCastBar`), and the recipe list colouring and "Can make" filter.

**Manual and e2e**

- A script in `scripts/` (like the existing Playwright ones) that logs in, learns Mining and Blacksmithing, mines, smelts, crafts a piece and checks the tooltip.

---

## 18. Phases

Each phase can ship by itself, behind the flag, and leaves the game in a good state.

### Phase 0: foundation (no visible content)

- `vocations.ts`, `vocationBook.ts`, the save key, the protocol, the flag, the tests.
- `CastBar` extraction (a refactor of `BankCastBar` with no behaviour change).
- Docs: `ACCOUNTS_AND_SAVES.md`.
- **Done when**: a hero with the flag on can be created, saved, loaded and migrated with an empty book, all tests are green, and `payAchievements` is untouched.

### Phase 1: the first vertical slice, Mining and Blacksmithing

- Trainers for the two (Dawnwatch), the Professions tab, the trainer panel, the cast bar in use.
- Mining nodes: the overworld ores (skill, yield, byproduct) and the **Beyond minerals** (gated).
- Smelting recipes (Steel and the bars) at the furnace.
- Blacksmithing Apprentice and Journeyman recipes with rolled gear at Standard grade; the anvil as the station.
- Skill-up, ranks, training fees, daily orders for both.
- Recolour icons.
- **Done when**: a new hero can learn both, mine to 75, make a rolled iron dagger, train Journeyman at level 10, and sell it on the auction house. All the tests of the phase pass, including the dupe fuzz.

### Phase 2: the gathering web

- Herbalism, Skinning (carcass), Leatherworking, Alchemy. New blocks: Tanning Rack and Alchemy Table.
- Scrolls and the scroll sources in loot tables.
- Hide, herb and elixir items, elixir stat effects, draughts.
- Salt and Flux vendors; `SELL` floors.
- **Done when**: every crafting profession has at least one gathering profession it depends on, and a hero can make an elixir from picked herbs.

### Phase 3: secondary professions and the daily loop

- Cooking (Well Fed, Feast), Fishing skill, Field Medic.
- Profession quests in `storyQuests.ts` and the `gather` objective.
- The `'craft'` achievement board.
- Highmarket (Expert) and Greykeep (Master) trainers, ranks 3 and 4.
- **Done when**: a hero can reach Master in a profession.

### Phase 4: depth

- Specializations, Fine and Masterwork grades, the Epic route.
- Jewelcrafting (gems, rings and necklaces with rolls) and Runecraft (mage gear, glyph tomes, higher altar tiers by skill).
- Armor kits (`GearRoll.k`), Catalyst reagents, the maker's mark.
- Mineral Sense, with its perf budget.
- Recipe discovery.
- **Done when**: every class has a crafted path to endgame gear.

### Phase 5: the social layer

- Crafting orders board, guild orders, recipe and item links in chat.
- Personal resource nodes, if contention is a problem in practice.
- Maker leaderboards on the existing boards page.
- **Done when**: a player with no profession can get a custom item made without going through the auction.

### Rough sizing

| Phase | Work | Risk |
|---|---|---|
| 0 | 1 to 1.5 weeks | Low |
| 1 | 2 to 3 weeks | Medium (the first economy numbers) |
| 2 | 3 to 4 weeks | Medium (carcass pickup, new blocks) |
| 3 | 2 weeks | Low |
| 4 | 4 to 6 weeks | High (rarity and stat balance, art) |
| 5 | 3 to 4 weeks | Medium (escrow correctness) |

One developer; art not included.

---

## 19. Decisions still open

These need your answer. The defaults are what this document assumes.

1. **Rolled gear in survival.** Today survival finds no rolled gear (`creativeLoot`). Crafting would be the first source. Is that intended, with crafted gear becoming the main way to get Uncommon to Epic pieces? **Default: yes**, but then bosses and chests may need a share of gear back so the dungeons stay interesting. Decide before Phase 1 ships gear.
2. **Hard gate or bonus on basic ores.** Default: iron, gold, diamond and the rest keep dropping for everyone, and Mining adds yield, skill and the Beyond minerals. The other choice is to make every ore need Mining, which is stricter and makes miners essential, but breaks the first hour of survival for heroes without it.
3. **Skill range.** Default 1 to 300 in four ranks. A 1 to 150 range is simpler but gives less to do between level 10 and 30.
4. **Alchemy and the token potions.** Default: Alchemy makes new items only (draughts, elixirs). The alternative is a weaker, shorter version of the shop potions. It makes Alchemy more useful but cuts into token shop sales.
5. **Skinning model.** Default: carcass items with a pickup filter. The alternative is a corpse entity, which looks better and costs more work (render, sync, despawn).
6. **Profession slot count and the token shop.** Default: 2 primary and not for sale. A paid third slot is faster to build but a pay-for-power item.
7. **Unlearning.** Default: skill reset, recipes kept, 24 h cooldown. The harsher alternative wipes the recipes too.
8. **Mages before Runecraft.** Mages have no crafted gear until phase 4. Either accept it, or move Runecraft's first recipes (a staff, a wand) forward into Phase 2.
9. **Per hero or per wallet.** Default: per hero. A shared wallet-wide skill would make alts free, which weakens interdependence.
10. **Where Expert and Master trainers are.** Default: Highmarket and Greykeep. They are far from Dawnwatch on purpose. It could be one hub if you want it simpler.
11. **Offline and single-player.** The code runs there too. Default: off. Enabling it needs trainer NPCs in the offline world, which has none.
12. **Naming.** The code name is `Vocation` because `Profession` means the villagers' trades. If you prefer, the villager type could be renamed to `VillagerTrade`, which touches `trading.ts`, `villagerFolk.ts`, `mobs.ts`, `menu.ts`, `mobRenderer.ts`, `MenuScreen.tsx` and their tests, and is a separate refactor.

---

## 20. Appendix: file list, example data, glossary

### 20.1 Files to create

```
packages/shared/src/vocations.ts            + vocations.test.ts
packages/shared/src/vocationRecipes.ts      + vocationRecipes.test.ts
packages/shared/src/vocationNodes.ts        + vocationNodes.test.ts
packages/shared/src/vocationItems.ts
packages/shared/src/vocationBook.ts         + vocationBook.test.ts
packages/shared/src/vocationCraft.ts        + vocationCraft.test.ts
apps/server/src/vocationRoom.test.ts
apps/server/src/vocationGather.test.ts
apps/server/src/skinning.test.ts
apps/web/src/components/ProfessionsPanel.tsx
apps/web/src/components/TrainerPanel.tsx
apps/web/src/components/CastBar.tsx
apps/web/src/components/professions.css
scripts/professions-e2e.mjs
```

### 20.2 Example recipe entry

```ts
{
  id: 1042,
  vocation: 'blacksmithing',
  name: 'Steel Cuirass',
  req: 115,                                   // ladder [115, 130, 145, 160]
  station: 'anvil',
  seconds: 6,
  mats: [{ item: V.STEEL_INGOT, count: 8 }, { item: V.CURED_LEATHER, count: 2 }],
  product: { kind: 'gear', base: armorId(1, 'iron'), level: 14, grade: 'standard' },
  from: 'trainer',                            // price 8 × 115 = 920 Auren
}
```

### 20.3 Example node entry

```ts
{
  vocation: 'mining',
  block: idByName('malachite'),
  req: 75,                                    // ladder [75, 100, 125, 150]
  yields: [{ item: V.MALACHITE_CHUNK, min: 1, max: 2 }],
  replaces: true,                             // without Mining 75 this block gives only cobble
}
```

### 20.4 Example flow: one craft, on the wire

1. Client: `{ t:'cmd', c:{ t:'voc', a:'craft', recipe:1042, n:1 } }`
2. Server `Player.vocCommand`: the recipe is in the book, skill 118 ≥ 115, an anvil is within 5 blocks, 8 Steel Ingot and 2 Cured Leather are in the bags, the product fits. Starts the cast and emits `{ t:'vocCast', recipe:1042, total:6000, left:6000 }`.
3. Client draws the `CastBar`. Other players nearby see `cast: 1042` on the hero in the next snapshots.
4. Six seconds later the server, in the tick, re-checks the station, then: consumes the mats, rolls the rarity with `rarityWeights`, calls `gearStack(...)`, puts the piece in the bags, rolls the skill-up (118 is between yellow 130 and orange 115, so 100%), and emits `{ t:'vocCast', ..., end:'done' }`, `{ t:'vocUp', id:3, skill:119 }`, `{ t:'inv' }` and `{ t:'voc', view }`.
5. The client shows the item, the skill toast and the updated bar. If the hero had moved at second 3, the server would have emitted `end:'cancel'` and nothing would have been consumed.

### 20.5 Glossary

| Term | Meaning |
|---|---|
| Profession | What the player sees: a trade a hero learns. In code, a **vocation** |
| `Profession` (code) | The villager's trade type in `trading.ts`. Not the same thing |
| Skill | The 1 to 300 number for a profession |
| Rank | Apprentice, Journeyman, Expert, Master. Caps skill |
| Ladder | The four skill numbers (`orange`, `yellow`, `green`, `grey`) of a recipe or node |
| Node | A block that gives a profession drop |
| Station | A block near which a recipe is cast |
| Cast | The timed craft |
| Grade | Standard, Fine, Masterwork: how good a recipe's rarity table is |
| Maker's mark | The crafter's name on a piece |
| Work order | A daily task from a trainer |
| Crafting order | A customer's request for an item, filled by a crafter (phase 5) |
| Flux, Salt | Cheap vendor reagents |
| Well Fed | The cooking bonus |

### 20.6 What this document does not decide

- Final recipe names, exact stat values of elixirs and Well Fed, hide drop counts by mob, and exact prices. They are tables in `VOCATION_TUNING` and the recipe file, and the pace test (section 17) is what keeps them honest.
- The look of the new blocks, icons and trainers.
- Anything about the villager trade system, which stays as it is.
