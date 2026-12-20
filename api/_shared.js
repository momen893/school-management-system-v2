import supabase from './db-client.js';
import crypto from 'node:crypto';

export const DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];
export const PERIOD_COUNT = 6;
export const GRADES = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس'];
export const SECTION_LABELS = { A: 'أ', B: 'ب', C: 'ج', D: 'د', E: 'هـ' };

// Multi-school tables: every row carries school_id and every query is scoped by it.
export const T = {
  schools: 'sm_schools',
  accounts: 'sm_accounts',
  classes: 'sm_classes',
  teachers: 'sm_teachers',
  teacherSubjects: 'sm_teacher_subjects',
  teacherAttendance: 'sm_teacher_attendance',
  subjects: 'sm_subjects',
  entries: 'sm_entries',
  settings: 'sm_settings',
  activities: 'sm_activities',
  adminSessions: 'sm_admin_sessions',
  offlineOperations: 'sm_offline_operations',
  notifications: 'sm_notifications',
  notificationReads: 'sm_notification_reads',
  pushSubscriptions: 'sm_push_subscriptions',
};

// Write permissions are reserved to the principal (after admin-code verification).
export const WRITE_PERMS = ['manage_teachers', 'manage_classes', 'manage_subjects', 'manage_schedule', 'manage_settings'];
export const DEFAULT_ADMIN_CODE = '12341234';

export const PERMS = ['manage_teachers', 'manage_classes', 'manage_subjects', 'manage_schedule', 'view_all', 'export', 'backup', 'manage_settings'];
export const DEFAULT_PERMS = {
  principal: Object.fromEntries(PERMS.map((p) => [p, true])),
  deputy: { manage_teachers: true, manage_classes: true, manage_subjects: true, manage_schedule: true, view_all: true, export: true, backup: false, manage_settings: false },
  teacher: { export: true },
};
export const USER_DOMAIN = 'school.com';

export function cors(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Admin-Token, X-Offline-Permit');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

export function permsFor(account) {
  if (account.role === 'principal') return { ...DEFAULT_PERMS.principal };
  const base = DEFAULT_PERMS[account.role] || {};
  const custom = account.permissions && typeof account.permissions === 'object' ? account.permissions : {};
  const out = {};
  for (const p of PERMS) out[p] = !!(p in custom ? custom[p] : base[p]);
  // Only the principal may modify data; teachers see only their own timetable.
  for (const p of WRITE_PERMS) out[p] = false;
  if (account.role === 'teacher') {
    for (const p of PERMS) out[p] = false;
  }
  return out;
}

/**
 * Verifies the Supabase JWT, then resolves the caller's school account.
 * Returns a context object used by every route for school scoping and permission checks.
 */
export async function requireUser(req, res) {
  const token = (req.headers.authorization || '').replace('Bearer ', '').trim();
  if (!token || token === 'undefined' || token === 'null') {
    res.status(401).json({ error: 'يجب تسجيل الدخول أولاً' });
    return null;
  }
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) {
    res.status(401).json({ error: 'انتهت الجلسة، يرجى تسجيل الدخول مجدداً' });
    return null;
  }
  const user = data.user;
  let { data: account } = await supabase.from(T.accounts).select('*').eq('id', user.id).maybeSingle();
  if (!account) {
    const { migrateLegacy } = await import('./_migrate.js');
    account = await migrateLegacy(user);
  }
  if (!account) {
    res.status(403).json({ error: 'هذا الحساب غير مرتبط بأي مدرسة. سجّل مدرسة جديدة أو اطلب من مدير مدرستك إنشاء حساب لك.' });
    return null;
  }
  if (account.active === false) {
    res.status(403).json({ error: 'تم إيقاف هذا الحساب من قِبل مدير المدرسة' });
    return null;
  }
  const perms = permsFor(account);
  return {
    user,
    account,
    school_id: account.school_id,
    role: account.role,
    perms,
    can: (p) => account.role === 'principal' || !!perms[p],
    restrictedTeacher: account.role === 'teacher',
  };
}

export const sha256 = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');

/**
 * Every create/update/delete goes through this check:
 *  1) caller must be the school's principal, and
 *  2) caller must hold a live admin-code session (X-Admin-Token) stored (hashed) in the database.
 */
export async function requireAdminWrite(ctx, req, res) {
  if (ctx.role !== 'principal') {
    res.status(403).json({ error: 'الإضافة والتعديل والحذف متاحة لمدير المدرسة فقط', code: 'PRINCIPAL_ONLY' });
    return false;
  }
  const token = String(req.headers['x-admin-token'] || '').trim();
  if (token) {
    const { data } = await supabase
      .from(T.adminSessions)
      .select('id,expires_at')
      .eq('id', sha256(token))
      .eq('account_id', ctx.account.id)
      .eq('school_id', ctx.school_id)
      .maybeSingle();
    if (data && new Date(data.expires_at).getTime() > Date.now()) return true;
  }
  res.status(403).json({ error: 'يلزم إدخال رمز المدير للتحقق من هويتك قبل التعديل', code: 'ADMIN_CODE_REQUIRED' });
  return false;
}

export function deny(res, msg) {
  res.status(403).json({ error: msg || 'ليس لديك صلاحية لتنفيذ هذه العملية' });
}

export async function logActivity(ctx, text, type = 'system') {
  try {
    await supabase.from(T.activities).insert({ school_id: ctx.school_id, text, type, actor: ctx.account?.full_name || null });
  } catch (e) {
    console.error('activity log failed', e);
  }
}

export function sectionLabel(section) {
  return SECTION_LABELS[section] || section;
}

export function className(cls) {
  if (!cls) return 'صف محذوف';
  return cls.name || `الصف ${cls.grade} ${sectionLabel(cls.section)}`;
}

export function classFullLabel(cls) {
  if (!cls) return 'صف محذوف';
  return `الصف ${cls.grade} – الشعبة ${sectionLabel(cls.section)}`;
}

export function sendError(res, err) {
  console.error('API error:', err);
  res.status(500).json({ error: err?.message || 'حدث خطأ غير متوقع في الخادم' });
}

export const DEFAULT_SUBJECTS = [
  ['عربي', 'اللغة العربية', '#ef4444'],
  ['رياضيات', 'الرياضيات', '#3b82f6'],
  ['علوم', 'العلوم', '#10b981'],
  ['إنجليزي', 'اللغة الإنجليزية', '#a855f7'],
  ['تربية إسلامية', 'التربية الإسلامية', '#f59e0b'],
  ['اجتماعيات', 'الدراسات الاجتماعية', '#ec4899'],
  ['ريادة', 'التربية الرياضية', '#14b8a6'],
  ['فنون', 'التربية الفنية', '#8b5cf6'],
  ['حاسوب', 'الحاسب الآلي', '#06b6d4'],
];
