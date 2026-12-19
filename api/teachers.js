import supabase from './db-client.js';
import { cors, requireUser, sendError, logActivity, requireAdminWrite, T } from './_shared.js';

function clean(body) {
  return {
    name: String(body?.name || '').trim(),
    subject: String(body?.subject || '').trim(),
    phone: body?.phone ? String(body.phone).trim() : null,
    classes: Array.isArray(body?.classes) ? [...new Set(body.classes.map(String))] : [],
  };
}

async function validate(sid, t, res) {
  if (t.name.length < 3) {
    res.status(400).json({ error: 'اسم المدرس مطلوب (3 أحرف على الأقل)', field: 'name' });
    return false;
  }
  if (!t.subject) {
    res.status(400).json({ error: 'يرجى اختيار المادة', field: 'subject' });
    return false;
  }
  const { data: subj } = await supabase.from(T.subjects).select('key').eq('school_id', sid).eq('key', t.subject).maybeSingle();
  if (!subj) {
    res.status(400).json({ error: 'المادة المختارة غير موجودة في مدرستك', field: 'subject' });
    return false;
  }
  if (t.classes.length) {
    const { data: cls } = await supabase.from(T.classes).select('id').eq('school_id', sid).in('id', t.classes);
    const valid = new Set((cls || []).map((c) => c.id));
    t.classes = t.classes.filter((c) => valid.has(c));
  }
  return true;
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  try {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const sid = ctx.school_id;

    if (req.method === 'GET') {
      let q = supabase.from(T.teachers).select('*').eq('school_id', sid).order('created_at');
      if (ctx.restrictedTeacher) q = q.eq('id', ctx.account.teacher_id || '__none__');
      const { data, error } = await q;
      if (error) throw error;
      return res.status(200).json(data);
    }

    if (!(await requireAdminWrite(ctx, req, res))) return;

    if (req.method === 'POST') {
      const t = clean(req.body);
      if (!(await validate(sid, t, res))) return;
      const suppliedId = String(req.headers['x-offline-sync'] === '1' ? req.body?.id || '' : '');
      const id = /^t_off_[a-z0-9]+$/i.test(suppliedId) ? suppliedId : `t_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const { data, error } = await supabase.from(T.teachers).insert({ id, school_id: sid, ...t }).select().single();
      if (error) throw error;
      await logActivity(ctx, `إضافة مدرس جديد: ${t.name}`, 'teacher');
      return res.status(201).json(data);
    }

    if (req.method === 'PUT') {
      const id = req.body?.id;
      if (!id) return res.status(400).json({ error: 'المدرس غير محدد' });
      const t = clean(req.body);
      if (!(await validate(sid, t, res))) return;
      const { data: before } = await supabase.from(T.teachers).select('*').eq('school_id', sid).eq('id', id).maybeSingle();
      if (!before) return res.status(404).json({ error: 'المدرس غير موجود' });
      const { data, error } = await supabase.from(T.teachers).update(t).eq('school_id', sid).eq('id', id).select().single();
      if (error) throw error;
      if (before.subject !== t.subject) {
        await supabase.from(T.entries).update({ subject: t.subject }).eq('school_id', sid).eq('teacher_id', id).eq('subject', before.subject);
      }
      await logActivity(ctx, `تعديل بيانات المدرس: ${t.name}`, 'teacher');
      return res.status(200).json(data);
    }

    if (req.method === 'DELETE') {
      const id = req.body?.id;
      if (!id) return res.status(400).json({ error: 'المدرس غير محدد' });
      const { data: before } = await supabase.from(T.teachers).select('name').eq('school_id', sid).eq('id', id).maybeSingle();
      if (!before) return res.status(404).json({ error: 'المدرس غير موجود' });
      const { error: e1 } = await supabase.from(T.entries).delete().eq('school_id', sid).eq('teacher_id', id);
      if (e1) throw e1;
      await supabase.from(T.accounts).update({ teacher_id: null }).eq('school_id', sid).eq('teacher_id', id);
      const { error } = await supabase.from(T.teachers).delete().eq('school_id', sid).eq('id', id);
      if (error) throw error;
      await logActivity(ctx, `حذف المدرس: ${before.name} وحصصه من الجداول`, 'teacher');
      return res.status(200).json({ ok: true });
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    sendError(res, err);
  }
}
