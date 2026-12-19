import supabase from './supabase';
import {
  applyScheduleChange,
  applyOfflineDataMutation,
  enqueueOperation,
  enqueueOperationWithSnapshot,
  listResourceSnapshots,
  loadResourceSnapshot,
  saveResourceSnapshot,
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

function makeOfflineId(prefix: string): string {
  const value = typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2);
  return prefix + value.replace(/-/g, '');
}

function isStudentResource(path: string): boolean {
  return path.startsWith('/api/classes?resource=students');
}

function supportsOfflineMutation(path: string, method: string, body: any): boolean {
  if (path === '/api/schedule') return method === 'DELETE' || (method === 'POST' && body?.action === 'bulk');
  if (['/api/teachers', '/api/classes', '/api/subjects'].includes(path)) return ['POST', 'PUT', 'DELETE'].includes(method);
  if (path === '/api/settings') return method === 'PUT';
  if (path === '/api/classes?resource=students') return method === 'PUT' || method === 'DELETE' || (method === 'POST' && ['create', 'import', 'attendance'].includes(body?.action));
  if (path === '/api/auth') return method === 'PUT' && !body?.password;
  return false;
}

function applyStudentResourceMutation(resources: any[], method: string, body: any, accountId: string): any[] {
  let changed = false;
  const now = new Date().toISOString();
  const updated = resources.map((resource) => {
    if (!isStudentResource(resource.path) || !Array.isArray(resource.data?.students)) return resource;
    changed = true;
    const url = new URL(resource.path, 'https://offline.local');
    const filterClass = url.searchParams.get('class_id');
    const filterDate = url.searchParams.get('date');
    const filterFrom = url.searchParams.get('from');
    const filterTo = url.searchParams.get('to');
    const visibleClass = (classId: string) => !filterClass || filterClass === classId;
    const visibleDate = (date: string) => (!filterDate || filterDate === date) && (!filterFrom || date >= filterFrom) && (!filterTo || date <= filterTo);
    const students = [...resource.data.students];
    let absences = [...(resource.data.absences || [])];
    if (method === 'POST' && body.action === 'create') {
      if (visibleClass(String(body.class_id)) && !students.some((item: any) => item.id === body.id)) students.push({ id: body.id, school_id: students[0]?.school_id, class_id: String(body.class_id), name: String(body.name).trim(), student_code: body.student_code || null, created_at: now });
    } else if (method === 'POST' && body.action === 'import') {
      for (const row of body.rows || []) {
        const name = String(row.name || '').trim().replace(/\s+/g, ' ');
        const duplicate = students.some((item: any) => String(item.class_id) === String(row.class_id) && String(item.name).trim().toLocaleLowerCase() === name.toLocaleLowerCase());
        const codeDuplicate = row.student_code && students.some((item: any) => String(item.student_code || '') === String(row.student_code));
        if (visibleClass(String(row.class_id)) && !duplicate && !codeDuplicate) students.push({ id: row.id, class_id: String(row.class_id), name, student_code: row.student_code || null, created_at: now });
      }
    } else if (method === 'POST' && body.action === 'attendance') {
      const classId = String(body.class_id);
      const date = String(body.date);
      absences = absences.filter((item: any) => !(String(item.class_id) === classId && String(item.attendance_date) === date));
      if (visibleClass(classId) && visibleDate(date)) {
        for (const studentId of body.absent_ids || []) absences.push({ id: 'offline-' + makeOfflineId('abs_'), school_id: students[0]?.school_id, class_id: classId, student_id: String(studentId), attendance_date: date, reason: String(body.reason || '').trim() || null, created_by: accountId });
      }
    } else if (method === 'PUT') {
      const index = students.findIndex((item: any) => String(item.id) === String(body.id));
      if (index >= 0) {
        const updated = { ...students[index], name: String(body.name || '').trim(), class_id: String(body.class_id), student_code: String(body.student_code || '').trim() || null };
        if (visibleClass(updated.class_id)) students[index] = updated;
        else students.splice(index, 1);
      } else if (visibleClass(String(body.class_id))) students.push({ id: body.id, name: String(body.name || '').trim(), class_id: String(body.class_id), student_code: String(body.student_code || '').trim() || null });
    } else if (method === 'DELETE') {
      const id = String(body.id);
      return { ...resource, savedAt: now, data: { ...resource.data, students: students.filter((item: any) => String(item.id) !== id), absences: absences.filter((item: any) => String(item.student_id) !== id) } };
    }
    return { ...resource, savedAt: now, data: { ...resource.data, students, absences } };
  });
  if (!changed) throw new ApiError('ماكو نسخة محفوظة من قائمة التلاميذ على هذا الجهاز. افتح قسم التلاميذ بالإنترنت أولاً.', 0, null);
  return updated;
}
function applyRelatedResourceMutation(resources: any[], path: string, method: string, body: any): any[] {
  if (method !== 'DELETE') return resources;
  const id = String(body?.id || '');
  const now = new Date().toISOString();
  if (path === '/api/teachers') return resources.map((resource) => {
    if (resource.path !== '/api/auth?list=accounts' || !Array.isArray(resource.data)) return resource;
    return { ...resource, savedAt: now, data: resource.data.map((account: any) => String(account.teacher_id || '') === id ? { ...account, teacher_id: null } : account) };
  });
  if (path === '/api/classes') return resources.map((resource) => {
    if (!isStudentResource(resource.path) || !Array.isArray(resource.data?.students)) return resource;
    return { ...resource, savedAt: now, data: { ...resource.data, students: resource.data.students.filter((student: any) => String(student.class_id) !== id), absences: (resource.data.absences || []).filter((absence: any) => String(absence.class_id) !== id) } };
  });
  return resources;
}

