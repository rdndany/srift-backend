import type { FoodDef } from './items';

export const MAX_HEALTH = 20;
export const MAX_HUNGER = 20;
/** Thirst, on the worlds that have it (the island): a bar like the food bar. */
export const MAX_THIRST = 20;
/** Thirst lost a second walking, and a second more while sprinting (a full bar lasts about 22 minutes, or 11 sprinting). */
export const THIRST_DRAIN = 0.015;
export const THIRST_DRAIN_SPRINT = 0.015;
/** How long an empty bottle is held out in the rain to fill with fresh water. */
export const RAIN_BOTTLE_SECONDS = 2;
/** Below this one cannot sprint. */
export const THIRST_NO_SPRINT = 6;
/** Dry mouth costs a heart every this many seconds, and never takes the last three hearts and a half. */
export const THIRST_HURT_EVERY = 6;
export const THIRST_HURT_FLOOR = 7;
export const MAX_AIR = 15; // seconds underwater before drowning (300 ticks in the original)

/** Exhaustion costs (from the original game). */
export const EXHAUSTION = {
  jump: 0.05,
  sprintJump: 0.2,
  sprintPerBlock: 0.1,
  breakBlock: 0.005,
  attack: 0.1,
  regen: 3,
} as const;

export type DamageSource = 'fall' | 'drown' | 'starve' | 'mob' | 'player' | 'explosion' | 'void' | 'lava' | 'cactus' | 'thirst' | 'berry' | 'fire' | 'campfire' | 'anvil' | 'generic';

export interface VitalsContext {
  /** Head under water. */
  eyeInWater: boolean;
  /** Creative / spectator: no hunger, no damage. */
  invulnerable: boolean;
  /** Hard difficulty: starving does not stop at half a heart. */
  hard?: boolean;
  /** Respiration level of the helmet: air lasts that many times longer. */
  respiration?: number;
  /** This world has thirst (the island). */
  thirst?: boolean;
  /** Sprinting right now: it dries the mouth faster. */
  sprinting?: boolean;
}

/**
 * Health, hunger, saturation, exhaustion, air and fall damage. Deterministic and
 * time-step based so the server can run the same rules in Phase 3.
 */
export class Vitals {
  health = MAX_HEALTH;
  /** Most health there can be: the unmodified game has 20, a class has its own (see classes.ts). */
  maxHealth = MAX_HEALTH;
  hunger = MAX_HUNGER;
  /** 0..20; only moves on a world that has thirst. */
  thirst = MAX_THIRST;
  saturation = 5;
  exhaustion = 0;
  air = MAX_AIR;
  dead = false;
  lastDamage: DamageSource | null = null;
  /** Seconds since the last hit; used for the red flash. */
  sinceHit = 99;
  /** Seconds left after a Totem of Undying saves you: nothing but the void can hurt you. */
  untouchable = 0;

  private regenTimer = 0;
  private starveTimer = 0;
  private thirstTimer = 0;
  private drownTimer = 0;

  addExhaustion(amount: number): void {
    this.exhaustion += amount;
  }

  damage(amount: number, source: DamageSource = 'generic'): void {
    if (this.dead || amount <= 0) return;
    // The totem's grace. The void still kills: falling out of the world must not be free.
    if (this.untouchable > 0 && source !== 'void') return;
    // Brief invulnerability after a mob hit, like the original's hurt cooldown.
    if (source === 'mob' && this.sinceHit < 0.5) return;
    this.health = Math.max(0, this.health - amount);
    this.lastDamage = source;
    this.sinceHit = 0;
    if (this.health <= 0) this.dead = true;
  }

