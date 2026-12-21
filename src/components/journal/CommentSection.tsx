
import React, { useState } from 'react';
import { toast } from 'sonner';
import { JournalComment } from '@/types';
import { formatDateTimeStamp } from '@/utils/dateUtils';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { MessageCircle, ChevronDown, Trash2, Plus, Loader2 } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface CommentSectionProps {
  comments: JournalComment[];
  onAddComment: (content: string) => Promise<void>;
  onDeleteComment?: (commentId: string) => Promise<void>;
  className?: string;
}

const CommentSection: React.FC<CommentSectionProps> = ({
  comments = [],
  onAddComment,
  onDeleteComment,
  className,
}) => {
  const [newComment, setNewComment] = useState('');
  const [isAddingComment, setIsAddingComment] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [commentToDelete, setCommentToDelete] = useState<string | null>(null);
  // Guards both against firing the same write twice (a fast double-click
  // previously fired onAddComment/onDeleteComment every time — nothing
  // disabled the button while the first request was still in flight) and
  // against the ambiguous "did that save?" state a failure used to leave
  // behind: the box closed and the text was gone whether or not the write
  // actually succeeded, because neither call was awaited.
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [isDeletingComment, setIsDeletingComment] = useState(false);

  const handleSubmitComment = async () => {
    const trimmed = newComment.trim();
    if (!trimmed || isSubmittingComment) return;

    setIsSubmittingComment(true);
    try {
      await onAddComment(trimmed);
      setNewComment('');
      setIsAddingComment(false);
    } catch {
      // Leave the composer open with the draft intact — nothing was lost,
      // and the user can just hit Add again once whatever failed clears up.
      toast.error("Couldn't save that note. Please try again.");
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const handleDeleteComment = async () => {
    if (!commentToDelete || !onDeleteComment || isDeletingComment) return;
    const id = commentToDelete;

    setIsDeletingComment(true);
    try {
      await onDeleteComment(id);
    } catch {
      // The note itself is untouched either way — deleteCommentFromEntry
      // only updates local state after a successful write — but
      // AlertDialogAction always closes the confirm dialog on click, so
      // without this the user has no way to know the delete silently
      // failed and the note is still sitting right there.
      toast.error("Couldn't delete that note. Please try again.");
    } finally {
      setIsDeletingComment(false);
      setCommentToDelete(null);
    }
  };


  const hasNotes = comments.length > 0;
  const handleOpenChange = (open: boolean) => {
    setIsOpen(open);
    // Nothing to read yet, so go straight to writing.
    if (open && !hasNotes) setIsAddingComment(true);
  };
  const closeComposer = () => {
    setIsAddingComment(false);
    setNewComment('');
    if (!hasNotes) setIsOpen(false);
  };

  return (
    <>
      {/* `contents` puts the button in the entry's row of actions, and the
          notes themselves on a full line under it. */}
      <Collapsible open={isOpen} onOpenChange={handleOpenChange} className="contents">
        <CollapsibleTrigger asChild>
          <button type="button" className="quiet-action group">
            <MessageCircle className="h-[1.1rem] w-[1.1rem]" strokeWidth={1.5} />
            {hasNotes ? `Notes (${comments.length})` : 'Add a note'}
            {hasNotes && <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" />}
          </button>
        </CollapsibleTrigger>

        <CollapsibleContent className={cn('entry-actions-panel mt-2 pb-2', className)}>
          {hasNotes && (
            <ul className="mb-2">
              {comments.map((comment) => (
                <li key={comment.id} className="list-row items-start">
                  <div className="min-w-0 flex-1 py-1">
                    <p className="whitespace-pre-wrap break-words">{comment.content}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{formatDateTimeStamp(comment.createdAt)}</p>
                  </div>
                  {onDeleteComment && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setCommentToDelete(comment.id)}
                      aria-label="Delete note"
                      className="-mr-3 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}

          {isAddingComment ? (
            <div className="space-y-2">
              <Textarea
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Write a note..."
                className="min-h-[100px]"
              />
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={closeComposer}
                >
                  Cancel
                </Button>
                <Button size="sm" onClick={handleSubmitComment} disabled={isSubmittingComment || !newComment.trim()}>
                  {isSubmittingComment && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                  {isSubmittingComment ? 'Adding...' : 'Add'}
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="quiet-action"
              onClick={() => setIsAddingComment(true)}
            >
              <Plus className="h-4 w-4" />
              New note
            </button>
          )}
        </CollapsibleContent>
      </Collapsible>

      <AlertDialog open={!!commentToDelete} onOpenChange={(open) => !open && setCommentToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete note</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this note? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteComment}
              disabled={isDeletingComment}
              className="bg-destructive text-destructive-foreground"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default CommentSection;
