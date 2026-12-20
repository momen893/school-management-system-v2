import supabase from './db-client.js';
import { cors, requireUser, sendError, T, PERMS } from './_shared.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const sid = ctx.school_id;
    const [school, classes, teachers, teacherAssignments, subjects, entries, settings, activities, accounts] = await Promise.all([
      supabase.from(T.schools).select('*').eq('id', sid).single(),
      supabase.from(T.classes).select('*').eq('school_id', sid).order('grade_order', { ascending: true }).order('section', { ascending: true }),
      supabase.from(T.teachers).select('*').eq('school_id', sid).order('created_at', { ascending: true }),
      supabase.from(T.teacherSubjects).select('teacher_id,subject_key,classes').eq('school_id', sid),
      supabase.from(T.subjects).select('*').eq('school_id', sid).order('sort_order', { ascending: true }),
      supabase.from(T.entries).select('*').eq('school_id', sid).order('id', { ascending: true }).range(0, 4999),
      supabase.from(T.settings).select('*').eq('school_id', sid),
      supabase.from(T.activities).select('*').eq('school_id', sid).order('created_at', { ascending: false }).limit(30),
      supabase.from(T.accounts).select('id', { count: 'exact', head: true }).eq('school_id', sid),
    ]);
    for (const r of [school, classes, teachers, teacherAssignments, subjects, entries, settings, activities]) if (r.error) throw r.error;
    const settingsObj = {};
    for (const s of settings.data) if (!s.key.startsWith('admin_code')) settingsObj[s.key] = s.value;
    const adminCodeDefault = !settings.data.some((s) => s.key === 'admin_code_hash');
    const assignmentMap = new Map();
    for (const row of teacherAssignments.data || []) {
      const list = assignmentMap.get(row.teacher_id) || [];
      list.push({ subject: row.subject_key, classes: Array.isArray(row.classes) ? row.classes : [] });
      assignmentMap.set(row.teacher_id, list);
    }
    let teacherRows = teachers.data.map((t) => {
      const assignments = (assignmentMap.get(t.id) || [{ subject: t.subject, classes: Array.isArray(t.classes) ? t.classes : [] }])
        .sort((a, b) => Number(b.subject === t.subject) - Number(a.subject === t.subject));
      return { ...t, assignments, subject: t.subject || assignments[0]?.subject, classes: [...new Set(assignments.flatMap((item) => item.classes))] };
    });
    let classRows = classes.data;
    let subjectRows = subjects.data;
    let entryRows = entries.data;
    let activityRows = activities.data;
    // A teacher account without "view_all" only receives its own record and timetable (enforced server-side)
    if (ctx.restrictedTeacher) {
      const tid = ctx.account.teacher_id;
      teacherRows = teacherRows.filter((t) => t.id === tid);
      entryRows = entryRows.filter((e) => e.teacher_id === tid);
      const ownTeacher = teacherRows[0];
      const visibleClassIds = new Set([...(ownTeacher?.classes || []), ...(ownTeacher?.assignments || []).flatMap((item) => item.classes || []), ...entryRows.map((entry) => entry.class_id)]);
      classRows = classRows.filter((cls) => visibleClassIds.has(cls.id));
      const visibleSubjects = new Set((ownTeacher?.assignments || []).map((item) => item.subject));
      subjectRows = subjectRows.filter((subject) => visibleSubjects.has(subject.key));
      for (const key of Object.keys(settingsObj)) if (!['school_name', 'academic_year', 'principal_name'].includes(key)) delete settingsObj[key];
      activityRows = [];
    }
    return res.status(200).json({
      me: {
        id: ctx.account.id,
        username: ctx.account.username,
        full_name: ctx.account.full_name,
        role: ctx.role,
        teacher_id: ctx.account.teacher_id || null,
        perms: ctx.perms,
        all_perms: PERMS,
        admin_code_default: ctx.role === 'principal' ? adminCodeDefault : undefined,
        school: { id: sid, name: school.data.name },
      },
      accounts_count: ctx.restrictedTeacher ? 0 : (accounts.count || 0),
      classes: classRows,
      teachers: teacherRows,
      subjects: subjectRows.map((s) => ({ ...s, grades: Array.isArray(s.grades) ? s.grades : [] })),
      entries: entryRows,
      settings: settingsObj,
      activities: activityRows,
    });
  } catch (err) {
    sendError(res, err);
  }
}
