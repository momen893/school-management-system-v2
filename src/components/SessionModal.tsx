import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Database, Loader2, Trash2 } from 'lucide-react';
import Modal from './Modal';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../lib/api';
import { DAYS, PERIODS, sectionLabel } from '../lib/constants';
import { checkProposed, classFullLabel, describe } from '../lib/conflicts';
import type { Conflict } from '../lib/types';

export interface SessionInit {
  id?: number;
  class_id: string;
  day: string;
  period: number;
  teacher_id?: string;
  subject?: string | null;
  presetTeacher?: string;
}

export default function SessionModal({ init, onClose }: { init: SessionInit | null; onClose: () => void }) {
  const { data, classById, teacherById, subjectLabel, reload } = useData();
  const toast = useToast();
  const [classId, setClassId] = useState('');
  const [day, setDay] = useState(DAYS[0]);
  const [period, setPeriod] = useState(1);
  const [teacherId, setTeacherId] = useState('');
  const [subject, setSubject] = useState('');
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverConflicts, setServerConflicts] = useState<Conflict[]>([]);
  const [dbCheck, setDbCheck] = useState<'idle' | 'checking' | 'ok' | 'bad'>('idle');

  useEffect(() => {
    if (!init) return;
    setClassId(init.class_id);
    setDay(init.day);
    setPeriod(init.period);
    const tid = init.teacher_id || init.presetTeacher || '';
    setTeacherId(tid);
    setSubject(init.subject || teacherById.get(tid)?.subject || '');
    setServerError(null);
    setServerConflicts([]);
    setDbCheck('idle');
  }, [init, teacherById]);

  const current = init?.id ? data.entries.find((e) => e.id === init.id) : undefined;
  const cls = classById.get(classId);

  const slotOwner = useMemo(
    () => data.entries.find((e) => e.class_id === classId && e.day === day && e.period === period && e.id !== current?.id),
    [data.entries, classId, day, period, current],
  );

  const slotBlocked = !!(slotOwner && current);

  const localConflicts = useMemo(() => {
    if (!teacherId || !classId) return [];
    const removed = new Set<number>();
    if (current) removed.add(current.id);
    if (slotOwner) removed.add(slotOwner.id);
    const targetId = current?.id ?? slotOwner?.id ?? -1;
    const pairs = checkProposed(data.entries, [{ id: targetId, class_id: classId, teacher_id: teacherId, day, period }], removed);
    return describe(pairs, data.classes, data.teachers);
  }, [teacherId, classId, day, period, current, slotOwner, data]);

  // Live verification against the real database (debounced dry-run)
  useEffect(() => {
    if (!init || !teacherId || !classId || slotBlocked) {
      setDbCheck('idle');
      return;
    }
    setDbCheck('checking');
    const h = setTimeout(async () => {
      try {
        const r = await api<{ ok: boolean; conflicts?: Conflict[]; error?: string }>('/api/schedule', {
          method: 'POST',
          body: { action: 'check', id: current?.id, class_id: classId, teacher_id: teacherId, day, period },
        });
        setDbCheck(r.ok ? 'ok' : 'bad');
        if (!r.ok && r.conflicts?.length) setServerConflicts(r.conflicts);
        else setServerConflicts([]);
      } catch {
        setDbCheck('idle');
      }
    }, 350);
    return () => clearTimeout(h);
  }, [init, teacherId, classId, day, period, current?.id, slotBlocked]);

  const busyMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of data.entries) {
      if (e.day !== day || e.period !== period) continue;
      if (current && e.id === current.id) continue;
      if (slotOwner && e.id === slotOwner.id) continue;
      const c = classById.get(e.class_id);
      m.set(e.teacher_id, c ? `${c.grade} ${sectionLabel(c.section)}` : 'صف آخر');
    }
    return m;
  }, [data.entries, day, period, current, slotOwner, classById]);

  const assignmentsFor = (teacher: (typeof data.teachers)[number]) => teacher.assignments?.length ? teacher.assignments : [{ subject: teacher.subject, classes: teacher.classes || [] }];
  const teacherOptions = useMemo(() => data.teachers.filter((teacher) => assignmentsFor(teacher).some((item) => !item.classes.length || item.classes.includes(classId))), [data.teachers, classId]);
  const selectedTeacher = teacherById.get(teacherId);
  const subjectAssignments = selectedTeacher ? assignmentsFor(selectedTeacher).filter((item) => !item.classes.length || item.classes.includes(classId)) : [];
  const allowedSubjectKeys = new Set(subjectAssignments.map((item) => item.subject));

  const shownConflicts = serverConflicts.length ? serverConflicts : localConflicts;
  const blocked = slotBlocked || shownConflicts.length > 0 || dbCheck === 'bad';

  const save = async () => {
    setServerError(null);
    if (!classId) return setServerError('يرجى اختيار الصف والشعبة');
    if (!teacherId) return setServerError('يرجى اختيار المدرس');
    if (!subject) return setServerError('يرجى اختيار المادة');
    setSaving(true);
    try {
      const body = { id: current?.id, class_id: classId, day, period, teacher_id: teacherId, subject };
      await api('/api/schedule', { method: current ? 'PUT' : 'POST', body });
      toast(current ? 'تم تحديث الحصة بنجاح' : `تم حفظ حصة ${subjectLabel(subject)}`, 'success');
      await reload();
      onClose();
    } catch (e) {
      const err = e as ApiError;
      setServerError(err.message);
      if (err.payload?.conflicts) setServerConflicts(err.payload.conflicts);
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!current) return;
    if (!confirm('هل تريد حذف هذه الحصة؟')) return;
    setSaving(true);
    try {
      await api('/api/schedule', { method: 'DELETE', body: { id: current.id } });
      toast('تم حذف الحصة', 'success');
      await reload();
      onClose();
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const periodInfo = PERIODS.find((p) => p.num === period);

  return (
    <Modal open={!!init} onClose={onClose} title={current ? 'تعديل حصة' : 'إضافة حصة'} maxWidth={520}>
      <form
        className="p-5 sm:p-6 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!blocked) save();
        }}
      >
        <div className="p-4 bg-slate-700/50 rounded-xl text-center">
          <p className="text-lg font-bold">{cls ? classFullLabel(cls) : 'اختر الصف'} — {day} — الحصة {period}</p>
          <p className="text-slate-400 text-sm" dir="ltr">{periodInfo?.time}</p>
          {slotOwner && !current && (
            <p className="text-amber-300 text-xs mt-2">ستُستبدل الحصة الحالية ({subjectLabel(slotOwner.subject)} – {teacherById.get(slotOwner.teacher_id)?.name})</p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="s-class">الصف والشعبة</label>
          <select id="s-class" className="form-input form-select" value={classId} onChange={(e) => { const nextClass = e.target.value; setClassId(nextClass); const t = teacherById.get(teacherId); const allowed = t ? assignmentsFor(t).filter((item) => !item.classes.length || item.classes.includes(nextClass)) : []; if (!allowed.some((item) => item.subject === subject)) setSubject(allowed[0]?.subject || ''); setServerConflicts([]); }}>
            <option value="">اختر الصف</option>
            {data.classes.map((c) => (
              <option key={c.id} value={c.id}>{classFullLabel(c)}</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="s-day">اليوم</label>
            <select id="s-day" className="form-input form-select" value={day} onChange={(e) => { setDay(e.target.value); setServerConflicts([]); }}>
              {DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="s-period">رقم الحصة</label>
            <select id="s-period" className="form-input form-select" value={period} onChange={(e) => { setPeriod(Number(e.target.value)); setServerConflicts([]); }}>
              {PERIODS.map((p) => <option key={p.num} value={p.num}>الحصة {p.num} ({p.time})</option>)}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="s-teacher">المدرس *</label>
          <select
            id="s-teacher"
            className="form-input form-select"
            value={teacherId}
            onChange={(e) => {
              setTeacherId(e.target.value);
              const chosen = teacherById.get(e.target.value);
              const available = chosen ? assignmentsFor(chosen).filter((item) => !item.classes.length || item.classes.includes(classId)) : [];
              setSubject(available[0]?.subject || '');
              setServerConflicts([]);
            }}
          >
            <option value="">اختر المدرس</option>
            {teacherOptions.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({assignmentsFor(t).filter((item) => !item.classes.length || item.classes.includes(classId)).map((item) => subjectLabel(item.subject)).join('، ')}){busyMap.has(t.id) ? ` ⚠ مشغول: ${busyMap.get(t.id)}` : ''}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="s-subject">المادة *</label>
          <select id="s-subject" className="form-input form-select" value={subject} onChange={(e) => setSubject(e.target.value)}>
            <option value="">اختر المادة</option>
            {data.subjects.filter((s) => allowedSubjectKeys.has(s.key) && (!cls || !s.grades?.length || s.grades.includes(cls.grade) || s.key === subject)).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </div>

        {slotBlocked && slotOwner && (
          <div className="conflict-box">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <p>
              لا يمكن النقل: {cls ? classFullLabel(cls) : 'الصف'} لديه حصة أخرى يوم {day} – الحصة {period} ({subjectLabel(slotOwner.subject)} –{' '}
              {teacherById.get(slotOwner.teacher_id)?.name}).
            </p>
          </div>
        )}

        {shownConflicts.length > 0 && (
          <div className="conflict-box flex-col items-stretch" role="alert">
            <div className="flex items-center gap-2 font-bold">
              <AlertTriangle className="w-5 h-5" /> لا يمكن الحفظ — يوجد تعارض في موعد المدرس
            </div>
            {shownConflicts.map((c, i) => (
              <p key={i} className="text-sm leading-relaxed">{c.message}</p>
            ))}
          </div>
        )}

        {serverError && shownConflicts.length === 0 && !slotBlocked && <p className="text-sm text-red-400">{serverError}</p>}

        {teacherId && !slotBlocked && (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Database className="w-4 h-4" />
            {dbCheck === 'checking' && <><Loader2 className="w-3.5 h-3.5 animate-spin" /> جارٍ التحقق من قاعدة البيانات...</>}
            {dbCheck === 'ok' && <><CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> تم التحقق من قاعدة البيانات: لا يوجد تعارض</>}
            {dbCheck === 'bad' && <><AlertTriangle className="w-3.5 h-3.5 text-red-400" /> قاعدة البيانات ترفض هذا الإسناد</>}
          </div>
        )}

        <div className="flex gap-3 pt-2">
          <button type="submit" disabled={saving || blocked} className="btn-primary flex-1 py-3 rounded-xl text-white font-semibold disabled:opacity-50 disabled:cursor-not-allowed">
            {saving ? 'جارٍ الحفظ...' : 'حفظ'}
          </button>
          {current && (
            <button type="button" onClick={remove} disabled={saving} className="btn-danger px-5 py-3 rounded-xl text-white font-semibold flex items-center gap-2">
              <Trash2 className="w-4 h-4" /> حذف
            </button>
          )}
          <button type="button" onClick={onClose} className="flex-1 py-3 rounded-xl bg-slate-600 hover:bg-slate-500 text-white font-semibold transition">إلغاء</button>
        </div>
      </form>
    </Modal>
  );
}
