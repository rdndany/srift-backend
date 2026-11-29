import * as THREE from 'three';
import {
  BlendFunction,
  BloomEffect,
  Effect,
  EffectAttribute,
  EffectComposer,
  EffectPass,
  GodRaysEffect,
  KawaseBlurPass,
  KernelSize,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  VignetteEffect,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';

/** The things that can be on, each with its own key in the game (F6 .. F10). */
export interface FxFlags {
  /** Soft darkening where blocks, the ground and the player meet (F6). */
  ao: boolean;
  /** Glow round bright things: torches, lava, gems, the staff's crystal (F7). */
  glow: boolean;
  /** Colour: a soft highlight roll-off, warm light and cool shadows following the time of day, a vignette (F8). */
  grade: boolean;
  /** Shafts of light from the sun (F9). */
  rays: boolean;
  /** The picture behind an open menu is blurred (F10). */
  menuBlur: boolean;
}

export const FX_KEYS: { key: string; flag: keyof FxFlags; name: string }[] = [
  { key: 'F6', flag: 'ao', name: 'Ambient occlusion' },
  { key: 'F7', flag: 'glow', name: 'Glow' },
  { key: 'F8', flag: 'grade', name: 'Colour grading' },
  { key: 'F9', flag: 'rays', name: 'Sun rays' },
  { key: 'F10', flag: 'menuBlur', name: 'Menu blur' },
];

export const DEFAULT_FX: FxFlags = { ao: true, glow: true, grade: true, rays: true, menuBlur: true };

/** What the picture needs to know about the world each frame. */
export interface FxFrame {
  dt: number;
  /** 1 at golden hour (the sun low), 0 otherwise. */
  dusk: number;
  /** 1 in full daylight, 0 at night. */
  day: number;
  /** Isle black-moon night. The moon is a black disc and throws no rays. */
  blackMoon?: boolean;
  /** 1 well underground (no sun, no grading of the weather), 0 in the open. */
  underground: number;
  /** 0..1, how overcast. */
  rain: number;
  underwater: boolean;
  /** World Y of the water's surface while the eyes are under it. */
  surfaceY: number;
  /** The water over the eyes opens to the sky (false in a flooded cave, where what is above is rock, not land and sky). */
  seaOpen?: boolean;
  /** 0..1, how strong the sun shafts through the water are this frame (0 above water, in lava, under rock). */
  shafts: number;
  /** The direction the light comes from (the sun by day, the moon at night). */
  sunDir: THREE.Vector3;
  /** A menu is open. */
  menu: boolean;
  /** While the game loads: every part is switched on for these frames so that its shaders are built then, not when the sun first comes into view. */
  warm?: boolean;
  /** 0..1, how hard the picture wobbles. Water sets it; air leaves it at 0. */
  warp?: number;
  /** 1 in the air. Under water, how much sky is still overhead: 1 at the surface, fading with depth. */
  overhead?: number;
  /** Where the distance haze starts and ends, in blocks. The blur follows this. */
  fogNear: number;
  fogFar: number;
}

const GRADE_FRAGMENT = /* glsl */ `
uniform vec3 uShadow;
uniform vec3 uLight;
uniform float uAmount;
uniform float uSat;
uniform float uWarp;
uniform float uTime;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec2 suv = uv;
  if (uWarp > 0.001) {
    float w = uWarp * 0.0035;
    suv += vec2(sin(uv.y * 26.0 + uTime * 1.3), cos(uv.x * 21.0 + uTime * 1.05)) * w;
  }
  vec3 c = uWarp > 0.001 ? texture2D(inputBuffer, suv).rgb : inputColor.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float dark = 1.0 - smoothstep(0.0, 0.5, l);
  float bright = smoothstep(0.2, 0.9, l);
  c *= mix(vec3(1.0), uLight, bright * uAmount);
  c += uShadow * dark * uAmount;
  float g = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(g), c, mix(1.0, uSat, uAmount));
  // A soft shoulder: what is brighter than white (a lit snowfield, the sun's glow) rolls off instead of clipping; the darks are not touched.
  c = max(c, 0.0);
  vec3 over = max(c - 0.78, 0.0);
  c = min(c, 0.78) + 0.22 * (1.0 - exp(-over / 0.22));
  outputColor = vec4(c, inputColor.a);
}
`;

/** Split toning: the lights go towards one colour and the shadows towards another, and the colours are pushed a little. */
class GradeEffect extends Effect {
  constructor() {
    super('GradeEffect', GRADE_FRAGMENT, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([
        ['uShadow', new THREE.Uniform(new THREE.Vector3())],
        ['uLight', new THREE.Uniform(new THREE.Vector3(1, 1, 1))],
        ['uAmount', new THREE.Uniform(0)],
        ['uSat', new THREE.Uniform(1)],
        ['uWarp', new THREE.Uniform(0)],
        ['uTime', new THREE.Uniform(0)],
      ]),
    });
  }

  set(shadow: THREE.Vector3, light: THREE.Vector3, amount: number, saturation: number): void {
    (this.uniforms.get('uShadow') as THREE.Uniform<THREE.Vector3>).value.copy(shadow);
    (this.uniforms.get('uLight') as THREE.Uniform<THREE.Vector3>).value.copy(light);
    this.uniforms.get('uAmount')!.value = amount;
    this.uniforms.get('uSat')!.value = saturation;
  }

  setWarp(amount: number, time: number): void {
    this.uniforms.get('uWarp')!.value = amount;
    this.uniforms.get('uTime')!.value = time;
  }
}

