import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarDays,
  Download,
  FileDown,
  LayoutGrid,
  LogOut,
  Menu,
  School,
  Search,
  Settings,
  Upload,
  Users,
  Layers,
  BookOpen,
  KeyRound,
  ClipboardList,
} from 'lucide-react';
import type { Perm } from '../lib/types';
import { ROLE_LABELS } from '../lib/constants';
import supabase from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { downloadBackup } from '../lib/backup';
import RestoreModal from './RestoreModal';
import AdminCodeModal from './AdminCodeModal';
import { api, getAdminSession, setAdminSession } from '../lib/api';
import { Lock, Unlock } from 'lucide-react';
import Spinner from './Spinner';

type NavItem = { to: string; label: string; icon: typeof Users; color: string; end?: boolean; badge?: boolean; show: (can: (p: Perm) => boolean, principal: boolean, restricted: boolean) => boolean };
const NAV: NavItem[] = [
  { to: '/', label: 'لوحة التحكم', icon: LayoutGrid, color: 'text-emerald-400', end: true, show: () => true },
  { to: '/teachers', label: 'إدارة المدرسين', icon: Users, color: 'text-blue-400', show: (_c, _p, r) => !r },
  { to: '/classes', label: 'إدارة الصفوف', icon: Layers, color: 'text-purple-400', show: (_c, _p, r) => !r },
  { to: '/subjects', label: 'إدارة المواد', icon: BookOpen, color: 'text-lime-400', show: (_c, _p, r) => !r },
  { to: '/schedule', label: 'الجدول الدراسي', icon: CalendarDays, color: 'text-amber-400', show: (_c, _p, r) => !r },
  { to: '/attendance', label: 'سجل الغيابات', icon: ClipboardList, color: 'text-orange-400', show: () => true },
  { to: '/conflicts', label: 'تعارضات المدرسين', icon: AlertTriangle, color: 'text-red-400', badge: true, show: (c) => c('manage_schedule') || c('view_all') },
  { to: '/export', label: 'تصدير وطباعة PDF', icon: FileDown, color: 'text-cyan-400', show: (c) => c('export') },
  { to: '/accounts', label: 'الحسابات والصلاحيات', icon: KeyRound, color: 'text-pink-400', show: (_c, p) => p },
  { to: '/settings', label: 'الإعدادات والنسخ الاحتياطي', icon: Settings, color: 'text-slate-300', show: (c) => c('manage_settings') || c('backup') },
];

