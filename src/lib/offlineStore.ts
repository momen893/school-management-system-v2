import type { AppData } from './types';

const DB_NAME = 'school-management-offline';
const DB_VERSION = 1;
const SNAPSHOTS = 'snapshots';
const OPERATIONS = 'operations';

export type QueuedOperation = {
  id: string;
  accountId: string;
  schoolId: string;
  path: string;
  method: 'POST' | 'PUT' | 'DELETE';
  body: unknown;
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

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('التخزين المحلي غير مدعوم في هذا المتصفح'));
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
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('تعذر فتح التخزين المحلي'));
  });
}

export async function saveSnapshot(accountId: string, data: AppData): Promise<void> {
  if (!accountId || !data?.me?.school?.id) return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SNAPSHOTS, 'readwrite');
    tx.objectStore(SNAPSHOTS).put({
      accountId,
      schoolId: data.me.school.id,
      savedAt: new Date().toISOString(),
      data,
    } satisfies CachedSnapshot);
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

export async function clearOfflineAccount(accountId: string): Promise<void> {
  if (!accountId) return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([SNAPSHOTS, OPERATIONS], 'readwrite');
    tx.objectStore(SNAPSHOTS).delete(accountId);
    const index = tx.objectStore(OPERATIONS).index('byAccount');
    const request = index.openKeyCursor(IDBKeyRange.only(accountId));
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        tx.objectStore(OPERATIONS).delete(cursor.primaryKey);
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('تعذر مسح بيانات الحساب المحلية'));
  });
  db.close();
}
