import React from 'react';
import type { WeatherScene } from '@/components/journal/weather-overlay';
import { Envelope } from './Envelope';
import { Stamp } from './Stamp';

interface LetterRowProps extends React.ComponentProps<typeof Envelope> {
  title: string;
  /** The weather on its stamp. */
  scene: WeatherScene | null;
  detail?: string;
  /** What clicking it does, in a word. */
  action?: string;
  onClick?: () => void;
}

/** A letter in its envelope, laid out like a song: the picture, then two short lines. */
export const LetterRow: React.FC<LetterRowProps> = ({ title, scene, detail, action, onClick, ...envelope }) => {
  const content = (
    <>
      <Envelope {...envelope} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium leading-5">{title}</span>
        {detail && <span className="block text-xs leading-5 text-muted-foreground">{detail}</span>}
      </span>
      <Stamp scene={scene} className="hidden w-7 shrink-0 rotate-3 sm:block" />
      {action && (
        <span className="shrink-0 text-sm font-medium text-primary underline-offset-4 group-hover:underline">{action}</span>
      )}
    </>
  );

  if (!onClick) return <div className="letter-row">{content}</div>;
  return <button type="button" onClick={onClick} className="letter-row group rounded-md">{content}</button>;
};
