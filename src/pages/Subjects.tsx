import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { BookOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../lib/api';
import { GRADES, SUBJECT_COLOR_CHOICES } from '../lib/constants';
import type { Subject } from '../lib/types';
import Modal from '../components/Modal';

function SubjectModal({ open, subject, onClose }: { open: boolean; subject: Subject | null; onClose: () => void }) {
  const { reload, data } = useData();
  const toast = useToast();
  const [label, setLabel] = useState('');
  const [color, setColor] = useState(SUBJECT_COLOR_CHOICES[0]);
  const [grades, setGrades] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLabel(subject?.label || '');
    setColor(subject?.color || SUBJECT_COLOR_CHOICES[data.subjects.length % SUBJECT_COLOR_CHOICES.length]);
    setGrades(subject?.grades || []);
    setError(null);
  }, [open, subject, data.subjects.length]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (label.trim().length < 2) return setError('اسم المادة مطلوب (حرفان على الأقل)');
    setBusy(true);
    try {
      await api('/api/subjects', { method: subject ? 'PUT' : 'POST', body: { key: subject?.key, label: label.trim(), color, grades } });
      toast(subject ? 'تم تحديث المادة' : 'تمت إضافة المادة', 'success');
      await reload();
      onClose();
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={subject ? 'تعديل المادة' : 'إضافة مادة جديدة'} maxWidth={520}>
      <form onSubmit={submit} className="p-5 sm:p-6 space-y-4" noValidate>
        <div>
          <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="sb-label">اسم المادة *</label>
          <input id="sb-label" className={`form-input ${error ? 'invalid' : ''}`} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="مثال: المهارات الحياتية" autoFocus />
        </div>
        <div>
          <p className="block text-sm font-medium text-slate-300 mb-2">اللون</p>
          <div className="flex gap-2 flex-wrap">
            {SUBJECT_COLOR_CHOICES.map((c) => (
              <button key={c} type="button" onClick={() => setColor(c)} className={`w-8 h-8 rounded-full border-2 ${color === c ? 'border-white scale-110' : 'border-transparent'}`} style={{ background: c }} aria-label={`لون ${c}`} />
            ))}
          </div>
        </div>
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="text-sm font-medium text-slate-300">الصفوف التي تُدرَّس فيها</p>
            <button type="button" className="text-xs text-emerald-400" onClick={() => setGrades([])}>جميع الصفوف</button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {GRADES.map((g) => (
              <label key={g} className="flex items-center gap-2 p-2 bg-slate-700/50 rounded-lg cursor-pointer hover:bg-slate-700">
                <input type="checkbox" className="checkbox-custom" checked={grades.includes(g)} onChange={() => setGrades((x) => (x.includes(g) ? x.filter((y) => y !== g) : [...x, g]))} />
                <span className="text-sm">{g}</span>
              </label>
            ))}
          </div>
          <p className="text-xs text-slate-500 mt-1">{grades.length ? `تظهر هذه المادة فقط في جداول الصفوف المحددة (${grades.length}).` : 'بدون تحديد = المادة متاحة لجميع الصفوف.'}</p>
        </div>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <div className="flex gap-3 pt-2">
          <button type="submit" disabled={busy} className="btn-primary flex-1 py-3 rounded-xl text-white font-semibold disabled:opacity-60">{busy ? 'جارٍ الحفظ...' : 'حفظ'}</button>
          <button type="button" onClick={onClose} className="flex-1 py-3 rounded-xl bg-slate-600 hover:bg-slate-500 text-white font-semibold transition">إلغاء</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Subjects() {
  const { data, can, reload } = useData();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [gradeF, setGradeF] = useState('');
  const [usageF, setUsageF] = useState('');
  const [modal, setModal] = useState<{ open: boolean; subject: Subject | null }>({ open: false, subject: null });
  const editable = can('manage_subjects');

  const stats = useMemo(() => {
    const m = new Map<string, { entries: number; teachers: number }>();
    for (const s of data.subjects) m.set(s.key, { entries: 0, teachers: 0 });
    for (const e of data.entries) if (e.subject && m.has(e.subject)) m.get(e.subject)!.entries++;
    for (const t of data.teachers) {
      const keys = t.assignments?.length ? t.assignments.map((item) => item.subject) : [t.subject];
      for (const key of new Set(keys)) if (m.has(key)) m.get(key)!.teachers++;
    }
    return m;
  }, [data]);

  const list = data.subjects.filter((s) => {
    const q = search.trim();
    const st = stats.get(s.key)!;
    return (
      (!q || s.label.includes(q) || s.key.includes(q)) &&
      (!gradeF || !s.grades.length || s.grades.includes(gradeF)) &&
      (!usageF || (usageF === 'used' ? st.entries > 0 : st.entries === 0))
    );
  });

  const del = async (s: Subject) => {
    const st = stats.get(s.key)!;
    if (st.entries > 0 || st.teachers > 0) return toast(`لا يمكن حذف «${s.label}»: مرتبطة بـ ${st.entries} حصة و${st.teachers} مدرس`, 'error');
    if (!confirm(`حذف مادة "${s.label}"؟`)) return;
    try {
      await api('/api/subjects', { method: 'DELETE', body: { key: s.key } });
      toast('تم حذف المادة', 'success');
      reload();
    } catch (e: any) {
      toast(e.message, 'error');
    }
  };

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold mb-2">إدارة المواد</h1>
          <p className="text-slate-400">مواد مدرستك الخاصة، مع تحديد الصفوف التي تُدرَّس فيها كل مادة • {data.subjects.length} مادة</p>
        </div>
        {editable && (
          <button onClick={() => setModal({ open: true, subject: null })} className="btn-primary px-6 py-3 rounded-xl text-white font-semibold flex items-center gap-2 justify-center" type="button">
            <Plus className="w-5 h-5" /> إضافة مادة
          </button>
        )}
      </div>

      <div className="card card-static rounded-2xl p-4 mb-6 flex flex-wrap gap-3">
        <input className="form-input flex-1 min-w-[200px]" placeholder="بحث عن مادة..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="form-input form-select w-full sm:w-48" value={gradeF} onChange={(e) => setGradeF(e.target.value)} aria-label="تصفية حسب الصف">
          <option value="">كل الصفوف</option>
          {GRADES.map((g) => <option key={g} value={g}>مواد الصف {g}</option>)}
        </select>
        <select className="form-input form-select w-full sm:w-48" value={usageF} onChange={(e) => setUsageF(e.target.value)} aria-label="تصفية حسب الاستخدام">
          <option value="">الكل</option>
          <option value="used">مستخدمة في الجداول</option>
          <option value="unused">غير مستخدمة</option>
        </select>
      </div>

      <div className="table-container">
        <table>
          <thead>
            <tr><th>المادة</th><th>الصفوف</th><th>المدرسون</th><th>الحصص الأسبوعية</th>{editable && <th>الإجراءات</th>}</tr>
          </thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={5} className="text-center py-8 text-slate-400">لا توجد مواد مطابقة</td></tr>}
            {list.map((s) => {
              const st = stats.get(s.key)!;
              return (
                <tr key={s.key}>
                  <td>
                    <div className="flex items-center gap-3">
                      <span className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ background: `${s.color}33`, color: s.color }}><BookOpen className="w-4 h-4" /></span>
                      <span className="font-medium">{s.label}</span>
                    </div>
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {s.grades.length === 0 ? <span className="badge badge-success">جميع الصفوف</span> : s.grades.map((g) => <span key={g} className="px-2 py-0.5 rounded-md bg-slate-700 text-xs">{g}</span>)}
                    </div>
                  </td>
                  <td><span className="badge badge-info">{st.teachers}</span></td>
                  <td><span className={`badge ${st.entries ? 'badge-warning' : 'badge-success'}`}>{st.entries}</span></td>
                  {editable && (
                    <td>
                      <div className="flex gap-1">
                        <button type="button" onClick={() => setModal({ open: true, subject: s })} className="p-2 hover:bg-slate-700 rounded-lg" title="تعديل"><Pencil className="w-4 h-4 text-amber-400" /></button>
                        <button type="button" onClick={() => del(s)} className={`p-2 rounded-lg ${st.entries || st.teachers ? 'opacity-40 cursor-not-allowed' : 'hover:bg-slate-700'}`} title={st.entries || st.teachers ? 'مرتبطة بمدرسين أو حصص — لا يمكن الحذف' : 'حذف'}><Trash2 className="w-4 h-4 text-red-400" /></button>
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <SubjectModal open={modal.open} subject={modal.subject} onClose={() => setModal({ open: false, subject: null })} />
    </div>
  );
}
