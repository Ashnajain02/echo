import React, { useEffect, useId, useMemo } from 'react';
import { toast } from 'sonner';
import { MusicTrack } from '@/types';
import { Play, Pause, Music, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAudioPlayer } from '@/hooks/useAudioPlayer';
import { useNowPlaying } from '@/contexts/NowPlayingContext';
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
  const { isPlaying, isLoading, position, error, playClip, pause, clearError } = useAudioPlayer();
  const { registerPlayer, notifyPlaying, notifyStopped } = useNowPlaying();
  const playerId = useId();
  const previewUrl = track.uri;

  const isPlayable = isPlayableTrack(track);

  useEffect(() => {
    return registerPlayer(playerId, () => {
      pause();
      onPlayStateChange?.(false);
    });
  }, [playerId, registerPlayer, pause, onPlayStateChange]);

  useEffect(() => {
    if (error) {
      toast.error(error);
      clearError();
      notifyStopped(playerId);
    }
  }, [error, clearError, notifyStopped, playerId]);

  const clipDuration = clipEndSeconds - clipStartSeconds;
  const progress = useMemo(() => {
    if (!isPlaying || position < clipStartSeconds) return 0;
    return Math.min(((position - clipStartSeconds) / clipDuration) * 100, 100);
  }, [isPlaying, position, clipStartSeconds, clipDuration]);

  const handleToggle = () => {
    if (isPlaying || isLoading) {
      pause();
      notifyStopped(playerId);
      onPlayStateChange?.(false);
    } else {
      notifyPlaying(playerId);
      playClip(previewUrl, clipStartSeconds, clipEndSeconds);
      onPlayStateChange?.(true);
    }
  };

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
          onClick={handleToggle}
          aria-label={`${isPlaying || isLoading ? 'Pause' : 'Play'} ${track.name}`}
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
