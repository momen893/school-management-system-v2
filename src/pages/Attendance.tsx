import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { CalendarDays, CheckCircle2, Clock3, Download, Fingerprint, PenLine, RefreshCw, ShieldCheck, Users, X } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';

type AttendanceRecord = { id: string; teacher_id: string; attendance_date: string; signed_at: string; signature_data?: string };
type Employee = { id: string; name: string };
type EmployeeAttendanceRecord = { id: string; employee_id: string; attendance_date: string; signed_at: string; signature_data?: string };

function baghdadToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function timeLabel(value: string) {
  return new Intl.DateTimeFormat('ar-IQ', { timeZone: 'Asia/Baghdad', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}
function dateLabel(value: string) {
  return new Intl.DateTimeFormat('ar-IQ', { timeZone: 'Asia/Baghdad', year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(`${value}T12:00:00+03:00`));
}

function SignaturePad({ onChange }: { onChange: (value: string | null) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const ink = useRef(false);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.round(rect.width * ratio);
    canvas.height = Math.round(190 * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, rect.width, 190);
    ctx.strokeStyle = '#172554'; ctx.lineWidth = 2.8; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  }, []);
  const point = (event: PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const start = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current; const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    event.preventDefault(); canvas.setPointerCapture(event.pointerId); drawing.current = true; ink.current = true;
    const p = point(event); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 0.1, p.y + 0.1); ctx.stroke();
  };
  const move = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = canvasRef.current?.getContext('2d'); if (!ctx) return;
    event.preventDefault(); const p = point(event); ctx.lineTo(p.x, p.y); ctx.stroke();
  };
  const finish = () => {
    if (!drawing.current) return; drawing.current = false;
    if (ink.current && canvasRef.current) onChange(canvasRef.current.toDataURL('image/png'));
  };
  const clear = () => {
    const canvas = canvasRef.current; const ctx = canvas?.getContext('2d'); if (!canvas || !ctx) return;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.restore();
    ink.current = false; onChange(null);
  };
  return <div className="space-y-2">
    <div className="overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-white">
      <canvas ref={canvasRef} className="block h-[190px] w-full touch-none cursor-crosshair" onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} aria-label="مساحة التوقيع" />
    </div>
    <div className="flex items-center justify-between gap-2"><span className="text-xs text-slate-500">يوقّع المدرس بإصبعه داخل المساحة أعلاه</span><button type="button" onClick={clear} className="rounded-lg bg-slate-700 px-3 py-2 text-xs text-white">مسح التوقيع</button></div>
  </div>;
}

