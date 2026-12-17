import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

export default function Modal({
  open,
  onClose,
  title,
  children,
  maxWidth = 600,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  maxWidth?: number;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);

  return (
    <div className={`modal-overlay ${open ? 'active' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      {open && (
        <div className="modal-content" style={{ maxWidth }} role="dialog" aria-modal="true">
          <div className="p-5 sm:p-6 border-b border-slate-700 flex items-center justify-between gap-4 sticky top-0 bg-[var(--bg-secondary)] z-10">
            <h2 className="text-lg sm:text-xl font-bold">{title}</h2>
            <button onClick={onClose} className="p-2 hover:bg-slate-700 rounded-lg transition" type="button" aria-label="إغلاق">
              <X className="w-5 h-5" />
            </button>
          </div>
          {children}
        </div>
      )}
    </div>
  );
}
