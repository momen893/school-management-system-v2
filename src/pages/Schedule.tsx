import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FileDown, Pencil, Plus, Printer, Trash2, Zap } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { DAYS, GRADES, PERIODS, sectionLabel } from '../lib/constants';
import { classFullLabel } from '../lib/conflicts';
import { buildDocument, printHtml, type SheetSpec } from '../lib/print';
import ScheduleGrid from '../components/ScheduleGrid';
import AllClassesSchedule from '../components/AllClassesSchedule';
import SessionModal, { type SessionInit } from '../components/SessionModal';
import BulkEditor from '../components/BulkEditor';
import ExportModal from '../components/ExportModal';

export default function Schedule() {
  const ctx = useData();
  const { data, classById, teacherById, subjectLabel, subjectColor, conflicts, reload, can } = ctx;
  const editable = can('manage_schedule');
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<'all' | 'class' | 'teacher'>(params.get('teacher') ? 'teacher' : 'all');
  const initClass = classById.get(params.get('class') || '') || data.classes[0];
  const [grade, setGrade] = useState(initClass?.grade || GRADES[0]);
  const [section, setSection] = useState(initClass?.section || 'A');
  const [display, setDisplay] = useState<'weekly' | 'daily'>('weekly');
  const todayIdx = new Date().getDay();
  const [day, setDay] = useState(DAYS[todayIdx <= 4 ? todayIdx : 0]);
  const [teacherId, setTeacherId] = useState(params.get('teacher') || data.teachers[0]?.id || '');
  const [session, setSession] = useState<SessionInit | null>(null);
  const [bulk, setBulk] = useState(false);
  const [exp, setExp] = useState(false);

  const sectionsForGrade = data.classes.filter((c) => c.grade === grade);
  const cls = data.classes.find((c) => c.grade === grade && c.section === section) || sectionsForGrade[0];

  useEffect(() => {
    if (sectionsForGrade.length && !sectionsForGrade.some((c) => c.section === section)) setSection(sectionsForGrade[0].section);
  }, [grade]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const next: Record<string, string> = view === 'class' ? (cls ? { class: cls.id } : {}) : view === 'teacher' && teacherId ? { teacher: teacherId } : {};
    setParams(next, { replace: true });
  }, [view, cls?.id, teacherId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => setBulk(false), [cls?.id, view]);

  const conflictIds = useMemo(() => new Set(conflicts.flatMap((c) => [c.first_entry_id, c.second_entry_id]).filter(Boolean) as number[]), [conflicts]);

  const specs: SheetSpec[] = useMemo(() => {
    if (view === 'all') return [{ kind: 'all-weekly' }];
    if (view === 'teacher') return teacherId ? [{ kind: 'teacher-weekly', teacherId }] : [];
    if (!cls) return [];
    return display === 'daily' ? [{ kind: 'class-daily', classId: cls.id, day }] : [{ kind: 'class-weekly', classId: cls.id }];
  }, [view, teacherId, cls, display, day, data.classes]);

  const exportTitle =
    view === 'teacher'
      ? `جدول ${teacherById.get(teacherId)?.name || 'المدرس'}`
      : view === 'all'
        ? 'الجدول المدرسي الشامل'
        : cls
        ? `${display === 'daily' ? `الجدول اليومي (${day})` : 'الجدول الأسبوعي'} – ${classFullLabel(cls)}`
        : 'جدول';

  const openCell = (d: string, p: number, list: { id: number; class_id: string; teacher_id: string; subject: string | null }[]) => {
    if (list[0]) setSession({ id: list[0].id, class_id: list[0].class_id, day: d, period: p, teacher_id: list[0].teacher_id, subject: list[0].subject });
    else if (view === 'class' && cls) setSession({ class_id: cls.id, day: d, period: p });
    else if (view === 'teacher' && teacherId) {
      const t = teacherById.get(teacherId);
      setSession({ class_id: t?.classes[0] || data.classes[0]?.id || '', day: d, period: p, presetTeacher: teacherId });
    }
  };

  const delEntry = async (id: number) => {
    if (!confirm('حذف هذه الحصة؟')) return;
    try {
      await api('/api/schedule', { method: 'DELETE', body: { id } });
      toast('تم حذف الحصة', 'success');
      reload();
    } catch (e: any) {
      toast(e.message, 'error');
    }
  };

  const quickPrint = () => printHtml(buildDocument(specs, { data, schoolName: ctx.schoolName, subjectLabel, subjectColor }, exportTitle));

  const openAllCell = (classId: string, d: string, p: number, list: { id: number; class_id: string; teacher_id: string; subject: string | null }[]) => {
    if (list[0]) setSession({ id: list[0].id, class_id: list[0].class_id, day: d, period: p, teacher_id: list[0].teacher_id, subject: list[0].subject });
    else setSession({ class_id: classId, day: d, period: p });
  };

  const dailyRows = cls ? data.entries.filter((e) => e.class_id === cls.id && e.day === day) : [];

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold mb-2">الجدول الدراسي</h1>
          <p className="text-slate-400">إدارة الجداول الأسبوعية واليومية للصفوف والمدرسين • 6 حصص يومياً</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('export') && <><button type="button" onClick={() => setExp(true)} disabled={!specs.length} className="btn-primary px-4 py-2.5 rounded-xl text-white font-semibold flex items-center gap-2 disabled:opacity-50"><FileDown className="w-4 h-4" /> تصدير PDF</button>
          <button type="button" onClick={quickPrint} disabled={!specs.length} className="px-4 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 font-semibold flex items-center gap-2 transition disabled:opacity-50"><Printer className="w-4 h-4" /> طباعة</button></>}
        </div>
      </div>

      <div className="card card-static rounded-2xl p-4 mb-6">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="v">عرض جدول</label>
            <select id="v" className="form-input form-select" value={view} onChange={(e) => setView(e.target.value as 'class' | 'teacher')}>
              <option value="all">كل الصفوف والشُعب</option>
              <option value="class">حسب الصف والشعبة</option>
              <option value="teacher">حسب المدرس</option>
            </select>
          </div>
          {view === 'class' ? (
            <>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="g">الصف</label>
                <select id="g" className="form-input form-select" value={grade} onChange={(e) => setGrade(e.target.value)}>
                  {GRADES.filter((g) => data.classes.some((c) => c.grade === g)).map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="s">الشعبة</label>
                <select id="s" className="form-input form-select" value={cls?.section || ''} onChange={(e) => setSection(e.target.value)}>
                  {sectionsForGrade.map((c) => <option key={c.id} value={c.section}>{sectionLabel(c.section)}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="dm">نوع العرض</label>
                <select id="dm" className="form-input form-select" value={display} onChange={(e) => setDisplay(e.target.value as 'weekly' | 'daily')}>
                  <option value="weekly">أسبوعي (الأحد – الخميس)</option>
                  <option value="daily">يومي</option>
                </select>
              </div>
              {display === 'daily' && (
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="d">اليوم</label>
                  <select id="d" className="form-input form-select" value={day} onChange={(e) => setDay(e.target.value)}>
                    {DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
              )}
            </>
          ) : view === 'teacher' ? (
            <div className="col-span-1 md:col-span-2">
              <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="t">المدرس</label>
              <select id="t" className="form-input form-select" value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
                <option value="">اختر المدرس</option>
                {data.teachers.map((t) => <option key={t.id} value={t.id}>{t.name} - {(t.assignments?.length ? t.assignments.map((item) => subjectLabel(item.subject)) : [subjectLabel(t.subject)]).join('، ')}</option>)}
              </select>
            </div>
          ) : (
            <div className="col-span-2 md:col-span-3 xl:col-span-5 text-sm text-slate-400">يعرض هذا الوضع الجدول الأسبوعي الكامل لجميع الصفوف والشُعب. اضغط على أي خانة لإضافة حصة أو تعديلها.</div>
          )}
        </div>
      </div>

      <div className="card card-static rounded-2xl p-4 lg:p-6">
        {view === 'all' && <AllClassesSchedule conflictIds={conflictIds} onCellClick={editable ? openAllCell : undefined} />}
        {view === 'class' && !cls && <p className="text-center text-slate-400 py-10">لا توجد صفوف. <Link to="/classes" className="text-emerald-400 underline">أضف صفاً</Link></p>}
        {view === 'class' && cls && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="font-bold text-lg">{classFullLabel(cls)} {display === 'daily' && <span className="text-emerald-300">— يوم {day}</span>}</h3>
                <p className="text-xs text-slate-400">{data.entries.filter((e) => e.class_id === cls.id).length} حصة أسبوعياً • انقر على أي خانة للإضافة أو التعديل</p>
              </div>
              {display === 'weekly' && !bulk && editable && (
                <button type="button" onClick={() => setBulk(true)} className="px-4 py-2 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 text-sm font-semibold flex items-center gap-2">
                  <Zap className="w-4 h-4" /> تعديل سريع للجدول كاملاً
                </button>
              )}
            </div>
            {display === 'weekly' ? (
              bulk ? <BulkEditor key={cls.id} classId={cls.id} onDone={() => setBulk(false)} /> : <ScheduleGrid mode="class" targetId={cls.id} conflictIds={conflictIds} onCellClick={editable ? openCell : undefined} />
            ) : (
              <div className="table-container">
                <table>
                  <thead>
                    <tr><th>الحصة</th><th>التوقيت</th><th>المادة</th><th>المدرس</th><th>الإجراءات</th></tr>
                  </thead>
                  <tbody>
                    {PERIODS.map((p) => {
                      const e = dailyRows.find((x) => x.period === p.num);
                      const t = e ? teacherById.get(e.teacher_id) : undefined;
                      return (
                        <tr key={p.num} className={e && conflictIds.has(e.id) ? 'bg-red-500/10' : ''}>
                          <td><span className="badge badge-info">الحصة {p.num}</span></td>
                          <td className="text-slate-300" dir="ltr" style={{ textAlign: 'right' }}>{p.time}</td>
                          <td>{e ? <span className="badge" style={{ background: `${subjectColor(e.subject)}33`, color: subjectColor(e.subject) }}>{subjectLabel(e.subject)}</span> : <span className="text-slate-500">حصة فارغة</span>}</td>
                          <td>{t ? <Link to={`/teachers/${encodeURIComponent(t.id)}`} className="hover:text-emerald-300">{t.name}</Link> : '—'}</td>
                          <td>
                            <div className="flex gap-1">
                              {!editable ? <span className="text-xs text-slate-500">عرض فقط</span> : e ? (
                                <>
                                  <button type="button" onClick={() => openCell(day, p.num, [e])} className="p-2 hover:bg-slate-700 rounded-lg" title="تعديل"><Pencil className="w-4 h-4 text-amber-400" /></button>
                                  <button type="button" onClick={() => delEntry(e.id)} className="p-2 hover:bg-slate-700 rounded-lg" title="حذف"><Trash2 className="w-4 h-4 text-red-400" /></button>
                                </>
                              ) : (
                                <button type="button" onClick={() => openCell(day, p.num, [])} className="px-3 py-1.5 hover:bg-slate-700 rounded-lg text-sm text-emerald-300 flex items-center gap-1"><Plus className="w-4 h-4" /> إضافة</button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
        {view === 'teacher' && (
          teacherId ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h3 className="font-bold text-lg">{teacherById.get(teacherId)?.name} — {subjectLabel(teacherById.get(teacherId)?.subject)}</h3>
                <Link to={`/teachers/${encodeURIComponent(teacherId)}`} className="text-sm text-emerald-300 hover:underline">صفحة المدرس ←</Link>
              </div>
              <ScheduleGrid mode="teacher" targetId={teacherId} conflictIds={conflictIds} onCellClick={editable ? openCell : undefined} />
            </>
          ) : (
            <p className="text-center text-slate-400 py-10">اختر مدرساً لعرض جدوله</p>
          )
        )}
      </div>

      <div className="card card-static rounded-2xl p-4 mt-6">
        <h4 className="font-semibold mb-3">دليل الألوان</h4>
        <div className="flex flex-wrap gap-4">
          {data.subjects.map((s) => (
            <div key={s.key} className="flex items-center gap-2">
              <div className="w-4 h-4 rounded border-2" style={{ background: `${s.color}33`, borderColor: s.color }} />
              <span className="text-sm text-slate-300">{s.label}</span>
            </div>
          ))}
          <div className="flex items-center gap-2"><div className="w-4 h-4 rounded border-2 border-red-500 bg-red-500/30" /><span className="text-sm text-red-300">تعارض</span></div>
        </div>
      </div>

      <SessionModal init={session} onClose={() => setSession(null)} />
      <ExportModal open={exp} onClose={() => setExp(false)} specs={specs} title={exportTitle} filename={`${exportTitle}.pdf`} />
    </div>
  );
}
