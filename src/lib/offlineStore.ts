import type { AppData } from './types';

const DB_NAME = 'school-management-offline';
const DB_VERSION = 3;
const SNAPSHOTS = 'snapshots';
const OPERATIONS = 'operations';
const PERMITS = 'permits';
const RESOURCES = 'resources';

export type QueuedOperation = {
  id: string;
  accountId: string;
  schoolId: string;
  deviceId: string;
  path: string;
  method: 'POST' | 'PUT' | 'DELETE';
  body: any;
  baseRecord?: any;
  baseData?: any;
  createdAt: string;
  status: 'pending' | 'syncing' | 'failed';
  attempts: number;
  lastError?: string;
};

export type CachedSnapshot = {
  accountId: string;
  schoolId: string;
  savedAt: string;
  data: AppData;
};

export type CachedResource = {
  key: string;
  accountId: string;
  path: string;
  savedAt: string;
  data: any;
};

export type OfflinePermit = {
  accountId: string;
  schoolId: string;
  token: string;
  publicKey: string;
  issuedAt: string;
  expiresAt: string;
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('التخزين المحلي غير مدعوم في هذا الجهاز'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SNAPSHOTS)) db.createObjectStore(SNAPSHOTS, { keyPath: 'accountId' });
      if (!db.objectStoreNames.contains(OPERATIONS)) {
        const store = db.createObjectStore(OPERATIONS, { keyPath: 'id' });
        store.createIndex('byAccount', 'accountId', { unique: false });
        store.createIndex('byStatus', 'status', { unique: false });
      }
      if (!db.objectStoreNames.contains(PERMITS)) db.createObjectStore(PERMITS, { keyPath: 'accountId' });
      if (!db.objectStoreNames.contains(RESOURCES)) {
        const resources = db.createObjectStore(RESOURCES, { keyPath: 'key' });
        resources.createIndex('byAccount', 'accountId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('تعذر فتح التخزين المحلي'));
  });
}

export async function saveSnapshot(accountId: string, data: AppData): Promise<void> {
  const schoolId = data.me?.school?.id;
  if (!accountId || !schoolId) return;
  const db = await openDatabase();
  const savedAt = new Date().toISOString();
  const snapshot = { accountId, schoolId, savedAt, data } satisfies CachedSnapshot;
  const apiResource = { key: accountId + '|/api/data', accountId, path: '/api/data', savedAt, data } satisfies CachedResource;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([SNAPSHOTS, RESOURCES], 'readwrite');
    tx.objectStore(SNAPSHOTS).put(snapshot);
    tx.objectStore(RESOURCES).put(apiResource);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('تعذر حفظ نسخة البيانات محلياً'));
    tx.onabort = () => reject(tx.error || new Error('تم إلغاء حفظ البيانات محلياً'));
  });
  db.close();
}

export async function loadSnapshot(accountId: string): Promise<CachedSnapshot | null> {
  if (!accountId) return null;
  const db = await openDatabase();
  const result = await new Promise<CachedSnapshot | null>((resolve, reject) => {
    const tx = db.transaction(SNAPSHOTS, 'readonly');
    const request = tx.objectStore(SNAPSHOTS).get(accountId);
    request.onsuccess = () => resolve((request.result as CachedSnapshot | undefined) || null);
    request.onerror = () => reject(request.error || new Error('تعذر قراءة النسخة المحلية'));
  });
  db.close();
  return result;
}

export async function saveResourceSnapshot(accountId: string, path: string, data: any): Promise<void> {
  if (!accountId || !path) return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(RESOURCES, 'readwrite');
    tx.objectStore(RESOURCES).put({ key: accountId + '|' + path, accountId, path, savedAt: new Date().toISOString(), data } satisfies CachedResource);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('تعذر حفظ بيانات القسم محلياً'));
    tx.onabort = () => reject(tx.error || new Error('تم إلغاء حفظ بيانات القسم محلياً'));
  });
  db.close();
}

export async function loadResourceSnapshot(accountId: string, path: string): Promise<any | null> {
  if (!accountId || !path) return null;
  const db = await openDatabase();
  const result = await new Promise<any | null>((resolve, reject) => {
    const tx = db.transaction(RESOURCES, 'readonly');
    const request = tx.objectStore(RESOURCES).get(accountId + '|' + path);
    request.onsuccess = () => resolve(request.result?.data ?? null);
    request.onerror = () => reject(request.error || new Error('تعذر قراءة بيانات القسم المحلية'));
  });
  db.close();
  return result;
}

