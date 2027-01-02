import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { I18nProvider } from './i18n/I18nContext';
import { AuthProvider, roleDashboardPath, useAuth } from './context/AuthContext';
import { SplashIntro } from './components/SplashIntro';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ResidentDashboard } from './pages/ResidentDashboard';
import { SecurityDashboard } from './pages/SecurityDashboard';
import { DeliveryDashboard } from './pages/DeliveryDashboard';
import { SocietyAdminDashboard } from './pages/SocietyAdminDashboard';
import { SuperAdminDashboard } from './pages/SuperAdminDashboard';
import type { UserRole } from '../shared/types';

function ProtectedRoute({
  allowedRole,
  children,
}: {
  allowedRole: UserRole;
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0B0B] text-white flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full border-4 border-[#FF6B00] border-t-transparent animate-spin" />
          <p className="text-xs text-[#B5B5B5] font-semibold">Loading ParcelMate workspace...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role !== allowedRole) {
    return <Navigate to={roleDashboardPath(user.role)} replace />;
  }

  return <>{children}</>;
}

export function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <AuthProvider>
          <SplashIntro />
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage mode="resident" />} />
              <Route path="/register-society" element={<RegisterPage mode="society" />} />

              <Route
                path="/dashboard/resident"
                element={
                  <ProtectedRoute allowedRole="resident">
                    <ResidentDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/security"
                element={
                  <ProtectedRoute allowedRole="security">
                    <SecurityDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/delivery"
                element={
                  <ProtectedRoute allowedRole="delivery">
                    <DeliveryDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/society-admin"
                element={
                  <ProtectedRoute allowedRole="society_admin">
                    <SocietyAdminDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/super-admin"
                element={
                  <ProtectedRoute allowedRole="super_admin">
                    <SuperAdminDashboard />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

export default App;
