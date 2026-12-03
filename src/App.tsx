import { useEffect, useState } from 'react';
import { AdminWorkspace } from './components/AdminWorkspace';
import { EmployeeWorkspace } from './components/EmployeeWorkspace';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { SuperAdminWorkspace } from './components/SuperAdminWorkspace';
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
  const [company, setCompany] = useState<{ id: number; name: string; slug: string } | null>(null);

  useEffect(() => {
    testConnection();
  }, []);

  if (window.location.pathname === '/super-admin' || window.location.pathname === '/super-admin/') {
    return <SuperAdminWorkspace />;
  }

  function handleAuthenticated(session: AuthSessionResponse) {
    setUser(session.user);
    setSettings(session.settings);
    setEffectivePhotoMode(session.effectivePhotoMode);
    setCompany(session.company ?? { id: 1, name: session.settings.companyName, slug: 'tangcity-mall' });
  }

  async function handleLogout() {
    setAuthToken(null);
    await signOutFirebase();
    setUser(null);
    setSettings(null);
    setCompany(null);
  }

  if (!user || !settings) {
    return <LoginView onAuthenticated={handleAuthenticated} />;
  }

  if (user.role === 'admin') {
    return (
      <AdminWorkspace
        user={user}
        initialSettings={settings}
        companySlug={company?.slug ?? 'tangcity-mall'}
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
