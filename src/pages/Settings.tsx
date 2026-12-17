import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, DatabaseBackup, HardDriveDownload, HardDriveUpload, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { SUBJECT_COLOR_CHOICES, academicYear } from '../lib/constants';
import { downloadBackup, readLegacyLocalData, restoreBackup, LEGACY_KEY } from '../lib/backup';
import RestoreModal from '../components/RestoreModal';

function AdminCodeCard() {
  const { me, reload } = useData();
  const toast = useToast();
  const [f, setF] = useState({ current: '', new_code: '', confirm: '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (f.new_code.length < 8) return setErr('الرمز الجديد يجب أن يكون 8 خانات على الأقل');
    if (f.new_code !== f.confirm) return setErr('تأكيد الرمز غير مطابق');
    setBusy(true);
    try {
      await api('/api/auth', { method: 'POST', body: { action: 'change_code', current: f.current, new_code: f.new_code } });
      toast('تم تغيير رمز المدير بنجاح', 'success');
      setF({ current: '', new_code: '', confirm: '' });
      reload();
    } catch (e2: any) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="card card-static rounded-2xl p-6 space-y-4">
      <h3 className="font-bold text-lg flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-amber-400" /> رمز التحقق الخاص بالمدير</h3>
      <p className="text-sm text-slate-400">يُطلب هذا الرمز قبل أي إضافة أو تعديل أو حذف. يُخزَّن مشفّراً (scrypt) ولا يمكن لأحد قراءته.</p>
      {me?.admin_code_default && <p className="text-sm p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200">أنت تستخدم الرمز الابتدائي 12341234 — غيّره إلى رمز أقوى (8 خانات على الأقل، يفضّل حروف وأرقام ورموز).</p>}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input type="password" dir="ltr" className="form-input" placeholder="الرمز الحالي" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} aria-label="الرمز الحالي" autoComplete="off" />
        <input type="password" dir="ltr" className="form-input" placeholder="الرمز الجديد" value={f.new_code} onChange={(e) => setF({ ...f, new_code: e.target.value })} aria-label="الرمز الجديد" autoComplete="new-password" />
        <input type="password" dir="ltr" className="form-input" placeholder="تأكيد الرمز الجديد" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} aria-label="تأكيد الرمز الجديد" autoComplete="new-password" />
      </div>
      {err && <p className="text-sm text-red-400">{err}</p>}
      <button type="submit" disabled={busy} className="btn-primary px-6 py-3 rounded-xl text-white font-semibold disabled:opacity-60">{busy ? 'جارٍ الحفظ...' : 'تغيير الرمز'}</button>
    </form>
  );
}

