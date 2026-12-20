import supabase from './db-client.js';
import { cors, requireUser, sendError, logActivity, requireAdminWrite, T, GRADES, SECTION_LABELS, sectionLabel } from './_shared.js';

function clean(body) {
  const grade = String(body?.grade || '').trim();
  const section = String(body?.section || '').trim().toUpperCase();
  const name = String(body?.name || '').trim() || `الصف ${grade} ${sectionLabel(section)}`;
  return { grade, section, name, grade_order: GRADES.indexOf(grade) + 1 };
}

function validate(c, res) {
  if (!GRADES.includes(c.grade)) {
    res.status(400).json({ error: 'يرجى اختيار صف صحيح (من الأول إلى السادس)', field: 'grade' });
    return false;
  }
  if (!SECTION_LABELS[c.section]) {
    res.status(400).json({ error: 'يرجى اختيار شعبة صحيحة', field: 'section' });
    return false;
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
      let query = supabase.from(T.classes).select('*').eq('school_id', sid);
      if (ctx.restrictedTeacher) {
        const [teacher, entries, assignments] = await Promise.all([
          supabase.from(T.teachers).select('classes').eq('school_id', sid).eq('id', ctx.account.teacher_id || '__none__').maybeSingle(),
          supabase.from(T.entries).select('class_id').eq('school_id', sid).eq('teacher_id', ctx.account.teacher_id || '__none__'),
          supabase.from(T.teacherSubjects).select('classes').eq('school_id', sid).eq('teacher_id', ctx.account.teacher_id || '__none__'),
        ]);
        if (teacher.error) throw teacher.error;
        if (entries.error) throw entries.error;
        if (assignments.error) throw assignments.error;
        const ids = [...new Set([...(teacher.data?.classes || []), ...(assignments.data || []).flatMap((item) => item.classes || []), ...(entries.data || []).map((entry) => entry.class_id)])];
        if (!ids.length) return res.status(200).json([]);
        query = query.in('id', ids);
      }
      const { data, error } = await query.order('grade_order').order('section');
      if (error) throw error;
      return res.status(200).json(data);
    }

    if (!(await requireAdminWrite(ctx, req, res))) return;

    if (req.method === 'POST') {
      const c = clean(req.body);
      if (!validate(c, res)) return;
      const { data: dup } = await supabase.from(T.classes).select('id').eq('school_id', sid).eq('grade', c.grade).eq('section', c.section);
      if (dup && dup.length) return res.status(400).json({ error: `الصف ${c.grade} شعبة ${sectionLabel(c.section)} موجود مسبقاً` });
      const suppliedId = String(req.headers['x-offline-sync'] === '1' ? req.body?.id || '' : '');
      const id = suppliedId.startsWith(sid + '_off_') && /^[a-zA-Z0-9_-]+$/.test(suppliedId) ? suppliedId : `${sid}_${c.grade}_${c.section}_${Date.now().toString(36)}`;
      const { data, error } = await supabase.from(T.classes).insert({ id, school_id: sid, ...c }).select().single();
      if (error) throw error;
      await logActivity(ctx, `إضافة صف جديد: ${c.name}`, 'class');
      return res.status(201).json(data);
    }

    if (req.method === 'PUT') {
      const id = req.body?.id;
      if (!id) return res.status(400).json({ error: 'الصف غير محدد' });
      const { data: own } = await supabase.from(T.classes).select('id').eq('school_id', sid).eq('id', id).maybeSingle();
      if (!own) return res.status(404).json({ error: 'الصف غير موجود' });
      const c = clean(req.body);
      if (!validate(c, res)) return;
      const { data: dup } = await supabase.from(T.classes).select('id').eq('school_id', sid).eq('grade', c.grade).eq('section', c.section).neq('id', id);
      if (dup && dup.length) return res.status(400).json({ error: `الصف ${c.grade} شعبة ${sectionLabel(c.section)} موجود مسبقاً` });
      const { data, error } = await supabase.from(T.classes).update(c).eq('school_id', sid).eq('id', id).select().maybeSingle();
      if (error) throw error;
      if (!data) return res.status(404).json({ error: 'الصف غير موجود' });
      await logActivity(ctx, `تعديل بيانات الصف: ${c.name}`, 'class');
      return res.status(200).json(data);
    }

    if (req.method === 'DELETE') {
      const id = req.body?.id;
      if (!id) return res.status(400).json({ error: 'الصف غير محدد' });
      const { data: before } = await supabase.from(T.classes).select('name').eq('school_id', sid).eq('id', id).maybeSingle();
      if (!before) return res.status(404).json({ error: 'الصف غير موجود' });
      const { error: e1 } = await supabase.from(T.entries).delete().eq('school_id', sid).eq('class_id', id);
      if (e1) throw e1;
      const { data: teachers } = await supabase.from(T.teachers).select('id,classes').eq('school_id', sid);
      for (const t of teachers || []) {
        if (Array.isArray(t.classes) && t.classes.includes(id)) {
          await supabase.from(T.teachers).update({ classes: t.classes.filter((c) => c !== id) }).eq('school_id', sid).eq('id', t.id);
        }
      }
      const { data: teacherAssignments, error: assignmentReadError } = await supabase.from(T.teacherSubjects)
        .select('teacher_id,subject_key,classes').eq('school_id', sid);
      if (assignmentReadError) throw assignmentReadError;
      for (const assignment of teacherAssignments || []) {
        if (Array.isArray(assignment.classes) && assignment.classes.includes(id)) {
          const { error: assignmentUpdateError } = await supabase.from(T.teacherSubjects).update({
            classes: assignment.classes.filter((classId) => classId !== id),
          }).eq('school_id', sid).eq('teacher_id', assignment.teacher_id).eq('subject_key', assignment.subject_key);
          if (assignmentUpdateError) throw assignmentUpdateError;
        }
      }
      const { error } = await supabase.from(T.classes).delete().eq('school_id', sid).eq('id', id);
      if (error) throw error;
      await logActivity(ctx, `حذف الصف: ${before.name} وجدوله`, 'class');
      return res.status(200).json({ ok: true });
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    sendError(res, err);
  }
}
