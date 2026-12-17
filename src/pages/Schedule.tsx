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
      ? `Ø¬Ø¯ÙÙ ${teacherById.get(teacherId)?.name || 'Ø§ÙÙØ¯Ø±Ø³'}`
      : view === 'all'
        ? 'Ø§ÙØ¬Ø¯ÙÙ Ø§ÙÙØ¯Ø±Ø³Ù Ø§ÙØ´Ø§ÙÙ'
        : cls
        ? `${display === 'daily' ? `Ø§ÙØ¬Ø¯ÙÙ Ø§ÙÙÙÙÙ (${day})` : 'Ø§ÙØ¬Ø¯ÙÙ Ø§ÙØ£Ø³Ø¨ÙØ¹Ù'} â ${classFullLabel(cls)}`
        : 'Ø¬Ø¯ÙÙ';

  const openCell = (d: string, p: number, list: { id: number; class_id: string; teacher_id: string; subject: string | null }[]) => {
    if (list[0]) setSession({ id: list[0].id, class_id: list[0].class_id, day: d, period: p, teacher_id: list[0].teacher_id, subject: list[0].subject });
    else if (view === 'class' && cls) setSession({ class_id: cls.id, day: d, period: p });
    else if (view === 'teacher' && teacherId) {
      const t = teacherById.get(teacherId);
      setSession({ class_id: t?.classes[0] || data.classes[0]?.id || '', day: d, period: p, presetTeacher: teacherId });
    }
  };

  const delEntry = async (id: number) => {
    if (!confirm('Ø­Ø°Ù ÙØ°Ù Ø§ÙØ­ØµØ©Ø')) return;
    try {
      await api('/api/schedule', { method: 'DELETE', body: { id } });
      toast('ØªÙ Ø­Ø°Ù Ø§ÙØ­ØµØ©', 'success');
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
          <h1 className="text-2xl sm:text-3xl font-bold mb-2">Ø§ÙØ¬Ø¯ÙÙ Ø§ÙØ¯Ø±Ø§Ø³Ù</h1>
          <p className="text-slate-400">Ø¥Ø¯Ø§Ø±Ø© Ø§ÙØ¬Ø¯Ø§ÙÙ Ø§ÙØ£Ø³Ø¨ÙØ¹ÙØ© ÙØ§ÙÙÙÙÙØ© ÙÙØµÙÙÙ ÙØ§ÙÙØ¯Ø±Ø³ÙÙ â¢ 6 Ø­ØµØµ ÙÙÙÙØ§Ù</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('export') && <><button type="button" onClick={() => setExp(true)} disabled={!specs.length} className="btn-primary px-4 py-2.5 rounded-xl text-white font-semibold flex items-center gap-2 disabled:opacity-50"><FileDown className="w-4 h-4" /> ØªØµØ¯ÙØ± PDF</button>
          <button type="button" onClick={quickPrint} disabled={!specs.length} className="px-4 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 font-semibold flex items-center gap-2 transition disabled:opacity-50"><Printer className="w-4 h-4" /> Ø·Ø¨Ø§Ø¹Ø©</button></>}
        </div>
      </div>

      <div className="card card-static rounded-2xl p-4 mb-6">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="v">Ø¹Ø±Ø¶ Ø¬Ø¯ÙÙ</label>
            <select id="v" className="form-input form-select" value={view} onChange={(e) => setView(e.target.value as 'class' | 'teacher')}>
              <option value="all">ÙÙ Ø§ÙØµÙÙÙ ÙØ§ÙØ´ÙØ¹Ø¨</option>
              <option value="class">Ø­Ø³Ø¨ Ø§ÙØµÙ ÙØ§ÙØ´Ø¹Ø¨Ø©</option>
              <option value="teacher">Ø­Ø³Ø¨ Ø§ÙÙØ¯Ø±Ø³</option>
            </select>
          </div>
          {view === 'class' ? (
            <>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="g">Ø§ÙØµÙ</label>
                <select id="g" className="form-input form-select" value={grade} onChange={(e) => setGrade(e.target.value)}>
                  {GRADES.filter((g) => data.classes.some((c) => c.grade === g)).map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="s">Ø§ÙØ´Ø¹Ø¨Ø©</label>
                <select id="s" className="form-input form-select" value={cls?.section || ''} onChange={(e) => setSection(e.target.value)}>
                  {sectionsForGrade.map((c) => <option key={c.id} value={c.section}>{sectionLabel(c.section)}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="dm">ÙÙØ¹ Ø§ÙØ¹Ø±Ø¶</label>
                <select id="dm" className="form-input form-select" value={display} onChange={(e) => setDisplay(e.target.value as 'weekly' | 'daily')}>
                  <option value="weekly">Ø£Ø³Ø¨ÙØ¹Ù (Ø§ÙØ£Ø­Ø¯ â Ø§ÙØ®ÙÙØ³)</option>
                  <option value="daily">ÙÙÙÙ</option>
                </select>
              </div>
              {display === 'daily' && (
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="d">Ø§ÙÙÙÙ</label>
                  <select id="d" className="form-input form-select" value={day} onChange={(e) => setDay(e.target.value)}>
                    {DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
              )}
            </>
          ) : view === 'teacher' ? (
            <div className="col-span-1 md:col-span-2">
              <label className="block text-sm font-medium text-slate-300 mb-2" htmlFor="t">Ø§ÙÙØ¯Ø±Ø³</label>
              <select id="t" className="form-input form-select" value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
                <option value="">Ø§Ø®ØªØ± Ø§ÙÙØ¯Ø±Ø³</option>
                {data.teachers.map((t) => <option key={t.id} value={t.id}>{t.name} - {subjectLabel(t.subject)}</option>)}
              </select>
            </div>
          ) : (
            <div className="col-span-2 md:col-span-3 xl:col-span-5 text-sm text-slate-400">ÙØ¹Ø±Ø¶ ÙØ°Ø§ Ø§ÙÙØ¶Ø¹ Ø§ÙØ¬Ø¯ÙÙ Ø§ÙØ£Ø³Ø¨ÙØ¹Ù Ø§ÙÙØ§ÙÙ ÙØ¬ÙÙØ¹ Ø§ÙØµÙÙÙ ÙØ§ÙØ´ÙØ¹Ø¨. Ø§Ø¶ØºØ· Ø¹ÙÙ Ø£Ù Ø®Ø§ÙØ© ÙØ¥Ø¶Ø§ÙØ© Ø­ØµØ© Ø£Ù ØªØ¹Ø¯ÙÙÙØ§.</div>
          )}
        </div>
      </div>

      <div className="card card-static rounded-2xl p-4 lg:p-6">
        {view === 'all' && <AllClassesSchedule conflictIds={conflictIds} onCellClick={editable ? openAllCell : undefined} />}
        {view === 'class' && !cls && <p className="text-center text-slate-400 py-10">ÙØ§ ØªÙØ¬Ø¯ ØµÙÙÙ. <Link to="/classes" className="text-emerald-400 underline">Ø£Ø¶Ù ØµÙØ§Ù</Link></p>}
        {view === 'class' && cls && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="font-bold text-lg">{classFullLabel(cls)} {display === 'daily' && <span className="text-emerald-300">â ÙÙÙ {day}</span>}</h3>
                <p className="text-xs text-slate-400">{data.entries.filter((e) => e.class_id === cls.id).length} Ø­ØµØ© Ø£Ø³Ø¨ÙØ¹ÙØ§Ù â¢ Ø§ÙÙØ± Ø¹ÙÙ Ø£Ù Ø®Ø§ÙØ© ÙÙØ¥Ø¶Ø§ÙØ© Ø£Ù Ø§ÙØªØ¹Ø¯ÙÙ</p>
              </div>
              {display === 'weekly' && !bulk && editable && (
                <button type="button" onClick={() => setBulk(true)} className="px-4 py-2 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 text-sm font-semibold flex items-center gap-2">
                  <Zap className="w-4 h-4" /> ØªØ¹Ø¯ÙÙ Ø³Ø±ÙØ¹ ÙÙØ¬Ø¯ÙÙ ÙØ§ÙÙØ§Ù
                </button>
              )}
            </div>
            {display === 'weekly' ? (
              bulk ? <BulkEditor key={cls.id} classId={cls.id} onDone={() => setBulk(false)} /> : <ScheduleGrid mode="class" targetId={cls.id} conflictIds={conflictIds} onCellClick={editable ? openCell : undefined} />
            ) : (
              <div className="table-container">
                <table>
                  <thead>
                    <tr><th>Ø§ÙØ­ØµØ©</th><th>Ø§ÙØªÙÙÙØª</th><th>Ø§ÙÙØ§Ø¯Ø©</th><th>Ø§ÙÙØ¯Ø±Ø³</th><th>Ø§ÙØ¥Ø¬Ø±Ø§Ø¡Ø§Øª</th></tr>
                  </thead>
                  <tbody>
                    {PERIODS.map((p) => {
                      const e = dailyRows.find((x) => x.period === p.num);
                      const t = e ? teacherById.get(e.teacher_id) : undefined;
                      return (
                        <tr key={p.num} className={e && conflictIds.has(e.id) ? 'bg-red-500/10' : ''}>
                          <td><span className="badge badge-info">Ø§ÙØ­ØµØ© {p.num}</span></td>
                          <td className="text-slate-300" dir="ltr" style={{ textAlign: 'right' }}>{p.time}</td>
                          <td>{e ? <span className="badge" style={{ background: `${subjectColor(e.subject)}33`, color: subjectColor(e.subject) }}>{subjectLabel(e.subject)}</span> : <span className="text-slate-500">Ø­ØµØ© ÙØ§Ø±ØºØ©</span>}</td>
                          <td>{t ? <Link to={`/teachers/${encodeURIComponent(t.id)}`} className="hover:text-emerald-300">{t.name}</Link> : 'â'}</td>
                          <td>
                            <div className="flex gap-1">
                              {!editable ? <span className="text-xs text-slate-500">Ø¹Ø±Ø¶ ÙÙØ·</span> : e ? (
                                <>
                                  <button type="button" onClick={() => openCell(day, p.num, [e])} className="p-2 hover:bg-slate-700 rounded-lg" title="ØªØ¹Ø¯ÙÙ"><Pencil className="w-4 h-4 text-amber-400" /></button>
                                  <button type="button" onClick={() => delEntry(e.id)} className="p-2 hover:bg-slate-700 rounded-lg" title="Ø­Ø°Ù"><Trash2 className="w-4 h-4 text-red-400" /></button>
                                </>
                              ) : (
                                <button type="button" onClick={() => openCell(day, p.num, [])} className="px-3 py-1.5 hover:bg-slate-700 rounded-lg text-sm text-emerald-300 flex items-center gap-1"><Plus className="w-4 h-4" /> Ø¥Ø¶Ø§ÙØ©</button>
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
                <h3 className="font-bold text-lg">{teacherById.get(teacherId)?.name} â {subjectLabel(teacherById.get(teacherId)?.subject)}</h3>
                <Link to={`/teachers/${encodeURIComponent(teacherId)}`} className="text-sm text-emerald-300 hover:underline">ØµÙØ­Ø© Ø§ÙÙØ¯Ø±Ø³ â</Link>
              </div>
              <ScheduleGrid mode="teacher" targetId={teacherId} conflictIds={conflictIds} onCellClick={editable ? openCell : undefined} />
            </>
          ) : (
            <p className="text-center text-slate-400 py-10">Ø§Ø®ØªØ± ÙØ¯Ø±Ø³Ø§Ù ÙØ¹Ø±Ø¶ Ø¬Ø¯ÙÙÙ</p>
          )
        )}
      </div>

      <div className="card card-static rounded-2xl p-4 mt-6">
        <h4 className="font-semibold mb-3">Ø¯ÙÙÙ Ø§ÙØ£ÙÙØ§Ù</h4>
        <div className="flex flex-wrap gap-4">
          {data.subjects.map((s) => (
            <div key={s.key} className="flex items-center gap-2">
              <div className="w-4 h-4 rounded border-2" style={{ background: `${s.color}33`, borderColor: s.color }} />
              <span className="text-sm text-slate-300">{s.label}</span>
            </div>
          ))}
          <div className="flex items-center gap-2"><div className="w-4 h-4 rounded border-2 border-red-500 bg-red-500/30" /><span className="text-sm text-red-300">ØªØ¹Ø§Ø±Ø¶</span></div>
        </div>
      </div>

      <SessionModal init={session} onClose={() => setSession(null)} />
      <ExportModal open={exp} onClose={() => setExp(false)} specs={specs} title={exportTitle} filename={`${exportTitle}.pdf`} />
    </div>
  );
}
