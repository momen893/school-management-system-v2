import supabase from './db-client.js';
import { sendError, logActivity, requireAdminWrite, T } from './_shared.js';

const cleanName = (v) => String(v || '').trim().replace(/\s+/g, ' ');
const makeId = () => 'st_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);

async function ownedClassIds(sid, ids) {
  const unique = [...new Set(ids.map(String).filter(Boolean))];
  if (!unique.length) return new Set();
  const { data, error } = await supabase.from(T.classes).select('id').eq('school_id', sid).in('id', unique);
  if (error) throw error;
  return new Set((data || []).map((x) => String(x.id)));
}

export async function handleStudents(req, res, ctx) {
  try {
    const sid = ctx.school_id;

    if (req.method === 'GET') {
      if (ctx.restrictedTeacher) return res.status(403).json({ error: 'قائمة التلاميذ والغيابات غير متاحة لهذا الحساب' });
      const { class_id, date, from, to } = req.query || {};
      let studentsQuery = supabase.from('sm_students').select('*').eq('school_id', sid).order('name');
      if (class_id) studentsQuery = studentsQuery.eq('class_id', String(class_id));
      const { data: students, error: studentsError } = await studentsQuery;
      if (studentsError) throw studentsError;
      let absences = [];
      if (date || from || to) {
        let q = supabase.from('sm_student_absences').select('*').eq('school_id', sid).order('attendance_date', { ascending: false });
        if (class_id) q = q.eq('class_id', String(class_id));
        if (date) q = q.eq('attendance_date', String(date));
        else {
          if (from) q = q.gte('attendance_date', String(from));
          if (to) q = q.lte('attendance_date', String(to));
        }
        const { data, error } = await q.range(0, 9999);
        if (error) throw error;
        absences = data || [];
      }
      return res.status(200).json({ students: students || [], absences });
    }

    if (!(await requireAdminWrite(ctx, req, res))) return;

    if (req.method === 'POST') {
      const body = req.body || {};
      if (body.action === 'create') {
        const name = cleanName(body.name);
        const class_id = String(body.class_id || '');
        if (name.length < 2) return res.status(400).json({ error: 'اسم التلميذ مطلوب (حرفان على الأقل)' });
        if (!(await ownedClassIds(sid, [class_id])).has(class_id)) return res.status(400).json({ error: 'الصف أو الشعبة غير موجودة في مدرستك' });
        const code = String(body.student_code || '').trim() || null;
        const { data: dup } = await supabase.from('sm_students').select('id').eq('school_id', sid).eq('class_id', class_id).ilike('name', name).limit(1);
        if (dup?.length) return res.status(409).json({ error: 'هذا التلميذ مسجل مسبقاً في الشعبة نفسها' });
        const suppliedId = String(req.headers['x-offline-sync'] === '1' ? body.id || '' : '');
        const studentId = /^st_off_[a-z0-9]+$/i.test(suppliedId) ? suppliedId : makeId();
        const { data, error } = await supabase.from('sm_students').insert({ id: studentId, school_id: sid, class_id, name, student_code: code }).select().single();
        if (error) throw error;
        await logActivity(ctx, 'إضافة تلميذ: ' + name, 'student');
        return res.status(201).json(data);
      }

      if (body.action === 'import') {
        const rows = Array.isArray(body.rows) ? body.rows : [];
        if (!rows.length) return res.status(400).json({ error: 'الملف لا يحتوي على أسماء صالحة' });
        if (rows.length > 2000) return res.status(400).json({ error: 'الحد الأقصى للاستيراد في المرة الواحدة 2000 تلميذ' });
        const classIds = await ownedClassIds(sid, rows.map((r) => r.class_id));
        const valid = [];
        for (const row of rows) {
          const name = cleanName(row.name);
          const class_id = String(row.class_id || '');
          if (name.length >= 2 && classIds.has(class_id)) valid.push({ name, class_id, student_code: String(row.student_code || '').trim() || null });
        }
        if (!valid.length) return res.status(400).json({ error: 'لم نعثر على صفوف صحيحة. تأكد من أعمدة الاسم والصف والشعبة.' });
        const ids = [...new Set(valid.map((r) => r.class_id))];
        const { data: existing, error: existingError } = await supabase.from('sm_students').select('name,class_id,student_code').eq('school_id', sid).in('class_id', ids).range(0, 9999);
        if (existingError) throw existingError;
        const keys = new Set((existing || []).map((r) => r.class_id + '|' + cleanName(r.name).toLocaleLowerCase()));
        const codes = new Set((existing || []).filter((r) => r.student_code).map((r) => String(r.student_code)));
        const pending = [];
        let skipped = 0;
        for (const row of valid) {
          const key = row.class_id + '|' + row.name.toLocaleLowerCase();
          if (keys.has(key) || (row.student_code && codes.has(row.student_code))) { skipped++; continue; }
          keys.add(key);
          if (row.student_code) codes.add(row.student_code);
          const suppliedId = String(req.headers['x-offline-sync'] === '1' ? row.id || '' : '');
          pending.push({ ...row, id: /^st_off_[a-z0-9]+$/i.test(suppliedId) ? suppliedId : makeId(), school_id: sid });
        }
        for (let i = 0; i < pending.length; i += 200) {
          const { error } = await supabase.from('sm_students').insert(pending.slice(i, i + 200));
          if (error) throw error;
        }
        await logActivity(ctx, 'استيراد ' + pending.length + ' تلميذ من ملف Excel', 'student');
        return res.status(201).json({ added: pending.length, skipped, invalid: rows.length - valid.length });
      }

      if (body.action === 'attendance') {
        const class_id = String(body.class_id || '');
        const date = String(body.date || '');
        const absentIds = [...new Set((Array.isArray(body.absent_ids) ? body.absent_ids : []).map(String))];
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'التاريخ غير صحيح' });
        if (!(await ownedClassIds(sid, [class_id])).has(class_id)) return res.status(400).json({ error: 'الشعبة غير موجودة' });
        const { data: roster, error: rosterError } = await supabase.from('sm_students').select('id').eq('school_id', sid).eq('class_id', class_id).range(0, 4999);
        if (rosterError) throw rosterError;
        const validIds = new Set((roster || []).map((r) => String(r.id)));
        if (absentIds.some((id) => !validIds.has(id))) return res.status(400).json({ error: 'توجد أسماء لا تنتمي إلى الشعبة المختارة' });
        const { data: previous, error: previousError } = await supabase.from('sm_student_absences').select('id,student_id').eq('school_id', sid).eq('class_id', class_id).eq('attendance_date', date);
        if (previousError) throw previousError;
        const keep = new Set(absentIds);
        const removeIds = (previous || []).filter((r) => !keep.has(String(r.student_id))).map((r) => r.id);
        if (removeIds.length) {
          const { error } = await supabase.from('sm_student_absences').delete().eq('school_id', sid).in('id', removeIds);
          if (error) throw error;
        }
        if (absentIds.length) {
          const records = absentIds.map((student_id) => ({ school_id: sid, class_id, student_id, attendance_date: date, reason: String(body.reason || '').trim() || null, created_by: ctx.account.id }));
          const { error } = await supabase.from('sm_student_absences').upsert(records, { onConflict: 'school_id,student_id,attendance_date' });
          if (error) throw error;
        }
        await logActivity(ctx, 'تسجيل غيابات ' + absentIds.length + ' تلميذ بتاريخ ' + date, 'attendance');
        return res.status(200).json({ ok: true, absent: absentIds.length });
      }
      return res.status(400).json({ error: 'نوع العملية غير معروف' });
    }

    if (req.method === 'PUT') {
      const id = String(req.body?.id || '');
      const name = cleanName(req.body?.name);
      const class_id = String(req.body?.class_id || '');
      if (!id || name.length < 2) return res.status(400).json({ error: 'بيانات التلميذ غير مكتملة' });
      if (!(await ownedClassIds(sid, [class_id])).has(class_id)) return res.status(400).json({ error: 'الصف أو الشعبة غير موجودة' });
      const { data, error } = await supabase.from('sm_students').update({ name, class_id, student_code: String(req.body?.student_code || '').trim() || null }).eq('school_id', sid).eq('id', id).select().maybeSingle();
      if (error) throw error;
      if (!data) return res.status(404).json({ error: 'التلميذ غير موجود' });
      return res.status(200).json(data);
    }

    if (req.method === 'DELETE') {
      const id = String(req.body?.id || '');
      if (!id) return res.status(400).json({ error: 'التلميذ غير محدد' });
      const { data: before } = await supabase.from('sm_students').select('name').eq('school_id', sid).eq('id', id).maybeSingle();
      if (!before) return res.status(404).json({ error: 'التلميذ غير موجود' });
      const { error: absenceError } = await supabase.from('sm_student_absences').delete().eq('school_id', sid).eq('student_id', id);
      if (absenceError) throw absenceError;
      const { error } = await supabase.from('sm_students').delete().eq('school_id', sid).eq('id', id);
      if (error) throw error;
      await logActivity(ctx, 'حذف التلميذ: ' + before.name, 'student');
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    sendError(res, err);
  }
}