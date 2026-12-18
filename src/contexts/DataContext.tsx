import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, syncQueuedOperations } from '../lib/api';
import type { AppData, ClassRow, Conflict, Me, Perm, Subject, Teacher } from '../lib/types';
import { findAllConflicts } from '../lib/conflicts';
import { useAuth } from './AuthContext';
import { loadSnapshot, saveSnapshot } from '../lib/offlineStore';

interface DataCtx {
  data: AppData;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  classById: Map<string, ClassRow>;
  teacherById: Map<string, Teacher>;
  subjectByKey: Map<string, Subject>;
  conflicts: Conflict[];
  subjectLabel: (key: string | null | undefined) => string;
  subjectColor: (key: string | null | undefined) => string;
  schoolName: string;
  me: Me | null;
  can: (p: Perm) => boolean;
  isPrincipal: boolean;
  restrictedTeacher: boolean;
}

const empty: AppData = { me: null, accounts_count: 0, classes: [], teachers: [], subjects: [], entries: [], settings: {}, activities: [] };
const Ctx = createContext<DataCtx | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const accountId = session?.user?.id || '';
  const [data, setData] = useState<AppData>(empty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api<AppData>('/api/data');
      setData(d);
      setError(null);
      if (accountId) {
        try { await saveSnapshot(accountId, d); } catch (cacheError) { console.warn('Offline snapshot was not saved:', cacheError); }
      }
    } catch (e: any) {
      const isNetworkFailure = !navigator.onLine || e?.status === 0 || e instanceof TypeError;
      if (isNetworkFailure && accountId) {
        try {
          const cached = await loadSnapshot(accountId);
          if (cached?.data?.me?.id === accountId) {
            setData(cached.data);
            setError(null);
            return;
          }
        } catch (cacheError) {
          console.warn('Offline snapshot could not be read:', cacheError);
        }
      }
      setError(e.message || 'تعذر تحميل بيانات المدرسة');
    } finally {
      setLoading(false);
    }
  }, [accountId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!accountId) return;
    let active = true;
    const refreshLocal = async () => {
      try {
        const cached = await loadSnapshot(accountId);
        if (active && cached?.data?.me?.id === accountId) setData(cached.data);
      } catch (cacheError) {
        console.warn('Offline snapshot refresh failed:', cacheError);
      }
    };
    const onOfflineUpdate = () => { void refreshLocal(); };
    const onOnline = async () => {
      let safeToReload = false;
      try {
        const result = await syncQueuedOperations();
        safeToReload = result.pending === 0 && result.failed === 0 && !result.blocked;
      } catch (syncError) {
        console.warn('Offline schedule sync failed:', syncError);
      }
      if (active && safeToReload) await reload();
    };
    window.addEventListener('offline-data-updated', onOfflineUpdate);
    window.addEventListener('online', onOnline);
    if (navigator.onLine) void onOnline();
    return () => {
      active = false;
      window.removeEventListener('offline-data-updated', onOfflineUpdate);
      window.removeEventListener('online', onOnline);
    };
  }, [accountId, reload]);

  const value = useMemo<DataCtx>(() => {
    const classById = new Map(data.classes.map((c) => [c.id, c]));
    const teacherById = new Map(data.teachers.map((t) => [t.id, t]));
    const subjectByKey = new Map(data.subjects.map((s) => [s.key, s]));
    return {
      data,
      loading,
      error,
      reload,
      classById,
      teacherById,
      subjectByKey,
      conflicts: findAllConflicts(data.entries, data.classes, data.teachers),
      subjectLabel: (k) => (k ? subjectByKey.get(k)?.label || k : '—'),
      subjectColor: (k) => (k ? subjectByKey.get(k)?.color || '#64748b' : '#64748b'),
      schoolName: data.settings.school_name || data.me?.school.name || 'مدرستي',
      me: data.me,
      can: (p) => data.me?.role === 'principal' || (!p.startsWith('manage_') && !!data.me?.perms?.[p]),
      isPrincipal: data.me?.role === 'principal',
      restrictedTeacher: data.me?.role === 'teacher' && !data.me?.perms?.view_all,
    };
  }, [data, loading, error, reload]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useData() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useData outside provider');
  return c;
}
