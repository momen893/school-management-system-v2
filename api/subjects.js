import supabase from './db-client.js';
import { cors, requireUser, sendError, logActivity, requireAdminWrite, T, GRADES } from './_shared.js';

const cleanGrades = (g) => (Array.isArray(g) ? [...new Set(g.filter((x) => GRADES.includes(x)))] : []);

export default async function handler(req, res) {
  if (cors(req, res)) return;
  try {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const sid = ctx.school_id;

    if (req.method === 'GET') {
      let query = supabase.from(T.subjects).select('*').eq('school_id', sid);
      if (ctx.restrictedTeacher) {
        const { data: assignments, error: teacherError } = await supabase.from(T.teacherSubjects).select('subject_key')
          .eq('school_id', sid).eq('teacher_id', ctx.account.teacher_id || '__none__');
        if (teacherError) throw teacherError;
        const keys = (assignments || []).map((item) => item.subject_key);
        if (!keys.length) {
          const { data: legacy } = await supabase.from(T.teachers).select('subject').eq('school_id', sid).eq('id', ctx.account.teacher_id || '__none__').maybeSingle();
          if (legacy?.subject) keys.push(legacy.subject);
        }
        if (!keys.length) return res.status(200).json([]);
        query = query.in('key', keys);
      }
      const { data, error } = await query.order('sort_order');
      if (error) throw error;
      return res.status(200).json(data);
    }

    if (!(await requireAdminWrite(ctx, req, res))) return;

    if (req.method === 'POST') {
      const label = String(req.body?.label || '').trim();
      const color = String(req.body?.color || '#10b981').trim();
      if (label.length < 2) return res.status(400).json({ error: 'اسم المادة مطلوب (حرفان على الأقل)', field: 'label' });
      const key = String(req.body?.key || label).trim();
      const { data: existing } = await supabase.from(T.subjects).select('key,label').eq('school_id', sid);
      if ((existing || []).some((s) => s.key === key || s.label === label)) {
        return res.status(400).json({ error: 'هذه المادة موجودة مسبقاً في مدرستك', field: 'label' });
      }
      const row = { school_id: sid, key, label, color, sort_order: (existing || []).length + 1, grades: cleanGrades(req.body?.grades) };
      const { data, error } = await supabase.from(T.subjects).insert(row).select().single();
      if (error) throw error;
      await logActivity(ctx, `إضافة مادة جديدة: ${label}${row.grades.length ? ` (الصفوف: ${row.grades.join('، ')})` : ''}`, 'subject');
      return res.status(201).json(data);
    }

    if (req.method === 'PUT') {
      const { key } = req.body || {};
      const label = String(req.body?.label || '').trim();
      const color = String(req.body?.color || '').trim();
      if (!key || label.length < 2) return res.status(400).json({ error: 'اسم المادة مطلوب', field: 'label' });
      const { data: dup } = await supabase.from(T.subjects).select('key').eq('school_id', sid).eq('label', label).neq('key', key);
      if (dup && dup.length) return res.status(400).json({ error: 'يوجد مادة أخرى بالاسم نفسه', field: 'label' });
      const nextGrades = Array.isArray(req.body?.grades) ? cleanGrades(req.body.grades) : null;
      if (nextGrades?.length) {
        const { data: assignments, error: assignmentError } = await supabase.from(T.teacherSubjects)
          .select('teacher_id,classes').eq('school_id', sid).eq('subject_key', key);
        if (assignmentError) throw assignmentError;
        const classIds = [...new Set((assignments || []).flatMap((item) => item.classes || []))];
        if (classIds.length) {
          const { data: assignedClasses, error: classError } = await supabase.from(T.classes).select('id,grade').eq('school_id', sid).in('id', classIds);
          if (classError) throw classError;
          const gradeByClass = new Map((assignedClasses || []).map((item) => [item.id, item.grade]));
          const incompatible = (assignments || []).some((item) => (item.classes || []).some((classId) => gradeByClass.has(classId) && !nextGrades.includes(gradeByClass.get(classId))));
          if (incompatible) return res.status(409).json({ error: 'لا يمكن تغيير صفوف المادة؛ توجد إسنادات مدرسين خارج الصفوف الجديدة. عدّل إسنادات المدرسين أولاً.' });
        }
      }
      const patch = { label, ...(color ? { color } : {}), ...(nextGrades !== null ? { grades: nextGrades } : {}) };
      const { data, error } = await supabase.from(T.subjects).update(patch).eq('school_id', sid).eq('key', key).select().maybeSingle();
      if (error) throw error;
      if (!data) return res.status(404).json({ error: 'المادة غير موجودة' });
      await logActivity(ctx, `تعديل المادة: ${label}`, 'subject');
      return res.status(200).json(data);
    }

    if (req.method === 'DELETE') {
      const { key } = req.body || {};
      if (!key) return res.status(400).json({ error: 'المادة غير محددة' });
      const { count: used } = await supabase.from(T.entries).select('id', { count: 'exact', head: true }).eq('school_id', sid).eq('subject', key);
      if (used) {
        return res.status(400).json({ error: `لا يمكن حذف المادة لأنها مرتبطة بـ ${used} حصة في الجداول. احذف هذه الحصص أو غيّر مادتها أولاً.` });
      }
      const { count: teachersUsing, error: assignmentCountError } = await supabase.from(T.teacherSubjects).select('teacher_id', { count: 'exact', head: true }).eq('school_id', sid).eq('subject_key', key);
      if (assignmentCountError) throw assignmentCountError;
      if (teachersUsing) {
        return res.status(400).json({ error: `لا يمكن حذف المادة لأنها مادة ${teachersUsing} مدرس. غيّر مادة المدرسين أولاً.` });
      }
      const { data, error } = await supabase.from(T.subjects).delete().eq('school_id', sid).eq('key', key).select();
      if (error) throw error;
      if (!data?.length) return res.status(404).json({ error: 'المادة غير موجودة' });
      await logActivity(ctx, `حذف المادة: ${data[0].label}`, 'subject');
      return res.status(200).json({ ok: true });
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    sendError(res, err);
  }
}
