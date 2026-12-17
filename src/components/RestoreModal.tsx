import { useRef, useState } from 'react';
import { FileJson, Upload } from 'lucide-react';
import Modal from './Modal';
import { restoreBackup, type RestoreResult } from '../lib/backup';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';

export default function RestoreModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { reload } = useData();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RestoreResult | null>(null);

  const close = () => {
    setFile(null);
    setResult(null);
    setError(null);
    onClose();
  };

  const submit = async () => {
    if (!file) return setError('يرجى اختيار ملف النسخة الاحتياطية (JSON)');
    if (mode === 'replace' && !confirm('سيتم استبدال جميع البيانات الحالية بمحتوى النسخة. هل أنت متأكد؟')) return;
    setBusy(true);
    setError(null);
    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error('الملف ليس بصيغة JSON صحيحة');
      }
      const r = await restoreBackup(parsed, mode);
      setResult(r);
      await reload();
      toast('تمت استعادة البيانات بنجاح', 'success');
    } catch (e: any) {
      setError(e.message);
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={close} title="استعادة البيانات من نسخة احتياطية" maxWidth={520}>
      <div className="p-5 sm:p-6 space-y-4">
        {result ? (
          <div className="space-y-3">
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
              <p className="font-bold text-emerald-300 mb-2">تمت الاستعادة ({result.mode === 'replace' ? 'استبدال كامل' : 'دمج'})</p>
              <p className="text-sm text-slate-300">{result.teachers} مدرس • {result.classes} شعبة • {result.entries} حصة</p>
            </div>
            {result.skipped.length > 0 && (
              <div className="conflict-box flex-col items-stretch">
                <p className="font-bold">رُفضت {result.skipped.length} حصة متعارضة ولم تُحفظ:</p>
                <ul className="text-sm list-disc pr-5 max-h-40 overflow-y-auto">
                  {result.skipped.map((s, i) => <li key={i}>{s}</li>)}
                </ul>
              </div>
            )}
            <button type="button" onClick={close} className="btn-primary w-full py-3 rounded-xl text-white font-semibold">تم</button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => input.current?.click()}
              className="w-full border-2 border-dashed border-slate-600 hover:border-emerald-500 rounded-xl p-6 flex flex-col items-center gap-2 transition"
            >
              {file ? <FileJson className="w-8 h-8 text-emerald-400" /> : <Upload className="w-8 h-8 text-slate-400" />}
              <span className="font-medium">{file ? file.name : 'اختر ملف النسخة الاحتياطية (.json)'}</span>
              <span className="text-xs text-slate-400">يدعم نسخ هذا النظام ونسخ الإصدار السابق (التخزين المحلي)</span>
            </button>
            <input ref={input} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] || null); setError(null); }} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(['merge', 'replace'] as const).map((m) => (
                <label key={m} className={`p-3 rounded-xl border cursor-pointer transition ${mode === m ? 'border-emerald-500 bg-emerald-500/10' : 'border-slate-600 hover:border-slate-500'}`}>
                  <input type="radio" className="hidden" checked={mode === m} onChange={() => setMode(m)} />
                  <p className="font-semibold">{m === 'merge' ? 'دمج مع البيانات الحالية' : 'استبدال كامل'}</p>
                  <p className="text-xs text-slate-400 mt-1">{m === 'merge' ? 'يحتفظ بالبيانات الحالية ويضيف/يحدّث ما في النسخة (موصى به)' : 'يحذف البيانات الحالية ويستبدلها بالنسخة'}</p>
                </label>
              ))}
            </div>
            <p className="text-xs text-slate-400">يتم فحص كل حصة مستعادة؛ الحصص التي تسبب تعارضاً في مواعيد المدرسين تُرفض ويُعرض بيانها.</p>
            {error && <p className="text-sm text-red-400">{error}</p>}
            <div className="flex gap-3">
              <button type="button" disabled={busy} onClick={submit} className="btn-primary flex-1 py-3 rounded-xl text-white font-semibold disabled:opacity-60">{busy ? 'جارٍ الاستعادة...' : 'استعادة'}</button>
              <button type="button" onClick={close} className="flex-1 py-3 rounded-xl bg-slate-600 hover:bg-slate-500 text-white font-semibold transition">إلغاء</button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
