import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import Modal from './Modal';
import { api, setAdminCodePrompter, setAdminSession } from '../lib/api';
import { useToast } from '../contexts/ToastContext';

/** Asks the principal for the admin code whenever the server requires it, then retries the action. */
export default function AdminCodeModal({ enabled }: { enabled: boolean }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  useEffect(() => {
    if (!enabled) return;
    setAdminCodePrompter(
      () =>
        new Promise<boolean>((resolve) => {
          resolver.current = resolve;
          setCode('');
          setError(null);
          setOpen(true);
        }),
    );
    const manual = () => {
      resolver.current = null;
      setCode('');
      setError(null);
      setOpen(true);
    };
    window.addEventListener('open-admin-code', manual);
    return () => {
      setAdminCodePrompter(null);
      window.removeEventListener('open-admin-code', manual);
    };
  }, [enabled]);

  const close = (ok: boolean) => {
    setOpen(false);
    resolver.current?.(ok);
    resolver.current = null;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return setError('أدخل رمز المدير');
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ token: string; expires_at: string; is_default: boolean }>('/api/auth', { method: 'POST', body: { action: 'verify_code', code: code.trim() } });
      setAdminSession({ token: r.token, expires_at: r.expires_at });
      toast(r.is_default ? 'تم التحقق. أنت تستخدم الرمز الابتدائي — يُنصح بتغييره من الإعدادات.' : 'تم التحقق من هوية المدير لمدة 60 دقيقة', r.is_default ? 'warning' : 'success');
      close(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={() => close(false)} title={<span className="flex items-center gap-2"><Lock className="w-5 h-5 text-amber-400" /> التحقق من هوية المدير</span>} maxWidth={420}>
      <form onSubmit={submit} className="p-5 sm:p-6 space-y-4">
        <p className="text-sm text-slate-400">الإضافة والتعديل والحذف تتطلب إدخال رمز المدير الخاص. تبقى صلاحية التعديل مفعّلة 60 دقيقة.</p>
        <input
          type="password"
          inputMode="text"
          autoFocus
          dir="ltr"
          className={`form-input text-center text-xl tracking-[0.4em] ${error ? 'invalid' : ''}`}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="••••••••"
          aria-label="رمز المدير"
          autoComplete="off"
        />
        {error && <p className="text-sm text-red-400">{error}</p>}
        <div className="flex gap-3">
          <button type="submit" disabled={busy} className="btn-primary flex-1 py-3 rounded-xl text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-60">
            <ShieldCheck className="w-5 h-5" /> {busy ? 'جارٍ التحقق...' : 'تحقق'}
          </button>
          <button type="button" onClick={() => close(false)} className="flex-1 py-3 rounded-xl bg-slate-600 hover:bg-slate-500 text-white font-semibold transition">إلغاء</button>
        </div>
      </form>
    </Modal>
  );
}
