import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { School } from 'lucide-react';
import supabase from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';

export default function Login() {
  const { user, loading } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin123');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loading && user) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const u = username.trim().toLowerCase();
    if (!u || !password) return setError('يرجى إدخال اسم المستخدم وكلمة المرور');
    if (password.length < 6) return setError('كلمة المرور يجب أن تكون 6 أحرف على الأقل');
    const email = u.includes('@') ? u : `${u}@school.com`;
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) {
      setError('بيانات الدخول غير صحيحة');
      toast('بيانات الدخول غير صحيحة', 'error');
      return;
    }
    toast('تم تسجيل الدخول بنجاح', 'success');
    nav('/');
  };

  return (
    <div className="login-container">
      <div className="login-box">
        <div className="text-center mb-8">
          <div className="w-20 h-20 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center">
            <School className="w-10 h-10 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white mb-1">نظام إدارة المدرسة</h1>
          <p className="text-xs tracking-widest text-emerald-400/80 mb-2" dir="ltr">SCHOOL MANAGEMENT SYSTEM</p>
          <p className="text-slate-400">تسجيل الدخول لحساب المدرسة (مدير، وكيل، مدرس)</p>
        </div>
        <form onSubmit={submit} className="space-y-5" autoComplete="on">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="u">اسم المستخدم أو البريد</label>
            <input id="u" className="form-input" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" placeholder="أدخل اسم المستخدم" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="p">كلمة المرور</label>
            <input id="p" type="password" className="form-input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" placeholder="أدخل كلمة المرور" />
          </div>
          {error && <p className="text-sm text-red-400">{error}</p>}
          <button type="submit" disabled={busy} className="btn-primary w-full py-3 rounded-xl text-white font-semibold disabled:opacity-60">
            {busy ? 'جارٍ الدخول...' : 'تسجيل الدخول'}
          </button>
        </form>
        <div className="flex items-center gap-3 my-5 text-slate-500 text-sm"><span className="flex-1 h-px bg-slate-600" />أو<span className="flex-1 h-px bg-slate-600" /></div>
        <Link to="/register" className="w-full py-3 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-semibold flex items-center justify-center gap-2 transition">
          تسجيل مدرسة جديدة
        </Link>
        <p className="text-center text-slate-500 text-sm mt-6">حساب المدرسة التجريبية: admin / admin123</p>
      </div>
    </div>
  );
}
