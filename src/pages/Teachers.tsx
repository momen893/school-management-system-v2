import { useMemo, useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Eye, FileDown, Pencil, Plus, Trash2 } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { sectionLabel } from '../lib/constants';
import type { Teacher } from '../lib/types';
import TeacherModal from '../components/TeacherModal';
import ExportModal from '../components/ExportModal';

export default function Teachers() {
  const { data, classById, subjectLabel, subjectColor, conflicts, reload, can } = useData();
  const editable = can('manage_teachers');
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') || '');
  const [subject, setSubject] = useState('');
  const [classF, setClassF] = useState('');
  const [modal, setModal] = useState<{ open: boolean; teacher: Teacher | null }>({ open: false, teacher: null });
  const [exportAll, setExportAll] = useState(false);

  useEffect(() => {
    const q = params.get('q');
    if (q !== null) setSearch(q);
  }, [params]);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of data.entries) m.set(e.teacher_id, (m.get(e.teacher_id) || 0) + 1);
    return m;
  }, [data.entries]);
  const conflictTeachers = new Set(conflicts.map((c) => c.teacher_id));
  const assignmentsFor = (t: Teacher) => t.assignments?.length ? t.assignments : [{ subject: t.subject, classes: t.classes || [] }];

  const filtered = data.teachers.filter((t) => {
    const s = search.trim().toLowerCase();
    const assignments = assignmentsFor(t);
    const matchS = !s || t.name.toLowerCase().includes(s) || assignments.some((a) => subjectLabel(a.subject).toLowerCase().includes(s) || a.subject.includes(s));
    return matchS && (!subject || assignments.some((a) => a.subject === subject)) && (!classF || assignments.some((a) => a.classes.includes(classF)));
  });

  const del = async (t: Teacher) => {
    if (!confirm(`هل أنت متأكد من حذف المدرس "${t.name}"؟ سيتم حذف حصصه (${counts.get(t.id) || 0}) من الجداول.`)) return;
    try {
      await api('/api/teachers', { method: 'DELETE', body: { id: t.id } });
      toast('تم حذف المدرس بنجاح', 'success');
      reload();
    } catch (e: any) {
      toast(e.message, 'error');
    }
  };

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold mb-2">إدارة المدرسين</h1>
          <p className="text-slate-400">إضافة وتعديل وحذف بيانات المدرسين • {data.teachers.length} مدرس</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {can('export') && <button onClick={() => setExportAll(true)} className="px-4 py-3 rounded-xl bg-slate-700 hover:bg-slate-600 font-semibold flex items-center gap-2 transition" type="button">
            <FileDown className="w-5 h-5 text-cyan-400" /> تصدير جداول الجميع
          </button>}
          {editable && <button onClick={() => setModal({ open: true, teacher: null })} className="btn-primary px-6 py-3 rounded-xl text-white font-semibold flex items-center gap-2 justify-center" type="button">
            <Plus className="w-5 h-5" /> إضافة مدرس جديد
          </button>}
        </div>
      </div>

      <div className="card card-static rounded-2xl p-4 mb-6">
        <div className="flex flex-wrap gap-3">
          <input
            type="text"
            className="form-input flex-1 min-w-[200px]"
            placeholder="بحث عن مدرس أو مادة..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              if (params.get('q')) setParams({}, { replace: true });
            }}
          />
          <select className="form-input form-select w-full sm:w-auto sm:min-w-[170px]" value={subject} onChange={(e) => setSubject(e.target.value)}>
            <option value="">كل المواد</option>
            {data.subjects.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          <select className="form-input form-select w-full sm:w-auto sm:min-w-[170px]" value={classF} onChange={(e) => setClassF(e.target.value)}>
            <option value="">كل الصفوف والشعب</option>
            {data.classes.map((c) => <option key={c.id} value={c.id}>الصف {c.grade} {sectionLabel(c.section)}</option>)}
          </select>
        </div>
      </div>

      <div className="table-container">
        <table>
          <thead>
            <tr>
              <th>المدرس</th>
              <th>المواد</th>
              <th>صفوف وشُعب كل مادة</th>
              <th>عدد الحصص</th>
              <th>الإجراءات</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr><td colSpan={5} className="text-center py-8 text-slate-400">لا يوجد مدرسون مطابقون</td></tr>
            )}
            {filtered.map((t) => (
              <tr key={t.id}>
                <td>
                  <Link to={`/teachers/${encodeURIComponent(t.id)}`} className="flex items-center gap-3 hover:text-emerald-300">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center font-bold text-sm shrink-0">{t.name.charAt(0)}</div>
                    <div>
                      <span className="font-medium">{t.name}</span>
                      {conflictTeachers.has(t.id) && <span className="badge badge-danger mr-2">تعارض</span>}
                      {t.phone && <div className="text-xs text-slate-500" dir="ltr">{t.phone}</div>}
                    </div>
                  </Link>
                </td>
                <td>
                  <div className="flex flex-col gap-2">{assignmentsFor(t).map((a) => <div key={a.subject}><span className="badge" style={{ background: `${subjectColor(a.subject)}33`, color: subjectColor(a.subject) }}>{subjectLabel(a.subject)}</span></div>)}</div>
                </td>
                <td className="text-slate-300">
                  <div className="flex flex-col gap-2 max-w-md">
                    {assignmentsFor(t).map((a) => (
                      <div key={a.subject} className="flex flex-wrap gap-1">
                        {a.classes.length ? a.classes.map((cid) => {
                          const c = classById.get(cid);
                          return c ? <span key={cid} className="px-2 py-0.5 rounded-md bg-slate-700 text-xs">{c.grade} {sectionLabel(c.section)}</span> : null;
                        }) : <span className="text-xs text-slate-500">كل الصفوف</span>}
                      </div>
                    ))}
                  </div>
                </td>
                <td><span className="badge badge-success">{counts.get(t.id) || 0}</span></td>
                <td>
                  <div className="flex gap-1">
                    <Link to={`/teachers/${encodeURIComponent(t.id)}`} className="p-2 hover:bg-slate-700 rounded-lg transition" title="الصفحة والجدول"><Eye className="w-5 h-5 text-blue-400" /></Link>
                    {editable && <><button onClick={() => setModal({ open: true, teacher: t })} className="p-2 hover:bg-slate-700 rounded-lg transition" title="تعديل" type="button"><Pencil className="w-5 h-5 text-amber-400" /></button>
                    <button onClick={() => del(t)} className="p-2 hover:bg-slate-700 rounded-lg transition" title="حذف" type="button"><Trash2 className="w-5 h-5 text-red-400" /></button></>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <TeacherModal open={modal.open} teacher={modal.teacher} onClose={() => setModal({ open: false, teacher: null })} />
      <ExportModal
        open={exportAll}
        onClose={() => setExportAll(false)}
        specs={(filtered.length ? filtered : data.teachers).map((t) => ({ kind: 'teacher-weekly' as const, teacherId: t.id }))}
        title="جداول المدرسين"
        filename="جداول-جميع-المدرسين.pdf"
      />
    </div>
  );
}
