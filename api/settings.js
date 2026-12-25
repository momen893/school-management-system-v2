import supabase from './db-client.js';
import { cors, requireUser, sendError, logActivity, requireAdminWrite, T } from './_shared.js';

const ALLOWED = ['school_name', 'academic_year', 'principal_name', 'deputy_name', 'monthly_grades_data'];

export default async function handler(req, res) {
  if (cors(req, res)) return;
  try {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const sid = ctx.school_id;
    if (req.method === 'GET') {
      const { data, error } = await supabase.from(T.settings).select('*').eq('school_id', sid);
      if (error) throw error;
      const obj = {};
      for (const s of data) if (!s.key.startsWith('admin_code') && (!ctx.restrictedTeacher || ALLOWED.filter(k => k !== 'monthly_grades_data').includes(s.key))) obj[s.key] = s.value;
      return res.status(200).json(obj);
    }
    if (req.method === 'PUT') {
      if (!(await requireAdminWrite(ctx, req, res))) return;
      const body = req.body || {};
      const rows = ALLOWED.filter((k) => typeof body[k] === 'string').map((k) => ({ id: `${sid}:${k}`, school_id: sid, key: k, value: k === 'monthly_grades_data' ? body[k] : body[k].trim() }));
      if (body.school_name !== undefined && !String(body.school_name).trim()) return res.status(400).json({ error: 'اسم المدرسة مطلوب' });
      if (!rows.length) return res.status(400).json({ error: 'لا توجد بيانات للحفظ' });
      const { error } = await supabase.from(T.settings).upsert(rows, { onConflict: 'id' });
      if (error) throw error;
      if (body.school_name) await supabase.from(T.schools).update({ name: body.school_name.trim() }).eq('id', sid);
      await logActivity(ctx, 'تحديث إعدادات المدرسة', 'system');
      return res.status(200).json({ ok: true });
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) { sendError(res, err); }
}
