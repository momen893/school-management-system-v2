import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ClipboardList, Plus, Search, Pencil, Trash2, Users, UserRound, CalendarDays, X } from 'lucide-react';
import { api } from '../lib/api';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';

type AttendanceRecord = {
  id: string; type: 'teacher' | 'student'; person_name: string; date: string;
  grade?: string; section?: string; subject?: string; reason?: string; notes?: string;
  created_at?: string; updated_at?: string;
};
type Draft = Omit<AttendanceRecord, 'id' | 'created_at' | 'updated_at'>;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const fresh = (type: 'teacher' | 'student' = 'teacher'): Draft => ({ type, person_name: '', date: today(), grade: '', section: '', subject: '', reason: '', notes: '' });
const dateLabel = (value: string) => { const [y,m,d] = value.split('-'); return `${d}/${m}/${y}`; };

export default function Attendance() {
  const { isPrincipal, data } = useData();
  const toast = useToast();
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [type, setType] = useState<'teacher' | 'student'>('teacher');
  const [draft, setDraft] = useState<Draft>(fresh());
  const [editing, setEditing] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterDate, setFilterDate] = useState('');

  const load = async () => {
    try { setRecords(await api<AttendanceRecord[]>('/api/attendance')); }
    catch (e: any) { toast(e.message || 'تعذر تحميل سجل الغيابات', 'error'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => records.filter(r => r.type === type &&
    (!search || r.person_name.toLowerCase().includes(search.toLowerCase()) || (r.grade || '').includes(search)) &&
    (!filterDate || r.date === filterDate)), [records, type, search, filterDate]);

  const changeType = (next: 'teacher' | 'student') => { setType(next); setDraft(fresh(next)); setEditing(null); };
  const reset = () => { setDraft(fresh(type)); setEditing(null); };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isPrincipal) return;
    setSaving(true);
    try {
      if (editing) await api('/api/attendance', { method: 'PUT', body: { ...draft, id: editing } });
      else await api('/api/attendance', { method: 'POST', body: draft });
      toast(editing ? 'تم تحديث سجل الغياب' : 'تم تسجيل الغياب بنجاح', 'success');
      reset(); await load();
    } catch (err: any) { toast(err.message || 'تعذر حفظ السجل', 'error'); }
    finally { setSaving(false); }
  };
  const edit = (record: AttendanceRecord) => { setType(record.type); setDraft({ type: record.type, person_name: record.person_name, date: record.date, grade: record.grade || '', section: record.section || '', subject: record.subject || '', reason: record.reason || '', notes: record.notes || '' }); setEditing(record.id); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const remove = async (record: AttendanceRecord) => {
    if (!confirm(`تحذف سجل غياب ${record.person_name}؟`)) return;
    try { await api('/api/attendance', { method: 'DELETE', body: { id: record.id } }); toast('تم حذف السجل', 'success'); await load(); }
    catch (e: any) { toast(e.message || 'تعذر حذف السجل', 'error'); }
  };
  const totalToday = records.filter(r => r.date === today()).length;

  return <div>
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-7">
      <div><h1 className="text-2xl sm:text-3xl font-bold mb-2 flex items-center gap-3"><ClipboardList className="w-8 h-8 text-orange-400" /> سجل الغيابات</h1><p className="text-slate-400">تسجيل ومتابعة غياب المدرسين والطلاب</p></div>
      <div className="flex gap-3"><div className="card card-static rounded-xl px-4 py-3"><div className="text-xs text-slate-400">إجمالي السجلات</div><div className="text-2xl font-bold">{records.length}</div></div><div className="card card-static rounded-xl px-4 py-3"><div className="text-xs text-slate-400">غيابات اليوم</div><div className="text-2xl font-bold text-orange-400">{totalToday}</div></div></div>
    </div>

    <div className="flex gap-2 mb-6">
      <button type="button" onClick={() => changeType('teacher')} className={`flex-1 sm:flex-none px-5 py-3 rounded-xl font-semibold flex items-center justify-center gap-2 ${type === 'teacher' ? 'bg-blue-500 text-white' : 'bg-slate-800 text-slate-300'}`}><Users className="w-5 h-5" /> غياب المدرسين</button>
      <button type="button" onClick={() => changeType('student')} className={`flex-1 sm:flex-none px-5 py-3 rounded-xl font-semibold flex items-center justify-center gap-2 ${type === 'student' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'}`}><UserRound className="w-5 h-5" /> غياب الطلاب</button>
    </div>

    {isPrincipal && <form onSubmit={submit} className="card card-static rounded-2xl p-5 mb-6">
      <div className="flex items-center justify-between mb-5"><h2 className="font-bold text-lg">{editing ? 'تعديل سجل الغياب' : `تسجيل غياب ${type === 'teacher' ? 'مدرس' : 'طالب'}`}</h2>{editing && <button type="button" onClick={reset} className="text-slate-400 hover:text-white flex items-center gap-1"><X className="w-4 h-4" /> إلغاء التعديل</button>}</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <label className="text-sm text-slate-300">الاسم *<input required minLength={2} className="form-input mt-2" placeholder={type === 'teacher' ? 'اسم المدرس' : 'اسم الطالب'} value={draft.person_name} onChange={e => setDraft({ ...draft, person_name: e.target.value })} /></label>
        <label className="text-sm text-slate-300">التاريخ *<input required type="date" className="form-input mt-2" value={draft.date} onChange={e => setDraft({ ...draft, date: e.target.value })} /></label>
        {type === 'student' ? <><label className="text-sm text-slate-300">الصف *<select required className="form-input form-select mt-2" value={draft.grade} onChange={e => setDraft({ ...draft, grade: e.target.value })}><option value="">اختر الصف</option>{['الأول','الثاني','الثالث','الرابع','الخامس','السادس'].map(g => <option key={g}>{g}</option>)}</select></label><label className="text-sm text-slate-300">الشعبة<select className="form-input form-select mt-2" value={draft.section} onChange={e => setDraft({ ...draft, section: e.target.value })}><option value="">غير محددة</option><option value="ألف">ألف</option><option value="باء">باء</option></select></label></> : <label className="text-sm text-slate-300">المادة (اختياري)<input className="form-input mt-2" placeholder="اسم المادة" value={draft.subject} onChange={e => setDraft({ ...draft, subject: e.target.value })} /></label>}
        <label className="text-sm text-slate-300">سبب الغياب (اختياري)<input className="form-input mt-2" placeholder="مثلاً: مرض أو ظرف خاص" value={draft.reason} onChange={e => setDraft({ ...draft, reason: e.target.value })} /></label>
        <label className="text-sm text-slate-300 sm:col-span-2">ملاحظات<input className="form-input mt-2" placeholder="ملاحظات إضافية" value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })} /></label>
      </div>
      <div className="flex justify-end mt-5"><button disabled={saving} className="btn-primary px-6 py-3 rounded-xl text-white font-semibold flex items-center gap-2 disabled:opacity-50" type="submit"><Plus className="w-5 h-5" />{saving ? 'جارٍ الحفظ...' : editing ? 'حفظ التعديلات' : 'تسجيل الغياب'}</button></div>
    </form>}

    {!isPrincipal && <div className="card card-static rounded-xl p-4 mb-6 text-sm text-slate-400">عرض السجلات متاح حسب صلاحيات الحساب. إضافة السجلات وتعديلها وحذفها متاحة لمدير المدرسة بعد تفعيل رمز المدير.</div>}

    <div className="card card-static rounded-2xl p-4 mb-4"><div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><div className="relative"><Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" /><input className="form-input pr-10" placeholder="بحث بالاسم أو الصف..." value={search} onChange={e => setSearch(e.target.value)} /></div><label className="relative"><CalendarDays className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" /><input type="date" className="form-input pr-10" value={filterDate} onChange={e => setFilterDate(e.target.value)} /></label></div></div>

    <div className="table-container"><table><thead><tr><th>الاسم</th><th>التاريخ</th><th>{type === 'teacher' ? 'المادة' : 'الصف والشعبة'}</th><th>سبب الغياب</th><th>ملاحظات</th>{isPrincipal && <th>الإجراءات</th>}</tr></thead><tbody>
      {loading ? <tr><td colSpan={isPrincipal ? 6 : 5} className="text-center py-8 text-slate-400">جارٍ تحميل السجلات...</td></tr> : filtered.length === 0 ? <tr><td colSpan={isPrincipal ? 6 : 5} className="text-center py-10 text-slate-400">ماكو سجلات غياب بهالقسم حالياً</td></tr> : filtered.map(r => <tr key={r.id}><td className="font-semibold">{r.person_name}</td><td dir="ltr" className="text-slate-300">{dateLabel(r.date)}</td><td>{type === 'teacher' ? r.subject || '—' : `الصف ${r.grade || '—'} ${r.section ? `/ ${r.section}` : ''}`}</td><td>{r.reason || '—'}</td><td>{r.notes || '—'}</td>{isPrincipal && <td><div className="flex gap-1"><button type="button" onClick={() => edit(r)} title="تعديل" className="p-2 rounded-lg hover:bg-slate-700"><Pencil className="w-4 h-4 text-amber-400" /></button><button type="button" onClick={() => remove(r)} title="حذف" className="p-2 rounded-lg hover:bg-slate-700"><Trash2 className="w-4 h-4 text-red-400" /></button></div></td>}</tr>)}
    </tbody></table></div>
  </div>;
}
