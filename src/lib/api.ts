import supabase from './supabase';
import {
  applyScheduleChange,
  enqueueOperation,
  getOfflineDeviceId,
  listQueuedOperations,
  loadOfflinePermit,
  loadSnapshot,
  markQueuedOperation,
  removeQueuedOperation,
  saveOfflinePermit,
  saveSnapshot,
  verifyOfflinePermit,
} from './offlineStore';

export class ApiError extends Error {
  status: number;
  payload: any;
  constructor(message: string, status: number, payload: any) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

const ADMIN_KEY = 'sms_admin_token';
export function getAdminSession(): { token: string; expires_at: string } | null {
  try {
    const s = JSON.parse(localStorage.getItem(ADMIN_KEY) || sessionStorage.getItem(ADMIN_KEY) || 'null');
    if (s) localStorage.setItem(ADMIN_KEY, JSON.stringify(s));
    if (s && new Date(s.expires_at).getTime() > Date.now()) return s;
  } catch { /* ignore */ }
  return null;
}
export function setAdminSession(s: { token: string; expires_at: string } | null) {
  if (s) localStorage.setItem(ADMIN_KEY, JSON.stringify(s));
  else localStorage.removeItem(ADMIN_KEY);
  sessionStorage.removeItem(ADMIN_KEY);
  window.dispatchEvent(new Event('admin-session'));
}
let prompter: (() => Promise<boolean>) | null = null;
export function setAdminCodePrompter(fn: (() => Promise<boolean>) | null) {
  prompter = fn;
}

async function queueOfflineScheduleWrite<T>(accountId: string, method: string, body: any): Promise<T> {
  const cached = await loadSnapshot(accountId);
  if (!cached || cached.data?.me?.id !== accountId) throw new ApiError('لا توجد نسخة حديثة من بيانات المدرسة على هذا الجهاز. افتح البرنامج بالإنترنت أولاً.', 0, null);
  if (cached.data.me?.role !== 'principal') throw new ApiError('التعديل دون إنترنت متاح لمدير المدرسة فقط.', 403, null);
  const permit = await loadOfflinePermit(accountId);
  if (!permit || !(await verifyOfflinePermit(permit, accountId, cached.schoolId))) throw new ApiError('حتى تعدّل دون إنترنت، لازم تدخل رمز المدير مرة واحدة والإنترنت متصل حتى يتفعّل تصريح صالح لمدة 7 أيام.', 403, null);
  if (method === 'POST' && body?.action === 'check') return { ok: true, conflicts: [] } as T;

  const existingEntry = cached.data.entries.find((entry: any) => Number(entry.id) === Number(body?.id));
  const classIds = Array.from(new Set([
    existingEntry?.class_id ? String(existingEntry.class_id) : '',
    body?.class_id ? String(body.class_id) : '',
  ].filter(Boolean)));
  if (!classIds.length) throw new ApiError('تعذر تحديد الصف المرتبط بهذا التعديل.', 400, null);

  const previous = await listQueuedOperations(accountId);
  const compareText = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
  const normalize = (rows: any[]) => rows.map((entry: any) => ({
    day: String(entry.day), period: Number(entry.period), teacher_id: String(entry.teacher_id), subject: entry.subject || cached.data.teachers.find((teacher: any) => teacher.id === entry.teacher_id)?.subject || null,
  })).sort((a: any, b: any) => compareText(a.day, b.day) || a.period - b.period || compareText(a.teacher_id, b.teacher_id) || compareText(String(a.subject || ''), String(b.subject || '')));
  const baseEntries = new Map<string, any[]>();
  for (const classId of classIds) {
    const prior = previous.find((item) => item.schoolId === cached.schoolId && item.body?.class_id === classId);
    baseEntries.set(classId, prior?.body?.base_entries || normalize(cached.data.entries.filter((entry: any) => entry.class_id === classId)));
  }

  const updatedData = applyScheduleChange(cached.data, method, body, cached.schoolId);
  const operations = classIds.map((classId) => ({
    id: crypto.randomUUID(),
    accountId,
    schoolId: cached.schoolId,
    deviceId: getOfflineDeviceId(),
    path: '/api/schedule' as const,
    method: 'POST' as const,
    body: {
      action: 'bulk' as const,
      class_id: classId,
      entries: normalize(updatedData.entries.filter((entry: any) => entry.class_id === classId)),
      base_entries: baseEntries.get(classId) || [],
    },
    createdAt: new Date().toISOString(),
    status: 'pending' as const,
    attempts: 0,
  }));

  await saveSnapshot(accountId, updatedData);
  try {
    for (const operation of operations) await enqueueOperation(operation);
  } catch (error) {
    await Promise.all(operations.map((operation) => removeQueuedOperation(operation.id).catch(() => undefined)));
    await saveSnapshot(accountId, cached.data);
    throw error;
  }
  const affected = new Set(classIds);
  const allQueued = await listQueuedOperations(accountId);
  await Promise.all(allQueued.filter((item) => !operations.some((operation) => operation.id === item.id) && item.schoolId === cached.schoolId && affected.has(item.body?.class_id)).map((item) => removeQueuedOperation(item.id)));
  window.dispatchEvent(new Event('offline-data-updated'));
  return { ok: true, offline: true, queued: true, classes: classIds.length } as T;
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}, retried = false): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const accountId = data.session?.user?.id || '';
  const method = (opts.method || 'GET').toUpperCase();

  if (path === '/api/schedule' && method !== 'GET' && !navigator.onLine) {
    return queueOfflineScheduleWrite<T>(accountId, method, opts.body || {});
  }

  const admin = getAdminSession();
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(admin ? { 'X-Admin-Token': admin.token } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    if (path === '/api/schedule' && method !== 'GET') {
      return queueOfflineScheduleWrite<T>(accountId, method, opts.body || {});
    }
    throw new ApiError('تعذر الاتصال بالخادم. أُضيف تعديل الجدول إلى الطابور المحلي إذا كان تصريح المدير صالحاً.', 0, null);
  }

  let json: any = null;
  try { json = await res.json(); } catch { json = null; }

  if (res.status === 403 && json?.code === 'ADMIN_CODE_REQUIRED') {
    setAdminSession(null);
    if (!retried && prompter && (await prompter())) return api<T>(path, opts, true);
  }
  if (!res.ok) throw new ApiError(json?.error || ('حدث خطأ (' + res.status + ')'), res.status, json);

  if (path === '/api/schedule' && method === 'POST' && (opts.body as any)?.action === 'bulk' && accountId) {
    try {
      const body = opts.body as any;
      const cached = await loadSnapshot(accountId);
      const existing = cached?.data?.entries?.find((entry: any) => Number(entry.id) === Number(body?.id));
      const affected = new Set([body?.class_id, existing?.class_id].filter(Boolean).map(String));
      if (affected.size) {
        const pending = await listQueuedOperations(accountId);
        await Promise.all(pending
          .filter((item) => affected.has(item.body?.class_id))
          .map((item) => removeQueuedOperation(item.id)));
        window.dispatchEvent(new Event('offline-data-updated'));
      }
    } catch (queueError) {
      console.warn('Could not clear superseded offline timetable edits:', queueError);
    }
  }

  if (path === '/api/offline' && json?.token && accountId) {
    try { await saveOfflinePermit(accountId, json); }
    catch (error) { console.warn('Offline permit could not be saved locally:', error); }
  }

  // After a successful online admin-code check, mint and store the signed seven-day permit.
  if (path === '/api/auth' && (opts.body as any)?.action === 'verify_code' && json?.token && json?.expires_at) {
    setAdminSession({ token: json.token, expires_at: json.expires_at });
    try { await api('/api/offline', { method: 'POST', body: { action: 'issue_permit' } }, true); }
    catch (error) { console.warn('Offline permit could not be issued:', error); }
  }
  return json as T;
}


