import { useEffect, useState } from 'react';
import { AlertTriangle, CloudOff, RefreshCw } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { listQueuedOperations, loadOfflinePermit } from '../lib/offlineStore';

export default function OfflineStatus() {
  const { me } = useData();
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' ? true : navigator.onLine);
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState(0);
  const [permitValid, setPermitValid] = useState(false);

  useEffect(() => {
    const refresh = async () => {
      if (!me?.id) return;
      try {
        const [items, permit] = await Promise.all([listQueuedOperations(me.id), loadOfflinePermit(me.id)]);
        setPending(items.filter((item) => item.status === 'pending').length);
        setFailed(items.filter((item) => item.status === 'failed').length);
        setPermitValid(!!permit && new Date(permit.expiresAt).getTime() > Date.now());
      } catch (error) {
        console.warn('Offline status refresh failed:', error);
      }
    };
    const onlineAgain = () => { setOnline(true); void refresh(); };
    const offlineNow = () => setOnline(false);
    const changed = () => { void refresh(); };
    window.addEventListener('online', onlineAgain);
    window.addEventListener('offline', offlineNow);
    window.addEventListener('offline-data-updated', changed);
    window.addEventListener('offline-sync-completed', changed);
    void refresh();
    return () => {
      window.removeEventListener('online', onlineAgain);
      window.removeEventListener('offline', offlineNow);
      window.removeEventListener('offline-data-updated', changed);
      window.removeEventListener('offline-sync-completed', changed);
    };
  }, [me?.id]);

  if (online && pending === 0 && failed === 0) return null;

  const message = !online
    ? permitValid
      ? 'أنت دون اتصال. تگدر تضيف وتعدّل وتحذف بيانات المدرسة؛ كل التغييرات محفوظة على هذا الجهاز وتنتظر رجوع الإنترنت للمزامنة. إنشاء الحسابات وتغيير كلمات المرور واستعادة النسخ الاحتياطية تحتاج إنترنت.'
      : 'أنت دون اتصال. تگدر تشوف البيانات المحفوظة؛ حتى تعدّل لازم يكون تصريح المدير متفعّل مسبقاً والإنترنت متصل وقت تفعيله.'
    : failed > 0
      ? 'باقي ' + failed + ' تعديل يحتاج مراجعة بسبب تعارض أو رفض من الخادم.'
      : 'توجد ' + pending + ' تعديلات محفوظة محلياً؛ جارٍ مزامنتها مع قاعدة بيانات المدرسة.';

  return (
    <div role="status" aria-live="polite" className="fixed bottom-4 left-4 z-[100] max-w-[min(92vw,440px)] rounded-xl border border-amber-500/40 bg-slate-900/95 px-4 py-3 text-sm text-amber-100 shadow-2xl backdrop-blur">
      <div className="flex items-start gap-2">
        {!online ? <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" /> : failed ? <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-300" /> : <RefreshCw className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-emerald-300" />}
        <div>
          <p className="font-bold">{!online ? 'وضع عدم الاتصال' : failed ? 'تحتاج المزامنة إلى مراجعة' : 'مزامنة التعديلات'}</p>
          <p className="mt-1 leading-relaxed">{message}</p>
        </div>
      </div>
    </div>
  );
}
