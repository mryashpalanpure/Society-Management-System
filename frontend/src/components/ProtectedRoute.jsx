import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { homePathFor, useAuth } from '../context/AuthContext';
import { LoadingBlock } from './ui';

/** Route guard: needs a session and (optionally) one of the allowed roles. */
export default function ProtectedRoute({ roles }) {
  const { user, role, loading } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingBlock label="Checking your session…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(role)) return <Navigate to={homePathFor(role)} replace />;
  return <Outlet />;
}
