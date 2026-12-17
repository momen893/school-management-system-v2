import { api } from './api';

export async function downloadBackup() {
  const data = await api('/api/backup');
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `school_backup_${new Date().toISOString().split('T')[0]}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export interface RestoreResult {
  ok: boolean;
  mode: string;
  teachers: number;
  classes: number;
  entries: number;
  skipped: string[];
}

export async function restoreBackup(data: unknown, mode: 'merge' | 'replace') {
  return api<RestoreResult>('/api/backup', { method: 'POST', body: { data, mode } });
}

export const LEGACY_KEY = 'schoolManagementData';

export function readLegacyLocalData(): any | null {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const hasTeachers = Array.isArray(parsed?.teachers) && parsed.teachers.length > 0;
    return hasTeachers ? parsed : null;
  } catch {
    return null;
  }
}
