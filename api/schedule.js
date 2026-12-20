import supabase from './db-client.js';
import { cors, requireUser, sendError, logActivity, deny, requireAdminWrite, T, DAYS, PERIOD_COUNT, classFullLabel } from './_shared.js';
import { checkProposed, describePairs, detectConflicts } from './_conflicts.js';
import { notifyTeachersOfScheduleChange } from './_notifications.js';

async function loadContext(sid) {
  const [entries, classes, teachers, teacherAssignments, subjects] = await Promise.all([
    supabase.from(T.entries).select('*').eq('school_id', sid).range(0, 4999),
    supabase.from(T.classes).select('*').eq('school_id', sid),
    supabase.from(T.teachers).select('id,name,subject,classes').eq('school_id', sid),
    supabase.from(T.teacherSubjects).select('teacher_id,subject_key,classes').eq('school_id', sid),
    supabase.from(T.subjects).select('key,label,grades').eq('school_id', sid),
  ]);
  for (const r of [entries, classes, teachers, teacherAssignments, subjects]) if (r.error) throw r.error;
  const assignmentMap = new Map();
  for (const row of teacherAssignments.data || []) {
    const list = assignmentMap.get(row.teacher_id) || [];
    list.push({ subject: row.subject_key, classes: Array.isArray(row.classes) ? row.classes : [] });
    assignmentMap.set(row.teacher_id, list);
  }
  const teacherRows = (teachers.data || []).map((teacher) => ({
    ...teacher,
    assignments: assignmentMap.get(teacher.id) || [{ subject: teacher.subject, classes: Array.isArray(teacher.classes) ? teacher.classes : [] }],
  }));
  return { sid, entries: entries.data, classes: classes.data, teachers: teacherRows, subjects: subjects.data };
}

/** Subject must belong to this school and be offered for the class grade (empty grades = all grades) */
function subjectError(ctx, subjectKey, cls) {
  const s = ctx.subjects.find((x) => x.key === subjectKey);
  if (!s) return 'المادة المختارة غير موجودة في مواد المدرسة';
  const grades = Array.isArray(s.grades) ? s.grades : [];
  if (grades.length && !grades.includes(cls.grade)) return `مادة «${s.label}» غير مقررة على الصف ${cls.grade} (مقررة على: ${grades.join('، ')})`;
  return null;
}

function teacherAssignmentError(teacher, subjectKey, cls) {
  const assignments = Array.isArray(teacher.assignments) ? teacher.assignments : [{ subject: teacher.subject, classes: teacher.classes || [] }];
  const assignment = assignments.find((item) => item.subject === subjectKey);
  if (!assignment) return 'هذا المدرس غير مسند لتدريس المادة المختارة';
  if (Array.isArray(assignment.classes) && assignment.classes.length && !assignment.classes.includes(cls.id)) {
    return 'هذا المدرس غير مسند لهذه المادة في الصف والشعبة المحددين';
  }
  return null;
}

function validSlot(day, period) {
  return DAYS.includes(day) && Number.isInteger(period) && period >= 1 && period <= PERIOD_COUNT;
}

