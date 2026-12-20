import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, BookOpen, CalendarDays, GraduationCap, RefreshCw } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { api } from '../lib/api';
import { DAYS, PERIODS, sectionLabel } from '../lib/constants';

type InboxItem = { id: string; is_read: boolean };

export default function TeacherPortal() {
  const { data, me, classById, subjectLabel, subjectColor, refreshSilent } = useData();
  const [unread, setUnread] = useState(0);
  const teacher = me?.teacher_id ? data.teachers.find((item) => item.id === me.teacher_id) : undefined;
  const entries = useMemo(() => data.entries.filter((item) => item.teacher_id === me?.teacher_id), [data.entries, me?.teacher_id]);
  const classIds = useMemo(() => [...new Set([...(teacher?.classes || []), ...(teacher?.assignments || []).flatMap((item) => item.classes || []), ...entries.map((item) => item.class_id)])], [teacher?.classes, teacher?.assignments, entries]);
  const loadUnread = useCallback(async () => {
    try {
      const items = await api<InboxItem[]>('/api/teachers?resource=notifications');
      setUnread((items || []).filter((item) => !item.is_read).length);
    } catch (error) { console.warn('Notification count unavailable:', error); }
  }, []);
  useEffect(() => {
    void loadUnread();
    const timer = window.setInterval(() => { void loadUnread(); }, 45000);
    return () => window.clearInterval(timer);
  }, [loadUnread]);
  const today = new Intl.DateTimeFormat('ar-IQ', { weekday: 'long', timeZone: 'Asia/Baghdad' }).format(new Date());
  const todayEntries = entries.filter((item) => item.day === today).sort((a, b) => a.period - b.period);

  if (!me?.teacher_id || !teacher) {
    return <div className="card card-static rounded-2xl p-8 text-center"><h1 className="text-xl font-bold mb-2">الحساب غير مرتبط بملف مدرس</h1><p className="text-slate-400">راجع مدير المدرسة حتى يربط حسابك بملفك الصحيح.</p></div>;
  }

  return (
    <div className="space-y-6">
      <section className="card card-static rounded-2xl p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div><p className="text-sm text-emerald-300 mb-1">{data.settings.school_name || me.school.name}</p>
            <h1 className="text-2xl sm:text-3xl font-bold mb-2">أهلاً أستاذ {teacher.name}</h1>
            <p className="text-slate-400">{(teacher.assignments?.length ? teacher.assignments.map((item) => subjectLabel(item.subject)) : [subjectLabel(teacher.subject)]).join('، ')} • حسابك الشخصي للمدرس</p></div>
          <div className="flex flex-wrap gap-2">
            <Link to="/notifications" className="relative px-4 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 flex items-center gap-2">
              <Bell className="w-4 h-4" /> الإشعارات {unread > 0 && <span className="badge badge-danger">{unread}</span>}
            </Link>
            <button type="button" onClick={() => { void refreshSilent(); void loadUnread(); }} className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 flex items-center gap-2"><RefreshCw className="w-4 h-4" /> تحديث</button>
          </div>
        </div>
      </section>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="card card-static rounded-2xl p-4 flex items-center gap-3"><BookOpen className="w-8 h-8 text-emerald-400" /><div><p className="text-xs text-slate-400">المواد</p><p className="font-bold">{(teacher.assignments?.length ? teacher.assignments.map((item) => subjectLabel(item.subject)) : [subjectLabel(teacher.subject)]).join('، ')}</p></div></div>
        <div className="card card-static rounded-2xl p-4 flex items-center gap-3"><GraduationCap className="w-8 h-8 text-sky-400" /><div><p className="text-xs text-slate-400">الصفوف المرتبطة</p><p className="font-bold">{classIds.length} صف/شعبة</p></div></div>
        <div className="card card-static rounded-2xl p-4 flex items-center gap-3"><CalendarDays className="w-8 h-8 text-amber-400" /><div><p className="text-xs text-slate-400">حصص الأسبوع</p><p className="font-bold">{entries.length} حصة</p></div></div>
      </div>
      <section className="card card-static rounded-2xl p-4 sm:p-6">
        <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
          <div><h2 className="text-xl font-bold">جدولي الدراسي الأسبوعي</h2><p className="text-sm text-slate-400">الجدول يتحدث تلقائياً كل 30 ثانية عند الاتصال بالإنترنت.</p></div>
          <span className="badge badge-info">الأحد – الخميس</span>
        </div>
        {entries.length === 0 ? <p className="text-center text-slate-400 py-10">ماكو حصص مضافة لجدولك حالياً.</p> : (
          <div className="table-container overflow-x-auto"><table className="min-w-[760px]">
            <thead><tr><th>الحصة</th>{DAYS.map((day) => <th key={day} className={day === today ? 'text-emerald-300' : ''}>{day}</th>)}</tr></thead>
            <tbody>{PERIODS.map((period) => <tr key={period.num}>
              <td><div className="font-bold">الحصة {period.num}</div><div className="text-xs text-slate-400" dir="ltr">{period.time}</div></td>
              {DAYS.map((day) => {
                const entry = entries.find((item) => item.day === day && Number(item.period) === period.num);
                const cls = entry ? classById.get(entry.class_id) : undefined;
                return <td key={day} className={day === today ? 'bg-emerald-500/5' : ''}>
                  {entry ? <div className="rounded-lg p-2 min-w-[105px]" style={{ background: (subjectColor(entry.subject) || '#64748b') + '22', borderRight: '3px solid ' + subjectColor(entry.subject) }}>
                    <div className="font-semibold text-sm">{subjectLabel(entry.subject)}</div>
                    <div className="text-xs text-slate-300 mt-1">{cls ? 'الصف ' + cls.grade + ' — ' + sectionLabel(cls.section) : 'الصف'}</div>
                  </div> : <span className="text-slate-600">—</span>}
                </td>;
              })}
            </tr>)}</tbody>
          </table></div>
        )}
      </section>
      <section className="card card-static rounded-2xl p-4 sm:p-6">
        <h2 className="text-lg font-bold mb-3">حصص اليوم — {today}</h2>
        {todayEntries.length ? <div className="space-y-2">{todayEntries.map((entry) => {
          const cls = classById.get(entry.class_id);
          return <div key={entry.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-800/70 p-3">
            <div><p className="font-semibold">{subjectLabel(entry.subject)}</p><p className="text-xs text-slate-400">{cls ? 'الصف ' + cls.grade + ' — ' + sectionLabel(cls.section) : 'الصف'}</p></div>
            <span className="badge badge-info">الحصة {entry.period}</span>
          </div>;
        })}</div> : <p className="text-slate-400">ما عندك حصص مسجلة لهذا اليوم.</p>}
      </section>
    </div>
  );
}
