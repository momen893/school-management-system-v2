import { useMemo, useState } from 'react';
import { Download, FileDown, Printer } from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { buildMonthlyGradesHtml, MONTHLY_GRADES_TITLE } from '../lib/monthlyGrades';
import { downloadMonthlyGradesWord } from '../lib/monthlyGradesDoc';
import { downloadPdf, printHtml } from '../lib/print';

export default function MonthlyGrades() {
  const html = useMemo(() => buildMonthlyGradesHtml(), []);
  const toast = useToast();
  const [pdfBusy, setPdfBusy] = useState(false);

  const downloadWord = () => {
    try {
      downloadMonthlyGradesWord();
      toast('تم تنزيل ملف قائمة الدرجات الشهرية (Word)', 'success');
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'تعذر تنزيل ملف Word', 'error');
    }
  };

  const downloadAsPdf = async () => {
    setPdfBusy(true);
    try {
      await downloadPdf(html, 'قائمة الدرجات الشهرية.pdf');
      toast('تم تنزيل ملف قائمة الدرجات الشهرية (PDF)', 'success');
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'تعذر تنزيل ملف PDF', 'error');
    } finally {
      setPdfBusy(false);
    }
  };

  const print = () => {
    printHtml(html).catch((e: unknown) =>
      toast(e instanceof Error ? e.message : 'تعذر الطباعة', 'error'),
    );
  };

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold mb-2">قائمة الدرجات الشهرية</h1>
        <p className="text-slate-400">{MONTHLY_GRADES_TITLE} — 3 صفحات A4 مطابقة للنموذج المعتمد</p>
      </div>

      <div className="card card-static rounded-2xl p-5 sm:p-6 mb-6">
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={downloadWord} className="btn-primary px-5 py-3 rounded-xl text-white font-semibold flex items-center gap-2">
            <Download className="w-5 h-5" /> تنزيل Word
          </button>
          <button type="button" disabled={pdfBusy} onClick={downloadAsPdf} className="px-5 py-3 rounded-xl bg-slate-700 hover:bg-slate-600 font-semibold flex items-center gap-2 transition disabled:opacity-50">
            <FileDown className="w-5 h-5" /> {pdfBusy ? 'جارٍ التجهيز...' : 'تنزيل PDF'}
          </button>
          <button type="button" onClick={print} className="px-5 py-3 rounded-xl bg-slate-700 hover:bg-slate-600 font-semibold flex items-center gap-2 transition">
            <Printer className="w-5 h-5" /> طباعة
          </button>
        </div>
      </div>

      <div className="card card-static rounded-2xl p-3 sm:p-5 overflow-x-auto">
        <iframe
          title="معاينة قائمة الدرجات الشهرية"
          srcDoc={html}
          className="w-full h-[900px] bg-slate-200 rounded-xl border-0"
        />
      </div>
    </div>
  );
}
