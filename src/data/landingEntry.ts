import type { JournalEntry } from '@/types';

/**
 * A time on the day of the sample entry, on the visitor's own clock. A fixed
 * moment would put its sunset in the middle of the night for some of them.
 */
export const onEntryDay = (hour: number, minute: number) => new Date(2025, 10, 14, hour, minute).toISOString();

/** The entry visitors can try on the landing page. */
export const landingEntry = {
  id: 'landing-1',
  date: '2025-11-14',
  timestamp: onEntryDay(8, 22),
  mood: 'content',
  content: `<p>This is <strong>your space to write freely</strong>.</p>
<p>Echo captures everything around a moment — the <strong>weather</strong> outside your window, the <strong>song</strong> stuck in your head, your <strong>mood</strong>, your unfiltered thoughts. Not for anyone else. Just for you.</p>
<p>Every time you open this journal, you're creating a <strong>snapshot of who you are right now</strong>. And one day, you'll scroll back and be grateful you did.</p>`,
  weather: {
    temperature: 12,
    description: 'light rain',
    icon: 'cloud-rain',
    location: 'San Francisco, California',
    sunrise: onEntryDay(6, 47),
    sunset: onEntryDay(16, 59),
  },
  track: {
    id: '1893175129',
    name: 'Alewife',
    artist: 'Clairo',
    album: 'Immunity',
    albumArt: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/f2/47/06/f24706bc-a90c-f730-bd8a-586ddde8af3e/829299184631.jpg/300x300bb.jpg',
    uri: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/16/21/3d/16213dab-7632-4bc1-ea00-27e4e6f50c39/mzaf_1231509492299821569.plus.aac.p.m4a',
    durationMs: 213000,
    clipStartSeconds: 0,
    clipEndSeconds: 30,
  },
  createdAt: Date.parse(onEntryDay(8, 22)),
  comments: [],
} satisfies JournalEntry;
