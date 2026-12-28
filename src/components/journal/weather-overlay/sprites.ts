/**
 * Small textures the weather scenes are painted with. Each is drawn once, on
 * first use, and kept: stamping a ready-made image every frame is far cheaper
 * than building gradients or noise per particle.
 */

export type Rgb = readonly [number, number, number];

export const rgba = ([r, g, b]: Rgb, alpha: number) => `rgba(${r}, ${g}, ${b}, ${alpha})`;

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export const smoothstep = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Repeatable pseudo-random number in [0, 1). */
export const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const RANDOM = Float32Array.from({ length: 4096 }, (_, i) => hash(i));

/** Random value for a grid point. A table lookup, as textures need millions. */
const lattice = (x: number, y: number, seed: number) =>
  RANDOM[(Math.imul(x, 374761) + Math.imul(y, 668265) + Math.imul(seed, 144269)) & 4095];

/** Value noise that repeats every `period` cells across, so textures can tile. */
function noise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const left = xi % period;
  const right = (xi + 1) % period;
  const top = mix(lattice(left, yi, seed), lattice(right, yi, seed), u);
  const bottom = mix(lattice(left, yi + 1, seed), lattice(right, yi + 1, seed), u);
  return mix(top, bottom, fy * fy * (3 - 2 * fy));
}

function fractalNoise(x: number, y: number, period: number, seed: number): number {
  let total = 0;
  let amplitude = 0.5;
  let frequency = 1;
  for (let octave = 0; octave < 5; octave++) {
    total += amplitude * noise(x * frequency, y * frequency, period * frequency, seed + octave);
    amplitude *= 0.5;
    frequency *= 2;
  }
  return total / 0.97;
}

const cache = new Map<string, HTMLCanvasElement>();

function sprite(
  key: string,
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
): HTMLCanvasElement {
  const cached = cache.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) paint(ctx);
  cache.set(key, canvas);
  return canvas;
}

/** Paints a sprite pixel by pixel. `shade` returns a color and its alpha (0-1). */
function paintPixels(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  shade: (x: number, y: number) => readonly [Rgb, number],
) {
  const image = ctx.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [color, alpha] = shade(x, y);
      const i = (y * width + x) * 4;
      image.data[i] = color[0];
      image.data[i + 1] = color[1];
      image.data[i + 2] = color[2];
      image.data[i + 3] = alpha * 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb =>
  [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** A falling drop: soft-edged, fading out toward the top like motion blur. */
export const streakSprite = (color: Rgb) =>
  sprite(`streak-${color}`, 8, 64, ctx =>
    paintPixels(ctx, 8, 64, (x, y) => {
      const across = 1 - Math.abs((x + 0.5) / 4 - 1);
      const along = (y + 0.5) / 64;
      return [color, across * Math.pow(along, 1.6) * smoothstep(1, 0.93, along)];
    }),
  );

/** A snowflake, or a star's halo. `focus` 1 is crisp, 0 is a wide out-of-focus blur. */
export const flakeSprite = (color: Rgb, focus: number) =>
  sprite(`flake-${color}-${focus}`, 48, 48, ctx =>
    paintPixels(ctx, 48, 48, (x, y) => {
      const r = Math.hypot(x - 23.5, y - 23.5) / 24;
      return [color, smoothstep(1, focus * 0.55, r)];
    }),
  );

/** One cumulus cloud: bright where the light lands on top, shaded beneath. */
export const cloudSprite = (lit: Rgb, shaded: Rgb, seed: number) =>
  sprite(`cloud-${lit}-${shaded}-${seed}`, 360, 200, ctx => {
    const w = 360;
    const h = 200;
    // Overlapping puffs give the silhouette; noise then breaks up its edges.
    const puffs = Array.from({ length: 7 }, (_, i) => {
      const spread = (i - 3) / 3;
      return {
        x: 0.5 + spread * 0.27 + (hash(seed * 31 + i) - 0.5) * 0.05,
        y: 0.6 - (1 - spread * spread) * (0.1 + 0.14 * hash(seed * 17 + i)),
        r: 0.13 + (1 - Math.abs(spread)) * 0.09 + hash(seed * 7 + i) * 0.03,
      };
    });
    const density = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const px = x / w;
        const py = y / h;
        let body = 0;
        for (const puff of puffs) {
          const d = Math.hypot(px - puff.x, (py - puff.y) * (h / w) * 1.25) / puff.r;
          body = Math.max(body, 1 - d) + Math.min(body, Math.max(0, 1 - d)) * 0.35;
        }
        const wisps = fractalNoise(px * 12, py * 8, 64, seed) - 0.5;
        const edge = smoothstep(0, 0.1, Math.min(px, 1 - px)) * smoothstep(0, 0.12, Math.min(py, 1 - py));
        density[y * w + x] = Math.max(0, body + wisps * 1.1) * edge * smoothstep(0.95, 0.6, py);
      }
    }
    paintPixels(ctx, w, h, (x, y) => {
      const here = density[y * w + x];
      const above = density[Math.max(0, y - 16) * w + x];
      const shadow = clamp((above - 0.25) * 0.55 + (y / h - 0.4) * 1.1, 0, 1);
      return [mixRgb(lit, shaded, shadow), smoothstep(0.08, 0.5, here) * 0.92];
    });
  });