/** Evaluate a single add/edit without writing. Returns { status, body } on failure or { ok, plan } */
function evaluateSingle(ctx, input) {
  const id = input.id ? Number(input.id) : null;
  const class_id = String(input.class_id || '');
  const teacher_id = String(input.teacher_id || '');
  const day = String(input.day || '');
  const period = Number(input.period);

  if (!validSlot(day, period)) return { status: 400, body: { error: 'اليوم أو رقم الحصة غير صحيح' } };
  const cls = ctx.classes.find((c) => c.id === class_id);
  if (!cls) return { status: 400, body: { error: 'الصف والشعبة غير موجودين' } };
  const teacher = ctx.teachers.find((t) => t.id === teacher_id);
  if (!teacher) return { status: 400, body: { error: 'يرجى اختيار مدرس صحيح', field: 'teacher_id' } };

  const current = id ? ctx.entries.find((e) => e.id === id) : null;
  if (id && !current) return { status: 404, body: { error: 'الحصة غير موجودة، ربما حُذفت. حدّث الصفحة.' } };

  const slotOwner = ctx.entries.find(
    (e) => e.class_id === class_id && e.day === day && Number(e.period) === period && e.id !== current?.id,
  );
  if (slotOwner && current) {
    const t2 = ctx.teachers.find((t) => t.id === slotOwner.teacher_id);
    return {
      status: 409,
      body: {
        error: `لا يمكن النقل: ${classFullLabel(cls)} لديه حصة أخرى يوم ${day} – الحصة ${period} (${t2?.name || 'مدرس'}). احذفها أو انقلها أولاً.`,
        slot_taken: true,
        conflicts: [],
      },
    };
  }

  const subjectKey = String(input.subject || teacher.subject || '');
  const sErr = subjectError(ctx, subjectKey, cls);
  if (sErr) return { status: 400, body: { error: sErr, field: 'subject', conflicts: [] } };
  const assignmentErr = teacherAssignmentError(teacher, subjectKey, cls);
  if (assignmentErr) return { status: 400, body: { error: assignmentErr, field: 'subject', conflicts: [] } };

  const removed = new Set();
  if (current) removed.add(current.id);
  if (slotOwner) removed.add(slotOwner.id);
  const targetId = current?.id ?? slotOwner?.id ?? -1;
  const proposed = [{ id: targetId, class_id, teacher_id, day, period }];
  const pairs = checkProposed(ctx.entries, proposed, removed);
  if (pairs.length) {
    const conflicts = describePairs(pairs, ctx.classes, ctx.teachers);
    return { status: 409, body: { error: conflicts[0].message, conflicts } };
  }
  return {
    ok: true,
    plan: {
      current,
      slotOwner,
      cls,
      teacher,
      row: { school_id: ctx.sid, class_id, teacher_id, day, period, subject: subjectKey },
    },
  };
}

