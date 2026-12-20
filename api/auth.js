import supabase from './db-client.js';
import crypto from 'node:crypto';
import { cors, requireUser, sendError, logActivity, deny, requireAdminWrite, sha256, T, PERMS, DEFAULT_PERMS, USER_DOMAIN, GRADES, DEFAULT_SUBJECTS, DEFAULT_ADMIN_CODE, permsFor } from './_shared.js';

const SESSION_MINUTES = 60;
const MAX_FAILS = 5;
const LOCK_MINUTES = 10;

// Admin code is stored only as a salted scrypt hash (never plain text)
function hashCode(code) {
  const salt = crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(String(code), salt, 64).toString('hex');
  return `scrypt$${salt}$${h}`;
}
function verifyHash(code, stored) {
  const [alg, salt, h] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !salt || !h) return false;
  const calc = crypto.scryptSync(String(code), salt, 64);
  const exp = Buffer.from(h, 'hex');
  return exp.length === calc.length && crypto.timingSafeEqual(exp, calc);
}
async function getSetting(sid, key) {
  const { data } = await supabase.from(T.settings).select('value').eq('id', `${sid}:${key}`).maybeSingle();
  return data?.value ?? null;
}
async function setSetting(sid, key, value) {
  await supabase.from(T.settings).upsert({ id: `${sid}:${key}`, school_id: sid, key, value }, { onConflict: 'id' });
}
async function checkCode(sid, code) {
  const stored = await getSetting(sid, 'admin_code_hash');
  if (!stored) return String(code) === DEFAULT_ADMIN_CODE;
  return verifyHash(code, stored);
}
function codeStrengthError(code) {
  const c = String(code || '');
  if (c.length < 8) return 'الرمز الجديد يجب أن يكون 8 خانات على الأقل';
  if (c === DEFAULT_ADMIN_CODE) return 'لا يمكن استخدام الرمز الابتدائي';
  if (/^(.)\1+$/.test(c)) return 'الرمز ضعيف (خانات متكررة)';
  if ('0123456789012345678901234567890'.includes(c) || '9876543210987654321098765432109'.includes(c)) return 'الرمز ضعيف (أرقام متسلسلة)';
  if (/^(.{1,4})\1+$/.test(c)) return 'الرمز ضعيف (نمط متكرر)';
  return null;
}

async function adminCodeAction(ctx, req, res) {
  const sid = ctx.school_id;
  const action = req.body.action;
  if (ctx.role !== 'principal') return deny(res, 'رمز المدير خاص بمدير المدرسة فقط');
  const failKey = `admin_code_fail_${ctx.account.id}`;

  if (action === 'lock') {
    const token = String(req.headers['x-admin-token'] || '');
    if (token) await supabase.from(T.adminSessions).delete().eq('id', sha256(token)).eq('account_id', ctx.account.id);
    return res.status(200).json({ ok: true });
  }

  if (action === 'verify_code') {
    let fails = { count: 0, until: 0 };
    try { fails = JSON.parse((await getSetting(sid, failKey)) || '{}') || fails; } catch { /* ignore */ }
    if (fails.until && fails.until > Date.now()) {
      const mins = Math.ceil((fails.until - Date.now()) / 60000);
      return res.status(429).json({ error: `تم إيقاف المحاولة مؤقتاً بعد محاولات خاطئة متكررة. حاول بعد ${mins} دقيقة.` });
    }
    const code = String(req.body.code || '');
    if (!(await checkCode(sid, code))) {
      const count = (fails.count || 0) + 1;
      const locked = count >= MAX_FAILS;
      await setSetting(sid, failKey, JSON.stringify({ count: locked ? 0 : count, until: locked ? Date.now() + LOCK_MINUTES * 60000 : 0 }));
      await logActivity(ctx, `محاولة خاطئة لإدخال رمز المدير${locked ? ' — تم الإيقاف المؤقت' : ''}`, 'security');
      return res.status(401).json({ error: locked ? `رمز غير صحيح. تم إيقاف المحاولة ${LOCK_MINUTES} دقائق.` : `رمز المدير غير صحيح (متبقٍ ${MAX_FAILS - count} محاولات)` });
    }
    await setSetting(sid, failKey, JSON.stringify({ count: 0, until: 0 }));
    await supabase.from(T.adminSessions).delete().eq('account_id', ctx.account.id).lt('expires_at', new Date().toISOString());
    const token = crypto.randomBytes(32).toString('hex');
    const expires_at = new Date(Date.now() + SESSION_MINUTES * 60000).toISOString();
    const { error } = await supabase.from(T.adminSessions).insert({ id: sha256(token), school_id: sid, account_id: ctx.account.id, expires_at });
    if (error) throw error;
    const isDefault = !(await getSetting(sid, 'admin_code_hash'));
    return res.status(200).json({ token, expires_at, is_default: isDefault });
  }

  if (action === 'change_code') {
    if (!(await requireAdminWrite(ctx, req, res))) return;
    if (!(await checkCode(sid, req.body.current))) return res.status(400).json({ error: 'الرمز الحالي غير صحيح', field: 'current' });
    const err = codeStrengthError(req.body.new_code);
    if (err) return res.status(400).json({ error: err, field: 'new_code' });
    if (String(req.body.new_code) === String(req.body.current)) return res.status(400).json({ error: 'الرمز الجديد يجب أن يختلف عن الحالي', field: 'new_code' });
    await setSetting(sid, 'admin_code_hash', hashCode(req.body.new_code));
    // invalidate all other admin sessions of the school
    const token = String(req.headers['x-admin-token'] || '');
    await supabase.from(T.adminSessions).delete().eq('school_id', sid).neq('id', sha256(token));
    await logActivity(ctx, 'تغيير رمز التحقق الخاص بالمدير', 'security');
    return res.status(200).json({ ok: true });
  }
  return res.status(400).json({ error: 'إجراء غير معروف' });
}

