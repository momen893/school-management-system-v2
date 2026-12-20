import { useMemo, useState } from 'react';
import { CalendarDays, CalendarRange, Eye, Layers, Printer, User, Users, LayoutGrid } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { DAYS, GRADES, sectionLabel } from '../lib/constants';
import { classFullLabel } from '../lib/conflicts';
import { buildDocument, printHtml, type SheetSpec } from '../lib/print';
import ExportModal from '../components/ExportModal';

type Kind = 'class-weekly' | 'class-daily' | 'teacher' | 'all-teachers' | 'grade-sections' | 'all-classes';

const KINDS: { id: Kind; title: string; desc: string; icon: typeof User }[] = [
  { id: 'class-weekly', title: 'جدول أسبوعي لصف وشعبة', desc: 'من الأحد إلى الخميس، 6 حصص يومياً', icon: CalendarRange },
  { id: 'class-daily', title: 'جدول يومي لصف وشعبة', desc: 'اختر يوماً محدداً أو جميع الأيام', icon: CalendarDays },
  { id: 'teacher', title: 'جدول مدرس', desc: 'جدول أسبوعي مستقل لمدرس واحد', icon: User },
  { id: 'all-teachers', title: 'جداول جميع المدرسين', desc: 'ملف واحد، صفحة لكل مدرس', icon: Users },
  { id: 'grade-sections', title: 'جدول الصف حسب الشعبة', desc: 'جميع شُعب صف واحد (صفحة لكل شعبة)', icon: Layers },
  { id: 'all-classes', title: 'جداول جميع الصفوف', desc: 'جدول موحد: الصفوف بالأعمدة والأيام والحصص بالصفوف', icon: LayoutGrid },
];

