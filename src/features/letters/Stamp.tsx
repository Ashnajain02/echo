import React, { useId } from 'react';
import type { WeatherScene } from '@/components/journal/weather-overlay';
import { cn } from '@/lib/utils';
import { formatEntryDateWithYear, formatEntryYear, formatShortDateNoYear } from '@/utils/dateUtils';

const WIDTH = 62;
const HEIGHT = 76;
const HOLE_GAP = 6.2;

/** The picture's place inside the white border. */
const PICTURE = { x: 7, y: 7, width: WIDTH - 14, height: HEIGHT - 14 };

const places = (length: number) => {
  const count = Math.round(length / HOLE_GAP);
  return Array.from({ length: count }, (_, index) => ((index + 0.5) * length) / count);
};
const HOLES = [
  ...places(WIDTH).flatMap((x) => [{ x, y: 0 }, { x, y: HEIGHT }]),
  ...places(HEIGHT).flatMap((y) => [{ x: 0, y }, { x: WIDTH, y }]),
];

const CLEAR_SKY = {
  sunrise: ['#a9b8d8', '#f3cfd2'],
  day: ['#a9c6dc', '#e3edf0'],
  sunset: ['#e3a98b', '#f6dfc0'],
  night: ['#7f85a8', '#bdbdd0'],
};
const GRAY_SKY = {
  sunrise: ['#a3abba', '#dcd2d2'],
  day: ['#a7b2bd', '#d9dee1'],
  sunset: ['#a89a97', '#dccfc4'],
  night: ['#71788b', '#a9acb8'],
};
/** For an entry without any weather. */
const PLAIN = ['#cbb596', '#e8dcc6'];

function skyOf({ category, timeOfDay }: WeatherScene): string[] {
  const isClear = category === 'clear' || category === 'partly-cloudy';
  return (isClear ? CLEAR_SKY : GRAY_SKY)[timeOfDay];
}

const Stars = () => (
  <g fill="#fff">
    {[[16, 18, 1], [20, 42, 0.8], [46, 50, 1], [14, 54, 0.7], [33, 58, 0.8]].map(([cx, cy, r]) => (
      <circle key={cy} cx={cx} cy={cy} r={r} />
    ))}
  </g>
);

const SunOrMoon: React.FC<{ scene: WeatherScene }> = ({ scene }) => {
  switch (scene.timeOfDay) {
    case 'night':
      return (
        <>
          <Stars />
          <path d="M36.5 17.5A11.5 11.5 0 1 1 28.7 37.0A10.5 10.5 0 0 0 36.5 17.5Z" fill="#fbf6e2" />
        </>
      );
    case 'day':
      return <circle cx="31" cy="33" r="11" fill="#fffaea" />;
    default:
      return (
        <>
          <circle cx="31" cy="46" r="11" fill="#fff6e2" />
          <path d="M7 53q12-7 24 0t24 0v16H7z" fill={scene.timeOfDay === 'sunset' ? '#cf977a' : '#b79fb5'} />
        </>
      );
  }
};

const Cloud: React.FC<{ transform?: string }> = ({ transform }) => (
  <path d="M18 34a8 8 0 0 1 3-15 11 11 0 0 1 20 1 7 7 0 0 1 3 14z" fill="#f2f3f5" transform={transform} />
);

const Drops: React.FC<{ rows: number[] }> = ({ rows }) => (
  <g stroke="#f2f6fa" strokeWidth="1.5" strokeLinecap="round">
    {rows.flatMap((y, row) => [20, 30, 40].map((x) => <path key={`${x}-${y}`} d={`M${x + (row % 2) * 4} ${y}l-2.5 7`} />))}
  </g>
);

const Flakes: React.FC<{ from: number }> = ({ from }) => (
  <g fill="#fff">
    {[[17, 17, 1.6], [31, 25, 2], [45, 16, 1.4], [22, 38, 1.7], [42, 42, 1.8], [30, 51, 1.5], [15, 49, 1.3]]
      .filter(([, cy]) => cy >= from)
      .map(([cx, cy, r]) => <circle key={cy} cx={cx} cy={cy} r={r} />)}
  </g>
);