/**
 * The shafts of light from the sun. Above water the library copies the scene and draws the disc into it.
 * Under water that copy hides the disc, so the disc is drawn on its own. Blocks still cover the rays
 * where the picture is put back on, after the water warp.
 */
const rayNdc = new THREE.Vector3();
const rayCenter = new THREE.Vector3();
const rayClear = new THREE.Color();

interface RayParts {
  camera: THREE.PerspectiveCamera;
  lightScene: THREE.Scene;
  screenPosition: THREE.Vector2;
  renderTargetLight: THREE.WebGLRenderTarget;
  renderTargetA: THREE.WebGLRenderTarget;
  renderTargetB: THREE.WebGLRenderTarget;
  blurPass: { enabled: boolean; render(renderer: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget, output: THREE.WebGLRenderTarget): void };
  godRaysPass: { render(renderer: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget, output: THREE.WebGLRenderTarget): void };
}

class SunRays extends GodRaysEffect {
  paused = false;
  /** Under water the scene depth is not copied. The real disc is drawn by itself. */
  throughWater = false;

  override update(renderer: THREE.WebGLRenderer, inputBuffer: THREE.WebGLRenderTarget, deltaTime?: number): void {
    if (this.paused) return;
    const src = this.lightSource;
    if (!this.throughWater || !src || Array.isArray(src.material)) {
      super.update(renderer, inputBuffer, deltaTime);
      return;
    }
    const parts = this as unknown as RayParts;
    const mat = src.material;
    const parent = src.parent;
    const matrixAutoUpdate = src.matrixAutoUpdate;
    const depthTest = mat.depthTest;
    const opacity = 'opacity' in mat ? mat.opacity : 1;
    const culled = src.frustumCulled;
    src.updateWorldMatrix(true, false);
    src.getWorldPosition(rayCenter);
    src.matrixAutoUpdate = false;
    src.matrix.copy(src.matrixWorld);
    parts.lightScene.add(src);
    // No scene depth here. Copying it puts the disc behind the far plane and the rays vanish.
    // Blocks hide the streaks later, where this picture is drawn on top of the view.
    mat.depthTest = false;
    mat.depthWrite = false;
    if ('opacity' in mat) mat.opacity = 1;
    src.frustumCulled = false;
    const prev = renderer.getRenderTarget();
    const prevAlpha = renderer.getClearAlpha();
    const prevAuto = renderer.autoClear;
    renderer.getClearColor(rayClear);
    try {
      renderer.autoClear = false;
      renderer.setRenderTarget(parts.renderTargetLight);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, false);
      renderer.render(parts.lightScene, parts.camera);
    } finally {
      mat.depthTest = depthTest;
      mat.depthWrite = false;
      if ('opacity' in mat) mat.opacity = opacity;
      src.frustumCulled = culled;
      src.matrixAutoUpdate = matrixAutoUpdate;
      if (parent) parent.add(src);
      renderer.setClearColor(rayClear, prevAlpha);
      renderer.autoClear = prevAuto;
      renderer.setRenderTarget(prev);
    }
    rayNdc.copy(rayCenter).project(parts.camera);
    parts.screenPosition.set(
      Math.min(Math.max((rayNdc.x + 1) * 0.5, -1), 2),
      Math.min(Math.max((rayNdc.y + 1) * 0.5, -1), 2),
    );
    let from: THREE.WebGLRenderTarget = parts.renderTargetLight;
    if (parts.blurPass.enabled) {
      parts.blurPass.render(renderer, parts.renderTargetLight, parts.renderTargetA);
      from = parts.renderTargetA;
    }
    parts.godRaysPass.render(renderer, from, parts.renderTargetB);
  }

  override setSize(width: number, height: number): void {
    super.setSize(width, height);
    const r = this.resolution;
    (this as unknown as { renderTargetLight: THREE.WebGLRenderTarget }).renderTargetLight.setSize(r.width, r.height);
  }
}

