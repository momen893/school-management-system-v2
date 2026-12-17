import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import type { AppData, ClassRow, Conflict, Me, Perm, Subject, Teacher } from '../lib/types';
import { findAllConflicts } from '../lib/conflicts';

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
  const [data, setData] = useState<AppData>(empty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const d = await api<AppData>('/api/data');
      setData(d);
      setError(null);
    } catch (e: any) {
      setError(e.message || 'تعذر تحميل البيانات');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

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
      schoolName: data.settings.school_name || data.me?.school.name || 'المدرسة الابتدائية',
      me: data.me,
      // write permissions are principal-only (mirrors the server rule)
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
