import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { GraduationCap, School, ShieldCheck, UserRound } from 'lucide-react';
import supabase from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';

type LoginKind = 'manager' | 'teacher';

export default function Login() {
  const { user, loading } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [kind, setKind] = useState<LoginKind>('manager');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loading && user) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const u = username.trim().toLowerCase();
    if (!u || !password) return setError('يرجى إدخال اسم المستخدم وكلمة المرور');
    const email = u.includes('@') ? u : u + '@school.com';
    setBusy(true);
    try {
      const { error: loginError } = await supabase.auth.signInWithPassword({ email, password });
      if (loginError) {
        setError('بيانات الدخول غير صحيحة');
        toast('بيانات الدخول غير صحيحة', 'error');
        return;
      }
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const response = await fetch('/api/auth', { headers: token ? { Authorization: 'Bearer ' + token } : {} });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error || 'تعذر التحقق من نوع الحساب');
      const isTeacher = payload?.account?.role === 'teacher';
      if ((kind === 'teacher') !== isTeacher) {
        await supabase.auth.signOut();
        setError(kind === 'teacher'
          ? 'هذا الحساب ليس حساب مدرس. اختار «مدير المدرسة» للدخول.'
          : 'هذا حساب مدرس. اختار «مدرس» حتى تفتح صفحتك الخاصة.');
        return;
      }
      toast('تم تسجيل الدخول بنجاح', 'success');
      nav(isTeacher ? '/teacher' : '/');
    } catch (err: any) {
      await supabase.auth.signOut();
      setError(err?.message || 'تعذر إكمال تسجيل الدخول');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-container">
      <div className="auth-hero"><GraduationCap size={180} strokeWidth={1} /><h2>إدارة ذكية</h2><p>لمدرسة أفضل</p></div>
      <div className="login-box">
        <div className="text-center mb-7">
          <div className="w-20 h-20 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-blue-500 to-blue-800 flex items-center justify-center">
            <School className="w-10 h-10 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white mb-1">نظام إدارة المدرسة</h1>
          <p className="text-xs tracking-widest text-blue-300 mb-2" dir="ltr">SCHOOL MANAGEMENT SYSTEM</p>
          <p className="text-slate-400">اختار نوع حسابك حتى نفتحلك الصفحة المناسبة</p>
        </div>
        <div className="grid grid-cols-2 gap-3 mb-5">
          <button type="button" aria-pressed={kind === 'manager'} onClick={() => setKind('manager')}
            className={'rounded-xl border p-4 flex flex-col items-center gap-2 transition ' + (kind === 'manager' ? 'border-blue-400 bg-blue-500/20 text-white' : 'border-slate-700 bg-slate-800/60 text-slate-400')}>
            <ShieldCheck className="w-7 h-7" /><span className="font-semibold">مدير المدرسة</span><span className="text-xs">لوحة الإدارة</span>
          </button>
          <button type="button" aria-pressed={kind === 'teacher'} onClick={() => setKind('teacher')}
            className={'rounded-xl border p-4 flex flex-col items-center gap-2 transition ' + (kind === 'teacher' ? 'border-blue-400 bg-blue-500/20 text-white' : 'border-slate-700 bg-slate-800/60 text-slate-400')}>
            <UserRound className="w-7 h-7" /><span className="font-semibold">مدرس</span><span className="text-xs">صفحتي وجدولي</span>
          </button>
        </div>
        <form onSubmit={submit} className="space-y-5" autoComplete="on">
          <div><label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="u">اسم المستخدم</label>
            <input id="u" className="form-input" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" placeholder="أدخل اسم المستخدم" /></div>
          <div><label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="p">كلمة المرور</label>
            <input id="p" type="password" className="form-input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" placeholder="أدخل كلمة المرور" /></div>
          {error && <p className="text-sm text-red-400">{error}</p>}
          <button type="submit" disabled={busy} className="btn-primary w-full py-3 rounded-xl text-white font-semibold disabled:opacity-60">
            {busy ? 'جارٍ التحقق...' : kind === 'teacher' ? 'دخول المدرس' : 'دخول المدير'}
          </button>
        </form>
        <div className="flex items-center gap-3 my-5 text-slate-500 text-sm"><span className="flex-1 h-px bg-slate-600" />أو<span className="flex-1 h-px bg-slate-600" /></div>
        <Link to="/register" className="w-full py-3 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-semibold flex items-center justify-center gap-2 transition">تسجيل مدرسة جديدة</Link>
        <p className="text-center text-slate-500 text-xs mt-5">حساب المدرس ينشئه مدير المدرسة من داخل لوحة الإدارة.</p>
      </div>
    </div>
  );
}
