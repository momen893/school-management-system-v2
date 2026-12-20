import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, FileDown, Pencil, Printer, Trash2 } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { DAYS, PERIODS, SLOTS_PER_WEEK, sectionLabel } from '../lib/constants';
import ScheduleGrid from '../components/ScheduleGrid';
import SessionModal, { type SessionInit } from '../components/SessionModal';
import TeacherModal from '../components/TeacherModal';
import ExportModal from '../components/ExportModal';
import { buildDocument, printHtml } from '../lib/print';

export default function TeacherDetail() {
  const { id = '' } = useParams();
  const tid = decodeURIComponent(id);
  const ctx = useData();
  const { data, teacherById, classById, subjectLabel, subjectColor, conflicts, reload, can, restrictedTeacher } = ctx;
  const toast = useToast();
  const nav = useNavigate();
  const [session, setSession] = useState<SessionInit | null>(null);
  const [edit, setEdit] = useState(false);
  const [exp, setExp] = useState(false);
  const teacher = teacherById.get(tid);

  const entries = useMemo(() => data.entries.filter((e) => e.teacher_id === tid), [data.entries, tid]);
  const myConflicts = conflicts.filter((c) => c.teacher_id === tid);
  const conflictIds = new Set(myConflicts.flatMap((c) => [c.first_entry_id, c.second_entry_id]).filter(Boolean) as number[]);
  const specs = useMemo(() => [{ kind: 'teacher-weekly' as const, teacherId: tid }], [tid]);

  if (!teacher) {
    return (
      <div className="card card-static rounded-2xl p-10 text-center">
        <p className="text-slate-300 mb-4">المدرس غير موجود أو تم حذفه.</p>
        <Link to="/teachers" className="btn-primary px-6 py-2 rounded-xl text-white inline-block">العودة للمدرسين</Link>
      </div>
    );
  }

  const assignments = teacher.assignments?.length ? teacher.assignments : [{ subject: teacher.subject, classes: teacher.classes || [] }];
  const subjectNames = assignments.map((item) => subjectLabel(item.subject));
  const assignedClassIds = [...new Set(assignments.flatMap((item) => item.classes))];
  const perDay = DAYS.map((d) => entries.filter((e) => e.day === d).length);
  const classesTaught = [...new Set(entries.map((e) => e.class_id))];

  const del = async () => {
    if (!confirm(`حذف المدرس "${teacher.name}" وجميع حصصه؟`)) return;
    try {
      await api('/api/teachers', { method: 'DELETE', body: { id: teacher.id } });
      toast('تم حذف المدرس', 'success');
      await reload();
      nav('/teachers');
    } catch (e: any) {
      toast(e.message, 'error');
    }
  };

  const quickPrint = () =>
    printHtml(buildDocument(specs, { data, schoolName: ctx.schoolName, subjectLabel, subjectColor }, `جدول ${teacher.name}`));

  return (
    <div>
      {!restrictedTeacher && <Link to="/teachers" className="inline-flex items-center gap-2 text-slate-400 hover:text-emerald-300 mb-4 text-sm">
        <ArrowRight className="w-4 h-4" /> العودة إلى المدرسين
      </Link>}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl flex items-center justify-center text-2xl font-bold shrink-0" style={{ background: `${subjectColor(teacher.subject)}33`, color: subjectColor(teacher.subject) }}>
            {teacher.name.charAt(0)}
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold">{teacher.name}</h1>
            <p className="text-slate-400">مدرس {subjectNames.join('، ')}{teacher.phone && <span dir="ltr"> • {teacher.phone}</span>}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('export') && <><button type="button" onClick={() => setExp(true)} className="btn-primary px-4 py-2.5 rounded-xl text-white font-semibold flex items-center gap-2"><FileDown className="w-4 h-4" /> معاينة وتصدير PDF</button>
          <button type="button" onClick={quickPrint} className="px-4 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 font-semibold flex items-center gap-2 transition"><Printer className="w-4 h-4" /> طباعة</button></>}
          {can('manage_teachers') && <><button type="button" onClick={() => setEdit(true)} className="px-4 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 font-semibold flex items-center gap-2 transition"><Pencil className="w-4 h-4 text-amber-400" /> تعديل</button>
          <button type="button" onClick={del} className="px-4 py-2.5 rounded-xl bg-slate-700 hover:bg-red-600/80 font-semibold flex items-center gap-2 transition"><Trash2 className="w-4 h-4 text-red-400" /> حذف</button></>}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {[
          ['المواد', String(assignments.length)],
          ['الشعب المسندة', String(assignedClassIds.length)],
          ['النصاب الأسبوعي', `${entries.length} حصة`],
          ['الحصص الفارغة', `${SLOTS_PER_WEEK - entries.length}`],
        ].map(([k, v]) => (
          <div key={k} className="p-4 bg-slate-700/50 rounded-xl text-center border border-slate-600/50">
            <p className="text-slate-400 text-sm">{k}</p>
            <p className="font-bold text-lg">{v}</p>
          </div>
        ))}
      </div>

      {myConflicts.length > 0 && (
        <div className="conflict-box flex-col items-stretch mb-6">
          <div className="flex items-center gap-2 font-bold"><AlertTriangle className="w-5 h-5" /> تعارضات في جدول هذا المدرس</div>
          {myConflicts.map((c, i) => <p key={i} className="text-sm">{c.message}</p>)}
        </div>
      )}

      <div className="card card-static rounded-2xl p-4 sm:p-6 mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="font-bold text-lg">الجدول الأسبوعي (الأحد – الخميس)</h3>
          <p className="text-xs text-slate-400">{can('manage_schedule') ? 'انقر على خانة فارغة لإضافة حصة للمدرس، أو على حصة لتعديلها' : 'عرض فقط'}</p>
        </div>
        <ScheduleGrid
          mode="teacher"
          targetId={tid}
          conflictIds={conflictIds}
          onCellClick={!can('manage_schedule') ? undefined : (day, period, list) => {
            if (list[0]) setSession({ ...list[0], subject: list[0].subject });
            else setSession({ class_id: teacher.classes[0] || data.classes[0]?.id || '', day, period, presetTeacher: teacher.id });
          }}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card card-static rounded-2xl p-6">
          <h3 className="font-bold text-lg mb-4">توزيع المواد والصفوف والشُعب</h3>
          <div className="space-y-3">
            {assignments.map((assignment) => (
              <div key={assignment.subject} className="rounded-xl bg-slate-700/40 p-3">
                <span className="badge" style={{ background: `${subjectColor(assignment.subject)}33`, color: subjectColor(assignment.subject) }}>{subjectLabel(assignment.subject)}</span>
                <div className="flex flex-wrap gap-2 mt-2">
                  {assignment.classes.length ? assignment.classes.map((cid) => {
                    const c = classById.get(cid);
                    if (!c) return null;
                    const n = entries.filter((e) => e.class_id === cid && e.subject === assignment.subject).length;
                    return <Link key={cid} to={`/schedule?class=${encodeURIComponent(cid)}`} className="px-3 py-2 rounded-xl bg-slate-800/70 hover:bg-slate-700 text-sm">الصف {c.grade} {sectionLabel(c.section)} <span className="badge badge-success">{n}</span></Link>;
                  }) : <span className="text-sm text-slate-400">كل الصفوف</span>}
                </div>
              </div>
            ))}
            {classesTaught.some((cid) => !assignedClassIds.includes(cid)) && <p className="text-xs text-amber-300">توجد حصص مسجلة بصفوف غير موجودة ضمن الإسناد الحالي؛ راجع توزيع المدرس.</p>}
            {!assignments.length && <p className="text-slate-400 text-sm">لم تُحدد مواد لهذا المدرس.</p>}
          </div>
        </div>
        <div className="card card-static rounded-2xl p-6">
          <h3 className="font-bold text-lg mb-4">توزيع الحصص على الأيام</h3>
          <div className="grid grid-cols-5 gap-2 text-center">
            {DAYS.map((d, i) => (
              <div key={d} className="p-3 rounded-xl bg-slate-700/40">
                <p className="text-xs text-slate-400">{d}</p>
                <p className="text-xl font-bold text-emerald-300">{perDay[i]}</p>
                <p className="text-[10px] text-slate-500">من {PERIODS.length}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <SessionModal init={session} onClose={() => setSession(null)} />
      <TeacherModal open={edit} teacher={teacher} onClose={() => setEdit(false)} />
      <ExportModal open={exp} onClose={() => setExp(false)} specs={specs} title={`جدول ${teacher.name}`} filename={`جدول-${teacher.name}.pdf`} />
    </div>
  );
}
