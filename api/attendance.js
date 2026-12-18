import supabase from './db-client.js';
import { cors, requireUser, sendError, logActivity, requireAdminWrite, T } from './_shared.js';

function clean(body) {
  const type = body?.type === 'student' ? 'student' : body?.type === 'teacher' ? 'teacher' : '';
  return {
    type,
    person_name: String(body?.person_name || '').trim(),
    date: String(body?.date || '').trim(),
    grade: body?.grade ? String(body.grade).trim() : '',
    section: body?.section ? String(body.section).trim() : '',
    subject: body?.subject ? String(body.subject).trim() : '',
    reason: body?.reason ? String(body.reason).trim() : '',
    notes: body?.notes ? String(body.notes).trim() : '',
  };
}

function validate(record, res) {
  if (!record.type) { res.status(400).json({ error: 'حدد نوع السجل: مدرس أو طالب' }); return false; }
  if (record.person_name.length < 2) { res.status(400).json({ error: 'اكتب اسم الشخص' }); return false; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(record.date)) { res.status(400).json({ error: 'حدد تاريخاً صحيحاً' }); return false; }
  if (record.type === 'student' && !record.grade) { res.status(400).json({ error: 'حدد الصف للطالب' }); return false; }
  return true;
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  try {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const sid = ctx.school_id;

    if (req.method === 'GET') {
      const { data, error } = await supabase.from(T.settings).select('id,key,value,created_at,updated_at').eq('school_id', sid).like('key', 'attendance:%').order('created_at', { ascending: false });
      if (error) throw error;
      // Restricted teacher accounts cannot browse the school's full absence register.
      const records = ctx.restrictedTeacher ? [] : (data || []).map((row) => ({ ...row.value, id: row.id, created_at: row.created_at, updated_at: row.updated_at }));
      return res.status(200).json(records);
    }

    if (!(await requireAdminWrite(ctx, req, res))) return;

    if (req.method === 'POST') {
      const record = clean(req.body);
      if (!validate(record, res)) return;
      const id = `attendance_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const key = `attendance:${id}`;
      const { data, error } = await supabase.from(T.settings).insert({ id: `${sid}:${key}`, school_id: sid, key, value: record }).select('id,created_at,updated_at').single();
      if (error) throw error;
      await logActivity(ctx, `تسجيل غياب ${record.type === 'teacher' ? 'مدرس' : 'طالب'}: ${record.person_name}`, 'attendance');
      return res.status(201).json({ ...record, id: data.id, created_at: data.created_at, updated_at: data.updated_at });
    }

    if (req.method === 'PUT') {
      const id = String(req.body?.id || '');
      if (!id) return res.status(400).json({ error: 'السجل غير محدد' });
      const record = clean(req.body);
      if (!validate(record, res)) return;
      const key = `attendance:${id.replace(`${sid}:attendance:`, '')}`;
      const rowId = id.startsWith(`${sid}:`) ? id : `${sid}:${key}`;
      const { data: existing } = await supabase.from(T.settings).select('id').eq('school_id', sid).eq('id', rowId).like('key', 'attendance:%').maybeSingle();
      if (!existing) return res.status(404).json({ error: 'سجل الغياب غير موجود' });
      const { data, error } = await supabase.from(T.settings).update({ value: record }).eq('school_id', sid).eq('id', rowId).select('id,created_at,updated_at').single();
      if (error) throw error;
      await logActivity(ctx, `تعديل سجل غياب: ${record.person_name}`, 'attendance');
      return res.status(200).json({ ...record, id: data.id, created_at: data.created_at, updated_at: data.updated_at });
    }

    if (req.method === 'DELETE') {
      const id = String(req.body?.id || '');
      if (!id) return res.status(400).json({ error: 'السجل غير محدد' });
      const rowId = id.startsWith(`${sid}:`) ? id : `${sid}:attendance:${id}`;
      const { data: existing } = await supabase.from(T.settings).select('id,value').eq('school_id', sid).eq('id', rowId).like('key', 'attendance:%').maybeSingle();
      if (!existing) return res.status(404).json({ error: 'سجل الغياب غير موجود' });
      const { error } = await supabase.from(T.settings).delete().eq('school_id', sid).eq('id', rowId);
      if (error) throw error;
      await logActivity(ctx, `حذف سجل غياب: ${existing.value?.person_name || ''}`, 'attendance');
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    sendError(res, err);
  }
}
