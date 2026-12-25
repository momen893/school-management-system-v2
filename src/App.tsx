import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { DataProvider, useData } from './contexts/DataContext';
import { ToastProvider } from './contexts/ToastContext';
import ProtectedRoute from './components/ProtectedRoute';
import OfflineStatus from './components/OfflineStatus';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Teachers from './pages/Teachers';
import TeacherDetail from './pages/TeacherDetail';
import Classes from './pages/Classes';
import Schedule from './pages/Schedule';
import Conflicts from './pages/Conflicts';
import Export from './pages/Export';
import Settings from './pages/Settings';
import Register from './pages/Register';
import Subjects from './pages/Subjects';
import Accounts from './pages/Accounts';
import Attendance from './pages/Attendance';
import TeacherPortal from './pages/TeacherPortal';
import Notifications from './pages/Notifications';
import MonthlyGrades from './pages/MonthlyGrades';

function RoleHome() {
  const { me, loading } = useData();
  if (loading) return null;
  return me?.role === 'teacher' ? <Navigate to="/teacher" replace /> : <Dashboard />;
}
function TeacherOnly({ children }: { children: ReactNode }) {
  const { me, loading } = useData();
  if (loading) return null;
  return me?.role === 'teacher' ? <>{children}</> : <Navigate to="/" replace />;
}
function ManagerOnly({ children }: { children: ReactNode }) {
  const { me, loading } = useData();
  if (loading) return null;
  return me?.role === 'teacher' ? <Navigate to="/teacher" replace /> : <>{children}</>;
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route element={<ProtectedRoute><DataProvider><><OfflineStatus /><Layout /></></DataProvider></ProtectedRoute>}>
              <Route path="/" element={<RoleHome />} />
              <Route path="/teacher" element={<TeacherOnly><TeacherPortal /></TeacherOnly>} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/teachers" element={<ManagerOnly><Teachers /></ManagerOnly>} />
              <Route path="/teachers/:id" element={<ManagerOnly><TeacherDetail /></ManagerOnly>} />
              <Route path="/classes" element={<ManagerOnly><Classes /></ManagerOnly>} />
              <Route path="/schedule" element={<ManagerOnly><Schedule /></ManagerOnly>} />
              <Route path="/conflicts" element={<ManagerOnly><Conflicts /></ManagerOnly>} />
              <Route path="/export" element={<ManagerOnly><Export /></ManagerOnly>} />
              <Route path="/grades" element={<ManagerOnly><MonthlyGrades /></ManagerOnly>} />
              <Route path="/settings" element={<ManagerOnly><Settings /></ManagerOnly>} />
              <Route path="/subjects" element={<ManagerOnly><Subjects /></ManagerOnly>} />
              <Route path="/accounts" element={<ManagerOnly><Accounts /></ManagerOnly>} />
              <Route path="/attendance" element={<ManagerOnly><Attendance /></ManagerOnly>} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
