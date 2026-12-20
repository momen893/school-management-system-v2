import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import Modal from './Modal';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../lib/api';
import { GRADES, sectionLabel } from '../lib/constants';
import type { Teacher, TeacherAssignment } from '../lib/types';

const emptyAssignment = (): TeacherAssignment => ({ subject: '', classes: [] });

export default function TeacherModal({ open, teacher, onClose }: { open: boolean; teacher: Teacher | null; onClose: () => void }) {
  const { data, reload } = useData();
  const toast = useToast();
  const [name, setName] = useState('');
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([emptyAssignment()]);
  const [phone, setPhone] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(teacher?.name || '');
    setPhone(teacher?.phone || '');
    setAssignments((teacher?.assignments?.length ? teacher.assignments : teacher ? [{ subject: teacher.subject, classes: teacher.classes || [] }] : [emptyAssignment()])
      .map((item) => ({ subject: item.subject, classes: [...(item.classes || [])] })));
    setErrors({});
  }, [open, teacher]);

  const updateAssignment = (index: number, patch: Partial<TeacherAssignment>) =>
    setAssignments((items) => items.map((item, i) => i === index ? { ...item, ...patch } : item));
  const gradesForSubject = (key: string) => data.subjects.find((item) => item.key === key)?.grades || [];
  const duplicateName = !teacher && !!name.trim() && data.teachers.some((item) => item.name.trim().toLocaleLowerCase() === name.trim().toLocaleLowerCase());
  const toggleClass = (index: number, id: string) => setAssignments((items) => items.map((item, i) => i !== index ? item : {
    ...item, classes: item.classes.includes(id) ? item.classes.filter((x) => x !== id) : [...item.classes, id],
  }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (name.trim().length < 3) errs.name = 'اسم المدرس مطلوب (3 أحرف على الأقل)';
    if (!assignments.length || assignments.some((item) => !item.subject)) errs.assignments = 'اختر مادة لكل توزيع';
    if (new Set(assignments.map((item) => item.subject).filter(Boolean)).size !== assignments.filter((item) => item.subject).length) errs.assignments = 'لا تكرر المادة نفسها؛ اجمع صفوفها ضمن توزيع واحد';
    if (phone && !/^[+\d\s-]{6,20}$/.test(phone.trim())) errs.phone = 'رقم الهاتف غير صحيح';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const cleanAssignments = assignments.map((item) => ({ subject: item.subject, classes: [...new Set(item.classes)] }));
      const body = {
        id: teacher?.id,
        name: name.trim(),
        subject: cleanAssignments[0].subject,
        phone: phone.trim() || null,
        classes: cleanAssignments[0].classes,
        assignments: cleanAssignments,
      };
      await api('/api/teachers', { method: teacher ? 'PUT' : 'POST', body });
      toast(teacher ? 'تم تحديث بيانات المدرس بنجاح' : 'تم إضافة المدرس بنجاح', 'success');
      await reload();
      onClose();
    } catch (err) {
      const e2 = err as ApiError;
      if (e2.payload?.field) setErrors({ [e2.payload.field]: e2.message });
      toast(e2.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={teacher ? 'تعديل بيانات المدرس' : 'إضافة مدرس جديد'}>
      <form onSubmit={submit} className="p-5 sm:p-6 space-y-5" noValidate>
        <div>
          <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="t-name">اسم المدرس *</label>
          <input id="t-name" className={`form-input ${errors.name ? 'invalid' : ''}`} value={name} onChange={(e) => setName(e.target.value)} placeholder="أدخل اسم المدرس الكامل" autoFocus />
          {errors.name && <p className="text-xs text-red-400 mt-1">{errors.name}</p>}
          {duplicateName && <p className="text-xs text-amber-300 mt-2">تنبيه: يوجد مدرس مسجل بهذا الاسم. إذا هو نفس الشخص، افتح سجله الحالي وأضف المادة الجديدة إليه بدل إنشاء سجل مكرر.</p>}
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="t-phone">رقم الهاتف (اختياري)</label>
          <input id="t-phone" dir="ltr" className={`form-input text-right ${errors.phone ? 'invalid' : ''}`} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="05xxxxxxxx" />
          {errors.phone && <p className="text-xs text-red-400 mt-1">{errors.phone}</p>}
        </div>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h3 className="font-semibold text-slate-200">المواد والصفوف والشُعب</h3><p className="text-xs text-slate-400 mt-1">أضف كل مادة وحدد الصفوف والشُعب التابعة إلها.</p></div>
            <button type="button" onClick={() => setAssignments((items) => [...items, emptyAssignment()])} className="px-3 py-2 rounded-lg bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/30 text-sm flex items-center gap-1"><Plus className="w-4 h-4" /> إضافة مادة</button>
          </div>
          {errors.assignments && <p className="text-xs text-red-400">{errors.assignments}</p>}
          {assignments.map((assignment, index) => (
            <div key={index} className="rounded-xl border border-slate-600 bg-slate-800/60 p-3 space-y-3">
              <div className="flex items-center gap-2">
                <label className="text-sm text-slate-300 flex-1" htmlFor={`t-subject-${index}`}>المادة {index + 1} *</label>
                {assignments.length > 1 && <button type="button" onClick={() => setAssignments((items) => items.filter((_, i) => i !== index))} className="p-2 rounded-lg hover:bg-red-500/10 text-red-300" aria-label="حذف توزيع المادة"><Trash2 className="w-4 h-4" /></button>}
              </div>
              <select id={`t-subject-${index}`} className="form-input form-select" value={assignment.subject} onChange={(e) => { const nextSubject = e.target.value; const allowedGrades = gradesForSubject(nextSubject); const allowedClassIds = new Set(data.classes.filter((item) => !allowedGrades.length || allowedGrades.includes(item.grade)).map((item) => item.id)); updateAssignment(index, { subject: nextSubject, classes: assignment.classes.filter((id) => allowedClassIds.has(id)) }); }}>
                <option value="">اختر المادة</option>
                {data.subjects.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
              <div>
                <div className="flex items-center justify-between mb-2"><span className="text-sm text-slate-300">الصفوف والشُعب لهذه المادة</span><span className="text-xs text-slate-400">{assignment.classes.length} محددة</span></div>
                <div className="space-y-3 max-h-52 overflow-y-auto pl-1">
                  {GRADES.filter((g) => data.classes.some((c) => c.grade === g) && (!gradesForSubject(assignment.subject).length || gradesForSubject(assignment.subject).includes(g))).map((g) => (
                    <div key={g}>
                      <p className="text-xs text-slate-400 mb-1.5">الصف {g}</p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {data.classes.filter((c) => c.grade === g).map((c) => (
                          <label key={c.id} className="flex items-center gap-2 p-2 bg-slate-700/50 rounded-lg cursor-pointer hover:bg-slate-700 transition">
                            <input type="checkbox" className="checkbox-custom" checked={assignment.classes.includes(c.id)} onChange={() => toggleClass(index, c.id)} />
                            <span className="text-sm">شعبة {sectionLabel(c.section)}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
          <p className="text-xs text-slate-500">إذا تركت صفوف المادة بدون تحديد، تبقى المادة متاحة لكل الصفوف.</p>
        </div>
        <div className="flex gap-4 pt-2">
          <button type="submit" disabled={busy} className="btn-primary flex-1 py-3 rounded-xl text-white font-semibold disabled:opacity-60">{busy ? 'جارٍ الحفظ...' : 'حفظ'}</button>
          <button type="button" onClick={onClose} className="flex-1 py-3 rounded-xl bg-slate-600 hover:bg-slate-500 text-white font-semibold transition">إلغاء</button>
        </div>
      </form>
    </Modal>
  );
}
