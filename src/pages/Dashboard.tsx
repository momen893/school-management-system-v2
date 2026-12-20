import { Link, Navigate } from 'react-router-dom';
import { AlertTriangle, KeyRound, BookOpen, CalendarDays, CheckCircle2, Clock, Layers, School, Users } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { DAYS, SLOTS_PER_WEEK, sectionLabel } from '../lib/constants';
import { BarChart, DonutChart, HBars } from '../components/Charts';

function timeAgo(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.toLocaleDateString('ar-EG-u-nu-latn')} - ${d.toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' })}`;
}

export default function Dashboard() {
  const { data, conflicts, subjectByKey, schoolName, restrictedTeacher, me, isPrincipal } = useData();
  const { teachers, classes, subjects, entries, activities } = data;
  if (restrictedTeacher) {
    if (me?.teacher_id && teachers.some((t) => t.id === me.teacher_id)) return <Navigate to={`/teachers/${encodeURIComponent(me.teacher_id)}`} replace />;
    return <div className="card card-static rounded-2xl p-10 text-center text-slate-300">حسابك غير مرتبط بسجل مدرس بعد. اطلب من مدير المدرسة ربط الحساب بسجلك.</div>;
  }
  const grades = new Set(classes.map((c) => c.grade));
  const capacity = classes.length * SLOTS_PER_WEEK;
  const fill = capacity ? Math.round((entries.length / capacity) * 100) : 0;

  const bySubject = subjects
    .map((s) => ({ label: s.label, value: teachers.filter((t) => t.assignments?.length ? t.assignments.some((item) => item.subject === s.key) : t.subject === s.key).length, color: s.color }))
    .filter((d) => d.value > 0);
  const perDay = DAYS.map((d) => ({ label: d, value: entries.filter((e) => e.day === d).length }));
  const load = teachers
    .map((t) => ({ label: t.name, value: entries.filter((e) => e.teacher_id === t.id).length, sub: (t.assignments?.length ? t.assignments.map((item) => subjectByKey.get(item.subject)?.label || item.subject) : [subjectByKey.get(t.subject)?.label || t.subject]).join('، ') }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 7);
  const classFill = classes.map((c) => ({ label: `${c.grade} ${sectionLabel(c.section)}`, value: entries.filter((e) => e.class_id === c.id).length }));

  const stats = [
    { label: 'إجمالي المدرسين', value: teachers.length, icon: Users, tone: 'blue', badge: 'نشط', badgeCls: 'badge-info' },
    { label: 'الصفوف', value: grades.size, icon: School, tone: 'purple', badge: 'ابتدائي', badgeCls: 'badge-success' },
    { label: 'إجمالي الشعب', value: classes.length, icon: Layers, tone: 'pink', badge: 'أ / ب', badgeCls: 'badge-info' },
    { label: 'إجمالي المواد', value: subjects.length, icon: BookOpen, tone: 'amber', badge: 'مواد', badgeCls: 'badge-warning' },
    { label: 'الحصص الأسبوعية', value: entries.length, icon: CalendarDays, tone: 'emerald', badge: `${fill}% مكتمل`, badgeCls: 'badge-success' },
  ];
  const tones: Record<string, string> = {
    blue: 'from-blue-500/20 to-blue-600/20 text-blue-400',
    purple: 'from-purple-500/20 to-purple-600/20 text-purple-400',
    pink: 'from-pink-500/20 to-pink-600/20 text-pink-400',
    amber: 'from-amber-500/20 to-amber-600/20 text-amber-400',
    emerald: 'from-emerald-500/20 to-emerald-600/20 text-emerald-400',
  };

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-bold mb-2">لوحة التحكم</h1>
        <p className="text-slate-400">مرحباً {me?.full_name} — لوحة {schoolName}</p>
      </div>

      {isPrincipal && (
        <Link to="/accounts" className="flex items-center gap-3 p-4 mb-6 rounded-2xl border border-pink-500/30 bg-pink-500/10 text-pink-100 hover:bg-pink-500/15 transition">
          <KeyRound className="w-6 h-6 text-pink-400 shrink-0" />
          <span className="flex-1">الحسابات والصلاحيات: <b>{data.accounts_count}</b> حساب في مدرستك (مدير، وكلاء، مدرسون).</span>
          <span className="text-sm underline">إدارة الحسابات</span>
        </Link>
      )}

      {conflicts.length > 0 ? (
        <Link to="/conflicts" className="flex items-center gap-3 p-4 mb-6 rounded-2xl border border-red-500/40 bg-red-500/10 text-red-200 hover:bg-red-500/15 transition">
          <AlertTriangle className="w-6 h-6 text-red-400 shrink-0" />
          <span className="flex-1">يوجد <b>{conflicts.length}</b> تعارض في مواعيد المدرسين يحتاج إلى معالجة.</span>
          <span className="text-sm underline">عرض التعارضات</span>
        </Link>
      ) : (
        <div className="flex items-center gap-3 p-4 mb-6 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-200">
          <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
          <span>جميع الجداول خالية من تعارضات المدرسين ({entries.length} حصة تم فحصها).</span>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 sm:gap-6 mb-8">
        {stats.map((s, i) => (
          <div key={s.label} className={`stat-card card rounded-2xl p-5 sm:p-6 ${i === 4 ? 'col-span-2 lg:col-span-1' : ''}`} style={{ animationDelay: `${i * 60}ms` }}>
            <div className="flex items-center justify-between mb-4 gap-2">
              <div className={`w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-gradient-to-br flex items-center justify-center ${tones[s.tone]}`}>
                <s.icon className="w-6 h-6 sm:w-7 sm:h-7" />
              </div>
              <span className={`badge ${s.badgeCls}`}>{s.badge}</span>
            </div>
            <h3 className="text-3xl font-bold mb-1">{s.value}</h3>
            <p className="text-slate-400 text-sm sm:text-base">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <div className="card card-static rounded-2xl p-6">
          <h3 className="text-xl font-bold mb-4">توزيع المدرسين حسب المادة</h3>
          <DonutChart data={bySubject} />
        </div>
        <div className="card card-static rounded-2xl p-6">
          <h3 className="text-xl font-bold mb-1">الحصص اليومية</h3>
          <p className="text-sm text-slate-400">مجموع الحصص في كل يوم عبر جميع الشعب</p>
          <BarChart data={perDay} max={classes.length * 6} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <div className="card card-static rounded-2xl p-6">
          <h3 className="text-xl font-bold mb-4">النصاب الأسبوعي للمدرسين (الأعلى)</h3>
          {load.length ? <HBars data={load} max={30} color="#3b82f6" suffix=" حصة" /> : <p className="text-slate-400">لا يوجد مدرسون</p>}
        </div>
        <div className="card card-static rounded-2xl p-6">
          <h3 className="text-xl font-bold mb-4">نسبة اكتمال جداول الشعب</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
            <HBars data={classFill.slice(0, Math.ceil(classFill.length / 2))} max={SLOTS_PER_WEEK} suffix={`/${SLOTS_PER_WEEK}`} />
            <div className="mt-3 sm:mt-0">
              <HBars data={classFill.slice(Math.ceil(classFill.length / 2))} max={SLOTS_PER_WEEK} suffix={`/${SLOTS_PER_WEEK}`} />
            </div>
          </div>
        </div>
      </div>

      <div className="card card-static rounded-2xl p-6">
        <h3 className="text-xl font-bold mb-4">آخر التعديلات</h3>
        <div className="space-y-3">
          {activities.length === 0 && <p className="text-slate-400 text-center py-8">لا توجد نشاطات حديثة</p>}
          {activities.slice(0, 10).map((a) => (
            <div key={a.id} className="flex items-center gap-4 p-3 bg-slate-700/30 rounded-xl">
              <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${a.type === 'conflict' ? 'bg-red-500/20' : 'bg-emerald-500/20'}`}>
                <Clock className={`w-5 h-5 ${a.type === 'conflict' ? 'text-red-400' : 'text-emerald-400'}`} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm sm:text-base">{a.text}</p>
                <p className="text-xs sm:text-sm text-slate-400">{timeAgo(a.created_at)}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
