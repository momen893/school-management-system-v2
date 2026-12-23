import { Link, Navigate } from 'react-router-dom';
import { Activity, AlertTriangle, BarChart3, BookOpen, CalendarDays, Crown, GraduationCap, Layers, Printer, School, UserPlus, Users, Zap } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { DAYS, PERIODS, sectionLabel } from '../lib/constants';
import '../dashboard-preview.css';

function timeAgo(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' });
}

export default function Dashboard() {
  const { data, conflicts, subjectByKey, restrictedTeacher, me } = useData();
  const { teachers, classes, entries, activities } = data;
  if (restrictedTeacher) {
    if (me?.teacher_id && teachers.some((t) => t.id === me.teacher_id)) return <Navigate to={`/teachers/${encodeURIComponent(me.teacher_id)}`} replace />;
    return <div className="card card-static rounded-2xl p-10 text-center text-slate-300">حسابك غير مرتبط بسجل مدرس بعد. اطلب من مدير المدرسة ربط الحساب بسجلك.</div>;
  }
  const day = DAYS[new Date().getDay()] || DAYS[0];
  const today = entries.filter((e) => e.day === day).sort((a, b) => a.period - b.period).slice(0, 3);
  const stats = [
    { label: 'الصفوف', value: new Set(classes.map((c) => c.grade)).size, icon: School, c: '#2f9bff' },
    { label: 'الشعب', value: classes.length, icon: Layers, c: '#ffb020' },
    { label: 'المدرسين', value: teachers.length, icon: Users, c: '#14e0b4' },
    { label: 'إجمالي الدروس', value: entries.length, icon: BarChart3, c: '#a855ff' },
  ];
  const quick = [
    { to: '/teachers', label: 'إضافة مدرس', icon: UserPlus, c: '#2f9bff' },
    { to: '/export', label: 'طباعة الجدول', icon: Printer, c: '#a855ff' },
    { to: '/schedule', label: 'إدارة الجداول', icon: CalendarDays, c: '#ff9d2e' },
    { to: '/subjects', label: 'إضافة مادة', icon: BookOpen, c: '#14e0b4' },
  ];
  const v = (c: string) => ({ '--c': c }) as React.CSSProperties;

  return (
    <div className="dp">
      <div className="dp-hero">
        <div><h1>👋 مرحباً بك في نظام إدارة المدارس</h1><p>إدارة ذكية .. لمدرسة أفضل</p></div>
        <div className="dp-art" aria-hidden><GraduationCap size={150} strokeWidth={1} /><i /><i /></div>
      </div>
      {conflicts.length > 0 && <Link to="/conflicts" className="dp-box dp-alert"><AlertTriangle /> يوجد {conflicts.length} تعارض في مواعيد المدرسين</Link>}
      <div className="dp-stats">
        {stats.map((s) => <div key={s.label} className="dp-box dp-stat" style={v(s.c)}><div><b>{s.value}</b>{s.label}</div><s.icon size={60} /></div>)}
      </div>
      <div className="dp-grid">
        <div className="dp-col">
          <section className="dp-box"><h2><span><Zap color="#ffc53d" /> أزرار سريعة</span></h2>
            <div className="dp-quick">{quick.map((q) => <Link key={q.to} to={q.to} style={v(q.c)}><q.icon size={32} />{q.label}</Link>)}</div>
          </section>
          <section className="dp-box dp-ver"><h2><span><Crown color="#ffc53d" /> نظام إدارة المدارس</span></h2>الإصدار v2.0</section>
        </div>
        <div className="dp-col">
          <section className="dp-box"><h2><span><CalendarDays color="#4da3ff" /> الجدول اليومي — {day}</span><Link to="/schedule" className="dp-all">عرض الكل</Link></h2>
            <div className="dp-scroll"><table>
              <thead><tr><th>الدرس</th><th>المادة</th><th>الصف</th><th>الشعبة</th><th>الوقت</th></tr></thead>
              <tbody>
                {today.length === 0 && <tr><td colSpan={5}>لا توجد دروس لهذا اليوم</td></tr>}
                {today.map((e) => {
                  const c = classes.find((x) => x.id === e.class_id);
                  const key = e.subject || teachers.find((t) => t.id === e.teacher_id)?.subject || '';
                  return <tr key={e.id}><td>الدرس {e.period}</td><td>{subjectByKey.get(key)?.label || key}</td><td>{c?.grade}</td><td>{c ? sectionLabel(c.section) : ''}</td><td><span className="dp-time" dir="ltr">{PERIODS[e.period - 1]?.time.split(' - ')[0]}</span></td></tr>;
                })}
              </tbody>
            </table></div>
          </section>
          <section className="dp-box"><h2><span><Activity color="#4da3ff" /> آخر النشاطات</span></h2>
            {activities.length === 0 && <p>لا توجد نشاطات حديثة</p>}
            {activities.slice(0, 3).map((a) => <div key={a.id} className="dp-log"><span>{a.text}</span><small>{timeAgo(a.created_at)}</small></div>)}
          </section>
        </div>
      </div>
    </div>
  );
}
