import { Navigate, Route, Routes } from 'react-router-dom';
import { Box, CircularProgress } from '@mui/material';
import { ROLES } from '@food-qr/shared';
import { useAuth } from './context/AuthContext.jsx';
import { AdminLayout } from './components/layout/AdminLayout.jsx';
import { StaffLayout } from './components/layout/StaffLayout.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { AttendeeQRPage } from './pages/public/AttendeeQRPage.jsx';
import { StaffScannerPage } from './pages/staff/StaffScannerPage.jsx';
import { DashboardPage } from './pages/admin/DashboardPage.jsx';
import { EventsPage } from './pages/admin/EventsPage.jsx';
import { AttendeesPage } from './pages/admin/AttendeesPage.jsx';
import { QRCodesPage } from './pages/admin/QRCodesPage.jsx';
import { StaffPage } from './pages/admin/StaffPage.jsx';
import { DistributionPage } from './pages/admin/DistributionPage.jsx';
import { ReportsPage } from './pages/admin/ReportsPage.jsx';
import { NotificationsPage } from './pages/admin/NotificationsPage.jsx';
import { AuditLogsPage } from './pages/admin/AuditLogsPage.jsx';
import { SettingsPage } from './pages/admin/SettingsPage.jsx';

function ProtectedRoute({ allowedRoles, children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={user.role === ROLES.ADMIN ? '/admin' : '/staff'} replace />;
  }

  return children;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === ROLES.ADMIN ? '/admin' : '/staff'} replace />;
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/pass/:passToken" element={<AttendeeQRPage />} />

      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRoles={[ROLES.ADMIN]}>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="events" element={<EventsPage />} />
        <Route path="attendees" element={<AttendeesPage />} />
        <Route path="qr-codes" element={<QRCodesPage />} />
        <Route path="staff" element={<StaffPage />} />
        <Route path="distribution" element={<DistributionPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="audit-logs" element={<AuditLogsPage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>

      <Route
        path="/staff"
        element={
          <ProtectedRoute allowedRoles={[ROLES.STAFF, ROLES.ADMIN]}>
            <StaffLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<StaffScannerPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