export default function Export() {
  const ctx = useData();
  const { data, subjectLabel, subjectColor, classById, teacherById } = ctx;
  const [kind, setKind] = useState<Kind>('class-weekly');
  const [grade, setGrade] = useState(data.classes[0]?.grade || GRADES[0]);
  const sections = data.classes.filter((c) => c.grade === grade);
  const [classId, setClassId] = useState(data.classes[0]?.id || '');
  const [day, setDay] = useState<string>(DAYS[0]);
  const [teacherId, setTeacherId] = useState(data.teachers[0]?.id || '');
  const [subjectF, setSubjectF] = useState('');
  const [open, setOpen] = useState(false);

  const effectiveClass = sections.find((c) => c.id === classId) ? classId : sections[0]?.id || '';

  const { specs, title } = useMemo((): { specs: SheetSpec[]; title: string } => {
    const c = classById.get(effectiveClass);
    switch (kind) {
      case 'class-weekly':
        return { specs: c ? [{ kind: 'class-weekly', classId: c.id }] : [], title: c ? `الجدول الأسبوعي – ${classFullLabel(c)}` : 'جدول' };
      case 'class-daily': {
        const days = day === 'all' ? DAYS : [day];
        return {
          specs: c ? days.map((d) => ({ kind: 'class-daily' as const, classId: c.id, day: d })) : [],
          title: c ? `الجدول اليومي (${day === 'all' ? 'جميع الأيام' : day}) – ${classFullLabel(c)}` : 'جدول',
        };
      }
      case 'teacher': {
        const t = teacherById.get(teacherId);
        return { specs: t ? [{ kind: 'teacher-weekly', teacherId: t.id }] : [], title: t ? `جدول المدرس ${t.name}` : 'جدول مدرس' };
      }
      case 'all-teachers': {
        const ts = data.teachers.filter((t) => !subjectF || (t.assignments?.length ? t.assignments.some((item) => item.subject === subjectF) : t.subject === subjectF));
        return { specs: ts.map((t) => ({ kind: 'teacher-weekly' as const, teacherId: t.id })), title: `جداول جميع المدرسين${subjectF ? ` – ${subjectLabel(subjectF)}` : ''}` };
      }
      case 'grade-sections':
        return { specs: sections.map((s) => ({ kind: 'class-weekly' as const, classId: s.id })), title: `جداول الصف ${grade} حسب الشعبة` };
      case 'all-classes':
        return { specs: [{ kind: 'all-weekly' as const }], title: 'الجدول الأسبوعي الموحد لجميع الصفوف والشُعب' };
    }
  }, [kind, effectiveClass, day, teacherId, subjectF, grade, sections, data, classById, teacherById, subjectLabel]);

  const needsClass = kind === 'class-weekly' || kind === 'class-daily';
  const needsGrade = needsClass || kind === 'grade-sections';

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold mb-2">تصدير وطباعة الجداول</h1>
        <p className="text-slate-400">ملفات PDF احترافية بالعربية (RTL) على ورق A4 تتضمن اسم المدرسة وعنوان الجدول وتاريخ الإصدار</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 mb-6">
        {KINDS.map((k) => (
          <button
            key={k.id}
            type="button"
            onClick={() => setKind(k.id)}
            className={`text-right p-5 rounded-2xl border transition flex items-start gap-4 ${kind === k.id ? 'border-emerald-500 bg-emerald-500/10 shadow-lg shadow-emerald-900/20' : 'border-slate-600 bg-slate-800/60 hover:border-slate-500'}`}
          >
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${kind === k.id ? 'bg-emerald-500 text-white' : 'bg-slate-700 text-slate-300'}`}>
              <k.icon className="w-5 h-5" />
            </div>
            <div>
              <p className="font-bold">{k.title}</p>
              <p className="text-sm text-slate-400 mt-0.5">{k.desc}</p>
            </div>
          </button>
        ))}
      </div>

      <div className="card card-static rounded-2xl p-5 sm:p-6">
        <h3 className="font-bold text-lg mb-4">اختيارات التصدير</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          {needsGrade && (
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="x-g">الصف</label>
              <select id="x-g" className="form-input form-select" value={grade} onChange={(e) => setGrade(e.target.value)}>
                {GRADES.filter((g) => data.classes.some((c) => c.grade === g)).map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
          )}
          {needsClass && (
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="x-s">الشعبة</label>
              <select id="x-s" className="form-input form-select" value={effectiveClass} onChange={(e) => setClassId(e.target.value)}>
                {sections.map((c) => <option key={c.id} value={c.id}>{sectionLabel(c.section)}</option>)}
              </select>
            </div>
          )}
          {kind === 'class-daily' && (
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="x-d">اليوم</label>
              <select id="x-d" className="form-input form-select" value={day} onChange={(e) => setDay(e.target.value)}>
                {DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
                <option value="all">جميع الأيام (5 صفحات)</option>
              </select>
            </div>
          )}
          {kind === 'teacher' && (
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="x-t">المدرس</label>
              <select id="x-t" className="form-input form-select" value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
                {data.teachers.map((t) => <option key={t.id} value={t.id}>{t.name} – {(t.assignments?.length ? t.assignments.map((item) => subjectLabel(item.subject)) : [subjectLabel(t.subject)]).join('، ')}</option>)}
              </select>
            </div>
          )}
          {kind === 'all-teachers' && (
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="x-sub">تصفية حسب المادة (اختياري)</label>
              <select id="x-sub" className="form-input form-select" value={subjectF} onChange={(e) => setSubjectF(e.target.value)}>
                <option value="">جميع المدرسين ({data.teachers.length})</option>
                {data.subjects.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </div>
          )}
          {kind === 'all-classes' && <p className="text-sm text-slate-400 sm:col-span-2 self-center">سيتم تصدير جدول أسبوعي موحد لجميع الصفوف والشُعب في صفحة أفقية واحدة.</p>}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between p-4 rounded-xl bg-slate-900/50 border border-slate-700">
          <div>
            <p className="font-semibold">{title}</p>
            <p className="text-sm text-slate-400">{specs.some((s) => s.kind === 'all-weekly') ? 'صفحة A3 أفقية واحدة' : `${specs.length} صفحة A4`} • {ctx.schoolName}</p>
          </div>
          <div className="flex gap-2">
            <button type="button" disabled={!specs.length} onClick={() => setOpen(true)} className="btn-primary px-5 py-3 rounded-xl text-white font-semibold flex items-center gap-2 disabled:opacity-50">
              <Eye className="w-5 h-5" /> معاينة وتنزيل PDF
            </button>
            <button
              type="button"
              disabled={!specs.length}
              onClick={() => printHtml(buildDocument(specs, { data, schoolName: ctx.schoolName, subjectLabel, subjectColor }, title))}
              className="px-5 py-3 rounded-xl bg-slate-700 hover:bg-slate-600 font-semibold flex items-center gap-2 transition disabled:opacity-50"
            >
              <Printer className="w-5 h-5" /> طباعة
            </button>
          </div>
        </div>
      </div>

      <ExportModal open={open} onClose={() => setOpen(false)} specs={specs} title={title} filename={`${title}.pdf`} />
    </div>
  );
}
