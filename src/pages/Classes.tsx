import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Pencil, Plus, Trash2 } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { GRADES, SECTIONS, SLOTS_PER_WEEK, gradeNumber, sectionLabel } from '../lib/constants';
import type { ClassRow } from '../lib/types';
import Modal from '../components/Modal';

function ClassModal({ open, cls, onClose }: { open: boolean; cls: ClassRow | null; onClose: () => void }) {
  const { reload } = useData();
  const toast = useToast();
  const [grade, setGrade] = useState(GRADES[0]);
  const [section, setSection] = useState('A');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setGrade(cls?.grade || GRADES[0]);
    setSection(cls?.section || 'A');
    setName(cls?.name || '');
    setError(null);
  }, [open, cls]);

  const auto = `الصف ${grade} ${sectionLabel(section)}`;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/api/classes', { method: cls ? 'PUT' : 'POST', body: { id: cls?.id, grade, section, name: name.trim() || auto } });
      toast(cls ? 'تم تحديث الصف' : 'تم إضافة الصف', 'success');
      await reload();
      onClose();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={cls ? 'تعديل الصف / الشعبة' : 'إضافة صف / شعبة'} maxWidth={460}>
      <form onSubmit={submit} className="p-5 sm:p-6 space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="c-grade">الصف *</label>
            <select id="c-grade" className="form-input form-select" value={grade} onChange={(e) => setGrade(e.target.value)}>
              {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="c-sec">الشعبة *</label>
            <select id="c-sec" className="form-input form-select" value={section} onChange={(e) => setSection(e.target.value)}>
              {SECTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="c-name">الاسم المعروض</label>
          <input id="c-name" className="form-input" value={name} onChange={(e) => setName(e.target.value)} placeholder={auto} />
          <p className="text-xs text-slate-500 mt-1">اتركه فارغاً لاستخدام: {auto}</p>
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

export default function Classes() {
  const { data, reload, conflicts, can } = useData();
  const editable = can('manage_classes');
  const toast = useToast();
  const [gradeF, setGradeF] = useState('');
  const [modal, setModal] = useState<{ open: boolean; cls: ClassRow | null }>({ open: false, cls: null });
  const conflictClasses = new Set(conflicts.flatMap((c) => [c.first_class_id, c.second_class_id]));

  const list = data.classes.filter((c) => !gradeF || c.grade === gradeF);

  const del = async (c: ClassRow) => {
    const n = data.entries.filter((e) => e.class_id === c.id).length;
    if (!confirm(`هل أنت متأكد من حذف "${c.name}"؟ سيتم حذف جدوله (${n} حصة) وإزالته من المدرسين.`)) return;
    try {
      await api('/api/classes', { method: 'DELETE', body: { id: c.id } });
      toast('تم حذف الصف', 'success');
      reload();
    } catch (e: any) {
      toast(e.message, 'error');
    }
  };

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold mb-2">إدارة الصفوف</h1>
          <p className="text-slate-400">الصفوف من الأول إلى السادس الابتدائي • {data.classes.length} شعبة</p>
        </div>
        <div className="flex gap-2">
          <select className="form-input form-select w-40" value={gradeF} onChange={(e) => setGradeF(e.target.value)} aria-label="تصفية حسب الصف">
            <option value="">كل الصفوف</option>
            {GRADES.map((g) => <option key={g} value={g}>الصف {g}</option>)}
          </select>
          {editable && <button onClick={() => setModal({ open: true, cls: null })} className="btn-primary px-5 py-3 rounded-xl text-white font-semibold flex items-center gap-2 whitespace-nowrap" type="button">
            <Plus className="w-5 h-5" /> إضافة شعبة
          </button>}
        </div>
      </div>

      {list.length === 0 && <div className="card card-static rounded-2xl p-10 text-center text-slate-400">لا توجد صفوف. أضف شعبة للبدء.</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {list.map((c) => {
          const teachers = data.teachers.filter((t) => t.classes.includes(c.id));
          const n = data.entries.filter((e) => e.class_id === c.id).length;
          const pct = Math.round((n / SLOTS_PER_WEEK) * 100);
          return (
            <div key={c.id} className="card rounded-2xl p-6">
              <div className="flex items-start justify-between mb-4">
                <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-purple-500/20 to-purple-600/20 flex items-center justify-center">
                  <span className="text-2xl font-bold text-purple-400">{gradeNumber(c.grade)}</span>
                </div>
                <div className="flex items-center gap-1">
                  {conflictClasses.has(c.id) && <span className="badge badge-danger">تعارض</span>}
                  <span className={`badge ${c.section === 'A' ? 'badge-success' : 'badge-info'}`}>الشعبة {sectionLabel(c.section)}</span>
                </div>
              </div>
              <h3 className="text-xl font-bold mb-2">{c.name}</h3>
              <div className="space-y-2 mt-4">
                <div className="flex justify-between text-sm"><span className="text-slate-400">عدد المدرسين</span><span className="font-medium">{teachers.length}</span></div>
                <div className="flex justify-between text-sm"><span className="text-slate-400">الحصص الأسبوعية</span><span className="font-medium">{n} / {SLOTS_PER_WEEK}</span></div>
                <div className="h-1.5 rounded-full bg-slate-700 overflow-hidden"><div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} /></div>
              </div>
              <div className="flex gap-2 mt-4">
                <Link to={`/schedule?class=${encodeURIComponent(c.id)}`} className="flex-1 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 transition text-sm font-medium flex items-center justify-center gap-2">
                  <CalendarDays className="w-4 h-4" /> عرض الجدول
                </Link>
                {editable && <><button type="button" onClick={() => setModal({ open: true, cls: c })} className="p-2 rounded-lg bg-slate-700 hover:bg-slate-600" title="تعديل"><Pencil className="w-4 h-4 text-amber-400" /></button>
                <button type="button" onClick={() => del(c)} className="p-2 rounded-lg bg-slate-700 hover:bg-red-600/70" title="حذف"><Trash2 className="w-4 h-4 text-red-400" /></button></>}
              </div>
            </div>
          );
        })}
      </div>
      <ClassModal open={modal.open} cls={modal.cls} onClose={() => setModal({ open: false, cls: null })} />
    </div>
  );
}