export default function Settings() {
  const { data, reload, can } = useData();
  const toast = useToast();
  const [form, setForm] = useState({ school_name: '', academic_year: '', principal_name: '', deputy_name: '' });
  const [savingS, setSavingS] = useState(false);
  const [newSub, setNewSub] = useState({ label: '', color: SUBJECT_COLOR_CHOICES[0] });
  const [editKey, setEditKey] = useState<string | null>(null);
  const [editVal, setEditVal] = useState({ label: '', color: '' });
  const [restore, setRestore] = useState(false);
  const [legacy, setLegacy] = useState<any>(null);
  const [importing, setImporting] = useState(false);
  const [subErr, setSubErr] = useState<string | null>(null);

  useEffect(() => {
    setForm({
      school_name: data.settings.school_name || '',
      academic_year: data.settings.academic_year || '',
      principal_name: data.settings.principal_name || '',
      deputy_name: data.settings.deputy_name || '',
    });
  }, [data.settings]);
  useEffect(() => setLegacy(readLegacyLocalData()), []);

  const saveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.school_name.trim()) return toast('اسم المدرسة مطلوب', 'error');
    setSavingS(true);
    try {
      await api('/api/settings', { method: 'PUT', body: form });
      toast('تم حفظ الإعدادات', 'success');
      reload();
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setSavingS(false);
    }
  };

  const addSubject = async (e: FormEvent) => {
    e.preventDefault();
    setSubErr(null);
    if (!newSub.label.trim()) return setSubErr('اسم المادة مطلوب');
    try {
      await api('/api/subjects', { method: 'POST', body: newSub });
      setNewSub({ label: '', color: SUBJECT_COLOR_CHOICES[(data.subjects.length + 1) % SUBJECT_COLOR_CHOICES.length] });
      toast('تمت إضافة المادة', 'success');
      reload();
    } catch (err: any) {
      setSubErr(err.message);
    }
  };

  const saveSubject = async (key: string) => {
    if (!editVal.label.trim()) return toast('اسم المادة مطلوب', 'error');
    try {
      await api('/api/subjects', { method: 'PUT', body: { key, ...editVal } });
      setEditKey(null);
      toast('تم تحديث المادة', 'success');
      reload();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const delSubject = async (key: string, label: string) => {
    if (!confirm(`حذف مادة "${label}"؟`)) return;
    try {
      await api('/api/subjects', { method: 'DELETE', body: { key } });
      toast('تم حذف المادة', 'success');
      reload();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const importLegacy = async () => {
    if (!legacy) return;
    setImporting(true);
    try {
      const r = await restoreBackup(legacy, 'merge');
      toast(`تم نقل بيانات النسخة السابقة: ${r.teachers} مدرس، ${r.entries} حصة${r.skipped.length ? `، رُفضت ${r.skipped.length} حصة متعارضة` : ''}`, 'success');
      localStorage.setItem(`${LEGACY_KEY}_migrated`, new Date().toISOString());
      reload();
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setImporting(false);
    }
  };

  const usage = (key: string) => data.teachers.filter((t) => t.subject === key).length;

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold mb-2">الإعدادات والمواد</h1>
        <p className="text-slate-400">بيانات المدرسة التي تظهر في ملفات PDF، والمواد الدراسية، والنسخ الاحتياطي</p>
      </div>

      {legacy && (
        <div className="p-5 mb-6 rounded-2xl border border-amber-500/40 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center gap-4">
          <DatabaseBackup className="w-8 h-8 text-amber-400 shrink-0" />
          <div className="flex-1">
            <p className="font-bold text-amber-200">تم العثور على بيانات محفوظة محلياً من الإصدار السابق</p>
            <p className="text-sm text-slate-300">{legacy.teachers?.length || 0} مدرس في متصفحك. يمكنك دمجها في قاعدة البيانات دون حذف أي بيانات حالية.</p>
          </div>
          <button type="button" disabled={importing} onClick={importLegacy} className="btn-primary px-5 py-2.5 rounded-xl text-white font-semibold disabled:opacity-60">{importing ? 'جارٍ النقل...' : 'دمج في قاعدة البيانات'}</button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {can('manage_settings') && <form onSubmit={saveSettings} className="card card-static rounded-2xl p-6 space-y-4">
          <h3 className="font-bold text-lg">بيانات المدرسة</h3>
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="sn">اسم المدرسة *</label>
            <input id="sn" className="form-input" value={form.school_name} onChange={(e) => setForm({ ...form, school_name: e.target.value })} />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="ay">العام الدراسي</label>
            <input id="ay" className="form-input" value={form.academic_year} placeholder={academicYear()} onChange={(e) => setForm({ ...form, academic_year: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="pn">اسم مدير المدرسة</label>
              <input id="pn" className="form-input" value={form.principal_name} onChange={(e) => setForm({ ...form, principal_name: e.target.value })} />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="dn">وكيل الشؤون التعليمية</label>
              <input id="dn" className="form-input" value={form.deputy_name} onChange={(e) => setForm({ ...form, deputy_name: e.target.value })} />
            </div>
          </div>
          <button type="submit" disabled={savingS} className="btn-primary px-6 py-3 rounded-xl text-white font-semibold disabled:opacity-60">{savingS ? 'جارٍ الحفظ...' : 'حفظ الإعدادات'}</button>
        </form>}

        {can('backup') && <div className="card card-static rounded-2xl p-6 space-y-4">
          <h3 className="font-bold text-lg">النسخ الاحتياطي والاستعادة</h3>
          <p className="text-sm text-slate-400">جميع البيانات محفوظة في قاعدة بيانات حقيقية. نزّل نسخة احتياطية (JSON) بشكل دوري، واستعدها عند الحاجة بالدمج أو الاستبدال.</p>
          <div className="grid grid-cols-3 gap-3 text-center">
            {[['مدرس', data.teachers.length], ['شعبة', data.classes.length], ['حصة', data.entries.length]].map(([k, v]) => (
              <div key={k as string} className="p-3 rounded-xl bg-slate-700/40"><p className="text-xl font-bold">{v}</p><p className="text-xs text-slate-400">{k}</p></div>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={async () => {
                try {
                  await downloadBackup();
                  toast('تم إنشاء النسخ الاحتياطي بنجاح', 'success');
                  reload();
                } catch (e: any) {
                  toast(e.message, 'error');
                }
              }}
              className="flex-1 py-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold flex items-center justify-center gap-2 transition"
            >
              <HardDriveDownload className="w-5 h-5" /> تنزيل نسخة احتياطية
            </button>
            <button type="button" onClick={() => setRestore(true)} className="flex-1 py-3 rounded-xl bg-pink-600 hover:bg-pink-500 text-white font-semibold flex items-center justify-center gap-2 transition">
              <HardDriveUpload className="w-5 h-5" /> استعادة من ملف
            </button>
          </div>
        </div>}

        {data.me?.role === 'principal' && <div className="xl:col-span-2"><AdminCodeCard /></div>}
        <Link to="/subjects" className="card card-static rounded-2xl p-6 xl:col-span-2 flex items-center gap-4 hover:border-emerald-500">
          <BookOpen className="w-8 h-8 text-lime-400" />
          <div className="flex-1">
            <p className="font-bold text-lg">المواد الدراسية ({data.subjects.length})</p>
            <p className="text-sm text-slate-400">انتقلت إدارة المواد إلى صفحة مستقلة: إضافة مواد خاصة بالمدرسة، وتحديد المواد حسب الصف، والبحث والتصفية.</p>
          </div>
          <span className="text-emerald-300 text-sm">فتح ←</span>
        </Link>
      </div>
      <RestoreModal open={restore} onClose={() => setRestore(false)} />
    </div>
  );
}