/** The ray picture, put on after the water warp. Blocks in front of the disc hide it. Above water this adds nothing. */
const SEA_RAYS = /* glsl */ `
uniform float uAmount;
uniform float uOcclude;
uniform sampler2D uMap;

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  // This effect is drawn after the water warp, so it does not carry the depth flag. The argument
  // above stays at the far plane. Read the buffer: a mountain in front of the sun hides the rays.
  float dist = -getViewZ(readDepth(uv));
  if (uAmount < 0.001 || dist < uOcclude) {
    outputColor = vec4(0.0);
    return;
  }
  outputColor = texture2D(uMap, uv) * uAmount;
}
`;

class WaterShafts extends Effect {
  constructor(map: THREE.Texture) {
    super('SeaRays', SEA_RAYS, {
      blendFunction: BlendFunction.SCREEN,
      // No DEPTH flag. The pass sorts depth effects first, and the water warp would then erase these rays.
      // The shader reads the depth buffer itself, so a mountain still hides the rays.
      uniforms: new Map<string, THREE.Uniform>([
        ['uAmount', new THREE.Uniform(0)],
        ['uOcclude', new THREE.Uniform(280)],
        ['uMap', new THREE.Uniform(map)],
      ]),
    });
  }

  setAmount(amount: number, occlude = 280): void {
    this.uniforms.get('uAmount')!.value = amount;
    this.uniforms.get('uOcclude')!.value = occlude;
  }
}

/**
 * Far things go soft instead of being painted the colour of the sky. The blur is nothing up close
 * and full at the far end of the haze, so a hill sharpens as it comes into view.
 */
const DISTANCE_BLUR = /* glsl */ `
uniform float uNear;
uniform float uFar;
uniform float uCheap;
uniform float uSea;
uniform float uSeaY;
uniform mat4 uProjInv;
uniform mat4 uCamWorld;

/** How much of this pixel is above the water, seen from under it: the sky and the land past the surface (1), or the sea itself (0). */
float aboveWater(vec2 suv, float sd) {
  vec4 v = uProjInv * vec4(suv * 2.0 - 1.0, sd * 2.0 - 1.0, 1.0);
  v /= v.w;
  if (sd > 0.999) {
    float up = normalize((uCamWorld * vec4(v.xyz, 0.0)).xyz).y;
    return smoothstep(0.0, 0.12, up);
  }
  float wy = (uCamWorld * vec4(v.xyz, 1.0)).y;
  return smoothstep(uSeaY - 0.6, uSeaY - 0.2, wy);
}

/** The view through the water's skin: what is above it is out of focus, the way the real thing is. */
vec3 seenThrough(vec2 uv, vec3 sharp, float a) {
  float rad = 6.5 * (resolution.y / 900.0);
  vec2 px = texelSize * rad;
  vec3 acc = sharp;
  float w = 1.0;
  for (int i = 0; i < 8; i++) {
    float ang = float(i) * 0.7853982;
    float reach = (i % 2 == 0) ? 1.0 : 0.55;
    vec2 suv = uv + vec2(cos(ang), sin(ang)) * px * reach;
    float tap = aboveWater(suv, readDepth(suv));
    acc += texture2D(inputBuffer, suv).rgb * tap;
    w += tap;
  }
  return mix(sharp, acc / w, a);
}

vec3 farTap(vec2 uv, vec2 o, float centerZ, inout float w) {
  vec2 suv = uv + o;
  float sd = readDepth(suv);
  // The sky writes no depth, so a tap that lands on it must not smear the clouds into the land.
  if (sd > 0.999) return vec3(0.0);
  float sz = getViewZ(sd);
  float keep = 1.0 - smoothstep(3.0, 18.0, abs(sz - centerZ));
  w += keep;
  return texture2D(inputBuffer, suv).rgb * keep;
}

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  // Eyes under the water: the sky and the land past the surface are seen through it, soft.
  if (uSea > 0.5) {
    float a = aboveWater(uv, depth);
    if (a > 0.02) {
      outputColor = vec4(seenThrough(uv, inputColor.rgb, a), inputColor.a);
      return;
    }
  }
  // The dome and the clouds leave the depth clear. Blurring that paints the whole sky soft.
  if (depth > 0.999) {
    outputColor = inputColor;
    return;
  }
  float dist = max(-getViewZ(depth), 0.0);
  float f = smoothstep(uNear, max(uFar, uNear + 1.0), dist);
  float rad = f * f * 8.0 * (resolution.y / 900.0);
  if (rad < 0.4) {
    outputColor = inputColor;
    return;
  }
  float centerZ = getViewZ(depth);
  vec2 px = texelSize * rad;
  float w = 0.28;
  vec3 acc = inputColor.rgb * w;
  // (Under water the haze starts at the eyes, so nearly every pixel blurs: four taps there, at a wider reach, instead of eight.)
  if (uCheap > 0.5) {
    px *= 1.35;
    acc += farTap(uv, px * vec2(0.7, 0.7), centerZ, w);
    acc += farTap(uv, px * vec2(-0.7, 0.7), centerZ, w);
    acc += farTap(uv, px * vec2(0.7, -0.7), centerZ, w);
    acc += farTap(uv, px * vec2(-0.7, -0.7), centerZ, w);
    outputColor = vec4(acc / max(w, 0.001), inputColor.a);
    return;
  }
  acc += farTap(uv, px * vec2(1.0, 0.0), centerZ, w);
  acc += farTap(uv, px * vec2(-1.0, 0.0), centerZ, w);
  acc += farTap(uv, px * vec2(0.0, 1.0), centerZ, w);
  acc += farTap(uv, px * vec2(0.0, -1.0), centerZ, w);
  acc += farTap(uv, px * vec2(0.48, 0.48), centerZ, w);
  acc += farTap(uv, px * vec2(-0.48, 0.48), centerZ, w);
  acc += farTap(uv, px * vec2(0.48, -0.48), centerZ, w);
  acc += farTap(uv, px * vec2(-0.48, -0.48), centerZ, w);
  outputColor = vec4(acc / max(w, 0.001), inputColor.a);
}
`;

