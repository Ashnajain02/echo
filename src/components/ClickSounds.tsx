import { useAuth } from '@/contexts/AuthContext';
import { useClickSounds } from '@/hooks/useClickSounds';

/** Clicks sound in the journal, not on the public pages. */
const ClickSounds = () => {
  const { authState } = useAuth();
  useClickSounds(Boolean(authState.user));
  return null;
};

export default ClickSounds;