const Picture: React.FC<{ scene: WeatherScene }> = ({ scene }) => {
  switch (scene.category) {
    case 'clear':
      return <SunOrMoon scene={scene} />;
    case 'partly-cloudy':
      return <><SunOrMoon scene={scene} /><Cloud transform="translate(-6 17) scale(.95)" /></>;
    case 'cloudy':
      return <><Cloud transform="translate(12 -3) scale(.8)" /><Cloud transform="translate(-5 18)" /></>;
    case 'fog':
      return (
        <g stroke="#f4f5f6" strokeWidth="4" strokeLinecap="round" opacity=".85">
          <path d="M14 24h26M22 34h28M12 44h24M20 54h28" />
        </g>
      );
    case 'drizzle':
      return <><Cloud /><Drops rows={[41]} /></>;
    case 'rain':
      return <><Cloud /><Drops rows={[40, 52]} /></>;
    case 'thunder':
      return <><Cloud /><path d="M32 36l-8 13h6l-3 12 11-16h-7l4-9z" fill="#fbe6a6" /></>;
    case 'sleet':
      return <><Cloud /><Drops rows={[40]} /><Flakes from={48} /></>;
    case 'snow':
      return <><Flakes from={0} /><path d="M7 58q12-7 24-2t24-3v16H7z" fill="#fff" /></>;
  }
};

interface StampProps {
  scene: WeatherScene | null;
  className?: string;
}

/** A postage stamp with a small picture of the day's weather. */
export const Stamp: React.FC<StampProps> = ({ scene, className }) => {
  const id = useId().replace(/:/g, '');
  const [top, bottom] = scene ? skyOf(scene) : PLAIN;

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true" className={cn('letter-stamp', className)}>
      <defs>
        <mask id={`${id}-holes`}>
          <rect width={WIDTH} height={HEIGHT} fill="#fff" />
          {HOLES.map(({ x, y }) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.95" />)}
        </mask>
        <linearGradient id={`${id}-sky`} x2="0" y2="1">
          <stop stopColor={top} />
          <stop offset="1" stopColor={bottom} />
        </linearGradient>
        <clipPath id={`${id}-picture`}><rect {...PICTURE} /></clipPath>
      </defs>
      <g mask={`url(#${id}-holes)`}>
        <rect width={WIDTH} height={HEIGHT} fill="#fdfbf6" />
        <g clipPath={`url(#${id}-picture)`}>
          <rect {...PICTURE} fill={`url(#${id}-sky)`} />
          {scene ? <Picture scene={scene} /> : (
            <text x="31" y="48" textAnchor="middle" fill="#fdfbf6" fontSize="30" className="font-display">E</text>
          )}
        </g>
      </g>
    </svg>
  );
};

/** The ink over a stamp's edge, with the day the letter was written. */
export const Postmark: React.FC<{ writtenAt: string | number }> = ({ writtenAt }) => (
  <svg viewBox="0 0 112 58" aria-hidden="true" className="letter-postmark">
    <circle cx="29" cy="29" r="27" />
    <circle cx="29" cy="29" r="21.5" strokeWidth=".6" />
    <g fill="currentColor" stroke="none" textAnchor="middle" className="font-body">
      <text x="29" y="28.5" fontSize="10.5" fontWeight="500">{formatShortDateNoYear(writtenAt)}</text>
      <text x="29" y="40" fontSize="9.5">{formatEntryYear(writtenAt)}</text>
    </g>
    <path d="M59 16q7-5 14 0t14 0 14 0M60 25q7-5 14 0t14 0 14 0M60 34q7-5 14 0t14 0 14 0M59 43q7-5 14 0t14 0 14 0" />
  </svg>
);

/** The stamp with its postmark. */
export const Postage: React.FC<StampProps & { writtenAt: string | number }> = ({ scene, writtenAt }) => (
  <div role="img" aria-label={`Written ${formatEntryDateWithYear(writtenAt)}`} className="letter-postage">
    <Stamp scene={scene} className="w-11 rotate-3" />
    <Postmark writtenAt={writtenAt} />
  </div>
);
