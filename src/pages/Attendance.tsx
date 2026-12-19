import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ClipboardList, FileSpreadsheet, Plus, Trash2, Users, CalendarDays, Search, Save, Upload } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import * as XLSX from 'xlsx';
import { api } from '../lib/api';
import type { ClassRow } from '../lib/types';

type Student = { id: string; name: string; class_id: string; student_code: string | null };
type Absence = { id: number; student_id: string; class_id: string; attendance_date: string; reason: string | null };
type Payload = { students: Student[]; absences: Absence[] };
const today = () => new Date().toLocaleDateString('en-CA');
const sectionName = (s: string) => s === 'A' ? 'ألف' : s === 'B' ? 'باء' : s;

function classLabel(c: ClassRow) { return c.name || ('الصف ' + c.grade + ' / ' + sectionName(c.section)); }
function normalizeHeader(v: unknown) { return String(v ?? '').trim().toLowerCase().replace(/[\s_ـ-]/g, ''); }
function pick(row: Record<string, unknown>, names: string[]) {
  const found = Object.keys(row).find((k) => names.includes(normalizeHeader(k)));
  return found ? String(row[found] ?? '').trim() : '';
}
function normalizeSection(v: string) {
  const x = v.trim().toLowerCase();
  if (['a', 'أ', 'الف', 'ألف', 'الاولى', 'الأولى'].includes(x)) return 'A';
  if (['b', 'ب', 'باء', 'الثانية', 'الثانيه'].includes(x)) return 'B';
  return x.toUpperCase();
}