class DistanceBlur extends Effect {
  constructor(camera: THREE.Camera) {
    super('DistanceBlur', DISTANCE_BLUR, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, THREE.Uniform>([
        ['uNear', new THREE.Uniform(60)],
        ['uFar', new THREE.Uniform(120)],
        ['uCheap', new THREE.Uniform(0)],
        ['uSea', new THREE.Uniform(0)],
        ['uSeaY', new THREE.Uniform(0)],
        // The camera's own matrices (shared, so they follow it).
        ['uProjInv', new THREE.Uniform((camera as THREE.PerspectiveCamera).projectionMatrixInverse)],
        ['uCamWorld', new THREE.Uniform(camera.matrixWorld)],
      ]),
    });
  }

  /** Under water (eyes in the sea, its surface at `surfaceY`) what is above the surface is drawn soft. */
  setSea(on: boolean, surfaceY: number): void {
    this.uniforms.get('uSea')!.value = on ? 1 : 0;
    this.uniforms.get('uSeaY')!.value = surfaceY;
  }

  set(near: number, far: number, cheap = false): void {
    this.uniforms.get('uNear')!.value = near;
    this.uniforms.get('uFar')!.value = far;
    this.uniforms.get('uCheap')!.value = cheap ? 1 : 0;
  }
}

/**
 * Shafts of light that fan out from the sun (or the moon) and stay when it is out of the picture: the streaks come from where the light
 * lies in the sky, which may be above the top of the screen. (The shafts of `SunRays` need the disc in view to have anything to smear.)
 */
