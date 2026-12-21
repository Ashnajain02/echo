import type { MusicTrack } from '@/types';

/** Older entries hold `spotify:` references, which have no preview to play. */
export function isPlayableTrack(track: MusicTrack | undefined): boolean {
  return Boolean(track?.uri?.startsWith('http'));
}
