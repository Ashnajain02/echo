import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useJournal } from '@/contexts/JournalContext';
import { useAuth } from '@/contexts/AuthContext';
import { useDrafts } from '@/contexts/DraftsContext';
import Layout from '@/components/Layout';
import LandingPage from '@/components/landing/LandingPage';
import DayNavigator from '@/components/day-navigator/DayNavigator';
import DraftsLine from '@/components/day-navigator/DraftsLine';
import { PageLoader } from '@/components/shared/CenteredMessage';
import { logger } from '@/lib/logger';
import { JournalEntry } from '@/types';

// Lazy: pulls in the full TipTap stack. Every logged-out visitor lands on this
// page too, and never touches the editor, so it's fetched only once someone
// starts writing.
const JournalEditor = lazy(() => import('@/components/JournalEditor'));

const SignedInHome = () => {
  const [isWriting, setIsWriting] = useState(false);
  const [editingDraft, setEditingDraft] = useState<JournalEntry | null>(null);

  const { isLoading } = useJournal();
  const { drafts, deleteDraft, refreshDraft } = useDrafts();

  // "Write" is a link here from every page (see Layout). The state is cleared
  // right away, so reloading doesn't open another new entry.
  const { state } = useLocation();
  const navigate = useNavigate();
  const wantsToWrite = Boolean((state as { write?: boolean } | null)?.write);
  useEffect(() => {
    if (!wantsToWrite) return;
    navigate('/', { replace: true, state: null });
    setEditingDraft(null);
    setIsWriting(true);
  }, [wantsToWrite, navigate]);

  const isWritingRef = useRef(isWriting);
  isWritingRef.current = isWriting;

  const handleEditDraft = async (draft: JournalEntry) => {
    let newest: JournalEntry | null = draft;
    try {
      newest = await refreshDraft(draft);
    } catch (error) {
      // Open what's here. If it's out of date, saving it will be refused.
      logger.warn('Index', 'failed to refresh draft:', error);
    }
    if (!newest) {
      toast.info('That draft was published or deleted somewhere else.');
      return;
    }
    // They started something else while this was loading.
    if (isWritingRef.current) return;
    setEditingDraft(newest);
    setIsWriting(true);
  };

  const handleFinishWriting = () => {
    setIsWriting(false);
    setEditingDraft(null);
  };

  const handleDeleteDraft = async (draft: JournalEntry) => {
    if (!window.confirm('Delete this draft? This cannot be undone.')) return;
    try {
      await deleteDraft(draft);
    } catch (error) {
      logger.error('Index', 'failed to delete draft:', error);
      toast.error("Couldn't delete that draft. Please try again.");
    }
  };

  if (isWriting) {
    return (
      <Suspense fallback={<div className="fixed inset-0"><PageLoader /></div>}>
        <JournalEditor initialDraft={editingDraft || undefined} onComplete={handleFinishWriting} />
      </Suspense>
    );
  }

  if (isLoading) {
    return <Layout><PageLoader /></Layout>;
  }

  return (
    <DayNavigator
      header={<DraftsLine drafts={drafts} onOpen={handleEditDraft} onDelete={handleDeleteDraft} />}
    />
  );
};

const Index = () => {
  const { authState } = useAuth();

  // Checked first: until the session is restored there's no user yet, and the
  // landing page would flash for people who are signed in.
  if (authState.loading) {
    return (
      <Layout>
        <PageLoader />
      </Layout>
    );
  }

  if (!authState.user) {
    return <LandingPage />;
  }

  // The key starts over for a different user, who mustn't see an open draft.
  return <SignedInHome key={authState.user.id} />;
};

export default Index;