function applyAccountResourceMutation(resources: any[], body: any): any[] {
  const now = new Date().toISOString();
  return resources.map((resource) => {
    if (resource.path !== '/api/auth?list=accounts' || !Array.isArray(resource.data)) return resource;
    const data = resource.data.map((account: any) => account.id === body.id ? { ...account, ...body } : account);
    return { ...resource, savedAt: now, data };
  });
}

async function loadOfflineResource(accountId: string, path: string): Promise<any | null> {
  const exact = await loadResourceSnapshot(accountId, path);
  if (exact !== null) return exact;
  if (!isStudentResource(path)) return null;
  const resources = (await listResourceSnapshots(accountId)).filter((item) => isStudentResource(item.path) && Array.isArray(item.data?.students));
  if (!resources.length) return null;
  const canonical = resources.find((item) => item.path === '/api/classes?resource=students') || resources[resources.length - 1];
  const students = canonical.data.students;
  const absencesByKey = new Map<string, any>();
  for (const resource of resources) for (const absence of resource.data.absences || []) {
    const key = String(absence.id || (absence.student_id + '|' + absence.attendance_date));
    absencesByKey.set(key, absence);
  }
  const url = new URL(path, 'https://offline.local');
  const classId = url.searchParams.get('class_id');
  const date = url.searchParams.get('date');
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  const visibleStudents = classId ? students.filter((item: any) => String(item.class_id) === classId) : students;
  const absences = [...absencesByKey.values()].filter((item: any) => {
    if (classId && String(item.class_id) !== classId) return false;
    if (date && String(item.attendance_date) !== date) return false;
    if (!date && from && String(item.attendance_date) < from) return false;
    if (!date && to && String(item.attendance_date) > to) return false;
    return true;
  }).sort((a: any, b: any) => String(b.attendance_date).localeCompare(String(a.attendance_date)));
  return { students: visibleStudents, absences };
}

