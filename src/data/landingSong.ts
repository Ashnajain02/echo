import type { MusicTrack } from '@/types';

/** What the song brings back on the landing page, said to the visitor. */
export const SONG_MESSAGE = 'Some songs take you right back. In Echo, you can add a song with your entry. Years from now, you’ll press play and remember exactly how it felt.';

export const landingSong: MusicTrack = {
  id: '1122782281',
  name: 'Sparks',
  artist: 'Coldplay',
  album: 'Parachutes',
  albumArt: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/f5/93/8c/f5938c49-964c-31d1-4b33-78b634f71fb7/190295978075.jpg/400x400bb.jpg',
  uri: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/47/db/ce/47dbce82-d89c-0897-0da7-26d06ae7e2f2/mzaf_14852507599380441353.plus.aac.p.m4a',
  durationMs: 227094,
};
