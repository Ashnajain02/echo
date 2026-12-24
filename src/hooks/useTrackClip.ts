import { useEffect, useId } from 'react';
import { toast } from 'sonner';
import type { MusicTrack } from '@/types';
import { useNowPlaying } from '@/contexts/NowPlayingContext';
import { useAudioPlayer } from './useAudioPlayer';

interface TrackClipOptions {
  clipStartSeconds?: number;
  clipEndSeconds?: number;
  onPlayStateChange?: (isPlaying: boolean) => void;
}

/** Plays a song's clip. Starting one stops any other that's playing on the page. */
export function useTrackClip(
  track: MusicTrack,
  { clipStartSeconds = 0, clipEndSeconds = 30, onPlayStateChange }: TrackClipOptions = {},
) {
  const { isPlaying, isLoading, position, error, playClip, pause, clearError } = useAudioPlayer();
  const { registerPlayer, notifyPlaying, notifyStopped } = useNowPlaying();
  const playerId = useId();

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

  const isActive = isPlaying || isLoading;

  const stop = () => {
    pause();
    notifyStopped(playerId);
    onPlayStateChange?.(false);
  };

  const toggle = () => {
    if (isActive) {
      stop();
    } else {
      notifyPlaying(playerId);
      playClip(track.uri, clipStartSeconds, clipEndSeconds);
      onPlayStateChange?.(true);
    }
  };

  const isUnderway = isPlaying && position >= clipStartSeconds;
  const secondsPlayed = isUnderway ? Math.min(position, clipEndSeconds) - clipStartSeconds : 0;

  return { isPlaying, isLoading, isActive, secondsPlayed, toggle, stop };
}
