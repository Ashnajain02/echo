import { MOON_DAYS, isNightPage } from './types';
import type { Intensity, NightPageCategory, Palette, TimeOfDay, WeatherCategory, WeatherScene } from './types';
import {
  Rgb,
  clamp,
  cloudSprite,
  coronaSprite,
  flakeSprite,
  hash,
  moonSprite,
  rgba,
  smoothstep,
  streakSprite,
  vaporSprite,
  wispSprite,
} from './sprites';

/**
 * Each scene is a pure function of screen size and time, so it looks the same
 * at any refresh rate, and resizing or rotating the screen just redraws it.
 *
 * Two measures keep every screen in proportion:
 *   span  - overall screen size (√area). The sun, moon and clouds are sized from
 *           it, so they fill a phone as generously as a desktop.
 *   scale - a gentle multiplier for rain, snow and stars, which should stay
 *           nearly the same real size everywhere. Bigger screens get more of
 *           them rather than bigger ones.
 */
export interface Frame {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  /** Seconds. */
  t: number;
  span: number;
  scale: number;
}

export type Scene = (frame: Frame) => void;

const REFERENCE_SPAN = 1012; // a 1280 x 800 window

export function createFrame(ctx: CanvasRenderingContext2D, w: number, h: number, t: number): Frame {
  const span = Math.sqrt(w * h);
  return { ctx, w, h, t, span, scale: clamp(span / REFERENCE_SPAN, 0.8, 1.35) };
}

/** How many particles keep the density of `atReference` on this screen. */
const countFor = ({ span, scale }: Frame, atReference: number) =>
  Math.round(atReference * Math.pow(span / REFERENCE_SPAN / scale, 2));

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const wrap = (value: number, length: number) => ((value % length) + length) % length;

/** A tint over the whole page that deepens toward one edge. */
function drawWash({ ctx, w, h }: Frame, color: Rgb, top: number, bottom: number) {
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  gradient.addColorStop(0, rgba(color, top));
  gradient.addColorStop(1, rgba(color, bottom));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
}

