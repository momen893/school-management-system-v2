import { useEffect, useState, type FormEvent } from 'react';
import Modal from './Modal';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../lib/api';
import { GRADES, sectionLabel } from '../lib/constants';
import type { Teacher } from '../lib/types';

export default function TeacherModal({ open, teacher, onClose }: { open: boolean; teacher: Teacher | null; onClose: () => void }) {
  const { data, reload } = useData();
  const toast = useToast();
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [phone, setPhone] = useState('');
  const [classes, setClasses] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(teacher?.name || '');
    setSubject(teacher?.subject || '');
    setPhone(teacher?.phone || '');
    setClasses(teacher?.classes || []);
    setErrors({});
  }, [open, teacher]);

  const toggle = (id: string) => setClasses((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (name.trim().length < 3) errs.name = 'اسم المدرس مطلوب (3 أحرف على الأقل)';
    if (!subject) errs.subject = 'يرجى اختيار المادة';
    if (phone && !/^[+\d\s-]{6,20}$/.test(phone.trim())) errs.phone = 'رقم الهاتف غير صحيح';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const body = { id: teacher?.id, name: name.trim(), subject, phone: phone.trim() || null, classes };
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
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="t-subject">المادة *</label>
            <select id="t-subject" className={`form-input form-select ${errors.subject ? 'invalid' : ''}`} value={subject} onChange={(e) => setSubject(e.target.value)}>
              <option value="">اختر المادة</option>
              {data.subjects.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
            {errors.subject && <p className="text-xs text-red-400 mt-1">{errors.subject}</p>}
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="t-phone">رقم الهاتف (اختياري)</label>
            <input id="t-phone" dir="ltr" className={`form-input text-right ${errors.phone ? 'invalid' : ''}`} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="05xxxxxxxx" />
            {errors.phone && <p className="text-xs text-red-400 mt-1">{errors.phone}</p>}
          </div>
        </div>
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="block text-sm font-medium text-slate-300">الصفوف والشعب التي يدرّسها</label>
            <span className="text-xs text-slate-400">{classes.length} محددة</span>
          </div>
          <div className="space-y-3 max-h-64 overflow-y-auto pl-1">
            {GRADES.filter((g) => data.classes.some((c) => c.grade === g)).map((g) => (
              <div key={g}>
                <p className="text-xs text-slate-400 mb-1.5">الصف {g}</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {data.classes.filter((c) => c.grade === g).map((c) => (
                    <label key={c.id} className="flex items-center gap-2 p-2 bg-slate-700/50 rounded-lg cursor-pointer hover:bg-slate-700 transition">
                      <input type="checkbox" className="checkbox-custom" checked={classes.includes(c.id)} onChange={() => toggle(c.id)} />
                      <span className="text-sm">شعبة {sectionLabel(c.section)}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="flex gap-4 pt-2">
          <button type="submit" disabled={busy} className="btn-primary flex-1 py-3 rounded-xl text-white font-semibold disabled:opacity-60">{busy ? 'جارٍ الحفظ...' : 'حفظ'}</button>
          <button type="button" onClick={onClose} className="flex-1 py-3 rounded-xl bg-slate-600 hover:bg-slate-500 text-white font-semibold transition">إلغاء</button>
        </div>
      </form>
    </Modal>
  );
}
