export const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** How far `progress` is through part of a scene, from 0 to 1. */
export const partOf = (progress: number, start: number, end: number) => clamp((progress - start) / (end - start));

/** Starts and stops gently. */
export const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
