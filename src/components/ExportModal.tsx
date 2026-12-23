import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileText, Loader2, Printer, ZoomIn, ZoomOut } from 'lucide-react';
import Modal from './Modal';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { buildDocument, downloadPdf, printHtml, sheetCount, type SheetSpec } from '../lib/print';
import { downloadWord } from '../lib/word';

export default function ExportModal({
  open,
  onClose,
  specs,
  title,
  filename,
}: {
  open: boolean;
  onClose: () => void;
  specs: SheetSpec[];
  title: string;
  filename: string;
}) {
  const { data, schoolName, subjectLabel, subjectColor } = useData();
  const toast = useToast();
  const frame = useRef<HTMLIFrameElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);

  const html = useMemo(
    () => (open ? buildDocument(specs, { data, schoolName, subjectLabel, subjectColor }, title) : ''),
    [open, specs, data, schoolName, subjectLabel, subjectColor, title],
  );
  const pages = useMemo(() => sheetCount(html), [html]);
  const isUnified = specs.some((s) => s.kind === 'all-weekly');

  useEffect(() => {
    if (!open) return;
    const fit = () => {
      const w = wrap.current?.clientWidth || 800;
      setZoom(Math.min(1, Math.max(0.35, (w - 24) / 820)));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [open]);

  const applyZoom = () => {
    const doc = frame.current?.contentDocument;
    if (doc?.body) (doc.body.style as any).zoom = String(zoom);
  };
  useEffect(applyZoom, [zoom, html]);

  const onPdf = async () => {
    setBusy('جارٍ إنشاء PDF...');
    try {
      await downloadPdf(html, filename, (d, t) => setBusy(`جارٍ إنشاء PDF (${d}/${t})...`));
      toast(`تم تنزيل ملف PDF (${pages} صفحة)`, 'success');
    } catch (e: any) {
      console.error('[PDF] direct download failed:', e);
      try {
        toast('التنزيل المباشر ما اشتغل، فتحنا نافذة الطباعة — اختار «حفظ كـ PDF»', 'warning');
        await printHtml(html);
      } catch (e2: any) {
        console.error('[PDF] print fallback failed:', e2);
        toast('تعذر إنشاء ملف PDF: ' + (e2?.message || ''), 'error');
      }
    } finally {
      setBusy(null);
    }
  };

  const onWord = async () => {
    setBusy('جارٍ إنشاء Word...');
    try {
      await downloadWord(html, filename);
      toast(`تم تنزيل ملف Word (${pages} صفحة)`, 'success');
    } catch (e: any) {
      console.error(e);
      toast('تعذر إنشاء ملف Word: ' + (e?.message || ''), 'error');
    } finally {
      setBusy(null);
    }
  };

  const onPrint = async () => {
    setBusy('جارٍ تجهيز الطباعة...');
    try {
      await printHtml(html);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={<span>معاينة قبل التصدير — {title}</span>} maxWidth={1000}>
      <div className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2 justify-between">
          <div className="flex items-center gap-2 text-sm text-slate-400">
            <span className="badge badge-info">{isUnified ? 'A3 أفقي' : 'A4 عمودي'}</span>
            <span className="badge badge-success">{pages} صفحة</span>
            <span className="hidden sm:inline">RTL • هوامش 13 مم • خط تجوّل</span>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" className="p-2 rounded-lg hover:bg-slate-700" onClick={() => setZoom((z) => Math.max(0.3, +(z - 0.1).toFixed(2)))} aria-label="تصغير">
              <ZoomOut className="w-5 h-5" />
            </button>
            <span className="text-sm w-12 text-center">{Math.round(zoom * 100)}%</span>
            <button type="button" className="p-2 rounded-lg hover:bg-slate-700" onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(2)))} aria-label="تكبير">
              <ZoomIn className="w-5 h-5" />
            </button>
          </div>
        </div>
        <div ref={wrap} className="rounded-xl overflow-hidden border border-slate-600 bg-slate-300">
          {open && <iframe ref={frame} title="معاينة PDF" srcDoc={html} onLoad={applyZoom} className="w-full block" style={{ height: '62vh', border: 0 }} />}
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="button" disabled={!!busy} onClick={onPdf} className="btn-primary flex-1 min-w-[150px] py-3 rounded-xl text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-60">
            {busy?.includes('PDF') ? <Loader2 className="w-5 h-5 animate-spin" /> : <Download className="w-5 h-5" />}
            {busy?.includes('PDF') ? busy : 'تنزيل PDF'}
          </button>
          <button type="button" disabled={!!busy} onClick={onWord} className="flex-1 min-w-[150px] py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center justify-center gap-2 transition disabled:opacity-60">
            {busy?.includes('Word') ? <Loader2 className="w-5 h-5 animate-spin" /> : <FileText className="w-5 h-5" />}
            {busy?.includes('Word') ? busy : 'تنزيل Word'}
          </button>
          <button type="button" disabled={!!busy} onClick={onPrint} className="flex-1 min-w-[140px] py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center justify-center gap-2 transition disabled:opacity-60">
            <Printer className="w-5 h-5" />
            طباعة مباشرة
          </button>
          <button type="button" onClick={onClose} className="sm:w-28 py-3 rounded-xl bg-slate-600 hover:bg-slate-500 text-white font-semibold transition">
            إغلاق
          </button>
        </div>
      </div>
    </Modal>
  );
}
