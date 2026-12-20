import supabase from './db-client.js';
import { cors, requireUser, sendError, logActivity, deny, requireAdminWrite, T, DAYS, GRADES, sectionLabel } from './_shared.js';
import { checkProposed } from './_conflicts.js';

const OLD_SUBJECTS = {
  'عربي': ['اللغة العربية', '#ef4444'],
  'رياضيات': ['الرياضيات', '#3b82f6'],
  'علوم': ['العلوم', '#10b981'],
  'إنجليزي': ['اللغة الإنجليزية', '#a855f7'],
  'تربية إسلامية': ['التربية الإسلامية', '#f59e0b'],
  'اجتماعيات': ['الدراسات الاجتماعية', '#ec4899'],
  'ريادة': ['التربية الرياضية', '#14b8a6'],
  'فنون': ['التربية الفنية', '#8b5cf6'],
  'حاسوب': ['الحاسب الآلي', '#06b6d4'],
};

/** Accept both the new v2 backup format and the legacy localStorage format of the previous version */
function normalize(input) {
  if (!input || typeof input !== 'object') throw new Error('ملف النسخة الاحتياطية غير صالح');
  if (input.version === 2 || Array.isArray(input.schedule_entries)) {
    return {
      settings: input.settings || {},
      subjects: Array.isArray(input.subjects) ? input.subjects : [],
      classes: Array.isArray(input.classes) ? input.classes : [],
      teachers: Array.isArray(input.teachers) ? input.teachers : [],
      teacher_assignments: Array.isArray(input.teacher_assignments) ? input.teacher_assignments : [],
      entries: Array.isArray(input.schedule_entries) ? input.schedule_entries : [],
      activities: Array.isArray(input.activities) ? input.activities : [],
    };
  }
  if (Array.isArray(input.teachers) || input.schedules) {
    const classes = (input.classes || []).filter((c) => c && c.id && c.grade && c.section);
    const teachers = (input.teachers || []).filter((t) => t && t.name && t.subject).map((t) => ({
      id: String(t.id || `t_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
      name: String(t.name).trim(),
      subject: String(t.subject).trim(),
      classes: Array.isArray(t.classes) ? t.classes.map(String) : [],
    }));
    const tMap = new Map(teachers.map((t) => [t.id, t]));
    const entries = [];
    const schedules = input.schedules && typeof input.schedules === 'object' ? input.schedules : {};
    for (const classId of Object.keys(schedules)) {
      for (const day of DAYS) {
        const dayObj = schedules[classId]?.[day] || {};
        for (const p of Object.keys(dayObj)) {
          const s = dayObj[p];
          if (s && s.teacherId && tMap.has(String(s.teacherId))) {
            entries.push({ class_id: classId, teacher_id: String(s.teacherId), day, period: Number(p), subject: tMap.get(String(s.teacherId)).subject });
          }
        }
      }
    }
    const subjects = [...new Set(teachers.map((t) => t.subject))].map((k, i) => ({
      key: k,
      label: OLD_SUBJECTS[k]?.[0] || k,
      color: OLD_SUBJECTS[k]?.[1] || '#64748b',
      sort_order: 100 + i,
    }));
    const activities = (input.activities || []).filter((a) => a && a.text).map((a) => ({ text: a.text, type: 'system', created_at: a.date }));
    const teacher_assignments = teachers.map((t) => ({ teacher_id: t.id, subject: t.subject, classes: t.classes }));
    return { settings: {}, subjects, classes, teachers, teacher_assignments, entries, activities, legacy: true };
  }
  throw new Error('صيغة الملف غير معروفة');
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  try {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    if (!ctx.can('backup')) return deny(res, 'ليس لديك صلاحية النسخ الاحتياطي والاستعادة');
    const sid = ctx.school_id;

    if (req.method === 'GET') {
      const [settings, subjects, classes, teachers, teacherAssignments, entries, activities] = await Promise.all([
        supabase.from(T.settings).select('*').eq('school_id', sid),
        supabase.from(T.subjects).select('*').eq('school_id', sid).order('sort_order'),
        supabase.from(T.classes).select('*').eq('school_id', sid).order('grade_order'),
        supabase.from(T.teachers).select('*').eq('school_id', sid).order('created_at'),
        supabase.from(T.teacherSubjects).select('teacher_id,subject_key,classes').eq('school_id', sid),
        supabase.from(T.entries).select('*').eq('school_id', sid).order('id').range(0, 4999),
        supabase.from(T.activities).select('*').eq('school_id', sid).order('created_at', { ascending: false }).limit(200),
      ]);
      for (const r of [settings, subjects, classes, teachers, teacherAssignments, entries, activities]) if (r.error) throw r.error;
      const s = {};
      for (const row of settings.data) if (!row.key.startsWith('admin_code')) s[row.key] = row.value;
      await logActivity(ctx, 'إنشاء نسخة احتياطية من البيانات', 'system');
      return res.status(200).json({
        app: 'school-management-system',
        version: 2,
        school_id: sid,
        exported_at: new Date().toISOString(),
        settings: s,
        subjects: subjects.data,
        classes: classes.data,
        teachers: teachers.data,
        teacher_assignments: (teacherAssignments.data || []).map((row) => ({ teacher_id: row.teacher_id, subject: row.subject_key, classes: Array.isArray(row.classes) ? row.classes : [] })),
        schedule_entries: entries.data,
        activities: activities.data,
      });
    }

    if (req.method === 'POST') {
      const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
      if (!(await requireAdminWrite(ctx, req, res))) return;
      const incoming = normalize(req.body?.data);

      // IDs are global primary keys: an ID that already belongs to ANOTHER school is remapped so a backup
      // can never overwrite another school's rows.
      const remap = async (table, ids) => {
        const map = new Map();
        const uniq = [...new Set(ids.map(String))];
        if (!uniq.length) return map;
        const { data } = await supabase.from(table).select('id,school_id').in('id', uniq);
        const foreign = new Set((data || []).filter((r) => r.school_id !== sid).map((r) => r.id));
        for (const id of uniq) map.set(id, foreign.has(id) ? `${sid}__${id}` : id);
        return map;
      };
      const classMap = await remap(T.classes, incoming.classes.map((c) => c?.id).filter(Boolean));
      const teacherMap = await remap(T.teachers, incoming.teachers.map((t) => t?.id).filter(Boolean));

      const classes = incoming.classes
        .filter((c) => c && c.id && GRADES.includes(c.grade) && c.section)
        .map((c) => ({
          id: classMap.get(String(c.id)),
          school_id: sid,
          grade: c.grade,
          section: String(c.section).toUpperCase(),
          name: c.name || `الصف ${c.grade} ${sectionLabel(String(c.section).toUpperCase())}`,
          grade_order: GRADES.indexOf(c.grade) + 1,
        }));
      const subjects = incoming.subjects
        .filter((s) => s && s.key && s.label)
        .map((s, i) => ({ school_id: sid, key: String(s.key), label: String(s.label), color: s.color || '#64748b', sort_order: Number(s.sort_order) || i + 1, grades: Array.isArray(s.grades) ? s.grades.filter((g) => GRADES.includes(g)) : [] }));

      if (mode === 'replace') {
        await supabase.from(T.entries).delete().eq('school_id', sid);
        await supabase.from(T.accounts).update({ teacher_id: null }).eq('school_id', sid);
        await supabase.from(T.teachers).delete().eq('school_id', sid);
        await supabase.from(T.classes).delete().eq('school_id', sid);
        if (subjects.length) await supabase.from(T.subjects).delete().eq('school_id', sid);
      }

      if (subjects.length) {
        const { data: existingSubj } = await supabase.from(T.subjects).select('key').eq('school_id', sid);
        const have = new Set((existingSubj || []).map((s) => s.key));
        const toInsert = subjects.filter((s) => !have.has(s.key));
        if (toInsert.length) {
          const { error } = await supabase.from(T.subjects).insert(toInsert);
          if (error) throw error;
        }
        if (!incoming.legacy) {
          for (const s of subjects.filter((x) => have.has(x.key))) {
            await supabase.from(T.subjects).update({ label: s.label, color: s.color, grades: s.grades }).eq('school_id', sid).eq('key', s.key);
          }
        }
      }
      if (classes.length) {
        const { error } = await supabase.from(T.classes).upsert(classes, { onConflict: 'id' });
        if (error) throw error;
      }
      const { data: allClasses } = await supabase.from(T.classes).select('*').eq('school_id', sid);
      const classIds = new Set((allClasses || []).map((c) => c.id));
      const { data: allSubjects } = await supabase.from(T.subjects).select('key').eq('school_id', sid);
      const subjKeys = new Set((allSubjects || []).map((s) => s.key));

      const teachers = incoming.teachers
        .filter((t) => t && t.id && t.name && subjKeys.has(String(t.subject)))
        .map((t) => ({
          id: teacherMap.get(String(t.id)),
          school_id: sid,
          name: String(t.name),
          subject: String(t.subject),
          phone: t.phone || null,
          classes: (Array.isArray(t.classes) ? t.classes : []).map((c) => classMap.get(String(c)) || String(c)).filter((c) => classIds.has(c)),
        }));
      if (teachers.length) {
        const { error } = await supabase.from(T.teachers).upsert(teachers, { onConflict: 'id' });
        if (error) throw error;
      }
      const { data: allTeachers } = await supabase.from(T.teachers).select('id,name,subject').eq('school_id', sid);
      const teacherIds = new Set((allTeachers || []).map((t) => t.id));

      const sourceAssignments = incoming.teacher_assignments?.length
        ? incoming.teacher_assignments
        : incoming.teachers.map((teacher) => ({ teacher_id: teacher.id, subject: teacher.subject, classes: teacher.classes || [] }));
      const assignmentRows = sourceAssignments
        .filter((item) => item && teacherIds.has(teacherMap.get(String(item.teacher_id)) || String(item.teacher_id)) && subjKeys.has(String(item.subject)))
        .map((item) => ({
          school_id: sid,
          teacher_id: teacherMap.get(String(item.teacher_id)) || String(item.teacher_id),
          subject_key: String(item.subject),
          classes: [...new Set((Array.isArray(item.classes) ? item.classes : []).map((classId) => classMap.get(String(classId)) || String(classId)).filter((classId) => classIds.has(classId)))],
        }));
      if (assignmentRows.length) {
        const { error } = await supabase.from(T.teacherSubjects).upsert(assignmentRows, { onConflict: 'school_id,teacher_id,subject_key' });
        if (error) throw error;
      }

      const { data: existing } = await supabase.from(T.entries).select('*').eq('school_id', sid).range(0, 4999);
      let current = existing || [];
      const skipped = [];
      const accepted = [];
      let tmpId = -1;
      for (const e of incoming.entries) {
        const period = Number(e.period);
        const class_id = classMap.get(String(e.class_id)) || String(e.class_id);
        const teacher_id = teacherMap.get(String(e.teacher_id)) || String(e.teacher_id);
        if (!classIds.has(class_id) || !teacherIds.has(teacher_id) || !DAYS.includes(e.day) || !(period >= 1 && period <= 6)) continue;
        const row = { id: tmpId--, school_id: sid, class_id, teacher_id, day: e.day, period, subject: e.subject || null };
        const slotTaken = [...current, ...accepted].filter((x) => x.class_id === row.class_id && x.day === row.day && Number(x.period) === period);
        const removed = new Set(slotTaken.map((x) => x.id));
        const pairs = checkProposed([...current, ...accepted], [row], removed);
        if (pairs.length) {
          const t = (allTeachers || []).find((x) => x.id === row.teacher_id);
          skipped.push(`${t?.name || 'مدرس'} – ${row.day} الحصة ${row.period}`);
          continue;
        }
        current = current.filter((x) => !removed.has(x.id));
        for (let i = accepted.length - 1; i >= 0; i--) if (removed.has(accepted[i].id)) accepted.splice(i, 1);
        accepted.push(row);
      }
      const replacedIds = (existing || []).filter((x) => !current.some((c) => c.id === x.id)).map((x) => x.id);
      if (replacedIds.length) await supabase.from(T.entries).delete().eq('school_id', sid).in('id', replacedIds);
      if (accepted.length) {
        const rows = accepted.map(({ id: _i, ...r }) => r);
        for (let i = 0; i < rows.length; i += 500) {
          const { error } = await supabase.from(T.entries).insert(rows.slice(i, i + 500));
          if (error) throw error;
        }
      }
      const settingsRows = Object.entries(incoming.settings || {})
        .filter(([k, v]) => typeof v === 'string' && ['school_name', 'academic_year', 'principal_name', 'deputy_name'].includes(k))
        .map(([key, value]) => ({ id: `${sid}:${key}`, school_id: sid, key, value }));
      if (settingsRows.length) await supabase.from(T.settings).upsert(settingsRows, { onConflict: 'id' });
      if (mode === 'replace' && incoming.activities.length) {
        await supabase.from(T.activities).insert(
          incoming.activities.slice(0, 100).map((a) => ({ school_id: sid, text: a.text, type: a.type || 'system', ...(a.created_at ? { created_at: a.created_at } : {}) })),
        );
      }
      await logActivity(
        ctx,
        `استعادة البيانات (${mode === 'replace' ? 'استبدال كامل' : 'دمج'}${incoming.legacy ? ' من النسخة المحلية السابقة' : ''}): ${teachers.length} مدرس، ${classes.length} شعبة، ${accepted.length} حصة${skipped.length ? `، رُفضت ${skipped.length} حصة متعارضة` : ''}`,
        'system',
      );
      return res.status(200).json({ ok: true, mode, teachers: teachers.length, classes: classes.length, entries: accepted.length, skipped });
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    sendError(res, err);
  }
}