/**
 * A band of vapor that tiles sideways and fades out at its top and bottom.
 * `stretch` pulls it into flat sheets (mist); low values billow (overcast).
 */
export const vaporSprite = (color: Rgb, stretch: number, seed: number) =>
  sprite(`vapor-${color}-${stretch}-${seed}`, 640, 160, ctx =>
    paintPixels(ctx, 640, 160, (x, y) => {
      const n = fractalNoise((x / 640) * 8, (y / 160) * 2 * stretch, 8, seed);
      return [color, smoothstep(0.3, 0.78, n) * Math.pow(Math.sin((Math.PI * (y + 0.5)) / 160), 1.3)];
    }),
  );

/**
 * Thin, torn cloud that tiles sideways: bright where it catches the light,
 * shaded in its thickest parts, with open sky between.
 */
export const wispSprite = (lit: Rgb, shaded: Rgb, seed: number) =>
  sprite(`wisp-${lit}-${shaded}-${seed}`, 640, 160, ctx =>
    paintPixels(ctx, 640, 160, (x, y) => {
      const across = x / 640;
      const down = y / 160;
      const shape = fractalNoise(across * 6, down * 3.4, 6, seed);
      const strands = fractalNoise(across * 12, down * 9, 12, seed + 7);
      const density = shape + (strands - 0.5) * 0.22;
      const fade = Math.pow(Math.sin(Math.PI * (y + 0.5) / 160), 0.8);
      return [mixRgb(lit, shaded, smoothstep(0.62, 0.84, density)), smoothstep(0.4, 0.74, density) * fade];
    }),
  );

/** Uneven light around the sun. Two of these turning slowly make it shimmer. */
export const coronaSprite = (color: Rgb) =>
  sprite(`corona-${color}`, 256, 256, ctx =>
    paintPixels(ctx, 256, 256, (x, y) => {
      const dx = (x - 127.5) / 128;
      const dy = (y - 127.5) / 128;
      const r = Math.hypot(dx, dy);
      const angle = (Math.atan2(dy, dx) / (Math.PI * 2) + 0.5) * 36;
      const ray = smoothstep(0.3, 0.8, fractalNoise(angle, r * 0.8, 36, 5));
      return [color, ray * Math.pow(Math.max(0, 1 - r), 1.5)];
    }),
  );

interface Mare {
  x: number;
  y: number;
  /** Half-width and half-height, as fractions of the moon's radius. */
  rx: number;
  ry: number;
}

/** The moon's dark plains, where they sit on its face, north up. */
const MARIA: Mare[] = [
  { x: -0.56, y: -0.04, rx: 0.36, ry: 0.56 }, // Ocean of Storms
  { x: -0.26, y: -0.4, rx: 0.34, ry: 0.3 }, // Sea of Rains
  { x: 0.16, y: -0.38, rx: 0.21, ry: 0.2 }, // Sea of Serenity
  { x: 0.33, y: -0.07, rx: 0.25, ry: 0.21 }, // Sea of Tranquility
  { x: 0.7, y: -0.3, rx: 0.13, ry: 0.12 }, // Sea of Crises
  { x: 0.6, y: 0.15, rx: 0.15, ry: 0.21 }, // Sea of Fertility
  { x: 0.37, y: 0.29, rx: 0.11, ry: 0.11 }, // Sea of Nectar
  { x: -0.2, y: 0.36, rx: 0.24, ry: 0.19 }, // Sea of Clouds
  { x: -0.47, y: 0.43, rx: 0.13, ry: 0.11 }, // Sea of Moisture
  { x: 0.02, y: -0.15, rx: 0.15, ry: 0.12 }, // Sea of Vapors
  { x: -0.08, y: -0.7, rx: 0.45, ry: 0.1 }, // Sea of Cold
];

