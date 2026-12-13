import React, { useEffect, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import Onboarding from './pages/Onboarding';
import Home from './pages/Home';
import ErrorBoundary from './components/ErrorBoundary';
import { AuthProvider } from './context/AuthContext';
import { initOfflineSyncListener } from './lib/offlineQueue';
import { initRitualScheduler } from './lib/notificationsService';

function RouteLoader() {
  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center text-main">
      <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      <p className="mt-4 text-muted font-medium text-xs">Caricamento...</p>
    </div>
  );
}

function AppShell() {
  useEffect(() => {
    const cleanupSync = initOfflineSyncListener();
    const cleanupRituals = initRitualScheduler();
    return () => {
      cleanupSync();
      cleanupRituals();
    };
  }, []);

  return (
    <Router>
      <div className="min-h-screen bg-background text-main flex justify-center w-full">
        <div className="w-full min-h-screen bg-background relative flex flex-col">
          <Suspense fallback={<RouteLoader />}>
            <Routes>
              {/* Demo Entry Point: direct access without login wall */}
              <Route path="/" element={<Home initialTab="today" />} />
              <Route path="/onboarding" element={<Onboarding />} />

              {/* Main Views */}
              <Route path="/today" element={<Home initialTab="today" />} />
              <Route path="/dashboard" element={<Home initialTab="dashboard" />} />
              <Route path="/sentinels" element={<Home initialTab="biolab" />} />
              <Route path="/biolab" element={<Home initialTab="biolab" />} />
              <Route path="/plan" element={<Home initialTab="plan" />} />
              <Route path="/activities" element={<Home initialTab="activities" />} />
              <Route path="/log" element={<Home initialTab="log" />} />
              <Route path="/settings" element={<Home initialTab="settings" />} />
              <Route path="/insights" element={<Home initialTab="insights" />} />
              <Route path="/run" element={<Home initialTab="run" />} />
              <Route path="/profile" element={<Home initialTab="profile" />} />
              <Route path="/week" element={<Home initialTab="week" />} />
              <Route path="/decisions" element={<Home initialTab="decisions" />} />

              {/* Backward-Compatible Redirects */}
              <Route path="/home" element={<Navigate to="/today" replace />} />
              <Route path="/setup" element={<Navigate to="/profile" replace />} />
              <Route path="/trends" element={<Navigate to="/insights" replace />} />
              <Route path="/goals" element={<Navigate to="/plan" replace />} />

              {/* Fallback Catch-All */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </div>
      </div>
    </Router>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
