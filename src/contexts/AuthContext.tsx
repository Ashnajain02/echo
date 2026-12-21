
import React, { createContext, useContext } from 'react';
import { AuthState, SignUpMetadata } from '@/types/auth';
import { useAuthProvider } from '@/hooks/useAuthProvider';

const AuthContext = createContext<{
  authState: AuthState;
  authReady: boolean;
  /** True after opening a password reset link, until a new password is set. */
  isPasswordRecovery: boolean;
  finishPasswordRecovery: () => void;
  signUp: (email: string, password: string, metadata?: SignUpMetadata) => Promise<{ needsConfirmation: boolean }>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  resetPassword: (email: string, redirectTo?: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}>({
  authState: { session: null, user: null, loading: true },
  authReady: false,
  isPasswordRecovery: false,
  finishPasswordRecovery: () => {},
  signUp: async () => ({ needsConfirmation: false }),
  signIn: async () => {},
  signOut: async () => {},
  resetPassword: async () => {},
  updatePassword: async () => {},
  changePassword: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const auth = useAuthProvider();

  return (
    <AuthContext.Provider value={auth}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
