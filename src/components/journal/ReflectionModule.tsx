import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

import { generateReflectionQuestions } from '@/services/api';
import { useIsDemoMode } from '@/contexts/DemoModeContext';
import { logger } from '@/lib/logger';
import { getErrorMessage } from '@/lib/errors';
import { trackEvent } from '@/lib/analytics';
import ReflectionQuestion from './reflection/ReflectionQuestion';
import ReflectionEditor from './reflection/ReflectionEditor';
import ReflectionDisplay from './reflection/ReflectionDisplay';
import { MusicTrack } from '@/types';

interface ReflectionModuleProps {
  entryContent: string;
  entryMood: string;
  entryTrack?: MusicTrack;
  reflectionQuestion: string | null;
  reflectionAnswer: string | null;
  /** Stores the reflection, or removes it when both are null. Throws on failure. */
  onSave: (question: string | null, answer: string | null) => Promise<void>;
}

const ReflectionModule: React.FC<ReflectionModuleProps> = ({
  entryContent,
  entryMood,
  entryTrack,
  reflectionQuestion,
  reflectionAnswer,
  onSave,
}) => {
  const demo = useIsDemoMode();
  const [isLoading, setIsLoading] = useState(false);
  const [questions, setQuestions] = useState<string[]>(reflectionQuestion ? [reflectionQuestion] : []);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [answer, setAnswer] = useState(reflectionAnswer || '');
  const [isEditing, setIsEditing] = useState(false);
  const isEditingRef = useRef(isEditing);
  isEditingRef.current = isEditing;
  const [showModule, setShowModule] = useState(!!reflectionQuestion);

  // What's stored right now. Closing the editor goes back to this.
  const [saved, setSaved] = useState({ question: reflectionQuestion, answer: reflectionAnswer });
  useEffect(() => {
    setSaved({ question: reflectionQuestion, answer: reflectionAnswer });
    // Someone who is writing keeps what's on screen.
    if (isEditingRef.current) return;
    setQuestions(reflectionQuestion ? [reflectionQuestion] : []);
    setCurrentQuestionIndex(0);
    setAnswer(reflectionAnswer || '');
    setShowModule(!!reflectionQuestion);
  }, [reflectionQuestion, reflectionAnswer]);

  const currentQuestion = questions[currentQuestionIndex] || '';

  const generateQuestions = async () => {
    setIsLoading(true);
    try {
      // Include track information if available
      const trackInfo = entryTrack ? {
        name: entryTrack.name,
        artist: entryTrack.artist
      } : undefined;
      
      // Use the API service to call the Supabase function
      const generatedQuestions = await generateReflectionQuestions(entryContent, entryMood, trackInfo, demo);
      
      setQuestions(generatedQuestions);
      setCurrentQuestionIndex(0);
      setShowModule(true);
      setIsEditing(true);
      trackEvent('reflection_generated');
    } catch (error) {
      logger.error('ReflectionModule', 'failed to generate reflection questions:', error);
      // api.ts already crafts a specific message here (including a distinct
      // one for a timed-out edge function) — show it instead of leaving the
      // trigger button just silently reset to its initial state, as if
      // nothing had been clicked at all.
      toast.error(getErrorMessage(error, "Couldn't generate a reflection question. Please try again."));
    } finally {
      setIsLoading(false);
    }
  };

  const cycleQuestion = () => {
    if (questions.length > 1) {
      setCurrentQuestionIndex((prev) => (prev + 1) % questions.length);
    }
  };

  const saveReflection = async () => {
    if (!currentQuestion || !answer.trim()) {
      return;
    }

    setIsLoading(true);
    try {
      const trimmed = answer.trim();
      await onSave(currentQuestion, trimmed);
      setSaved({ question: currentQuestion, answer: trimmed });

      setIsEditing(false);
    } catch (error) {
      logger.error('ReflectionModule', 'failed to save reflection:', error);
      // The editor deliberately stays open (setIsEditing(false) above never
      // ran) so the answer isn't lost — but without this, "stays open" was
      // the *only* signal anything went wrong, indistinguishable from just
      // not having clicked Save yet.
      toast.error("Couldn't save your reflection. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const deleteReflection = async () => {
    if (!window.confirm('Delete this reflection? This cannot be undone.')) return;
    setIsLoading(true);
    try {
      await onSave(null, null);
      setSaved({ question: null, answer: null });

      setQuestions([]);
      setCurrentQuestionIndex(0);
      setAnswer('');
      setShowModule(false);
    } catch (error) {
      logger.error('ReflectionModule', 'failed to delete reflection:', error);
      // On failure none of the state resets above ran, so the reflection is
      // still showing — correct — but still needs to say *why* the delete
      // didn't go through instead of just quietly not doing anything.
      toast.error("Couldn't delete your reflection. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleClose = () => {
    if (answer.trim() && answer.trim() !== (saved.answer ?? '')) {
      const confirmed = window.confirm('You have an unsaved reflection. Are you sure you want to discard it?');
      if (!confirmed) return;
    }
    
    if (!saved.question && !saved.answer) {
      // If there's no saved reflection, hide the module completely
      setShowModule(false);
      setIsEditing(false);
      setQuestions([]);
      setAnswer('');
    } else {
      // If there's a saved reflection, return to view mode
      setIsEditing(false);
      setQuestions(saved.question ? [saved.question] : []);
      setCurrentQuestionIndex(0);
      setAnswer(saved.answer || '');
    }
  };

  if (!showModule) {
    return (
      <button type="button" onClick={generateQuestions} disabled={isLoading} className="quiet-action">
        {isLoading ? <Loader2 className="h-[1.1rem] w-[1.1rem] animate-spin" /> : <Sparkles className="h-[1.1rem] w-[1.1rem]" strokeWidth={1.5} />}
        {isLoading ? 'Thinking of a question...' : 'Reflect on this'}
      </button>
    );
  }

  return (
    <div className="entry-actions-panel mt-4 border-t border-border pt-5">
      <div className="flex flex-col gap-3">
        <ReflectionQuestion 
          question={currentQuestion}
          isEditing={isEditing}
          isLoading={isLoading}
          onRefresh={generateQuestions}
          onCycle={cycleQuestion}
          onClose={handleClose}
          totalQuestions={questions.length}
          currentIndex={currentQuestionIndex}
        />
        
        {isEditing ? (
          <ReflectionEditor
            answer={answer}
            isLoading={isLoading}
            onChange={setAnswer}
            onSave={saveReflection}
          />
        ) : (
          <ReflectionDisplay
            answer={answer}
            onEdit={() => setIsEditing(true)}
            onDelete={deleteReflection}
            isLoading={isLoading}
          />
        )}
      </div>
    </div>
  );
};

export default ReflectionModule;
