import { AlertTriangle, Plus } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { DAYS, PERIODS } from '../lib/constants';
import { classFullLabel } from '../lib/conflicts';
import type { Entry } from '../lib/types';

export default function AllClassesSchedule({
  onCellClick,
  conflictIds,
}: {
  onCellClick?: (classId: string, day: string, period: number, entries: Entry[]) => void;
  conflictIds?: Set<number>;
}) {
  const { data, teacherById, subjectLabel, subjectColor } = useData();
  const classes = [...data.classes].sort((a, b) => a.grade_order - b.grade_order || a.section.localeCompare(b.section));
  const gradeGroups = classes.reduce<{ grade: string; classes: typeof classes }[]>((groups, cls) => {
    const current = groups[groups.length - 1];
    if (current?.grade === cls.grade) current.classes.push(cls);
    else groups.push({ grade: cls.grade, classes: [cls] });
    return groups;
  }, []);
  const sectionName = (section: string) => section === 'A' ? 'ألف' : section === 'B' ? 'باء' : section;

  if (!classes.length) return <p className="py-10 text-center text-slate-400">ماكو صفوف مضافة حالياً. أضف الصفوف والشُعب أولاً من إدارة الصفوف.</p>;

  return (
    <div className="unified-schedule-wrap" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div><h3 className="font-bold text-lg">الجدول الأسبوعي الكامل</h3><p className="text-xs text-slate-400">{classes.length} صف وشعبة • 5 أيام • 6 حصص يومياً</p></div>
        <span className="text-xs text-slate-400">اضغط على الخانة لإضافة الحصة أو تعديلها</span>
      </div>
      <div className="table-container unified-schedule-container">
        <table className="unified-schedule-table">
          <thead>
            <tr>
              <th className="unified-day-head" rowSpan={2}>اليوم</th>
              <th className="unified-period-head" rowSpan={2}>الحصة</th>
              {gradeGroups.map((group) => <th key={group.grade} className="unified-grade-head" colSpan={group.classes.length}>الصف {group.grade}</th>)}
            </tr>
            <tr>{classes.map((c) => <th key={c.id} className="unified-section-head">شعبة {sectionName(c.section)}</th>)}</tr>
          </thead>
          <tbody>
            {DAYS.map((day) => PERIODS.map((period, periodIndex) => (
              <tr key={`${day}-${period.num}`}>
                {periodIndex === 0 && <th className="unified-day-cell" rowSpan={PERIODS.length}>{day}</th>}
                <th className="unified-period-cell"><span>الحصة {period.num}</span><small dir="ltr">{period.time}</small></th>
                {classes.map((c) => {
                  const entries = data.entries.filter((e) => e.class_id === c.id && e.day === day && e.period === period.num);
                  const entry = entries[0];
                  const clash = entries.length > 1 || entries.some((e) => conflictIds?.has(e.id));
                  const color = entry ? subjectColor(entry.subject) : undefined;
                  return <td key={c.id} className={clash ? 'unified-conflict-cell' : ''}>
                    <button type="button" disabled={!onCellClick} onClick={() => onCellClick?.(c.id, day, period.num, entries)} className={`unified-slot ${entry ? 'filled' : 'empty'} ${!onCellClick ? 'readonly' : ''} ${clash ? 'conflict' : ''}`} style={entry && !clash ? { backgroundColor: `${color}24`, borderRightColor: color } : undefined} aria-label={`${classFullLabel(c)}، ${day}، الحصة ${period.num}`}>
                      {entry ? <><span className="unified-subject">{subjectLabel(entry.subject)}</span><span className="unified-teacher">{teacherById.get(entry.teacher_id)?.name || 'مدرس غير محدد'}</span>{clash && <span className="unified-clash-label"><AlertTriangle size={12} /> تعارض</span>}</> : onCellClick ? <Plus size={16} className="unified-add-icon" /> : <span className="text-slate-600">—</span>}
                    </button>
                  </td>;
                })}
              </tr>
            )))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
