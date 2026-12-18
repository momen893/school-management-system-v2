import { useEffect, useState } from 'react';
import { CloudOff } from 'lucide-react';

export default function OfflineStatus() {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' ? true : navigator.onLine);

  useEffect(() => {
    const onlineAgain = () => setOnline(true);
    const offlineNow = () => setOnline(false);
    window.addEventListener('online', onlineAgain);
    window.addEventListener('offline', offlineNow);
    return () => {
      window.removeEventListener('online', onlineAgain);
      window.removeEventListener('offline', offlineNow);
    };
  }, []);

  if (online) return null;

  return (
    <div role="status" aria-live="polite" className="fixed bottom-4 left-4 z-[100] max-w-[min(92vw,420px)] rounded-xl border border-amber-500/40 bg-slate-900/95 px-4 py-3 text-sm text-amber-100 shadow-2xl backdrop-blur">
      <div className="flex items-start gap-2">
        <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
        <div>
          <p className="font-bold">أنت حالياً بدون إنترنت</p>
          <p className="mt-1 text-amber-100/80">نعرض آخر نسخة محفوظة من بيانات المدرسة. التعديلات دون اتصال والمزامنة الآمنة قيد التجهيز، لذلك لا تعتبر أي تعديل غير متصل محفوظاً.</p>
        </div>
      </div>
    </div>
  );
}