const SKY_RAYS = /* glsl */ `
uniform vec2 uSunUv;
uniform float uAmount;
uniform float uTime;
uniform vec3 uColor;

float lane(float i, float k) {
  return fract(sin(mod(i, k) * 127.1 + k * 311.7) * 43758.5453);
}

/** Smooth noise round the circle: k streaks' worth of lattice points, wrapping where the angle does. */
float around(float a, float k) {
  float t = a * k;
  float i = floor(t);
  float f = fract(t);
  f = f * f * (3.0 - 2.0 * f);
  return mix(lane(i, k), lane(i + 1.0, k), f);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  if (uAmount < 0.002) {
    outputColor = vec4(0.0);
    return;
  }
  vec2 p = uv - uSunUv;
  p.x *= resolution.x / resolution.y;
  float r = length(p);
  float a = atan(p.y, p.x) / 6.2831853 + 0.5;
  // Two sets of streaks of different widths, drifting slowly so that they breathe.
  float s1 = around(a + uTime * 0.004, 40.0);
  float s2 = around(a - uTime * 0.0027, 96.0);
  float s3 = around(a + uTime * 0.0013, 17.0);
  float streak = pow(clamp(s1 * 0.5 + s2 * 0.35 + s3 * 0.35, 0.0, 1.0), 2.4);
  // Strong round the light, thinning away from it; a long tail so that a sun above the picture still lays streaks across it.
  float fall = exp(-r * 1.15) * (0.25 + 0.75 * smoothstep(0.0, 0.5, r));
  // The sky takes the light fully; land and sea in the way take some of it.
  float seen = depth > 0.999 ? 1.0 : 0.5;
  outputColor = vec4(uColor * streak * fall * uAmount * seen, 1.0);
}
`;

class SkyRays extends Effect {
  constructor() {
    super('SkyRays', SKY_RAYS, {
      blendFunction: BlendFunction.SCREEN,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, THREE.Uniform>([
        ['uSunUv', new THREE.Uniform(new THREE.Vector2(0.5, 1.5))],
        ['uAmount', new THREE.Uniform(0)],
        ['uTime', new THREE.Uniform(0)],
        ['uColor', new THREE.Uniform(new THREE.Color(1, 0.93, 0.76))],
      ]),
    });
  }

  set(u: number, v: number, amount: number, color: THREE.Color, time: number): void {
    (this.uniforms.get('uSunUv')!.value as THREE.Vector2).set(u, v);
    this.uniforms.get('uAmount')!.value = amount;
    this.uniforms.get('uTime')!.value = time;
    (this.uniforms.get('uColor')!.value as THREE.Color).copy(color);
  }
}

/** The glow, which does none of its blurring while it is switched off. */
class Glow extends BloomEffect {
  paused = false;

  override update(renderer: THREE.WebGLRenderer, inputBuffer: THREE.WebGLRenderTarget, deltaTime?: number): void {
    if (!this.paused) super.update(renderer, inputBuffer, deltaTime);
  }
}

/** The height in pixels the sun's shafts are made at, whatever the size of the picture: they are soft, and stretched over it. */
const RAYS_HEIGHT = 288;

// The colour of the light on the picture: neutral at noon, golden at the end of the day, moonlit blue at night; and the shadows' tint.
const LIGHT_DAY = new THREE.Vector3(1.0, 0.985, 0.95);
const LIGHT_DUSK = new THREE.Vector3(1.22, 0.96, 0.72);
const LIGHT_NIGHT = new THREE.Vector3(0.9, 0.98, 1.18);
const SHADOW_DAY = new THREE.Vector3(0.0, 0.004, 0.012);
const SHADOW_DUSK = new THREE.Vector3(0.022, 0.0, 0.042);
const SHADOW_NIGHT = new THREE.Vector3(0.0, 0.004, 0.02);

const sstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The picture after the scene is drawn. In order: ambient occlusion (the soft dark where blocks meet each other, the ground, the player and
 * the props: the mesher's own occlusion only knows blocks), a blur that softens the distance, shafts of sunlight, glow round bright
 * things, the colour grade (tone curve, time-of-day tint, vignette), a blur behind open menus, and edge smoothing in place of the card's
 * multisampling (which cannot be used with the occlusion). It is made on first use; each part can be turned off and on while playing; with
 * all of them off the scene goes straight to the screen as before.
 *
 * The hand is drawn after it, straight onto the screen (see `HeldItem.render`). The sky stays the sky's own; the distance is this blur.
 */
export class PostFx {
  private composer: EffectComposer | null = null;
  private ao: N8AOPostPass | null = null;
  /** The sun's shafts, the glow and the colour grade are one pass over the picture, not three: each is a full screen of work less. */
  private fxPass: EffectPass | null = null;
  private rays: SunRays | null = null;
  private distanceBlur: DistanceBlur | null = null;
  private skyRays: SkyRays | null = null;
  private readonly skyRayColor = new THREE.Color();
  private readonly tmpC = new THREE.Vector3();
  private shafts: WaterShafts | null = null;
  private bloom: Glow | null = null;
  private grade: GradeEffect | null = null;
  private vignette: VignetteEffect | null = null;
  private blurPass: KawaseBlurPass | null = null;
  private flags: FxFlags = { ...DEFAULT_FX, ao: false, glow: false, grade: false, rays: false, menuBlur: false };
  /** How long the eyes have been under water (0 .. 0.6 s), and whether the occlusion is resting because of it. */
  private seaTime = 0;
  private aoRests = false;
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly shadow = new THREE.Vector3();
  private readonly light = new THREE.Vector3();

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly sun: THREE.Mesh,
    private readonly moon: THREE.Mesh,
  ) {}

  /** True while the picture goes through the passes (any part is on). */
  get on(): boolean {
    const f = this.flags;
    return f.ao || f.glow || f.grade || f.rays || f.menuBlur;
  }

  get current(): Readonly<FxFlags> {
    return this.flags;
  }

  private build(): void {
    const { renderer, scene, camera } = this;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const composer = new EffectComposer(renderer, { multisampling: 0 });
    composer.addPass(new RenderPass(scene, camera));

    const ao = new N8AOPostPass(scene, camera, size.x, size.y);
    // A few blocks of reach: the corners and creases of rooms, the feet, the hat against a wall; not whole walls (the mesher's own occlusion
    // is still there, so this is the gentler of the two). Half the resolution is a good deal cheaper and the depth-aware upscale keeps the edges.
    ao.configuration.aoRadius = 3;
    ao.configuration.distanceFalloff = 1;
    ao.configuration.intensity = 4.5;
    ao.configuration.aoSamples = 12;
    ao.configuration.denoiseSamples = 6;
    ao.configuration.denoiseIterations = 1;
    ao.configuration.halfRes = true;
    // See-through things (water above all) are drawn again on their own, and the occlusion fades out under them: otherwise the blocks of the
    // sea floor, seen through a lake, would print their dark creases on the surface of the water, and the lake would show squares.
    ao.configuration.transparencyAware = true;
    // The occlusion pass composes into a buffer of its own that is not labelled sRGB, while the picture it reads is (8 bits, sRGB): it
    // reads the colours back as linear light and stores them linear in 8 bits, where all the dark colours (the night sky, the shade)
    // are crushed into a few bands and black. Label the buffer the same as the picture and it is stored the same way.
    const internals = ao as unknown as { outputTargetInternal: THREE.WebGLRenderTarget };
    internals.outputTargetInternal.dispose();
    internals.outputTargetInternal = new THREE.WebGLRenderTarget(size.x, size.y, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      colorSpace: composer.inputBuffer.texture.colorSpace,
    });    composer.addPass(ao);

    const rays = new SunRays(camera, this.sun, {
      samples: 32,
      density: 0.92,
      decay: 0.93,
      weight: 0.45,
      exposure: 0.8,
      clampMax: 0.9,
      blur: true,
      kernelSize: KernelSize.SMALL,
      resolutionY: RAYS_HEIGHT,
    });
    // Bright things only: the threshold is above what lit snow and sky reach.
    const bloom = new Glow({ luminanceThreshold: 0.95, luminanceSmoothing: 0.3, intensity: 0.6, radius: 0.75, mipmapBlur: true, levels: 6 });
    const grade = new GradeEffect();
    const vignette = new VignetteEffect({ offset: 0.45, darkness: 0.42 });
    const shafts = new WaterShafts(rays.texture);
    const distanceBlur = new DistanceBlur(camera);
    // The water warp in the grade reads the original picture, so anything drawn before it is wiped
    // while the eyes are under. The sea rays come after the grade, or the water swallows them.
    // (The blur has a pass of its own, before that one: under water the warp in the grade reads the picture as it came in and would wipe it.)
    const skyRays = new SkyRays();
    composer.addPass(new EffectPass(camera, distanceBlur, skyRays));
    this.skyRays = skyRays;
    const fxPass = new EffectPass(camera, rays, bloom, grade, vignette, shafts);
    composer.addPass(fxPass);

    const blurPass = new KawaseBlurPass({ kernelSize: KernelSize.LARGE, resolutionScale: 0.5 });
    composer.addPass(blurPass);
    composer.addPass(new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.MEDIUM })));

    this.composer = composer;
    this.ao = ao;
    this.fxPass = fxPass;
    this.rays = rays;
    this.distanceBlur = distanceBlur;
    this.shafts = shafts;
    this.bloom = bloom;
    this.grade = grade;
    this.vignette = vignette;
    this.blurPass = blurPass;
    this.apply();
  }

  setFlags(flags: FxFlags): void {
    this.flags = { ...flags };
    if (this.on && !this.composer) this.build();
    this.apply();
  }

  private apply(): void {
    if (!this.composer) return;
    const f = this.flags;
    this.ao!.enabled = f.ao;
    this.showRays(f.rays);
    this.bloom!.paused = !f.glow;
    this.bloom!.blendMode.opacity.value = f.glow ? 1 : 0;
    this.grade!.blendMode.opacity.value = f.grade ? 1 : 0;
    this.vignette!.blendMode.opacity.value = f.grade ? 1 : 0;
    this.blurPass!.enabled = f.menuBlur;
  }

  /** The sun's shafts on or off for this frame (off: none of their passes run and they add nothing), and with them the pass they share. */
  private showRays(on: boolean): void {
    const f = this.flags;
    this.rays!.paused = !on;
    this.rays!.blendMode.opacity.value = on ? 1 : 0;
    this.fxPass!.enabled = on || f.glow || f.grade;
  }

  /** The window or the resolution changed (the renderer has already been told). */
  resize(width: number, height: number): void {
    this.composer?.setSize(width, height, false);
  }

  /** Fit the passes to the moment (the time of day, the weather, where the sun is on the screen), then draw the scene through them. */
  render(frame: FxFrame): void {
    const composer = this.composer;
    if (!composer) return;
    const f = this.flags;
    const open = 1 - frame.underground;

    let shaftAmt = 0;
    if (f.rays) {
      // By day the shafts come from the sun. At night the same pass uses the moon, but the
      // light dies close to the disc: the moon does not throw rays the way the sun does.
      const night = 1 - frame.day;
      const useMoon = night > frame.day;
      const source = useMoon ? this.moon : this.sun;
      if (this.rays!.lightSource !== source) this.rays!.lightSource = source;
      const lightDist = source.getWorldPosition(this.tmpA).sub(this.camera.position).length();
      this.tmpA.normalize();
      this.camera.getWorldDirection(this.tmpB);
      const facing = sstep(0.15, 0.7, this.tmpA.dot(this.tmpB));
      const through = frame.underwater ? (frame.overhead ?? 1) : 1;
      const strength = useMoon
        ? frame.blackMoon
          ? 0
          : facing * open * (1 - frame.rain) * night * 0.18 * through
        : frame.underwater
          ? facing * (1 - frame.rain) * (0.3 + 0.7 * frame.dusk) * frame.day * through * 0.6
          : facing * open * (1 - frame.rain) * (0.3 + 0.7 * frame.dusk) * frame.day;
      const mat = this.rays!.godRaysMaterial;
      mat.exposure = (useMoon ? 0.35 : 0.9) * strength;
      mat.weight = useMoon ? 0.14 : 0.45;
      mat.decay = useMoon ? 0.8 : 0.93;
      // The warp keeps replacing the picture for a moment after the eyes leave the water, and it
      // erases rays drawn before it. Keep the rays on the later pass until that warp is gone.
      const sea = frame.underwater || (frame.warp ?? 0) > 0.001;
      if (sea) {
        // The library blend sits before the water warp, which would erase it. Draw the real disc
        // into the ray picture, and put that picture on after the warp.
        const show = frame.warm === true || strength > 0.02;
        this.rays!.throughWater = true;
        this.rays!.paused = !show;
        this.rays!.blendMode.opacity.value = 0;
        this.fxPass!.enabled = true;
        shaftAmt = show ? 1 : 0;
      } else {
        this.rays!.throughWater = false;
        this.showRays(frame.warm === true || strength > 0.02);
        shaftAmt = 0;
      }
      this.shafts!.setAmount(shaftAmt, Math.max(1, lightDist - 6));
    }

    if (!f.rays) {
      this.rays!.throughWater = false;
      this.shafts!.setAmount(0);
    }
    if (shaftAmt > 0.001) this.fxPass!.enabled = true;

    if (f.glow) {
      // Light things stand out more the darker it is; underwater and in the open they are tamer.
      const dark = 1 - frame.day * open;
      this.bloom!.intensity = 0.45 + 0.55 * dark;
    }

    if (f.grade) {
      // Golden light and violet shadows at dusk, cool at night, almost neutral at noon; none of it deep underground.
      const nightAmt = 1 - frame.day;
      this.light.copy(LIGHT_DAY).lerp(LIGHT_NIGHT, nightAmt).lerp(LIGHT_DUSK, frame.dusk);
      this.shadow.copy(SHADOW_DAY).lerp(SHADOW_NIGHT, nightAmt).lerp(SHADOW_DUSK, frame.dusk);
      let amount = (0.55 + 0.45 * frame.dusk) * (1 - 0.7 * frame.underground) * (1 - 0.6 * frame.rain);
      if (frame.blackMoon) {
        this.shadow.setScalar(0);
        amount *= 0.25;
      }
      this.grade!.set(this.shadow, this.light, amount, 1.06 + 0.14 * frame.dusk);
    }
    // Under water the occlusion is the most expensive part of the picture (it draws the whole scene again for its depth, and the sea a
    // third and fourth time) and the haze hides what it would darken. It rests while the eyes are under, with a short delay either way
    // so that bobbing at the surface does not make it blink.
    this.seaTime = Math.min(0.6, Math.max(0, this.seaTime + (frame.underwater ? frame.dt : -2 * frame.dt)));
    if (this.seaTime >= 0.6) this.aoRests = true;
    else if (this.seaTime <= 0) this.aoRests = false;
    this.ao!.enabled = f.ao && (frame.warm === true || !this.aoRests);
    this.distanceBlur!.set(frame.fogNear, frame.fogFar, frame.underwater);
    this.distanceBlur!.setSea(frame.underwater && frame.seaOpen !== false, frame.surfaceY);
    this.setSkyRays(frame, open);
    // The blur lives in this pass, so the pass stays on even when the colour grade and the shafts are off.
    this.fxPass!.enabled = true;

    const warp = frame.warp ?? 0;
    this.grade?.setWarp(warp, performance.now() / 1000);
    if (warp > 0.02) {
      this.fxPass!.enabled = true;
      if (this.grade) this.grade.blendMode.opacity.value = 1;
    } else if (!f.grade && this.grade) this.grade.blendMode.opacity.value = 0;

    this.blurPass!.enabled = f.menuBlur && frame.menu;
    composer.render(frame.dt);
  }

  /** The fan of light from the sun or the moon, wherever it is in the sky (see `SkyRays`). Off under water, under rock, and in a black moon's night. */
  private setSkyRays(frame: FxFrame, open: number): void {
    const fx = this.skyRays;
    if (!fx) return;
    const night = 1 - frame.day;
    const moon = night > frame.day;
    this.camera.getWorldDirection(this.tmpB);
    // Where the light lies on the screen (it may be beyond the edge), and whether it is in front of the eyes at all.
    const facing = frame.sunDir.dot(this.tmpB);
    const toward = sstep(-0.05, 0.4, facing);
    let amount = 0;
    if (this.flags.rays && !frame.underwater && (frame.warp ?? 0) < 0.02 && toward > 0 && !(moon && frame.blackMoon)) {
      const base = moon ? 0.16 * night : (0.34 + 0.3 * frame.dusk) * frame.day;
      amount = base * toward * open * (1 - 0.8 * frame.rain);
    }
    if (frame.warm === true) amount = Math.max(amount, 0.001);
    if (amount <= 0.0005) {
      fx.set(0.5, 2, 0, this.skyRayColor, 0);
      return;
    }
    this.tmpC.copy(this.camera.position).addScaledVector(frame.sunDir, 100).project(this.camera);
    this.skyRayColor.setRGB(moon ? 0.55 : 1, moon ? 0.7 : 0.93 - 0.1 * frame.dusk, moon ? 1 : 0.76 - 0.2 * frame.dusk);
    fx.set(this.tmpC.x * 0.5 + 0.5, this.tmpC.y * 0.5 + 0.5, amount, this.skyRayColor, performance.now() / 1000);
  }

  /** For tuning and the debug hook. */
  get occlusion(): N8AOPostPass | null {
    return this.ao;
  }
  get glowEffect(): BloomEffect | null {
    return this.bloom;
  }
  get raysEffect(): GodRaysEffect | null {
    return this.rays;
  }

  dispose(): void {
    this.composer?.dispose();
    this.composer = null;
    this.ao = null;
    this.fxPass = null;
    this.rays = null;
    this.distanceBlur = null;
    this.skyRays = null;
    this.shafts = null;
    this.bloom = null;
    this.grade = null;
    this.vignette = null;
    this.blurPass = null;
    this.flags = { ao: false, glow: false, grade: false, rays: false, menuBlur: false };
  }
}
