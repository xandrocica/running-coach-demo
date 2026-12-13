import React, { createContext, useContext, useMemo } from 'react';
import { DEMO_USER } from '../demo/mockData';

const AuthContext = createContext(null);

const DEMO_SESSION = {
  access_token: 'demo-access-token',
  user: DEMO_USER,
};

/**
 * Demo AuthProvider: authenticates immediately as the local demo athlete
 * with zero external backend or login wall.
 */
export function AuthProvider({ children }) {
  const value = useMemo(
    () => ({
      session: DEMO_SESSION,
      user: DEMO_USER,
      userId: DEMO_USER.id,
      loading: false,
      consentsChecked: true,
      hasMandatoryConsents: true,
      refreshConsents: async () => {},
      markConsentsAccepted: () => {},
    }),
    []
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// oxlint-disable-next-line react/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve essere usato dentro <AuthProvider>');
  }
  return ctx;
}