const USERNAME_RE = /^[a-z0-9][a-z0-9_.]{2,29}$/;
const ROLES = ['deputy', 'teacher'];

function validUsername(u) {
  return USERNAME_RE.test(u);
}
function passwordError(p) {
  if (typeof p !== 'string' || p.length < 8) return 'كلمة المرور يجب أن تكون 8 أحرف على الأقل';
  if (!/[A-Za-z\u0600-\u06FF]/.test(p) || !/\d/.test(p)) return 'كلمة المرور يجب أن تحتوي على حروف وأرقام';
  return null;
}
function cleanPerms(input, role) {
  const base = DEFAULT_PERMS[role] || {};
  const out = {};
  for (const p of PERMS) out[p] = input && typeof input === 'object' && p in input ? !!input[p] : !!base[p];
  if (role === 'teacher') for (const p of PERMS) out[p] = false;
  return out;
}
async function usernameTaken(username) {
  const { data } = await supabase.from(T.accounts).select('id').eq('username', username).maybeSingle();
  return !!data;
}
async function teacherAccountTaken(sid, teacherId, excludeId = null) {
  let query = supabase.from(T.accounts).select('id').eq('school_id', sid).eq('role', 'teacher').eq('teacher_id', teacherId);
  if (excludeId) query = query.neq('id', excludeId);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return !!data;
}
/** Creates a Supabase Auth user — the password is hashed (bcrypt) by Supabase Auth, never stored by us. */
async function createAuthUser(username, password, full_name) {
  const { data, error } = await supabase.auth.admin.createUser({
    email: `${username}@${USER_DOMAIN}`,
    password,
    email_confirm: true,
    user_metadata: { username, full_name },
  });
  if (error) {
    const msg = /already|registered|exists/i.test(error.message) ? 'اسم المستخدم مستخدم مسبقاً، اختر اسماً آخر' : error.message;
    const e = new Error(msg);
    e.status = 400;
    throw e;
  }
  return data.user;
}
const publicAccount = (a) => ({
  id: a.id,
  username: a.username,
  full_name: a.full_name,
  role: a.role,
  teacher_id: a.teacher_id,
  active: a.active !== false,
  permissions: permsFor(a),
  created_at: a.created_at,
});

