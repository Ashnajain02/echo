import React from 'react';
import { MusicTrack } from '@/types';
import { Play, Pause, Music, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTrackClip } from '@/hooks/useTrackClip';
import { isPlayableTrack } from '@/utils/track';
import { formatTime } from '@/utils/formatTime';

interface TrackClipPlayerProps {
  track: MusicTrack;
  clipStartSeconds?: number;
  clipEndSeconds?: number;
  className?: string;
  onPlayStateChange?: (isPlaying: boolean) => void;
}

const TrackClipPlayer: React.FC<TrackClipPlayerProps> = ({
  track,
  clipStartSeconds = 0,
  clipEndSeconds = 30,
  className,
  onPlayStateChange,
}) => {
  const { isPlaying, isLoading, isActive, secondsPlayed, toggle } = useTrackClip(track, {
    clipStartSeconds,
    clipEndSeconds,
    onPlayStateChange,
  });
  const isPlayable = isPlayableTrack(track);
  const progress = (secondsPlayed / (clipEndSeconds - clipStartSeconds)) * 100;

  return (
    <div className={cn("flex items-center gap-3.5", className)}>
      {track.albumArt ? (
        <img
          src={track.albumArt}
          alt={track.album}
          className="h-[3.25rem] w-[3.25rem] rounded-sm object-cover shrink-0"
        />
      ) : (
        <div className="h-[3.25rem] w-[3.25rem] bg-muted flex items-center justify-center rounded-sm shrink-0">
          <Music className="h-5 w-5 text-muted-foreground" strokeWidth={1.5} />
        </div>
      )}

      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{track.name}</p>
        <p className="text-xs text-muted-foreground truncate">{track.artist}</p>
        {isPlaying && (
          <div className="mt-1.5 flex items-center gap-2.5">
            <div className="flex-1 h-0.5 bg-border rounded-full overflow-hidden">
              <div
                className="h-full bg-primary rounded-full transition-all duration-100"
                style={{ width: `${progress}%` }}
              />
            </div>
            <span className="text-xs text-muted-foreground shrink-0 tabular-nums">
              {formatTime(clipStartSeconds)} – {formatTime(clipEndSeconds)}
            </span>
          </div>
        )}
      </div>

      {isPlayable && (
        <button
          type="button"
          onClick={toggle}
          aria-label={`${isActive ? 'Pause' : 'Play'} ${track.name}`}
          className="h-11 w-11 flex items-center justify-center rounded-full border border-input hover:bg-accent transition-colors shrink-0"
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : isPlaying ? (
            <Pause className="h-4 w-4 fill-current" strokeWidth={0} />
          ) : (
            <Play className="h-4 w-4 ml-0.5 fill-current" strokeWidth={0} />
          )}
        </button>
      )}
    </div>
  );
};

export default TrackClipPlayer;