export async function listResourceSnapshots(accountId: string): Promise<CachedResource[]> {
  if (!accountId) return [];
  const db = await openDatabase();
  const result = await new Promise<CachedResource[]>((resolve, reject) => {
    const tx = db.transaction(RESOURCES, 'readonly');
    const request = tx.objectStore(RESOURCES).index('byAccount').getAll(accountId);
    request.onsuccess = () => resolve((request.result as CachedResource[]) || []);
    request.onerror = () => reject(request.error || new Error('تعذر قراءة نسخ الأقسام المحلية'));
  });
  db.close();
  return result.sort((a, b) => a.savedAt.localeCompare(b.savedAt));
}

export async function enqueueOperationWithSnapshot(
  operation: QueuedOperation,
  snapshot: CachedSnapshot,
  resources: CachedResource[] = [],
): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([SNAPSHOTS, OPERATIONS, RESOURCES], 'readwrite');
    tx.objectStore(OPERATIONS).add(operation);
    tx.objectStore(SNAPSHOTS).put(snapshot);
    const resourceStore = tx.objectStore(RESOURCES);
    for (const resource of resources) resourceStore.put(resource);
    resourceStore.put({ key: snapshot.accountId + '|/api/data', accountId: snapshot.accountId, path: '/api/data', savedAt: snapshot.savedAt, data: snapshot.data } satisfies CachedResource);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('تعذر حفظ التعديل المحلي وطابور المزامنة'));
    tx.onabort = () => reject(tx.error || new Error('تم إلغاء حفظ التعديل المحلي'));
  });
  db.close();
}

export async function enqueueOperation(operation: QueuedOperation): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(OPERATIONS, 'readwrite');
    tx.objectStore(OPERATIONS).add(operation);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('تعذر إضافة العملية إلى طابور المزامنة'));
    tx.onabort = () => reject(tx.error || new Error('تم إلغاء إضافة العملية'));
  });
  db.close();
}

export async function listQueuedOperations(accountId: string): Promise<QueuedOperation[]> {
  if (!accountId) return [];
  const db = await openDatabase();
  const result = await new Promise<QueuedOperation[]>((resolve, reject) => {
    const tx = db.transaction(OPERATIONS, 'readonly');
    const request = tx.objectStore(OPERATIONS).index('byAccount').getAll(accountId);
    request.onsuccess = () => resolve((request.result as QueuedOperation[]).filter((item) => item.status !== 'syncing'));
    request.onerror = () => reject(request.error || new Error('تعذر قراءة طابور المزامنة'));
  });
  db.close();
  return result.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function removeQueuedOperation(id: string): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(OPERATIONS, 'readwrite');
    tx.objectStore(OPERATIONS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('تعذر حذف العملية المكتملة'));
  });
  db.close();
}

export async function markQueuedOperation(id: string, status: 'pending' | 'failed', lastError?: string): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(OPERATIONS, 'readwrite');
    const store = tx.objectStore(OPERATIONS);
    const request = store.get(id);
    request.onsuccess = () => {
      const current = request.result as QueuedOperation | undefined;
      if (current) store.put({ ...current, status, attempts: (current.attempts || 0) + 1, lastError });
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('تعذر تحديث حالة المزامنة'));
  });
  db.close();
}

export async function saveOfflinePermit(accountId: string, value: any): Promise<void> {
  if (!accountId || !value?.token || !value?.public_key || !value?.school_id) return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(PERMITS, 'readwrite');
    tx.objectStore(PERMITS).put({
      accountId,
      schoolId: String(value.school_id),
      token: String(value.token),
      publicKey: String(value.public_key),
      issuedAt: String(value.issued_at || ''),
      expiresAt: String(value.expires_at || ''),
    } satisfies OfflinePermit);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('تعذر حفظ تصريح العمل دون إنترنت'));
  });
  db.close();
}

export async function loadOfflinePermit(accountId: string): Promise<OfflinePermit | null> {
  if (!accountId) return null;
  const db = await openDatabase();
  const result = await new Promise<OfflinePermit | null>((resolve, reject) => {
    const tx = db.transaction(PERMITS, 'readonly');
    const request = tx.objectStore(PERMITS).get(accountId);
    request.onsuccess = () => resolve((request.result as OfflinePermit | undefined) || null);
    request.onerror = () => reject(request.error || new Error('تعذر قراءة تصريح العمل دون إنترنت'));
  });
  db.close();
  return result;
}

