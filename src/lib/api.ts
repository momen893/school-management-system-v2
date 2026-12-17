import supabase from './supabase';

export class ApiError extends Error {
  status: number;
  payload: any;
  constructor(message: string, status: number, payload: any) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

// ---- Principal admin-code session (token issued by the server after verifying the admin code)
const ADMIN_KEY = 'sms_admin_token';
export function getAdminSession(): { token: string; expires_at: string } | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(ADMIN_KEY) || 'null');
    if (s && new Date(s.expires_at).getTime() > Date.now()) return s;
  } catch {
    /* ignore */
  }
  return null;
}
export function setAdminSession(s: { token: string; expires_at: string } | null) {
  if (s) sessionStorage.setItem(ADMIN_KEY, JSON.stringify(s));
  else sessionStorage.removeItem(ADMIN_KEY);
  window.dispatchEvent(new Event('admin-session'));
}
let prompter: (() => Promise<boolean>) | null = null;
export function setAdminCodePrompter(fn: (() => Promise<boolean>) | null) {
  prompter = fn;
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}, retried = false): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const admin = getAdminSession();
  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(admin ? { 'X-Admin-Token': admin.token } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError('تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت.', 0, null);
  }
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (res.status === 403 && json?.code === 'ADMIN_CODE_REQUIRED') {
    setAdminSession(null);
    if (!retried && prompter && (await prompter())) return api<T>(path, opts, true);
  }
  if (!res.ok) throw new ApiError(json?.error || `حدث خطأ (${res.status})`, res.status, json);
  return json as T;
}