async function register(req, res) {
  const school_name = String(req.body?.school_name || '').trim();
  const full_name = String(req.body?.full_name || '').trim();
  const username = String(req.body?.username || '').trim().toLowerCase();
  const password = req.body?.password;
  if (school_name.length < 3) return res.status(400).json({ error: 'اسم المدرسة مطلوب (3 أحرف على الأقل)', field: 'school_name' });
  if (full_name.length < 3) return res.status(400).json({ error: 'اسم المدير مطلوب', field: 'full_name' });
  if (!validUsername(username)) return res.status(400).json({ error: 'اسم المستخدم: 3–30 حرفاً إنجليزياً صغيراً أو أرقاماً أو _ .', field: 'username' });
  const pe = passwordError(password);
  if (pe) return res.status(400).json({ error: pe, field: 'password' });
  if (await usernameTaken(username)) return res.status(400).json({ error: 'اسم المستخدم مستخدم مسبقاً، اختر اسماً آخر', field: 'username' });

  const user = await createAuthUser(username, password, full_name);
  const sid = `s_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  try {
    const { error: e1 } = await supabase.from(T.schools).insert({ id: sid, name: school_name });
    if (e1) throw e1;
    const { error: e2 } = await supabase.from(T.accounts).insert({ id: user.id, school_id: sid, username, full_name, role: 'principal', permissions: {}, active: true });
    if (e2) throw e2;
    await supabase.from(T.settings).insert([
      { id: `${sid}:school_name`, school_id: sid, key: 'school_name', value: school_name },
      { id: `${sid}:principal_name`, school_id: sid, key: 'principal_name', value: full_name },
    ]);
    await supabase.from(T.subjects).insert(DEFAULT_SUBJECTS.map(([key, label, color], i) => ({ school_id: sid, key, label, color, sort_order: i + 1, grades: [] })));
    const classes = [];
    GRADES.forEach((g, i) =>
      ['A', 'B'].forEach((s) => classes.push({ id: `${sid}_${g}_${s}`, school_id: sid, grade: g, section: s, name: `الصف ${g} ${s === 'A' ? 'أ' : 'ب'}`, grade_order: i + 1 })),
    );
    await supabase.from(T.classes).insert(classes);
    await supabase.from(T.activities).insert({ school_id: sid, text: `تسجيل المدرسة «${school_name}» وإنشاء حساب المدير ${full_name}`, type: 'system', actor: full_name });
  } catch (err) {
    await supabase.from(T.schools).delete().eq('id', sid);
    await supabase.auth.admin.deleteUser(user.id);
    throw err;
  }
  return res.status(201).json({ ok: true, school_id: sid, username });
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  try {
    // Public: school self-registration
    if (req.method === 'POST' && req.body?.action === 'register') return await register(req, res);

    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const sid = ctx.school_id;

    if (req.method === 'GET' && req.query.list !== 'accounts') {
      return res.status(200).json({ account: publicAccount(ctx.account), school_id: sid, perms: ctx.perms });
    }

    if (req.method === 'POST' && ['verify_code', 'change_code', 'lock'].includes(req.body?.action)) return await adminCodeAction(ctx, req, res);

    // Everything below = account management, principal only (writes also need a verified admin code)
    if (ctx.role !== 'principal') return deny(res, 'إدارة الحسابات والصلاحيات متاحة لمدير المدرسة فقط');
    if (req.method !== 'GET' && !(await requireAdminWrite(ctx, req, res))) return;

    if (req.method === 'GET') {
      const { data, error } = await supabase.from(T.accounts).select('*').eq('school_id', sid).order('created_at');
      if (error) throw error;
      return res.status(200).json(data.map(publicAccount));
    }

    if (req.method === 'POST' && req.body?.action === 'create_account') {
      const full_name = String(req.body?.full_name || '').trim();
      const username = String(req.body?.username || '').trim().toLowerCase();
      const role = String(req.body?.role || '');
      const password = req.body?.password;
      if (full_name.length < 3) return res.status(400).json({ error: 'الاسم الكامل مطلوب', field: 'full_name' });
      if (!validUsername(username)) return res.status(400).json({ error: 'اسم المستخدم: 3–30 حرفاً إنجليزياً صغيراً أو أرقاماً أو _ .', field: 'username' });
      if (!ROLES.includes(role)) return res.status(400).json({ error: 'نوع الحساب غير صحيح', field: 'role' });
      const pe = passwordError(password);
      if (pe) return res.status(400).json({ error: pe, field: 'password' });
      let teacher_id = req.body?.teacher_id ? String(req.body.teacher_id) : null;
      if (role === 'teacher') {
        if (!teacher_id) return res.status(400).json({ error: 'اختر المدرس المرتبط بهذا الحساب', field: 'teacher_id' });
        const { data: t } = await supabase.from(T.teachers).select('id').eq('school_id', sid).eq('id', teacher_id).maybeSingle();
        if (!t) return res.status(400).json({ error: 'المدرس غير موجود في مدرستك', field: 'teacher_id' });
        if (await teacherAccountTaken(sid, teacher_id)) return res.status(409).json({ error: 'هذا المدرس لديه حساب دخول مسبقاً' });
      } else teacher_id = null;
      if (await usernameTaken(username)) return res.status(400).json({ error: 'اسم المستخدم مستخدم مسبقاً', field: 'username' });
      const user = await createAuthUser(username, password, full_name);
      const row = { id: user.id, school_id: sid, username, full_name, role, teacher_id, permissions: cleanPerms(req.body?.permissions, role), active: true };
      const { data, error } = await supabase.from(T.accounts).insert(row).select().single();
      if (error) {
        await supabase.auth.admin.deleteUser(user.id);
        throw error;
      }
      await logActivity(ctx, `إنشاء حساب ${role === 'deputy' ? 'وكيل' : 'مدرس'}: ${full_name} (${username})`, 'account');
      return res.status(201).json(publicAccount(data));
    }

    if (req.method === 'PUT') {
      const id = String(req.body?.id || '');
      const { data: acc } = await supabase.from(T.accounts).select('*').eq('school_id', sid).eq('id', id).maybeSingle();
      if (!acc) return res.status(404).json({ error: 'الحساب غير موجود في مدرستك' });
      const patch = {};
      if (req.body.full_name !== undefined) {
        const n = String(req.body.full_name).trim();
        if (n.length < 3) return res.status(400).json({ error: 'الاسم الكامل مطلوب', field: 'full_name' });
        patch.full_name = n;
      }
      if (acc.id !== ctx.account.id) {
        if (req.body.role !== undefined) {
          if (!ROLES.includes(req.body.role)) return res.status(400).json({ error: 'نوع الحساب غير صحيح' });
          patch.role = req.body.role;
        }
        const role = patch.role || acc.role;
        if (req.body.permissions !== undefined) patch.permissions = cleanPerms(req.body.permissions, role);
        if (req.body.active !== undefined) patch.active = !!req.body.active;
        if (req.body.teacher_id !== undefined || patch.role) {
          let tid = req.body.teacher_id !== undefined ? req.body.teacher_id || null : acc.teacher_id;
          if (role === 'teacher') {
            if (!tid) return res.status(400).json({ error: 'اختر المدرس المرتبط بهذا الحساب', field: 'teacher_id' });
            const { data: t } = await supabase.from(T.teachers).select('id').eq('school_id', sid).eq('id', tid).maybeSingle();
            if (!t) return res.status(400).json({ error: 'المدرس غير موجود في مدرستك', field: 'teacher_id' });
            if (await teacherAccountTaken(sid, tid, acc.id)) return res.status(409).json({ error: 'هذا المدرس لديه حساب دخول آخر' });
          } else tid = null;
          patch.teacher_id = tid;
        }
      } else if (req.body.role !== undefined || req.body.active !== undefined || req.body.permissions !== undefined) {
        return res.status(400).json({ error: 'لا يمكنك تغيير دور أو صلاحيات أو حالة حسابك الخاص' });
      }
      if (req.body.password) {
        const pe = passwordError(req.body.password);
        if (pe) return res.status(400).json({ error: pe, field: 'password' });
        const { error } = await supabase.auth.admin.updateUserById(acc.id, { password: req.body.password });
        if (error) throw error;
      }
      let updated = acc;
      if (Object.keys(patch).length) {
        const { data, error } = await supabase.from(T.accounts).update(patch).eq('school_id', sid).eq('id', id).select().single();
        if (error) throw error;
        updated = data;
      }
      await logActivity(ctx, `تحديث الحساب: ${updated.full_name}${req.body.password ? ' (تغيير كلمة المرور)' : ''}`, 'account');
      return res.status(200).json(publicAccount(updated));
    }

    if (req.method === 'DELETE') {
      const id = String(req.body?.id || '');
      if (id === ctx.account.id) return res.status(400).json({ error: 'لا يمكنك حذف حسابك الخاص' });
      const { data: acc } = await supabase.from(T.accounts).select('*').eq('school_id', sid).eq('id', id).maybeSingle();
      if (!acc) return res.status(404).json({ error: 'الحساب غير موجود في مدرستك' });
      const { error } = await supabase.from(T.accounts).delete().eq('school_id', sid).eq('id', id);
      if (error) throw error;
      await supabase.auth.admin.deleteUser(id);
      await logActivity(ctx, `حذف الحساب: ${acc.full_name} (${acc.username})`, 'account');
      return res.status(200).json({ ok: true });
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    if (err?.status === 400) return res.status(400).json({ error: err.message });
    if (err?.code === '23505') return res.status(409).json({ error: 'اسم المستخدم أو ربط المدرس مستخدم مسبقاً' });
    sendError(res, err);
  }
}