function decodeBase64(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export async function verifyOfflinePermit(permit: OfflinePermit, accountId: string, schoolId: string): Promise<boolean> {
  try {
    if (!permit?.token || !permit.publicKey || permit.accountId !== accountId || permit.schoolId !== schoolId) return false;
    if (new Date(permit.expiresAt).getTime() <= Date.now()) return false;
    const [payloadPart, signaturePart] = permit.token.split('.');
    if (!payloadPart || !signaturePart) return false;
    const payload = JSON.parse(new TextDecoder().decode(decodeBase64(payloadPart)));
    if (payload.account_id !== accountId || payload.school_id !== schoolId || payload.role !== 'principal') return false;
    if (payload.exp <= Date.now() || payload.iat > Date.now() + 60000) return false;
    const key = await crypto.subtle.importKey('spki', toArrayBuffer(decodeBase64(permit.publicKey)), { name: 'Ed25519' } as Algorithm, false, ['verify']);
    const signature = toArrayBuffer(decodeBase64(signaturePart));
    const message = toArrayBuffer(new TextEncoder().encode(payloadPart));
    return await crypto.subtle.verify({ name: 'Ed25519' } as Algorithm, key, signature, message);
  } catch {
    return false;
  }
}

export function getOfflineDeviceId(): string {
  const key = 'sms_offline_device_id';
  try {
    let id = localStorage.getItem(key);
    if (!id) {
      id = typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : 'device-' + Date.now() + '-' + Math.random().toString(36).slice(2);
      localStorage.setItem(key, id);
    }
    return id;
  } catch {
    return typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : 'device-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  }
}

export function applyScheduleChange(data: AppData, method: string, body: any, schoolId: string): AppData {
  let entries = [...(data.entries as any[])];
  const now = new Date().toISOString();
  if (method === 'POST' && body?.action === 'bulk') {
    const classId = String(body.class_id || '');
    const rows = (Array.isArray(body.entries) ? body.entries : []).map((entry: any, index: number) => {
      const teacher = data.teachers.find((item: any) => item.id === entry.teacher_id);
      return {
        id: -(Date.now() * 1000 + index + 1),
        school_id: schoolId,
        class_id: classId,
        teacher_id: String(entry.teacher_id),
        day: String(entry.day),
        period: Number(entry.period),
        subject: entry.subject || teacher?.subject || '',
        created_at: now,
        updated_at: now,
      };
    });
    entries = [...entries.filter((entry: any) => entry.class_id !== classId), ...rows];
  } else if (method === 'POST') {
    const classId = String(body.class_id || '');
    const teacher = data.teachers.find((item: any) => item.id === body.teacher_id);
    const row = {
      school_id: schoolId,
      class_id: classId,
      teacher_id: String(body.teacher_id || ''),
      day: String(body.day || ''),
      period: Number(body.period),
      subject: body.subject || teacher?.subject || '',
      updated_at: now,
    };
    const slotOwner = entries.find((entry: any) => entry.class_id === classId && entry.day === row.day && Number(entry.period) === row.period);
    if (slotOwner) entries = entries.map((entry: any) => entry.id === slotOwner.id ? { ...entry, ...row } : entry);
    else entries.push({ ...row, id: -(Date.now() * 1000), created_at: now });
  } else if (method === 'PUT') {
    const id = Number(body.id);
    const index = entries.findIndex((entry: any) => Number(entry.id) === id);
    if (index < 0) throw new Error('الحصة غير موجودة في النسخة المحلية. حدّث بيانات المدرسة قبل فصل الإنترنت.');
    const teacher = data.teachers.find((item: any) => item.id === body.teacher_id);
    entries[index] = {
      ...entries[index],
      class_id: String(body.class_id || entries[index].class_id),
      teacher_id: String(body.teacher_id || ''),
      day: String(body.day || ''),
      period: Number(body.period),
      subject: body.subject || teacher?.subject || '',
      updated_at: now,
    };
  } else if (method === 'DELETE') {
    const id = Number(body.id);
    entries = entries.filter((entry: any) => Number(entry.id) !== id);
  } else {
    throw new Error('نوع تعديل الجدول غير مدعوم دون إنترنت');
  }
  return { ...data, entries } as AppData;
}

export function applyOfflineDataMutation(data: AppData, path: string, method: string, body: any, _schoolId: string): AppData {
  const route = path.split('?')[0];
  const now = new Date().toISOString();
  if (route === '/api/teachers') {
    const rows = [...data.teachers];
    const id = String(body?.id || '');
    const assignments: { subject: string; classes: string[] }[] = Array.isArray(body?.assignments) && body.assignments.length
      ? body.assignments.map((item: any) => ({ subject: String(item.subject || ''), classes: Array.isArray(item.classes) ? [...new Set<string>(item.classes.map((value: any) => String(value)))] : [] })).filter((item: { subject: string; classes: string[] }) => item.subject)
      : [{ subject: String(body?.subject || ''), classes: Array.isArray(body?.classes) ? body.classes.map((value: any) => String(value)) : [] }];
    const primary: { subject: string; classes: string[] } = assignments[0] || { subject: String(body?.subject || ''), classes: [] };
    const allClasses: string[] = [...new Set<string>(assignments.flatMap((item) => item.classes))];
    const teacherPatch = { name: String(body.name || '').trim(), subject: primary.subject, phone: body.phone ? String(body.phone) : null, classes: allClasses, assignments };
    if (method === 'POST') rows.push({ id, ...teacherPatch, created_at: now });
    else if (method === 'PUT') {
      const index = rows.findIndex((row) => row.id === id);
      if (index >= 0) rows[index] = { ...rows[index], ...teacherPatch };
    } else if (method === 'DELETE') {
      const me = data.me?.teacher_id === id ? { ...data.me, teacher_id: null } : data.me;
      return { ...data, me, teachers: rows.filter((row) => row.id !== id), entries: data.entries.filter((entry) => entry.teacher_id !== id) };
    }
    return { ...data, teachers: rows };
  }
  if (route === '/api/classes') {
    const rows = [...data.classes];
    const id = String(body?.id || '');
    const grades = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس'];
    const grade = String(body.grade || '');
    const section = String(body.section || '');
    const sectionLabel = section === 'A' ? 'ألف' : section === 'B' ? 'باء' : section;
    const row = { id, grade, section, name: String(body.name || '').trim() || ('الصف ' + grade + ' ' + sectionLabel), grade_order: grades.indexOf(grade) + 1, created_at: now };
    if (method === 'POST') rows.push(row);
    else if (method === 'PUT') {
      const index = rows.findIndex((item) => item.id === id);
      if (index >= 0) rows[index] = { ...rows[index], grade: row.grade, section: row.section, name: row.name, grade_order: row.grade_order };
    } else if (method === 'DELETE') {
      const teachers = data.teachers.map((teacher) => ({ ...teacher, classes: teacher.classes.filter((classId) => classId !== id), assignments: (teacher.assignments || []).map((item) => ({ ...item, classes: (item.classes || []).filter((classId) => classId !== id) })) }));
      return { ...data, classes: rows.filter((item) => item.id !== id), teachers, entries: data.entries.filter((entry) => entry.class_id !== id) };
    }
    return { ...data, classes: rows };
  }
  if (route === '/api/subjects') {
    const rows = [...data.subjects];
    const key = String(body?.key || '');
    if (method === 'POST') rows.push({ key, label: String(body.label || ''), color: String(body.color || '#10b981'), grades: Array.isArray(body.grades) ? body.grades.map(String) : [], sort_order: rows.length + 1 });
    else if (method === 'PUT') {
      const index = rows.findIndex((item) => item.key === key);
      if (index >= 0) rows[index] = { ...rows[index], label: String(body.label || rows[index].label), color: String(body.color || rows[index].color), grades: Array.isArray(body.grades) ? body.grades.map(String) : rows[index].grades };
    } else if (method === 'DELETE') return { ...data, subjects: rows.filter((item) => item.key !== key) };
    return { ...data, subjects: rows };
  }
  if (route === '/api/settings' && method === 'PUT') {
    const settings = { ...data.settings };
    for (const [key, value] of Object.entries(body || {})) if (typeof value === 'string') settings[key] = value;
    const me = body.school_name && data.me ? { ...data.me, school: { ...data.me.school, name: String(body.school_name) } } : data.me;
    return { ...data, settings, me };
  }
  return data;
}

export async function clearOfflineAccount(accountId: string): Promise<void> {
  if (!accountId) return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([SNAPSHOTS, OPERATIONS, PERMITS, RESOURCES], 'readwrite');
    tx.objectStore(SNAPSHOTS).delete(accountId);
    tx.objectStore(PERMITS).delete(accountId);
    const resourceStore = tx.objectStore(RESOURCES);
    const resourceRequest = resourceStore.index('byAccount').openKeyCursor(IDBKeyRange.only(accountId));
    resourceRequest.onsuccess = () => {
      const cursor = resourceRequest.result;
      if (cursor) { resourceStore.delete(cursor.primaryKey); cursor.continue(); }
    };
    const store = tx.objectStore(OPERATIONS);
    const request = store.index('byAccount').openKeyCursor(IDBKeyRange.only(accountId));
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        store.delete(cursor.primaryKey);
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('تعذر مسح بيانات الحساب المحلية'));
  });
  db.close();
}
