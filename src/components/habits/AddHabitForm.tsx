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
    <form onSubmit={handleSubmit} className="flex gap-2">
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Add a new habit..."
        className="flex-1"
      />
      <Button type="submit" disabled={isSaving || !name.trim()}>
        <Plus className="h-4 w-4 mr-2" />
        Add
      </Button>
    </form>
  );
};
