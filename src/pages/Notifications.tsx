import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Bell, BellRing, CheckCheck, Send, Smartphone } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { useToast } from '../contexts/ToastContext';
import { api } from '../lib/api';
import { enablePushNotifications } from '../lib/push';

type ReadBy = { account_id: string; full_name: string; teacher_name?: string; read_at: string };
type Notice = {
  id: string; title: string; body: string; target_teacher_id: string | null; created_at: string;
  is_read?: boolean; read_count?: number; read_by?: ReadBy[];
};
type SendResult = Notice & { push_sent?: number; push_total?: number };

export default function Notifications() {
  const { me, data } = useData();
  const toast = useToast();
  const isTeacher = me?.role === 'teacher';
  const isPrincipal = me?.role === 'principal';
  const [items, setItems] = useState<Notice[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await api<Notice[]>('/api/teachers?resource=notifications');
      setItems(result || []);
    } catch (error: any) {
      toast(error?.message || 'تعذر تحميل الإشعارات', 'error');
    }
  }, [toast]);

  useEffect(() => {
    if (!isTeacher && !isPrincipal) return;
    void load();
    const timer = window.setInterval(() => { void load(); }, 45000);
    return () => window.clearInterval(timer);
  }, [load, isTeacher, isPrincipal]);

  useEffect(() => {
    let active = true;
    const checkSubscription = async () => {
      if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted' || !('serviceWorker' in navigator)) {
        if (active) setPushEnabled(false);
        return;
      }
      try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (active) setPushEnabled(!!subscription);
      } catch {
        if (active) setPushEnabled(false);
      }
    };
    void checkSubscription();
    return () => { active = false; };
  }, []);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setBusy(true);
    try {
      const result = await api<SendResult>('/api/teachers?resource=notifications', {
        method: 'POST', body: { action: 'send', title, body, target_teacher_id: target || null },
      });
      toast(result.push_sent
        ? 'تم إرسال الإشعار، ووصل تنبيه الجهاز إلى ' + result.push_sent + ' جهاز'
        : 'تم حفظ الإشعار في حسابات المدرسين. يظهر تنبيه الجهاز للمدرسين الذين فعّلوا الإشعارات.',
        'success');
      setTitle(''); setBody(''); setTarget('');
      await load();
    } catch (error: any) {
      toast(error?.message || 'تعذر إرسال الإشعار', 'error');
    } finally { setBusy(false); }
  };

  const markRead = async (id: string) => {
    try {
      await api('/api/teachers?resource=notifications', { method: 'POST', body: { action: 'read', notification_id: id } });
      setItems((current) => current.map((item) => item.id === id ? { ...item, is_read: true } : item));
    } catch (error: any) { toast(error?.message || 'تعذر تحديث حالة القراءة', 'error'); }
  };

  const enablePush = async () => {
    setPushBusy(true);
    try {
      await enablePushNotifications();
      setPushEnabled(true);
      toast('تم تفعيل إشعارات الجهاز لهذا الحساب', 'success');
    } catch (error: any) { toast(error?.message || 'تعذر تفعيل الإشعارات', 'error'); }
    finally { setPushBusy(false); }
  };

  if (!isTeacher && !isPrincipal) {
    return <div className="card card-static rounded-2xl p-8 text-center"><h1 className="text-xl font-bold mb-2">غير مسموح</h1><p className="text-slate-400">هذه الصفحة متاحة لمدير المدرسة والمدرسين فقط.</p></div>;
  }

  const ios = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const standalone = typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as any).standalone));

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl sm:text-3xl font-bold mb-2">الإشعارات</h1><p className="text-slate-400">{isPrincipal ? 'إرسال تنبيهات للمدرسين ومتابعة من قرأها.' : 'رسائل وتنبيهات إدارة مدرستك.'}</p></div>
      {isTeacher && <section className="card card-static rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3"><Smartphone className="w-8 h-8 text-emerald-400" /><div><h2 className="font-bold">إشعارات الجهاز</h2><p className="text-xs text-slate-400">استلم تنبيهات المدير حتى إذا التطبيق مو مفتوح.</p></div></div>
          <button type="button" onClick={enablePush} disabled={pushBusy || pushEnabled} className="btn-primary px-4 py-2.5 rounded-xl text-white disabled:opacity-60">
            {pushBusy ? 'جارٍ التفعيل...' : pushEnabled ? 'الإشعارات مفعّلة' : 'تفعيل الإشعارات'}
          </button>
        </div>
        {ios && !standalone && <p className="text-sm text-amber-300 mt-4">على الآيفون: افتح الموقع من Safari، اضغط مشاركة، اختار «إضافة إلى الشاشة الرئيسية»، وبعدها افتحه من الأيقونة وفعّل الإشعارات.</p>}
        {ios && <p className="text-xs text-slate-400 mt-2">إشعارات الويب على iPhone تحتاج iOS 16.4 أو أحدث، وأن يكون الموقع مضافاً للشاشة الرئيسية.</p>}
      </section>}
      {isPrincipal && <section className="card card-static rounded-2xl p-4 sm:p-6">
        <h2 className="text-lg font-bold mb-4 flex items-center gap-2"><Send className="w-5 h-5 text-emerald-400" /> إرسال إشعار جديد</h2>
        <form onSubmit={send} className="space-y-4">
          <div><label className="block text-sm text-slate-300 mb-2">إرسال إلى</label>
            <select className="form-input form-select" value={target} onChange={(event) => setTarget(event.target.value)}>
              <option value="">جميع مدرسي المدرسة</option>
              {data.teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.name} — {teacher.subject}</option>)}
            </select>
          </div>
          <div><label className="block text-sm text-slate-300 mb-2">عنوان الإشعار</label><input className="form-input" maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="مثلاً: اجتماع المدرسين" /></div>
          <div><label className="block text-sm text-slate-300 mb-2">نص الرسالة</label><textarea className="form-input min-h-28" maxLength={2000} value={body} onChange={(event) => setBody(event.target.value)} placeholder="اكتب تفاصيل التنبيه..." /></div>
          <button type="submit" disabled={busy || !title.trim() || !body.trim()} className="btn-primary px-5 py-3 rounded-xl text-white flex items-center gap-2 disabled:opacity-50"><Send className="w-4 h-4" /> {busy ? 'جارٍ الإرسال...' : 'إرسال الإشعار'}</button>
        </form>
      </section>}
      <section className="space-y-3">
        <h2 className="text-lg font-bold">{isPrincipal ? 'سجل الإشعارات المرسلة' : 'صندوق الوارد'}</h2>
        {!items.length && <div className="card card-static rounded-2xl p-8 text-center text-slate-400">ماكو إشعارات حالياً.</div>}
        {items.map((item) => <article key={item.id} className="card card-static rounded-2xl p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">{isTeacher ? <BellRing className="w-5 h-5 text-emerald-400 mt-1 shrink-0" /> : <Bell className="w-5 h-5 text-sky-400 mt-1 shrink-0" />}
              <div className="min-w-0"><h3 className="font-bold text-lg">{item.title}</h3><p className="text-xs text-slate-500 mt-1">{new Date(item.created_at).toLocaleString('ar-IQ', { timeZone: 'Asia/Baghdad' })}</p></div>
            </div>
            {isTeacher && <span className={'badge ' + (item.is_read ? 'badge-success' : 'badge-info')}>{item.is_read ? 'مقروء' : 'جديد'}</span>}
          </div>
          <p className="text-slate-300 whitespace-pre-wrap leading-7 mt-3">{item.body}</p>
          {isPrincipal ? <div className="mt-4 pt-3 border-t border-slate-700/70">
            <p className="text-sm text-emerald-300 flex items-center gap-2"><CheckCheck className="w-4 h-4" /> قرأه {item.read_count || 0} مدرس</p>
            {!!item.read_by?.length && <p className="text-xs text-slate-400 mt-2">{item.read_by.map((reader) => reader.teacher_name || reader.full_name).join('، ')}</p>}
            <p className="text-xs text-slate-500 mt-1">{item.target_teacher_id ? 'إشعار موجه لمدرس محدد' : 'إشعار مرسل لجميع المدرسين'}</p>
          </div> : !item.is_read && <button type="button" onClick={() => markRead(item.id)} className="mt-4 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm">تحديد كمقروء</button>}
        </article>)}
      </section>
    </div>
  );
}