  heal(amount: number): void {
    if (this.dead) return;
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  /** Landing after a fall of `distance` blocks. `factor` is the share that gets through (enchanted boots). Returns damage dealt. */
  land(distance: number, ctx: VitalsContext, factor = 1): number {
    if (ctx.invulnerable) return 0;
    const dmg = Math.ceil(Math.floor(distance - 3) * factor);
    if (dmg > 0) {
      this.damage(dmg, 'fall');
      return dmg;
    }
    return 0;
  }

  /** A meal can be taken on an empty stomach or a dry mouth: on the island, fruit is eaten for the drink in it too. */
  canEat(food?: FoodDef, thirsty = false): boolean {
    // (Two points short of full, so a sip is not wasted on a bar that has barely moved.)
    return this.hunger < MAX_HUNGER || (thirsty && !!food?.thirst && this.thirst <= MAX_THIRST - 2);
  }

  /** Drink: `amount` points of thirst. */
  drink(amount: number): void {
    this.thirst = Math.min(MAX_THIRST, Math.max(0, this.thirst + amount));
  }

  eat(food: FoodDef): void {
    this.hunger = Math.min(MAX_HUNGER, this.hunger + food.hunger);
    if (food.thirst) this.drink(food.thirst);
    this.saturation = Math.min(this.hunger, this.saturation + food.saturation);
  }

  tick(dt: number, ctx: VitalsContext): void {
    this.sinceHit += dt;
    if (this.untouchable > 0) this.untouchable = Math.max(0, this.untouchable - dt);
    if (this.dead) return;

    if (ctx.invulnerable) {
      this.air = MAX_AIR;
      this.exhaustion = 0;
      return;
    }

    // ---- exhaustion -> saturation -> hunger ----
    while (this.exhaustion >= 4) {
      this.exhaustion -= 4;
      if (this.saturation > 0) this.saturation = Math.max(0, this.saturation - 1);
      else this.hunger = Math.max(0, this.hunger - 1);
    }

    // ---- thirst: a dry mouth never kills, it only weakens ----
    const parched = !!ctx.thirst && this.thirst <= 0;
    if (ctx.thirst) {
      this.thirst = Math.max(0, this.thirst - dt * (THIRST_DRAIN + (ctx.sprinting ? THIRST_DRAIN_SPRINT : 0)));
      if (parched) {
        this.thirstTimer += dt;
        if (this.thirstTimer >= THIRST_HURT_EVERY) {
          this.thirstTimer = 0;
          if (this.health > THIRST_HURT_FLOOR) this.damage(1, 'thirst');
        }
      } else this.thirstTimer = 0;
    }

    // ---- natural regeneration / starvation ----
    // (No healing while the mouth is dry.)
    if (!parched && this.hunger >= MAX_HUNGER && this.saturation > 0 && this.health < this.maxHealth) {
      this.regenTimer += dt;
      if (this.regenTimer >= 0.5) {
        this.regenTimer = 0;
        this.heal(1);
        this.addExhaustion(EXHAUSTION.regen / 3);
      }
    } else if (!parched && this.hunger >= 18 && this.health < this.maxHealth) {
      this.regenTimer += dt;
      if (this.regenTimer >= 4) {
        this.regenTimer = 0;
        this.heal(1);
        this.addExhaustion(EXHAUSTION.regen);
      }
    } else if (this.hunger <= 0) {
      this.regenTimer = 0;
      this.starveTimer += dt;
      if (this.starveTimer >= 4) {
        this.starveTimer = 0;
        // Normal difficulty starves down to half a heart; Hard (hardcore) starves to death.
        if (this.health > 1 || ctx.hard) this.damage(1, 'starve');
      }
    } else {
      this.regenTimer = 0;
    }

    // ---- drowning ----
    if (ctx.eyeInWater) {
      this.air -= dt / (1 + Math.max(0, ctx.respiration ?? 0));
      if (this.air <= 0) {
        this.drownTimer += dt;
        if (this.drownTimer >= 1) {
          this.drownTimer = 0;
          this.damage(2, 'drown');
        }
      }
    } else {
      this.air = Math.min(MAX_AIR, this.air + dt * 8);
      this.drownTimer = 0;
    }
  }

  respawn(): void {
    this.health = this.maxHealth;
    this.hunger = MAX_HUNGER;
    this.thirst = MAX_THIRST;
    this.saturation = 5;
    this.exhaustion = 0;
    this.air = MAX_AIR;
    this.dead = false;
    this.lastDamage = null;
    this.regenTimer = this.starveTimer = this.drownTimer = this.thirstTimer = 0;
    this.sinceHit = 99;
  }

  toJSON() {
    return { h: this.health, f: this.hunger, s: this.saturation, e: this.exhaustion, t: this.thirst };
  }

  loadJSON(d: { h?: number; f?: number; s?: number; e?: number; t?: number }): void {
    this.health = Math.min(this.maxHealth, Math.max(1, Number(d.h) || this.maxHealth));
    this.hunger = Math.min(MAX_HUNGER, Math.max(0, Number.isFinite(Number(d.f)) ? Number(d.f) : MAX_HUNGER));
    // (A save from before thirst starts with a full bar.)
    this.thirst = Math.min(MAX_THIRST, Math.max(0, Number.isFinite(Number(d.t)) && d.t !== undefined ? Number(d.t) : MAX_THIRST));
    this.saturation = Math.max(0, Number(d.s) || 0);
    this.exhaustion = Math.max(0, Number(d.e) || 0);
  }
}
