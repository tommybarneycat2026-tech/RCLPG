import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { PageSkeleton } from './ui/skeletons';

export default function AdminRoute() {
  const { isAuthenticated, loading, isAdministrator } = useAuth();

  if (loading) return <PageSkeleton variant="profile" label="Checking access" />;

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (!isAdministrator) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