function drawGlow({ ctx }: Frame, x: number, y: number, radius: number, color: Rgb, alpha: number) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  // Falls off quickly, then lingers, the way light scatters in air.
  for (const [stop, strength] of [[0, 1], [0.2, 0.72], [0.4, 0.38], [0.6, 0.16], [0.8, 0.045], [1, 0]]) {
    gradient.addColorStop(stop, rgba(color, alpha * strength));
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

// --- Sun, moon and stars ---

const sunRadius = ({ span }: Frame) => span * 0.26;

interface SunLook {
  glow: Rgb;
  corona: Rgb;
  /** Center to edge. */
  disc: [stop: number, color: Rgb, alpha: number][];
}

const SUN_LOOKS: Record<'day' | 'sunset', SunLook> = {
  day: {
    glow: [250, 208, 122],
    corona: [250, 206, 116],
    disc: [[0, [255, 253, 240], 1], [0.45, [255, 248, 218], 0.95], [0.85, [255, 235, 178], 0.75], [1, [255, 230, 166], 0]],
  },
  sunset: {
    glow: [240, 172, 128],
    corona: [240, 168, 122],
    disc: [[0, [255, 238, 204], 0.95], [0.5, [255, 222, 180], 0.9], [0.88, [249, 199, 160], 0.75], [1, [247, 192, 156], 0]],
  },
};

interface Sun {
  x: number;
  y: number;
  radius: number;
  look: SunLook;
}

function drawSun(frame: Frame, { x, y, radius, look }: Sun) {
  const { ctx, t } = frame;
  const breath = 1 + 0.03 * Math.sin(t / 3);

  drawGlow(frame, x, y, radius * 3.1 * breath, look.glow, 0.45);

  const corona = coronaSprite(look.corona);
  const reach = radius * 2.5 * breath;
  ctx.globalAlpha = 0.1;
  for (const turn of [t / 90, -t / 130 + 2]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.drawImage(corona, -reach, -reach, reach * 2, reach * 2);
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // The light sits slightly high on the disc, so it reads as a sphere.
  const disc = ctx.createRadialGradient(x, y - radius * 0.2, 0, x, y, radius);
  for (const [stop, color, alpha] of look.disc) disc.addColorStop(stop, rgba(color, alpha));
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

const NIGHT_SKY: Rgb = [44, 62, 122];

interface Moon {
  x: number;
  y: number;
  radius: number;
  day: number;
}

/** The moon's radius, as a share of `span`. */
const MOON_RADIUS = 0.12;
// Painting a moon takes a moment, so there are two sizes: enough for a phone,
// and enough for a large screen.
const MOON_SPRITE_SIZES = [256, 512];

const moonSpriteFor = (day: number, pixelWidth: number) =>
  moonSprite(day / MOON_DAYS, MOON_SPRITE_SIZES.find(size => size >= pixelWidth) ?? MOON_SPRITE_SIZES[1]);

/**
 * Paints the moon for a screen this size ahead of time, so the first night
 * shown doesn't stall while it is painted.
 */
export function prepareMoon(day: number, width: number, height: number, pixelRatio: number) {
  if (day !== 0) moonSpriteFor(day, Math.sqrt(width * height) * MOON_RADIUS * 2 * pixelRatio);
}

function drawMoon(frame: Frame, { x, y, radius, day }: Moon) {
  if (day === 0) return; // A new moon can't be seen.
  const illuminated = (1 - Math.cos((day / MOON_DAYS) * Math.PI * 2)) / 2;
  drawGlow(frame, x, y, radius * 3.4, [255, 250, 232], 0.12 + 0.48 * illuminated);
  const pixelRatio = frame.ctx.getTransform().a;
  frame.ctx.drawImage(moonSpriteFor(day, radius * 2 * pixelRatio), x - radius, y - radius, radius * 2, radius * 2);
}

function drawStars(frame: Frame, atReference: number, moon: Moon) {
  const { ctx, w, h, t, scale } = frame;
  const count = countFor(frame, atReference);
  const star = flakeSprite([255, 246, 220], 0.2);
  for (let i = 0; i < count; i++) {
    const x = hash(i * 3.1) * w;
    const y = Math.pow(hash(i * 5.3 + 1), 1.2) * h * 0.95;
    // The moon hides what is behind it, its dark side included.
    if (moon.day !== 0 && Math.hypot(x - moon.x, y - moon.y) < moon.radius * 1.08) continue;
    // Mostly faint pinpricks, with a few bright ones.
    const brightness = Math.pow(hash(i * 7.7 + 2), 4);
    const twinkle = 0.8 + 0.2 * Math.sin(t * (0.5 + hash(i) * 1.1) + i);
    const size = (1.1 + brightness * 1.9) * scale;

    ctx.globalAlpha = (0.65 + brightness * 0.35) * twinkle;
    const halo = size * 3;
    ctx.drawImage(star, x - halo, y - halo, halo * 2, halo * 2);
    ctx.fillStyle = '#fffdf4';
    ctx.beginPath();
    ctx.arc(x, y, size * 0.75, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

const SHOOTING_STAR_SECONDS = 1.3;

/** One streak every `every` seconds, at a random moment in each stretch. */
function drawShootingStar(frame: Frame, every: number) {
  const { ctx, w, h, t, span, scale } = frame;
  const slot = Math.floor(t / every);
  const progress = (t - slot * every - hash(slot) * every * 0.75) / SHOOTING_STAR_SECONDS;
  if (progress <= 0 || progress >= 1) return;

  const direction = hash(slot + 0.5) > 0.5 ? 1 : -1;
  const travel = span * 0.5 * (1 - Math.pow(1 - progress, 2));
  const x = w * (0.5 - direction * lerp(0.1, 0.4, hash(slot + 0.2))) + direction * travel * 0.9;
  const y = h * lerp(0.06, 0.3, hash(slot + 0.7)) + travel * 0.42;
  const tail = span * 0.2 * Math.sin(Math.PI * progress);
  const tailX = x - direction * tail * 0.906;
  const tailY = y - tail * 0.423;

  const gradient = ctx.createLinearGradient(x, y, tailX, tailY);
  gradient.addColorStop(0, 'rgba(255, 253, 244, 0.95)');
  gradient.addColorStop(0.3, 'rgba(255, 244, 214, 0.45)');
  gradient.addColorStop(1, 'rgba(255, 240, 205, 0)');
  ctx.strokeStyle = gradient;
  ctx.lineWidth = 2 * scale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(tailX, tailY);
  ctx.stroke();
}

// --- Clouds and mist ---

interface CloudColors {
  lit: Rgb;
  shaded: Rgb;
}

const CLOUD_COLORS: Record<TimeOfDay, CloudColors> = {
  sunrise: { lit: [255, 243, 234], shaded: [212, 184, 194] },
  day: { lit: [255, 254, 252], shaded: [190, 198, 211] },
  sunset: { lit: [255, 236, 216], shaded: [214, 182, 178] },
  night: { lit: [222, 227, 239], shaded: [176, 185, 210] },
};

function drawClouds({ ctx, w, h, t, span }: Frame, { lit, shaded }: CloudColors) {
  // Far to near: smaller, higher and slower first.
  const clouds = [
    { x: 0.62, y: 0.1, size: 0.55, speed: 5, alpha: 0.85 },
    { x: 0.1, y: 0.2, size: 0.65, speed: 6, alpha: 0.8 },
    { x: 0.4, y: 0.37, size: 0.95, speed: 9, alpha: 0.95 },
    { x: 0.92, y: 0.6, size: 0.8, speed: 8, alpha: 0.75 },
    { x: 0.02, y: 0.72, size: 1.05, speed: 11, alpha: 0.8 },
  ];
  clouds.forEach((cloud, i) => {
    const width = span * cloud.size;
    const height = width * (200 / 360);
    const x = wrap(cloud.x * (w + width) + t * cloud.speed, w + width) - width;
    const y = cloud.y * h - height / 2 + Math.sin(t / 14 + i * 2) * 4;
    ctx.globalAlpha = cloud.alpha;
    ctx.drawImage(cloudSprite(lit, shaded, i % 3), x, y, width, height);
  });
  ctx.globalAlpha = 1;
}

interface VaporBand {
  y: number;
  height: number;
  speed: number;
  alpha: number;
}

/** Bands of a sprite that tiles sideways. `spriteFor` picks each band's texture from three. */
function drawBands({ ctx, w, h, t, span }: Frame, spriteFor: (seed: number) => HTMLCanvasElement, bands: VaporBand[]) {
  bands.forEach((band, i) => {
    const height = band.height * h;
    // Width follows the screen's overall size so the billows keep their
    // proportions on a tall phone instead of being stretched with the band.
    // Whole pixels, or a hairline shows where one tile meets the next.
    const width = Math.round(Math.max(span * 2.6, height * 4));
    const offset = Math.round(wrap(t * band.speed + i * width * 0.37, width));
    ctx.globalAlpha = band.alpha * (0.9 + 0.1 * Math.sin(t / 9 + i * 2));
    for (let x = offset - width; x < w; x += width) {
      ctx.drawImage(spriteFor(i % 3), x, band.y * h - height / 2, width, height);
    }
  });
  ctx.globalAlpha = 1;
}

const drawVapor = (frame: Frame, color: Rgb, stretch: number, bands: VaporBand[]) =>
  drawBands(frame, seed => vaporSprite(color, stretch, seed), bands);

// --- Sunrise ---

/** Top to bottom: clear blue, lilac, then pink over a last band of dusk. */
const SUNRISE_SKY: [stop: number, color: Rgb][] = [
  [0, [180, 208, 234]],
  [0.35, [200, 214, 238]],
  [0.62, [226, 219, 237]],
  [0.85, [243, 217, 228]],
  [1, [220, 219, 238]],
];
const SUNRISE_CLOUD_LIT: Rgb = [255, 210, 202];
const SUNRISE_CLOUD_SHADED: Rgb = [236, 200, 218];

/** Blue sky with pink cloud torn across it. The sun isn't up yet. */
function drawSunriseSky(frame: Frame) {
  const { ctx, w, h } = frame;
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  for (const [stop, color] of SUNRISE_SKY) gradient.addColorStop(stop, rgba(color, 0.92));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);

  drawBands(frame, seed => wispSprite(SUNRISE_CLOUD_LIT, SUNRISE_CLOUD_SHADED, seed), [
    { y: 0.12, height: 0.42, speed: 4, alpha: 0.75 },
    { y: 0.42, height: 0.5, speed: 6, alpha: 0.95 },
    { y: 0.8, height: 0.34, speed: 5, alpha: 0.95 },
  ]);
}

// --- Rain and snow ---

interface Fall {
  color: Rgb;
  count: number;
  /** [farthest, nearest], in reference pixels. */
  length: [number, number];
  width: [number, number];
  speed: [number, number];
  alpha: [number, number];
  slant: number;
}

function drawStreaks(frame: Frame, fall: Fall) {
  const { ctx, w, h, t, scale } = frame;
  const drop = streakSprite(fall.color);
  const count = countFor(frame, fall.count);
  ctx.save();
  // Lean the whole sheet of rain at once so every drop falls the same way.
  ctx.transform(1, 0, -fall.slant, 1, 0, 0);
  for (let i = 0; i < count; i++) {
    // Squared: most drops are distant, a few pass close by.
    const depth = Math.pow(hash(i * 1.7), 2);
    const length = lerp(...fall.length, depth) * scale;
    const width = lerp(...fall.width, depth) * scale;
    const distance = hash(i * 3.3) * h * 4 + t * lerp(...fall.speed, depth) * scale;
    const run = h + length;
    // A different column on every pass, so the pattern never visibly loops.
    const x = hash(i + Math.floor(distance / run) * 9.17) * (w + fall.slant * h);
    ctx.globalAlpha = lerp(...fall.alpha, depth);
    ctx.drawImage(drop, x - width, (distance % run) - length, width * 2, length);
  }
  ctx.restore();
}

const WHITE: Rgb = [255, 255, 255];

function drawFlakes(frame: Frame, atReference: number, shaded: Rgb) {
  const { ctx, w, h, t, scale } = frame;
  const count = countFor(frame, atReference);
  for (let i = 0; i < count; i++) {
    const depth = Math.pow(hash(i * 1.9), 1.8);
    // The nearest flakes are large, faint and out of focus.
    const near = depth > 0.72;
    const radius = (near ? lerp(7, 13, hash(i * 4.1)) : lerp(2.2, 6, depth / 0.72)) * scale;
    const distance = hash(i * 3.7) * h * 4 + t * lerp(20, 62, depth) * scale;
    const run = h + radius * 2;
    const sway =
      Math.sin(t * lerp(0.3, 0.7, hash(i * 2.3)) + i) * lerp(8, 24, depth) * scale +
      Math.sin(t * 1.3 + i * 2) * 3 * scale;
    const x = hash(i + Math.floor(distance / run) * 9.17) * w + sway;
    const y = (distance % run) - radius;
    // Most catch the light; the rest are in shade, so they show on pale paper.
    const lit = i % 3 !== 0;
    ctx.globalAlpha = (near ? 0.5 : lerp(0.75, 1, depth)) * (lit ? 1 : 0.6);
    ctx.drawImage(flakeSprite(lit ? WHITE : shaded, near ? 0.1 : 0.4), x - radius, y - radius, radius * 2, radius * 2);
  }
  ctx.globalAlpha = 1;
}

const rainColor = (time: TimeOfDay): Rgb => (time === 'night' ? [84, 104, 144] : [100, 126, 156]);
const STORM_SKY: Rgb = [92, 102, 128];

const LIGHTNING_SECONDS = 1.8;
// Each flash waits this long into its slot, so time 0 is always calm.
const LIGHTNING_EARLIEST = 2;

interface Lightning {
  /** Seconds between flashes. */
  every: number;
  /** How many seconds, past the earliest, a flash may start. Keep every ≥ earliest + spread + its length. */
  spread: number;
  /** Radius of the bloom, as a share of `span`. */
  reach: number;
}

/** Distant lightning: a slow bloom inside the clouds, never a hard flash. */
function drawLightning(frame: Frame, { every, spread, reach }: Lightning) {
  const { w, h, t, span } = frame;
  const slot = Math.floor(t / every);
  const age = t - slot * every - LIGHTNING_EARLIEST - hash(slot * 1.3) * spread;
  if (age <= 0 || age >= LIGHTNING_SECONDS) return;

  const strength = smoothstep(0, 0.12, age) * Math.pow(1 - age / LIGHTNING_SECONDS, 2);
  const x = w * lerp(0.15, 0.85, hash(slot * 2.9));
  drawGlow(frame, x, h * 0.12, span * reach, [255, 252, 248], 0.9 * strength);
}

// --- Scenes ---

type SceneBuilder = (scene: WeatherScene) => Scene;

/** `amount` is how much falls; `force` is how long and fast each drop is. */
const STRENGTH: Record<Intensity, { amount: number; force: number; gloom: number }> = {
  light: { amount: 0.6, force: 0.8, gloom: 0.7 },
  moderate: { amount: 1, force: 1, gloom: 1 },
  heavy: { amount: 1.9, force: 1.3, gloom: 1.3 },
};

/** The same rain, lighter or heavier. */
function withStrength(fall: Fall, intensity: Intensity): Fall {
  const { amount, force } = STRENGTH[intensity];
  const scaled = ([far, near]: [number, number]): [number, number] => [far * force, near * force];
  return { ...fall, count: fall.count * amount, length: scaled(fall.length), speed: scaled(fall.speed) };
}

// Seconds between shooting stars.
const EVENING_SHOOTING_STAR_EVERY = 16;
const NIGHT_PAGE_SHOOTING_STAR_EVERY = 5;

const SUNSET_SKY: Rgb = [232, 172, 146];

const clear: SceneBuilder = ({ timeOfDay: time, moonDay }) => frame => {
  const { w, h, span } = frame;
  if (time === 'night') {
    drawWash(frame, NIGHT_SKY, 0.21, 0.1);
    const moon = { x: w * 0.76, y: h * 0.2, radius: span * MOON_RADIUS, day: moonDay ?? 0 };
    drawStars(frame, 130, moon);
    drawMoon(frame, moon);
    drawShootingStar(frame, EVENING_SHOOTING_STAR_EVERY);
  } else if (time === 'sunset') {
    drawWash(frame, SUNSET_SKY, 0.02, 0.2);
    drawSun(frame, { x: w / 2, y: h * 0.56, radius: sunRadius(frame) * 1.08, look: SUN_LOOKS.sunset });
    // Haze gathering along the horizon, across the lower half of the sun.
    drawVapor(frame, [250, 222, 200], 2, [
      { y: 0.68, height: 0.24, speed: 5, alpha: 0.7 },
      { y: 0.84, height: 0.36, speed: -4, alpha: 0.6 },
    ]);
  } else if (time === 'sunrise') {
    drawSunriseSky(frame);
  } else {
    drawSun(frame, { x: w / 2, y: h * 0.44, radius: sunRadius(frame), look: SUN_LOOKS.day });
  }
};

const partlyCloudy: SceneBuilder = ({ timeOfDay: time, moonDay }) => frame => {
  const { w, h, span } = frame;
  if (time === 'night') {
    drawWash(frame, NIGHT_SKY, 0.21, 0.1);
    const moon = { x: w * 0.7, y: h * 0.24, radius: span * MOON_RADIUS, day: moonDay ?? 0 };
    drawStars(frame, 70, moon);
    drawMoon(frame, moon);
  } else if (time === 'sunrise') {
    drawSunriseSky(frame);
  } else {
    if (time === 'sunset') drawWash(frame, SUNSET_SKY, 0.02, 0.18);
    else drawWash(frame, [150, 182, 214], 0.2, 0.04);
    drawSun(frame, { x: w * 0.64, y: h * 0.3, radius: sunRadius(frame) * 0.85, look: SUN_LOOKS[time] });
  }
  drawClouds(frame, CLOUD_COLORS[time]);
};

const VAPOR_COLORS: Record<TimeOfDay, Rgb> = {
  sunrise: [170, 156, 166],
  day: [150, 157, 168],
  sunset: [172, 152, 152],
  night: [130, 139, 166],
};

const cloudy: SceneBuilder = ({ timeOfDay: time }) => frame => {
  drawWash(frame, VAPOR_COLORS[time], 0.16, 0.04);
  drawVapor(frame, VAPOR_COLORS[time], 1.5, [
    { y: 0.14, height: 0.55, speed: 7, alpha: 0.42 },
    { y: 0.38, height: 0.6, speed: 11, alpha: 0.32 },
    { y: 0.74, height: 0.6, speed: 9, alpha: 0.24 },
  ]);
};

const fog: SceneBuilder = ({ timeOfDay: time }) => frame => {
  drawWash(frame, VAPOR_COLORS[time], 0.08, 0.16);
  // Thin sheets sliding past each other, thickening toward the ground.
  drawVapor(frame, VAPOR_COLORS[time], 1.8, [
    { y: 0.24, height: 0.6, speed: 9, alpha: 0.2 },
    { y: 0.5, height: 0.6, speed: -7, alpha: 0.24 },
    { y: 0.76, height: 0.6, speed: 12, alpha: 0.28 },
    { y: 0.98, height: 0.6, speed: -9, alpha: 0.34 },
  ]);
};

const drizzle: SceneBuilder = ({ timeOfDay: time, intensity }) => frame => {
  drawWash(frame, VAPOR_COLORS[time], 0.14 * STRENGTH[intensity].gloom, 0.03);
  drawVapor(frame, VAPOR_COLORS[time], 2, [{ y: 0.12, height: 0.5, speed: 6, alpha: 0.3 }]);
  drawStreaks(frame, withStrength({
    color: rainColor(time),
    count: 270,
    length: [8, 18],
    width: [0.8, 1.3],
    speed: [150, 270],
    alpha: [0.4, 0.75],
    slant: 0.04,
  }, intensity));
};

const rain: SceneBuilder = ({ timeOfDay: time, intensity }) => frame => {
  drawWash(frame, rainColor(time), 0.18 * STRENGTH[intensity].gloom, 0.04);
  drawStreaks(frame, withStrength({
    color: rainColor(time),
    count: 210,
    length: [18, 58],
    width: [0.8, 1.9],
    speed: [420, 900],
    alpha: [0.38, 0.75],
    slant: 0.07,
  }, intensity));
};

interface StormLook {
  cloud: Rgb;
  /** How thick the two cloud bands are. */
  cloudAlpha: [number, number];
  rain: Rgb;
  lightning: Lightning;
}

const storm = (look: StormLook): Scene => frame => {
  drawWash(frame, look.cloud, 0.18, 0.08);
  drawVapor(frame, look.cloud, 1.5, [
    { y: 0.08, height: 0.5, speed: 14, alpha: look.cloudAlpha[0] },
    { y: 0.26, height: 0.5, speed: 22, alpha: look.cloudAlpha[1] },
  ]);
  drawLightning(frame, look.lightning);
  drawStreaks(frame, {
    color: look.rain,
    count: 270,
    length: [26, 76],
    width: [0.8, 2],
    speed: [560, 1150],
    alpha: [0.4, 0.75],
    slant: 0.16,
  });
};

const thunder: SceneBuilder = ({ timeOfDay: time }) =>
  storm({ cloud: STORM_SKY, cloudAlpha: [0.24, 0.18], rain: rainColor(time), lightning: { every: 14, spread: 8, reach: 0.85 } });

/**
 * On the dark page a dark storm vanishes, so here the clouds are pale, as if
 * lit from inside, and the lightning comes twice as often.
 */
const eveningThunder: SceneBuilder = () =>
  storm({ cloud: [150, 160, 192], cloudAlpha: [0.5, 0.38], rain: [180, 196, 228], lightning: { every: 7, spread: 3.2, reach: 1.1 } });

const SNOW_SKY: Record<TimeOfDay, Rgb> = {
  sunrise: [180, 164, 184],
  day: [150, 168, 194],
  sunset: [178, 162, 180],
  night: [84, 100, 140],
};
const flakeColor = (time: TimeOfDay): Rgb => (time === 'night' ? [146, 158, 186] : [156, 168, 188]);

const sleet: SceneBuilder = ({ timeOfDay: time, intensity }) => frame => {
  drawWash(frame, SNOW_SKY[time], time === 'night' ? 0.24 : 0.32, 0.12);
  drawStreaks(frame, withStrength({
    color: rainColor(time),
    count: 120,
    length: [10, 26],
    width: [0.8, 1.6],
    speed: [320, 560],
    alpha: [0.4, 0.7],
    slant: 0.1,
  }, intensity));
  drawFlakes(frame, 130 * STRENGTH[intensity].amount, flakeColor(time));
};

const snow: SceneBuilder = ({ timeOfDay: time, intensity }) => frame => {
  drawWash(frame, SNOW_SKY[time], time === 'night' ? 0.24 : 0.34, 0.16);
  drawFlakes(frame, 300 * STRENGTH[intensity].amount, flakeColor(time));
};

const SCENES: Record<WeatherCategory, SceneBuilder> = {
  clear,
  'partly-cloudy': partlyCloudy,
  cloudy,
  fog,
  drizzle,
  rain,
  thunder,
  sleet,
  snow,
};

// --- Night page ---
// On day paper a clear or cloudy night gets a deep sky of its own, and the
// page's colors turn to night with it. Evening colors keep the scenes above.

const NIGHT_PAGE_SKY: [stop: number, color: Rgb][] = [[0, [20, 27, 48]], [0.55, [31, 40, 66]], [1, [52, 58, 82]]];
const MOONLIGHT: Rgb = [150, 165, 205];
const NIGHT_PAGE_CLOUDS: CloudColors = { lit: [96, 108, 146], shaded: [46, 56, 88] };
const NIGHT_PAGE_VAPOR: Rgb = [92, 102, 138];

function drawNightSky(frame: Frame) {
  const { ctx, w, h, span } = frame;
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  for (const [stop, color] of NIGHT_PAGE_SKY) gradient.addColorStop(stop, rgba(color, 1));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
  // Faint warmth along the horizon, from lights far off.
  drawGlow(frame, w / 2, h * 1.05, span * 0.75, [120, 100, 120], 0.25);
}

const nightPageMoon = ({ w, h, span }: Frame, moonDay: number | null): Moon =>
  ({ x: w * 0.76, y: h * 0.2, radius: span * MOON_RADIUS, day: moonDay ?? 0 });

/** Moonlight spread wide across the sky, brighter as the moon fills. */
function drawMoonlight(frame: Frame, { x, y, day }: Moon, alpha: number) {
  if (day === 0) return;
  const illuminated = (1 - Math.cos((day / MOON_DAYS) * Math.PI * 2)) / 2;
  drawGlow(frame, x, y, frame.span * 0.6, MOONLIGHT, alpha * (0.3 + 0.7 * illuminated));
}

/** Pinpricks, mostly faint, thinning toward the horizon. */
function drawFineStars(frame: Frame, atReference: number, moon: Moon) {
  const { ctx, w, h, t, scale } = frame;
  const halo = flakeSprite([210, 214, 235], 0.2);
  ctx.fillStyle = '#f3f1ea';
  for (let i = 0, count = countFor(frame, atReference); i < count; i++) {
    const x = hash(i * 12.9898 + 78.233) * w;
    const y = Math.pow(hash(i * 39.346 + 11.135), 1.5) * h * 0.95;
    if (moon.day !== 0 && Math.hypot(x - moon.x, y - moon.y) < moon.radius * 1.2) continue;
    const brightness = Math.pow(hash(i * 73.156 + 52.235), 6);
    const twinkle = 0.85 + 0.15 * Math.sin(t * (0.4 + hash(i) * 0.9) + i);
    const size = (0.4 + brightness) * 0.95 * scale;
    ctx.globalAlpha = (0.35 + brightness * 0.65 * (1 - (y / h) * 0.6)) * twinkle;
    if (brightness > 0.6) {
      const reach = size * 3.2;
      ctx.drawImage(halo, x - reach, y - reach, reach * 2, reach * 2);
    }
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

const nightPageClear: SceneBuilder = ({ moonDay }) => frame => {
  const moon = nightPageMoon(frame, moonDay);
  drawNightSky(frame);
  drawMoonlight(frame, moon, 0.14);
  drawFineStars(frame, 650, moon);
  drawMoon(frame, moon);
  drawShootingStar(frame, NIGHT_PAGE_SHOOTING_STAR_EVERY);
};

const nightPagePartlyCloudy: SceneBuilder = ({ moonDay }) => frame => {
  const moon = nightPageMoon(frame, moonDay);
  drawNightSky(frame);
  drawMoonlight(frame, moon, 0.14);
  drawFineStars(frame, 400, moon);
  drawMoon(frame, moon);
  drawShootingStar(frame, NIGHT_PAGE_SHOOTING_STAR_EVERY);
  drawClouds(frame, NIGHT_PAGE_CLOUDS);
};

/** No stars, and the moon only a glow through the cloud. */
const nightPageCloudy: SceneBuilder = ({ moonDay }) => frame => {
  const moon = nightPageMoon(frame, moonDay);
  drawNightSky(frame);
  drawMoonlight(frame, moon, 0.5);
  drawVapor(frame, NIGHT_PAGE_VAPOR, 1.5, [
    { y: 0.12, height: 0.55, speed: 7, alpha: 0.5 },
    { y: 0.38, height: 0.6, speed: 11, alpha: 0.4 },
    { y: 0.74, height: 0.6, speed: 9, alpha: 0.3 },
  ]);
  drawMoonlight(frame, moon, 0.12);
};

const NIGHT_PAGE_SCENES: Record<NightPageCategory, SceneBuilder> = {
  clear: nightPageClear,
  'partly-cloudy': nightPagePartlyCloudy,
  cloudy: nightPageCloudy,
};

// Scenes drawn differently for the dark page.
const EVENING_SCENES: Partial<Record<WeatherCategory, SceneBuilder>> = {
  thunder: eveningThunder,
};

export function createScene(scene: WeatherScene, palette: Palette): Scene {
  if (isNightPage(scene, palette)) return NIGHT_PAGE_SCENES[scene.category as NightPageCategory](scene);
  const evening = palette === 'evening' ? EVENING_SCENES[scene.category] : undefined;
  return (evening ?? SCENES[scene.category])(scene);
}
