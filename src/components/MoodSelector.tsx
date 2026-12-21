
import React from 'react';
import { Mood, MoodOption } from '@/types';
import { cn } from '@/lib/utils';

interface MoodSelectorProps {
  selectedMood: Mood;
  onChange: (mood: Mood) => void;
  className?: string;
}

const MoodSelector: React.FC<MoodSelectorProps> = ({ selectedMood, onChange, className }) => {
  const moodOptions: MoodOption[] = [
    { value: 'happy', label: 'Happy' },
    { value: 'content', label: 'Content' },
    { value: 'neutral', label: 'Neutral' },
    { value: 'sad', label: 'Sad' },
    { value: 'anxious', label: 'Anxious' },
    { value: 'angry', label: 'Angry' },
    { value: 'emotional', label: 'Emotional' },
    { value: 'in-love', label: 'In Love' },
    { value: 'excited', label: 'Excited' },
    { value: 'tired', label: 'Tired' },
  ];

  return (
    <div role="group" aria-label="How are you feeling?" className={cn("flex flex-wrap gap-2", className)}>
      {moodOptions.map((mood) => (
        <button
          key={mood.value}
          type="button"
          aria-pressed={selectedMood === mood.value}
          onClick={() => onChange(mood.value)}
          className={cn(
            "min-h-9 px-3.5 text-sm rounded-full border transition-colors",
            selectedMood === mood.value
              ? "bg-foreground text-background border-foreground"
              : "text-muted-foreground border-input hover:bg-accent hover:text-foreground"
          )}
        >
          {mood.label}
        </button>
      ))}
    </div>
  );
};

export default MoodSelector;
