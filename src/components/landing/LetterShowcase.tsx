import React, { useCallback, useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { weatherSceneKey, type WeatherScene } from '@/components/journal/weather-overlay';
import { useFullscreenWeather } from '@/contexts/WeatherOverlayContext';
import { LetterTextarea } from '@/features/letters/LetterTextarea';
import { Postage } from '@/features/letters/Stamp';
import BigEnvelope from './BigEnvelope';
import PinnedScene from './PinnedScene';
import StartWriting from './StartWriting';
import { arrivalDate, dayOfWait, during, sceneBehindLetter } from './letterYear';
import { ease } from './sceneTiming';

const SAMPLE = 'I hope you took that trip. And I hope you’re being kinder to yourself.';
/** What fits on the note, on the narrowest phones too. */
const LONGEST_MESSAGE = 90;

const WEATHER_ID = 'landing-letter';

/** Lines above or below the envelope, which take turns in the same place. */
const Caption: React.FC<{ shown: number; children: React.ReactNode }> = ({ shown, children }) => (
  <div
    className="[grid-area:1/1]"
    style={{ opacity: shown, transform: `translateY(${(1 - shown) * 8}px)`, visibility: shown === 0 ? 'hidden' : undefined }}
  >
    {children}
  </div>
);

interface LetterSceneProps {
  progress: number;
  writtenIn: WeatherScene;
  onSceneChange: (scene: WeatherScene) => void;
}

const LetterScene: React.FC<LetterSceneProps> = ({ progress, writtenIn, onSceneChange }) => {
  const [writtenOn] = useState(() => new Date());
  const [message, setMessage] = useState('');
  const [isWriting, setIsWriting] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const behind = sceneBehindLetter(writtenIn, writtenOn, progress);
  const behindKey = weatherSceneKey(behind);
  // Only when the picture changes, not on every bit of scrolling.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => onSceneChange(behind), [behindKey, onSceneChange]);

  const isBeingSent = during(progress, 'tuckIn') > 0;
  useEffect(() => {
    // Puts the phone's keyboard away before the envelope closes.
    if (isBeingSent) textareaRef.current?.blur();
  }, [isBeingSent]);

  // Whoever scrolls on without writing sees a letter write itself.
  const sample = SAMPLE.slice(0, Math.round(during(progress, 'sample') * SAMPLE.length));
  const isTheirs = message.trim() !== '' || (isWriting && !isBeingSent);

  const tuckedIn = during(progress, 'tuckIn');
  // Gone before the flap needs the space.
  const introShown = 1 - Math.min(1, tuckedIn * 2);
  const risenOut = during(progress, 'riseOut');
  const turnedBack = during(progress, 'turnBack');
  const { date, daysLater } = dayOfWait(writtenOn, progress);
  const noteOut = 1 - tuckedIn + risenOut;

  return (
    <div className="flex flex-col items-center text-center">
      <div className="grid items-end">
        <Caption shown={introShown}>
          <h2 className="page-title md:text-[3.4rem]">Write to future you.</h2>
          <p className="mx-auto mt-3 max-w-md text-balance text-muted-foreground md:text-lg">
            Seal a letter today. Echo keeps it until the day you choose.
          </p>
        </Caption>
        <Caption shown={during(progress, 'postmark') * (1 - turnedBack)}>
          <div aria-hidden="true">
            <p className="page-title md:text-[3.4rem]">{format(date, 'MMMM yyyy')}</p>
            <p className="mt-3 tabular-nums text-muted-foreground md:text-lg">
              {daysLater === 0 ? 'Sealed today' : `${daysLater} ${daysLater === 1 ? 'day' : 'days'} later`}
            </p>
          </div>
        </Caption>
        <Caption shown={risenOut}>
          <p className="page-title md:text-[3.4rem]">One year later.</p>
          <p className="mt-3 text-balance text-muted-foreground md:text-lg">Your own words, back on the day you chose.</p>
        </Caption>
      </div>

      {/* Room for the note above the envelope. Without it, the envelope sits in the middle of that room. */}
      <div className="pt-[11.75rem] md:pt-[12.25rem]" style={{ transform: `translateY(${(1 - ease(noteOut)) * -4.5}rem)` }}>
        <BigEnvelope
          noteOut={noteOut}
          flapOpen={1 - during(progress, 'closeFlap') + during(progress, 'openFlap')}
          turned={ease(during(progress, 'turnOver')) - ease(turnedBack)}
          postmarked={during(progress, 'postmark')}
          stampScene={writtenIn}
          writtenOn={writtenOn}
          arrivesOn={arrivalDate(writtenOn)}
        >
          <div className="flex items-end justify-between">
            <p className="whitespace-nowrap font-display text-xl leading-tight sm:text-2xl">Dear future me,</p>
            <Postage scene={writtenIn} writtenAt={writtenOn.getTime()} />
          </div>
          <LetterTextarea
            ref={textareaRef}
            value={isTheirs ? message : sample}
            onChange={(event) => setMessage(event.target.value.replace(/\n/g, ' '))}
            onFocus={() => setIsWriting(true)}
            onBlur={() => setIsWriting(false)}
            readOnly={isBeingSent}
            maxLength={LONGEST_MESSAGE}
            aria-label="Try a letter to your future self"
            placeholder="Write yourself a line..."
            className="mt-2 text-left"
          />
        </BigEnvelope>
      </div>

      <div className="mt-5 grid min-h-12 md:mt-8 items-center">
        <Caption shown={introShown}>
          <p className="text-sm text-muted-foreground">Just to try. Nothing here is saved or sent.</p>
        </Caption>
        <Caption shown={risenOut}>
          <StartWriting />
        </Caption>
      </div>
    </div>
  );
};

/** A letter that visitors write, seal and get back, while a year goes by behind it. */
const LetterShowcase: React.FC<{ writtenIn: WeatherScene }> = ({ writtenIn }) => {
  const sectionRef = useRef<HTMLDivElement>(null);
  const { setEntry } = useFullscreenWeather();

  const showWeather = useCallback((weather: WeatherScene) => {
    if (sectionRef.current) setEntry(WEATHER_ID, { element: sectionRef.current, weather });
  }, [setEntry]);
  useEffect(() => () => setEntry(WEATHER_ID, null), [setEntry]);

  return (
    <div ref={sectionRef}>
      <PinnedScene length={3.2} still={0}>
        {(progress) => <LetterScene progress={progress} writtenIn={writtenIn} onSceneChange={showWeather} />}
      </PinnedScene>
    </div>
  );
};

export default LetterShowcase;
