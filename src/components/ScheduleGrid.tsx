import { AlertTriangle, Plus } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { DAYS, PERIODS, sectionLabel } from '../lib/constants';
import type { Entry } from '../lib/types';

export default function ScheduleGrid({
  mode,
  targetId,
  onCellClick,
  conflictIds,
}: {
  mode: 'class' | 'teacher';
  targetId: string;
  onCellClick?: (day: string, period: number, list: Entry[]) => void;
  conflictIds?: Set<number>;
}) {
  const { data, classById, teacherById, subjectLabel, subjectColor } = useData();
  const mine = data.entries.filter((e) => (mode === 'class' ? e.class_id === targetId : e.teacher_id === targetId));

  return (
    <div className="overflow-x-auto -mx-1 px-1">
      <div className="schedule-grid min-w-[720px]">
        <div className="schedule-header">الحصة</div>
        {DAYS.map((d) => (
          <div key={d} className="schedule-header">{d}</div>
        ))}
        {PERIODS.map((p) => (
          <div key={p.num} className="contents">
            <div className="time-cell">
              <span className="font-semibold text-slate-200">الحصة {p.num}</span>
              <small dir="ltr">{p.time}</small>
            </div>
            {DAYS.map((d) => {
              const list = mine.filter((e) => e.day === d && e.period === p.num);
              const clash = list.length > 1 || list.some((e) => conflictIds?.has(e.id));
              const first = list[0];
              const color = first ? subjectColor(first.subject) : undefined;
              return (
                <button
                  type="button"
                  key={d}
                  disabled={!onCellClick}
                  onClick={() => onCellClick?.(d, p.num, list)}
                  className={`schedule-cell text-right group ${first ? 'has-class' : ''} ${clash ? 'clash' : ''} ${!onCellClick ? 'readonly' : ''}`}
                  style={first && !clash ? { background: `${color}33`, borderRightColor: color } : undefined}
                  aria-label={`${d} الحصة ${p.num}`}
                >
                  {list.length === 0 && onCellClick && (
                    <span className="flex h-full items-center justify-center text-slate-600 group-hover:text-emerald-400 transition">
                      <Plus className="w-4 h-4" />
                    </span>
                  )}
                  {list.map((e) => {
                    const t = teacherById.get(e.teacher_id);
                    const c = classById.get(e.class_id);
                    return (
                      <div key={e.id} className="leading-snug">
                        <div className="font-semibold text-xs truncate">
                          {mode === 'class' ? subjectLabel(e.subject) : c ? `${c.grade} / ${sectionLabel(c.section)}` : '—'}
                        </div>
                        <div className="text-slate-300 text-[11px] truncate">{mode === 'class' ? t?.name : subjectLabel(e.subject)}</div>
                      </div>
                    );
                  })}
                  {clash && (
                    <div className="flex items-center gap-1 text-[10px] text-red-300 mt-1">
                      <AlertTriangle className="w-3 h-3" /> تعارض
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