export default function Attendance() {
  const { data, isPrincipal } = useData();
  const toast = useToast();
  const today = useMemo(baghdadToday, []);
  const [mode, setMode] = useState<'day' | 'month'>('day');
  const [date, setDate] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [employeeRecords, setEmployeeRecords] = useState<EmployeeAttendanceRecord[]>([]);
  const [employeeName, setEmployeeName] = useState('');
  const [addingEmployee, setAddingEmployee] = useState(false);
  const [selectedIsEmployee, setSelectedIsEmployee] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedTeacher, setSelectedTeacher] = useState('');
  const [signature, setSignature] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showSign, setShowSign] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const query = mode === 'day' ? `date=${encodeURIComponent(date)}` : `month=${encodeURIComponent(month)}`;
      const [result, employeeResult] = await Promise.all([
        api<{ records: AttendanceRecord[] }>(`/api/teachers?resource=attendance&${query}`),
        api<{ employees: Employee[]; records: EmployeeAttendanceRecord[] }>(`/api/teachers?resource=employees&${query}`),
      ]);
      setRecords(Array.isArray(result.records) ? result.records : []);
      setEmployees(Array.isArray(employeeResult.employees) ? employeeResult.employees : []);
      setEmployeeRecords(Array.isArray(employeeResult.records) ? employeeResult.records : []);
    } catch (error: any) {
      toast(error.message || 'تعذر تحميل سجل الحضور', 'error');
      setRecords([]); setEmployees([]); setEmployeeRecords([]);
    } finally { setLoading(false); }
  }, [mode, date, month, toast]);
  useEffect(() => { void load(); }, [load]);

  const signedByTeacher = useMemo(() => new Map(records.map((record) => [record.teacher_id, record])), [records]);
  const signedByEmployee = useMemo(() => new Map(employeeRecords.map((record) => [record.employee_id, record])), [employeeRecords]);
  const employeeMonthlyCounts = useMemo(() => { const counts = new Map<string, number>(); employeeRecords.forEach((record) => counts.set(record.employee_id, (counts.get(record.employee_id) || 0) + 1)); return counts; }, [employeeRecords]);
  const monthlyCounts = useMemo(() => {
    const counts = new Map<string, number>();
    records.forEach((record) => counts.set(record.teacher_id, (counts.get(record.teacher_id) || 0) + 1));
    return counts;
  }, [records]);
  const openSign = (personId: string, isEmployee = false) => { setSelectedTeacher(personId); setSelectedIsEmployee(isEmployee); setSignature(null); setShowSign(true); };
  const submitSignature = async () => {
    if (!selectedTeacher || !signature) { toast('يرجى كتابة التوقيع أولاً', 'error'); return; }
    setSaving(true);
    try {
      if (selectedIsEmployee) await api('/api/teachers?resource=employees', { method: 'POST', body: { employee_id: selectedTeacher, signature_data: signature } });
      else await api('/api/teachers?resource=attendance', { method: 'POST', body: { teacher_id: selectedTeacher, signature_data: signature } });
      toast('تم تسجيل الحضور بنجاح', 'success'); setShowSign(false); setSignature(null); await load();
    } catch (error: any) { toast(error.message || 'تعذر تسجيل الحضور', 'error'); }
    finally { setSaving(false); }
  };

  const addEmployee = async () => {
    const name = employeeName.trim();
    if (name.length < 2) { toast('اكتب اسم الموظف بشكل صحيح', 'error'); return; }
    setAddingEmployee(true);
    try { await api('/api/teachers?resource=employees', { method: 'POST', body: { action: 'add', name } }); setEmployeeName(''); toast('تمت إضافة الموظف', 'success'); await load(); }
    catch (error: any) { toast(error.message || 'تعذرت إضافة الموظف', 'error'); }
    finally { setAddingEmployee(false); }
  };

  if (!isPrincipal) return <div className="card rounded-2xl p-8 text-center"><ShieldCheck className="mx-auto mb-3 h-10 w-10 text-amber-400" /><h2 className="text-xl font-bold">هذا القسم خاص بمدير المدرسة</h2></div>;

  const selectedDayIsToday = date === today;
  const presentCount = records.length + employeeRecords.length;
  return <div className="space-y-6">
    <style>{`@media print { body { background:#fff !important; color:#111 !important; } .sidebar, header, .no-print { display:none !important; } main { margin:0 !important; } .attendance-print { padding:0 !important; color:#111 !important; } .attendance-print .card { box-shadow:none !important; border:1px solid #ddd !important; background:#fff !important; } .attendance-print table { width:100%; border-collapse:collapse; } .attendance-print th,.attendance-print td { border:1px solid #bbb; padding:8px; color:#111 !important; } }`}</style>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><div className="mb-1 flex items-center gap-2"><Fingerprint className="h-7 w-7 text-emerald-400" /><h1 className="text-2xl font-bold">بصمة حضور المدرسين والموظفين</h1></div><p className="text-sm text-slate-400">توقيع المدرسين والموظفين من جهاز المدير، بدون حسابات خاصة.</p></div>
      <div className="no-print flex gap-2"><button type="button" onClick={() => void load()} className="btn-secondary flex items-center gap-2 rounded-xl px-4 py-2"><RefreshCw className="h-4 w-4" /> تحديث</button><button type="button" onClick={() => window.print()} className="btn-primary flex items-center gap-2 rounded-xl px-4 py-2"><Download className="h-4 w-4" /> طباعة / PDF</button></div>
    </div>
    <div className="no-print flex flex-wrap items-center gap-3 rounded-2xl border border-slate-700 bg-slate-800/60 p-4">
      <div className="flex rounded-xl bg-slate-900 p-1"><button type="button" onClick={() => setMode('day')} className={'rounded-lg px-4 py-2 text-sm ' + (mode === 'day' ? 'bg-emerald-600 text-white' : 'text-slate-300')}>الحضور اليومي</button><button type="button" onClick={() => setMode('month')} className={'rounded-lg px-4 py-2 text-sm ' + (mode === 'month' ? 'bg-emerald-600 text-white' : 'text-slate-300')}>التقرير الشهري</button></div>
      {mode === 'day' ? <label className="flex items-center gap-2 text-sm text-slate-300"><CalendarDays className="h-4 w-4" /> التاريخ <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className="rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-white" /></label> : <label className="flex items-center gap-2 text-sm text-slate-300"><CalendarDays className="h-4 w-4" /> الشهر <input type="month" value={month} max={today.slice(0, 7)} onChange={(e) => setMonth(e.target.value)} className="rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-white" /></label>}
    </div>
    <div className="attendance-print space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="card rounded-2xl p-4"><div className="flex items-center gap-2 text-sm text-slate-400"><Users className="h-4 w-4" /> مجموع المدرسين والموظفين</div><div className="mt-2 text-3xl font-bold">{data.teachers.length + employees.length}</div></div>
        <div className="card rounded-2xl p-4"><div className="flex items-center gap-2 text-sm text-slate-400"><CheckCircle2 className="h-4 w-4 text-emerald-400" /> {mode === 'day' ? 'الحضور المسجل' : 'إجمالي التوقيعات'}</div><div className="mt-2 text-3xl font-bold text-emerald-400">{presentCount}</div></div>
        <div className="card rounded-2xl p-4"><div className="flex items-center gap-2 text-sm text-slate-400"><Clock3 className="h-4 w-4" /> {mode === 'day' ? 'لم يسجلوا الحضور' : 'أيام التقرير'}</div><div className="mt-2 text-3xl font-bold">{mode === 'day' ? Math.max(0, data.teachers.length + employees.length - presentCount) : new Set(records.map((r) => r.attendance_date)).size}</div></div>
      </div>
      <div className="card overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 p-4"><div><h2 className="font-bold">{mode === 'day' ? `سجل حضور ${dateLabel(date)}` : `التقرير الشهري — ${month}`}</h2><p className="text-xs text-slate-400">{data.settings.school_name || data.me?.school.name}</p></div><span className="text-xs text-slate-400">{mode === 'day' ? 'التوقيع مرة واحدة لكل مدرس باليوم' : 'عدد أيام الحضور المسجلة لكل مدرس'}</span></div>
        {loading ? <div className="p-10 text-center text-slate-400">جارٍ تحميل سجل الحضور...</div> : mode === 'day' ? <div className="overflow-x-auto"><table className="w-full text-right text-sm"><thead className="bg-slate-900/70 text-slate-300"><tr><th className="p-3">#</th><th className="p-3">اسم المدرس</th><th className="p-3">وقت التوقيع</th><th className="p-3">الحالة</th><th className="p-3">التوقيع</th><th className="no-print p-3">الإجراء</th></tr></thead><tbody>{data.teachers.map((teacher, index) => { const record = signedByTeacher.get(teacher.id); return <tr key={teacher.id} className="border-t border-slate-700"><td className="p-3">{index + 1}</td><td className="p-3 font-semibold">{teacher.name}</td><td className="p-3">{record ? timeLabel(record.signed_at) : '—'}</td><td className="p-3">{record ? <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-emerald-300">تم التوقيع</span> : <span className="rounded-full bg-rose-500/15 px-3 py-1 text-rose-300">لم يوقّع</span>}</td><td className="p-2">{record?.signature_data ? <img src={record.signature_data} alt={`توقيع ${teacher.name}`} className="h-10 w-28 rounded bg-white object-contain" loading="lazy" /> : '—'}</td><td className="no-print p-3">{record ? <span className="text-xs text-emerald-300">مسجل ✓</span> : selectedDayIsToday ? <button type="button" onClick={() => openSign(teacher.id)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white"><PenLine className="h-3.5 w-3.5" /> توقيع الحضور</button> : '—'}</td></tr>; })}</tbody></table>{data.teachers.length === 0 && <p className="p-8 text-center text-slate-400">ماكو مدرسين مسجلين بهذه المدرسة.</p>}</div> : <div className="overflow-x-auto"><table className="w-full text-right text-sm"><thead className="bg-slate-900/70 text-slate-300"><tr><th className="p-3">#</th><th className="p-3">اسم المدرس</th><th className="p-3">أيام الحضور</th><th className="p-3">تواريخ التوقيع</th></tr></thead><tbody>{data.teachers.map((teacher, index) => { const own = records.filter((r) => r.teacher_id === teacher.id).sort((a,b) => a.attendance_date.localeCompare(b.attendance_date)); return <tr key={teacher.id} className="border-t border-slate-700"><td className="p-3">{index + 1}</td><td className="p-3 font-semibold">{teacher.name}</td><td className="p-3 font-bold text-emerald-400">{monthlyCounts.get(teacher.id) || 0}</td><td className="p-3 text-xs text-slate-300">{own.map((r) => `${r.attendance_date} (${timeLabel(r.signed_at)})`).join('، ') || 'لا يوجد حضور مسجل'}</td></tr>; })}</tbody></table></div>}
      </div>
      <div className="card overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700 p-4">
          <div><h2 className="font-bold">توقيع حضور الموظفين</h2><p className="text-xs text-slate-400">قائمة مستقلة عن المدرسين والجداول الدراسية</p></div>
          <div className="no-print flex flex-wrap gap-2"><input value={employeeName} onChange={(e) => setEmployeeName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void addEmployee(); }} placeholder="اسم الموظف" maxLength={120} className="rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-white" /><button type="button" disabled={addingEmployee || employeeName.trim().length < 2} onClick={() => void addEmployee()} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{addingEmployee ? 'جارٍ الإضافة...' : 'إضافة موظف'}</button></div>
        </div>
        {mode === 'day' ? <div className="overflow-x-auto"><table className="w-full text-right text-sm"><thead className="bg-slate-900/70 text-slate-300"><tr><th className="p-3">#</th><th className="p-3">اسم الموظف</th><th className="p-3">وقت التوقيع</th><th className="p-3">الحالة</th><th className="p-3">التوقيع</th><th className="no-print p-3">الإجراء</th></tr></thead><tbody>{employees.map((employee, index) => { const record = signedByEmployee.get(employee.id); return <tr key={employee.id} className="border-t border-slate-700"><td className="p-3">{index + 1}</td><td className="p-3 font-semibold">{employee.name}</td><td className="p-3">{record ? timeLabel(record.signed_at) : '—'}</td><td className="p-3">{record ? <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-emerald-300">تم التوقيع</span> : <span className="rounded-full bg-rose-500/15 px-3 py-1 text-rose-300">لم يوقّع</span>}</td><td className="p-2">{record?.signature_data ? <img src={record.signature_data} alt={`توقيع ${employee.name}`} className="h-10 w-28 rounded bg-white object-contain" loading="lazy" /> : '—'}</td><td className="no-print p-3">{record ? <span className="text-xs text-emerald-300">مسجل ✓</span> : selectedDayIsToday ? <button type="button" onClick={() => openSign(employee.id, true)} className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white"><PenLine className="h-3.5 w-3.5" /> توقيع الحضور</button> : '—'}</td></tr>; })}</tbody></table>{employees.length === 0 && <p className="p-8 text-center text-slate-400">ماكو موظفين مضافين. المدير يگدر يضيفهم من الحقل أعلاه.</p>}</div> : <div className="overflow-x-auto"><table className="w-full text-right text-sm"><thead className="bg-slate-900/70 text-slate-300"><tr><th className="p-3">#</th><th className="p-3">اسم الموظف</th><th className="p-3">أيام الحضور</th><th className="p-3">تواريخ التوقيع</th></tr></thead><tbody>{employees.map((employee, index) => { const own = employeeRecords.filter((r) => r.employee_id === employee.id).sort((a,b) => a.attendance_date.localeCompare(b.attendance_date)); return <tr key={employee.id} className="border-t border-slate-700"><td className="p-3">{index + 1}</td><td className="p-3 font-semibold">{employee.name}</td><td className="p-3 font-bold text-emerald-400">{employeeMonthlyCounts.get(employee.id) || 0}</td><td className="p-3 text-xs text-slate-300">{own.map((r) => `${r.attendance_date} (${timeLabel(r.signed_at)})`).join('، ') || 'لا يوجد حضور مسجل'}</td></tr>; })}</tbody></table>{employees.length === 0 && <p className="p-8 text-center text-slate-400">ماكو موظفين مضافين حالياً.</p>}</div>}
      </div>
    </div>
    {showSign && <div className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-3" onPointerDown={(e) => { if (e.target === e.currentTarget) setShowSign(false); }}><div className="w-full max-w-xl rounded-2xl border border-slate-600 bg-slate-900 p-5 shadow-2xl"><div className="mb-4 flex items-center justify-between"><div><h2 className="text-xl font-bold">توقيع إثبات الحضور</h2><p className="mt-1 text-sm text-slate-400">{selectedIsEmployee ? employees.find((e) => e.id === selectedTeacher)?.name : data.teachers.find((t) => t.id === selectedTeacher)?.name}</p></div><button type="button" onClick={() => setShowSign(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-800"><X className="h-5 w-5" /></button></div><SignaturePad onChange={setSignature} /><div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setShowSign(false)} className="rounded-xl bg-slate-700 px-4 py-2">إلغاء</button><button type="button" disabled={!signature || saving} onClick={() => void submitSignature()} className="rounded-xl bg-emerald-600 px-5 py-2 font-bold text-white disabled:opacity-50">{saving ? 'جارٍ الحفظ...' : 'تأكيد الحضور'}</button></div></div></div>}
  </div>;
}
