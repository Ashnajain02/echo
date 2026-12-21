import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';

/**
 * A password reset link signs the user in, and may land on any page. Send them
 * to the form where they can choose the new password.
 */
const PasswordRecoveryRedirect = () => {
  const { isPasswordRecovery } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (isPasswordRecovery) navigate('/auth?tab=update-password', { replace: true });
  }, [isPasswordRecovery, navigate]);

  return null;
};

export default PasswordRecoveryRedirect;