export default function Attendance() {
  const { data, can, isPrincipal, reload } = useData();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<'students' | 'daily' | 'report'>('students');
  const [students, setStudents] = useState<Student[]>([]);
  const [busy, setBusy] = useState(false);
  const [classId, setClassId] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [search, setSearch] = useState('');
  const [date, setDate] = useState(today());
  const [from, setFrom] = useState(today().slice(0, 7) + '-01');
  const [to, setTo] = useState(today());
  const [absentIds, setAbsentIds] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [absences, setAbsences] = useState<Absence[]>([]);
  const editable = isPrincipal && can('manage_classes');
  const classes = data.classes;
  const selectedClass = classes.find((c) => c.id === classId) || classes[0];

  const load = async () => {
    try {
      const result = await api<Payload>('/api/classes?resource=students');
      setStudents(result.students || []);
    } catch (e: any) { toast(e.message || 'تعذر تحميل سجل التلاميذ', 'error'); }
  };
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!classId && classes.length) setClassId(classes[0].id);
  }, [classes, classId]);
  useEffect(() => {
    const refreshAfterSync = async () => {
      await load();
      if (tab === 'daily' && classId) {
        try {
          const result = await api<Payload>('/api/classes?resource=students&class_id=' + encodeURIComponent(classId) + '&date=' + encodeURIComponent(date));
          setStudents(result.students || []); setAbsences(result.absences || []); setAbsentIds((result.absences || []).map((item) => item.student_id));
        } catch (error) { console.warn('Attendance refresh after sync failed:', error); }
      } else if (tab === 'report') {
        try {
          const result = await api<Payload>('/api/classes?resource=students&from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to) + (classId ? '&class_id=' + encodeURIComponent(classId) : ''));
          setStudents(result.students || []); setAbsences(result.absences || []);
        } catch (error) { console.warn('Attendance report refresh after sync failed:', error); }
      }
    };
    window.addEventListener('offline-sync-completed', refreshAfterSync);
    return () => window.removeEventListener('offline-sync-completed', refreshAfterSync);
  }, [tab, classId, date, from, to]);

  useEffect(() => {
    const refreshAfterSync = async () => {
      await load();
      if (tab === 'daily' && classId) {
        try {
          const result = await api<Payload>('/api/classes?resource=students&class_id=' + encodeURIComponent(classId) + '&date=' + encodeURIComponent(date));
          setStudents(result.students || []); setAbsences(result.absences || []); setAbsentIds((result.absences || []).map((item) => item.student_id));
        } catch (error) { console.warn('Attendance refresh after sync failed:', error); }
      } else if (tab === 'report') {
        try {
          const result = await api<Payload>('/api/classes?resource=students&from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to) + (classId ? '&class_id=' + encodeURIComponent(classId) : ''));
          setStudents(result.students || []); setAbsences(result.absences || []);
        } catch (error) { console.warn('Attendance report refresh after sync failed:', error); }
      }
    };
    window.addEventListener('offline-sync-completed', refreshAfterSync);
    return () => window.removeEventListener('offline-sync-completed', refreshAfterSync);
  }, [tab, classId, date, from, to]);


  useEffect(() => {
    if (tab !== 'daily' || !classId) return;
    let active = true;
    api<Payload>('/api/classes?resource=students&class_id=' + encodeURIComponent(classId) + '&date=' + encodeURIComponent(date))
      .then((r) => { if (active) { setStudents(r.students || []); setAbsences(r.absences || []); setAbsentIds((r.absences || []).map((x) => x.student_id)); } })
      .catch((e: any) => toast(e.message || 'تعذر تحميل الغياب', 'error'));
    return () => { active = false; };
  }, [tab, classId, date]);

  useEffect(() => {
    if (tab !== 'report') return;
    let active = true;
    api<Payload>('/api/classes?resource=students&from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to) + (classId ? '&class_id=' + encodeURIComponent(classId) : ''))
      .then((r) => { if (active) { setStudents(r.students || []); setAbsences(r.absences || []); } })
      .catch((e: any) => toast(e.message || 'تعذر تحميل التقرير', 'error'));
    return () => { active = false; };
  }, [tab, from, to, classId]);

  const visibleStudents = useMemo(() => students.filter((s) => (!classId || s.class_id === classId) && s.name.toLowerCase().includes(search.toLowerCase())), [students, classId, search]);
  const classById = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const studentById = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const groupedReport = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of absences) map.set(a.student_id, (map.get(a.student_id) || 0) + 1);
    return [...map.entries()].map(([id, count]) => ({ student: studentById.get(id), count })).filter((x) => x.student).sort((a, b) => b.count - a.count);
  }, [absences, studentById]);

  const addStudent = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedClass || !name.trim()) return;
    setBusy(true);
    try {
      await api('/api/classes?resource=students', { method: 'POST', body: { action: 'create', name, student_code: code, class_id: selectedClass.id } });
      setName(''); setCode(''); await load(); toast('تمت إضافة التلميذ بنجاح', 'success');
    } catch (e: any) { toast(e.message || 'تعذرت إضافة التلميذ', 'error'); }
    finally { setBusy(false); }
  };

  const importFile = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      const bytes = await file.arrayBuffer();
      const workbook = XLSX.read(bytes, { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      const mapped = rows.map((row) => {
        const studentName = pick(row, ['اسمالتلميذ', 'اسمالطالب', 'الاسم', 'name', 'studentname']);
        const grade = pick(row, ['الصف', 'grade', 'المرحلة']);
        const section = normalizeSection(pick(row, ['الشعبة', 'section', 'الفرع']));
        const classNameValue = pick(row, ['اسمالصف', 'الشعبةوالصف', 'class']);
        const cls = classes.find((c) => (grade && c.grade === grade && section && c.section === section) || (classNameValue && classLabel(c) === classNameValue));
        return { name: studentName, class_id: cls?.id || '', student_code: pick(row, ['رقمالتلميذ', 'رقمالطالب', 'الرقم', 'code', 'studentcode']) };
      }).filter((r) => r.name && r.class_id);
      if (!mapped.length) throw new Error('لم أجد بيانات صالحة. تأكد من أعمدة: اسم التلميذ، الصف، الشعبة، ورقم التلميذ الاختياري.');
      const result = await api<{ added: number; skipped: number; invalid: number }>('/api/classes?resource=students', { method: 'POST', body: { action: 'import', rows: mapped } });
      await load();
      toast('تم استيراد ' + result.added + ' تلميذ، وتجاوز ' + result.skipped + ' مكرر', 'success');
    } catch (e: any) { toast(e.message || 'تعذر قراءة ملف Excel', 'error'); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  };

  const saveAttendance = async () => {
    if (!selectedClass) return;
    setBusy(true);
    try {
      await api('/api/classes?resource=students', { method: 'POST', body: { action: 'attendance', class_id: selectedClass.id, date, absent_ids: absentIds, reason } });
      const latest = await api<Payload>('/api/classes?resource=students&class_id=' + encodeURIComponent(selectedClass.id) + '&date=' + encodeURIComponent(date));
      setStudents(latest.students || []); setAbsences(latest.absences || []); setAbsentIds((latest.absences || []).map((item) => item.student_id));
      toast('تم حفظ غيابات ' + absentIds.length + ' تلميذ', 'success');
    } catch (e: any) { toast(e.message || 'تعذر حفظ الغيابات', 'error'); }
    finally { setBusy(false); }
  };

  const deleteStudent = async (s: Student) => {
    if (!confirm('حذف التلميذ ' + s.name + ' وسجل غياباته؟')) return;
    try { await api('/api/classes?resource=students', { method: 'DELETE', body: { id: s.id } }); await load(); toast('تم حذف التلميذ', 'success'); }
    catch (e: any) { toast(e.message || 'تعذر حذف التلميذ', 'error'); }
  };

  const downloadTemplate = () => {
    const sample = [{ 'اسم التلميذ': 'أحمد محمد', 'الصف': classes[0]?.grade || 'الأول', 'الشعبة': 'ألف', 'رقم التلميذ': '1001' }];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'التلاميذ');
    XLSX.writeFile(wb, 'نموذج_أسماء_التلاميذ.xlsx');
  };

  return <div className="space-y-6">
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div><h1 className="text-2xl sm:text-3xl font-bold mb-2">غيابات التلاميذ</h1><p className="text-slate-400">إدارة قوائم التلاميذ وتسجيل الغياب والتقارير اليومية والشهرية.</p></div>
      <div className="flex gap-2 flex-wrap">
        <button onClick={downloadTemplate} className="px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-sm">نموذج Excel</button>
        {editable && <button onClick={() => fileRef.current?.click()} disabled={busy} className="btn-primary px-4 py-2 rounded-xl text-white flex items-center gap-2"><Upload size={17}/> استيراد Excel</button>}
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => void importFile(e.target.files?.[0])}/>
      </div>
    </div>
    <div className="flex flex-wrap gap-2">
      {([{id:'students',label:'قائمة التلاميذ',icon:Users},{id:'daily',label:'تسجيل الغياب',icon:ClipboardList},{id:'report',label:'تقارير الغياب',icon:FileSpreadsheet}] as const).map((x) => <button key={x.id} onClick={() => setTab(x.id)} className={'px-4 py-3 rounded-xl flex items-center gap-2 ' + (tab === x.id ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300')}><x.icon size={18}/>{x.label}</button>)}
    </div>
    <div className="card card-static rounded-2xl p-4 sm:p-6 space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="text-sm text-slate-300">الصف والشعبة
          <select className="form-input form-select mt-2" value={classId} onChange={(e) => setClassId(e.target.value)}>
            {classes.map((c) => <option key={c.id} value={c.id}>{classLabel(c)}</option>)}
          </select>
        </label>
        {tab === 'daily' && <label className="text-sm text-slate-300">تاريخ الغياب
          <input type="date" className="form-input mt-2" value={date} onChange={(e) => setDate(e.target.value)}/>
        </label>}
        {tab === 'report' && <><label className="text-sm text-slate-300">من تاريخ<input type="date" className="form-input mt-2" value={from} onChange={(e) => setFrom(e.target.value)}/></label><label className="text-sm text-slate-300">إلى تاريخ<input type="date" className="form-input mt-2" value={to} onChange={(e) => setTo(e.target.value)}/></label></>}
      </div>
      {tab === 'students' && <>
        {editable && <form onSubmit={addStudent} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 border-b border-slate-700 pb-5">
          <input className="form-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="اسم التلميذ" required/>
          <input className="form-input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="رقم التلميذ (اختياري)"/>
          <button disabled={busy || !selectedClass} className="btn-primary rounded-xl px-5 py-3 text-white flex items-center justify-center gap-2"><Plus size={17}/> إضافة</button>
        </form>}
        <div className="flex items-center gap-2"><Search size={18} className="text-slate-400"/><input className="form-input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="بحث باسم التلميذ..."/></div>
        <div className="text-sm text-slate-400">عدد التلاميذ: {visibleStudents.length}</div>
        <div className="space-y-2">{visibleStudents.map((s, i) => <div key={s.id} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-800/70"><div><span className="text-slate-500 ml-3">{i + 1}.</span><span className="font-medium">{s.name}</span>{s.student_code && <span className="text-xs text-slate-400 mr-2">#{s.student_code}</span>}</div>{editable && <button onClick={() => void deleteStudent(s)} className="p-2 rounded-lg hover:bg-red-500/10 text-red-400" title="حذف"><Trash2 size={17}/></button>}</div>)}{!visibleStudents.length && <p className="text-center text-slate-500 py-8">لا توجد أسماء مسجلة لهذه الشعبة.</p>}</div>
      </>}
      {tab === 'daily' && <>
        <div className="flex flex-wrap justify-between gap-3"><div><h2 className="font-bold text-lg">حدد التلاميذ الغائبين</h2><p className="text-sm text-slate-400">المحددون أدناه سيُسجلون غائبين في التاريخ المختار.</p></div><span className="badge badge-warning">الغائبون: {absentIds.length}</span></div>
        <input className="form-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="سبب الغياب أو ملاحظة عامة (اختياري)"/>
        <div className="space-y-2">{visibleStudents.map((s, i) => <label key={s.id} className="flex items-center gap-3 p-3 rounded-xl bg-slate-800/70 cursor-pointer"><input type="checkbox" className="w-5 h-5 accent-emerald-500" checked={absentIds.includes(s.id)} onChange={(e) => setAbsentIds((old) => e.target.checked ? [...old, s.id] : old.filter((id) => id !== s.id))}/><span className="text-slate-500">{i + 1}.</span><span>{s.name}</span></label>)}{!visibleStudents.length && <p className="text-center text-slate-500 py-8">أضف أسماء التلاميذ أولاً من قائمة التلاميذ.</p>}</div>
        {editable && <button disabled={busy || !selectedClass} onClick={() => void saveAttendance()} className="btn-primary rounded-xl px-6 py-3 text-white flex items-center gap-2"><Save size={18}/> حفظ الغيابات</button>}
      </>}
      {tab === 'report' && <>
        <div className="flex flex-wrap gap-3 text-sm"><span className="badge badge-info">إجمالي حالات الغياب: {absences.length}</span><span className="badge badge-warning">عدد التلاميذ المتغيبين: {groupedReport.length}</span></div>
        <div className="space-y-2">{groupedReport.map((x) => <div key={x.student!.id} className="flex justify-between items-center p-3 rounded-xl bg-slate-800/70"><div><b>{x.student!.name}</b><p className="text-xs text-slate-400">{classLabel(classById.get(x.student!.class_id) || {id:'',grade:'',section:'',name:'صف غير معروف',grade_order:0})}</p></div><span className="badge badge-danger">{x.count} غياب</span></div>)}{!groupedReport.length && <p className="text-center text-slate-500 py-8">ماكو غيابات مسجلة ضمن المدة المحددة.</p>}</div>
      </>}
    </div>
  </div>;
}