async function queueOfflineMutation<T>(path: string, method: string, inputBody: any): Promise<T> {
  const { data: authData } = await supabase.auth.getSession();
  const accountId = authData.session?.user?.id || '';
  const cached = await loadSnapshot(accountId);
  if (!accountId || !cached || cached.data?.me?.id !== accountId) throw new ApiError('ماكو نسخة حديثة من بيانات المدرسة على هذا الجهاز. افتح البرنامج بالإنترنت أولاً.', 0, null);
  if (cached.data.me?.role !== 'principal') throw new ApiError('التعديل دون إنترنت متاح لمدير المدرسة فقط.', 403, null);
  const permit = await loadOfflinePermit(accountId);
  if (!permit || !(await verifyOfflinePermit(permit, accountId, cached.schoolId))) throw new ApiError('حتى تعدّل دون إنترنت، لازم تدخل رمز المدير والإنترنت متصل حتى يتفعّل تصريح صالح لمدة 7 أيام.', 403, null);

  const body = JSON.parse(JSON.stringify(inputBody || {}));
  if (path === '/api/auth' && !body.password) delete body.password;
  const resources = await listResourceSnapshots(accountId);
  let baseRecord: any = undefined;
  let baseData: any = undefined;
  let localResponse: any = { ok: true, offline: true, queued: true };
  const now = new Date().toISOString();

  if (path === '/api/teachers') {
    if (method === 'POST') body.id = body.id || makeOfflineId('t_off_');
    else baseRecord = cached.data.teachers.find((item: any) => String(item.id) === String(body.id));
    if (method !== 'POST' && !baseRecord) throw new ApiError('المدرس غير موجود في النسخة المحلية.', 404, null);
    localResponse = method === 'DELETE' ? { ok: true, offline: true, queued: true } : { ...baseRecord, ...body, created_at: baseRecord?.created_at || now };
  } else if (path === '/api/classes') {
    if (method === 'POST') {
      const duplicate = cached.data.classes.some((item: any) => String(item.grade) === String(body.grade) && String(item.section) === String(body.section));
      if (duplicate) throw new ApiError('هذا الصف والشعبة مسجلان مسبقاً.', 409, null);
      body.id = body.id || cached.schoolId + '_off_' + makeOfflineId('');
    }
    else baseRecord = cached.data.classes.find((item: any) => String(item.id) === String(body.id));
    if (method !== 'POST' && !baseRecord) throw new ApiError('الصف غير موجود في النسخة المحلية.', 404, null);
    localResponse = method === 'DELETE' ? { ok: true, offline: true, queued: true } : { ...baseRecord, ...body, created_at: baseRecord?.created_at || now };
  } else if (path === '/api/subjects') {
    if (method === 'POST' && cached.data.subjects.some((item: any) => String(item.key) === String(body.key) || String(item.label).trim() === String(body.label || '').trim())) throw new ApiError('هذه المادة موجودة مسبقاً.', 409, null);
    if (method === 'PUT' && cached.data.subjects.some((item: any) => String(item.key) !== String(body.key) && String(item.label).trim() === String(body.label || '').trim())) throw new ApiError('يوجد مادة أخرى بالاسم نفسه.', 409, null);
    if (method === 'DELETE') {
      const usedInEntries = cached.data.entries.filter((item: any) => String(item.subject) === String(body.key)).length;
      const usedByTeachers = cached.data.teachers.filter((item: any) => String(item.subject) === String(body.key)).length;
      if (usedInEntries || usedByTeachers) throw new ApiError('لا يمكن حذف المادة لأنها مرتبطة بجدول أو مدرس. غيّر ارتباطاتها أولاً.', 409, null);
    }
    if (method !== 'POST') baseRecord = cached.data.subjects.find((item: any) => String(item.key) === String(body.key));
    if (method !== 'POST' && !baseRecord) throw new ApiError('المادة غير موجودة في النسخة المحلية.', 404, null);
    localResponse = method === 'DELETE' ? { ok: true, offline: true, queued: true } : { ...baseRecord, ...body, sort_order: baseRecord?.sort_order || cached.data.subjects.length + 1 };
  } else if (path === '/api/settings') {
    baseData = { ...cached.data.settings };
  } else if (isStudentResource(path)) {
    const studentResources = resources.filter((item) => isStudentResource(item.path) && Array.isArray(item.data?.students));
    if (!studentResources.length) throw new ApiError('ماكو نسخة محفوظة من قائمة التلاميذ على هذا الجهاز. افتح قسم التلاميذ بالإنترنت أولاً.', 0, null);
    const canonicalRoster = studentResources.find((item) => item.path === '/api/classes?resource=students') || studentResources[studentResources.length - 1];
    const allStudents = canonicalRoster.data.students;
    if (method === 'POST' && body.action === 'create') {
      body.id = body.id || makeOfflineId('st_off_');
      const duplicate = allStudents.some((item: any) => String(item.class_id) === String(body.class_id) && String(item.name).trim().toLocaleLowerCase() === String(body.name).trim().toLocaleLowerCase());
      if (duplicate) throw new ApiError('هذا التلميذ مسجل مسبقاً في الشعبة نفسها.', 409, null);
      localResponse = { id: body.id, class_id: String(body.class_id), name: String(body.name).trim(), student_code: body.student_code || null, offline: true };
    } else if (method === 'POST' && body.action === 'import') {
      body.rows = (body.rows || []).map((row: any) => ({ ...row, id: row.id || makeOfflineId('st_off_') }));
      const seen = new Set(allStudents.map((item: any) => String(item.class_id) + '|' + String(item.name).trim().toLocaleLowerCase()));
      let added = 0;
      for (const row of body.rows) {
        const key = String(row.class_id) + '|' + String(row.name).trim().toLocaleLowerCase();
        if (!seen.has(key)) { seen.add(key); added++; }
      }
      localResponse = { added, skipped: body.rows.length - added, invalid: 0, offline: true, queued: true };
    } else if (method === 'POST' && body.action === 'attendance') {
      baseData = studentResources.flatMap((item) => item.data.absences || []).filter((item: any) => String(item.class_id) === String(body.class_id) && String(item.attendance_date) === String(body.date));
      localResponse = { ok: true, absent: (body.absent_ids || []).length, offline: true, queued: true };
    } else {
      baseRecord = allStudents.find((item: any) => String(item.id) === String(body.id));
      if (!baseRecord) throw new ApiError('التلميذ غير موجود في النسخة المحلية.', 404, null);
      localResponse = method === 'DELETE' ? { ok: true, offline: true, queued: true } : { ...baseRecord, ...body };
    }
  } else if (path === '/api/auth') {
    const accountResources = resources.filter((item) => item.path === '/api/auth?list=accounts' && Array.isArray(item.data));
    if (!accountResources.length) throw new ApiError('افتح إدارة الحسابات بالإنترنت أولاً حتى تتوفر نسخة محلية.', 0, null);
    baseRecord = accountResources[accountResources.length - 1].data.find((item: any) => String(item.id) === String(body.id));
    if (!baseRecord) throw new ApiError('الحساب غير موجود في النسخة المحلية.', 404, null);
    localResponse = { ...baseRecord, ...body, offline: true, queued: true };
  }

  const operation: any = {
    id: typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : ('xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); })), accountId, schoolId: cached.schoolId, deviceId: getOfflineDeviceId(),
    path, method, body, createdAt: now, status: 'pending', attempts: 0,
  };
  if (baseRecord) operation.baseRecord = baseRecord;
  if (baseData !== undefined) operation.baseData = baseData;

  let nextData = cached.data;
  if (['/api/teachers', '/api/classes', '/api/subjects', '/api/settings'].includes(path)) nextData = applyOfflineDataMutation(cached.data, path, method, body, cached.schoolId);
  let nextResources = resources;
  if (isStudentResource(path)) nextResources = applyStudentResourceMutation(resources, method, body, accountId);
  if (path === '/api/auth') nextResources = applyAccountResourceMutation(resources, body);
  if ((path === '/api/teachers' || path === '/api/classes') && method === 'DELETE') nextResources = applyRelatedResourceMutation(nextResources, path, method, body);
  await enqueueOperationWithSnapshot(operation, { accountId, schoolId: cached.schoolId, savedAt: now, data: nextData }, nextResources);
  window.dispatchEvent(new Event('offline-data-updated'));
  return localResponse as T;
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

  if (method === 'GET' && !navigator.onLine && accountId) {
    const cachedResource = await loadOfflineResource(accountId, path);
    if (cachedResource !== null) return cachedResource as T;
    throw new ApiError('هذا القسم يحتاج تحميل بياناته بالإنترنت مرة واحدة حتى تقدر تفتحه دون إنترنت.', 0, null);
  }
  if (path === '/api/schedule' && (method === 'DELETE' || (method === 'POST' && (opts.body as any)?.action === 'bulk')) && !navigator.onLine) return queueOfflineScheduleWrite<T>(accountId, method, opts.body || {});
  if (method !== 'GET' && !navigator.onLine) {
    if (supportsOfflineMutation(path, method, opts.body)) return queueOfflineMutation<T>(path, method, opts.body || {});
    throw new ApiError('هذه العملية تحتاج اتصالاً بالإنترنت؛ لم يتم حفظ أي تغيير.', 0, null);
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
    if (path === '/api/schedule' && (method === 'DELETE' || (method === 'POST' && (opts.body as any)?.action === 'bulk'))) return queueOfflineScheduleWrite<T>(accountId, method, opts.body || {});
    if (method !== 'GET' && supportsOfflineMutation(path, method, opts.body)) return queueOfflineMutation<T>(path, method, opts.body || {});
    if (method === 'GET' && accountId) {
      const cachedResource = await loadOfflineResource(accountId, path);
      if (cachedResource !== null) return cachedResource as T;
    }
    throw new ApiError('تعذر الاتصال بالخادم. لم يتم إرسال التعديل.', 0, null);
  }

  let json: any = null;
  try { json = await res.json(); } catch { json = null; }

  if (res.status === 403 && json?.code === 'ADMIN_CODE_REQUIRED') {
    setAdminSession(null);
    if (!retried && prompter && (await prompter())) return api<T>(path, opts, true);
  }
  if (!res.ok) throw new ApiError(json?.error || ('حدث خطأ (' + res.status + ')'), res.status, json);

  if (method === 'GET' && accountId && path.startsWith('/api/')) {
    try { await saveResourceSnapshot(accountId, path, json); }
    catch (cacheError) { console.warn('API resource was not cached for offline use:', cacheError); }
  }

  if (path === '/api/schedule' && method === 'POST' && (opts.body as any)?.action === 'bulk' && accountId) {
    try {
      const body = opts.body as any;
      const cached = await loadSnapshot(accountId);
      const existing = cached?.data?.entries?.find((entry: any) => Number(entry.id) === Number(body?.id));
      const affected = new Set([body?.class_id, existing?.class_id].filter(Boolean).map(String));
      if (affected.size) {
        const pending = await listQueuedOperations(accountId);
        await Promise.all(pending.filter((item) => affected.has(item.body?.class_id)).map((item) => removeQueuedOperation(item.id)));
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

  if (path === '/api/auth' && (opts.body as any)?.action === 'verify_code' && json?.token && json?.expires_at) {
    setAdminSession({ token: json.token, expires_at: json.expires_at });
    try { await api('/api/offline', { method: 'POST', body: { action: 'issue_permit' } }, true); }
    catch (error) { console.warn('Offline permit could not be issued:', error); }
  }
  return json as T;
}

export async function restoreQueuedLocalChanges(accountId: string): Promise<any | null> {
  const [cached, queued, initialResources] = await Promise.all([loadSnapshot(accountId), listQueuedOperations(accountId), listResourceSnapshots(accountId)]);
  if (!cached || !queued.length) return cached?.data || null;
  let draft = cached.data;
  let resources = initialResources;
  for (const operation of queued) {
    try {
      if (operation.path === '/api/schedule' && operation.body?.action === 'bulk') {
        draft = applyScheduleChange(draft, 'POST', operation.body, cached.schoolId);
      } else if (['/api/teachers', '/api/classes', '/api/subjects', '/api/settings'].includes(operation.path)) {
        draft = applyOfflineDataMutation(draft, operation.path, operation.method, operation.body, cached.schoolId);
        if ((operation.path === '/api/teachers' || operation.path === '/api/classes') && operation.method === 'DELETE') resources = applyRelatedResourceMutation(resources, operation.path, operation.method, operation.body);
      } else if (isStudentResource(operation.path)) {
        resources = applyStudentResourceMutation(resources, operation.method, operation.body, accountId);
      } else if (operation.path === '/api/auth') {
        resources = applyAccountResourceMutation(resources, operation.body);
      }
    } catch (error) {
      console.warn('Could not replay one queued offline change:', operation.id, error);
    }
  }
  await Promise.all(resources.filter((resource) => resource.path !== '/api/data').map((resource) => saveResourceSnapshot(accountId, resource.path, resource.data)));
  await saveSnapshot(accountId, draft);
  return draft;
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
    await restoreQueuedLocalChanges(accountId);
    window.dispatchEvent(new Event('offline-data-updated'));
    return { synced: 0, failed: queued.filter((item) => item.status === 'failed').length, pending: queued.filter((item) => item.status === 'pending').length, blocked: queued.length > 0 };
  }
  const allQueued = await listQueuedOperations(accountId);
  const queued = allQueued.filter((item) => item.status === 'pending').slice(0, 20);
  if (!queued.length) {
    const failedCount = allQueued.filter((item) => item.status === 'failed').length;
    return { synced: 0, failed: failedCount, pending: 0, blocked: failedCount > 0 };
  }

  syncInFlight = true;
  let synced = 0;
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
          baseRecord: item.baseRecord,
          baseData: item.baseData,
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
      }
    }
    const remaining = await listQueuedOperations(accountId);
    await restoreQueuedLocalChanges(accountId);
    window.dispatchEvent(new Event('offline-data-updated'));
    const pendingCount = remaining.filter((item) => item.status === 'pending').length;
    const failedCount = remaining.filter((item) => item.status === 'failed').length;
    if (synced > 0 && pendingCount === 0 && failedCount === 0) window.dispatchEvent(new Event('offline-sync-completed'));
    if (pendingCount > 0 && synced > 0) window.setTimeout(() => { void syncQueuedOperations(); }, 500);
    return { synced, failed: failedCount, pending: pendingCount, blocked: failedCount > 0 };
  } finally {
    syncInFlight = false;
  }
}
