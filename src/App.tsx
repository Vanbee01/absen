import { useEffect, useState } from 'react';
import { AdminWorkspace } from './components/AdminWorkspace';
import { EmployeeWorkspace } from './components/EmployeeWorkspace';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import {
  setAuthToken,
  type AuthSessionResponse,
} from './lib/api';
import { signOutFirebase, testConnection } from './lib/firebase';
import type {
  CompanySettings,
  EmployeeProfile,
  RequiredPhotoMode,
} from './shared/types';

function AppContent() {
  const [user, setUser] = useState<EmployeeProfile | null>(null);
  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [effectivePhotoMode, setEffectivePhotoMode] =
    useState<RequiredPhotoMode>('any');

  useEffect(() => {
    testConnection();
  }, []);

  function handleAuthenticated(session: AuthSessionResponse) {
    setUser(session.user);
    setSettings(session.settings);
    setEffectivePhotoMode(session.effectivePhotoMode);
  }

  async function handleLogout() {
    setAuthToken(null);
    await signOutFirebase();
    setUser(null);
    setSettings(null);
  }

  if (!user || !settings) {
    return <LoginView onAuthenticated={handleAuthenticated} />;
  }

  if (user.role === 'admin') {
    return (
      <AdminWorkspace
        user={user}
        initialSettings={settings}
        onSettingsUpdated={(next) => setSettings(next)}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <EmployeeWorkspace
      user={user}
      settings={settings}
      effectivePhotoMode={effectivePhotoMode}
      onUserUpdated={(next) => setUser(next)}
      onLogout={handleLogout}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
