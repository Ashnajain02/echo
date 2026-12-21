
import React from 'react';
import { Button } from '@/components/ui/button';
import { Pencil, Trash2 } from 'lucide-react';

interface ReflectionDisplayProps {
  answer: string;
  onEdit: () => void;
  onDelete: () => void;
  isLoading: boolean;
}

const ReflectionDisplay: React.FC<ReflectionDisplayProps> = ({
  answer,
  onEdit,
  onDelete,
  isLoading
}) => {
  return (
    <>
      <div className="whitespace-pre-wrap break-words leading-relaxed">{answer}</div>
      <div className="flex -ml-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={onEdit}
          aria-label="Edit reflection"
          className="text-muted-foreground"
        >
          <Pencil className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={onDelete}
          disabled={isLoading}
          aria-label="Delete reflection"
          className="text-muted-foreground hover:text-destructive"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </>
  );
};

export default ReflectionDisplay;
