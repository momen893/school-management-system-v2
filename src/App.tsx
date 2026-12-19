import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { DataProvider } from './contexts/DataContext';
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

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route
              element={
                <ProtectedRoute>
                  <DataProvider>
                    <>
                      <OfflineStatus />
                      <Layout />
                    </>
                  </DataProvider>
                </ProtectedRoute>
              }
            >
              <Route path="/" element={<Dashboard />} />
              <Route path="/teachers" element={<Teachers />} />
              <Route path="/teachers/:id" element={<TeacherDetail />} />
              <Route path="/classes" element={<Classes />} />
              <Route path="/schedule" element={<Schedule />} />
              <Route path="/conflicts" element={<Conflicts />} />
              <Route path="/export" element={<Export />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/subjects" element={<Subjects />} />
              <Route path="/accounts" element={<Accounts />} />
              <Route path="/attendance" element={<Attendance />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}