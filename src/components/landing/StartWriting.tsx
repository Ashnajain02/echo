import React from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

const StartWriting: React.FC = () => (
  <Button asChild size="lg">
    <Link to="/auth?tab=signup">Start writing</Link>
  </Button>
);

export default StartWriting;