async function restoreQueuedTimetables(accountId: string): Promise<void> {
  const [cached, queued] = await Promise.all([loadSnapshot(accountId), listQueuedOperations(accountId)]);
  if (!cached || !queued.length) return;
  let draft = cached.data;
  for (const operation of queued) {
    draft = applyScheduleChange(draft, 'POST', operation.body, cached.schoolId);
  }
  await saveSnapshot(accountId, draft);
  window.dispatchEvent(new Event('offline-data-updated'));
}

let syncInFlight = false;
export async function syncQueuedOperations(): Promise<{ synced: number; failed: number; pending: number; blocked: boolean }> {
  if (!navigator.onLine || syncInFlight) return { synced: 0, failed: 0, pending: 0, blocked: false };
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  const accountId = session?.user?.id || '';
  const accessToken = session?.access_token || '';
  if (!accountId || !accessToken) return { synced: 0, failed: 0, pending: 0, blocked: true };

  const permit = await loadOfflinePermit(accountId);
  if (!permit || !(await verifyOfflinePermit(permit, accountId, permit.schoolId))) {
    const queued = await listQueuedOperations(accountId);
    await restoreQueuedTimetables(accountId);
    return { synced: 0, failed: queued.filter((item) => item.status === 'failed').length, pending: queued.filter((item) => item.status === 'pending').length, blocked: queued.length > 0 };
  }
  const queued = (await listQueuedOperations(accountId)).filter((item) => item.status === 'pending').slice(0, 20);
  if (!queued.length) return { synced: 0, failed: 0, pending: 0, blocked: false };

  syncInFlight = true;
  let synced = 0;
  let failed = 0;
  try {
    const response = await fetch('/api/offline', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + accessToken,
        'X-Offline-Permit': permit.token,
      },
      body: JSON.stringify({
        action: 'sync',
        operations: queued.map((item) => ({
          id: item.id,
          deviceId: item.deviceId,
          path: item.path,
          method: item.method,
          body: item.body,
          createdAt: item.createdAt,
        })),
      }),
    });
    let result: any = null;
    try { result = await response.json(); } catch { result = null; }
    if (!response.ok) throw new ApiError(result?.error || ('فشلت المزامنة (' + response.status + ')'), response.status, result);

    for (const item of result?.results || []) {
      if (item.ok && item.status >= 200 && item.status < 300) {
        await removeQueuedOperation(item.id);
        synced++;
      } else if (item.status >= 500 || item.status === 202) {
        await markQueuedOperation(item.id, 'pending', item.body?.error || 'ستتم إعادة المحاولة');
      } else {
        await markQueuedOperation(item.id, 'failed', item.body?.error || 'تعذر تطبيق التعديل بسبب تعارض أو صلاحية');
        failed++;
      }
    }
    const remaining = await listQueuedOperations(accountId);
    await restoreQueuedTimetables(accountId);
    return {
      synced,
      failed: remaining.filter((item) => item.status === 'failed').length,
      pending: remaining.filter((item) => item.status === 'pending').length,
      blocked: false,
    };
  } finally {
    syncInFlight = false;
  }
}