export default function Layout() {
  const [open, setOpen] = useState(false);
  const [restore, setRestore] = useState(false);
  const [q, setQ] = useState('');
  const [adminUntil, setAdminUntil] = useState<string | null>(getAdminSession()?.expires_at || null);
  useEffect(() => {
    const upd = () => setAdminUntil(getAdminSession()?.expires_at || null);
    window.addEventListener('admin-session', upd);
    const t = setInterval(upd, 30000);
    return () => { window.removeEventListener('admin-session', upd); clearInterval(t); };
  }, []);
  const lockAdmin = async () => {
    try { await api('/api/auth', { method: 'POST', body: { action: 'lock' } }); } catch { /* ignore */ }
    setAdminSession(null);
  };
  const { user } = useAuth();
  const { loading, error, reload, conflicts, schoolName, me, can, isPrincipal, restrictedTeacher } = useData();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();

  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    const r = () => window.innerWidth >= 1024 && setOpen(false);
    window.addEventListener('resize', r);
    return () => window.removeEventListener('resize', r);
  }, []);

  const backup = async () => {
    try {
      await downloadBackup();
      toast('تم إنشاء النسخ الاحتياطي بنجاح', 'success');
      reload();
    } catch (e: any) {
      toast(e.message || 'تعذر إنشاء النسخة الاحتياطية', 'error');
    }
  };

  const logout = async () => {
    setAdminSession(null);
    await supabase.auth.signOut();
    toast('تم تسجيل الخروج', 'success');
    nav('/login');
  };

  const onSearch = (v: string) => {
    setQ(v);
    if (v.trim().length > 1) nav(`/teachers?q=${encodeURIComponent(v.trim())}`, { replace: loc.pathname === '/teachers' });
  };

  const today = new Date().toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  return (
    <div>
      {open && <div className="fixed inset-0 bg-black/50 z-50 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`sidebar fixed right-0 top-0 h-screen w-64 z-50 flex flex-col ${open ? 'open' : ''}`}>
        <div className="p-6 border-b border-slate-700">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shrink-0">
              <School className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-lg text-white truncate">نظام المدرسة</h2>
              <p className="text-xs text-slate-400 truncate">{schoolName}</p>
            </div>
          </div>
        </div>
        <nav className="flex-1 py-4 overflow-y-auto">
          <ul className="space-y-1 px-3">
            {NAV.filter((n) => !me || n.show(can, isPrincipal, restrictedTeacher)).map((n) => (
              <li key={n.to}>
                <NavLink to={n.to} end={n.end} className={({ isActive }) => `sidebar-item w-full flex items-center gap-3 px-4 py-3 rounded-lg ${isActive ? 'active' : ''}`}>
                  <n.icon className={`w-5 h-5 ${n.color}`} />
                  <span className="flex-1">{n.label}</span>
                  {n.badge && conflicts.length > 0 && <span className="badge badge-danger">{conflicts.length}</span>}
                </NavLink>
              </li>
            ))}
          </ul>
          <div className="mt-6 pt-6 border-t border-slate-700 px-3">
            <p className="text-xs text-slate-500 px-4 mb-2">النظام</p>
            <ul className="space-y-1">
              {can('backup') && (<>
              <li>
                <button onClick={backup} className="sidebar-item w-full flex items-center gap-3 px-4 py-3 rounded-lg text-right" type="button">
                  <Upload className="w-5 h-5 text-cyan-400" /> نسخ احتياطي
                </button>
              </li>
              <li>
                <button onClick={() => setRestore(true)} className="sidebar-item w-full flex items-center gap-3 px-4 py-3 rounded-lg text-right" type="button">
                  <Download className="w-5 h-5 text-pink-400" /> استعادة البيانات
                </button>
              </li>
              </>)}
              <li>
                <button onClick={logout} className="sidebar-item w-full flex items-center gap-3 px-4 py-3 rounded-lg text-right text-red-400" type="button">
                  <LogOut className="w-5 h-5" /> تسجيل الخروج
                </button>
              </li>
            </ul>
          </div>
        </nav>
        <div className="p-4 border-t border-slate-700 text-xs text-slate-400 truncate">
          {me ? <><span className="text-slate-200 font-medium">{me.full_name}</span> • {ROLE_LABELS[me.role]}<br /><span dir="ltr">@{me.username}</span></> : user?.email}
        </div>
      </aside>

      <main className="lg:mr-64 min-h-screen">
        <header className="sticky top-0 z-40 bg-slate-900/80 backdrop-blur-lg border-b border-slate-700/50">
          <div className="flex items-center justify-between px-4 lg:px-8 py-4 gap-3">
            <button onClick={() => setOpen((o) => !o)} className="mobile-menu-btn p-2 rounded-lg hover:bg-slate-700" type="button" aria-label="فتح القائمة">
              <Menu className="w-6 h-6" />
            </button>
            <div className="flex-1 max-w-md">
              <div className="relative">
                <input type="text" value={q} onChange={(e) => onSearch(e.target.value)} className="form-input pl-10" placeholder="بحث سريع عن مدرس أو مادة..." />
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
              </div>
            </div>
            <div className="flex items-center gap-4">
              <span className="hidden sm:inline badge badge-success max-w-[220px] truncate">{schoolName}</span>
              {isPrincipal && (adminUntil ? (
                <button type="button" onClick={lockAdmin} title="إنهاء وضع التعديل" className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs">
                  <Unlock className="w-4 h-4" /> <span className="hidden md:inline">وضع التعديل حتى {new Date(adminUntil).toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' })}</span>
                </button>
              ) : (
                <button type="button" onClick={() => window.dispatchEvent(new Event('open-admin-code'))} title="تفعيل التعديل برمز المدير" className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs">
                  <Lock className="w-4 h-4" /> <span className="hidden md:inline">عرض فقط — تفعيل التعديل</span>
                </button>
              ))}
              <span className="hidden lg:inline text-sm text-slate-400">{today}</span>
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center font-bold" title={me ? `${me.full_name} — ${ROLE_LABELS[me.role]}` : user?.email || ''}>{me?.full_name?.charAt(0) || 'م'}</div>
            </div>
          </div>
        </header>
        {loading ? (
          <Spinner label="جارٍ تحميل بيانات المدرسة من قاعدة البيانات..." />
        ) : error ? (
          <div className="p-8">
            <div className="card card-static rounded-2xl p-8 text-center max-w-lg mx-auto">
              <AlertTriangle className="w-10 h-10 text-red-400 mx-auto mb-3" />
              <p className="font-bold mb-2">تعذر تحميل البيانات</p>
              <p className="text-slate-400 text-sm mb-4">{error}</p>
              <div className="flex gap-2 justify-center">
                <button type="button" onClick={reload} className="btn-primary px-6 py-2 rounded-xl text-white">إعادة المحاولة</button>
                <button type="button" onClick={logout} className="px-6 py-2 rounded-xl bg-slate-600 text-white">تسجيل الخروج</button>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 lg:p-8 animate-fade-in" key={loc.pathname}>
            <Outlet />
          </div>
        )}
      </main>
      <RestoreModal open={restore} onClose={() => setRestore(false)} />
      <AdminCodeModal enabled={isPrincipal} />
    </div>
  );
}
