import { Navigate, Route, Routes } from 'react-router-dom';
import { homePathFor, useAuth } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import AppLayout from './components/AppLayout';
import { LoadingBlock } from './components/ui';
import LoginPage from './features/auth/LoginPage';
import RegisterSocietyPage from './features/auth/RegisterSocietyPage';
import RegisterResidentPage from './features/auth/RegisterResidentPage';
import SocietiesPage from './features/admin/SocietiesPage';
import DashboardPage from './features/secretary/DashboardPage';
import MembersPage from './features/secretary/MembersPage';
import BuildingsPage from './features/secretary/BuildingsPage';
import CollectionsPage from './features/secretary/CollectionsPage';
import CollectionDetailPage from './features/secretary/CollectionDetailPage';
import DefaultersPage from './features/secretary/DefaultersPage';
import ExpensesPage from './features/secretary/ExpensesPage';
import SettingsPage from './features/secretary/SettingsPage';
import AuditPage from './features/secretary/AuditPage';
import MyPaymentsPage from './features/member/MyPaymentsPage';
import ProfilePage from './features/member/ProfilePage';
import AnnouncementsPage from './features/shared/AnnouncementsPage';
import ComplaintsPage from './features/shared/ComplaintsPage';
import PollsPage from './features/shared/PollsPage';
import ReportPage from './features/shared/ReportPage';
import DirectoryPage from './features/shared/DirectoryPage';
import EmergencyPage from './features/shared/EmergencyPage';
import NotificationsPage from './features/shared/NotificationsPage';

function RoleRedirect() {
  const { role, loading } = useAuth();
  if (loading) return <LoadingBlock />;
  return <Navigate to={homePathFor(role)} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterResidentPage />} />
      <Route path="/register-society" element={<RegisterSocietyPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<RoleRedirect />} />

          <Route element={<ProtectedRoute roles={['PLATFORM_ADMIN']} />}>
            <Route path="/admin/societies" element={<SocietiesPage />} />
          </Route>

          <Route element={<ProtectedRoute roles={['SECRETARY']} />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/members" element={<MembersPage />} />
            <Route path="/buildings" element={<BuildingsPage />} />
            <Route path="/collections" element={<CollectionsPage />} />
            <Route path="/collections/:id" element={<CollectionDetailPage />} />
            <Route path="/defaulters" element={<DefaultersPage />} />
            <Route path="/expenses" element={<ExpensesPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/audit" element={<AuditPage />} />
          </Route>

          <Route element={<ProtectedRoute roles={['MEMBER']} />}>
            <Route path="/payments" element={<MyPaymentsPage />} />
            <Route path="/profile" element={<ProfilePage />} />
          </Route>

          <Route element={<ProtectedRoute roles={['SECRETARY', 'MEMBER']} />}>
            <Route path="/announcements" element={<AnnouncementsPage />} />
            <Route path="/complaints" element={<ComplaintsPage />} />
            <Route path="/polls" element={<PollsPage />} />
            <Route path="/report" element={<ReportPage />} />
            <Route path="/directory" element={<DirectoryPage />} />
            <Route path="/emergency" element={<EmergencyPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