async function verifyAfterWrite(row) {
  const { data } = await supabase
    .from(T.entries)
    .select('*')
    .eq('school_id', row.school_id)
    .eq('teacher_id', row.teacher_id)
    .eq('day', row.day)
    .eq('period', row.period);
  return (data || []).length <= 1;
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  try {
    const user = await requireUser(req, res);
    if (!user) return;
    const sid = user.school_id;

    if (req.method === 'GET') {
      let q = supabase.from(T.entries).select('*').eq('school_id', sid).order('id').range(0, 4999);
      if (user.restrictedTeacher) q = q.eq('teacher_id', user.account.teacher_id || '__none__');
      if (req.query.class_id) q = q.eq('class_id', req.query.class_id);
      if (req.query.teacher_id) q = q.eq('teacher_id', req.query.teacher_id);
      const { data, error } = await q;
      if (error) throw error;
      return res.status(200).json(data);
    }

    const body = req.body || {};
    if (body.action === 'check') {
      if (user.role !== 'principal') return deny(res, 'التعديل متاح لمدير المدرسة فقط');
    } else if (!(await requireAdminWrite(user, req, res))) return;

    // ---- Dry-run conflict check (used by the editor for instant feedback)
    if (req.method === 'POST' && body.action === 'check') {
      const ctx = await loadContext(sid);
      const r = evaluateSingle(ctx, body);
      if (r.ok) return res.status(200).json({ ok: true, conflicts: [] });
      return res.status(200).json({ ok: false, ...r.body });
    }

    // ---- Bulk save of a whole class/section weekly timetable
    if (req.method === 'POST' && body.action === 'bulk') {
      const class_id = String(body.class_id || '');
      const list = Array.isArray(body.entries) ? body.entries : [];
      const ctx = await loadContext(sid);
      const cls = ctx.classes.find((c) => c.id === class_id);
      if (!cls) return res.status(400).json({ error: 'الصف والشعبة غير موجودين' });
      const seen = new Set();
      const proposed = [];
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        const day = String(e.day || '');
        const period = Number(e.period);
        if (!validSlot(day, period)) return res.status(400).json({ error: 'يوجد يوم أو رقم حصة غير صحيح في الجدول' });
        const teacher = ctx.teachers.find((t) => t.id === e.teacher_id);
        if (!teacher) return res.status(400).json({ error: `مدرس غير صالح في ${day} الحصة ${period}` });
        const selectedSubject = String(e.subject || teacher.subject);
        const se = subjectError(ctx, selectedSubject, cls);
        if (se) return res.status(400).json({ error: `${day} الحصة ${period}: ${se}` });
        const assignmentErr = teacherAssignmentError(teacher, selectedSubject, cls);
        if (assignmentErr) return res.status(400).json({ error: `${day} الحصة ${period}: ${assignmentErr}` });
        const k = `${day}|${period}`;
        if (seen.has(k)) return res.status(400).json({ error: `تكرار في ${day} الحصة ${period}` });
        seen.add(k);
        proposed.push({ id: -(i + 1), school_id: sid, class_id, teacher_id: teacher.id, day, period, subject: String(e.subject || teacher.subject) });
      }
      const old = ctx.entries.filter((e) => e.class_id === class_id);
      const removed = new Set(old.map((e) => e.id));
      const pairs = checkProposed(ctx.entries, proposed, removed);
      if (pairs.length) {
        const conflicts = describePairs(pairs, ctx.classes, ctx.teachers);
        return res.status(409).json({ error: `لا يمكن حفظ الجدول: يوجد ${conflicts.length} تعارض/تعارضات في مواعيد المدرسين.`, conflicts });
      }
      const { error: delErr } = await supabase.from(T.entries).delete().eq('school_id', sid).eq('class_id', class_id);
      if (delErr) throw delErr;
      const rows = proposed.map(({ id: _omit, ...r }) => ({ ...r, updated_at: new Date().toISOString() }));
      if (rows.length) {
        const { error: insErr } = await supabase.from(T.entries).insert(rows);
        if (insErr) throw insErr;
      }
      // Post-write verification against the live DB (protects against concurrent edits)
      const fresh = await loadContext(sid);
      const after = detectConflicts(fresh.entries).filter((p) => p.first.class_id === class_id || p.second.class_id === class_id);
      if (after.length) {
        const conflicts = describePairs(after, fresh.classes, fresh.teachers);
        await supabase.from(T.entries).delete().eq('school_id', sid).eq('class_id', class_id);
        if (old.length) await supabase.from(T.entries).insert(old.map(({ id: _o, ...r }) => r));
        return res.status(409).json({ error: 'تم رفض الحفظ: ظهر تعارض أثناء الحفظ (تعديل متزامن). أُعيد الجدول السابق.', conflicts });
      }
      await logActivity(user, `تحديث الجدول الأسبوعي لـ ${classFullLabel(cls)} (${rows.length} حصة)`, 'schedule');
      try {
        const oldBySlot = new Map(old.map((entry) => [`${entry.day}|${entry.period}`, entry]));
        const newBySlot = new Map(proposed.map((entry) => [`${entry.day}|${entry.period}`, entry]));
        const changedTeacherIds = new Set();
        for (const slot of new Set([...oldBySlot.keys(), ...newBySlot.keys()])) {
          const before = oldBySlot.get(slot);
          const after = newBySlot.get(slot);
          if (before && after && before.teacher_id === after.teacher_id && String(before.subject || '') === String(after.subject || '')) continue;
          if (before?.teacher_id) changedTeacherIds.add(before.teacher_id);
          if (after?.teacher_id) changedTeacherIds.add(after.teacher_id);
        }
        await notifyTeachersOfScheduleChange(sid, user.account.id, [...changedTeacherIds], 'تم تحديث حصصك ضمن جدول ' + classFullLabel(cls) + '. افتح حسابك لمراجعة جدولك.');
      } catch (noticeError) { console.error('Schedule notification failed:', noticeError); }
      return res.status(200).json({ ok: true, count: rows.length });
    }

    // ---- Single add (POST) / edit (PUT)
    if (req.method === 'POST' || req.method === 'PUT') {
      if (req.method === 'PUT' && !body.id) return res.status(400).json({ error: 'الحصة غير محددة' });
      const ctx = await loadContext(sid);
      const r = evaluateSingle(ctx, body);
      if (!r.ok) return res.status(r.status).json(r.body);
      const { current, slotOwner, cls, teacher, row } = r.plan;
      const now = new Date().toISOString();
      let saved;
      let revert;
      if (current || slotOwner) {
        const target = current || slotOwner;
        const { data, error } = await supabase.from(T.entries).update({ ...row, updated_at: now }).eq('school_id', sid).eq('id', target.id).select().single();
        if (error) throw error;
        saved = data;
        const { id: _i, ...prev } = target;
        revert = () => supabase.from(T.entries).update(prev).eq('school_id', sid).eq('id', target.id);
      } else {
        const { data, error } = await supabase.from(T.entries).insert({ ...row, updated_at: now }).select().single();
        if (error) throw error;
        saved = data;
        revert = () => supabase.from(T.entries).delete().eq('school_id', sid).eq('id', data.id);
      }
      if (!(await verifyAfterWrite(row))) {
        await revert();
        const fresh = await loadContext(sid);
        const conflicts = describePairs(
          detectConflicts(fresh.entries).filter((p) => p.first.teacher_id === row.teacher_id),
          fresh.classes,
          fresh.teachers,
        );
        return res.status(409).json({ error: 'تم رفض الحفظ: المدرس أصبح مشغولاً في هذا الوقت (تعديل متزامن).', conflicts });
      }
      const moved = current && (current.day !== row.day || Number(current.period) !== row.period);
      await logActivity(user, 
        `${current ? (moved ? 'نقل' : 'تعديل') : 'إضافة'} حصة: ${teacher.name} في ${classFullLabel(cls)} – ${row.day} الحصة ${row.period}`,
        'schedule',
      );
      try {
        const previous = current || slotOwner;
        const changed = !previous || previous.class_id !== row.class_id || previous.teacher_id !== row.teacher_id || previous.day !== row.day || Number(previous.period) !== row.period || String(previous.subject || '') !== String(row.subject || '');
        if (changed) {
          await notifyTeachersOfScheduleChange(sid, user.account.id, [previous?.teacher_id, row.teacher_id], 'تم تعديل حصة تخص جدولك في ' + classFullLabel(cls) + ' يوم ' + row.day + '، الحصة ' + row.period + '. افتح حسابك لمراجعة الجدول.');
        }
      } catch (noticeError) { console.error('Schedule notification failed:', noticeError); }
      return res.status(current ? 200 : 201).json(saved);
    }

    if (req.method === 'DELETE') {
      const id = Number(body.id);
      if (!id) return res.status(400).json({ error: 'الحصة غير محددة' });
      const { data: before } = await supabase.from(T.entries).select('*').eq('school_id', sid).eq('id', id).maybeSingle();
      if (!before) return res.status(404).json({ error: 'الحصة غير موجودة' });
      const { error } = await supabase.from(T.entries).delete().eq('school_id', sid).eq('id', id);
      if (error) throw error;
      const [{ data: cls }, { data: t }] = await Promise.all([
        supabase.from(T.classes).select('*').eq('school_id', sid).eq('id', before.class_id).maybeSingle(),
        supabase.from(T.teachers).select('name').eq('school_id', sid).eq('id', before.teacher_id).maybeSingle(),
      ]);
      await logActivity(user, `حذف حصة ${t?.name || ''} من ${classFullLabel(cls)} – ${before.day} الحصة ${before.period}`, 'schedule');
      try {
        await notifyTeachersOfScheduleChange(sid, user.account.id, [before.teacher_id], 'تم حذف حصة من جدولك في ' + classFullLabel(cls) + ' يوم ' + before.day + '، الحصة ' + before.period + '.');
      } catch (noticeError) { console.error('Schedule notification failed:', noticeError); }
      return res.status(200).json({ ok: true });
    }

    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    sendError(res, err);
  }
}
