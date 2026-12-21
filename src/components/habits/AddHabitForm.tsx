import React, { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Plus } from 'lucide-react';

interface AddHabitFormProps {
  /** Resolves to whether the habit was saved. */
  onAdd: (name: string) => Promise<boolean>;
}

export const AddHabitForm: React.FC<AddHabitFormProps> = ({ onAdd }) => {
  const [name, setName] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || isSaving) return;
    setIsSaving(true);
    const saved = await onAdd(name.trim());
    setIsSaving(false);
    if (saved) setName('');
  };

  return (
    <form onSubmit={handleSubmit} className="flex items-center gap-4 min-h-[4rem]">
      <span aria-hidden="true" className="flex h-[1.6rem] w-[1.6rem] shrink-0 items-center justify-center rounded-full border border-dashed border-muted-foreground text-muted-foreground">
        <Plus className="h-3.5 w-3.5" />
      </span>
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Add a habit"
        aria-label="New habit"
        className="flex-1 border-transparent bg-transparent px-0 focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-b-primary rounded-none"
      />
      <Button type="submit" variant="outline" disabled={isSaving || !name.trim()}>Add</Button>
    </form>
  );
};
