import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarDays, CheckCircle2, Database, Loader2, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { DAYS } from '../lib/constants';
import type { Conflict } from '../lib/types';

interface ScanResult {
  scanned_at: string;
  total_entries: number;
  conflicts: Conflict[];
}

export default function Conflicts() {
  const { data, reload, can } = useData();
  const toast = useToast();
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [teacherF, setTeacherF] = useState('');
  const [dayF, setDayF] = useState('');

  const run = async (manual = false) => {
    setLoading(true);
    setError(null);
    try {
      const r = await api<ScanResult>('/api/conflicts', { method: manual ? 'POST' : 'GET' });
      setScan(r);
      if (manual) toast(r.conflicts.length ? `تم اكتشاف ${r.conflicts.length} تعارض` : 'اكتمل الفحص: لا توجد تعارضات', r.conflicts.length ? 'warning' : 'success');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    run(false);
  }, [data.entries.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(
    () => (scan?.conflicts || []).filter((c) => (!teacherF || c.teacher_id === teacherF) && (!dayF || c.day === dayF)),
    [scan, teacherF, dayF],
  );
  const teachersAffected = new Set((scan?.conflicts || []).map((c) => c.teacher_id));

  const removeEntry = async (id: number | null, label: string) => {
    if (!id) return;
    if (!confirm(`حذف حصة ${label} لحل التعارض؟`)) return;
    try {
      await api('/api/schedule', { method: 'DELETE', body: { id } });
      toast('تم حذف الحصة وحل التعارض', 'success');
      await reload();
      await run(false);
    } catch (e: any) {
      toast(e.message, 'error');
    }
  };

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold mb-2">تعارضات المدرسين</h1>
          <p className="text-slate-400">فحص شامل لجميع الجداول المحفوظة في قاعدة البيانات لاكتشاف أي مدرس مُسند لأكثر من شعبة في اليوم والحصة نفسيهما</p>
        </div>
        <button type="button" onClick={() => run(true)} disabled={loading} className="btn-primary px-5 py-3 rounded-xl text-white font-semibold flex items-center gap-2 disabled:opacity-60 whitespace-nowrap">
          {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <RefreshCw className="w-5 h-5" />} فحص جميع الجداول الآن
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="card card-static rounded-2xl p-5 flex items-center gap-4">
          <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${scan?.conflicts.length ? 'bg-red-500/20 text-red-400' : 'bg-emerald-500/20 text-emerald-400'}`}>
            {scan?.conflicts.length ? <AlertTriangle className="w-6 h-6" /> : <ShieldCheck className="w-6 h-6" />}
          </div>
          <div><p className="text-2xl font-bold">{scan?.conflicts.length ?? '—'}</p><p className="text-sm text-slate-400">تعارض مكتشَف</p></div>
        </div>
        <div className="card card-static rounded-2xl p-5 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl flex items-center justify-center bg-blue-500/20 text-blue-400"><CalendarDays className="w-6 h-6" /></div>
          <div><p className="text-2xl font-bold">{teachersAffected.size}</p><p className="text-sm text-slate-400">مدرس لديه تعارض</p></div>
        </div>
        <div className="card card-static rounded-2xl p-5 flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl flex items-center justify-center bg-cyan-500/20 text-cyan-400"><Database className="w-6 h-6" /></div>
          <div>
            <p className="text-2xl font-bold">{scan?.total_entries ?? '—'}</p>
            <p className="text-sm text-slate-400">حصة تم فحصها {scan && <span className="text-xs">• {new Date(scan.scanned_at).toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>}</p>
          </div>
        </div>
      </div>

      <div className="card card-static rounded-2xl p-4 mb-6 flex flex-wrap gap-3">
        <select className="form-input form-select w-full sm:w-64" value={teacherF} onChange={(e) => setTeacherF(e.target.value)} aria-label="تصفية حسب المدرس">
          <option value="">كل المدرسين</option>
          {data.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select className="form-input form-select w-full sm:w-48" value={dayF} onChange={(e) => setDayF(e.target.value)} aria-label="تصفية حسب اليوم">
          <option value="">كل الأيام</option>
          {DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>

      {error && <div className="conflict-box mb-6"><AlertTriangle className="w-5 h-5" /> {error}</div>}

      {loading && !scan ? (
        <div className="card card-static rounded-2xl p-10 text-center text-slate-400"><Loader2 className="w-8 h-8 animate-spin mx-auto mb-2" /> جارٍ فحص الجداول...</div>
      ) : list.length === 0 ? (
        <div className="card card-static rounded-2xl p-10 text-center">
          <CheckCircle2 className="w-14 h-14 text-emerald-400 mx-auto mb-3" />
          <p className="text-lg font-bold mb-1">لا توجد تعارضات{teacherF || dayF ? ' مطابقة للتصفية' : ''}</p>
          <p className="text-slate-400 text-sm">جميع المدرسين مُسندون لشعبة واحدة فقط في كل يوم وحصة.</p>
        </div>
      ) : (
        <div className="table-container">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>المدرس</th>
                <th>اليوم</th>
                <th>رقم الحصة</th>
                <th>الصف والشعبة الأولى</th>
                <th>الصف والشعبة الثانية</th>
                <th>سبب التعارض</th>
                <th>المعالجة</th>
              </tr>
            </thead>
            <tbody>
              {list.map((c, i) => (
                <tr key={`${c.first_entry_id}-${c.second_entry_id}`}>
                  <td className="text-slate-400">{i + 1}</td>
                  <td><Link to={`/teachers/${encodeURIComponent(c.teacher_id)}`} className="font-medium hover:text-emerald-300">{c.teacher_name}</Link></td>
                  <td>{c.day}</td>
                  <td><span className="badge badge-warning">الحصة {c.period}</span></td>
                  <td><Link to={`/schedule?class=${encodeURIComponent(c.first_class_id)}`} className="hover:text-emerald-300">{c.first_class_name}</Link></td>
                  <td><Link to={`/schedule?class=${encodeURIComponent(c.second_class_id)}`} className="hover:text-emerald-300">{c.second_class_name}</Link></td>
                  <td className="text-red-300 text-sm max-w-xs" style={{ whiteSpace: 'normal' }}>{c.reason}</td>
                  <td>
                    <div className="flex flex-col gap-1">
                      {can('manage_schedule') ? <><button type="button" onClick={() => removeEntry(c.first_entry_id, c.first_class_name)} className="text-xs px-2 py-1 rounded-md bg-slate-700 hover:bg-red-600/70 flex items-center gap-1 whitespace-nowrap"><Trash2 className="w-3 h-3" /> حذف حصة الأولى</button>
                      <button type="button" onClick={() => removeEntry(c.second_entry_id, c.second_class_name)} className="text-xs px-2 py-1 rounded-md bg-slate-700 hover:bg-red-600/70 flex items-center gap-1 whitespace-nowrap"><Trash2 className="w-3 h-3" /> حذف حصة الثانية</button></> : <span className="text-xs text-slate-500">عرض فقط</span>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card card-static rounded-2xl p-5 mt-6 text-sm text-slate-400 leading-relaxed">
        <p className="font-semibold text-slate-200 mb-2 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-emerald-400" /> كيف يعمل منع التعارض؟</p>
        <ul className="list-disc pr-5 space-y-1">
          <li>عند إضافة حصة أو تغيير المدرس أو اليوم أو رقم الحصة يُفحص الإسناد فوراً مقابل جميع الصفوف والشعب.</li>
          <li>يُعاد التحقق في الخادم من قاعدة البيانات الفعلية قبل الحفظ وبعده، ويُرفض أي حفظ متعارض حتى لو تم تجاوز الواجهة.</li>
          <li>يُسمح بإسناد المدرس لعدة صفوف في أوقات مختلفة، وهذه الصفحة تكشف أي تعارضات سابقة موجودة في البيانات.</li>
        </ul>
      </div>
    </div>
  );
}
