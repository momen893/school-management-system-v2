import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';

type ToastType = 'success' | 'error' | 'warning';
interface Toast { id: number; message: string; type: ToastType }

const Ctx = createContext<(message: string, type?: ToastType) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const show = useCallback((message: string, type: ToastType = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), type === 'error' ? 6000 : 3500);
  }, []);

  return (
    <Ctx.Provider value={show}>
      {children}
      <div className="toast-container" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.type}`}>
            {t.type === 'success' && <Check className="w-5 h-5 text-emerald-400 shrink-0" />}
            {t.type === 'error' && <X className="w-5 h-5 text-red-400 shrink-0" />}
            {t.type === 'warning' && <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />}
            <span className="text-sm leading-relaxed">{t.message}</span>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
