import React, { useState } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Pencil, Trash2, Check, X, MoreHorizontal } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

interface HabitItemProps {
  id: string;
  name: string;
  isCompleted: boolean;
  onToggle: () => void;
  /** Resolves to whether the new name was saved. */
  onUpdate: (name: string) => Promise<boolean>;
  onDelete: () => void;
}

export const HabitItem: React.FC<HabitItemProps> = ({
  id,
  name,
  isCompleted,
  onToggle,
  onUpdate,
  onDelete,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState(name);

  const handleSave = async () => {
    if (editName.trim() && await onUpdate(editName.trim())) setIsEditing(false);
  };

  const handleCancel = () => {
    setEditName(name);
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleSave();
    if (e.key === 'Escape') handleCancel();
  };

  if (isEditing) {
    return (
      <li className="list-row gap-1">
        <Input
          value={editName}
          onChange={(e) => setEditName(e.target.value)}
          onKeyDown={handleKeyDown}
          aria-label="Habit name"
          className="flex-1"
          autoFocus
        />
        <Button size="icon" variant="ghost" onClick={handleSave} aria-label="Save name">
          <Check />
        </Button>
        <Button size="icon" variant="ghost" onClick={handleCancel} aria-label="Cancel">
          <X />
        </Button>
      </li>
    );
  }

  return (
    <li className="list-row">
      <Checkbox
        id={id}
        checked={isCompleted}
        onCheckedChange={onToggle}
        className="h-[1.6rem] w-[1.6rem] rounded-full border-muted-foreground data-[state=checked]:border-primary"
      />
      <label
        htmlFor={id}
        className={cn(
          "flex-1 min-w-0 break-words py-2 cursor-pointer transition-colors",
          isCompleted && "text-muted-foreground"
        )}
      >
        {name}
      </label>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon" variant="ghost" aria-label={`Options for ${name}`} className="h-11 w-11 -mr-3 text-muted-foreground">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setIsEditing(true)}>
            <Pencil className="h-4 w-4 mr-2" />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onDelete} className="text-destructive focus:text-destructive">
            <Trash2 className="h-4 w-4 mr-2" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
};