interface RayCrater {
  x: number;
  y: number;
  radius: number;
  /** How far its bright rays reach. */
  reach: number;
}

/** Young craters, bright, with rays thrown across the surface. */
const RAY_CRATERS: RayCrater[] = [
  { x: -0.12, y: 0.72, radius: 0.035, reach: 0.55 }, // Tycho
  { x: -0.3, y: -0.12, radius: 0.03, reach: 0.25 }, // Copernicus
  { x: -0.62, y: -0.18, radius: 0.022, reach: 0.18 }, // Kepler
  { x: -0.72, y: -0.4, radius: 0.02, reach: 0.08 }, // Aristarchus
];

const HIGHLANDS: Rgb = [236, 232, 222];
const MARE_GREY: Rgb = [150, 151, 156];

/** Overlapping soft pools, so neighbouring plains run into one another. */
function mareDensity(x: number, y: number, ragged: number): number {
  let density = 0;
  for (const mare of MARIA) {
    const distance = Math.hypot((x - mare.x) / mare.rx, (y - mare.y) / mare.ry) + ragged;
    density += Math.exp(-distance * distance * 1.6);
  }
  return clamp(density, 0, 1);
}

function rayBrightness(x: number, y: number): number {
  let bright = 0;
  for (const crater of RAY_CRATERS) {
    const distance = Math.hypot(x - crater.x, y - crater.y);
    if (distance > crater.reach) continue;
    const spokes = smoothstep(0.55, 0.9, fractalNoise((Math.atan2(y - crater.y, x - crater.x) / Math.PI + 1) * 12, 0.5, 24, 9));
    const rays = spokes * smoothstep(crater.reach, crater.radius, distance) * 0.5;
    bright = Math.max(bright, 0.6 * smoothstep(crater.radius * 1.6, crater.radius * 0.4, distance), rays);
  }
  return bright;
}

/**
 * The moon: its dark plains and bright craters in their real places, and a
 * ragged edge of shadow where mountains catch the light. `phase` runs 0 (new)
 * to 0.5 (full) to 1, lit from the right while it grows and from the left as
 * it wanes, as seen from the north. `size` is its width in pixels.
 */
export const moonSprite = (phase: number, size: number) =>
  sprite(`moon-${phase}-${size}`, size, size, ctx =>
    paintPixels(ctx, size, size, (x, y) => {
      const half = size / 2;
      const nx = (x - half + 0.5) / (half - 1);
      const ny = (y - half + 0.5) / (half - 1);
      const r = Math.hypot(nx, ny);
      if (r >= 1) return [HIGHLANDS, 0];
      // Tipped a little, as the moon hangs in the sky.
      const across = nx * 0.94 - ny * 0.34;
      const down = nx * 0.34 + ny * 0.94;
      const depth = Math.sqrt(1 - r * r);

      const ragged = (fractalNoise(nx * 2.5 + 9, ny * 2.5 + 9, 64, 3) - 0.5) * 0.8;
      // Plains are darker in some places than others.
      const patchy = 0.72 + 0.4 * fractalNoise(nx * 5 + 2, ny * 5 + 2, 64, 7);
      const mare = mareDensity(across, down, ragged) * patchy;
      // Small craters everywhere, pocking the highlands most.
      const pocks = fractalNoise(nx * 26 + 40, ny * 26 + 40, 256, 11) - 0.5;
      let color = mixRgb(HIGHLANDS, MARE_GREY, clamp(mare * 0.78 + pocks * (0.3 - mare * 0.18), 0, 1));
      color = mixRgb(color, [255, 253, 246], rayBrightness(across, down) * (1 - mare * 0.4));

      // Toward the shadow, mountains catch the last light and craters fill with dark.
      const angle = phase * Math.PI * 2;
      const facing = across * Math.sin(angle) - depth * Math.cos(angle);
      const relief = (fractalNoise(nx * 18 + 3, ny * 18 + 3, 256, 21) - 0.5) * 0.09;
      const daylight = smoothstep(-0.03, 0.32, facing + relief);
      // The dark side keeps a trace of light reflected from the earth.
      const lit = 0.07 + 0.93 * Math.pow(daylight, 0.85);
      const shade = 0.9 + 0.1 * depth;
      return [mixRgb([0, 0, 0], color, shade), smoothstep(1, 0.99, r) * lit];
    }),
  );
