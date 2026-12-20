import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eraser, Loader2, Save, X } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { api, ApiError } from '../lib/api';
import { DAYS, PERIODS } from '../lib/constants';
import { checkProposed, classFullLabel, describe } from '../lib/conflicts';
import type { Conflict } from '../lib/types';

type Draft = Record<string, { teacher_id: string; subject: string | null }>;
const k = (d: string, p: number) => `${d}|${p}`;

/** Edit a whole class/section week at once. Saving is blocked while any teacher conflict exists. */
export default function BulkEditor({ classId, onDone }: { classId: string; onDone: () => void }) {
  const { data, classById, teacherById, subjectLabel, subjectColor, reload } = useData();
  const toast = useToast();
  const cls = classById.get(classId);
  const initial = useMemo(() => {
    const d: Draft = {};
    for (const e of data.entries.filter((x) => x.class_id === classId)) d[k(e.day, e.period)] = { teacher_id: e.teacher_id, subject: e.subject };
    return d;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classId]);
  const [draft, setDraft] = useState<Draft>(initial);
  const [saving, setSaving] = useState(false);
  const [serverConflicts, setServerConflicts] = useState<Conflict[]>([]);

  const proposed = useMemo(
    () =>
      Object.entries(draft)
        .filter(([, v]) => v.teacher_id)
        .map(([key, v], i) => {
          const [day, p] = key.split('|');
          return { id: -(i + 1), class_id: classId, teacher_id: v.teacher_id, day, period: Number(p), subject: v.subject };
        }),
    [draft, classId],
  );

  const conflicts = useMemo(() => {
    const removed = new Set(data.entries.filter((e) => e.class_id === classId).map((e) => e.id));
    return describe(checkProposed(data.entries, proposed, removed), data.classes, data.teachers);
  }, [proposed, data, classId]);

  const badSlots = new Set(conflicts.map((c) => k(c.day, c.period)));
  const changed = JSON.stringify(draft) !== JSON.stringify(initial);
  const assignmentsFor = (teacher: (typeof data.teachers)[number]) => teacher.assignments?.length ? teacher.assignments : [{ subject: teacher.subject, classes: teacher.classes || [] }];
  const assigned = data.teachers.filter((t) => assignmentsFor(t).some((item) => !item.classes.length || item.classes.includes(classId)));
  const others = data.teachers.filter((t) => !assigned.some((a) => a.id === t.id));

  const setCell = (day: string, period: number, teacher_id: string) => {
    setServerConflicts([]);
    setDraft((d) => {
      const n = { ...d };
      if (!teacher_id) delete n[k(day, period)];
      else {
        const prev = d[k(day, period)];
        const teacher = teacherById.get(teacher_id);
        const allowed = teacher ? assignmentsFor(teacher).filter((item) => !item.classes.length || item.classes.includes(classId)) : [];
        const keepPrevious = prev?.teacher_id === teacher_id && allowed.some((item) => item.subject === prev.subject);
        n[k(day, period)] = { teacher_id, subject: keepPrevious ? prev.subject : allowed[0]?.subject || teacher?.subject || null };
      }
      return n;
    });
  };

  const save = async () => {
    if (conflicts.length) return;
    setSaving(true);
    try {
      await api('/api/schedule', {
        method: 'POST',
        body: { action: 'bulk', class_id: classId, entries: proposed.map(({ day, period, teacher_id, subject }) => ({ day, period, teacher_id, subject })) },
      });
      toast(`تم حفظ جدول ${cls ? classFullLabel(cls) : ''} (${proposed.length} حصة)`, 'success');
      await reload();
      onDone();
    } catch (e) {
      const err = e as ApiError;
      if (err.payload?.conflicts) setServerConflicts(err.payload.conflicts);
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const allConflicts = serverConflicts.length ? serverConflicts : conflicts;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 justify-between p-3 rounded-xl bg-amber-500/10 border border-amber-500/30">
        <p className="text-sm text-amber-200">وضع التعديل السريع: غيّر المدرسين مباشرة ثم احفظ الجدول دفعة واحدة. لا يُسمح بحفظ جدول متعارض.</p>
        <div className="flex gap-2">
          <button type="button" onClick={() => { if (confirm('إفراغ جميع حصص هذا الجدول في المسودة؟')) setDraft({}); }} className="px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-sm flex items-center gap-1">
            <Eraser className="w-4 h-4" /> إفراغ
          </button>
          <button type="button" onClick={onDone} className="px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-sm flex items-center gap-1">
            <X className="w-4 h-4" /> إلغاء
          </button>
          <button type="button" onClick={save} disabled={saving || allConflicts.length > 0 || !changed} className="btn-primary px-4 py-2 rounded-lg text-white text-sm font-semibold flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} حفظ الجدول
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <div className="schedule-grid min-w-[860px]">
          <div className="schedule-header">الحصة</div>
          {DAYS.map((d) => <div key={d} className="schedule-header">{d}</div>)}
          {PERIODS.map((p) => (
            <div key={p.num} className="contents">
              <div className="time-cell"><span className="font-semibold text-slate-200">الحصة {p.num}</span><small dir="ltr">{p.time}</small></div>
              {DAYS.map((d) => {
                const v = draft[k(d, p.num)];
                const bad = badSlots.has(k(d, p.num));
                const color = v ? subjectColor(v.subject) : undefined;
                return (
                  <div key={d} className={`schedule-cell readonly ${bad ? 'clash' : ''}`} style={v && !bad ? { background: `${color}26`, borderRightColor: color } : undefined}>
                    <select
                      aria-label={`${d} الحصة ${p.num}`}
                      className="w-full bg-slate-900/70 border border-slate-600 rounded-md text-xs p-1.5 focus:outline-none focus:border-emerald-500"
                      value={v?.teacher_id || ''}
                      onChange={(e) => setCell(d, p.num, e.target.value)}
                    >
                      <option value="">— فارغة —</option>
                      {assigned.length > 0 && (
                        <optgroup label="مدرسو الصف">
                          {assigned.map((t) => <option key={t.id} value={t.id}>{t.name} – {assignmentsFor(t).filter((item) => !item.classes.length || item.classes.includes(classId)).map((item) => subjectLabel(item.subject)).join('، ')}</option>)}
                        </optgroup>
                      )}
                      <optgroup label="آخرون">
                        {others.map((t) => <option key={t.id} value={t.id}>{t.name} – {assignmentsFor(t).map((item) => subjectLabel(item.subject)).join('، ')}</option>)}
                      </optgroup>
                    </select>
                    {v && (() => {
                      const selected = teacherById.get(v.teacher_id);
                      const available = selected ? assignmentsFor(selected).filter((item) => !item.classes.length || item.classes.includes(classId)) : [];
                      return available.length > 1 ? (
                        <select aria-label={`مادة ${d} الحصة ${p.num}`} className="w-full mt-1 bg-slate-900/70 border border-slate-600 rounded-md text-xs p-1.5" value={v.subject || ''} onChange={(e) => setDraft((current) => ({ ...current, [k(d, p.num)]: { ...current[k(d, p.num)], subject: e.target.value } }))}>
                          {available.map((item) => <option key={item.subject} value={item.subject}>{subjectLabel(item.subject)}</option>)}
                        </select>
                      ) : <div className="text-[11px] mt-1 text-slate-300 truncate">{subjectLabel(v.subject)}</div>;
                    })()}
                    {bad && <div className="text-[10px] text-red-300 flex items-center gap-1 mt-0.5"><AlertTriangle className="w-3 h-3" /> متعارض</div>}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {allConflicts.length > 0 ? (
        <div className="conflict-box flex-col items-stretch" role="alert">
          <div className="flex items-center gap-2 font-bold"><AlertTriangle className="w-5 h-5" /> لا يمكن حفظ الجدول — قائمة جميع التعارضات ({allConflicts.length}):</div>
          <ol className="list-decimal pr-5 space-y-1 text-sm">
            {allConflicts.map((c, i) => <li key={i}>{c.message}</li>)}
          </ol>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-sm text-emerald-300"><CheckCircle2 className="w-4 h-4" /> لا توجد تعارضات في المسودة • {proposed.length} حصة</div>
      )}
    </div>
  );
}
