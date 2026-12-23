import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { GraduationCap, School } from 'lucide-react';
import supabase from '../lib/supabase';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';

export default function Register() {
  const { user, loading } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [f, setF] = useState({ school_name: '', full_name: '', username: '', password: '', confirm: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  if (!loading && user) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const username = f.username.trim().toLowerCase();
    if (f.school_name.trim().length < 3) errs.school_name = 'اسم المدرسة مطلوب (3 أحرف على الأقل)';
    if (f.full_name.trim().length < 3) errs.full_name = 'اسم المدير مطلوب';
    if (!/^[a-z0-9][a-z0-9_.]{2,29}$/.test(username)) errs.username = '3–30 حرفاً إنجليزياً صغيراً أو أرقاماً أو _ .';
    if (f.password.length < 8 || !/\d/.test(f.password) || !/[A-Za-z\u0600-\u06FF]/.test(f.password)) errs.password = '8 أحرف على الأقل تتضمن حروفاً وأرقاماً';
    if (f.password !== f.confirm) errs.confirm = 'كلمتا المرور غير متطابقتين';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await api('/api/auth', { method: 'POST', body: { action: 'register', school_name: f.school_name.trim(), full_name: f.full_name.trim(), username, password: f.password } });
      const { error } = await supabase.auth.signInWithPassword({ email: `${username}@school.com`, password: f.password });
      if (error) throw new Error(error.message);
      toast('تم تسجيل المدرسة وإنشاء حساب المدير بنجاح', 'success');
      nav('/');
    } catch (err) {
      const e2 = err as ApiError;
      if (e2.payload?.field) setErrors({ [e2.payload.field]: e2.message });
      toast(e2.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const field = (k: keyof typeof f, label: string, props: Record<string, string> = {}) => (
    <div>
      <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor={`r-${k}`}>{label}</label>
      <input id={`r-${k}`} className={`form-input ${errors[k] ? 'invalid' : ''}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...props} />
      {errors[k] && <p className="text-xs text-red-400 mt-1">{errors[k]}</p>}
    </div>
  );

  return (
    <div className="login-container">
      <div className="auth-hero"><GraduationCap size={180} strokeWidth={1} /><h2>إدارة ذكية</h2><p>لمدرسة أفضل</p></div>
      <div className="login-box" style={{ maxWidth: 480 }}>
        <div className="text-center mb-6">
          <div className="w-16 h-16 mx-auto mb-3 rounded-2xl bg-gradient-to-br from-blue-500 to-blue-800 flex items-center justify-center">
            <School className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white mb-1">تسجيل مدرسة جديدة</h1>
          <p className="text-slate-400 text-sm">لوحة مستقلة لمدرستك ببيانات معزولة تماماً عن المدارس الأخرى</p>
        </div>
        <form onSubmit={submit} className="space-y-4" noValidate>
          {field('school_name', 'اسم المدرسة *', { placeholder: 'مثال: مدرسة الفجر الابتدائية' })}
          {field('full_name', 'اسم مدير المدرسة *')}
          {field('username', 'اسم المستخدم *', { dir: 'ltr', autoComplete: 'username', placeholder: 'principal.fajr' })}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {field('password', 'كلمة المرور *', { type: 'password', autoComplete: 'new-password' })}
            {field('confirm', 'تأكيد كلمة المرور *', { type: 'password', autoComplete: 'new-password' })}
          </div>
          <p className="text-xs text-slate-500">تُشفَّر كلمات المرور بخوارزمية bcrypt ولا تُخزَّن كنص عادي. يُنشأ تلقائياً 12 شعبة (الأول–السادس، أ وب) والمواد الأساسية.</p>
          <button type="submit" disabled={busy} className="btn-primary w-full py-3 rounded-xl text-white font-semibold disabled:opacity-60">
            {busy ? 'جارٍ التسجيل...' : 'تسجيل المدرسة وإنشاء الحساب'}
          </button>
        </form>
        <p className="text-center text-slate-400 text-sm mt-5">
          لديك حساب؟ <Link to="/login" className="text-blue-300 hover:underline">تسجيل الدخول</Link>
        </p>
      </div>
    </div>
  );
}
