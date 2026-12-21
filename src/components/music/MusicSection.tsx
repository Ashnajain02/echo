import React from 'react';
import { MusicTrack } from '@/types';
import TrackSearch from './TrackSearch';
import TrackClipPlayer from './TrackClipPlayer';
import { trackEvent } from '@/lib/analytics';

interface MusicSectionProps {
  selectedTrack: MusicTrack | null | undefined;
  onTrackSelect: (track: MusicTrack | undefined) => void;
  isSearchOpen: boolean;
  onSearchClose: () => void;
}

const MusicSection: React.FC<MusicSectionProps> = ({ selectedTrack, onTrackSelect, isSearchOpen, onSearchClose }) => {
  const handleTrackSelect = (track: MusicTrack) => {
    // Default clip: 0 to 30 seconds (or full preview if shorter)
    const durationSeconds = track.durationMs ? Math.floor(track.durationMs / 1000) : 30;
    const clipEnd = Math.min(30, durationSeconds);
    onTrackSelect({
      ...track,
      clipStartSeconds: 0,
      clipEndSeconds: clipEnd,
    });
    // Which song it is stays out of analytics: it says something about the entry.
    trackEvent('song_attached');
  };

  const handleRemove = () => {
    onTrackSelect(undefined);
  };

  return (
    <>
      {selectedTrack && (
        <div className="mt-7">
          <TrackClipPlayer
            track={selectedTrack}
            clipStartSeconds={selectedTrack.clipStartSeconds}
            clipEndSeconds={selectedTrack.clipEndSeconds}
          />
          <button type="button" onClick={handleRemove} className="quiet-action">Remove song</button>
        </div>
      )}

      <TrackSearch isOpen={isSearchOpen} onClose={onSearchClose} onTrackSelect={handleTrackSelect} />
    </>
  );
};

export default MusicSection;
