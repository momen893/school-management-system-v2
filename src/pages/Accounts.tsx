import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { KeyRound, Pencil, Plus, ShieldCheck, Trash2, UserCog } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../lib/api';
import { PERM_LABELS, ROLE_LABELS } from '../lib/constants';
import type { Account, Perm } from '../lib/types';
import Modal from '../components/Modal';
import Spinner from '../components/Spinner';

const DEFAULTS: Record<string, Partial<Record<Perm, boolean>>> = {
  deputy: { view_all: true, export: true },
  teacher: { export: true },
};

function AccountModal({ open, account, onClose, onSaved }: { open: boolean; account: Account | null; onClose: () => void; onSaved: () => void }) {
  const { data, me } = useData();
  const toast = useToast();
  const allPerms = ((me?.all_perms || Object.keys(PERM_LABELS)) as Perm[]).filter((p) => !p.startsWith('manage_'));
  const [f, setF] = useState({ full_name: '', username: '', password: '', role: 'teacher', teacher_id: '', active: true });
  const [perms, setPerms] = useState<Partial<Record<Perm, boolean>>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const self = account?.id === me?.id;

  useEffect(() => {
    if (!open) return;
    setF({ full_name: account?.full_name || '', username: account?.username || '', password: '', role: account?.role || 'teacher', teacher_id: account?.teacher_id || '', active: account?.active ?? true });
    setPerms(account ? { ...account.permissions } : { ...DEFAULTS.teacher });
    setErrors({});
  }, [open, account]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (f.full_name.trim().length < 3) errs.full_name = 'الاسم الكامل مطلوب';
    if (!account && !/^[a-z0-9][a-z0-9_.]{2,29}$/.test(f.username.trim().toLowerCase())) errs.username = '3–30 حرفاً إنجليزياً صغيراً أو أرقاماً';
    if ((!account || f.password) && (f.password.length < 8 || !/\d/.test(f.password) || !/[A-Za-z\u0600-\u06FF]/.test(f.password))) errs.password = '8 أحرف على الأقل تتضمن حروفاً وأرقاماً';
    if (!self && f.role === 'teacher' && !f.teacher_id) errs.teacher_id = 'اختر المدرس المرتبط بالحساب';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      if (account) {
        const body: Record<string, unknown> = { id: account.id, full_name: f.full_name.trim() };
        if (f.password) body.password = f.password;
        if (!self) Object.assign(body, { role: f.role, teacher_id: f.teacher_id || null, permissions: perms, active: f.active });
        await api('/api/auth', { method: 'PUT', body });
      } else {
        await api('/api/auth', {
          method: 'POST',
          body: { action: 'create_account', full_name: f.full_name.trim(), username: f.username.trim().toLowerCase(), password: f.password, role: f.role, teacher_id: f.teacher_id || null, permissions: perms },
        });
      }
      toast(account ? 'تم تحديث الحساب' : 'تم إنشاء الحساب', 'success');
      onSaved();
      onClose();
    } catch (err) {
      const e2 = err as ApiError;
      if (e2.payload?.field) setErrors({ [e2.payload.field]: e2.message });
      toast(e2.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const err = (k: string) => errors[k] && <p className="text-xs text-red-400 mt-1">{errors[k]}</p>;

  return (
    <Modal open={open} onClose={onClose} title={account ? `تعديل حساب: ${account.full_name}` : 'إضافة حساب جديد'} maxWidth={620}>
      <form onSubmit={submit} className="p-5 sm:p-6 space-y-4" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="a-name">الاسم الكامل *</label>
            <input id="a-name" className={`form-input ${errors.full_name ? 'invalid' : ''}`} value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} />
            {err('full_name')}
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="a-user">اسم المستخدم *</label>
            <input id="a-user" dir="ltr" disabled={!!account} className={`form-input disabled:opacity-60 ${errors.username ? 'invalid' : ''}`} value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} autoComplete="off" />
            {err('username')}
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="a-pass">{account ? 'كلمة مرور جديدة (اختياري)' : 'كلمة المرور *'}</label>
            <input id="a-pass" type="password" className={`form-input ${errors.password ? 'invalid' : ''}`} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" />
            {err('password')}
          </div>
          {!self && (
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="a-role">نوع الحساب *</label>
              <select id="a-role" className="form-input form-select" value={f.role} onChange={(e) => { setF({ ...f, role: e.target.value }); setPerms({ ...DEFAULTS[e.target.value] }); }}>
                <option value="deputy">وكيل المدرسة</option>
                <option value="teacher">مدرس</option>
              </select>
            </div>
          )}
        </div>
        {!self && f.role === 'teacher' && (
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="a-teacher">المدرس المرتبط بالحساب *</label>
            <select id="a-teacher" className={`form-input form-select ${errors.teacher_id ? 'invalid' : ''}`} value={f.teacher_id} onChange={(e) => setF({ ...f, teacher_id: e.target.value })}>
              <option value="">اختر المدرس</option>
              {data.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            {err('teacher_id')}
            <p className="text-xs text-slate-500 mt-1">يرتبط الحساب بملف المدرس داخل هذه المدرسة، ويعرض جدوله وإشعاراته فقط.</p>
          </div>
        )}
        {!self && (
          <div>
            <p className="text-sm font-medium text-slate-300 mb-1">الصلاحيات</p>
            {f.role === 'teacher' ? (
              <p className="text-xs text-slate-400 mb-2">صلاحيات المدرس ثابتة: يشوف جدوله وإشعارات مدرسته فقط، وما يگدر يشوف جداول أو حسابات بقية المدرسين أو يعدّل بيانات المدرسة.</p>
            ) : (
              <>
                <p className="text-xs text-amber-300/80 mb-2">الإضافة والتعديل والحذف حصرية لمدير المدرسة بعد إدخال رمز المدير. الوكيل يستطيع العرض حسب الصلاحيات المحددة.</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {allPerms.map((p) => (
                    <label key={p} className="flex items-start gap-2 p-2.5 bg-slate-700/40 rounded-lg cursor-pointer hover:bg-slate-700">
                      <input type="checkbox" className="checkbox-custom mt-0.5" checked={!!perms[p]} onChange={() => setPerms((x) => ({ ...x, [p]: !x[p] }))} />
                      <span>
                        <span className="text-sm block">{PERM_LABELS[p]?.label || p}</span>
                        <span className="text-[11px] text-slate-400">{PERM_LABELS[p]?.desc}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </>
            )}
            <label className="flex items-center gap-2 mt-3 text-sm">
              <input type="checkbox" className="checkbox-custom" checked={f.active} onChange={() => setF({ ...f, active: !f.active })} /> الحساب مفعّل (ألغِ التحديد لإيقاف الدخول)
            </label>
          </div>
        )}
        <div className="flex gap-3 pt-2">
          <button type="submit" disabled={busy} className="btn-primary flex-1 py-3 rounded-xl text-white font-semibold disabled:opacity-60">{busy ? 'جارٍ الحفظ...' : 'حفظ'}</button>
          <button type="button" onClick={onClose} className="flex-1 py-3 rounded-xl bg-slate-600 hover:bg-slate-500 text-white font-semibold transition">إلغاء</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Accounts() {
  const { me, teacherById, reload } = useData();
  const toast = useToast();
  const [list, setList] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<{ open: boolean; account: Account | null }>({ open: false, account: null });

  const load = useCallback(async () => {
    try {
      setList(await api<Account[]>('/api/auth?list=accounts'));
      setError(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  if (me?.role !== 'principal') return <div className="card card-static rounded-2xl p-10 text-center text-slate-300">إدارة الحسابات والصلاحيات متاحة لمدير المدرسة فقط.</div>;

  const del = async (a: Account) => {
    if (!confirm(`حذف حساب "${a.full_name}" (${a.username})؟ لن يتمكن من تسجيل الدخول بعد الآن.`)) return;
    try {
      await api('/api/auth', { method: 'DELETE', body: { id: a.id } });
      toast('تم حذف الحساب', 'success');
      load();
      reload();
    } catch (e: any) {
      toast(e.message, 'error');
    }
  };

  const roleCount = (r: string) => list.filter((a) => a.role === r).length;

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold mb-2">الحسابات والصلاحيات</h1>
          <p className="text-slate-400">حسابات مدرسة {me.school.name}: المدير، الوكلاء، والمدرسون</p>
        </div>
        <button onClick={() => setModal({ open: true, account: null })} className="btn-primary px-6 py-3 rounded-xl text-white font-semibold flex items-center gap-2 justify-center" type="button">
          <Plus className="w-5 h-5" /> إضافة حساب
        </button>
      </div>

      <div className="grid grid-cols-3 gap-4 mb-6">
        {[['principal', ShieldCheck, 'text-emerald-400'], ['deputy', UserCog, 'text-blue-400'], ['teacher', KeyRound, 'text-amber-400']].map(([r, Icon, c]: any) => (
          <div key={r} className="card card-static rounded-2xl p-4 sm:p-5 flex items-center gap-3">
            <Icon className={`w-7 h-7 ${c}`} />
            <div><p className="text-2xl font-bold">{roleCount(r)}</p><p className="text-xs sm:text-sm text-slate-400">{ROLE_LABELS[r]}</p></div>
          </div>
        ))}
      </div>

      {loading ? (
        <Spinner />
      ) : error ? (
        <div className="conflict-box">{error}</div>
      ) : (
        <div className="table-container">
          <table>
            <thead>
              <tr><th>الاسم</th><th>اسم المستخدم</th><th>الدور</th><th>الصلاحيات</th><th>الحالة</th><th>الإجراءات</th></tr>
            </thead>
            <tbody>
              {list.map((a) => (
                <tr key={a.id}>
                  <td>
                    <p className="font-medium">{a.full_name} {a.id === me.id && <span className="badge badge-info mr-1">أنت</span>}</p>
                    {a.teacher_id && <p className="text-xs text-slate-400">مرتبط بـ: {teacherById.get(a.teacher_id)?.name || '—'}</p>}
                  </td>
                  <td dir="ltr" style={{ textAlign: 'right' }} className="text-slate-300">{a.username}</td>
                  <td><span className={`badge ${a.role === 'principal' ? 'badge-success' : a.role === 'deputy' ? 'badge-info' : 'badge-warning'}`}>{ROLE_LABELS[a.role]}</span></td>
                  <td style={{ whiteSpace: 'normal' }}>
                    <div className="flex flex-wrap gap-1 max-w-sm">
                      {a.role === 'principal' ? <span className="text-xs text-emerald-300">كامل الصلاحيات</span> : a.role === 'teacher' ? <span className="text-xs text-slate-300">جدوله وإشعاراته فقط</span> : Object.entries(a.permissions).filter(([, v]) => v).map(([k]) => <span key={k} className="px-2 py-0.5 rounded-md bg-slate-700 text-[11px]">{PERM_LABELS[k]?.label || k}</span>)}
                      {a.role !== 'principal' && !Object.values(a.permissions).some(Boolean) && <span className="text-xs text-slate-500">عرض جدوله فقط</span>}
                    </div>
                  </td>
                  <td>{a.active ? <span className="badge badge-success">مفعّل</span> : <span className="badge badge-danger">موقوف</span>}</td>
                  <td>
                    <div className="flex gap-1">
                      <button type="button" onClick={() => setModal({ open: true, account: a })} className="p-2 hover:bg-slate-700 rounded-lg" title="تعديل"><Pencil className="w-4 h-4 text-amber-400" /></button>
                      {a.id !== me.id && <button type="button" onClick={() => del(a)} className="p-2 hover:bg-slate-700 rounded-lg" title="حذف"><Trash2 className="w-4 h-4 text-red-400" /></button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <AccountModal open={modal.open} account={modal.account} onClose={() => setModal({ open: false, account: null })} onSaved={() => { load(); reload(); }} />
    </div>
  );
}
