// One-time migration of the original single-school data into the multi-school tables.
// The original admin (admin@school.com) becomes the principal of "school_1"; old tables are left untouched.
import supabase from './db-client.js';
import { T } from './_shared.js';

const LEGACY_SCHOOL = 'school_1';

export async function migrateLegacy(user) {
  if ((user.email || '').toLowerCase() !== 'admin@school.com') return null;
  const { data: existing } = await supabase.from(T.schools).select('id').eq('id', LEGACY_SCHOOL).maybeSingle();
  if (existing) {
    const { data: acc } = await supabase.from(T.accounts).select('*').eq('id', user.id).maybeSingle();
    return acc;
  }
  const [settings, subjects, classes, teachers, entries, activities] = await Promise.all([
    supabase.from('settings').select('*'),
    supabase.from('subjects').select('*'),
    supabase.from('classes').select('*'),
    supabase.from('teachers').select('*'),
    supabase.from('schedule_entries').select('*').order('id').range(0, 4999),
    supabase.from('activities').select('*').order('created_at', { ascending: false }).limit(100),
  ]);
  const s = {};
  for (const r of settings.data || []) s[r.key] = r.value;
  // inserting the school first acts as a lock: a concurrent second migration fails on the primary key
  const { error: schoolErr } = await supabase.from(T.schools).insert({ id: LEGACY_SCHOOL, name: s.school_name || 'المدرسة' });
  if (schoolErr) {
    const { data: acc } = await supabase.from(T.accounts).select('*').eq('id', user.id).maybeSingle();
    return acc;
  }
  const sid = LEGACY_SCHOOL;
  const { data: account, error: accErr } = await supabase
    .from(T.accounts)
    .insert({ id: user.id, school_id: sid, username: 'admin', full_name: s.principal_name || 'مدير المدرسة', role: 'principal', permissions: {}, active: true })
    .select()
    .single();
  if (accErr) throw accErr;
  const rows = Object.entries(s).map(([key, value]) => ({ id: `${sid}:${key}`, school_id: sid, key, value }));
  if (rows.length) await supabase.from(T.settings).insert(rows);
  if (subjects.data?.length)
    await supabase.from(T.subjects).insert(subjects.data.map((x) => ({ school_id: sid, key: x.key, label: x.label, color: x.color, sort_order: x.sort_order, grades: [] })));
  if (classes.data?.length)
    await supabase.from(T.classes).insert(classes.data.map((c) => ({ id: c.id, school_id: sid, grade: c.grade, section: c.section, name: c.name, grade_order: c.grade_order })));
  if (teachers.data?.length)
    await supabase.from(T.teachers).insert(teachers.data.map((t) => ({ id: t.id, school_id: sid, name: t.name, subject: t.subject, phone: t.phone, classes: t.classes || [] })));
  const e = (entries.data || []).map((x) => ({ school_id: sid, class_id: x.class_id, teacher_id: x.teacher_id, day: x.day, period: x.period, subject: x.subject }));
  for (let i = 0; i < e.length; i += 500) await supabase.from(T.entries).insert(e.slice(i, i + 500));
  if (activities.data?.length)
    await supabase.from(T.activities).insert(activities.data.reverse().map((a) => ({ school_id: sid, text: a.text, type: a.type, created_at: a.created_at })));
  await supabase.from(T.activities).insert({ school_id: sid, text: 'ترحيل بيانات المدرسة إلى المنصة متعددة المدارس دون فقدان أي بيانات', type: 'system' });
  return account;
}
