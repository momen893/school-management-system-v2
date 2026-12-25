import { useEffect, useMemo, useState } from 'react';
import { Download, FileDown, Printer, Plus, Save, Trash2 } from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { buildMonthlyGradesHtml, MONTHLY_GRADES_HEADERS, MONTHLY_GRADES_TITLE, type MonthlyGradeStudent } from '../lib/monthlyGrades';
import { downloadPdf, printHtml } from '../lib/print';

const STORAGE_KEY = 'monthly_grades_data';
const emptyStudent = (): MonthlyGradeStudent => ({ id: crypto.randomUUID(), name: '', grades: Array(15).fill('') });

export default function MonthlyGrades() {
  const toast = useToast();
  const [students, setStudents] = useState<MonthlyGradeStudent[]>([]);
  const [subtitle, setSubtitle] = useState('معلم المادة : ____________________     المادة : ____________________     الصف والشعبة : ____________________');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    let active = true;
    api<Record<string, unknown>>('/api/settings')
      .then((settings) => {
        if (!active) return;
        const saved = settings[STORAGE_KEY];
        if (typeof saved === 'string') {
          try {
            const parsed = JSON.parse(saved);
            if (Array.isArray(parsed.students)) setStudents(parsed.students.map((s: any) => ({
              id: String(s.id || crypto.randomUUID()),
              name: String(s.name || ''),
              grades: Array.from({ length: 15 }, (_, i) => String(s.grades?.[i] ?? '')),
            })));
            if (typeof parsed.subtitle === 'string') setSubtitle(parsed.subtitle);
          } catch { toast('تعذر قراءة البيانات المحفوظة للقائمة', 'error'); }
        }
      })
      .catch((e: unknown) => toast(e instanceof Error ? e.message : 'تعذر تحميل قائمة الدرجات', 'error'))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const updateStudent = (id: string, patch: Partial<MonthlyGradeStudent>) => {
    setStudents(current => current.map(s => s.id === id ? { ...s, ...patch } : s));
    setDirty(true);
  };
  const updateGrade = (id: string, index: number, value: string) => {
    setStudents(current => current.map(s => s.id === id ? { ...s, grades: s.grades.map((g, i) => i === index ? value : g) } : s));
    setDirty(true);
  };
  const addStudent = () => { setStudents(current => [...current, emptyStudent()]); setDirty(true); };
  const deleteStudent = (id: string) => { setStudents(current => current.filter(s => s.id !== id)); setDirty(true); };

  const save = async () => {
    setSaving(true);
    try {
      await api('/api/settings', { method: 'PUT', body: { [STORAGE_KEY]: JSON.stringify({ students, subtitle }) } });
      setDirty(false);
      toast('تم حفظ الأسماء والدرجات بنجاح', 'success');
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'تعذر حفظ قائمة الدرجات', 'error');
    } finally { setSaving(false); }
  };

  const html = useMemo(() => buildMonthlyGradesHtml(students, subtitle), [students, subtitle]);
  const downloadWord = () => {
    const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'قائمة-الدرجات-الشهرية.doc'; a.click();
    URL.revokeObjectURL(url);
    toast('تم تجهيز ملف Word', 'success');
  };
  const downloadAsPdf = async () => {
    setPdfBusy(true);
    try { await downloadPdf(html, 'قائمة الدرجات الشهرية.pdf'); toast('تم تنزيل ملف PDF', 'success'); }
    catch (e: unknown) { toast(e instanceof Error ? e.message : 'تعذر تنزيل ملف PDF', 'error'); }
    finally { setPdfBusy(false); }
  };
  const print = () => printHtml(html).catch((e: unknown) => toast(e instanceof Error ? e.message : 'تعذر الطباعة', 'error'));

  return (
    <div dir="rtl">
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold mb-2">قائمة الدرجات الشهرية</h1>
        <p className="text-slate-400">{MONTHLY_GRADES_TITLE} — جدول قابل للتحرير والحفظ</p>
      </div>

      <div className="card card-static rounded-2xl p-4 sm:p-5 mb-5">
        <label className="block text-sm font-semibold mb-2">معلومات القائمة</label>
        <input value={subtitle} onChange={e => { setSubtitle(e.target.value); setDirty(true); }} className="w-full rounded-xl border border-slate-600 bg-slate-900/60 px-3 py-3 text-white outline-none focus:border-blue-500" placeholder="المعلم، المادة، الصف والشعبة" />
        <div className="flex flex-wrap gap-2 mt-4">
          <button type="button" onClick={addStudent} className="btn-primary px-4 py-3 rounded-xl text-white font-semibold flex items-center gap-2"><Plus className="w-5 h-5" /> إضافة تلميذ</button>
          <button type="button" onClick={save} disabled={saving || loading || !dirty} className="px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center gap-2 disabled:opacity-50"><Save className="w-5 h-5" /> {saving ? 'جارٍ الحفظ...' : 'حفظ التغييرات'}</button>
          <button type="button" onClick={downloadWord} className="px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-2"><Download className="w-5 h-5" /> تنزيل Word</button>
          <button type="button" disabled={pdfBusy} onClick={downloadAsPdf} className="px-4 py-3 rounded-xl bg-slate-700 hover:bg-slate-600 font-semibold flex items-center gap-2 disabled:opacity-50"><FileDown className="w-5 h-5" /> {pdfBusy ? 'جارٍ التجهيز...' : 'تنزيل PDF'}</button>
          <button type="button" onClick={print} className="px-4 py-3 rounded-xl bg-slate-700 hover:bg-slate-600 font-semibold flex items-center gap-2"><Printer className="w-5 h-5" /> طباعة</button>
        </div>
        <p className="text-xs text-slate-400 mt-3">القائمة تبدأ فارغة. أضف أسماء التلاميذ ودرجاتهم، ثم اضغط «حفظ التغييرات» حتى تبقى محفوظة بحساب المدرسة.</p>
        {dirty && <p className="text-sm text-amber-300 mt-2">توجد تغييرات غير محفوظة.</p>}
      </div>

      <div className="card card-static rounded-2xl p-3 sm:p-5 overflow-x-auto">
        {loading ? <div className="p-8 text-center text-slate-400">جارٍ تحميل البيانات...</div> : students.length === 0 ? (
          <div className="p-10 text-center text-slate-400">ماكو أسماء بالجدول حالياً. اضغط «إضافة تلميذ» حتى تبدي.</div>
        ) : (
          <table className="min-w-[1200px] w-full border-collapse bg-white text-black text-center" dir="rtl">
            <thead><tr>{MONTHLY_GRADES_HEADERS.map((h, i) => <th key={h} className="border border-black bg-[#D9D9D9] p-1 text-xs font-bold" style={{ minWidth: i === 0 ? 42 : i === 1 ? 180 : 62, height: 118, background: i === 6 ? '#FBD4B4' : i === 7 ? '#F2DBDB' : '#D9D9D9' }}><span className={i > 1 ? '[writing-mode:vertical-rl] rotate-180 inline-block' : ''}>{h}</span></th>)}</tr></thead>
            <tbody>{students.map((s, index) => (
              <tr key={s.id} className="bg-white">
                <td className="border border-black bg-[#F2F2F2] p-1 font-bold">{index + 1}</td>
                <td className="border border-black p-1"><div className="flex items-center gap-1"><input value={s.name} onChange={e => updateStudent(s.id, { name: e.target.value })} placeholder="اسم التلميذ" className="w-full min-w-0 bg-transparent text-right outline-none text-sm p-1" /><button type="button" title="حذف التلميذ" onClick={() => deleteStudent(s.id)} className="text-red-600 hover:bg-red-50 rounded p-1"><Trash2 className="w-4 h-4" /></button></div></td>
                {s.grades.map((g, i) => <td key={i} className="border border-black p-0" style={{ background: i === 4 ? '#FBD4B4' : i === 5 ? '#F2DBDB' : i === 9 || i === 12 ? '#F2F2F2' : '#fff' }}><input value={g} onChange={e => updateGrade(s.id, i, e.target.value)} inputMode="decimal" aria-label={MONTHLY_GRADES_HEADERS[i + 2]} className="w-full h-10 min-w-[48px] bg-transparent text-center text-sm outline-none focus:bg-blue-50" /></td>)}
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}
